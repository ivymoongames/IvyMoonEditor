'use strict';
const particleSections=new WeakMap();
function particleInspector(o,el,targets=[o]){
 const api=ivyParticles,c=o.components.particleSystem;
 const eventOnly=c.trigger==='On event';
 const panel=control(el,'div','');panel.className='componentFields propertyTracks particleControls';
 el.querySelector('#objectName + .line')?.after(panel);
 control(panel,'h4','Particle System');
 if(mode!=='edit'){
  const enabled=targets.filter(item=>item.components.particleSystem.enabled);
  selectionNote(panel,'Restart',targets,enabled);
  action(panel,eventOnly?'Emit here':'Restart particles',()=>enabled.forEach(item=>api.restart(item))).disabled=o.locked||!enabled.length;
  return
 }
 const active=()=>api.preview?.o===o?api.preview:null;
 if(targets.length>1)control(panel,'small','Preview · '+o.name+' · edits apply to eligible emitters.');
 function previewAt(seconds,playing=false){
  propertyAnimator.clearPreview();
  api.scrub(o,seconds,playing)
 }
 const end=api.duration(c);
 const row=control(panel,'div','');row.className='line';
 const play=action(row,'Preview',()=>{
  const state=active();
  const seconds=!state||((eventOnly||!c.loop)&&state.seconds>=end)?0:state.seconds;
  previewAt(seconds,!state?.playing)
 });
 const restart=action(row,'Restart',()=>previewAt(0,true));
 const stop=action(row,'Stop',()=>api.scrub(null));
 const slider=control(panel,'input','');
 Object.assign(slider,{type:'range',min:0,max:end,step:.001,value:0});
 slider.setAttribute('aria-label','Particle preview seconds');
 slider.oninput=()=>previewAt(+slider.value);
 const readout=control(panel,'output','');
 panel.syncPlayback=()=>{
  const state=active(),seconds=state?.seconds??0;
  play.textContent=state?.playing?'Pause':state?'Resume':'Preview';
  slider.value=c.loop&&seconds>end?c.delay+(seconds-c.delay)%c.duration:seconds;
  readout.textContent=seconds.toFixed(2)+' s  ·  '+(eventOnly?'Event burst':c.loop?'Loop':'Once');
  stop.disabled=o.locked||!state
 };
 for(const item of [play,restart,slider])item.disabled=!c.enabled||o.locked;
 panel.syncPlayback();
 if(!c.enabled||hiddenObjects.has(o))control(panel,'small','Enable the component and show its object to preview particles.');
 else if((eventOnly||!c.rate)&&!c.burst)control(panel,'small','Increase the burst count to create particles.');
 if(eventOnly)control(panel,'small','One burst per matching event. Preview uses this object’s position. Range is measured from each event to the camera. Zero disables the range limit.');
 const sections=particleSections.get(o)??new Set(['Playback','Emission','Appearance']);
 particleSections.set(o,sections);
 for(const [title,fields] of Object.entries(api.groups)){
  const group=control(panel,'details','');group.open=sections.has(title);
  control(group,'summary',title);
  group.ontoggle=()=>{if(group.isConnected)group.open?sections.add(title):sections.delete(title)};
  if(title==='Contact')control(group,'small','Use World space for bouncing and rolling. Clump adds a shaded, irregular silhouette.');
  if(title==='Motion')control(group,'small',eventOnly?'Bursts stay at their event position. World gravity points down. Local gravity rotates with the event.':c.space==='World'?'Particles leave the emitter and fall along world Y.':'Particles follow the emitter as it moves and turns.');
  for(const [key,[label,base,min,max,step]] of Object.entries(fields)){
   const owners=targets.filter(item=>{
    const cfg=item.components.particleSystem;
    if(cfg.trigger==='On event'?['loop','duration','rate'].includes(key):['event','range','mobileBurst'].includes(key))return false;
    return (key!=='angle'||cfg.shape==='Cone')&&(key!=='distribution'||!!cfg.burst)
   });
   if(!owners.length)continue;
   selectionNote(group,label,targets,owners);
   const values=owners.map(item=>item.components.particleSystem[key]);
   const change=value=>mutate(()=>{for(const item of owners)item.components.particleSystem[key]=value});
   if(Array.isArray(min)){
    markMixed(choice(group,label,min.map(v=>[v,v]),values[0],change,o.locked),values);
    continue
   }
   const input=control(control(group,'label',label),'input','');
   input.disabled=o.locked;
   if(key==='event'){
    Object.assign(input,{type:'text',maxLength:60,value:values[0]});
    input.onchange=()=>input.value.trim()?change(input.value.trim()):properties()
   }else if(typeof base==='boolean'){
    Object.assign(input,{type:'checkbox',checked:values[0]});
    input.onchange=()=>change(input.checked)
   }else{
    Object.assign(input,{type:'number',min,max,step,value:values[0]});
    input.onchange=()=>{
     if(!Number.isFinite(input.valueAsNumber))return properties();
     const v=clamp(input.valueAsNumber,min,max);
     input.value=step===1?Math.round(v):v;
     change(+input.value)
    }
   }
   markMixed(input,values)
  }
  if(title!=='Appearance')continue;
  const strip=control(group,'button','');strip.className='gradientSwatch';strip.disabled=o.locked;
  strip.title='Edit particle color and opacity over lifetime';strip.setAttribute('aria-label',strip.title);
  paintGradient(strip,c.gradient);
  control(group,'small','Birth → fade · select the strip to edit');
  function draftPreview(){
   const old=active();
   return (draft,phase)=>{
    if(draft)api.scrub(o,c.delay+phase*c.lifetime,false,draft);
    else if(old)api.scrub(o,old.seconds,old.playing);
    else api.scrub(null)
   }
  }
  strip.onclick=()=>{
   const preview=draftPreview();
   openGradientEditor(c.gradient,gradient=>preview(gradient?{gradient}:null,.4),v=>mutate(()=>{
    for(const item of targets)item.components.particleSystem.gradient=copy(v)
   }))
  };
  action(group,'Edit size curve…',()=>{
   const preview=draftPreview();
   openCurveEditor(o,'particleSystem',api.curves,'size',(_,key,name,draft,phase)=>{
    preview(name?{keys:draft.size??api.curves.size.keys}:null,phase);
    return {seconds:c.lifetime,message:'Size multiplier from birth to expiration.'}
   },targets)
  }).disabled=o.locked
 }
 action(panel,'Remove Particle System',()=>mutate(()=>{for(const item of targets)delete item.components.particleSystem})).disabled=o.locked
}
