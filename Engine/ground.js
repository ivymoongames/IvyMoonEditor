'use strict';
const terrainRadius=30,terrainStep=.5,terrainSide=121,terrainLimit=16;
let activeTerrain=null,terrainDirty=true,profile=null,terrainKey='',dirtyRect=null;
const terrainIndex=(x,z)=>(z+60)*terrainSide+x+60;
function baseGround(x,z){
 if(!profile)return 0;
 let h=profile.height;
 if(profile.shape==='Valley')h+=clamp((x-4)*.36,0,2.52)+clamp((z-7)*.26,0,2.6)+clamp((-x-10)*.35,0,2.8);
 if(profile.shape==='Hills'||profile.shape==='Mountains'){
  const wave=sin(.28*x)*cos(.23*z)+.34*sin(.65*z+.42*x);
  h+=profile.amount*(profile.shape==='Hills'?wave:2*Math.abs(wave)+.3*cos(.75*x))
 }
 return h
}
function gridSample(data,x,z,width){
 const a=clamp(x+(width-1)/2,0,width-1),b=clamp(z+(width-1)/2,0,width-1);
 const i=Math.min(width-2,Math.floor(a)),j=Math.min(width-2,Math.floor(b)),u=a-i,v=b-j,k=i+j*width;
 return u>=v?data[k]*(1-u)+data[k+1]*(u-v)+data[k+width+1]*v:
 data[k]*(1-v)+data[k+width]*(v-u)+data[k+width+1]*u
}
function migrateTerrain(s){
 if(Array.isArray(s.terrain)&&s.terrain.length===961){
  const old=s.terrain;
  if(old.some(v=>!Number.isFinite(v)||Math.abs(v)>8))throw Error('Invalid terrain');
  s.terrain=Array.from({length:14641},(_,i)=>gridSample(old,(i%121-60)/2,(Math.floor(i/121)-60)/2,31))
 }
 if(s.paint&&(!Array.isArray(s.paint)||s.paint.length!==14641||s.paint.some(v=>!Number.isInteger(v)||v<0||v>4294967296)))throw Error('Invalid terrain paint')
}
function terrainExtent(){return profile?profile.size/2:terrainRadius}
function terrainOffset(x,z){return activeTerrain?gridSample(activeTerrain,x*2,z*2,121):0}
function ground(x,z){return baseGround(x,z)+terrainOffset(x,z)}
// Keep the authored floor available to physics, placement and navigation.
let snowPack=null;
let measuredSnow=null;
// Opt-in, Play-only mass field. Each half-metre grid sample owns a quarter m².
// Keep deficits and piles separate from contact compression and the support floor.
function createPowderField(base,half,{density,compact,pile},invalidate,authoredDepth){
 const changes=new Map(),kg=density*.25;
 const floor=i=>Math.min(compact,base[i]);
 const depth=i=>changes.get(i)??base[i];
 function put(i,h){
  if(h===base[i])changes.delete(i);else changes.set(i,h);
  invalidate(i%121-60,Math.floor(i/121)-60)
 }
 function recover(metres){
  let changed=false;
  if(metres>0)for(const [i,h] of changes)if(h<base[i]){
   put(i,Math.min(base[i],h+metres));changed=true
  }
  return changed
 }
 function tool(x,z,dx,dz,range,cone,budget,reverse,discharge,clear){
  const cosHalf=Math.cos(cone*Math.PI/360),samples=[];
  for(let b=Math.max(-half,Math.ceil((z-range)*2));b<=Math.min(half,(z+range)*2);b++)
   for(let a=Math.max(-half,Math.ceil((x-range)*2));a<=Math.min(half,(x+range)*2);a++){
    const u=a*.5-x,v=b*.5-z,r=Math.hypot(u,v);
    if(!r||r>range||u*dx+v*dz<r*cosHalf)continue;
    const i=terrainIndex(a,b);
    if(base[i]>0&&clear(a*.5,b*.5))samples.push({i,r,along:u*dx+v*dz})
   }
  samples.sort((a,b)=>a.r-b.r);
  // Keep the landing area separate from pickup. Fill the centre first,
  // then spread out as each half-metre sample reaches its height limit.
  const landing=reverse?samples.filter(p=>p.r>range*.5):[];
  const distance=p=>p.r*p.r-1.35*range*p.along;
  landing.sort((a,b)=>distance(a)-distance(b));
  let end=0,removed=0;
  const spent=reverse?deposit(discharge):0;
  for(const {i,r} of samples){
   if(removed>=budget)break;
   const available=Math.max(0,(depth(i)-floor(i))*kg);
   let amount=Math.min(available,budget-removed);
   if(!amount)continue;
   if(reverse){
    if(r>range*.5)break;
    amount=deposit(amount)
   }
   if(amount>0){put(i,amount===available?floor(i):Math.max(floor(i),depth(i)-amount/kg));removed+=amount}
  }
  function deposit(amount){
   let accepted=0;
   while(end<landing.length&&accepted<amount){
    const i=landing[end].i,max=Math.min(1.5,base[i]+pile);
    const add=Math.min(amount-accepted,Math.max(0,(max-depth(i))*kg));
    if(add>0){put(i,Math.min(max,depth(i)+add/kg));accepted+=add}
    if(!add||depth(i)>=max-1e-10)end++
   }
   return accepted
  }
  return {removed,spent}
 }
 // A half-metre lattice needs a band at least as deep as one sample.
 function sweep(x,z,dx,dz,width,cut,budget){
  const radius=width*.5+.5;
  let taken=0;
  for(let b=Math.max(-half,Math.ceil((z-radius)*2));b<=Math.min(half,(z+radius)*2);b++)
   for(let a=Math.max(-half,Math.ceil((x-radius)*2));a<=Math.min(half,(x+radius)*2);a++){
    const u=a*.5-x,v=b*.5-z;
    if(Math.abs(u*dz-v*dx)>width*.5||Math.abs(u*dx+v*dz)>.35)continue;
    const i=terrainIndex(a,b),h=depth(i),low=Math.max(0,floor(i)-cut);
    const amount=Math.min(budget-taken,(h-low)*kg);
    if(amount>0){put(i,Math.max(low,h-amount/kg));taken+=amount}
    if(taken>=budget)return taken
   }
  return taken
 }
 return {depth,recover,tool,sweep,snapshot:()=>Array.from(changes,([i,h])=>[i,h,base[i]]),restore(rows){
  for(const [i,h,original] of rows){
   // Restore untouched areas of a save. Older saves lack a baseline.
   if(original===undefined?authoredDepth?.[i]!=null:original!==base[i])continue;
   if(Number.isInteger(i)&&base[i]>0&&Number.isFinite(h)&&h>=0&&h<=1.5)put(i,h)
  }
 }}
}
function useMeasuredSnow(settings){
 if(measuredSnow){measuredSnow=null;terrainDirty=true;dirtyRect=null}
 if(!settings)return;
 syncTerrainMesh();
 if(!snowPack)throw Error('Enable Landscape snow displacement');
 const base=snowPack.slice();
 measuredSnow=createPowderField(base,profile.size,settings,(x,z)=>{
  if(terrainDirty&&!dirtyRect)return;
  const [l,t,r,b]=dirtyRect||[x,z,x,z];
  dirtyRect=[Math.max(-profile.size,Math.min(l,x-1)),Math.max(-profile.size,Math.min(t,z-1)),
   Math.min(profile.size-1,Math.max(r,x)),Math.min(profile.size-1,Math.max(b,z))];
  terrainDirty=true
 },scene.snowDepth);
 return measuredSnow
}
const packAt=(x,z)=>snowPack?gridSample(snowPack,x*2,z*2,121):0;
const snowSurface=(x,z)=>ground(x,z)+packAt(x,z);
function setActiveTerrain(terrain=null){
 const next=worldSettings('landscape'),c=next&&spawn('landscape')?.components.surfaceInteraction;
 const pack=c?.enabled&&c.deform&&c.pack;
 const key=JSON.stringify([next,pack?[pack,c.snowLine,c.snowFade,c.coverage,c.snowDetail,c.snowSmooth]:null]);
 if(pack)snowPack??=new Float32Array(terrainSide**2);
 else snowPack=null;
 surfaceTracks.configure(next?spawn('landscape'):null);
 if(terrainKey===key&&activeTerrain===terrain&&currentPaint===scene.paint&&currentSnowDepth===scene.snowDepth)return;
 currentSnowDepth=scene.snowDepth;
 profile=next;terrainKey=key;activeTerrain=profile?terrain:null;currentPaint=scene.paint;dirtyRect=null;terrainDirty=true
}
let currentPaint,currentSnowDepth;
const groundColors={Snow:0xc3d8eb,Grass:0x668445,Dirt:0x825c43,Stone:0x797777,Sand:0xd5b77f};
const groundData=new Float32Array(120*120*36);
const layers=Object.keys(groundColors),weightPixels=new Uint8Array(121*121*4);
const weightMap=gl.createTexture();
gl.bindTexture(gl.TEXTURE_2D,weightMap);
gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA8,121,121);
textureBudget.allocate(weightMap,121,121);
for(const filter of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,filter,gl.LINEAR);
for(const wrap of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,wrap,gl.CLAMP_TO_EDGE);
// Snow uses the remaining weight. Zero in storage means automatic coverage.
function terrainWeights(x,z){
 const paint=currentPaint?.[terrainIndex(x,z)];
 if(paint)return [0,8,16,24].map(shift=>((paint-1)>>>shift)&255);
 const w=layers.slice(1).map(name=>name===profile.surface?255:0);
 if(profile.blend){
  const slope=hypot(ground(x/2+.5,z/2)-ground(x/2-.5,z/2),ground(x/2,z/2+.5)-ground(x/2,z/2-.5));
  const t=clamp((slope-.4)*1.8,0,1);
  for(let i=0;i<4;i++)w[i]=Math.round(w[i]*(1-t)+(i===2?255*t:0))
 }
 return w
}
function paintWeights(x,z,name,strength){
 const w=terrainWeights(x,z),target=layers.indexOf(name)-1;
 let packed=0;
 for(let i=0;i<4;i++)packed+=Math.round(w[i]*(1-strength)+(i===target?255*strength:0))*256**i;
 return packed+1
}
// Keep the half-metre simulation lattice. Only sloping snow needs more triangles.
// Contact patches own their original cells and their shared boundary stays linear.
const snowMesh=(()=>{
 let pixels=null,texture=null,buffer=null,mask=null,extraVertices=0;
 const corners=[0,1,4,0,4,3,1,2,4,2,5,4,3,4,6,4,7,6,4,5,8,4,8,7];
 const heights=new Float32Array(9);
 function release(){
  if(texture){textureBudget.release(texture);gl.deleteTexture(texture)}
  texture=pixels=buffer=mask=null;extraVertices=0
 }
 function normals(cfg,half,l,t,r,b){
  if(!cfg||!cfg.snowSmooth){if(!cfg||!cfg.snowDetail)release();else if(texture){textureBudget.release(texture);gl.deleteTexture(texture);pixels=texture=null}return}
  if(!texture){
   pixels=new Uint8Array(terrainSide*terrainSide*4);
   texture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,texture);
   gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA8,terrainSide,terrainSide);
   textureBudget.allocate(texture,terrainSide,terrainSide);
   for(const filter of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,filter,gl.LINEAR);
   for(const wrap of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,wrap,gl.CLAMP_TO_EDGE)
  }
  // Keep the tangent horizontal at the crown and toe of a snow bank.
  function slope(a,b,x,z,u,v){
   const left=snowPack[terrainIndex(a,b)],center=snowPack[terrainIndex(x,z)],right=snowPack[terrainIndex(u,v)];
   const s=center-left,t=right-center;
   const snow=s*t>0?4*s*t/(s+t):0;
   return (ground(a*.5,b*.5)-ground(u*.5,v*.5))*2/(u-a+v-b)-snow
  }
  for(let z=Math.max(-half,t-1);z<=Math.min(half,b+2);z++)for(let x=Math.max(-half,l-1);x<=Math.min(half,r+2);x++){
   const i=terrainIndex(x,z),k=i*4;
   const a=Math.max(-half,x-1),d=Math.min(half,x+1),u=Math.max(-half,z-1),v=Math.min(half,z+1);
   const nx=slope(a,z,x,z,d,z),nz=slope(x,u,x,z,x,v);
   const f=127/Math.hypot(nx,1,nz);
   pixels[k]=Math.round(128+nx*f);pixels[k+1]=Math.round(128+f);pixels[k+2]=Math.round(128+nz*f);
   pixels[k+3]=Math.max(snowPack[i],snowPack[terrainIndex(a,z)],snowPack[terrainIndex(d,z)],snowPack[terrainIndex(x,u)],snowPack[terrainIndex(x,v)])>0?255:0
  }
  gl.bindTexture(gl.TEXTURE_2D,texture);
  gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,terrainSide,terrainSide,gl.RGBA,gl.UNSIGNED_BYTE,pixels)
 }
 function bind(){
  const base=profile?Math.round(profile.size)**2*24:0;
  gl.uniform2i(loc('contactVertices'),base,base+(land.refined||0));
  gl.uniform1i(loc('snowNormals'),17);
  gl.uniform1f(loc('snowSmoothing'),texture?spawn('landscape').components.surfaceInteraction.snowSmooth:0);
  if(texture){gl.activeTexture(gl.TEXTURE0+17);gl.bindTexture(gl.TEXTURE_2D,texture);gl.activeTexture(gl.TEXTURE0)}
 }
 function expand(src,length,extra,cells,gpu){
  extraVertices=0;
  const cfg=snowPack&&spawn('landscape').components.surfaceInteraction;
  if(!cfg?.snowDetail){buffer=mask=null;return 0}
  const half=Math.round(profile.size),row=half*2;
  const limit=climate.mobile()?768:3072;
  mask??=new Uint8Array(120*120);mask.fill(0);
  let count=0;
  for(let id=0;id<row*row&&count<limit;id++){
   if(cells?.has(id))continue;
   const k=terrainIndex(id%row-half,Math.floor(id/row)-half),h=snowPack[k];
   if(Math.max(Math.abs(h-snowPack[k+1]),Math.abs(h-snowPack[k+121]),Math.abs(h-snowPack[k+122]))<.001)continue;
   mask[id]=1;count++
  }
  if(!count)return 0;
  const size=length+count*144+extra;
  if(!buffer||buffer.length<size)buffer=new Float32Array(size+144*64);
  buffer.set(src.subarray(0,length));
  let out=length;
  // Monotone edge interpolation cannot overshoot the authored depth range.
  function tangent(a,b){return a*b>0?2*a*b/(a+b):0}
  function mid(a,b,at,step,shared){
   const avg=(a+b)*.5;
   if(!shared)return avg;
   const left=snowPack[at],right=snowPack[at+step];
   const delta=right-left;
   const bend=(tangent(left-snowPack[at-step],delta)-tangent(delta,snowPack[at+2*step]-right))/8;
   return avg+bend*cfg.snowSmooth
  }
  for(let id=0;id<row*row;id++)if(mask[id]){
   const a=id%row-half,b=Math.floor(id/row)-half,k=terrainIndex(a,b),j=id*36;
   const h=heights;
   h[0]=src[j+1];h[2]=src[j+7];h[8]=src[j+13];h[6]=src[j+31];
   h[1]=mid(h[0],h[2],k,1,mask[id-row]&&a>-half&&a<half-1);
   h[7]=mid(h[6],h[8],k+121,1,mask[id+row]&&a>-half&&a<half-1);
   h[3]=mid(h[0],h[6],k,121,a>-half&&mask[id-1]&&b>-half&&b<half-1);
   h[5]=mid(h[2],h[8],k+1,121,a<half-1&&mask[id+1]&&b>-half&&b<half-1);
   // Do not average a diagonal ridge down into the cut, or raise its floor.
   h[4]=mid(h[0],h[8],k,122,a>-half&&b>-half&&a<half-1&&b<half-1);
   buffer.fill(0,j,j+36);
   for(const i of corners){
    const x=(a+(i%3)*.5)*.5,z=(b+Math.floor(i/3)*.5)*.5;
    buffer[out++]=x;buffer[out++]=h[i];buffer[out++]=z;
    if(gpu){
     const edge=i===1||i===7?1:i===3||i===5?2:0;
     const start=k+(i===7?121:i===5?1:0);
     buffer[out++]=edge?snowPack[start]:packAt(x,z);
     buffer[out++]=edge?snowPack[start+(edge===1?1:121)]:0;buffer[out++]=edge
    }else{buffer[out++]=src[j+3];buffer[out++]=src[j+4];buffer[out++]=src[j+5]}
   }
  }
  if(extra)buffer.set(originalLand,out);
  gl.bufferData(gl.ARRAY_BUFFER,buffer.subarray(0,size),gl.DYNAMIC_DRAW);
  extraVertices=(out-length)/6;
  return extraVertices
 }
 return {normals,bind,expand,release,get extra(){return extraVertices}}
})();
function bindLayers(){
 snowMesh.bind();
 const sources=spawn('landscape')?.layers||{};
 const tints=[],response=[];
 for(const [i,name] of layers.entries()){
  const item=materialAssets.get(sources[name]);
  const mat=item?.finish?item:materialAssets.get('finish:'+name);
  gl.activeTexture(gl.TEXTURE0+i);bindSurfaceTexture(mat.slots[0].channels[0].id);
  gl.uniform1i(loc('layer'+i),i);
  tints.push(...linearRGB(mat.params.color));response.push(mat.params.rough,mat.params.metal)
 }
 gl.uniform3fv(loc('layerTint[0]'),tints);gl.uniform2fv(loc('layerResponse[0]'),response);
 gl.activeTexture(gl.TEXTURE5);gl.bindTexture(gl.TEXTURE_2D,weightMap);
 gl.uniform1i(loc('weightMap'),5);gl.activeTexture(gl.TEXTURE0);
 gl.uniform1i(loc('terrainVertices'),profile?Math.round(profile.size)**2*24+(land.refined||0)+snowMesh.extra:0)
}
function syncTerrainMesh(){
 if(!terrainDirty)return;
 terrainDirty=false;surfaceTracks.invalidate();land.refined=0;
 if(!profile){snowMesh.release();land.count=0;return}
 const wasDense=snowMesh.extra;
 const cells=Math.round(profile.size),row=cells*2,full=!dirtyRect;
 const [left,top,right,bottom]=dirtyRect||[-cells,-cells,cells-1,cells-1];
 gl.bindBuffer(gl.ARRAY_BUFFER,land.buf);
 const extra=profile.decor?originalLand.length:0;
 const cfg=snowPack&&spawn('landscape').components.surfaceInteraction;
 for(let z=Math.max(-cells,top);z<=Math.min(cells,bottom+1);z++)
  for(let x=Math.max(-cells,left);x<=Math.min(cells,right+1);x++){
   const index=terrainIndex(x,z),weights=terrainWeights(x,z);
   weightPixels.set(weights,4*index);
   if(cfg){
    const snow=cfg.coverage==='All terrain'?1:Math.max(0,1-(weights[0]+weights[1]+weights[2]+weights[3])/255);
    const t=clamp((ground(x*.5,z*.5)-cfg.snowLine)/cfg.snowFade,0,1);
    snowPack[index]=measuredSnow?measuredSnow.depth(index):scene.snowDepth?.[index]??cfg.pack*snow*t*t*(3-2*t)
   }
  }
 const corners=[[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]];
 for(let iz=Math.max(-cells,top);iz<=Math.min(cells-1,bottom);iz++){
  const start=((iz+cells)*row+Math.max(0,left+cells))*36;
  let k=start;
  for(let ix=Math.max(-cells,left);ix<=Math.min(cells-1,right);ix++){
   for(const [u,v] of corners){
    const x=ix+u,z=iz+v,rgb=groundColors[profile.surface];
    groundData[k++]=x*.5;groundData[k++]=ground(x*.5,z*.5)+(snowPack?.[terrainIndex(x,z)]||0);groundData[k++]=z*.5;
    for(const shift of [16,8,0])groundData[k++]=((rgb>>shift)&255)/255
   }
  }
  if(!full&&!wasDense&&!cfg?.snowDetail&&k>start)gl.bufferSubData(gl.ARRAY_BUFFER,start*4,groundData.subarray(start,k))
 }
 const length=row*row*36;
 gl.activeTexture(gl.TEXTURE0+17);
 snowMesh.normals(cfg,cells,left,top,right,bottom);
 const added=snowMesh.expand(groundData,length,extra,null,false);
 if(!added&&(full||wasDense||cfg?.snowDetail)){
  gl.bufferData(gl.ARRAY_BUFFER,(length+extra)*4,gl.DYNAMIC_DRAW);
  gl.bufferSubData(gl.ARRAY_BUFFER,0,groundData.subarray(0,length));
  if(extra)gl.bufferSubData(gl.ARRAY_BUFFER,length*4,originalLand)
 }

 gl.activeTexture(gl.TEXTURE5);gl.bindTexture(gl.TEXTURE_2D,weightMap);
 gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,121,121,gl.RGBA,gl.UNSIGNED_BYTE,weightPixels);gl.activeTexture(gl.TEXTURE0);
 land.count=(length+extra)/6+added;dirtyRect=null
}


