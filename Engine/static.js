'use strict';
// Static GLBs use the existing glTF reader with a separate material pass.
const staticMeshes=new Map(),staticInstances=[];
let staticDraws=0,staticVertices=0;
const meshFilename=n=>typeof n==='string'&&/^[a-z0-9][a-z0-9 _.-]{0,55}\.glb$/i.test(n);
function meshSize(o){
 if(o.type==='player'||o.type==='target')return catalog[o.type][2].map(v=>v*visualScale(o));
 return o.components?.mesh?catalog[o.components.mesh.shape][2]:o.type==='staticmesh'?staticMeshes.get(o.mesh)?.size||o.size:catalog[o.type][2]}
const surfaceReady=startupProfile.span('Mesh shader submission');
const surfaceProgram=gl.createProgram();
function staticShader(kind,source){
 attachSceneShader(surfaceProgram,kind,source)
}
staticShader(gl.VERTEX_SHADER,`
${climate.vertex}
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
 P=branchWorld(pose,position);
 N=transpose(inverse(mat3(pose)))*normal;
 painted=paint;cavity=ambient;st=uv;edge=vec3(0);edge[gl_VertexID%3]=1.;
 vec3 d=P-eye;float z=dot(d,F);
 gl_Position=vec4(dot(d,R)*proj.x,dot(d,U)*proj.y,clipParams.x*z+clipParams.y,mix(z,1.,clipParams.z));
}`);
staticShader(gl.FRAGMENT_SHADER,`
${shadowSampling}
${diagnosticShader}
in vec3 N,P,edge;
in vec2 st;
layout(location=0) out vec4 pixel;
layout(location=1) out vec4 bloomMask;
in vec3 painted;in float cavity;uniform bool receives,cover,living;uniform float branchSnow;
uniform sampler2D colorMap,normalMap,roughMap,metalMap,occlusion,heightMap;
uniform float relief;
uniform vec3 F,eye,light,env,base;
uniform vec4 factors;
uniform vec3 emissionRGB;
uniform float surfaceOpacity;
uniform bool surfaceUnlit,useTextureAlpha;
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
 if(style==12){pixel=layerCost;bloomMask=vec4(0.);return;}
 vec3 n=normalize(N),v=clipParams.z>.5?-F:normalize(eye-P);
 if(dot(n,v)<0.)n=-n;
 vec4 albedo=texture(colorMap,st);
 vec3 color=albedo.rgb*base*painted;
 float alpha=surfaceOpacity*(useTextureAlpha?albedo.a:1.);
 if((style<2||style>=4)&&alpha<=.001)discard;
 if(cover)color=mix(color,vec3(.71,.8,.93),(living?branchSnow*smoothstep(.14,.76,n.y):smoothstep(.45,.91,n.y)));
 vec2 mr=vec2(texture(roughMap,st).r,texture(metalMap,st).r);
 float rough=clamp(mr.x*factors.x,.17,1.),metal=mr.y*factors.y;
 float ao=mix(1.,texture(occlusion,st).r,factors.w);
 // A small positive mip bias suppresses subpixel detail before normalization.
 vec3 local=texture(normalMap,st,highlightFilter.y*.75).xyz*2.-1.;
 rough=filteredRoughness(rough,n,local,factors.z);
 vec3 x=dFdx(P),y=dFdy(P);
 vec2 a=dFdx(st),b=dFdy(st);
 float det=a.x*b.y-b.x*a.y;
 vec3 t=(x*b.y-y*a.y)*sign(det);
 t-=n*dot(t,n);
 if(length(t)>.0000000001){
  t=normalize(t);
  vec3 bit=cross(n,t)*sign(dot(cross(n,t),(y*a.x-x*b.x)*sign(det)));
  vec3 mapped=n*local.z+factors.z*(local.x*t-local.y*bit);
  if(dot(mapped,mapped)>1e-8)n=normalize(mapped);
 }
 // Use the independent height field for fine relief, including oblique views.
 float height=texture(heightMap,st).r;
 vec3 face=normalize(cross(x,y));
 vec3 gradient=cross(y,face)*dFdx(height)+cross(face,x)*dFdy(height);
 n=normalize(n-gradient*(.0035*relief/max(1e-10,length(cross(x,y)))));
 vec3 sun=sunVector;
 vec2 shadow=receives?shadowAt(P,normalize(N),true):vec2(1.);
 float visibility=shadow.x;
 float ambientVisibility=ao*screenOcclusion(P-eye,face);
 if(style>=5){
  vec3 result=channelView(style,n,visibility,ambientVisibility*cavity,vec2(rough,metal),emissionRGB*painted);
  if(style==13)result=receives?coverageAt(P):vec3(.16);
  if(style==14)result=vec3(shadow.y);
  if(style>=15)result=probeView(style,P,n,v,rough);
  if(style==11)result=mipTint(st,textureSize(colorMap,0));
  pixel=vec4(result,1.);bloomMask=vec4(0.);return;
 }
 if(style==4){color=vec3(.5);metal=0.;rough=.85;}
 ambientVisibility*=shadow.y;
 vec3 lit=shade(n,v,sun,color,metal,rough)*1.25*visibility*sunRadiance+
    indirectLight(P,n,skyFill(n))*color*(1.-metal)*ambientVisibility+
    environmentSpecular(P,n,v,color,metal,rough,ambientVisibility);
 for(int i=0;i<lightCount;i++){
  vec3 d=lightPosition[i].xyz-P;
  lit+=shade(n,v,d/max(.001,length(d)),color,metal,rough)*localEnergy(i,d);
 }
 vec3 c=(surfaceUnlit?color:lit*cavity)+emissionRGB*painted;
 if(captureMode){pixel=capturePixel(c,length(P-eye));bloomMask=vec4(0.);return;}
 c=sceneDisplay(mix(c,hazeColor(),1.-exp(-env.z*max(0.,length(eye-P)-2.))));
 if(style==4)c=sceneDisplay(lit*cavity);
 if(style==1)c=toDisplay(color);
 if(style==2)c=vec3(.45,.49,.55)*(.48+.83*max(0.,dot(sun,normalize(N)))+.17*normalize(N).y);
 vec3 e=smoothstep(vec3(0),max(fwidth(edge),vec3(.000001))*.9,edge);
 float mask=min(e.x,min(e.y,e.z));
 if(style==3)c=mix(vec3(.56,.89,.82),vec3(.095,.117,.147),mask);
 else if(overlay)c=mix(vec3(.04,.19,.2),c,mask);
 pixel=vec4(c,style<2?alpha:1.);
 vec3 glow=emissionRGB*painted;
 bloomMask=vec4(linearScene?glow:glow/max(1.,max(glow.r,max(glow.g,glow.b))),pixel.a);
}`);
gl.linkProgram(surfaceProgram);
surfaceReady();
const surfaceLoc=name=>gl.getUniformLocation(surfaceProgram,name);

