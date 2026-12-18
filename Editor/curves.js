'use strict';
function curveInspector(o,componentName,el,definitions,targets=[o]){
 const data=o.components[componentName];
 const group=control(el,'div','');group.className='curveLauncher';
 const names=Object.keys(definitions);
 const menu=control(group,'select','');menu.setAttribute('aria-label','Motion curve');
 for(const name of names)menu.add(new Option(definitions[name].title+(data.motionCurves?.[name]?' •':''),name));
 action(group,'Edit curves…',()=>openCurveEditor(o,componentName,definitions,menu.value,undefined,targets)).disabled=o.locked
}

// Keep each modal session local until Apply. One Apply is one scene history entry.
function openCurveEditor(owner,componentName,definitions,initial,previewHook=game.previewCurve?.bind(game),targets=[owner]){
 if(owner.locked||mode!=='edit')return;
 const data=owner.components[componentName];
 const originalView=cameraState(),height=canvas.clientHeight,width=canvas.clientWidth;
 function framePreview(){
  if(originalView.lens.view!=='Perspective'&&width&&height){
   lens.width=originalView.lens.width*Math.max(1,canvas.clientWidth*height/(width*Math.max(1,canvas.clientHeight)))
  }
  resize();revision++
 }
 const dialog=control(document.body,'dialog','');dialog.className='curveEditor';
 const row=control(dialog,'div','');row.className='curveRow';
 control(row,'strong',targets.length>1?'Motion curves · '+targets.length+' members · preview '+owner.name:'Motion curves');
 const channel=control(row,'select','');channel.setAttribute('aria-label','Motion curve');
 for(const [name,spec] of Object.entries(definitions))channel.add(new Option(spec.title,name));
 const graph=control(dialog,'canvas','');graph.setAttribute('aria-label','Keyframe graph');
 const tools=control(dialog,'div','');tools.className='curveRow';
 const bottom=control(dialog,'div','');bottom.className='curveRow';
 const fields=[],past=[],future=[];
 let draft=copy(data.motionCurves||{}),name=initial,index=0,phase=0,drag=null,handles=[],view;
 let running=false,last=0,raf=0,seconds=1;
 const spec=()=>definitions[name],keys=()=>draft[name]??spec().keys;
 const snapshot=()=>({draft:copy(draft),name,index,phase});
 const round=n=>Math.round(n*10000)/10000;
 function record(before){
  if(equalSetting(before.draft,draft))return;
  past.push(before);future.length=0;
  if(past.length>80)past.shift()
 }
 function restore(from,to){
  if(!from.length||drag)return;
  stop();to.push(snapshot());({draft,name,index,phase}=from.pop());fit();redraw()
 }
 function edit(fn){
  stop();const before=snapshot();
  draft[name]=copy(keys());fn(draft[name]);record(before);fit();redraw()
 }
 const undo=action(row,'Undo',()=>restore(past,future));
 const redo=action(row,'Redo',()=>restore(future,past));
 action(row,'Reset curve',()=>edit(()=>{delete draft[name];index=0;phase=0}));
 action(row,'Fit',()=>{fit();redraw()});
 const apply=action(row,'Apply',()=>{
  if(drag)return;
  for(const [id,list] of Object.entries(draft))animationCurve.validate(list,definitions[id]);
  const changed=Object.keys(definitions).filter(id=>!equalSetting(data.motionCurves?.[id],draft[id]));
  close();
  if(changed.length)mutate(()=>{
   for(const item of targets){
    const component=item.components[componentName];
    const curves=component.motionCurves??={};
    for(const id of changed){
     const dest=componentName==='propertyAnimation'?component.tracks[data.tracks.findIndex(t=>t.id===id)]?.id:id;
     if(!dest)continue;
     if(draft[id])curves[dest]=copy(draft[id]);else delete curves[dest]
    }
    if(!Object.keys(curves).length)delete component.motionCurves
   }
  })
 });
 apply.className='on';
 action(row,'Cancel',close);
 channel.onchange=()=>{stop();name=channel.value;index=0;phase=0;fit();redraw()};
 const selector=control(tools,'select','');selector.setAttribute('aria-label','Selected key');
 selector.onchange=()=>select(+selector.value);
 function select(i){stop();index=i;phase=keys()[i][0];redraw()}
 const insert=action(tools,'+ Key',()=>addKey(phase,animationCurve.sample(keys(),phase)));
 const remove=action(tools,'Delete',()=>edit(list=>{list.splice(index,1);phase=list[--index][0]}));
 function addKey(time,value){
  const list=keys(),i=list.findIndex(k=>k[0]>=time);
  if(list.length>=256||i<1||time-list[i-1][0]<.0001||list[i][0]-time<.0001)return;
  const slope=round(clamp((animationCurve.sample(list,time+.00001)-animationCurve.sample(list,time-.00001))/.00002,-10000,10000));
  edit(points=>{
   index=i;phase=time;
   points.splice(i,0,[time,round(clamp(value,-10000,10000)),slope,slope,points[i-1][4]])
  })
 }
 function change(list,field,value){
  if(field===0){
   if(!index||index===list.length-1)return;
   phase=round(clamp(value,list[index-1][0]+.0001,list[index+1][0]-.0001));list[index][0]=phase
  }else if(field!==1||!spec().fixedEnds||index>0&&index<list.length-1){
   list[index][field]=round(clamp(value,-10000,10000))
  }
 }
 for(const [i,label] of ['Time','Value','In','Out'].entries()){
  const input=control(control(tools,'label',label),'input','');
  Object.assign(input,{type:'number',step:i===0?'.01':'.05'});
  input.onchange=()=>{if(Number.isFinite(input.valueAsNumber))edit(list=>change(list,i,input.valueAsNumber));else redraw()};
  fields.push(input)
 }
 const modeMenu=control(tools,'select','');modeMenu.setAttribute('aria-label','Outgoing interpolation');
 for(const m of animationCurve.modes)modeMenu.add(new Option(m,m));
 modeMenu.onchange=()=>edit(list=>list[index][4]=modeMenu.value);
 const play=action(bottom,'Preview',()=>{
  if(running)return stop();
  if(phase===1)phase=0;
  running=true;last=performance.now();play.textContent='Pause';raf=requestAnimationFrame(tick)
 });
 const scrub=control(bottom,'input','');Object.assign(scrub,{type:'range',min:0,max:1,step:.0001});
 scrub.setAttribute('aria-label','Preview time');
 scrub.oninput=()=>{stop();phase=+scrub.value;redraw()};
 const readout=control(bottom,'output',''),hint=control(bottom,'span','');
 function stop(){running=false;cancelAnimationFrame(raf);play.textContent='Preview'}
 function tick(now){
  if(!running)return;
  phase=Math.min(1,phase+(now-last)/(1000*seconds));last=now;redraw();
  if(phase===1)stop();else raf=requestAnimationFrame(tick)
 }
 function fit(){
  let low=0,high=1;
  const include=v=>{low=Math.min(low,v);high=Math.max(high,v)};
  for(const k of keys())include(k[1]);
  for(let i=0;i<=300;i++)include(animationCurve.sample(keys(),i/300));
  const pad=(high-low)*.2;
  view={low:low-pad,high:high+pad}
 }
 function geometry(){
  const w=graph.clientWidth,h=graph.clientHeight,xScale=Math.max(1,w-74),yScale=Math.max(1,h-32)/(view.high-view.low);
  return {w,h,xScale,yScale,x:t=>52+t*xScale,y:v=>8+(view.high-v)*yScale,
   time:x=>(x-52)/xScale,value:y=>view.high-(y-8)/yScale}
 }
 function draw(){
  const {w,h,xScale,yScale,x,y}=geometry(),ratio=window.devicePixelRatio||1;
  if(!w||!h)return;
  if(graph.width!==Math.round(w*ratio)||graph.height!==Math.round(h*ratio)){
   graph.width=Math.round(w*ratio);graph.height=Math.round(h*ratio)
  }
  const c=graph.getContext('2d');c.setTransform(ratio,0,0,ratio,0,0);c.clearRect(0,0,w,h);
  const list=keys(),active=list[index];
  const line=(a,b,u,v,color)=>{
   c.strokeStyle=color;c.beginPath();c.moveTo(a,b);c.lineTo(u,v);c.stroke()
  };
  const dot=(a,b,r,color)=>{
   c.fillStyle=color;c.beginPath();c.arc(a,b,r,0,Math.PI*2);c.fill()
  };
  c.font='11px Segoe UI';c.fillStyle='#a5b5c8';
  for(let i=0;i<=10;i++){
   const t=i/10;line(x(t),8,x(t),h-24,'#263440');
   if(w>500||i%2===0)c.fillText(i*10+'%',x(t)-10,h-7)
  }
  c.textAlign='right';
  for(let i=0;i<=4;i++){
   const v=view.low+(view.high-view.low)*i/4;
   line(52,y(v),w-22,y(v),'#263440');c.fillText(String(+v.toPrecision(4)),46,y(v)+4)
  }
  for(const v of [0,1])line(52,y(v),w-22,y(v),'#425263');
  c.lineWidth=2;c.strokeStyle='#78e6c0';c.beginPath();c.moveTo(x(0),y(list[0][1]));
  for(let i=1;i<list.length;i++){
   const a=list[i-1],b=list[i],d=(b[0]-a[0])/3;
   if(a[4]==='Smooth')c.bezierCurveTo(x(a[0]+d),y(a[1]+d*a[3]),x(b[0]-d),y(b[1]-d*b[2]),x(b[0]),y(b[1]));
   else{
    if(a[4]==='Hold')c.lineTo(x(b[0]),y(a[1]));
    c.lineTo(x(b[0]),y(b[1]))
   }
  }
  c.stroke();c.lineWidth=1;
  line(x(phase),8,x(phase),h-24,'#f3d088');
  dot(x(phase),y(animationCurve.sample(list,phase)),4,'#ffdf99');
  handles=[];
  for(const sign of [-1,1]){
   const field=sign<0?2:3;
   if(!list[index+sign]||list[sign<0?index-1:index][4]!=='Smooth')continue;
   const slope=active[field],dt=sign*52/Math.hypot(xScale,slope*yScale);
   const a=x(active[0]+dt),b=y(active[1]+dt*slope);
   line(x(active[0]),y(active[1]),a,b,'#e1a86c');dot(a,b,5,'#ffbb77');
   handles.push({x:a,y:b,field,index})
  }
  list.forEach(([t,v],i)=>{
   dot(x(t),y(v),i===index?7:5,'#09141a');dot(x(t),y(v),i===index?5:3.5,i===index?'#fff2cb':'#85f0d3');
   handles.push({x:x(t),y:y(v),field:0,index:i})
  })
 }
 function redraw(){
  const list=keys(),k=list[index],end=index===list.length-1;
  channel.value=name;
  if(selector.options.length!==list.length){
   selector.replaceChildren();list.forEach((_,i)=>selector.add(new Option('Key '+(i+1),i)))
  }
  selector.value=index;modeMenu.value=k[4];modeMenu.disabled=end;
  fields.forEach((input,i)=>{
   if(document.activeElement!==input||!running)input.value=k[i];
   input.disabled=[!index||end,!!spec().fixedEnds&&(!index||end),!index||list[index-1][4]!=='Smooth',end||k[4]!=='Smooth'][i]
  });
  insert.disabled=list.length>=256||list.some(k=>Math.abs(k[0]-phase)<.0001);
  remove.disabled=!index||end;undo.disabled=!past.length;redo.disabled=!future.length;
  scrub.value=phase;
  const preview=previewHook?.(owner,componentName,name,draft,phase);
  seconds=preview?.seconds||1;
  readout.textContent=(phase*100).toFixed(1)+'%   ·   '+animationCurve.sample(list,phase).toFixed(3);
  hint.textContent=preview?.message||'Drag keys or orange tangents. Double-click to add.';
  revision++;draw()
 }
 function point(e){
  const rect=graph.getBoundingClientRect();
  return [e.clientX-rect.left,e.clientY-rect.top]
 }
 graph.onpointerdown=e=>{
  if(drag||e.button!==0)return;
  stop();const [x,y]=point(e);
  const hit=handles.map(h=>({...h,d:Math.hypot(x-h.x,y-h.y)})).sort((a,b)=>a.d-b.d)[0];
  graph.setPointerCapture(e.pointerId);
  if(hit&&hit.d<=(e.pointerType==='touch'?16:10)){
   index=hit.index;phase=keys()[index][0];
   drag={field:hit.field,before:snapshot(),id:e.pointerId}
  }else{
   drag={id:e.pointerId};phase=clamp(geometry().time(x),0,1)
  }
  redraw()
 };
 graph.onpointermove=e=>{
  if(!drag||drag.id!==e.pointerId)return;
  const [x,y]=point(e),g=geometry(),t=g.time(x),v=g.value(y);
  if(!drag.before)phase=clamp(t,0,1);
  else{
   const list=draft[name]??=copy(spec().keys);
   if(!drag.field){change(list,0,t);change(list,1,v)}
   else{
    const k=list[index],sign=drag.field===2?-1:1;
    change(list,drag.field,(v-k[1])/(sign*Math.max(.0001,sign*(t-k[0]))))
   }
  }
  redraw()
 };
 graph.onlostpointercapture=e=>{
  if(!drag||drag.id!==e.pointerId)return;
  if(drag.before){
   if(!drag.before.draft[name]&&equalSetting(keys(),spec().keys))delete draft[name];
   record(drag.before)
  }
  drag=null;fit();redraw()
 };
 graph.ondblclick=e=>{
  const [x,y]=point(e),g=geometry();
  addKey(round(g.time(x)),g.value(y))
 };
 dialog.onkeydown=e=>{
  e.stopPropagation();
  if(e.ctrlKey||e.metaKey){
   if(['KeyZ','KeyY'].includes(e.code)){e.preventDefault();(e.code==='KeyY'||e.shiftKey?redo:undo).click()}
  }else if(e.code==='Delete'&&e.target.tagName!=='INPUT')remove.click()
 };
 function close(){
  stop();observer.disconnect();previewHook?.(owner,componentName,null);
  document.body.classList.remove('editingCurves');dialog.close();dialog.remove();restoreView(originalView);resize()
 }
 dialog.oncancel=e=>{e.preventDefault();close()};
 const observer=new ResizeObserver(()=>{framePreview();draw()});
 document.body.classList.add('editingCurves');dialog.showModal();observer.observe(graph);observer.observe(canvas);
 fit();framePreview();redraw()
}
