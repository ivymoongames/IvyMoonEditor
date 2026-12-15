'use strict';
const esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const copy=x=>structuredClone(x),queryAll=s=>[...document.querySelectorAll(s)];
const abilityAssets=new Map(),templates=new Map(),mapCache=new Map(),localAssets='ivy.assets.03'+storageScope+(qaMode?'.test':'');
let folder='All assets',projectDir=null,mapFiles=new Map(),characterFiles=new Map(),notifyTimer;
const palette=['#ff8986','#95e2a9','#77beff'];
const transformFields=$('#properties');
let transformScrub=null;
function toast(s){$('#toast').hidden=false;$('#toast').textContent=s;clearTimeout(notifyTimer);notifyTimer=setTimeout(()=>$('#toast').hidden=true,3000)}
function selectObject(id,toggle=false){
 if(window.isolatedIds&&id&&!window.isolatedIds.has(id))clearIsolation();
 if(!toggle&&selection.length===1&&selection[0]===id)return;
 if(!toggle)selection=id?[id]:[];
 else if(id)selection=selection.includes(id)?selection.filter(item=>item!==id):[...selection,id];
 outliner();properties()
}
function outliner(){
 const el=$('#hierarchy');el.replaceChildren();
 $('#total').textContent=scene.objects.length+' objects';
 for(let cat of ['World','Foliage','Lighting','Gameplay','Architecture','Nature','Primitives']){
 const rows=outlineRows(cat);
 if(!rows.length)continue;
 const title=document.createElement('div');title.className='category';title.textContent='⌄  '+cat;el.append(title);
 for(let o of rows){
 const row=document.createElement('div');row.className='objectRow';row.style.paddingLeft=depthOf(o)*12+'px';
 const btn=document.createElement('button');btn.className='objectLabel';btn.dataset.object=o.id;btn.title=foliageLayer(o)?o.name+' · '+o.instances.length+' instances':o.name;
 btn.classList.toggle('on',selection.includes(o.id));btn.setAttribute('aria-pressed',String(selection.includes(o.id)));
 btn.innerHTML='<span>'+(actor(o)?'♙':cat==='Foliage'||cat==='Nature'?'♧':'◇')+'</span>'+esc(o.name)+(foliageLayer(o)?' ('+o.instances.length+')':'');
 btn.onclick=e=>selectObject(o.id,e.ctrlKey||e.metaKey);btn.ondblclick=()=>focusObject(o);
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
 row.oncontextmenu=e=>{e.preventDefault();selectObject(o.id);showObjectMenu(e,null,o)};
 bindRow(row,o);el.append(row)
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
 if(window.workspaceReady)updateSaveLabel();
 const [u,r]=timeline();$('#backEdit').disabled=!u.length;$('#nextEdit').disabled=!r.length;
 outliner();properties();syncFoliagePanel()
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
 syncTimeline();
 const o=selected(),el=$('#properties');
 if(selection.length>1){
 $('#typeLabel').textContent=selection.length+' selected';
 el.innerHTML='<p class="muted">Use Move (W) to position the selection together.</p><div class="line"><button id="cloneMany">Duplicate</button><button class="danger" id="removeMany">Delete</button></div>';
 const duplicateButton=$('#cloneMany'),removeButton=$('#removeMany');
 duplicateButton.disabled=removeButton.disabled=!editableProps().length;
 duplicateButton.onclick=duplicate;removeButton.onclick=removeObject;return
 }
 $('#typeLabel').textContent=o?.type==='target'?'NPC':o?catalog[o.type][0]:'';
 if(!o){el.innerHTML='<div class="muted">Select an object in the viewport or Outliner to edit its properties.</div>';return}
 if(worldObject(o)){worldInspector(o,el);prefabInspector(o,el);return}
 const check=(k,label)=>'<label class="check"><input type="checkbox" data-flag="'+k+'" '+(o[k]?'checked':'')+(o.locked&&k!=='locked'?' disabled':'')+'>'+label+'</label>';
 el.innerHTML='<input aria-label="Object name" id="objectName" maxlength="70" type="text" value="'+esc(o.name)+'" '+(o.locked?'disabled':'')+'><div class="line">'+check('locked','Locked')+(o.type==='player'?'':check('visible','Visible'))+'</div>'+(globalSetting(o)?'':'<h4>Transform</h4>'+
 ['pos','rot','scale'].map((k,j)=>(actor(o)||isSun(o))&&j===2?'':'<div class="propTitle">'+['Position · m','Rotation · °','Scale'][j]+(k==='scale'?'<button id="scaleLock" type="button" title="Lock scale proportions for Inspector edits" aria-pressed="'+!!o.scaleLocked+'">Lock proportions</button>':'')+'</div><div class="triple">'+o[k].map((v,i)=>'<label style="color:'+palette[i]+'">'+'XYZ'[i]+'<input data-axis="'+k+i+'" aria-label="'+k+' '+'XYZ'[i]+'" title="Drag to adjust or click to type" type="number" step="'+[.1,5,.1][j]+'" value="'+ +v.toFixed(3)+'" '+(o.locked||actor(o)&&j===1&&i!==1?'disabled':'')+'></label>').join('')+'</div>').join('')+
 '<div class="line"><button id="groundOne">Ground</button><button id="resetOne">Reset R / S</button></div>')+
 (lightingObject(o)?'<h4>'+catalog[o.type][0]+'</h4>'+
 (o.type==='postprocess'?'<label>Exposure (EV) <input id="exposure" type="number" min="-6" max="6" step=".1" value="'+o.exposure+'"></label>'+check('filmic','Filmic tone mapping')+
 check('ssao','Ambient occlusion (SSAO)')+
 '<label>Strength <input id="aoStrength" type="number" min="0" max="2" step=".05" value="'+o.aoStrength+'"></label><label>Radius (m) <input id="aoRadius" type="number" min=".03" max="2" step=".01" value="'+o.aoRadius+'"></label>':
 (isSun(o)?'<p class="muted">Rotate X for elevation and Y for heading. Position moves the gizmo only.</p>':'<p class="muted">Ambient light across the scene.</p>')+'<label>Intensity <input id="sunPower" type="number" min="0" max="8" step=".05" value="'+o.intensity+'"></label><label>Color <input id="sunColor" type="color" value="'+o.color+'"></label>'+(isSun(o)?check('castShadows','Cast shadows'):
 check('reflections','Environment reflections')+
 '<label>Reflection strength <input id="reflectionStrength" type="number" min="0" max="4" step=".05" value="'+o.reflectionStrength+'"></label>'))+'<button class="danger" id="removeOne">Delete</button>':o.type==='target'?'<h4>NPC</h4><div class="line"><button id="cloneOne">Duplicate</button><button id="makePrefab">Save as prefab…</button></div>':actor(o)?'<h4>Spawn point</h4><div class="muted">Position and yaw set the start pose. One local player per scene.</div>':'<h4>Physics</h4>'+check('solid','Collision')+'<div class="line"><button id="cloneOne">Duplicate</button><button class="danger" id="removeOne">Delete</button></div><div class="line"><button id="makePrefab">Save as prefab…</button></div>')+
 (lightingObject(o)||['point','spot','waypoint','empty','cube','sphere','cylinder','plane','capsule'].includes(o.type)?'':'<h4>Source</h4><div class="muted">Content / Prefabs / '+esc(o.type)+'.json<br> ID &nbsp; '+esc(o.id)+'</div>');
 if(o.type==='staticmesh')meshInspector(o);
 if(o.type==='target'){$('#makePrefab').onclick=makePrefab;$('#cloneOne').onclick=duplicate}
 if(actor(o)&&mode==='edit')action(el,'Delete spawn',removeObject);
 const asset=materialFor(o);if(asset)materialInspector(o,asset);
 $('#objectName').onchange=e=>mutate(()=>o.name=e.target.value.trim()||o.name);
 if(lightingObject(o)){
  $('#removeOne').onclick=removeObject;
  for(const [id,key] of o.type==='postprocess'?[['#exposure','exposure'],['#aoStrength','aoStrength'],['#aoRadius','aoRadius']]:[['#sunColor','color'],['#sunPower','intensity'],...(isSun(o)?[]:[['#reflectionStrength','reflectionStrength']])]){
   const input=$(id);input.disabled=o.locked;
   let before;
   input.oninput=()=>{
    if(key!=='color'&&!Number.isFinite(input.valueAsNumber))return;
    before??=copy(scene);
    o[key]=key==='color'?input.value:clamp(input.valueAsNumber,+input.min,+input.max);
    revision++
   };
   input.onchange=()=>{if(before)commit(before);properties()}
  }
 }
 if(!actor(o)&&!lightingObject(o))$('#scaleLock').onclick=()=>mutate(()=>o.scaleLocked=!o.scaleLocked);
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
 if(!globalSetting(o)){
 $('#groundOne').onclick=()=>groundObject();
 $('#resetOne').onclick=()=>mutate(()=>{o.rot=[0,0,0];o.scale=[1,1,1];if(actor(o))putActor(o)});
 }
 if(!actor(o)&&!lightingObject(o)){$('#makePrefab').onclick=makePrefab;$('#cloneOne').onclick=duplicate;$('#removeOne').onclick=removeObject}
 componentInspector(o,el);
 prefabInspector(o,el);
 queryAll('#properties button:not(#openMaterial)').forEach(b=>{if(o.locked)b.disabled=true})
}
function groundObject(){let o=selected();if(selection.length===1&&o&&!o.locked)mutate(()=>fieldSet(o,'pos',1,ground(o.pos[0],o.pos[2])))}
function copyProps(objects,offset){
 objects=objects.filter(o=>!lightingObject(o)&&!worldObject(o));
 const primary=objects;objects=family(objects);
 if(!objects.length)return [];
 if(scene.objects.filter(o=>!lightingObject(o)).length+objects.length>1990){toast('Scene limit reached');return []}
 const copies=objects.map(o=>({...copy(o),id:crypto.randomUUID(),name:o.name.slice(0,65)+' copy',pos:add(o.pos,offset).map(n=>+n.toFixed(3))}));
 const linkedMembers=new Set(family(objects.filter(v=>v.prefab),objects));
 for(const [i,v] of copies.entries())if(v.prefabPart&&!linkedMembers.has(objects[i]))delete v.prefabPart;
 remapParents(objects,copies);scene.objects.push(...copies);selection=copies.slice(0,primary.length).map(o=>o.id);return copies.slice(0,primary.length)
}
function duplicate(){mutate(()=>copyProps(editableProps(),[1,0,1]))}
function removeObject(){
 const removing=new Set(family(selectedObjects().filter(o=>!o.locked&&(!actor(o)||mode==='edit'))));if(!removing.size)return;
 if([...removing].some(o=>o.locked))return toast('Unlock children first');
 mutate(()=>{if([...removing].some(o=>o.type==='landscape')){delete scene.terrain;delete scene.paint}scene.objects=scene.objects.filter(o=>!removing.has(o));})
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
 if(!source&&pt&&['point','spot'].includes(type))pt=add(pt,[0,2,0]);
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
 if(type.startsWith('material:'))return paintMaterialThumb(c,materialAssets.get(type.slice(9)));
 if(thumbnails.has(type)){ctx.drawImage(thumbnails.get(type),0,0);return}
 if(!Object.hasOwn(catalog,type)||worldTypes.includes(type)||['spline','empty','waypoint','point','spot','player','target'].includes(type)){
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
function library(){
 $('#crumb').textContent=' / '+folder;const folders=$('#folders'),assets=$('#assets');folders.replaceChildren();assets.replaceChildren();
 for(const cat of ['All assets','Favorites','Recent','World','Lighting','Architecture','Nature','Primitives','Gameplay','Meshes','Materials','Abilities','Prefabs','Maps','Characters','Skeletons','Presets']){
 let b=document.createElement('button');b.innerHTML='<span>'+(cat==='All assets'?'▦':'▰')+'</span>'+cat;
 b.classList.toggle('on',folder===cat);b.onclick=()=>{folder=cat;$('#query').value='';library()};folders.append(b)
 }
 function tile(name,type,cat,fn,dragType){
 const tileKey=JSON.stringify([cat,name]);
 if((folder==='Favorites'?!shelf.favorites.includes(tileKey):folder==='Recent'?!shelf.recent.includes(tileKey):folder!=='All assets'&&folder!==cat)||!name.toLowerCase().includes($('#query').value.toLowerCase()))return;
 const b=document.createElement('button');b.title=name+(dragType?' · Double click or drag into scene':' · Double click to open');
 b.innerHTML='<canvas></canvas><strong>'+esc(name)+'</strong>';assets.append(b);preview(b.firstChild,type);
 bindAssetTile(b,tileKey,fn);
 if(dragType){b.draggable=true;b.ondragstart=e=>{noteAsset(tileKey);e.dataTransfer.setData('text/plain',dragType)}}
 }
 for(const type of ['point','spot'])tile(catalog[type][0],type,'Lighting',()=>addObject(type,centerGround()),type);
 for(const type of ['skylight','postprocess'])tile(catalog[type][0],'sun','Lighting',()=>addObject(type));
 tile('Directional Light','sun','Lighting',()=>addObject('directional',centerGround()),'directional');
 for(const look of Object.keys(lightingLooks))tile(look,'sun','Lighting',()=>applyLighting(look));
 for(let t of [...worldTypes,'spline','empty','waypoint','cube','plane','sphere','capsule','cylinder','hall','crate','barrel','logstack','wall','pine','rock','spruce','grass','pebble','block','pillar','beam','player','target']){
 let [name,cat]=catalog[t];tile(name,t,cat,()=>addObject(t,centerGround()),t!=='player'?t:null)
 }
 for(const name of staticMeshes.keys())tile(name,name,'Meshes',()=>placeMesh(name,centerGround()),'mesh:'+name);
 tile('New material +','new','Materials',createFinish);
 for(const [key,asset] of materialAssets)tile(asset.finish?asset.name:asset.slots[0].title+' / '+asset.name,'material:'+key,'Materials',()=>openMaterial(asset),'finish:'+JSON.stringify([key,0]));
 for(const [name,data] of abilityAssets)tile(name,'preset','Abilities',()=>equipAbility(selected(),data));
 for(let [n,template] of templates)tile(n,template.type,'Prefabs',()=>placePrefab(n,centerGround()),'prefab:'+n);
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
try{
 const saved=JSON.parse(localStorage.getItem(localAssets));
 if(saved){
 for(const [,data] of saved.abilities||[]){try{readAbilityAsset(data)}catch{}}
 for(const [,o] of saved.templates||[]){try{registerTemplate(o)}catch{}}
 for(let [n,map] of saved.maps)mapCache.set(n,validate(map))
 }
}catch{}
function openScene(s){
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
 $('#saveState').textContent='Linked · '+root.name;toast('Content linked. Double-click a map to open it.');await bundledMeshesReady;await readFinishes(content);await loadMeshFolder(content);await loadProjectMaterials(content)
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
refreshLinkedScene();document.body.classList.toggle('playing',!isEditor());refresh();library();resize();


$('#saveState').textContent='Local draft   ·   Project → Link folder';
