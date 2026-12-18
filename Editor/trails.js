'use strict';
let copiedGradient=null;
function paintGradient(strip,stops){
 const css=stops.map(k=>{
  const [r,g,b,a]=ivyGradient.rgba(k);
  return 'rgba('+[r*255,g*255,b*255,a].join(',')+') '+k[0]*100+'%'
 });
 strip.style.backgroundImage='linear-gradient(to right,'+css.join(',')+'),repeating-conic-gradient(#303c4a 0 25%,#151d24 0 50%)';
 strip.style.backgroundSize='100% 100%,14px 14px'
}
function openGradientEditor(initial,preview,apply){
 let stops=copy(initial),selectedIndex=0,drag=null;
 const past=[],future=[];
 const dialog=control(document.body,'dialog','');dialog.className='gradientEditor';
 const row=()=>control(dialog,'div','');
 control(dialog,'strong','Color and opacity over lifetime');
 const bar=row();bar.className='gradientStrip';
 const fields=row(),tools=row(),end=row();
 const menu=control(fields,'select','');menu.setAttribute('aria-label','Gradient stop');
 function field(label,type){
  const input=control(control(fields,'label',label),'input','');
  input.type=type;
  if(type==='number')Object.assign(input,{min:0,max:100,step:.1});
  return input
 }
 const color=field('Color','color'),position=field('Position %','number'),alpha=field('Opacity %','number');
 function snapshot(){return {stops:copy(stops),selectedIndex}}
 function record(before){
  if(equalSetting(before.stops,stops))return;
  past.push(before);if(past.length>80)past.shift();future.length=0
 }
 function change(fn){const before=snapshot();fn();record(before);refresh()}
 function restore(from,to){
  if(!from.length||drag)return;
  to.push(snapshot());({stops,selectedIndex}=from.pop());refresh()
 }
 const undo=action(tools,'Undo',()=>restore(past,future));
 const redo=action(tools,'Redo',()=>restore(future,past));
 function widest(){
  let best=0;
  for(let i=1;i<stops.length-1;i++)if(stops[i+1][0]-stops[i][0]>stops[best+1][0]-stops[best][0])best=i;
  return (stops[best][0]+stops[best+1][0])/2
 }
 function insert(t){
  t=Math.round(t*1000)/1000;
  if(stops.length>=32||t<=0||t>=1||stops.some(k=>Math.abs(k[0]-t)<.00099))return;
  change(()=>{
   const rgba=ivyGradient.sample(stops,t);
   selectedIndex=stops.findIndex(k=>k[0]>t);
   stops.splice(selectedIndex,0,[t,ivyGradient.hex(rgba),+rgba[3].toFixed(3)])
  })
 }
 const addStop=action(tools,'+ Stop',()=>insert(widest()));
 const remove=action(tools,'Delete',()=>change(()=>{stops.splice(selectedIndex,1);selectedIndex--}));
 action(tools,'Reverse',()=>change(()=>{
  stops.reverse();for(const k of stops)k[0]=+(1-k[0]).toFixed(3);
  selectedIndex=stops.length-1-selectedIndex
 }));
 action(tools,'Copy gradient',()=>{copiedGradient=copy(stops);paste.disabled=false});
 const paste=action(tools,'Paste copy',()=>change(()=>{stops=copy(copiedGradient);selectedIndex=0}));
 paste.disabled=!copiedGradient;
 action(end,'Reset',()=>change(()=>{stops=copy(initial);selectedIndex=0}));
 action(end,'Cancel',close);
 action(end,'Apply',()=>{ivyGradient.validate(stops);close();apply(stops)}).className='on';
 function close(){preview(null);dialog.close();dialog.remove()}
 function move(t){
  if(selectedIndex===0||selectedIndex===stops.length-1)return;
  stops[selectedIndex][0]=+clamp(t,stops[selectedIndex-1][0]+.001,stops[selectedIndex+1][0]-.001).toFixed(3)
 }
 function refresh(){
  const k=stops[selectedIndex];
  paintGradient(bar,stops);bar.replaceChildren();menu.replaceChildren();
  stops.forEach(([t,tint],i)=>{
   const handle=control(bar,'span','');
   handle.dataset.index=i;handle.style.left=t*100+'%';handle.style.background=tint;
   handle.classList.toggle('active',i===selectedIndex);
   menu.add(new Option('Stop '+(i+1),i))
  });
  menu.value=selectedIndex;color.value=k[1];position.value=+(k[0]*100).toFixed(1);alpha.value=+(k[2]*100).toFixed(1);
  position.disabled=remove.disabled=selectedIndex===0||selectedIndex===stops.length-1;
  undo.disabled=!past.length;redo.disabled=!future.length;addStop.disabled=stops.length>=32;
  preview(stops)
 }
 menu.onchange=()=>{selectedIndex=+menu.value;refresh()};
 color.onchange=()=>change(()=>stops[selectedIndex][1]=color.value);
 position.onchange=()=>change(()=>{if(Number.isFinite(position.valueAsNumber))move(+position.value/100)});
 alpha.onchange=()=>change(()=>{if(Number.isFinite(alpha.valueAsNumber))stops[selectedIndex][2]=clamp(+alpha.value/100,0,1)});
 function timeAt(e){const rect=bar.getBoundingClientRect();return (e.clientX-rect.left)/rect.width}
 bar.onpointerdown=e=>{
  if(drag||e.button!==0)return;
  if(e.target===bar)return insert(timeAt(e));
  selectedIndex=+e.target.dataset.index;
  bar.setPointerCapture(e.pointerId);drag={id:e.pointerId,before:snapshot()};refresh()
 };
 bar.onpointermove=e=>{if(drag?.id===e.pointerId){move(timeAt(e));refresh()}};
 bar.onlostpointercapture=e=>{if(drag?.id===e.pointerId){record(drag.before);drag=null;refresh()}};
 dialog.onkeydown=e=>{
  e.stopPropagation();
  if((e.ctrlKey||e.metaKey)&&['KeyZ','KeyY'].includes(e.code)){
   e.preventDefault();(e.code==='KeyY'||e.shiftKey?redo:undo).click()
  }
 };
 dialog.oncancel=e=>{e.preventDefault();close()};
 dialog.showModal();refresh()
}

