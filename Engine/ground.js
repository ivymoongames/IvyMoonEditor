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
function setActiveTerrain(terrain=null){
 const next=worldSettings('landscape'),key=JSON.stringify(next);
 if(terrainKey===key&&activeTerrain===terrain&&currentPaint===scene.paint)return;
 profile=next;terrainKey=key;activeTerrain=profile?terrain:null;currentPaint=scene.paint;dirtyRect=null;terrainDirty=true
}
let currentPaint;
const groundColors={Snow:0xc3d8eb,Grass:0x668445,Dirt:0x825c43,Stone:0x797777,Sand:0xd5b77f};
const groundData=new Float32Array(120*120*36);
const layers=Object.keys(groundColors),weightPixels=new Uint8Array(121*121*4);
const weightMap=gl.createTexture();
gl.bindTexture(gl.TEXTURE_2D,weightMap);
gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA8,121,121);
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
function bindLayers(){
 const sources=spawn('landscape')?.layers||{};
 const tints=[],response=[];
 for(const [i,name] of layers.entries()){
  const item=materialAssets.get(sources[name]);
  const mat=item?.finish?item:materialAssets.get('finish:'+name);
  gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,mat.slots[0].channels[0].id);
  gl.uniform1i(loc('layer'+i),i);
  tints.push(...linearRGB(mat.params.color));response.push(mat.params.rough,mat.params.metal)
 }
 gl.uniform3fv(loc('layerTint[0]'),tints);gl.uniform2fv(loc('layerResponse[0]'),response);
 gl.activeTexture(gl.TEXTURE5);gl.bindTexture(gl.TEXTURE_2D,weightMap);
 gl.uniform1i(loc('weightMap'),5);gl.activeTexture(gl.TEXTURE0);
 gl.uniform1i(loc('terrainVertices'),profile?Math.round(profile.size)**2*24:0)
}
function syncTerrainMesh(){
 if(!terrainDirty)return;
 terrainDirty=false;
 if(!profile){land.count=0;return}
 const cells=Math.round(profile.size),row=cells*2,full=!dirtyRect;
 const [left,top,right,bottom]=dirtyRect||[-cells,-cells,cells-1,cells-1];
 gl.bindBuffer(gl.ARRAY_BUFFER,land.buf);
 const extra=profile.decor?originalLand.length:0;
 if(full)gl.bufferData(gl.ARRAY_BUFFER,groundData.byteLength+extra*4,gl.DYNAMIC_DRAW);
 const corners=[[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]];
 for(let iz=Math.max(-cells,top);iz<=Math.min(cells-1,bottom);iz++){
  const start=((iz+cells)*row+Math.max(0,left+cells))*36;
  let k=start;
  for(let ix=Math.max(-cells,left);ix<=Math.min(cells-1,right);ix++){
   for(const [u,v] of corners){
    const x=ix+u,z=iz+v,rgb=groundColors[profile.surface];
    groundData[k++]=x*.5;groundData[k++]=ground(x*.5,z*.5);groundData[k++]=z*.5;
    for(const shift of [16,8,0])groundData[k++]=((rgb>>shift)&255)/255
   }
  }
  if(!full&&k>start)gl.bufferSubData(gl.ARRAY_BUFFER,start*4,groundData.subarray(start,k))
 }
 const length=row*row*36;
 if(full)gl.bufferSubData(gl.ARRAY_BUFFER,0,groundData.subarray(0,length));
 if(extra&&full)gl.bufferSubData(gl.ARRAY_BUFFER,length*4,originalLand);
 for(let z=Math.max(-cells,top);z<=Math.min(cells,bottom+1);z++)
  for(let x=Math.max(-cells,left);x<=Math.min(cells,right+1);x++)weightPixels.set(terrainWeights(x,z),4*terrainIndex(x,z));
 gl.activeTexture(gl.TEXTURE5);gl.bindTexture(gl.TEXTURE_2D,weightMap);
 gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,121,121,gl.RGBA,gl.UNSIGNED_BYTE,weightPixels);gl.activeTexture(gl.TEXTURE0);
 land.count=(length+extra)/6;dirtyRect=null
}

