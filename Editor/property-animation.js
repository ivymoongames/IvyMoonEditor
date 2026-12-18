'use strict';
// Track IDs are stable inside their owner, including after prefab instancing.
const propertyAnimationSelection=new WeakMap();
function propertyTrack(o,used=[]){
 const options=propertyAnimator.options(o);
 const preferred=['pathProgress','pathOffset1','pos1','rot1','scale1','light.power','intensity'].find(key=>
  options.some(([k])=>k===key)&&!used.some(t=>t.target===null&&t.property===key));
 const t={id:'track-'+newId(),target:null,enabled:true,relative:true,delay:0,duration:1};
 setPropertyChannel(t,o,preferred||options[0][0]);
 return t
}
function setPropertyChannel(track,o,key){
 track.property=key;
 const p=propertyAnimator.properties[key],base=p.read(o);
 const delta=key.startsWith('rot')?90:key.startsWith('scale')?.5:key==='light.angle'?15:key==='pathOffset1'?.25:key==='opacity'?.5:1;
 const to=base+delta>p.max?Math.max(p.min,base-delta):base+delta;
 track.from=track.relative?0:base;
 track.to=track.relative?to-base:to
}
function addPropertyAnimation(o){
 if(o.locked||mode!=='edit'||o.components.propertyAnimation)return;
 addComponents([o],'propertyAnimation')
}
function previewPropertyTrack(o,componentName,name,draft,phase){
 const api=propertyAnimator;
 if(!name){api.clearPreview();return}
 const data=o.components[componentName],track=data.tracks.find(t=>t.id===name);
 const target=track.target===null?o:byObject(track.target);
 api.scrub(o,track.delay+phase*track.duration,draft);
 const missing=!target||!api.properties[track.property].available(target);
 const message=missing?'Assign a compatible target.':!data.enabled||!track.enabled?'Enable this track and its component.':
  hiddenObjects.has(o)||hiddenObjects.has(target)?'The owner or target is hidden.':'';
 return {seconds:track.duration,message}
}
function propertyAnimationInspector(o,el,targets=[o]){
 const api=window.propertyAnimator;
 if(!api)return;
 const data=o.components.propertyAnimation;
 if(!data){
  if(lightingObject(o)&&mode==='edit'&&api.options(o).length)
   action(el,'Add Property Animation',()=>addPropertyAnimation(o)).disabled=o.locked;
  return
 }
 const panel=control(el,'div','');panel.className='componentFields propertyTracks';
 el.querySelector('#objectName + .line')?.after(panel);
 control(panel,'h4','Property Animation');
 if(mode!=='edit'){
  const enabled=targets.filter(item=>item.components.propertyAnimation.enabled);
  selectionNote(panel,'Restart',targets,enabled);
  action(panel,'Restart animation',()=>enabled.forEach(item=>api.restart(item))).disabled=o.locked||!enabled.length;
  return
 }
 const configs=targets.map(item=>item.components.propertyAnimation);
 const flags=(label,records,key)=>{
  const input=control(control(panel,'label',label),'input','');
  Object.assign(input,{type:'checkbox',checked:records[0][key],disabled:o.locked});
  markMixed(input,records.map(record=>record[key]));
  input.onchange=()=>mutate(()=>{for(const record of records)record[key]=input.checked})
 };
 const menu=(title,options,key,records=configs)=>{
  const input=choice(panel,title,options.map(v=>[v,v]),records[0][key],v=>mutate(()=>{for(const record of records)record[key]=v}),o.locked);
  markMixed(input,records.map(record=>record[key]))
 };
 flags('Enabled',configs,'enabled');
 menu('Playback',api.modes,'playback');
 menu('Trigger',['On start','Key press'],'trigger');
 if(o.components.splineFollower)control(panel,'small','Preview includes other animated followers on the same path.');
 const keyed=targets.filter(item=>item.components.propertyAnimation.trigger==='Key press');
 if(keyed.length){
  selectionNote(panel,'Play key',targets,keyed);
  menu('Play key',[...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'],'key',keyed.map(item=>item.components.propertyAnimation));
  control(panel,'small','Play listens alongside game controls. Use an unused key.')
 }
 const tracks=data.tracks;
 const track=tracks.find(t=>t.id===propertyAnimationSelection.get(o))||tracks[0];
 const targetOf=t=>t.target===null?o:byObject(t.target);
 const target=targetOf(track),index=tracks.indexOf(track);
 const title=t=>(tracks.indexOf(t)+1)+' · '+(targetOf(t)?.name||'Missing')+' / '+api.properties[t.property].title;
 const picker=control(panel,'select','');
 picker.setAttribute('aria-label','Animation track');
 for(const t of tracks)picker.add(new Option(title(t),t.id));
 picker.value=track.id;
 picker.onchange=()=>{api.clearPreview();propertyAnimationSelection.set(o,picker.value);properties()};
 const peers=targets.filter(item=>item.components.propertyAnimation.tracks[index]);
 const at=item=>item.components.propertyAnimation.tracks[index];
 const records=peers.map(at);
 if(targets.length>1)control(panel,'small','Editing track '+(index+1)+' on each member. Preview uses '+o.name+'.');
 selectionNote(panel,'Track '+(index+1),targets,peers);
 const addable=targets.filter(item=>api.options(item).length);
 const removable=peers.filter(item=>item.components.propertyAnimation.tracks.length>1);
 selectionNote(panel,'Add track',targets,addable);
 selectionNote(panel,'Delete track',peers,removable);
 const row=control(panel,'div','');row.className='line';
 action(row,'+ Track',()=>mutate(()=>{
  for(const item of addable){
   const list=item.components.propertyAnimation.tracks,next=propertyTrack(item,list);
   list.push(next);propertyAnimationSelection.set(item,next.id)
  }
 })).disabled=!addable.length;
 action(row,'Delete track',()=>mutate(()=>{
  for(const item of removable){
   const cfg=item.components.propertyAnimation,[removed]=cfg.tracks.splice(index,1);
   if(cfg.motionCurves)delete cfg.motionCurves[removed.id];
   propertyAnimationSelection.set(item,cfg.tracks[Math.max(0,index-1)].id)
  }
 })).disabled=!removable.length;
 flags('Track enabled',records,'enabled');
 const choices=[['','Self · '+o.name]];
 for(const q of scene.objects)if(q!==o&&api.options(q).length)choices.push([q.id,q.name+' · '+q.id.slice(-5)]);
 if(!target)choices.unshift(['-missing','Unassigned']);
 const targetInput=choice(panel,'Target',choices,target?track.target??'':'-missing',v=>{
  if(v==='-missing')return;
  const skipped=[];
  mutate(()=>{
   for(const item of peers){
    const t=at(item),next=v?byObject(v):item;
    if(!next||!api.options(next).length){skipped.push(item.name);continue}
    t.target=next===item?null:v;
    if(!api.properties[t.property].available(next))setPropertyChannel(t,next,api.options(next)[0][0])
   }
  });
  if(skipped.length)toast('Target unavailable · '+skipped.join(', '))
 },o.locked);
 markMixed(targetInput,records.map(t=>t.target));
 const p=api.properties[track.property],valid=target&&p.available(target);
 const resolve=item=>at(item).target===null?item:byObject(at(item).target);
 const entries=[...new Map(peers.flatMap(item=>resolve(item)?api.options(resolve(item)):[]))];
 if(entries.length){
  if(!valid)entries.unshift(['','Unavailable']);
  const channel=choice(panel,'Property',entries,valid?track.property:'',v=>{
   if(!v)return;
   const skipped=[];
   mutate(()=>{for(const item of peers){
    const dest=resolve(item);
    if(!dest||!api.properties[v].available(dest)){skipped.push(item.name);continue}
    if(at(item).property!==v)setPropertyChannel(at(item),dest,v)
   }});
   if(skipped.length)toast('Property unavailable · '+skipped.join(', '))
  },o.locked);
  markMixed(channel,records.map(t=>t.property))
 }
 if(!valid)control(panel,'small','Track skipped. Choose a compatible object and property.');
 const relative=choice(panel,'Values',[['Offset','Offset'],['Absolute','Absolute']],track.relative?'Offset':'Absolute',v=>mutate(()=>{
  for(const item of peers){
   const t=at(item),dest=resolve(item),prop=api.properties[t.property],offset=v==='Offset';
   if(t.relative===offset)continue;
   const base=dest&&prop.available(dest)?prop.read(dest):0,delta=offset?-base:base;
   t.from=clamp(t.from+delta,-1e5,1e5);t.to=clamp(t.to+delta,-1e5,1e5);t.relative=offset
  }
 }),o.locked);
 markMixed(relative,records.map(t=>t.relative));
 const matching=peers.filter(item=>at(item).property===track.property&&at(item).relative===track.relative);
 selectionNote(panel,'From / To · matching channel and value mode',peers,matching);
 function field(key,label,min,max,step){
  const rows=key==='from'||key==='to'?matching.map(at):records;
  const input=control(control(panel,'label',label),'input','');
  Object.assign(input,{type:'number',min,max,step,value:track[key],disabled:o.locked});
  markMixed(input,rows.map(t=>t[key]));
  input.onchange=()=>{
   if(!Number.isFinite(input.valueAsNumber)){input.value=track[key];return}
   const value=clamp(input.valueAsNumber,min,max);input.value=value;
   mutate(()=>{for(const t of rows)t[key]=value})
  }
 }
 for(const key of ['from','to'])field(key,key==='from'?'From':'To',track.relative?-1e5:p.min,track.relative?1e5:p.max,track.property.startsWith('scale')?objectScale.min:.1);
 field('delay','Delay (s)',0,3600,.05);field('duration','Duration (s)',.01,3600,.05);
 if(valid){
  const base=p.read(target);
  const limits=[p.min,p.max].map(v=>+(v-(track.relative?base:0)).toFixed(3));
  control(panel,'small',track.relative?'Offsets from the starting value ('+ +base.toFixed(3)+').':'Absolute values in scene units.');
  if([track.from,track.to].some(v=>v<limits[0]||v>limits[1]))
   control(panel,'small','Output limited to '+p.min+' through '+p.max+'.')
 }
 if(tracks.some(t=>t!==track&&t.enabled&&t.property===track.property&&t.target===track.target))
  control(panel,'small','Shared property. The last started track in list order takes priority.');
 action(panel,'Edit curves…',()=>{
  const definitions=Object.fromEntries(tracks.map(t=>[t.id,{...api.defaultCurve,title:title(t)}]));
  openCurveEditor(o,'propertyAnimation',definitions,track.id,previewPropertyTrack,targets)
 }).className='on';
 const bar=control(panel,'div','');bar.className='line';
 const play=action(bar,'Preview',()=>api.togglePreview(o));
 action(bar,'Stop',()=>{api.clearPreview();sync()});
 const clock=control(bar,'output','');
 const scrub=control(panel,'input','');
 Object.assign(scrub,{type:'range',min:0,max:api.duration(data),step:'any',disabled:o.locked||!data.enabled||!api.duration(data)});
 scrub.setAttribute('aria-label','Preview all tracks');
 play.disabled=scrub.disabled;
 scrub.oninput=()=>api.scrub(o,+scrub.value);
 function sync(){
  const current=api.preview?.o===o?api.preview:null;
  play.textContent=current?.playing?'Pause':'Preview';
  const seconds=current?.seconds??0;
  scrub.value=seconds;clock.textContent=seconds.toFixed(2)+' s'
 }
 panel.syncPlayback=sync;sync();
 control(panel,'small','Visual motion only. Colliders and navigation stay at the authored pose.');
 action(panel,'Remove Property Animation',()=>mutate(()=>{for(const item of targets)delete item.components.propertyAnimation})).className='danger'
}
