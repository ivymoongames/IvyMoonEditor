'use strict';
const qaMode=location.search==='?qa', playOnly=location.search==='?play';
catalog.directional=['Directional Light','Lighting',[.35,.35,.35]];
const isSun=o=>o?.type==='directional';
catalog.skylight=['Sky Light','Lighting',[1,1,1]];
catalog.postprocess=['Post Process','Lighting',[1,1,1]];
const globalSetting=o=>worldObject(o)||o?.type==='skylight'||o?.type==='postprocess';
const lightingObject=o=>isSun(o)||globalSetting(o);
const lightingTypes=['directional','skylight','postprocess'];
const bloomDefaults={bloom:false,bloomFXOnly:true,bloomStrength:.6,bloomThreshold:.3,bloomRadius:.55};
// Pitch, heading, sun strength and tint, sky strength and tint, exposure in stops.
const lightingLooks={
 'Default daylight':[-49.68,-51.34,1,'#ffffff',1,'#ffffff',0],
 'Overcast':[-48,-25,.28,'#dce8ff',1.4,'#e7f0ff',.15],
 'Midday':[-74,35,1.35,'#fff9ed',1.05,'#f0f7ff',-.25],
 'Golden Hour':[-14,-70,1.45,'#ffb363',.75,'#ffebdc',.15],
 'Moonlight':[-32,110,.32,'#8abaff',.35,'#91baff',-.6],
 'Firelight':[-9,64,1.65,'#ff802e',.24,'#92b4ff',-.2]
};
function directionalLight(look='Default daylight'){
 const [pitch,yaw,intensity,color]=lightingLooks[look];
 return {type:'directional',id:crypto.randomUUID?.()||'sun-'+Date.now(),name:'Directional Light',pos:[0,2,0],rot:[pitch,yaw,0],scale:[1,1,1],visible:true,locked:false,solid:false,intensity,color,castShadows:true,...shadowDefaults}
}
function lightDefaults(type,look='Default daylight'){
 if(type==='directional')return directionalLight(look);
 const [,,,,intensity,color,exposure]=lightingLooks[look];
 return {type,id:crypto.randomUUID?.()||type+'-'+Date.now(),name:catalog[type][0],
  pos:[0,0,0],rot:[0,0,0],scale:[1,1,1],visible:true,locked:false,solid:false,
  ...(type==='skylight'?{intensity,color,reflections:true,reflectionStrength:1,...skyDefaults}:{exposure,filmic:true,ssao:true,aoStrength:.85,aoRadius:.32,...bloomDefaults,...qualityDefaults,...gradeDefaults,...budgetDefaults})}
}
function applyLighting(look){
 if(lightingTypes.some(type=>spawn(type)?.locked))return toast('Unlock lighting objects before applying a preset');
 mutate(()=>{
  for(const type of lightingTypes){
   const current=spawn(type),defaults=lightDefaults(type,look);
   if(current&&isSun(current)){
    defaults.castShadows=current.castShadows;
    for(const key in shadowDefaults)defaults[key]=current[key]??shadowDefaults[key]
   }
   if(current&&type==='skylight')Object.assign(defaults,{reflections:current.reflections,reflectionStrength:current.reflectionStrength});
   if(current&&type==='skylight')for(const key in skyDefaults)defaults[key]=current[key]??skyDefaults[key];
   if(current&&type==='postprocess')Object.assign(defaults,{ssao:current.ssao,aoStrength:current.aoStrength,aoRadius:current.aoRadius});
   if(current&&type==='postprocess')for(const key in bloomDefaults)defaults[key]=current[key];
   if(current&&type==='postprocess')for(const key in qualityDefaults)defaults[key]=current[key]??qualityDefaults[key];
   if(current&&type==='postprocess')for(const key in gradeDefaults)defaults[key]=current[key]??gradeDefaults[key];
   if(current&&type==='postprocess')for(const key in budgetDefaults)defaults[key]=current[key]??budgetDefaults[key];
   if(current)Object.assign(current,defaults,{id:current.id,name:current.name,pos:current.pos});
   else scene.objects.push(defaults)
  }
  selection=[spawn('directional').id]
 });
 refresh()
}
let mode=qaMode||playOnly?'play':'edit',scene,selection=['crate-4'];
const isEditor=()=>mode!=='play';
const actor=o=>o.type==='player'||o.type==='target';
const spawn=type=>scene.objects.find(o=>o.type===type);
const spawnPos=type=>spawn(type)?.pos||[0,0,0];
const selected=()=>scene.objects.find(o=>o.id===selection.at(-1));
function selectedObjects(){
 const ids=new Set(selection);
 return scene.objects.filter(o=>ids.has(o.id))
}
// A project can start a clean scene draft without changing its gameplay save ID.
const draftRevision=window.ivyManifest?.draftRevision;
const mapKey='ivy.v3.scene'+storageScope+(Number.isSafeInteger(draftRevision)&&draftRevision>0?'.draft'+draftRevision:'')+(qaMode?'.test':'');
const safeName=s=>typeof s==='string'&&/^[a-z0-9 _-]{1,60}$/i.test(s)&&s.trim()===s;
function objectValidationError(o,error){
 return new Error((o?.name||'Unnamed object')+' ['+(o?.id||'missing ID')+'] · '+error.message,{cause:error})
}
function validateTransform(o){
 for(const key of ['pos','rot','scale']){
  const values=o[key];
  if(!Array.isArray(values)||values.length!==3)throw Error(key+' requires three numeric axes');
  const min=key==='scale'?objectScale.min:-1e5,max=key==='scale'?objectScale.max:1e5;
  for(let i=0;i<3;i++){
   const v=values[i];
   if(!Number.isFinite(v)||v<min||v>max)
    throw Error(key+' '+'XYZ'[i]+' = '+String(v)+'. Expected a number from '+min+' to '+max+'.')
  }
 }
}
function validate(s){
 if(!s||s.version!==3||!safeName(s.name)||!Array.isArray(s.objects)||s.objects.length>2000)throw Error('Invalid scene format or size');
 migrateTerrain(s);
 if(s.snowDepth!==undefined){
  if(!s.snowDepth||typeof s.snowDepth!=='object'||Array.isArray(s.snowDepth))throw Error('Invalid landscape snow depth map');
  for(const [key,value] of Object.entries(s.snowDepth)){
   if(!Number.isInteger(+key)||String(+key)!==key||+key<0||+key>=terrainSide**2||!Number.isFinite(value)||value<0||value>1.5)
    throw Error('Landscape snow depth at sample '+key+' must be 0 to 1.5 m')
  }
 }
 if(s.terrain!==undefined&&(!Array.isArray(s.terrain)||s.terrain.length!==terrainSide**2||s.terrain.some(value=>!Number.isFinite(value)||Math.abs(value)>terrainLimit)))throw Error('Invalid terrain heights');
 // Older maps predate editable lights. A saved empty lighting setup stays empty.
 if(s.lightingVersion===undefined){
  if(!s.objects.some(isSun))s.objects.push(directionalLight());
  s.lightingVersion=1
 }
 if(s.lightingVersion===1){
  for(const type of ['skylight','postprocess'])if(!s.objects.some(o=>o.type===type))s.objects.push(lightDefaults(type));
  s.lightingVersion=2
 }
 if(s.lightingVersion!==2||lightingTypes.some(type=>s.objects.filter(o=>o.type===type).length>1))throw Error('Invalid lighting or object count');
 migrateWorld(s);
 let ids=new Set();
 for(let o of s.objects){
 try{
 if(isSun(o)){
  for(const [key,value] of Object.entries(shadowDefaults)){
   if(o[key]===undefined)o[key]=value;
   const range=shadowFields[key];
   if(range?(!Number.isFinite(o[key])||o[key]<range[2]||o[key]>range[3]):typeof o[key]!=='boolean')throw Error('Invalid directional light setting: '+key)
  }
 }
 validateSurface(o);
 if(typeof o.type!=='string'||!Object.hasOwn(catalog,o.type))throw Error('Unknown object type '+o.type);
 if(!safeName(o.id))throw Error('Invalid object ID');
 if(ids.has(o.id))throw Error('Duplicate object ID');
 if(typeof o.name!=='string'||!o.name.trim()||o.name.length>70)throw Error('Object name must contain 1 to 70 characters');
 if(o.type==='skylight'){
  o.reflections??=true;o.reflectionStrength??=1;
  for(const [key,base] of Object.entries(skyDefaults)){
   if(o[key]===undefined)o[key]=base;
   if(!Number.isFinite(o[key])||o[key]<0||o[key]>skyFields[key][2])throw Error('Invalid sky lighting: '+key)
  }
  if(typeof o.reflections!=='boolean'||!Number.isFinite(o.reflectionStrength)||o.reflectionStrength<0||o.reflectionStrength>4)throw Error('Invalid environment reflections')
 }
 if(o.type==='postprocess'){
  for(const [key,base] of Object.entries(budgetDefaults)){
   if(o[key]===undefined)o[key]=base;
   const range=budgetFields[key];
   if(range?(!Number.isFinite(o[key])||o[key]<range[2]||o[key]>range[3]||range[4]>=1&&!Number.isInteger(o[key])):!budgetChoices[key][1].includes(o[key]))throw Error('Invalid performance budget: '+key)
  }
  for(const [key,base] of Object.entries(gradeDefaults)){
   if(o[key]===undefined)o[key]=base;
   const field=gradeFields[key];
   if(field?(!Number.isFinite(o[key])||o[key]<field[2]||o[key]>field[3]):typeof o[key]!=='boolean')throw Error('Invalid cinematic setting: '+key)
  }
  for(const [key,base] of Object.entries(qualityDefaults)){
   if(o[key]===undefined)o[key]=base;
   const range=qualityFields[key];
   if(range?(!Number.isFinite(o[key])||o[key]<range[2]||o[key]>range[3]):!qualityChoices[key][1].includes(o[key]))throw Error('Invalid image quality setting: '+key)
  }
  for(const [key,base] of Object.entries(bloomDefaults)){
   if(o[key]===undefined)o[key]=base;
   if(typeof o[key]!==typeof base||typeof base==='number'&&(!Number.isFinite(o[key])||o[key]<0||o[key]>(key==='bloomStrength'?3:1)))throw Error('Invalid bloom setting')
  }
  o.ssao??=true;o.aoStrength??=.85;o.aoRadius??=.32;
  if(typeof o.ssao!=='boolean'||!Number.isFinite(o.aoStrength)||o.aoStrength<0||o.aoStrength>2||!Number.isFinite(o.aoRadius)||o.aoRadius<.03||o.aoRadius>2)throw Error('Invalid ambient occlusion')
 }
 if(o.type==='postprocess'&&(!Number.isFinite(o.exposure)||Math.abs(o.exposure)>6||typeof o.filmic!=='boolean'))throw Error('Invalid post process');
 if((isSun(o)||o.type==='skylight')&&(!Number.isFinite(o.intensity)||o.intensity<0||o.intensity>8||typeof o.color!=='string'||!/^#[a-f0-9]{6}$/i.test(o.color)||isSun(o)&&typeof o.castShadows!=='boolean'))throw Error('Invalid light');
 if(o.type==='staticmesh'&&(!meshFilename(o.mesh)||!Array.isArray(o.size)||o.size.length!==3||o.size.some(v=>!Number.isFinite(v)||v<=0||v>10000)))throw Error('Invalid static mesh');
 if(['bump','roughness','relief'].some(key=>o[key]!==undefined&&(!Number.isFinite(o[key])||o[key]<0||o[key]>(key==='relief'?4:2))))throw Error('Invalid mesh settings');
 ids.add(o.id);
 validateTransform(o);
 for(const k of ['visible','solid','locked'])if(typeof o[k]!=='boolean')throw Error(k+' must be true or false');
 if(o.scaleLocked!==undefined&&typeof o.scaleLocked!=='boolean')throw Error('Invalid scale lock');
 }catch(error){throw objectValidationError(o,error)}
 }
 if(s.objects.filter(o=>o.type==='player').length>1)throw Error('Only one local player is supported');
 return s
}
// Merge authored UI by stable ID before building the Outliner. A newer
// project revision may introduce widgets, never resurrect previous ones.
function projectUIFrom(map){
 // Legacy lights and post-process objects need not serialize components.
 // Retain only the validated UI templates, independent of the editable map.
 return {name:map.name,screenUIVersion:map.screenUIVersion||0,
  objects:structuredClone(map.objects.filter(o=>o.components?.screenUI))}
}
function missingProjectUI(map,manual=false,source=projectUI){
 if(!source?.objects.length||(!manual&&source.name!==map.name))return [];
 const seen=map.screenUIVersion||0,latest=source.screenUIVersion||0;
 if(!manual&&latest<=seen)return [];
 const ids=new Set(map.objects.map(o=>o.id));
 const incoming=source.objects.filter(o=>!ids.has(o.id)&&
  (manual||(game.screenUIRevision?.(o)??1)>seen));
 const pending=new Map(incoming.map(o=>[o.id,o]));
 function available(o){
  return !o.parent||ids.has(o.parent)||pending.has(o.parent)&&available(pending.get(o.parent))
 }
 return incoming.filter(available)
}
function mergeProjectUI(map,manual=false,source=projectUI){
 const incoming=missingProjectUI(map,manual,source);
 if(!incoming.length)return map;
 const draft=structuredClone(map);
 const additions=structuredClone(incoming);
 // Keep project branches ahead of scratch widgets in the UI workspace.
 draft.objects.unshift(...additions);
 draft.screenUIVersion=Math.max(map.screenUIVersion||0,source.screenUIVersion||0);
 return validate(draft)
}
function restoreProjectUI(){
 if(mode!=='edit')return;
 const before=scene;
 let next;
 try{next=mergeProjectUI(scene,true)}catch(error){return toast('Could not restore UI: '+error.message)}
 if(next===before)return toast('No missing project UI');
 const count=next.objects.length-before.objects.length;
 backupMap(before,'Before restoring project UI');
 clearIsolation();$('#find').value='';
 scene=next;selection=[next.objects[0].id];rebuild();revealBranch(selected());commit(before);
 window.editorDocks?.open('left');$('#hierarchy').scrollTop=0;
 toast('Restored '+count+' UI objects. Undo reverses this change.')
}
const sceneReady=startupProfile.span('Scene validation and draft restore');
const startupMap=window.ivyStartup||frostvale;
try{scene=validate(structuredClone(startupMap))}
catch(error){
 const failure=new Error('Scene '+(startupMap.name||'(unnamed)')+' · '+error.message,{cause:error});
 // Local file pages can redact an uncaught exception to "Script error."
 startupDiagnostics.scene(failure);
 throw failure
}
const projectUI=window.ivyStartup?projectUIFrom(scene):null;
if(!qaMode)try{
 const raw=localStorage.getItem(mapKey);
 if(raw){
  const draft=JSON.parse(raw);
  // A pre-bloom draft can inherit the project's initial settings once.
  const post=draft.objects.find(o=>o.type==='postprocess');
  if(post&&!post.locked&&post.bloom===undefined&&draft.name===window.ivyStartup?.name){
   const initial=spawn('postprocess');
   if(initial)for(const key in bloomDefaults)if(post[key]===undefined)post[key]=initial[key]
  }
  scene=validate(draft);
  if(mode==='edit'&&window.ivyStartup){
   const before=scene;
   try{
    scene=mergeProjectUI(before);
    if(scene!==before)window.addEventListener('DOMContentLoaded',()=>{
     backupMap(before,'Before project UI upgrade');
     persistDraft('Project UI added to local draft')
    },{once:true})
   }catch(error){
    window.addEventListener('DOMContentLoaded',()=>toast('Kept draft. UI update failed: '+error.message),{once:true})
   }
  }
 }
}catch(error){startupDiagnostics.draft(error)}
sceneReady();
const meshCache=new Map(),placed={buf:gl.createBuffer(),count:0};
let revision=0;
let lights=[];
function meshFor(type){
 if(meshCache.has(type))return meshCache.get(type);
 const old=vertices;vertices=[];
 if(Object.hasOwn(game.shapes||{},type))game.shapes[type].build(tri,quad);
 else if(['cube','sphere','cylinder','capsule','plane'].includes(type))primitive(type);
 else if(type==='hall'){
 buildHall();
 for(let k=0;k<vertices.length;k+=6){vertices[k]+=4;vertices[k+2]+=11.5}
 }else if(type==='logstack'){
 // Only used by the Content thumbnail. The viewport shares a textured GPU mesh.
 for(const {x,y,r,z} of logLayout){
  rod([x,y,-.4],[x,y,z],r,r,0x513526,12);
  rod([x,y,z],[x,y,z+.005],r*.88,r*.88,0xc48c56,12)
 }
 }
 else if(type==='pebble')rod([0,0,0],[0,.13,0],.13,.055,0x657b8d,5);
 else if(type==='grass'){
  for(let i=0;i<7;i++){
   const x=.11*cos(i*2.4),z=.11*sin(i*2.4);
   tri([x-.025,0,z],[1.55*x,.15+.026*i,z*1.6],[x+.025,0,z+.025],i%2?0x81954a:0x65723d)
  }
 }
 else if(type==='barrel'){
 rod([0,0,0],[0,.59,0],.34,.4,wood,12);rod([0,.59,0],[0,1.18,0],.4,.34,wood,12);
 for(let y of [.1,.5,.74,1.06])rod([0,y,0],[0,y+.06,0],.41,.41,0x33333c,12)
 }else if(type==='wall'){
 for(let i=-4;i<=4;i++){let x=i*.333;rod([x,0,0],[x,1.48,0],.17,.17,wood);rod([x,1.48,0],[x,1.7,0],.17,0,snowColor)}
 box([0,.94,.17],3,.12,.08,0x32262a)
 }else if(type==='rock'){
 rod([0,0,0],[.04,.76,-.04],.85,.8,0x52606e,8);rod([.04,.76,-.04],[.17,1.24,.03],.81,.32,snowColor,8)
 }else if(type==='pillar')rod([0,0,0],[0,1,0],.5,.5,0x91a1ae,16);
 else if(type==='beam')box([0,.125,0],3,.25,.25,wood);
 else{
 box([0,.5,0],1,1,1,type==='crate'?0x7b5037:0x566979);
 if(type==='crate'){
 for(let i of [-.41,.41]){
 box([i,.5,0],.085,1.01,1.02,0x4c3530);box([0,.5,i],1.02,1.01,.085,0x49342a);
 box([0,.5+i,0],1.035,.085,1.035,0x452e27)
 }
 for(let z of [-.507,.507])rod([-.38,.13,z],[.38,.88,z],.064,.064,0xa17350,4)
 }
 box([0,.982,0],1.05,.06,1.05,snowColor)
 }
 let data=vertices;vertices=old;meshCache.set(type,data);return data
}
function axesFor(rot){
 const [a,b,c]=rot.map(x=>x*PI/180);
 return [[cos(b)*cos(c)+sin(b)*sin(a)*sin(c),cos(a)*sin(c),-sin(b)*cos(c)+cos(b)*sin(a)*sin(c)],
 [-cos(b)*sin(c)+sin(b)*sin(a)*cos(c),cos(a)*cos(c),sin(b)*sin(c)+cos(b)*sin(a)*cos(c)],
 [sin(b)*cos(a),-sin(a),cos(b)*cos(a)]]
}
function basis(o){return axesFor(o.rot).map((v,i)=>mul(v,o.scale[i]))}
function transform(o,v,axes=basis(o)){return axes.reduce((q,a,i)=>add(q,mul(a,v[i])),o.pos)}
function rebuild(){
 window.meshResidency?.sync();
 invalidateProbes();
 sceneProbes.length=0;
 revision++;
 staticInstances.length=0;
 snapGridUnits();syncParents();syncPlayerRig();localLights.length=0;atmosphere=worldSettings('weather');
 window.propertyAnimator?.bind(scene.objects);
 setActiveTerrain(scene.terrain);syncNpcs();invalidateNavigation();
 const old=vertices;vertices=[];obstacles.length=terrainEnd;lights=[];
 for(const o of scene.objects){
 if(actor(o)||lightingObject(o)||worldObject(o)||hiddenObjects.has(o))continue;
 const {light,mesh,renderer,collider}=o.components;
 if(o.components.probe?.enabled)sceneProbes.push(o);
 if(light){localLights.push({o,light});if(light.flame)lights.push(o)}
 const [a,b,c]=basis(o),[x,y,z]=o.pos;
 if(renderer&&(mesh||['logstack','staticmesh'].includes(o.type))){
  if(mesh)registerShape(mesh.shape);
  const instance={object:o,matrix:new Float32Array([...a,0,...b,0,...c,0,x,y,z,1])};
  staticInstances.push(instance);
 }
 if(o.solid&&collider){
 let {width:w,height:h,depth:d}=collider;
 const center=transform(o,[0,h*.5,0]),ext=[0,1,2].map(i=>(Math.abs(a[i])*w+Math.abs(b[i])*h+Math.abs(c[i])*d)/2);
 const tilt=o.rot[0]||o.rot[2],r=tilt?0:o.rot[1]*PI/180;
 obstacles.push({owner:o,x:center[0],z:center[2],top:center[1]+ext[1],bottom:center[1]-ext[1],w:tilt?ext[0]:w*o.scale[0]/2,d:tilt?ext[2]:d*o.scale[2]/2,c:cos(r),s:sin(r)})
 }
 }
 buildTileGrid();rebuildFoliage();buildCurves();
 vehicles.bind();
 activation.bind();climate.bind();surfaceTracks.bindObjects(scene.objects);
 Object.assign(placed,batch(placed.buf,gl.DYNAMIC_DRAW));vertices=old
}
function intersects(o,x,z,r){
 if(o.owner&&(activation.blocked(o.owner,'collision')||game.collisionDisabled?.(o.owner)))return false;
 x-=o.x;z-=o.z;return Math.abs(x*o.c-z*o.s)<o.w+r&&Math.abs(x*o.s+z*o.c)<o.d+r
}
function torches(t){
 for(const o of lights){
  if(activation.blocked(o,'render'))continue;
  const pt=(window.propertyAnimator?.pose(o)||o).pos;
  for(let j=0;j<4;j++)rod(pt,add(pt,[.16*sin(t*8+j),.45+.15*cos(t*14+j),.09*j]),.1,0,j%2?0xff7f14:0xffec84,5)
 }
}
function liveActor(o){return o.type==='player'?hero:mode==='edit'?o.pos:npcStates.get(o.id)?.pos||o.pos}
function putActor(o){
 if(o.type!=='player')return;
 hero.splice(0,3,...o.pos);yaw=facing=o.rot[1]*PI/180;follow=[...hero];velocity=[0,0,0];vy=0;
}
function recordActors(){
 for(let o of scene.objects)if(actor(o)&&!o.locked){
 o.pos=[...liveActor(o)];if(o.type==='player')o.rot[1]=facing*180/PI;
 else if(o.components.agent?.enabled&&npcStates.has(o.id))o.rot[1]=npcStates.get(o.id).brain.heading*180/PI
 }
}
let editSnapshot=null,historyStack=[],future=[],tempHistory=[],tempFuture=[];
function timeline(){return mode==='edit'?[historyStack,future]:[tempHistory,tempFuture]}
function remember(){persistDraft()}
function commit(before){
 if(JSON.stringify(before)===JSON.stringify(scene))return false;
 if(typeof canvasDesigner!=='undefined')canvasDesigner.rememberFocus(before);
 let [past,next]=timeline();editNames.set(before,describeEdit(before,scene));past.push(before);if(past.length>80)past.shift();next.length=0;remember();refresh();return true
}
const sceneSelections=new WeakMap();
let sceneMutation=0;
function mutate(fn){
 const before=structuredClone(scene);
 sceneSelections.set(before,selectionState());
 sceneMutation++;
 try{fn()}finally{sceneMutation--}
 rebuild();commit(before)
}
function undoScene(reverse=false){
 const [past,next]=timeline(),from=reverse?next:past,to=reverse?past:next;
 if(!from.length)return;
 if(from.at(-1).selectionOnly){
  const state=from.pop(),current=selectionState();
  editNames.set(current,'Selection');to.push(current);
  restoreSelection(state);refresh();return
 }
 const previous=scene;
 sceneSelections.set(previous,selectionState());
 editNames.set(previous,editNames.get(from.at(-1)));to.push(previous);scene=from.pop();
 if(sceneSelections.has(scene))restoreSelection(sceneSelections.get(scene));
 if(typeof canvasDesigner!=='undefined')canvasDesigner.restoreFocus(previous);
 rebuild();if(mode==='edit')reset();scene.objects.filter(actor).forEach(putActor);remember();refresh()
}
function switchMode(to,keep=false,here=null){
 if(to===mode)return;
 const previousMode=mode;
 closeTimeline();
 if(to==='play'&&!spawn('player'))return toast('Add a Player from Gameplay to play');
 if(previousMode==='edit')clearIsolation();
 if(to==='play'&&game.checkPlay){
  const problem=game.checkPlay(scene);
  if(problem)return toast(problem)
 }
 if(to==='play'){const conflict=gridConflict();if(conflict)return toast(conflict)}
 finishNumericDrag();
 if(editing)toggle();if(portrait)inspectHero();
 keys.clear();drag=false;axes.fill(0);steps=acc=0;pause(false);
 if(mode==='edit'){
 editSnapshot=structuredClone(scene);tempHistory=[];tempFuture=[];reset();
 if(here){hero.splice(0,3,...here);follow=[...hero]}
 }else if(to==='edit'){
 if(keep)recordActors();else scene=editSnapshot;
 mode='edit';if(keep)commit(editSnapshot);
 editSnapshot=null;reset();rebuild()
 }else if(to==='sim')recordActors();
 cinemaPreview='';mode=to;gridPlay.reset();if(to!=='edit')climate.unlock();
 game.modeChanged?.(to,previousMode);
 if((tool==='landscape'||tool==='foliage')&&mode!=='edit')setTool('move');
 syncLandscapeControls();
 document.body.classList.toggle('playing',!isEditor());library();
 $('#runtime').hidden=isEditor()||playOnly;$('#stopMode').hidden=$('#keep').hidden=$('#simPause').hidden=mode!=='sim';
 $('#simMode').hidden=mode==='sim';$('#playMode').textContent=mode==='sim'?'▶  Possess':'▶  Play';
 $('#saveScene').disabled=$('#files').disabled=mode!=='edit';
 $('#saveState').textContent=mode==='edit'?(keep?'Live layout kept':'Back in Edit'):'Temporary layout · Stop reverts edits';
 $('#clip').value='-1';canvas.style.filter='';$('#feedback').textContent='';document.activeElement.blur();resize();refresh();displayModeChanged(previousMode,to)
}
{
 const built=startupProfile.span('Initial scene rebuild');
 rebuild();built();
 const terrainReady=startupProfile.span('Terrain and simulation reset');
 syncTerrainMesh();reset();terrainReady()
}
