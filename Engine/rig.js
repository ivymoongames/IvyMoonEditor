'use strict';
// glTF 2.0 binary subset. Column-major transforms, local TRS, skinning in model space.
const identity=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
function product(a,b){
 const out=[];
 for(let i=0;i<16;i+=4)for(let j=0;j<4;j++)out.push(a[j]*b[i]+a[j+4]*b[i+1]+a[j+8]*b[i+2]+a[j+12]*b[i+3]);
 return out
}
function trs([tx,ty,tz],[x,y,z,w],[a,b,c]){
 return [a*(1-2*(y*y+z*z)),a*2*(x*y+z*w),a*2*(x*z-y*w),0,
 b*2*(x*y-z*w),b*(1-2*(x*x+z*z)),b*2*(y*z+x*w),0,
 c*2*(x*z+y*w),c*2*(y*z-x*w),c*(1-2*(x*x+y*y)),0,tx,ty,tz,1]
}
function blendVec(a,b,t){
 const q=a.length===4,sign=q&&a.reduce((v,x,i)=>v+x*b[i],0)<0?-1:1;
 const out=Array.from(a,(x,i)=>x+(sign*b[i]-x)*t);
 return q?out.map(x=>x/(hypot(...out)||1)):out
}
function parseRig(bytes){
 const data=new DataView(bytes),u=i=>data.getUint32(i,true),start=28+u(12);
 if(u(0)!==0x46546c67||u(4)!==2||u(8)!==bytes.byteLength||u(start-4)!==0x004e4942)throw Error('Expected binary GLB 2');
 const doc=JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,20,u(12))));
 if(doc.nodes.length>1024||doc.buffers.length!==1||doc.extensionsRequired?.length)throw Error('Unsupported model or extension');
 const cache=new Map();
 function read(id){
 if(cache.has(id))return cache.get(id);
 const a=doc.accessors[id],v=doc.bufferViews[a.bufferView],n={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16}[a.type];
 const Type={5121:Uint8Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array}[a.componentType];
 if(!Type||!n||a.sparse||a.count>500000)throw Error('Unsupported accessor');
 let stride=v.byteStride||n*Type.BYTES_PER_ELEMENT,offset=start+(v.byteOffset||0)+(a.byteOffset||0);
 const flat=new Type(bytes,offset,((a.count-1)*stride)/Type.BYTES_PER_ELEMENT+n);
 const norm=a.normalized?2**(8*Type.BYTES_PER_ELEMENT)-1:1;
 let array=Array.from({length:a.count},(_,i)=>{
 const j=i*stride/Type.BYTES_PER_ELEMENT;
 return Array.from(flat.subarray(j,j+n),x=>x/norm)
 });
 cache.set(id,array);return array
 }
 const nodes=doc.nodes,clips=[],meshes=[],parent=[],rest=nodes.map(n=>({translation:n.translation||[0,0,0],rotation:n.rotation||[0,0,0,1],scale:n.scale||[1,1,1]}));
 let triangleCount=0;
 nodes.forEach((n,i)=>{
 for(const child of n.children||[])parent[child]=i;
 if(n.mesh===undefined)return;
 const skin=doc.skins?.[n.skin],bind=skin?.inverseBindMatrices!=null?read(skin.inverseBindMatrices):null;
 for(const m of doc.meshes[n.mesh].primitives){
 if((m.mode??4)!==4)throw Error('Triangles only');
 const attr=m.attributes,points=read(attr.POSITION),idx=m.indices==null?points.map((_,i)=>i):read(m.indices).flat();
 triangleCount+=idx.length/3;
 if(triangleCount>120000||idx.length%3||idx.some(k=>k<0||k>=points.length))throw Error('Use a lower triangle count or check indices');
 const color=attr.COLOR_0!=null?read(attr.COLOR_0):null,base=doc.materials?.[m.material]?.pbrMetallicRoughness?.baseColorFactor||[1,1,1];
 const colors=points.map((_,j)=>[0,1,2].reduce((x,k)=>x*256+Math.round(255*Math.pow(clamp((color?.[j][k]??1)*base[k],0,1),1/2.2)),0));
 const joints=skin?read(attr.JOINTS_0):null,weights=skin?read(attr.WEIGHTS_0):null;
 if(skin&&joints.some(row=>row.some(k=>k>=skin.joints.length)))throw Error('Invalid joint');
 meshes.push({i,points,idx,colors,skin,bind,joints,weights,coords:points.map(()=>[0,0,0])})
 }
 });
 if(!meshes.length)throw Error('No mesh');
 for(let a of doc.animations||[]){
 let duration=0;
 let tracks=a.channels.filter(c=>c.target.path!=='weights').map(c=>{
 const sam=a.samplers[c.sampler],times=read(sam.input).flat(),values=read(sam.output);
 if(sam.interpolation==='CUBICSPLINE')throw Error('Bake curves to LINEAR');
 duration=Math.max(duration,times.at(-1));
 return {sample:t=>{
 let lo=0,hi=times.length-1;
 while(hi-lo>1){const mid=(lo+hi)>>1;if(times[mid]<=t)lo=mid;else hi=mid}
 if(t>=times[hi])return values[hi];
 if(sam.interpolation==='STEP'||t<=times[lo])return values[lo];
 return blendVec(values[lo],values[hi],(t-times[lo])/(times[hi]-times[lo]))
 },index:c.target.node,path:c.target.path}
 });
 clips.push({name:a.name||'Action '+(clips.length+1),tracks,duration})
 }
 function solve(layers){
 const pose=rest.map(x=>({...x})),transforms=[],visiting=new Set();
 for(const [clip,t,mixAmount] of layers)if(clip&&mixAmount>0){
 for(const {index,path,sample} of clip.tracks){
 const node=pose[index];node[path]=blendVec(node[path],sample(t*clip.duration),mixAmount)
 }}
 function world(i){
 if(transforms[i])return transforms[i];
 if(visiting.has(i))throw Error('Cyclic rig');visiting.add(i);
 let a=pose[i],local=nodes[i].matrix||trs(a.translation,a.rotation,a.scale);
 return transforms[i]=parent[i]===undefined?local:product(world(parent[i]),local)
 }
 nodes.forEach((_,i)=>world(i));
 for(let m of meshes){
 const matrices=m.skin?m.skin.joints.map((j,k)=>product(world(j),m.bind?.[k]||identity)):[world(m.i)];
 for(let j=0;j<m.points.length;j++){
 const pos=m.points[j],out=m.coords[j];out.fill(0);
 for(let k=0;k<(m.skin?4:1);k++){
 const weight=m.skin?m.weights[j][k]:1;if(!weight)continue;
 const mat=matrices[m.skin?m.joints[j][k]:0];
 for(let h=0;h<3;h++)out[h]+=weight*(mat[h]*pos[0]+mat[4+h]*pos[1]+mat[8+h]*pos[2]+mat[12+h])
 }
 }
 }
 return transforms
 }
 solve([]);
 let min=Infinity,max=-Infinity;
 for(let m of meshes)for(let v of m.coords){min=Math.min(min,v[1]);max=Math.max(max,v[1])}
 if(!(max>min))throw Error('Check upright axis');
 return {solve,meshes,clips,nodes,min,scale:1.95/(max-min),triangleCount}
}
const originalRig=parseRig(Uint8Array.from(atob(vikingBytes),x=>x.charCodeAt(0)).buffer);
let rig=originalRig;
let previewClock=0;
function advanceClip(dt){
 const clip=rig.clips[+$('#clip').value];
 if(clip&&clip.duration){
 if(paused){
 if(dt>0){p.scrub=(p.scrub+dt*p.cadence/clip.duration)%1;sync()}
 previewClock=p.scrub;
 }else previewClock=(previewClock+dt*p.cadence/clip.duration)%1;
 }
}
$('#clip').onchange=()=>{previewClock=0;if(paused){p.scrub=0;sync()}};

