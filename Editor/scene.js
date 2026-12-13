'use strict';
const qaMode=location.search==='?qa', playOnly=location.search==='?play';
let mode=qaMode||playOnly?'play':'edit',scene=structuredClone(frostvale),selection=['crate-4'];
const isEditor=()=>mode!=='play';
const actor=o=>o.type==='player'||o.type==='target';
const spawn=type=>scene.objects.find(o=>o.type===type);
const selected=()=>scene.objects.find(o=>o.id===selection.at(-1));
const selectedObjects=()=>scene.objects.filter(o=>selection.includes(o.id));
const editableProps=()=>selectedObjects().filter(o=>!actor(o)&&!o.locked);
const mapKey='ivy.editor.demo.scene.v1'+(qaMode?'.test':'');
const safeName=s=>typeof s==='string'&&/^[a-z0-9 _-]{1,60}$/i.test(s)&&s.trim()===s;
function validate(s){
 if(!s||s.version!==3||!safeName(s.name)||!Array.isArray(s.objects)||s.objects.length>300)throw Error('Invalid scene format or size');
 if(s.terrain!==undefined&&(!Array.isArray(s.terrain)||s.terrain.length!==terrainSide**2||s.terrain.some((value,i)=>{
 const x=i%terrainSide,z=Math.floor(i/terrainSide);
 return !Number.isFinite(value)||Math.abs(value)>terrainLimit||
 ((x===0||z===0||x===terrainSide-1||z===terrainSide-1)&&value!==0)
 })))throw Error('Invalid terrain heights');
 let ids=new Set();
 for(let o of s.objects){
 if(typeof o.type!=='string'||!Object.hasOwn(catalog,o.type)||!safeName(o.id)||ids.has(o.id)||typeof o.name!=='string'||!o.name.trim()||o.name.length>70)throw Error('Invalid scene object');
 ids.add(o.id);
 for(let k of ['pos','rot','scale'])if(!Array.isArray(o[k])||o[k].length!==3||o[k].some(n=>!Number.isFinite(n)||Math.abs(n)>1e5||(k==='scale'&&(n<.05||n>30))))throw Error('Invalid transform');
 if(['visible','solid','locked'].some(k=>typeof o[k]!=='boolean'))throw Error('Invalid object flags')
 if(o.scaleLocked!==undefined&&typeof o.scaleLocked!=='boolean')throw Error('Invalid scale lock');
 }
 for(const t of ['player','target'])if(s.objects.filter(o=>o.type===t).length!==1)throw Error('One player and one training target required');
 return s
}
if(!qaMode)try{const raw=localStorage.getItem(mapKey);if(raw)scene=validate(JSON.parse(raw))}catch{}
const meshCache=new Map(),placed={buf:gl.createBuffer(),count:0};
let revision=0;
let fireOrigin,lights=[];
function meshFor(type){
 if(meshCache.has(type))return meshCache.get(type);
 const old=vertices;vertices=[];
 if(type==='hall'){
 buildHall();
 for(let k=0;k<vertices.length;k+=6){vertices[k]+=4;vertices[k+2]+=11.5}
 }else if(type==='pine'||type==='spruce')pine(0,0,type==='pine'?6:3,0);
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
 revision++;
 setActiveTerrain(scene.terrain);
 const old=vertices;vertices=[];obstacles.length=terrainEnd;lights=[];fireOrigin=[0,-200,0];
 for(const o of scene.objects){
 if(actor(o)||!o.visible)continue;
 const [a,b,c]=basis(o),m=meshFor(o.type),[x,y,z]=o.pos;
 for(let j=0;j<m.length;j+=6){
 let X=m[j],Y=m[j+1],Z=m[j+2];
 vertices.push(x+a[0]*X+b[0]*Y+c[0]*Z,y+a[1]*X+b[1]*Y+c[1]*Z,z+a[2]*X+b[2]*Y+c[2]*Z,m[j+3],m[j+4],m[j+5])
 }
 if(o.type==='hall'){
 if(!lights.length)fireOrigin=transform(o,[0,1.4,4.5]);
 lights.push(transform(o,[-1.5,1.7,4.8]),transform(o,[1.5,1.7,4.8]))
 }
 if(o.solid){
 let [w,h,d]=catalog[o.type][2];if(o.type==='pine'||o.type==='spruce')w=d=.54;
 if(o.type==='hall')w=d=8;
 const center=transform(o,[0,h*.5,0]),ext=[0,1,2].map(i=>(Math.abs(a[i])*w+Math.abs(b[i])*h+Math.abs(c[i])*d)/2);
 const tilt=o.rot[0]||o.rot[2],r=tilt?0:o.rot[1]*PI/180;
 obstacles.push({x:center[0],z:center[2],top:center[1]+ext[1],bottom:center[1]-ext[1],w:tilt?ext[0]:w*o.scale[0]/2,d:tilt?ext[2]:d*o.scale[2]/2,c:cos(r),s:sin(r)})
 }
 }
 Object.assign(placed,batch(placed.buf,gl.DYNAMIC_DRAW));vertices=old
}
function intersects(o,x,z,r){
 x-=o.x;z-=o.z;return Math.abs(x*o.c-z*o.s)<o.w+r&&Math.abs(x*o.s+z*o.c)<o.d+r
}
function torches(t){
 for(let pt of lights)for(let j=0;j<4;j++)rod(pt,add(pt,[.16*sin(t*8+j),.45+.15*cos(t*14+j),.09*j]),.1,0,j%2?0xff7f14:0xffec84,5)
}
function liveActor(o){return o.type==='player'?hero:enemy}
function putActor(o){
 liveActor(o).splice(0,3,...o.pos);
 if(o.type==='player'){yaw=facing=o.rot[1]*PI/180;follow=[...hero];velocity=[0,0,0];vy=0}
 else knock=[0,0,0]
}
function recordActors(){
 for(let o of scene.objects)if(actor(o)&&!o.locked){
 o.pos=[...liveActor(o)];if(o.type==='player')o.rot[1]=facing*180/PI
 }
}
let editSnapshot=null,historyStack=[],future=[],tempHistory=[],tempFuture=[];
function timeline(){return mode==='edit'?[historyStack,future]:[tempHistory,tempFuture]}
function remember(){
 if(mode!=='edit'||qaMode)return;
 try{localStorage.setItem(mapKey,JSON.stringify(scene));$('#saveState').textContent='Draft saved in browser'}catch{$('#saveState').textContent='Draft storage unavailable'}
}
function commit(before){
 if(JSON.stringify(before)===JSON.stringify(scene))return;
 let [past,next]=timeline();past.push(before);if(past.length>80)past.shift();next.length=0;remember();refresh()
}
function mutate(fn){
 const before=structuredClone(scene);fn();rebuild();commit(before)
}
function undoScene(reverse=false){
 const [past,next]=timeline(),from=reverse?next:past,to=reverse?past:next;
 if(!from.length)return;
 to.push(scene);scene=from.pop();rebuild();scene.objects.filter(actor).forEach(putActor);remember();refresh()
}
function switchMode(to,keep=false,here=null){
 if(to===mode)return;
 finishTransformScrub();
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
 mode=to;
 if(tool==='landscape'&&mode!=='edit')setTool('move');
 syncLandscapeControls();
 document.body.classList.toggle('playing',!isEditor());library();
 $('#runtime').hidden=isEditor()||playOnly;$('#stopMode').hidden=$('#keep').hidden=$('#simPause').hidden=mode!=='sim';
 $('#simMode').hidden=mode==='sim';$('#playMode').textContent=mode==='sim'?'▶  Possess':'▶  Play';
 $('#saveScene').disabled=$('#files').disabled=mode!=='edit';
 $('#saveState').textContent=mode==='edit'?(keep?'Live layout kept':'Back in Edit'):'Temporary layout · Stop reverts edits';
 $('#clip').value='-1';canvas.style.filter='';$('#feedback').textContent='';document.activeElement.blur();resize();refresh()
}
rebuild();reset();
