'use strict';
// Starter content uses the same versioned records as user-authored project assets.
function rallyAsset(cast,player){
 const name=('Rally · '+cast.name).slice(0,256);
 const custom=cast.data?{...cast.data,name}:{name,source:cast.name,duration:clamp(cast.duration||1,.05,600),keys:[]};
 return {version:1,custom:[custom],events:[{clip:name,name:'RallyPulse',phase:.45}],item:{
  id:'rally',target:'Self',require:'',name:'Rally',trigger:player?'Key 2':'AI state',triggerValue:player?'':'Chase',
  clip:name,mask:'Upper',cost:25,resource:'Stamina',cooldown:8,on:'RallyPulse',
  effect:'Speed multiplier',amount:1.25,duration:4,grant:'Buff.Rally',block:'Buff.Rally',
  steps:[{target:'Self',on:'RallyPulse',effect:'Damage taken multiplier',amount:.5,duration:4,grant:'Buff.Guard'}]
 }}
}
function secondWindAsset(walk,run){
 return {version:1,custom:[],events:[...new Set([walk,run].filter(Boolean))].map(c=>({clip:c.name,name:'RecoveryStep',phase:.25})),
  item:{id:'second-wind',target:'Self',require:'',block:'',clip:'',cost:0,name:'Second Wind',trigger:'Notify',triggerValue:'RecoveryStep',cooldown:2,
   effect:'Restore stamina',amount:12,duration:.5,grant:'Recovery.Step'}}
}
function installStarterPrefabs(){
 // Bundle the authored starter assemblies once. Local library edits must
 // never mutate the factory map or its saved inheritance baselines.
 for(const root of frostvale.objects){
  if(!root.prefabLink)continue;
  registerTemplate({name:root.prefab,assetId:root.prefabLink.id,version:3,
   type:root.type,members:copy(root.prefabLink.base)})
 }
 const mannequin=entity('target');
 mannequin.id='mannequin-root';mannequin.name='NPC_Mannequin';
 installCharacter(mannequin,false,true);
 registerTemplate({name:mannequin.name,assetId:'starter-mannequin-v1',version:3,type:'target',members:[mannequin]});
 const abilities=new Map();
 function add(name,data){
  data.name=name;data.assetId='starter-'+name;
  readAbilityAsset(data);abilities.set(data.item.id,data)
 }
 for(const kind of ['light','heavy']){
  const item=attackAbility(kind,kind,false);
  if(kind==='heavy')Object.assign(item,{range:2.4,amount:30,cooldown:2.2});
  add('GA_'+item.clip+'Attack',{version:1,item,custom:[],events:[{clip:item.clip,name:'Impact',phase:.55}]})
 }
 add('GA_Rally',rallyAsset({name:'Signal',duration:.95},false));
 add('GA_SecondWind',secondWindAsset({name:'Walk'},{name:'Run'}));
 for(const [name,hp,behavior,slots] of [
  ['NPC_VikingWarrior',120,'Aggressive',['light','rally']],
  ['NPC_VikingGuard',150,'Defensive',['light','second-wind']],
  ['NPC_VikingBerserker',200,'Aggressive',['heavy','light','rally','second-wind']]
 ]){
  const root=entity('target');root.name=name;root.id='starter-root';
  installCharacter(root);
  const c=root.components;
  c.health.max=hp;c.agent.behavior=behavior;
  c.attributes=component('attributes');c.abilities=component('abilities',{items:[]});
  c.combat=component('combat',{ability:slots[0],start:slots[0]==='heavy'?2.2:1.8});
  c.animator.events=[];c.animator.custom=[];
  for(const slot of slots){
   const source=abilities.get(slot);
   c.abilities.items.push({...copy(source.item),link:abilityLink(source)});
   c.animator.events.push(...copy(source.events));c.animator.custom.push(...copy(source.custom))
  }
  c.animator.events.sort((a,b)=>a.phase-b.phase);
  registerTemplate({name,assetId:'starter-'+name,version:3,type:'target',members:[root]})
 }
}
