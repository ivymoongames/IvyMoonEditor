'use strict';
// World-space object poses remain compatible with v3 maps and viewport tools.
// Derive the child's local TRS from the previous frame when a parent changes.
const worldTypes=['landscape','navigation','weather','tilegrid'];
const worldObject=o=>worldTypes.includes(o?.type)||o?.type==='foliage'||o?.type==='spline';
const newId=()=>crypto.randomUUID?.()||'id-'+Date.now()+'-'+Math.random().toString(36).slice(2);
for(const [type,title,group,size] of [
 ['probe','Reflection Probe','Lighting',[.35,.35,.35]],
 ['cinecamera','Cinematic Camera','Gameplay',[.36,.3,.45]],
 ['tilegrid','Tile Grid','World'],['empty','Empty','Primitives'],['sphere','Sphere'],['cube','Cube'],['plane','Plane','Primitives',[1,.01,1]],['cylinder','Cylinder'],['capsule','Capsule','Primitives',[1,2,1]],
 ['point','Point Light','Lighting'],['spot','Spot Light','Lighting'],['landscape','Landscape','World'],['navigation','Navigation Bounds','World'],['weather','Atmosphere','World'],['waypoint','Waypoint','Gameplay']
])catalog[type]=[title,group||'Primitives',size||(['empty','point','spot','waypoint'].includes(type)?[.28,.28,.28]:[1,1,1])];
const meshDetailFields={
 lodMesh:['Distant mesh',''],lodDistance:['LOD switch (m)',0,0,1000],
 cullDistance:['Draw distance (m)',0,0,1000]
};
const componentSchema={
 probe:{enabled:['Enabled',true],radius:['Half extent (m)',4,.1,60],fade:['Edge fade',.2,.01,1],
  specular:['Reflection mix',1,0,1],bounce:['Indirect mix',.6,0,1],projection:['Box projection',true],
  distance:['Capture distance (m)',50,1,250]},
 dataAsset:{},
 propertyAnimation:{},
 trailRenderer:{},
 particleSystem:{},
 ...characterSchema,
 tilegrid:{spacing:['Tile width (m)',1,.25,3],step:['Height step (m)',.25,.05,1],base:['Base height',0,-10,10],seed:['Seed',42,0,999999]},
 backdrop:{color:['Color','#192433']},
 orbitCamera:{projection:['Projection','Match editor','Orthographic','Perspective'],width:['Ortho width (m)',32,2,320],fov:['Horizontal FOV',70,25,120],angle:['Heading',28,-180,180],pitch:['Down angle',48,15,85],distance:['Distance',23,2,80]},
 light:{kind:['Type','point','spot'],color:['Color','#ffad66'],power:['Intensity',6,0,100],range:['Radius (m)',6,.1,60],angle:['Cone half angle',35,1,89],flame:['Flame',false]},
 collider:{width:['Width',1,.01,100],height:['Height',1,.01,100],depth:['Depth',1,.01,100]},
 mesh:{shape:['Geometry','cube','sphere','cylinder','capsule','plane','beam','pillar','crate','barrel','rock','wall','hall']},
 renderer:{cast:['Cast shadows',true],receive:['Receive shadows',true],snow:['Snow cover',false],
  ...meshDetailFields,batching:['Batch opaque copies',true],occluder:['Occluder · solid box',false]},
 landscape:{shape:['Profile','Flat','Valley','Hills','Mountains'],size:['Width / length (m)',60,10,60],height:['Elevation',0,-10,10],amount:['Relief',2,0,8],surface:['Base layer','Snow','Grass','Dirt','Stone','Sand'],blend:['Slope blending',true],decor:['Valley scenery',false],collision:['Collision',true],nav:['Navigation',true]},
 weather:{fog:['Fog density',.029,0,.12],snow:['Snowfall',950,0,2500],day:['Daybreak',.84,0,1]},
 navigation:{width:['Width',60,1,60],depth:['Length',60,1,60],x:['Center X',0,-30,30],z:['Center Z',0,-30,30],radius:['Agent radius',.3,.1,2],height:['Clearance',1.85,.2,5],slope:['Max slope',42,1,85],step:['Step height',.35,.01,2]},
};
// Only the trusted launcher supplies project code. Maps contain values only.
for(const [id,shape] of Object.entries(game.shapes||{})){
 if(Object.hasOwn(catalog,id))throw Error('Duplicate geometry '+id);
 catalog[id]=[shape.title,'Primitives',shape.size];componentSchema.mesh.shape.push(id)
}
const projectComponents={
 vehicleDrive:{title:'Vehicle drive',types:['cube','block','staticmesh'],cycle:true,fields:{
  enabled:['Enabled',true],speed:['Forward m/s',5,.5,15],reverse:['Reverse m/s',3,.5,10],accel:['Acceleration m/s²',6,.5,30],
  brake:['Braking m/s²',10,.5,40],turn:['Steering °/s',95,10,220],radius:['Clearance radius m',1,.2,4],
  seat:['Driver height m',.7,0,3],reach:['Boarding range m',2.4,.5,8],board:['Board key','KeyV','KeyE','KeyB','KeyX']
 }},
 snowBlade:{title:'Snow blade',types:['cube','block','staticmesh'],fields:{
  enabled:['Enabled',true],width:['Cut width m',2,.25,8],rate:['Collection kg/s',90,1,1500],cut:['Compact layer cut m',0,0,1.5]
 }},
 snowCarver:{title:'Snow Carver',types:['empty','staticmesh','cube','sphere','cylinder','capsule','block','barrel','crate','logstack','player','target'],text:['joint'],fields:{
  enabled:['Enabled',true],joint:['Bone or Self','Self'],x:['Start X (m)',0,-10,10],y:['Start Y (m)',.1,-10,10],z:['Start Z (m)',0,-10,10],
  endX:['End X (m)',0,-10,10],endY:['End Y (m)',.1,-10,10],endZ:['End Z (m)',0,-10,10],
  radius:['Radius (m)',.18,.04,1],pressure:['Pressure',1,.05,2],range:['Range (m)',20,1,80]
 }},
 snowResponse:{title:'Snow Response',types:['player','target'],fields:{
  enabled:['Enabled',true],coat:['Snow on clothing',true],amount:['Coverage',.78,0,1],height:['Max height (m)',1.25,.1,3],
  stick:['Pickup time (s)',.6,.05,8],melt:['Melt time (s)',14,.1,120],color:['Snow tint','#d4e7fa'],
  gait:['High steps',true],fullDepth:['Full lift depth (m)',.56,.05,1.5],lift:['Knee lift (degrees)',29,0,65],bend:['Shin bend (degrees)',42,0,90],lean:['Lean (degrees)',7,0,25]
 }},
 wind:{title:'Wind',types:['weather'],fields:{
  enabled:['Enabled',true],heading:['Heading (degrees)',35,-360,360],speed:['Speed (m/s)',1.4,0,15],gust:['Gust (m/s)',2.8,0,18],period:['Gust cycle (s)',7,.5,120],snowDrift:['Snow drift',.55,0,2],mobile:['Mobile snowfall (%)',50,0,100]
 }},
 environmentAudio:{title:'Environment Audio',types:['weather'],fields:{
  enabled:['Enabled',true],wind:['Wind gain',.12,0,1],step:['Footsteps',.28,0,1],land:['Landings',.5,0,1],range:['Hearing range (m)',16,1,80],snow:['Snow cutoff (Hz)',1650,100,8000],hard:['Stone cutoff (Hz)',3400,100,8000],soft:['Soil cutoff (Hz)',670,100,8000]
 }},
 weatherVolume:{title:'Weather Volume',types:['empty'],text:['mist','flakes'],defaultMissing:['followSnow'],fields:{
  followSnow:['Follow snow depth',true],
  enabled:['Enabled',true],width:['Width (m)',9,.1,120],depth:['Length (m)',7,.1,120],height:['Height (m)',2,.1,40],range:['View distance (m)',26,1,120],
  mist:['Ground mist event','Weather.Mist'],flakes:['Spindrift event','Weather.Snow'],fog:['Mist intensity',.8,0,3],snow:['Spindrift intensity',1,0,3],interval:['Burst interval (s)',.25,.05,10],mobile:['Mobile rate (%)',50,0,100]
 }},
 vegetation:{title:'Vegetation',types:['staticmesh','foliage'],text:['event'],fields:{
  enabled:['Enabled',true],sway:['Trunk sway',.5,0,3],flex:['Branch flex',.75,0,3],flutter:['Tip flutter',.5,0,3],bend:['Contact bend (m)',.4,0,2],radius:['Contact radius (m)',.85,.1,4],
  cover:['Snow on layer',true],load:['Initial snow',.77,0,1],fill:['Refill (s)',16,0,240],shed:['Gust threshold (m/s)',3,0,40],loss:['Shed fraction',.35,0,1],event:['Clump event','Weather.Clumps'],
  trunk:['Layer trunk diameter (m)',.34,0,5],mobile:['Mobile LOD range (%)',65,10,100]
 }},
 surfaceInteraction:{title:'Surface Interaction',types:['landscape'],integers:['steps','cells','mobileCells','history','mobileHistory'],
  defaultMissing:['snowDetail','snowSmooth','gpu','mobileGPU','burial','churn','pack','snowLine','snowFade','trailWidth','packDown','bank','deform','impact','cells','mobileCells','history','mobileHistory','recovery','refill','rim','ice','effects','stepEvent','landEvent','walkFX','runFX','landFX','threshold'],
  text:['stepEvent','landEvent'],fields:{
  enabled:['Enabled',true],coverage:['Coverage','Snow layer','All terrain'],
  desktop:['Desktop map','2048','1024','4096'],mobile:['Mobile map','1024','512','2048'],
  depth:['Print depth (m)',.055,0,.12],normal:['Normal strength',.88,0,2],darken:['Compaction tint',.27,0,.8],
  parallax:['Parallax',.78,0,1],steps:['Trace steps',8,2,16],shadow:['Self-shadow',.65,0,1],
  detail:['Detail range (m)',10,1,40],distance:['Track visibility (m)',26,2,100],
  rim:['Raised rim',.65,0,2],ice:['Ice sheen',.55,0,1],
  deform:['Displace geometry',false],
  snowDetail:['Snow subdivisions',true],snowSmooth:['Snow smoothing',.8,0,1],
  pack:['Snow depth (m)',0,0,1.5],snowLine:['Start elevation (m)',-20,-20,20],snowFade:['Elevation fade (m)',.35,.01,5],
  trailWidth:['Trail width (m)',.82,.4,2],packDown:['Trail compression',.83,0,1],bank:['Bank height (m)',.09,0,.35],churn:['Edge breakup',.72,0,1],
  gpu:['GPU displacement',false],mobileGPU:['Mobile GPU displacement',false],burial:['Fresh snow to bury (m)',.065,.005,.5],
  impact:['Extra landing depth',.36,0,1],cells:['Desktop detail cells',80,0,192],mobileCells:['Mobile detail cells',28,0,96],
  history:['Desktop prints',256,2,1024],mobileHistory:['Mobile prints',96,2,512],recovery:['Recovery (s, 0 holds)',0,0,900],refill:['Snowfall refill rate',1,0,10],
  effects:['Emit contact events',true],stepEvent:['Step event','Surface.Step'],landEvent:['Landing event','Surface.Land'],
  walkFX:['Walk intensity',.65,0,3],runFX:['Run intensity',1.2,0,3],
  landFX:['Landing intensity',1.5,0,3],threshold:['Min landing (m/s)',2,.1,20]
 }},
 surfaceInteractor:{title:'Surface Interactor',types:['player','target'],text:['left','right'],defaultMissing:['body','bodyRadius','bodyImpact'],fields:{
  body:['Carve on fall',true],bodyRadius:['Torso radius (m)',.32,.12,.65],bodyImpact:['Fall powder',1.45,0,3],
  enabled:['Enabled',true],left:['Left foot bone','FootL'],right:['Right foot bone','FootR'],
  phase:['Right plant phase',.32,0,1],length:['Boot length (m)',.35,.1,.8],width:['Boot width (m)',.155,.05,.5],
  pressure:['Pressure',1,0,1],tread:['Tread grooves',.28,0,1],tolerance:['Ground tolerance (m)',.1,.01,.3]
 }},
 activationRange:{title:'Activation Range',fields:activation.fields,types:Object.keys(catalog).filter(t=>!worldTypes.includes(t)&&!['directional','skylight','postprocess','cinecamera','probe'].includes(t))},
 cinematicCamera:{title:'Cinematic Camera',types:['player','cinecamera'],fields:cinemaFields,
  references:{source:'cinematicCamera',focusTarget:'transform'}},
 screenUI:{title:'Screen UI',types:['empty'],text:['text','binding','eyebrow','description'],textLimits:{description:360},references:{target:'screenUI'},
  defaultMissing:['startHidden','click','target','columns','gap','eyebrow','description'],integers:['columns','gap','x','y','width','height','pivotX','pivotY','order','fontSize'],fields:{
  kind:['Widget','Text','Button','Panel','Canvas','Playback','Screen'],columns:['Grid columns (0 auto)',0,0,12],gap:['Spacing',10,0,80],
  startHidden:['Start hidden',false],click:['On click','Send event','Toggle','Show','Hide','Screen action'],target:['Target',''],
  anchor:['Anchor','Center','Top left','Top','Top right','Left','Right','Bottom left','Bottom','Bottom right'],
  x:['Offset X',0,-4096,4096],y:['Offset Y',0,-4096,4096],
  width:['Width',180,24,4096],height:['Height',40,20,2160],
  pivotX:['Pivot X (%)',50,0,100],pivotY:['Pivot Y (%)',50,0,100],order:['Draw order',0,0,999],
  text:['Text','Label'],eyebrow:['Kicker','{eyebrow}'],description:['Description','{description}'],binding:['Binding / event','Unbound'],color:['Text color','#fff1ce'],
  fontSize:['Font size',16,9,96],align:['Alignment','Center','Left','Right'],backdrop:['Background',false],tint:['Fill','#10212b']
 }},
 ...game.components
};
for(const [key,spec] of Object.entries(projectComponents)){
 if(Object.hasOwn(componentSchema,key))throw Error('Duplicate component '+key);
 for(const curve of Object.values(spec.curves||{}))animationCurve.validate(curve.keys,curve);
 componentSchema[key]=spec.fields
}
function component(kind,values={}){
 return {...Object.fromEntries(Object.entries(componentSchema[kind]).map(([k,a])=>[k,a[1]])),...values}
}
function entity(type,pos=[0,0,0]){
 return {type,id:newId(),name:catalog[type][0],pos,rot:[0,0,0],scale:[1,1,1],visible:true,locked:false,solid:false,components:{}}
}
function installComponents(o){
 if(actor(o))return installCharacter(o);
 if(o.components)return;
 const c=o.components={};
 if(worldObject(o))c[o.type]=component(o.type);
 else if(o.type==='cinecamera'){c.cinematicCamera=component('cinematicCamera');o.solid=false}
 else if(o.type==='probe'){c.probe=component('probe');o.solid=false}
 else if(['point','spot'].includes(o.type)){c.light=component('light',{kind:o.type});o.solid=false}
 else if(['empty','waypoint'].includes(o.type))o.solid=false;
 else if(!actor(o)&&!lightingObject(o)){
  c.renderer=component('renderer');
  if(!['staticmesh','logstack'].includes(o.type))c.mesh=component('mesh',{shape:o.type==='block'?'cube':o.type});
  let [width,height,depth]=meshSize(o);
  if(o.type==='hall')width=depth=8;
  c.collider=component('collider',{width,height,depth})
 }
}
function worldItem(type,values){
 const o=entity(type);o.components[type]=component(type,values);
 if(type==='tilegrid'){
  const g=o.components.tilegrid;g.size??=16;g.cells??=tileGrid.generate(g.size,g.seed)
 }
 return o
}
function addTorches(s,hall){
 for(const sign of [-1,1]){
  const t=entity('point',transform(hall,[sign*1.5,1.7,4.8]));
  t.name=sign<0?'Left torch':'Right torch';t.parent=hall.id;
  t.components.light=component('light',{flame:true,power:3,range:7,color:'#ff9c55'});
  s.objects.push(t)
 }
}
function migrateWorld(s){
 if(!s.worldVersion){
  for(const hall of s.objects.filter(o=>o.type==='hall'))addTorches(s,hall);
  s.objects.push(worldItem('landscape',{shape:'Valley',decor:true}),worldItem('navigation'),worldItem('weather',{day:p.dawn,fog:p.fog,snow:p.snow}));
  s.worldVersion=1
 }
 migrateGridUnits(s);migrateFoliage(s);validateCurves(s);
 if(s.worldVersion!==1||worldTypes.some(t=>s.objects.filter(o=>o.type===t).length>1))throw Error('Invalid world settings');
 const byId=new Map(s.objects.map(o=>[o.id,o]));
 const hasWaypoints=s.objects.some(o=>o.type==='waypoint');
 for(const o of s.objects){
 let componentKey='';
 try{
  if(o.layers&&Object.values(o.layers).some(k=>typeof k!=='string'||!k.startsWith('finish:')))throw Error('Invalid layer assignment');
  if(o.materials&&Object.values(o.materials).some(v=>typeof v?.asset!=='string'||!Number.isInteger(v.index)||v.index<0))throw Error('Invalid slot');
  if(o.pointPauses!==undefined&&(!Array.isArray(o.pointPauses)||o.pointPauses.some(v=>
   (v?.waypoint!==undefined?(!safeName(v.waypoint)||v.spline!==undefined||v.index!==undefined):
    (!safeName(v?.spline)||!Number.isInteger(v.index)||v.index<0||v.index>=128))||
   !Number.isFinite(v.seconds)||v.seconds<0||v.seconds>60)))throw Error('Invalid patrol pause');
  if(o.patrolSpline!==undefined&&!safeName(o.patrolSpline))throw Error('Invalid patrol spline');
  if(o.useAllWaypoints!==undefined&&typeof o.useAllWaypoints!=='boolean')throw Error('Invalid waypoint mode');
  if(o.routeIds&&(!Array.isArray(o.routeIds)||!o.routeIds.every(safeName)))throw Error('Invalid patrol route');
  if(o.prefab&&!safeName(o.prefab))throw Error('Invalid prefab link');
  if(o.prefabPart!==undefined&&!safeName(o.prefabPart))throw Error('Invalid prefab member');
  if(o.prefabLink!==undefined){
   const link=o.prefabLink;
   if(!o.prefab||!link||typeof link.id!=='string'||!Array.isArray(link.base)||!link.base.length||link.base.length>2000||
    link.base.some(v=>!v||!safeName(v.id)||!Object.hasOwn(catalog,v.type)||!v.components||
      ['pos','rot','scale'].some(k=>!Array.isArray(v[k])||v[k].length!==3||!v[k].every(Number.isFinite))))throw Error('Invalid inherited settings')
   for(const member of link.base){
    if(member.scale.some(v=>v<objectScale.min||v>objectScale.max))
     throw Error('Prefab member '+member.id+' · scale must be '+objectScale.min+' to '+objectScale.max)
   }
  }
  if(actor(o))installCharacter(o,hasWaypoints);else installComponents(o);
  if(o.type==='target'&&o.components.movement&&typeof o.components.movement!=='object')throw Error('Invalid movement component');
  if(actor(o)){
   validateMotion(o);
   const {skeletal,animator}=o.components;
   if(o.type==='player'&&!animatedCharacter(o))throw Error('Invalid player mesh');
   if(skeletal.finish!==undefined&&(typeof skeletal.finish!=='string'||!skeletal.finish.startsWith('finish:')))throw Error('Invalid character finish');
   if(animator.runSpeed<=animator.walkSpeed)throw Error('Run speed must exceed walk speed');
   for(const key of ['idle','walk','run','death'])if(animator[key]!==undefined&&
    (typeof animator[key]!=='string'||animator[key].length>256))throw Error('Invalid animation clip')
  }

  if(o.components.orbitCamera){
   const camera=o.components.orbitCamera;
   camera.projection??='Match editor';camera.width??=32;camera.fov??=90
  }
  if(typeof o.components!=='object'||Array.isArray(o.components))throw Error('Invalid components');
  for(const [key,value] of Object.entries(o.components)){
   componentKey=key;
   if(!Object.hasOwn(componentSchema,key)||!value)throw Error('Unknown component');
   if(key==='dataAsset'){
    if(o.type!=='empty')throw Error('Data assets use an Empty root');
    validateDataAsset(value);continue
   }
   if(key==='trailRenderer'){ivyTrails.validate(value);continue}
   if(key==='particleSystem'){ivyParticles.validate(value);continue}
   if(key==='motionSpline'||key==='splineFollower'){motionSpline.validate(o,key,value);continue}
   if(key==='propertyAnimation'){
    if(!window.propertyAnimator)throw Error('Refresh the project with Launch.cmd for Property Animation');
    propertyAnimator.validate(value);continue
   }
   const spec=projectComponents[key];
   if(key==='activationRange'&&(value.mobileOut<value.mobileIn||value.desktopOut<value.desktopIn))throw Error('Deactivation must be at least the activation distance');
   if(spec&&!spec.types.includes(o.type))throw Error('Invalid owner for '+spec.title);
   if(spec?.curves&&Object.hasOwn(value,'motionCurves')){
    const tracks=value.motionCurves;
    if(!tracks||typeof tracks!=='object'||Array.isArray(tracks))throw Error('Invalid motion curves');
    for(const [name,keys] of Object.entries(tracks)){
     if(!Object.hasOwn(spec.curves,name))throw Error('Unknown motion curve');
     animationCurve.validate(keys,spec.curves[name])
    }
   }
   for(const [field,[label,base,min,max,...rest]] of Object.entries(componentSchema[key])){
    if((key==='renderer'||key==='foliage')&&(Object.hasOwn(meshDetailFields,field)||field==='batching'||field==='occluder')){
     if(!Object.hasOwn(value,field))value[field]=base;
     if(field==='lodMesh'){
      if(value[field]!==''&&!meshFilename(value[field]))throw Error('Invalid distant mesh');
      continue
     }
    }
    // Opt-in schema additions for older project maps. Never recreate removed components.
    if(spec?.defaultMissing?.includes(field)&&!Object.hasOwn(value,field))value[field]=base;
    const v=value[field];
    if(spec?.references?.[field]){
     if(v!==''&&!safeName(v))throw Error('Invalid reference '+label);
     continue
    }
    if(spec?.text?.includes(field)){
     if(typeof v!=='string'||!v.trim()||v.length>(spec.textLimits?.[field]??60))throw Error('Invalid '+label);
     continue
    }
    if(spec?.integers?.includes(field)&&!Number.isInteger(v))throw Error('Invalid '+label);
    if(typeof v!==typeof base||(typeof base==='number'&&(!Number.isFinite(v)||v<min||v>max))||
     (typeof base==='string'&&(base.startsWith('#')?!/^#[0-9a-f]{6}$/i.test(v):![base,min,max,...rest].includes(v))))throw Error('Invalid '+label)
   }
  }
  componentKey='';
  if(o.components.gridUnit&&(o.type!=='target'||['moves','actions','climb'].some(k=>!Number.isInteger(o.components.gridUnit[k]))))throw Error('Invalid grid unit');
  if(o.components.tilegrid){
   if(o.type!=='tilegrid'||o.components.tilegrid.size<4||o.components.tilegrid.size>32)throw Error('Invalid grid dimensions');
   tileGrid.validate(o.components.tilegrid)
  }
  if(o.components.backdrop&&o.type!=='weather')throw Error('Backdrop requires atmosphere');
  if(o.components.orbitCamera&&o.type!=='player')throw Error('Orbit camera requires a local player');
  if(worldObject(o)&&!o.components[o.type])throw Error('Missing settings');
  const seen=new Set([o.id]);
  for(let q=o;q.parent;){
   q=byId.get(q.parent);
   if(!q||seen.has(q.id)||worldObject(q)||lightingObject(q)||q.type==='player'||o.type==='player'||worldObject(o)||lightingObject(o))throw Error('Invalid parent');
   seen.add(q.id)
  }
  }catch(error){
   throw objectValidationError(o,componentKey?new Error(componentKey+' · '+error.message,{cause:error}):error)
  }
 }
}
function family(roots,all=scene.objects){
 const ids=new Set(roots.map(o=>o.id)),out=[...roots];
 for(const o of out)for(const child of all)if(child.parent===o.id&&!ids.has(child.id)){out.push(child);ids.add(child.id)}
 return out
}
function relativePose(child,old,next){
 const from=axesFor(old.rot),to=axesFor(next.rot);
 const turn=v=>to.reduce((out,a,i)=>add(out,mul(a,dot(v,from[i]))),[0,0,0]);
 const ratio=next.scale.map((v,i)=>v/old.scale[i]),d=sub(child.pos,old.pos);
 child.pos=to.reduce((out,a,i)=>add(out,mul(a,dot(d,from[i])*ratio[i])),next.pos)
  .map(value=>clamp(value,-1e5,1e5));
 child.scale=child.scale.map((v,i)=>objectScale.limit(v*ratio[i]));
 if(next.rot.some((v,i)=>v!==old.rot[i])){
  const [x,y,z]=axesFor(child.rot).map(turn),flat=hypot(z[0],z[2]);
  child.rot=[atan2(-z[1],flat),flat<1e-7?atan2(-x[2],x[0]):atan2(z[0],z[2]),flat<1e-7?0:atan2(x[1],y[1])].map(v=>v*180/PI)
 }
}
const lastPose=new WeakMap(),hiddenObjects=new WeakSet();
function syncParents(){
 const ids=new Map(scene.objects.map(o=>[o.id,o])),done=new Set();
 function visit(o){
  if(done.has(o))return;
  done.add(o);installComponents(o);
  const parent=ids.get(o.parent);
  if(parent){
   visit(parent);
   const before=lastPose.get(parent);
   if(before&&before.key!==poseKey(parent)&&lastPose.get(o)?.key===poseKey(o))relativePose(o,before,parent)
  }
  if(!o.visible||parent&&hiddenObjects.has(parent)||mode==='edit'&&window.isolatedIds&&!window.isolatedIds.has(o.id)&&!lightingObject(o))hiddenObjects.add(o);else hiddenObjects.delete(o)
 }
 for(const o of scene.objects)visit(o);
 for(const o of scene.objects)lastPose.set(o,{pos:[...o.pos],rot:[...o.rot],scale:[...o.scale],key:poseKey(o)})
}
function poseKey(o){return [...o.pos,...o.rot,...o.scale].join(',')}
function worldSettings(key){const o=spawn(key);return o?.visible?o.components[key]:null}
const localLights=[];
let atmosphere=null;


function primitive(type){
 if(type==='cube')return box([0,.5,0],1,1,1,0xaaaaaa);
 if(type==='plane')return quad([-.5,0,-.5],[-.5,0,.5],[.5,0,.5],[.5,0,-.5],0xaaaaaa);
 if(type==='cylinder')return rod([0,0,0],[0,1,0],.5,.5,0xaaaaaa,32);
 const rows=[];
 for(let j=0;j<=16;j++){
  const angle=PI*j/16;
  for(const y of type==='capsule'&&j===8?[1.5,.5]:[.5+.5*cos(angle)+(type==='capsule'&&j<8?1:0)]){
   const row=Array.from({length:33},(_,i)=>[.5*sin(angle)*cos(i*tau/32),y,.5*sin(angle)*sin(i*tau/32)]);
   const last=rows.at(-1);
   if(last)for(let i=0;i<32;i++)quad(last[i],last[i+1],row[i+1],row[i],0xaaaaaa);
   rows.push(row)
  }
 }
}
function registerShape(type,coarse=false){
 if(!coarse&&materialAssets.has(type))return;
 let m=meshFor(type);
 if(coarse){
  const old=vertices;vertices=[];
  if(type==='grass')m=m.slice(0,36);
  else if(type==='rock'||type==='pebble'){
   const [w,h]=catalog[type][2];rod([0,0,0],[0,h,0],w*.5,w*.18,0x657b8d,4);m=vertices
  }
  vertices=old
 }
 const data=[],smooth=['sphere','capsule'].includes(type);
 for(let i=0;i<m.length;i+=18){
  const [a,b,c]=[0,6,12].map(j=>m.slice(i+j,i+j+3)),normal=unit(cross(sub(b,a),sub(c,a)));
  if(hypot(...normal)<.01)continue;
  const major=normal.map(Math.abs),axis=major.indexOf(Math.max(...major));
  const corners=[a,b,c],angles=corners.map(([x,y,z])=>.5+atan2(z,x)/tau);
  for(const [j,pos] of corners.entries()){
   const [x,y,z]=pos;
   const n=smooth?unit([x,y-clamp(y,.5,type==='sphere'?.5:1.5),z]):type==='cylinder'&&axis!==1?unit([x,0,z]):normal;
   const uv=smooth?[angles[j]+(Math.max(...angles)-Math.min(...angles)>.5&&angles[j]<.5?1:0),1-y/catalog[type][2][1]]:[(axis===0?z:x)+.5,axis===1?z+.5:1-y];
   data.push(...pos,...n,...uv,...m.slice(i+j*6+3,i+j*6+6).map(v=>v**2.2))
  }
 }
 const buf=gl.createBuffer(),arr=new Float32Array(data);
 gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.bufferData(gl.ARRAY_BUFFER,arr,gl.STATIC_DRAW);
 if(coarse)return {...materialAssets.get(type).parts[0],buf,data:arr,count:data.length/11};
 const slot=materialSlot({title:catalog[type][0],prefix:'shape-'+type,images:{},guide:'Procedural surface with tiled UVs.'});
 slot.uvSets.push(surfaceUVs(arr,11));
 materialAssets.set(type,{name:catalog[type][0],slots:[slot],parts:[{slot,data:arr,buf,count:data.length/11,stride:44,base:[1,1,1],factors:[.82,1,1,1]}]});
 if(foliageKinds.includes(type))materialAssets.get(type).coarse=[registerShape(type,true)]
}
function finishMaterial(name,color,rough,metal){
 const slot=materialSlot({title:name,prefix:'finish-'+name,images:{},guide:'Shared finish. UVs come from the assigned mesh.'});
 const asset={name,slots:[slot],finish:true};
 materialAssets.set('finish:'+name,asset);
 slot.channels.find(ch=>ch.key==='metallic').image.getContext('2d').fillStyle='#fff';
 const ch=slot.channels.find(ch=>ch.key==='metallic');ch.image.getContext('2d').fillRect(0,0,1,1);uploadMaterialMap(ch.image,ch.key,ch.id);
 asset.params={color,rough,metal,...surfaceDefaults};slot.effects=asset.params;return asset
}
for(const args of [['Steel','#e4e7ea',.22,1],['Gold','#ffdb86',.25,1],['Matte','#bbbbbb',.85,0],['Timber','#976141',.77,0],['Stone','#787977',.94,0],['Snow','#c3d8eb',.85,0],['Grass','#668445',.95,0],['Dirt','#825c43',.9,0],['Sand','#d5b77f',.88,0]])finishMaterial(...args);
function resolvedSlot(o,asset,i){
 const ref=o.materials?.[i],source=ref&&materialAssets.get(ref.asset),slot=source?.slots[ref?.index];
 if(!slot)return null;
 const part=source.parts?.find(p=>p.slot===slot)||source.partsAt?.(0)[0];
 const params=source.params;
 return {slot,base:params?linearRGB(params.color):part?.base||[1,1,1],factors:params?[params.rough,params.metal,1,1]:part?.factors||[1,1,1,1]}
}
function linearRGB(color){return [1,3,5].map(i=>(parseInt(color.slice(i,i+2),16)/255)**2.2)}
