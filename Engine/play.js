'use strict';
// Activation is independent of visibility flags, asset residency and simulation time.
const activation=(()=>{
 const flags={render:1,animation:2,particles:4,ai:8,collision:16};
 const presets={'Small decoration':[15,20],'Particle effect':[20,28],'Interactive prop':[30,40],
  Enemy:[45,60],'Large structure':[100,130],Landmark:[200,250]};
 const fields={enabled:['Enabled',true],reference:['Reference','Player','Camera'],distance:['Distance','3D','Ground XZ'],
  profile:['Device','Auto','Desktop','Mobile'],show:['Show ranges',true],
  desktop:['Desktop enabled',false],desktopIn:['Activate (m)',40,.1,1000],desktopOut:['Deactivate (m)',50,.1,1000],
  mobile:['Mobile enabled',true],mobileIn:['Activate (m)',30,.1,1000],mobileOut:['Deactivate (m)',40,.1,1000],
  render:['Rendering',true],animation:['Animation',true],particles:['Particles and trails',true],
  ai:['NPC logic',false],collision:['Collision',false],children:['Include children',true],
  outer:['Reduced rate from (%)',70,0,100],hz:['Distant visuals (Hz)',0,0,60],
  sightHz:['Distant sight (Hz)',0,0,60]};
 function suggest(o){
  if(o.type==='player')return 'Always active';
  if(actor(o))return 'Enemy';
  if(o.components.particleSystem||o.components.trailRenderer)return 'Particle effect';
  const size=Math.max(...meshSize(o).map((n,i)=>n*o.scale[i]));
  return size>=20?'Landmark':size>=6?'Large structure':o.solid||size>=2?'Interactive prop':'Small decoration'
 }
 function preset(c,name){
  if(name==='Always active'){c.desktop=c.mobile=false;return}
  const [near,far]=presets[name];
  Object.assign(c,{mobile:true,mobileIn:near,mobileOut:far,desktopIn:near*2,desktopOut:far*2})
 }
 function platform(c){
  const m=c.profile==='Auto'?spawn('postprocess'):null;
  const p=m?.visible?m.budgetMode:null;
  return (c.profile!=='Auto'?c.profile:p==='Desktop'||p==='Mobile'?p:document.body.classList.contains('touchUI')?'Mobile':'Desktop').toLowerCase()
 }
 const rows=[],cells=new Map(),moving=[],awake=new Set(),check=new Set(),children=new Map();
 const bits=new Map(),rates=new Map(),sightRates=new Map();let history=new WeakMap();
 let device='',runMode='',dirty=false,frame=0,sleeping=0,checks=0;
 function bind(){
  rows.length=moving.length=0;cells.clear();check.clear();awake.clear();children.clear();bits.clear();rates.clear();
  device='';sleeping=checks=0;dirty=true;sightRates.clear();
  if(mode==='edit'||!scene.objects.some(o=>o.components.activationRange?.enabled))return;
  device=platform({profile:'Auto'});
  for(const o of scene.objects){
   const c=o.components.activationRange;
   if(!c?.enabled)continue;
   const key=c.profile==='Auto'?device:c.profile.toLowerCase();
   if(!c[key])continue;
   const enter=c[key+'In'],exit=c[key+'Out'];
   const row={o,c,enter,exit,on:history.get(o)?.on??false,slow:false,mask:0};
   for(const k in flags)if(c[k])row.mask|=flags[k];
   rows.push(row);
   if(row.on)awake.add(row);
   // Index each fixed range by the XZ cells it covers. Large and moving
   // ranges use a direct check to bound index memory.
   if(actor(o)||exit>48||!c.animation){moving.push(row);continue}
   const [x,,z]=o.pos;
   for(let i=Math.floor((x-exit)/16);i<=Math.floor((x+exit)/16);i++)
    for(let j=Math.floor((z-exit)/16);j<=Math.floor((z+exit)/16);j++){
     const id=c.reference+i+','+j;
     if(!cells.has(id))cells.set(id,[]);
     cells.get(id).push(row)
    }
  }
  if(rows.length)for(const o of scene.objects)if(o.parent){
   if(!children.has(o.parent))children.set(o.parent,[]);
   children.get(o.parent).push(o)
  }
 }
 function apply(o,mask,rate,inherit,sight){
  if(mask)bits.set(o.id,(bits.get(o.id)||0)|mask);
  if(rate)rates.set(o.id,Math.min(rate,rates.get(o.id)??Infinity));
  if(sight)sightRates.set(o.id,Math.min(sight,sightRates.get(o.id)??Infinity));
  if(inherit)for(const child of children.get(o.id)||[])apply(child,mask,rate,true,sight)
 }
 function update(){
  if(runMode!==mode){runMode=mode;bind()}
  if(!device)return;
  if(device!==platform({profile:'Auto'})){bind();revision++;invalidateNavigation();invalidateProbes()}
  if(!rows.length)return;
  const cameraPos=frame&&eye?eye:(isEditor()?cam:camera()[0]);
  const player=spawn('player')?hero:cameraPos;
  check.clear();
  for(const row of moving)check.add(row);
  for(const row of awake)check.add(row);
  for(const [key,p] of [['Player',player],['Camera',cameraPos]]){
   for(const row of cells.get(key+Math.floor(p[0]/16)+','+Math.floor(p[2]/16))||[])check.add(row)
  }
  let collisionChanged=dirty,visualChanged=dirty;
  checks=check.size;frame++;
  for(const row of check){
   const {o,c,enter,exit}=row;
   // A suspended visual track must not move its own wake-up point.
   const a=origin(o);
   const b=c.reference==='Camera'?cameraPos:player;
   const d=hypot(a[0]-b[0],c.distance==='3D'?a[1]-b[1]:0,a[2]-b[2]);
   const on=d<=(row.on?exit:enter),slow=on&&(c.hz>0||c.sightHz>0)&&d>=enter*c.outer/100;
   if(on!==row.on){collisionChanged||=c.collision;visualChanged||=c.render}
   if(on!==row.on||slow!==row.slow)dirty=true;
   row.on=on;row.slow=slow;history.set(o,row);
   if(on)awake.add(row);else awake.delete(row)
  }
  if(!dirty)return;
  dirty=false;bits.clear();rates.clear();sightRates.clear();sleeping=0;
  for(const row of rows){
   if(!row.on)sleeping++;
   if(!row.on||row.slow)apply(row.o,row.on?0:row.mask,row.slow?row.c.hz:0,row.c.children,row.slow?row.c.sightHz:0)
  }
  if(collisionChanged&&rows.some(r=>r.c.collision))invalidateNavigation();
  if(visualChanged){revision++;invalidateProbes()}
 }
 function origin(o){
  if(actor(o))return liveActor(o);
  return o.components.activationRange?.animation?o.pos:(window.propertyAnimator?.pose(o)||o).pos
 }
 function blocked(o,k){return !!(mode!=='edit'&&bits.size&&o&&(bits.get(o.id)&flags[k]))}
 function rate(o){return rates.size?rates.get(o.id)||0:0}
 return {fields,presets,suggest,preset,bind,update,blocked,rate,origin,
  sightRate:o=>sightRates.get(o.id)||0,
  asleep:o=>mode!=='edit'&&rows.some(row=>row.o===o&&!row.on),
  reset(){frame=0;runMode='';history=new WeakMap();bits.clear();rates.clear();sightRates.clear()},
  get stats(){return rows.length?'Activation    '+sleeping+' asleep / '+rows.length+' · '+checks+' checks':''}}
})();
const keys=new Set(),target=$('#target'),feedback=$('#feedback');
let velocity=[0,0,0],vy=0,grounded=true,locked=false,freeze=0,flash=0,notice=0,follow=[...hero],drag=false,padMode=false;
function distance(n=focusNpc){return n?flatDistance(hero,n.pos):Infinity}
function aim(n=focusNpc){return n?atan2(hero[0]-n.pos[0],hero[2]-n.pos[2]):facing}
function delta(a,b){return atan2(sin(b-a),cos(b-a))}
function message(s){feedback.textContent=s;notice=.8}
function resetEnemy(){
 if(attack&&spawn('player'))animatorState(spawn('player')).cast=null;
 resetOneNpc(focusNpc||nearestNpc(PI,true));locked=false;kick=freeze=flash=0;attack=null;
 message(focusNpc?'Target reset':'No NPC')
}
function reset(){
 vehicles.reset();
 surfaceTracks.clear();climate.reset();
 activation.reset();
 window.propertyAnimator?.reset();
 orbitInput.start();
 resetAnimator(spawn('player'));
 hero.splice(0,3,...spawnPos("player"));velocity=[0,0,0];vy=pace=yaw=facing=time=0;grounded=true;locked=false;
 if(profile?.collision)hero[1]=Math.max(hero[1],ground(hero[0],hero[2]));
 yaw=facing=(spawn("player")?.rot[1]||0)*PI/180;pitch=-.195;follow=[...hero];game.reset?.();kick=freeze=flash=0;attack=null;syncNpcs(true);gridPlay.reset()
}
function strike(kind){
 const player=spawn('player');
 if(orbitPlayer()||portrait||paused||!player||attack||freeze||mode!=='play'||!healthOf(player))return;
 const item=player.components.abilities?.items?.find(a=>a.trigger===kind[0].toUpperCase()+kind.slice(1)+' input');
 if(!item)return;
 if(!locked)setNpcFocus(nearestNpc(1.22));
 if(!activateAbility(player,item,{kind}))return;
 $('#clip').value='-1';
 if(hp&&distance()<=Math.max(2.8,item.range||0)&&Math.abs(delta(facing,aim()))<1.22)facing=aim()
}
$('#dummy').onclick=resetEnemy;$('#reset').onclick=reset;
$('#test').onclick=()=>{if(portrait)inspectHero();$('#clip').value='-1';reset();if(!focusNpc)return message('Add an NPC first');hero[0]=enemy[0]-.66;hero[2]=enemy[2]+1.65;hero[1]=enemy[1];yaw=facing=0;pitch=-.36;follow=[...hero];message('');strike('heavy')};
const actions={Space:()=>{if(!portrait&&grounded&&!attack&&spawn('player')&&healthOf(spawn('player'))){vy=p.jump;grounded=false}},KeyJ:()=>strike('light'),KeyK:()=>strike('heavy'),KeyE:()=>strike('reach'),KeyQ:()=>{if(!locked)setNpcFocus(nearestNpc());locked=!locked&&hp>0&&distance()<8},KeyR:resetEnemy,KeyT:reset,KeyP:()=>pause(!paused),Period:()=>$('#step').click(),F1:toggle};
window.onkeydown=e=>{
 if(!$('#resumeGame').hidden)return;
 if(mode==='play'&&!editing&&!['F1','F5','Escape'].includes(e.code)&&$('#view .ivyScreen'))return;
 if(mode==='play'&&orbitPlayer()&&!editing&&!['KeyP','KeyT','F1'].includes(e.code)){keys.add(e.code);return}
 if(e.code==='F2'){e.preventDefault();if(!e.repeat)inspectHero();return}
 if(e.code==='F1'||(editing&&e.code==='Escape')){e.preventDefault();if(!e.repeat)toggle();return}
 if(e.target.matches?.('input,select')||e.target.matches?.('button,summary')&&['Space','Enter'].includes(e.code))return;
 if(!e.repeat&&/^Digit[1-4]$/.test(e.code)&&mode==='play'&&!paused&&!editing)triggerAbilities(spawn('player'),'Key '+e.code.at(-1));
 keys.add(e.code);padMode=false;if(actions[e.code]){e.preventDefault();if(!e.repeat)actions[e.code]()}
};
window.onkeyup=e=>keys.delete(e.code);window.onblur=()=>{keys.clear();drag=false};
canvas.oncontextmenu=e=>e.preventDefault();
canvas.onpointerdown=e=>{if(e.pointerType==='touch'||paused||editing)return;document.activeElement.blur();padMode=false;if(e.button===0)strike('light');if(e.button===1)strike('heavy');if(e.button===2&&document.pointerLockElement!==canvas){drag=true;canvas.setPointerCapture(e.pointerId)}};
canvas.onpointerup=canvas.onlostpointercapture=()=>drag=false;
function look(dx,dy){if(portrait){portraitYaw-=dx;portraitPitch=clamp(portraitPitch-dy,-1,.49);return}
 if(!locked){yaw-=dx*p.look;pitch=clamp(pitch-dy*p.look,-1.04,.46)}}