// One bounded R8 field per active landscape. Neither stamps nor pose history
// belong to the authored scene. A MAX blend keeps overlapping tracks stable.
const surfaceTracks=(()=>{
 let owner=null,field=null,writer=null;
 let playerMarks=0,lastContact='waiting for stride';
 const stamps=[],history=[],drifts=[];
 let writers=new WeakMap(),coarse=null,carvers=[],sweeps=new WeakMap(),coats=new WeakMap();
 const fallen=new Map();
 function bodyContact(o,point,scale){
  const c=o.components.surfaceInteractor;
  if(!snowPack||mode==='edit'||!c?.enabled||!c.body||!c.pressure||hiddenObjects.has(o)||activation.blocked(o,'animation'))return;
  let row=fallen.get(o);
  if(!row){row={marks:[],next:0};fallen.set(o,row)}
  row.frame=skinFrame;
  if(time<row.next)return;
  row.next=time+(activeBudget?.device==='Mobile'?.1:.055);
  const cfg=owner.components.surfaceInteraction,mid=point('Chest')||point('Pelvis');
  if(!mid||eye&&hypot(...sub(mid,eye))>cfg.distance){
   for(const p of row.marks)p.hold=false;
   fallen.delete(o);return
  }
  const next=[];
  function sample(p,r){
   if(!p)return;
   const [x,y,z]=p,depth=packAt(x,z);
   if(!depth||floorAt(x,z,y)-ground(x,z)>c.tolerance)return;
   const force=clamp((snowSurface(x,z)-y+r)/depth,0,1)*c.pressure;
   if(force>0)next.push({x,z,force,pressure:force,radius:2*r*1.52/cfg.trailWidth,age:0})
  }
  const hip=point('Pelvis'),r=c.bodyRadius*scale;
  sample(mid,r);sample(hip,r*.92);
  if(hip)sample(mix(mid,hip,.5),r);
  sample(point('Head'),r*.72);
  for(const side of ['Left','Right']){
   for(const [role,size] of [['UpperArm',.67],['Forearm',.56],['Hand',.47],['Thigh',.69],['Shin',.61],['Foot',.54]])sample(point(side+role),r*size)
  }
  if(!row.hit&&next.length&&mid[1]-r<snowSurface(mid[0],mid[2])){
   row.hit=true;
   if(cfg.effects)contact(o,cfg.landEvent,mid[0],ground(mid[0],mid[2]),mid[2],0,c.bodyImpact)
  }
  if(row.marks.length===next.length&&next.every((p,i)=>{
   const q=row.marks[i];return !q.evicted&&Math.abs(q.x-p.x)+Math.abs(q.z-p.z)+Math.abs(q.force-p.force)<.035
  }))return;
  for(const old of row.marks)old.hold=false;
  row.marks=next;
  for(const p of next){p.hold=true;drifts.push(p)}
  dirty=true
 }
 function bindObjects(objects){
  carvers=snowPack?objects.filter(o=>o.components?.snowCarver?.enabled&&!actor(o)&&!hiddenObjects.has(o)):[]
 }
 function level(x,z){
  const pack=packAt(x,z);
  return ground(x,z)+pack+(pack&&coarse?gridSample(coarse,x*2,z*2,121):0)
 }
 function carve(o,a,b,radius){
  const c=o.components.snowCarver;
  if(!snowPack||!c?.enabled||mode==='edit'||paused||hiddenObjects.has(o)||activation.blocked(o,'render')||
     (eye&&Math.hypot(a[0]-eye[0],a[2]-eye[2])>c.range))return;
  const last=sweeps.get(o),travel=last?Math.max(hypot(...sub(a,last.a)),hypot(...sub(b,last.b))):0;
  if(last&&travel<radius*.45&&last.samples.every(m=>!m.evicted&&m.age<.06))return;
  const samples=[];
  sweeps.set(o,{a,b,samples});
  const mobile=activeBudget?.device==='Mobile',budget=mobile?12:32;
  const rows=last&&travel<3?clamp(Math.ceil(travel/radius),1,mobile?3:6):1;
  const steps=clamp(Math.ceil(hypot(...sub(a,b))/radius),0,Math.floor(budget/rows)-1);
  for(let i=1;i<=rows;i++){
   const u=i===rows?a:mix(last.a,a,i/rows),v=i===rows?b:mix(last.b,b,i/rows);
   for(let j=0;j<=steps;j++){
    const [x,y,z]=steps?mix(u,v,j/steps):u;
    const depth=packAt(x,z);
    if(!depth||y+radius<ground(x,z))continue;
    const amount=clamp((snowSurface(x,z)-y+radius)/depth,0,1);
    if(amount>0){const m=press(x,z,c.pressure*amount,2*radius/owner.components.surfaceInteraction.trailWidth);if(m)samples.push(m)}
   }
  }
 }
 function objects(){
  if(!snowPack||mode==='edit'||paused)return;
  for(const o of carvers){
   const c=o.components.snowCarver,p=window.propertyAnimator?.pose(o)||o;
   if(p.visible===false||p.presentationHidden)continue;
   carve(o,transform(p,[c.x,c.y,c.z]),transform(p,[c.endX,c.endY,c.endZ]),c.radius*Math.max(...p.scale))
  }
 }
 function weapon(o,model,pose,at,s,flip,grip){
  const c=o.components.snowCarver;
  if(!c?.enabled)return;
  const bone=c.joint==='Self'?null:pose[skeletonBinding(model).names.get(c.joint)];
  if(!bone&&c.joint!=='Self')return;
  function end(x,y,z){
   if(!bone)return at(x,y,z);
   const u=i=>s*(bone[i+12]+bone[i]*x+bone[i+4]*y+bone[i+8]*z);
   if(grip&&c.joint==='HandR')return grip(x,y,z);
   return at(u(0)*flip,u(1)-s*model.min,u(2)*flip)
  }
  carve(o,end(c.x,c.y,c.z),end(c.endX,c.endY,c.endZ),c.radius)
 }
 function response(o,dt,state){
  const c=o.components.snowResponse;
  if(!snowPack||!c?.enabled||mode==='edit'||activation.blocked(o,'animation')||activation.blocked(o,'render')){state.snowBlend=0;return}
  const pos=o.type==='player'?hero:npcStates.get(o.id)?.pos;
  if(!pos)return;
  const [x,y,z]=pos,depth=Math.max(0,snowSurface(x,z)-y);
  const target=c.gait&&(o.type!=='player'||grounded)?clamp(depth/c.fullDepth,0,1)*clamp(state.speed/1.4,0,1):0;
  state.snowBlend=(state.snowBlend||0)+(target-(state.snowBlend||0))*(1-exp(-dt*9));
  if(!c.coat)return;
  let row=coats.get(o);
  if(!row){if(!depth)return;coats.set(o,row={line:0,tint:[1,3,5].map(i=>parseInt(c.color.slice(i,i+2),16)/255)})}
  const wet=Math.min(c.height,depth);
  row.line=wet>row.line?Math.min(wet,row.line+dt*c.height/c.stick):Math.max(wet,row.line-dt*c.height/c.melt);
  row.base=y;row.amount=c.amount
 }
 function coating(o){return mode!=='edit'&&o.components.snowResponse?.enabled&&o.components.snowResponse.coat?coats.get(o):null}
 // Sweep a rounded channel through the raised layer between foot plants.
 // Each sample has its own lifetime, even if another actor crosses it.
 function press(x,z,pressure,radius=1){
  if(!snowPack||!pressure||Math.max(Math.abs(x),Math.abs(z))>terrainExtent()||packAt(x,z)<=.001)return;
  if(!drifts.length&&!history.length)age=time;
  const mark={x,z,pressure,radius,age:0,force:pressure};
  drifts.push(mark);dirty=true;
  return mark
 }
 function wade(o){
  if(!snowPack||mode==='edit')return;
  const c=o.components.surfaceInteractor,player=o.type==='player';
  if(!c?.enabled||!c.pressure||player&&!grounded||hiddenObjects.has(o)||activation.blocked(o,'render')||activation.blocked(o,'animation'))return;
  const pos=player?hero:npcStates.get(o.id)?.pos;
  if(!pos)return;
  const [x,y,z]=pos;
  if(Math.abs(y-ground(x,z))>c.tolerance)return;
  const last=writers.get(o);
  if(last&&Math.hypot(last.x-x,last.z-z)<.17&&last.age<.06&&!last.evicted)return;
  const mark=press(x,z,c.pressure);
  if(mark)writers.set(o,mark)
 }
 // Sample the already solved pose once per travel interval. The fixed tick
 // trail still covers movement skipped by a slow or distant pose update.
 function legs(o,model,pose,at,scale,flip){
  const mark=writers.get(o);
  if(!mark||mark.sampled||mode==='edit')return;
  mark.sampled=true;
  const c=o.components.surfaceInteractor,names=skeletonBinding(model).names;
  for(const name of [c.left,c.right]){
   const bone=pose[names.get(name)];
   if(!bone)continue;
   const [x,y,z]=at(bone[12]*scale*flip,(bone[13]-model.min)*scale,bone[14]*scale*flip);
   const amount=clamp((snowSurface(x,z)-y+.08)/.22,0,1);
   if(amount>0&&Math.hypot(x-mark.x,z-mark.z)<.95)press(x,z,c.pressure*amount,.56)
  }
 }
 function bankNoise(x,z){
  const i=Math.floor(x),j=Math.floor(z);
  function hash(a,b){
   let h=Math.imul(a,374761393)+Math.imul(b,668265263);
   h=Math.imul(h^(h>>>13),1274126177);
   return ((h^(h>>>16))>>>0)/4294967296-.5
  }
  x-=i;z-=j;x*=x*(3-2*x);z*=z*(3-2*z);
  return (hash(i,j)*(1-x)+hash(i+1,j)*x)*(1-z)+(hash(i,j+1)*(1-x)+hash(i+1,j+1)*x)*z
 }
 function bankProfile(d,c,amount){
  const t=clamp((d-.38)/.74,0,1);
  // Positive values compact, negative values bank snow beside the trail.
  const lip=Math.max(0,1-Math.abs(d-1.17)/.31);
  return amount*(c.packDown*(1-t*t*(3-2*t))-lip*lip*(3-2*lip)*c.bank/c.pack)
 }
 function combine(a,b){return a>0||b>0?Math.max(a,b):Math.min(a,b)}
 function offset(amount){return -clamp(amount,-.55,1)}
 // Keep a low-resolution trail beyond the fine cell budget. Shared edge
 // vertices follow this grid where refined triangles meet coarse terrain.
 function coarseTrail(c,half){
  coarse??=new Float32Array(terrainSide**2);
  coarse.fill(0);
  for(const mark of drifts){
   const {x,z,force}=mark,r=Math.max(.38,c.trailWidth*.5*mark.radius),reach=r*1.36;
   for(let b=Math.max(-half,Math.ceil(2*(z-reach)));b<=Math.min(half,2*(z+reach));b++)
    for(let a=Math.max(-half,Math.ceil(2*(x-reach)));a<=Math.min(half,2*(x+reach));a++){
     const i=terrainIndex(a,b);
     const amount=bankProfile(Math.hypot(a*.5-x,b*.5-z)/r,c,force);
     coarse[i]=combine(coarse[i],amount)
    }
  }
  for(let i=0;i<coarse.length;i++)coarse[i]=snowPack[i]*offset(coarse[i])
 }
 let age=0,refresh=0,dirty=false,lastCell='',scratch=null;
 let atlas=null,topology='',gpuCount=0;
 const bindings=new WeakMap();
 function invalidate(){dirty=true;topology='';gpuCount=0}
 function releaseAtlas(){
  if(atlas){
   textureBudget.release(atlas.texture);gl.deleteTexture(atlas.texture);
   gl.deleteFramebuffer(atlas.buffer);atlas=null
  }
  gpuCount=0;topology=''
 }
 function bindGeometry(shader,on){
  if(!gpuCount||!atlas)return false;
  let u=bindings.get(shader);
  if(!u){
   const at=k=>gl.getUniformLocation(shader,k);
   u={count:at('snowCount'),scale:at('snowScale')};bindings.set(shader,u);
   gl.uniform1i(at('snowField'),16);gl.uniform1i(at('snowSoles'),15)
  }
  gl.uniform1i(u.count,on?gpuCount:0);
  if(!on)return false;
  gl.activeTexture(gl.TEXTURE0+16);gl.bindTexture(gl.TEXTURE_2D,atlas.texture);
  gl.activeTexture(gl.TEXTURE15);gl.bindTexture(gl.TEXTURE_2D,field?.texture||atlas.texture);
  gl.activeTexture(gl.TEXTURE0);
  gl.uniform4f(u.scale,1/profile.size,field?owner.components.surfaceInteraction.depth:0,0,0);
  return true
 }
 function paintDrifts(c,mobile){
  const size=Math.min(maxSceneSide,mobile?512:1024);
  if(atlas&&atlas.size!==size)releaseAtlas();
  const w=writer??=createWriter();
  if(!atlas){
   const texture=gl.createTexture(),buffer=gl.createFramebuffer();
   gl.activeTexture(gl.TEXTURE0+16);gl.bindTexture(gl.TEXTURE_2D,texture);
   gl.texStorage2D(gl.TEXTURE_2D,1,gl.RG8,size,size);
   for(const p of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,p,gl.LINEAR);
   for(const p of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,p,gl.CLAMP_TO_EDGE);
   gl.bindFramebuffer(gl.FRAMEBUFFER,buffer);
   gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,texture,0);
   textureBudget.allocate(texture,size,size,1,2);atlas={texture,buffer,size}
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER,atlas.buffer);gl.viewport(0,0,size,size);
  gl.clearBufferfv(gl.COLOR,0,new Float32Array(4));
  gl.useProgram(w.shader);gl.bindVertexArray(w.vao);
  gl.uniform4f(w.settings,c.packDown,c.bank/c.pack,c.churn,profile.size/size);
  gl.enable(gl.BLEND);gl.blendEquation(gl.MAX);
  let k=0;
  for(const m of drifts){
   const width=m.radius*c.trailWidth*1.4/profile.size;
   w.data[k++]=2*m.x/profile.size;w.data[k++]=2*m.z/profile.size;
   w.data[k++]=0;w.data[k++]=1;w.data[k++]=width;w.data[k++]=width;
   w.data[k++]=m.force;w.data[k++]=-1
  }
  gl.bindBuffer(gl.ARRAY_BUFFER,w.buffer);gl.bufferData(gl.ARRAY_BUFFER,w.data,gl.STREAM_DRAW,0,k);
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,drifts.length);fxDraws++;
  gl.blendEquation(gl.FUNC_ADD);gl.disable(gl.BLEND);gl.bindVertexArray(null);
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,canvas.width,canvas.height);
  gl.activeTexture(gl.TEXTURE0);gl.useProgram(program)
 }
 // Fade the last 15 cm into the coarse triangulation at the detail budget boundary.
 function borderBlend(cells,id,row,a,half,t,r){
  const gap=Math.min(a===-half||!cells.has(id-1)?t:1,a===half-1||!cells.has(id+1)?1-t:1,
   !cells.has(id-row)?r:1,!cells.has(id+row)?1-r:1);
  const f=clamp(1-gap/.30,0,1);
  return f*f*(3-2*f)
 }
 // Cache undeformed patches. Only a change in refined cells or terrain
 // requires another triangle upload. The shader handles all pressure changes.
 function gpuPatches(c,mobile,cells,half,row,n,base){
  paintDrifts(c,mobile);
  land.surfaceRevision=(land.surfaceRevision||0)+1;
  const key=n+'|'+Array.from(cells.keys()).sort((a,b)=>a-b).join(',');
  if(key===topology)return;
  topology=key;
  const length=base+cells.size*n*n*36,extra=profile.decor?originalLand.length:0;
  if(!scratch||scratch.length<length+extra)scratch=new Float32Array(base+(mobile?c.mobileCells:c.cells)*n*n*36+extra);
  scratch.set(groundData.subarray(0,base));
  for(let j=0;j<base;j+=6){
   scratch[j+3]=snowPack[terrainIndex(scratch[j]*2,scratch[j+2]*2)];
   scratch[j+4]=scratch[j+5]=0
  }
  let k=base;
  const corners=[[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]];
  for(const [id,{a,b}] of cells){
   const j=id*36;
   scratch.fill(0,j,j+36);
   const left=a===-half||!cells.has(id-1),right=a===half-1||!cells.has(id+1);
   const top=!cells.has(id-row),bottom=!cells.has(id+row);
   for(let v=0;v<n;v++)for(let u=0;u<n;u++)for(const [i,l] of corners){
    const t=(u+i)/n,r=(v+l)/n,x=(a+t)*.5,z=(b+r)*.5;
    scratch[k++]=x;
    scratch[k++]=groundData[j+1]*(1-Math.max(t,r))+groundData[j+13]*Math.min(t,r)+groundData[j+(t>r?7:31)]*Math.abs(t-r);
    scratch[k++]=z;
    const horizontal=t>0&&t<1&&(r===0&&top||r===1&&bottom);
    const vertical=r>0&&r<1&&(t===0&&left||t===1&&right);
    scratch[k++]=packAt(horizontal?a*.5:x,vertical?b*.5:z);
    scratch[k++]=horizontal?packAt((a+1)*.5,z):vertical?packAt(x,(b+1)*.5):0;
    scratch[k++]=horizontal?1:vertical?2:-borderBlend(cells,id,row,a,half,t,r)
   }
  }
  if(extra)scratch.set(originalLand,length);
  gl.bindBuffer(gl.ARRAY_BUFFER,land.buf);
  const added=snowMesh.expand(scratch,length,extra,cells,true);
  if(!added)gl.bufferData(gl.ARRAY_BUFFER,scratch.subarray(0,length+extra),gl.DYNAMIC_DRAW);
  gpuCount=length/6+added;land.refined=(length-base)/6;land.count=gpuCount+extra/6
 }
 // Replace only touched triangles. The support surface stays fixed for navigation.
 function refine(c,mobile,view){
  const limit=c.deform?(mobile?c.mobileCells:c.cells):0;
  const half=Math.round(profile.size),row=half*2,base=row*row*36;
  const n=mobile?6:12,cells=new Map();
  const deep=snowPack&&drifts.length;
  if(!deep)coarse=null;
  if(deep)coarseTrail(c,half);
  function include(mark,trail){
   const x=trail?mark.x:mark[0],z=trail?mark.z:mark[1];
   const r=trail?c.trailWidth*.86*mark.radius:.64*Math.hypot(mark[4],mark[5]);
   if(Math.hypot(x-view[0],z-view[2])>Math.min(c.detail,c.distance)+r||!coverage(x,z))return;
   for(let b=Math.floor((z-r)*2);b<=(z+r)*2;b++)
    for(let a=Math.floor((x-r)*2);a<=(x+r)*2;a++){
     if(a< -half||b< -half||a>=half||b>=half)continue;
     const id=(b+half)*row+a+half;
     if(!cells.has(id)&&cells.size<limit)cells.set(id,{a,b,marks:[],trail:[]});
     const cell=cells.get(id);
     if(cell)(trail?cell.trail:cell.marks).push(mark)
    }
  }
  if(limit){
   if(deep)for(let i=drifts.length-1;i>=0;i--)include(drifts[i],true);
   for(let i=history.length-1;i>=0;i--)include(history[i],false)
  }
  if(deep&&(mobile?c.mobileGPU:c.gpu))return gpuPatches(c,mobile,cells,half,row,n,base);
  if(atlas)releaseAtlas();
  if(!deep&&!cells.size&&!land.refined&&!scratch)return;
  const extra=profile.decor?originalLand.length:0;
  const length=base+cells.size*n*n*36;
  if(!scratch||scratch.length<length+extra)scratch=new Float32Array(base+limit*n*n*36+extra);
  scratch.set(groundData.subarray(0,base));
  if(deep){
   // Share the same heights across the two triangles of every coarse quad.
   for(let b=-half,k=0;b<half;b++)for(let a=-half;a<half;a++,k+=36){
    const i=terrainIndex(a,b);
    scratch[k+1]+=coarse[i];scratch[k+19]+=coarse[i];scratch[k+7]+=coarse[i+1];
    scratch[k+13]+=coarse[i+122];scratch[k+25]+=coarse[i+122];scratch[k+31]+=coarse[i+121]
   }
  }
  let k=base;
  const heights=new Float32Array((n+1)**2),indices=[0,1,n+2,0,n+2,n+1];
  for(const [id,{a,b,marks,trail}] of cells){
   const j=id*36;
   scratch.fill(0,j,j+36);
   for(let v=0;v<=n;v++)for(let u=0;u<=n;u++){
    const x=(a+u/n)*.5,z=(b+v/n)*.5;
    const h=groundData[j+1]*(1-Math.max(u,v)/n)+groundData[j+13]*Math.min(u,v)/n+
     groundData[j+(u>v?7:31)]*Math.abs(u-v)/n;
    const depth=packAt(x,z);
    let dent=0,ridge=0,shift=0;
    const edge=(!u&&(a===-half||!cells.has(id-1)))||(u===n&&(a===half-1||!cells.has(id+1)))||
     (!v&&!cells.has(id-row))||(v===n&&!cells.has(id+row))||
     ((u===0||u===n)&&(v===0||v===n)&&!cells.has(id+(u?1:-1)+(v?row:-row)));
    if(deep&&edge)shift=gridSample(coarse,2*x,2*z,121);
    if(!edge){
     if(depth&&trail.length){
      let pressure=0;
      const grain=c.churn?bankNoise(x*2.65,z*2.65)*.72+bankNoise(x*6.73,z*6.73)*.28:0;
      for(const m of trail){
       const dx=x-m.x,dz=z-m.z;
       const radius=c.trailWidth*m.radius*.5,dist2=dx*dx+dz*dz;
       if(dist2>radius*radius*3.1)continue;
       const r=Math.sqrt(dist2)/radius,f=clamp((r-.35)/.59,0,1);
       const d=r+c.churn*grain*.26*f*f*(3-2*f);
       pressure=combine(pressure,bankProfile(d,c,m.force))
      }
      shift=depth*offset(pressure)
     }
     for(const [px,pz,dx,dz,w,l,power] of marks){
      const f=2*((x-px)*dx+(z-pz)*dz)/l,s=2*((z-pz)*dx-(x-px)*dz)/w;
      const d=Math.hypot(s,Math.max(0,Math.abs(f)-.64)/.36);
      dent=Math.max(dent,power*clamp((1.08-d)*2.3,0,1));
      ridge=Math.max(ridge,power*Math.max(0,1-Math.abs(d-1.12)*5))
     }
    }
    if(dent||ridge)shift+=c.depth*coverage(x,z)*(dent?-Math.min(1.65,dent):ridge*.18*c.rim);
    if(deep&&!edge){
     const fade=borderBlend(cells,id,row,a,half,u/n,v/n);
     if(fade)shift+=(gridSample(coarse,2*x,2*z,121)-shift)*fade
    }
    heights[v*(n+1)+u]=h+(snowPack?Math.max(-depth,shift):shift)
   }
   for(let v=0;v<n;v++)for(let u=0;u<n;u++)for(const off of indices){
    scratch[k++]=(a+(u+off%(n+1))/n)*.5;
    scratch[k++]=heights[v*(n+1)+u+off];scratch[k++]=(b+(v+Math.floor(off/(n+1)))/n)*.5;
    scratch[k++]=groundData[j+3];scratch[k++]=groundData[j+4];scratch[k++]=groundData[j+5]
   }
  }
  if(extra)scratch.set(originalLand,length);
  gl.bindBuffer(gl.ARRAY_BUFFER,land.buf);
  const added=snowMesh.expand(scratch,length,extra,cells,false);
  if(!added)gl.bufferData(gl.ARRAY_BUFFER,scratch.subarray(0,length+extra),gl.DYNAMIC_DRAW);
  land.surfaceRevision=(land.surfaceRevision||0)+1;
  land.refined=(length-base)/6;land.count=(length+extra)/6+added;
  if(!deep&&!cells.size)scratch=null
 }
 function configure(landscape){
  const next=landscape?.components.surfaceInteraction?.enabled?landscape:null;
  if(owner!==next||!snowPack&&drifts.length)clear();
  owner=next;dirty=true;
  if(!snowPack){drifts.length=0;writers=new WeakMap();coarse=null}
  if(!owner&&writer){
   gl.deleteBuffer(writer.buffer);gl.deleteProgram(writer.shader);gl.deleteVertexArray(writer.vao);writer=null
  }
 }
 function clear(){
  releaseAtlas();
  playerMarks=0;lastContact='waiting for stride';
  if(scratch){land.surfaceRevision=(land.surfaceRevision||0)+1;terrainDirty=true;dirtyRect=null;scratch=null}
  fallen.clear();writers=new WeakMap();coats=new WeakMap();sweeps=new WeakMap();coarse=null;drifts.length=history.length=stamps.length=0;age=refresh=0;dirty=true;lastCell='';
  if(field){
   textureBudget.release(field.texture);gl.deleteTexture(field.texture);
   gl.deleteFramebuffer(field.buffer);field=null
  }
 }
 function preview([x,,z]){
  const c=spawn('player')?.components.surfaceInteractor;
  const {width=.155,length=.35,pressure=1,tread=.28}=c||{};
  const patch=press(x,z,pressure,1.2);
  const offset=Math.max(.13,width*.65);
  for(const side of [-1,1])stamps.push(Object.assign([x+side*offset,z-side*length*.7,0,-1,width,length,pressure,tread],{patch}))
 }
 // Match the landscape weight map at the contact point without a GPU readback.
 function coverage(x,z){
  if(Math.max(Math.abs(x),Math.abs(z))>terrainExtent())return 0;
  if(owner.components.surfaceInteraction.coverage==='All terrain')return 1;
  const a=2*x,b=2*z,i=Math.floor(a),j=Math.floor(b);
  function snow(u,v){
   const k=4*terrainIndex(clamp(u,-60,60),clamp(v,-60,60));
   return Math.max(0,1-(weightPixels[k]+weightPixels[k+1]+weightPixels[k+2]+weightPixels[k+3])/255)
  }
  const row=v=>snow(i,v)*(1-a+i)+snow(i+1,v)*(a-i);
  return row(j)*(1-b+j)+row(j+1)*(b-j)
 }
 function contact(o,name,x,y,z,yaw,amount){
  if(!amount||!window.ivyParticles?.listens(name)||activation.blocked(o,'particles'))return;
  const strength=amount*coverage(x,z);
  // Launch powder at the loose surface, attenuating it on compacted trails.
  const loose=packAt(x,z),pressed=coarse&&snowPack?gridSample(coarse,x*2,z*2,121):0;
  const remaining=clamp(loose+pressed,0,loose);
  if(strength>0)window.ivyParticles?.emitAt(name,[x,y+.025+remaining*.88,z],yaw*180/PI,strength*(loose?(.55+.85*remaining/loose):1))
 }
 function onLanding(o,x,y,z,yaw,speed){
  const c=o.components.surfaceInteractor;
  if(!owner||!c?.enabled||!c.pressure||hiddenObjects.has(o)||activation.blocked(o,'render')||activation.blocked(o,'animation'))return;
  const cfg=owner.components.surfaceInteraction;
  if(speed<cfg.threshold||Math.abs(y-ground(x,z))>c.tolerance)return;
  const dir=front(yaw),side=right(yaw),impact=clamp(speed/6,.35,2);
  let contacts=0;
  for(const sign of [-1,1]){
   const spread=sign*Math.max(.125,c.width*.64);
   const px=x+side[0]*spread,pz=z+side[2]*spread,h=ground(px,pz);
   if(Math.abs(y-h)>c.tolerance+.15||floorAt(px,pz,y)-h>c.tolerance)continue;
   stamps.push([px,pz,dir[0],dir[2],c.width,c.length,c.pressure*(1+impact*cfg.impact),c.tread]);
   contacts++
  }
  if(!contacts)return;
  const patch=press(x,z,c.pressure*(1+cfg.impact*impact),1+.24*impact);
  for(let i=stamps.length-contacts;i<stamps.length;i++)stamps[i].patch=patch;
  if(o.type==='player'){playerMarks+=contacts;lastContact='landing'}
  climate.foot(x,y,z,impact*c.pressure,true);
  if(cfg.effects)contact(o,cfg.landEvent,x,y,z,yaw,c.pressure*cfg.landFX*impact)
 }
 // Emit at the fixed simulation tick that crosses each plant. Rendering can
 // run slower than locomotion or reuse poses without losing a footfall.
 function step(o,state,from,cycles,startX,startZ){
  if(!owner||mode==='edit'||!(cycles>0))return;
  const c=o.components.surfaceInteractor,player=o.type==='player';
  if(!c.pressure)return;
  if(player&&!grounded){lastContact='airborne';return}
  if(hiddenObjects.has(o)||activation.blocked(o,'animation')||activation.blocked(o,'render')){
   if(player)lastContact='inactive';
   return
  }
  // Half-open interval (from, from + cycles], including cycle wrap.
  const rightPhase=c.phase%1,leftPhase=(rightPhase+.5)%1;
  const r=rightPhase>from?rightPhase-from:1-from+rightPhase;
  const l=leftPhase>from?leftPhase-from:1-from+leftPhase;
  if(Math.min(r,l)>cycles)return;
  const npc=player?null:npcStates.get(o.id);
  if(!player&&!npc)return;
  const root=player?hero:npc.pos;
  if(Math.abs(root[1]-ground(root[0],root[2]))>c.tolerance){
   if(player)lastContact='off terrain';
   return
  }
  const heading=player?facing:npcHeading(npc);
  const model=actorRig(o),names=skeletonBinding(model).names;
  const flip=player&&p.reverse>.5?-1:1;
  const scale=model.scale*visualScale(o)*(player?p.body:1)*flip;
  const forward=front(heading),side=right(heading);
  const dx=forward[0]*flip,dz=forward[2]*flip;
  function plant(name,phase,offset){
   const index=names.get(name);
   if(index===undefined){if(player)lastContact='missing '+name;return}
   // Evaluate just the locomotion pose, never skin vertices or advance events.
   const layers=locomotionLayers(o,state.blendSpeed,0,phase);
   const bone=model.solve(layers,true)[index];
   const t=offset/cycles;
   const x=startX+(root[0]-startX)*t,z=startZ+(root[2]-startZ)*t;
   const px=x+scale*(side[0]*bone[12]+forward[0]*bone[14])+dx*c.length*.16;
   const pz=z+scale*(side[2]*bone[12]+forward[2]*bone[14])+dz*c.length*.16;
   const y=ground(px,pz);
   if(!Number.isFinite(px+pz)||Math.abs(root[1]-y)>c.tolerance+.15){
    if(player)lastContact='outside foot tolerance';
    return
   }
   if(floorAt(px,pz,root[1])-y>c.tolerance){if(player)lastContact='on platform';return}
   if(player){playerMarks++;lastContact=name}
   const boot=[px,pz,dx,dz,c.width,c.length,c.pressure,c.tread];
   boot.patch=press(px,pz,c.pressure,.61);
   stamps.push(boot);
   const cfg=owner.components.surfaceInteraction;
   climate.foot(px,y,pz,c.pressure,false);
   if(cfg.effects){
    const {walkSpeed,runSpeed}=o.components.animator;
    const speed=clamp((state.speed-walkSpeed)/Math.max(.01,runSpeed-walkSpeed),0,1);
    const amount=c.pressure*(cfg.walkFX+(cfg.runFX-cfg.walkFX)*speed);
    // Local +Z points opposite travel, including strafing and backing up.
    contact(o,cfg.stepEvent,px,y,pz,atan2(startX-root[0],startZ-root[2]),amount)
   }
  }
  if(r<=cycles)plant(c.right,rightPhase,r);
  if(l<=cycles)plant(c.left,leftPhase,l)
 }
 function createWriter(){
  const shader=gl.createProgram();
  attachSceneShader(shader,gl.VERTEX_SHADER,`
   layout(location=0) in vec4 frame;
   layout(location=1) in vec4 boot;
   flat out vec4 sole;
   out vec2 q;
   void main(){
    sole=boot;
    q=vec2((gl_VertexID&1)==0?-1.:1.,gl_VertexID<2?-1.:1.)*1.25;
    vec2 forward=frame.zw,side=vec2(-forward.y,forward.x);
    gl_Position=vec4(frame.xy+mat2(side,forward)*(q*sole.xy),0.,1.);
   }`);
  attachSceneShader(shader,gl.FRAGMENT_SHADER,`
   in vec2 q;
   flat in vec4 sole;
   out vec4 ink;
   uniform vec4 driftSettings;
   float grainAt(vec2 p){
    vec3 a=fract(p.xyx*vec3(.1031,.103,.0973));
    a+=dot(a,a.yzx+33.33);
    return fract((a.x+a.y)*a.z);
   }
   float grains(vec2 p){
    vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(grainAt(i),grainAt(i+vec2(1,0)),f.x),mix(grainAt(i+vec2(0,1)),grainAt(i+1.),f.x),f.y);
   }
   void main(){
    if(sole.w<0.){
     vec2 p=gl_FragCoord.xy*driftSettings.w;
     float g=grains(p*2.65)*.72+grains(p*6.73)*.28-.5;
     float r=length(q)*1.4;
     float d=r+driftSettings.z*g*.26*smoothstep(.35,.94,r);
     float cut=1.-smoothstep(.38,1.12,d);
     float bank=1.-smoothstep(0.,.31,abs(d-1.17));
     ink=vec4(cut*sole.z*driftSettings.x,bank*sole.z*driftSettings.y/.55,0.,1.);
     return;
    }
    float arch=exp(-pow(abs(q.y+.24)*5.,2.));
    vec2 p=vec2(q.x*(1.02+.28*arch-.09*q.y),q.y);
    float d=length(vec2(p.x,max(abs(p.y)-.64,0.)/.36));
    float edge=max(.09,fwidth(d)*.62);
    float grooves=1.-smoothstep(.055,.16,abs(fract(q.y*3.6+.21*abs(q.x))-.5));
    float depth=(1.-smoothstep(1.-edge,1.+edge,d))*(1.-.34*arch);
    // Lower fifth stores the outer bank. Compression wins on overlap.
    float bank=1.-smoothstep(.92,1.24,d);
    ink=vec4(sole.z>0. ? .2*bank*smoothstep(0.,.2,sole.z)+.8*depth*min(1.,sole.z)*(1.-sole.w*grooves) : 0.,0.,0.,1.);
   }`);
  gl.linkProgram(shader);checkSceneProgram(shader,'Footprints');
  const vao=gl.createVertexArray(),buffer=gl.createBuffer();
  gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  for(let i=0;i<2;i++){
   gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,4,gl.FLOAT,false,32,16*i);
   gl.vertexAttribDivisor(i,1)
  }
  gl.bindVertexArray(null);
  return {shader,vao,buffer,settings:gl.getUniformLocation(shader,'driftSettings'),data:new Float32Array(3072*8)}
 }
 function paint(size,span,repaint){
  writer??=createWriter();
  const w=writer;
  if(!field){
   const texture=gl.createTexture(),buffer=gl.createFramebuffer();
   gl.activeTexture(gl.TEXTURE15);gl.bindTexture(gl.TEXTURE_2D,texture);
   gl.texStorage2D(gl.TEXTURE_2D,1,gl.R8,size,size);
   for(const p of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,p,gl.LINEAR);
   for(const p of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,p,gl.CLAMP_TO_EDGE);
   gl.bindFramebuffer(gl.FRAMEBUFFER,buffer);
   gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,texture,0);
   gl.clearBufferfv(gl.COLOR,0,new Float32Array(4));textureBudget.allocate(texture,size,size,1,1);
   field={texture,buffer,size,span}
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER,field.buffer);gl.viewport(0,0,size,size);
  if(repaint)gl.clearBufferfv(gl.COLOR,0,new Float32Array(4));
  gl.useProgram(w.shader);gl.bindVertexArray(w.vao);
  gl.enable(gl.BLEND);gl.blendEquation(gl.MAX);
  const rows=repaint?history:stamps;
  let k=0;
  for(const [x,z,dx,dz,width,length,pressure,tread] of rows){
   w.data[k++]=x*2/span;w.data[k++]=z*2/span;w.data[k++]=dx;w.data[k++]=dz;
   w.data[k++]=width/span;w.data[k++]=length/span;w.data[k++]=pressure;w.data[k++]=tread
  }
  if(k){
   gl.bindBuffer(gl.ARRAY_BUFFER,w.buffer);
   gl.bufferData(gl.ARRAY_BUFFER,w.data,gl.STREAM_DRAW,0,k);
   gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,rows.length);fxDraws++
  }
  stamps.length=0;
  gl.blendEquation(gl.FUNC_ADD);gl.disable(gl.BLEND);gl.bindVertexArray(null);
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,canvas.width,canvas.height);
  gl.activeTexture(gl.TEXTURE0);gl.useProgram(program)
 }
 function update(view){
  if(!owner)return;
  const cfg=owner.components.surfaceInteraction;
  const mobile=(activeBudget?.device??(document.body.classList.contains('touchUI')?'Mobile':'Desktop'))==='Mobile';
  const span=profile.size,size=Math.min(maxSceneSide,Number(mobile?cfg.mobile:cfg.desktop));
  if(field&&(field.span!==span||field.size!==size))clear();
  for(const [o,row] of fallen)if(row.frame!==skinFrame){
   for(const mark of row.marks)mark.hold=false;
   fallen.delete(o)
  }
  if(!history.length&&!stamps.length&&!drifts.length)return;
  if(!history.length&&!drifts.length)age=time;
  let repaint=false;
  const cap=mobile?cfg.mobileHistory:cfg.history;
  if(cfg.recovery&&time>=refresh){
   const elapsed=Math.max(0,time-age)*(1+cfg.refill*(atmosphere?.snow||0)/1000);
   refresh=time+Math.min(1,cfg.recovery/16);
   for(let i=drifts.length-1;i>=0;i--){
    const mark=drifts[i];
    if(mark.hold)continue;
    mark.age+=elapsed/cfg.recovery;
    if(mark.age>=1)drifts.splice(i,1);
    else mark.force=mark.pressure*(1-mark.age)
   }
   for(let i=history.length-1;i>=0;i--){
    const m=history[i];m[9]+=elapsed/cfg.recovery;
    const buried=m.patch?m.patch.age*packAt(m[0],m[1])/cfg.burial:0;
    if(m[9]>=1||buried>=1||m.patch?.age>=1)history.splice(i,1);
    else m[6]=m[8]*(1-Math.max(m[9],buried));
   }
   repaint=!!field;age=time;dirty=true
  }else if(!cfg.recovery)age=time;
  if(drifts.length>cap*3){
   let remove=drifts.length-cap*3,keep=0;
   for(const mark of drifts){
    if(remove&&!mark.hold){mark.evicted=true;remove--}
    else drifts[keep++]=mark
   }
   drifts.length=keep;
   if(remove)for(const mark of drifts.splice(0,remove))mark.evicted=true
  }
  for(const m of stamps){m.push(m[6],0);history.push(m)}
  if(snowPack)for(let i=history.length-1;i>=0;i--){
   const m=history[i];
   if(!m.patch||m.patch.evicted||!packAt(m[0],m[1])){history.splice(i,1);repaint=true}
  }
  if(history.length>cap){history.splice(0,history.length-cap);repaint=true}
  const cell=cfg.deform?[Math.floor(view[0]),Math.floor(view[2]),mobile].join('/'):'';
  if(stamps.length||repaint){paint(size,span,repaint);dirty=true}
  if(dirty||cell!==lastCell){refine(cfg,mobile,view);dirty=false;lastCell=cell}
 }
 function bind(){
  gl.uniform1i(loc('trackMap'),15);
  gl.uniform1i(loc('tracksOn'),!!field);
  if(!field)return;
  const c=owner.components.surfaceInteraction;
  gl.activeTexture(gl.TEXTURE15);gl.bindTexture(gl.TEXTURE_2D,field.texture);gl.activeTexture(gl.TEXTURE0);
  gl.uniform4f(loc('trackArea'),1/field.span,1/field.size,c.detail,c.distance);
  gl.uniform4f(loc('trackStyle'),c.depth,c.normal,c.darken,c.parallax);
  gl.uniform3f(loc('trackTrace'),c.steps,c.shadow,c.coverage==='Snow layer'?1:0);
  gl.uniform2f(loc('trackFinish'),c.rim,c.ice)
 }
 function report(){
  if(!owner)return '';
  const c=spawn('player')?.components.surfaceInteractor;
  const status=!c?'add Surface Interactor':!c.enabled?'disabled':!c.pressure?'zero pressure':lastContact;
  return 'Footprints    '+playerMarks+' player stamps · '+status+(snowPack?' · '+Math.round(packAt(hero[0],hero[2])*100)+' cm pack '+(gpuCount?'GPU':'CPU'):'')+(land.refined?' · '+land.refined/3+' detail tris':'')
 }
 return {bindGeometry,bodyContact,bindObjects,objects,weapon,response,coating,level,invalidate,configure,clear,legs,wade,preview,step,land:onLanding,update,bind,report}
})();
