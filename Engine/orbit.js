'use strict';
// The local player remains the input owner. Camera pose lives only in Play.
const orbitInput=(()=>{
 const pointers=new Map();
 let tapStart=null;
 let azimuth,tilt,radius,pivot,ortho=false,width,fov;
 function clear(){pointers.clear();tapStart=null}
 function start(){
  clear();
  const o=spawn('player'),cfg=o?.components.orbitCamera;
  document.body.classList.toggle('orbitPlay',!!cfg&&mode==='play');
  ortho=false;if(!cfg)return;
  const match=cfg.projection==='Match editor'&&typeof lens!=='undefined'&&lens.view!=='Perspective';
  ortho=match||cfg.projection==='Orthographic';width=cfg.width/2;fov=cfg.fov;
  if(match){
   azimuth=az;tilt=-el;pivot=viewCenter().slice();width=lens.width;radius=lens.depth;return
  }
  azimuth=cfg.angle*PI/180;tilt=cfg.pitch*PI/180;radius=cfg.distance*Math.max(1,canvas.clientWidth/canvas.clientHeight/1.75);pivot=o.pos.slice()
 }
 function view(){
  const d=add(mul(front(azimuth),cos(tilt)),mul(up,-sin(tilt)));
  return [sub(pivot,mul(d,radius)),d]
 }
 function pan(dx,dy){
  const scale=2*(ortho?width:radius*Math.tan(fov*PI/360))/Math.max(1,canvas.clientWidth);
  const vertical=ortho?add(mul(front(azimuth),sin(tilt)),mul(up,cos(tilt))):mul(front(azimuth),1/sin(tilt));
  pivot=add(pivot,add(mul(right(azimuth),-dx*scale),mul(vertical,dy*scale)))
 }
 function tick(dt){
  const speed=dt*canvas.clientWidth*.36;
  if(axes[0]||axes[1]||keys.size)pan(speed*(keyAxis('KeyA','KeyD')-axes[0]),speed*(keyAxis('KeyW','KeyS')-axes[1]));
  azimuth+=dt*1.6*(keyAxis('KeyE','KeyQ')-axes[2]);
  if(axes[3])tilt=clamp(tilt+dt*axes[3],ortho?-PI/2:.24,PI/2)
 }
 function zoomBy(scale){
  if(ortho)width=clamp(width*scale,.1,220);
  else radius=clamp(radius*scale,1,90)
 }
 function pair(){
  const [[x,y],[a,b]]=pointers.values();
  return [(x+a)/2,(y+b)/2,Math.max(8,hypot(x-a,y-b))]
 }
 function receive(e){
  if(mode!=='play'||!orbitPlayer())return;
  e.stopImmediatePropagation();if(e.cancelable)e.preventDefault();
  if(paused||editing){clear();return}
  const id=e.pointerId,pt=[e.clientX,e.clientY];
  if(e.type==='wheel'){zoomBy(Math.exp(e.deltaY*.0012));return}
  if(e.type==='pointerdown'){
   tapStart=!pointers.size&&e.button===0&&!e.shiftKey?pt:null;
   if(pointers.size<2){canvas.setPointerCapture(id);pointers.set(id,pt)}
   return
  }
  const prev=pointers.get(id);if(!prev){if(e.type==='pointermove')gridPlay.hover(e);return}
  if(tapStart&&hypot(pt[0]-tapStart[0],pt[1]-tapStart[1])>5)tapStart=null;
  if(e.type!=='pointermove'){pointers.delete(id);if(tapStart&&e.type==='pointerup')gridPlay.tap(e);tapStart=null;return}
  if(tapStart)return;
  const old=pointers.size===2?pair():null;
  pointers.set(id,pt);
  const x=pt[0]-prev[0],y=pt[1]-prev[1];
  if(old){
   const [a,b,d]=pair();pan(a-old[0],b-old[1]);zoomBy(old[2]/d)
  }else if((e.buttons&6)||e.shiftKey)pan(x,y);
  else{azimuth-=x*.007;tilt=clamp(tilt+y*.006,ortho?-PI/2:.24,PI/2)}
 }
 for(const type of ['pointerdown','pointermove','pointerup','lostpointercapture','pointercancel','wheel'])
  canvas.addEventListener(type,receive,{capture:true,passive:false});
 window.addEventListener('blur',clear);
 return {start,view,tick,clear,get width(){return ortho?(game.fitWidth?.(width,canvas.clientWidth,canvas.clientHeight)??width):0},get fov(){return fov},get heading(){return azimuth}}
})();
function orbitPlayer(){return spawn('player')?.components.orbitCamera}
