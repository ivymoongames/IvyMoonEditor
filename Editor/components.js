'use strict';
const byObject=id=>scene.objects.find(o=>o.id===id);
// Motion paths share selection, scene history and the existing spline point tool.
const motionEditors=new WeakMap();
function motionEdit(o){
 if(!motionEditors.has(o))motionEditors.set(o,{index:0,space:'Local',radius:hypot(...o.components.motionSpline.points[0].p)||3,degrees:180,count:8});
 const ui=motionEditors.get(o);
 ui.index=Math.min(ui.index,o.components.motionSpline.points.length-1);
 return ui
}
function createMotionSpline(pt){
 if(mode!=='edit'||scene.objects.length>=1990)return toast('Stop simulation or check the scene object limit');
 const o=entity('empty',pt);o.name='Motion Spline';o.components.motionSpline=motionSpline.create();
 mutate(()=>{scene.objects.push(o);selection=[o.id]});setTool('spline');properties()
}
function motionInspectorFields(o,el,targets=[o]){
 const path=o.components.motionSpline,f=o.components.splineFollower,c=path||f;
 const keyName=path?'motionSpline':'splineFollower';
 const wrap=control(el,'div','');wrap.className='componentFields propertyTracks';
 el.querySelector('#objectName + .line')?.after(wrap);
 control(wrap,'h4',path?'Motion Spline':'Spline Follower');
 const disabled=o.locked||mode!=='edit';
 function change(fn,owners=[o]){
  if(disabled)return;
  mutate(()=>{for(const item of owners){
   const cfg=item.components[keyName];fn(cfg,item);if(path)motionSpline.invalidate(cfg)
  }})
 }
 function toggle(label,key,owners=targets){
  const input=control(control(wrap,'label',label),'input','');
  Object.assign(input,{type:'checkbox',checked:owners[0]?.components[keyName][key]??false,disabled:disabled||!owners.length});
  markMixed(input,owners.map(item=>item.components[keyName][key]));
  input.onchange=()=>change(cfg=>cfg[key]=input.checked,owners);
  return input
 }
 function button(label,fn){const b=action(wrap,label,fn);b.disabled=disabled;return b}
 function number(label,v,fn,min=-1e5,max=1e5,step=.05,parent=wrap){
  const input=control(control(parent,'label',label),'input','');
  Object.assign(input,{type:'number',value:+v.toFixed(5),min,max,step,disabled});
  input.onchange=()=>{
   if(!Number.isFinite(input.valueAsNumber)){input.value=v;return}
   const value=clamp(input.valueAsNumber,min,max);input.value=value;fn(value)
  }
  return input
 }
 function vector(title,v,fn){
  control(wrap,'strong',title);
  for(let i=0;i<3;i++)number('XYZ'[i],v[i],value=>change(()=>{const next=v.slice();next[i]=value;fn(next)}))
 }
 toggle('Enabled','enabled');
 if(f){
  const ownBranch=new Set(family(targets));
  const list=scene.objects.filter(q=>q.components.motionSpline&&!ownBranch.has(q));
  const entries=[['','Unassigned'],...list.map(q=>[q.id,q.name+' · '+q.id.slice(-5)])];
  if(f.path&&!list.some(q=>q.id===f.path))entries.push([f.path,'Missing spline']);
  const followers=targets.map(item=>item.components.splineFollower);
  markMixed(choice(wrap,'Path',entries,f.path,v=>change(cfg=>cfg.path=v,targets),disabled),followers.map(cfg=>cfg.path));
  markMixed(number('Progress',f.progress,v=>change(cfg=>cfg.progress=v,targets),-1e5,1e5,.01),followers.map(cfg=>cfg.progress));
  toggle('Reverse','reverse');toggle('Face tangent','align');
  control(wrap,'strong','World offset (m)');
  for(let i=0;i<3;i++)markMixed(number('XYZ'[i],f.offset[i],v=>change(cfg=>cfg.offset[i]=v,targets)),followers.map(cfg=>cfg.offset[i]));
  control(wrap,'small','Progress 0–1 travels the path. Move adjusts the world offset. Position is the unbound pose.');
  const missing=targets.filter(item=>!item.components.propertyAnimation&&propertyAnimator.options(item).length);
  if(missing.length)button('Add Property Animation',()=>addComponents(missing,'propertyAnimation'));
  button('Remove follower',()=>change((cfg,item)=>delete item.components.splineFollower,targets));
  return
 }
 const ui=motionEdit(o),pts=c.points,i=ui.index,k=pts[i];
 const closable=targets.filter(item=>item.components.motionSpline.points.length>=3);
 selectionNote(wrap,'Closed loop',targets,closable);
 toggle('Closed loop','closed',closable);
 toggle('Smooth','smooth');toggle('Show guide','guide');
 if(selection.length>1){
  button('Remove Motion Spline',()=>change((cfg,item)=>delete item.components.motionSpline,targets));
  return
 }
 control(wrap,'small',pts.length+' points · '+motionSpline.table(o).length.toFixed(2)+' m');
 const radius=Math.max(...pts.map(q=>hypot(q.p[0],q.p[2])));
 if(radius>0)number('XZ radius (m)',radius,value=>change(()=>{
  const ratio=value/radius;
  for(const q of pts)for(const v of [q.p,q.left,q.right])for(const j of [0,2])v[j]=clamp(v[j]*ratio,-1e5,1e5);
  ui.radius=value
 }),.01,10000,.1);
 button(tool==='spline'?'Finish editing':'Edit points',()=>{setTool(tool==='spline'?'move':'spline');properties()});
 control(wrap,'small','Drag a point in the view plane. Orange handles adjust tangents. Shift-click removes a point.');
 choice(wrap,'Coordinates',[['Local','Local'],['World','World']],ui.space,v=>{ui.space=v;properties()},disabled);
 choice(wrap,'Point',pts.map((_,j)=>[String(j),'Point '+(j+1)]),String(i),v=>{ui.index=+v;revision++;properties()},disabled);
 vector('Position',ui.space==='World'?transform(o,k.p):k.p,v=>{
  k.p=(ui.space==='World'?motionSpline.local(o,v):v).map(x=>clamp(x,-1e5,1e5))
 });
 if(c.smooth){
  const d=control(wrap,'details','');control(d,'summary','Local tangent offsets');
  for(const field of ['left','right'])for(let j=0;j<3;j++)
   number((field==='left'?'In ':'Out ')+'XYZ'[j],k[field][j],v=>change(()=>k[field][j]=v),-1e5,1e5,.05,d)
 }
 button('Insert after',()=>change(()=>{
  const next=pts[(i+1)%pts.length];
  if(!c.closed&&i===pts.length-1){
   const delta=sub(k.p,pts[i-1].p);
   pts.push({p:add(k.p,delta),left:mul(delta,-1/3),right:mul(delta,1/3)})
  }else{
   // Split a cubic at its midpoint without changing its shape.
   const a=add(k.p,k.right),b=add(next.p,next.left),mid=mix(a,b,.5);
   const left=mix(mix(k.p,a,.5),mid,.5),right=mix(mid,mix(b,next.p,.5),.5);
   const p=c.smooth?mix(left,right,.5):mix(k.p,next.p,.5);
   k.right=mul(k.right,.5);next.left=mul(next.left,.5);
   pts.splice(i+1,0,{p,left:sub(left,p),right:sub(right,p)})
  }
  ui.index++
 })).disabled=disabled||pts.length>=128;
 button('Remove point',()=>change(()=>pts.splice(i,1))).disabled=disabled||pts.length<=(c.closed?3:2);
 button('Reverse path',()=>change(()=>{
  pts.reverse();if(c.closed)pts.unshift(pts.pop());
  for(const q of pts)[q.left,q.right]=[q.right,q.left];
  ui.index=pts.indexOf(k)
 }));
 control(wrap,'strong','Generate path');
 number('New radius (m)',ui.radius,v=>ui.radius=v,.01,10000,.1);
 number('Arc (°)',ui.degrees,v=>ui.degrees=v,1,359,1);
 number('Segments',ui.count,v=>ui.count=Math.round(v),4,127,1);
 function generate(degrees){
  change(()=>{c.points=motionSpline.arc(ui.radius,degrees,ui.count);c.closed=degrees===360;c.smooth=true;ui.index=0})
 }
 button('Create circle',()=>generate(360));button('Create arc',()=>generate(ui.degrees));
 button('Remove Motion Spline',()=>{setTool('move');change(()=>delete o.components.motionSpline)})
}
function motionHandles(o){
 const c=o.components.motionSpline,i=motionEdit(o).index,k=c.points[i];
 const handles=c.points.map((p,index)=>({index,field:'p',point:transform(o,p.p)}));
 if(c.smooth)for(const field of ['left','right']){
  if(!c.closed&&(field==='left'?i===0:i===c.points.length-1))continue;
  handles.push({index:i,field,point:transform(o,add(k.p,k[field]))})
 }
 return handles
}
function drawMotionPaths(){
 for(const o of scene.objects){
  const c=o.components.motionSpline;
  if(!c?.enabled||hiddenObjects.has(o))continue;
  const active=selected()===o&&tool==='spline';
  if(!active&&!c.guide)continue;
  const shown=window.propertyAnimator?.pose(o)||o;
  let prev;
  for(const p of motionSpline.table(shown).points){
   const pt=project(transform(shown,p));
   if(prev&&pt[2]>0&&prev[2]>0)line(prev,pt,active?'#8fe9d5':'#72dcca88',active?2:1);
   prev=pt
  }
  for(let i=0;i<4;i++){
   const t=(i+.5)/4,p=project(motionSpline.point(shown,t)),q=project(motionSpline.point(shown,t+.002));
   const angle=atan2(q[1]-p[1],q[0]-p[0]);
   if(p[2]>0)for(const side of [-.5,.5])line(p,[p[0]-8*cos(angle+side),p[1]-8*sin(angle+side),p[2]],'#8fe9d5',2)
  }
  if(!active)continue;
  const index=motionEdit(o).index;
  for(const h of motionHandles(o)){
   const pt=project(h.point);if(pt[2]<=0)continue;
   const tangent=h.field!=='p';
   if(tangent)line(project(transform(o,c.points[index].p)),pt,'#ffb874',1.5);
   circle(pt[0],pt[1],7,'#152232');circle(pt[0],pt[1],5,tangent?'#ffb874':index===h.index?'#ffffaa':'#91edcf')
  }
  drawRouteNumbers(c.points,p=>transform(o,p.p))
 }
}
function editMotionPoint(pt,remove){
 const o=selected(),c=o?.components.motionSpline;
 if(!c||!c.enabled||o.locked||hiddenObjects.has(o))return false;
 const hit=motionHandles(o).map(h=>{
  const [x,y,z]=project(h.point);
  return {...h,d:z>0?hypot(pt[0]-x,pt[1]-y):Infinity}
 }).sort((a,b)=>a.d-b.d)[0];
 if(hit.d>12)return true;
 motionEdit(o).index=hit.index;revision++;
 if(remove&&hit.field==='p'&&c.points.length>(c.closed?3:2)){
  mutate(()=>{c.points.splice(hit.index,1);motionSpline.invalidate(c)})
 }else if(!remove){
  gesture={kind:'curve',motion:hit,o,before:copy(scene),normal:[...F]};
  properties()
 }
 return true
}
function dragMotionPoint(g,pt){
 if(g.o.locked)return;
 const origin=rayOrigin(pt),dir=ray(...pt),h=g.motion;
 const distance=dot(sub(h.point,origin),g.normal)/dot(dir,g.normal);
 if(!(distance>0&&distance<lens.far))return;
 const local=motionSpline.local(g.o,add(origin,mul(dir,distance)));
 const c=g.o.components.motionSpline,k=c.points[h.index];
 k[h.field]=(h.field==='p'?local:sub(local,k.p)).map(v=>clamp(v,-1e5,1e5));
 motionSpline.invalidate(c);g.moved=true;rebuild()
}
function depthOf(o){let depth=0;while(o.parent&&(o=byObject(o.parent)))depth++;return depth}
function reparent(o,parent){
 if(!o)return;
 reparentSelection(selection.includes(o.id)&&selection.length>1?selectionRoots(selectedObjects().filter(item=>!item.locked)):[o],parent)
}
function reparentSelection(items,parent){
 if(!items.length||items.some(o=>o.locked||o.type==='player'||lightingObject(o))||parent&&(parent.locked||parent.type==='player'||lightingObject(parent)||family(items).includes(parent)))return toast('Choose an unlocked parent outside this branch');
 if(parent?.components.dataAsset)return toast('Data assets cannot contain scene objects');
 if(parent)revealBranch({parent:parent.id});
 mutate(()=>{for(const item of items)if(parent)item.parent=parent.id;else delete item.parent})
}
function bindRow(row,o){
 row.draggable=!o.locked&&o.type!=='player'&&!lightingObject(o);
 row.ondragstart=e=>e.dataTransfer.setData('text/plain','object:'+o.id);
 row.ondragover=e=>e.preventDefault();
 row.ondrop=e=>{
  e.preventDefault();const t=e.dataTransfer.getData('text/plain');
  if((t.startsWith('ui:')||t.startsWith('ui-prefab:'))&&o.components.screenUI)return canvasDesigner.drop(e,o);
  if(t.startsWith('object:'))reparent(byObject(t.slice(7)),o);
  if(t.startsWith('finish:'))assignSlot(o,0,t.slice(7))
 }
}
function remapParents(src,copies){
 const ids=new Map(src.map((o,i)=>[o.id,copies[i].id]));
 for(const o of copies){
  if(ids.has(o.parent))o.parent=ids.get(o.parent);
  const ui=o.components?.screenUI;
  if(ui&&ids.has(ui.target))ui.target=ids.get(ui.target);
  const cine=o.components?.cinematicCamera;
  if(cine)for(const key of ['source','focusTarget'])if(ids.has(cine[key]))cine[key]=ids.get(cine[key]);
  const follower=o.components?.splineFollower;
  if(follower&&ids.has(follower.path))follower.path=ids.get(follower.path);
  for(const track of o.components?.propertyAnimation?.tracks||[]){
   if(ids.has(track.target))track.target=ids.get(track.target)
  }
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
let rangeDevice='mobile';
// Component navigation follows scene order without changing the authored map.
let browseComponent='';
function componentNavigator(panel,o){
 if(mode!=='edit'||!o||!transformable(o)||!o.components||window.cinemaPreview)return;
 const keys=Object.keys(o.components);
 if(!keys.length)return;
 const group=retainedGroup||(selection.length>1?selection:null);
 const scope=group?new Set(group):null;
 const candidates=scene.objects.filter(item=>(!scope||scope.has(item.id))&&
  item.components&&transformable(item)&&!hiddenObjects.has(item));
 const options=keys.filter(key=>candidates.some(item=>item!==o&&item.components[key]));
 if(!options.length)return;
 const key=options.includes(browseComponent)?browseComponent:options.find(k=>projectComponents[k]?.cycle)||options[0];
 const matches=candidates.filter(item=>item.components[key]),index=matches.indexOf(o);
 const box=control(panel,'div','');box.className='componentFields';
 choice(box,scope?'Cycle group':'Cycle by',options.map(k=>[k,projectComponents[k]?.title||k]),key,k=>{
  browseComponent=k;properties()
 });
 const row=control(box,'div','');row.className='line';
 function step(delta){
  const next=matches[((index<0&&delta<0?0:index)+delta+matches.length)%matches.length];
  browseComponent=key;
  if(scope)editMember(next.id);else selectObject(next.id);
  focusObject(next);
  document.querySelector('#hierarchy .objectLabel[data-object="'+CSS.escape(next.id)+'"]')?.scrollIntoView({block:'nearest'})
 }
 action(row,'Previous',()=>step(-1));
 control(row,'small',(index+1)+' / '+matches.length);
 action(row,'Next',()=>step(1));
 panel.prepend(box)
}
function setRangeValue(c,key,value){
 const device=key.startsWith('mobile')?'mobile':'desktop';
 c[key]=clamp(value,.1,1000);
 if(c[device+'Out']<c[device+'In'])c[device+(key.endsWith('In')?'Out':'In')]=c[key]
}
function rangeInspector(o,el,targets){
 const suggested=activation.suggest(o);
 const menu=[['','Choose preset…'],...Object.keys(activation.presets).map(name=>[name,name]),['Always active','Always active']];
 const preset=name=>mutate(()=>{for(const item of targets)activation.preset(item.components.activationRange,name||activation.suggest(item))});
 choice(el,'Set ranges',menu,'',v=>{if(v)preset(v)},o.locked);
 action(el,targets.length>1?'Use each suggested range':'Use suggestion · '+suggested,()=>preset()).disabled=o.locked;
 control(el,'small','Suggestions set both distances and enable Mobile. Auto follows Post Process, then the touch layout.');
 choice(el,'Edit rings',[['desktop','Desktop'],['mobile','Mobile']],rangeDevice,v=>{
  rangeDevice=v;revision++;properties()
 },false);
 action(el,'Frame both ranges',()=>{
  const center=mul(targets.reduce((sum,item)=>add(sum,activation.origin(item)),[0,0,0]),1/targets.length);
  const radius=Math.max(...targets.map(item=>hypot(...sub(activation.origin(item),center))+item.components.activationRange[rangeDevice+'Out']));
  alignView('Top',center,radius*1.22*Math.max(1,overlay.width/Math.max(1,overlay.height)))
 });
 control(el,'small','Drag green to activate and orange to deactivate. Editing a profile does not enable it.');
 control(el,'p','').id='rangeStatus'
}
function markMixed(input,values){
 if(!values.some(v=>v!==values[0]))return;
 input.title='Mixed values · edit to set all';
 if(input.type==='checkbox')input.indeterminate=true;
 else if(input.tagName==='SELECT'){
  const mixed=new Option('Mixed','',true,true);mixed.disabled=true;
  input.add(mixed,0);input.selectedIndex=0
 }else if(input.type==='color')input.before(' · Mixed ');
 else{input.dataset.startValue=input.value;input.value='';input.placeholder='Mixed'}
}
function componentFields(o,key,el,targets=[o]){
 const data=o.components[key];
 const batch=selection.length>1;
 const titles={gridUnit:'Grid unit',backdrop:'Studio backdrop',orbitCamera:'Orbit camera',combat:'Combat',attributes:'Gameplay attributes',abilities:'Resource',health:'Health',movement:'Character movement',skeletal:'Skeletal Mesh',animator:'Animator',agent:'Navigation agent · Perception & behavior',mesh:'Mesh filter',renderer:'Mesh renderer',light:'Local light',collider:'Box collider'};
 const spec=projectComponents[key];
 control(el,'h4',key==='screenUI'?'Screen UI · Rect Transform':spec?.title||titles[key]||catalog[key]?.[0]||key);
 if(key==='activationRange')rangeInspector(o,el,targets);
 if(key==='screenUI'&&!batch&&typeof canvasDesigner!=='undefined')canvasDesigner.inspector(o,el);
 if(spec?.curves&&mode==='edit')curveInspector(o,key,el,spec.curves,targets);
 if(spec?.linked)linkedComponentPicker(o,key,el,targets);
 const byField=new Map();
 for(const [field,[label,base,min,max,...more]] of Object.entries(componentSchema[key])){
  let owners=targets;
  if(key==='snowCarver'&&field==='joint')owners=targets.filter(actor);
  if(key==='renderer'&&field==='occluder')owners=targets.filter(item=>item.components.mesh?.shape==='cube');
  if(key==='light'&&field==='angle')owners=targets.filter(item=>item.components.light.kind!=='point');
  if(key==='skeletal'&&field==='scale')owners=targets.filter(item=>item.components.gridUnit||item.components.skeletal.source!=='Training thrall');
  if(key==='cinematicCamera'&&field==='source')owners=targets.filter(item=>item.type==='player');
  if(key==='vegetation'&&['cover','trunk'].includes(field))owners=targets.filter(item=>item.type==='foliage');
  if(!owners.length)continue;
  byField.set(field,owners);
  selectionNote(el,label,targets,owners);
  const data=owners[0].components[key];
  const edit=fn=>mutate(()=>{for(const item of owners)if(!item.locked)fn(item.components[key])});
  const assign=(name,v)=>edit(c=>c[name]=v);
  if(key==='snowCarver'&&field==='joint'){
   control(el,'small','Self uses actor space. Enter a bone such as HandR to sweep a weapon. Endpoints use meters along local axes.')
  }
  if(key==='snowResponse'&&field==='gait')control(el,'small','High steps use humanoid thigh and shin bindings. Gameplay speed is unchanged.');
  if(key==='surfaceInteraction'&&field==='gpu')control(el,'small','GPU displacement uses an extra trail texture with deep snow. Burial depth controls when fresh snow covers boot marks.');
  if(key==='vegetation'&&field==='load'&&o.type==='staticmesh')control(el,'small','Enable Mesh renderer → Snow cover to accumulate and shed snow.');
  if(key==='weatherVolume'&&field==='width')control(el,'small','Use the selected box to place the volume. Match event names to On event Particle Systems.');
  if(key==='surfaceInteraction'&&field==='depth')control(el,'h4','Footprint shading');
  if(key==='surfaceInteraction'&&field==='deform')control(el,'h4','Displacement and recovery');
  if(key==='surfaceInteraction'&&field==='pack'){
   control(el,'h4','Deep snow');
   control(el,'small','Enable Displace geometry. Use Landscape snow brushes for local depth. Smooth snow preserves bank crests and trench bottoms.');
   if(mode==='edit'){
    const preset=(label,snowLine)=>action(el,label,()=>mutate(()=>Object.assign(data,{
     enabled:true,deform:true,pack:.65,snowLine,snowFade:.23,trailWidth:.92,packDown:.83,bank:.065,churn:.58,gpu:true,mobileGPU:true,burial:.065
    }))).disabled=o.locked;
    preset('Knee-deep preset',-20);
    preset('Knee-deep · shoreline at 0 m',.22)
   }
  }
  if(key==='surfaceInteraction'&&field==='impact')control(el,'h4','Track budgets and recovery');
  if(key==='surfaceInteraction'&&field==='effects'){
   control(el,'h4','Contact effects');
   control(el,'small','Match these names to Particle System → Playback → On event. Multiple emitters can share an event.')
  }
  if(key==='activationRange'){
   if(field==='desktop'||field==='mobile')control(el,'h4',field==='desktop'?'Desktop':'Mobile');
   if(field==='render')control(el,'h4','Suspend outside range');
   if(field==='outer'){
    control(el,'h4','Distant updates');
    control(el,'small','Percentage of activation distance. Zero Hz keeps full rate. Sight limits NPC line-of-sight checks.')
   }
  }
  if((key==='renderer'||key==='foliage')&&field==='lodMesh'){
   control(el,'h4','Level of detail');
   const options=[['','Automatic'],...[...meshResidency.names()].filter(name=>!targets.some(item=>name===(item.mesh||item.asset))).map(name=>[name,name])];
   if(data[field]&&!options.some(([name])=>name===data[field]))options.push([data[field],data[field]+' · missing']);
   choice(el,label,options,data[field]||'',v=>assign(field,v),o.locked).dataset.setting=key+'/'+field;
   control(el,'small','Use a simpler GLB with matching pivot, dimensions and slot order. Zero uses automatic LOD and no distance cutoff.');
   continue
  }
  if(key==='screenUI'){
   if(['columns','gap','eyebrow','description'].includes(field)&&data.kind!=='Screen')continue;
   if(data.kind==='Screen'&&['startHidden','backdrop'].includes(field))continue;
   if(data.kind==='Button'&&data.click==='Screen action'&&!['kind','click','binding','text','color','tint','fontSize','height','order'].includes(field))continue;
   if(data.kind==='Canvas'&&!['kind','order','startHidden'].includes(field))continue;
   if(field==='click'&&data.kind!=='Button')continue;
   if(field==='target'&&(data.kind!=='Button'||data.click==='Send event'))continue;
   if(field==='binding'&&data.kind==='Button'&&!['Send event','Screen action'].includes(data.click))continue;
   if(['text','binding','color','fontSize','align','backdrop'].includes(field)&&!['Button','Text','Screen'].includes(data.kind))continue;
   if(field==='tint'&&data.kind==='Playback')continue
  }
  const ref=spec?.references?.[field];
  if(ref){
   const opts=scene.objects.filter(q=>{
    if(key==='cinematicCamera')return field==='source'?q.type==='cinecamera'&&q.components.cinematicCamera:
     !targets.includes(q)&&!lightingObject(q)&&!q.components.screenUI&&!q.components.dataAsset;
    if(!q.components[ref])return false;
    if(key!=='screenUI')return true;
    const target=q.components.screenUI;
    if(target.kind==='Screen')return true;
    return targets.every(item=>ivyUI.screenOf(q)===ivyUI.screenOf(item))&&!(target.kind==='Button'&&target.click==='Screen action')
   }).map(q=>[q.id,q.name]);
   choice(el,label,[['','Unassigned'],...opts],data[field],v=>assign(field,v),o.locked).dataset.setting=key+'/'+field;
   continue
  }
  if(key==='screenUI'&&field==='binding'&&data.kind==='Button'&&data.click==='Screen action'&&canvasDesigner.bindings.length){
   const names=new Set([...canvasDesigner.bindings,data.binding]);
   choice(el,'Screen action',Array.from(names,name=>[name,name]),data.binding,v=>assign(field,v),o.locked).dataset.setting=key+'/'+field;
   continue
  }
  if(spec?.text?.includes(field)){
   if(['surfaceInteraction','vegetation','weatherVolume'].includes(key)){
    const names=scene.objects.filter(q=>q.components.particleSystem?.trigger==='On event'&&q.components.particleSystem.event===data[field]).map(q=>q.name);
    control(el,'small',names.length?'Linked emitters · '+names.join(', '):'No matching event emitters')
   }
   const input=control(control(el,'label',label),'input','');
   Object.assign(input,{type:'text',maxLength:spec.textLimits?.[field]??60,value:data[field],disabled:o.locked});
   input.dataset.setting=key+'/'+field;
   input.onchange=()=>input.value.trim()?assign(field,input.value.trim()):properties();
   continue
  }
  if(key==='agent'&&field==='speed')control(el,'h4','Movement and patrol');
  if(key==='agent'&&field==='vision')control(el,'h4','Perception');
  if(key==='skeletal'&&field==='source'){
   const choices=[base,min,max,...more].filter(v=>v!=='Training thrall'||owners.some(item=>item.type!=='player')).map(v=>[v,humanoidMeshes[v]?.label||v]);
   if(o.type==='player'&&importedRig)choices.push(['session','Imported GLB · session']);
   choice(el,label,choices,o.type==='player'&&importedRig?'session':data.source,v=>chooseCharacterMesh(v,owners),o.locked||mode!=='edit').dataset.setting=key+'/'+field;
   continue
  }
  if(typeof base==='string'&&!base.startsWith('#')){
   choice(el,label,[base,min,max,...more].map(v=>[v,v]),data[field],v=>assign(field,v),o.locked).dataset.setting=key+'/'+field;continue
  }
  const line=control(el,'label',label),input=control(line,'input','');
  input.disabled=o.locked;input.dataset.setting=key+'/'+field;
  if(typeof base==='boolean'){input.type='checkbox';input.checked=data[field]}
  else{
   input.type=typeof base==='number'?'number':'color';
   if(input.type==='number')Object.assign(input,{min,max,step:key==='gridUnit'&&['moves','actions','climb'].includes(field)?1:key==='tilegrid'&&field==='step'?.01:max<=.12?.001:max>100?1:.05});
   if(spec?.integers?.includes(field))input.step=1;
   if(key==='foliage'&&(field==='low'||field==='high'))input.step=objectScale.min;
   if(key==='surfaceInteraction'&&['pack','snowLine','snowFade','trailWidth','packDown','bank','burial'].includes(field))input.step=.01;
   if(key==='surfaceInteractor'||key==='snowCarver'||key==='snowResponse')input.step=max>15?1:.005;
   if(key==='surfaceInteraction'&&['bank','burial'].includes(field))input.step=.005;
   if(key==='activationRange')input.step=(field.endsWith('In')||field.endsWith('Out')) ? .1 : 1;
   input.value=data[field]
  }
  input.onchange=()=>edit(data=>{
   const oldSpacing=data.spacing;
   if(key==='activationRange'&&/^(desktop|mobile)(In|Out)$/.test(field)&&Number.isFinite(input.valueAsNumber))setRangeValue(data,field,input.valueAsNumber);
   else if(input.type==='checkbox')data[field]=input.checked;
   else if(input.type==='color')data[field]=input.value;
   else if(Number.isFinite(input.valueAsNumber))data[field]=clamp(input.valueAsNumber,min,max);
   if(spec?.integers?.includes(field))data[field]=Math.round(data[field]);
   if(key==='gridUnit'&&['moves','actions','climb'].includes(field))data[field]=Math.round(data[field]);
   if(key==='tilegrid'&&field==='spacing')for(const unit of scene.objects)if(unit.components.gridUnit){
    for(const axis of [0,2])unit.pos[axis]*=data.spacing/oldSpacing
   }
   if(key==='tilegrid'&&field==='seed')data.seed=Math.round(data.seed);
   if(key==='animator'&&data.walkSpeed>=data.runSpeed){
    if(field==='walkSpeed')data.runSpeed=+(data.walkSpeed+.1).toFixed(3);
    else data.walkSpeed=+(data.runSpeed-.1).toFixed(3)
   }
   if(key==='foliage'&&data.low>data.high){if(field==='low')data.high=data.low;else data.low=data.high}
  })
 }
 if(batch)for(const input of el.querySelectorAll('[data-setting^="'+CSS.escape(key)+'/"]')){
  const field=input.dataset.setting.slice(key.length+1);
  if(byField.has(field))markMixed(input,byField.get(field).map(item=>item.components[key][field]))
 }
 if(['combat','attributes','skeletal','animator','health','movement','abilities'].includes(key))return;
 if(batch){
  if(!worldObject(o))action(el,'Remove '+(spec?.title||key),()=>mutate(()=>{
   for(const item of targets)if(!item.locked){delete item.components[key];if(key==='collider')item.solid=false}
  })).disabled=o.locked;
  return
 }
 if(key==='agent')agentInspector(o,el);
 if(key==='cinematicCamera'){
  const player=spawn('player');
  if(o.type==='cinecamera'){
   action(el,'Match editor view',()=>mutate(()=>{
    const forward=editorCamera()[1];
    o.pos=cam.slice();o.rot=[-Math.asin(clamp(forward[1],-1,1))*180/PI,atan2(forward[0],forward[2])*180/PI,0];
    data.physicalLens=true;
    data.focalLength=clamp(data.sensorWidth/(2*Math.tan(lens.fov*PI/360)),8,250)
   })).disabled=o.locked||!!cinemaPreview||lens.view!=='Perspective';
   const assigned=player?.components.cinematicCamera?.source===o.id;
   action(el,assigned?'Return to player camera':'Use for Play',()=>mutate(()=>{
    const lens=player.components.cinematicCamera??=component('cinematicCamera',{physicalLens:false});
    lens.enabled=true;lens.source=assigned?'':o.id
   })).disabled=!player||player.locked||!o.visible||!data.enabled
  }
  action(el,cinemaPreview===o.id?'Exit camera preview':'Preview camera',()=>{
   cinemaPreview=cinemaPreview===o.id?'':o.id;revision++;properties()
  }).disabled=!data.enabled||!o.visible;
  control(el,'small',o.type==='player'?'Unassigned uses the player view. A placed camera supplies its own lens.':'Positive X rotation tilts down. Turn on Depth of field for focus blur.');
  control(el,'p','').id='cinemaReadout'
 }
 if(key==='probe'){
  control(el,'p','Scale and rotate the box to fit the room. The nearest two active probes contribute. Captures refresh on scene edits.').className='muted';
  action(el,'Refresh captures',()=>{invalidateProbes();revision++}).disabled=o.locked
 }
 if(!worldObject(o))action(el,'Remove '+(spec?.title||key),()=>mutate(()=>{delete o.components[key];if(key==='collider')o.solid=false})).disabled=o.locked
}
function assignSlot(o,index,key){
 if(!o||o.locked||!materialFor(o)?.slots[index])return toast('Choose a mesh with an editable material slot');
 let asset,slot;try{[asset,slot]=JSON.parse(key)}catch{return}
 if(asset&&!meshResidency.entry(asset)?.slots[slot])return;
 const targets=selection.includes(o.id)?selectedObjects().filter(item=>!item.locked&&materialFor(item)?.slots[index]):[o];
 mutate(()=>{for(const target of targets){
  target.materials??={};if(asset)target.materials[index]={asset,index:slot};else delete target.materials[index]
 }})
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
 const custom=Object.entries(projectComponents).filter(([key,spec])=>spec.types.includes(o.type)&&(key!=='screenUI'||typeof canvasDesigner!=='undefined'));
 const fields=custom.length?control(el,'div',''):null;
 if(fields){
  fields.className='componentFields';
  el.querySelector('#objectName + .line')?.after(fields)
 }
 for(const [key,spec] of custom){
  if(key==='activationRange'&&(o.components.screenUI||o.components.dataAsset))continue;
  if(o.components[key])componentFields(o,key,fields);
  else if(key==='activationRange')action(fields,'Add Activation Range',()=>mutate(()=>{
   const c=o.components.activationRange=component(key);
   activation.preset(c,activation.suggest(o))
  })).disabled=o.locked;
  else action(fields,'Add '+spec.title,()=>mutate(()=>o.components[key]=component(key))).disabled=o.locked
 }
 if(actor(o)){
  if(o.type==='player'){
   if(o.components.orbitCamera){componentFields(o,'orbitCamera',section);return}
   action(section,'Use orbit camera',()=>mutate(()=>o.components.orbitCamera=component('orbitCamera')))
  }
  if(o.components.gridUnit){
   control(section,'small','Player uses local input. In combat, Hold attacks in place and Advance pursues enemies. Both end their turns automatically.');
   componentFields(o,'gridUnit',section);componentFields(o,'health',section);
   characterInspector(o,section);return
  }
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
  choice(section,'Parent',[['','Scene root'],...scene.objects.filter(q=>!blocked.has(q)&&!lightingObject(q)&&!q.components.dataAsset&&q.type!=='player').map(q=>[q.id,q.name])],o.parent||'',v=>reparent(o,byObject(v)),o.locked);
  const asset=materialFor(o);
  if(asset){
   const source=o.type==='staticmesh'?o.mesh:o.components.mesh?.shape;
   if(mode==='edit'&&(foliageKinds.includes(source)||meshFilename(source)))action(section,'Use as foliage layer',()=>addPaintLayer(source,o));
   const opts=[['[null,0]','Original']];
   for(const [key,item] of meshResidency.materials())item.slots.forEach((slot,i)=>opts.push([JSON.stringify([key,i]),slot.title]));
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
 for(const key in o.components)if(!projectComponents[key]&&!['particleSystem','trailRenderer','motionSpline','splineFollower','propertyAnimation','light','skeletal','animator','abilities','combat'].includes(key))componentFields(o,key,section);
 if(o.components.trailRenderer)trailInspector(o,el);
 if(o.components.particleSystem)particleInspector(o,el);
 if(o.components.motionSpline||o.components.splineFollower)motionInspectorFields(o,el);
 choice(section,'Add component',[['','Choose…'],...componentChoices(o)],'',k=>{if(k)addComponents([o],k)},o.locked)
}
// Each section owns a compatible subset. Do not use the active object as a
// proxy for the entire selection when deciding which fields are available.
function selectionComponents(panel,items,editable){
 const sections=new Map(),additions=new Map();
 for(const item of editable){
  for(const [key,data] of Object.entries(item.components)){
   const variant=key==='dataAsset'?data.kind:key==='screenUI'?data.kind+(data.kind==='Button'?' · '+data.click:''):key;
   const id=key+'/'+variant;
   if(!sections.has(id))sections.set(id,{key,variant,targets:[]});
   sections.get(id).targets.push(item)
  }
  for(const [key,title] of componentChoices(item,true)){
   if(!additions.has(key))additions.set(key,{title,targets:[]});
   additions.get(key).targets.push(item)
  }
 }
 if(additions.size){
  const options=[['','Choose…'],...Array.from(additions,([key,{title,targets}])=>[key,title+' · '+targets.length+'/'+items.length])];
  const picker=choice(panel,'Add component',options,'',key=>{
   if(key)addComponents(additions.get(key).targets,key)
  });
  for(const option of picker.options)if(option.value){
   const targets=additions.get(option.value).targets;
   option.title='Applies to '+targets.map(item=>item.name).join(', ')
  }
 }
 for(const {key,variant,targets} of sections.values()){
  const owner=targets.includes(selected())?selected():targets[0];
  const title=projectComponents[key]?.title||key;
  const section=control(panel,'div','');section.className='componentFields';
  selectionNote(section,variant===key?title:variant,items,targets);
  if(key==='motionSpline'||key==='splineFollower')motionInspectorFields(owner,section,targets);
  else if(key==='dataAsset')dataDesigner.inspect(owner,section,targets);
  else if(key==='particleSystem')particleInspector(owner,section,targets);
  else if(key==='trailRenderer')trailInspector(owner,section,targets);
  else if(key==='propertyAnimation')propertyAnimationInspector(owner,section,targets);
  else if(componentSchema[key]&&Object.keys(componentSchema[key]).length){
   componentFields(owner,key,section,targets);
   if(key==='animator')selectionClips(section,targets)
  }else control(section,'h4',title);
  if(['animator','agent','abilities','propertyAnimation','motionSpline','splineFollower','cinematicCamera','screenUI','combat','dataAsset'].includes(key)){
   choice(section,'Member tools',[['','Choose member…'],...targets.map(item=>[item.id,item.name])],'',id=>{if(id)editMember(id)})
  }
 }
}
function selectionClips(section,targets){
 const clips=targets.map(item=>({item,names:new Set((actorRig(item)?.clips||[]).map(clip=>clip.name).filter(name=>name.length<=256))}));
 const names=new Set(clips.flatMap(row=>[...row.names]));
 for(const key of ['idle','walk','run','death']){
  const values=targets.map(item=>item.components.animator[key]||'');
  const input=choice(section,key[0].toUpperCase()+key.slice(1)+' clip',[['','Auto'],...Array.from(names,name=>[name,name])],values[0],value=>{
   const skipped=[];
   mutate(()=>{for(const {item,names} of clips){
    if(!value)delete item.components.animator[key];
    else if(names.has(value))item.components.animator[key]=value;
    else skipped.push(item.name)
   }});
   if(skipped.length)toast('Clip unavailable · '+skipped.join(', '))
  },mode!=='edit');
  markMixed(input,values)
 }
}
function componentChoices(o,includeProject=false){
 if(o.components.dataAsset)return [];
 const options=actor(o)?o.type==='target'?['agent','gridUnit']:[]:lightingObject(o)?[]:['mesh','renderer','collider','light','probe'].filter(k=>k!=='mesh'||!['logstack','staticmesh'].includes(o.type));
 if(mode==='edit'&&window.propertyAnimator?.options(o).length)options.push('propertyAnimation');
 if(mode==='edit'&&!actor(o)&&!lightingObject(o)){
  if(window.ivyTrails)options.push('trailRenderer');
  if(window.ivyParticles)options.push('particleSystem');
  if(!o.components.motionSpline&&!o.components.splineFollower)options.push('motionSpline','splineFollower')
 }
 if(includeProject)for(const [key,spec] of Object.entries(projectComponents)){
  if(spec.types.includes(o.type)&&!(key==='activationRange'&&o.components.screenUI)&&
   !(key==='vegetation'&&foliageLayer(o)&&!meshFilename(o.asset)))options.push(key)
 }
 const titles={particleSystem:'Particle System',trailRenderer:'Trail Renderer',motionSpline:'Motion Spline',splineFollower:'Spline Follower',propertyAnimation:'Property Animation',gridUnit:'Grid unit',agent:'Navigation agent',probe:'Reflection Probe',light:'Light',mesh:'Mesh',renderer:'Mesh renderer',collider:'Box collider'};
 return options.filter(k=>!o.components[k]).map(k=>[k,titles[k]||projectComponents[k].title])
}
function addComponents(items,key){
 mutate(()=>{
  for(const o of items){
   if(o.locked||o.components[key])continue;
   const c=o.components;
   if(key==='propertyAnimation')c[key]={enabled:true,playback:'Once',trigger:'On start',key:'G',tracks:[propertyTrack(o)]};
   else if(key==='trailRenderer')c[key]=ivyTrails.create();
   else if(key==='particleSystem')c[key]=ivyParticles.create();
   else if(key==='motionSpline')c[key]=motionSpline.create();
   else if(key==='splineFollower')c[key]={enabled:true,path:scene.objects.find(q=>q!==o&&q.components.motionSpline)?.id||'',progress:0,offset:[0,0,0],reverse:false,align:false};
   else c[key]=component(key);
   if(key==='activationRange')activation.preset(c[key],activation.suggest(o));
   if(key==='collider')o.solid=true;
   if(key==='mesh')c.renderer??=component('renderer')
  }
 })
 if(selection.length>1){
  const skipped=selectedObjects().filter(item=>!items.includes(item));
  if(skipped.length)toast('Component skipped · '+skipped.map(item=>item.name).join(', '))
 }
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
 for(const key of ['vegetation','wind','environmentAudio']){
  const spec=projectComponents[key];if(!spec.types.includes(o.type))continue;
  if(o.components[key]){
   componentFields(o,key,wrap);
   action(wrap,'Remove '+spec.title,()=>mutate(()=>delete o.components[key]))
  }else if(key!=='vegetation'||meshFilename(o.asset))action(wrap,'Add '+spec.title,()=>mutate(()=>o.components[key]=component(key)))
 }
 if(o.type==='weather'){
  if(o.components.backdrop){
   componentFields(o,'backdrop',wrap);
   action(wrap,'Restore sky',()=>mutate(()=>delete o.components.backdrop))
  }else action(wrap,'Use studio backdrop',()=>mutate(()=>o.components.backdrop=component('backdrop')))
 }
 if(o.type==='tilegrid')tileInspector(o,wrap);
 if(o.type==='spline')terrainSplineInspector(o,wrap);
 if(o.type==='landscape'){
  action(wrap,'Sculpt / paint',()=>setTool('landscape'));
  if(o.components.surfaceInteraction){
   componentFields(o,'surfaceInteraction',wrap);
   control(wrap,'small','Add Surface Interactor to a player or NPC. Preview on exposed terrain in Lit view. Changing map resolution or stopping clears tracks.');
   if(mode==='edit')action(wrap,'Preview footprints at view center',()=>{
    const pt=centerGround();
    if(!pt)return toast('Aim at the landscape');
    surfaceTracks.preview(pt);revision++
   }).disabled=!o.visible||!o.components.surfaceInteraction.enabled;
   action(wrap,'Clear footprints',()=>{surfaceTracks.clear();revision++})
   action(wrap,'Remove Surface Interaction',()=>mutate(()=>delete o.components.surfaceInteraction))
  }else action(wrap,'Add Surface Interaction',()=>mutate(()=>o.components.surfaceInteraction=component('surfaceInteraction')))
  action(wrap,'Import heightmap',importHeight);
  action(wrap,'Export heightmap',exportHeight);
  control(wrap,'h4','Layer materials');
  const options=[...materialAssets].filter(([,a])=>a.finish).map(([key,a])=>[key,a.name]);
  for(const layer of layers)choice(wrap,layer,options,o.layers?.[layer]||'finish:'+layer,v=>mutate(()=>{o.layers??={};o.layers[layer]=v}));
  action(wrap,'Reset snow depth',()=>mutate(()=>{delete scene.snowDepth})).disabled=o.locked||!scene.snowDepth;
  action(wrap,'Reset edits',()=>mutate(()=>{delete scene.paint;delete scene.terrain;delete scene.snowDepth})).disabled=o.locked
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
 if(type==='tilegrid'){
  const n=prompt('Tiles per side (4–32)','16');if(!n)return;
  if(!Number.isInteger(+n)||+n<4||+n>32)return toast('Choose a whole number from 4 to 32');
  settings.size=+n;tileIndex=-1
 }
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
 validateSurface(params);
 const item=materialAssets.get('finish:'+name)||finishMaterial(name,params.color,params.rough,params.metal);
 item.params={...surfaceDefaults,...params};item.slots[0].effects=item.params;revision++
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
 surfaceControls(wrap,asset.params,asset.params,false,()=>{revision++;persistFinish(asset);library()});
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
  const shown=window.propertyAnimator?.pose(o)||o,probe=shown.components.probe;
  const l=o.components.light,pt=project(probe?shown.pos:o.pos);
  if(pt[2]<.1)continue;
  if(probe&&guides.lights){
   const tint=probe.enabled?'#89e9ff':'#909aa4';
   circle(pt[0],pt[1],7,'#122538');circle(pt[0],pt[1],4,tint);
   if(selection.includes(o.id)){
    const axes=basis(shown);
    for(const size of [probe.radius,probe.radius*(1-probe.fade)]){
     const corners=Array.from({length:8},(_,i)=>project(transform(shown,[1,2,4].map(bit=>i&bit?size:-size),axes)));
     for(let i=0;i<8;i++)for(const bit of [1,2,4])if(!(i&bit)&&corners[i][2]>.01&&corners[i+bit][2]>.01)
      line(corners[i],corners[i+bit],size===probe.radius?tint:'#5492aa')
    }
   }
  }
  if(o.type==='cinecamera'&&o.components.cinematicCamera){
   circle(pt[0],pt[1],6,'#a7caff');
   if(selection.includes(o.id)){
    const data=shown.components.cinematicCamera;
    const w=data.physicalLens?data.sensorWidth/(2*data.focalLength):Math.tan(34*PI/180),h=w*canvas.height/canvas.width;
    const axes=axesFor(shown.rot);
    const corners=[[-w,h],[w,h],[w,-h],[-w,-h]].map(([x,y])=>project(transform(shown,[x,y,1],axes)));
    corners.forEach((point,i)=>{if(point[2]>.01){line(pt,point,'#a7caff');if(corners[(i+1)%4][2]>.01)line(point,corners[(i+1)%4],'#a7caff')}})
   }
  }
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
