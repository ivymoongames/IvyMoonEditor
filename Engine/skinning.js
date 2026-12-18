'use strict';
// Shared vertex path for scene color, sunlight depth and camera depth.
// One row of the RGBA32F palette holds the four columns of a joint transform.
const skinVertexSource=`
layout(location=2) in vec4 jointIndices;
layout(location=3) in vec4 jointWeights;
uniform highp sampler2D jointPalette;
uniform bool skinned;
uniform mat4 actorWorld;
layout(location=4) in vec3 restNormal;
vec3 posedNormal;
vec3 skinPosition(vec3 p){
 vec3 n=vec3(0.);
 vec4 result=vec4(0.);
 for(int i=0;i<4;i++){
  float w=jointWeights[i];
  if(w<=0.)continue;
  int j=int(jointIndices[i]);
  mat4 bone=mat4(texelFetch(jointPalette,ivec2(0,j),0),
                 texelFetch(jointPalette,ivec2(1,j),0),
                 texelFetch(jointPalette,ivec2(2,j),0),
                 texelFetch(jointPalette,ivec2(3,j),0));
  n+=w*(mat3(bone)*restNormal);
  result+=w*(bone*vec4(p,1.));
 }
 posedNormal=mat3(actorWorld)*n;
 return (actorWorld*vec4(result.xyz,1.)).xyz;
}
`;
const skinBuffers=new Map(),skinPalettes=new Map(),skinBindings=new WeakMap(),skinDraws=[];
let skinFrame=0,skinVertices=0,skinUploadBytes=0;
function beginActors(){
 skinFrame++;skinDraws.length=0;skinVertices=skinUploadBytes=0
}
function createSkinBuffer(mesh,expanded){
 const count=expanded?mesh.idx.length:mesh.points.length;
 const data=new Float32Array(count*17);
 for(let i=0;i<count;i++){
  const j=expanded?mesh.idx[i]:i,c=mesh.colors[j],offset=i*17;
  data.set(mesh.points[j],offset);
  data.set([(c>>16)/255,((c>>8)&255)/255,(c&255)/255],offset+3);
  data.set(mesh.skin?mesh.joints[j]:[0,0,0,0],offset+6);
  data.set(mesh.skin?mesh.weights[j]:[1,0,0,0],offset+10);
  if(mesh.normals)data.set(mesh.normals[j],offset+14)
 }
 const vao=gl.createVertexArray(),buf=gl.createBuffer();
 gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,buf);
 gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
 for(const [location,size,offset] of [[0,3,0],[1,3,12],[2,4,24],[3,4,40],[4,3,56]]){
  gl.enableVertexAttribArray(location);gl.vertexAttribPointer(location,size,gl.FLOAT,false,68,offset)
 }
 let indices=null;
 if(!expanded){
  indices=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,indices);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint32Array(mesh.idx),gl.STATIC_DRAW)
 }
 gl.bindVertexArray(null);
 return {vao,buf,indices,count:mesh.idx.length}
}
function geometryForSkin(mesh){
 let entry=skinBuffers.get(mesh);
 if(!entry){entry={};skinBuffers.set(mesh,entry)}
 entry.frame=skinFrame;
 // Only wire views need sequential vertex IDs for barycentric edges.
 const wire=isEditor()&&(viewStyle===3||showEdges);
 const key=wire?'wire':'solid';
 return entry[key]??=createSkinBuffer(mesh,wire)
}
function queueSkin(actor,model,pose,at,scale,flip,tint,flash){
 const origin=at(0,-scale*model.min,0);
 const axis=(x,y,z)=>sub(at(x,y-scale*model.min,z),origin);
 const world=new Float32Array([...axis(scale*flip,0,0),0,...axis(0,scale,0),0,...axis(0,0,scale*flip),0,...origin,1]);
 const color=flash?[1,223/255,178/255,1]:tint===null?[1,1,1,0]:[(tint>>16)/255,((tint>>8)&255)/255,(tint&255)/255,0];
 const coat=surfaceTracks.coating(actor);
 let palettes=skinPalettes.get(actor);
 if(!palettes){palettes=new Map();skinPalettes.set(actor,palettes)}
 gl.activeTexture(gl.TEXTURE0+11);
 for(const mesh of model.meshes){
  // Primitives bound to the same skin share its pose upload.
  const key=mesh.skin||mesh;
  let palette=palettes.get(key);
  const n=mesh.skin?mesh.skin.joints.length:1;
  if(!palette){
   const texture=gl.createTexture();
   gl.bindTexture(gl.TEXTURE_2D,texture);
   gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA32F,4,n);
   textureBudget.allocate(texture,4,n,1,16);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
   palette={texture,data:new Float32Array(n*16)};palettes.set(key,palette)
  }
  palette.frame=skinFrame;
  if(palette.lastPose!==pose){
   palette.lastPose=pose;
   if(mesh.skin)mesh.skin.joints.forEach((joint,i)=>{
    palette.data.set(product(pose[joint],mesh.bind?.[i]||identity),i*16)
   });
   else palette.data.set(pose[mesh.i]);
   gl.bindTexture(gl.TEXTURE_2D,palette.texture);
   gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,4,n,gl.RGBA,gl.FLOAT,palette.data);
   skinUploadBytes+=palette.data.byteLength
  }
  const geometry=geometryForSkin(mesh);
  skinDraws.push({geometry,world,color,coat,texture:palette.texture});
  skinVertices+=geometry.count
 }
 gl.activeTexture(gl.TEXTURE0)
}
function releaseUnusedSkins(){
 for(const [mesh,entry] of skinBuffers)if(entry.frame!==skinFrame){
  for(const g of [entry.solid,entry.wire])if(g){
   gl.deleteVertexArray(g.vao);gl.deleteBuffer(g.buf);if(g.indices)gl.deleteBuffer(g.indices)
  }
  skinBuffers.delete(mesh)
 }
 for(const [actor,palettes] of skinPalettes){
  for(const [key,palette] of palettes)if(palette.frame!==skinFrame){
   textureBudget.release(palette.texture);gl.deleteTexture(palette.texture);palettes.delete(key)
  }
  if(!palettes.size)skinPalettes.delete(actor)
 }
}
function drawSkins(shader,restoreVAO=null){
 if(!skinDraws.length)return;
 let u=skinBindings.get(shader);
 if(!u){
  const loc=name=>gl.getUniformLocation(shader,name);
  u={enabled:loc('skinned'),palette:loc('jointPalette'),world:loc('actorWorld'),color:loc('actorTint'),coat:loc('actorCoat'),tint:loc('coatTint')};
  skinBindings.set(shader,u);gl.uniform1i(u.palette,11)
 }
 gl.uniform1i(u.enabled,1);gl.activeTexture(gl.TEXTURE0+11);
 for(const {geometry:g,texture,world,color,coat} of skinDraws){
  gl.bindVertexArray(g.vao);gl.bindTexture(gl.TEXTURE_2D,texture);
  gl.uniformMatrix4fv(u.world,false,world);
  if(u.color)gl.uniform4fv(u.color,color);
  if(u.coat){
   gl.uniform3f(u.coat,coat?.base||0,coat?.line||0,coat?.amount||0);
   if(coat)gl.uniform3fv(u.tint,coat.tint)
  }
  if(g.indices)gl.drawElements(gl.TRIANGLES,g.count,gl.UNSIGNED_INT,0);
  else gl.drawArrays(gl.TRIANGLES,0,g.count)
 }
 gl.bindVertexArray(restoreVAO);gl.activeTexture(gl.TEXTURE0);gl.uniform1i(u.enabled,0)
}
