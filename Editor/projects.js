'use strict';
function labelProject(name){
 $('#bottom span').textContent=name.toUpperCase();
 const heading=$('header h1');if(heading)heading.textContent=name;$('#modelReset').textContent=game.character
}
labelProject(game.name);
window.addEventListener('load',()=>{const o=spawn('tilegrid');if(o?.visible){selectObject(o.id);frameTiles(o)}});
function projectStore(command,...args){
 return new Promise((resolve,reject)=>{
  const db=indexedDB.open('ivy-projects',1);
  db.onupgradeneeded=()=>db.result.createObjectStore('roots',{keyPath:'id'});
  db.onerror=()=>reject(db.error);
  db.onsuccess=()=>{
   const tx=db.result.transaction('roots',command==='put'?'readwrite':'readonly');
   const req=tx.objectStore('roots')[command](...args);
   tx.oncomplete=()=>{db.result.close();resolve(req.result)};
   tx.onabort=()=>reject(tx.error)
  }
 })
}
async function createProject(root,name,starter){
 if(!safeName(name))throw Error('Use a short name with letters, numbers, spaces or dashes');
 for await(const existing of root.keys())throw Error('Choose an empty folder');
 const manifest={version:1,id:newId(),name,map:starter==='lab'?'Animation Lab':starter?'Frostvale':'Untitled'};
 const map=starter==='lab'?animationLab():starter?copy(frostvale):{version:3,name:manifest.map,worldVersion:1,objects:[]};
 for(const dir of ['Gameplay','UI','Config','Saved'])await root.getDirectoryHandle(dir,{create:true});
 const content=await root.getDirectoryHandle('Content',{create:true});
 for(const dir of ['Maps','Materials','Meshes','Prefabs','Abilities','Characters','Presets'])await content.getDirectoryHandle(dir,{create:true});
 async function write(dir,file,data){
  const h=await dir.getFileHandle(file,{create:true}),w=await h.createWritable();
  await w.write(JSON.stringify(data,null,2));await w.close()
 }
 await write(await content.getDirectoryHandle('Maps'),manifest.map+'.scene.json',map);
 await write(root,'Project.ivy',manifest)
}
async function readManifest(root){
 const file=await (await root.getFileHandle('Project.ivy')).getFile();
 const m=JSON.parse(await file.text());
 if(m.version!==1||!safeName(m.name)||!safeName(m.map)||!/^[a-z0-9-]{8,64}$/i.test(m.id))throw Error('Invalid Project.ivy');
 return m
}
async function launchFolder(root){
 const m=await readManifest(root);
 if(m.gameplay)throw Error('Use Launch.cmd inside this project to start its custom gameplay.');
 const old=await projectStore('get',m.id);
 if(old&&!await old.root.isSameEntry(root))throw Error('This project ID belongs to another folder');
 await projectStore('put',{...m,root,time:Date.now()});
 if(changed){persistDraft();backupMap(scene,'Before project switch');if(!draftSafe)return toast('Save the current map before switching projects')}
 location.href=new URL('index.html?project='+m.id,document.baseURI).href
}
async function mountProject(){
 const entry=await projectStore('get',projectId);
 if(!entry)throw Error('Open the folder again from Project launcher');
 const root=entry.root;
 if(await root.queryPermission({mode:'readwrite'})!=='granted'){
  const resume=document.createElement('button');resume.textContent='Reconnect '+entry.name;
  $('#bottom').prepend(resume);resume.onclick=async()=>{
   if(await root.requestPermission({mode:'readwrite'})==='granted'){resume.remove();mountProject().catch(reportProject)}
  };return 'awaiting permission'
 }
 const m=await readManifest(root);
 if(m.id!==projectId||m.gameplay)throw Error('Project changed. Open its folder again.');
 const content=await root.getDirectoryHandle('Content');
 const file=await (await (await content.getDirectoryHandle('Maps')).getFileHandle(m.map+'.scene.json')).getFile();
 const start=validate(JSON.parse(await file.text()));
 if(!localStorage.getItem(mapKey)){scene=start;selection=[];rebuild();reset();refresh();if(m.map==='Animation Lab')frameLab();else if(spawn('tilegrid'))frameTiles(spawn('tilegrid'))}
 labelProject(m.name);projectDir=content;await scanContent();await sceneMeshesReady;
 await readFinishes(content);await loadMeshFolder(content);await loadProjectMaterials(content);
 folder='Maps';library();if(!changed)saveMessage='Linked · '+m.name;updateSaveLabel();requestPreview()
}
function reportProject(e){if(e.name!=='AbortError')toast(e.message)}
const launcher=document.createElement('dialog');
launcher.className='projectLauncher';

