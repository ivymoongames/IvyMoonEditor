'use strict';
// Per-object transient poses and canvas labels share the mesh's world transform.
// Unit XZ panel on the upper face of a unit box. UVs use canvas top-left origin.
const worldPanels=(()=>{
 const cache=new Map(),queue=[];
 let buffer;
 function begin(){
  queue.length=0;
  // Frame-only copies are appended after the scene's mesh list, never serialized.
  while(staticInstances.at(-1)?.panelInstance)staticInstances.pop();
  for(const e of staticInstances){
   if(e.presentationHidden)e.presentationHidden=false;
   if(e.pose){e.matrix.set(e.rest);e.pose=null}
  }
 }
 function setPose(entry,pose){
  entry.rest??=entry.matrix.slice();entry.pose=pose;
  const [x,y,z]=basis(pose);
  entry.matrix.set([...x,0,...y,0,...z,0,...pose.pos,1])
 }
 // Present a runtime copy of a registered mesh with its own pose and panel cache.
 function instance(object){
  const entry={object,matrix:new Float32Array(16),panelInstance:true};
  setPose(entry,object);
  staticInstances.push(entry);
  return entry
 }
 function attach(entry,pose,key,width,height,paint,emission=.65){
  const {object}=entry;
  if(pose)setPose(entry,pose);
  if(activation.blocked(object,'render'))return;
  let item=cache.get(object.id);
  if(!item){
   item={canvas:document.createElement('canvas'),texture:gl.createTexture()};
   cache.set(object.id,item)
  }
  if(item.key!==key||item.canvas.width!==width||item.canvas.height!==height){
   item.canvas.width=width;item.canvas.height=height;
   paint(item.canvas.getContext('2d'));item.key=key;item.dirty=true
  }
  queue.push({item,entry,emission})
 }
 function drawPanels(){
  const active=new Set(queue.map(q=>q.item));
  for(const [id,item] of cache)if(!active.has(item)){
   textureBudget.release(item.texture);gl.deleteTexture(item.texture);cache.delete(id)
  }
  if(!queue.length||isEditor()&&(viewStyle===2||viewStyle===3))return;
  buffer??=gl.createBuffer();
  gl.activeTexture(gl.TEXTURE0+12);gl.uniform1i(loc('canvasMap'),12);
  for(const {item,entry,emission} of queue){
   const pose=entry.pose||entry.object;
   gl.uniform1i(loc('panelReceives'),entry.object.components?.renderer?.receive!==false);
   bindSurfaceTexture(item.texture);
   if(item.dirty){
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,item.canvas);
    for(const axis of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,axis,gl.CLAMP_TO_EDGE);
    gl.generateMipmap(gl.TEXTURE_2D);item.dirty=false;
    textureBudget.allocate(item.texture,item.canvas.width,item.canvas.height,Infinity);
   }
   const axes=basis(pose);
   for(const [u,v] of [[0,0],[0,1],[1,1],[0,0],[1,1],[1,0]]){
    vertices.push(...transform(pose,[u-.5,1+.003/pose.scale[1],v-.5],axes),u,v,emission)
   }
   draw(batch(buffer,gl.DYNAMIC_DRAW),4);
   panelDraws++
  }
  gl.activeTexture(gl.TEXTURE0)
 }
 return {attach,instance,begin,setPose,draw:drawPanels,hide(entry){entry.presentationHidden=true}}
})();