function trailInspector(o,el,targets=[o]){
 const c=o.components.trailRenderer;
 const panel=control(el,'div','');panel.className='componentFields propertyTracks';
 el.querySelector('#objectName + .line')?.after(panel);
 control(panel,'h4','Trail Renderer');
 const disabled=o.locked||mode!=='edit';
 const records=targets.map(item=>item.components.trailRenderer);
 const update=(rows,fn)=>mutate(()=>{for(const row of rows)fn(row)});
 function input(label,key,min,max,step,rows=records){
  const read=row=>typeof key==='number'?row.offset[key]:row[key];
  const v=read(rows[0]);
  const input=control(control(panel,'label',label),'input','');
  if(typeof v==='boolean')Object.assign(input,{type:'checkbox',checked:v});
  else Object.assign(input,{type:'number',min,max,step,value:v});
  input.disabled=disabled;
  markMixed(input,rows.map(read));
  input.onchange=()=>{
   if(input.type==='number'&&!Number.isFinite(input.valueAsNumber))return properties();
   const value=input.type==='checkbox'?input.checked:clamp(+input.value,min,max);
   update(rows,row=>{if(typeof key==='number')row.offset[key]=value;else row[key]=value})
  }
 }
 function menu(label,key,list,rows=records){
  markMixed(choice(panel,label,list.map(v=>[v,v]),rows[0][key],v=>update(rows,row=>row[key]=v),disabled),rows.map(row=>row[key]))
 }
 input('Enabled','enabled');
 input('Lifetime (s)','lifetime',.05,3,.05);
 input('Width (m)','width',.001,20,.01);
 input('Min spacing (m)','minDistance',0,10,.005);
 input('Bright core','core',0,1,.05);
 menu('Alignment','alignment',['Camera','Horizontal']);
 menu('Blend','blend',['Additive','Alpha']);
 const strip=control(panel,'button','');strip.className='gradientSwatch';strip.disabled=disabled;
 strip.title='Edit gradient · head to tail';strip.setAttribute('aria-label',strip.title);paintGradient(strip,c.gradient);
 function preview(on){
  const d=o.components.propertyAnimation;
  if(!on)propertyAnimator.clearPreview();
  else if(d?.enabled)propertyAnimator.scrub(o,propertyAnimator.duration(d)*.65)
 }
 strip.onclick=()=>openGradientEditor(c.gradient,stops=>{
  ivyTrails.setGradient(o,stops);preview(!!stops)
 },stops=>update(records,row=>row.gradient=copy(stops)));
 control(panel,'small','Head → tail · select the strip to edit');
 action(panel,'Edit width curve…',()=>openCurveEditor(o,'trailRenderer',{width:ivyTrails.widthCurve},'width',(_,key,name,draft,phase)=>{
  ivyTrails.setDraft(o,name?(draft.width??ivyTrails.widthCurve.keys):null);
  if(!name)preview(false);
  else if(o.components.propertyAnimation)propertyAnimator.scrub(o,propertyAnimator.duration(o.components.propertyAnimation)*(.35+.6*phase));
  return {seconds:c.lifetime,message:'0% is the head. 100% is the oldest point.'}
 },targets)).disabled=disabled;
 const textures=[['','None']];
 for(const [asset,item] of meshResidency.materials())item.slots.forEach((slot,index)=>{
  textures.push([JSON.stringify({asset,index}),item.name+' / '+slot.title])
 });
 const selectedTexture=c.texture?JSON.stringify({asset:c.texture.asset,index:c.texture.index}):'';
 if(!textures.some(([k])=>k===selectedTexture))textures.push([selectedTexture,'Missing texture']);
 const texture=choice(panel,'Base texture',textures,selectedTexture,v=>update(records,row=>row.texture=v?JSON.parse(v):null),disabled);
 markMixed(texture,records.map(row=>JSON.stringify(row.texture)));
 const textured=targets.filter(item=>item.components.trailRenderer.texture);
 if(textured.length){
  selectionNote(panel,'Mapping',targets,textured);
  menu('Mapping','uv',['Stretch','Tile'],textured.map(item=>item.components.trailRenderer));
  const tiled=textured.filter(item=>item.components.trailRenderer.uv==='Tile');
  if(tiled.length){
   selectionNote(panel,'Tile length',targets,tiled);
   input('Tile length (m)','tileLength',.01,100,.1,tiled.map(item=>item.components.trailRenderer))
  }
 }
 for(let i=0;i<3;i++)input('Local offset '+'XYZ'[i],i,-1000,1000,.05);
 if(o.components.propertyAnimation)action(panel,'Preview motion',()=>propertyAnimator.togglePreview(o)).disabled=disabled;
 action(panel,'Remove Trail Renderer',()=>mutate(()=>{for(const item of targets)delete item.components.trailRenderer})).disabled=disabled
}