canvas.onpointermove=e=>{if(!paused&&!editing&&drag&&document.pointerLockElement!==canvas)look(e.movementX*.004,e.movementY*.004)};
document.addEventListener('mousemove',e=>{
 if(mode==='play'&&!paused&&!editing&&document.pointerLockElement===canvas)look(e.movementX*.004,e.movementY*.004)
});
const touchMove=[0,0];
let pressed=[],axes=[0,0,0,0],nav=-1;
function navigate(i){
 const items=[...document.querySelectorAll('aside button,aside summary,aside input[type=range],aside select')].filter(el=>el.offsetWidth&&!el.disabled);
 if(i===1){toggle();return}
 if(i===12||i===13||nav<0){nav=(nav+(i===12?-1:1)+items.length)%items.length;items[nav].focus();return}
 const el=items[nav];if(!el)return;
 if(i===0)el.click();
 if(i===14||i===15){
 if(el.type==='range'){i===14?el.stepDown():el.stepUp();el.oninput();el.onchange()}
 if(el.tagName==='SELECT')el.selectedIndex=clamp(el.selectedIndex+(i===14?-1:1),0,el.options.length-1)
 }
}
function controller(){
 const pad=Array.from(navigator.getGamepads?.()||[]).find(Boolean);
 if(!pad){pressed=[];axes=[0,0,0,0];padMode=false;return}
 const deadzone=v=>Math.sign(v)*Math.max(0,Math.abs(v)-.18)/.82;
 axes=[0,1,2,3].map(i=>deadzone(pad.axes[i]||0));if(axes.some(Boolean))padMode=true;
 pad.buttons.forEach((b,i)=>{
 if(b.pressed&&!pressed[i]){
 padMode=true;
 if(i===9){toggle();nav=-1}
 else if(editing)navigate(i);
 else if(!orbitPlayer()&&!game.controlsCaptured?.()&&!(i===2&&vehicles.near()))actions[({0:'Space',2:'KeyJ',5:'KeyE',7:'KeyK',11:'KeyQ',3:'KeyR',8:'KeyT'})[i]]?.()
 }
 pressed[i]=b.pressed
 });
 if(editing)axes.fill(0)
}
// One local driver. Parked vehicles retain their own runtime pose until reset.
const vehicles=(()=>{
 let fleet=[],driver=null,held=false;
 function syncCollider(car){
  const box=car.box;if(!box)return;
  const [x,y,z]=car.pos;
  box.x=x;box.z=z;box.bottom=y;box.top=y+car.height;
  box.c=cos(car.angle);box.s=sin(car.angle)
 }
 function reset(){
  if(driver)invalidateNavigation();
  driver=null;held=false;
  for(const car of fleet){
   car.pos=car.root.pos.slice();car.angle=car.root.rot[1]*PI/180;
   car.speed=0;car.moved=false;syncCollider(car)
  }
 }
 function bind(){
  const roots=scene.objects.filter(o=>o.components?.vehicleDrive?.enabled&&!hiddenObjects.has(o));
  if(!roots.length){fleet=[];driver=null;return}
  const old=new Map(fleet.map(c=>[c.root,c]));
  const entries=new Map(staticInstances.map(e=>[e.object,e]));
  fleet=roots.map(root=>{
   const box=obstacles.find(b=>b.owner===root);
   const parts=family([root]).filter(o=>entries.has(o)).map(o=>({o,entry:entries.get(o)}));
   const car=old.get(root)||{root,pos:root.pos.slice(),angle:root.rot[1]*PI/180,speed:0};
   Object.assign(car,{parts,box,height:box?box.top-box.bottom:0,cfg:root.components.vehicleDrive});
   if(car.moved)syncCollider(car);
   return car
  });
  if(mode==='edit')reset();
  if(!fleet.includes(driver))driver=null
 }
 function near(){
  if(driver)return driver.root;
  let best=null,range=Infinity;
  for(const car of fleet){
   const d=hypot(...sub(car.pos,hero));
   if(d<=car.cfg.reach&&d<range){best=car.root;range=d}
  }
  return best
 }
 function pose(car,o){
  const a=car.angle-car.root.rot[1]*PI/180,[x,y,z]=sub(o.pos,car.root.pos);
  return {...o,pos:add(car.pos,[x*cos(a)+z*sin(a),y,z*cos(a)-x*sin(a)]),
   rot:[o.rot[0],o.rot[1]+a*180/PI,o.rot[2]]}
 }
 function present(){
  if(mode==='edit')return;
  for(const car of fleet)if(car.moved)
   for(const {entry,o} of car.parts)if(!activation.blocked(o,'render'))worldPanels.setPose(entry,pose(car,o))
 }
 function exit(){
  const car=driver;
  for(const sign of [1,-1,2,-2]){
   const axis=Math.abs(sign)===1?right(car.angle):front(car.angle);
   const [x,,z]=add(car.pos,mul(axis,Math.sign(sign)*(car.cfg.radius+.7)));
   const y=ground(x,z);
   if(blocked(x,z,y))continue;
   hero.splice(0,3,x,y,z);driver=null;invalidateNavigation();car.speed=0;velocity=[0,0,0];vy=0;return
  }
  message('Move to open ground to get out')
 }
 function tick(dt){
  if(!fleet.length||editing||orbitPlayer())return false;
  const down=pressed[2]||fleet.some(c=>keys.has(c.cfg.board));
  if(down&&!held){
   const root=near();
   if(driver){if(pressed[2]||keys.has(driver.cfg.board))exit()}
   else if(root&&grounded&&(pressed[2]||keys.has(root.components.vehicleDrive.board))&&game.canBoard?.(root)!==false){
    driver=fleet.find(c=>c.root===root);locked=false;attack=null;yaw=driver.angle;invalidateNavigation()
   }
  }
  held=!!down;
  if(!driver)return false;
  const car=driver,d=car.cfg;
  const throttle=clamp(keyAxis('KeyW','KeyS')-axes[1]-touchMove[1],-1,1);
  const turn=clamp(keyAxis('KeyA','KeyD')-axes[0]-touchMove[0],-1,1)*d.turn*PI/180*dt;
  const target=throttle*(throttle<0?d.reverse:d.speed);
  const step=(throttle&&target*car.speed>=0?d.accel:d.brake)*dt;
  car.speed+=clamp(target-car.speed,-step,step);
  car.angle+=turn;yaw+=turn;
  const dir=front(car.angle),next=add(car.pos,mul(dir,car.speed*dt));
  const [x,,z]=next,y=ground(x,z);
  if(Math.max(Math.abs(x),Math.abs(z))+d.radius>terrainExtent()||
     obstacles.some(b=>b!==car.box&&b.bottom<y+d.seat+1.85&&b.top>y+.13&&intersects(b,x,z,d.radius)))car.speed=0;
  else{next[1]=y;car.pos=next}
  car.moved=true;syncCollider(car);
  facing=car.angle;velocity=[0,0,0];vy=pace=0;grounded=true;
  hero.splice(0,3,...add(car.pos,[0,d.seat,0]));
  follow=mix(follow,hero,1-exp(-p.lag*dt));
  advanceAnimator(spawn('player'),0,dt,p.cadence,x,z);
  if(car.speed>0&&measuredSnow&&game.bladeBudget&&game.bladeCollected){
   for(const {o} of car.parts){
    const blade=o.components.snowBlade;
    if(!blade?.enabled)continue;
    const budget=Math.min(blade.rate*dt,game.bladeBudget(car.root));
    if(!(budget>0))continue;
    const [bx,,bz]=pose(car,o).pos;
    const kg=measuredSnow.sweep(bx,bz,dir[0],dir[2],blade.width,blade.cut,budget);
    if(kg)game.bladeCollected(car.root,kg)
   }
  }
  return true
 }
 return {bind,reset,tick,present,near,get active(){return driver?.root},get moving(){return fleet.some(car=>car.moved)}}
})();
const keyAxis=(a,b)=>Number(keys.has(a))-Number(keys.has(b));
function simulate(dt){
 if(freeze>0){freeze=Math.max(0,freeze-dt);return}
 time+=dt;kick*=exp(-12*dt);flash*=exp(-14*dt);
 tickAbilities(spawn('player'),dt);
 frameProfiler.navigation(dt);
 if(!spawn('player'))return;
 if(mode==='play'&&!editing)game.simulate?.(dt,keys,pressed);
 if(mode==='play'&&(game.controlsCaptured?.()||vehicles.tick(dt)))return;
 if(orbitPlayer()){if(mode==='play')orbitInput.tick(dt);return}
 if(distance()>10)locked=false;
 if(locked){yaw+=delta(yaw,aim())*(1-exp(-8*dt));pitch+=(-.34-pitch)*(1-exp(-6*dt))}
 let x=keyAxis('KeyD','KeyA')+axes[0]+touchMove[0],z=keyAxis('KeyW','KeyS')-axes[1]-touchMove[1],amount=hypot(x,z);
 if(portrait||!healthOf(spawn('player'))){x=z=amount=0}
 let wish=add(mul(right(yaw),x),mul(front(yaw),z)),v=mul(wish,p.speed*abilitySpeed(spawn('player'))*(attack ? .17 : 1)/Math.max(1,amount));
 let diff=sub(v,velocity);velocity=add(velocity,mul(unit(diff),Math.min(hypot(...diff),(amount?p.accel:p.brake)*dt)));
 if(!attack&&(amount||locked))facing+=delta(facing,locked?aim():atan2(-wish[0],-wish[2]))*(1-exp(-p.turn*dt));
 const startX=hero[0],startZ=hero[2];
 travel(hero,velocity[0]*dt,velocity[2]*dt);
 for(const n of activeNpcs){
  if(!n.hp||activation.blocked(n.o,'collision')||!n.o.components.movement.collision||Math.abs(hero[1]-n.pos[1])>=1.6)continue;
  const gap=distance(n),radius=.385+n.o.components.movement.radius;
  if(gap<radius){const d=mul(front(aim(n)),gap-radius);travel(hero,d[0],d[2])}
 }
 const y=floorAt(hero[0],hero[2],hero[1]);
 // Follow terrain only from a supported stride. Bound the drop by actual
 // horizontal travel and keep a hard cap so ledges still start a fall.
 const stride=hypot(hero[0]-startX,hero[2]-startZ);
 const followSlope=grounded&&vy<=0&&stride>0&&hero[1]-y<=Math.min(.35,.015+1.2*stride);
 const airborne=!grounded;
 vy-=p.gravity*dt;hero[1]+=vy*dt;grounded=followSlope||hero[1]<=y;
 if(airborne&&grounded&&vy<0)surfaceTracks.land(spawn('player'),hero[0],y,hero[2],facing,-vy);
 if(grounded){hero[1]=y;vy=0}
 pace=Math.min(1,hypot(...velocity)/5);advanceAnimator(spawn('player'),stride,dt,p.cadence,startX,startZ);
 follow=mix(follow,hero,1-exp(-p.lag*dt));

}

