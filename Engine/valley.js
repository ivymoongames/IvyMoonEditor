'use strict';
let seed=8791;
function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
const obstacles=[],snowColor=0xc3d8eb,wood=0x623f34;
const terrainRadius=15,terrainSide=terrainRadius*2+1,terrainLimit=8;
let activeTerrain=null,terrainDirty=false;
function baseGround(x,z){return clamp((x-4)*.36,0,2.52)+clamp((z-7)*.26,0,2.6)+clamp((-x-10)*.35,0,2.8)}
function terrainIndex(x,z){return (z+terrainRadius)*terrainSide+x+terrainRadius}
function terrainOffset(x,z){
 if(!activeTerrain||Math.abs(x)>=terrainRadius||Math.abs(z)>=terrainRadius)return 0;
 const ix=Math.floor(x),iz=Math.floor(z),u=x-ix,v=z-iz,i=terrainIndex(ix,iz);
 const a=activeTerrain[i],d=activeTerrain[i+terrainSide+1];
 // Same two triangles as the rendered cell, with the diagonal from a to d.
 return u>=v?a*(1-u)+activeTerrain[i+1]*(u-v)+d*v
 :a*(1-v)+activeTerrain[i+terrainSide]*(v-u)+d*u
}
function ground(x,z){return baseGround(x,z)+terrainOffset(x,z)}
function setActiveTerrain(terrain=null){
 if(activeTerrain===terrain)return;
 activeTerrain=terrain;terrainDirty=true
}
for(let x=-34;x<34;x++)for(let z=-34;z<34;z++){
 const pt=(i,j)=>[i,ground(i,j),j],a=pt(x,z),b=pt(x+1,z),c=pt(x+1,z+1),d=pt(x,z+1);
 let l=.86+.011*random()-.09*(a[1]!==b[1]?1:0)-.09*exp(-((x+3)**2+(z+10)**2)/42);
 const path=Math.abs(x+1.8-.38*z)<1.6&&z<7&&z>-8;
 if(path)l-=.009*random();
 tri(a,b,c,snowColor,l);tri(a,c,d,snowColor,l+.025*random())
}
const groundVertexEnd=vertices.length,decorAnchors=[];
function pine(x,z,h,y=ground(x,z)){
 rod([x,y,z],[x,y+h,z],.22,0,0x302738,5);

 // Wind-shaped boughs with snow on their upper faces.
 for(let j=0;j<11;j++){
 const y0=y+h*(.16+.069*j),r=h*(.185-.014*j);
 for(let i=0;i<8;i++){
 const a=(i+.41*j)*tau/8,rr=r*(.8+.18*sin(i*7+j*35+x));
 const branch=(angle,d,e)=>[x+cos(angle)*d,y0+e,z+sin(angle)*d];
 const l=branch(a-.54,rr*.76,-.09*h),q=branch(a,rr,-.11*h-.06*cos(a*9)),b=branch(a+.54,rr*.76,-.09*h);
 const top=[x,y0+.132*h,z],mid=branch(a,rr*.75,-.047*h);
 tri(top,l,q,0x122c32);tri(top,q,b,0x1a3540);
 tri(top,l,mid,0x98adbd,.72+.28*cos(a));tri(top,mid,b,0xbbccd7,.73+.27*cos(a))
 }
 }
}
for(let i=0;i<48;i++){
 let a=tau*i/48,x=sin(a)*41,z=cos(a)*41,h=7+random()*15;
 rod([x,-5,z],[x+2,h,z],12,0,0x26374b,7);
 rod([x+1,h*.5,z],[x+2,h+.2,z],5,0,0xb6d7e2,7)
}
for(let i=0;i<100;i++){
 const a=random()*tau,r=16+random()*17,x=sin(a)*r,z=cos(a)*r,start=vertices.length;
 pine(x,z,3+random()*6);decorAnchors.push({x,z,start,end:vertices.length})
}
for(let i=0;i<470;i++){
 let x=random()*30-15,z=random()*30-15;if(Math.abs(x)<3&&z>-4&&z<6)continue;
 let r=.02+random()*.13;const y=ground(x,z),start=vertices.length;
 rod([x,y-.02,z],[x,y+r*.8,z],r,.4*r,0x657b8d,4);
 decorAnchors.push({x,z,start,end:vertices.length})
}

