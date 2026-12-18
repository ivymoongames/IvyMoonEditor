'use strict';
catalog.spline=['Spline','World',[1,1,1]];
componentSchema.spline={
 kind:['Style','Path','Road','Fence','Riverbed'],width:['Width (m)',1.4,.2,8],
 smooth:['Smooth corners',true],lift:['Surface offset',.045,-1,2],
 spacing:['Post spacing',1.7,.5,5],height:['Fence height',1.2,.3,4],collision:['Block fence',true]
};
function validateCurves(s){
 let total=0;
 for(const o of s.objects.filter(o=>o.type==='spline')){
  if(!Array.isArray(o.points)||o.points.length<2||o.points.length>128||o.points.some(p=>
   !Array.isArray(p)||p.length!==2||p.some(x=>!Number.isFinite(x)||Math.abs(x)>50)))throw Error('Invalid spline points');
  for(let i=1;i<o.points.length;i++)total+=hypot(...o.points[i].map((x,j)=>x-o.points[i-1][j]))
 }
 if(total>2500)throw Error('Spline length limit exceeded')
}
function curveSamples(o,knots){
 const pts=o.points,out=[];
 for(let i=1;i<pts.length;i++){
  const a=pts[i-2]||pts[i-1],b=pts[i-1],c=pts[i],d=pts[i+1]||c;
  knots?.add(out.length);
  const steps=Math.max(1,Math.ceil(hypot(c[0]-b[0],c[1]-b[1])/.35));
  for(let j=0;j<steps;j++){
   const t=j/steps;
   out.push(b.map((v,k)=>o.components.spline.smooth?
    v+.5*t*(c[k]-a[k]+t*(2*a[k]-5*v+4*c[k]-d[k]+t*(3*(v-c[k])+d[k]-a[k]))):v+(c[k]-v)*t))
  }
 }
 knots?.add(out.length);out.push(pts.at(-1));return out
}
function onSurface([x,z],lift=0){return [x,ground(x,z)+lift,z]}
function buildCurves(){
 if(!profile)return;
 for(const o of scene.objects){
  if(o.type!=='spline'||!o.visible)continue;
  const c=o.components.spline,pts=curveSamples(o),fence=c.kind==='Fence';
  const color={Path:0x96694a,Road:0x736c64,Riverbed:0x455357,Fence:wood}[c.kind];
  let last,post;
  const segments=Math.ceil(c.width/.45);
  for(let i=0;i<pts.length;i++){
   const p=onSurface(pts[i],c.lift);
   if(fence){
    if(post&&flatDistance(p,post)<c.spacing&&i!==pts.length-1)continue;
    if(post&&flatDistance(p,post)<.01)continue;
    rod(p,add(p,mul(up,c.height)),.078,.066,color,6);
    if(post){
     for(const f of [.36,.84]){
      const offset=mul(up,f*c.height);
      rod(add(post,offset),add(p,offset),.052,.052,color,6)
     }
     const [x,,z]=mix(post,p,.5),len=flatDistance(post,p);
     if(c.collision)obstacles.push({x,z,w:len/2,d:.08,c:(p[0]-post[0])/len,s:(post[2]-p[2])/len,
      top:Math.max(post[1],p[1])+c.height,bottom:Math.min(post[1],p[1])})
    }
    post=p;continue
   }
   const a=pts[i-1]||pts[i],b=pts[i+1]||pts[i],side=unit([a[1]-b[1],0,b[0]-a[0]]);
   const row=Array.from({length:segments+1},(_,j)=>{
    const [x,,z]=add(p,mul(side,c.width*(j/segments-.5)));return onSurface([x,z],c.lift)
   });
   if(last)for(let j=1;j<row.length;j++)quad(last[j-1],last[j],row[j],row[j-1],color);
   last=row
  }
 }
}
function acceptCurveChange(){
 try{validateCurves(scene);return true}catch(e){toast(e.message);return false}
}
function createCurve(pt){
 if(!pt||!profile)return toast('Aim at a landscape');
 if(scene.objects.length>=1990)return toast('Scene limit reached');
 const o=worldItem('spline'),[x,,z]=pt;
 o.points=[[x,z],[x+(x>0?-3:3),z]];o.pos=[...pt];
 mutate(()=>{scene.objects.push(o);if(!acceptCurveChange()){scene.objects.pop();return}selection=[o.id]});setTool('spline');properties()
}
// Keep timing attached to the same physical dots when the spline is edited.
function remapPointPauses(curve,removed){
 for(const agent of scene.objects){
  if(!agent.pointPauses)continue;
  agent.pointPauses=agent.pointPauses.filter(v=>{
   if(v.spline!==curve.id)return true;
   if(removed===undefined)v.index=curve.points.length-1-v.index;
   else if(v.index===removed)return false;
   else if(v.index>removed)v.index--;
   return true
  })
 }
}
function drawPointNumbers(curve){
 drawRouteNumbers(curve.points,p=>onSurface(p,.12))
}
function drawRouteNumbers(points,position){
 ctx.save();ctx.font='bold 12px Segoe UI';ctx.textAlign='center';ctx.lineWidth=3;
 ctx.strokeStyle='#101922';ctx.fillStyle='#fff';
 points.forEach((p,i)=>{
  const [x,y,z]=project(position(p));if(z<=.1)return;
  ctx.strokeText(String(i+1),x,y-11);ctx.fillText(String(i+1),x,y-11)
 });
 ctx.restore()
}
function terrainSplineInspector(o,wrap){
 control(wrap,'p',o.points.length+' points · Click terrain to extend. Drag a point to move it. Shift-click a point to remove it.');
 action(wrap,tool==='spline'?'Finish editing':'Edit points',()=>{setTool(tool==='spline'?'move':'spline');properties()});
 action(wrap,'Reverse direction',()=>mutate(()=>{remapPointPauses(o);o.points.reverse();o.pos=onSurface(o.points[0])}))
}
function drawCurveHandles(){
 const o=selected();if(!o.visible)return;
 let prev;
 for(const p of curveSamples(o)){
  const pt=project(onSurface(p,.12));if(prev)line(prev,pt,'#8fe9d5',2);prev=pt
 }
 drawPointNumbers(o);
 for(const p of o.points){
  const [x,y,z]=project(onSurface(p,.12));
  if(z>0){circle(x,y,7,'#152232');circle(x,y,5,p===o.points.at(-1)?'#ffcc76':'#91edcf')}
 }
}
function editCurvePoint(pt,remove){
 const o=selected();
 if(o?.type!=='spline'||o.locked||!o.visible||!profile)return false;
 const index=o.points.findIndex(p=>{const [x,y,z]=project(onSurface(p,.12));return z>0&&hypot(pt[0]-x,pt[1]-y)<11});
 if(remove){
  if(index>=0&&o.points.length>2)mutate(()=>{remapPointPauses(o,index);o.points.splice(index,1);o.pos=onSurface(o.points[0])});
 }else if(index>=0)gesture={kind:'curve',index,o,before:copy(scene)};
 else{
  const p=floorRay(pt);if(p&&o.points.length<128)mutate(()=>{o.points.push([p[0],p[2]]);if(!acceptCurveChange())o.points.pop()})
 }
 return true
}
function dragCurvePoint(g,pt){
 if(g.motion)return dragMotionPoint(g,pt);
 const p=floorRay(pt);if(!p||g.o.locked)return;
 const old=g.o.points[g.index];g.o.points[g.index]=[p[0],p[2]];if(!acceptCurveChange()){g.o.points[g.index]=old;return}if(!g.index)g.o.pos=p;
 g.moved=true;rebuild()
}

