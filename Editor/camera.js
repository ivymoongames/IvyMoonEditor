'use strict';
const lens={view:'Perspective',width:10,speed:1,fov:68,near:.04,far:200};
const flightSpeed={min:.1,max:8,step:.1};
const speedBadge=document.createElement('div');
speedBadge.id='speedBadge';speedBadge.hidden=true;$('#view').append(speedBadge);
let speedBadgeTimer,wheelRemainder=0,lastSpeedScroll=0;
function scrollFlightSpeed(e){
 const delta=e.deltaY*(e.deltaMode===1?32:e.deltaMode===2?100:1);
 if(!delta)return;
 const {min,max,step}=flightSpeed;
 const now=performance.now();
 if(now-lastSpeedScroll>220||wheelRemainder*delta>0)wheelRemainder=0;
 lastSpeedScroll=now;
 wheelRemainder-=delta/100;
 if(Math.abs(wheelRemainder)<.8)return;
 const amount=clamp(Math.round(wheelRemainder),-3,3);
 wheelRemainder=0;
 const change=Math.sign(amount)*Math.max(step,Math.abs(lens.speed*(Math.pow(1.25,amount)-1)));
 lens.speed=clamp(Math.round((lens.speed+change)*10)/10,min,max);
 const input=$('#flightSpeed');if(input)input.value=lens.speed;
 speedBadge.textContent='Camera speed ×'+lens.speed.toFixed(1);
 speedBadge.hidden=false;clearTimeout(speedBadgeTimer);
 speedBadgeTimer=setTimeout(()=>speedBadge.hidden=true,950)
}
const guides={skeleton:false,xray:true,boneNames:false,hideMesh:false,outlines:true,gizmos:true,lights:true,waypoints:true,collision:false,perception:true,names:false,stats:false};
const sides={Front:[0,0],Back:[PI,0],Left:[-PI/2,0],Right:[PI/2,0],Top:[0,-PI/2],Bottom:[0,PI/2]};
let priorView;
function cameraState(){return {cam:[...cam],az,el,lens:{...lens},pivot:orbitPivot}}
function restoreView(v){
 if(!v)return;
 cam=[...v.cam];az=v.az;el=v.el;Object.assign(lens,v.lens);orbitPivot=v.pivot;revision++
}
function viewCenter(){
 return lens.view==='Perspective'?orbitPivot||centerGround()||add(cam,mul(editorCamera()[1],10)):add(cam,mul(editorCamera()[1],lens.depth))
}
function perspectiveAt(p,yaw=.65,pitch=-.55){
 az=yaw;el=pitch;lens.view='Perspective';orbitPivot=p;
 cam=sub(p,mul(editorCamera()[1],lens.width/Math.tan(lens.fov*PI/360)));revision++
}
function alignView(name,p=viewCenter(),width){
 if(name==='Perspective')return lens.view==='Perspective'?undefined:restoreView(priorView);
 if(lens.view==='Perspective'){
  priorView=cameraState();
  lens.width=clamp(hypot(...sub(cam,p))*Math.tan(lens.fov*PI/360),1,160)
 }
 lens.view=name;lens.width=width??lens.width;lens.depth=Math.min(75,lens.far/2);
 if(sides[name])[az,el]=sides[name];
 orbitPivot=p;cam=sub(p,mul(editorCamera()[1],lens.depth));revision++
}
function showStartupProfile(){
 const dialog=document.createElement('dialog');
 dialog.id='startupReport';dialog.setAttribute('aria-labelledby','startupTitle');
 control(dialog,'h2','Startup profiler').id='startupTitle';
 const actions=control(dialog,'div','');
 const report=()=>meshResidency.report()+'\n\n'+startupProfile.report();
 const output=control(dialog,'pre',report());
 output.tabIndex=0;
 const status=control(dialog,'small','This page load only · milliseconds');
 status.setAttribute('role','status');
 action(actions,'Refresh',()=>{output.textContent=report();status.textContent='Updated'});
 action(actions,'Release unused meshes',()=>{
  const count=meshResidency.trim();
  output.textContent=report();status.textContent=count+' released · scene references and edits kept'
 });
 action(actions,'Copy report',async()=>{
  try{
   await navigator.clipboard.writeText(output.textContent);
   status.textContent='Report copied'
  }catch{
   window.getSelection().selectAllChildren(output);
   status.textContent='Report selected · use Ctrl+C or Cmd+C'
  }
 });
 action(actions,'Close',()=>dialog.close());
 dialog.onclose=()=>dialog.remove();
 document.body.append(dialog);dialog.showModal()
}
function frameWorld(){
 const w=(terrainExtent()||30)*1.12*Math.max(1,overlay.width/overlay.height);
 if(lens.view==='Perspective'){lens.width=w*1.5;perspectiveAt([0,0,0],az,el)}
 else alignView(lens.view,[0,0,0],w)
}
{
const panel=$('#cameraPanel');
panel.style.cssText='position:fixed;margin:0;background:#19222d;color:#e6f1ff;border:1px solid #465566;border-radius:7px;padding:12px;width:282px;max-height:75vh;overflow:auto;font:13px Segoe UI';
panel.addEventListener('beforetoggle',e=>{
 if(e.newState!=='open')return;
 const r=$('#cameraMenu').getBoundingClientRect();
 panel.style.left=Math.max(0,Math.min(innerWidth-310,r.x))+'px';panel.style.top=r.bottom+4+'px';
 panel.replaceChildren();
 function group(title){
  const h=document.createElement('h4');h.textContent=title;h.style.cssText='margin:8px 0;color:#86ddc4';panel.append(h);
  const g=document.createElement('div');g.style.cssText='display:grid;grid-template-columns:repeat(2,1fr);gap:5px';panel.append(g);return g
 }
 function button(label,fn){
  const b=document.createElement('button');b.textContent=label;b.onclick=()=>{panel.hidePopover();fn();revision++};g.append(b)
 }
 let g=group('Camera');
 for(const name of ['Perspective','Orthographic',...Object.keys(sides)])button((name===lens.view?'✓ ':'')+name,()=>alignView(name));
 button('Frame selected · F',()=>focusObject());button('Frame all · A',frameWorld);
 button('Reset view',()=>restoreView({cam:[5.2,7.3,12.25],az:.36,el:-.378,pivot:null,lens:{view:'Perspective',fov:68,near:.04,far:200,width:10,speed:1}}));
 button('Last perspective',()=>restoreView(priorView));
 g=group('Lens and movement');
 for(const [k,label,min,max,step] of [['speed','Speed ×',flightSpeed.min,flightSpeed.max,flightSpeed.step],['fov','FOV °',20,115,1],['near','Near',.01,2,.01],['far','Far',100,800,10]]){
  const l=document.createElement('label'),input=document.createElement('input');
  if(k==='speed')input.id='flightSpeed';
  l.textContent=label+' ';Object.assign(input,{type:'number',min,max,step,value:lens[k]});input.style.width='65px';
  input.onchange=()=>{input.value=lens[k]=clamp(+input.value,min,max);revision++};l.append(input);g.append(l)
 }
 g=group('Show');
 for(const [k,v] of Object.entries({...guides,grid,navigation:navOverlay})){
  const l=document.createElement('label'),input=document.createElement('input');
  input.type='checkbox';input.checked=v;
  input.onchange=()=>{if(k==='navigation')navOverlay=input.checked;else if(k==='grid')$('#gridBtn').click();else guides[k]=input.checked;if(input.checked&&['hideMesh','boneNames'].includes(k)){guides.skeleton=true;g.querySelector('input').checked=true}revision++};
  l.append(input,' '+(({xray:'X-ray bones',boneNames:'Bone names',hideMesh:'Hide mesh'})[k]|| (k==='navigation'?'Navigation · P':k==='stats'?'Profiler · F3':k[0].toUpperCase()+k.slice(1))));g.append(l)
 }
 button('Startup profiler',showStartupProfile).title='Shift+F3 · Show this page load';
 g=group('Bookmarks');
 for(let i=1;i<=3;i++){
  const key=mapKey+'.view.'+scene.name+'.'+i;
  button('Save '+i,()=>localStorage.setItem(key,JSON.stringify({...cameraState(),priorView})));
  button('Go to '+i,()=>{const v=JSON.parse(localStorage.getItem(key));if(v){priorView=v.priorView;restoreView(v)}else toast('Empty bookmark')})
 }
});

}
