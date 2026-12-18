'use strict';
// All mesh providers register the same material slots. Embedded images can be
// shared by several bindings. A replacement belongs to exactly one channel.
const materialAssets=new Map();
// Finishes supply shared values. Optional object fields override them for a single mesh.
const surfaceDefaults={blendMode:'Opaque',opacity:1,emissionColor:'#ffffff',emission:0,unlit:false};
const surfaceBlends=['Opaque','Alpha','Additive'];
function validateSurface(v){
 for(const key of Object.keys(surfaceDefaults)){
  if(!Object.hasOwn(v,key))continue;
  const value=v[key];
  if(typeof value!==typeof surfaceDefaults[key]||
   key==='blendMode'&&!surfaceBlends.includes(value)||
   key==='emissionColor'&&!/^#[0-9a-f]{6}$/i.test(value)||
   typeof value==='number'&&(!Number.isFinite(value)||value<0||value>(key==='emission'?16:1)))
   throw Error('Invalid material '+key)
 }
}
function surfaceValues(o,slot){
 const shared=slot?.effects||surfaceDefaults;
 return {
  blendMode:o.blendMode??shared.blendMode??'Opaque',
  opacity:o.opacity??shared.opacity??1,
  emission:o.emission??shared.emission??0,
  emissionColor:o.emissionColor??shared.emissionColor??'#ffffff',
  unlit:o.unlit??shared.unlit??false
 }
}
function instanceSurface(o){
 const asset=materialFor(o);
 return surfaceValues(o,asset&&(resolvedSlot(o,asset,0)?.slot||asset.slots[0]))
}
function transparentSurface(o,slot){
 return (o.blendMode??slot.effects?.blendMode??'Opaque')!=='Opaque'||(o.opacity??slot.effects?.opacity??1)<1
}
const materialChannels=[
 {key:'color',title:'Base color',sampler:'colorMap',fallback:'#ffffff',hint:'Color without lighting.'},
 {key:'normal',title:'Normal',sampler:'normalMap',fallback:'#8080ff',hint:'Tangent space, OpenGL (+Y).'},
 {key:'height',title:'Height',sampler:'heightMap',fallback:'#808080',gray:true,hint:'Grayscale. White raises the surface, black recesses it.'},
 {key:'roughness',title:'Roughness',sampler:'roughMap',fallback:'#ffffff',gray:true,hint:'Black is smooth. White is rough.'},
 {key:'occlusion',title:'Ambient occlusion',sampler:'occlusion',fallback:'#ffffff',gray:true,hint:'Black darkens indirect light. White leaves it unchanged.'},
 {key:'metallic',title:'Metallic',sampler:'metalMap',fallback:'#000000',gray:true,hint:'Black for wood and other nonmetals. White for bare metal.'}
];
function imageCanvas(width,height){
 const c=document.createElement('canvas');c.width=width;c.height=height;return c
}
function grayImage(image,component){
 const c=imageCanvas(image.naturalWidth||image.width,image.naturalHeight||image.height),ctx=c.getContext('2d');
 ctx.drawImage(image,0,0);
 const pixels=ctx.getImageData(0,0,c.width,c.height),a=pixels.data;
 for(let i=0;i<a.length;i+=4){
  const value=component==null ? .2126*a[i]+.7152*a[i+1]+.0722*a[i+2]:a[i+component];
  a[i]=a[i+1]=a[i+2]=value;a[i+3]=255
 }
 ctx.putImageData(pixels,0,0);return c
}
const anisotropic=gl.getExtension('EXT_texture_filter_anisotropic');
const maxAnisotropy=anisotropic?gl.getParameter(anisotropic.MAX_TEXTURE_MAX_ANISOTROPY_EXT):1;
const filterCache=new WeakMap();
let colorFilter=gl.LINEAR_MIPMAP_LINEAR,filterAnisotropy=1;
function prepareTextureFilters(){
 const {textureFilter,textureAnisotropy}=imageQuality;
 colorFilter=textureFilter==='Pixel art'?gl.NEAREST_MIPMAP_LINEAR:
  textureFilter==='Bilinear'?gl.LINEAR_MIPMAP_NEAREST:gl.LINEAR_MIPMAP_LINEAR;
 filterAnisotropy=Math.min(maxAnisotropy,parseInt(textureAnisotropy,10)||(slowGPU?4:16))
}
// Apply changes lazily to bound textures, including replacement maps and
// transient canvas artwork. Keep depth, lookup and render targets independent.
function bindSurfaceTexture(id,color=true){
 gl.bindTexture(gl.TEXTURE_2D,id);
 const min=color?colorFilter:gl.LINEAR_MIPMAP_LINEAR;
 const pixel=min===gl.NEAREST_MIPMAP_LINEAR;
 const level=pixel?1:filterAnisotropy;
 const old=filterCache.get(id);
 if(old?.min===min&&old.level===level)return;
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,min);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,pixel?gl.NEAREST:gl.LINEAR);
 if(anisotropic)gl.texParameterf(gl.TEXTURE_2D,anisotropic.TEXTURE_MAX_ANISOTROPY_EXT,level);
 filterCache.set(id,{min,level})
}
function uploadMaterialMap(image,key,id=gl.createTexture()){
 bindSurfaceTexture(id,key==='color');
 // Filter albedo in linear space. Normals and scalar maps are already linear data.
 gl.texImage2D(gl.TEXTURE_2D,0,key==='color'?gl.SRGB8_ALPHA8:gl.RGBA8,gl.RGBA,gl.UNSIGNED_BYTE,image);
 gl.generateMipmap(gl.TEXTURE_2D);
 textureBudget.allocate(id,image.naturalWidth||image.width,image.naturalHeight||image.height,Infinity);
 return id
}
function materialSlot({title,prefix,images,notes={},files={},onChange,guide}){
 const channels=materialChannels.map(info=>{
  const original=images[info.key];
  let image=original;
  if(!image){
   image=imageCanvas(1,1);
   const ctx=image.getContext('2d');ctx.fillStyle=info.fallback;ctx.fillRect(0,0,1,1)
  }
  const label=notes[info.key]||(original?'Original map':'Neutral default');
  return {...info,file:files[info.key]||prefix+'-'+info.key+'.png',original:image,image,
   label,source:label,dirty:false,id:uploadMaterialMap(image,info.key)}
 });
 return {title,channels,guide,uvSets:[],onChange}
}
function setMaterialMap(slot,ch,image,label,dirty){
 uploadMaterialMap(image,ch.key,ch.id);
 ch.image=image;ch.label=label;ch.dirty=dirty;
 invalidateProbes();
 slot.onChange?.(ch);
 revision++
}
function disposeMaterials(slots){
 for(const slot of slots)for(const ch of slot.channels){textureBudget.release(ch.id);gl.deleteTexture(ch.id)}
}
function materialFor(o){return materialAssets.get(o.type==='staticmesh'?o.mesh:o.components?.mesh?.shape||o.type)}
function surfaceUVs(data,stride=8){
 const result=new Float32Array(data.length/stride*2);
 for(let i=0,j=0;i<data.length;i+=stride){result[j++]=data[i+6];result[j++]=data[i+7]}
 return result
}
