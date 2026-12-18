'use strict';
// Linear interpolation in display RGB matches the gradient strip in the editor.
const ivyGradient=(()=>{
 function validate(stops){
  if(!Array.isArray(stops)||stops.length<2||stops.length>32)throw Error('Gradient requires 2–32 stops');
  for(const [i,k] of stops.entries()){
   if(!Array.isArray(k)||k.length!==3||!Number.isFinite(k[0])||(i?k[0]-stops[i-1][0]<.00099:k[0]!==0)||
    typeof k[1]!=='string'||!/^#[0-9a-f]{6}$/i.test(k[1])||!Number.isFinite(k[2])||k[2]<0||k[2]>1)throw Error('Invalid gradient stop')
  }
  if(stops.at(-1)[0]!==1)throw Error('Invalid gradient end')
 }
 function rgba(k){return [...[1,3,5].map(i=>parseInt(k[1].slice(i,i+2),16)/255),k[2]]}
 function sample(stops,t){
  let i=1;
  while(i<stops.length-1&&stops[i][0]<t)i++;
  const a=stops[i-1],b=stops[i],u=clamp((t-a[0])/(b[0]-a[0]),0,1),end=rgba(b);
  return rgba(a).map((v,j)=>v+(end[j]-v)*u)
 }
 function hex(rgb){return '#'+rgb.slice(0,3).map(v=>Math.round(255*v).toString(16).padStart(2,'0')).join('')}
 return {validate,sample,hex,rgba}
})();

window.ivyTrails=(()=>{
 const widthCurve={title:'Width over lifetime',keys:[[0,1,0,0,'Smooth'],[1,0,0,0,'Smooth']]};
 function create(){
  return {enabled:true,lifetime:.52,width:.18,minDistance:.018,alignment:'Camera',blend:'Additive',
   core:.85,offset:[0,0,0],texture:null,uv:'Stretch',tileLength:1,
   gradient:[[0,'#f2ffff',1],[.3,'#68dbff',.84],[1,'#4151da',0]]}
 }
 function validate(c){
  const valid=(n,a,b)=>Number.isFinite(n)&&n>=a&&n<=b;
  if(typeof c.enabled!=='boolean'||!valid(c.lifetime,.05,3)||!valid(c.width,.001,20)||
    !valid(c.minDistance,0,10)||!valid(c.core,0,1)||!valid(c.tileLength,.01,100)||
    !['Camera','Horizontal'].includes(c.alignment)||!['Alpha','Additive'].includes(c.blend)||
    !['Stretch','Tile'].includes(c.uv)||!Array.isArray(c.offset)||c.offset.length!==3||!c.offset.every(n=>valid(n,-1000,1000))||
    !(c.texture===null||c.texture&&typeof c.texture.asset==='string'&&Number.isInteger(c.texture.index)&&c.texture.index>=0))
    throw Error('Invalid Trail Renderer');
  ivyGradient.validate(c.gradient);
  if(c.motionCurves!==undefined){
   if(!c.motionCurves||Object.keys(c.motionCurves).some(k=>k!=='width'))throw Error('Invalid trail curves');
   animationCurve.validate(c.motionCurves.width,widthCurve)
  }
 }
 let ribbons=[],buffer,vao,draft,gradientDraft;
 function setGradient(o,stops){gradientDraft=stops?{o,stops}:null;revision++}
 const observed=new Map();
 function reset(){observed.clear();ribbons=[]}
 function setDraft(o,keys){draft=keys?{o,keys}:null;revision++}
 function append(row,pose,age){
  const point=transform(pose,row.c.offset),prev=row.points.at(-1);
  const distance=prev?hypot(...sub(point,prev.point)):0;
  if(prev&&distance<Math.max(.00001,row.c.minDistance))return;
  row.points.push({point,age:clamp(age/row.c.lifetime,0,1),length:(prev?.length||0)+distance})
 }
 function sample(emitters,hidden,poses,scripted,preview,history){
  ribbons=[];
  if(mode==='edit'&&!preview)return;
  let longest=0;
  for(const o of emitters){
   const c=o.components.trailRenderer;
   if(hidden.has(o)||hiddenObjects.has(o)||activation.blocked(o,'particles')||!c.enabled){observed.delete(o);continue}
   const current=poses.get(o)||scripted.get(o)||o;
   const row={o,c,points:[],opacity:current.opacity??1};
   append(row,current,0);
   if(poses.has(o))longest=Math.max(longest,c.lifetime);
   ribbons.push(row)
  }
  if(!ribbons.length)return;
  // Share the same pose samples across all ribbons. Seeking never appends a jump
  // between the old playhead and the new playhead.
  const step=Math.max(1/60,longest/90);
  for(let i=1;i<=Math.ceil(longest/step);i++){
   const age=i*step;
   if(mode==='edit'&&age>preview.elapsed+.00001)break;
   const past=history(age);
   for(const row of ribbons){
    if(age>row.c.lifetime+.00001)continue;
    const pose=past.get(row.o);
    if(pose)append(row,pose,age)
   }
  }
  // Project-driven props without a property track can still leave a live trail.
  if(mode!=='edit')for(const row of ribbons){
   const o=row.o;
   if(poses.has(o)){observed.delete(o);continue}
   const queue=observed.get(o)||[];
   if(queue.length&&time<queue[0].time)queue.length=0;
   if(!queue.length||time-queue[0].time>=1/90)queue.unshift({time,point:row.points[0].point});
   while(queue.length>270||queue.length&&time-queue.at(-1).time>row.c.lifetime)queue.pop();
   observed.set(o,queue);
   for(const q of queue){
    const prev=row.points.at(-1),dist=hypot(...sub(q.point,prev.point));
    if(dist>Math.max(.00001,row.c.minDistance))row.points.push({point:q.point,age:(time-q.time)/row.c.lifetime,length:prev.length+dist})
   }
  }
 }
 function init(){
  buffer=gl.createBuffer();vao=gl.createVertexArray();gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  for(const [i,offset] of [[0,0],[1,12],[5,24]]){
   gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,3,gl.FLOAT,false,36,offset)
  }
  gl.bindVertexArray(null)
 }
 function draw(){
  const layersView=isEditor()&&viewStyle===12;
  if(!ribbons.length||isEditor()&&viewStyle>1&&!layersView&&viewStyle!==10)return 0;
  if(!buffer)init();
  let count=0;
  gl.bindVertexArray(vao);gl.enable(gl.BLEND);gl.depthMask(false);
  gl.uniform4f(loc('env'),p.sun,1,0,5);
  gl.uniform1i(loc('skinned'),0);
  gl.uniform1i(loc('canvasMap'),12);
  gl.activeTexture(gl.TEXTURE0+12);
  try{
   for(const {o,c,points,opacity} of ribbons){
    if(points.length<2||opacity<=.001)continue;
    const data=[],keys=(draft?.o===o?draft.keys:c.motionCurves?.width)||widthCurve.keys;
    let lastSide=null;
    for(let i=0;i<points.length;i++){
     const {point,age,length}=points[i];
     const tangent=sub((points[i+1]||points[i]).point,(points[i-1]||points[i]).point);
     const normal=c.alignment==='Horizontal'?up:parallel?F:unit(sub(point,eye));
     let side=unit(cross(normal,tangent));
     if(hypot(...side)<.001)side=lastSide||R;
     if(lastSide&&dot(lastSide,side)<0)side=mul(side,-1);
     lastSide=side;
     const half=.5*c.width*clamp(animationCurve.sample(keys,age),0,4);
     const [r,g,b,a]=ivyGradient.sample(gradientDraft?.o===o?gradientDraft.stops:c.gradient,age);
     const u=c.uv==='Tile'?length/c.tileLength:length/points.at(-1).length;
     for(const sign of [-1,1])data.push(...add(point,mul(side,half*sign)),r,g,b,a*opacity,sign,u)
    }
    const tex=c.texture&&materialAssets.get(c.texture.asset)?.slots[c.texture.index]?.channels[0].id;
    if(tex)bindSurfaceTexture(tex);
    gl.uniform2f(loc('ribbonStyle'),c.core,tex?1:0);
    if(layersView)gl.blendFunc(gl.ONE,gl.ONE);
    else gl.blendFuncSeparate(gl.SRC_ALPHA,c.blend==='Additive'?gl.ONE:gl.ONE_MINUS_SRC_ALPHA,gl.ZERO,gl.ONE);
    fxDraws++;
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.DYNAMIC_DRAW);
    gl.drawArrays(gl.TRIANGLE_STRIP,0,points.length*2);count+=(points.length*2-2)*3
   }
  }finally{
   gl.activeTexture(gl.TEXTURE0);gl.bindVertexArray(null);gl.depthMask(true);gl.disable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ZERO)
  }
  return count
 }
 return {create,validate,sample,draw,reset,setDraft,setGradient,widthCurve}
})();