// Sample by absolute time, so seeking never needs to undo animation side effects.
function createSequence(durations){
 const times=[0];
 for(const seconds of durations){
  if(!(seconds>0&&Number.isFinite(seconds)))throw Error('Invalid beat duration');
  times.push(times.at(-1)+seconds)
 }
 let time=0,running=true,speed=1;
 const end=times.at(-1);
 function seek(t){time=clamp(t,0,end);if(time===end)running=false}
 return {
  advance(dt){if(running)seek(time+dt*speed)},
  // A chapter is a read-only view of the same playhead, including reverse seeks.
  chapter(first,count){
   if(!Number.isInteger(first)||!Number.isInteger(count)||first<0||count<1||first+count>durations.length)
    throw Error('Invalid sequence chapter');
   const start=times[first],finish=times[first+count];
   return {start,finish,get time(){return clamp(time-start,0,finish-start)},
    get done(){return time>=finish},
    crossed(i,previous){
     if(!Number.isInteger(i)||i<0||i>=count)throw Error('Invalid chapter beat');
     const at=times[first+i];
     return previous<=at&&time>at
    },
    sample(i){
     if(!Number.isInteger(i)||i<0||i>=count)throw Error('Invalid chapter beat');
     if(time>=times[first+i+1])return 1;
     return clamp((time-times[first+i])/durations[first+i],0,1)
    }}
  },
  seekBeat(i,fraction){
   if(!Number.isInteger(i)||!durations[i]||!Number.isFinite(fraction))throw Error('Invalid sequence position');
   running=false;
   seek(times[i]+durations[i]*clamp(fraction,0,1))
  },
  sample(i){return time>=times[i+1]?1:Math.max(0,(time-times[i])/durations[i])},
  step(direction){
   running=false;
   seek(direction>0?times.find(t=>t>time+.00001)??end:times.findLast(t=>t<time-.00001)??0)
  },
  restart(){time=0;running=true},
  toggle(){if(time===end)time=0;running=!running},
  set speed(value){if(value>0&&Number.isFinite(value))speed=value},
  get running(){return running},get done(){return time===end},get time(){return time}
 }
}
// Index variable-length action records on one transport. Seeking never invokes gameplay.
function createChapterSequence(records,durationsFor){
 if(!records.length)throw Error('Expected at least one chapter');
 const groups=records.map(durationsFor);
 const clock=createSequence(groups.flat());
 let first=0;
 const chapters=groups.map((beats,i)=>{
  const sequence=clock.chapter(first,beats.length);
  first+=beats.length;
  return {record:records[i],sequence}
 });
 function current(){
  let lo=0,hi=chapters.length-1;
  while(lo<hi){
   const mid=Math.floor((lo+hi)/2);
   if(chapters[mid].sequence.done)lo=mid+1;else hi=mid
  }
  return chapters[lo]
 }
 return {clock,current}
}
function playbackControls(sequence,initialSpeed=1,{compact=false,onExit=null,preview=false,host=null,authored=false}={}){
 if(!host&&!preview&&window.ivyUI){
  const bound=ivyUI.transport(sequence,initialSpeed,{compact,onExit,authored});
  if(bound)return bound
 }
 const view=$('#view'),layer=control(host||view,'div','');
 layer.className='sequenceLayer';
 const rail=control(layer,'div','');rail.className='sequenceRail';
 const bar=control(rail,'div',''),caption=control(view,'div','');
 bar.className='sequenceBar';caption.className='sequenceCaption';
 caption.setAttribute('role','status');
 const detail=control($('#view'),'div','');
 detail.className='sequenceDetail';detail.hidden=true;
 let explanation='';
 caption.onclick=()=>{
  if(!explanation)return;
  if(sequence.running)sequence.toggle();
  detail.hidden=!detail.hidden;sync()
 };
 caption.onkeydown=e=>{
  if(e.key==='Enter'||e.key===' '){e.preventDefault();caption.click()}
 };
 if(!preview)document.body.classList.add('sequenceActive');
 function button(label,title,fn){
  const b=action(bar,label,()=>{fn();sync()});b.title=title;b.setAttribute('aria-label',title);return b
 }
 button('↻','Restart sequence',()=>sequence.restart());
 const prev=button('Ι◀','Previous beat',()=>sequence.step(-1));
 const play=button('Pause','Pause',()=>sequence.toggle());
 const next=button('▶Ι','Next beat',()=>sequence.step(1));
 const speed=control(bar,'select','');speed.setAttribute('aria-label','Playback speed');
 for(const rate of [.5,1,2,4])speed.add(new Option(rate+'×',rate));
 speed.value=String(initialSpeed);speed.onchange=()=>sequence.speed=Number(speed.value);
 speed.onchange();
 if(compact){
  caption.hidden=true;
  const info=button('ⓘ','Show action details',()=>caption.click());
  info.className='sequenceInfo';
  info.setAttribute('aria-expanded','false');
  bar.append(speed)
 }
 if(onExit)button('☰','Return to menu',onExit);
 const summary=control(layer,'span','');
 summary.className='sequenceSummary';summary.hidden=true;
 summary.setAttribute('role','status');
 if(host)layer.classList.add('embeddedTransport');
 else if(compact)rail.classList.add('reserveSummary');
 function announce(label){
  if(summary.textContent===label)return;
  summary.textContent=label;summary.hidden=!label||!!host;summary.title=label
 }
 let current='';
 function sync(text,reason){
  if(text!==undefined)current=text;
  if(reason!==undefined&&reason!==explanation){
   explanation=reason;detail.textContent=reason;detail.hidden=true;
   caption.classList.toggle('explainable',!!reason);
   caption.tabIndex=reason?0:-1;
   caption.title=reason?'Show or hide explanation':'';
   caption.setAttribute('role',reason?'button':'status')
  }
  if(sequence.running)detail.hidden=true;
  if(compact){
   const info=bar.querySelector('.sequenceInfo');
   info.disabled=!explanation;
   info.title=current||'Action details';
   info.setAttribute('aria-label',current?'Action details · '+current:'Action details');
   info.setAttribute('aria-expanded',String(!detail.hidden));
   const message=[current,explanation].filter(Boolean).join(' — ');
   if(detail.textContent!==message)detail.textContent=message
  }
  if(explanation)caption.setAttribute('aria-expanded',String(!detail.hidden));
  if(text!==undefined&&caption.textContent!==text)caption.textContent=text;
  const label=sequence.done?'Replay':sequence.running?'Pause':'Play';
  if(play.textContent!==label){
   play.textContent=play.title=label;play.setAttribute('aria-label',label)
  }
  prev.disabled=sequence.time===0;next.disabled=sequence.done
 }
 sync('');
 return {sync,announce,bar,summary,remove(){layer.remove();caption.remove();detail.remove();if(!preview)document.body.classList.remove('sequenceActive')}}
}