// Motion paths live in object space, independent of terrain or landscape bounds.
componentSchema.motionSpline={};
componentSchema.splineFollower={};
const motionSpline=(()=>{
 const cache=new WeakMap();
 const vector=v=>Array.isArray(v)&&v.length===3&&v.every(n=>Number.isFinite(n)&&Math.abs(n)<=100000);
 function validate(o,key,c){
  if(actor(o)||worldObject(o)||lightingObject(o)||o.components.motionSpline&&o.components.splineFollower)
   throw Error('Motion paths and followers require separate props');
  if(typeof c.enabled!=='boolean')throw Error('Invalid spline state');
  if(key==='splineFollower'){
   if(c.path!==''&&!safeName(c.path)||!vector(c.offset)||!Number.isFinite(c.progress)||Math.abs(c.progress)>1e5||
    typeof c.reverse!=='boolean'||typeof c.align!=='boolean')throw Error('Invalid Spline Follower');
   return
  }
  if(!Array.isArray(c.points)||c.points.length<(c.closed?3:2)||c.points.length>128||
   !c.points.every(k=>k&&vector(k.p)&&vector(k.left)&&vector(k.right))||
   typeof c.closed!=='boolean'||typeof c.smooth!=='boolean'||typeof c.guide!=='boolean')
   throw Error('Invalid Motion Spline')
 }
 function arc(radius=3,degrees=360,count=8){
  const closed=degrees===360,step=degrees*PI/180/count,length=4*radius*Math.tan(step/4)/3;
  return Array.from({length:count+(closed?0:1)},(_,i)=>{
   const a=step*i,right=[-sin(a)*length,0,cos(a)*length];
   return {p:[radius*cos(a),0,radius*sin(a)],left:mul(right,-1),right}
  })
 }
 function create(){return {enabled:true,closed:true,smooth:true,guide:true,points:arc()}}
 function local(o,p){
  const d=sub(p,o.pos);
  return axesFor(o.rot).map((axis,i)=>dot(axis,d)/o.scale[i])
 }
 function segment(c,i,t){
  const a=c.points[i],b=c.points[(i+1)%c.points.length];
  if(!c.smooth)return mix(a.p,b.p,t);
  const u=1-t;
  return add(mix(a.p,b.p,t*t*(3-2*t)),mul(add(mul(a.right,u),mul(b.left,t)),3*t*u))
 }
 // Tabulate world distances once per geometry/scale change. Translation and rotation
 // never change distance, so moving a parent needs no resampling.
 function table(o){
  const c=o.components.motionSpline,key=[...o.scale,c.closed,c.smooth].join(',');
  const saved=cache.get(c);
  if(saved?.key===key&&saved.source===c.points)return saved;
  const points=[c.points[0].p],dist=[0],steps=c.smooth?32:1;
  let length=0;
  for(let i=0;i<c.points.length-(c.closed?0:1);i++)for(let j=1;j<=steps;j++){
   const p=segment(c,i,j/steps);
   length+=hypot(...sub(p,points.at(-1)).map((v,k)=>v*o.scale[k]));
   points.push(p);dist.push(length)
  }
  const result={key,points,dist,length,steps,source:c.points};
  cache.set(c,result);return result
 }
 function point(o,progress){
  const c=o.components.motionSpline,{dist,length,steps}=table(o);
  const d=(c.closed?progress-Math.floor(progress):clamp(progress,0,1))*length;
  let lo=0,hi=dist.length-1;
  while(hi-lo>1){
   const mid=(hi+lo)>>1;
   if(dist[mid]<=d)lo=mid;else hi=mid
  }
  const t=(d-dist[lo])/(dist[hi]-dist[lo]||1);
  return transform(o,segment(c,Math.floor(lo/steps),(lo%steps+t)/steps))
 }
 function follow(pose,path,f){
  const t=f.reverse?1-f.progress:f.progress;
  pose.pos=add(point(path,t),f.offset);
  if(!f.align)return;
  const [x,y,z]=mul(sub(point(path,t+.0001),point(path,t-.0001)),f.reverse?-1:1);
  if(hypot(x,y,z)<1e-9)return;
  pose.rot=add(pose.rot,[-atan2(y,hypot(x,z))*180/PI,atan2(x,z)*180/PI,0])
 }
 return {create,validate,follow,arc,point,table,local,invalidate:c=>cache.delete(c)}
})();
