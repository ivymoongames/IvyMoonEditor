'use strict';
let seed=8791;
function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
const obstacles=[],snowColor=0xc3d8eb,wood=0x623f34;
const starterFoliage={pine:[],pebble:[],grass:[]};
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
 let a=tau*i/48,x=sin(a)*51,z=cos(a)*51,h=7+random()*15;
 rod([x,-5,z],[x+2,h,z],12,0,0x26374b,7);
 rod([x+1,h*.5,z],[x+2,h+.2,z],5,0,0xb6d7e2,7)
}
for(let i=0;i<100;i++){
 const a=random()*tau,r=32+random()*5,x=sin(a)*r,z=cos(a)*r;
 starterFoliage.pine.push([x,z,(3+random()*6)/6,0]);
}
for(let i=0;i<470;i++){
 let x=random()*30-15,z=random()*30-15;if(Math.abs(x)<3&&z>-4&&z<6)continue;
 starterFoliage.pebble.push([x,z,(.02+random()*.13)/.13,0]);
}

for(let i=0;i<800;i++){
 const x=random()*20-10,z=random()*23-14;
 if(Math.abs(x)<2.8||z<-6&&x<0)continue;
 starterFoliage.grass.push([x,z,.65+random()*.6,random()*tau]);
}
const originalLand=new Float32Array(vertices);
const land=batch(),snow=Array.from({length:2500},()=>[random()*26,random()*13,random()*26]);
function weather(t,x,z){
 let arr=[];for(let i=0;i<(atmosphere?.snow||0);i++){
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
// Timber joints, carved gable, icicles and lanterns.
for(let i=-15;i<=15;i++){
 let x=-4+i*.28,y=6.16-Math.abs(i)*.187;
 rod([x,y,-6.56],[x+.02,y-.09-random()*.36,-6.57],.036,0,0xcddfea,5);
 if(Math.abs(i)<13)box([x,(3.2+y)/2,-7.38],.258,y-3.2,.045,i%2?0x432a25:0x58382c)
}
for(let s of [-1,1]){
 const x=-4+s*1.39;
 box([x,1.65,-7.1],.31,3.3,.39,0x432a24);
 for(let j=0;j<4;j++)box([x,.3+j*.95,-7.1],.33,.09,.42,0x252534);
 for(let k=0;k<8;k++)box([-4+s*(.071+k*.135),1.3,-7.025],.103,2.6,.134,0x211519);
 for(let y of [.42,2.08])box([-4+s*.59,y,-6.91],1.08,.085,.09,0x282434)
}
}
function floorAt(x,z,y){
 let h=profile?.collision?ground(x,z):0;
 for(let o of obstacles)if(intersects(o,x,z,.26)&&o.top<=y+.13)h=Math.max(h,o.top);
 return h
}
function blocked(x,z,y){return Math.max(Math.abs(x),Math.abs(z))>terrainExtent()||obstacles.some(o=>intersects(o,x,z,.26)&&o.bottom<y+1.85&&o.top>y+.13)}
function travel(a,dx,dz){
 if(!blocked(a[0]+dx,a[2],a[1]))a[0]+=dx;
 if(!blocked(a[0],a[2]+dz,a[1]))a[2]+=dz
}

