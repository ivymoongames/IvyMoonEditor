'use strict';
const canvasDesigner=(()=>{
 let size='Viewport',observer=null,previews=[],bindings=[];
 // Selection belongs to the editor, never to serialized scenes or prefabs.
 const focusBySnapshot=new WeakMap();
 let focusId=null,emptyWorkspace=null;
 function rememberFocus(snapshot){
  if(mode==='edit'&&focusId)focusBySnapshot.set(snapshot,focusId)
 }
 function restoreFocus(previous){
  if(mode!=='edit'||previous.name!==scene.name||(!focusId&&emptyWorkspace!==previous))return;
  rememberFocus(previous);
  const saved=focusBySnapshot.get(scene);
  const widget=id=>id&&scene.objects.find(o=>o.id===id&&o.components.screenUI);
  // Keep a surviving selection unless the history step restores its widget.
  if(widget(focusId)&&(!saved||previous.objects.some(o=>o.id===saved)))return;
  const prior=previous.objects.find(o=>o.id===focusId);
  const next=widget(saved)||widget(prior?.parent)||
   scene.objects.find(o=>o.components.screenUI?.kind==='Canvas')||
   scene.objects.find(o=>o.components.screenUI);
  selection=next?[next.id]:[];
  emptyWorkspace=next?null:scene;
  if(next)revealBranch(next)
 }
 function exit(){emptyWorkspace=null;selectObject(null)}
 const kinds=['Canvas','Panel','Text','Button','Playback','Screen'];
 function drop(e,parent=null){
  const type=e.dataTransfer.getData('text/plain');
  const prefab=type.startsWith('ui-prefab:')?templates.get(type.slice(10)):null;
  const kind=prefab?.members?.[0]?.components?.screenUI?.kind??(type.startsWith('ui:')?type.slice(3):null);
  if(!kinds.includes(kind))return false;
  e.preventDefault();e.stopPropagation();
  const root=$('#view .uiDesign');
  const target=parent||byObject(e.target.closest('[data-ui-id]')?.dataset.uiId);
  const host=target?.components.screenUI?target:null;
  const box=host&&['Panel','Canvas','Screen'].includes(host.components.screenUI.kind)?host:
   host?byObject(host.parent):root&&ivyUI.screenOf(selected());
  const container=['Screen','Canvas'].includes(kind)?null:box;
  const bounds=ivyUI.entries.get(container?.id)?.el||root||$('#view');
  const rect=bounds.getBoundingClientRect();
  const offset=parent?null:{
   x:clamp(Math.round(((e.clientX-rect.left)/rect.width-.5)*bounds.offsetWidth),-4096,4096),
   y:clamp(Math.round(((e.clientY-rect.top)/rect.height-.5)*bounds.offsetHeight),-4096,4096)
  };
  if(prefab){
   if(container?.locked)return toast('Unlock the parent before adding a widget');
   instantiate(prefab,[0,0,0],{parent:container,offset})
  }else create(kind,container,offset);
  return true
 }
 function create(kind,parent=selected(),offset=null){
  if(mode!=='edit'||scene.objects.length>=1990)return toast('Stop simulation or check the scene object limit');
  const obj=entity('empty');
  obj.name=kind==='Playback'?'Playback controls':kind;
  obj.components.screenUI=component('screenUI',{kind,text:kind,
   ...(kind==='Panel'?{width:340,height:210}:kind==='Playback'?{width:300,height:54}:{}),
   ...(kind==='Screen'?{width:540,height:540,fontSize:36,tint:'#18142a',color:'#8be7cd'}:{}),
   ...(kind==='Button'?{binding:'clicked'}:{})});
  if(offset&&kind!=='Canvas')Object.assign(obj.components.screenUI,offset);
  if(kind!=='Canvas'&&kind!=='Screen'){
   const container=parent?.components.screenUI;
   const host=container?(['Canvas','Panel','Screen'].includes(container.kind)?parent:byObject(parent.parent)):scene.objects.find(o=>o.components.screenUI?.kind==='Canvas');
   if(host?.locked)return toast('Unlock the parent before adding a widget');
   if(host)obj.parent=host.id
  }
  $('#find').value='';window.editorDocks?.open('left');revealBranch(obj);
  mutate(()=>{scene.objects.push(obj);selection=[obj.id]});
  $('#hierarchy [data-object=\"'+obj.id+'\"]')?.scrollIntoView({block:'nearest'})
 }
 function toolbar(edit){
  const toggle=$('#uiWorkspace'),tools=$('#uiTools');
  if(!toggle)return;
  toggle.hidden=mode!=='edit';
  toggle.textContent=edit?'Scene':'UI';
  toggle.title=edit?'Return to 3D scene':'Open the UI canvas';
  toggle.onclick=()=>{
   if(edit)return exit();
   const canvas=scene.objects.find(o=>o.components.screenUI?.kind==='Canvas')||scene.objects.find(o=>o.components.screenUI?.kind==='Screen')||scene.objects.find(o=>o.components.screenUI);
   if(canvas){
    $('#find').value='';window.editorDocks?.open('left');selectObject(canvas.id);
    revealBranch(canvas);foldedRows().delete('node:'+canvas.id);outliner();$('#hierarchy').scrollTop=0
   }
   else if(missingProjectUI(scene,true).length){
    tools.querySelector('button')?.focus();
    toast('Use the highlighted button to bring back project layouts, or add a Canvas from Content > UI.')
   }
   else{
    window.editorDocks?.open('library');folder='UI';$('#query').value='';library();
    toast('Drag a Canvas or Screen from Content > UI to begin.')
   }
  };
  tools.replaceChildren();
  if(mode==='edit'&&missingProjectUI(scene,true).length){
   const same=scene.name===projectUI.name;
   const restore=action(tools,same?'Restore missing UI':'Import project UI',restoreProjectUI);
   restore.title='Add missing UI from '+projectUI.name+' without replacing existing objects. Includes previously deleted widgets.'
  }
  if(!edit)return;
  const screens=scene.objects.filter(o=>['Canvas','Screen'].includes(o.components.screenUI?.kind));
  if(screens.length){
   const jump=control(tools,'select','');jump.setAttribute('aria-label','Choose canvas or screen');
   jump.add(new Option('UI layouts',''));
   for(const item of screens)jump.add(new Option(item.name,item.id));
   let focus=selected();
   while(focus&&!screens.includes(focus))focus=byObject(focus.parent);
   jump.value=focus?.id||'';
   jump.onchange=()=>{
    if(!jump.value)return;
    $('#find').value='';window.editorDocks?.open('left');selectObject(jump.value);
    $('#hierarchy [data-object="'+CSS.escape(jump.value)+'"]')?.scrollIntoView({block:'nearest'})
   }
  }
  const picker=control(tools,'select','');picker.setAttribute('aria-label','Preview size');
  for(const label of ['Viewport','Desktop','Phone'])picker.add(new Option(label,label));
  picker.value=size;picker.onchange=()=>{size=picker.value;properties()};
  const addMenu=control(tools,'select','');addMenu.setAttribute('aria-label','Add UI widget');
  addMenu.add(new Option('+ Widget',''));
  for(const kind of kinds)addMenu.add(new Option(kind,kind));
  addMenu.onchange=()=>{if(addMenu.value)create(addMenu.value)}
 }
 function refresh(o){
  observer?.disconnect();observer=null;
  for(const preview of previews)preview.remove();
  previews=[];bindings=[];
  if(o||mode!=='edit'||emptyWorkspace!==scene)emptyWorkspace=null;
  focusId=mode==='edit'&&o?.components.screenUI?o.id:null;
  const edit=!!focusId||emptyWorkspace===scene;
  toolbar(edit);
  document.body.classList.toggle('uiDesignMode',edit);
  const root=ivyUI.render(edit);
  if(!edit||!root)return;
  function fit(){
   const parent=root.parentElement;
   const [w,h]=size==='Phone'?[390,844]:size==='Desktop'?[1440,900]:[parent.clientWidth,parent.clientHeight];
   const scale=Math.min(1,parent.clientWidth/Math.max(1,w),parent.clientHeight/Math.max(1,h));
   root.style.width=w+'px';root.style.height=h+'px';
   root.style.transform='translate(-50%,-50%) scale('+scale+')'
  }
  fit();observer=new ResizeObserver(fit);observer.observe(root.parentElement);
  for(const {el,d,o:item} of ivyUI.entries.values()){
   if(d.kind==='Screen'){
    const sample=game.previewScreen?.(item.id)??{};
    bindings=(sample.actions??[]).map(([key])=>key);
    previews.push({remove:gameScreen({title:item.name,...sample,screen:item.id,preview:true})});
    el.querySelector('.uiSelected')?.scrollIntoView({block:'nearest'})
   }
   if(d.kind==='Playback'){
    const clock=createSequence([1,1]);clock.seekBeat(1,0);
    previews.push(playbackControls(clock,1,{compact:true,onExit(){},host:el,preview:true}))
   }
   const active=item===o;
   if(selection.includes(item.id)||retainedGroup?.includes(item.id))el.classList.add('uiSelected');
   if(d.kind==='Canvas')continue;
   if(!item.locked&&active){
    const handle=control(el,'i','');handle.className='uiSizeHandle';handle.title='Resize';
    const pivot=control(el,'i','');pivot.className='uiPivot';
    pivot.style.left=d.pivotX+'%';pivot.style.top=d.pivotY+'%'
   }
   el.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0)return;
    e.preventDefault();e.stopPropagation();
    const button=e.target.closest('button[data-ui-id]');
    if(e.ctrlKey||e.metaKey||e.shiftKey){
     selectObjects([button?.dataset.uiId||item.id],e.ctrlKey||e.metaKey?'toggle':'add');return
    }
    if(button){selectObject(button.dataset.uiId);return}
    if(!selection.includes(item.id)){selectObject(item.id);ivyUI.entries.get(item.id)?.el.onpointerdown?.(e);return}
    if(item.locked)return;
    const resize=e.target.classList.contains('uiSizeHandle');
    const rect=el.getBoundingClientRect(),parent=el.parentElement.getBoundingClientRect();
    const scale=root.getBoundingClientRect().width/root.offsetWidth;
    const next={...d};
    const peers=selectionRoots(selectedObjects().filter(q=>!q.locked&&q.components.screenUI&&q.components.screenUI.kind!=='Canvas'&&ivyUI.entries.has(q.id)))
     .map(q=>ivyUI.entries.get(q.id)).map(entry=>({...entry,next:{...entry.d}}));
    el.setPointerCapture(e.pointerId);
    el.onpointermove=move=>{
     if(move.pointerId!==e.pointerId)return;
     let dx=move.clientX-e.clientX,dy=move.clientY-e.clientY;
     if(resize){
      next.width=clamp(Math.round(d.width+dx/scale),24,4096);
      next.height=clamp(Math.round(d.height+dy/scale),20,2160);
     }else if(!move.altKey){
      const snapX=parent.left+parent.width/2-rect.left-rect.width/2;
      const snapY=parent.top+parent.height/2-rect.top-rect.height/2;
      if(Math.abs(dx-snapX)<5)dx=snapX;
      if(Math.abs(dy-snapY)<5)dy=snapY
     }
     for(const peer of peers){
      const src=peer.d,out=peer.next;
      if(resize){
       out.width=clamp(src.width+next.width-d.width,24,4096);
       out.height=clamp(src.height+next.height-d.height,20,2160)
      }
      out.x=clamp(Math.round(src.x+(resize?(out.width-src.width)*src.pivotX/100:dx/scale)),-4096,4096);
      out.y=clamp(Math.round(src.y+(resize?(out.height-src.height)*src.pivotY/100:dy/scale)),-4096,4096);
      ivyUI.layout(peer.el,out)
     }
    };
    el.onpointerup=el.onlostpointercapture=el.onpointercancel=end=>{
     if(end.pointerId!==e.pointerId)return;
     el.onpointermove=el.onpointerup=el.onlostpointercapture=el.onpointercancel=null;
     if(end.type==='pointerup'&&el.isConnected&&selection.includes(item.id)&&!item.locked)mutate(()=>{
      for(const peer of peers)Object.assign(peer.d,peer.next)
     });
     else for(const peer of peers)ivyUI.layout(peer.el,peer.d)
    }
   }
  }
 }
 function inspector(o,el){
  const d=o.components.screenUI;
  if(mode!=='edit')return;
  if(d.kind==='Canvas')control(el,'small','Full viewport canvas. Add children with + Widget or drag UI objects under this canvas in the Outliner.');
  if(d.kind==='Button'&&d.click==='Screen action'){
   const owner=byObject(o.parent);
   const message=owner?.components.screenUI?.kind!=='Screen'?'Move this button directly under a Screen to use it.':
    bindings.length&&!bindings.includes(d.binding)?'Action unavailable in this preview. Check the binding or project mode.':
    'Binding selects the project action. Text changes its label. Draw order controls its position.';
   control(el,'small',message);
   return
  }
  if(d.kind==='Screen')control(el,'small','Screen ID '+o.id+'. Keep {title}, {eyebrow} and {description} to show live values. Text color sets the accent. Use Show and Hide buttons for a simple dialog.');
  const line=control(el,'div','');line.className='uiAnchors';
  if(d.kind!=='Canvas'){
   control(el,'small','Anchor presets set pivot and clear offsets. Drag to move, use the corner to resize. Alt disables snapping.');
   ivyUI.anchors.forEach((a,i)=>{
    const btn=action(line,['↖','↑','↗','←','•','→','↙','↓','↘'][i],()=>mutate(()=>Object.assign(d,{
     anchor:a,pivotX:i%3*50,pivotY:Math.floor(i/3)*50,x:0,y:0
    })));
    btn.title=a;btn.disabled=o.locked;btn.setAttribute('aria-pressed',String(d.anchor===a))
   })
  }
  if(d.kind==='Button')control(el,'small','Choose a visibility action and target, or send a named event to ivyUI.on.');
  if(d.kind==='Text')control(el,'small','Use playback.status for action text, or publish a named value with ivyUI.setText.');
 }
 function installDrops(){
  const view=$('#view');
  view.addEventListener('dragover',e=>{
   if(e.dataTransfer.types.includes('application/x-ivy-ui')){e.preventDefault();e.dataTransfer.dropEffect='copy'}
  },true);
  view.addEventListener('drop',e=>drop(e),true)
 }
 window.addEventListener('DOMContentLoaded',installDrops);
 return {refresh,inspector,create,kinds,drop,rememberFocus,restoreFocus,exit,get bindings(){return bindings}}
})();
