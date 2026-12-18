'use strict';
// The screen pass owns DOM nodes, never serialized objects or renderer resources.
window.ivyUI=(()=>{
 let root=null,owner=null,phase='',entries=new Map();
 let dialog=null;
 const events=createEventManager(),values=new Map();
 const anchors=['Top left','Top','Top right','Left','Center','Right','Bottom left','Bottom','Bottom right'];
 function layout(el,d){
  const i=anchors.indexOf(d.anchor);
  Object.assign(el.style,{
   left:'calc('+i%3*50+'% + '+d.x+'px)',top:'calc('+Math.floor(i/3)*50+'% + '+d.y+'px)',
   transform:'translate(-'+d.pivotX+'%,-'+d.pivotY+'%)',
   width:d.width+'px',height:d.height+'px',zIndex:d.order,color:d.color,
   fontSize:d.fontSize+'px',textAlign:d.align.toLowerCase(),
   backgroundColor:d.kind==='Panel'||d.kind==='Button'||d.backdrop?d.tint:'transparent'
  })
 }
 function setText(key,value){
  values.set(key,String(value));
  for(const {d,label} of entries.values())if(label&&d.kind==='Text'&&d.binding===key){
   label.textContent=String(value);label.parentElement.classList.toggle('uiBlank',!label.textContent)
  }
 }
 function screenOf(o){
  while(o){
   if(o.components.screenUI?.kind==='Screen')return o;
   o=o.parent&&byObject(o.parent)
  }
  return null
 }
 function render(edit=false){
  if(!edit&&mode==='play'&&owner===scene&&phase===mode)return root;
  dialog?.remove();dialog=null;
  root?.remove();entries.clear();owner=scene;phase=mode;
  root=null;
  if(mode!=='play'){values.clear();if(!edit)return}
  const current=edit?screenOf(selected()):null;
  const nodes=scene.objects.filter(o=>{
   const d=o.components.screenUI;
   return d&&!hiddenObjects.has(o)&&(!edit||screenOf(o)===current)&&
    !(d.kind==='Button'&&d.click==='Screen action')
  });
  if(!nodes.length&&!edit)return;
  root=control($('#view'),'div','');root.className='screenPass'+(edit?' uiDesign':'');
  const lookup=new Map(nodes.map(o=>[o.id,o]));
  function mount(o){
   if(entries.has(o.id))return entries.get(o.id).el;
   const d=o.components.screenUI;
   const parent=lookup.get(o.parent);
   const host=parent&&!['Canvas','Screen'].includes(d.kind)?mount(parent):root;
   const el=control(host,!edit&&d.kind==='Button'?'button':'div','');
   el.className='screenItem ui'+d.kind;el.dataset.uiId=o.id;
   if(!edit)el.hidden=d.kind==='Screen'||!!d.startHidden;
   if(d.kind==='Canvas')el.style.zIndex=d.order;else layout(el,d);
   let label;
   if(d.kind==='Text'||d.kind==='Button'){
    label=control(el,'span',edit||d.kind==='Button'?d.text:values.get(d.binding)??d.text);
    if(d.kind==='Text'&&d.binding==='playback.status')el.classList.add('uiDuringPlayback');
    if(!edit&&d.kind==='Button')el.onclick=()=>{
     if(d.click==='Send event'){events.emit(d.binding,{id:o.id});return}
     const entry=entries.get(d.target);
     if(entry?.d.kind==='Screen'){
      const open=dialog?.id===d.target;
      if(open&&d.click==='Show'||!open&&d.click==='Hide')return;
      dialog?.remove();dialog=null;
      if(!open&&!root.querySelector('.ivyScreen')){
       dialog={id:d.target,remove:gameScreen({screen:d.target,title:entry.o.name})}
      }
      return
     }
     const target=entry?.el;
     if(target)target.hidden=d.click==='Toggle'?!target.hidden:d.click==='Hide'
    }
   }
   if(d.kind==='Playback')el.classList.add('uiDuringPlayback');
   entries.set(o.id,{el,d,label,o});
   return el
  }
  nodes.forEach(mount);
  return root
 }
 function transport(clock,speed,options){
  render();
  const hosts=[...entries.values()].filter(row=>row.d.kind==='Playback');
  if(!hosts.length&&!options.authored)return null;
  const bars=hosts.map(({el})=>playbackControls(clock,speed,{...options,host:el}));
  document.body.classList.add('sequenceActive');
  setText('playback.status','');
  return {
   sync(...args){for(const bar of bars)bar.sync(...args)},
   announce(label){if(values.get('playback.status')!==label)setText('playback.status',label)},
   remove(){
    for(const bar of bars)bar.remove();
    setText('playback.status','');document.body.classList.remove('sequenceActive')
   }
  }
 }
 return {anchors,layout,screenOf,render,transport,setText,on:events.on,get entries(){return entries}}
})();