// Per-instance flow. Each entered state owns its resources until it exits.
function createGameFlow(states){
 let current=null,leave=null,closed=false;
 function clear(){
  const dispose=leave;leave=null;current=null;dispose?.()
 }
 function go(name,payload){
  if(closed)return;
  if(!Object.hasOwn(states,name))throw Error('Unknown game state '+name);
  clear();
  const token={name};current=token;
  const exit=states[name]((next,data)=>{if(current===token)go(next,data)},payload);
  if(current===token)leave=exit;else exit?.()
 }
 return {go,get state(){return current?.name},dispose(){closed=true;clear()}}
}

// Screen content is supplied by the trusted project. No scene or browser state is saved.
function gameScreen({eyebrow,title,description,rows=[],actions=[],accent='#8be7cd',choices=null,status=null,
 portrait=null,search=null,field=null,screen=null,preview=false}){
 if(screen&&!preview)ivyUI.render();
 const host=screen&&ivyUI.entries.get(screen);
 if(screen&&host?.d.kind!=='Screen'){
  if(!preview)toast('Missing or hidden UI screen '+screen);
  return ()=>{}
 }
 const d=host?.d;
 if(d){
  host.el.hidden=false;
  title=d.text.replaceAll('{title}',()=>title);
  eyebrow=(d.eyebrow??'{eyebrow}').replaceAll('{eyebrow}',()=>eyebrow??'');
  description=(d.description??'{description}').replaceAll('{description}',()=>description??'');
  accent=d.color
 }
 const root=control(host?.el||$('#view'),'div','');root.className='ivyScreen';
 if(!preview&&typeof keys!=='undefined')keys.clear();
 const panel=control(root,'div','');panel.className='ivyScreenPanel';
 if(d){
  host.el.prepend(root);root.classList.add('ivyBound');
  Object.assign(panel.style,{background:d.tint,textAlign:d.align.toLowerCase(),gap:d.gap+'px'});
  const callbacks=new Map(actions.map(row=>[row[0],row]));
  actions=scene.objects.filter(o=>o.parent===screen&&o.components.screenUI?.kind==='Button'&&
   o.components.screenUI.click==='Screen action'&&!hiddenObjects.has(o))
   .sort((a,b)=>a.components.screenUI.order-b.components.screenUI.order)
   .flatMap(o=>{
    const data=o.components.screenUI,row=callbacks.get(data.binding);
    if(!row&&(!preview||actions.length))return [];
    return [[data.text,row?.[1],row?.[2],o]]
   })
 }
 panel.setAttribute('role','region');panel.setAttribute('aria-label',title);
 panel.style.setProperty('--screenAccent',accent);
 if(eyebrow)control(panel,'small',eyebrow);
 const heading=control(panel,'h1',title);
 if(d)heading.style.fontSize=d.fontSize+'px';
 if(portrait){
  const art=control(panel,'canvas','');art.width=600;art.height=840;
  art.className='ivyPortrait';art.setAttribute('aria-label',title);portrait(art)
 }
 if(description)control(panel,'p',description);
 if(rows.length){
  const list=control(panel,'dl','');
  for(const [label,value] of rows){control(list,'dt',label);control(list,'dd',String(value))}
 }
 const updates=[];
 function refreshChoices(){for(const update of updates)update()}
 function inputField(label,type){
  const input=control(panel,'input','');input.type=type;
  input.placeholder=label;input.setAttribute('aria-label',label);return input
 }
 if(field){
  const input=inputField(field.label,'text');
  input.maxLength=field.maxLength??60;input.value=field.value??'';
  input.oninput=()=>{field.change(input.value);refreshChoices()}
 }
 if(choices){
  panel.classList.add('ivyPicker');
  const filter=search?inputField(search,'search'):null;
  const grid=control(panel,'div','');grid.className='ivyChoices';
  if(d){
   grid.style.gap=d.gap+'px';
   if(d.columns)grid.style.gridTemplateColumns='repeat(min('+d.columns+',var(--columnLimit,12)),minmax(0,1fr))'
  }
  if(filter){
   const empty=control(panel,'p','No matches');empty.hidden=true;
   filter.oninput=()=>{
    const query=filter.value.trim().toLowerCase();
    for(const tile of grid.children)tile.hidden=!tile.dataset.search.includes(query);
    empty.hidden=!!grid.querySelector('div:not([hidden])')
   }
  }
  for(const item of choices){
   const tile=control(grid,'div','');
   if(filter)tile.dataset.search=[item.label,item.detail,item.keywords].join(' ').toLowerCase();
   function change(fn){fn();if(root.isConnected)refreshChoices()}
   const pick=action(tile,'',()=>change(item.choose));
   pick.className='ivyChoice';
   if(item.preview){
    const thumb=control(pick,'canvas','');thumb.width=240;thumb.height=336;
    thumb.setAttribute('aria-hidden','true');item.preview(thumb)
   }
   control(pick,'strong',item.label);
   if(item.detail)control(pick,'span',item.detail);
   const badge=control(pick,'b','');
   const less=item.decrease?action(tile,'−',()=>change(item.decrease)):null;
   less?.setAttribute('aria-label','Remove one '+item.label);
   if(item.inspect)action(tile,'Inspect',()=>change(item.inspect)).setAttribute('aria-label','Inspect '+item.label);
   updates.push(()=>{
    const state=item.state?.()??{};
    badge.textContent=state.badge??'';
    pick.disabled=!!state.disabled;
    pick.toggleAttribute('data-muted',!!state.muted);
    if(state.selected!==undefined)pick.setAttribute('aria-pressed',String(!!state.selected));
    if(less)less.disabled=!!state.atMin
   })
  }
 }
 if(status){
  const live=control(panel,'div','');live.setAttribute('role','status');
  updates.push(()=>{live.textContent=status()})
 }
 const buttons=choices?control(panel,'div',''):panel;
 if(choices)buttons.className='ivyChoiceActions';
 for(const [label,fn,disabled,widget] of actions){
  const button=action(buttons,label,()=>{fn();if(root.isConnected)refreshChoices()});
  if(widget){
   const data=widget.components.screenUI;
   Object.assign(button.style,{background:data.tint,color:data.color,fontSize:data.fontSize+'px',minHeight:data.height+'px'});
   if(preview){
    button.dataset.uiId=widget.id;
    if(selected()===widget)button.classList.add('uiSelected')
   }
  }
  if(disabled)updates.push(()=>{button.disabled=disabled()})
 }
 refreshChoices();
 if(preview){
  panel.addEventListener('click',e=>{e.stopPropagation();e.preventDefault()},true);
  for(const field of panel.querySelectorAll('input,button')){
   field.tabIndex=-1;
   if(field.tagName==='INPUT')field.readOnly=true
  }
 }
 const focus=preview?0:requestAnimationFrame(()=>panel.querySelector('button:enabled')?.focus({preventScroll:true}));
 return ()=>{cancelAnimationFrame(focus);root.remove();if(host&&!preview)host.el.hidden=true}
}
