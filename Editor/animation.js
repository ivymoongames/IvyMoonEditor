'use strict';
// Editor-only data. No view settings or live poses are written to scene files.
let inspectedRig=null,inspectedBone=0,boneHits=[];
const jointTrees=new WeakMap();
function skeletonTree(model){
 if(jointTrees.has(model))return jointTrees.get(model);
 const bones=new Set(model.meshes.flatMap(m=>m.skin?.joints||[]));
 const list=[];
 function visit(index,parent,depth){
  if(bones.has(index)){
   list.push({index,parent,depth,name:model.nodes[index].name||'Joint '+index});
   parent=index;depth++
  }
  for(const child of model.nodes[index].children||[])visit(child,parent,depth)
 }
 model.nodes.forEach((node,i)=>{if(model.parent[i]===undefined)visit(i,null,0)});
 jointTrees.set(model,list);return list
}
function inspectPose(o,model,pose,world,at,scale,flip){
 const bones=skeletonTree(model);
 if(!bones.length)return;
 const points=world.map(m=>at(scale*m[12]*flip,scale*(m[13]-model.min),scale*m[14]*flip));
 inspectedRig={o,model,points,pose,bones};
 if(!guides.xray){
  for(const b of bones){
   const end=points[b.index],color=b.index===inspectedBone?0xffc464:0x4ce8cc;
   if(b.parent!==null&&hypot(...sub(end,points[b.parent]))>.002)rod(points[b.parent],end,.017,.007,color,5);
   box(end,.033,.033,.033,color)
  }
 }
}
function selectBone(i){
 inspectedBone=i;guides.skeleton=true;revision++;
 if(actorPreview?.clip.data)renderTimeline();
 const rows=document.querySelectorAll('[data-joint]');
 rows.forEach(row=>{
  row.classList.toggle('on',+row.dataset.joint===i);
  if(+row.dataset.joint===i)row.scrollIntoView({block:'nearest'})
 })
}
function drawBones(){
 boneHits=[];
 const data=inspectedRig;
 if(!guides.skeleton||!data||data.o!==selected()||hiddenObjects.has(data.o)||!animatedCharacter(data.o))return;
 const pixels=data.points.map(project);
 ctx.save();ctx.font='11px Segoe UI';ctx.lineWidth=3;ctx.lineJoin='round';
 for(const {index,parent,name} of data.bones){
  const pt=pixels[index],chosen=index===inspectedBone;
  if(pt[2]<=.05)continue;
  const color=chosen?'#ffcb74':'#76ffe2';
  if(guides.xray&&parent!==null){
   line(pixels[parent],pt,'#101925',5);line(pixels[parent],pt,color,2)
  }
  if(guides.xray||chosen){
   circle(pt[0],pt[1],chosen?6:4,'#121d25');circle(pt[0],pt[1],chosen?4:2.6,color)
  }
  boneHits.push({pt,index});
  if(guides.boneNames||chosen){
   ctx.strokeStyle='#101823';ctx.lineWidth=3;ctx.fillStyle=color;
   ctx.strokeText(name,pt[0]+7,pt[1]-4);ctx.fillText(name,pt[0]+7,pt[1]-4)
  }
 }
 ctx.restore();
 const label=$('#jointInfo'),b=data.bones.find(v=>v.index===inspectedBone);
 if(label&&b){
  const pose=data.pose[b.index],fmt=a=>a.map(x=>x.toFixed(3)).join('  ');
  label.textContent=b.name+'\nWorld m   '+fmt(data.points[b.index])+'\nLocal   '+fmt(pose.translation)+'\nLocal quaternion XYZW\n'+fmt(pose.rotation)
 }
}
function pickBone(pt){
 if(!guides.skeleton||inspectedRig?.o!==selected())return false;
 let best=9,joint=null;
 for(const b of boneHits){
  const d=hypot(b.pt[0]-pt[0],b.pt[1]-pt[1]);
  if(d<best){joint=b.index;best=d}
 }
 if(joint===null)return false;
 selectBone(joint);return true
}
function skeletonInspector(o,el){
 const model=actorRig(o),bones=skeletonTree(model);
 if(!bones.length)return;
 if(!bones.some(b=>b.index===inspectedBone))inspectedBone=bones[0].index;
 const details=control(el,'details','');details.className='animSection';
 control(details,'summary','Bone hierarchy · '+bones.length);
 details.open=guides.skeleton;
 const tree=control(details,'div','');tree.className='jointTree';
 for(const b of bones){
  const row=action(tree,b.name,()=>selectBone(b.index));
  row.dataset.joint=b.index;row.style.paddingLeft=(7+10*b.depth)+'px';
  row.classList.toggle('on',inspectedBone===b.index)
 }
 control(details,'output','Select a bone to inspect its pose.').id='jointInfo';
 details.ontoggle=()=>{if(details.open&&details.isConnected&&!guides.skeleton){guides.skeleton=true;revision++}}
}

