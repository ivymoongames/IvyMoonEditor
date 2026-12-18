'use strict';
// One vertex transform for camera depth, light depth and the material pass.
const climate=(()=>{
 const vertex=`
 uniform bool living;
 uniform vec4 treeMotion,airFlow,brush;
 uniform vec4 gustRay;
 uniform vec3 gustShape;
 uniform vec3 walkers[4];
 vec3 branchWorld(mat4 pose,vec3 local){
  vec3 world=(pose*vec4(local,1.)).xyz;
  if(!living)return world;
  float h=clamp(local.y*treeMotion.w,0.,1.);
  float tip=clamp(length(local.xz)*treeMotion.w*4.,0.,1.)*smoothstep(0.,.12,h);
  float phase=dot(pose[3].xz,vec2(.73,.416))+airFlow.z*1.7;
  float wave=sin(phase+local.y*1.3+dot(local.xz,vec2(.8,.4)));
  float flutter=treeMotion.z*sin(phase*4.+local.x*4.+local.z*3.);
  float k=treeMotion.x*h*h*(.82+.32*sin(phase))+tip*(treeMotion.y*.31*wave+.065*flutter);
  world.xz+=airFlow.xy*k*.043;
  world.y+=airFlow.w*tip*.014*(wave*treeMotion.y+flutter*.3);
  if(gustShape.z!=0.){
   vec2 delta=pose[3].xz-gustRay.xy;
   float r=length(delta);
   float cone=smoothstep(gustShape.y,1.,dot(delta,gustRay.zw)/max(.001,r));
   float weight=cone*(1.-smoothstep(.65,1.,r/gustShape.x));
   world.xz+=gustRay.zw*gustShape.z*weight*(h*h*treeMotion.x+tip*treeMotion.y*.25)*(.84+.16*wave);
  }
  if(brush.x>0.&&tip>0.)for(int i=0;i<4;i++){
   if(float(i)>=brush.z)break;
   vec3 delta=world-walkers[i];
   float d=length(delta.xz);
   float push=tip*brush.x*(1.-smoothstep(.0,brush.y,d))*(1.-smoothstep(.62,1.24,abs(delta.y)));
   world.xz+=delta.xz*(push/max(.05,d));world.y-=push*.32;
  }
  return world;
 }`;
 const bindings=new WeakMap(),people=new Float32Array(12);
 let count=0,wind,audio,volumes=[],trees=[],cycle=0,strength=0,dx=0,dz=0,wx=0,wz=0;
 let previous=0,loads=new WeakMap(),due=new WeakMap(),gusts=new WeakMap(),localGust=null;
 function mobile(){return activeBudget?activeBudget.device==='Mobile':document.body.classList.contains('touchUI')}
 function bind(){
  const c=atmosphere&&spawn('weather')?.components;
  wind=c?.wind?.enabled?c.wind:null;
  audio=c?.environmentAudio?.enabled?c.environmentAudio:null;
  if(!audio)close();
  if(!wind)strength=dx=dz=wx=wz=0;
  volumes=[];trees=[];
  localGust=null;
  for(const o of scene.objects){
   if(!o.visible||!o.components||hiddenObjects.has(o))continue;
   if(o.components.weatherVolume?.enabled)volumes.push(o);
   if(o.components.vegetation?.enabled)trees.push(o)
  }
 }
 function uniforms(shader,o){
  let u=bindings.get(shader);
  if(!u){
   const at=k=>gl.getUniformLocation(shader,k);
   bindings.set(shader,u={on:at('living'),tree:at('treeMotion'),wind:at('airFlow'),brush:at('brush'),people:at('walkers[0]'),load:at('branchSnow')})
   u.ray=at('gustRay');u.shape=at('gustShape')
  }
  const v=o?.components?.vegetation,live=!!v?.enabled;
  if(u.live!==live){gl.uniform1i(u.on,live);u.live=live}
  if(!live)return;
  if(u.gust!==localGust){
   u.gust=localGust;
   if(localGust){
    const {origin,dir,range,cone,amount}=localGust;
    gl.uniform4f(u.ray,origin[0],origin[2],dir[0],dir[2]);
    gl.uniform3f(u.shape,Math.max(.01,range),cos(clamp(cone,1,179)*PI/360),amount)
   }else gl.uniform3f(u.shape,1,0,0)
  }
  gl.uniform4f(u.tree,v.sway,v.flex,v.flutter,1/Math.max(.1,meshSize(o)[1]));
  gl.uniform4f(u.wind,dx,dz,time,strength);
  gl.uniform4f(u.brush,v.bend,v.radius,count,0);
  if(count&&v.bend)gl.uniform3fv(u.people,people);
  if(u.load)gl.uniform1f(u.load,loads.get(v)??v.load)
 }
 function treeUpdate(o,dt){
  const v=o.components.vegetation;
  if(activation.blocked(o,'render')||!(o.type==='foliage'?v.cover:o.components.renderer?.snow))return;
  let load=loads.get(v)??v.load;
  if(v.fill&&atmosphere?.snow)load=Math.min(1,load+dt*Math.min(1,atmosphere.snow/390)/v.fill);
  if(strength>=v.shed&&strength>0&&v.loss&&load>0&&!gusts.has(v)){
   gusts.set(v,true);
   const loss=Math.min(load,v.loss);load-=loss;
   if(!activation.blocked(o,'particles')&&window.ivyParticles?.listens(v.event)){
    const size=o.type==='foliage'?staticMeshes.get(o.asset)?.size:meshSize(o);
    if(size){
     let remaining=mobile()?2:6;
     const emit=(x,y,z,s)=>{
      if(Math.hypot(x-eye[0],z-eye[2])>30)return;
      const angle=cycle+x*2+z;
      ivyParticles.emitAt(v.event,[x+cos(angle)*size[0]*s*.23,y+size[1]*s*(.31+.12*sin(angle)),z+sin(angle)*size[2]*s*.23],0,loss*2.8);
      remaining--
     };
     if(o.type==='foliage'){
      const n=o.instances.length;
      for(let i=0;i<Math.min(128,n)&&remaining;i++){
       const [x,z,s]=o.instances[(i+Math.floor(cycle)*37)%n];emit(x,ground(x,z),z,s)
      }
     }else emit(...o.pos,o.scale[1])
    }
   }
  }
  if(strength<v.shed||!strength)gusts.delete(v);
  loads.set(v,load)
 }
 function volume(o){
  const c=o.components.weatherVolume;
  if(time<(due.get(o)??0)||activation.blocked(o,'particles')||activation.blocked(o,'render'))return;
  const rate=mobile()?c.mobile/100:1;
  if(!rate)return;
  const pose=window.propertyAnimator?.pose(o)||o;
  if(Math.hypot(...sub(pose.pos,eye))>c.range)return;
  due.set(o,time+c.interval/rate);
  const x=(Math.random()-.5)*c.width,z=(Math.random()-.5)*c.depth;
  const at=y=>{
   const p=transform(pose,[x,y,z]);
   if(snowPack&&c.followSnow)p[1]+=packAt(p[0],p[2]);
   return p
  };
  const heading=atan2(-dz,dx)*180/PI;
  if(c.fog)window.ivyParticles?.emitAt(c.mist,at(.12),heading,c.fog);
  if(c.snow)window.ivyParticles?.emitAt(c.flakes,at(Math.random()*c.height),heading,c.snow*(.55+.22*strength))
 }
 function report(){
  if(!wind&&!trees.length&&!volumes.length)return '';
  return 'Weather   '+strength.toFixed(1)+' m/s · '+volumes.length+' volumes · '+count+' contacts'
 }
 function update(dt){
  if(!wind&&!trees.length&&!volumes.length&&!audio)return;
  localGust=mode==='play'&&trees.length?game.localGust?.()??null:null;
  const elapsed=Math.max(0,time-previous);previous=time;
  cycle=wind?time/wind.period:0;
  strength=wind?wind.speed+wind.gust*(.5-.5*cos(cycle*2*PI))**3:0;
  const a=(wind?.heading||0)*PI/180;
  dx=cos(a)*strength;dz=sin(a)*strength;
  wx+=dx*elapsed*(wind?.snowDrift||0);wz+=dz*elapsed*(wind?.snowDrift||0);
  count=0;
  if(mode!=='edit'&&trees.length){
   function actor(pos){people.set(pos,3*count);people[count*3+1]+=.9;count++}
   const player=spawn('player');
   if(player&&!hiddenObjects.has(player))actor(hero);
   for(const npc of activeNpcs){
    if(count>=4)break;
    if(npc.hp>0&&!activation.blocked(npc.o,'render')&&!hiddenObjects.has(npc.o))actor(npc.pos)
   }
  }
  ambience(dt);
  if(!dt||!eye)return;
  for(const tree of trees)treeUpdate(tree,elapsed);
  for(const o of volumes)volume(o)
 }
 let ctx,noise,bed,nextVoice=0,failedAudio=false;
 function close(){
  if(ctx)ctx.close().catch(()=>{});
  ctx=noise=bed=null;nextVoice=0
 }
 function unlock(){
  if(!audio||!window.AudioContext||failedAudio)return;
  try{
   if(!ctx){
    ctx=new AudioContext();
    noise=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate);
    const samples=noise.getChannelData(0);
    for(let i=0;i<samples.length;i++)samples[i]=Math.random()*2-1
   }
   if(ctx.state==='suspended')ctx.resume().catch(()=>{})
  }catch(err){close();failedAudio=true;console.warn('Environment audio unavailable',err)}
 }
 for(const key of ['pointerup','keyup'])window.addEventListener(key,()=>{if(audio&&mode!=='edit')unlock()});
 function voice(freq){
  const source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),gain=ctx.createGain();
  source.buffer=noise;filter.type='lowpass';filter.frequency.value=freq;
  gain.gain.value=0;source.connect(filter).connect(gain).connect(ctx.destination);
  return {source,filter,gain:gain.gain}
 }
 function ambience(dt){
  if(!ctx||!audio)return;
  if(!bed&&strength&&audio.wind&&dt){bed=voice(340);bed.source.loop=true;bed.source.start()}
  if(!bed)return;
  bed.gain.setTargetAtTime(dt?audio.wind*Math.min(1,strength/4):0,ctx.currentTime,.12);
  bed.filter.frequency.setTargetAtTime(220+strength*95,ctx.currentTime,.15)
 }
 function foot(x,y,z,power,landing){
  if(!eye||!ctx||!audio||ctx.state!=='running'||ctx.currentTime<nextVoice)return;
  const level=(landing?audio.land:audio.step)*power*Math.max(0,1-Math.hypot(...sub([x,y,z],eye))/audio.range);
  if(!level)return;
  const i=4*terrainIndex(clamp(Math.round(x*2),-60,60),clamp(Math.round(z*2),-60,60));
  const hard=weightPixels[i+2]/255,soft=(weightPixels[i]+weightPixels[i+1]+weightPixels[i+3])/255;
  const freq=audio.hard*hard+audio.soft*soft+audio.snow*Math.max(0,1-hard-soft);
  const t=ctx.currentTime,d=landing ? .32 : .18;
  nextVoice=t+.025;
  const v=voice(freq);
  v.gain.setValueAtTime(0,t);v.filter.frequency.setValueAtTime(freq,t);
  v.gain.linearRampToValueAtTime(Math.min(.85,level),t+.009);
  v.gain.exponentialRampToValueAtTime(.0001,t+d);
  v.filter.frequency.exponentialRampToValueAtTime(freq*.22,t+d);
  v.source.start(t,Math.random());v.source.stop(t+d)
 }
 function reset(){
  close();loads=new WeakMap();due=new WeakMap();gusts=new WeakMap();
  previous=count=wx=wz=dx=dz=strength=0
 }
 return {vertex,bind,unlock,report,uniforms,update,reset,foot,mobile,
  get driftX(){return wind?wx:time*.45},get driftZ(){return wind?wz:0},
  get flakes(){return wind&&mobile()?wind.mobile/100:1}}
})();
