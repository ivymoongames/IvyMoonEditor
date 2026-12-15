'use strict';
const overlay=$('#overlay'),ctx=overlay.getContext('2d');
let cam=[5.2,7.3,12.25],az=.36,el=-.378,tool='move',grid=false,snap=false,gesture=null,handles=[],contextPoint=null;
let orbitPivot=null,lastLandscapePoint=null;
const held=new Set();
const worldAxes=[[1,0,0],[0,1,0],[0,0,1]];
let rotationSpace='World';
try{if(localStorage.getItem('ivy.rotationSpace')==='Local')rotationSpace='Local'}catch{}
const spaceButton=$('#rotationSpace');
function syncRotationSpace(){
 spaceButton.hidden=tool!=='rotate';
 spaceButton.textContent=rotationSpace;
 spaceButton.title='Rotation axes: '+rotationSpace+'. Click to switch to '+(rotationSpace==='World'?'Local':'World');
}
spaceButton.onclick=()=>{
 if(gesture)return;
 rotationSpace=rotationSpace==='World'?'Local':'World';
 try{localStorage.setItem('ivy.rotationSpace',rotationSpace)}catch{}
 syncRotationSpace();handles=[];revision++
};
// axesFor stores the columns of Ry * Rx * Rz. Rotate all three around
// the same fixed drag axis, then choose equivalent angles near the prior pose.
function rotateAround(rot,axis,degrees,prior=rot){
 if(!degrees)return [...rot];
 const angle=degrees*PI/180,s=sin(angle),c=cos(angle);
 const [x,y,z]=axesFor(rot).map(v=>add(add(mul(v,c),mul(cross(axis,v),s)),mul(axis,dot(axis,v)*(1-c))));
 const horizontal=hypot(z[0],z[2]),pitch=atan2(-z[1],horizontal);
 let roll=atan2(x[1],y[1]),yaw=atan2(z[0],z[2]);
 if(horizontal<1e-8){
  // At vertical pitch only yaw minus/plus roll is determined.
  roll=prior[2]*PI/180;
  yaw=atan2(-x[2],x[0])+Math.sign(pitch)*roll
 }
 const nearest=angles=>angles.map((a,i)=>{
  const d=a*180/PI;
  return d+360*Math.round((prior[i]-d)/360)
 });
 const first=nearest([pitch,yaw,roll]),second=nearest([PI-pitch,yaw+PI,roll+PI]);
 return hypot(...sub(first,prior))<=hypot(...sub(second,prior))?first:second
}
function editorCamera(){return [cam,add(mul(front(az),cos(el)),mul(up,sin(el)))]}
function focusObject(o=selected()){
 if(o?.type==='spline'){const p=onSurface(o.points[Math.floor(o.points.length/2)]);lens.width=8;if(lens.view==='Perspective')perspectiveAt(p,az,el);else alignView(lens.view,p,8);return}
 if(!o||globalSetting(o))return;
 let [w,h,d]=meshSize(o),dim=Math.max(w*o.scale[0],h*o.scale[1],d*o.scale[2]);
 orbitPivot=transform({...o,pos:actor(o)?liveActor(o):o.pos},[0,h/2,0]);
 if(lens.view!=='Perspective')return alignView(lens.view,orbitPivot,dim*1.2*Math.max(1,overlay.width/overlay.height));
 cam=sub(orbitPivot,mul(editorCamera()[1],o.type==='staticmesh'?Math.max(.23,dim*1.46):Math.max(3.6,dim*1.75)))
}
function fly(dt){
 if(gesture?.kind!=='look')return;
 let axis=(a,b)=>Number(held.has(a))-Number(held.has(b));
 let v=add(add(mul(editorCamera()[1],axis('KeyW','KeyS')),mul(right(az),axis('KeyD','KeyA'))),mul(up,axis('KeyE','KeyQ')));
 if(v.some(Boolean)){orbitPivot=null;gesture.moved=true}
 cam=add(cam,mul(v,dt*lens.speed*(held.has('ShiftLeft')||held.has('ShiftRight')?17:7)))
}
function screen(e){let b=overlay.getBoundingClientRect();return [e.clientX-b.left,e.clientY-b.top]}
function rayOrigin([x,y]){
 return parallel?add(eye,add(mul(R,(2*x/overlay.width-1)/fx),mul(U,(1-2*y/overlay.height)/fy))):eye
}
function ray(x,y){if(parallel)return F;return unit(add(F,add(mul(R,(x*2/overlay.width-1)/fx),mul(U,(1-y*2/overlay.height)/fy))))}
function planeRay(pt,axis,value){
 if(!F)return;
 const origin=rayOrigin(pt),d=ray(...pt),distance=(value-origin[axis])/d[axis];
 if(distance>0&&distance<lens.far)return add(origin,mul(d,distance))
}
function floorRay(pt,y){
 if(!F)return;
 if(y!==undefined)return planeRay(pt,1,y);
 const origin=rayOrigin(pt),d=ray(...pt);
 for(let t=.1;t<lens.far;t+=.09){
 const q=add(origin,mul(d,t)),h=ground(q[0],q[2]);
 if(q[1]<=h){
 let near=Math.max(0,t-.09),far=t;
 for(let i=0;i<7;i++){
  const middle=(near+far)*.5,test=add(origin,mul(d,middle));
  if(test[1]>ground(test[0],test[2]))near=middle;else far=middle
 }
 const exact=add(origin,mul(d,far));q[0]=exact[0];q[2]=exact[2];
 if(Math.max(Math.abs(q[0]),Math.abs(q[2]))>terrainExtent())return;q[1]=ground(q[0],q[2]);return q}
 }
}
function centerGround(){return floorRay([overlay.width/2,overlay.height/2])}
function beginOrbit(pt){
 const direction=editorCamera()[1];
 // Keep a new pivot on the camera's center ray so the first drag has no jump.
 const groundPoint=centerGround();
 orbitPivot??=add(cam,mul(direction,groundPoint?Math.max(.25,dot(sub(groundPoint,cam),direction)):8));
 folHover=null;
 gesture={kind:'orbit',pt,radius:hypot(...sub(orbitPivot,cam))};
 overlay.style.cursor='grabbing';overlay.title='';
 if(tool==='landscape'){lastLandscapePoint=pt;updateLandscapeHover(null)}
}
// The arrow points toward the source, in the same direction sampled by the shaders.
let sunArrow=null;
function drawSunArrow(){
 sunArrow=null;
 const sun=spawn('directional');
 if(!sun?.visible||!selection.includes(sun.id))return;
 const [x,y,z]=project(sun.pos);
 if(z<=.1)return;
 const direction=axesFor(sun.rot)[2],along=dot(direction,F);
 // Differentiate the perspective projection so the icon also works off-axis.
 const dx=dot(direction,R)-(2*x/overlay.width-1)*along/fx;
 const dy=-dot(direction,U)-(2*y/overlay.height-1)*along/fy;
 const extent=hypot(dx,dy);
 const path=new Path2D();
 path.arc(x,y,9,0,tau);path.closePath();
 if(extent>.035){
  const length=clamp(extent*120,37,128);
  const u=dx/extent,v=dy/extent;
  for(const [i,[a,b]] of [[6,-6],[length-23,-6],[length-23,-15],[length,0],[length-23,15],[length-23,6],[6,6]].entries()){
   const px=x+a*u-b*v,py=y+a*v+b*u;
   if(i)path.lineTo(px,py);else path.moveTo(px,py)
  }
  path.closePath()
 }
 ctx.save();ctx.lineJoin='round';ctx.lineWidth=4;ctx.strokeStyle='#261e16';
 ctx.stroke(path);ctx.fillStyle='#fff1a1';ctx.fill(path);
 if(extent<=.035){
  ctx.fillStyle='#261e16';ctx.textAlign='center';ctx.font='bold 15px sans-serif';
  ctx.fillText(along>0?'\u00d7':'\u2022',x,y+5)
 }
 ctx.restore();sunArrow=path
}
function hitObject(pt){
 const sun=spawn('directional');
 if(guides.lights&&sunArrow&&sun?.visible&&selection.includes(sun.id)&&ctx.isPointInPath(sunArrow,...pt))return sun;
 const origin=rayOrigin(pt),d=ray(...pt);let best=Infinity,found=null;
 for(let o of scene.objects){
 if(hiddenObjects.has(o)||lightingObject(o))continue;
 let pos=actor(o)?liveActor(o):o.pos,offset=sub(origin,pos),near=0,far=Infinity;
 axesFor(o.rot).forEach((axis,i)=>{
 let span=meshSize(o)[i]*o.scale[i],low=i===1?0:-span/2;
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
function drawSelectionBox(o,collision=false){
 const base={...o,pos:actor(o)?liveActor(o):o.pos},axes=basis(o),c=o.components.collider,[w,h,d]=collision?[c.width,c.height,c.depth]:meshSize(o);
 const corners=Array.from({length:8},(_,i)=>project(transform(base,[(i&1?.5:-.5)*w,(i&2?h:0),(i&4?.5:-.5)*d],axes)));
 for(let i=0;i<8;i++)for(let k of [1,2,4])if(!(i&k))line(corners[i],corners[i+k],'#ffe69e',1.6)
}
function moveAnchor(){
 const active=selected();
 if(active?.visible&&!hiddenObjects.has(active)&&!active.locked)return active;
 return selectedObjects().find(o=>!hiddenObjects.has(o)&&!o.locked)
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
 if(grid)for(let i=-30;i<=30;i++)for(let j=-30;j<30;j++){
 const c=i===0?'#defaf7a0':i%5===0?'#d3edf778':'#29446640';
 const groundLine=(x,z)=>project([x,ground(x,z)+.02,z]);
 line(groundLine(i,j),groundLine(i,j+1),c);line(groundLine(j,i),groundLine(j+1,i),c)
 }
 if(guides.lights)drawSunArrow();drawHelpers();drawBones();
 if(selected()?.type==='spline'&&tool!=='landscape'&&tool!=='foliage')drawCurveHandles();
 if(tool==='foliage'){drawFoliageBrush();return}
 if(tool==='landscape'){drawLandscapeBrush();return}
 if(guides.outlines)selectedObjects().filter(o=>!hiddenObjects.has(o)&&!lightingObject(o)).forEach(drawSelectionBox);
 const o=moveAnchor();
 if(guides.skeleton&&animatedCharacter(o))return;
 if(!guides.gizmos||!o||globalSetting(o)||tool==='select'||selection.length>1&&tool!=='move')return;
 const pos=actor(o)?liveActor(o):o.pos,axis=basis(o),h=meshSize(o)[1];
 const center=isSun(o)||tool==='rotate'&&!actor(o)?pos:add(pos,mul(axis[1],h*.5)),a=project(center);
 const axes=tool==='move'||(tool==='rotate'&&(rotationSpace==='World'||actor(o)))?worldAxes:axesFor(o.rot);
 if(a[2]<=.1)return;
 let length=clamp(overlay.width*.101,43,80);
 ctx.lineCap='round';
 for(let i of [2,0,1]){
 if(isSun(o)&&tool==='scale')continue;
 if(actor(o)&&(tool==='scale'||tool==='rotate'&&i!==1))continue;
 let dir=axes[i];
 let color=['#ff5355','#55e491','#4a9cff'][i];
 let dx=dot(R,dir)*fx*overlay.width/(2*a[2]),dy=-dot(U,dir)*fy*overlay.height/(2*a[2]),m=hypot(dx,dy);if(m<.001&&tool!=='rotate')continue;
 let u=[dx/m,dy/m],end=[a[0]+u[0]*length,a[1]+u[1]*length,a[2]];
 if(tool==='rotate'){
 let last=null;
 for(let j=0;j<=64;j++){
 const ang=tau*j/64,offset=add(mul(axes[(i+1)%3],cos(ang)),mul(axes[(i+2)%3],sin(ang)));
 const pt=project(add(center,mul(offset,2*a[2]*length/(fx*overlay.width))));
 if(last){line(last,pt,'#171c25aa',5);line(last,pt,color,2.7)}
 handles.push({pt,i,dir,space:actor(o)?'World':rotationSpace});last=pt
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
 if(tool==='scale'&&!actor(o)&&!isSun(o)){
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
 $('#metrics').textContent=mode==='edit'?(tool==='rotate'?rotationSpace:tool==='scale'?'Local':'World')+' space   ·   metres   /   '+Math.round((land.count+placed.count+staticVertices)/3000)+'k static tris':$('#stats').textContent.replace('\n','　').replace('4 draws','5 draws');
 $('#simPause').textContent=paused?'▶':'Ⅱ';
}
function setTool(name){
 if((name==='landscape'||name==='foliage')&&!spawn('landscape')){createWorldItem('landscape');if(!spawn('landscape'))return}
 if(tool!==name)handles=[];
 tool=name;syncRotationSpace();lastLandscapePoint=null;queryAll('[data-tool]').forEach(b=>b.classList.toggle('on',b.dataset.tool===name));
 syncLandscapeControls();folHover=null;syncFoliagePanel();revision++
}
queryAll('[data-tool]').forEach(b=>b.onclick=()=>setTool(b.dataset.tool));setTool(tool);
$('#snapBtn').onclick=()=>$('#snapBtn').classList.toggle('on',snap=!snap);
$('#gridBtn').onclick=()=>$('#gridBtn').classList.toggle('on',grid=!grid);
$('#focus').onclick=()=>focusObject();
overlay.oncontextmenu=e=>e.preventDefault();
overlay.onwheel=e=>{
 e.preventDefault();
 if(!parallel&&(gesture?.kind==='look'||gesture?.kind==='elevate')){
  gesture.moved=true;scrollFlightSpeed(e);return
 }
 if(parallel){lens.width=clamp(lens.width*Math.exp(e.deltaY*.001),.1,220);revision++;return}orbitPivot=null;cam=add(cam,mul(ray(...screen(e)),clamp(-e.deltaY*.012,-4,4)))};
function nearest([x,y]){
 const touchTarget=document.body.classList.contains('touchUI');
 const uniform=handles.find(h=>h.uniform&&hypot(h.pt[0]-x,h.pt[1]-y)<=(touchTarget?16:9));
 if(uniform)return uniform;
 const plane=handles.find(h=>h.polygon&&ctx.isPointInPath(h.polygon,x,y));
 if(plane)return plane;
 let dist=touchTarget?18:11,found;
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
 if(e.button===2&&e.shiftKey)held.add('ShiftLeft');
 if(e.button!==0){gesture={kind:e.button===2&&!parallel?'look':'pan',context:e.button===2,pt,moved:false};return}
 // Wait for motion or release so a left-first camera chord cannot paint or select.
 if(e.pointerType==='mouse'&&!e.altKey&&!e.ctrlKey&&!e.metaKey){
  gesture={kind:'pendingLeft',pt,down:e};return
 }
 beginLeft(e,pt)
};
function beginLeft(e,pt){
 if(!e.altKey&&!e.ctrlKey&&!e.metaKey&&['select','move','rotate','scale'].includes(tool)&&pickBone(pt))return;
 const h=tool==='landscape'||tool==='foliage'?null:nearest(pt),anchor=h?moveAnchor():null;
 const duplicating=!selectedObjects().some(lightingObject)&&e.altKey&&tool==='move'&&anchor&&anchor.type!=='player';
 if(e.altKey&&!duplicating){e.preventDefault();if(parallel)perspectiveAt(viewCenter());beginOrbit(pt);return}
 if(tool==='spline'&&editCurvePoint(pt,e.shiftKey))return;
 if(tool==='foliage'){
  e.preventDefault();folHover=floorRay(pt);
  if(folHover)gesture=beginFoliage(folHover,e.shiftKey);
  return
 }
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
 const moving=selectedObjects().filter(item=>!globalSetting(item)&&!item.locked&&item.visible&&(!duplicating||item.type!=='player'));
 const activeIndex=moving.indexOf(o);if(activeIndex<0)return;
 const original=copy(o);if(actor(o))original.pos=[...liveActor(o)];
 const start=h?.plane?planeRay(pt,h.fixed,h.center[h.fixed]):!h?floorRay(pt,original.pos[1]):null;
 if((!h||h.plane)&&!start)return;
 gesture={kind:h?tool:'terrain',pt,h,o,before:copy(scene),original,start,duplicating,activeIndex,
 moving:moving.map(item=>({item,pos:[...(actor(item)?liveActor(item):item.pos)]}))}
};
overlay.onpointermove=e=>{
 let g=gesture;
 // Pointer Events report the second mouse button as a move, not another down.
 if(g&&e.pointerType==='mouse'&&(e.buttons&3)===3){
  if(g.kind!=='elevate'){
   if(g.kind!=='look'&&g.kind!=='pendingLeft'&&g.kind!=='pan'&&g.kind!=='waitRelease')finish();
   gesture={kind:'elevate',pt:screen(e),moved:true};
   orbitPivot=null;folHover=null;lastLandscapePoint=null;
   if(tool==='landscape')updateLandscapeHover(null)
  }
  const scale=parallel?2*lens.width/overlay.width:.016*lens.speed;
  const horizontal=parallel?R:right(az),vertical=parallel?U:up;
  cam=add(cam,add(mul(horizontal,e.movementX*scale),mul(vertical,-e.movementY*scale)));
  return
 }
 if(g?.kind==='elevate'){
  if(e.buttons&2)gesture={kind:parallel?'pan':'look',pt:screen(e),moved:true};
  else{held.clear();gesture={kind:'waitRelease'}}
  return
 }
 if(g?.kind==='waitRelease')return;
 if(g?.kind==='pendingLeft'){
  const [x,y]=screen(e);
  if(hypot(x-g.pt[0],y-g.pt[1])<2)return;
  gesture=null;beginLeft(g.down,g.pt);g=gesture
 }
 if(g?.kind==='curve'){dragCurvePoint(g,screen(e));return}
 if(g?.kind==='orbit'){
 const pt=screen(e);
 az-=(pt[0]-g.pt[0])*.006;el=clamp(el-(pt[1]-g.pt[1])*.006,-1.53,1.53);
 cam=sub(orbitPivot,mul(editorCamera()[1],g.radius));g.pt=pt;
 if(tool==='landscape')lastLandscapePoint=pt;
 return
 }
 if(tool==='foliage'&&(!g||g.kind==='foliage')){
  folHover=e.altKey&&!g?null:floorRay(screen(e));
  if(g)moveFoliage(g,folHover);
  editorFrame();return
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
 const label=handle&&tool==='rotate'?'Rotate '+handle.space+' '+'XYZ'[handle.i]:handle?.uniform?'Scale proportionally':handle?.plane?'Move '+handle.plane.map(i=>'XYZ'[i]).join('')+' · Lock '+'XYZ'[handle.fixed]:'';
 if(overlay.title!==label)overlay.title=label;
 return
 }
 if(g.kind==='look'||g.kind==='pan'){
 g.moved ||= hypot(...screen(e).map((v,i)=>v-g.pt[i]))>3;
 if(e.movementX||e.movementY)orbitPivot=null;
 if(g.kind==='look'){az-=e.movementX*.004;el=clamp(el-e.movementY*.004,-1.53,1.53)}
 else {const scale=parallel?2*lens.width/overlay.width:.016;cam=add(cam,add(mul(R,-e.movementX*scale),mul(U,e.movementY*scale)))}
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
 }else if(g.kind==='rotate'){
 const delta=(dx-dy)*.7;
 if(actor(o))fieldSet(o,'rot',1,quant(original.rot[1]+delta,15));
 else{
  const angles=rotateAround(original.rot,h.dir,quant(delta,15),o.rot);
  angles.forEach((value,i)=>fieldSet(o,'rot',i,value))
 }
 }else{
 const {i,u}=h,amount=dx*u[0]+dy*u[1];
 fieldSet(o,'scale',i,quant(original.scale[i]+amount*.014,.1))
 }
 properties();rebuild()
};
function finish(e){
 if(gesture?.kind==='pendingLeft'&&e?.type==='pointerup'){
  const {down,pt}=gesture;gesture=null;beginLeft(down,pt)
 }
 const g=gesture;gesture=null;held.clear();if(!g)return;
 if(g.kind==='orbit'){
 overlay.style.cursor='default';
 if(tool==='landscape'&&!e?.altKey&&lastLandscapePoint)updateLandscapeHover(floorRay(lastLandscapePoint));
 return
 }
 if(g.context&&!g.moved&&e?.type==='pointerup'){
  contextPoint=floorRay(g.pt);const hit=hitObject(g.pt);
  if(hit&&!selection.includes(hit.id))selectObject(hit.id);
  showObjectMenu(e,contextPoint,hit||selected(),true)
 }
 if(g.kind==='foliage'&&g.moved){rebuild();commit(g.before);return}
 if(g.before&&g.moved)commit(g.before)
 else if(g.kind==='terrain'&&!g.duplicating&&e?.type==='pointerup')selectObject(g.o.id)
}
overlay.onpointerup=overlay.onpointercancel=finish;
overlay.onlostpointercapture=e=>{if(!e.buttons)finish(e)};
window.addEventListener('pointermove',e=>{if(e.pointerType!=='touch'&&gesture&&e.target!==overlay)overlay.onpointermove(e)},true);
window.addEventListener('pointerup',e=>{if(e.pointerType!=='touch'&&gesture&&e.target!==overlay)finish(e)},true);
window.addEventListener('pointercancel',e=>{if(e.pointerType!=='touch'&&gesture&&e.target!==overlay)finish(e)},true);
overlay.onpointerleave=()=>{if(tool==='foliage'){folHover=null;editorFrame()}if(tool==='landscape'&&!gesture){lastLandscapePoint=null;updateLandscapeHover(null)}};
window.addEventListener('blur',()=>finish());
$('#here').onclick=()=>switchMode('play',false,contextPoint);
$('#drop').onclick=()=>mutate(()=>{let o=selected();o.pos=contextPoint.map(n=>+n.toFixed(3));if(actor(o))putActor(o)});
overlay.ondragover=e=>e.preventDefault();
overlay.ondrop=e=>{e.preventDefault();const t=e.dataTransfer.getData('text/plain');if(t.startsWith('finish:'))assignSlot(hitObject(screen(e)),0,t.slice(7));else if(t.startsWith('mesh:'))placeMesh(t.slice(5),floorRay(screen(e)));else if(t.startsWith('prefab:'))placePrefab(t.slice(7),floorRay(screen(e)));else if(t!=='staticmesh'&&Object.hasOwn(catalog,t))addObject(t,floorRay(screen(e)))};
window.addEventListener('keydown',e=>{
 if(!qaMode&&workspaceShortcut(e)){e.preventDefault();e.stopImmediatePropagation();return}
 if(document.querySelector('dialog[open]')&&!$('#help').open&&!$('#material').open)return;
 if(!qaMode&&displayShortcut(e)){e.preventDefault();e.stopImmediatePropagation();return}
 if(qaMode||playOnly||document.querySelector("dialog.projectLauncher[open]"))return;
 if($('#material').open){e.stopImmediatePropagation();return}
 if(e.target.id==='outlinerName'||e.target.id==='outlinerDivider')return;
 const k=e.code,ctrl=e.ctrlKey||e.metaKey;
 if(!$('#help').open&&['F5','F6','F8'].includes(k))document.activeElement.blur();
 else if(e.target.matches?.('input,select,textarea')||$('#help').open){
 if(isEditor()){e.stopImmediatePropagation();if(k==='Enter')e.target.blur();if(ctrl&&k==='KeyS'){e.preventDefault();saveScene()}}
 return
 }
 if(k==='F3'){
  e.preventDefault();e.stopImmediatePropagation();
  if(!e.repeat){guides.stats=!guides.stats;revision++}
  return
 }
 if(k==='F5'||k==='F6'||k==='F8'){
 e.stopImmediatePropagation();e.preventDefault();if(e.repeat)return;
 finish();switchMode(k==='F8'?(mode==='sim'?'play':'sim'):mode==='edit'?(k==='F5'?'play':'sim'):'edit');return
 }
 if(!isEditor())return;
 e.stopImmediatePropagation();
 if(tool==='landscape'&&!gesture&&e.key==='Alt')updateLandscapeHover(null);
 if(tool==='foliage'&&['BracketLeft','BracketRight'].includes(k)){
  e.preventDefault();folRadius.value=+folRadius.value+(k==='BracketLeft'?-.25:.25);folRadius.oninput();return
 }
 if(tool==='landscape'&&['BracketLeft','BracketRight'].includes(k)){
  e.preventDefault();landscapeRadius.value=+landscapeRadius.value+(k==='BracketLeft'?-.25:.25);landscapeRadius.oninput();return
 }
 if(k==='KeyP'&&!ctrl&&!e.repeat){navOverlay=!navOverlay;revision++;return}
 if(gesture?.kind==='look'||gesture?.kind==='elevate'){held.add(k);e.preventDefault();return}
 if(e.repeat||gesture){if(ctrl)e.preventDefault();return}
 if(!ctrl&&!e.altKey){
  const style={Digit4:3,Digit5:2,Digit6:0,KeyU:1}[k];
  if(style!==undefined){setViewStyle(style);return}
  if(k==='KeyW'&&e.shiftKey){toggleEdges();return}
 }
 const fn=ctrl?{KeyD:duplicate,KeyZ:()=>undoScene(e.shiftKey),KeyY:()=>undoScene(true),KeyS:()=>saveScene()}[k]:
 {KeyQ:()=>setTool('select'),KeyW:()=>setTool('move'),KeyE:()=>setTool('rotate'),KeyR:()=>setTool('scale'),KeyA:frameWorld,KeyF:()=>focusObject(),Delete:removeObject,End:groundObject,Escape:()=>{if(tool==='landscape'||tool==='spline')setTool('move');else selectObject(null);$('#context').hidden=$('#menu').hidden=true},F1:()=>openHelp(true),F2:renameInOutliner}[k];
 if(fn){e.preventDefault();fn()}
},true);
window.addEventListener('keyup',e=>{
 held.delete(e.code);
 if(e.key==='Shift'&&!e.shiftKey){held.delete('ShiftLeft');held.delete('ShiftRight')}
 if(e.key==='Alt'&&tool==='landscape'&&!gesture&&lastLandscapePoint)updateLandscapeHover(floorRay(lastLandscapePoint))
});
new ResizeObserver(()=>{revision++;resize()}).observe(canvas);