const timelinePanel=control($('#center'),'section','');
timelinePanel.id='animDock';timelinePanel.hidden=true;
const clipOptions=model=>model.clips.map((c,i)=>[String(i),c.name]);
function closeTimeline(){
 actorPreview=null;timelinePanel.hidden=true;timelinePanel.replaceChildren();revision++
}
function openTimeline(o,clip,playing=true){
 actorPreview={actor:o,clip,playing,phase:0,rate:1,loop:true,sampleSpeed:null,lastEvent:''};
 revision++;renderTimeline()
}
function syncTimeline(){
 const t=actorPreview;
 if(!t)return;
 const o=selected();
 if(o?.id===t.actor.id&&o.components.animator&&t.clip.data)t.clip=runtimeClip(o,t.clip.name)||t.clip;
 if(mode!=='edit'||o?.id!==t.actor.id||!animatedCharacter(o)||!actorRig(o).clips.includes(t.clip)){
  closeTimeline();return
 }
 t.actor=o;renderTimeline()
}
function renderTimeline(){
 const t=actorPreview;if(!t)return;
 const {actor:o,clip}=t,model=actorRig(o),cfg=o.components.animator;
 const previewMenu=$('#actorClipMenu');
 if(previewMenu)previewMenu.value=String(model.clips.indexOf(clip));
 const dock=timelinePanel;
 dock.hidden=false;dock.replaceChildren();
 const bar=control(dock,'div','');bar.className='animBar';
 const menu=choice(bar,'',clipOptions(model),String(model.clips.indexOf(clip)),v=>openTimeline(o,model.clips[+v],false),false);
 menu.title='Animation clip';
 const duration=clip.duration||1;
 function seek(phase){t.wrapped=false;t.phase=clamp(phase,0,1);t.playing=false;t.lastEvent='';revision++;updateTimeline()}
 function transport(text,title,fn){
  const b=action(bar,text,fn);b.title=title;b.setAttribute('aria-label',title);return b
 }
 transport('⏮','Go to start',()=>seek(0));
 transport('◀','Back 1/30 s',()=>seek(t.phase-1/(duration*30)));
 transport('▶','Play or pause',()=>{if(t.phase>=1)t.phase=0;t.playing=!t.playing;revision++;updateTimeline()}).id='animToggle';
 transport('▶|','Forward 1/30 s',()=>seek(t.phase+1/(duration*30)));
 const loop=transport('Loop','Toggle looping',()=>{t.loop=!t.loop;loop.classList.toggle('on',t.loop)});loop.classList.toggle('on',t.loop);
 choice(bar,'',[.25,.5,1,1.5,2].map(v=>[String(v),v+'×']),String(t.rate),v=>t.rate=+v,false);
 control(bar,'output','').id='animTime';
 transport('×','Close animation editor',()=>{closeTimeline();properties()});
 const track=control(dock,'div','');track.className='animTrack';
 const slider=control(track,'input','');Object.assign(slider,{id:'animSeek',type:'range',min:0,max:1,step:'any'});
 slider.setAttribute('aria-label','Clip time');slider.oninput=()=>seek(+slider.value);
 const row=control(dock,'div','');row.className='animBar';
 function saveEvent(fn){
  if(o.locked)return;
  const before=copy(scene);cfg.events??=[];fn(cfg.events);
  cfg.events.sort((a,b)=>a.phase-b.phase);commit(before);revision++;renderTimeline()
 }
 function eventName(current){
  const name=prompt('Notify name',current)?.trim();
  if(name&&name.length<=48)return name;
  if(name)toast('Use up to 48 characters')
 }
 action(row,'+ Notify',()=>{
  const name=eventName('Footstep');
  if(name)saveEvent(events=>events.push({clip:clip.name,name,phase:t.phase}))
 }).disabled=o.locked||t.sampleSpeed!==null;
 for(const event of cfg.events||[]){
  if(event.clip!==clip.name)continue;
  const marker=action(track,'◆',()=>{if(!dragged){seek(event.phase);t.selectedEvent=event;renderTimeline()}});
  marker.className='notifyMark';marker.style.left=100*event.phase+'%';
  marker.title=event.name+' · '+(event.phase*duration).toFixed(3)+' s';
  marker.setAttribute('aria-label',marker.title);
  if(t.selectedEvent===event)marker.classList.add('on');
  let dragged=false,origin;
  marker.onpointerdown=e=>{
   dragged=false;origin=e.clientX;marker.setPointerCapture(e.pointerId);t.playing=false
  };
  marker.onpointermove=e=>{
   if(o.locked||!marker.hasPointerCapture(e.pointerId)||Math.abs(e.clientX-origin)<3&&!dragged)return;
   dragged=true;
   const rect=track.getBoundingClientRect();seek((e.clientX-rect.left)/rect.width);
   marker.style.left=t.phase*100+'%'
  };
  marker.onpointerup=()=>{if(dragged){t.selectedEvent=event;saveEvent(()=>event.phase=t.phase)}};
  marker.onpointercancel=()=>renderTimeline()
 }
 const event=t.selectedEvent;
 if(event&&cfg.events?.includes(event)){
  action(row,event.name,()=>{const name=eventName(event.name);if(name)saveEvent(()=>event.name=name)}).disabled=o.locked;
  action(row,'Move here',()=>saveEvent(()=>event.phase=t.phase)).disabled=o.locked;
  action(row,'Delete',()=>saveEvent(events=>events.splice(events.indexOf(event),1))).disabled=o.locked
 }
 control(row,'output','').id='notifyStatus';
 if(!o.locked&&t.sampleSpeed===null)keyEditor(dock,t,seek);
 updateTimeline()
}
function updateTimeline(){
 const t=actorPreview;if(!t||timelinePanel.hidden)return;
 const d=t.clip.duration||1;
 $('#animSeek').value=t.phase;$('#animToggle').textContent=t.playing?'Ⅱ':'▶';
 $('#animTime').textContent=(t.phase*d).toFixed(2)+' / '+d.toFixed(2)+' s';
 $('#notifyStatus').textContent=t.sampleSpeed!==null?'Blend preview · '+t.sampleSpeed.toFixed(1)+' m/s':t.lastEvent||'Click a diamond to edit. Drag to retime.'
}

