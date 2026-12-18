'use strict';
// Data lives on the scene actor. Transient clocks, effects and cooldowns never enter map history.
const motionTests=['Speed above','Speed below','Airborne','Grounded','AI state','Has tag','Missing tag','Finished'];
const abilityTriggers=['Manual','Light input','Heavy input','Reach input','Key 1','Key 2','Key 3','Key 4','Notify','AI state'];
const abilityEffects=['Speed multiplier','Restore health','Restore energy','Grant tag','Restore stamina','Damage','Damage dealt multiplier','Damage taken multiplier'];
const brainStates=['Idle','Stationary','Patrol','Waiting','Chase','Follow','Investigate','Search','Return'];
function validateMotion(o){
 const cfg=o.components.animator,kit=o.components.abilities;
 const num=(v,lo,hi)=>Number.isFinite(v)&&v>=lo&&v<=hi;
 const name=v=>typeof v==='string'&&v.length<=256;
 function list(rows,valid){
  if(rows!==undefined&&(!Array.isArray(rows)||rows.some(v=>!v||!valid(v))))throw Error('Invalid animation or ability settings')
 }
 const mask=v=>v===undefined||['Full','Upper','Lower'].includes(v);
 if(cfg.maskJoint!==undefined&&!name(cfg.maskJoint))throw Error('Invalid mask joint');
 if(!mask(cfg.actionMask)||cfg.maskRoot!=null&&(!Number.isInteger(cfg.maskRoot)||!num(cfg.maskRoot,0,1023)))throw Error('Invalid animation mask');
 const combat=o.components.combat;
 if(combat&&(o.type!=='target'||!name(combat.ability)))throw Error('Invalid combat assignment');
 list(cfg.layout,p=>name(p.id)&&num(p.x,0,3000)&&num(p.y,0,6000));
 list(cfg.custom,c=>name(c.name)&&name(c.source)&&num(c.duration,.05,600)&&Array.isArray(c.keys)&&c.keys.every(k=>k&&(k.joint===undefined||name(k.joint))&&Number.isInteger(k.bone)&&num(k.bone,0,1023)&&num(k.phase,0,1)&&Array.isArray(k.q)&&k.q.length===4&&k.q.every(x=>num(x,-1,1))));
 list(cfg.events,v=>name(v.clip)&&name(v.name)&&num(v.phase,0,1));
 list(cfg.states,v=>mask(v.mask)&&name(v.id)&&name(v.name)&&name(v.clip)&&typeof v.loop==='boolean');
 const validState=id=>id==='base'||cfg.states?.some(s=>s.id===id);
 list(cfg.transitions,v=>validState(v.from)&&validState(v.to)&&motionTests.includes(v.test)&&name(v.value)&&num(v.fade,0,5));
 const effect=v=>abilityEffects.includes(v.effect)&&['Self','Focus'].includes(v.target)&&name(v.grant)&&num(v.duration,0,10000)&&num(v.amount,0,10000)&&(v.on===undefined||name(v.on))&&(v.range===undefined||num(v.range,0,10000));
 for(const a of Array.isArray(kit?.items)?kit.items:[]){
  list(a?.steps,effect);
  const l=a?.link;
  if(l!==undefined&&(!l||!name(l.id)||!name(l.name)||!l.base||!name(l.base.trigger)||!Array.isArray(l.custom)||!Array.isArray(l.events)))throw Error('Invalid linked ability')
 }
 list(kit?.items,v=>(v.tuning===undefined||typeof v.tuning==='boolean')&&effect(v)&&(v.resource===undefined||['Stamina','Energy'].includes(v.resource))&&mask(v.mask)&&name(v.name)&&name(v.id)&&name(v.clip)&&name(v.triggerValue)&&name(v.grant)&&name(v.require)&&name(v.block)&&
  abilityTriggers.includes(v.trigger)&&abilityEffects.includes(v.effect)&&['Self','Focus'].includes(v.target)&&
  [v.cost,v.cooldown,v.duration,v.amount].every(n=>num(n,0,10000)))
}
function runtimeClip(o,name){return name?actorRig(o).clips.find(c=>c.name===name):null}
function crossNotifies(o,clip,from,to,preview=false,cast=null){
 const events=o.components.animator.events;
 if(!clip||!events?.length||to<from)return;
 for(let loop=Math.max(0,Math.floor(from));loop<=Math.floor(to);loop++){
  for(const event of events){
   const at=event.phase+loop;
   if(event.clip!==clip.name||at<=from||at>to)continue;
   if(preview){actorPreview.lastEvent='Notify · '+event.name;continue}
   const state=animatorState(o);
   state.lastEvent=event.name;
   const detail={actorId:o.id,clip:clip.name,name:event.name,phase:event.phase};
   window.dispatchEvent(new CustomEvent('ivy:notify',{detail}));
   if(window.ivyParticles?.listens(event.name)&&!hiddenObjects.has(o)&&!activation.blocked(o,'particles')&&
      (o.type==='player'||npcStates.has(o.id))){
    const yaw=o.type==='player'?facing:npcHeading(npcStates.get(o.id));
    ivyParticles.emitAt(event.name,liveActor(o),yaw*180/PI)
   }
   if(cast&&state.cast===cast)applySequence(o,cast,event.name);
   game.notify?.(detail);triggerAbilities(o,'Notify',event.name)
  }
 }
}
function locomotionLayers(o,speed,idlePhase,cycle){
 const cfg=o.components.animator;
 const idle=motionClip(o,'idle'),walk=motionClip(o,'walk')||idle,run=motionClip(o,'run')||walk;
 const weight=clamp(speed/cfg.walkSpeed,0,1),fast=clamp((speed-cfg.walkSpeed)/(cfg.runSpeed-cfg.walkSpeed),0,1);
 return [[idle,idlePhase,1],[walk,cycle,weight],[run,cycle,fast]]
}
function stateMatches(o,state,rule){
 const value=rule.value;
 switch(rule.test){
  case 'Speed above':return state.speed>+value;
  case 'Speed below':return state.speed<+value;
  case 'Airborne':return o.type==='player'&&!grounded;
  case 'Grounded':return o.type!=='player'||grounded;
  case 'AI state':return npcStates.get(o.id)?.brain.state===value;
  case 'Has tag':return hasGameplayTag(o,value);
  case 'Missing tag':return !hasGameplayTag(o,value);
  case 'Finished':return state.phase>=1
 }
}
function tickMotion(o,state,dt,rate,previousCycle,cycles){
 const cfg=o.components.animator;
 state.node??='base';state.phase??=0;
 const transition=cfg.transitions?.find(r=>r.from===state.node&&r.to!==state.node&&stateMatches(o,state,r));
 if(transition){
  state.outgoing=state.node;state.oldPhase=state.phase;
  state.node=transition.to;state.phase=0;state.fade=transition.fade;state.mix=0;state.eventSource=null
 }
 state.mix=state.fade?Math.min(1,state.mix+dt/state.fade):1;
 const node=cfg.states?.find(s=>s.id===state.node),clip=runtimeClip(o,node?.clip);
 if(!clip)state.node='base';
 const idle=motionClip(o,'idle'),idleDuration=idle?.duration||1;
 const loop=state.clock/idleDuration;
 let source,from,to;
 if(clip){
  source=clip;from=state.phase;to=from+dt*rate/(clip.duration||1);
  if(!node.loop)to=Math.min(1,to);
  state.phase=node.loop?to%1:to
 }else{
  const key=state.blendSpeed<cfg.walkSpeed*.5?'idle':state.blendSpeed<(cfg.walkSpeed+cfg.runSpeed)/2?'walk':'run';
  source=motionClip(o,key)||(key==='run'?motionClip(o,'walk'):idle);
  if(key==='idle'){from=(state.clock-dt*rate)/idleDuration;to=loop}
  else{from=previousCycle;to=previousCycle+cycles}
 }
 if(o.type==='player'&&!grounded&&!attack){
  const jump=motionClip(o,'jump'),jumpPhase=clamp(.5-vy/(p.jump*2),0,1);
  crossNotifies(o,jump,state.jumpPhase??-.000001,jumpPhase);
  state.jumpPhase=jumpPhase;return
 }
 if(state.jumpPhase!==undefined){
  if(!attack)crossNotifies(o,motionClip(o,'jump'),state.jumpPhase,1);
  delete state.jumpPhase
 }
 if(state.cast&&state.cast.mask!=='Upper'||o.type==='player'&&(!grounded||attack&&attack.mask!=='Upper'))return;
 if(clip&&node.mask==='Upper'&&state.blendSpeed>=cfg.walkSpeed*.5){
  const gait=motionClip(o,state.blendSpeed<(cfg.walkSpeed+cfg.runSpeed)/2?'walk':'run');
  if(gait!==clip)crossNotifies(o,gait,previousCycle,previousCycle+cycles)
 }
 crossNotifies(o,source,state.eventSource!==source&&from===0?-.000001:from,to);
 state.eventSource=source
}
function motionLayers(o,state){
 const idle=motionClip(o,'idle'),base=locomotionLayers(o,state.blendSpeed||0,state.clock/(idle?.duration||1)%1,state.cycle);
 const cfg=o.components.animator;
 const get=id=>cfg.states?.find(s=>s.id===id);
 const current=get(state.node),old=state.mix<1&&get(state.outgoing),t=easeLayer(state.mix??1);
 if(old)base.push([runtimeClip(o,old.clip),state.oldPhase,current&&(current.mask||'Full')===(old.mask||'Full')?1:1-t,layerMask(o,old.mask)]);
 if(current)base.push([runtimeClip(o,current.clip),state.phase,t,layerMask(o,current.mask)]);
 return base
}
function abilityState(o){
 const state=animatorState(o);
 return state.kit??={health:maxHealth(o),stamina:maxStamina(o),energy:o.components.abilities?.capacity??0,cooldowns:new Map(),effects:[],tags:new Set()}
}
function hasGameplayTag(o,tag){
 const kit=animatorState(o).kit;
 return !!tag&&!!kit&&(kit.tags.has(tag)||kit.effects.some(e=>e.tag===tag))
}
function abilitySpeed(o){
 const kit=o&&animatorState(o).kit;
 if(!kit)return 1;
 return clamp(kit.effects.reduce((speed,e)=>speed*e.speed,1),0,8)
}
function triggerAbilities(o,trigger,value=''){
 if(!o)return;
 for(const item of o.components.abilities?.items||[]){
  if(item.trigger===trigger&&(!['Notify','AI state'].includes(trigger)||item.triggerValue===value))activateAbility(o,item)
 }
}
function tickAbilities(o,dt){
 if(!o)return;
 const state=animatorState(o),config=o.components.abilities;
 if(state.reaction)state.reaction=Math.max(0,state.reaction-dt);
 if(!healthOf(o))return;
 if(!config&&!o.components.attributes&&!state.kit&&!state.cast)return;
 const kit=abilityState(o);
 const attr=o.components.attributes;
 kit.stamina=Math.min(maxStamina(o),kit.stamina+dt*(attr?.recovery??10));
 if(attr?.healing&&healthOf(o)>0)setHealth(o,healthOf(o)+dt*attr.healing);
 if(config)kit.energy=Math.min(config.capacity,kit.energy+dt*config.regen);
 for(const [key,t] of kit.cooldowns)if(t<=dt)kit.cooldowns.delete(key);else kit.cooldowns.set(key,t-dt);
 if(kit.effects.length)kit.effects=kit.effects.filter(e=>(e.remaining-=dt)>0);
 const ai=npcStates.get(o.id)?.brain.state;
 if(ai!==kit.ai){kit.ai=ai;if(ai)triggerAbilities(o,'AI state',ai)}
 const cast=state.cast;
 if(cast){
  const from=cast.phase;
  cast.age+=dt*o.components.animator.rate;
  const phase=cast.wind
   ? (cast.age<cast.wind ? .55*cast.age/cast.wind : .55+.45*(cast.age-cast.wind)/cast.recovery)
   : cast.age/(cast.clip.duration||1);
  cast.phase=Math.min(1,phase);
  crossNotifies(o,cast.clip,from||-.000001,cast.phase,false,cast);
  if(cast===state.cast&&cast.phase>=1){state.cast=null;if(attack===cast)attack=null}
 }
}


