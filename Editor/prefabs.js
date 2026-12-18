'use strict';
// Map instances remain fully usable when their source project is offline.
// Compare the last inherited values with the live values before taking a new revision.
const assetRecord=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
function equalSetting(a,b){
 if(a===b)return true;
 if(typeof a==='number'&&typeof b==='number')return Math.abs(a-b)<1e-6;
 if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
 const keys=Object.keys(a);
 return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&equalSetting(a[k],b[k]))
}
function inheritSettings(base,live,next,rows=null,path='',reset=null){
 if(equalSetting(base,live))return copy(next);
 if(!rows&&equalSetting(base,next))return copy(live);
 if([base,live,next].every(assetRecord)){
  // Detaching an ability freezes this copy even as its former source changes.
  if(!rows&&base.link?.id&&!live.link&&base.id===live.id)return copy(live);
  const out={};
  for(const k of new Set([...Object.keys(base),...Object.keys(live),...Object.keys(next)])){
   if(['__proto__','constructor','prototype'].includes(k))continue;
   const val=inheritSettings(base[k],live[k],next[k],rows,path?path+' / '+k:k,()=>{
    if(Object.hasOwn(base,k))live[k]=copy(base[k]);else delete live[k]
   });
   if(val!==undefined)out[k]=val
  }
  return out
 }
 if([base,live,next].every(a=>Array.isArray(a)&&a.every(v=>v&&typeof v.id==='string'))){
  const [before,current,after]=[base,live,next].map(a=>new Map(a.map(v=>[v.id,v])));
  const reordered=!equalSetting([...before.keys()],[...current.keys()]);
  if(rows&&reordered)rows.push({path:path+' / membership and order',reset:()=>{
   live.splice(0,live.length,...base.map(v=>current.get(v.id)||copy(v)))
  }});
  const ids=reordered?new Set([...current.keys(),...after.keys()]):new Set([...after.keys(),...current.keys()]);
  const out=[];
  for(const id of ids){
   const b=before.get(id),v=current.get(id),n=after.get(id);
   if(!v&&b)continue;
   if(v&&b&&n)out.push(inheritSettings(b,v,n,rows,path+' / '+(v.name||id)));
   else if(n||v&&!equalSetting(b,v))out.push(copy(v||n))
  }
  return out
 }
 if(rows&&reset)rows.push({path,reset,live,base});
 return copy(live)
}
function overrideList(el,rows,change){
 if(!rows.length)return;
 const panel=control(el,'details','');panel.className='animSection';
 control(panel,'summary',rows.length+' local override'+(rows.length===1?'':'s'));
 const show=v=>v===undefined?'unset':Array.isArray(v)?v.length+' entries':assetRecord(v)?'component':String(v);
 for(const r of rows){
  const line=control(panel,'div','');line.className='overrideRow';
  const label=control(line,'span',r.path.replaceAll('components / ','').replaceAll('abilities / items / ',''));
  if(r.live!==undefined||r.base!==undefined)control(label,'small',show(r.live)+' → '+show(r.base));
  const b=action(line,'↶',()=>change(r.reset));b.title='Reset '+r.path+' to inherited value';b.setAttribute('aria-label',b.title)
 }
}
function linkedAsset(collection,id,name){
 if(!id)return collection.get(name);
 const direct=collection.get(name);
 return direct?.assetId===id?direct:[...collection.values()].find(v=>v.assetId===id)
}
function prefabSource(root){return linkedAsset(templates,root.prefabLink?.id,root.prefab)}
function prefabFamily(root,all=scene.objects){
 return family([root],all)
}
function offsetLayout(o,dx,dz){
 for(const row of o.type==='spline'?o.points:o.type==='foliage'?o.instances:[]){
  row[0]+=dx;row[1]+=dz
 }
}
function assembly(root,name,previous){
 const objects=prefabFamily(root),members=copy(objects),used=new Set();
 const keys=members.map((o,i)=>{
  let id=i===0?previous?.members?.[0].id:o.prefabPart;
  if(!id||used.has(id))id=newId();
  used.add(id);return id
 });
 delete members[0].parent;
 const ids=new Set(objects.map(o=>o.id));
 for(const [i,o] of members.entries()){
  o.id=keys[i];
  delete o.prefab;delete o.prefabLink;delete o.prefabPart;
  o.pos=sub(o.pos,root.pos);offsetLayout(o,-root.pos[0],-root.pos[2]);
  // External targets belong to the placing scene. Empty means unassigned, null means self.
  for(const t of o.components.propertyAnimation?.tracks||[])if(t.target&&!ids.has(t.target))t.target='';
  const follower=o.components.splineFollower;
  const ui=o.components.screenUI;
  if(ui&&!ids.has(ui.target))ui.target='';
  const camera=o.components.cinematicCamera;
  if(camera)for(const key of ['source','focusTarget'])if(!ids.has(camera[key]))camera[key]='';
  if(follower&&!ids.has(follower.path))follower.path='';
  if(o.type==='target'){
   delete o.patrolSpline;o.useAllWaypoints=false;
   o.routeIds=(o.routeIds||[]).filter(id=>ids.has(id));
   if(o.pointPauses)o.pointPauses=o.pointPauses.filter(p=>ids.has(p.waypoint))
  }
 }
 remapParents(objects,members);
 return {type:root.type,name,version:3,assetId:previous?.assetId||newId(),members}
}
function registerTemplate(t){
 if(t.version!==3||!safeName(t.name))throw Error('Invalid prefab name');
 t.assetId??='legacy-'+t.name;
 if(!t.members){
  const legacy={...t,id:t.id||newId()};delete legacy.assetId;delete legacy.version;
  t.members=[legacy]
 }
 if(!Array.isArray(t.members)||!t.members.length||t.members[0].type!==t.type||t.members[0].parent||typeof t.assetId!=='string')throw Error('Invalid prefab root');
 for(const m of t.members){
  delete m.prefab;delete m.prefabPart;delete m.prefabLink
 }
 validate({...frostvale,worldVersion:1,lightingVersion:2,foliageVersion:1,objects:t.members});
 t.type=t.members[0].type;
 if(family([t.members[0]],t.members).length!==t.members.length)throw Error('Disconnected prefab members');
 templates.set(t.name,t)
}
function projectMembers(members,ids,existing,pt){
 const result=copy(members),origin=copy(result[0]),root=result[0];
 for(const o of result){
  o.prefabPart=o.id;
  if(!ids.has(o.id))ids.set(o.id,newId());
  o.id=ids.get(o.id)
 }
 remapParents(members,result);
 if(existing){
  for(const k of ['name','rot','scale','locked','parent','scaleLocked']){
   if(k==='rot'&&isSun(root))continue;
   if(Object.hasOwn(existing,k))root[k]=copy(existing[k]);else delete root[k]
  }
 }
 root.pos=[...pt];offsetLayout(root,pt[0]-origin.pos[0],pt[2]-origin.pos[2]);
 for(const child of result.slice(1))relativePose(child,origin,root);
 return result
}
function linkMembers(objects,t){
 objects[0].prefab=t.name;
 objects[0].prefabLink={id:t.assetId,base:copy(t.members)};
 objects.forEach((o,i)=>o.prefabPart=t.members[i].id)
}
function prefabContext(root,all){
 const objects=prefabFamily(root,all),template=prefabSource(root);
 if(!template?.members||template.type!==root.type)return null;
 const old=root.prefabLink?.base||template.members;
 if(!Array.isArray(old)||!old.length||old[0]?.type!==root.type)return null;
 const ids=new Map([[old[0].id,root.id],[template.members[0].id,root.id]]);
 for(const [i,o] of objects.entries()){
  if(!i)continue;
  const key=o.prefabPart||(!root.prefabLink&&old[i]?.type===o.type?old[i].id:null);
  if(key&&!ids.has(key))ids.set(key,o.id)
 }
 const before=projectMembers(old,ids,root,root.pos),next=projectMembers(template.members,ids,root,root.pos);
 const previous=new Map(before.map(v=>[v.id,v])),current=new Map(objects.map(v=>[v.id,v]));
 const inheritedIds=new Set([...ids.values()]);
 for(const member of [...before,...next]){
  const live=current.get(member.id);
  resolveAbilities(member);
  if(!live)continue;
  member.locked=live.locked;
  const external=live.components.splineFollower?.path;
  const target=live.components.screenUI?.target;
  for(const key of ['source','focusTarget']){
   const ref=live.components.cinematicCamera?.[key];
   if(member.components.cinematicCamera?.[key]===''&&ref&&!objects.some(o=>o.id===ref))member.components.cinematicCamera[key]=ref
  }
  if(member.components.screenUI?.target===''&&target&&!objects.some(o=>o.id===target))member.components.screenUI.target=target;
  if(member.components.splineFollower?.path===''&&external&&!objects.some(o=>o.id===external))member.components.splineFollower.path=external;
  for(const track of member.components.propertyAnimation?.tracks||[]){
   const currentTrack=live.components.propertyAnimation?.tracks.find(t=>t.id===track.id);
   if(track.target===''&&currentTrack?.target&&!objects.some(o=>o.id===currentTrack.target))track.target=currentTrack.target
  }
  if(live.type==='target'&&(live.patrolSpline||live.useAllWaypoints||live.routeIds?.some(id=>!inheritedIds.has(id)))){
   for(const key of ['patrolSpline','routeIds','pointPauses','useAllWaypoints']){
    if(Object.hasOwn(live,key))member[key]=copy(live[key]);else delete member[key]
   }
  }
 }
 return {objects,template,previous,current,next}
}
function instanceView(o,base){
 const v={...o};delete v.prefabLink;delete v.prefab;
 v.prefabPart=base.prefabPart;return v
}
function prefabChanges(context){
 const {objects,previous}=context,rows=[];
 for(const o of objects){
  const base=previous.get(o.id);
  if(!base)continue;
  const live=instanceView(o,base),fields=[];
  inheritSettings(base,live,base,fields,objects.length>1?o.name:'');
  for(const r of fields){
   const reset=r.reset;
   r.reset=()=>{
    reset();
    for(const k of Object.keys(o))if(!['prefabLink','prefab'].includes(k)&&!Object.hasOwn(live,k))delete o[k];
    Object.assign(o,live)
   };
   r.owner=o.id;rows.push(r)
  }
 }
 return rows
}


