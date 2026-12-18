'use strict';
const dataDesigner=(()=>{
 function place(kind){
  if(mode!=='edit'||scene.objects.length>=1990)return toast('Stop simulation or check the scene limit');
  if(!Object.hasOwn(dataAssetTypes(),kind))return;
  const o=entity('empty');
  o.name='New '+dataAssetTypes()[kind].title;
  o.components.dataAsset=newDataAsset(kind);
  show(o);mutate(()=>{scene.objects.push(o);selection=[o.id]})
 }
 function show(o){
  $('#find').value='';window.editorDocks?.open('left');window.editorDocks?.open('right');
  revealBranch(o);
  requestAnimationFrame(()=>{
   if(selected()?.id===o.id)$('#hierarchy [data-object="'+CSS.escape(o.id)+'"]')?.scrollIntoView({block:'nearest'})
  })
 }
 function tiles(tile){
  for(const [kind,spec] of Object.entries(dataAssetTypes())){
   tile('+ '+spec.title,'preset','Data Assets',()=>place(kind),'new-data:'+kind)
  }
 }
 function thumbnail(canvas,data){
  const paint=dataAssetTypes()[data.kind]?.preview;
  if(!paint)return;
  const card=document.createElement('canvas');card.width=120;card.height=168;
  try{
   if(paint(card,data)){
    const ctx=canvas.getContext('2d');
    ctx.clearRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(card,(canvas.width-80)/2,3,80,112)
   }
  }catch(error){console.warn('Data asset thumbnail unavailable',error)}
 }
 function sources(f){
  return [...templates.values()].filter(t=>!f.component||
   (t.members.length===1&&t.members[0].components[f.component]))
 }
 function inspect(o,el,targets=[o]){
  const data=o.components.dataAsset,spec=dataAssetTypes()[data.kind];
  const box=control(el,'div','');box.className='componentFields dataFields';
  control(box,'h4',spec.title);
  control(box,'small',o.prefab?'Editing this instance. Apply to linked updates its source.':'Save as data asset to reuse this instance in Content.');
  const locked=o.locked||mode!=='edit';
  function edit(change){
   if(locked)return;
   const records=targets.map(item=>copy(item.components.dataAsset));
   try{for(const next of records){change(next);validateDataAsset(next)}}catch(error){toast(error.message);return properties()}
   if(records.some((next,i)=>!equalSetting(targets[i].components.dataAsset,next)))mutate(()=>targets.forEach((item,i)=>item.components.dataAsset=records[i]))
  }
  function dropZone(zone,available,pick){
   if(locked)return;
   zone.ondragover=e=>{e.preventDefault();zone.classList.add('dataHover')};
   zone.ondragleave=()=>zone.classList.remove('dataHover');
   zone.ondrop=e=>{
    e.preventDefault();e.stopPropagation();zone.classList.remove('dataHover');
    const value=e.dataTransfer.getData('text/plain');
    const source=available.find(t=>'prefab:'+t.name===value);
    if(source)pick(source.assetId);else toast('Choose a compatible prefab')
   }
  }
  if(spec.preview){
   const canvas=control(box,'canvas','');canvas.width=240;canvas.height=336;
   canvas.className='dataPortrait';
   try{if(!spec.preview(canvas,data))canvas.remove()}catch{canvas.remove()}
  }
  for(const [key,f] of Object.entries(spec.fields)){
   const value=data[key],set=v=>edit(next=>next[key]=v);
   if(f.type==='list'&&targets.some(item=>!equalSetting(item.components.dataAsset[key],value))){
    control(box,'small',f.label+' · different lists. Choose Edit one to change a list.');continue
   }
   let input;
   if(f.type==='list'||f.type==='reference'){
    const available=sources(f),names=new Map(available.map(t=>[t.assetId,t.name]));
    if(f.type==='reference'){
     if(value&&!names.has(value))names.set(value,'Missing / '+value);
     input=choice(box,f.label,[['','Unassigned'],...names],value,set,locked);
     dropZone(input.parentNode,available,set)
    }else{
     const group=control(box,'div','');group.className='dataList';
     const count=value.reduce((sum,r)=>sum+r.count,0);
     control(group,'strong',f.label+'  '+count+(f.total?' / '+f.total:''));
     control(group,'small','Drop a prefab here or choose below.');
     function add(id){
      if(!id)return;
      const row=value.find(r=>r.id===id);
      if(row&&row.count>=(f.maxCount??999))return toast('Quantity limit reached');
      edit(next=>{if(row)next[key].find(r=>r.id===id).count++;else next[key].push({id,count:1})})
     }
     dropZone(group,available,add);
     for(const [i,row] of value.entries()){
      const line=control(group,'div','');line.className='dataEntry';
      const title=names.get(row.id)||'Missing / '+row.id;
      const label=control(line,'span',title);label.title=title;
      if(!names.has(row.id))label.className='dataIssue';
      const n=control(line,'input','');
      Object.assign(n,{type:'number',value:row.count,min:1,max:f.maxCount??999,step:1,disabled:locked});
      n.setAttribute('aria-label',title+' quantity');
      n.onchange=()=>edit(next=>next[key][i].count=clamp(Math.round(n.valueAsNumber||1),1,+n.max));
      const up=action(line,'↑',()=>edit(next=>next[key].splice(i-1,0,next[key].splice(i,1)[0])));
      up.disabled=locked||!i;up.title='Move '+title+' up';
      const remove=action(line,'×',()=>edit(next=>next[key].splice(i,1)));
      remove.disabled=locked;remove.title='Remove '+title
     }
     const picker=choice(group,'Add',[['','Choose prefab…'],...names],'',id=>{picker.value='';add(id)},locked);
     continue
    }
   }else if(f.type==='choice'){
    input=choice(box,f.label,f.options.map(v=>[v,v]),value,set,locked)
   }else{
    input=control(control(box,'label',f.label),'input','');input.disabled=locked;
    if(f.type==='number'){
     Object.assign(input,{type:'number',min:f.min,max:f.max,step:f.step??1,value});
     input.onchange=()=>{
      const n=input.valueAsNumber;
      if(!Number.isFinite(n)){input.value=value;return}
      input.value=clamp(f.integer?Math.round(n):n,f.min,f.max);set(+input.value)
     }
    }else if(f.type==='boolean'){
     input.type='checkbox';input.checked=value;input.onchange=()=>set(input.checked)
    }else{
     input.maxLength=f.length??180;input.value=value;input.onchange=()=>set(input.value.trim())
    }
   }
   input.dataset.setting='dataAsset/'+key;
   if(targets.length>1)markMixed(input,targets.map(item=>item.components.dataAsset[key]))
  }
  if(selection.length>1)return;
  if(spec.issue){
   let issue;
   try{issue=spec.issue(data)}catch(error){issue=error.message}
   const status=control(box,'small',issue||'Ready for Play');status.className=issue?'dataIssue':'dataReady'
  }
  const blocked=new Set(family([o]));
  choice(box,'Parent',[['','Scene root'],...scene.objects.filter(p=>p.type==='empty'&&!p.components.dataAsset&&!p.components.screenUI&&!blocked.has(p)).map(p=>[p.id,p.name])],o.parent||'',v=>reparent(o,byObject(v)),locked)
 }
 // Data assets have no world position. Accept placement in either workspace.
 window.addEventListener('DOMContentLoaded',()=>{
  for(const zone of [$('#view'),$('#hierarchy')]){
   zone.addEventListener('dragover',e=>{
    if(e.dataTransfer.types.includes('application/x-ivy-data')){e.preventDefault();e.dataTransfer.dropEffect='copy'}
   },true);
   zone.addEventListener('drop',e=>{
    const tag=e.dataTransfer.getData('application/x-ivy-data');
    if(!tag)return;
    e.preventDefault();e.stopPropagation();
    if(tag.startsWith('new-data:'))return place(tag.slice(9));
    const template=templates.get(tag.slice(7));
    if(template?.members?.[0]?.components?.dataAsset)instantiate(template,[0,0,0])
   },true)
  }
 });
 return {place,show,tiles,inspect,thumbnail}
})();