function publishStatic(asset){
 staticMeshes.get(asset.name)?.dispose();
 staticMeshes.set(asset.name,asset);materialAssets.set(asset.name,asset)
}
function staticDependencies(...scenes){
 const needed=new Set();
 function addMesh(name){if(meshFilename(name))needed.add(name)}
 for(const map of scenes)for(const o of map?.objects||[]){
  if(o.type==='staticmesh')addMesh(o.mesh);
  if(o.type==='foliage')addMesh(o.asset);
  addMesh(o.components?.renderer?.lodMesh);
  addMesh(o.components?.foliage?.lodMesh);
  if(o.materials)for(const ref of Object.values(o.materials))addMesh(ref?.asset);
  addMesh(o.components?.trailRenderer?.texture?.asset)
 }
 return needed
}
async function loadStatic(bytes,name,publish=true){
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
   if(material.alphaMode&&!['OPAQUE','BLEND'].includes(material.alphaMode))throw Error('Use OPAQUE or BLEND materials');
   const M=transforms[m.i],axes=[0,4,8].map(i=>M.slice(i,i+3));
   const cof=axes.map((_,i)=>cross(axes[(i+1)%3],axes[(i+2)%3]));
   const sign=Math.sign(dot(cof[0],axes[0]));
   const data=new Float32Array(m.idx.length*8);
   // Indexed vertices share transformed normals. Keep per-face normals
   // for meshes authored without a normal accessor.
   const transformed=normals?new Array(m.coords.length):null;
   let flat;
   m.idx.forEach((i,j)=>{
    if(!normals&&j%3===0){const [a,b,c]=m.idx.slice(j,j+3).map(k=>m.coords[k]);flat=unit(cross(sub(b,a),sub(c,a)))}
    const n=normals?(transformed[i]??=unit(cof.reduce((v,x,k)=>add(v,mul(x,normals[i][k]*sign)),[0,0,0]))):flat;
    const pos=m.coords[i],offset=j*8;
    for(let k=0;k<3;k++){
     data[offset+k]=pos[k]-center[k];data[offset+3+k]=n[k]
    }
    if(uv){data[offset+6]=uv[i][0];data[offset+7]=uv[i][1]}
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
   if(!slot.effects){
    const rgb=material.emissiveFactor||[0,0,0],peak=Math.max(...rgb);
    const emissionColor=peak>0?'#'+rgb.map(v=>Math.round(255*(v/peak)**(1/2.2)).toString(16).padStart(2,'0')).join(''):'#ffffff';
    const blend=material.alphaMode==='BLEND';
    slot.effects={blendMode:blend?'Alpha':'Opaque',opacity:blend?pbr.baseColorFactor?.[3]??1:1,
     emissionColor,emission:clamp(peak*(material.extensions?.KHR_materials_emissive_strength?.emissiveStrength??1),0,16),
     unlit:!!material.extensions?.KHR_materials_unlit};
    validateSurface(slot.effects)
   }
   if(uv)slot.uvSets.push(surfaceUVs(data));
   const buf=gl.createBuffer();
   gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
   parts.push({buf,data,slot,count:m.idx.length,name:material.name||'Surface',base:(pbr.baseColorFactor||[1,1,1]).slice(0,3),
    factors:[pbr.roughnessFactor??1,pbr.metallicFactor??1,material.normalTexture?.scale??1,material.occlusionTexture?.strength??1]})
  }
  const asset={name,slots:[...slots.values()],size,parts,dispose,triangleCount,bytes:publish?bytes:null};
  if(!publish)bytes=null;
  if(publish)publishStatic(asset);
  return asset
 }catch(err){dispose();throw err}

}
// Camera passes share one visibility list. Light-space passes retain offscreen casters.
let visibleMeshes=[],instanceStream,instanceData=new Float32Array(0);
const visibilityStats={culled:0,distant:0,saved:0,blockers:0,occluded:0};
// A solid cube face defines a volume extending away from the camera.
// Require a complete bounding sphere inside one such volume. No depth readback.
function boxVolume(item){
 const o=item.object;
 if(item.batchInfo||item.dynamic||o.components.mesh?.shape!=='cube'||item.asset!==materialFor(o)||
    item.parts.some(p=>transparentSurface(o,resolvedSlot(o,item.asset,item.asset.slots.indexOf(p.slot))?.slot||p.slot)))return;
 const axes=basis(o).map(a=>mul(a,.5)),center=add(o.pos,axes[1]);
 const near=parallel?(-1-clipParams[1])/clipParams[0]:-clipParams[1]/(1+clipParams[0]);
 const far=parallel?(1-clipParams[1])/clipParams[0]:-clipParams[1]/(clipParams[0]-1);
 let best=0,planes;
 for(let i=0;i<3;i++){
  const a=axes[i],u=axes[(i+1)%3],v=axes[(i+2)%3];
  const sign=Math.sign(dot(a,parallel?F:sub(center,eye)));
  const inward=mul(unit(a),sign),face=sub(center,mul(a,sign));
  const z=dot(sub(face,eye),F),span=Math.abs(dot(u,F))+Math.abs(dot(v,F));
  if(z-span<=near||z+span>=far)continue;
  const facing=dot(inward,parallel?F:unit(sub(face,eye)));
  const score=facing*hypot(...u)*hypot(...v);
  if(score<=best)continue;
  const points=[sub(sub(face,u),v),add(sub(face,v),u),add(add(face,u),v),add(sub(face,u),v)];
  planes=[[inward,dot(inward,face)]];
  points.forEach((p,j)=>{
   let normal=unit(cross(sub(points[(j+1)%4],p),parallel?F:sub(p,eye)));
   if(dot(normal,sub(face,p))<0)normal=mul(normal,-1);
   planes.push([normal,dot(normal,p)])
  });
  best=score
 }
 if(planes)return {planes,priority:best/(parallel?1:Math.max(.01,item.depth**2))}
}
const partRadii=new WeakMap();
function occlusionRadius(item){
 if(item.batchInfo)return item.batchInfo.radius;
 let radius=0;
 for(const part of item.parts){
  let r=partRadii.get(part);
  if(r===undefined){
   const data=part.data;
   if(!data)return Infinity;
   let max=0;
   for(let i=0,step=(part.stride||32)/4;i<data.length;i+=step)
    max=Math.max(max,data[i]**2+data[i+1]**2+data[i+2]**2);
   r=Math.sqrt(max);partRadii.set(part,r)
  }
  radius=Math.max(radius,r)
 }
 return radius*Math.max(...item.object.scale)
}
function rejectOccluded(volumes){
 volumes.sort((a,b)=>b.priority-a.priority);
 if(volumes.length>8)volumes.length=8;
 visibilityStats.blockers=volumes.length;
 visibleMeshes=visibleMeshes.filter(item=>{
  if(item.dynamic||item.object.components.renderer.occluder)return true;
  const center=item.batchInfo?.center||item.object.pos,r=occlusionRadius(item)+.005;
  if(!volumes.some(v=>v.planes.every(([normal,d])=>dot(normal,center)>d+r)))return true;
  visibilityStats.occluded+=item.batchInfo?.count||1;
  return false
 })
}
function meshRadius(o){
 const size=meshSize(o);
 return hypot(size[0]*o.scale[0],size[1]*o.scale[1],size[2]*o.scale[2])
}
// Only the main camera uses the reusable transform stream. Probe captures
// have their own visibility lists and must not overwrite it before draw.
function batchVisibleMeshes(){
 const groups=new Map(),runs=[];
 let instances=0,write=0;
 for(const item of visibleMeshes){
  const {object:o,parts}=item,r=o.components.renderer;
  if(item.batchInfo||item.dynamic||r.batching===false||o.materials&&Object.keys(o.materials).length||
     parts.some(p=>transparentSurface(o,p.slot))){
   visibleMeshes[write++]=item;continue
  }
  let byState=groups.get(parts);
  if(!byState)groups.set(parts,byState=new Map());
  const key=[o.components.vegetation?JSON.stringify(o.components.vegetation):"",r.receive,r.snow,o.bump,o.relief,o.roughness,o.emission,o.emissionColor,o.opacity,o.blendMode,o.unlit].join('|');
  const first=byState.get(key);
  if(!first){byState.set(key,item);visibleMeshes[write++]=item;continue}
  if(!first.copies){first.copies=[first.matrix];runs.push(first);instances++}
  first.copies.push(item.matrix);instances++;
  visibilityStats.saved+=parts.length
 }
 visibleMeshes.length=write;
 if(!instances)return;
 instanceStream??=gl.createBuffer();
 if(instanceData.length<instances*16)instanceData=new Float32Array(16*2**Math.ceil(Math.log2(instances)));
 let offset=0;
 for(const item of runs){
  item.batchInfo={buffer:instanceStream,offset:offset*4,count:item.copies.length};
  for(const m of item.copies){instanceData.set(m,offset);offset+=16}
 }
 gl.bindBuffer(gl.ARRAY_BUFFER,instanceStream);
 gl.bufferData(gl.ARRAY_BUFFER,instanceData,gl.STREAM_DRAW,0,offset)
}
function collectVisibleMeshes(farClip,main=false){
 visibleMeshes=[];
 let culled=0,distant=0;
 for(const entry of staticInstances){
  if(entry.presentationHidden||activation.blocked(entry.object,'render'))continue;
  const {object,matrix,batchInfo}=entry,asset=materialFor(object);
  if(!asset)continue;
  const renderer=object.components.renderer;
  const reduced=renderer.lodMesh&&staticMeshes.get(renderer.lodMesh);
  const autoRange=asset.partsAt?4:['grass','pebble'].includes(object.type)?13:28;
  for(const chunk of batchInfo?.chunks||[null]){
   const center=chunk?.center||entry.pose?.pos||object.pos;
   const shown=entry.pose||object;
   let radius=chunk?.radius??meshRadius(shown);
   if(reduced)radius=Math.max(radius,(chunk?.spread||0)+hypot(...reduced.size)*(chunk?.maxScale??Math.max(...shown.scale)));
   const delta=sub(center,eye),z=dot(delta,F),extent=parallel?1:z;
   if(z+radius<0||z-radius>farClip||
      Math.abs(dot(delta,R))*fx>extent+radius*(parallel?fx:hypot(1,fx))||
      Math.abs(dot(delta,U))*fy>extent+radius*(parallel?fy:hypot(1,fy))){
    culled+=chunk?.count||1;continue
   }
   const metres=hypot(...delta);
   if(renderer.cullDistance>0&&metres-(chunk?radius:0)>renderer.cullDistance){
    culled+=chunk?.count||1;continue
   }
   const distance=renderer.lodDistance>0?metres:parallel?1/fx:chunk?metres:metres/Math.max(...shown.scale);
   const v=object.components.vegetation;
   const far=distance>=(renderer.lodDistance||autoRange)*(v?.enabled&&climate.mobile()?v.mobile/100:1);
   const chosen=far&&reduced?reduced:asset;
   const parts=chosen!==asset?chosen.parts:far&&asset.coarse?asset.coarse:asset.partsAt?.(far?Infinity:0)||asset.parts;
   if(far&&(reduced||asset.coarse||asset.partsAt))distant+=chunk?.count||1;
   visibleMeshes.push({object:shown,matrix,depth:z,batchInfo:chunk,parts,asset:chosen,dynamic:!!entry.pose||entry.panelInstance})
  }
 }
 if(main){
  Object.assign(visibilityStats,{culled,distant,saved:0,blockers:0,occluded:0});
  if(!isEditor()||viewStyle===0&&!showEdges){
   const volumes=[];
   for(const item of visibleMeshes)if(item.object.components.renderer.occluder){
    const volume=boxVolume(item);if(volume)volumes.push(volume)
   }
   if(volumes.length)rejectOccluded(volumes)
  }
  if(visibleMeshes.length>1)batchVisibleMeshes()
 }
}
function drawStatics(capturing=false){
 staticDraws=staticVertices=0;
 if(!staticInstances.length){if(!capturing&&game.present)worldPanels.draw();return 0}
 let count=0;
 gl.useProgram(surfaceProgram);
 for(const [k,v] of Object.entries({eye,R,U,F,env:[p.sun,1,atmosphere?.fog||0]}))gl.uniform3fv(surfaceLoc(k),v);
 gl.uniform3fv(surfaceLoc('clipParams'),clipParams);gl.uniform2f(surfaceLoc('proj'),fx,fy);
 gl.uniform1i(surfaceLoc('style'),!capturing&&isEditor()?viewStyle:0);
 gl.uniform2f(surfaceLoc('highlightFilter'),imageQuality.specularAA,imageQuality.normalFilter);
 gl.uniform1i(surfaceLoc('overlay'),isEditor()&&showEdges&&viewStyle<4);
 materialChannels.forEach((ch,i)=>gl.uniform1i(surfaceLoc(ch.sampler),i));
 const transparent=[];
 function drawPart({object,matrix,batchInfo},part,surface,assigned){
  climate.uniforms(surfaceProgram,object);
  gl.uniform1i(surfaceLoc('instanced'),!!batchInfo);
  gl.uniformMatrix4fv(surfaceLoc('model'),false,matrix);
  gl.uniform1f(surfaceLoc('relief'),object.relief??1);
   const fx=surfaceValues(object,surface.slot);
   gl.uniform3fv(surfaceLoc('emissionRGB'),fx.emission?mul(linearRGB(fx.emissionColor),fx.emission):[0,0,0]);
   gl.uniform1f(surfaceLoc('surfaceOpacity'),fx.opacity);
   gl.uniform1i(surfaceLoc('surfaceUnlit'),fx.unlit);
   gl.uniform1i(surfaceLoc('useTextureAlpha'),fx.blendMode!=='Opaque');
   gl.uniform1i(surfaceLoc('receives'),object.components.renderer.receive);
   gl.uniform1i(surfaceLoc('cover'),object.components.renderer.snow);
   gl.uniform3fv(surfaceLoc('base'),surface.base);
   const [r,m,n,a]=surface.factors;
   gl.uniform4f(surfaceLoc('factors'),r*(object.roughness??1),m,n*(object.bump??1),a);
   surface.slot.channels.forEach((t,i)=>{gl.activeTexture(gl.TEXTURE0+i);bindSurfaceTexture(t.id,t.key==='color')});
   gl.bindBuffer(gl.ARRAY_BUFFER,part.buf);
   const stride=part.stride||32;
   for(let i=0;i<3;i++){gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,i===2?2:3,gl.FLOAT,false,stride,12*i)}
   if(stride===44&&!assigned){gl.enableVertexAttribArray(4);gl.vertexAttribPointer(4,3,gl.FLOAT,false,stride,32)}
   else{gl.disableVertexAttribArray(4);gl.vertexAttrib3f(4,1,1,1)}
   if(stride===36){gl.enableVertexAttribArray(3);gl.vertexAttribPointer(3,1,gl.FLOAT,false,stride,32)}
   else{gl.disableVertexAttribArray(3);gl.vertexAttrib1f(3,1)}
   drawMeshInstances(part.count,batchInfo);count+=part.count*(batchInfo?.count||1);staticDraws++
 }
 function restore(){
  gl.disableVertexAttribArray(2);gl.disableVertexAttribArray(3);gl.disableVertexAttribArray(4);
  gl.activeTexture(gl.TEXTURE0);gl.useProgram(program)
 }
 for(const entry of visibleMeshes){
  const asset=entry.asset;
  for(const part of entry.parts){
   const assigned=resolvedSlot(entry.object,asset,asset.slots.indexOf(part.slot)),surface=assigned||part;
   if(capturing&&transparentSurface(entry.object,surface.slot))continue;
   if((!isEditor()||viewStyle<2)&&transparentSurface(entry.object,surface.slot)){
    transparent.push({entry,part,surface,assigned})
   }else drawPart(entry,part,surface,assigned)
  }
 }
 restore();
 // Opaque world panels must already be in the depth buffer before blending.
 if(!capturing&&game.present)worldPanels.draw();
 if(transparent.length){
  transparent.sort((a,b)=>b.entry.depth-a.entry.depth);
  gl.useProgram(surfaceProgram);gl.enable(gl.BLEND);gl.depthMask(false);
  try{
   for(const {entry,part,surface,assigned} of transparent){
    const additive=(entry.object.blendMode??surface.slot.effects?.blendMode)==='Additive';
    gl.blendFuncSeparate(gl.SRC_ALPHA,additive?gl.ONE:gl.ONE_MINUS_SRC_ALPHA,gl.ZERO,gl.ONE);
    drawPart(entry,part,surface,assigned)
   }
  }finally{
   gl.depthMask(true);gl.disable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ZERO);restore()
  }
 }
 staticVertices=count;return count
}