function animationLab(){
 const player=entity('player',[0,0,3.5]);installCharacter(player,false,true);
 const target=entity('target',[0,0,0]);installCharacter(target,false,true);target.name='Mannequin';target.rot[1]=180;
 const floor=worldItem('landscape',{size:20,amount:0,decor:false,surface:'Stone'});
 return {version:3,name:'Animation Lab',worldVersion:1,lightingVersion:2,foliageVersion:1,
  objects:[floor,worldItem('navigation',{width:20,depth:20}),worldItem('weather',{fog:0,snow:0}),...lightingTypes.map(t=>lightDefaults(t)),player,target]}
}
function frameLab(){
 const actor=spawn('target');if(!actor)return;
 selectObject(actor.id);lens.view='Perspective';
 lens.width=2.3;perspectiveAt([0,1,0],.75,-.16);revision++
}
document.body.append(launcher);
launcher.addEventListener('keydown',e=>e.stopPropagation());
function launchOption(parent,title,description,fn){
 const b=action(parent,'',async()=>{
  launcher.close();
  try{await fn()}catch(e){reportProject(e)}
 });b.className='projectCard';
 control(b,'strong',title);control(b,'small',description);return b
}
async function projectCardPreview(b,key){
 try{
  const preview=await workspaceData('previews',false,s=>s.get(key));
  if(!preview||!b.isConnected)return;
  const img=document.createElement('img');img.alt='';img.src=preview.url;
  b.prepend(img);b.title=preview.scene+' · '+new Date(preview.time).toLocaleString()
 }catch{}
}
$('#projects').onclick=async()=>{
 if(mode!=='edit')return toast('Stop simulation first');
 launcher.replaceChildren();
 action(launcher,'Close',()=>launcher.close()).className='closePanel';
 control(launcher,'h2','Ivy Moon · Projects');
 const dirs=!!window.showDirectoryPicker;
 const pick=()=>showDirectoryPicker({mode:'readwrite'});
 const top=control(launcher,'div','');top.className='launchActions';
 action(top,'Start here',()=>{launcher.close();openHelp(true)});
 if(dirs)action(top,'Open project folder…',async()=>{
  launcher.close();try{await launchFolder(await pick())}catch(e){reportProject(e)}
 });
 action(top,'Open scene file…',()=>{launcher.close();$('#mapInput').click()});
 action(top,'Recover scene…',()=>{launcher.close();showRecovery()});
 control(launcher,'h4','Recent projects');
 const projects=control(launcher,'div','');projects.className='projectCards';
 const current=launchOption(projects,scene.name,'Current workspace · Resume',()=>{});
 projectCardPreview(current,mapKey);
 control(launcher,'h4','Starter templates');
 control(launcher,'p',dirs?'Choose an empty folder to create a project.':'Templates open locally. Export your scene to keep a file copy.');
 const starters=control(launcher,'div','');starters.className='projectCards';
 for(const [id,title,desc] of [[false,'Empty world','Start with a blank scene'],[true,'Viking village','Explore Frostvale'],['lab','Animation Lab','Inspect the humanoid rig']]){
  launchOption(starters,title,desc,async()=>{
   if(!dirs){
    if(id==='lab'){openScene(animationLab());frameLab()}
    else if(id)openScene(copy(frostvale));else newMap();
    return
   }
   const root=await pick(),name=prompt('Project name',root.name);if(!name)return;
   await createProject(root,name,id);await launchFolder(root)
  })
 }
 const footer=control(launcher,'div','');footer.className='launchActions';
 action(footer,'Try Animation Lab here',()=>{launcher.close();openScene(animationLab());frameLab()});
 action(footer,'Open engine demo',()=>{launcher.close();if(changed)persistDraft();location.href=new URL('index.html',document.baseURI).href});
 launcher.showModal();
 if(!dirs)return;
 try{
  for(const p of (await projectStore('getAll')).sort((a,b)=>b.time-a.time).slice(0,6)){
   if(p.id===projectId||!projects.isConnected)continue;
   const tile=launchOption(projects,p.name,new Date(p.time).toLocaleDateString(),async()=>{
    if(await p.root.requestPermission({mode:'readwrite'})==='granted')await launchFolder(p.root)
   });
   projectCardPreview(tile,'ivy.v3.scene.'+p.id)
  }
 }catch{control(launcher,'p','Recent project storage unavailable. Open a folder directly.')}
};
{
 const ready=startupProfile.span('Workspace setup');
 setupWorkspace();ready();
 if(projectId&&!window.ivyGame){
  const mounted=startupProfile.span('Linked project including asset waits');
  mountProject().then(state=>mounted(state),error=>{mounted('failed');reportProject(error)})
 }
}
