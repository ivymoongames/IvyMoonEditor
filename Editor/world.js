'use strict';
// World-space object poses remain compatible with v3 maps and viewport tools.
// Derive the child's local TRS from the previous frame when a parent changes.
const worldTypes=['landscape','navigation','weather'];
const worldObject=o=>worldTypes.includes(o?.type)||o?.type==='foliage'||o?.type==='spline';
const newId=()=>crypto.randomUUID?.()||'id-'+Date.now()+'-'+Math.random().toString(36).slice(2);
for(const [type,title,group,size] of [
 ['empty','Empty','Primitives'],['sphere','Sphere'],['cube','Cube'],['plane','Plane','Primitives',[1,.01,1]],['cylinder','Cylinder'],['capsule','Capsule','Primitives',[1,2,1]],
 ['point','Point Light','Lighting'],['spot','Spot Light','Lighting'],['landscape','Landscape','World'],['navigation','Navigation Bounds','World'],['weather','Atmosphere','World'],['waypoint','Waypoint','Gameplay']
])catalog[type]=[title,group||'Primitives',size||(['empty','point','spot','waypoint'].includes(type)?[.28,.28,.28]:[1,1,1])];
const componentSchema={
 ...characterSchema,
 light:{kind:['Type','point','spot'],color:['Color','#ffad66'],power:['Intensity',6,0,100],range:['Radius (m)',6,.1,60],angle:['Cone half angle',35,1,89],flame:['Flame',false]},
 collider:{width:['Width',1,.01,100],height:['Height',1,.01,100],depth:['Depth',1,.01,100]},
 mesh:{shape:['Geometry','cube','sphere','cylinder','capsule','plane','beam','pillar','crate','barrel','rock','wall','hall','pine','spruce']},
 renderer:{cast:['Cast shadows',true],receive:['Receive shadows',true],snow:['Snow cover',false]},
 landscape:{shape:['Profile','Flat','Valley','Hills','Mountains'],size:['Width / length (m)',60,10,60],height:['Elevation',0,-10,10],amount:['Relief',2,0,8],surface:['Base layer','Snow','Grass','Dirt','Stone','Sand'],blend:['Slope blending',true],decor:['Valley scenery',false],collision:['Collision',true],nav:['Navigation',true]},
 weather:{fog:['Fog density',.029,0,.12],snow:['Snowfall',950,0,2500],day:['Daybreak',.84,0,1]},
 navigation:{width:['Width',60,1,60],depth:['Length',60,1,60],x:['Center X',0,-30,30],z:['Center Z',0,-30,30],radius:['Agent radius',.3,.1,2],height:['Clearance',1.85,.2,5],slope:['Max slope',42,1,85],step:['Step height',.35,.01,2]},
};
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
 else if(['point','spot'].includes(o.type)){c.light=component('light',{kind:o.type});o.solid=false}
 else if(['empty','waypoint'].includes(o.type))o.solid=false;
 else if(!actor(o)&&!lightingObject(o)){
  c.renderer=component('renderer');
  if(!['staticmesh','logstack'].includes(o.type))c.mesh=component('mesh',{shape:o.type==='block'?'cube':o.type});
  let [width,height,depth]=meshSize(o);
  if(['pine','spruce'].includes(o.type))width=depth=.54;
  if(o.type==='hall')width=depth=8;
  c.collider=component('collider',{width,height,depth})
 }
}
function worldItem(type,values){
 const o=entity(type);o.components[type]=component(type,values);return o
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
 migrateFoliage(s);validateCurves(s);
 if(s.worldVersion!==1||worldTypes.some(t=>s.objects.filter(o=>o.type===t).length>1))throw Error('Invalid world settings');
 const byId=new Map(s.objects.map(o=>[o.id,o]));
 const hasWaypoints=s.objects.some(o=>o.type==='waypoint');
 for(const o of s.objects){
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

  if(typeof o.components!=='object'||Array.isArray(o.components))throw Error('Invalid components');
  for(const [key,value] of Object.entries(o.components)){
   if(!Object.hasOwn(componentSchema,key)||!value)throw Error('Unknown component');
   for(const [field,[label,base,min,max,...rest]] of Object.entries(componentSchema[key])){
    const v=value[field];
    if(typeof v!==typeof base||(typeof base==='number'&&(!Number.isFinite(v)||v<min||v>max))||
     (typeof base==='string'&&(base.startsWith('#')?!/^#[0-9a-f]{6}$/i.test(v):![base,min,max,...rest].includes(v))))throw Error('Invalid '+label)
   }
  }
  if(worldObject(o)&&!o.components[o.type])throw Error('Missing settings');
  const seen=new Set([o.id]);
  for(let q=o;q.parent;){
   q=byId.get(q.parent);
   if(!q||seen.has(q.id)||worldObject(q)||lightingObject(q)||q.type==='player'||o.type==='player'||worldObject(o)||lightingObject(o))throw Error('Invalid parent');
   seen.add(q.id)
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
 child.pos=to.reduce((out,a,i)=>add(out,mul(a,dot(d,from[i])*ratio[i])),next.pos);
 child.scale=child.scale.map((v,i)=>clamp(v*ratio[i],.05,30));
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
  }else{
   const h=type==='pine'?6:3;
   rod([0,0,0],[0,h*.55,0],.16,.09,wood,4);
   for(let j=0;j<3;j++)rod([0,h*(.16+j*.21),0],[0,h*(.61+j*.205),0],h*(.17-.039*j),0,j===2?snowColor:0x485d58,6);
   m=vertices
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
 asset.params={color,rough,metal};return asset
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
