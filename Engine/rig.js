'use strict';
// glTF 2.0 binary subset. Column-major transforms, local TRS, skinning in model space.
const identity=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
function product(a,b){
 const out=[];
 for(let i=0;i<16;i+=4)for(let j=0;j<4;j++)out.push(a[j]*b[i]+a[j+4]*b[i+1]+a[j+8]*b[i+2]+a[j+12]*b[i+3]);
 return out
}
function trs([tx,ty,tz],[x,y,z,w],[a,b,c]){
 return [a*(1-2*(y*y+z*z)),a*2*(x*y+z*w),a*2*(x*z-y*w),0,
 b*2*(x*y-z*w),b*(1-2*(x*x+z*z)),b*2*(y*z+x*w),0,
 c*2*(x*z+y*w),c*2*(y*z-x*w),c*(1-2*(x*x+y*y)),0,tx,ty,tz,1]
}
function blendVec(a,b,t){
 const q=a.length===4,sign=q&&a.reduce((v,x,i)=>v+x*b[i],0)<0?-1:1;
 const out=Array.from(a,(x,i)=>x+(sign*b[i]-x)*t);
 return q?out.map(x=>x/(hypot(...out)||1)):out
}
function decodeBundledGLB(encoded){
 if(typeof Uint8Array.fromBase64==='function')return Uint8Array.fromBase64(encoded).buffer;
 const raw=atob(encoded),bytes=new Uint8Array(raw.length);
 for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
 return bytes.buffer
}
function parseRig(bytes,staticOnly=false){
 const data=new DataView(bytes),u=i=>data.getUint32(i,true),start=28+u(12);
 if(u(0)!==0x46546c67||u(4)!==2||u(8)!==bytes.byteLength||u(start-4)!==0x004e4942)throw Error('Expected binary GLB 2');
 const doc=JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,20,u(12))));
 if(doc.nodes.length>1024||doc.buffers.length!==1||doc.extensionsRequired?.length)throw Error('Unsupported model or extension');
 if(staticOnly&&(doc.skins?.length||doc.animations?.length))throw Error('For animated assets use Import GLB under Characters');
 const cache=new Map();
 function read(id){
 if(cache.has(id))return cache.get(id);
 const a=doc.accessors[id],v=doc.bufferViews[a.bufferView],n={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16}[a.type];
 const Type={5121:Uint8Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array}[a.componentType];
 if(!Type||!n||a.sparse||a.count>500000)throw Error('Unsupported accessor');
 let stride=v.byteStride||n*Type.BYTES_PER_ELEMENT,offset=start+(v.byteOffset||0)+(a.byteOffset||0);
 const flat=new Type(bytes,offset,((a.count-1)*stride)/Type.BYTES_PER_ELEMENT+n);
 const norm=a.normalized?2**(8*Type.BYTES_PER_ELEMENT)-1:1;
 // Preserve ordinary arrays for animation and mesh consumers. Avoid a
 // temporary typed view and iterator for each vertex or animation key.
 const array=new Array(a.count),step=stride/Type.BYTES_PER_ELEMENT;
 for(let i=0;i<a.count;i++){
  const row=array[i]=new Array(n),j=i*step;
  for(let k=0;k<n;k++)row[k]=flat[j+k]/norm
 }
 cache.set(id,array);return array
 }
 const nodes=doc.nodes,clips=[],meshes=[],parent=[],rest=nodes.map(n=>({translation:n.translation||[0,0,0],rotation:n.rotation||[0,0,0,1],scale:n.scale||[1,1,1]}));
 let triangleCount=0;
 nodes.forEach((n,i)=>{
 for(const child of n.children||[])parent[child]=i;
 if(n.mesh===undefined)return;
 const skin=doc.skins?.[n.skin],bind=skin?.inverseBindMatrices!=null?read(skin.inverseBindMatrices):null;
 for(const m of doc.meshes[n.mesh].primitives){
 if((m.mode??4)!==4)throw Error('Triangles only');
 const attr=m.attributes,points=read(attr.POSITION),idx=m.indices==null?points.map((_,i)=>i):read(m.indices).flat();
 triangleCount+=idx.length/3;
 if(triangleCount>120000||idx.length%3||idx.some(k=>k<0||k>=points.length))throw Error('Use a lower triangle count or check indices');
 const color=attr.COLOR_0!=null?read(attr.COLOR_0):null,base=doc.materials?.[m.material]?.pbrMetallicRoughness?.baseColorFactor||[1,1,1];
 const colors=staticOnly?null:points.map((_,j)=>[0,1,2].reduce((x,k)=>x*256+Math.round(255*Math.pow(clamp((color?.[j][k]??1)*base[k],0,1),1/2.2)),0));
 const joints=skin?read(attr.JOINTS_0):null,weights=skin?read(attr.WEIGHTS_0):null;
 if(skin&&joints.some(row=>row.some(k=>k>=skin.joints.length)))throw Error('Invalid joint');
 const surface=staticOnly?{uv:attr.TEXCOORD_0==null?null:read(attr.TEXCOORD_0),normals:attr.NORMAL==null?null:read(attr.NORMAL),material:doc.materials?.[m.material]||{}}:null;
 meshes.push({i,points,idx,colors,normals:!staticOnly&&attr.NORMAL!=null?read(attr.NORMAL):null,skin,bind,joints,weights,surface,coords:points.map(()=>[0,0,0])})
 }
 });
 if(!meshes.length)throw Error('No mesh');
 for(let a of doc.animations||[]){
 let duration=0;
 let tracks=a.channels.filter(c=>c.target.path!=='weights').map(c=>{
 const sam=a.samplers[c.sampler],times=read(sam.input).flat(),values=read(sam.output);
 if(sam.interpolation==='CUBICSPLINE')throw Error('Bake curves to LINEAR');
 duration=Math.max(duration,times.at(-1));
 return {sample:t=>{
 let lo=0,hi=times.length-1;
 while(hi-lo>1){const mid=(lo+hi)>>1;if(times[mid]<=t)lo=mid;else hi=mid}
 if(t>=times[hi])return values[hi];
 if(sam.interpolation==='STEP'||t<=times[lo])return values[lo];
 return blendVec(values[lo],values[hi],(t-times[lo])/(times[hi]-times[lo]))
 },index:c.target.node,path:c.target.path}
 });
 clips.push({name:a.name||'Action '+(clips.length+1),tracks,duration})
 }
 function solve(layers,poseOnly=false,capture=null,adjust=null){
 const pose=rest.map(x=>({...x})),transforms=[],visiting=new Set();
 for(const [clip,t,mixAmount,mask] of layers)if(clip&&mixAmount>0){
 for(const {index,path,sample} of clip.tracks){
 if(mask&&!mask.has(index))continue;
 const node=pose[index];node[path]=blendVec(node[path],sample(t*clip.duration),mixAmount)
 }}
 if(adjust)adjust(pose);
 function world(i){
 if(transforms[i])return transforms[i];
 if(visiting.has(i))throw Error('Cyclic rig');visiting.add(i);
 let a=pose[i],local=nodes[i].matrix||trs(a.translation,a.rotation,a.scale);
 return transforms[i]=parent[i]===undefined?local:product(world(parent[i]),local)
 }
 nodes.forEach((_,i)=>world(i));
 if(capture)capture(pose,transforms);
 if(poseOnly)return transforms;
 for(let m of meshes){
 const matrices=m.skin?m.skin.joints.map((j,k)=>product(world(j),m.bind?.[k]||identity)):[world(m.i)];
 for(let j=0;j<m.points.length;j++){
 const pos=m.points[j],out=m.coords[j];out.fill(0);
 for(let k=0;k<(m.skin?4:1);k++){
 const weight=m.skin?m.weights[j][k]:1;if(!weight)continue;
 const mat=matrices[m.skin?m.joints[j][k]:0];
 for(let h=0;h<3;h++)out[h]+=weight*(mat[h]*pos[0]+mat[4+h]*pos[1]+mat[8+h]*pos[2]+mat[12+h])
 }
 }
 }
 return transforms
 }
 const transforms=solve([]);
 if(staticOnly)return {doc,start,meshes,transforms,triangleCount};
 let min=Infinity,max=-Infinity;
 for(let m of meshes)for(let v of m.coords){min=Math.min(min,v[1]);max=Math.max(max,v[1])}
 if(!(max>min))throw Error('Check upright axis');
 return {solve,meshes,clips,nodes,parent,rest,min,scale:1.95/(max-min),triangleCount,skeletonId:doc.asset?.extras?.skeleton}
}
const rigReady=startupProfile.span('Default character decode and parse');
const originalRig=parseRig(decodeBundledGLB(vikingBytes));
rigReady();
const skeletonAssets=new Map([[humanoidDefinition.id,humanoidDefinition]]);
const characterModels=new Map([['Viking',originalRig]]);
function registeredRig(source){
 if(!characterModels.has(source)&&Object.hasOwn(humanoidMeshes,source)){
  const model=parseRig(decodeBundledGLB(humanoidMeshes[source].bytes));
  characterModels.set(source,model)
 }
 return characterModels.get(source)||originalRig
}
const skeletonBindings=new WeakMap();
function skeletonBinding(model){
 model=model.base||model;
 if(skeletonBindings.has(model))return skeletonBindings.get(model);
 const asset=skeletonAssets.get(model.skeletonId),names=new Map(model.nodes.map((v,i)=>[v.name,i]));
 const roles=new Map();
 for(const bone of humanoidDefinition.joints){
  const index=names.get(bone.name);
  if(index!==undefined)roles.set(bone.role,index)
 }
 const binding={asset,names,roles};
 skeletonBindings.set(model,binding);return binding
}
function jointIndex(model,key){
 return key.joint?skeletonBinding(model).names.get(key.joint):key.bone
}
let rig=originalRig,importedRig=null;
function syncPlayerRig(){
 const player=spawn('player');
 const model=importedRig||registeredRig(player?.components.skeletal.source);
 if(rig===model)return;
 rig=model;modelMenu(player?.components.skeletal.source||game.character)
}
let previewClock=0;
function advanceClip(dt){
 const clip=rig.clips[+$('#clip').value];
 if(clip&&clip.duration){
 if(paused){
 if(dt>0){p.scrub=(p.scrub+dt*p.cadence/clip.duration)%1;sync()}
 previewClock=p.scrub;
 }else previewClock=(previewClock+dt*p.cadence/clip.duration)%1;
 }
}
$('#clip').onchange=()=>{previewClock=0;if(paused){p.scrub=0;sync()}};

