'use strict';
// Install here so existing project launchers also get the diagnostics menu.
const diagnosticViews=[
 ['Lighting only','Neutral grey · scene lights and occlusion'],
 ['Shadows','Directional shadow · black blocked / white visible or disabled'],
 ['Occlusion','Material and screen AO · white open · screen AO needs perspective and Post Process'],
 ['World normals','Red X · green Y · blue Z · includes normal and relief maps'],
 ['Roughness','Black smooth → white rough · effective shading value'],
 ['Metallic','Black dielectric → white metal'],
 ['Emission','Before bloom · compressed intensity · includes panels and FX'],
 ['Mip levels','Estimated color mip · grey unmapped · terrain uses base layer'],
 ['Overdraw','Geometry layers · dark red 1 → orange 8 → yellow 24+ · includes hidden faces and FX quads'],
 ['Shadow coverage','Green detail · blue world · red outside · grey disabled or excluded'],
 ['Contact shadows','Darker = stronger contact · white clear or disabled'],
 ['Indirect light','Sky fill and local bounce · before receiver color and AO'],
 ['Reflections','Environment on a white metal surface · uses scene roughness'],
 ['Probe coverage','Mint and violet show the two active probe volumes · dark outside or blocked']
];
const diagnosticLegend=document.createElement('div');
diagnosticLegend.id='diagnosticLegend';
diagnosticLegend.hidden=true;
$('#view').append(diagnosticLegend);
const diagnosticGroup=document.createElement('optgroup');
diagnosticGroup.label='Diagnostics';
diagnosticViews.forEach(([name,hint],i)=>{
 const option=new Option(name,String(4+i));
 option.title=hint;diagnosticGroup.append(option)
});
$('#viewStyle').append(diagnosticGroup);
$('#viewStyle').title='Viewport shading · F3 for performance';
function setViewStyle(style){
 viewStyle=style;
 $('#viewStyle').value=String(style);
 $('#viewStyle').blur();
 $('#showEdges').disabled=style>=3;
 $('#showEdges').classList.toggle('on',showEdges&&style<3);
 $('#showEdges').setAttribute('aria-pressed',String(showEdges&&style<3));
 const entry=diagnosticViews[style-4];
 diagnosticLegend.hidden=!entry;
 diagnosticLegend.replaceChildren();
 if(entry){
  const title=document.createElement('strong');
  title.textContent=entry[0];
  diagnosticLegend.append(title,entry[1]);
  if(style===11){
   ['#2161ff','#0fe6ff','#33db57','#ffd41a','#ff520d','#f51f91'].forEach((color,i)=>{
    const key=document.createElement('span');
    key.style.borderColor=color;key.textContent=i===5?'5+':String(i);
    diagnosticLegend.append(key)
   })
  }
  diagnosticLegend.append(' · F3 stats · 6 lit')
 }
 revision++
}
function toggleEdges(){
 if(viewStyle>=4)return;
 if(viewStyle===3)setViewStyle(2);
 showEdges=!showEdges;
 $('#showEdges').classList.toggle('on',showEdges);
 $('#showEdges').setAttribute('aria-pressed',String(showEdges));
 revision++
}
$('#viewStyle').onchange=e=>setViewStyle(+e.target.value);
$('#showEdges').onclick=toggleEdges;

