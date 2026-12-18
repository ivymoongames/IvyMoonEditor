'use strict';
// Instances keep X, Z, uniform scale and yaw. Height and tilt follow the current landscape.
catalog.foliage=['Foliage layer','Foliage',[1,1,1]];
catalog.grass=['Grass','Nature',[.35,.32,.35]];
catalog.pebble=['Small rocks','Nature',[.26,.16,.26]];
const foliageKinds=['rock','pebble','grass'];
projectComponents.activationRange.types.push('grass','pebble');
const foliageLayer=o=>o?.type==='foliage';
componentSchema.mesh.shape.push('grass','pebble');
componentSchema.foliage={
 ...meshDetailFields,
 weight:['Brush weight',1,.05,10],spacing:['Spacing (m)',1,.1,20],
 low:['Minimum scale',.75,objectScale.min,objectScale.foliageMax],high:['Maximum scale',1.35,objectScale.min,objectScale.foliageMax],
 randomYaw:['Random rotation',true],align:['Align to terrain',false],
 slope:['Max slope (°)',45,0,90],collision:['Collision',false],cast:['Cast shadows',true]
};
// Factory defaults come from the same editable assets as the starter.
const treeReplacements=new Map([['pine','Fell Pine.glb'],['spruce','Rime Spruce.glb']]);
const groveDefaults=new Map(frostvale.objects.filter(o=>o.type==='foliage'&&o.components?.vegetation).map(o=>[o.asset,o.components]));
function migrateTree(o){
 const layer=foliageLayer(o),old=layer?o.asset:(o.components?.mesh?.shape??o.type);
 const mesh=treeReplacements.get(old);
 if(!mesh)return;
 if(layer){
  const c=o.components,defaults=groveDefaults.get(mesh);
  o.asset=mesh;
  c.vegetation??=structuredClone(defaults.vegetation);
  if(c.foliage.align===undefined)c.foliage.align=false;
  if(!c.foliage.lodMesh)c.foliage.lodMesh=defaults.foliage.lodMesh;
  if(!c.foliage.lodDistance)c.foliage.lodDistance=defaults.foliage.lodDistance;
  return
 }
 const asset=frostvale.objects.find(t=>t.type==='staticmesh'&&t.mesh===mesh);
 const c=(o.components??={}),defaults=structuredClone(asset.components);
 delete c.mesh;
 o.type='staticmesh';o.mesh=mesh;o.size=[...asset.size];
 c.renderer={...defaults.renderer,...c.renderer,snow:true};
 if(!c.renderer.lodMesh)c.renderer.lodMesh=defaults.renderer.lodMesh;
 if(!c.renderer.lodDistance)c.renderer.lodDistance=defaults.renderer.lodDistance;
 c.vegetation??=defaults.vegetation;
 c.collider??=defaults.collider
}
function makeLayer(kind,points=[]){
 const layer=entity('foliage'),tree=groveDefaults.get(kind);
 layer.name=catalog[kind]?.[0]||kind.slice(0,-4);
 layer.asset=kind;layer.instances=points;
 if(tree){layer.components=structuredClone(tree);return layer}
 layer.components.foliage=component('foliage',{
  spacing:({rock:1.5,pebble:.32,grass:.24})[kind]??1,
  collision:kind==='rock',align:true,cast:kind!=='grass'
 });
 return layer
}
function migrateFoliage(s){
 for(const o of s.objects){
  migrateTree(o);
  if(Array.isArray(o.prefabLink?.base))for(const member of o.prefabLink.base)migrateTree(member)
 }
 if(s.foliageVersion===undefined){
  if(s.objects.some(o=>o.type==='landscape'&&o.components?.landscape?.decor)){
   for(const [kind,points] of Object.entries(starterFoliage)){
    const layer=makeLayer(kind,structuredClone(points));
    layer.name='Valley '+layer.name;layer.scenery=true;
    s.objects.push(layer)
   }
  }
  s.foliageVersion=1
 }
 if(s.foliageVersion!==1)throw Error('Unknown foliage version');
 let total=0;
 for(const layer of s.objects.filter(foliageLayer)){
  if(!foliageKinds.includes(layer.asset)&&!meshFilename(layer.asset))throw Error('Invalid foliage asset');
  if(!layer.components?.foliage||!Array.isArray(layer.instances)||layer.instances.some(p=>
    !Array.isArray(p)||p.length!==4||!p.every(Number.isFinite)||Math.abs(p[0])>50||Math.abs(p[1])>50||p[2]<objectScale.min||p[2]>objectScale.foliageMax
  ))throw Error(layer.name+' ['+layer.id+'] · Invalid foliage instances. Expected X/Z within ±50 and scale '+objectScale.min+' to '+objectScale.foliageMax);
  total+=layer.instances.length
 }
 if(total>50000)throw Error('Foliage limit exceeded')
}
function surfaceUp(x,z){
 return unit([ground(x-.25,z)-ground(x+.25,z),.5,ground(x,z-.25)-ground(x,z+.25)])
}
function foliagePose(layer,[x,z,size,yaw]){
 const y=layer.components.foliage.align?surfaceUp(x,z):up;
 const side=unit(cross(y,[0,0,1])),forward=cross(side,y);
 const a=add(mul(side,cos(yaw)),mul(forward,-sin(yaw)));
 return [mul(a,size),mul(y,size),mul(cross(a,y),size),[x,ground(x,z),z]]
}
function foliageObject(layer){
 const type=meshFilename(layer.asset)?'staticmesh':layer.asset;
 const o={type,scale:[1,1,1],rot:[0,0,0],visible:true,locked:false,solid:layer.components.foliage.collision};
 if(type==='staticmesh'){
  const mesh=staticMeshes.get(layer.asset);if(!mesh)return;
  o.mesh=layer.asset;o.size=mesh.size
 }else registerShape(type);
 for(const key of ['materials','roughness','bump','relief'])if(layer[key]!=null)o[key]=structuredClone(layer[key]);
 installComponents(o);o.components.renderer.cast=layer.components.foliage.cast;
 const v=layer.components.vegetation;
 if(type==='staticmesh'&&v?.enabled){
  o.components.vegetation=v;o.components.renderer.snow=v.cover;
  if(v.trunk)o.components.collider.width=o.components.collider.depth=v.trunk
 }
 for(const key in meshDetailFields)o.components.renderer[key]=layer.components.foliage[key]??meshDetailFields[key][1];
 return o
}
function promoteInstance(layer,index){
 if(!layer||layer.locked||!layer.visible||!layer.instances[index]||!profile)return;
 const o=foliageObject(layer);
 if(!o)return toast('Link the mesh first');
 if(scene.objects.length>=2000)return toast('Scene object limit reached');
 const [x,y,z,pos]=foliagePose(layer,layer.instances[index]),size=layer.instances[index][2];
 const flat=hypot(z[0],z[2]);
 const rot=[atan2(-z[1],flat),atan2(z[0],z[2]),atan2(x[1],y[1])].map(a=>a*180/PI);
 mutate(()=>{
  layer.instances.splice(index,1);
  if(o.components.vegetation)o.components.vegetation=structuredClone(o.components.vegetation);
  Object.assign(o,{name:layer.name,id:newId(),pos,rot,scale:[size,size,size]});
  scene.objects.push(o);selection=[o.id]
 });
 setTool('move')
}
const foliageBuffers=new Map(),foliageCache=new WeakMap();
let foliageDirty=false;
function rebuildFoliage(){
 const displaced=terrainDirty&&foliageDirty;
 foliageDirty=false;
 const keep=new Set();
 for(const layer of scene.objects){
  if(!foliageLayer(layer)||!profile||!layer.visible||!layer.instances.length||layer.scenery&&!profile.decor)continue;
  const object=foliageObject(layer);if(!object)continue;
  const cfg=layer.components.foliage;
  const key=[terrainKey,layer.instances.length,cfg.align,cfg.collision,object.components.collider.width,layer.asset,...meshSize(object)].join('|');
  const cached=foliageCache.get(layer);
  // Moving unrelated props must not rebuild or upload an entire forest.
  if(!displaced&&cached?.key===key&&cached.points===layer.instances&&cached.heights===activeTerrain&&
     cached.batch.buffer===foliageBuffers.get(layer.id)){
   keep.add(layer.id);
   for(const collider of cached.colliders)obstacles.push(collider);
   staticInstances.push({object,matrix:identity,batchInfo:cached.batch});continue
  }
  const first=obstacles.length,data=new Float32Array(layer.instances.length*16);
  let count=0;
  for(const point of layer.instances){
   const [x,z,size,yaw]=point;
   if(!layer.scenery&&Math.max(Math.abs(x),Math.abs(z))>terrainExtent())continue;
   const [a,b,c,pos]=foliagePose(layer,point);
   data.set([...a,0,...b,0,...c,0,...pos,1],16*count++);
   if(cfg.collision){
    const {width,height,depth}=object.components.collider;
    const half=i=>(Math.abs(a[i])*width+Math.abs(b[i])*height+Math.abs(c[i])*depth)/2;
    const center=add(pos,mul(b,height/2));
    obstacles.push({x:center[0],z:center[2],top:center[1]+half(1),bottom:center[1]-half(1),
     w:cfg.align?half(0):width*size/2,d:cfg.align?half(2):depth*size/2,c:cfg.align?1:cos(yaw),s:cfg.align?0:sin(yaw)})
   }
  }
  if(!count)continue;
  const buffer=foliageBuffers.get(layer.id)||gl.createBuffer();
  keep.add(layer.id);foliageBuffers.set(layer.id,buffer);
  // Sort once on edit. Each visible region can use a range of the same GPU buffer.
  const groups=new Map(),radius=hypot(...meshSize(object));
  for(let i=0;i<count;i++){
   const pose=data.subarray(i*16,i*16+16),x=pose[12],y=pose[13],z=pose[14];
   const span=object.components.vegetation?7:12;
   const key=count<48&&span===12?'all':Math.floor(x/span)+','+Math.floor(z/span);
   if(!groups.has(key))groups.set(key,{center:[x,y,z],radius:0,poses:[]});
   const g=groups.get(key);g.poses.push(pose)
  }
  const chunks=[],packed=new Float32Array(count*16);
  let offset=0;
  for(const g of groups.values()){
   const center=[12,13,14].map(k=>g.poses.reduce((sum,m)=>sum+m[k],0)/g.poses.length);
   const chunk={buffer,offset:offset*64,count:g.poses.length,center,radius:0,maxScale:0,spread:0};
   for(const m of g.poses){
    const scale=hypot(m[0],m[1],m[2]),spread=hypot(m[12]-center[0],m[13]-center[1],m[14]-center[2]);
    chunk.maxScale=Math.max(chunk.maxScale,scale);
    chunk.spread=Math.max(chunk.spread,spread);
    chunk.radius=Math.max(chunk.radius,spread+radius*scale);
    packed.set(m,offset*16);offset++
   }
   chunks.push(chunk)
  }
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,packed,gl.DYNAMIC_DRAW);
  const batch={buffer,count,chunks};
  foliageCache.set(layer,{batch,key,points:layer.instances,heights:activeTerrain,colliders:obstacles.slice(first)});
  staticInstances.push({object,matrix:identity,batchInfo:batch})
 }
 for(const [id,buffer] of foliageBuffers)if(!keep.has(id)){gl.deleteBuffer(buffer);foliageBuffers.delete(id)}
}
// All three passes share the same transform attributes. Locations 0-4 hold vertex data.
function drawMeshInstances(vertices,batchInfo){
 if(!batchInfo){gl.drawArrays(gl.TRIANGLES,0,vertices);return}
 gl.bindBuffer(gl.ARRAY_BUFFER,batchInfo.buffer);
 for(let i=5;i<9;i++){
  gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,4,gl.FLOAT,false,64,(batchInfo.offset||0)+(i-5)*16);gl.vertexAttribDivisor(i,1)
 }
 gl.drawArraysInstanced(gl.TRIANGLES,0,vertices,batchInfo.count);
 for(let i=5;i<9;i++){gl.vertexAttribDivisor(i,0);gl.disableVertexAttribArray(i)}
}