const openMotionPanels=new Set();
function motionPanel(parent,o,name,key){
 const panel=control(parent,'details',''),id=o.id+'/'+key;
 panel.dataset.panel=key;panel.className='animSection';control(panel,'summary',name);
 panel.open=openMotionPanels.has(id);
 panel.ontoggle=()=>{if(panel.isConnected){if(panel.open)openMotionPanels.add(id);else openMotionPanels.delete(id)}};
 return panel
}
function editMotion(o,fn){
 if(o.locked)return;
 const before=copy(scene),scroll=$('#properties').scrollTop;
 fn();resetMotionState(o);revision++;commit(before);$('#properties').scrollTop=scroll
}
function resetMotionState(o){
 const live=animatorStates.get(o);
 if(o.type==='player'&&live?.cast===attack)attack=null;
 if(mode==='sim'&&live)animatorStates.set(o,{clock:0,cycle:0,move:0,run:0,death:live.death,kit:live.kit});
 else animatorStates.delete(o)
}
function motionFields(o,el,entry){
 const update=(key,value)=>editMotion(o,()=>entry[key]=value);
 return {
  text(key,label,required=false){
   const input=control(control(el,'label',label),'input','');
   Object.assign(input,{type:'text',maxLength:48,value:entry[key]??'',disabled:o.locked});
   input.onchange=()=>{const value=input.value.trim();if(required&&!value)input.value=entry[key];else update(key,value)}
  },
  number(key,label,max=10000){
   const input=control(control(el,'label',label),'input','');
   Object.assign(input,{type:'number',min:0,max,step:.05,value:entry[key]??0,disabled:o.locked});
   input.onchange=()=>{if(Number.isFinite(input.valueAsNumber))update(key,clamp(input.valueAsNumber,0,max));else input.value=entry[key]}
  },
  select(key,label,options){
   choice(el,label,options.map(v=>Array.isArray(v)?v:[v,v]),entry[key]??(key==='resource'?'Energy':''),value=>update(key,value),o.locked)
  }
 }
}
function motionInspector(o,el){
 const cfg=o.components.animator,model=actorRig(o);
 const clips=model.clips.filter(c=>c.name.length<=256).map(c=>c.name);
 const masks=motionPanel(el,o,'Body masks','mask');
 const bones=skeletonTree(model);
 choice(masks,'Upper body root',[['','Auto · Spine / Chest'],...bones.map(b=>[String(b.index),b.name])],String(cfg.maskRoot??''),v=>editMotion(o,()=>{if(v===''){delete cfg.maskRoot;delete cfg.maskJoint}else{cfg.maskRoot=+v;cfg.maskJoint=model.nodes[+v].name}}),o.locked);
 control(masks,'small','Upper includes this joint and its children. Lower includes the rest.');
 if(o.type==='player')maskChoice(o,masks,cfg,'actionMask','Attack layer');
 const blend=motionPanel(el,o,'Blend space · Speed','blend');
 control(blend,'small','Idle at rest, walk and run at the speeds set above. Sample the blend without moving the actor.');
 const speed=control(blend,'input','');
 Object.assign(speed,{type:'range',min:0,max:cfg.runSpeed,step:.01,value:actorPreview?.actor===o?actorPreview.sampleSpeed||0:0});
 speed.setAttribute('aria-label','Blend preview speed');
 speed.disabled=mode!=='edit'||!clips.length;
 const read=control(blend,'output','');
 function weights(){
  const v=+speed.value,w=clamp(v/cfg.walkSpeed,0,1),r=clamp((v-cfg.walkSpeed)/(cfg.runSpeed-cfg.walkSpeed),0,1);
  read.textContent=v.toFixed(2)+' m/s · Idle '+Math.round(100*(1-w))+'% · Walk '+Math.round(100*(w-r))+'% · Run '+Math.round(100*r)+'%'
 }
 weights();
 speed.oninput=()=>{
  weights();
  if(actorPreview?.actor!==o||actorPreview.sampleSpeed===null)openTimeline(o,motionClip(o,'walk')||model.clips[0]);
  actorPreview.sampleSpeed=+speed.value;actorPreview.playing=true;revision++;renderTimeline()
 };
 const graph=motionPanel(el,o,'Animation state machine','graph');
 const states=cfg.states||[],rules=cfg.transitions||[];
 const nodes=[['base','Locomotion'],...states.map(v=>[v.id,v.name])];
 stateDiagram(graph,o,nodes,rules);
 const title=id=>nodes.find(v=>v[0]===id)?.[1]||'Missing';
 control(graph,'small','Starts in Locomotion. The first matching transition wins. Add a return transition to leave a state.');
 control(graph,'output','Locomotion').id='motionState';
 for(const state of states){
  const box=motionPanel(graph,o,state.name,state.id),f=motionFields(o,box,state);
  f.text('name','Name',true);f.select('clip','Clip',clips);maskChoice(o,box,state);
  const loop=control(control(box,'label','Loop'),'input','');
  Object.assign(loop,{type:'checkbox',checked:state.loop,disabled:o.locked});
  loop.onchange=()=>editMotion(o,()=>state.loop=loop.checked);
  action(box,'Delete state and links',()=>editMotion(o,()=>{
   cfg.states=states.filter(v=>v!==state);
   cfg.transitions=rules.filter(r=>r.from!==state.id&&r.to!==state.id)
  }))
 }
 action(graph,'+ State',()=>{
  if(!clips.length)return toast('Load an animated mesh first');
  const id=newId();openMotionPanels.add(o.id+'/'+id);
  editMotion(o,()=>{cfg.states=[...states,{id,name:'State '+(states.length+1),clip:clips[0],loop:true}]})
 });
 for(const [i,r] of rules.entries()){
  const box=motionPanel(graph,o,(i+1)+' · '+title(r.from)+' → '+title(r.to),r.id),f=motionFields(o,box,r);
  f.select('from','From',nodes);f.select('to','To',nodes);
  choice(box,'When',motionTests.map(v=>[v,v]),r.test,value=>editMotion(o,()=>{
   r.test=value;r.value=value==='AI state'?'Waiting':value.startsWith('Speed')?'1':''
  }),o.locked);
  if(r.test==='AI state')f.select('value','Behavior state',brainStates);
  if(r.test.includes('tag'))f.text('value','Tag',true);
  if(r.test.startsWith('Speed')){
   const field=control(control(box,'label','Speed (m/s)'),'input','');
   Object.assign(field,{type:'number',value:r.value,step:.1,min:0,disabled:o.locked});
   field.onchange=()=>editMotion(o,()=>r.value=String(Math.max(0,+field.value||0)))
  }
  f.number('fade','Fade (s)',5);
  if(i)action(box,'Move up',()=>editMotion(o,()=>{rules.splice(i,1);rules.splice(i-1,0,r)}));
  action(box,'Delete transition',()=>editMotion(o,()=>cfg.transitions=rules.filter(v=>v!==r)))
 }
 action(graph,'+ Transition',()=>{
  if(!states.length)return toast('Add a state first');
  const id=newId(),from=rules.at(-1)?.to||'base';
  openMotionPanels.add(o.id+'/'+id);
  editMotion(o,()=>cfg.transitions=[...rules,{id,from,to:from==='base'?states[0].id:'base',test:from==='base'?'Speed above':'Speed below',value:'1',fade:.18}])
 })
}
function abilityInspector(o,el){
 const cfg=o.components.abilities;
 if(!o.components.attributes)action(el,'+ Gameplay attributes',()=>editMotion(o,()=>{
  o.components.attributes=component('attributes');o.components.health??=component('health')
 }));
 if(!cfg){
  action(el,'+ Gameplay abilities',()=>{
   openMotionPanels.add(o.id+'/abilities');
   editMotion(o,()=>o.components.abilities=component('abilities',{items:[]}))
  });return
 }
 const box=motionPanel(el,o,'Gameplay abilities','abilities');
 componentFields(o,'abilities',box);
 const items=cfg.items||[];
 if(mode==='edit')abilityLibraryControls(o,box);
 control(box,'output','').id='abilityStatus';
 control(box,'small','Manual activation is available in Simulate. Focus targets the selected combat target for the player and the player for NPCs.');
 for(const a of items){
  const panel=motionPanel(box,o,a.name,a.id),f=motionFields(o,panel,a);
  f.text('name','Name',true);
  const triggers=abilityTriggers.filter(v=>o.type==='player'?v!=='AI state':!v.startsWith('Key')&&!attackInputs.includes(v));
  choice(panel,'Trigger',triggers.map(v=>[v,v]),a.trigger,v=>editMotion(o,()=>{
   if(attackInputs.includes(v))for(const other of items)if(other!==a&&other.trigger===v)other.trigger='Manual';
   if(o.components.combat?.ability===a.id&&v!=='Manual')o.components.combat.ability='';
   a.trigger=v;a.triggerValue=v==='AI state'?'Chase':''
  }),o.locked);
  if(a.trigger==='AI state')f.select('triggerValue','On entering',brainStates);
  if(a.trigger==='Notify')f.text('triggerValue','Notify name',true);
  f.select('target','Target',['Self','Focus']);
  f.select('effect','Effect',abilityEffects);maskChoice(o,panel,a);
  const inputBound=attackInputs.includes(a.trigger);
  if(inputBound){
   const input=control(control(panel,'label','Use Combat tuning for damage and timing'),'input','');
   Object.assign(input,{type:'checkbox',checked:!!a.tuning,disabled:o.locked});
   input.onchange=()=>editMotion(o,()=>a.tuning=input.checked)
  }
  if(a.effect!=='Grant tag'&&!(inputBound&&a.tuning&&a.effect==='Damage'))f.number('amount',a.effect==='Speed multiplier'?'Speed ×':'Amount',a.effect==='Speed multiplier'?8:10000);
  f.select('resource','Spend',['Energy','Stamina']);
  f.number('duration','Duration (s)');f.number('cost','Energy cost');f.number('cooldown','Cooldown (s)');
  f.text('grant','Grant tag');f.text('require','Requires tag');f.text('block','Blocked by tag');
  if(animatedCharacter(o))f.select('clip','Animation',[['','None'],...actorRig(o).clips.map(c=>c.name)]);
  sequenceInspector(o,panel,a);
  if(mode==='sim')action(panel,'Activate',()=>{if(!activateAbility(o,a,{kind:inputBound?a.trigger.split(' ')[0].toLowerCase():null,combat:o.components.combat?.ability===a.id?o.components.combat:null}))toast('Check energy, cooldown, tags and target')});
  action(panel,'Delete ability',()=>editMotion(o,()=>{
   if(o.components.combat?.ability===a.id)o.components.combat.ability='';
   cfg.items=items.filter(v=>v!==a)
  }))
 }
 action(box,'+ Ability',()=>{
  const id=newId();openMotionPanels.add(o.id+'/'+id);
  editMotion(o,()=>cfg.items=[...items,{id,name:'Sprint '+(items.length+1),trigger:o.type==='player'?'Key 1':'Manual',
   triggerValue:'',effect:'Speed multiplier',amount:1.5,duration:3,cost:20,cooldown:5,grant:'Movement.Sprint',require:'',block:'Movement.Sprint',target:'Self',clip:''}])
 });
 if(o.type==='player')action(box,'Restore missing attack inputs',()=>editMotion(o,()=>installPlayerAttacks(o.components)));
 action(box,'Remove abilities',()=>editMotion(o,()=>{
  if(o.components.combat)o.components.combat.ability='';
  delete o.components.abilities
 }))
}
const abilityHud=control($('#view'),'output','');
abilityHud.id='abilityHud';abilityHud.hidden=true;
let lastMotionRead=0;
function updateMotionReadout(){
 const player=mode==='play'&&!orbitPlayer()?spawn('player'):null;
 const config=player?.components.abilities;
 abilityHud.hidden=!player||(!config?.enabled&&!player.components.attributes&&healthOf(player)>=maxHealth(player)&&!animatorState(player).kit?.effects.length);
 if(performance.now()-lastMotionRead<100)return;
 lastMotionRead=performance.now();
 if(!abilityHud.hidden){
  const runtime=abilityState(player);
  const entries=(config?.enabled?config.items||[]:[]).filter(item=>item.trigger.startsWith('Key ')).map(item=>{
   const cd=runtime.cooldowns.get(item.id);
   return '['+item.trigger.slice(4)+'] '+item.name+(cd?'  '+cd.toFixed(1)+'s':'')
  });
  const bars=['HP '+Math.ceil(healthOf(player))+' / '+maxHealth(player),'Stamina '+Math.floor(runtime.stamina)+' / '+maxStamina(player)];
  if(config?.enabled)bars.push('Energy '+Math.floor(runtime.energy)+' / '+config.capacity);
  if(!healthOf(player))bars.push('Down · T to reset');
  abilityHud.textContent=[...bars,...entries,...runtime.effects.map(e=>e.tag).filter(Boolean)].join('    ')
 }
 if(!isEditor())return;
 const o=selected();if(!o||!actor(o))return;
 const state=animatorState(o),cfg=o.components.animator;
 for(const b of document.querySelectorAll('.stateMap [data-state]'))b.classList.toggle('on',b.dataset.state===(state.node||'base'));
 const read=$('#motionState');
 if(read)read.textContent=state.death!==undefined?'Death · '+Math.round(state.death*100)+'%':(cfg.states?.find(v=>v.id===state.node)?.name||'Locomotion')+' · '+(state.speed||0).toFixed(2)+' m/s'+(state.lastEvent?' · '+state.lastEvent:'');
 const out=$('#abilityStatus');
 if(out&&o.components.abilities){
  const kit=abilityState(o);
  out.textContent='HP '+Math.ceil(healthOf(o))+' · Stamina '+Math.floor(kit.stamina)+'\nEnergy '+kit.energy.toFixed(1)+' / '+o.components.abilities.capacity+'\n'+(o.components.abilities.items||[]).map(a=>a.name+' · '+(kit.cooldowns.has(a.id)?kit.cooldowns.get(a.id).toFixed(1)+' s':'Ready')).join('\n')+'\n'+kit.effects.map(e=>e.tag).filter(Boolean).join(' · ')
 }
}

