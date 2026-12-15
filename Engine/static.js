'use strict';
// Static GLBs use the existing glTF reader with a separate material pass.
const staticMeshes=new Map(),staticInstances=[];
let staticDraws=0,staticVertices=0;
const meshFilename=n=>typeof n==='string'&&/^[a-z0-9][a-z0-9 _.-]{0,55}\.glb$/i.test(n);
function meshSize(o){
 if(o.type==='player'||o.type==='target')return catalog[o.type][2].map(v=>v*visualScale(o));
 return o.components?.mesh?catalog[o.components.mesh.shape][2]:o.type==='staticmesh'?staticMeshes.get(o.mesh)?.size||o.size:catalog[o.type][2]}
const surfaceProgram=gl.createProgram();
function staticShader(kind,source){
 const shader=gl.createShader(kind);
 gl.shaderSource(shader,'#version 300 es\nprecision highp float;\n'+source);
 gl.compileShader(shader);
 if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
 gl.attachShader(surfaceProgram,shader)
}
staticShader(gl.VERTEX_SHADER,`
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in vec2 uv;
layout(location=3) in float ambient;
layout(location=4) in vec3 paint;
out vec3 painted;out float cavity;
layout(location=5) in mat4 instancePose;
uniform bool instanced;uniform mat4 model;
uniform vec3 eye,R,U,F;
uniform vec3 clipParams;uniform vec2 proj;
out vec3 N,P,edge;
out vec2 st;
void main(){
 mat4 pose=instanced?instancePose:model;
 P=(pose*vec4(position,1)).xyz;
 N=transpose(inverse(mat3(pose)))*normal;
 painted=paint;cavity=ambient;st=uv;edge=vec3(0);edge[gl_VertexID%3]=1.;
 vec3 d=P-eye;float z=dot(d,F);
 gl_Position=vec4(dot(d,R)*proj.x,dot(d,U)*proj.y,clipParams.x*z+clipParams.y,mix(z,1.,clipParams.z));
}`);
staticShader(gl.FRAGMENT_SHADER,`
${shadowSampling}
in vec3 N,P,edge;
in vec2 st;
out vec4 pixel;
in vec3 painted;in float cavity;uniform bool receives,cover;
uniform sampler2D colorMap,normalMap,roughMap,metalMap,occlusion,heightMap;
uniform float relief;
uniform vec3 F,eye,light,env,base;
uniform vec4 factors;
uniform int style;
uniform bool overlay;
// GGX distribution, Schlick Fresnel and Smith visibility.
vec3 shade(vec3 n,vec3 v,vec3 l,vec3 color,float metal,float rough){
 vec3 h=normalize(l+v);
 float nl=max(0.,dot(n,l)),nv=max(.001,dot(n,v)),nh=max(0.,dot(n,h));
 float a=rough*rough,k=(rough+1.)*(rough+1.)/8.;
 float d=a*a/pow(nh*nh*(a*a-1.)+1.,2.);
 vec3 f=mix(vec3(.04),color,metal);
 f+=(1.-f)*pow(1.-clamp(dot(v,h),0.,1.),5.);
 float g=1./(4.*mix(nl,1.,k)*mix(nv,1.,k));
 return nl*((1.-f)*(1.-metal)*color+f*d*g);
}
vec3 toDisplay(vec3 c){
 return mix(12.92*c,1.055*pow(max(c,vec3(0)),vec3(1./2.4))-.055,step(vec3(.0031308),c));
}
void main(){
 vec3 n=normalize(N),v=clipParams.z>.5?-F:normalize(eye-P);
 if(dot(n,v)<0.)n=-n;
 vec3 color=texture(colorMap,st).rgb*base*painted;
 if(cover)color=mix(color,vec3(.71,.8,.93),smoothstep(.45,.91,n.y));
 vec2 mr=vec2(texture(roughMap,st).r,texture(metalMap,st).r);
 float rough=clamp(mr.x*factors.x,.17,1.),metal=mr.y*factors.y;
 float ao=mix(1.,texture(occlusion,st).r,factors.w);
 vec3 local=texture(normalMap,st).xyz*2.-1.;
 vec3 x=dFdx(P),y=dFdy(P);
 vec2 a=dFdx(st),b=dFdy(st);
 float det=a.x*b.y-b.x*a.y;
 vec3 t=(x*b.y-y*a.y)*sign(det);
 t-=n*dot(t,n);
 if(length(t)>.0000000001){
  t=normalize(t);
  vec3 bit=cross(n,t)*sign(dot(cross(n,t),(y*a.x-x*b.x)*sign(det)));
  n=normalize(n*local.z+factors.z*(local.x*t-local.y*bit));
 }
 // Use the independent height field for fine relief, including oblique views.
 float height=texture(heightMap,st).r;
 vec3 face=normalize(cross(x,y));
 vec3 gradient=cross(y,face)*dFdx(height)+cross(face,x)*dFdy(height);
 n=normalize(n-gradient*(.0035*relief/max(1e-10,length(cross(x,y)))));
 vec3 sun=sunVector;
 float visibility=style==0&&receives?sunlightAt(P,normalize(N)):1.;
 float ambientVisibility=ao*screenOcclusion(P-eye,face);
 vec3 lit=shade(n,v,sun,color,metal,rough)*1.25*visibility*sunRadiance+
    skyFill(n)*color*(1.-metal)*ambientVisibility+
    environmentSpecular(n,v,color,metal,rough,ambientVisibility);
 for(int i=0;i<lightCount;i++){
  vec3 d=lightPosition[i].xyz-P;
  lit+=shade(n,v,d/max(.001,length(d)),color,metal,rough)*localEnergy(i,d);
 }
 vec3 c=lit*cavity;
 c=sceneDisplay(mix(c,hazeColor(),1.-exp(-env.z*max(0.,length(eye-P)-2.))));
 if(style==1)c=toDisplay(color);
 if(style==2)c=vec3(.45,.49,.55)*(.48+.83*max(0.,dot(sun,normalize(N)))+.17*normalize(N).y);
 vec3 e=smoothstep(vec3(0),max(fwidth(edge),vec3(.000001))*.9,edge);
 float mask=min(e.x,min(e.y,e.z));
 if(style==3)c=mix(vec3(.56,.89,.82),vec3(.095,.117,.147),mask);
 else if(overlay)c=mix(vec3(.04,.19,.2),c,mask);
 pixel=vec4(c,1);
}`);
gl.linkProgram(surfaceProgram);
if(!gl.getProgramParameter(surfaceProgram,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(surfaceProgram));
const surfaceLoc=name=>gl.getUniformLocation(surfaceProgram,name);

async function loadStatic(bytes,name){
 if(!meshFilename(name)||bytes.byteLength>32*1024*1024)throw Error('Use a simple .glb filename and a file under 32 MB');
 const {doc,start,meshes,transforms,triangleCount}=parseRig(bytes,true);
 const textures=new Map(),slots=new Map(),parts=[],lo=[Infinity,Infinity,Infinity],hi=lo.map(v=>-v);
 function dispose(){
  for(const t of textures.values())t.image?.close();
  disposeMaterials(slots.values());
  for(const part of parts)gl.deleteBuffer(part.buf)
 }
 async function map(ref,normal=false){
  const key=ref?.index??(normal?-2:-1);
  if(textures.has(key))return textures.get(key);
  const t={};textures.set(key,t);
  if(ref){
   const image=doc.images?.[doc.textures?.[key]?.source],view=doc.bufferViews[image?.bufferView];
   if(!view||ref.texCoord||!['image/png','image/jpeg'].includes(image.mimeType))throw Error('Use embedded PNG/JPEG textures on UV0');
   const data=new Uint8Array(bytes,start+(view.byteOffset||0),view.byteLength);
   t.image=await createImageBitmap(new Blob([data],{type:image.mimeType}),{colorSpaceConversion:'none'});
   if(t.image.width>4096||t.image.height>4096)throw Error('Use maps up to 4096 px')
  }
  return t
 }
 try{
  for(const m of meshes)for(const v of m.coords)for(let j=0;j<3;j++){lo[j]=Math.min(lo[j],v[j]);hi[j]=Math.max(hi[j],v[j])}
  const size=hi.map((v,i)=>Math.max(.001,v-lo[i])),center=mix(lo,hi,.5);center[1]=lo[1];
  if(!size.every(v=>Number.isFinite(v)&&v<=10000)||!triangleCount)throw Error('Invalid mesh bounds');
  for(const m of meshes){
   const {material,uv,normals}=m.surface,pbr=material.pbrMetallicRoughness||{};
   if(material.alphaMode&&material.alphaMode!=='OPAQUE')throw Error('Only opaque meshes are supported');
   const M=transforms[m.i],axes=[0,4,8].map(i=>M.slice(i,i+3));
   const cof=axes.map((_,i)=>cross(axes[(i+1)%3],axes[(i+2)%3]));
   const sign=Math.sign(dot(cof[0],axes[0]));
   const data=new Float32Array(m.idx.length*8);
   let flat;
   m.idx.forEach((i,j)=>{
    if(!normals&&j%3===0){const [a,b,c]=m.idx.slice(j,j+3).map(k=>m.coords[k]);flat=unit(cross(sub(b,a),sub(c,a)))}
    const n=normals?unit(cof.reduce((v,x,k)=>add(v,mul(x,normals[i][k]*sign)),[0,0,0])):flat;
    data.set([...sub(m.coords[i],center),...n,...(uv?uv[i]:[0,0])],j*8)
   });
   const key=doc.materials?.indexOf(material)??-1;
   if(!slots.has(key)){
    const color=(await map(pbr.baseColorTexture)).image,normal=(await map(material.normalTexture,true)).image;
    const orm=(await map(pbr.metallicRoughnessTexture)).image,ao=(await map(material.occlusionTexture)).image;
    const heightRef=material.extras?.heightTexture;
    const height=Number.isInteger(heightRef?.index)?(await map(heightRef)).image:null;
    const images={color,normal,height,roughness:orm&&grayImage(orm,1),metallic:orm&&grayImage(orm,2),occlusion:ao&&grayImage(ao,0)};
    slots.set(key,materialSlot({title:material.name||'Surface '+(slots.size+1),prefix:name.slice(0,-4)+'-slot'+(key+1),images,
     guide:'Use the UV guide for this material. Packed glTF maps are split into editable grayscale channels.'}))
   }
   const slot=slots.get(key);
   if(uv)slot.uvSets.push(surfaceUVs(data));
   const buf=gl.createBuffer();
   gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
   parts.push({buf,data,slot,count:m.idx.length,name:material.name||'Surface',base:(pbr.baseColorFactor||[1,1,1]).slice(0,3),
    factors:[pbr.roughnessFactor??1,pbr.metallicFactor??1,material.normalTexture?.scale??1,material.occlusionTexture?.strength??1]})
  }
  staticMeshes.get(name)?.dispose();
  const asset={name,slots:[...slots.values()],size,parts,dispose,triangleCount,bytes};
  staticMeshes.set(name,asset);materialAssets.set(name,asset);
 }catch(err){dispose();throw err}

}
function staticDistance(object,matrix){
 return hypot(eye[0]-matrix[12],eye[1]-matrix[13],eye[2]-matrix[14])/Math.max(...object.scale)
}
// Camera passes share one visibility list. Light-space passes retain offscreen casters.
let visibleMeshes=[];
function collectVisibleMeshes(){
 visibleMeshes=[];
 for(const entry of staticInstances){
  const {object,matrix,batchInfo}=entry,asset=materialFor(object);
  if(!asset)continue;
  for(const chunk of batchInfo?.chunks||[null]){
   const center=chunk?.center||object.pos;
   const radius=chunk?.radius??hypot(...meshSize(object).map((n,i)=>n*object.scale[i]));
   const delta=sub(center,eye),z=dot(delta,F),extent=parallel?1:z;
   if(z+radius<0||z-radius>(isEditor()?lens.far:100))continue;
   if(Math.abs(dot(delta,R))*fx>extent+radius*(parallel?fx:hypot(1,fx))||
      Math.abs(dot(delta,U))*fy>extent+radius*(parallel?fy:hypot(1,fy)))continue;
   const distance=parallel?lens.width:chunk?hypot(...delta):staticDistance(object,matrix);
   const far=asset.coarse&&distance>(['grass','pebble'].includes(object.type)?13:28);
   visibleMeshes.push({object,matrix,batchInfo:chunk,parts:far?asset.coarse:asset.partsAt?.(distance)||asset.parts})
  }
 }
}
function drawStatics(){
 staticDraws=staticVertices=0;
 if(!staticInstances.length)return 0;
 let count=0;
 gl.useProgram(surfaceProgram);
 for(const [k,v] of Object.entries({eye,R,U,F,env:[p.sun,1,atmosphere?.fog||0]}))gl.uniform3fv(surfaceLoc(k),v);
 gl.uniform3fv(surfaceLoc('clipParams'),clipParams);gl.uniform2f(surfaceLoc('proj'),fx,fy);
 gl.uniform1i(surfaceLoc('style'),isEditor()?viewStyle:0);
 gl.uniform1i(surfaceLoc('overlay'),isEditor()&&showEdges);
 materialChannels.forEach((ch,i)=>gl.uniform1i(surfaceLoc(ch.sampler),i));
 for(const {object,matrix,batchInfo,parts} of visibleMeshes){
  const asset=materialFor(object);
  if(!asset)continue;
  gl.uniform1i(surfaceLoc('instanced'),!!batchInfo);
  gl.uniformMatrix4fv(surfaceLoc('model'),false,matrix);
  gl.uniform1f(surfaceLoc('relief'),object.relief??1);

  for(const part of parts){
   const assigned=resolvedSlot(object,asset,asset.slots.indexOf(part.slot)),surface=assigned||part;
   gl.uniform1i(surfaceLoc('receives'),object.components.renderer.receive);
   gl.uniform1i(surfaceLoc('cover'),object.components.renderer.snow);
   gl.uniform3fv(surfaceLoc('base'),surface.base);
   const [r,m,n,a]=surface.factors;
   gl.uniform4f(surfaceLoc('factors'),r*(object.roughness??1),m,n*(object.bump??1),a);
   surface.slot.channels.forEach((t,i)=>{gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,t.id)});
   gl.bindBuffer(gl.ARRAY_BUFFER,part.buf);
   const stride=part.stride||32;
   for(let i=0;i<3;i++){gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,i===2?2:3,gl.FLOAT,false,stride,12*i)}
   if(stride===44&&!assigned){gl.enableVertexAttribArray(4);gl.vertexAttribPointer(4,3,gl.FLOAT,false,stride,32)}
   else{gl.disableVertexAttribArray(4);gl.vertexAttrib3f(4,1,1,1)}
   if(stride===36){gl.enableVertexAttribArray(3);gl.vertexAttribPointer(3,1,gl.FLOAT,false,stride,32)}
   else{gl.disableVertexAttribArray(3);gl.vertexAttrib1f(3,1)}
   drawMeshInstances(part.count,batchInfo);count+=part.count*(batchInfo?.count||1);staticDraws++
  }
 }
 gl.disableVertexAttribArray(2);gl.disableVertexAttribArray(3);gl.disableVertexAttribArray(4);gl.activeTexture(gl.TEXTURE0);gl.useProgram(program);
 staticVertices=count;return count
}
