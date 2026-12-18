'use strict';
// One schema for placement, map loading, project migration and prefab instances.
const characterSchema={
 gridUnit:{team:['Team','A','B'],profile:['AI profile','Player','Hold','Advance'],moves:['Movement points',4,0,64],actions:['Action points',1,0,16],damage:['Attack damage',3,0,1000],speed:['Tiles per second',4,.25,20],climb:['Max height steps',2,0,12]},
 combat:{enabled:['Enabled',true],start:['Attack distance (m)',1.8,.1,50],interval:['Minimum interval (s)',1.5,.1,60],face:['Face target',true],stop:['Stop during attack',true],sight:['Require line of sight',true]},
 attributes:{stamina:['Max stamina',100,1,10000],recovery:['Stamina / second',10,0,1000],healing:['Health / second',0,0,1000],damage:['Outgoing damage ×',1,0,10],taken:['Incoming damage ×',1,0,10]},
 abilities:{enabled:['Enabled',true],capacity:['Max energy',100,1,10000],regen:['Energy / second',10,0,1000]},
 health:{max:['Max health',100,1,10000]},
 movement:{collision:['Character collision',true],radius:['Body radius (m)',.385,.1,1.5]},
 skeletal:{source:['Mesh','Mannequin','Sprout','Viking','Training thrall'],scale:['Visual scale',1,.25,3]},
 animator:{rate:['Playback speed',1,.1,3],walkSpeed:['Walk speed (m/s)',1.6,.1,12],runSpeed:['Run speed (m/s)',3.5,.2,20],blend:['Blend duration (s)',.18,0,2]},
 agent:{enabled:['Active',true],behavior:['Behavior','Passive','Defensive','Aggressive','Stationary','Follow'],pause:['Pause at points (s)',0,0,60],speed:['Chase speed',3.5,.1,12],patrol:['Patrol speed',1.6,.1,10],stop:['Stop distance',1.35,.6,5],leash:['Home radius',24,1,85],vision:['Detection radius',12,1,60],fov:['Field of view',130,1,360],memory:['Memory (s)',4,0,30],sight:['Line of sight',true],debug:['Show debug',true]}
};
const attackInputs=['Light input','Heavy input','Reach input'];
function attackAbility(kind,id,player){
 const clip=kind[0].toUpperCase()+kind.slice(1);
 return {id,name:clip+' Attack',trigger:player?clip+' input':'Manual',triggerValue:'',clip,
  target:'Focus',effect:'Damage',amount:player?(kind==='heavy'?48:22):15,
  on:'Impact',range:kind==='reach'?5:kind==='heavy'?2.5:player?1.95:1.8,
  duration:0,cost:0,cooldown:player?0:1.5,grant:'',require:'',block:'',tuning:player}
}
function addImpact(animator,clip){
 const events=animator.events??=[];
 if(!events.some(e=>e.clip===clip&&e.name==='Impact')){
  events.push({clip,name:'Impact',phase:.55});events.sort((a,b)=>a.phase-b.phase)
 }
}
function installPlayerAttacks(c){
 const kit=c.abilities??={enabled:true,capacity:100,regen:10,items:[]};
 kit.items??=[];
 for(const kind of ['light','heavy','reach']){
  const item=attackAbility(kind,'attack-'+kind,true);
  if(kit.items.some(a=>a.trigger===item.trigger))continue;
  while(kit.items.some(a=>a.id===item.id))item.id+='-1';
  kit.items.push(item);addImpact(c.animator,item.clip)
 }
}
function animatedCharacter(o){return !!o?.components?.skeletal&&o.components.skeletal.source!=='Training thrall'}
function installCharacter(o,hasWaypoints=false,fresh=false){
 const c=o.components??={};
 const defaults=key=>Object.fromEntries(Object.entries(characterSchema[key]).map(([k,v])=>[k,v[1]]));
 // An absent mesh in older files means the original Viking.
 c.skeletal??={...defaults('skeletal'),...(fresh?{}:{source:'Viking'})};
 c.animator??=defaults('animator');
 if(o.type==='player'&&o.combatVersion===undefined){
  installPlayerAttacks(c);o.combatVersion=1
 }
 if(o.type!=='target')return;
 if(o.npcVersion===undefined){
  // Old training spawns did not guarantee an agent. Respect later explicit removals.
  c.agent??=defaults('agent');
  o.solid=false;
  if(o.name==='Training thrall')o.name='NPC 1';
  o.npcVersion=1
 }
 if(o.npcVersion!==1)throw Error('Unsupported NPC data');
 c.health??=defaults('health');c.movement??=defaults('movement');
 if(c.agent){
  c.agent.behavior??=characterSchema.agent.behavior[1];
  c.agent.pause??=characterSchema.agent.pause[1]
 }
 o.useAllWaypoints??=hasWaypoints&&!o.routeIds?.length;
 o.routeIds??=[]
}
if(typeof module!=='undefined')module.exports={installCharacter,characterSchema};