function maskChoice(o,el,item,key='mask',label='Body layer'){
 choice(el,label,['Full','Upper','Lower'].map(k=>[k,k]),item[key]||(attackInputs.includes(item.trigger)?o.components.animator.actionMask:'Full')||'Full',v=>editMotion(o,()=>item[key]=v),o.locked)
}
function keyEditor(dock,t,seek){
 const {actor:o,clip}=t,cfg=o.components.animator,model=actorRig(o);
 const row=control(dock,'div','');row.className='animBar keyBar';
 action(row,'Copy clip',()=>{
  const name=prompt('New clip name',clip.name+' copy')?.trim();
  if(!name)return;
  if(name.length>64||runtimeClip(o,name))return toast('Choose a unique name up to 64 characters');
  const data=clip.data?{...copy(clip.data),name}:{name,source:clip.name,duration:clamp(clip.duration||1,.05,600),keys:[]};
  editMotion(o,()=>{
   cfg.custom=[...cfg.custom||[],data];
   cfg.events=(cfg.events||[]).flatMap(e=>e.clip===clip.name?[e,{...e,clip:name}]:[e])
  });
  openTimeline(o,runtimeClip(o,name),false)
 });
 if(!clip.data){control(row,'output','Copy to edit bone rotations.');return}
 function change(fn){
  editMotion(o,()=>{
   const data=copy(clip.data);fn(data);
   cfg.custom=cfg.custom.map(c=>c===clip.data?data:c)
  })
 }
 const length=control(control(row,'label','Seconds'),'input','');
 Object.assign(length,{type:'number',min:.05,max:600,step:.05,value:clip.duration});
 length.onchange=()=>change(c=>c.duration=clamp(+length.value,.05,600));
 const bones=skeletonTree(model);
 if(!bones.length)return;
 const bone=bones.find(b=>b.index===inspectedBone)?.index??bones[0].index;
 choice(row,'Joint',bones.map(b=>[String(b.index),b.name]),String(bone),v=>{selectBone(+v)},false);
 const fields=['X','Y','Z'].map(axis=>{
  const input=control(control(row,'label',axis+'°'),'input','');
  Object.assign(input,{type:'number',step:1,value:0,title:'Local rotation offset in degrees'});return input
 });
 const here=k=>jointIndex(model,k)===bone&&Math.abs(k.phase-t.phase)<.00001;
 action(row,'Set key',()=>{
  t.playing=false;
  const track=clip.tracks.find(k=>k.index===bone&&k.path==='rotation');
  let q=track?track.sample(t.phase*clip.duration):model.rest[bone].rotation;
  for(const [i,input] of fields.entries()){
   const angle=(+input.value%360)*Math.PI/360,c=Math.cos(angle),s=Math.sin(angle);
   const [x,y,z,w]=q;
   q=blendVec(q,[
    [x*c+w*s,y*c+z*s,z*c-y*s,w*c-x*s],
    [x*c-z*s,y*c+w*s,z*c+x*s,w*c-y*s],
    [x*c+y*s,y*c-x*s,z*c+w*s,w*c-z*s]
   ][i],1)
  }
  change(c=>c.keys=[...c.keys.filter(k=>!here(k)),{bone,joint:model.nodes[bone].name,phase:t.phase,q}])
 }).title='Apply local XYZ offsets to the current pose and record a rotation key';
 action(row,'Remove key',()=>change(c=>c.keys=c.keys.filter(k=>!here(k))));
 for(const k of clip.data.keys.filter(k=>jointIndex(model,k)===bone).sort((a,b)=>a.phase-b.phase)){
  action(row,'◆ '+(k.phase*clip.duration).toFixed(2),()=>seek(k.phase))
 }
 action(row,'Delete clip',()=>{
  const refs=[...cfg.states||[],...o.components.abilities?.items||[]];
  if(refs.some(a=>a.clip===clip.name)||['idle','walk','run','death'].some(k=>cfg[k]===clip.name))return toast('Unassign this clip first');
  if(!confirm('Delete '+clip.name+' and its notifies?'))return;
  closeTimeline();editMotion(o,()=>{cfg.custom=cfg.custom.filter(c=>c!==clip.data);cfg.events=(cfg.events||[]).filter(e=>e.clip!==clip.name)})
 })
}
function stateDiagram(el,o,nodes,rules){
 const cfg=o.components.animator;
 const bar=control(el,'div',''),hint=control(bar,'small','Drag nodes to arrange. Click a node to inspect it.');
 let linking=false,from;
 action(bar,'Connect',()=>{linking=!linking;from=null;hint.textContent=linking?'Choose the source, then the destination.':'Select a node.'}).disabled=o.locked;
 const wrap=control(el,'div','');wrap.className='stateScroll';
 const map=control(wrap,'div','');map.className='stateMap';
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');map.append(svg);
 const points=new Map(nodes.map(([id],i)=>[id,cfg.layout?.find(p=>p.id===id)||{x:8+i%2*136,y:14+Math.floor(i/2)*82}]));
 function lines(){
  svg.replaceChildren();
  map.style.width=Math.max(270,...Array.from(points.values(),p=>p.x+128))+'px';
  map.style.height=Math.max(142,...Array.from(points.values(),p=>p.y+62))+'px';
  rules.forEach((r,i)=>{
   const a=points.get(r.from),b=points.get(r.to);if(!a||!b)return;
   const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy)||1;
   const x=a.x+55+dx/2-dy/len*22,y=a.y+16+dy/2+dx/len*22;
   const path=document.createElementNS(ns,'path');
   path.setAttribute('d','M'+(a.x+55)+' '+(a.y+16)+' Q'+(x-dy/len*22)+' '+(y+dx/len*22)+' '+(b.x+55)+' '+(b.y+16));
   svg.append(path);
   const arrow=document.createElementNS(ns,'text');
   arrow.setAttribute('transform','translate('+x+' '+y+') rotate('+Math.atan2(dy,dx)*180/Math.PI+')');
   arrow.textContent='➤';arrow.onclick=()=>inspect(r.id);svg.append(arrow)
  })
 }
 function inspect(id){
  const panel=Array.from(el.children).find(v=>v.dataset.panel===id);
  if(panel){panel.open=true;panel.scrollIntoView({block:'nearest'})}
 }
 for(const [id,name] of nodes){
  const p=points.get(id);let moved=false;
  const button=action(map,name,()=>{
   if(moved)return;
   if(!linking)return inspect(id);
   if(!from){from=id;hint.textContent='Choose destination for '+name;return}
   if(from===id)return;
   const key=newId();openMotionPanels.add(o.id+'/'+key);
   editMotion(o,()=>cfg.transitions=[...rules,{id:key,from,to:id,test:id==='base'?'Speed below':'Speed above',value:'1',fade:.18}])
  });
  button.dataset.state=id;button.title=name;
  const place=pt=>Object.assign(button.style,{left:pt.x+'px',top:pt.y+'px'});
  place(p);
  button.onpointerdown=e=>{
   moved=false;if(o.locked||linking)return;
   button.setPointerCapture(e.pointerId);
   button.onpointermove=v=>{
    if(!button.hasPointerCapture(e.pointerId))return;
    const dx=v.clientX-e.clientX,dy=v.clientY-e.clientY;
    if(!moved&&Math.hypot(dx,dy)<4)return;
    moved=true;const pt={id,x:clamp(p.x+dx,0,3000),y:clamp(p.y+dy,0,6000)};
    points.set(id,pt);place(pt);lines()
   };
   button.onpointerup=()=>{if(moved)editMotion(o,()=>cfg.layout=Array.from(points,([id,v])=>({...v,id})))};
   button.onpointercancel=()=>{points.set(id,p);place(p);lines()}
  }
 }
 lines()
}

