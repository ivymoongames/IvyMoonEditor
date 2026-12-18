'use strict';
const bundledMeshes=new Map([['Spruce.glb',spruceGLB],['Metal Sphere.glb',metalSphereGLB]]);
if(typeof frostvaleMeshes!=='undefined'){
 for(const [name,bytes] of Object.entries(frostvaleMeshes))bundledMeshes.set(name,bytes)
}
const isBundledMesh=name=>Array.from(bundledMeshes.keys()).some(key=>key.toLowerCase()===name.toLowerCase());
function placeMesh(name,pt){
 const asset=staticMeshes.get(name);
 if(!asset&&meshResidency.entry(name)){
  const current=scene,where=pt?.slice(),originalMode=mode;
  return meshResidency.request(name).then(loaded=>{
   if(loaded&&scene===current&&mode===originalMode)placeMesh(name,where)
  })
 }
 if(!asset)return toast('Link Content/Meshes or import '+name);
 addObject('staticmesh',pt,{name:name.slice(0,-4),mesh:name,size:asset.size,rot:[0,0,0],scale:[1,1,1],solid:true,visible:true,locked:false})
}
function previewStatic(canvas,name){
 const asset=staticMeshes.get(name);if(!asset)return;
 const c=canvas.getContext('2d'),[w,h,d]=asset.size,s=Math.min(150/(w+.78*d),94/(h+.37*d+.25*w));
 const faces=[];
 for(const {data,slot} of asset.parts){
  if(data.length>24*8000){c.drawImage(slot.channels[0].image,0,0,182,118);continue}
  for(let i=0;i<data.length;i+=24){
   let depth=0;const pts=[];
   for(let j=i;j<i+24;j+=8){
    const [x,y,z]=data.subarray(j,j+3);
    pts.push([91+s*(x*.74-z*.68),59+s*(.22*x+.25*z-.86*(y-h/2))]);depth+=x+z+.4*y
   }
   faces.push({pts,depth,l:Math.floor(32+28*data[i+4]+10*data[i+5])})
  }
 }
 for(const {pts,l} of faces.sort((a,b)=>a.depth-b.depth)){
  c.fillStyle=c.strokeStyle='hsl(29,36%,'+l+'%)';c.beginPath();
  pts.forEach(([x,y])=>c.lineTo(x,y));c.closePath();c.fill();c.stroke()
 }
}
function meshInspector(o){
 const asset=staticMeshes.get(o.mesh),el=document.createElement('div');
 $('#properties h4').before(el);
 const status=meshResidency.status(o.mesh);
 el.innerHTML='<h4>'+esc(o.mesh)+'</h4><div class="muted">'+(asset?asset.triangleCount+' triangles / '+asset.parts.length+' surfaces':status==='Missing'?'Missing file. Link project or reimport.':status)+'</div>';
 if(!asset&&status!=='Missing')action(el,'Load mesh',()=>meshResidency.request(o.mesh));
 const reload=document.createElement('button');reload.textContent='Reimport mesh';reload.onclick=()=>chooseMesh(o.mesh);el.append(reload)
}
let reimportName;
function chooseMesh(name=null){
 reimportName=name;$('#meshFile').click()
}
$('#addMesh').onclick=()=>chooseMesh();
$('#meshFile').onchange=async e=>{
 const file=e.target.files[0];if(!file)return;e.target.value='';
 const name=reimportName||file.name;
 try{
  if(isBundledMesh(name))throw Error(name+' is built in. Import a renamed copy for your variation.');
  if(file.size>32*1024*1024)throw Error('Mesh exceeds 32 MB');
  if(meshResidency.entry(name)&&!confirm('Update every instance of '+name+'?'))return;
  await loadStatic(await file.arrayBuffer(),name);
  meshResidency.keepImport(name);
  if(projectDir)await loadProjectMaterials(projectDir,[staticMeshes.get(name)]);
  rebuild();refresh();folder='Meshes';$('#query').value='';library();
  if(projectDir&&confirm('Write Content/Meshes/'+name+'? This replaces any existing file with that name.')){
   await projectDir.getDirectoryHandle('Meshes',{create:true});await writeContent('Meshes',name,file);
   toast('Saved mesh in Content/Meshes')
  }else toast('Mesh available for this session. Link a project and reimport to save.')
 }catch(err){toast('Mesh import failed. '+err.message)}
};
// Keep only GLB slot metadata until placement, scene use or material inspection.
function meshCatalogSlots(header,json){
 const view=new DataView(header);
 if(view.getUint32(0,true)!==0x46546c67||view.getUint32(4,true)!==2)throw Error('Expected binary GLB 2');
 const doc=JSON.parse(new TextDecoder().decode(json)),slots=new Map();
 for(const node of doc.nodes||[])if(node.mesh!==undefined){
  for(const p of doc.meshes[node.mesh].primitives){
   const material=doc.materials?.[p.material],key=material?p.material:-1;
   if(!slots.has(key))slots.set(key,{title:material?.name||'Surface '+(slots.size+1)})
  }
 }
 if(!slots.size)throw Error('No mesh surfaces');
 return [...slots.values()]
}
function meshHeaderSize(header,size){
 const n=new DataView(header).getUint32(12,true);
 if(!n||20+n>size)throw Error('Invalid GLB header');
 return n
}
const meshResidency=window.meshResidency=(()=>{
 const sources=new Map(),pending=new Map(),failed=new Set(),timers=new Map();
 let active=false;
 for(const [name,encoded] of bundledMeshes){
  try{
   const header=decodeBundledGLB(encoded.slice(0,28));
   const length=meshHeaderSize(header,encoded.length*.75);
   const prefix=decodeBundledGLB(encoded.slice(0,4*Math.ceil((20+length)/3)));
   sources.set(name,{slots:meshCatalogSlots(header,new Uint8Array(prefix,20,length)),read:()=>decodeBundledGLB(encoded)})
  }catch(error){console.warn(name,error)}
 }
 const needed=()=>staticDependencies(scene,editSnapshot);
 const names=()=>new Set([...sources.keys(),...staticMeshes.keys()]);
 function* materials(){
  yield* materialAssets;
  for(const [name,source] of sources)if(!materialAssets.has(name))yield [name,{name,slots:source.slots,deferred:true}]
 }
 function protectedAsset(asset){
  return matDialog.open&&matAsset===asset||asset.slots.some(s=>s.channels.some(c=>c.dirty))
 }
 function release(name,used){
  const asset=staticMeshes.get(name),source=sources.get(name);
  if(!asset||!source||source.resident!==asset||used.has(name)||pending.has(name)||protectedAsset(asset))return false;
  if(matAsset===asset){matAsset=matSlot=matChannel=null;matCanvas.width=1;matCanvas.height=1}
  clearTimeout(timers.get(name));timers.delete(name);
  staticMeshes.delete(name);materialAssets.delete(name);source.resident=null;
  asset.dispose();return true
 }
 function trim(){
  const used=needed();let count=0;
  for(const name of staticMeshes.keys())if(release(name,used))count++;
  if(count){library();revision++}
  return count
 }
 // Bound simultaneous decodes (including their image bitmaps and uploads).
 // Requests for the same mesh share a promise, even while queued.
 const queue=[];
 let decoding=0;
 async function decode(job){
  if(decoding>=2)await new Promise(resume=>queue.push(resume));
  else decoding++;
  try{return await job()}
  finally{
   const resume=queue.shift();
   if(resume)resume();else decoding--
  }
 }
 let scheduled;
 const arrivals=new Set();
 function updateCatalog(name){
  arrivals.add(name);
  scheduled??=new Promise((resolve,reject)=>setTimeout(()=>{
   scheduled=null;
   try{
    const used=needed(),visible=[...arrivals].some(key=>used.has(key));
    arrivals.clear();
    if(visible){rebuild();refresh()}else sync();
    library();resolve()
   }catch(error){reject(error)}
  },0));
  return scheduled
 }
 function request(name,profile=false){
  if(pending.has(name))return pending.get(name);
  const source=sources.get(name);
  if(!source||staticMeshes.has(name))return Promise.resolve(staticMeshes.get(name));
  failed.delete(name);
  const done=profile?startupProfile.span('Scene mesh · '+name):null;
  const task=decode(async()=>{
   let asset;
   try{
    asset=await loadStatic(await source.read(),name,false);
    const folder=projectDir;
    if(folder)await loadProjectMaterials(folder,[asset],false);
    if(sources.get(name)!==source||staticMeshes.has(name)||source.folder&&source.folder!==projectDir){
     asset.dispose();done?.('superseded');return staticMeshes.get(name)
    }
    publishStatic(asset);source.resident=asset;
    done?.();return asset
   }catch(error){
    asset?.dispose();failed.add(name);done?.('failed');toast(name+' / '+error.message);
    return null
   }
  }).finally(()=>{pending.delete(name);return updateCatalog(name)});
  pending.set(name,task);return task
 }
 function sync(profile=false){
  if(!active)return;
  const used=needed(),jobs=[];
  for(const name of used){
   clearTimeout(timers.get(name));timers.delete(name);
   if(sources.has(name)&&!failed.has(name)&&!staticMeshes.has(name))jobs.push(request(name,profile))
  }
  // A short grace period keeps undo and repeated placement inexpensive.
  for(const [name,asset] of staticMeshes){
   if(used.has(name)||timers.has(name)||sources.get(name)?.resident!==asset)continue;
   timers.set(name,setTimeout(()=>{
    timers.delete(name);
    if(release(name,needed())){library();revision++}
   },30000))
  }
  if(jobs.length)return Promise.all(jobs)
 }
 async function indexFolder(content){
  let directory;
  try{directory=await content.getDirectoryHandle('Meshes')}catch(e){if(e.name!=='NotFoundError')throw e}
  const incoming=new Map();
  if(directory)for await(const [name,entry] of directory.entries()){
   if(entry.kind!=='file'||!meshFilename(name)||isBundledMesh(name))continue;
   try{
    const file=await entry.getFile();
    if(file.size>32*1024*1024)throw Error('Mesh exceeds 32 MB');
    const header=await file.slice(0,20).arrayBuffer(),length=meshHeaderSize(header,file.size);
    const slots=meshCatalogSlots(header,await file.slice(20,20+length).arrayBuffer());
    incoming.set(name,{folder:content,slots,read:async()=>{
     const src=await entry.getFile();
     if(src.size>32*1024*1024)throw Error('Mesh exceeds 32 MB');
     return src.arrayBuffer()
    }})
   }catch(error){toast(name+' / '+error.message)}
  }
  if(content!==projectDir)return;
  await Promise.all([...pending.values()]);
  if(content!==projectDir)return;
  for(const [name,source] of sources)if(source.folder){
   const asset=staticMeshes.get(name);
   if(asset&&asset===source.resident&&!protectedAsset(asset))release(name,new Set());
   sources.delete(name);failed.delete(name)
  }
  for(const [name,source] of incoming)if(!staticMeshes.has(name))sources.set(name,source);
  await sync();rebuild();refresh();library()
 }
 function report(){
  let geometry=0;
  for(const asset of staticMeshes.values())for(const part of asset.parts)geometry+=part.data.byteLength;
  return 'STATIC MESHES · '+staticMeshes.size+' resident / '+names().size+' known · '+pending.size+' loading · '+failed.size+' failed\n'+
   'Vertex buffers '+(geometry/1048576).toFixed(2)+' MiB · all tracked textures ~'+textureBudget.mib.toFixed(1)+' MiB'
 }
 matDialog.addEventListener('close',()=>sync());
 return {names,materials,request,trim,report,sync,indexFolder,
  keepImport(name){
   clearTimeout(timers.get(name));timers.delete(name);
   sources.delete(name);failed.delete(name)
  },
  start(){active=true;return sync(true)},
  status:name=>pending.has(name)?'Loading':failed.has(name)?'Retry':sources.has(name)?'On demand':'Missing',
  entry:name=>materialAssets.get(name)||sources.get(name)}
})();
const sceneMeshesReady=new Promise(resolve=>window.addEventListener('load',()=>resolve(meshResidency.start()),{once:true}));
// Explicit preloading for tools that require every bundled asset.
async function preloadBundledMeshes(){
 await sceneMeshesReady;
 await Promise.all([...bundledMeshes.keys()].map(name=>meshResidency.request(name)))
}
async function loadMeshFolder(content){await meshResidency.indexFolder(content)}
