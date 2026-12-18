'use strict';
// Touch owns its own pointers. The editor still performs all object edits and undo.
window.ivyTouch=(()=>{
 const body=document.body,coarse=matchMedia('(pointer:coarse)');
 const dock=control(body,'nav',''),gamepad=control(body,'div','');
 dock.id='touchDock';gamepad.id='touchPlay';
 const tabs=new Map(),fingers=new Map();
 let active='',pending=null,timer,stickId=null,viewFinger=null,orbitOnly=false;
 function panel(id=''){
  if(!body.classList.contains('touchUI'))return;
  if(id&&body.classList.contains('maxView'))maximizeView(false);
  active=id;body.dataset.panel=id;
  for(const [key,b] of tabs){
   b.classList.toggle('on',id===key);b.setAttribute('aria-expanded',String(id===key))
  }
 }
 for(const [id,title] of [['left','Outliner'],['library','Content'],['right','Inspector'],['viewOptions','View']]){
  const button=action(dock,title,()=>panel(active===id?'':id));
  tabs.set(id,button)
 }
 const collapse=action($('#tools'),'Hide',()=>{
  const hidden=body.classList.toggle('touchQuiet');
  collapse.textContent=hidden?'Tools':'Hide'
 });
 collapse.id='touchCollapse';
 const orbit=action(dock,'Orbit',()=>{panel();setOrbit(!orbitOnly)});
 function setOrbit(on){
  orbitOnly=on;orbit.classList.toggle('on',on);orbit.setAttribute('aria-pressed',String(on));
  body.classList.toggle('touchOrbit',on)
 }
 $('#tools').addEventListener('click',e=>{if(e.target.closest('[data-tool]'))setOrbit(false)});
 $('#assets').addEventListener('click',e=>{
  const b=e.target.closest('button');
  if(!body.classList.contains('touchUI')||!b?.ondblclick||e.detail>1)return;
  panel();b.ondblclick()
 });
 $('#assets').addEventListener('dblclick',e=>{if(body.classList.contains('touchUI'))e.stopPropagation()},true);
 $('#hierarchy').addEventListener('click',e=>{
  if(e.target.closest('.objectLabel'))panel()
 });
 const stick=control(gamepad,'div',''),thumb=control(stick,'span',''),buttons=control(gamepad,'div','');
 stick.id='touchStick';buttons.id='touchActions';
 stick.setAttribute('aria-label','Move');
 const pauseTouch=action(gamepad,'Pause',suspendPlay);
 pauseTouch.id='touchPause';
 const restart=action($('#resumeGame'),'Restart',()=>{actions.KeyT();resumePlay()});
 restart.id='touchRestart';
 function playing(){return mode==='play'&&!paused&&!editing}
 function refreshButtons(){
  buttons.replaceChildren();
  if(mode!=='play')return;
  const player=spawn('player'),kit=player?.components.abilities;
  const items=kit?.enabled?kit.items||[]:[];
  const addButton=(name,fn)=>{
   const b=control(buttons,'button',name);
   b.title=name;
   b.onpointerdown=e=>{
    if(e.pointerType==='touch'&&playing()){e.preventDefault();fn()}
   };
   b.onclick=e=>{if(playing()&&(e.pointerType==='mouse'||e.detail===0))fn()}
  };
  for(const key of ['Key 1','Key 2','Key 3','Key 4']){
   const item=items.find(i=>i.trigger===key);
   if(item)addButton(item.name,()=>triggerAbilities(player,key))
  }
  addButton('Lock',actions.KeyQ);
  for(const [title,key] of [['Reach','KeyE'],['Heavy','KeyK'],['Light','KeyJ']]){
   if(items.some(i=>i.trigger===title+' input'))addButton(title,actions[key])
  }
  addButton('Jump',actions.Space)
 }
 function moveStick(e){
  const r=stick.getBoundingClientRect(),radius=r.width*.38;
  const x=e.clientX-r.left-r.width/2,y=e.clientY-r.top-r.height/2;
  const len=hypot(x,y),factor=len<radius*.09?0:1/Math.max(radius,len);
  touchMove[0]=x*factor;touchMove[1]=y*factor;
  thumb.style.transform='translate('+touchMove[0]*radius+'px,'+touchMove[1]*radius+'px)'
 }
 function clearStick(){stickId=null;touchMove.fill(0);thumb.style.transform=''}
 stick.onpointerdown=e=>{
  if(stickId!==null||!playing())return;
  e.preventDefault();stickId=e.pointerId;stick.setPointerCapture(stickId);moveStick(e)
 };
 stick.onpointermove=e=>{if(e.pointerId===stickId)moveStick(e)};
 stick.onpointerup=stick.onpointercancel=stick.onlostpointercapture=e=>{if(e.pointerId===stickId)clearStick()};
 canvas.addEventListener('pointerdown',e=>{
  if(e.pointerType!=='touch'||!playing()||viewFinger)return;
  e.preventDefault();viewFinger=e;canvas.setPointerCapture(e.pointerId)
 });
 canvas.addEventListener('pointermove',e=>{
  if(viewFinger?.pointerId!==e.pointerId||!playing())return;
  look((e.clientX-viewFinger.clientX)*.005,(e.clientY-viewFinger.clientY)*.005);viewFinger=e
 });
 for(const type of ['pointerup','pointercancel','lostpointercapture'])
  canvas.addEventListener(type,e=>{if(viewFinger?.pointerId===e.pointerId)viewFinger=null});
 function pair(){
  const [[x,y],[u,v]]=fingers.values();
  return [(x+u)/2,(y+v)/2,Math.max(12,hypot(u-x,v-y))]
 }
 function panZoom([x,y,d],[u,v,next]){
  const pivot=viewCenter(),dir=editorCamera()[1];
  const radius=Math.max(.15,dot(sub(pivot,cam),dir));
  const width=parallel?lens.width:radius*Math.tan(lens.fov*PI/360);
  const shift=add(mul(R,(x-u)*2*width/overlay.width),mul(U,(v-y)*2*width/overlay.width));
  cam=add(cam,shift);
  if(parallel)lens.width=clamp(width*d/next,.1,200);
  else{
   orbitPivot=add(cam,mul(dir,radius));
   cam=sub(orbitPivot,mul(dir,clamp(radius*d/next,.16,lens.far*.92)))
  }
  revision++
 }
 function clearPending(){clearTimeout(timer);pending=null}
 function reset(){
  if(fingers.size)finish();
  fingers.clear();clearPending();clearStick();viewFinger=null
 }
 function down(e){
  if(!eye||fingers.size>=2)return;
  if(!$('#context').hidden||!$('#menu').hidden){$('#context').hidden=$('#menu').hidden=true;return}
  if(active){panel();return}
  document.activeElement.blur();$('#context').hidden=true;
  overlay.setPointerCapture(e.pointerId);
  const pt=screen(e);fingers.set(e.pointerId,pt);
  if(fingers.size===2){clearPending();finish();return}
  pending={e,pt};
  timer=setTimeout(()=>{
   if(!pending)return;
   clearPending();
   if(orbitOnly)return;
   const hit=hitObject(pt);
   if(hit&&!selection.includes(hit.id))selectObject(hit.id);
   contextPoint=floorRay(pt);showObjectMenu(e,contextPoint,hit||selected(),true)
  },520)
 }
 function move(e){
  if(!fingers.has(e.pointerId))return;
  const old=fingers.size===2?pair():null,pt=screen(e);
  fingers.set(e.pointerId,pt);
  if(old){panZoom(old,pair());return}
  if(pending){
   const start=pending.pt;
   if(hypot(pt[0]-start[0],pt[1]-start[1])<7)return;
   const first=pending.e;clearPending();
   if(!orbitOnly&&(['landscape','foliage','spline'].includes(tool)||rangeAt(start)||nearest(start)))beginLeft(first,start);
   else if(!parallel)beginOrbit(start);
   else gesture={kind:'touchPan',pt:start}
  }
  if(gesture?.kind==='touchPan'){
   panZoom([...gesture.pt,1],[...pt,1]);gesture.pt=pt
  }else if(gesture)overlay.onpointermove(e)
 }
 function end(e){
  if(!fingers.delete(e.pointerId))return;
  if(pending&&e.type==='pointerup'&&!orbitOnly)beginLeft(pending.e,pending.pt);
  clearPending();finish(e)
 }
 for(const [name,handler] of Object.entries({pointerdown:down,pointermove:move,pointerup:end,pointercancel:end,lostpointercapture:end})){
  overlay.addEventListener(name,e=>{
   if(e.pointerType!=='touch')return;
   e.stopImmediatePropagation();if(e.cancelable)e.preventDefault();handler(e)
  },true)
 }
 function modeChanged(){reset();panel();setOrbit(false);refreshButtons()}
 function layout(enabled){
  body.classList.toggle('touchUI',enabled);
  modeChanged();resize();revision++
 }
 coarse.addEventListener('change',()=>layout(coarse.matches));
 window.addEventListener('pointerdown',e=>{
  if(e.pointerType==='touch'&&!body.classList.contains('touchUI'))layout(true)
 },true);
 window.addEventListener('blur',reset);
 window.addEventListener('orientationchange',reset);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)reset()});
 if(coarse.matches)layout(true);
 return {panel,reset,modeChanged}
})();