function sequenceInspector(o,panel,a){
 const steps=a.steps||[],cfg=o.components.animator;
 const markers=[...new Set((cfg.events||[]).filter(e=>e.clip===a.clip).map(e=>e.name))];
 function timing(parent,step){
  const opts=[['','On activation'],...markers.map(v=>[v,'Notify · '+v])];
  if(step.on&&!markers.includes(step.on))opts.push([step.on,'Missing · '+step.on]);
  choice(parent,'Apply',opts,step.on||'',v=>editMotion(o,()=>step.on=v),o.locked);
  if(step.target==='Focus')motionFields(o,parent,step).number('range','Range (m) · 0 unlimited')
 }
 timing(panel,a);
 if(mode==='edit'&&a.clip)action(panel,'Edit animation and notifies',()=>{
  const clip=runtimeClip(o,a.clip);if(clip)openTimeline(o,clip,false);else toast('Choose an available animation')
 });
 if(a.trigger==='Notify'&&!cfg.events?.some(e=>e.name===a.triggerValue))control(panel,'small','Add this notify to a source clip.');
 for(const [i,step] of steps.entries()){
  const box=motionPanel(panel,o,'Effect '+(i+2)+' · '+(step.on||'Start'),a.id+'/step/'+i);
  const f=motionFields(o,box,step);
  timing(box,step);f.select('target','Target',['Self','Focus']);f.select('effect','Effect',abilityEffects);
  if(step.effect!=='Grant tag')f.number('amount',step.effect.includes('multiplier')?'Multiplier':'Amount');
  f.number('duration','Duration (s)');f.text('grant','Grant tag');
  if(i)action(box,'Move up',()=>editMotion(o,()=>{steps.splice(i,1);steps.splice(i-1,0,step)}));
  action(box,'Remove effect',()=>editMotion(o,()=>a.steps=steps.filter(v=>v!==step)))
 }
 action(panel,'+ Effect',()=>{
  openMotionPanels.add(o.id+'/'+a.id+'/step/'+steps.length);
  editMotion(o,()=>a.steps=[...steps,{on:'',effect:'Grant tag',target:'Self',duration:2,amount:1,grant:'',range:0}])
 });
 if(mode==='edit'){
  abilityLinkInspector(o,panel,a);
  action(panel,a.link?'Save as new ability asset':'Save ability asset',()=>saveAbilityAsset(o,a)).disabled=o.locked
 }
}
function readAbilityAsset(data){
 if(data?.version!==1||!safeName(data.name)||!Array.isArray(data.events)||!Array.isArray(data.custom))throw Error('Invalid ability file');
 validateMotion({components:{animator:{events:data.events,custom:data.custom},abilities:{items:[data.item]}}});
 data.assetId??='ability-'+data.name;
 if(typeof data.assetId!=='string'||!data.assetId)throw Error('Invalid ability identity');
 delete data.item.link;abilityAssets.set(data.name,data)
}
async function saveAbilityAsset(o,item,publishName){
 const name=publishName||prompt('Ability asset name',item.name)?.trim();
 if(!name)return;
 if(!safeName(name))return toast('Use letters, numbers, spaces, _ or -');
 if(abilityAssets.has(name)&&!confirm('Update '+name+' and its linked instances? Local overrides will stay.'))return;
 const cfg=o.components.animator;
 const events=(cfg.events||[]).filter(e=>e.clip===item.clip||item.trigger==='Notify'&&e.name===item.triggerValue);
 const custom=(cfg.custom||[]).filter(c=>c.name===item.clip||events.some(e=>e.clip===c.name));
 const old=abilityAssets.get(name);
 const data=copy({version:1,name,assetId:old?.assetId||newId(),item,events,custom});
 delete data.item.link;
 const json=JSON.stringify(data,null,2);
 if(new Blob([json]).size>1048576)return toast('Ability file exceeds 1 MB');
 try{
  const ok=editLinked(()=>{
   readAbilityAsset(data);item.link=abilityLink(data);resolveLibrary(scene)
  });
  if(!ok){if(old)abilityAssets.set(name,old);else abilityAssets.delete(name);refresh();return}
  storeAssets();folder='Abilities';library();properties();
  if(projectDir)await writeContent('Abilities',name+'.ability.json',json);
  toast(projectDir?'Saved '+name:'Browser library · '+name)
 }catch(e){toast('Ability save · '+e.message)}
}
function equipAbility(o,asset,bindings=null){
 if(mode!=='edit'||!o||!actor(o)||o.locked)return toast('Select an unlocked player or NPC in Edit');
 const {item,events,custom}=copy(asset),cfg=o.components.animator;
 if(bindings)Object.assign(item,bindings);
 if(!animatedCharacter(o)&&(item.clip||item.trigger==='Notify'))return toast('Choose an animated character first');
 const model=actorRig(o);
 for(const c of custom){
  const current=runtimeClip(o,c.name);
  if(current&&JSON.stringify(current.data)!==JSON.stringify(c))return toast('Different clip already uses '+c.name);
  if(!(model.base||model).clips.some(k=>k.name===c.source))return toast('Missing source clip · '+c.source)
 }
 for(const name of [item.clip,...events.map(e=>e.clip)]){
  if(name&&!runtimeClip(o,name)&&!custom.some(c=>c.name===name))return toast('Missing clip · '+name)
 }
 if(o.type==='target'&&(item.trigger.startsWith('Key')||attackInputs.includes(item.trigger))||o.type==='player'&&item.trigger==='AI state'){
  item.trigger='Manual';item.triggerValue='';toast('Binding changed to Manual. Choose a trigger for this actor.')
 }
 if(asset.assetId)item.link=abilityLink(asset);
 item.id=newId();openMotionPanels.add(o.id+'/abilities');openMotionPanels.add(o.id+'/'+item.id);
 editMotion(o,()=>{
  const kit=o.components.abilities??=component('abilities',{items:[]});
  if(attackInputs.includes(item.trigger)&&kit.items?.some(a=>a.trigger===item.trigger))item.trigger='Manual';
  kit.items=[...kit.items||[],item];
  const add=custom.filter(c=>!runtimeClip(o,c.name));
  if(add.length)cfg.custom=[...cfg.custom||[],...add];
  if(events.length){
   cfg.events??=[];
   for(const event of events)if(!cfg.events.some(e=>e.name===event.name&&e.clip===event.clip&&e.phase===event.phase))cfg.events.push(event);
   cfg.events.sort((a,b)=>a.phase-b.phase)
  }
 })
}
function abilityLibraryControls(o,box){
 if(animatedCharacter(o)){
  const player=o.type==='player';
  const cast=motionClip(o,'signal')||motionClip(o,'light')||motionClip(o,'idle'),walk=motionClip(o,'walk'),run=motionClip(o,'run');
  if(cast&&cast.name.length<=256)action(box,'+ Rally · '+(player?'Key 2':'Chase'),()=>{
   const source=abilityAssets.get('GA_Rally');
   if(cast.name!=='Signal'||!source)return equipAbility(o,rallyAsset(cast,player));
   equipAbility(o,source,player?{trigger:'Key 2',triggerValue:''}:null)
  });
  if(walk||run)action(box,'+ Second Wind · Footstep',()=>equipAbility(o,walk?.name==='Walk'&&run?.name==='Run'&&abilityAssets.get('GA_SecondWind')||secondWindAsset(walk,run)))
 }
 if(abilityAssets.size)choice(box,'Equip asset',[['','Choose…'],...Array.from(abilityAssets.keys(),name=>[name,name])],'',name=>{
  if(name)equipAbility(o,abilityAssets.get(name))
 },o.locked)
}