function maxHealth(o){return o.components.health?.max??100}
function maxStamina(o){return o.components.attributes?.stamina??100}
function healthOf(o){
 return o.type==='target'?npcStates.get(o.id)?.hp??0:animatorState(o).kit?.health??maxHealth(o)
}
function setHealth(o,value){
 const amount=clamp(value,0,maxHealth(o));
 if(o.type==='target'){
  const npc=npcStates.get(o.id);if(!npc)return;
  npc.hp=amount;
  if(npc===focusNpc)setNpcFocus(npc)
 }else{
  abilityState(o).health=amount;
  if(!amount){attack=null;locked=false;velocity=[0,0,0];message('Down · T to reset')}
 }
 if(!amount){const state=animatorState(o);state.reaction=0;state.cast=null;state.death=0;state.speed=0;if(state.kit)state.kit.effects=[]}
}
function damageFactor(o,field){
 let factor=o.components.attributes?.[field]??1;
 for(const e of animatorState(o).kit?.effects||[])factor*=e[field]??1;
 return clamp(factor,0,20)
}
function dealDamage(o,target,amount){
 const value=Math.round(amount*damageFactor(o,'damage')*damageFactor(target,'taken')*100)/100;
 setHealth(target,healthOf(target)-value);
 return value
}
function effectTarget(o,cast,step){
 const target=step.target==='Self'?o:cast.focus;
 if(!target||hiddenObjects.has(target)||!healthOf(target))return null;
 if(step.effect==='Restore energy'&&!target.components.abilities)return null;
 if(target!==o&&step.range>0){
  const pos=a=>a.type==='player'?hero:npcStates.get(a.id)?.pos;
  const a=pos(o),b=pos(target);
  if(!a||!b||hypot(...sub(a,b))>step.range)return null
 }
 if(target!==o&&cast.combat){
  const npc=npcStates.get(o.type==='player'?target.id:o.id);
  if(!npc||!activeNpcs.includes(npc)||Math.abs(hero[1]-npc.pos[1])>1.25)return null;
  const yawError=o.type==='player'?delta(facing,aim(npc)):delta(npc.brain.heading,aim(npc));
  if(Math.abs(yawError)>1||cast.sight&&!sees(npc.pos,hero))return null
 }
 return target
}
function applySequence(o,cast,marker){
 for(const [index,step] of cast.steps.entries()){
  if((step.on||'')!==marker||cast.done.has(index))continue;
  cast.done.add(index);
  const target=effectTarget(o,cast,step);
  if(!target){if(cast.kind&&index===0)message('Miss');continue}
  const kit=abilityState(target),amount=step.amount;
  switch(step.effect){
   case 'Damage':{
    const npc=npcStates.get(target.id);
    if(npc&&o!==target){alertDefender(npc);npc.hit=1}
    const heavy=cast.kind==='heavy';
    const dmg=dealDamage(o,target,index===0&&cast.kind&&step.tuning?(heavy?p.heavy:p.light):amount);
    if(dmg>0&&healthOf(target))animatorState(target).reaction=.28;
    if(target.type==='player'){
     flash=p.impact;kick=p.shake;
     if(healthOf(target))message('Hit  -'+dmg+' HP')
    }else if(o.type==='player'&&npc){
     setNpcFocus(npc);
     if(cast.combat){
      flash=p.impact;freeze=p.stop;kick=p.shake*(heavy?1.6:1);
      npc.knock=mul(front(aim(npc)),p.push*(heavy?1.55:1))
     }
     message(npc.hp?'-'+dmg:'Down   ·   R to reset');if(!npc.hp)locked=false
    }
    break
   }
   case 'Restore health':setHealth(target,healthOf(target)+amount);break;
   case 'Restore stamina':kit.stamina=Math.min(maxStamina(target),kit.stamina+amount);break;
   case 'Restore energy':kit.energy=Math.min(target.components.abilities.capacity,kit.energy+amount);break
  }
  if(step.duration>0){
   const key=o.id+'/'+cast.item.id+'/'+index;
   kit.effects=kit.effects.filter(e=>e.key!==key);
   kit.effects.push({key,remaining:step.duration,tag:step.grant,
    speed:step.effect==='Speed multiplier'?amount:1,
    damage:step.effect==='Damage dealt multiplier'?amount:1,
    taken:step.effect==='Damage taken multiplier'?amount:1})
  }
  window.dispatchEvent(new CustomEvent('ivy:effect',{detail:{actorId:o.id,targetId:target.id,name:cast.item.name,marker,index}}))
 }
}
function activateAbility(o,item,{kind=null,combat=null}={}){
 const config=o.components.abilities;
 if(mode==='edit'||!config?.enabled||hiddenObjects.has(o)||!healthOf(o))return false;
 const state=animatorState(o),kit=abilityState(o),resource=item.resource==='Stamina'?'stamina':'energy';
 if(kit[resource]<item.cost||kit.cooldowns.get(item.id)>0||item.require&&!hasGameplayTag(o,item.require)||hasGameplayTag(o,item.block))return false;
 const clip=runtimeClip(o,item.clip);
 if(item.clip&&(!clip||state.cast||!animatedCharacter(o)))return false;
 const cast={item,clip,phase:0,age:0,kind,combat:!!(kind||combat),sight:combat?.sight??!!kind,
  wind:kind&&item.tuning?(kind==='heavy'?p.charge:kind==='light'?p.wind:.34):0,
  recovery:p.recovery+(kind==='reach'?.28:0),mask:item.mask||(kind?o.components.animator.actionMask:'Full'),steps:[item,...item.steps||[]],done:new Set(),
  focus:o.type==='player'?focusNpc?.o:spawn('player')};
 const recipient=effectTarget(o,cast,item);
 const swing=kind&&item.on&&item.target==='Focus';
 if(!swing&&!recipient)return false;
 if(recipient&&item.effect==='Restore health'&&!item.on&&healthOf(recipient)>=maxHealth(recipient)&&!item.steps?.length)return false;
 if(cast.steps.some(s=>s.on&&(!clip||!o.components.animator.events?.some(e=>e.clip===clip.name&&e.name===s.on))))return false;
 kit[resource]-=item.cost;kit.cooldowns.set(item.id,item.cooldown);
 if(clip){
  state.cast=cast;
  if(kind)attack=cast
 }
 kit.last=item.name;
 applySequence(o,cast,'');
 window.dispatchEvent(new CustomEvent('ivy:ability',{detail:{actorId:o.id,targetId:(recipient||cast.focus)?.id??null,name:item.name}}));
 return true
}