const matDialog=$('#material'),matCanvas=$('#matImage'),matView=$('#matView');
let matZoom=1,matX=0,matY=0,matDrag=null,matAsset,matSlot,matChannel;
function paintMaterialThumb(canvas,asset){
 if(asset.finish){const ctx=canvas.getContext('2d');ctx.fillStyle=asset.params.color;ctx.fillRect(0,0,canvas.width,canvas.height);return}
 const image=asset.slots[0].channels[0].image;
 canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height)
}
function drawGuide(ctx,slot){
 const {width:w,height:h}=ctx.canvas;
 ctx.strokeStyle='#53ffe0';ctx.lineWidth=Math.max(.65,w/2100);
 for(const uv of slot.uvSets){
  ctx.beginPath();
  for(let i=0;i<uv.length;i+=6){
   ctx.moveTo(w*uv[i],h*uv[i+1]);ctx.lineTo(w*uv[i+2],h*uv[i+3]);
   ctx.lineTo(w*uv[i+4],h*uv[i+5]);ctx.closePath()
  }
  ctx.stroke()
 }
}
function mapSize(slot,ch){
 let image=ch.image;
 if(image.width===1&&image.height===1)image=slot.channels.find(t=>t.image.width>1)?.image;
 return [image?.naturalWidth||image?.width||1024,image?.naturalHeight||image?.height||1024]
}
function drawMaterial(){
 const [w,h]=mapSize(matSlot,matChannel);
 matCanvas.width=w;matCanvas.height=h;
 const ctx=matCanvas.getContext('2d');
 ctx.drawImage(matChannel.image,0,0,w,h);
 if($('#matUV').checked)drawGuide(ctx,matSlot);
 $('#matSize').textContent=w+' x '+h;
 $('#matStatus').textContent=matChannel.label;
 $('#matHint').textContent=matChannel.hint+' '+matSlot.guide;
 $('#matPath').textContent='Shared by all instances. '+(projectDir?'':'Link project to save. ')+'Materials/'+matChannel.file;
 $('#matSave').disabled=!projectDir||mode!=='edit';
 $('#matTemplate').disabled=$('#matUV').disabled=!matSlot.uvSets.length;
 positionTexture()
}
function positionTexture(){
 const width=matCanvas.width*matZoom,height=matCanvas.height*matZoom;
 matX=clamp(matX,30-width,matView.clientWidth-30);
 matY=clamp(matY,30-height,matView.clientHeight-30);
 Object.assign(matCanvas.style,{width:width+'px',height:height+'px',transform:'translate('+matX+'px,'+matY+'px)'})
}
function fitTexture(actual=false){
 const w=matView.clientWidth,h=matView.clientHeight;
 matZoom=actual?1:Math.min(w/matCanvas.width,h/matCanvas.height)*.94;
 matX=(w-matCanvas.width*matZoom)/2;matY=(h-matCanvas.height*matZoom)/2;
 positionTexture()
}
function openMaterial(asset){
 matAsset=asset;finishControls(asset);
 const menu=$('#matSlot');
 menu.replaceChildren(...asset.slots.map((s,i)=>new Option(s.title+' / '+(i+1),i)));
 menu.hidden=asset.slots.length===1;
 $('#matAsset').textContent=asset.name+' / Shared material';
 $('#matImport').disabled=$('#matDefault').disabled=mode!=='edit';
 $('#matUV').checked=false;
 matDialog.showModal();menu.onchange()
}
$('#matSlot').onchange=()=>{
 matSlot=matAsset.slots[+$('#matSlot').value];
 $('#matTitle').textContent=matSlot.title;
 $('#matChannel').replaceChildren(...matSlot.channels.map(ch=>new Option(ch.title,ch.key)));
 $('#matChannel').onchange()
};
$('#matChannel').onchange=()=>{
 matChannel=matSlot.channels[$('#matChannel').selectedIndex];
 const [w,h]=mapSize(matSlot,matChannel);
 const resize=w!==matCanvas.width||h!==matCanvas.height;
 drawMaterial();if(resize||matChannel.key==='color')fitTexture()
};
$('#matClose').onclick=()=>matDialog.close();
matDialog.addEventListener('close',()=>{if(matAsset?.finish&&mode==='edit')properties()});
$('#matUV').onchange=drawMaterial;
$('#matFit').onclick=()=>fitTexture();
$('#matActual').onclick=()=>fitTexture(true);
matView.onwheel=e=>{
 e.preventDefault();
 const rect=matView.getBoundingClientRect(),x=e.clientX-rect.left,y=e.clientY-rect.top;
 const next=clamp(matZoom*exp(-.0015*e.deltaY),.025,16);
 matX=x-(x-matX)*next/matZoom;matY=y-(y-matY)*next/matZoom;
 matZoom=next;positionTexture()
};
matCanvas.onpointerdown=e=>{
 matCanvas.setPointerCapture(e.pointerId);matDrag=[e.clientX-matX,e.clientY-matY]
};
matCanvas.onpointermove=e=>{
 if(!matDrag)return;
 matX=e.clientX-matDrag[0];matY=e.clientY-matDrag[1];positionTexture()
};
matCanvas.onlostpointercapture=()=>matDrag=null;
function materialPNG(slot,ch,guide=false){
 const canvas=imageCanvas(...mapSize(slot,ch)),ctx=canvas.getContext('2d');
 if(guide)drawGuide(ctx,slot);else ctx.drawImage(ch.image,0,0,canvas.width,canvas.height);
 return new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('PNG export failed')),'image/png'))
}
async function exportMaterial(guide){
 try{
  const a=document.createElement('a');
  a.download=guide?matChannel.file.replace(/\.png$/,'-UV.png'):matChannel.file;
  a.href=URL.createObjectURL(await materialPNG(matSlot,matChannel,guide));a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),5000)
 }catch(e){$('#matStatus').textContent=e.message}
}
$('#matTemplate').onclick=()=>exportMaterial(true);
$('#matExport').onclick=()=>exportMaterial(false);
function previewMap(slot,ch,image,label){
 setMaterialMap(slot,ch,image,label+' / Session only',true);
 if(matDialog.open&&ch===matChannel){drawMaterial();fitTexture()}
 if(ch.key==='color')library()
}
async function readMaterialMap(file,ch){
 if(file.size>32*1024*1024||!/^image\/(png|jpeg|webp)$/.test(file.type))throw Error('Use PNG, JPEG or WebP up to 32 MB.');
 const image=new Image(),url=URL.createObjectURL(file);
 try{
  image.src=url;await image.decode();
  if(Math.max(image.naturalWidth,image.naturalHeight)>4096)throw Error('Map exceeds 4096 px per side.');
  return ch.gray?grayImage(image):image
 }finally{URL.revokeObjectURL(url)}
}
$('#matImport').onclick=()=>$('#matFile').click();
$('#matFile').onchange=async e=>{
 const file=e.target.files[0],slot=matSlot,ch=matChannel;if(!file)return;
 e.target.value='';
 try{previewMap(slot,ch,await readMaterialMap(file,ch),file.name)}
 catch(err){$('#matStatus').textContent=err.message}
};
$('#matDefault').onclick=()=>previewMap(matSlot,matChannel,matChannel.original,matChannel.source);
async function loadProjectMaterials(content,assets=materialAssets.values(),refreshLibrary=true){
 const entries=Array.from(assets).flatMap(asset=>asset.slots.flatMap(slot=>slot.channels.map(ch=>({slot,ch}))));
 const keep=entries.some(({ch})=>ch.dirty)&&confirm('Keep unsaved material edits? Cancel to load saved maps instead.');
 let folder;
 try{folder=await content.getDirectoryHandle('Materials')}catch(e){if(e.name!=='NotFoundError')throw e}
 for(const {slot,ch} of entries){
  if(content!==projectDir)return;
  if(ch.dirty&&keep)continue;
  let image=ch.original,label=ch.source;
  if(folder)try{
   const file=await (await folder.getFileHandle(ch.file)).getFile();
   image=await readMaterialMap(file,ch);label='Loaded / '+ch.file
  }catch(e){if(e.name!=='NotFoundError')toast(ch.file+' / '+e.message)}
  if(content===projectDir&&image!==ch.image)setMaterialMap(slot,ch,image,label,false)
 }
 if(refreshLibrary)library()
}
$('#matSave').onclick=async()=>{
 const button=$('#matSave'),content=projectDir,ch=matChannel,source=ch.image;
 if(!content||mode!=='edit')return;
 button.disabled=true;
 try{
  const data=await materialPNG(matSlot,ch);
  const folder=await content.getDirectoryHandle('Materials',{create:true});
  let file;
  try{file=await folder.getFileHandle(ch.file)}catch(e){if(e.name!=='NotFoundError')throw e}
  if(file&&!confirm('Replace Content/Materials/'+ch.file+' for every instance?'))return;
  file??=await folder.getFileHandle(ch.file,{create:true});
  const stream=await file.createWritable();
  await stream.write(data);await stream.close();
  if(source===ch.image){ch.dirty=false;ch.label='Saved / '+ch.file;if(matChannel===ch)drawMaterial()}
 }catch(e){$('#matStatus').textContent='Save failed. '+e.message}
 finally{if(matChannel===ch)button.disabled=false}
};
function surfaceControls(el,settings,values,instance,save,locked=false,targets=[settings]){
 const panel=control(el,'details','');panel.className='surfaceOptions';
 control(panel,'summary',instance?'Instance effects':'Shared mesh effects');
 const disabled=locked||mode!=='edit';
 for(const [key,label] of [['blendMode','Blend'],['opacity','Opacity'],['emissionColor','Emission tint'],['emission','Emission'],['unlit','Unlit']]){
  const row=control(panel,'label',label),v=values[key]??surfaceDefaults[key];
  const input=control(row,key==='blendMode'?'select':'input','');
  if(key==='blendMode'){
   for(const blend of surfaceBlends)input.add(new Option(blend,blend));
   input.value=v
  }else if(typeof v==='boolean'){input.type='checkbox';input.checked=v}
  else if(typeof v==='string'){input.type='color';input.value=v}
  else Object.assign(input,{type:'number',min:0,max:key==='opacity'?1:16,step:.05,value:v});
  input.disabled=disabled;
  if(instance&&targets.length>1)markMixed(input,targets.map(item=>instanceSurface(item)[key]));
  input.onchange=()=>{
   if(input.type==='number'&&!Number.isFinite(input.valueAsNumber)){input.value=settings[key]??v;return}
   const value=input.type==='checkbox'?input.checked:input.type==='number'?clamp(input.valueAsNumber,0,+input.max):input.value;
   if(input.type==='number')input.value=value;
   if(instance)mutate(()=>{for(const target of targets)target[key]=value});
   else{settings[key]=value;save()}
  };
  if(instance&&targets.some(target=>Object.hasOwn(target,key))){
   const reset=action(row,'↶',()=>mutate(()=>{for(const target of targets)delete target[key]}));
   reset.title='Inherit '+label.toLowerCase();reset.disabled=disabled
  }
 }
 control(panel,'p',instance?'Overrides affect all mesh slots. Inherited values show slot 1.':'Affects meshes using this finish. Alpha and Additive use base texture alpha.')
}
function materialInspector(o,asset,targets=[o],host=null){
 const el=document.createElement('div');
 if(host)host.append(el);else $('#properties h4').before(el);
 const button=document.createElement('button');button.id='openMaterial';
 button.textContent=asset.slots[0].title+' / View material';
 button.onclick=()=>{
 const slot=resolvedSlot(o,asset,0)?.slot;
 if(!slot)return openMaterial(asset);
 const src=materialAssets.get(o.materials[0].asset);openMaterial(src);
 $('#matSlot').value=o.materials[0].index;$('#matSlot').onchange()
};
 if(targets.every(item=>materialFor(item)===asset&&equalSetting(item.materials?.[0],o.materials?.[0])))el.append(button);
 surfaceControls(el,o,instanceSurface(o),true,null,o.locked,targets);
 for(const [key,label] of [['bump','Normal strength'],['relief','Height strength'],['roughness','Roughness scale']]){
  const row=document.createElement('label'),control=document.createElement('input'),value=document.createElement('span');
  row.className='meshSlider';row.append(label,value,control);el.append(row);
  Object.assign(control,{type:'range',min:key==='roughness' ? .1 : 0,max:key==='relief'?4:2,step:.05,value:o[key]??1,disabled:o.locked});
  control.dataset.material=key;
  value.textContent=targets.some(item=>(item[key]??1)!==+control.value)?'Mixed':Number(control.value).toFixed(2);
  let before;
  control.oninput=()=>{before??=copy(scene);for(const target of targets)target[key]=+control.value;value.textContent=o[key].toFixed(2);revision++};
  control.onchange=()=>{if(before)commit(before);before=null}
 }
}
