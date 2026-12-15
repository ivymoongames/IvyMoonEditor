'use strict';
const byObject=id=>scene.objects.find(o=>o.id===id);
function depthOf(o){let depth=0;while(o.parent&&(o=byObject(o.parent)))depth++;return depth}
function outlineRows(cat){
 const result=[],q=$('#find').value.toLowerCase();
 function visit(o){
  if(o.name.toLowerCase().includes(q))result.push(o);
  for(const child of scene.objects)if(child.parent===o.id)visit(child)
 }
 for(const o of scene.objects)if(!o.parent&&catalog[o.type][1]===cat)visit(o);
 return result
}
function reparent(o,parent){
 if(!o||o.locked||o.type==='player'||lightingObject(o)||parent&&(parent.locked||parent.type==='player'||lightingObject(parent)||family([o]).includes(parent)))return toast('Choose an unlocked parent outside this branch');
 mutate(()=>{if(parent)o.parent=parent.id;else delete o.parent})
}
function bindRow(row,o){
 row.draggable=!o.locked&&o.type!=='player'&&!lightingObject(o);
 row.ondragstart=e=>e.dataTransfer.setData('text/plain','object:'+o.id);
 row.ondragover=e=>e.preventDefault();
 row.ondrop=e=>{
  e.preventDefault();const t=e.dataTransfer.getData('text/plain');
  if(t.startsWith('object:'))reparent(byObject(t.slice(7)),o);
  if(t.startsWith('finish:'))assignSlot(o,0,t.slice(7))
 }
}
function remapParents(src,copies){
 const ids=new Map(src.map((o,i)=>[o.id,copies[i].id]));
 for(const o of copies){
  if(ids.has(o.parent))o.parent=ids.get(o.parent);
  if(o.routeIds)o.routeIds=o.routeIds.map(id=>ids.get(id)||id);
  for(const stop of o.pointPauses||[])if(ids.has(stop.waypoint))stop.waypoint=ids.get(stop.waypoint)
 }
}
function control(el,tag,text){
 const node=document.createElement(tag);node.textContent=text;el.append(node);return node
}
function action(el,text,fn){const b=control(el,'button',text);b.onclick=fn;return b}
function choice(el,label,entries,current,change,disabled){
 const line=control(el,'label',label),sel=control(line,'select','');
 for(const [key,title] of entries)sel.add(new Option(title,key));
 sel.value=current;sel.disabled=disabled;sel.onchange=()=>change(sel.value);return sel
}
function componentFields(o,key,el){
 const data=o.components[key];
 const titles={combat:'Combat',attributes:'Gameplay attributes',abilities:'Resource',health:'Health',movement:'Character movement',skeletal:'Skeletal Mesh',animator:'Animator',agent:'Navigation agent · Perception & behavior',mesh:'Mesh filter',renderer:'Mesh renderer',light:'Local light',collider:'Box collider'};
 control(el,'h4',titles[key]||catalog[key][0]);
 for(const [field,[label,base,min,max,...more]] of Object.entries(componentSchema[key])){
  if(key==='agent'&&field==='speed')control(el,'h4','Movement and patrol');
  if(key==='agent'&&field==='vision')control(el,'h4','Perception');
  if(key==='skeletal'&&field==='source'){
   const choices=[base,min,max,...more].filter(v=>o.type!=='player'||v!=='Training thrall').map(v=>[v,humanoidMeshes[v]?.label||v]);
   if(o.type==='player'&&importedRig)choices.push(['session','Imported GLB · session']);
   choice(el,label,choices,o.type==='player'&&importedRig?'session':data.source,v=>chooseCharacterMesh(v),o.locked||mode!=='edit').dataset.setting=key+'/'+field;
   continue
  }
  if(key==='skeletal'&&field==='scale'&&data.source==='Training thrall')continue;
  if(field==='angle'&&data.kind==='point')continue;
  if(typeof base==='string'&&!base.startsWith('#')){
   choice(el,label,[base,min,max,...more].map(v=>[v,v]),data[field],v=>mutate(()=>data[field]=v),o.locked).dataset.setting=key+'/'+field;continue
  }
  const line=control(el,'label',label),input=control(line,'input','');
  input.disabled=o.locked;input.dataset.setting=key+'/'+field;
  if(typeof base==='boolean'){input.type='checkbox';input.checked=data[field]}
  else{
   input.type=typeof base==='number'?'number':'color';
   if(input.type==='number')Object.assign(input,{min,max,step:max<=.12?.001:max>100?1:.05});
   input.value=data[field]
  }
  input.onchange=()=>mutate(()=>{
   if(input.type==='checkbox')data[field]=input.checked;
   else if(input.type==='color')data[field]=input.value;
   else if(Number.isFinite(input.valueAsNumber))data[field]=clamp(input.valueAsNumber,min,max);
   if(key==='animator'&&data.walkSpeed>=data.runSpeed){
    if(field==='walkSpeed')data.runSpeed=+(data.walkSpeed+.1).toFixed(3);
    else data.walkSpeed=+(data.runSpeed-.1).toFixed(3)
   }
   if(key==='foliage'&&data.low>data.high){if(field==='low')data.high=data.low;else data.low=data.high}
  })
 }
 if(['combat','attributes','skeletal','animator','health','movement','abilities'].includes(key))return;
 if(key==='agent')agentInspector(o,el);
 if(!worldObject(o))action(el,'Remove '+key,()=>mutate(()=>{delete o.components[key];if(key==='collider')o.solid=false}))
}
function assignSlot(o,index,key){
 if(!o||o.locked||!materialFor(o)?.slots[index])return toast('Choose a mesh with an editable material slot');
 let asset,slot;try{[asset,slot]=JSON.parse(key)}catch{return}
 if(asset&&!materialAssets.get(asset)?.slots[slot])return;
 mutate(()=>{o.materials??={};if(asset)o.materials[index]={asset,index:slot};else delete o.materials[index]})
}
function refreshCharacterInspector(){
 if(selected()?.type==='player'){closeTimeline();revision++;properties()}
}
function characterInspector(o,el){
 const {skeletal,animator}=o.components;
 componentFields(o,'skeletal',el);
 if(skeletal.source==='Training thrall'){
  control(el,'small','Rigid training mesh · Navigation stays active.');return
 }
 const model=actorRig(o);
 skeletonInspector(o,el);
 const binding=skeletonBinding(model);
 control(el,'small',(binding.asset?.name||'Embedded skeleton')+' · '+skeletonTree(model).length+' bones · '+model.clips.length+' clips');
 if(binding.asset)action(el,'View skeleton asset',()=>showSkeletonDefinition(binding.asset));
 const finishes=[...materialAssets].filter(([,item])=>item.finish).map(([key,item])=>[key,item.name]);
 choice(el,'Color tint',[['','Original'],...finishes],skeletal.finish||'',value=>mutate(()=>{
  if(value)skeletal.finish=value;else delete skeletal.finish
 }),o.locked);
 componentFields(o,'animator',el);
 for(const key of ['idle','walk','run','death']){
  const options=[['','Auto'],...model.clips.filter(c=>c.name.length<=256).map(c=>[c.name,c.name])];
  const name=animator[key]||'';
  if(name&&!options.some(([id])=>id===name))options.push([name,'Missing · Auto']);
  choice(el,key[0].toUpperCase()+key.slice(1)+' clip',options,name,value=>mutate(()=>{
   if(value)animator[key]=value;else delete animator[key]
  }),o.locked)
 }
 if(mode==='edit'&&model.clips.length){
  action(el,'Open animation timeline',()=>openTimeline(o,motionClip(o,'idle')||model.clips[0],false));
  choice(el,'Preview',[['-1','Off'],...clipOptions(model)],String(actorPreview?.actor===o?model.clips.indexOf(actorPreview.clip):-1),value=>{
   if(value==='-1')closeTimeline();else openTimeline(o,model.clips[+value])
  },false).id='actorClipMenu'
 }
 motionInspector(o,el)
}
function componentInspector(o,el){
 if(lightingObject(o))return;
 const section=control(el,'div','');section.className='componentFields';
 if(actor(o)){
  characterInspector(o,section);
  if(o.type==='target')combatInspector(o,section);
  abilityInspector(o,section);
  if(o.type==='player'){
   for(const key of ['health','attributes'])if(o.components[key])componentFields(o,key,section);
   return
  }
 }
 {
  const blocked=new Set(family([o]));
  choice(section,'Parent',[['','Scene root'],...scene.objects.filter(q=>!blocked.has(q)&&!lightingObject(q)&&q.type!=='player').map(q=>[q.id,q.name])],o.parent||'',v=>reparent(o,byObject(v)),o.locked);
  const asset=materialFor(o);
  if(asset){
   const source=o.type==='staticmesh'?o.mesh:o.components.mesh?.shape;
   if(mode==='edit'&&(foliageKinds.includes(source)||meshFilename(source)))action(section,'Use as foliage layer',()=>addPaintLayer(source,o));
   const opts=[['[null,0]','Original']];
   for(const [key,item] of materialAssets)item.slots.forEach((slot,i)=>opts.push([JSON.stringify([key,i]),slot.title]));
   asset.slots.forEach((slot,i)=>{
    const ref=o.materials?.[i];
    choice(section,'Material '+(i+1),opts,JSON.stringify([ref?.asset,ref?.index||0]),v=>assignSlot(o,i,v),o.locked)
   })
  }
 }
 if(o.components.light){
  const light=document.createElement('div');light.className='componentFields';
  el.querySelector('h4').before(light);componentFields(o,'light',light)
 }
 for(const key in o.components)if(!['light','skeletal','animator','abilities','combat'].includes(key))componentFields(o,key,section);
 const options=o.type==='target'?['agent']:['mesh','renderer','collider','light'].filter(k=>k!=='mesh'||!['logstack','staticmesh'].includes(o.type));
 choice(section,'Add component',[['','Choose…'],...options.filter(k=>!o.components[k]).map(k=>[k,({agent:'Navigation agent',light:'Light',mesh:'Mesh',renderer:'Mesh renderer',collider:'Box collider'})[k]])],'',k=>{
  if(!k)return;
  mutate(()=>{o.components[k]=component(k);if(k==='collider')o.solid=true;if(k==='mesh')o.components.renderer??=component('renderer')})
 },o.locked)
}
function worldInspector(o,el){
 el.replaceChildren();const wrap=control(el,'div','');wrap.className='componentFields';
 const name=control(wrap,'input','');name.value=o.name;name.maxLength=70;name.disabled=o.locked;
 name.onchange=()=>mutate(()=>o.name=name.value.trim()||o.name);
 action(wrap,o.locked?'Unlock':'Lock',()=>mutate(()=>o.locked=!o.locked));
 if(o.locked)return;
 action(wrap,o.visible?'Disable':'Enable',()=>mutate(()=>o.visible=!o.visible));
 if(foliageLayer(o)){
  control(wrap,'p',(catalog[o.asset]?.[0]||o.asset)+' · '+o.instances.length+' instances');
  action(wrap,'Paint this layer',()=>activateFoliage(o));
  action(wrap,'Extract one',()=>activateFoliage(o,'pick'));
  control(wrap,'small','Scale, rotation, slope and spacing apply to new strokes. Align and collision affect the whole layer.')
 }
 componentFields(o,o.type,wrap);
 if(o.type==='spline')curveInspector(o,wrap);
 if(o.type==='landscape'){
  action(wrap,'Sculpt / paint',()=>setTool('landscape'));
  action(wrap,'Import heightmap',importHeight);
  action(wrap,'Export heightmap',exportHeight);
  control(wrap,'h4','Layer materials');
  const options=[...materialAssets].filter(([,a])=>a.finish).map(([key,a])=>[key,a.name]);
  for(const layer of layers)choice(wrap,layer,options,o.layers?.[layer]||'finish:'+layer,v=>mutate(()=>{o.layers??={};o.layers[layer]=v}));
  action(wrap,'Reset edits',()=>mutate(()=>{delete scene.paint;delete scene.terrain}))
 }
 if(o.type==='navigation'){
  action(wrap,'Rebuild navigation',()=>{invalidateNavigation();buildNavigation();navOverlay=true;revision++});
  action(wrap,'Show / hide · P',()=>{navOverlay=!navOverlay;revision++})
 }
 action(wrap,'Delete',removeObject)
}
function newMap(){
 const name=prompt('New empty scene name','Untitled');if(!name)return;
 if(!safeName(name))return toast('Use letters, numbers, spaces, _ and -');
 openScene({version:3,worldVersion:1,name,objects:[]});selection=[];refresh();setTool('select')
}
function createWorldItem(type){
 const existing=spawn(type);
 if(existing){selectObject(existing.id);return toast('Edit the existing '+existing.name+' in the Inspector')}
 let settings={};
 if(type==='landscape'){
  const size=prompt('Landscape width in metres (10–60). Grid spacing is 0.5 m.','60');
  if(!size)return;
  if(!Number.isFinite(+size)||+size<10||+size>60)return toast('Choose 10 to 60 metres');
  settings.size=+size
 }
 mutate(()=>{
  const item=worldItem(type,settings);scene.objects.push(item);selection=[item.id];
  if(type==='landscape'&&!spawn('navigation'))scene.objects.push(worldItem('navigation'))
 })
}


