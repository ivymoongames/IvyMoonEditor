'use strict';
const shelfKey='ivy.shelf'+storageScope;
const shelf={favorites:[],recent:[]};
try{const v=JSON.parse(localStorage.getItem(shelfKey));for(const k in shelf)if(Array.isArray(v?.[k]))shelf[k]=v[k]}catch{}
function saveShelf(){try{localStorage.setItem(shelfKey,JSON.stringify(shelf))}catch{toast('Asset list is session only')}}
function noteAsset(key){
 shelf.recent=[key,...shelf.recent.filter(v=>v!==key)].slice(0,20);saveShelf()
}
function bindAssetTile(b,key,open){
 const favorite=shelf.favorites.includes(key);
 b.classList.toggle('favorite',favorite);
 if(folder==='Recent')b.style.order=shelf.recent.indexOf(key);
 b.title+=' · Right-click for favorites';
 b.ondblclick=()=>{noteAsset(key);open()};
 b.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();b.ondblclick()}};
 b.oncontextmenu=e=>{
  e.preventDefault();
  showMenu(e,JSON.parse(key)[1],[['Open',b.ondblclick],[favorite?'Remove from favorites':'Add to favorites',()=>{
   shelf.favorites=favorite?shelf.favorites.filter(v=>v!==key):[...shelf.favorites,key];
   saveShelf();library()
  }]])
 }
}
function showMenu(e,name,items){
 const menu=$('#context');menu.replaceChildren();
 control(menu,'small',name);
 for(const [title,fn,key,enabled=true] of items){
  const b=action(menu,title,()=>{menu.hidden=true;fn()});b.disabled=!enabled;
  if(key)control(b,'kbd',key)
 }
 menu.hidden=false;
 menu.style.left=clamp(e.clientX,5,innerWidth-menu.offsetWidth-6)+'px';
 menu.style.top=clamp(e.clientY,5,innerHeight-menu.offsetHeight-6)+'px'
}
function objectCommands(o){
 if(!o)return [];
 const unlocked=!o.locked,prop=unlocked&&!lightingObject(o)&&o.type!=='player';
 return [
  ['Focus selection',()=>focusObject(o),'F',!globalSetting(o)],
  ['Rename',renameInOutliner,'F2',unlocked],
  ['Duplicate',duplicate,'Ctrl D',prop],
  [o.locked?'Unlock':'Lock',()=>mutate(()=>o.locked=!o.locked)],
  ...(o.type==='player'?[]:[[o.visible?'Hide object':'Show object',()=>mutate(()=>o.visible=!o.visible),'',unlocked]]),
  [window.isolatedIds?'Exit isolation':'Isolate selection',toggleIsolation,'Alt I',mode==='edit'],
  ['Move to ground',groundObject,'End',unlocked&&!globalSetting(o)],
  ['Save as prefab…',makePrefab,'',unlocked&&mode==='edit'&&selection.length===1],
  ['Delete',removeObject,'Del',unlocked&&(!actor(o)||mode==='edit')]
 ]
}
function showObjectMenu(e,pt,o,viewport=false){
 const items=objectCommands(o);
 if(viewport&&pt)items.unshift(
  ['▶  Play from here',()=>switchMode('play',false,pt),'',mode==='edit'&&!!spawn('player')],
  ['Move selection here',()=>mutate(()=>{o.pos=[...pt];if(actor(o))putActor(o)}),'',!!o&&!o.locked&&!globalSetting(o)&&selection.length===1],
  ['Add point light',()=>addObject('point',pt)],['Add NPC',()=>addObject('target',pt),'',mode==='edit']);
 items.push(['Find command…',showCommands,'Ctrl K']);
 showMenu(e,o?.name||'Viewport',items)
}
function clearIsolation(){
 if(!window.isolatedIds)return;
 window.isolatedIds=null;$('#endIsolation').hidden=true;rebuild()
}
function toggleIsolation(){
 if(window.isolatedIds)return clearIsolation();
 if(!selected()||mode!=='edit')return toast('Select an object in Edit');
 const ids=new Set(family(selectedObjects()).map(o=>o.id));
 for(let o of selectedObjects())while(o.parent){ids.add(o.parent);o=byObject(o.parent)}
 window.isolatedIds=ids;$('#endIsolation').hidden=false;rebuild()
}
function maximizeView(force){
 const on=document.body.classList.toggle('maxView',force??!document.body.classList.contains('maxView'));
 $('#viewportMax').setAttribute('aria-pressed',String(on));
 $('#viewportMax').title=(on?'Restore panels':'Maximize viewport')+' · Shift Space';revision++
}
function resetLayout(){
 maximizeView(false);clearIsolation();closeTimeline();setTool('move');
 document.body.style.removeProperty('--outliner-width');
 try{localStorage.removeItem(outlinerWidthKey)}catch{}
 $('#find').value=$('#query').value='';folder='All assets';refresh();library()
}
function workspaceCommands(){
 const o=selected(),edit=mode==='edit';
 return [
 ['Play',()=>switchMode('play'),'F5',edit&&!!spawn('player')],
 [edit?'Simulate':'Stop simulation',()=>switchMode(edit?'sim':'edit'),'F6'],
 ['Toggle fullscreen editor',toggleScreen,'Shift F11'],
 ['Maximize or restore viewport',()=>maximizeView(),'Shift Space'],
 ['Edit history',showHistory],['Reset editor layout',resetLayout],['Frame world',frameWorld,'A'],
 ['Open project launcher',()=>$('#projects').click(),'',edit],
 ['Save scene',()=>saveScene(),'Ctrl S',edit],['Recover scene backup',showRecovery,'',edit],
 ['New map',newMap,'',edit],['Create landscape',()=>createWorldItem('landscape'),'',edit],
 ['Sculpt landscape',()=>setTool('landscape')],['Paint foliage',()=>setTool('foliage')],
 ['Show or hide skeleton',()=>{guides.skeleton=!guides.skeleton;revision++;properties()}],
 ['Open animation timeline',()=>openTimeline(o,motionClip(o,'idle')||actorRig(o).clips[0],false),'',edit&&animatedCharacter(o)&&actorRig(o).clips.length>0],
 ['Navigation overlay',()=>{navOverlay=!navOverlay;revision++},'P'],
 ['Start here · First scene',()=>openHelp(true),'F1'],
 ['Keyboard shortcuts',()=>openHelp(false)],
 ...objectCommands(o),
 ...['point','spot','directional','player','target','waypoint','spline','cube','sphere','empty'].map(t=>['Add '+(t==='target'?'NPC':catalog[t][0]),()=>addObject(t,centerGround()),'',edit]),
 ...Object.keys(lightingLooks).map(name=>['Lighting · '+name,()=>applyLighting(name),'',edit]),
 ...[...templates.keys()].map(name=>['Place prefab · '+name,()=>placePrefab(name,centerGround()),'',edit]),
 ...scene.objects.map(v=>['Select · '+v.name,()=>{selectObject(v.id);if(!globalSetting(v))focusObject(v)}])
 ]
}
function showCommands(){
 const dialog=$('#commandPalette'),field=dialog.querySelector('input'),list=dialog.querySelector('div');
 const commands=workspaceCommands();let current=0;
 field.value='';$('#context').hidden=true;held.clear();
 function highlight(){
  const rows=[...list.querySelectorAll('button:enabled')];
  if(!rows.length)return;
  current=(current+rows.length)%rows.length;
  rows.forEach((b,i)=>b.classList.toggle('on',i===current));
  rows[current].scrollIntoView({block:'nearest'});return rows[current]
 }
 function filter(){
  list.replaceChildren();current=0;
  const q=field.value.toLowerCase().trim().split(/\s+/);
  const matches=commands.filter(([name])=>q.every(t=>name.toLowerCase().includes(t)));
  for(const [name,fn,key,enabled=true] of matches.slice(0,60)){
   const b=action(list,name,()=>{dialog.close();fn()});b.disabled=!enabled;
   if(key)control(b,'kbd',key)
  }
  if(!matches.length)control(list,'p','No matches. Try another command or object name.');
  highlight()
 }
 field.oninput=filter;
 field.onkeydown=e=>{
  if(['ArrowUp','ArrowDown','Enter'].includes(e.key)){
   e.preventDefault();if(e.key==='Enter')highlight()?.click();else{current+=e.key==='ArrowDown'?1:-1;highlight()}
  }
 };
 dialog.showModal();filter();field.focus()
}
function workspaceShortcut(e){
 if(e.target.closest?.('dialog')||document.querySelector('dialog[open]')||!isEditor())return false;
 if(e.code==='KeyK'&&(e.ctrlKey||e.metaKey)){if(!e.repeat&&!gesture)showCommands();return true}
 if(e.target.matches?.('input,select,textarea')||gesture)return false;
 if(e.code==='Space'&&e.shiftKey){if(!e.repeat)maximizeView();return true}
 if(e.code==='KeyI'&&e.altKey){if(!e.repeat)toggleIsolation();return true}
 if(e.code==='Escape'){
  if(!$('#context').hidden){$('#context').hidden=true;return true}
  if(window.isolatedIds){clearIsolation();return true}
  if(document.body.classList.contains('maxView')){maximizeView(false);return true}
 }
 return false
}