function addNpcAttack(o){
 if(!animatedCharacter(o))return toast('Choose an animated mesh first');
 const c=o.components,kit=c.abilities;
 const existing=kit?.items?.find(a=>a.clip==='Light'&&a.trigger==='Manual'&&a.target==='Focus'&&a.effect==='Damage'&&a.on==='Impact');
 const source=abilityAssets.get('GA_LightAttack');
 const item=existing||(source?{...copy(source.item),id:newId(),trigger:'Manual',link:abilityLink(source)}:attackAbility('light',newId(),false));
 openMotionPanels.add(o.id+'/combat');
 editMotion(o,()=>{
  c.combat??=component('combat');
  c.combat.ability=item.id;
  c.abilities??=component('abilities',{items:[]});
  if(!existing)(c.abilities.items??=[]).push(item);
  if(source&&!existing)inheritDependencies(c.animator,{events:[],custom:[]},source);
  if(!source||existing)addImpact(c.animator,item.clip)
 })
}
function combatInspector(o,el){
 const c=o.components,combat=c.combat;
 if(!combat){
  action(el,'+ Combat · Light Attack',()=>addNpcAttack(o)).disabled=o.locked||mode!=='edit';
  return
 }
 const panel=motionPanel(el,o,'NPC Combat','combat');
 componentFields(o,'combat',panel);
 const choices=(c.abilities?.items||[]).filter(a=>a.trigger==='Manual');
 const item=choices.find(a=>a.id===combat.ability);
 choice(panel,'Attack ability',[['','None'],...choices.map(a=>[a.id,a.name])],item?.id||'',v=>editMotion(o,()=>combat.ability=v),o.locked);
 control(panel,'small','Uses Manual abilities when chasing. The interval and ability cooldown both apply.');
 const behavior=c.agent?.behavior;
 if(!c.agent?.enabled)control(panel,'small','Enable a Navigation agent to attack.');
 else if(!['Defensive','Aggressive'].includes(behavior))control(panel,'small','Set Behavior to Aggressive to attack on sight, or Defensive to retaliate.');
 if(!c.abilities?.enabled)control(panel,'small','Enable Gameplay abilities.');
 if(!item)action(panel,'Equip Light Attack',()=>addNpcAttack(o)).disabled=o.locked||mode!=='edit';
 else{
  if(item.clip&&!animatedCharacter(o))control(panel,'small','Choose an animated mesh for attacks.');
  if(item.on&&!c.animator.events?.some(e=>e.name===item.on&&e.clip===item.clip))control(panel,'small','Missing notify · '+item.on);
  action(panel,'Edit '+item.name,()=>{
   openMotionPanels.add(o.id+'/abilities');openMotionPanels.add(o.id+'/'+item.id);properties();
   Array.from(document.querySelectorAll('[data-panel]')).find(v=>v.dataset.panel===item.id)?.scrollIntoView({block:'nearest'})
  });
  if(item.clip&&mode==='edit')action(panel,'Open attack timeline',()=>{
   const clip=runtimeClip(o,item.clip);
   if(clip)openTimeline(o,clip,false);else toast('Choose an available clip')
  })
 }
 action(panel,'Remove combat',()=>editMotion(o,()=>delete c.combat)).disabled=o.locked
}