function syncPrefab(map,root,revert=false){
 const source=prefabSource(root);
 if(!source||!revert&&root.prefab===source.name&&equalSetting(root.prefabLink?.base,source.members))return;
 const context=prefabContext(root,map.objects);
 if(!context)return;
 const {objects,template,previous,current,next}=context;
 if(objects.some(o=>o.locked))return;
 const keep=new Map();
 for(const member of next){
  const live=current.get(member.id),base=previous.get(member.id);
  if(!revert&&base&&!live)continue;
  const merged=revert||!base||!live?member:inheritSettings(base,instanceView(live,base),member);
  keep.set(member.id,merged)
 }
 if(!revert){
  // Preserve local additions and edited children removed from the source.
  for(const live of objects){
   if(keep.has(live.id))continue;
   const base=previous.get(live.id);
   if(!base||!equalSetting(base,instanceView(live,base))){
    const local=copy(live);delete local.prefabPart;keep.set(local.id,local)
   }
  }
 }
 for(const v of keep.values()){
  if(v!==keep.get(root.id)&&!keep.has(v.parent))v.parent=root.id;
 }
 const result=keep.get(root.id);
 result.prefab=template.name;result.prefabLink={id:template.assetId,base:copy(template.members)};
 const removed=new Set(objects);
 const output=[];
 for(const old of map.objects){
  if(!removed.has(old))output.push(old);
  else if(keep.has(old.id)){output.push(keep.get(old.id));keep.delete(old.id)}
 }
 map.objects=[...output,...keep.values()]
}
function editLinked(fn){
 if(mode!=='edit')return toast('Stop simulation before editing links');
 const before=copy(scene);
 try{
  fn();validate(scene);rebuild();scene.objects.filter(actor).forEach(putActor);commit(before);refresh();
  return true
 }catch(e){
  scene=before;rebuild();refresh();toast('Change cancelled · '+e.message);return false
 }
}
function instantiate(template,pt,uiPlacement=null){
 if(mode!=='edit')return toast('Stop simulation before placing a prefab');
 const singleton=[...worldTypes,...lightingTypes,'player'].includes(template.type);
 const existing=singleton?spawn(template.type):null;
 if(existing?.locked)return toast('Unlock '+existing.name+' first');
 if(existing&&!confirm('Apply '+template.name+' to the existing '+existing.name+'? Its placement stays in the map.'))return;
 const settings=worldTypes.includes(template.type)||['skylight','postprocess'].includes(template.type);
 if(template.members[0].components.dataAsset)pt=[0,0,0];
 if(settings||existing)pt=existing?.pos||[0,0,0];
 if(!pt)return toast('Aim at the ground within the playable area');
 editLinked(()=>{
  const ids=new Map();
  if(existing)ids.set(template.members[0].id,existing.id);
  const members=projectMembers(template.members,ids,existing,pt);
  if(existing)scene.objects=scene.objects.filter(o=>o!==existing);
  else members[0].name=template.name;
  linkMembers(members,template);
  if(members[0].components.dataAsset)dataDesigner.show(members[0]);
  if(uiPlacement){
   const root=members[0],ui=root.components.screenUI;
   if(uiPlacement.parent)root.parent=uiPlacement.parent.id;
   if(uiPlacement.offset&&ui.kind!=='Canvas'){
    Object.assign(ui,{anchor:'Center',pivotX:50,pivotY:50},uiPlacement.offset)
   }
   $('#find').value='';revealBranch(root)
  }
  for(const member of members)resolveAbilities(member);
  scene.objects.push(...members);selection=[members[0].id]
 })
}
async function saveAssembly(o,name,apply){
 if(mode!=='edit'||o.locked)return;
 const previous=apply?prefabSource(o):templates.get(name);
 if(previous&&(previous.type!==o.type||previous.members[0].components.dataAsset?.kind!==o.components.dataAsset?.kind))return toast('Use a different name for a different root type');
 const objects=prefabFamily(o);
 if(objects.some(v=>v.locked))return toast('Unlock the assembly first');
 if(objects.slice(1).some(v=>v.prefab))return toast('Unpack nested prefab roots before saving the assembly');
 if(apply&&!confirm('Publish this assembly to '+name+'? Other instances retain local overrides.'))return;
 const template=assembly(o,name,previous);
 const json=JSON.stringify(template,null,2);
 if(new Blob([json]).size>8*1024*1024)return toast('Prefab exceeds the 8 MB project limit');
 const original=templates.get(name);
 const ok=editLinked(()=>{
  registerTemplate(template);linkMembers(objects,template);
  for(const root of [...scene.objects]){
   if(root!==o&&root.prefab&&prefabSource(root)===template)syncPrefab(scene,root)
  }
 });
 if(!ok){
  if(original)templates.set(name,original);else templates.delete(name);
  refresh();return
 }
 storeAssets();folder=o.components.dataAsset?'Data Assets':'Prefabs';library();
 if(projectDir)try{await writeContent('Prefabs',name+'.prefab.json',json)}catch(e){toast('Browser copy only · '+e.message)}
}
function componentSources(key,type){
 return [...templates.values()].filter(t=>(!type||t.type===type)&&t.members?.length===1&&Object.hasOwn(t.members[0].components,key))
}
// Trusted gameplay gets detached values, never the mutable editor template.
function prefabComponents(key,type){
 return componentSources(key,type).map(t=>({id:t.assetId,name:t.name,data:copy(t.members[0].components[key])}))
}
// Rebind a single-part linked asset without replacing the scene object or its placement.
function linkedComponentPicker(o,key,el,targets=[o]){
 if(mode!=='edit')return;
 const eligible=targets.filter(item=>item.prefab&&prefabFamily(item).length===1);
 for(const type of new Set(eligible.map(item=>item.type))){
  const owners=eligible.filter(item=>item.type===type),sources=componentSources(key,type);
  const label=targets.length===1?'Prefab':'Prefab · '+catalog[type][0];
  selectionNote(el,label,targets,owners);
  const input=choice(el,label,sources.map(t=>[t.assetId,t.name]),owners[0].prefabLink?.id,id=>{
   const t=sources.find(v=>v.assetId===id);
   if(!t||!confirm('Replace '+owners.length+' prefab instance(s) and their local settings? Placement and scene references stay intact.'))return refresh();
   editLinked(()=>{
    for(const item of owners){
     const members=projectMembers(t.members,new Map([[t.members[0].id,item.id]]),item,item.pos);
     if(item.name===item.prefab)members[0].name=t.name;
     linkMembers(members,t);scene.objects[scene.objects.indexOf(item)]=members[0]
    }
   })
  },o.locked);
  markMixed(input,owners.map(item=>item.prefabLink?.id))
 }
}
function prefabInspector(o,el){
 if(mode!=='edit')return;
 const panel=control(el,'div','');panel.className='componentFields prefabPanel';
 if(!el.querySelector('#makePrefab'))action(panel,'Save as prefab…',makePrefab).disabled=o.locked;
 let root=o;
 while(!root.prefab&&root.parent)root=byObject(root.parent);
 if(!root.prefab)return;
 if(root!==o){
  action(panel,'Prefab root · '+root.name,()=>selectObject(root.id));return
 }
 control(panel,'h4','Linked · '+o.prefab);
 const ctx=prefabContext(o,scene.objects);
 if(!ctx)control(panel,'small','Source unavailable. The saved instance stays in the map.');
 else{
  const locked=ctx.objects.some(v=>v.locked);
  if(locked)control(panel,'small','Unlock the assembly to update it.');
  else{
   const rows=prefabChanges(ctx);
   overrideList(panel,rows,fn=>editLinked(fn));
   for(const input of el.querySelectorAll('[data-setting]')){
    const key='components / '+input.dataset.setting.replace('/',' / ');
    const row=rows.find(r=>r.owner===o.id&&(r.path===key||r.path.endsWith(' / '+key)));
    if(!row)continue;
    const b=action(input.parentNode,'↶',()=>editLinked(row.reset));
    b.type='button';b.className='resetSetting';b.title='Reset to '+String(row.base)
   }
   const added=ctx.objects.filter(v=>!ctx.previous.has(v.id)).length;
   const removed=[...ctx.previous.keys()].filter(id=>!ctx.current.has(id)).length;
   if(added||removed)control(panel,'small',added+' local additions · '+removed+' removed members');
   action(panel,'Apply to linked',()=>saveAssembly(o,ctx.template.name,true));
   action(panel,'Revert overrides',()=>{
    if((added||removed)&&!confirm('Restore the source hierarchy and discard local changes?'))return;
    editLinked(()=>syncPrefab(scene,o,true))
   });
   if(!equalSetting(o.prefabLink?.base,ctx.template.members))action(panel,'Update from source',()=>editLinked(()=>syncPrefab(scene,o)))
  }
 }
 action(panel,'Unpack',()=>editLinked(()=>{
  delete o.prefab;delete o.prefabLink;
  for(const member of prefabFamily(o))delete member.prefabPart
 })).disabled=o.locked
}