const clipFor=name=>rig.clips.find(c=>c.name.toLowerCase().includes(name));
function animateHero(at){
 const idle=clipFor('idle'),walk=clipFor('walk'),run=clipFor('run')||walk,preview=rig.clips[+$('#clip').value];
 const cycle=(gait/tau*p.cadence)%1;
 let layers=[[idle,idle?time/idle.duration%1:0,1],[walk,cycle,clamp(pace*3,0,1)],[run,cycle,clamp((pace-.35)*2,0,1)]];
 if(!grounded)layers.push([clipFor('jump'),clamp(.5-vy/(p.jump*2),0,1),1]);
 if(attack){
 const clip=clipFor(attack.kind),elapsed=attack.age-attack.wind;
 let t=elapsed<0?.55*attack.age/attack.wind:.55+.45*elapsed/p.recovery;
 layers.push([clip,t,Math.min(1,t*6,(1-t)*6)])
 }
 if(preview)layers=[[preview,paused?p.scrub:previewClock,1]];
 const transforms=rig.solve(layers),s=rig.scale*p.body,flip=p.reverse>.5?-1:1;
 for(const m of rig.meshes){
 for(const point of m.coords){
 const v=at(s*point[0]*flip,s*(point[1]-rig.min),s*point[2]*flip);
 point[0]=v[0];point[1]=v[1];point[2]=v[2]
 }
 for(let j=0;j<m.idx.length;j+=3){
 let a=m.coords[m.idx[j]],b=m.coords[m.idx[j+1]],c=m.coords[m.idx[j+2]];
 let nx=(b[1]-a[1])*(c[2]-a[2])-(b[2]-a[2])*(c[1]-a[1]),ny=(b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]),nz=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
 let shade=.88+.35*(.55*nx-.75*ny-.33*nz)/(Math.sqrt(nx*nx+ny*ny+nz*nz)||1);
 tri(a,b,c,m.colors[m.idx[j]],shade)
 }
 }

 if(rig.nodes.some(n=>n.name==='HandR')&&rig.nodes.some(n=>n.name==='Braid')){
 const hand=transforms[rig.nodes.findIndex(n=>n.name==='HandR')];
 const grip=(x,y,z)=>at(...[0,1,2].map(i=>s*(hand[i]*x+hand[i+4]*y+hand[i+8]*z+hand[i+12])));
 rod(grip(0,-.09,-.19),grip(0,.075,.51),.024,.022,0x693e28);
 rod(grip(0,.075,.42),grip(0,.075,.53),.053,.044,0xa6b6bf);
 rod(grip(0,.08,.49),grip(0,-.13,.54),.05,.122,0x80919c,6);
 }
}
function modelMenu(label){
 const select=$('#clip');select.replaceChildren(new Option('Gameplay','-1'));
 rig.clips.forEach((c,i)=>select.add(new Option(c.name,String(i))));
 $('#modelInfo').textContent=label+' · '+rig.clips.length+' clips · '+rig.triangleCount+' triangles';
}
$('#modelOpen').onclick=()=>$('#modelFile').click();
$('#modelFile').onchange=async e=>{
 try{
 const f=e.target.files[0];if(!f)return;
 if(f.size>24*1024*1024)throw Error('24 MB limit');
 rig=parseRig(await f.arrayBuffer());modelMenu(f.name)
 }catch(err){$('#modelInfo').textContent='Cannot load · '+err.message}
 finally{e.target.value=''}
};
$('#modelReset').onclick=()=>{rig=originalRig;modelMenu('Viking')};
modelMenu('Viking');
