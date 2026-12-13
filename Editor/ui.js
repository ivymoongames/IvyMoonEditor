'use strict';
const esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const copy=x=>structuredClone(x),queryAll=s=>[...document.querySelectorAll(s)];
const templates=new Map(),mapCache=new Map(),localAssets='ivy.editor.demo.assets.v1'+(qaMode?'.test':'');
let folder='All assets',projectDir=null,mapFiles=new Map(),characterFiles=new Map(),notifyTimer;
const palette=['#ff8986','#95e2a9','#77beff'];
const transformFields=$('#properties');
let transformScrub=null;
function toast(s){$('#toast').hidden=false;$('#toast').textContent=s;clearTimeout(notifyTimer);notifyTimer=setTimeout(()=>$('#toast').hidden=true,3000)}
function selectObject(id,toggle=false){
 if(!toggle&&selection.length===1&&selection[0]===id)return;
 if(!toggle)selection=id?[id]:[];
 else if(id)selection=selection.includes(id)?selection.filter(item=>item!==id):[...selection,id];
 outliner();properties()
}
function outliner(){
 const el=$('#hierarchy');el.replaceChildren();
 $('#total').textContent=scene.objects.length+' objects';
 for(let cat of ['Gameplay','Architecture','Nature','Primitives']){
 const rows=scene.objects.filter(o=>catalog[o.type][1]===cat&&o.name.toLowerCase().includes($('#find').value.toLowerCase()));
 if(!rows.length)continue;
 const title=document.createElement('div');title.className='category';title.textContent='⌄  '+cat;el.append(title);
 for(let o of rows){
 const row=document.createElement('div');row.className='objectRow';
 const btn=document.createElement('button');btn.className='objectLabel';btn.dataset.object=o.id;btn.title=o.name;
 btn.classList.toggle('on',selection.includes(o.id));btn.setAttribute('aria-pressed',String(selection.includes(o.id)));
 btn.innerHTML='<span>'+(actor(o)?'♙':cat==='Nature'?'♧':'◇')+'</span>'+esc(o.name);
 btn.onclick=e=>selectObject(o.id,e.ctrlKey||e.metaKey);btn.ondblclick=()=>focusObject(o);
 row.append(btn);
 const actions=actor(o)?[['locked','Lock','Unlock','🔓','🔒']]:[
 ['visible','Show','Hide','◌','◉'],['locked','Lock','Unlock','🔓','🔒']];
 for(const [key,off,on,offIcon,onIcon] of actions){
 const action=document.createElement('button');action.className='objectAction';action.dataset.flag=key;
 action.title=(o[key]?on:off)+' '+o.name;action.setAttribute('aria-label',action.title);
 action.setAttribute('aria-pressed',String(Boolean(o[key])));
 action.textContent=o[key]?onIcon:offIcon;action.disabled=key==='visible'&&o.locked;
 action.onclick=()=>mutate(()=>o[key]=!o[key]);row.append(action)
 }
 el.append(row)
 }
 }
}
function renameInOutliner(){
 const o=selected();if(!o||o.locked)return;
 const search=$('#find');
 if(!o.name.toLowerCase().includes(search.value.toLowerCase())){search.value='';outliner()}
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
 $('#mode').textContent=mode==='edit'?'EDIT':'SIMULATE';
 $('#mapLabel').textContent=scene.name;
 const [u,r]=timeline();$('#backEdit').disabled=!u.length;$('#nextEdit').disabled=!r.length;
 outliner();properties()
}
function fieldSet(o,k,i,v){
 if(o.locked)return;
 if(k==='scale')v=clamp(v,.05,30);
 o[k][i]=Math.round(clamp(v,-10000,10000)*1000)/1000;
 if(actor(o))putActor(o);
}
function setUniformScale(o,scale,factor){
 if(o.locked)return;
 const ratio=clamp(factor,.05/Math.min(...scale),30/Math.max(...scale));
 o.scale=scale.map(value=>clamp(Math.round(value*ratio*1000)/1000,.05,30))
}
function finishTransformScrub(focusField=false){
 const scrub=transformScrub;if(!scrub)return;
 transformScrub=null;document.body.classList.remove('scrubbingTransform');
 const {input,moved}=scrub;
 if(transformFields.hasPointerCapture(scrub.id))transformFields.releasePointerCapture(scrub.id);
 if(!input.isConnected)return;
 if(moved)input.onchange();
 else if(focusField){input.focus();input.select()}
}
transformFields.addEventListener('pointerdown',e=>{
 const target=e.target.closest('input[data-axis]');
 if(!target||target.disabled||e.button!==0||e.pointerType!=='mouse'||transformScrub)return;
 e.preventDefault();
 const axis=target.dataset.axis;
 document.activeElement.blur();
 const input=transformFields.querySelector('[data-axis="'+axis+'"]'),object=selected();
 if(!input||!object)return;
 transformScrub={id:e.pointerId,input,object,key:axis.slice(0,-1),axis:Number(axis.at(-1)),
 startX:e.clientX,startY:e.clientY,x:e.clientX,time:e.timeStamp,value:input.valueAsNumber,moved:false};
 transformFields.setPointerCapture(e.pointerId)
});
window.addEventListener('pointermove',e=>{
 const scrub=transformScrub;
 if(!scrub||scrub.id!==e.pointerId)return;
 if(!scrub.input.isConnected){finishTransformScrub();return}
 if(!scrub.moved&&Math.hypot(e.clientX-scrub.startX,e.clientY-scrub.startY)<4)return;
 const dx=e.clientX-scrub.x,elapsed=clamp(e.timeStamp-scrub.time,8,64);
 scrub.x=e.clientX;scrub.time=e.timeStamp;
 if(!dx)return;
 scrub.moved=true;document.body.classList.add('scrubbingTransform');
 const gain=clamp(.4+Math.abs(dx)/elapsed,.4,3.2);
 scrub.value+=dx*Number(scrub.input.step)*gain/8;
 scrub.input.value=String(scrub.value);
 scrub.input.oninput();
 const applied=scrub.object[scrub.key][scrub.axis];
 if(Math.abs(applied-scrub.value)>.00051)scrub.value=applied;
 scrub.input.value=String(applied)
},true);
window.addEventListener('pointerup',e=>{if(transformScrub?.id===e.pointerId)finishTransformScrub(true)},true);
window.addEventListener('pointercancel',e=>{if(transformScrub?.id===e.pointerId)finishTransformScrub()},true);
window.addEventListener('blur',()=>finishTransformScrub());
function properties(){
 const o=selected(),el=$('#properties');
 if(selection.length>1){
 $('#typeLabel').textContent=selection.length+' selected';
 el.innerHTML='<p class="muted">Use Move (W) to position the selection together.</p><div class="line"><button id="cloneMany">Duplicate</button><button class="danger" id="removeMany">Delete</button></div>';
 const duplicateButton=$('#cloneMany'),removeButton=$('#removeMany');
 duplicateButton.disabled=removeButton.disabled=!editableProps().length;
 duplicateButton.onclick=duplicate;removeButton.onclick=removeObject;return
 }
 $('#typeLabel').textContent=o?catalog[o.type][0]:'';
 if(!o){el.innerHTML='<div class="muted">Select an object in the viewport or Outliner to edit its properties.</div>';return}
 const check=(k,label)=>'<label class="check"><input type="checkbox" data-flag="'+k+'" '+(o[k]?'checked':'')+(o.locked&&k!=='locked'?' disabled':'')+'>'+label+'</label>';
 el.innerHTML='<input aria-label="Object name" id="objectName" maxlength="70" type="text" value="'+esc(o.name)+'" '+(o.locked?'disabled':'')+'><div class="line">'+check('locked','Locked')+(actor(o)?'':check('visible','Visible'))+'</div><h4>Transform</h4>'+
 ['pos','rot','scale'].map((k,j)=>actor(o)&&j===2?'':'<div class="propTitle">'+['Position · m','Rotation · °','Scale'][j]+(k==='scale'?'<button id="scaleLock" type="button" title="Lock scale proportions for Inspector edits" aria-pressed="'+!!o.scaleLocked+'">Lock proportions</button>':'')+'</div><div class="triple">'+o[k].map((v,i)=>'<label style="color:'+palette[i]+'">'+'XYZ'[i]+'<input data-axis="'+k+i+'" aria-label="'+k+' '+'XYZ'[i]+'" title="Drag to adjust or click to type" type="number" step="'+[.1,5,.1][j]+'" value="'+ +v.toFixed(3)+'" '+(o.locked||actor(o)&&j===1&&i!==1?'disabled':'')+'></label>').join('')+'</div>').join('')+
 '<div class="line"><button id="groundOne">Ground</button><button id="resetOne">Reset R / S</button></div>'+
 (actor(o)?'<h4>Spawn point</h4><div class="muted">Position and yaw set the start pose. One instance per scene.</div>':'<h4>Physics</h4>'+check('solid','Collision')+'<div class="line"><button id="cloneOne">Duplicate</button><button class="danger" id="removeOne">Delete</button></div><div class="line"><button id="makePrefab">Save as prefab…</button></div>')+
 '<h4>Source</h4><div class="muted">Content / Prefabs / '+esc(o.type)+'.json<br> ID &nbsp; '+esc(o.id)+'</div>';
 $('#objectName').onchange=e=>mutate(()=>o.name=e.target.value.trim()||o.name);
 if(!actor(o))$('#scaleLock').onclick=()=>mutate(()=>o.scaleLocked=!o.scaleLocked);
 queryAll('#properties [data-flag]').forEach(input=>input.onchange=()=>mutate(()=>o[input.dataset.flag]=input.checked));
 queryAll('[data-axis]').forEach(input=>{
 const k=input.dataset.axis.slice(0,-1),i=+input.dataset.axis.at(-1);let initial,initialScale;
 input.oninput=()=>{
 if(!Number.isFinite(input.valueAsNumber))return;
 if(!initial){initial=copy(scene);initialScale=[...o.scale]}
 if(k==='scale'&&o.scaleLocked){
 setUniformScale(o,initialScale,input.valueAsNumber/initialScale[i]);
 for(let axis=0;axis<3;axis++)if(axis!==i)$('[data-axis="scale'+axis+'"]').value=o.scale[axis]
 }else fieldSet(o,k,i,input.valueAsNumber);
 rebuild()
 };
 input.onchange=()=>{if(initial)commit(initial);properties()}
 });
 $('#groundOne').onclick=()=>groundObject();
 $('#resetOne').onclick=()=>mutate(()=>{o.rot=[0,0,0];o.scale=[1,1,1];if(actor(o))putActor(o)});
 if(!actor(o)){$('#makePrefab').onclick=makePrefab;$('#cloneOne').onclick=duplicate;$('#removeOne').onclick=removeObject}
 queryAll('#properties button').forEach(b=>b.disabled=o.locked)
}
function groundObject(){let o=selected();if(selection.length===1&&o&&!o.locked)mutate(()=>fieldSet(o,'pos',1,ground(o.pos[0],o.pos[2])))}
function copyProps(objects,offset){
 if(!objects.length)return [];
 if(scene.objects.length+objects.length>300){toast('Scene limit reached');return []}
 const copies=objects.map(o=>({...copy(o),id:crypto.randomUUID(),name:o.name.slice(0,65)+' copy',pos:add(o.pos,offset).map(n=>+n.toFixed(3))}));
 scene.objects.push(...copies);selection=copies.map(o=>o.id);return copies
}
function duplicate(){mutate(()=>copyProps(editableProps(),[1,0,1]))}
function removeObject(){
 const removing=new Set(editableProps());if(!removing.size)return;
 mutate(()=>scene.objects=scene.objects.filter(o=>!removing.has(o)))
}
function addObject(type,pt,source=null){
 if(['player','target'].includes(type)){let o=spawn(type);selectObject(o.id);focusObject(o);return}
 if(!pt)return toast('Aim at the ground within the playable area');
 if(scene.objects.length>=300)return toast('Scene limit reached');
 mutate(()=>{
 const id=crypto.randomUUID(),name=source?(source.name+' copy').slice(0,70):catalog[type][0]+' '+(1+scene.objects.filter(o=>o.type===type).length);
 scene.objects.push({...copy(source||{rot:[0,0,0],scale:[1,1,1],solid:true,visible:true,locked:false}),id,type,name,pos:pt.map(v=>+v.toFixed(3))});selection=[id]
 })
}
const thumbnails=new Map();
function preview(c,type){
 c.width=182;c.height=118;const ctx=c.getContext('2d');
 if(thumbnails.has(type)){ctx.drawImage(thumbnails.get(type),0,0);return}
 if(!Object.hasOwn(catalog,type)||['player','target'].includes(type)){
 ctx.font='42px Segoe UI Symbol';ctx.textAlign='center';ctx.fillStyle='#8edbc9';ctx.fillText(({map:'▧',player:'♙',target:'♟',preset:'☷'})[type]||'◇',91,76);return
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
function library(){
 $('#crumb').textContent=' / '+folder;const folders=$('#folders'),assets=$('#assets');folders.replaceChildren();assets.replaceChildren();
 for(const cat of ['All assets','Architecture','Nature','Primitives','Gameplay','Prefabs','Maps','Characters','Presets']){
 let b=document.createElement('button');b.innerHTML='<span>'+(cat==='All assets'?'▦':'▰')+'</span>'+cat;
 b.classList.toggle('on',folder===cat);b.onclick=()=>{folder=cat;$('#query').value='';library()};folders.append(b)
 }
 function tile(name,type,cat,fn,dragType){
 if((folder!=='All assets'&&folder!==cat)||!name.toLowerCase().includes($('#query').value.toLowerCase()))return;
 const b=document.createElement('button');b.title=name+(dragType?' · Double click or drag into scene':' · Double click to open');
 b.innerHTML='<canvas></canvas><strong>'+esc(name)+'</strong>';assets.append(b);preview(b.firstChild,type);
 b.ondblclick=fn;b.onkeydown=e=>{if(e.key==='Enter')fn()};
 if(dragType){b.draggable=true;b.ondragstart=e=>e.dataTransfer.setData('text/plain',dragType)}
 }
 for(let t of ['hall','crate','barrel','wall','pine','rock','spruce','block','pillar','beam','player','target']){
 let [name,cat]=catalog[t];tile(name,t,cat,()=>addObject(t,centerGround()),!['player','target'].includes(t)?t:null)
 }
 for(let [n,template] of templates)tile(n,template.type,'Prefabs',()=>placePrefab(n,centerGround()),'prefab:'+n);
 for(let [n,map] of mapCache)if(!mapFiles.has(n))tile(n,'map','Maps',()=>openScene(copy(map)));
 tile('Frostvale · starter','map','Maps',()=>openScene(copy(frostvale)));
 for(let [n,h] of mapFiles)tile(n,'map','Maps',()=>loadSceneFile(h));
 tile('Viking.glb','player','Characters',()=>{$('#modelReset').click();toast('Viking restored')});
 for(let [name,handle] of characterFiles)if(name!=='Viking.glb')tile(name,'player','Characters',async()=>{try{await loadCharacter(await handle.getFile())}catch(e){toast(e.message)}});
 for(let option of $('#presets').options)tile(option.text,'preset','Presets',()=>{$('#presets').value=option.value;$('#load').click();toast('Loaded tuning · '+option.text)});
 if(!assets.children.length)assets.textContent='No matching assets'
}
function storeAssets(){
 try{localStorage.setItem(localAssets,JSON.stringify({templates:[...templates],maps:[...mapCache]}))}
 catch{toast('Browser storage full · use a project folder')}
}
function placePrefab(name,pt){
 const object=templates.get(name);if(!object)return;
 addObject(object.type,pt,{...object,name,visible:true,locked:false})
}
async function makePrefab(){
 if(mode!=='edit')return toast('Stop simulation first');
 const o=copy(selected()),name=prompt('Name the reusable prop',o.name);
 if(name===null)return;
 if(!safeName(name))return toast('Use letters, numbers, spaces, _ and -');
 if(templates.has(name)&&!confirm('Replace '+name+'? Placed copies stay independent.'))return;
 const template={...o,id:'template',version:3,pos:[0,0,0],name};
 templates.set(name,template);storeAssets();folder='Prefabs';$('#query').value='';library();
 if(projectDir){
 try{await writeContent('Prefabs',name+'.prefab.json',JSON.stringify(template,null,2));toast('Saved to Content / Prefabs')}
 catch(e){toast('Browser copy only · '+e.message)}
 }else toast('Prefab saved in this browser · link a folder for disk saves')
}
try{
 const saved=JSON.parse(localStorage.getItem(localAssets));
 if(saved){
 for(let [n,o] of saved.templates)templates.set(n,o);
 for(let [n,map] of saved.maps)mapCache.set(n,validate(map))
 }
}catch{}
function openScene(s){
 try{
 validate(s);if(mode!=='edit')return toast('Stop simulation before switching maps');
 const old=copy(scene);scene=s;selection=[spawn('player').id];rebuild();reset();commit(old);refresh();toast('Opened '+s.name+' · Ctrl Z restores your previous layout')
 }catch(e){toast(e.message)}
}
async function loadSceneFile(handle){
 try{
 const f=handle.getFile?await handle.getFile():handle;
 if(f.size>1024*1024)throw Error('Scene too large');
 openScene(JSON.parse(await f.text()))
 }catch(e){toast('Open failed · '+e.message)}
}
async function scanContent(){
 const maps=await projectDir.getDirectoryHandle('Maps'),chars=await projectDir.getDirectoryHandle('Characters');
 const folderHandle=await projectDir.getDirectoryHandle('Prefabs',{create:true});
 for await(const [name,h] of folderHandle.entries()){
 if(h.kind!=='file'||!name.endsWith('.prefab.json'))continue;
 try{
 const f=await h.getFile();if(f.size>8192)continue;
 const data=JSON.parse(await f.text());
 if(data.version!==3||!safeName(data.name)||actor(data))continue;
 validate({...frostvale,objects:[spawn('player'),spawn('target'),data]});
 templates.set(data.name,data)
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
 library()
}
async function connect(){
 try{
 if(!window.showDirectoryPicker)return toast('Use Chrome or Edge to link folders. Export works offline.');
 const root=await showDirectoryPicker({mode:'readwrite'});
 const content=root.name==='Content'?root:await root.getDirectoryHandle('Content');
 await content.getDirectoryHandle('Maps');await content.getDirectoryHandle('Characters');
 projectDir=content;await scanContent();folder='Maps';library();
 $('#saveState').textContent='Linked · '+root.name;toast('Content linked. Double-click a map to open it.')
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
 mapCache.set(snapshot.name,snapshot);storeAssets();library();
 if(projectDir&&!download){
 if([...mapFiles.keys()].some(n=>n.toLowerCase()===snapshot.name.toLowerCase())&&!confirm('Replace Content/Maps/'+name+' with the current layout?'))return;
 await writeContent('Maps',name,data);$('#saveState').textContent='Saved · Content/Maps/'+name
 }else{
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type:'application/json'}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);toast('Export requested · '+name)
 }
 }catch(e){toast('Save failed · '+e.message)}
}
async function loadCharacter(file){
 if(file.size>24*1024*1024)throw Error('GLB exceeds 24 MB');
 const model=parseRig(await file.arrayBuffer());rig=model;revision++;modelMenu(file.name);toast('Player model loaded · '+file.name)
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
$('#factory').onclick=()=>openScene(copy(frostvale));
$('#openMap').onclick=()=>$('#mapInput').click();
$('#mapInput').onchange=e=>{if(e.target.files.length)loadSceneFile(e.target.files[0]);e.target.value=''};
document.addEventListener('click',e=>{if(e.target!==$('#files'))$('#menu').hidden=true;if(e.target!==$('#overlay'))$('#context').hidden=true});
$('#find').oninput=outliner;$('#query').oninput=library;
const outlinerDivider=$('#outlinerDivider');
const outlinerWidthKey='ivy.outliner.width';
let outlinerDrag=null;
function setOutlinerWidth(width){
 if(!Number.isFinite(width)||width<=0)return;
 document.body.style.setProperty('--outliner-width',Math.round(clamp(width,130,640))+'px');
 outlinerDivider.setAttribute('aria-valuenow',String($('#left').offsetWidth))
}
function rememberOutlinerWidth(){try{localStorage.setItem(outlinerWidthKey,$('#left').offsetWidth)}catch{}}
try{setOutlinerWidth(Number(localStorage.getItem(outlinerWidthKey)))}catch{}
outlinerDivider.setAttribute('aria-valuenow',String($('#left').offsetWidth));
outlinerDivider.onpointerdown=e=>{
 if(e.button!==0||outlinerDrag)return;
 e.preventDefault();
 outlinerDivider.focus();
 outlinerDrag={id:e.pointerId,x:e.clientX,width:$('#left').offsetWidth};
 outlinerDivider.setPointerCapture(e.pointerId);
};
window.addEventListener('pointermove',e=>{
 if(outlinerDrag?.id===e.pointerId)setOutlinerWidth(outlinerDrag.width+e.clientX-outlinerDrag.x)
},true);
function stopOutlinerDrag(e){
 if(outlinerDrag?.id!==e.pointerId)return;
 outlinerDrag=null;rememberOutlinerWidth()
}
window.addEventListener('pointerup',stopOutlinerDrag,true);
window.addEventListener('pointercancel',stopOutlinerDrag,true);
window.addEventListener('blur',()=>{if(outlinerDrag)stopOutlinerDrag({pointerId:outlinerDrag.id})});
outlinerDivider.onkeydown=e=>{
 if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return;
 e.preventDefault();setOutlinerWidth($('#left').offsetWidth+(e.key==='ArrowLeft'?-16:16));rememberOutlinerWidth()
};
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
document.body.classList.toggle('playing',!isEditor());refresh();library();resize();


$('#saveState').textContent='Local draft   ·   Project → Link folder';
