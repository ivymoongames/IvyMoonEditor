'use strict';
// Property animation produces render poses only. Scene objects and collision stay authored.
window.propertyAnimator=(()=>{
 const properties={};
 function register(key,title,min,max,available,read,write){
  properties[key]={title,min,max,available,read,write,follower:key.startsWith('path')}
 }
 const prop=o=>!worldObject(o)&&!actor(o)&&!lightingObject(o)&&o.type!=='waypoint';
 for(const [key,title,max] of [['emission','Emission intensity',16],['opacity','Material opacity',1]]){
  register(key,title,0,max,o=>!!o.components.renderer&&!!materialFor(o),
   o=>instanceSurface(o)[key],(o,v)=>o[key]=v)
 }
 const follows=o=>!!o.components.splineFollower;
 register('pathProgress','Spline progress',-1e5,1e5,follows,o=>o.components.splineFollower.progress,(o,v)=>o.components.splineFollower.progress=v);
 for(let i=0;i<3;i++)register('pathOffset'+i,'Spline offset '+'XYZ'[i],-1e5,1e5,follows,
  o=>o.components.splineFollower.offset[i],(o,v)=>o.components.splineFollower.offset[i]=v);
 for(const [field,title,lo,hi] of [['pos','Position',-1e5,1e5],['rot','Rotation',-1e5,1e5],['scale','Scale',objectScale.min,objectScale.max]]){
  for(let i=0;i<3;i++)register(field+i,title+' '+'XYZ'[i],lo,hi,
   o=>prop(o)||o.type==='directional'&&field==='rot'&&i!==2,
   o=>o[field][i],(o,v)=>o[field][i]=v)
 }
 for(const [key,title,min,max] of [['power','Light intensity',0,100],['range','Light radius',.1,60],['angle','Spot angle',1,89]]){
  register('light.'+key,title,min,max,o=>!!o.components.light&&(key!=='angle'||o.components.light.kind==='spot'),
   o=>o.components.light[key],(o,v)=>o.components.light[key]=v)
 }
 for(const [key,title] of [['specular','Probe reflection mix'],['bounce','Probe indirect mix']]){
  register('probe.'+key,title,0,1,o=>!!o.components.probe,
   o=>o.components.probe[key],(o,v)=>o.components.probe[key]=v)
 }
 for(const [key,[label,base,min,max]] of Object.entries(cinemaFields)){
  if(typeof base==='number')register('cinema.'+key,label,min,max,o=>!!o.components.cinematicCamera,
    o=>o.components.cinematicCamera[key],(o,v)=>o.components.cinematicCamera[key]=v)
 }
 for(const [key,title,min,max,types] of [
  ...Object.entries(gradeFields).map(([key,[title,,min,max]])=>[key,title,min,max,['postprocess']]),
  ...Object.entries(shadowFields).map(([key,[title,,min,max]])=>[key,title,min,max,['directional']]),
  ...Object.entries(skyFields).map(([key,[title,,max]])=>[key,title,0,max,['skylight']]),
  ...Object.entries(qualityFields).filter(([key])=>key!=='renderScale').map(([key,[title,,min,max]])=>[key,title,min,max,['postprocess']]),
  ['intensity','Intensity',0,8,['directional','skylight']],['reflectionStrength','Reflection strength',0,4,['skylight']],
  ['exposure','Exposure (EV)',-6,6,['postprocess']],['aoStrength','AO strength',0,2,['postprocess']],
  ['bloomStrength','Bloom intensity',0,3,['postprocess']],['bloomThreshold','Bloom threshold',0,1,['postprocess']],
  ['bloomRadius','Bloom radius',0,1,['postprocess']]
 ])register(key,title,min,max,o=>types.includes(o.type),o=>o[key],(o,v)=>o[key]=v);
 const options=o=>Object.entries(properties).filter(([,p])=>p.available(o)).map(([k,p])=>[k,p.title]);
 const defaultCurve={title:'Progress',fixedEnds:true,keys:[[0,0,0,0,'Smooth'],[1,1,0,0,'Smooth']]};
 const modes=['Once','Loop','Ping-pong'];
 function validate(data){
  if(!data||typeof data.enabled!=='boolean'||!modes.includes(data.playback)||
   !['On start','Key press'].includes(data.trigger)||!/^([A-Z]|[0-9])$/.test(data.key)||
   !Array.isArray(data.tracks)||!data.tracks.length)throw Error('Invalid Property Animation');
  const ids=new Set();
  for(const t of data.tracks){
   if(!t||!safeName(t.id)||!t.id.startsWith('track-')||ids.has(t.id)||
    typeof t.enabled!=='boolean'||typeof t.relative!=='boolean'||!Object.hasOwn(properties,t.property)||
    !(t.target===null||t.target===''||safeName(t.target))||
    ![t.from,t.to,t.delay,t.duration].every(Number.isFinite)||Math.max(Math.abs(t.from),Math.abs(t.to))>1e5||
    t.delay<0||t.delay>3600||t.duration<.01||t.duration>3600)throw Error('Invalid animation track');
   ids.add(t.id)
  }
  if(data.motionCurves!==undefined){
   const curves=data.motionCurves;
   if(!curves||typeof curves!=='object'||Array.isArray(curves))throw Error('Invalid animation curves');
   for(const [id,list] of Object.entries(curves)){
    if(!ids.has(id))throw Error('Missing animation track');
    animationCurve.validate(list,defaultCurve)
   }
  }
 }
 const starts=new Map(),poses=new Map();
 let owners=[],objects=new Map(),preview=null,wasMoving=false,followers=false,emitters=[];
 function bind(all){
  window.ivyParticles?.bind(all);
  owners=all.filter(o=>o.components.propertyAnimation);
  emitters=all.filter(o=>o.components.trailRenderer?.enabled);
  window.ivyTrails?.reset();
  followers=all.some(o=>o.components.splineFollower?.enabled);
  objects=new Map(owners.length||followers?all.map(o=>[o.id,o]):[]);
  for(const id of starts.keys())if(!objects.has(id))starts.delete(id);
  clearPreview()
 }
 function clearPreview(){
  if(preview){preview=null;revision++}
 }
 function reset(){starts.clear();clearPreview();window.ivyTrails?.reset();window.ivyParticles?.reset()}
 function restart(o){starts.set(o.id,time)}
 window.addEventListener('keydown',e=>{
  if(mode!=='play'||paused||editing||e.repeat||e.ctrlKey||e.metaKey||e.altKey||e.target.closest?.('input,select,textarea,dialog'))return;
  for(const o of owners){
   const d=o.components.propertyAnimation;
   if(d.enabled&&d.trigger==='Key press'&&e.key?.toUpperCase()===d.key)restart(o)
  }
 });
 function duration(data){
  return data.tracks.reduce((end,t)=>t.enabled?Math.max(end,t.delay+t.duration):end,0)
 }
 function localTime(data,elapsed){
  const end=duration(data);
  if(!end||data.playback==='Once')return Math.min(end,elapsed);
  return data.playback==='Loop'?elapsed%end:end-Math.abs(end-elapsed%(2*end))
 }
 function scrub(o,seconds,curves=null,playing=false){
  if(window.ivyParticles?.preview)ivyParticles.scrub(null);
  preview={o,seconds,curves,playing,elapsed:seconds};revision++
 }
 function togglePreview(o){
  if(window.ivyParticles?.preview)ivyParticles.scrub(null);
  if(preview?.o!==o||preview.curves)return scrub(o,0,null,true);
  const data=o.components.propertyAnimation;
  if(!preview.playing&&data.playback==='Once'&&preview.seconds>=duration(data))return scrub(o,0,null,true);
  preview.playing=!preview.playing;revision++
 }
 function advance(dt){
  if(!preview)return;
  if(mode!=='edit'||selected()!==preview.o)return clearPreview();
  if(!preview.playing)return;
  const d=preview.o.components.propertyAnimation;
  preview.elapsed+=dt;
  preview.seconds=localTime(d,preview.elapsed);
  if(d.playback==='Once'&&preview.seconds>=duration(d)){
   preview.playing=false;preview.seconds=duration(d)
  }
  revision++
 }
 function evaluate(o,d,seconds,curves,changes){
  if(!d.enabled||hiddenObjects.has(o)||activation.blocked(o,'animation'))return;
  for(const t of d.tracks){
   if(!t.enabled||seconds<t.delay)continue;
   const target=t.target===null?o:objects.get(t.target),p=properties[t.property];
   if(!target||activation.blocked(target,'animation')||hiddenObjects.has(target)||!p.available(target))continue;
   const progress=animationCurve.sample(curves?.[t.id]??defaultCurve.keys,(seconds-t.delay)/t.duration);
   if(!changes.has(target))changes.set(target,new Map());
   changes.get(target).set(p,{offset:t.relative,value:t.from+(t.to-t.from)*progress})
  }
 }
 function samplePoses(age,output,scripted,targets,motion){
  const changes=new Map();
  for(const o of owners){
   const d=o.components.propertyAnimation;
   if(mode==='edit'){
    if(motion?.includes){
     if(motion.includes(o)){
      const elapsed=game.propertyTime?.(o,motion.elapsed-age,mode,age)??motion.elapsed-age;
      evaluate(o,d,localTime(d,Math.max(0,elapsed)),d.motionCurves,changes)
     }
    }else if(preview?.o===o)evaluate(o,d,age?localTime(d,Math.max(0,preview.elapsed-age)):preview.seconds,preview.curves||d.motionCurves,changes);
    else if(preview&&o.components.splineFollower?.enabled&&o.components.splineFollower.path&&o.components.splineFollower.path===preview.o.components.splineFollower?.path)
     evaluate(o,d,localTime(d,Math.max(0,preview.elapsed-age)),d.motionCurves,changes)
   }else{
    const start=starts.get(o.id)??(d.trigger==='On start'?0:null);
    if(start!==null){
     const hz=activation.rate(o);
     const clock=hz?Math.floor((time-start)*hz)/hz:time-start;
     const elapsed=game.propertyTime?.(o,clock-age,mode,age)??clock-age;
     evaluate(o,d,localTime(d,Math.max(0,elapsed)),d.motionCurves,changes)
    }
   }
  }
  if(!changes.size&&!followers)return;
  const visited=new Set();
  function visit(o){
   if(visited.has(o))return;
   visited.add(o);
   const parent=objects.get(o.parent);
   if(parent)visit(parent);
   const follower=o.components.splineFollower;
   const path=follower?.enabled&&objects.get(follower.path);
   const bound=!activation.blocked(o,'animation')&&path?.components.motionSpline?.enabled&&!hiddenObjects.has(path);
   if(!changes.has(o)&&!output.has(parent)&&!bound)return;
   const base=scripted.get(o)||o;
   const pose={...o,pos:[...base.pos],rot:[...base.rot],scale:[...base.scale]};
   if(o.components.light)pose.components={...o.components,light:{...o.components.light}};
   if(o.components.probe)pose.components={...pose.components,probe:{...o.components.probe}};
   if(o.components.cinematicCamera)pose.components={...pose.components,cinematicCamera:{...o.components.cinematicCamera}};
   if(bound){
    visit(path);
    const f={...follower,offset:[...follower.offset]};
    pose.components={...pose.components,splineFollower:f};
    for(const [p,v] of changes.get(o)||[])if(p.follower){
     p.write(pose,clamp(v.value+(v.offset?p.read(pose):0),p.min,p.max))
    }
    motionSpline.follow(pose,output.get(path)||path,f)
   }else if(output.has(parent))relativePose(pose,scripted.get(parent)||parent,output.get(parent));
   for(const [p,v] of changes.get(o)||[]){
    if(p.follower)continue;
    p.write(pose,clamp(v.value+(v.offset?p.read(pose):0),p.min,p.max))
   }
   // Apply the same project pose adjustment to the visible frame and FX history.
   game.adjustPose?.(o,pose,mode,age);
   output.set(o,pose)
  }
  for(const o of targets)visit(o)
 }
 function draw(){
  poses.clear();
  const motion=mode==='edit'?(game.animationPreview?.()||preview):null;
  if(!window.ivyParticles?.active&&!followers&&!emitters.length&&(!owners.length||mode==='edit'&&!motion))return;
  const scripted=new Map(),hidden=new Set();
  for(const e of staticInstances){
   if(e.pose)scripted.set(e.object,e.pose);
   if(e.presentationHidden)hidden.add(e.object)
  }
  samplePoses(0,poses,scripted,objects.values(),motion);
  window.ivyParticles?.sample(poses,scripted,hidden,motion,(o,age)=>{
   const history=new Map();
   samplePoses(age,history,scripted,[o],motion);
   return history.get(o)||scripted.get(o)||o
  });
  if(emitters.length)ivyTrails.sample(emitters,hidden,poses,scripted,motion,age=>{
   const history=new Map();
   samplePoses(age,history,scripted,emitters,motion);
   return history
  });
  for(const entry of staticInstances){
   const pose=poses.get(entry.object);
   if(pose&&!entry.batchInfo)worldPanels.setPose(entry,pose)
  }
 }
 function present(dt){
  const moving=!!game.present||vehicles.moving||followers||owners.length>0&&(mode!=='edit'||!!preview||!!game.animationPreview);
  if(moving||wasMoving)worldPanels.begin();
  wasMoving=moving;
  game.present?.(dt,mode);
  vehicles.present();
  draw()
 }
 return {properties,options,defaultCurve,modes,validate,bind,reset,restart,present,advance,scrub,togglePreview,clearPreview,duration,
  get preview(){return preview},pose:o=>poses.get(o)||o}
})();
