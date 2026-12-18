'use strict';
// Only authored components go into maps and prefabs. Each live instance owns
// its navigation job, health, movement and targeting state.
const npcStates=new Map();
let activeNpcs=[],focusNpc=null,roundRobin=0;
function newNpc(o){
 const pos=[...o.pos];
 if(mode!=='edit'&&profile?.collision)pos[1]=Math.max(pos[1],ground(pos[0],pos[2]));
 return {o,pos,hp:o.components.health.max,hit:0,dead:0,knock:[0,0,0],
  brain:newBrain(o,pos),spawnPose:poseKey(o),routeKey:routeKeyFor(o)}
}
function routeKeyFor(o){return JSON.stringify([o.patrolSpline,o.useAllWaypoints,o.routeIds,o.components.agent?.enabled,o.components.agent?.behavior])}
function syncNpcs(reset=false){
 const keep=new Set();activeNpcs=[];
 for(const o of scene.objects){
  if(o.type!=='target')continue;
  keep.add(o.id);
  let n=npcStates.get(o.id);
  if(reset||!n||n.o!==o||n.spawnPose!==poseKey(o)){
   n?.bar?.remove();resetAnimator(o);n=newNpc(o);npcStates.set(o.id,n)
  }else{
   n.hp=mode==='edit'?o.components.health.max:Math.min(n.hp,o.components.health.max);
   const routeKey=routeKeyFor(o);
   if(n.routeKey!==routeKey){n.brain=newBrain(o,n.pos);n.routeKey=routeKey}
  }
  if(!hiddenObjects.has(o))activeNpcs.push(n);
  else if(n.bar)n.bar.hidden=true
 }
 for(const [id,n] of npcStates)if(!keep.has(id)){n.bar?.remove();npcStates.delete(id)}
 if(!activeNpcs.includes(focusNpc)){locked=false;setNpcFocus(nearestNpc()||activeNpcs[0])}
 else setNpcFocus(focusNpc)
}
// Old project hooks read the current combat focus. Simulation never uses
// these aliases to address an arbitrary NPC.
function setNpcFocus(n){
 focusNpc=n||null;
 enemy=n?.pos||[10000,0,10000];hp=n?.hp||0;dead=n?.dead||0;brain=n?.brain
}
function nearestNpc(cone=PI,includeDown=false){
 let closest=null,best=Infinity;
 for(const n of activeNpcs){
  if(!n.hp&&!includeDown)continue;
  const d=distance(n);
  if(d>=best||Math.abs(delta(facing,aim(n)))>cone)continue;
  closest=n;best=d
 }
 return closest
}
function resetOneNpc(n){
 if(!n)return;
 n.bar?.remove();resetAnimator(n.o);
 Object.assign(n,newNpc(n.o),{bar:null});setNpcFocus(n)
}
// Separate nearby characters without adding moving bodies to the baked grid.
// The bin width covers the largest pair of movement radii.
function separateNpcs(dt){
 const bins=new Map(),size=2*characterSchema.movement.radius[3];
 function shift(n,x,z){
  const p=n.pos,nav=navGrid?.cfg;
  if(nav&&!clearAt(p[0]+x,p[2]+z,p[1],nav.radius,nav.height,nav.step))return;
  if(Math.abs(ground(p[0]+x,p[2]+z)-p[1])>(nav?.step??.35))return;
  travel(p,x,z)
 }
 for(const n of activeNpcs){
  if(n.o.components.gridUnit||!n.hp||activation.blocked(n.o,'collision')||!n.o.components.movement.collision)continue;
  const p=n.pos,col=Math.floor(p[0]/size),row=Math.floor(p[2]/size);
  for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
   const others=bins.get((row+i)*65536+col+j);if(!others)continue;
   for(const m of others){
    if(Math.abs(p[1]-m.pos[1])>1.6)continue;
    const dx=p[0]-m.pos[0],dz=p[2]-m.pos[2],d=hypot(dx,dz);
    const overlap=n.o.components.movement.radius+m.o.components.movement.radius-d;
    if(overlap<=0)continue;
    const fixed=a=>activation.blocked(a.o,'ai')||!a.o.components.agent?.enabled||['Stationary','Waiting'].includes(a.brain.state);
    const amount=Math.min(dt*3,overlap*(fixed(n)||fixed(m)?1:.5));
    const x=d?dx/d*amount:amount,z=d?dz/d*amount:0;
    if(!fixed(n))shift(n,x,z);
    if(!fixed(m))shift(m,-x,-z)
   }
  }
  const key=row*65536+col;
  if(!bins.has(key))bins.set(key,[]);
  bins.get(key).push(n)
 }
}
function tryNpcAttack(n){
 const {o,brain:b}=n,combat=o.components.combat,player=spawn('player');
 const state=animatorState(o);
 if(!player||!healthOf(player)||!n.hp||state.cast||time<(state.nextAttack||0))return;
 const item=o.components.abilities.items.find(a=>a.id===combat.ability);
 if(!item||abilityState(o).cooldowns.has(item.id))return;
 const toward=aim(n);
 if(combat.face)b.heading=toward;
 if(Math.abs(delta(b.heading,toward))>1)return;
 state.nextAttack=time+.12;
 if(activateAbility(o,item,{combat}))state.nextAttack=time+combat.interval
}
function stepNpcs(dt){
 const count=activeNpcs.length;
 if(!count)return;
 for(let i=0;i<count;i++){
  const n=activeNpcs[(i+roundRobin)%count],pos=n.pos;
  if(n.o.components.gridUnit){
   n.fromX=pos[0];n.fromZ=pos[2];gridPlay.step(n,dt);continue
  }
  n.hit=Math.max(0,n.hit-dt*5);
  if(!n.hp)n.dead=Math.min(1,n.dead+dt*3);
  if(Math.abs(n.knock[0])+Math.abs(n.knock[2])>.001){
   travel(pos,n.knock[0]*dt,n.knock[2]*dt);n.knock=mul(n.knock,exp(-5*dt))
  }
  pos[1]=floorAt(pos[0],pos[2],pos[1]);
  n.fromX=pos[0];n.fromZ=pos[2];
  if(activation.blocked(n.o,'ai'))continue;
  advanceAgent(dt,n);
  if(n.hp){tickAbilities(n.o,dt);if(n.engaged)tryNpcAttack(n)}
 }
 if(count>1)separateNpcs(dt);
 for(const n of activeNpcs)advanceAnimator(n.o,hypot(n.pos[0]-n.fromX,n.pos[2]-n.fromZ),dt,1,n.fromX,n.fromZ);
 if(!locked&&!attack&&(!focusNpc||focusNpc.hp))setNpcFocus(nearestNpc()||focusNpc);
 else setNpcFocus(focusNpc)
}
function drawNpcBars(){
 gridPlay.displayLabels();
 for(const n of activeNpcs){
  const visible=!activation.blocked(n.o,'render')&&!n.o.components.gridUnit&&mode==='play'&&!portrait&&distance(n)<12;
  if(!visible){if(n.bar)n.bar.hidden=true;continue}
  const [x,y,z]=project(add(n.pos,[0,n.hp?2.22*visualScale(n.o):.7,0]));
  if(!n.bar){
   n.bar=target.cloneNode(true);n.bar.removeAttribute('id');n.bar.className='npcBar';
   target.after(n.bar)
  }
  const bar=n.bar;
  bar.hidden=z<=0||x<0||x>canvas.clientWidth||y<0||y>canvas.clientHeight;
  if(bar.hidden)continue;
  bar.style.left=x+'px';bar.style.top=y+'px';
  bar.querySelector('i').style.width=100*n.hp/n.o.components.health.max+'%';
  const label=(locked&&focusNpc===n?'◇ ':'')+n.o.name+' · '+(n.hp?(animatorState(n.o).cast?.combat?'Attack':n.brain.state)+' '+Math.ceil(n.hp):'Down');
  const caption=bar.querySelector('small');if(caption.textContent!==label)caption.textContent=label
 }
}
