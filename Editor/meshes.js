'use strict';
const bundledMeshes=new Map([['Spruce.glb',spruceGLB],['Metal Sphere.glb',metalSphereGLB]]);
const isBundledMesh=name=>Array.from(bundledMeshes.keys()).some(key=>key.toLowerCase()===name.toLowerCase());
function placeMesh(name,pt){
 const asset=staticMeshes.get(name);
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
 el.innerHTML='<h4>'+esc(o.mesh)+'</h4><div class="muted">'+(asset?asset.triangleCount+' triangles / '+asset.parts.length+' surfaces':'Missing file. Link project or reimport.')+'</div>';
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
  if(staticMeshes.has(name)&&!confirm('Update every instance of '+name+'?'))return;
  await loadStatic(await file.arrayBuffer(),name);
  if(projectDir)await loadProjectMaterials(projectDir,[staticMeshes.get(name)]);
  rebuild();refresh();folder='Meshes';$('#query').value='';library();
  if(projectDir&&confirm('Write Content/Meshes/'+name+'? This replaces any existing file with that name.')){
   await projectDir.getDirectoryHandle('Meshes',{create:true});await writeContent('Meshes',name,file);
   toast('Saved mesh in Content/Meshes')
  }else toast('Mesh available for this session. Link a project and reimport to save.')
 }catch(err){toast('Mesh import failed. '+err.message)}
};
async function loadMeshFolder(content){
 let directory;
 try{directory=await content.getDirectoryHandle('Meshes')}catch(e){if(e.name==='NotFoundError')return;throw e}
 for await(const [name,entry] of directory.entries()){
  if(entry.kind!=='file'||!meshFilename(name)||isBundledMesh(name))continue;
  try{
   const f=await entry.getFile();
   if(f.size<=32*1024*1024)await loadStatic(await f.arrayBuffer(),name)
  }catch(err){toast(name+' / '+err.message)}
 }
 rebuild();refresh();library()
}
const bundledMeshesReady=new Promise(resolve=>window.addEventListener('load',async()=>{
 try{
  for(const [name,encoded] of bundledMeshes){
   try{await loadStatic(Uint8Array.from(atob(encoded),c=>c.charCodeAt(0)).buffer,name)}
   catch(e){toast(name+' failed. '+e.message);console.error(e)}
  }
  rebuild();refresh();library()
 }finally{resolve()}
}));
