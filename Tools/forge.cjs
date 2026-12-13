// Offline authoring of the original Ivy Moon stand-in and its embedded clips.
// Coordinates in metres. Model faces +Z. Bind pose positions below are absolute.
const fs=require('node:fs'),{PI,sin,cos,pow}=Math;
const gltf={asset:{version:"2.0",generator:"Ivy Moon Forge 0.2"},scene:0,scenes:[{nodes:[0]}],nodes:[],meshes:[],skins:[],animations:[],accessors:[],bufferViews:[],buffers:[],materials:[{name:'Painted leather',doubleSided:true,pbrMetallicRoughness:{metallicFactor:0,roughnessFactor:.72}}]};
const parts=[],nodes=gltf.nodes,bones={},centres=[],pos=[],cols=[],indices=[],joints=[],weights=[],ibm=[];
let offset=0,seed=148;
function rand(){seed=seed*16807%2147483647;return seed/2147483647}
function accessor(data,type,format=5126,limits=false){
 const lanes={SCALAR:1,VEC3:3,VEC4:4,MAT4:16}[type],array=new ({5126:Float32Array,5123:Uint16Array,5125:Uint32Array}[format])(data);
 const item={bufferView:gltf.bufferViews.length,componentType:format,count:array.length/lanes,type};
 if(limits){
 item.min=Array(lanes).fill(Infinity);item.max=Array(lanes).fill(-Infinity);
 array.forEach((x,i)=>{const j=i%lanes;item.min[j]=Math.min(item.min[j],x);item.max[j]=Math.max(item.max[j],x)})
 }
 gltf.bufferViews.push({buffer:0,byteOffset:offset,byteLength:array.byteLength});
 const bytes=Buffer.alloc(Math.ceil(array.byteLength/4)*4);Buffer.from(array.buffer).copy(bytes);offset+=bytes.length;parts.push(bytes);
 return gltf.accessors.push(item)-1
}
function joint(name,parent,x,y,z){
 const id=nodes.length,p=bones[parent],at=[x,y,z];
 nodes.push({name,translation:at.map((v,k)=>v-(centres[p]?.[k]||0)),children:[]});
 if(p!==undefined)nodes[p].children.push(id);
 bones[name]=id;centres.push(at);ibm.push(1,0,0,0,0,1,0,0,0,0,1,0,-x,-y,-z,1)
}
joint('Root',null,0,0,0);joint('Hips','Root',0,.93,0);joint('Spine','Hips',0,1.03,0);joint('Chest','Spine',0,1.27,0);joint('Neck','Chest',0,1.55,0);joint('Head','Neck',0,1.636,0);
for(let s of [-1,1]){
 let k=s<0?'L':'R';
 joint('UpperArm'+k,'Chest',s*.307,1.471,0);joint('Forearm'+k,'UpperArm'+k,s*.384,1.164,0);
 joint('Hand'+k,'Forearm'+k,s*.405,.89,.035);
 joint('Thigh'+k,'Hips',s*.143,.932,0);joint('Shin'+k,'Thigh'+k,s*.165,.521,.045);joint('Foot'+k,'Shin'+k,s*.175,.133,0)
}
joint('Braid','Head',0,1.86,-.12);
const dark=0x231d24,blue=0x263649,brass=0xd29953,hide=0x633b29,skin=0xc28260,hair=0x5d2818,iron=0x586679;
function vertex(bone,col,x,y,z,f){
 pos.push(x,y,z);joints.push(bones[bone],0,0,0);weights.push(1,0,0,0);
 for(let shift of [16,8,0])cols.push(Math.min(1,pow(((col>>shift)&255)/255*f,2.2)))
}
// Rings [height, width radius, depth radius, offset X, offset Z].
function loft(b,c,x,z,rings,n=12){
 let start=pos.length/3;
 for(let [j,[y,w,d,dx=0,dz=0]] of rings.entries())for(let i=0;i<n;i++){
 let a=i*2*PI/n;
 vertex(b,c,x+dx+w*cos(a),y,z+dz+d*sin(a),(.9+.14*rand())*(.93+.13*cos(a-.4)));
 if(j){let u=start+(j-1)*n+i,v=start+(j-1)*n+(i+1)%n;indices.push(u,u+n,v,v,u+n,v+n)}
 }
 for(let i=1;i<n-1;i++){let m=start+(rings.length-1)*n;indices.push(start,start+i,start+i+1,m,m+i+1,m+i)}
}
function oval(b,c,x,y,z,w,h,d,n=10){
 loft(b,c,x,z,[-1,-.7,0,.7,1].map(v=>[y+h*v,w*Math.sqrt(1.005-v*v),d*Math.sqrt(1.005-v*v)]),n)
}
function band(b,c,x,y,z,w,h,d){loft(b,c,x,z,[[y-h/2,w,d],[y+h/2,w,d]])}
loft('Spine',blue,0,0,[[.84,.235,.17],[1.09,.222,.149],[1.34,.29,.186]]);
loft('Chest',hide,0,0,[[1.18,.248,.172],[1.41,.324,.207],[1.51,.31,.16],[1.59,.122,.124]],18);
for(let j=0;j<4;j++)band('Spine',j%2?0x573024:0x412920,0,1.065+j*.054,0,.241+j*.007,.052,.172+j*.004);
loft('Hips',blue,0,0,[[.65,.302,.213],[.95,.246,.19]],18);
for(let i=0;i<16;i++){
 let a=i*PI/8,c=cos(a),s=sin(a);
 loft('Hips',i%3?hide:0x412920,.25*c,.176*s,[[.638+rand()*.11,.056,.055,.032*c,.021*s],[.915,.059,.045]],7);
 oval('Hips',brass,.302*c,.854,.22*s,.013,.013,.012,5)
}
band('Hips',dark,0,.968,0,.282,.142,.209);
for(let y of [.91,1.03])band('Hips',brass,0,y,0,.284,.011,.211);
for(let s of [-1,1]){
 const k=s<0?'L':'R',arm='UpperArm'+k,el='Forearm'+k,hand='Hand'+k,leg='Thigh'+k,shin='Shin'+k,foot='Foot'+k;
 oval('Hips',brass,0,.97,.215*s,.077,.071,.019);
 oval('Hips',iron,0,.97,.232*s,.056,.05,.014);
 oval(leg,0x373039,s*.15,.738,.02,.144,.297,.156);
 loft(shin,0x3f2a28,s*.17,0,[[.11,.08,.09],[.29,.102,.114],[.43,.116,.124],[.54,.092,.098,0,.044]]);
 oval(shin,iron,s*.165,.513,.123,.098,.118,.046);
 for(let j=0;j<5;j++)band(shin,j===4?brass:hide,s*.17,.184+j*.062,0,.103+j*.005,.029,.115+j*.004);
 loft(foot,0x362426,s*.175,.066,[[0,.105,.182],[.045,.113,.19],[.111,.103,.172],[.18,.086,.093,0,-.061]]);
 band(foot,dark,s*.175,.026,.065,.109,.038,.19);
 loft(arm,blue,s*.35,0,[[1.14,.085,.089,s*.031],[1.29,.117,.127],[1.446,.132,.153,-s*.037],[1.54,.101,.11,-s*.054]]);
 band(arm,brass,s*.36,1.265,0,.121,.02,.13);
 loft(el,hide,s*.397,.016,[[.879,.072,.071,0,.018],[1.133,.104,.11],[1.201,.088,.09]]);
 for(let i=0;i<4;i++)band(el,i%3?iron:brass,s*.396,.921+i*.074,.019,.084+i*.01,.026,.086+i*.01);
 oval(hand,0x442b24,s*.406,.836,.046,.079,.104,.084);
 for(let i=0;i<4;i++)oval(hand,0x765039,s*.42,.796,-.01+i*.037,.049,.056,.02,6);
}
loft('Neck',skin,0,0,[[1.47,.114,.113],[1.71,.092,.088]]);
loft('Head',skin,0,0,[[1.595,.062,.07,0,.049],[1.67,.105,.116,0,.018],[1.75,.126,.135],[1.844,.118,.123],[1.89,.076,.097]],16);
for(let s of [-1,1]){
 oval('Head',skin,s*.12,1.733,0,.026,.046,.027);
 oval('Head',0x352427,s*.05,1.75,.127,.029,.011,.009);
 oval('Head',0x99cedc,s*.05,1.75,.137,.009,.007,.004);
 oval('Head',hair,s*.048,1.772,.131,.042,.011,.012)
}
oval('Head',skin,0,1.719,.142,.023,.043,.024);
loft('Head',hair,0,.092,[[1.489,.022,.021,0,.097],[1.57,.083,.064,0,.06],[1.68,.112,.078],[1.711,.101,.053]],15);
band('Head',brass,0,1.53,.169,.059,.018,.05);
oval('Head',hair,0,1.848,-.026,.105,.068,.156);
oval('Head',hair,0,1.872,-.132,.079,.068,.07);
for(let j=0;j<11;j++)oval('Braid',j%4===1?brass:j%2?0x512618:hair,.015*sin(j*2.4),1.854-.032*j,-.163-.008*j,.031,.037,.029,7);
oval('Chest',0x423739,0,1.493,0,.448,.147,.24,16);
for(let i=0;i<185;i++){
 let a=rand()*2*PI,rad=.44+.56*rand(),x=.402*cos(a)*rad,z=.229*sin(a)*rad,y=1.60-.132*rad**2+rand()*.039;
 loft('Chest',[0x352c2e,0x4a3a36,0x67544a,0x786862,0x393138][i%5],x,z,[[y-.058-rand()*.092,.002,.002,.063*cos(a),.06*sin(a)],[y,.046,.043],[y+.033,.02,.02]],5)
}
for(let i=0;i<28;i++){
 let t=i/28;
 oval('Chest',i%4===0?brass:0x382228,-.29+.56*t,1.45-.32*t,-.19-.018*sin(t*3.14),.048,.036,.018,6)
}
// Clip definitions use normalized time. The strike crosses the target at 55%.
function quaternion(x=0,y=0,z=0){
 let a=sin(x/2),b=cos(x/2),c=sin(y/2),d=cos(y/2),e=sin(z/2),f=cos(z/2);
 return [a*d*f+b*c*e,b*c*f-a*d*e,b*d*e+a*c*f,b*d*f-a*c*e]
}
for(const [name,duration] of Object.entries({Idle:3.4,Walk:1.1,Run:.63,Jump:.72,Light:.46,Heavy:.79})){
 const anim={name,samplers:[],channels:[]},count=32,steps=Array.from({length:count+1},(_,i)=>i/count),input=accessor(steps.map(t=>t*duration),'SCALAR',5126,true);
 function addTrack(bone,path,fn){
 let data=steps.map(t=>fn(t));
 if(data.every(q=>q.every((v,j)=>Math.abs(v-data[0][j])<.00001))&&data[0].every((v,i)=>Math.abs(v-(i===3?1:0))<.0001))return;
 let output=accessor(data.flat(),path==='rotation'?'VEC4':'VEC3');
 anim.channels.push({sampler:anim.samplers.length,target:{node:bones[bone],path}});
 anim.samplers.push({input,output,interpolation:'LINEAR'})
 }
 const run=name==='Run',walk=name==='Walk',jump=name==='Jump',heavy=name==='Heavy',action=heavy||name==='Light';
 function pose(t){
 let a=t*2*PI,v=run?1:walk?.52:0,s=sin(a),b=sin(t*PI),wind=action?sin(PI*Math.min(t/.52,1))**2:0,hit=action?sin(PI*Math.max(0,Math.min((t-.32)/.68,1)))**2:0;
 let twist=action?(wind*.75-hit*.85):s*v*.22;
 let out={
 Hips:[0,-.28*twist,.036*s*v],
 Spine:[.18*v-.24*wind+.33*hit+(jump?.27*b:0),twist*.75,0],
 Chest:[.033*s+.07*hit,twist*.66,.03*cos(a)*v],
 Head:[-.015*s-.11*v,-twist*.72,.02*s],
 Braid:[.15*sin(a+.5)+.28*v+.28*hit,0,.23*s*v],
 };
 for(let side of [-1,1]){
 const k=side<0?'L':'R',leg=side*s,back=Math.max(0,-side*cos(a));
 out['Thigh'+k]=[-v*(.74*leg+.23)-(jump?(side>0?1:.46)*b:0)-.21*hit,0,.03*side];
 out['Shin'+k]=[v*(.22+back*1.03)+(jump?.95*b:0)+.31*hit,0,0];
 out['Foot'+k]=[v*(.18*leg-.29*back),0,0];
 let swing=.64*v*leg-.09-.04*s;
 let raise=side===1?(heavy?2.32*wind+1.12*hit:.88*wind+1.25*hit):-.36*hit+.66*wind;
 out['UpperArm'+k]=[swing-raise,side*.04,side*(.115+.47*wind+(jump?.76*b:0)+.04*cos(a))];
 out['Forearm'+k]=[-.23-.61*v-.59*wind,.08*side,0]
 }
 return out
 }
 for(const bone of Object.keys(pose(0)))addTrack(bone,'rotation',t=>quaternion(...pose(t)[bone]));
 addTrack('Hips','translation',t=>[0,.93+(run?.058:walk?.027:.006)*sin(2*PI*t*(run||walk?2:1))-(action?.045:0)*sin(t*PI),0]);
 gltf.animations.push(anim)
}
const mesh={name:'Viking',primitives:[{attributes:{POSITION:accessor(pos,'VEC3',5126,true),COLOR_0:accessor(cols,'VEC3'),JOINTS_0:accessor(joints,'VEC4',5123),WEIGHTS_0:accessor(weights,'VEC4')},indices:accessor(indices,'SCALAR',5125),material:0}]};
gltf.meshes.push(mesh);
gltf.skins.push({joints:nodes.map((_,i)=>i),inverseBindMatrices:accessor(ibm,'MAT4'),skeleton:0});
gltf.scenes[0].nodes.push(nodes.length);nodes.push({name:'Viking',mesh:0,skin:0});
for(const n of nodes)if(!n.children?.length)delete n.children;
gltf.buffers.push({byteLength:offset});
let json=Buffer.from(JSON.stringify(gltf)),pad=Buffer.alloc((4-json.length%4)%4,32),size=json.length+pad.length;
function ints(...values){let bytes=Buffer.alloc(4*values.length);values.forEach((v,i)=>bytes.writeUInt32LE(v,4*i));return bytes}
let glb=Buffer.concat([ints(0x46546c67,2,28+size+offset,size,0x4e4f534a),json,pad,ints(offset,0x004e4942),...parts]);
fs.writeFileSync('Content/Characters/Viking.glb',glb);
fs.writeFileSync('Engine/bundled.js',"const vikingBytes='"+glb.toString('base64')+"';");
console.log(pos.length/3,'vertices',indices.length/3,'triangles',glb.length,'bytes');