const editNames=new WeakMap();
function describeEdit(before,after){
 if(before.name!==after.name)return 'Scene · '+after.name;
 const old=new Map(before.objects.map(o=>[o.id,o]));
 if(after.objects.length>before.objects.length)return 'Add '+(after.objects.find(o=>!old.has(o.id))?.name||'objects');
 if(after.objects.length<before.objects.length)return 'Delete '+(before.objects.length-after.objects.length)+' object(s)';
 for(const o of after.objects){
  const v=old.get(o.id);if(!v)return 'Change scene';
  if(equalSetting(v,o))continue;
  const field=['name','pos','rot','scale','locked','visible','parent','components','materials','points','instances'].find(k=>!equalSetting(v[k],o[k]));
  const label=({name:'Rename',pos:'Move',rot:'Rotate',scale:'Scale',locked:'Lock change',visible:'Visibility',parent:'Reparent',components:'Edit components',materials:'Materials',points:'Edit spline',instances:'Paint foliage'})[field]||'Edit';
  return label+' · '+o.name
 }
 return 'Edit landscape'
}
function showHistory(){
 const dialog=$('#restorePanel'),[past,next]=timeline();
 dialog.replaceChildren();action(dialog,'Close',()=>dialog.close()).className='closePanel';
 control(dialog,'h3','Edit history');
 for(const [stack,redo] of [[next,true],[past,false]]){
  for(const [i,state] of [...stack].reverse().entries()){
   action(dialog,(redo?'Redo':'Undo')+' '+(i+1)+' · '+(editNames.get(state)||state.name),()=>{
    dialog.close();for(let j=0;j<=i;j++)undoScene(redo)
   }).className='historyItem'
  }
 }
 if(!past.length&&!next.length)control(dialog,'p','No edits in this session.');
 dialog.showModal()
}
const recoveryKey=mapKey+'.status';
let draftSafe=true,changed=false,saveMessage='Ready',lastBackup=0,lastPreview=0;
let localDB;
function workspaceDB(){
 if(!localDB)localDB=new Promise((resolve,reject)=>{
  const open=indexedDB.open('ivy-workspace',1);
  open.onupgradeneeded=()=>{
   open.result.createObjectStore('backups',{keyPath:'id',autoIncrement:true}).createIndex('project','project');
   open.result.createObjectStore('previews')
  };
  open.onsuccess=()=>resolve(open.result);open.onerror=()=>reject(open.error)
 });
 return localDB
}
async function workspaceData(storeName,write,fn){
 const db=await workspaceDB();
 return new Promise((resolve,reject)=>{
  const tx=db.transaction(storeName,write?'readwrite':'readonly');
  const request=fn(tx.objectStore(storeName));
  tx.oncomplete=()=>resolve(request?.result);tx.onabort=()=>reject(tx.error)
 })
}
function backupMap(map,reason){
 if(qaMode||playOnly)return;
 const entry={project:mapKey,time:Date.now(),reason,map:copy(map)};
 lastBackup=entry.time;
 return workspaceData('backups',true,store=>{
  store.add(entry);
  const keys=store.index('project').getAllKeys(mapKey);
  keys.onsuccess=()=>{for(const id of keys.result.slice(0,-8))store.delete(id)}
 }).then(()=>true).catch(()=>{if(!draftSafe)toast('Recovery unavailable. Export your scene now.');return false})
}
function updateSaveLabel(){
 if(mode!=='edit')return;
 $('#mapLabel').textContent=scene.name+(changed?' •':'');
 $('#saveState').textContent=!draftSafe?'Draft unavailable · use Save':saveMessage;
 $('#saveScene').title=(projectDir?'Save to project':'Export scene JSON')+' · Ctrl S';
 $('#backEdit').title='Undo · Ctrl Z'+(historyStack.length?' · '+(editNames.get(historyStack.at(-1))||'Edit'):'');
 $('#nextEdit').title='Redo · Ctrl Y'+(future.length?' · '+(editNames.get(future.at(-1))||'Edit'):'')
}
function persistDraft(message='Local draft · unsaved',dirty=true){
 if(qaMode||playOnly||mode!=='edit')return;
 changed=dirty;saveMessage=message;
 try{
  localStorage.setItem(mapKey,JSON.stringify(scene));
  localStorage.setItem(recoveryKey,JSON.stringify({dirty,message,time:Date.now()}));draftSafe=true
 }catch{draftSafe=false}
 if(!draftSafe||Date.now()-lastBackup>45000)backupMap(scene,'Autosave');
 if(!draftSafe||Date.now()-lastPreview>45000||!dirty)requestPreview();
 updateSaveLabel()
}
function requestPreview(){
 if(mode!=='edit'||qaMode||playOnly)return;
 window.thumbnailPending=true;revision++
}
function captureScenePreview(){
 window.thumbnailPending=false;lastPreview=Date.now();
 if(!canvas.width||!canvas.height||window.isolatedIds)return;
 try{
  const thumb=document.createElement('canvas');thumb.width=384;thumb.height=216;
  const scale=Math.max(384/canvas.width,216/canvas.height);
  thumb.getContext('2d').drawImage(canvas,(384-canvas.width*scale)/2,(216-canvas.height*scale)/2,canvas.width*scale,canvas.height*scale);
  const data={url:thumb.toDataURL('image/jpeg',.78),scene:scene.name,time:lastPreview};
  workspaceData('previews',true,s=>s.put(data,mapKey)).catch(()=>{})
 }catch{}
}
async function showRecovery(){
 if(mode!=='edit')return;
 const panel=$('#restorePanel');panel.replaceChildren();
 action(panel,'Close',()=>panel.close()).className='closePanel';
 control(panel,'h3','Recover scene');
 control(panel,'p','The last eight local snapshots for this project. Restoring opens a draft and keeps the current layout in Undo.');
 panel.showModal();
 try{
  const list=await workspaceData('backups',false,s=>s.index('project').getAll(mapKey));
  if(!panel.open)return;
  if(!list.length)control(panel,'p','Snapshots appear after your first edit.');
  for(const entry of list.reverse()){
   const b=action(panel,entry.map.name+' · '+entry.reason,()=>{
    panel.close();backupMap(scene,'Before recovery');openScene(copy(entry.map));persistDraft('Recovered draft · unsaved')
   });b.className='historyItem';control(b,'small',new Date(entry.time).toLocaleString())
  }
 }catch{control(panel,'p','Recovery storage is unavailable in this browser.')}
}
function openHelp(intro=true){
 $('#firstSteps').hidden=!intro;$('#allControls').hidden=intro;
 $('#introTab').classList.toggle('on',intro);$('#keysTab').classList.toggle('on',!intro);
 if(!$('#help').open)$('#help').showModal();
 $('#help').scrollTop=0
}
function setupWorkspace(){
 $('#editHelp').onclick=$('#introTab').onclick=()=>openHelp(true);
 $('#keysTab').onclick=()=>openHelp(false);
 $('#showCube').onclick=()=>{
  $('#help').close();maximizeView(false);window.ivyTouch?.panel('library');clearIsolation();folder='All assets';
  if(!spawn('landscape')||!spawn('player')){
   if(!confirm('Open a practice scene with ground and a player? Undo returns to your previous scene.'))return;
   openScene(animationLab());frameLab()
  }
  setTool('move');$('#query').value='Cube';library();toast(document.body.classList.contains('touchUI')?'Tap Cube to place it in the scene.':'Drag the cube from Content onto the ground.')
 };
 window.workspaceReady=true;
 $('#commands').onclick=showCommands;$('#recovery').onclick=showRecovery;
 $('#history').onclick=showHistory;
 $('#endIsolation').onclick=clearIsolation;
 $('#viewportMax').onclick=()=>maximizeView();
 for(const dialog of [$('#commandPalette'),$('#restorePanel')]){
  dialog.addEventListener('keydown',e=>e.stopPropagation());
  dialog.addEventListener('click',e=>{if(e.target===dialog&&e.clientY<dialog.getBoundingClientRect().top)dialog.close()})
 }
 try{
  const saved=JSON.parse(localStorage.getItem(recoveryKey));
  if(localStorage.getItem(mapKey)){
   changed=saved?.dirty??true;
   saveMessage=changed?'Restored local draft · unsaved':'Restored local copy'
  }
 }catch{}
 updateSaveLabel();
 window.addEventListener('beforeunload',e=>{
  if(changed&&!draftSafe){e.preventDefault();e.returnValue=true}
 });
 window.addEventListener('storage',e=>{
  if(e.key===mapKey&&e.newValue){backupMap(mode==='edit'?scene:editSnapshot||scene,'Other tab changed');toast('Scene changed in another tab. Local snapshot requested.')}
 });
 requestPreview()
}