for(let i=0;i<800;i++){
 const x=random()*20-10,z=random()*23-14;
 if(Math.abs(x)<2.8||z<-6&&x<0)continue;
 const y=ground(x,z),start=vertices.length;
 for(let k=0;k<4;k++)tri([x,y,z],[x+random()*.3-.15,y+random()*.27,z+.12],[x+.024,y,z],k%2?0x76624b:0x403735);
 decorAnchors.push({x,z,start,end:vertices.length})
}
const originalLand=new Float32Array(vertices),sculptedLand=new Float32Array(originalLand.length);
const land=batch(),snow=Array.from({length:2500},()=>[random()*26,random()*13,random()*26]);
function syncTerrainMesh(){
 if(!terrainDirty)return;
 terrainDirty=false;
 let data=originalLand;
 if(activeTerrain){
 data=sculptedLand;data.set(originalLand);
 for(let i=0;i<groundVertexEnd;i+=18){
 const a=terrainOffset(data[i],data[i+2]),b=terrainOffset(data[i+6],data[i+8]),c=terrainOffset(data[i+12],data[i+14]);
 if(!a&&!b&&!c)continue;
 data[i+1]+=a;data[i+7]+=b;data[i+13]+=c;
 const slope=clamp((b-a)*.17+(c-a)*.12,-.18,.12);
 for(let j=0;j<18;j+=6)for(let k=3;k<6;k++)data[i+j+k]*=1+slope
 }
 for(const {x,z,start,end} of decorAnchors){
 const offset=terrainOffset(x,z);
 if(offset)for(let i=start+1;i<end;i+=6)data[i]+=offset
 }
 }
 gl.bindBuffer(gl.ARRAY_BUFFER,land.buf);gl.bufferSubData(gl.ARRAY_BUFFER,0,data)
}
function weather(t,x,z){
 let arr=[];for(let i=0;i<p.snow;i++){
 let a=snow[i];arr.push((a[0]+t*.45-x+260)%26-13+x,(a[1]-t*(.9+i%5*.19)%13+13)%13,(a[2]-z+260)%26-13+z,1.25,1.4,1.5)
 }return arr
}
const terrainEnd=obstacles.length;
function buildHall(){

 box([-4,1.65,-11.5],8,3.3,8,wood);
 for(let j=0;j<13;j++)box([-4,.14+j*.26,-7.48],8.1,.23,.16,j%2?0x744736:0x593729);
 tri([-8,3.2,-7.43],[0,3.2,-7.43],[-4,6,-7.43],wood);
 for(let x of [-7.8,-5.35,-2.65,-.2])box([x,1.75,-7.28],.32,3.5,.38,0x352630);
 for(let x of [-6.6,-1.4]){
 box([x,1.8,-7.33],1.36,1.08,.16,0xff9133);
 for(let j=-1;j<=1;j++)box([x+.39*j,1.8,-7.2],.09,1.13,.1,wood);
 box([x,1.8,-7.2],1.4,.1,.1,wood)
 }
 box([-4,1.38,-7.3],2.35,2.76,.2,0x271d26);
 for(let x of [-4.5,-3.5])box([x,1.33,-7.16],.94,2.6,.1,0xbc4a13);
 for(let s of [-1,1]){
 let edge=-4+s*4.8;
 quad([-4,6.2,-6.6],[edge,3,-6.6],[edge,3,-16],[-4,6.2,-16],snowColor,s>0?.76:1);
 rod([edge,2.92,-6.6],[-4-s*.83,6.62,-6.6],.2,.14,0x38242b);
 rod([-4-s*.8,6.6,-6.6],[-4-s*1.12,7.25,-6.6],.15,0,0xbf934f);
 for(let off of [-.18,.18])rod([-4+off,3.65,-7.22],[-4-off,4.68,-7.22],.045,.045,0xffc65b);
 }
 for(let x of [-5.5,-2.5]){
 rod([x,0,-6.7],[x,1.75,-6.7],.11,.09,0x322636)
 }
// timber joints, carved gable, icicles, lanterns and log piles
for(let i=-15;i<=15;i++){
 let x=-4+i*.28,y=6.16-Math.abs(i)*.187;
 rod([x,y,-6.56],[x+.02,y-.09-random()*.36,-6.57],.036,0,0xcddfea,5);
 if(Math.abs(i)<13)box([x,(3.2+y)/2,-7.38],.258,y-3.2,.045,i%2?0x432a25:0x58382c)
}
for(let s of [-1,1]){
 const x=-4+s*1.39;
 box([x,1.65,-7.1],.31,3.3,.39,0x432a24);
 for(let j=0;j<4;j++)box([x,.3+j*.95,-7.1],.33,.09,.42,0x252534);
 for(let k=0;k<4;k++)for(let j=0;j<5-k;j++){
 let a=-4+s*(2.7+j*.25+k*.125),b=.16+.215*k;
 rod([a,b,-7],[a,b,-6.25],.128,.123,0x452a20);
 rod([a,b,-6.258],[a,b,-6.24],.098,.097,0x9e6a3a)
 }
 for(let k=0;k<8;k++)box([-4+s*(.071+k*.135),1.3,-7.025],.103,2.6,.134,0x211519);
 for(let y of [.42,2.08])box([-4+s*.59,y,-6.91],1.08,.085,.09,0x282434)
}
}
function floorAt(x,z,y){
 let h=ground(x,z);
 for(let o of obstacles)if(intersects(o,x,z,.26)&&o.top<=y+.13)h=Math.max(h,o.top);
 return h
}
function blocked(x,z,y){return Math.max(Math.abs(x),Math.abs(z))>15||obstacles.some(o=>intersects(o,x,z,.26)&&o.bottom<y+1.85&&o.top>y+.13)}
function travel(a,dx,dz){
 if(!blocked(a[0]+dx,a[2],a[1]))a[0]+=dx;
 if(!blocked(a[0],a[2]+dz,a[1]))a[2]+=dz
}