function chooseCharacterMesh(source,items=selectedObjects()){
 if(source==='session')return;
 const targets=items.filter(o=>actor(o)&&!o.locked&&!(o.type==='player'&&source==='Training thrall'));
 if(mode!=='edit'||!targets.length)return toast('Select a compatible unlocked player or NPC in Edit');
 const skipped=items.filter(o=>!targets.includes(o));
 if(skipped.length)toast('Mesh skipped · '+skipped.map(o=>o.name).join(', '));
 mutate(()=>{for(const o of targets){
 const {skeletal,animator}=o.components,old=actorRig(o);
 if(o.type==='player')importedRig=null;
 resetAnimator(o);
  for(const clip of animator.custom||[])for(const key of clip.keys)key.joint??=old.nodes[key.bone]?.name;
  const maskName=animator.maskJoint||old.nodes[animator.maskRoot]?.name;
  skeletal.source=source;
  if(maskName){
   animator.maskJoint=maskName;
   animator.maskRoot=skeletonBinding(actorRig(o)).names.get(maskName)??null
  }
 }})
}
function showSkeletonDefinition(asset){
 const dialog=control(document.body,'dialog','');dialog.className='skeletonAsset';
 const bar=control(dialog,'header','');
 control(bar,'strong',asset.name+' · v'+asset.version);
 action(bar,'Close',()=>dialog.close());
 control(dialog,'p',asset.joints.length+' bones · '+asset.rest+' · '+asset.units+' · up '+asset.up+' · forward '+asset.forward);
 const table=control(dialog,'table','');
 const head=control(table,'tr','');
 for(const label of ['Joint','Humanoid role','Parent','Rest position (m)'])control(head,'th',label);
 for(const joint of asset.joints){
  const row=control(table,'tr','');
  for(const value of [joint.name,joint.role,joint.parent||'—',joint.position.map(x=>x.toFixed(3)).join('   ')])control(row,'td',value)
 }
 dialog.onclose=()=>dialog.remove();dialog.showModal()
}

