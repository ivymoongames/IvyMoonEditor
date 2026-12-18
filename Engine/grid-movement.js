'use strict';
// Unit costs are uniform for now. Keep neighbor rules separate from search.
function gridNeighbors(g,i,climb,occupied){
 const out=[],x=i%g.size;
 for(const j of [i-g.size,x?i-1:-1,x+1<g.size?i+1:-1,i+g.size]){
  const next=g.cells[j];
  if(next?.walkable&&!occupied.has(j)&&Math.abs(next.level-g.cells[i].level)<=climb)out.push(j)
 }
 return out
}
function gridRange(g,origin,budget,climb,occupied){
 const reached=new Map([[origin,{cost:0,previous:-1}]]),queue=[origin];
 for(let k=0;k<queue.length;k++){
  const i=queue[k],cost=reached.get(i).cost+1;
  if(cost>budget)continue;
  for(const j of gridNeighbors(g,i,climb,occupied))if(!reached.has(j)){
   reached.set(j,{cost,previous:i});queue.push(j)
  }
 }
 return reached
}
function gridPath(range,destination){
 const path=[];
 if(range.has(destination))for(let i=destination;range.get(i).previous!==-1;i=range.get(i).previous)path.push(i);
 return path.reverse()
}
// Profiles propose one command. Only the turn controller commits it.
function gridMeleePlan({actor,opponents,canAttack}){
 const target=opponents.find(canAttack);
 return target?{attack:target}:null
}
function gridAdvancePlan(context){
 const hit=gridMeleePlan(context);
 const {actor,grid,opponents,occupied}=context;
 if(hit||!actor.mp||!actor.ap)return hit;
 // Search past this turn's budget so detours around water are allowed.
 const routes=gridRange(grid,actor.cell,Infinity,actor.stats.climb,occupied);
 let best,steps=Infinity;
 for(const foe of opponents){
  const i=foe.cell,w=grid.size;
  for(const cell of [i-w,i%w?i-1:-1,i%w<w-1?i+1:-1,i+w]){
   const cost=routes.get(cell)?.cost;
   if(cost<steps){steps=cost;best=cell}
  }
 }
 if(best===undefined||!steps)return null;
 return {move:gridPath(routes,best)[Math.min(steps,actor.mp)-1]}
}
const gridAIProfiles=new Map([['Hold',gridMeleePlan],['Advance',gridAdvancePlan]]);
function gridAddress(g,pos){return tileGrid.index(g,pos[0],pos[2])}
function gridUnitAt(g,i,team){
 const o=entity('target',tileGrid.center(g,i));
 installCharacter(o,false,true);
 delete o.components.agent;
 o.components.gridUnit=component('gridUnit',{team,profile:team==='A'?'Player':'Hold'});
 o.components.health.max=10;o.components.skeletal.scale=.57;
 o.name='Unit '+team+' '+(i+1);o.rot[1]=team==='A'?145:-35;
 return o
}
function migrateGridUnits(s){
 const g=s.objects.find(o=>o.type==='tilegrid')?.components?.tilegrid;
 if(!g)return;
 tileGrid.validate(g);
 g.cells.forEach((cell,i)=>{
  if(cell.spawn==='A'||cell.spawn==='B'){
   const o=gridUnitAt(g,i,cell.spawn);
   if(s.objects.length>=2000)throw Error('Not enough room to convert spawn markers');
   s.objects.push(o)
  }
  delete cell.spawn
 })
}
function snapGridUnits(){
 const g=worldSettings('tilegrid');if(!g||mode!=='edit')return;
 for(const o of scene.objects)if(o.components.gridUnit){
  const i=gridAddress(g,o.pos);
  if(i>=0)o.pos=tileGrid.center(g,i)
 }
}
function gridConflict(){
 const units=scene.objects.filter(o=>o.components.gridUnit&&!hiddenObjects.has(o));
 if(!units.length)return '';
 const g=worldSettings('tilegrid'),taken=new Map();
 if(!g||!orbitPlayer())return 'Grid units need an enabled Tile Grid and a player with an orbit camera';
 for(const o of units){
  const i=gridAddress(g,o.pos);
  if(!g.cells[i]?.walkable)return o.name+' needs a walkable tile';
  if(taken.has(i))return o.name+' shares a tile with '+taken.get(i);
  taken.set(i,o.name)
 }
 return ''
}
const gridPlay=(()=>{
 let grid,units=[],selectedUnit,range,path,destination,moving;
 const hud=document.createElement('div');
 hud.id='gridHud';hud.hidden=true;document.body.append(hud);
 const info=document.createElement('div'),confirm=document.createElement('button'),restart=document.createElement('button');
 hud.append(info,confirm,restart);restart.textContent='Reset moves';
 const byNpc=new Map();
 let battle=false,order=[],turn=0,round=1,outcome='',actionMode='Move',strike=null,guard=0;
 const labels=document.createElement('div'),queue=document.createElement('div');
 labels.id='gridLabels';queue.id='gridQueue';queue.hidden=true;document.body.append(labels,queue);
 function command(name,fn){
  const b=document.createElement('button');b.textContent=name;b.onclick=fn;hud.insertBefore(b,restart);return b
 }
 const walk=command('Move',()=>path.length?move():selectAction('Move'));
 const attackButton=command('Attack',()=>selectAction('Attack'));
 const end=command('End turn',endTurn);
 const active=()=>order[turn];
 const planner=()=>battle&&gridAIProfiles.get(active()?.stats.profile);
 const ai=Symbol('grid controller');
 let think=0;
 const busy=()=>!!(moving||strike||paused||outcome||mode!=='play');
 const living=()=>units.filter(u=>u.npc.hp>0);
 function startTurns(){
  byNpc.clear();for(const u of units)byNpc.set(u.npc,u);
  labels.replaceChildren();queue.replaceChildren();
  order=[];turn=0;round=1;strike=null;guard=0;outcome='';actionMode='Move';
  const a=units.filter(u=>u.stats.team==='A'),b=units.filter(u=>u.stats.team==='B');
  battle=!!(a.length&&b.length&&grid?.battle!==false);
  queue.hidden=!battle;hud.classList.toggle('battle',battle);
  for(const btn of [walk,attackButton,end])btn.hidden=!battle;
  restart.textContent=battle?'Restart':'Reset moves';
  if(!battle)return;
  for(let i=0;i<Math.max(a.length,b.length);i++){
   if(a[i])order.push(a[i]);if(b[i])order.push(b[i])
  }
  for(const u of units){
   const label=document.createElement('div');label.className='gridHealth';
   const bar=document.createElement('i'),number=document.createElement('span');
   label.append(bar,number);labels.append(label);
   Object.assign(u,{label,bar,number})
  }
  beginTurn()
 }
 function beginTurn(){
  think=.48;
  const u=active();u.mp=u.stats.moves;u.ap=u.stats.actions;
  actionMode='Move';choose(u)
 }
 function endTurn(source){
  if(planner()&&source!==ai)return false;
  if(!battle||busy()||guard>0)return false;
  guard=.26;
  do{
   if(++turn>=order.length){turn=0;round++}
  }while(!active().npc.hp);
  beginTurn();return true
 }
 function checkWinner(){
  const teams=new Set(living().map(u=>u.stats.team));
  if(teams.size>1)return;
  outcome=teams.has('A')?'Blue victory · Red defeated':'Red victory · Blue defeated';
  path=[];range.clear();update()
 }
 function changeTeam(id,team){
  if(!battle||busy()||!['A','B'].includes(team))return false;
  const u=living().find(u=>u.npc.o.id===id);if(!u)return false;
  u.stats.team=team;choose(active());checkWinner();return true
 }
 function adjacent(a,b){
  const w=grid.size;
  return Math.abs(a.cell%w-b.cell%w)+Math.abs(Math.floor(a.cell/w)-Math.floor(b.cell/w))===1
 }
 function validTarget(u){
  const a=active();
  return !!(battle&&a&&a.ap>=1&&a.npc.hp&&u?.npc.hp&&a.stats.team!==u.stats.team&&adjacent(a,u))
 }
 function selectAction(name){
  if(!battle||busy()||planner())return;
  actionMode=name;choose(active())
 }
 function attackUnit(v,source){
  if(planner()&&source!==ai)return false;
  if(busy()||!validTarget(v)||!units.includes(v))return false;
  const u=active(),p=u.npc.pos,q=v.npc.pos;
  u.ap--;u.npc.brain.heading=atan2(q[0]-p[0],q[2]-p[2]);
  const actor=u.npc.o,clip=animatedCharacter(actor)&&motionClip(actor,'light');
  const impact=actor.components.animator.events?.find(e=>e.clip===clip?.name&&e.name==='Impact')?.phase??.55;
  strike={u,v,clip,impact,elapsed:0,duration:clip?.duration||.55,hit:false};
  if(clip)animatorState(actor).cast={clip,phase:0,mask:'Full'};
  range.clear();path=[];update();return true
 }
 function planTurn(dt){
  const plan=planner();
  if(!plan||busy()||guard>0)return;
  think-=dt;if(think>0)return;
  think=.36;
  const actor=active(),alive=living();
  const next=plan({actor,grid,opponents:alive.filter(v=>v.stats.team!==actor.stats.team),
   occupied:new Set(alive.map(v=>v.cell)),canAttack:validTarget});
  if(next?.attack&&attackUnit(next.attack,ai))return;
  if(next?.move!==actor.cell&&range.has(next?.move)){
   preview(next.move,ai);move(ai);return
  }
  endTurn(ai)
 }
 function combatStep(n,dt){
  n.hit=Math.max(0,n.hit-dt*5);
  const state=animatorState(n.o);
  if(state.reaction>0)state.reaction=Math.max(0,state.reaction-dt);
  if(n!==active().npc)return;
  guard=Math.max(0,guard-dt);
  const k=strike;if(!k)return planTurn(dt);
  k.elapsed+=dt;
  const phase=Math.min(1,k.elapsed/k.duration);
  if(k.clip&&state.cast)state.cast.phase=phase;
  if(!k.hit&&phase>=k.impact){
   k.hit=true;
   const v=k.v,old=v.npc.hp;
   setHealth(v.npc.o,old-k.u.stats.damage);
   v.npc.hit=.18;
   if(v.npc.hp)animatorState(v.npc.o).reaction=.28;
   v.number.textContent='−'+Number((old-v.npc.hp).toFixed(2));
   v.number.getAnimations().forEach(a=>a.cancel());
   v.number.animate([{opacity:1,transform:'translateY(0)'},{opacity:1,offset:.6},{opacity:0,transform:'translateY(-42px)'}],{duration:950});
   update()
  }
  if(phase===1){
   state.cast=null;strike=null;actionMode='Move';choose(active());checkWinner()
  }
 }
 function displayLabels(){
  if(!battle)return;
  for(const u of units){
   const [x,y,z]=project(add(u.npc.pos,[0,2.15*visualScale(u.npc.o)+.13,0]));
   u.label.hidden=activation.blocked(u.npc.o,'render')||z<=0||!u.npc.hp&&!u.number.getAnimations().length;
   if(!u.label.hidden)u.label.style.transform='translate('+Math.round(x-18)+'px,'+Math.round(y-5)+'px)'
  }
 }
 function battleHud(){
  const u=active(),targets=living().filter(validTarget);
  for(const v of units){
   v.label.dataset.team=v.stats.team;v.bar.hidden=!v.npc.hp;
   v.bar.style.width=100*v.npc.hp/maxHealth(v.npc.o)+'%'
  }
  queue.replaceChildren();
  const caption=document.createElement('strong');caption.textContent='Round '+round;queue.append(caption);
  for(const v of order.slice(turn).concat(order.slice(0,turn)).filter(v=>v.npc.hp).slice(0,6)){
   const tag=document.createElement('span');tag.dataset.team=v.stats.team;tag.title=v.npc.o.name;
   tag.textContent=v.npc.o.name;queue.append(tag)
  }
  hud.dataset.team=u.stats.team;
  info.textContent=outcome||u.npc.o.name+'   ·   '+u.npc.hp+' HP   '+u.mp+' MP   '+u.ap+' AP';
  if(!outcome&&planner())info.textContent+='   ·   AI '+u.stats.profile;
  for(const b of [walk,attackButton,end])b.hidden=!!outcome||!!planner();
  walk.classList.toggle('on',actionMode==='Move');attackButton.classList.toggle('on',actionMode==='Attack');
  end.disabled=restart.disabled=!!(moving||strike);
  attackButton.disabled=end.disabled||!targets.length;walk.disabled=end.disabled||!u.mp;
  attackButton.title=targets.length?'Choose an adjacent enemy':u.ap?'Move next to an enemy':'No action points left';
  confirm.hidden=true;walk.textContent=path.length&&!moving?'Move '+path.length+' MP':'Move'
 }
 function reset(){
  for(const u of units){
   if(mode==='sim'){u.npc.hp=maxHealth(u.npc.o);u.npc.hit=0;resetAnimator(u.npc.o)}
  }
  grid=worldSettings('tilegrid');units=[];selectedUnit=moving=null;range=new Map();path=[];destination=-1;
  if(mode==='play'&&grid&&orbitPlayer())for(const npc of activeNpcs){
   const stats=npc.o.components.gridUnit;if(!stats)continue;
   const cell=gridAddress(grid,npc.o.pos);
   if(!grid.cells[cell])continue;
   npc.pos.splice(0,3,...tileGrid.center(grid,cell));npc.brain.heading=npc.o.rot[1]*PI/180;
   resetAnimator(npc.o);npc.hp=maxHealth(npc.o);npc.hit=npc.dead=0;
   units.push({npc,stats:{...stats},cell,mp:stats.moves,ap:stats.actions})
  }
  hud.hidden=!units.length;startTurns();update()
 }
 function update(){
  if(battle)return battleHud();
  delete hud.dataset.team;
  confirm.hidden=!path.length||!!moving;restart.disabled=!!moving;
  if(!selectedUnit){info.textContent='Select a unit';return}
  const u=selectedUnit;
  info.textContent=u.npc.o.name+'   ·   HP '+u.npc.hp+'   ·   MP '+u.mp+'   ·   AP '+u.ap+(u.stats.profile==='Player'?'':'   ·   '+u.stats.profile);
  confirm.textContent='Move '+path.length+' MP'
 }
 function choose(u){
  if(battle&&(u!==active()||moving||strike||outcome))return;
  selectedUnit=u;destination=-1;path=[];range=new Map();
  if(battle?actionMode==='Move':u?.stats.profile==='Player'){
   range=gridRange(grid,u.cell,u.mp,u.stats.climb,new Set(living().map(v=>v.cell)))
  }
  update()
 }
 function preview(i,source){
  if(planner()&&source!==ai)return;
  if(busy()||!selectedUnit||destination===i||(!range.has(i)&&!path.length))return;
  destination=i;path=gridPath(range,i);update()
 }
 function point(e){
  const r=canvas.getBoundingClientRect(),pt=[e.clientX-r.left,e.clientY-r.top];
  const hit=hitObject(pt),unit=units.find(u=>u.npc.hp&&u.npc.o===hit);
  return unit?unit.cell:pickTile(grid,pt)
 }
 function hover(e){
  if(planner())return;
  if(!units.length||!selectedUnit||moving||actionMode==='Attack'||e.pointerType==='touch'||e.buttons)return;
  preview(point(e))
 }
 function tap(e){
  if(planner())return;
  if(!units.length||busy())return;
  const i=point(e),unit=units.find(u=>u.npc.hp&&u.cell===i);
  if(battle){
   if(unit===active()){selectAction('Move');return}
   if(validTarget(unit)){attackUnit(unit);return}
   if(actionMode==='Attack'||unit||!range.has(i))return
  }
  if(unit){choose(unit);return}
  if(!range.has(i)){choose(null);return}
  if(e.pointerType==='touch'&&destination!==i){preview(i);return}
  preview(i);move()
 }
 function move(source){
  if(planner()&&source!==ai)return;
  if(!path.length||busy()||path.length>selectedUnit.mp)return;
  const u=selectedUnit;
  u.mp-=path.length;moving={u,route:path.slice(),phase:0};
  range.clear();update()
 }
 confirm.onclick=move;
 restart.onclick=()=>{if(!paused&&!moving&&!strike)reset()};
 function step(n,dt){
  if(battle)combatStep(n,dt);
  if(!moving||moving.u.npc!==n)return;
  const m=moving;
  m.phase+=dt*m.u.stats.speed;
  const a=tileGrid.center(grid,m.u.cell),b=tileGrid.center(grid,m.route[0]);
  const t=m.phase>=1-1e-9?1:Math.max(0,m.phase),height=t*t*(3-2*t);
  n.pos.splice(0,3,...mix(a,b,t));n.pos[1]=a[1]+(b[1]-a[1])*height;
  n.brain.heading=atan2(b[0]-a[0],b[2]-a[2]);
  if(m.phase>=1-1e-9){
   m.phase=Math.max(0,m.phase-1);m.u.cell=m.route.shift();path=m.route;
   if(!path.length){moving=null;choose(m.u)}
  }
 }
 function draw(){
  const g=worldSettings('tilegrid');if(!g)return;
  const s=g.spacing;
  for(const n of activeNpcs){
   const stats=n.o.components.gridUnit;if(!stats||!n.hp||activation.blocked(n.o,'render'))continue;
   const p=n.pos,active=mode==='play'&&selectedUnit?.npc===n;
   const team=battle?byNpc.get(n)?.stats.team:stats.team;
   const color=team==='A'?0x2384ef:0xed4638;
   rod(add(p,[0,.012,0]),add(p,[0,.047,0]),s*.412,s*.398,active?0xffdf68:0x1b2637,24);
   rod(add(p,[0,.048,0]),add(p,[0,.063,0]),s*.366,s*.356,color,24)
  }
  if(mode!=='play'||!selectedUnit||outcome)return;
  if(battle&&!moving&&!strike)for(const v of units)if(validTarget(v)){
   const [x,y,z]=v.npc.pos;
   box([x,y+.009,z],s*.95,.016,s*.95,actionMode==='Attack'?0xff5633:0xffa22c)
  }
  for(const i of range.keys()){
   if(i===selectedUnit.cell)continue;
   const [x,y,z]=tileGrid.center(g,i);
   box([x,y+.014,z],s*.86,.018,s*.86,0x44c3cc)
  }
  let prev=selectedUnit.npc.pos;
  for(const i of path){
   const p=tileGrid.center(g,i);
   rod(add(prev,[0,.09,0]),add(p,[0,.09,0]),s*.047,s*.047,0xffdf60,7);
   rod(add(p,[0,.055,0]),add(p,[0,.105,0]),s*(i===destination?.29:.12),s*(i===destination?.29:.12),0xffe489,14);
   prev=p
  }
 }
 return {reset,draw,step,hover,tap,choose,preview,move,changeTeam,displayLabels,attackUnit,endTurn,get active(){return active()},get outcome(){return outcome},get round(){return round},get units(){return units},get path(){return path},get range(){return range}}
})();
