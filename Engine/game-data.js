'use strict';
// The gameplay feedback label is hidden in Edit. Keep the first failure visible
// even if later scripts fail while trying to use the missing scene.
const startupDiagnostics=(()=>{
 let failed=false;
 function show(title,detail){
  const panel=document.createElement('dialog');
  panel.setAttribute('aria-label',title);
  panel.style.cssText='width:min(480px,80vw);padding:24px;color:#edf5fa;background:#16202a;border:1px solid #627384;border-radius:10px';
  const heading=document.createElement('h2'),body=document.createElement('p'),close=document.createElement('button');
  heading.textContent=title;body.textContent=detail;
  body.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;user-select:text;line-height:1.5';
  close.textContent='Dismiss';close.onclick=()=>panel.close();
  panel.onclose=()=>panel.remove();
  panel.append(heading,body,close);document.body.append(panel);panel.showModal()
 }
 function report(event){
  if(failed)return;
  if(event.type==='error'&&event.target!==window&&event.target?.tagName!=='SCRIPT')return;
  failed=true;
  const error=event.error||event.reason;
  const detail=error?.message||event.message||String(error||'Could not load '+event.target.src);
  const file=event.filename?.split('/').pop();
  show('Ivy startup error',detail+(file?'\n'+file+' · line '+event.lineno:'')+'\n\nCorrect the reported issue and reload the page.')
 }
 window.addEventListener('error',report,true);
 window.addEventListener('unhandledrejection',report);
 return {
  scene(error){report({error})},
  draft(error){
   if(!failed)show('Local draft could not open',error.message+'\n\nIvy opened the startup scene instead. Editing it can replace the local draft.')
  },
  finish(){
   window.removeEventListener('error',report,true);
   window.removeEventListener('unhandledrejection',report)
  }
 }
})();
// Positive axes keep inverse transforms defined for normals, paths and parenting.
const objectScale=Object.freeze({
 min:.001,max:30,foliageMax:10,
 limit(value){return Math.min(this.max,Math.max(this.min,value))},
 ratio(factor,values){
  return Math.min(this.max/Math.max(...values),Math.max(this.min/Math.min(...values),factor))
 }
});
// Trusted project APIs. Every Play session owns its data and subscriptions.
function createDataSet(records){
 const rows=new Map();
 function freeze(value){
  if(value&&typeof value==='object'&&!Object.isFrozen(value)){
   Object.freeze(value);
   for(const child of Object.values(value))freeze(child)
  }
  return value
 }
 for(const {id,data} of records){
  if(typeof id!=='string'||!id||rows.has(id))throw Error('Invalid or duplicate data ID '+id);
  rows.set(id,freeze(structuredClone(data)))
 }
 return Object.freeze({
  size:rows.size,has:id=>rows.has(id),get:id=>rows.get(id),keys:()=>rows.keys(),
  query(predicate=()=>true){return Array.from(rows.keys()).filter(id=>predicate(rows.get(id),id))}
 })
}

// Synchronous, ordered dispatch. Changes to subscriptions apply on the next emit.
function createEventManager(){
 const listeners=new Map();
 return {
  on(type,fn){
   if(typeof fn!=='function')throw Error('Event listener must be a function');
   const list=listeners.get(type)??new Set();
   listeners.set(type,list);list.add(fn);
   return ()=>list.delete(fn)
  },
  emit(type,payload){
   for(const fn of [...(listeners.get(type)??[])])fn(payload)
  },
  clear(){listeners.clear()}
 }
}

// JSON profiles are separate from editor drafts. Projects own schema migrations.
function gameSaveSlot(name,version){
 if(!/^[a-z0-9_-]+$/i.test(name)||!Number.isInteger(version)||version<1)throw Error('Invalid save slot');
 const scope=window.ivyManifest?.id||storageScope||game.name;
 const key='ivy.profile.'+encodeURIComponent(scope)+'.'+name;
 return {
  read(){
   const raw=localStorage.getItem(key);
   if(raw===null)return null;
   const saved=JSON.parse(raw);
   if(saved?.version!==version||!Object.hasOwn(saved,'data'))throw Error('Unsupported save version');
   return saved.data
  },
  write(data){localStorage.setItem(key,JSON.stringify({version,data}))}
 }
}

// Data-only prefabs use the same linked source, scene overrides and browser storage
// as mesh prefabs. Only trusted project code supplies schema and preview callbacks.
function dataAssetTypes(){
 return {collection:{title:'Collection',fields:{
  description:{label:'Description',type:'text',initial:'New collection'},
  items:{label:'Prefabs',type:'list',maxCount:999}
 }},...game.dataAssetTypes}
}
function newDataAsset(kind){
 const fields=dataAssetTypes()[kind].fields;
 return {kind,...Object.fromEntries(Object.entries(fields).map(([key,f])=>
  [key,f.type==='list'?[]:f.initial??f.options?.[0]??'']))}
}
function validateDataAsset(data){
 const schemas=dataAssetTypes();
 if(!Object.hasOwn(schemas,data.kind))throw Error('Unavailable data asset type '+data.kind);
 const id=s=>typeof s==='string'&&s.length>0&&s.length<=256;
 for(const [key,f] of Object.entries(schemas[data.kind].fields)){
  // Only explicitly versioned additions inherit their authored initial value.
  // Never repair an existing value silently, including zero or false.
  if(!Object.hasOwn(data,key)&&schemas[data.kind].defaultMissing?.includes(key))
   data[key]=newDataAsset(data.kind)[key];
  const v=data[key];
  let valid=false;
  switch(f.type){
   case 'list':valid=Array.isArray(v)&&new Set(v.map(r=>r?.id)).size===v.length&&
    v.every(r=>id(r?.id)&&Number.isInteger(r.count)&&r.count>=1&&r.count<=(f.maxCount??999));break;
   case 'reference':valid=v===''||id(v);break;
   case 'text':valid=typeof v==='string'&&v.length<=(f.length??180);break;
   case 'number':valid=Number.isFinite(v)&&v>=f.min&&v<=f.max&&(!f.integer||Number.isInteger(v));break;
   case 'choice':valid=f.options.includes(v);break;
   case 'boolean':valid=typeof v==='boolean';break
  }
  if(!valid){
   const detail=!Object.hasOwn(data,key)?'missing':f.type==='number'?String(v)+' (expected '+f.min+' to '+f.max+')':'expected '+f.type;
   throw Error('Invalid data field '+f.label+' · '+detail)
  }
 }
}
// Visible instances supply encounter data. Keep identity per scene instance,
// even when two objects share a source asset.
function sceneDataAssets(kind){
 return scene.objects.filter(o=>o.components.dataAsset?.kind===kind&&!hiddenObjects.has(o))
  .map(o=>({id:o.id,name:o.name,data:structuredClone(o.components.dataAsset)}))
}
