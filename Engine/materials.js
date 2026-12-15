'use strict';
// All mesh providers register the same material slots. Embedded images can be
// shared by several bindings. A replacement belongs to exactly one channel.
const materialAssets=new Map();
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
const surfaceAnisotropy=anisotropic?Math.min(slowGPU?4:16,gl.getParameter(anisotropic.MAX_TEXTURE_MAX_ANISOTROPY_EXT)):1;
function uploadMaterialMap(image,key,id=gl.createTexture()){
 gl.bindTexture(gl.TEXTURE_2D,id);
 // Filter albedo in linear space. Normals and scalar maps are already linear data.
 gl.texImage2D(gl.TEXTURE_2D,0,key==='color'?gl.SRGB8_ALPHA8:gl.RGBA8,gl.RGBA,gl.UNSIGNED_BYTE,image);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
 if(anisotropic)gl.texParameterf(gl.TEXTURE_2D,anisotropic.TEXTURE_MAX_ANISOTROPY_EXT,surfaceAnisotropy);
 gl.generateMipmap(gl.TEXTURE_2D);return id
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
 slot.onChange?.(ch);
 revision++
}
function disposeMaterials(slots){
 for(const slot of slots)for(const ch of slot.channels)gl.deleteTexture(ch.id)
}
function materialFor(o){return materialAssets.get(o.type==='staticmesh'?o.mesh:o.components?.mesh?.shape||o.type)}
function surfaceUVs(data,stride=8){
 const result=new Float32Array(data.length/stride*2);
 for(let i=0,j=0;i<data.length;i+=stride){result[j++]=data[i+6];result[j++]=data[i+7]}
 return result
}