// Playback is per actor. Geometry is shared across instances and passes.
const animatorStates=new WeakMap();
let actorPreview=null;
const authoredModels=new WeakMap(),layerMasks=new WeakMap();
function actorRig(o){
 const base=(o.type==='player'&&importedRig)||registeredRig(o.components.skeletal.source),custom=o.components.animator.custom;
 if(!custom?.length)return base;
 const cached=authoredModels.get(custom);
 if(cached?.base===base)return cached;
 const model={...base,base,clips:base.clips.slice()};
 for(const data of custom){
  const source=base.clips.find(c=>c.name===data.source);
  if(!source)continue;
  const tracks=source.tracks.map(track=>({...track,sample:t=>track.sample(t*source.duration/data.duration)}));
  const groups=new Map();
  for(const key of data.keys){
   const index=jointIndex(base,key);
   if(!base.nodes[index])continue;
   if(!groups.has(index))groups.set(index,[]);
   groups.get(index).push(key)
  }
  for(const [index,keys] of groups){
   keys.sort((a,b)=>a.phase-b.phase);
   const path='rotation';
   const i=tracks.findIndex(track=>track.index===index&&track.path===path);
   if(i>=0)tracks.splice(i,1);
   tracks.push({index,path,sample:t=>{
    const phase=t/data.duration,j=keys.findIndex(k=>k.phase>=phase);
    if(j<=0)return keys[j<0?keys.length-1:0].q;
    const a=keys[j-1],b=keys[j];
    return blendVec(a.q,b.q,(phase-a.phase)/(b.phase-a.phase))
   }})
  }
  model.clips.push({name:data.name,duration:data.duration,tracks,data})
 }
 authoredModels.set(custom,model);return model
}
function layerMask(o,kind){
 if(!kind||kind==='Full')return null;
 const model=actorRig(o),cfg=o.components.animator;
 const root=cfg.maskJoint?skeletonBinding(model).names.get(cfg.maskJoint):cfg.maskRoot;
 let masks=layerMasks.get(model);
 if(!masks||masks.root!==root){
  const start=root!=null&&model.nodes[root]?root:(skeletonBinding(model).roles.get('Spine01')??model.nodes.findIndex(n=>/spine|chest/i.test(n.name)));
  if(start<0)return null;
  const upper=new Set(),lower=new Set();
  function visit(i){upper.add(i);for(const j of model.nodes[i].children||[])visit(j)}
  visit(start);model.nodes.forEach((_,i)=>{if(!upper.has(i))lower.add(i)});
  masks={root,Upper:upper,Lower:lower};layerMasks.set(model,masks)
 }
 return masks[kind]
}
function easeLayer(t){t=clamp(t,0,1);return t*t*(3-2*t)}
function visualScale(o){return animatedCharacter(o)||o.components.gridUnit?o.components.skeletal.scale:1}
function resetAnimator(o){
 if(o)animatorStates.delete(o);
 if(o&&actorPreview?.actor===o)closeTimeline()
}
function animatorState(o){
 let state=animatorStates.get(o);
 if(!state){
  state={clock:0,cycle:0,move:0,run:0};
  animatorStates.set(o,state)
 }
 return state
}
function advanceAnimator(o,distance,dt,cadence,startX,startZ){
 if(!o||o.components.skeletal.source==='Training thrall'||dt<=0)return;
 const cfg=o.components.animator,state=animatorState(o);
 if(!healthOf(o)){
  const clip=motionClip(o,'death'),previous=state.death??0;
  state.death=Math.min(1,previous+dt*cfg.rate/(clip?.duration||.34));
  if(previous<1)crossNotifies(o,clip,previous||-.000001,state.death);
  return
 }
 const speed=state.speed=distance/dt;
 if(o.components.snowResponse)surfaceTracks.response(o,dt,state);
 const step=cfg.blend?dt/cfg.blend:1;
 const approach=(value,goal)=>value+clamp(goal-value,-step,step);
 state.move=approach(state.move,clamp(speed/cfg.walkSpeed,0,1));
 state.run=approach(state.run,clamp((speed-cfg.walkSpeed)/(cfg.runSpeed-cfg.walkSpeed),0,1));
 const rate=cfg.rate*cadence;
 state.clock+=dt*rate;
 const walk=motionClip(o,'walk'),run=motionClip(o,'run')||walk;
 const stride=(walk?.duration||1)*cfg.walkSpeed*(1-state.run)+(run?.duration||.63)*cfg.runSpeed*state.run;
 const previous=state.cycle,cycles=distance*rate/Math.max(.05,stride);
 state.cycle=(previous+cycles)%1;
 state.blendSpeed=state.move*cfg.walkSpeed+state.run*(cfg.runSpeed-cfg.walkSpeed);
 if(o.components.surfaceInteractor?.enabled){
  surfaceTracks.wade(o);
  if(cycles>0)surfaceTracks.step(o,state,previous,cycles,startX,startZ)
 }
 tickMotion(o,state,dt,rate,previous,cycles)
}
function motionClip(o,key){
 const model=actorRig(o),name=o.components.animator[key];
 return (name&&model.clips.find(c=>c.name===name))||model.clips.find(c=>c.name.toLowerCase().includes(key))
}
function advanceActorPreview(dt){
 if(!actorPreview)return false;
 const {actor,clip}=actorPreview;
 if(selected()!==actor||actor.components.skeletal.source==='Training thrall'||!actorRig(actor).clips.includes(clip)){
  closeTimeline();return true
 }
 const t=actorPreview;
 if(!t.playing)return false;
 const next=t.phase+dt*t.rate*actor.components.animator.rate/(clip.duration||1);
 if(t.sampleSpeed===null)crossNotifies(actor,clip,t.phase===0&&!t.wrapped?-.000001:t.phase,t.loop?next:Math.min(1,next),true);
 t.wrapped=next>=1;
 t.phase=t.loop?next%1:Math.min(1,next);
 if(t.phase>=1)t.playing=false;
 updateTimeline();return true
}
// Apply additive joint rotations before the normal hierarchy solve.
function snowPose(o,model,state){
 const c=o.components.snowResponse;
 if(!c?.enabled||!c.gait||!snowPack||mode==='edit'||!state.snowBlend||state.death!==undefined||state.cast)return null;
 const {roles}=skeletonBinding(model);
 const weight=state.snowBlend*PI/360;
 return pose=>{
  function tilt(role,degrees){
   const joint=pose[roles.get(role)];
   if(!joint)return;
   const [x,y,z,w]=joint.rotation,s=sin(degrees*weight),k=cos(degrees*weight);
   joint.rotation=[x*k+w*s,y*k+z*s,z*k-y*s,w*k-x*s]
  }
  const stride=cos((state.cycle-(o.components.surfaceInteractor?.phase??.32))*tau);
  for(const side of ['Left','Right']){
   const swing=Math.max(0,side==='Left'?stride:-stride);
   tilt(side+'Thigh',-c.lift*swing);tilt(side+'Shin',c.bend*swing);
   tilt(side+'Foot',(c.lift-c.bend)*swing)
  }
  tilt('Spine01',c.lean)
 }
}
const distantPoses=new WeakMap();
function drawAnimatedActor(o,at,options){
 const rig=actorRig(o),state=animatorState(o);
 const clipFor=name=>rig.clips.find(c=>c.name.toLowerCase().includes(name));
 let layers=motionLayers(o,state);
 if(state.cast){
  const {clip,phase}=state.cast;
  layers.push([clip,phase,easeLayer(Math.min(phase,1-phase)*8),layerMask(o,state.cast.mask)])
 }
 if(options.airborne&&!state.cast?.kind)layers.push([clipFor('jump'),clamp(.5-options.verticalSpeed/(p.jump*2),0,1),1]);
 if(state.reaction>0){
  const hit=motionClip(o,'hit'),phase=1-state.reaction/.28;
  if(hit)layers.push([hit,phase,Math.sin(phase*PI)*.85,layerMask(o,'Upper')])
 }
 if(state.death!==undefined){
  layers=motionLayers(o,state);
  const death=motionClip(o,'death');
  if(death)layers.push([death,state.death,easeLayer(state.death*10)])
 }else if(options.preview)layers=[[options.preview,options.previewTime,1]];
 if(mode==='edit'&&actorPreview?.actor===o){
  const {clip,phase,sampleSpeed}=actorPreview;
  layers=sampleSpeed==null?[[clip,phase,1]]:locomotionLayers(o,sampleSpeed,phase,phase)
 }
 const body=visualScale(o)*(options.body??1),flip=options.flip??1;
 const inspecting=isEditor()&&selected()===o&&guides.skeleton;
 const s=rig.scale*body;
 // Keep combat clocks and notifications exact. Reuse only the visual pose.
 const hz=activation.blocked(o,'animation')?-1:activation.rate(o);
 const cache=hz&&!inspecting?distantPoses.get(o):null;
 const reuse=cache&&cache.state===state&&cache.rig===rig&&cache.hz===hz&&cache.time<=time&&(hz<0||time-cache.time<1/hz);
 const transforms=reuse?cache.transforms:rig.solve(layers,true,inspecting?(pose,world)=>inspectPose(o,rig,pose,world,at,s,flip):null,snowPose(o,rig,state));
 if(hz&&!inspecting&&!reuse)distantPoses.set(o,{rig,state,hz,time,transforms});
 if(!hz&&distantPoses.has(o))distantPoses.delete(o);
 if(inspecting&&guides.hideMesh)return null;
 const finish=materialAssets.get(o.components.skeletal.finish)?.params?.color;
 const tint=finish?parseInt(finish.slice(1),16):null;
 const hand=rig.nodes.some(n=>n.name==='Braid')&&transforms[rig.nodes.findIndex(n=>n.name==='HandR')];
 const grip=hand?(x,y,z)=>at(...[0,1,2].map(i=>s*(hand[i]*x+hand[i+4]*y+hand[i+8]*z+hand[i+12]))):null;
 if(snowPack){
  if(o.components.snowCarver?.enabled)surfaceTracks.weapon(o,rig,transforms,at,s,flip,grip);
  if(state.death!==undefined||!healthOf(o)){
   const roles=skeletonBinding(rig).roles;
   surfaceTracks.bodyContact(o,role=>{
    const bone=transforms[roles.get(role)];
    return bone&&at(s*flip*bone[12],s*(bone[13]-rig.min),s*flip*bone[14])
   },body)
  }else if(o.components.surfaceInteractor?.enabled)surfaceTracks.legs(o,rig,transforms,at,s,flip)
 }
 queueSkin(o,rig,transforms,at,s,flip,tint,options.flash);
 if(grip){
 rod(grip(0,-.09,-.19),grip(0,.075,.51),.024,.022,0x693e28);
 rod(grip(0,.075,.42),grip(0,.075,.53),.053,.044,0xa6b6bf);
 rod(grip(0,.08,.49),grip(0,-.13,.54),.05,.122,0x80919c,6);
 }
 const j=rig.nodes.findIndex(n=>n.name==='Chest');
 if(j<0||!rig.nodes.some(n=>n.name==="Braid"))return (x,y,z)=>at(x*body,y*body,z*body);
 const mat=transforms[j];
 return (x,y,z)=>at(...[0,1,2].map(i=>s*(mat[i]*x+mat[i+4]*(y-1.27)+mat[i+8]*z+mat[i+12])))
}
function modelMenu(label){
 if(typeof window.refreshCharacterInspector==='function')window.refreshCharacterInspector();
 const select=$('#clip');select.replaceChildren(new Option('Gameplay','-1'));
 rig.clips.forEach((c,i)=>select.add(new Option(c.name,String(i))));
 $('#modelInfo').textContent=label+' · '+rig.clips.length+' clips · '+rig.triangleCount+' triangles';
 game.reset?.()
}
$('#modelOpen').onclick=()=>$('#modelFile').click();
$('#modelFile').onchange=async e=>{
 try{
 const f=e.target.files[0];if(!f)return;
 if(f.size>24*1024*1024)throw Error('24 MB limit');
 rig=importedRig=parseRig(await f.arrayBuffer());modelMenu(f.name)
 }catch(err){$('#modelInfo').textContent='Cannot load · '+err.message}
 finally{e.target.value=''}
};
$('#modelReset').onclick=()=>{importedRig=null;syncPlayerRig();game.reset?.()};
modelMenu(game.character);