function abilityValues(item){
 const out=copy(item);delete out.link;delete out.id;return out
}
function abilityLink(data){
 return {id:data.assetId,name:data.name,base:abilityValues(data.item),events:copy(data.events),custom:copy(data.custom)}
}
function inheritDependencies(cfg,link,data){
 for(const field of ['events','custom']){
  const prev=link[field]||[],next=data[field];
  if(!prev.length&&!next.length)continue;
  const list=cfg[field]??=[];
  const key=v=>field==='events'?JSON.stringify([v.clip,v.name]):v.name;
  const groups=new Set([...prev,...next].map(key));
  for(const group of groups){
   const match=v=>key(v)===group;
   const old=prev.filter(match),fresh=next.filter(match);
   if(equalSetting(old,fresh)||!equalSetting(old,list.filter(match)))continue;
   for(let i=list.length-1;i>=0;i--)if(match(list[i]))list.splice(i,1);
   list.push(...copy(fresh))
  }
  if(field==='events')list.sort((a,b)=>a.phase-b.phase)
 }
}
function resolveAbilities(o){
 if(!actor(o))return;
 const cfg=o.components.animator,items=o.components.abilities?.items||[];
 for(const [i,a] of items.entries()){
  if(!a.link?.id)continue;
  const source=linkedAsset(abilityAssets,a.link.id,a.link.name);
  if(!source)continue;
  const link=abilityLink(source);
  if(equalSetting(a.link,link))continue;
  const merged=inheritSettings(a.link.base,abilityValues(a),link.base);
  inheritDependencies(cfg,a.link,source);
  if(o.type==='target'&&(attackInputs.includes(merged.trigger)||merged.trigger.startsWith('Key'))||
    o.type==='player'&&merged.trigger==='AI state'||o.components.combat?.ability===a.id)merged.trigger='Manual';
  items[i]={...merged,id:a.id,link}
 }
}
function abilityLinkInspector(o,panel,a){
 if(!a.link)return;
 const source=linkedAsset(abilityAssets,a.link.id,a.link.name);
 control(panel,'small',(source?'Linked · ':'Source unavailable · ')+a.link.name);
 const rows=[],live=abilityValues(a);
 inheritSettings(a.link.base,live,a.link.base,rows);
 function setValues(values){
  for(const k of Object.keys(a))if(k!=='id'&&k!=='link')delete a[k];
  Object.assign(a,copy(values));
  if(o.type==='target'&&(attackInputs.includes(a.trigger)||a.trigger.startsWith('Key'))||
   o.type==='player'&&a.trigger==='AI state'||o.components.combat?.ability===a.id)a.trigger='Manual'
 }
 overrideList(panel,rows,fn=>editLinked(()=>{fn();setValues(live)}));
 if(source){
  if(!equalSetting(a.link,abilityLink(source)))action(panel,'Update from ability asset',()=>editLinked(()=>resolveAbilities(o)));
  action(panel,'Apply to ability asset',()=>saveAbilityAsset(o,a,source.name));
  if(rows.length)action(panel,'Reset ability overrides',()=>editLinked(()=>setValues(a.link.base)))
 }
 action(panel,'Make independent copy',()=>editLinked(()=>delete a.link))
}
function resolveLibrary(map){
 for(const o of map.objects)if(!o.locked)resolveAbilities(o);
 for(const root of [...map.objects]){
  if(root.prefab&&map.objects.includes(root))syncPrefab(map,root)
 }
 validate(map)
}
function refreshLinkedScene(){
 if((mode!=='edit'&&!playOnly)||!scene.objects.some(o=>o.prefab||o.components.abilities?.items?.some(a=>a.link)))return;
 const draft=copy(scene);
 try{
  resolveLibrary(draft);
  if(equalSetting(scene,draft))return;
  scene=draft;rebuild();reset();revision++;refresh()
 }catch(e){toast('Kept saved values · '+e.message)}
}
