'use strict';
// Shared field definitions keep the Inspector and map validation in sync.
window.ivyParticles=(()=>{
 const groups={
  Playback:{
   trigger:['Trigger','Automatic',['Automatic','On event']],event:['Event name','Surface.Step'],
   range:['Event range (m)',30,0,250,.5],
   mobileBurst:['Mobile burst (%)',65,0,100,1],
   enabled:['Enabled',true],loop:['Loop',true],duration:['Cycle (s)',1.5,.05,60,.05],
   delay:['Start delay (s)',0,0,60,.05],seed:['Seed',17,0,2147483647,1]
  },
  Emission:{
   burst:['Burst count',12,0,512,1],rate:['Per second',16,0,512,1],
   lifetime:['Lifetime (s)',.85,.05,10,.05],limit:['Max alive',128,1,512,1]
  },
  Shape:{
   shape:['Source','Cone',['Cone','Sphere','Ring']],radius:['Radius (m)',.12,0,100,.01],
   distribution:['Burst layout','Random',['Random','Even']],arc:['Arc (°)',360,0,360,.5],
   startAngle:['Start angle (°)',0,-360,360,.5],
   angle:['Cone angle (°)',32,0,90,.5],height:['Local Y (m)',0,-100,100,.05]
  },
  Motion:{
   space:['Simulation space','Local',['Local','World']],
   speed:['Speed (m/s)',1.6,0,100,.05],variation:['Speed spread (%)',30,0,100,.5],
   gravity:['Gravity (m/s²)',1.2,-100,100,.1],spin:['Spin (°/s)',100,-1440,1440,.5]
  },
  Contact:{
   snowContact:['Snow collision',false],bounce:['Restitution',.36,0,.9,.01],friction:['Rolling resistance',3,.1,15,.1],
   roll:['Roll amount',1,0,3,.05]
  },
  Appearance:{
   sprite:['Sprite','Glow',['Glow','Diamond','Star','Halo','Mist','Fleck','Clump']],blend:['Blend','Additive',['Additive','Alpha']],
   size:['Diameter (m)',.19,.001,20,.01],sizeSpread:['Size spread (%)',25,0,100,.5]
  }
 };
 const fields=Object.assign({},...Object.values(groups));
 const curves={size:{title:'Size over lifetime',keys:[[0,.45,0,0,'Smooth'],[.16,1,0,0,'Smooth'],[1,0,0,0,'Smooth']]}};
 function create(){
  const c=Object.fromEntries(Object.entries(fields).map(([key,s])=>[key,s[1]]));
  c.gradient=[[0,'#fffbea',1],[.32,'#83eaff',.92],[1,'#5960e8',0]];
  return c
 }
 function validate(c){
  for(const key of ['snowContact','bounce','friction','roll','space','distribution','arc','startAngle','trigger','event','range','mobileBurst'])if(c[key]===undefined)c[key]=fields[key][1];
  if(typeof c.event!=='string'||!c.event.trim()||c.event.length>60)throw Error('Invalid particle event name');
  for(const [key,[label,base,min,max,step]] of Object.entries(fields)){
   const v=c[key];
   if(typeof v!==typeof base||(Array.isArray(min)?!min.includes(v):typeof base==='number'&&
    (!Number.isFinite(v)||v<min||v>max||step===1&&!Number.isInteger(v))))throw Error('Invalid particle field '+label)
  }
  ivyGradient.validate(c.gradient);
  if(c.motionCurves!==undefined){
   if(!c.motionCurves||Array.isArray(c.motionCurves)||typeof c.motionCurves!=='object')throw Error('Invalid particle curves');
   for(const [key,keys] of Object.entries(c.motionCurves)){
    if(!Object.hasOwn(curves,key))throw Error('Unknown particle curve');
    animationCurve.validate(keys,curves[key])
   }
  }
 }
 const starts=new Map(),liveBirths=new Map(),distant=new WeakMap();
 let sources=[],preview=null,visible=[];
 const listeners=new Map(),bursts=new Map();
 let serial=0,automatic=false;
 const eventOnly=c=>c.trigger==='On event';
 function reset(){for(const o of sources)distant.delete(o);starts.clear();liveBirths.clear();bursts.clear();serial=0;preview=null;visible=[]}
 function bind(all){
  for(const o of sources)distant.delete(o);
  liveBirths.clear();
  sources=all.filter(o=>o.components.particleSystem?.enabled);
  automatic=sources.some(o=>!eventOnly(o.components.particleSystem));
  listeners.clear();bursts.clear();
  for(const o of sources){
   const c=o.components.particleSystem;
   if(!eventOnly(c))continue;
   if(!listeners.has(c.event))listeners.set(c.event,[]);
   listeners.get(c.event).push(o)
  }
  visible=[];
  if(preview&&!sources.includes(preview.o))preview=null;
  const ids=new Set(sources.map(o=>o.id));
  for(const id of starts.keys())if(!ids.has(id))starts.delete(id)
 }
 // Freeze each event's origin. Simultaneous events share one draw and the
 // source's particle limit. Bound delayed events as well as visible births.
 function enqueue(o,pos,yaw,strength){
  const c=o.components.particleSystem;
  if(!c.burst||hiddenObjects.has(o)||activation.blocked(o,'particles'))return;
  const list=bursts.get(o)||[];
  if(list.length>=32)list.shift();
  list.push({start:time+c.delay,serial:++serial,strength,pose:{
   pos:[...pos],rot:[o.rot[0],o.rot[1]+yaw,o.rot[2]],scale:[...o.scale],opacity:o.opacity
  }});
  bursts.set(o,list)
 }
 function emitAt(name,pos,yaw=0,strength=1){
  const targets=listeners.get(name);
  if(!targets||mode==='edit'||!Number.isFinite(strength)||strength<=0||!Number.isFinite(yaw)||
     !pos||pos.length!==3||!pos.every(Number.isFinite))return;
  for(const o of targets)enqueue(o,pos,yaw,Math.min(3,strength))
 }
 function restart(o){
  if(eventOnly(o.components.particleSystem))return enqueue(o,o.pos,0,1);
  starts.set(o.id,time);liveBirths.delete(o.id);distant.delete(o)
 }
 function duration(c){return c.delay+(eventOnly(c)?c.lifetime:c.duration+(c.loop?0:c.lifetime))}
 function scrub(o,seconds,playing=false,draft={}){
  preview=o?{o,seconds,playing,...draft}:null;revision++
 }
 function advance(dt){
  if(!preview)return;
  if(mode!=='edit'||selected()!==preview.o)return scrub(null);
  if(!preview.playing)return;
  const c=preview.o.components.particleSystem;
  preview.seconds+=dt;
  if((!c.loop||eventOnly(c))&&preview.seconds>=duration(c)){preview.seconds=duration(c);preview.playing=false}
  revision++
 }
 function sample(poses,scripted,hidden,motion,pastPose){
  visible=[];
  for(const o of sources){
   if(hidden.has(o)||hiddenObjects.has(o)||activation.blocked(o,'particles')){liveBirths.delete(o.id);distant.delete(o);bursts.delete(o);continue}
   const c=o.components.particleSystem;
   const draft=preview?.o===o?preview:null;
   if(eventOnly(c)){
    const events=bursts.get(o);
    if(mode==='edit'){
     if(draft&&draft.seconds>=c.delay)visible.push({o,c,pose:o,draft,elapsed:draft.seconds-c.delay});
    }else if(events){
     while(events.length&&time-events[0].start>=c.lifetime)events.shift();
     if(!events.length)bursts.delete(o);
     else if(time>=events[0].start)visible.push({o,c,events})
    }
    continue
   }
   let seconds;
   const projectPreview=mode==='edit'&&!draft&&motion?.includes?.(o);
   if(mode==='edit'){
    const path=o.components.splineFollower?.path;
    const peer=path&&path===motion?.o?.components.splineFollower?.path;
    seconds=draft?.seconds??(motion?.o===o||peer||projectPreview?motion.elapsed:null);
    if(projectPreview&&game.particleTime)seconds=game.particleTime(o,seconds,mode)
   }else{
    const elapsed=time-(starts.get(o.id)??0);
    seconds=game.particleTime?game.particleTime(o,elapsed,mode):elapsed
   }
   if(!Number.isFinite(seconds)||seconds<c.delay){liveBirths.delete(o.id);continue}
   const base=poses.get(o)||scripted.get(o)||o;
   const anchored=(mode!=='edit'||projectPreview)?game.particlePose?.(o,base,mode,seconds):null;
   const pose=anchored??base;
   if((pose.opacity??1)<=0)continue;
   const elapsed=seconds-c.delay;
   let birthPose=null;
   if(c.space==='World'){
    if(anchored||poses.has(o)){
     // Animated sources can reconstruct the exact pose on a reverse seek.
     const samples=new Map();
     birthPose=(key,age)=>{
      if(!samples.has(age)){
       const baseAtBirth=age?pastPose(o,age):base;
       const frame=anchored?game.particlePose(o,baseAtBirth,mode,seconds-age)??baseAtBirth:baseAtBirth;
       samples.set(age,frame)
      }
      return samples.get(age)
     }
    }else if(mode!=='edit'){
     // Live transforms have no seekable path. Retain only surviving birth frames.
     const old=liveBirths.get(o.id),frames=new Map();
     liveBirths.set(o.id,{elapsed,frames});
     const current={pos:[...pose.pos],rot:[...pose.rot],scale:[...pose.scale]};
     birthPose=key=>{
      const frame=(old&&old.elapsed<=elapsed&&old.frames.get(key))||current;
      frames.set(key,frame);return frame
     }
    }
   }
   visible.push({o,c,pose,elapsed,draft,birthPose})
  }
 }
 // Reconstruct only live births, newest first. No frame-dependent random stream.
 function populate({c,pose,elapsed,draft,birthPose,serial=0,strength=1},particles=[]){
  const axes=basis(pose),keys=draft?.keys??c.motionCurves?.size??curves.size.keys;
  const gradient=draft?.gradient??c.gradient;
  function emit(cycle,index,age){
   let state=c.seed^Math.imul(cycle+1,0x9e3779b1)^Math.imul(index+1,0x85ebca6b);
   function random(){
    state=(state+0x6d2b79f5)|0;
    let n=Math.imul(state^(state>>>15),1|state);
    n^=n+Math.imul(n^(n>>>7),61|n);
    return ((n^(n>>>14))>>>0)/4294967296
   }
   const t=age/c.lifetime,azimuth=random();
   // Keep the random stream stable when switching the burst layout.
   const even=c.distribution==='Even'&&index<c.burst;
   const fraction=even?(c.burst===1 ? .5 : index/(c.arc===360?c.burst:c.burst-1)):azimuth;
   const az=(c.startAngle+c.arc*fraction)*PI/180;
   const y=c.shape==='Ring'?0:c.shape==='Sphere'?random()*2-1:1-random()*(1-cos(c.angle*PI/180));
   const radial=sqrt(Math.max(0,1-y*y));
   const travel=c.speed*age*(1+(random()*2-1)*c.variation/100)*sqrt(strength);
   const origin=c.shape==='Cone'?sqrt(random())*c.radius:c.radius;
   const r=travel*radial+origin*(c.shape==='Sphere'?radial:1);
   const fall=.5*c.gravity*age*age;
   const world=c.space==='World';
   const h=c.height+y*(travel+(c.shape==='Sphere'?origin:0))-(world?0:fall);
   const source=birthPose?birthPose(cycle+'/'+index,age):pose;
   const position=transform(source,[cos(az)*r,h,sin(az)*r],source===pose?axes:basis(source));
   if(world)position[1]-=fall;
   const size=c.size*(1+(random()*2-1)*c.sizeSpread/100)*clamp(animationCurve.sample(keys,t),0,4)*sqrt(strength);
   const [red,green,blue,alpha]=ivyGradient.sample(gradient,t);
   let rotation=random()*tau+c.spin*age*PI/180;
   if(c.snowContact&&world&&profile&&age>0){
    // Replay a bounded trajectory so preview, scrub and Play agree.
    const start=transform(source,[cos(az)*(r-travel*radial),h-y*travel,sin(az)*(r-travel*radial)]);
    let vx=(position[0]-start[0])/age,vy=(position[1]+fall-start[1])/age,vz=(position[2]-start[2])/age;
    const hz=Math.min(30,(activeBudget?.device==='Mobile'?12:24)/c.lifetime);
    const radius=size*.4,n=Math.ceil(age*hz);
    let [x,py,z]=start,rolling=false;
    for(let i=0;i<n;i++){
     const dt=Math.min(1/hz,age-i/hz);
     x+=vx*dt;z+=vz*dt;py+=vy*dt-.5*c.gravity*dt*dt;vy-=c.gravity*dt;
     const floor=surfaceTracks.level(x,z)+radius;
     if(py<floor){
      py=floor;
      if(vy<0)vy=-vy*c.bounce;
      rolling=vy<.24;
      const drag=exp(-c.friction*dt);
      vx*=drag;vz*=drag;
      if(rolling){
       vy=0;
       const slope=dt*4;
       vx+=slope*(surfaceTracks.level(x-.1,z)-surfaceTracks.level(x+.1,z));
       vz+=slope*(surfaceTracks.level(x,z-.1)-surfaceTracks.level(x,z+.1))
      }
      rotation+=c.roll*hypot(vx,vz)*dt/Math.max(.025,radius)
     }
    }
    position[0]=x;position[1]=py;position[2]=z
   }
   particles.push({depth:dot(sub(position,eye),F),data:[...position,red,green,blue,alpha*(pose.opacity??1),size,rotation]})
  }
  if(eventOnly(c)){
   const mobile=(activeBudget?.device??(document.body.classList.contains('touchUI')?'Mobile':'Desktop'))==='Mobile';
   const amount=Math.min(c.limit-particles.length,Math.round(c.burst*strength*(mobile?c.mobileBurst/100:1)));
   if(elapsed>=0&&elapsed<c.lifetime)for(let i=0;i<amount;i++)emit(serial,i,elapsed);
   return particles
  }
  const last=c.loop?Math.floor(elapsed/c.duration):0;
  for(let cycle=last;cycle>=0&&particles.length<c.limit;cycle--){
   const since=elapsed-cycle*c.duration;
   if(since>=c.duration+c.lifetime)break;
   // Start the stream at the cycle boundary so a short cycle still emits.
   const end=Math.min(Math.floor(since*c.rate),Math.ceil(c.duration*c.rate)-1);
   for(let j=end;j>=0&&particles.length<c.limit;j--){
    const age=since-j/c.rate;
    if(age>=c.lifetime)break;
    emit(cycle,c.burst+j,Math.max(0,age))
   }
   if(since<c.lifetime)for(let j=0;j<c.burst&&particles.length<c.limit;j++)emit(cycle,j,since)
  }
  return particles
 }
 function collect(row){
  if(!row.events)return populate(row);
  const {events,c}=row,particles=[];
  for(let i=events.length-1;i>=0&&particles.length<c.limit;i--){
   const e=events[i];
   if(e.start>time||c.range&&hypot(...sub(e.pose.pos,eye))>c.range)continue;
   populate({...e,c,elapsed:time-e.start},particles)
  }
  return particles
 }
 let buffer,vao;
 const packed=new Float32Array(512*9);
 function init(){
  buffer=gl.createBuffer();vao=gl.createVertexArray();gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
  gl.enableVertexAttribArray(6);gl.vertexAttribPointer(6,2,gl.FLOAT,false,8,0);
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,packed.byteLength,gl.DYNAMIC_DRAW);
  for(const [i,offset] of [[0,0],[1,12],[5,24]]){
   gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,3,gl.FLOAT,false,36,offset);gl.vertexAttribDivisor(i,1)
  }
  gl.bindVertexArray(null)
 }
 function draw(){
  const layersView=isEditor()&&viewStyle===12;
  if(!visible.length||isEditor()&&viewStyle>1&&!layersView&&viewStyle!==10)return 0;
  if(!vao)init();
  gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  gl.enable(gl.BLEND);gl.depthMask(false);gl.uniform1i(loc('skinned'),0);
  let count=0;
  try{
   for(const row of visible){
    const hz=eventOnly(row.c)?0:activation.rate(row.o),cache=hz&&distant.get(row.o);
    const reuse=cache&&cache.hz===hz&&row.elapsed>=cache.elapsed&&row.elapsed-cache.elapsed<1/hz;
    const particles=reuse?cache.particles:collect(row);
    if(!reuse&&row.c.blend==='Alpha')particles.sort((a,b)=>b.depth-a.depth);
    if(hz&&!reuse)distant.set(row.o,{hz,elapsed:row.elapsed,particles});
    if(!hz)distant.delete(row.o);
    if(!particles.length)continue;
    particles.forEach((v,i)=>packed.set(v.data,i*9));
    gl.bufferSubData(gl.ARRAY_BUFFER,0,packed,0,particles.length*9);
    gl.uniform4f(loc('env'),p.sun,fields.sprite[2].indexOf(row.c.sprite),0,6);
    if(layersView)gl.blendFunc(gl.ONE,gl.ONE);
    else gl.blendFuncSeparate(gl.SRC_ALPHA,row.c.blend==='Additive'?gl.ONE:gl.ONE_MINUS_SRC_ALPHA,gl.ZERO,gl.ONE);
    fxDraws++;
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,particles.length);
    count+=particles.length*6
   }
  }finally{
   gl.bindVertexArray(null);gl.depthMask(true);gl.disable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ZERO)
  }
  return count
 }
 return {groups,curves,create,validate,reset,bind,restart,emitAt,duration,scrub,advance,sample,draw,
  listens:name=>listeners.has(name),get active(){return !!(automatic||preview||bursts.size||visible.length)},get preview(){return preview}}
})();
