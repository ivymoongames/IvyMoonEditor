'use strict';
const esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const copy=x=>structuredClone(x),queryAll=s=>[...document.querySelectorAll(s)];
const abilityAssets=new Map(),templates=new Map(),mapCache=new Map(),localAssets='ivy.assets.03'+storageScope+(qaMode?'.test':'');
let folder='All assets',projectDir=null,mapFiles=new Map(),characterFiles=new Map(),notifyTimer;
const palette=['#ff8986','#95e2a9','#77beff'];
function toast(s){$('#toast').hidden=false;$('#toast').textContent=s;clearTimeout(notifyTimer);notifyTimer=setTimeout(()=>$('#toast').hidden=true,3000)}
// Disclosure belongs to the editor, never to scene visibility or undo.
const outlineFolds=new Map();
function foldedRows(){
 if(!outlineFolds.has(scene.name))outlineFolds.set(scene.name,new Set(
  scene.objects.filter(o=>o.components.screenUI?.kind==='Screen').map(o=>'node:'+o.id)
 ));
 return outlineFolds.get(scene.name)
}
function outlineGroup(o){
 return o.components.screenUI?'UI':o.components.dataAsset?'Data Assets':catalog[o.type][1]
}
function revealBranch(o){
 if(!o)return;
 const closed=foldedRows();
 while(o.parent&&byObject(o.parent)){
  o=byObject(o.parent);
  closed.delete('node:'+o.id)
 }
 closed.delete('group:'+outlineGroup(o))
}
let rangeAnchor=null,retainedGroup=null;
function editMember(id=selection.at(-1)){
 const ids=retainedGroup||selection;
 if(ids.length<2||!ids.includes(id)||!byObject(id))return;
 const previous=selectionState();
 retainedGroup=ids;
 selection=[id];rangeAnchor=selected();handles=[];
 recordSelection(previous);
 revealBranch(selected());outliner();properties();revision++
}
function resumeGroup(){
 if(!retainedGroup)return;
 const ids=retainedGroup.filter(id=>byObject(id));
 const previous=selectionState();
 retainedGroup=null;selectObjects(ids,'replace',null,previous)
}
function selectionState(){
 return {selectionOnly:true,ids:[...selection],group:retainedGroup?.slice()||null,anchor:rangeAnchor?.id}
}
function restoreSelection(state){
 selection=state.ids.filter(id=>byObject(id));
 retainedGroup=state.group?.filter(id=>byObject(id))||null;
 rangeAnchor=byObject(state.anchor)||selected();
 handles=[];revision++;revealBranch(selected())
}
function recordSelection(previous){
 if(mode==='play'||sceneMutation||JSON.stringify(previous)===JSON.stringify(selectionState()))return;
 const [past,next]=timeline();
 editNames.set(previous,'Selection');past.push(previous);if(past.length>80)past.shift();next.length=0;
 $('#backEdit').disabled=false;$('#nextEdit').disabled=true;
 if(window.workspaceReady)updateSaveLabel()
}
function selectObjects(ids,operation='replace',anchor=null,previous=selectionState()){
 if(retainedGroup){
  if(operation==='replace'&&ids.length===1&&retainedGroup.includes(ids[0]))return editMember(ids[0]);
  if(operation!=='replace')selection=retainedGroup;
  retainedGroup=null
 }
 handles=[];revision++;
 const hits=new Set(ids);
 if(operation==='subtract'){
  selection=selection.filter(id=>!hits.has(id))
 }else if(operation==='toggle'){
  const prior=new Set(selection);
  selection=selection.filter(id=>!hits.has(id)).concat(ids.filter(id=>!prior.has(id)))
 }else if(operation==='add')selection=selection.filter(id=>!hits.has(id)).concat(ids);
 else selection=ids;
 if(window.isolatedIds&&selection.some(id=>!window.isolatedIds.has(id)))clearIsolation();
 rangeAnchor=anchor||selected();
 recordSelection(previous);
 revealBranch(selected());outliner();properties()
}
function selectRow(id,e){
 const ctrl=e.ctrlKey||e.metaKey;
 if(e.shiftKey){
  // The rendered rows already account for search, hierarchy and disclosure.
  const rows=queryAll('#hierarchy .objectLabel[data-object]').map(btn=>btn.dataset.object);
  const anchor=selection.includes(rangeAnchor?.id)&&byObject(rangeAnchor.id)===rangeAnchor?rangeAnchor:selected();
  const a=rows.indexOf(anchor?.id),b=rows.indexOf(id);
  if(a>=0&&b>=0){
   const ids=rows.slice(Math.min(a,b),Math.max(a,b)+1);
   if(a>b)ids.reverse();
   selectObjects(ids,ctrl?'add':'replace',anchor);return
  }
  selectObjects([id],ctrl?'add':'replace');return
 }
 selectObject(id,ctrl)
}
function selectObject(id,toggle=false){
 if(window.isolatedIds&&id&&!window.isolatedIds.has(id))clearIsolation();
 if(!toggle&&selection.length===1&&selection[0]===id){
  rangeAnchor=selected();
  if(!$('#hierarchy [data-object="'+CSS.escape(id)+'"]')){revealBranch(byObject(id));outliner()}
  return
 }
 selectObjects(id?[id]:[],toggle?'toggle':'replace')
}
function outliner(){
 const el=$('#hierarchy'),scroll=el.scrollTop,closed=foldedRows();
 el.replaceChildren();
 const q=$('#find').value.trim().toLowerCase(),children=new Map(),matches=new Set();
 for(const o of scene.objects){
  if(!children.has(o.parent))children.set(o.parent,[]);
  children.get(o.parent).push(o)
 }
 if(q)for(let item of scene.objects)if(item.name.toLowerCase().includes(q)){
  while(item&&!matches.has(item.id)){matches.add(item.id);item=byObject(item.parent)}
 }
 function disclosure(key,name,group=false){
  const button=document.createElement('button'),open=!!q||!closed.has(key);
  button.className=group?'category':'branchToggle';
  button.textContent=(open?'▾':'▸')+(group?'  '+name:'');
  button.title=q?'Clear search to collapse':(open?'Collapse ':'Expand ')+name;
  button.setAttribute('aria-label',button.title);
  button.setAttribute('aria-expanded',String(open));
  button.dataset.fold=key;
  button.disabled=!!q;
  button.onclick=()=>{
   if(open)closed.add(key);else closed.delete(key);
   outliner();el.querySelector('[data-fold="'+CSS.escape(key)+'"]')?.focus({preventScroll:true})
  };
  return button
 }
 $('#total').textContent=scene.objects.length+' objects';
 for(const cat of ['UI','Data Assets','World','Foliage','Lighting','Gameplay','Architecture','Nature','Primitives']){
 const roots=scene.objects.filter(o=>!o.parent&&outlineGroup(o)===cat&&(!q||matches.has(o.id)));
 if(!roots.length)continue;
 el.append(disclosure('group:'+cat,cat,true));
 if(!q&&closed.has('group:'+cat))continue;
 const visit=(o,depth)=>{
 const row=document.createElement('div');row.className='objectRow';row.style.paddingLeft=depth*12+'px';
 const branch=children.get(o.id)||[];
 if(branch.length)row.append(disclosure('node:'+o.id,o.name));
 const btn=document.createElement('button');btn.className='objectLabel';btn.dataset.object=o.id;btn.title=foliageLayer(o)?o.name+' · '+o.instances.length+' instances':o.name;
 if(retainedGroup?.includes(o.id))btn.classList.add('retainedMember');
 btn.classList.toggle('on',selection.includes(o.id));btn.setAttribute('aria-pressed',String(selection.includes(o.id)));
 btn.innerHTML=branch.length?esc(o.name):'<span>'+(actor(o)?'♙':cat==='Foliage'||cat==='Nature'?'♧':'◇')+'</span>'+esc(o.name)+(foliageLayer(o)?' ('+o.instances.length+')':'');
 btn.onclick=e=>selectRow(o.id,e);btn.ondblclick=()=>{if(!o.components.screenUI&&!o.components.dataAsset)focusObject(o)};
 row.append(btn);
 const actions=o.type==='player'?[['locked','Lock','Unlock','🔓','🔒']]:[
 ['visible','Show','Hide','◌','◉'],['locked','Lock','Unlock','🔓','🔒']];
 for(const [key,off,on,offIcon,onIcon] of actions){
 const action=document.createElement('button');action.className='objectAction';action.dataset.flag=key;
 action.title=(o[key]?on:off)+' '+o.name;action.setAttribute('aria-label',action.title);
 action.setAttribute('aria-pressed',String(Boolean(o[key])));
 action.textContent=o[key]?onIcon:offIcon;action.disabled=key==='visible'&&o.locked;
 action.onclick=()=>mutate(()=>o[key]=!o[key]);row.append(action)
 }
 row.oncontextmenu=e=>{e.preventDefault();if(!selection.includes(o.id))selectObject(o.id);showObjectMenu(e,null,o)};
 bindRow(row,o);el.append(row);
 if(q||!closed.has('node:'+o.id))for(const child of branch)if(!q||matches.has(child.id))visit(child,depth+1)
 };
 for(const root of roots)visit(root,0)
 }
 el.scrollTop=scroll
}
function renameInOutliner(){
 const o=selected();if(!o||o.locked)return;
 window.editorDocks?.open('left');
 const search=$('#find');
 if(!o.name.toLowerCase().includes(search.value.toLowerCase())){search.value='';outliner()}
 revealBranch(o);outliner();
 const label=$(`#hierarchy [data-object="${CSS.escape(o.id)}"]`);
 const input=document.createElement('input');input.id='outlinerName';input.type='text';
 input.setAttribute('aria-label','Object name');input.maxLength=70;input.value=o.name;
 label.replaceWith(input);input.focus();input.select();
 function finishRename(save){
 if(!input.isConnected)return;
 const name=input.value.trim();input.onblur=null;
 if(save&&name&&name!==o.name)mutate(()=>o.name=name);else outliner()
 }
 input.onblur=()=>finishRename(true);
 input.onkeydown=e=>{
 if(e.key!=='Enter'&&e.key!=='Escape')return;
 e.preventDefault();finishRename(e.key==='Enter');
 $(`#hierarchy [data-object="${CSS.escape(o.id)}"]`)?.focus()
 }
}
function refresh(){
 selection=selection.filter(id=>scene.objects.some(o=>o.id===id));
 if(retainedGroup&&(selection.length!==1||!retainedGroup.includes(selection[0])))retainedGroup=null;
 document.title=scene.name+' · Ivy Moon Editor';
 $('#mode').textContent=mode==='edit'?'EDIT':'SIMULATE';
 $('#mapLabel').textContent=scene.name;
 if(window.workspaceReady)updateSaveLabel();
 const [u,r]=timeline();$('#backEdit').disabled=!u.length;$('#nextEdit').disabled=!r.length;
 outliner();properties();syncFoliagePanel()
}
function fieldSet(o,k,i,v){
 if(o.locked)return;
 if(k==='scale'){
  o.scale[i]=objectScale.limit(+v.toFixed(7));return
 }
 o[k][i]=Math.round(clamp(v,-10000,10000)*1000)/1000;
 if(actor(o))putActor(o);
}
function setUniformScale(o,scale,factor){
 if(o.locked)return;
 const ratio=objectScale.ratio(factor,scale);
 o.scale=scale.map(value=>objectScale.limit(value*ratio))
}
// Selection state is editor-only. syncParents propagates each selected root's
// transform to its descendants, including children also present in the selection.
let selectionPivot='Center';
function selectionRoots(items){
 const selectedIds=new Set(items.map(item=>item.id));
 return items.filter(item=>{
  while(item.parent){
   if(selectedIds.has(item.parent))return false;
   item=byObject(item.parent);if(!item)break
  }
  return true
 })
}
function transformable(o){
 return o&&!globalSetting(o)&&!o.components.dataAsset&&!o.components.screenUI
}
function transformExclusion(o){
 if(!o)return 'Missing object';
 if(o.locked)return 'Locked';
 if(!transformable(o))return o.components.screenUI?'Canvas layout':o.components.dataAsset?'Data only':'World setting';
 if(hiddenObjects.has(o))return 'Hidden or outside isolation';
 return ''
}
const canScaleObject=o=>!actor(o)&&!isSun(o);
function selectionPosition(item){
 const f=item.components.splineFollower,path=f?.enabled&&byObject(f.path);
 if(actor(item))return liveActor(item);
 return path?.components.motionSpline?.enabled&&!hiddenObjects.has(path)?propertyAnimator.pose(item).pos:item.pos
}
function transformSelection(items,active){
 const eligible=items.filter(o=>!transformExclusion(o)),roots=selectionRoots(eligible);
 if(!roots.length)return;
 const anchor=eligible.includes(active)?active:roots.at(-1);
 const entries=roots.map(item=>{
  const f=item.components.splineFollower,path=f?.enabled&&byObject(f.path);
  const follows=path?.components.motionSpline?.enabled&&!hiddenObjects.has(path);
  const pos=selectionPosition(item);
  return {item,pos:[...pos],rot:[...item.rot],scale:[...item.scale],offset:follows?[...f.offset]:null,path}
 });
 const ref=entries.find(row=>row.item===anchor)||{item:anchor,pos:[...selectionPosition(anchor)],rot:[...anchor.rot],scale:[...anchor.scale]};
 const scalable=entries.filter(row=>canScaleObject(row.item));
 const scaleRef=canScaleObject(anchor)?ref:scalable.at(-1);
 const upright=entries.every(row=>actor(row.item));
 const individual=selectionPivot==='Individual';
 const center=selectionPivot==='Center'?[0,1,2].map(i=>{
  const values=entries.map(row=>row.pos[i]);
  return (Math.min(...values)+Math.max(...values))/2
 }):ref.pos;
 const axes=axesFor(scaleRef?.rot||ref.rot);
 const rotateAxes=rotationSpace==='World'||actor(anchor)||upright?worldAxes:axesFor(ref.rot);
 function move(row,delta){
  if(row.offset){
   if(!roots.includes(row.path))row.item.components.splineFollower.offset=row.offset.map((v,i)=>clamp(v+delta[i],-1e5,1e5))
  }else for(let i=0;i<3;i++)if(delta[i]||row.item.pos[i]!==row.pos[i])fieldSet(row.item,'pos',i,row.pos[i]+delta[i])
 }
 function rotate(index,angle){
  const axis=rotateAxes[index];
  const radians=angle*PI/180,c=cos(radians),s=sin(radians);
  for(const row of entries){
   const {item,pos,rot}=row;
   const dir=individual&&rotationSpace==='Local'&&!actor(item)?axesFor(rot)[index]:axis;
   if(actor(item)&&(index!==1||Math.abs(dir[1])<.99999))continue;
   if(!individual){
    const v=sub(pos,center);
    move(row,add(add(mul(v,c-1),mul(cross(dir,v),s)),mul(dir,dot(dir,v)*(1-c))))
   }
   if(actor(item))fieldSet(item,'rot',1,rot[1]+angle*dir[1]);
   else rotateAround(rot,dir,angle,item.rot).forEach((v,i)=>fieldSet(item,'rot',i,v))
  }
 }
 function scale(factor,index){
  if(!scalable.length)return;
  if(scalable.every(row=>row.item.scaleLocked))index=undefined;
  const values=scalable.flatMap(row=>index===undefined||row.item.scaleLocked?row.scale:[row.scale[index]]);
  const ratio=objectScale.ratio(factor,values);
  for(const row of scalable){
   if(index===undefined||row.item.scaleLocked)setUniformScale(row.item,row.scale,ratio);
   else fieldSet(row.item,'scale',index,row.scale[index]*ratio);
   if(!individual){
    const v=sub(row.pos,center);
    const along=index===undefined?v:mul(axes[index],dot(v,axes[index]));
    move(row,mul(along,ratio-1))
   }
  }
  return ratio
 }
 return {entries,center,ref,rotate,scale,scaleRef,scalable,axes,rotateAxes,upright,
  translate:delta=>entries.forEach(row=>move(row,delta)),
  ground:()=>entries.forEach(row=>move(row,[0,ground(row.pos[0],row.pos[2])-row.pos[1],0]))}
}
// Delegate so controls built by components, dialogs and project schemas all scrub alike.
let numericDrag=null;
const numberField='input[type=number]:enabled:not([readonly])';
function finishNumericDrag(focusField=false){
 const drag=numericDrag;if(!drag)return;
 numericDrag=null;document.body.classList.remove('scrubbingNumber');
 const {input,id,moved}=drag;
 if(input.hasPointerCapture(id))input.releasePointerCapture(id);
 if(!input.isConnected)return;
 if(moved)input.dispatchEvent(new Event('change',{bubbles:true}));
 else if(focusField){input.focus({preventScroll:true});input.select()}
}
document.addEventListener('pointerdown',e=>{
 let input=e.target.closest(numberField);
 if(!input||e.button!==0||!e.isPrimary||numericDrag)return;
 e.preventDefault();
 // Committing a typed value may reconstruct the entire Inspector.
 const root=input.closest('#properties,dialog')||document;
 const index=[...root.querySelectorAll('input[type=number]')].indexOf(input);
 const axis=input.dataset.axis;
 document.activeElement?.blur();
 if(!input.isConnected){
  input=root.querySelectorAll('input[type=number]')[index];
  if(!input?.matches(numberField)||input.dataset.axis!==axis)return
 }
 const value=Number.isFinite(input.valueAsNumber)?input.valueAsNumber:Number(input.dataset.startValue??input.placeholder)||0;
 const step=Number(input.dataset.dragStep)||Number(input.step)||.1;
 const min=input.min===''?-Infinity:Number(input.min),max=input.max===''?Infinity:Number(input.max);
 numericDrag={input,id:e.pointerId,x:e.clientX,y:e.clientY,value,step,min,max,axis,object:axis&&selection.length===1?selected():null};
 input.setPointerCapture(e.pointerId)
},true);
window.addEventListener('pointermove',e=>{
 const drag=numericDrag;
 if(!drag||drag.id!==e.pointerId)return;
 const {input,step,min,max,axis}=drag;
 if(!input.isConnected||!input.matches(numberField)){finishNumericDrag();return}
 const dx=e.clientX-drag.x,dy=drag.y-e.clientY;
 if(!drag.direction){
  if(Math.max(Math.abs(dx),Math.abs(dy))<4)return;
  drag.direction=Math.abs(dy)>=Math.abs(dx)?'y':'x';
  document.body.classList.add('scrubbingNumber')
 }
 drag.x=e.clientX;drag.y=e.clientY;
 const delta=drag.direction==='y'?dy:dx;
 if(!delta)return;
 drag.value=clamp(drag.value+delta*step/(e.shiftKey?80:8),min,max);
 const whole=!axis&&Number.isInteger(step)&&Number.isInteger(+input.value);
 const value=clamp(whole?Math.round(drag.value):+drag.value.toFixed(axis&&!axis.startsWith('scale')?3:7),min,max);
 if(input.valueAsNumber===value)return;
 drag.moved=true;input.value=String(value);
 input.dispatchEvent(new Event('input',{bubbles:true}));
 if(axis&&drag.object){
  const applied=drag.object[axis.slice(0,-1)][Number(axis.at(-1))];
  if(Math.abs(applied-value)>.00051)drag.value=applied;
  input.value=String(applied)
 }
},true);
window.addEventListener('pointerup',e=>{if(numericDrag?.id===e.pointerId)finishNumericDrag(true)},true);
for(const event of ['pointercancel','lostpointercapture'])window.addEventListener(event,e=>{
 if(numericDrag?.id===e.pointerId)finishNumericDrag()
},true);
window.addEventListener('blur',()=>finishNumericDrag());
function indirectInspector(o){
 return '<h4>Indirect illumination</h4>'+Object.entries(skyFields).map(([key,[title,base,max]])=>
  '<label>'+title+' <input id="'+key+'" type="number" min="0" max="'+max+'" step=".05" value="'+(o[key]??base)+'"></label>').join('')+
  '<p class="muted">Add a Reflection Probe from Lighting for local reflections, bounce and sky occlusion.</p>'+
  '<button type="button" id="resetIndirect">Reset indirect lighting</button>'
}
function gradeInspector(o,check){
 const field=key=>{
  const [label,base,min,max]=gradeFields[key];
  return '<label>'+label+' <input id="'+key+'" type="number" min="'+min+'" max="'+max+'" step=".05" value="'+(o[key]??base)+'"></label>'
 };
 return '<h4>Cinematic exposure</h4>'+check('hdr','HDR scene buffer')+check('autoExposure','Auto exposure')+
  field('meterStrength')+field('adaptSpeed')+field('localExposure')+
  '<h4>Color grading</h4>'+['temperature','tintShift','contrast','saturation','liftGamma','vignette'].map(field).join('')+
  '<button type="button" id="resetGrade">Reset cinematic post effects</button>'
}
function qualityInspector(o){
 const field=key=>{
  const [label,base,min,max,step,hint]=qualityFields[key]||budgetFields[key];
  return '<label title="'+esc(hint)+'">'+label+' <input type="number" id="'+key+'" min="'+min+'" max="'+max+'" step="'+step+'" value="'+(o[key]??base)+'"></label>'
 };
 const choice=key=>{
  const [label,items]=qualityChoices[key]||budgetChoices[key];
  return '<label>'+label+' <select data-quality="'+key+'" '+(o.locked?'disabled':'')+'>'+
   items.map(item=>'<option'+(o[key]===item?' selected':'')+'>'+item+'</option>').join('')+'</select></label>'
 };
 const profile=device=>'<h4>'+device+' budget</h4>'+field(device+'FPS')+field(device+'Pixels')+
  choice(device+'Samples')+field(device+'Draws')+field(device+'Tris')+field(device+'Textures');
 return '<h4>Performance budgets</h4>'+choice('budgetMode')+
  '<p class="muted">Auto uses Mobile for the touch layout. Profiles cap scene pixels and MSAA. Other limits show warnings.</p>'+
  '<p id="budgetReadout" style="white-space:pre-line">'+(o.visible&&o.budgetMode!=='Off'?esc(lastBudgetReadout):'Budgets inactive')+'</p>'+
  profile('Desktop')+profile('Mobile')+
  '<button type="button" id="resetBudgets">Reset performance budgets</button>'+
  '<h4>Image quality</h4>'+field('renderScale')+choice('textureFilter')+choice('textureAnisotropy')+
  '<h4>Anti-aliasing</h4>'+choice('edgeAA')+field('fxaaStrength')+field('specularAA')+field('normalFilter')+
  '<p class="muted">FXAA smooths edges. MSAA depends on device and resolution. F3 shows frame cost.</p>'+
  '<p class="muted" id="qualityReadout" style="white-space:pre-line"></p>'+
  '<button type="button" id="resetQuality">Reset image quality</button>'
}
function shadowInspector(o,check){
 const field=key=>{
  const [label,base,min,max,step,hint]=shadowFields[key];
  return '<label title="'+esc(hint)+'">'+label+' <input type="number" id="'+key+'" min="'+min+'" max="'+max+'" step="'+step+'" value="'+(o[key]??base)+'"></label>'
 };
 return '<h4>Directional shadows</h4>'+check('castShadows','Cast shadows')+
  ['shadowBias','shadowNormalBias','shadowSlopeBias','shadowSoftness'].map(field).join('')+
  '<h4>Shadow coverage</h4>'+['shadowSpan','shadowDetailSpan','shadowFocus'].map(field).join('')+
  '<p class="muted">Focus 0 uses automatic framing. Inspect with Diagnostics → Shadow coverage.</p>'+
  '<h4>Contact shadows</h4>'+check('contactShadows','Enable contact shadows')+
  ['contactStrength','contactReach','contactRadius'].map(field).join('')+
  '<p class="muted">Requires Cast shadows. Mesh contacts affect ambient light. Terrain radius only affects landscape.</p>'+
  '<button id="resetShadows" type="button">Reset shadow settings</button>'
}
function updateTransformInputs(g){
 const many=selection.length>1;
 for(const input of document.querySelectorAll('#properties [data-axis]')){
  const key=input.dataset.axis.slice(0,-1),i=+input.dataset.axis.at(-1);
  let value;
  if(!many)value=g.o[key][i];
  else if(key==='pos')value=(g.liveCenter||g.group.center)[i];
  else if(key==='rot'&&g.angle!==undefined&&i===g.h.i)value=g.angle;
  else if(key==='scale'&&g.factor!==undefined&&(g.h.uniform||g.h.i===i||g.group.scalable.every(row=>row.item.scaleLocked)))value=g.factor;
  if(Number.isFinite(value))input.value=+value.toFixed(key==='scale'?7:4)
 }
}
function selectionNote(el,label,items,targets){
 if(items.length===targets.length)return;
 const included=new Set(targets),names=items.filter(o=>!included.has(o)).map(o=>o.name);
 const info=control(el,'details','');info.className='selectionNote';
 control(info,'summary',label+' · '+targets.length+'/'+items.length+' eligible');
 control(info,'small','Skipped · '+names.join(', '));
 info.title='Skipped · '+names.join(', ')
}
function canDuplicate(item){return !item.locked&&!lightingObject(item)&&!worldObject(item)&&item.type!=='player'}
function deletionTargets(items){
 const blocked=new Set();
 const objects=new Map(scene.objects.map(item=>[item.id,item]));
 for(const item of scene.objects){
  if(!item.locked&&(!actor(item)||mode==='edit'))continue;
  for(let node=item;node&&!blocked.has(node);node=objects.get(node.parent))blocked.add(node)
 }
 return items.filter(item=>!blocked.has(item))
}
function groupInspector(el,items,active){
 el.replaceChildren();
 const panel=control(el,'div','');panel.className='componentFields';
 const editable=items.filter(item=>!item.locked);
 const group=transformSelection(items,active);
 const row=control(panel,'div','');row.className='line';
 action(row,'Edit one · I',()=>editMember());
 action(row,'Focus · F',()=>focusObject()).disabled=!items.some(transformable);
 choice(panel,'Active',selection.map(byObject).filter(Boolean).map(item=>[item.id,item.name]),active.id,id=>selectObjects([id],'add'));
 const exclusions=new Map(),direct=new Set(group?.entries.map(row=>row.item));
 for(const item of items){
  let reason=transformExclusion(item);
  if(!reason&&!direct.has(item))reason='Follows selected parent';
  if(!reason&&actor(item))reason='Yaw only · use Skeletal Mesh for size';
  if(!reason&&isSun(item))reason='No scale';
  if(!reason)continue;
  if(!exclusions.has(reason))exclusions.set(reason,[]);
  exclusions.get(reason).push(item.name)
 }
 for(const [reason,names] of exclusions)control(panel,'small',reason+' — '+names.join(', '));
 function flag(key,label,targets){
  if(!targets.length)return;
  selectionNote(panel,label,items,targets);
  const input=control(control(panel,'label',label),'input','');
  input.type='checkbox';input.dataset.flag=key;input.checked=!!targets[0][key];
  markMixed(input,targets.map(o=>!!o[key]));
  input.onchange=()=>mutate(()=>{for(const o of targets)o[key]=input.checked})
 }
 flag('locked','Locked',items);
 flag('visible','Visible',editable.filter(o=>o.type!=='player'));
 flag('solid','Collision',editable.filter(o=>transformable(o)&&!actor(o)&&!lightingObject(o)));
 if(group){
  control(panel,'h4','Transform');
  choice(panel,'Pivot',['Center','Active object','Individual'].map(k=>[k,k]),selectionPivot,v=>{
   selectionPivot=v;handles=[];revision++;properties()
  }).id='selectionPivot';
  control(panel,'small','Position moves the pivot. Rotation adds degrees. Scale multiplies each original size.');
  const scalable=group.scalable.map(row=>row.item);
  const upright=group.upright;
  if(!upright&&group.entries.some(row=>actor(row.item))&&Math.abs(group.rotateAxes[1][1])<.99999)
   control(panel,'small','Tilted local Y skips characters. Choose World for yaw.');
  for(const [key,label,step] of [['pos','Position · m',.1],['rot','Rotate by · °',5],['scale','Scale by · ×',.1]]){
   if(key==='scale'&&!scalable.length)continue;
   const title=control(panel,'div',label);title.className='propTitle';
   if(key==='scale'){
    const locked=scalable.every(o=>o.scaleLocked);
    const lock=action(title,'Lock proportions',()=>mutate(()=>{for(const o of scalable)o.scaleLocked=!locked}));
    lock.id='scaleLock';lock.setAttribute('aria-pressed',locked?'true':scalable.some(o=>o.scaleLocked)?'mixed':'false')
   }
   const line=control(panel,'div','');line.className='triple';
   for(let i=0;i<3;i++){
    const input=control(control(line,'label','XYZ'[i]),'input','');
    const start=key==='pos'?group.center[i]:key==='scale'?1:0;
    Object.assign(input,{type:'number',step,value:+start.toFixed(4),min:-10000,max:10000,disabled:key==='rot'&&upright&&i!==1});
    if(key==='scale'){
     const sizes=scalable.flatMap(o=>o.scaleLocked?o.scale:[o.scale[i]]);
     Object.assign(input,{step:'any',min:objectScale.min/Math.min(...sizes),max:objectScale.max/Math.max(...sizes)})
    }
    input.dataset.axis=key+i;input.setAttribute('aria-label',label+' '+'XYZ'[i]);
    let before;
    input.oninput=()=>{
     if(!Number.isFinite(input.valueAsNumber))return;
     before??=copy(scene);
     const value=clamp(input.valueAsNumber,+input.min,+input.max);
     if(key==='pos')group.translate(mul(worldAxes[i],value-start));
     if(key==='rot')group.rotate(i,value);
     if(key==='scale'){
      const uniform=scalable.every(o=>o.scaleLocked);
      group.scale(value,i);
      if(uniform)for(const field of line.querySelectorAll('input'))if(field!==input)field.value=value
     }
     rebuild()
    };
    input.onchange=()=>{if(!before||!commit(before))properties()}
   }
  }
  const commands=control(panel,'div','');commands.className='line';
  action(commands,'Ground',groundObject).id='groundOne';
  action(commands,'Reset R / S',()=>mutate(()=>{
   for(const {item} of group.entries){item.rot=[0,0,0];if(canScaleObject(item))item.scale=[1,1,1];if(actor(item))putActor(item)}
  })).id='resetOne'
 }
 const duplicable=items.filter(canDuplicate);
 selectionNote(panel,'Duplicate',items,duplicable);
 const deletable=deletionTargets(items);
 selectionNote(panel,'Delete (including descendants)',items,deletable);
 const buttons=control(panel,'div','');buttons.className='line';
 const dup=action(buttons,'Duplicate',duplicate);dup.id='cloneMany';
 dup.disabled=!duplicable.length;
 const remove=action(buttons,'Delete',removeObject);remove.className='danger';remove.id='removeMany';
 remove.disabled=!deletable.length;
 if(!editable.length)return;
 const parents=selectionRoots(editable.filter(o=>!lightingObject(o)&&o.type!=='player'));
 if(parents.length){
  selectionNote(panel,'Parent',items,parents);
  const blocked=new Set(family(parents));
  const allowed=scene.objects.filter(p=>!blocked.has(p)&&!p.locked&&!lightingObject(p)&&p.type!=='player'&&!p.components.dataAsset&&
   (!parents.some(o=>o.components.dataAsset)||p.type==='empty'&&!p.components.screenUI));
  const parent=choice(panel,'Parent',[['','Scene root'],...allowed.map(p=>[p.id,p.name])],parents[0].parent||'',id=>reparentSelection(parents,byObject(id)));
  markMixed(parent,parents.map(o=>o.parent||''))
 }
 control(panel,'small','Fields affect eligible members. Expand a count for skipped names. Use Edit one for an individual timeline or source.');
 const meshes=editable.filter(o=>materialFor(o)?.slots.length);
 if(meshes.length){
  const first=meshes[0];
  control(panel,'h4','Materials');
  selectionNote(panel,'Materials',items,meshes);
  materialInspector(first,materialFor(first),meshes,panel);
  const opts=[['[null,0]','Original']];
  for(const [key,asset] of meshResidency.materials())asset.slots.forEach((slot,i)=>opts.push([JSON.stringify([key,i]),slot.title]));
  const count=Math.max(...meshes.map(o=>materialFor(o).slots.length));
  for(let i=0;i<count;i++){
   const targets=meshes.filter(o=>materialFor(o).slots[i]);
   selectionNote(panel,'Slot '+(i+1),meshes,targets);
   const values=targets.map(o=>JSON.stringify([o.materials?.[i]?.asset,o.materials?.[i]?.index||0]));
   const input=choice(panel,'Material '+(i+1),opts,values[0],key=>assignSlot(targets[0],i,key));
   markMixed(input,values)
  }
 }
 selectionComponents(panel,items,editable)
}
function properties(){
 renderProperties();
 componentNavigator($('#properties'),selected());
 if(retainedGroup){
  const el=$('#properties'),panel=control(el,'div','');panel.className='componentFields memberScope';
  control(panel,'strong','Editing one of '+retainedGroup.length);
  choice(panel,'Member',retainedGroup.map(byObject).filter(Boolean).map(item=>[item.id,item.name]),selected()?.id,editMember);
  action(panel,'Return to group · Esc',resumeGroup);el.prepend(panel)
 }
}
function renderProperties(){
 window.editorDocks?.sync();
 syncTimeline();
 const o=selected(),el=$('#properties');
 if(typeof canvasDesigner!=='undefined'){
  try{canvasDesigner.refresh(o)}
  catch(error){
   console.error('Screen UI preview failed',error);
   toast('UI preview unavailable: '+error.message)
  }
 }
 if(selection.length>1){
 $('#typeLabel').textContent=selection.length+' selected';
 return groupInspector(el,selectedObjects(),o)
 }
 $('#typeLabel').textContent=o?.components.screenUI?.kind||(o?.type==='target'?'NPC':o?catalog[o.type][0]:'');
 if(!o){el.innerHTML='<div class="muted">Select an object in the viewport or Outliner to edit its properties.</div>';return}
 if(worldObject(o)){worldInspector(o,el);prefabInspector(o,el);return}
 const check=(k,label)=>'<label class="check"><input type="checkbox" data-flag="'+k+'" '+(o[k]?'checked':'')+(o.locked&&k!=='locked'?' disabled':'')+'>'+label+'</label>';
 el.innerHTML='<input aria-label="Object name" id="objectName" maxlength="70" type="text" value="'+esc(o.name)+'" '+(o.locked?'disabled':'')+'><div class="line">'+check('locked','Locked')+(o.type==='player'?'':check('visible','Visible'))+'</div>'+(globalSetting(o)?'':'<h4>Transform</h4>'+
 ['pos','rot','scale'].map((k,j)=>(actor(o)||isSun(o))&&j===2?'':'<div class="propTitle">'+['Position · m','Rotation · °','Scale'][j]+(k==='scale'?'<button id="scaleLock" type="button" title="Lock scale proportions for Inspector edits" aria-pressed="'+!!o.scaleLocked+'">Lock proportions</button>':'')+'</div><div class="triple">'+o[k].map((v,i)=>'<label style="color:'+palette[i]+'">'+'XYZ'[i]+'<input data-axis="'+k+i+'" aria-label="'+k+' '+'XYZ'[i]+'" title="Drag to adjust or click to type" type="number" step="'+[.1,5,.1][j]+'" value="'+ +v.toFixed(3)+'" '+(o.locked||actor(o)&&j===1&&i!==1?'disabled':'')+'></label>').join('')+'</div>').join('')+
 '<div class="line"><button id="groundOne">Ground</button><button id="resetOne">Reset R / S</button></div>')+
 (lightingObject(o)?'<h4>'+catalog[o.type][0]+'</h4>'+
 (o.type==='postprocess'?'<label>Exposure (EV) <input id="exposure" type="number" min="-6" max="6" step=".1" value="'+o.exposure+'"></label>'+check('filmic','Filmic tone mapping')+
 gradeInspector(o,check)+qualityInspector(o)+'<h4>Ambient occlusion</h4>'+check('ssao','Ambient occlusion (SSAO)')+
 '<label>Strength <input id="aoStrength" type="number" min="0" max="2" step=".05" value="'+o.aoStrength+'"></label><label>Radius (m) <input id="aoRadius" type="number" min=".03" max="2" step=".01" value="'+o.aoRadius+'"></label>'+
 '<h4>Bloom</h4>'+check('bloom','Enable bloom')+check('bloomFXOnly','Emissive materials, trails and particles only')+
 '<label>Intensity <input id="bloomStrength" type="number" min="0" max="3" step=".05" value="'+o.bloomStrength+'"></label>'+
 '<label>Threshold <input id="bloomThreshold" type="number" min="0" max="1" step=".01" value="'+o.bloomThreshold+'"></label>'+
 '<label>Radius <input id="bloomRadius" type="number" min="0" max="1" step=".05" value="'+o.bloomRadius+'"></label>':
 (isSun(o)?'<p class="muted">Rotate X for elevation and Y for heading. Position moves the gizmo only.</p>':'<p class="muted">Ambient light across the scene.</p>')+'<label>Intensity <input id="sunPower" type="number" min="0" max="8" step=".05" value="'+o.intensity+'"></label><label>Color <input id="sunColor" type="color" value="'+o.color+'"></label>'+(isSun(o)?shadowInspector(o,check):
 check('reflections','Environment reflections')+
 '<label>Reflection strength <input id="reflectionStrength" type="number" min="0" max="4" step=".05" value="'+o.reflectionStrength+'"></label>'+indirectInspector(o)))+'<button class="danger" id="removeOne">Delete</button>':o.type==='target'?'<h4>NPC</h4><div class="line"><button id="cloneOne">Duplicate</button><button id="makePrefab">Save as prefab…</button></div>':actor(o)?'<h4>Spawn point</h4><div class="muted">Position and yaw set the start pose. One local player per scene.</div>':'<h4>Physics</h4>'+check('solid','Collision')+'<div class="line"><button id="cloneOne">Duplicate</button><button class="danger" id="removeOne">Delete</button></div><div class="line"><button id="makePrefab">Save as prefab…</button></div>')+
 (lightingObject(o)||['point','spot','probe','cinecamera','waypoint','empty','cube','sphere','cylinder','plane','capsule'].includes(o.type)?'':'<h4>Source</h4><div class="muted">Content / Prefabs / '+esc(o.type)+'.json<br> ID &nbsp; '+esc(o.id)+'</div>');
 if(o.type==='staticmesh')meshInspector(o);
 if(o.type==='target'){$('#makePrefab').onclick=makePrefab;$('#cloneOne').onclick=duplicate}
 if(actor(o)&&mode==='edit')action(el,'Delete spawn',removeObject);
 const asset=materialFor(o);if(asset)materialInspector(o,asset);
 $('#objectName').onchange=e=>mutate(()=>o.name=e.target.value.trim()||o.name);
 if(lightingObject(o)){
  $('#removeOne').onclick=removeObject;
  if(isSun(o))$('#resetShadows').onclick=()=>mutate(()=>Object.assign(o,shadowDefaults,{castShadows:true}));
  if(o.type==='skylight')$('#resetIndirect').onclick=()=>mutate(()=>Object.assign(o,skyDefaults));
  if(o.type==='postprocess'){
   $('#resetBudgets').disabled=o.locked;
   $('#resetBudgets').onclick=()=>mutate(()=>Object.assign(o,budgetDefaults));
   $('#resetQuality').onclick=()=>mutate(()=>Object.assign(o,qualityDefaults));
   $('#resetGrade').disabled=o.locked;
   $('#resetGrade').onclick=()=>mutate(()=>Object.assign(o,gradeDefaults));
   for(const input of el.querySelectorAll('[data-quality]')){
    input.onchange=()=>mutate(()=>o[input.dataset.quality]=input.value)
   }
  }
  for(const [id,key] of o.type==='postprocess'?['exposure','aoStrength','aoRadius','bloomStrength','bloomThreshold','bloomRadius',...Object.keys(qualityFields),...Object.keys(gradeFields),...Object.keys(budgetFields)].map(k=>['#'+k,k]):[['#sunColor','color'],['#sunPower','intensity'],...(isSun(o)?Object.keys(shadowFields).map(k=>['#'+k,k]):['reflectionStrength',...Object.keys(skyFields)].map(k=>['#'+k,k]))]){
   const input=$(id);input.disabled=o.locked;
   let before;
   input.oninput=()=>{
    if(key!=='color'&&!Number.isFinite(input.valueAsNumber))return;
    before??=copy(scene);
    o[key]=key==='color'?input.value:clamp(input.valueAsNumber,+input.min,+input.max);
    if(budgetFields[key]?.[4]>=1)o[key]=Math.round(o[key]);
    revision++
   };
   input.onchange=()=>{if(before){if(o.type!=='postprocess'){invalidateProbes();revision++}commit(before)}properties()}
  }
 }
 if(!actor(o)&&!lightingObject(o))$('#scaleLock').onclick=()=>mutate(()=>o.scaleLocked=!o.scaleLocked);
 queryAll('#properties [data-flag]').forEach(input=>input.onchange=()=>mutate(()=>o[input.dataset.flag]=input.checked));
 queryAll('[data-axis]').forEach(input=>{
 const k=input.dataset.axis.slice(0,-1),i=+input.dataset.axis.at(-1);let initial,initialScale;
 if(k==='scale'){
  const min=o.scaleLocked?o.scale[i]*objectScale.ratio(0,o.scale):objectScale.min;
  const max=o.scaleLocked?o.scale[i]*objectScale.ratio(Infinity,o.scale):objectScale.max;
  Object.assign(input,{min,max,step:o.scaleLocked?'any':objectScale.min,value:+o.scale[i].toFixed(7)});
  input.dataset.dragStep=o.scale[i]<.1?.008:.1
 }
 input.oninput=()=>{
 if(!Number.isFinite(input.valueAsNumber))return;
 if(!initial){initial=copy(scene);initialScale=[...o.scale]}
 if(k==='scale'&&o.scaleLocked){
 setUniformScale(o,initialScale,input.valueAsNumber/initialScale[i]);
 for(let axis=0;axis<3;axis++)if(axis!==i)$('[data-axis="scale'+axis+'"]').value=o.scale[axis]
 }else fieldSet(o,k,i,input.valueAsNumber);
 rebuild()
 };
 input.onchange=()=>{if(!initial||!commit(initial))properties()}
 });
 if(!globalSetting(o)){
 $('#groundOne').onclick=()=>groundObject();
 $('#resetOne').onclick=()=>mutate(()=>{o.rot=[0,0,0];o.scale=[1,1,1];if(actor(o))putActor(o)});
 }
 if(!actor(o)&&!lightingObject(o)){$('#makePrefab').onclick=makePrefab;$('#cloneOne').onclick=duplicate;$('#removeOne').onclick=removeObject}
 if(o.components.dataAsset){
  $('#typeLabel').textContent='Data Asset';
  for(const row of el.querySelectorAll('h4,.propTitle,.triple,#groundOne,#resetOne'))row.remove();
  el.querySelector('[data-flag="solid"]')?.closest('label')?.remove();
  $('#makePrefab').textContent='Save as data asset...';
  dataDesigner.inspect(o,el);prefabInspector(o,el);
  if(o.locked)el.querySelectorAll('button').forEach(b=>b.disabled=true);
  return
 }
 if(o.components.screenUI){
  const transform=el.querySelector('h4');
  if(transform)transform.textContent='World transform';
  for(const row of el.querySelectorAll('.propTitle,.triple,#groundOne,#resetOne'))row.hidden=true;
  if(transform)transform.hidden=true
 }
 componentInspector(o,el);
 window.propertyAnimationInspector?.(o,el);
 prefabInspector(o,el);
 queryAll('#properties button:not(#openMaterial)').forEach(b=>{if(o.locked)b.disabled=true})
}
function groundObject(){
 const group=transformSelection(selectedObjects(),selected());
 if(group)mutate(group.ground)
}
function copyProps(objects,offset){
 objects=objects.filter(o=>!lightingObject(o)&&!worldObject(o));
 const primary=objects;objects=family(objects);
 if(!objects.length)return [];
 if(scene.objects.filter(o=>!lightingObject(o)).length+objects.length>1990){toast('Scene limit reached');return []}
 const copies=objects.map(o=>({...copy(o),id:crypto.randomUUID(),name:o.name.slice(0,65)+' copy',pos:add(o.pos,offset).map(n=>+n.toFixed(3))}));
 for(const [i,item] of copies.entries())if(item.components.screenUI&&primary.includes(objects[i])){
  const d=item.components.screenUI;d.x=clamp(d.x+18,-4096,4096);d.y=clamp(d.y+18,-4096,4096)
 }
 const linkedMembers=new Set(family(objects.filter(v=>v.prefab),objects));
 for(const [i,v] of copies.entries())if(v.prefabPart&&!linkedMembers.has(objects[i]))delete v.prefabPart;
 remapParents(objects,copies);scene.objects.push(...copies);selection=copies.slice(0,primary.length).map(o=>o.id);
 if(retainedGroup)retainedGroup=[...new Set([...retainedGroup,...selection])];
 return copies.slice(0,primary.length)
}
function duplicate(){mutate(()=>copyProps(selectedObjects().filter(canDuplicate),[1,0,1]))}
function removeObject(){
 const items=selectedObjects(),targets=deletionTargets(items);
 if(targets.length<items.length)toast('Protected object or descendant · skipped '+items.filter(item=>!targets.includes(item)).map(item=>item.name).join(', '));
 if(!targets.length)return;
 const removing=new Set(family(targets));
 mutate(()=>{
  if([...removing].some(o=>o.type==='landscape')){delete scene.terrain;delete scene.paint;delete scene.snowDepth}
  scene.objects=scene.objects.filter(o=>!removing.has(o));
  if(retainedGroup){
   const survivors=retainedGroup.filter(id=>byObject(id));
   selection=survivors.slice(-1);
   retainedGroup=survivors.length>1?survivors:null
  }
 })
}
function addObject(type,pt,source=null){
 if(type==='spline')return createCurve(pt);
 if(worldTypes.includes(type))return createWorldItem(type);
 if(lightingTypes.includes(type)){
  const existing=spawn(type);
  if(existing){selectObject(existing.id);focusObject(existing);return}
  return mutate(()=>{
   const item=lightDefaults(type);
   if(isSun(item)&&pt)item.pos=[pt[0],pt[1]+2,pt[2]];
   scene.objects.push(item);selection=[item.id]
  })
 }
 if(!source&&pt&&['point','spot','probe','cinecamera'].includes(type))pt=add(pt,[0,2,0]);
 if(type==='player'&&spawn(type)){let o=spawn(type);selectObject(o.id);focusObject(o);return}
 if(!pt)return toast('Aim at the ground within the playable area');
 if(scene.objects.filter(o=>!lightingObject(o)).length>=1990)return toast('Scene limit reached');
 mutate(()=>{
 const id=crypto.randomUUID(),name=source?(source.type?(source.name+' copy').slice(0,70):source.name):catalog[type][0]+' '+(1+scene.objects.filter(o=>o.type===type).length);
 scene.objects.push({...copy(source||{rot:[0,0,0],scale:[1,1,1],solid:true,visible:true,locked:false}),id,type,name,pos:pt.map(v=>+v.toFixed(3))});selection=[id];const added=scene.objects.at(-1);if(actor(added)&&!source)installCharacter(added,false,true);else installComponents(added);if(type==='spot'&&!source)added.rot[0]=65;if(type==='hall')addTorches(scene,added);if(actor(added))putActor(added);
 if(type==='target'&&!source){
  let serial=1;
  while(scene.objects.some(v=>v!==added&&v.name==='NPC '+serial))serial++;
  added.name='NPC '+serial
 }
 })
}
const thumbnails=new Map();
function preview(c,type){
 c.width=182;c.height=118;const ctx=c.getContext('2d');
 if(staticMeshes.has(type))return previewStatic(c,type);
 const meshName=type.startsWith('material:')?type.slice(9):type;
 if(meshFilename(meshName)&&!staticMeshes.has(meshName)){
  ctx.textAlign='center';ctx.fillStyle='#8edbc9';ctx.font='38px Segoe UI Symbol';ctx.fillText(type===meshName?'◇':'◩',91,60);
  ctx.font='18px Segoe UI';ctx.fillText(meshResidency.status(meshName),91,94);return
 }
 if(type.startsWith('material:'))return paintMaterialThumb(c,materialAssets.get(type.slice(9)));
 if(thumbnails.has(type)){ctx.drawImage(thumbnails.get(type),0,0);return}
 if(!Object.hasOwn(catalog,type)||worldTypes.includes(type)||['spline','empty','waypoint','point','spot','probe','cinecamera','player','target'].includes(type)){
 ctx.font='42px Segoe UI Symbol';ctx.textAlign='center';ctx.fillStyle='#8edbc9';ctx.fillText(({spline:'∿',point:'\u2600',spot:'\u25e2',landscape:'\u26f0',navigation:'\u2316',waypoint:'\u2691',sun:'\u2600',map:'▧',player:'♙',target:'♟',preset:'☷'})[type]||'◇',91,76);return
 }
 const m=meshFor(type),[w,h,d]=catalog[type][2],s=Math.min(113/(w+.62*d),88/(h+w*.28+d*.32)),faces=[];
 for(let j=0;j<m.length;j+=18){
 let path=[],depth=0;
 for(let k=j;k<j+18;k+=6){
 const [x,y,z]=m.slice(k,k+3);
 path.push([91+(x*.89-z*.47)*s,62+(.22*x+.31*z-(y-h*.5)*.9)*s]);depth+=z+.53*x+.49*y
 }
 faces.push({path,depth,color:'rgb('+m.slice(j+3,j+6).map(n=>Math.min(255,n*309)).join(',')+')'})
 }
 for(let {path,depth,color} of faces.sort((a,b)=>a.depth-b.depth)){
 ctx.fillStyle=ctx.strokeStyle=color;ctx.lineWidth=.6;ctx.beginPath();path.forEach(([x,y])=>ctx.lineTo(x,y));ctx.closePath();ctx.fill();ctx.stroke()
 }
 thumbnails.set(type,c)
}
// Build searchable, draggable buttons immediately. Only paint previews
// near the visible part of Content, including after a dock is reopened.
const tilePainters=new WeakMap();
const tileObserver=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{
 for(const {target,isIntersecting} of entries){
  if(!isIntersecting||!target.isConnected)continue;
  tileObserver.unobserve(target);
  const paint=tilePainters.get(target);
  tilePainters.delete(target);
  paint?.()
 }
},{root:$('#assets'),rootMargin:'100px'}):null;
function library(){
 tileObserver?.disconnect();
 window.editorDocks?.folderChanged(folder);
 $('#crumb').textContent=' / '+folder;const folders=$('#folders'),assets=$('#assets');folders.replaceChildren();assets.replaceChildren();
 for(const cat of ['All assets','Favorites','Recent','UI','Data Assets','World','Lighting','Architecture','Nature','Primitives','Gameplay','Meshes','Materials','Abilities','Prefabs','Maps','Characters','Skeletons','Presets']){
 let b=document.createElement('button');b.innerHTML='<span>'+(cat==='All assets'?'▦':'▰')+'</span>'+cat;
 b.classList.toggle('on',folder===cat);b.onclick=()=>{folder=cat;$('#query').value='';library()};folders.append(b)
 }
 function tile(name,type,cat,fn,dragType){
 const tileKey=JSON.stringify([cat,name]);
 if((folder==='Favorites'?!shelf.favorites.includes(tileKey):folder==='Recent'?!shelf.recent.includes(tileKey):folder!=='All assets'&&folder!==cat)||!name.toLowerCase().includes($('#query').value.toLowerCase()))return;
 const b=document.createElement('button');b.title=name+(dragType?' · Double click or drag into scene':' · Double click to open');
 b.innerHTML='<canvas width="182" height="118"></canvas><strong>'+esc(name)+'</strong>';assets.append(b);
 const paint=()=>{
  preview(b.firstChild,type);
  if(cat==='Data Assets'&&dragType?.startsWith('prefab:'))dataDesigner.thumbnail(b.firstChild,templates.get(name).members[0].components.dataAsset)
 };
 if(tileObserver){tilePainters.set(b,paint);tileObserver.observe(b)}
 else paint();
 bindAssetTile(b,tileKey,fn);
 const mesh=type.startsWith('material:')?type.slice(9):type;
 if(meshFilename(mesh)&&!staticMeshes.has(mesh)){
  b.title+=' · Click to load preview';
  // The catalog rebuild replaces the button. Give double-click placement
  // time to receive its second click before starting a preview-only load.
  let pendingPreview;
  b.onclick=e=>{
   clearTimeout(pendingPreview);
   if(e.detail>1)return;
   pendingPreview=setTimeout(()=>{
    meshResidency.request(mesh);
    if(b.isConnected)paint()
   },400)
  }
 }
 if(dragType){b.draggable=true;b.ondragstart=e=>{noteAsset(tileKey);if(cat==='Data Assets')e.dataTransfer.setData('application/x-ivy-data',dragType);if(dragType.startsWith('ui:')||dragType.startsWith('ui-prefab:'))e.dataTransfer.setData('application/x-ivy-ui',dragType);e.dataTransfer.setData('text/plain',dragType)}}
 }
 for(const type of ['point','spot','probe'])tile(catalog[type][0],type,'Lighting',()=>addObject(type,centerGround()),type);
 if(typeof dataDesigner!=='undefined')dataDesigner.tiles(tile);
 if(typeof canvasDesigner!=='undefined')for(const kind of canvasDesigner.kinds)tile(kind,'preset','UI',()=>canvasDesigner.create(kind),'ui:'+kind);
 tile('Motion Spline','spline','Gameplay',()=>createMotionSpline(centerGround()||[0,0,0]),'motion-spline');
 for(const [id,shape] of Object.entries(game.shapes||{}))tile(shape.title,id,'Primitives',()=>addObject(id,centerGround()),id);
 for(const type of ['skylight','postprocess'])tile(catalog[type][0],'sun','Lighting',()=>addObject(type),type);
 tile('Directional Light','sun','Lighting',()=>addObject('directional',centerGround()),'directional');
 for(const look of Object.keys(lightingLooks))tile(look,'sun','Lighting',()=>applyLighting(look));
 for(let t of [...worldTypes,'spline','empty','cinecamera','waypoint','cube','plane','sphere','capsule','cylinder','hall','crate','barrel','logstack','wall','rock','grass','pebble','block','pillar','beam','player','target']){
 let [name,cat]=catalog[t];tile(name,t,cat,()=>addObject(t,centerGround()),t!=='player'?t:null)
 }
 for(const name of meshResidency.names())tile(name,name,'Meshes',()=>placeMesh(name,centerGround()),'mesh:'+name);
 tile('New material +','new','Materials',createFinish);
 for(const [key,asset] of meshResidency.materials())tile(asset.finish?asset.name:asset.slots[0].title+' / '+asset.name,'material:'+key,'Materials',async()=>{
  const owner=scene;
  const item=asset.deferred?await meshResidency.request(key):asset;
  if(item&&owner===scene&&materialAssets.get(key)===item&&!matDialog.open)openMaterial(item)
 },'finish:'+JSON.stringify([key,0]));
 for(const [name,data] of abilityAssets)tile(name,'preset','Abilities',()=>equipAbility(selected(),data));
 for(const [n,template] of templates){
  if(template.members?.[0]?.components?.dataAsset){
   tile(n,'preset','Data Assets',()=>{
    const existing=scene.objects.find(o=>o.components.dataAsset&&o.prefabLink?.id===template.assetId);
    if(existing){dataDesigner.show(existing);selectObject(existing.id);outliner()}
    else instantiate(template,[0,0,0])
   },'prefab:'+n);
   continue
  }
  const ui=template.members?.[0]?.components?.screenUI;
  tile(n,template.members?.[0]?.mesh||template.type,'Prefabs',()=>placePrefab(n,ui?[0,0,0]:centerGround()),(ui?'ui-prefab:':'prefab:')+n)
 }
 for(let [n,map] of mapCache)if(!mapFiles.has(n))tile(n,'map','Maps',()=>openScene(copy(map)));
 tile('Frostvale · starter','map','Maps',()=>openScene(copy(frostvale)));
 for(let [n,h] of mapFiles)tile(n,'map','Maps',()=>loadSceneFile(h));
 for(const name of [...Object.keys(humanoidMeshes),'Viking'])tile(humanoidMeshes[name]?.label||name,'player','Characters',()=>chooseCharacterMesh(name));
 for(const definition of skeletonAssets.values())tile(definition.name,'player','Skeletons',()=>showSkeletonDefinition(definition));
 for(let [name,handle] of characterFiles)if(![game.character+'.glb',...Object.keys(humanoidMeshes).map(k=>k+'.glb')].includes(name))tile(name,'player','Characters',async()=>{try{await loadCharacter(await handle.getFile())}catch(e){toast(e.message)}});
 for(let option of $('#presets').options)tile(option.text,'preset','Presets',()=>{$('#presets').value=option.value;$('#load').click();toast('Loaded tuning · '+option.text)});
 syncFoliagePanel();
 if(!assets.children.length)assets.textContent='No matching assets'
}
function storeAssets(){
 try{localStorage.setItem(localAssets,JSON.stringify({abilities:[...abilityAssets],templates:[...templates],maps:[...mapCache]}))}
 catch{toast('Browser storage full · use a project folder')}
}
function placePrefab(name,pt){
 const object=templates.get(name);if(!object)return;
 if(object.members)return instantiate(object,pt);
 addObject(object.type,pt,{...object,name,visible:true,locked:false})
}
async function makePrefab(){
 if(mode!=='edit')return toast('Stop simulation first');
 const o=copy(selected()),name=prompt('Name the prefab',o.name);
 if(name===null)return;
 if(!safeName(name))return toast('Use letters, numbers, spaces, _ and -');
 if(templates.has(name)&&!confirm('Replace '+name+' and update linked instances while retaining their local overrides?'))return;
 return saveAssembly(selected(),name,false)
}
installStarterPrefabs();
for(const template of window.ivyPrefabs||[])registerTemplate(template);
try{
 const saved=JSON.parse(localStorage.getItem(localAssets));
 if(saved){
 for(const [,data] of saved.abilities||[]){try{readAbilityAsset(data)}catch{}}
 for(const [,o] of saved.templates||[]){try{registerTemplate(o)}catch{}}
 for(let [n,map] of saved.maps)mapCache.set(n,validate(map))
 }
}catch{}
function openScene(s){
 retainedGroup=null;
 try{
 validate(s);resolveLibrary(s);if(mode!=='edit')return toast('Stop simulation before switching maps');
 clearIsolation();const old=copy(scene);if(changed)backupMap(old,'Before opening another map');scene=s;selection=spawn('player')?[spawn('player').id]:[];rebuild();reset();commit(old);refresh();toast('Opened '+s.name+' · Ctrl Z restores your previous layout')
 }catch(e){toast(e.message)}
}
async function loadSceneFile(handle){
 try{
 const f=handle.getFile?await handle.getFile():handle;
 if(f.size>8*1024*1024)throw Error('Scene too large');
 openScene(JSON.parse(await f.text()))
 }catch(e){toast('Open failed · '+e.message)}
}
async function scanContent(){
 const maps=await projectDir.getDirectoryHandle('Maps'),chars=await projectDir.getDirectoryHandle('Characters');
 const abilityFolder=await projectDir.getDirectoryHandle('Abilities',{create:true});
 for await(const [file,h] of abilityFolder.entries()){
  if(h.kind!=='file'||!file.endsWith('.ability.json'))continue;
  try{
   const f=await h.getFile();
   if(f.size<=1048576)readAbilityAsset(JSON.parse(await f.text()))
  }catch{toast('Could not load '+file)}
 }
 const folderHandle=await projectDir.getDirectoryHandle('Prefabs',{create:true});
 for await(const [name,h] of folderHandle.entries()){
 if(h.kind!=='file'||!name.endsWith('.prefab.json'))continue;
 try{
 const f=await h.getFile();if(f.size>8*1024*1024)continue;
 registerTemplate(JSON.parse(await f.text()))
 }catch{}
 }
 
 const tuning=await projectDir.getDirectoryHandle('Presets',{create:true});
 for await(const [n,h] of tuning.entries()){
  if(h.kind!=='file'||!n.endsWith('.tuning.json'))continue;
  try{
   const f=await h.getFile();if(f.size>65536)continue;
   const {version,values}=JSON.parse(await f.text());
   const label=n.slice(0,-12);
   if(version!==1||!safeName(label))continue;
   const settings={};
   for(let k in base){
    if(!Number.isFinite(values[k]))throw Error();
    let el=controls[k][0];settings[k]=clamp(values[k],+el.min,+el.max)
   }
   bank.set(label,settings)
  }catch{}
 }
 list();mapFiles.clear();characterFiles.clear();
 for await(const [name,h] of maps.entries())if(h.kind==='file'&&name.endsWith('.scene.json'))mapFiles.set(name.slice(0,-11),h);
 for await(const [name,h] of chars.entries())if(h.kind==='file'&&name.endsWith('.glb'))characterFiles.set(name,h);
 refreshLinkedScene();library();properties()
}
async function connect(){
 try{
 if(!window.showDirectoryPicker)return toast('Use Chrome or Edge to link folders. Export works offline.');
 const root=await showDirectoryPicker({mode:'readwrite'});
 if(projectId&&!window.ivyGame){
  const current=await projectStore('get',projectId);
  if(!current||!await current.root.isSameEntry(root))return toast('Use Project launcher to switch projects')
 }
 const content=root.name==='Content'?root:await root.getDirectoryHandle('Content');
 await content.getDirectoryHandle('Maps');await content.getDirectoryHandle('Characters');
 projectDir=content;await scanContent();folder='Maps';library();
 $('#saveState').textContent='Linked · '+root.name;toast('Content linked. Double-click a map to open it.');await sceneMeshesReady;await readFinishes(content);await loadMeshFolder(content);await loadProjectMaterials(content)
 }catch(e){if(e.name!=='AbortError')toast('Choose the extracted project folder containing Content/Maps and Content/Characters')}
}
async function writeContent(dir,file,data){
 const d=await projectDir.getDirectoryHandle(dir),h=await d.getFileHandle(file,{create:true}),stream=await h.createWritable();
 await stream.write(data);await stream.close();await scanContent()
}
async function saveScene(download=false){
 if(mode!=='edit')return toast('Stop simulation or keep changes first');
 document.activeElement.blur();
 try{
 const snapshot=copy(validate(scene)),name=snapshot.name+'.scene.json',data=JSON.stringify(snapshot,null,2);
 if(new Blob([data]).size>8*1024*1024)throw Error('Scene exceeds the 8 MB loader limit. Reduce the scene before saving.');
 if(projectDir&&!download){
 if([...mapFiles.keys()].some(n=>n.toLowerCase()===snapshot.name.toLowerCase())&&!confirm('Replace Content/Maps/'+name+' with the current layout?'))return;
 const existing=mapFiles.get(snapshot.name);
 if(existing)try{
  const old=validate(JSON.parse(await (await existing.getFile()).text()));if(!await backupMap(old,'Before overwriting file'))throw Error('Backup failed')
 }catch{if(!confirm('The existing file could not be backed up. Replace it anyway?'))return}
 await writeContent('Maps',name,data);
 if(equalSetting(snapshot,scene))persistDraft('Saved · Content/Maps/'+name,false);
 else toast('Saved earlier revision · newer edits still pending')
 }else{
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type:'application/json'}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);toast('Export requested · '+name)
 }
 mapCache.set(snapshot.name,snapshot);storeAssets();library();
 if(download||!projectDir)persistDraft('Export requested · local draft',!!projectDir&&changed);
 backupMap(snapshot,'Save');requestPreview()
 }catch(e){toast('Save failed · '+e.message)}
}
async function loadCharacter(file){
 if(file.size>24*1024*1024)throw Error('GLB exceeds 24 MB');
 const model=parseRig(await file.arrayBuffer());rig=importedRig=model;revision++;modelMenu(file.name);toast('Player model loaded · '+file.name)
}
$('#assetInput').onchange=async e=>{
 const f=e.target.files[0];if(!f)return;
 try{
 await loadCharacter(f);
 if(projectDir&&/^[\w .-]+\.glb$/i.test(f.name)&&![...characterFiles.keys()].some(n=>n.toLowerCase()===f.name.toLowerCase())&&confirm('Copy '+f.name+' into Content/Characters?'))await writeContent('Characters',f.name,f);
 folder='Characters';library()
 }catch(err){toast(err.message)}finally{e.target.value=''}
};
$('#addModel').onclick=()=>$('#assetInput').click();
$('#saveScene').onclick=()=>saveScene();$('#saveCopy').onclick=()=>saveScene(true);$('#connect').onclick=connect;
$('#renameMap').onclick=()=>{const n=prompt('New scene name',scene.name+' Copy');if(n===null)return;if(!safeName(n))return toast('Use letters, numbers, spaces, _ and -');mutate(()=>scene.name=n);saveScene()};
$('#files').onclick=()=>$('#menu').hidden=!$('#menu').hidden;
$('#newWorld').onclick=newMap;$('#createLand').onclick=()=>createWorldItem('landscape');
$('#factory').onclick=()=>openScene(copy(frostvale));
$('#openMap').onclick=()=>$('#mapInput').click();
$('#mapInput').onchange=e=>{if(e.target.files.length)loadSceneFile(e.target.files[0]);e.target.value=''};
document.addEventListener('click',e=>{if(e.target!==$('#files'))$('#menu').hidden=true;if(e.target!==$('#overlay'))$('#context').hidden=true});
$('#find').oninput=outliner;$('#query').oninput=library;
window.editorDocks=installEditorDocks();
$('#backEdit').onclick=()=>undoScene();$('#nextEdit').onclick=()=>undoScene(true);
$('#editHelp').onclick=()=>$('#help').showModal();$('#closeHelp').onclick=()=>$('#help').close();
$('#save').addEventListener('click',async()=>{
 library();const label=$('#name').value.trim();
 if(!projectDir||!label)return;
 if(!safeName(label))return toast('Browser only · use letters, numbers, spaces, _ or - for disk');
 try{
 const dir=await projectDir.getDirectoryHandle('Presets'),name=label+'.tuning.json';
 for await(const [n] of dir.entries())if(n.toLowerCase()===name.toLowerCase()&&!confirm('Replace Content/Presets/'+n+'?'))return;
 await writeContent('Presets',name,JSON.stringify({version:1,values:p},null,2));toast('Preset saved to Content / Presets')
 }catch(e){toast('Browser tuning only · '+e.message)}
});
$('#playMode').onclick=()=>switchMode('play');$('#simMode').onclick=$('#eject').onclick=()=>switchMode('sim');
$('#stopMode').onclick=$('#stopPlay').onclick=()=>switchMode('edit');
$('#keep').onclick=()=>switchMode('edit',true);$('#simPause').onclick=()=>pause(!paused);
{
 const refreshed=startupProfile.span('Scene links and editor panels');
 refreshLinkedScene();document.body.classList.toggle('playing',!isEditor());refresh();refreshed();
 const contentReady=startupProfile.span('Content browser and layout');
 library();resize();contentReady()
}


$('#saveState').textContent='Local draft   ·   Project → Link folder';