function createFinish(){
 const name=prompt('New shared material name');if(!name)return;
 if(!safeName(name)||materialAssets.has('finish:'+name))return toast('Choose a unique simple name');
 const item=finishMaterial(name,'#aaaaaa',.5,0);persistFinish(item);library();openMaterial(item)
}
function restoreFinish(name,params){
 if(!safeName(name)||!/^#[0-9a-f]{6}$/i.test(params.color)||![params.rough,params.metal].every(v=>Number.isFinite(v)&&v>=0&&v<=1))return;
 const item=materialAssets.get('finish:'+name)||finishMaterial(name,params.color,params.rough,params.metal);item.params=params
}
async function persistFinish(item){
 try{
  localStorage.setItem('ivy.finishes'+storageScope,JSON.stringify(Array.from(materialAssets.values()).filter(a=>a.finish).map(a=>[a.name,a.params])));
  if(projectDir){
   await projectDir.getDirectoryHandle('Materials',{create:true});
   await writeContent('Materials',item.name+'.material.json',JSON.stringify(item.params))
  }
 }catch(e){toast(e.message)}
}
async function readFinishes(dir){
 let folder;try{folder=await dir.getDirectoryHandle('Materials')}catch{return}
 for await(const [name,h] of folder.entries())if(name.endsWith('.material.json')&&h.kind==='file'){
  try{restoreFinish(name.slice(0,-14),JSON.parse(await (await h.getFile()).text()))}catch{toast('Invalid material '+name)}
 }
}
try{for(const [name,params] of JSON.parse(localStorage.getItem('ivy.finishes'+storageScope)||'[]'))restoreFinish(name,params)}catch{}
function finishControls(asset){
 $('#finishFields')?.remove();
 if(!asset.finish)return;
 const wrap=document.createElement('div');wrap.id='finishFields';$('#matChannel').before(wrap);
 for(const [k,label] of [['color','Tint'],['rough','Roughness'],['metal','Metallic']]){
  const row=control(wrap,'label',label),input=control(row,'input','');
  Object.assign(input,{type:k==='color'?'color':'range',min:0,max:1,step:.01,value:asset.params[k],disabled:mode!=='edit'});
  input.oninput=()=>{asset.params[k]=k==='color'?input.value:input.valueAsNumber;revision++};
  input.onchange=()=>{persistFinish(asset);library()}
 }
}
function drawHelpers(){
 for(const o of scene.objects){
  if(hiddenObjects.has(o))continue;
  const l=o.components.light,pt=project(o.pos);
  if(pt[2]<.1)continue;
  if(guides.names){ctx.fillStyle='#fff';ctx.fillText(o.name,pt[0]+8,pt[1]-6)}
  if(guides.collision&&o.solid&&o.components.collider)drawSelectionBox(o,true);
  if(l&&!guides.lights||o.type==='waypoint'&&!guides.waypoints)continue;
  if(l||o.type==='waypoint'||o.type==='empty'){
   circle(pt[0],pt[1],6,'#15202c');circle(pt[0],pt[1],4,l?.color||'#65efd2')
  }
  if(!l||!selection.includes(o.id))continue;
  const [x,y,z]=axesFor(o.rot);
  if(l.kind==='point')for(const [a,b] of [[x,y],[x,z],[y,z]])wireCircle(o.pos,a,b,l.range,l.color);
  else{
   const angle=l.angle*PI/180,center=add(o.pos,mul(z,l.range*cos(angle))),r=l.range*sin(angle);
   wireCircle(center,x,y,r,l.color);for(const axis of [x,y])for(const sign of [-1,1])line(pt,project(add(center,mul(axis,r*sign))),l.color)
  }
 }
 drawNavigation()
}
function wireCircle(center,x,y,r,color){
 let prev;
 for(let i=0;i<=48;i++){
  const p=project(add(center,add(mul(x,r*cos(tau*i/48)),mul(y,r*sin(tau*i/48)))));
  if(prev)line(prev,p,color);prev=p
 }
}

function patrolReorder(o,stops){
 let source=null,marked=null;
 function clearMark(){
  if(marked)marked.style.boxShadow='';
  marked=null
 }
 return (row,id)=>{
  if(o.locked||stops.length<2)return;
  const grip=document.createElement('span');
  grip.textContent='⠿';grip.title='Drag to reorder patrol';grip.draggable=true;
  grip.style.cssText='cursor:grab;color:#89d9c5;font-size:17px;padding:2px 5px;user-select:none';
  grip.onclick=e=>e.preventDefault();
  row.prepend(grip);
  grip.ondragstart=e=>{
   source=id;e.dataTransfer.effectAllowed='move';
   e.dataTransfer.setData('application/x-ivy-patrol',id);
   e.dataTransfer.setDragImage(row,10,12);row.style.opacity='.55'
  };
  grip.ondragend=()=>{source=null;row.style.opacity='';clearMark()};
  const after=e=>e.clientY>row.getBoundingClientRect().top+row.offsetHeight/2;
  row.ondragover=e=>{
   if(!source)return;
   e.preventDefault();e.dataTransfer.dropEffect='move';clearMark();
   if(source===id)return;
   marked=row;row.style.boxShadow='inset 0 '+(after(e)?'-2px':'2px')+' #81ebce'
  };
  row.ondragleave=e=>{if(marked===row&&!row.contains(e.relatedTarget))clearMark()};
  row.ondrop=e=>{
   if(!source)return;
   e.preventDefault();clearMark();
   if(source===id||o.locked)return;
   const ids=stops.map(p=>p.id),next=ids.filter(v=>v!==source);
   next.splice(next.indexOf(id)+Number(after(e)),0,source);
   if(next.every((v,i)=>v===ids[i]))return;
   // Preserve hidden stops in their original slots on a custom route.
   const active=new Set(ids);let i=0;
   const route=!o.useAllWaypoints&&o.routeIds?.length?o.routeIds.map(v=>active.has(v)?next[i++]:v):next;
   mutate(()=>{
    o.useAllWaypoints=false;o.routeIds=route;

   })
  }
 }
}
function pointPauseFields(o,curve,el){
 control(el,'h4',curve?'Point pauses (seconds)':'Patrol order and pauses (seconds)');
 control(el,'small','Blank uses the default. Enter 0 to walk through.'+(curve?' Applies in both directions.':''));
 const rows=control(el,'div','');
 rows.style.cssText='display:grid;gap:5px;max-height:220px;overflow:auto';
 const stops=curve?curve.points:patrolPoints(o);
 const bind=curve?null:patrolReorder(o,stops);
 stops.forEach((stop,i)=>{
  const row=control(rows,'label',curve?'Point '+(i+1):(i+1)+' · '+stop.name),input=control(row,'input','');
  if(bind)bind(row,stop.id);
  const ref=curve?{spline:curve.id,index:i}:{waypoint:stop.id};
  const matches=v=>curve?v.spline===curve.id&&v.index===i:v.waypoint===stop.id;
  Object.assign(input,{type:'number',min:0,max:60,step:.1,disabled:o.locked,
   placeholder:String(o.components.agent.pause),value:o.pointPauses?.find(matches)?.seconds??''});
  input.onchange=()=>mutate(()=>{
   const entries=(o.pointPauses||[]).filter(v=>!matches(v));
   if(Number.isFinite(input.valueAsNumber))entries.push({...ref,seconds:clamp(input.valueAsNumber,0,60)});
   if(entries.length)o.pointPauses=entries;else delete o.pointPauses
  })
 })
}
function agentInspector(o,el){
 const curves=scene.objects.filter(v=>v.type==='spline');
 const options=[['','Waypoints'],...curves.map(v=>[v.id,v.name])];
 if(o.patrolSpline&&!curves.some(v=>v.id===o.patrolSpline))options.push([o.patrolSpline,'Missing spline']);
 choice(el,'Patrol route',options,o.patrolSpline||'',id=>mutate(()=>{
  if(id)o.patrolSpline=id;else delete o.patrolSpline;

 }),o.locked);
 if(o.patrolSpline){
  const curve=curves.find(v=>v.id===o.patrolSpline);
  if(curve)pointPauseFields(o,curve,el);
  control(el,'p',curve?.visible?'Patrol follows the spline both ways. Pauses apply at placed points only. Keep the route on walkable ground.':'Choose a visible spline or switch to waypoints.');
  return
 }
 const all=control(el,'label','All waypoints in Outliner order'),toggleAll=control(all,'input','');
 toggleAll.type='checkbox';toggleAll.checked=o.useAllWaypoints;toggleAll.disabled=o.locked;
 toggleAll.onchange=()=>mutate(()=>{o.useAllWaypoints=toggleAll.checked});
 control(el,'small','Check stops in patrol order. Drag ⠿ to reorder. An empty custom route stays idle.');
 const stops=patrolPoints(o),bind=patrolReorder(o,stops);
 const order=new Map(stops.map((p,i)=>[p.id,i+1]));
 const others=scene.objects.filter(v=>v.type==='waypoint'&&!order.has(v.id));
 for(const p of [...stops,...others]){
  const label=order.has(p.id)?order.get(p.id)+' · '+p.name:p.name;
  const row=control(el,'label',label),input=control(row,'input','');
  if(order.has(p.id))bind(row,p.id);
  input.type='checkbox';input.disabled=o.locked;input.checked=o.useAllWaypoints||!!o.routeIds?.includes(p.id);
  input.onchange=()=>mutate(()=>{
   if(o.useAllWaypoints)o.routeIds=stops.map(v=>v.id);
   o.useAllWaypoints=false;o.routeIds??=[];
   if(input.checked)o.routeIds.push(p.id);else o.routeIds=o.routeIds.filter(id=>id!==p.id)
  })
 }
 if(order.size)pointPauseFields(o,null,el);
 action(el,'Add patrol stop at view center',()=>{
  const pos=centerGround();
  if(!pos)return toast('Aim at walkable terrain');
  if(scene.objects.length>=1990)return toast('Scene limit reached');
  mutate(()=>{
   const point=entity('waypoint',pos);
   point.name=(o.name.slice(0,54)+' stop '+(stops.length+1));
   scene.objects.push(point);
   if(o.useAllWaypoints)o.routeIds=stops.map(v=>v.id);
   o.useAllWaypoints=false;o.routeIds??=[];o.routeIds.push(point.id)
  })
 })
}
let navSurface,navSource;
function renderNavSurface(){
 const grid=buildNavigation();
 if(navSource!==grid){
  const {cells}=grid;
  for(const [i,a] of cells){
   const b=cells.get(i+1),c=cells.get(i+122),d=cells.get(i+121);
   if(i%121===120||!b||!c||!d)continue;
   quad(...[a,b,c,d].map(v=>add(v,[0,.035,0])),0x46ee9a)
  }
  navSurface=batch(navSurface?.buf);navSource=grid
 }
 gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
 gl.depthMask(false);draw(navSurface,3);gl.depthMask(true);gl.disable(gl.BLEND)
}
function drawNavigation(){
 if(navOverlay){
  const {cells}=buildNavigation();
  ctx.fillStyle='#99ffbf';ctx.fillText(cells.size+' navigation samples',16,overlay.height-46)
 }
 const selectedNpc=selected()?.type==='target'?selected():null;
 if(guides.waypoints){
  const waypoint=selected()?.type==='waypoint'?selected():null;
  const route=selectedNpc||(waypoint?activeNpcs.find(n=>!n.o.patrolSpline&&n.o.routeIds?.includes(waypoint.id))?.o:null);
  const cfg=route?.components.agent;
  if(waypoint||cfg?.enabled&&!route.patrolSpline&&!['Stationary','Follow'].includes(cfg.behavior)){
   drawRouteNumbers(patrolPoints(route||{}),p=>p.pos)
  }
 }
 if(mode==='edit'&&selectedNpc?.patrolSpline){
  const curve=byObject(selectedNpc.patrolSpline);
  if(curve?.visible&&curve.type==='spline')drawPointNumbers(curve)
 }
 if(!guides.perception)return;
 for(const n of activeNpcs)if(n.o===selectedNpc||navOverlay&&!selectedNpc)drawAgentDebug(n)
}
function drawAgentDebug({o,pos:enemy,brain}){
 const a=o.components.agent;
 if(!a?.enabled||!a.debug)return;
 const origin=add(enemy,[0,.12,0]),start=project(origin);
 wireCircle(origin,[1,0,0],[0,0,1],a.vision,'#ffa74d');
 for(const sign of [-1,1]){
  const angle=(mode==='edit'?o.rot[1]*PI/180:brain.heading)+sign*a.fov*PI/360;
  line(start,project(add(origin,mul([sin(angle),0,cos(angle)],a.vision))),'#ffd36a',2)
 }
 let prev=start;
 for(const node of mode==='edit'?patrolPoints(o).map(o=>o.pos):brain.path){
  const pt=project(add(node,[0,.12,0]));line(prev,pt,'#4df9f5',3);prev=pt
 }
 const text=project(add(enemy,[0,2.3,0]));
 if(text[2]>.1){ctx.fillStyle='#ffed91';ctx.fillText(brain.state,text[0],text[1])}
}