let portrait=false,spin=false,portraitYaw=2.84,portraitPitch=-.07,zoom=2.1;
function inspectHero(){
 portrait=!portrait;spin=false;keys.clear();drag=false;
 $('#inspectHero').textContent=portrait?'F2 · Back to game':'F2 · Inspect character';
 $('#spinHero').textContent='Turntable';
 if(!portrait)$('#clip').value='-1';
}
$('#inspectHero').onclick=inspectHero;
$('#spinHero').onclick=()=>{if(!portrait)inspectHero();spin=!spin;$('#spinHero').textContent=spin?'Stop turntable':'Turntable'};
canvas.onwheel=e=>{if(portrait){e.preventDefault();zoom=clamp(zoom+e.deltaY*.001,.78,5)}};
function camera(){
 if(orbitPlayer())return orbitInput.view();
 if(portrait){
 const dir=add(mul(front(portraitYaw),cos(portraitPitch)),mul(up,sin(portraitPitch)));
 return [add(add(hero,[0,p.body*(zoom<2?1.48:1.13),0]),mul(dir,-zoom)),dir]
 }

 const dir=add(mul(front(yaw),cos(pitch)),mul(up,sin(pitch)));
 let pivot=add(follow,[0,p.height,0]),end=add(add(pivot,mul(right(yaw),p.shoulder)),mul(dir,-p.boom));
 for(let d=.06;d<p.boom;d+=.06){
 const q=mix(pivot,end,d/p.boom);
 if(q[1]<snowSurface(q[0],q[2])+.15||obstacles.some(o=>intersects(o,q[0],q[2],.12)&&q[1]<o.top+.1&&q[1]>o.bottom-.1)){end=mix(pivot,end,Math.max(.06,d-.09)/p.boom);break}
 }
 return [add(end,[kick*sin(time*125),kick*cos(time*92),0]),dir]
}
let last=performance.now(),acc=0,elapsed=0,frames=0;
let lastViewKey='';
function frame(now){
 if(startupProfile.first)startupProfile.firstDraw();
 frameProfiler.begin();
 activation.update();
 const wall=(now-last)/1000, real=Math.min(.15,wall);last=now;if(isEditor()){fly(real);axes.fill(0)}else controller();
 look((axes[2]+keyAxis('ArrowRight','ArrowLeft'))*real*2.4,(axes[3]+keyAxis('ArrowDown','ArrowUp'))*real*1.7);
 if(spin)portraitYaw+=real*.62;
 const dt=mode==='edit'?0:paused?(steps?1/60:0):real*p.time;steps=Math.max(0,steps-1);
 // All fixed simulation ticks in this rendered frame share one search allowance.
 searchBudget=1.5;roundRobin=(roundRobin+1)%Math.max(1,activeNpcs.length);
 acc+=dt;while(acc>=1/120){simulate(1/120);acc-=1/120}
 // In Edit, render the static scene only when the view or geometry changes.
 if(mode==='edit'){
 window.propertyAnimator?.advance(real);
 window.ivyParticles?.advance(real);
 const viewKey=[...cam,az,el,revision,canvas.width,canvas.height,canvas.clientWidth,canvas.clientHeight,selection.join(','),tool,grid,rig.triangleCount,...Object.values(p)].join('|');
 const previewing=advanceActorPreview(real);
 if(!previewing&&lastViewKey===viewKey){frameProfiler.noDraw();requestAnimationFrame(frame);return}
 lastViewKey=viewKey;
 }else lastViewKey='';
 if(foliageDirty){rebuild();activation.update()}
 frameProfiler.stage('sim');
 frameProfiler.gpuBegin();
 syncTerrainMesh();climate.update(dt);
 frameProfiler.stage('world');
 beginActors();advanceClip(dt);
 if(spawn('player')&&!orbitPlayer()&&!hiddenObjects.has(spawn('player'))&&!activation.blocked(spawn('player'),'render'))drawPlayer(freeze?0:dt);
 gridPlay.draw();
 if(window.propertyAnimator)propertyAnimator.present(dt);
 else if(game.present){
  worldPanels.begin();
  game.present(dt,mode)
 }
 surfaceTracks.objects();
 torches(time);
 for(const npc of activeNpcs)if(!activation.blocked(npc.o,'render'))drawEnemy(npc);
 releaseUnusedSkins();frameProfiler.stage('actors');
 const count=render(...(isEditor()?editorCamera():camera()),time,land,weather(time,hero[0],hero[2]));
 frameProfiler.gpuEnd();frameProfiler.stage('render');
 if(mode==='edit'&&window.thumbnailPending)captureScenePreview();
 drawNpcBars();
 notice-=real;if(notice<=0)feedback.textContent='';
 canvas.style.filter=flash>.01?'brightness('+(1+flash)+')':'';
 $('#status').textContent=paused?'PAUSED':p.time!==1?p.time+'×':'';
 $('#guide').textContent=padMode?(editing?'D-pad  Navigate / Adjust     A  Select     B  Back':'LS Move   ·   RS Look   ·   A Jump   ·   X Light   ·   RT Heavy   ·   RB Reach   ·   R3 Lock   ·   Y Reset   ·   Menu Designer'):'WASD Move   ·   RMB drag Look   ·   Space Jump   ·   J / K Light / Heavy   ·   E Reach   ·   Q Lock   ·   R Target   ·   T Restart';
 if(document.pointerLockElement===canvas)$('#guide').textContent='WASD Move   ·   Mouse Look   ·   Space Jump   ·   J / K Light / Heavy   ·   Esc Pause';
 if(game.guide&&!editing&&mode==='play')$('#guide').textContent=game.guide(padMode);
 if(portrait)$('#guide').textContent='RMB drag Orbit   ·   Wheel Zoom   ·   F2 Back to game';
 if(mode==='play'&&orbitPlayer())$('#guide').textContent='Drag to orbit · Right drag or WASD to pan · Wheel to zoom · T to reset · F5 to stop';
 frames++;elapsed+=wall;
 if(elapsed>.45){$('#stats').textContent=Math.round(frames/elapsed)+' FPS   '+(elapsed*1000/frames).toFixed(1)+' ms\n'+Math.round(count/1000)+'k tris   ~'+(5+staticDraws+shadowDraws+skinDraws.length+panelDraws+fxDraws+(window.ivyBloom?.draws||0))+' draws';elapsed=frames=0}
 updateMotionReadout();editorFrame();
 if(startupProfile.first){startupProfile.stage('First frame · UI');startupProfile.finish()}
 frameProfiler.finish(count,4+Number(!isEditor()||!viewStyle)+Number(isEditor()&&navOverlay&&viewStyle<4)+staticDraws+shadowDraws+skinDraws.length+panelDraws+fxDraws+probeDraws+(window.ivyBloom?.draws||0));
 requestAnimationFrame(frame)
}
window.addEventListener('load',()=>requestAnimationFrame(now=>{
 finishScenePrograms();
 frame(now)
}),{once:true});
