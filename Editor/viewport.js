'use strict';
const overlay=$('#overlay'),ctx=overlay.getContext('2d');
let cam=[5.2,7.3,12.25],az=.36,el=-.378,tool='move',grid=false,snap=false,gesture=null,handles=[],contextPoint=null;
let orbitPivot=null,lastLandscapePoint=null;
const held=new Set();
const worldAxes=[[1,0,0],[0,1,0],[0,0,1]];
function editorCamera(){return [cam,add(mul(front(az),cos(el)),mul(up,sin(el)))]}
function focusObject(o=selected()){
 if(!o)return;
 let [w,h,d]=catalog[o.type][2],dim=Math.max(w*o.scale[0],h*o.scale[1],d*o.scale[2]);
 orbitPivot=transform({...o,pos:actor(o)?liveActor(o):o.pos},[0,h/2,0]);
 cam=sub(orbitPivot,mul(editorCamera()[1],Math.max(3.6,dim*1.75)))
}
function fly(dt){
 if(gesture?.kind!=='look')return;
 let axis=(a,b)=>Number(held.has(a))-Number(held.has(b));
 let v=add(add(mul(editorCamera()[1],axis('KeyW','KeyS')),mul(right(az),axis('KeyD','KeyA'))),mul(up,axis('KeyE','KeyQ')));
 if(v.some(Boolean))orbitPivot=null;
 cam=add(cam,mul(v,dt*(held.has('ShiftLeft')?17:7)))
}
function screen(e){let b=overlay.getBoundingClientRect();return [e.clientX-b.left,e.clientY-b.top]}
function ray(x,y){return unit(add(F,add(mul(R,(x*2/overlay.width-1)/fx),mul(U,(1-y*2/overlay.height)/fy))))}
function planeRay(pt,axis,value){
 if(!F)return;
 const d=ray(...pt),distance=(value-eye[axis])/d[axis];
 if(distance>0&&distance<90)return add(eye,mul(d,distance))
}
function floorRay(pt,y){
 if(!F)return;
 if(y!==undefined)return planeRay(pt,1,y);
 const d=ray(...pt);
 for(let t=.1;t<65;t+=.09){
 const q=add(eye,mul(d,t)),h=ground(q[0],q[2]);
 if(q[1]<=h){if(Math.max(Math.abs(q[0]),Math.abs(q[2]))>15)return;q[1]=h;return q}
 }
}
function centerGround(){return floorRay([overlay.width/2,overlay.height/2])}
function beginOrbit(pt){
 const direction=editorCamera()[1];
 // Keep a new pivot on the camera's center ray so the first drag has no jump.
 const groundPoint=centerGround();
 orbitPivot??=add(cam,mul(direction,groundPoint?Math.max(.25,dot(sub(groundPoint,cam),direction)):8));
 gesture={kind:'orbit',pt,radius:hypot(...sub(orbitPivot,cam))};
 overlay.style.cursor='grabbing';overlay.title='';
 if(tool==='landscape'){lastLandscapePoint=pt;updateLandscapeHover(null)}
}
function hitObject(pt){
 const d=ray(...pt);let best=Infinity,found=null;
 for(let o of scene.objects){
 if(!o.visible)continue;
 let pos=actor(o)?liveActor(o):o.pos,offset=sub(eye,pos),near=0,far=Infinity;
 axesFor(o.rot).forEach((axis,i)=>{
 let span=catalog[o.type][2][i]*o.scale[i],low=i===1?0:-span/2;
 let a=dot(axis,offset),b=dot(axis,d)||1e-9;
 let u=(low-a)/b,v=(low+span-a)/b;near=Math.max(near,Math.min(u,v));far=Math.min(far,Math.max(u,v))
 });
 if(near<=far&&near<best){best=near;found=o}
 }
 return found
}
function line(a,b,color,width=1){
 if(a[2]<.05||b[2]<.05)return;
 ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);ctx.stroke()
}
function circle(x,y,r,color){ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,r,0,tau);ctx.fill()}
function drawSelectionBox(o){
 const base={...o,pos:actor(o)?liveActor(o):o.pos},axes=basis(o),[w,h,d]=catalog[o.type][2];
 const corners=Array.from({length:8},(_,i)=>project(transform(base,[(i&1?.5:-.5)*w,(i&2?h:0),(i&4?.5:-.5)*d],axes)));
 for(let i=0;i<8;i++)for(let k of [1,2,4])if(!(i&k))line(corners[i],corners[i+k],'#ffe69e',1.6)
}
function moveAnchor(){
 const active=selected();
 if(active?.visible&&!active.locked)return active;
 return selectedObjects().find(o=>o.visible&&!o.locked)
}
function drawPlaneHandles(center,depth,length){
 const size=2*depth*length/(fx*overlay.width);
 for(const [i,j,color] of [[0,2,'#55e491'],[0,1,'#4a9cff'],[1,2,'#ff5355']]){
 const corners=[[.24,.24],[.53,.24],[.53,.53],[.24,.53]].map(([a,b])=>{
 const point=[...center];point[i]+=a*size;point[j]+=b*size;return project(point)
 });
 if(corners.some(pt=>pt[2]<=.1))continue;
 const [a,b,,d]=corners,area=(b[0]-a[0])*(d[1]-a[1])-(b[1]-a[1])*(d[0]-a[0]);
 if(Math.abs(area)<50)continue;
 const polygon=new Path2D();corners.forEach(([x,y],k)=>k?polygon.lineTo(x,y):polygon.moveTo(x,y));polygon.closePath();
 ctx.fillStyle=color+'78';ctx.strokeStyle=color;ctx.lineWidth=1.5;ctx.fill(polygon);ctx.stroke(polygon);
 handles.push({polygon,pt:mix(corners[0],corners[2],.5),plane:[i,j],fixed:3-i-j,center})
 }
}
function drawEditor(){
 handles=[];
 if(grid)for(let i=-15;i<=15;i++)for(let j=-15;j<15;j++){
 const c=i===0?'#defaf7a0':i%5===0?'#d3edf778':'#29446640';
 const groundLine=(x,z)=>project([x,ground(x,z)+.02,z]);
 line(groundLine(i,j),groundLine(i,j+1),c);line(groundLine(j,i),groundLine(j+1,i),c)
 }
 if(tool==='landscape'){drawLandscapeBrush();return}
 selectedObjects().filter(o=>o.visible).forEach(drawSelectionBox);
 const o=moveAnchor();
 if(!o||tool==='select'||selection.length>1&&tool!=='move')return;
 const pos=actor(o)?liveActor(o):o.pos,axis=basis(o),h=catalog[o.type][2][1];
 const center=add(pos,mul(axis[1],h*.5)),a=project(center);
 if(a[2]<=.1)return;
 let length=clamp(overlay.width*.101,43,80);
 ctx.lineCap='round';
 for(let i of [2,0,1]){
 if(actor(o)&&(tool==='scale'||tool==='rotate'&&i!==1))continue;
 let dir=tool==='move'?worldAxes[i]:axesFor(o.rot)[i];
 let color=['#ff5355','#55e491','#4a9cff'][i];
 let dx=dot(R,dir)*fx*overlay.width/(2*a[2]),dy=-dot(U,dir)*fy*overlay.height/(2*a[2]),m=hypot(dx,dy)||1;
 let u=[dx/m,dy/m],end=[a[0]+u[0]*length,a[1]+u[1]*length,a[2]];
 if(tool==='rotate'){
 let last=null;
 const axes=axesFor(o.rot);
 for(let j=0;j<=64;j++){
 const ang=tau*j/64,offset=add(mul(axes[(i+1)%3],cos(ang)),mul(axes[(i+2)%3],sin(ang)));
 const pt=project(add(center,mul(offset,2*a[2]*length/(fx*overlay.width))));
 if(last){line(last,pt,'#171c25aa',5);line(last,pt,color,2.7)}
 handles.push({pt,i,m,u});last=pt
 }
 }else{
 line(a,end,'#15203598',6);line(a,end,color,3.4);
 for(let j=2;j<=10;j++)handles.push({pt:mix(a,end,j/10),i,m,u});
 if(tool==='scale'){ctx.fillStyle=color;ctx.fillRect(end[0]-6,end[1]-6,12,12)}
 else{
 ctx.beginPath();ctx.fillStyle=color;
 ctx.moveTo(end[0]+8*u[0],end[1]+8*u[1]);for(let k of [-6,6])ctx.lineTo(end[0]-5*u[0]-k*u[1],end[1]-5*u[1]+k*u[0]);ctx.fill()
 }
 ctx.fillStyle='#fff';ctx.shadowColor='#10131a';ctx.shadowBlur=4;ctx.font='bold 12px Segoe UI';ctx.fillText('XYZ'[i],end[0]+u[0]*17-4,end[1]+u[1]*17+4);ctx.shadowBlur=0
 }
 }
 if(tool==='move')drawPlaneHandles(center,a[2],length);
 if(tool==='scale'&&!actor(o)){
 ctx.fillStyle='#26323d';ctx.fillRect(a[0]-7,a[1]-7,14,14);
 ctx.fillStyle='#fdf4d1';ctx.fillRect(a[0]-4,a[1]-4,8,8);
 handles.push({pt:a,uniform:true});return
 }
 circle(a[0],a[1],7,'#23303d');circle(a[0],a[1],4,'#fdf4d1')
}
function editorFrame(){
 if(!isEditor())return;
 if(overlay.width!==canvas.clientWidth||overlay.height!==canvas.clientHeight){overlay.width=canvas.clientWidth;overlay.height=canvas.clientHeight}
 ctx.clearRect(0,0,overlay.width,overlay.height);drawEditor();
 $('#metrics').textContent=mode==='edit'?'World space   ·   metres   /   '+Math.round((land.count+placed.count)/3000)+'k static tris':$('#stats').textContent.replace('\n','　').replace('4 draws','5 draws');
 $('#simPause').textContent=paused?'▶':'Ⅱ';
}
function setTool(name){
 tool=name;lastLandscapePoint=null;queryAll('[data-tool]').forEach(b=>b.classList.toggle('on',b.dataset.tool===name));
 syncLandscapeControls()
}
queryAll('[data-tool]').forEach(b=>b.onclick=()=>setTool(b.dataset.tool));setTool(tool);
$('#snapBtn').onclick=()=>$('#snapBtn').classList.toggle('on',snap=!snap);
$('#gridBtn').onclick=()=>$('#gridBtn').classList.toggle('on',grid=!grid);
$('#focus').onclick=()=>focusObject();
overlay.oncontextmenu=e=>e.preventDefault();
overlay.onwheel=e=>{e.preventDefault();orbitPivot=null;cam=add(cam,mul(ray(...screen(e)),clamp(-e.deltaY*.012,-4,4)))};
function nearest([x,y]){
 const uniform=handles.find(h=>h.uniform&&hypot(h.pt[0]-x,h.pt[1]-y)<=9);
 if(uniform)return uniform;
 const plane=handles.find(h=>h.polygon&&ctx.isPointInPath(h.polygon,x,y));
 if(plane)return plane;
 let dist=11,found;
 for(const h of handles){
 if(h.polygon)continue;
 const n=hypot(h.pt[0]-x,h.pt[1]-y);
 if(n<dist){dist=n;found=h}
 }
 return found
}
overlay.onpointerdown=e=>{
 if(!eye)return;
 document.activeElement.blur();$('#context').hidden=true;
 overlay.setPointerCapture(e.pointerId);
 const pt=screen(e);
 if(e.button!==0){gesture={kind:e.button===2?'look':'pan',pt,moved:false};return}
 const h=tool==='landscape'?null:nearest(pt),anchor=h?moveAnchor():null;
 const duplicating=e.altKey&&tool==='move'&&anchor&&!actor(anchor);
 if(e.altKey&&!duplicating){e.preventDefault();beginOrbit(pt);return}
 if(tool==='landscape'){
 e.preventDefault();
 lastLandscapePoint=pt;const point=floorRay(pt);updateLandscapeHover(point);
 if(point)gesture=startLandscapeStroke(point);
 return
 }
 if(e.ctrlKey||e.metaKey){selectObject(hitObject(pt)?.id,true);return}
 const o=h?anchor:hitObject(pt);
 if(!h&&(tool!=='move'||!selection.includes(o?.id)))selectObject(o?.id);
 if(!o||o.locked||tool==='select'||(!h&&tool!=='move'))return;
 const moving=selectedObjects().filter(item=>!item.locked&&item.visible&&(!duplicating||!actor(item)));
 const activeIndex=moving.indexOf(o);if(activeIndex<0)return;
 const original=copy(o);if(actor(o))original.pos=[...liveActor(o)];
 const start=h?.plane?planeRay(pt,h.fixed,h.center[h.fixed]):!h?floorRay(pt,original.pos[1]):null;
 if((!h||h.plane)&&!start)return;
 gesture={kind:h?tool:'terrain',pt,h,o,before:copy(scene),original,start,duplicating,activeIndex,
 moving:moving.map(item=>({item,pos:[...(actor(item)?liveActor(item):item.pos)]}))}
};
overlay.onpointermove=e=>{
 let g=gesture;
 if(g?.kind==='orbit'){
 const pt=screen(e);
 az-=(pt[0]-g.pt[0])*.006;el=clamp(el-(pt[1]-g.pt[1])*.006,-1.53,1.53);
 cam=sub(orbitPivot,mul(editorCamera()[1],g.radius));g.pt=pt;
 if(tool==='landscape')lastLandscapePoint=pt;
 return
 }
 if(tool==='landscape'&&(!g||g.kind==='landscape')){
 lastLandscapePoint=screen(e);
 const point=!g&&e.altKey?null:floorRay(lastLandscapePoint);updateLandscapeHover(point);
 overlay.style.cursor=point?'crosshair':'default';
 if(g)moveLandscapeStroke(point,g);
 return
 }
 if(!g){
 const handle=nearest(screen(e));
 overlay.style.cursor=handle?'grab':'default';
 const label=handle?.uniform?'Scale proportionally':handle?.plane?'Move '+handle.plane.map(i=>'XYZ'[i]).join('')+' · Lock '+'XYZ'[handle.fixed]:'';
 if(overlay.title!==label)overlay.title=label;
 return
 }
 if(g.kind==='look'||g.kind==='pan'){
 g.moved ||= hypot(...screen(e).map((v,i)=>v-g.pt[i]))>3;
 if(e.movementX||e.movementY)orbitPivot=null;
 if(g.kind==='look'){az-=e.movementX*.004;el=clamp(el-e.movementY*.004,-1.53,1.53)}
 else cam=add(cam,add(mul(R,-e.movementX*.016),mul(U,e.movementY*.016)));
 return
 }
 const {pt,h,original}=g,[x,y]=screen(e),dx=x-pt[0],dy=y-pt[1];
 if(hypot(dx,dy)<2&&!g.moved)return;
 const floor=g.kind==='terrain'?floorRay([x,y],original.pos[1]):h?.plane?planeRay([x,y],h.fixed,h.center[h.fixed]):null;
 if((g.kind==='terrain'||h?.plane)&&!floor)return;
 if(g.duplicating&&!g.moved){
 const copies=copyProps(g.moving.map(entry=>entry.item),[0,0,0]);
 if(!copies.length){gesture=null;return}
 g.o=copies[g.activeIndex];g.moving=copies.map(item=>({item,pos:[...item.pos]}));outliner()
 }
 g.moved=true;
 const o=g.o;
 const quant=(v,step=+$('#inc').value)=>snap!==e.shiftKey?Math.round(v/step)*step:v;
 if(g.kind==='move'||g.kind==='terrain'){
 const axes=g.kind==='terrain'?[0,2]:h.plane||[h.i],delta=[0,0,0];
 for(const i of axes){
 const amount=floor?floor[i]-g.start[i]:(dx*h.u[0]+dy*h.u[1])/Math.max(h.m,4);
 delta[i]=quant(original.pos[i]+amount)-original.pos[i]
 }
 if(g.kind==='terrain')delta[1]=ground(original.pos[0]+delta[0],original.pos[2]+delta[2])-ground(original.pos[0],original.pos[2]);
 const movingAxes=g.kind==='terrain'?[0,1,2]:axes;
 for(const {item,pos} of g.moving)for(const i of movingAxes)fieldSet(item,'pos',i,pos[i]+delta[i]);
 }else if(h.uniform){
 setUniformScale(o,original.scale,2**((dx-dy)/120))
 }else{
 let {i,u,m}=h,amount=dx*u[0]+dy*u[1];
 if(g.kind==='rotate')fieldSet(o,'rot',i,quant(original.rot[i]+(dx-dy)*.7,15));
 else fieldSet(o,'scale',i,quant(original.scale[i]+amount*.014,.1))
 }
 properties();rebuild()
};
function finish(e){
 const g=gesture;gesture=null;held.clear();if(!g)return;
 if(g.kind==='orbit'){
 overlay.style.cursor='default';
 if(tool==='landscape'&&!e?.altKey&&lastLandscapePoint)updateLandscapeHover(floorRay(lastLandscapePoint));
 return
 }
 if(g.kind==='look'&&!g.moved&&e?.type==='pointerup'){
 contextPoint=floorRay(g.pt);
 if(contextPoint){
 let menu=$('#context');menu.style.left=Math.min(e.clientX,innerWidth-180)+'px';menu.style.top=Math.min(e.clientY,innerHeight-96)+'px';menu.hidden=false;
 $('#drop').disabled=selection.length!==1||!selected()||selected().locked;$('#here').disabled=mode!=='edit'
 }else toast('Choose ground inside the playable area')
 }
 if(g.before&&g.moved)commit(g.before)
 else if(g.kind==='terrain'&&!g.duplicating&&e?.type==='pointerup')selectObject(g.o.id)
}
overlay.onpointerup=overlay.onpointercancel=finish;
overlay.onlostpointercapture=e=>{if(!e.buttons)finish(e)};
window.addEventListener('pointermove',e=>{if(gesture&&e.target!==overlay)overlay.onpointermove(e)},true);
window.addEventListener('pointerup',e=>{if(gesture&&e.target!==overlay)finish(e)},true);
window.addEventListener('pointercancel',e=>{if(gesture&&e.target!==overlay)finish(e)},true);
overlay.onpointerleave=()=>{if(tool==='landscape'&&!gesture){lastLandscapePoint=null;updateLandscapeHover(null)}};
window.addEventListener('blur',()=>finish());
$('#here').onclick=()=>switchMode('play',false,contextPoint);
$('#drop').onclick=()=>mutate(()=>{let o=selected();o.pos=contextPoint.map(n=>+n.toFixed(3));if(actor(o))putActor(o)});
overlay.ondragover=e=>e.preventDefault();
overlay.ondrop=e=>{e.preventDefault();const t=e.dataTransfer.getData('text/plain');if(t.startsWith('prefab:'))placePrefab(t.slice(7),floorRay(screen(e)));else if(Object.hasOwn(catalog,t))addObject(t,floorRay(screen(e)))};
window.addEventListener('keydown',e=>{
 if(qaMode||playOnly)return;
 if(e.target.id==='outlinerName'||e.target.id==='outlinerDivider')return;
 const k=e.code,ctrl=e.ctrlKey||e.metaKey;
 if(!$('#help').open&&['F5','F6','F8'].includes(k))document.activeElement.blur();
 else if(e.target.matches?.('input,select,textarea')||$('#help').open){
 if(isEditor()){e.stopImmediatePropagation();if(k==='Enter')e.target.blur();if(ctrl&&k==='KeyS'){e.preventDefault();saveScene()}}
 return
 }
 if(k==='F5'||k==='F6'||k==='F8'){
 e.stopImmediatePropagation();e.preventDefault();if(e.repeat)return;
 finish();switchMode(k==='F8'?(mode==='sim'?'play':'sim'):mode==='edit'?(k==='F5'?'play':'sim'):'edit');return
 }
 if(!isEditor())return;
 e.stopImmediatePropagation();
 if(tool==='landscape'&&!gesture&&e.key==='Alt')updateLandscapeHover(null);
 if(gesture?.kind==='look'){held.add(k);e.preventDefault();return}
 if(e.repeat||gesture){if(ctrl)e.preventDefault();return}
 const fn=ctrl?{KeyD:duplicate,KeyZ:()=>undoScene(e.shiftKey),KeyY:()=>undoScene(true),KeyS:()=>saveScene()}[k]:
 {KeyQ:()=>setTool('select'),KeyW:()=>setTool('move'),KeyE:()=>setTool('rotate'),KeyR:()=>setTool('scale'),KeyF:()=>focusObject(),Delete:removeObject,End:groundObject,Escape:()=>{if(tool==='landscape')setTool('move');else selectObject(null);$('#context').hidden=$('#menu').hidden=true},F1:()=>$('#help').showModal(),F2:renameInOutliner}[k];
 if(fn){e.preventDefault();fn()}
},true);
window.addEventListener('keyup',e=>{
 held.delete(e.code);
 if(e.key==='Alt'&&tool==='landscape'&&!gesture&&lastLandscapePoint)updateLandscapeHover(floorRay(lastLandscapePoint))
});
new ResizeObserver(()=>{revision++;resize()}).observe(canvas);
