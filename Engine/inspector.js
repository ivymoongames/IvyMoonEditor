'use strict';
// One navigation per page. Capture only startup spans, even with F3 closed.
const startupProfile=(()=>{
 const now=()=>performance.now(),firstScript=now(),rows=[];
 let loaded,frameStart,submitted,nextFrame,mark;
 const span=(label,waiting=false)=>{
  const row={label,start:now(),waiting};rows.push(row);
  return (state='')=>{row.end=now();row.state=state}
 };
 window.addEventListener('load',()=>{loaded=now()},{once:true});
 function firstDraw(){
  frameStart=mark=now()
 }
 function stage(label){
  rows.push({label,start:mark,end:now()});mark=rows[rows.length-1].end
 }
 function finish(){
  submitted=now();
  startupDiagnostics.finish();
  requestAnimationFrame(()=>{nextFrame=now()})
 }
 function report(){
  const ms=n=>n==null?'pending':n.toFixed(1)+' ms';
  const lines=['FROM NAVIGATION START',
   'Engine entry        '+ms(firstScript),
   'Window load         '+ms(loaded),
   'First frame start   '+ms(frameStart),
   'Frame submitted     '+ms(submitted),
   'Next frame callback '+ms(nextFrame),
   'First frame work    '+ms(submitted==null?null:submitted-frameStart)];
  const completed=rows.filter(r=>r.end!=null);
  if(submitted!=null){
   // Rows are in start order. Count overlapping spans just once.
   let cursor=firstScript,gaps=0;
   for(const r of rows){
    if(r.waiting)continue;
    if(r.start>=submitted)break;
    gaps+=Math.max(0,r.start-cursor);
    cursor=Math.max(cursor,Math.min(submitted,r.end??submitted))
   }
   lines.push('Unmarked after entry '+ms(gaps+submitted-cursor));
   lines.push('Tracked work ended   '+(completed.length===rows.length?ms(Math.max(submitted,...completed.map(r=>r.end))):'pending'))
  }
  const slow=completed.filter(r=>!r.waiting).sort((a,b)=>(b.end-b.start)-(a.end-a.start))[0];
  if(slow)lines.push('','Longest measured span · '+slow.label+' · '+ms(slow.end-slow.start));
  lines.push('','START       ELAPSED     STAGE');
  for(const r of rows)lines.push(ms(r.start).padEnd(12)+ms(r.end==null?null:r.end-r.start).padEnd(12)+r.label+(r.state?' · '+r.state:''));
  const cutoff=Math.max(nextFrame??now(),...completed.map(r=>r.end));
  const scripts=performance.getEntriesByType('resource').filter(r=>r.initiatorType==='script'&&r.startTime<=cutoff&&r.responseEnd<=cutoff);
  lines.push('',scripts.length?'SCRIPT REQUESTS · '+scripts.length+' recorded · longest first':'SCRIPT REQUESTS · no timings exposed by browser');
  for(const r of scripts.sort((a,b)=>b.duration-a.duration).slice(0,6)){
   const name=/^(data|blob):/i.test(r.name)?'embedded script':r.name.split(/[?#]/)[0].split('/').pop();
   lines.push(ms(r.duration).padEnd(12)+(r.encodedBodySize?Math.round(r.encodedBodySize/1024)+' KiB':'—').padEnd(12)+(name||'script').slice(0,60))
  }
  lines.push('','Elapsed spans can overlap. Refresh for pending work.',
   'Requests exclude script execution. Sizes may be unavailable.',
   'Frame submission excludes GPU completion and display latency.');
  return lines.join('\n')
 }
 return {span,firstDraw,stage,finish,report,get first(){return submitted==null},get elapsed(){return submitted}}
})();
const $=s=>document.querySelector(s), clamp=(x,l,h)=>Math.max(l,Math.min(h,x));
const game=window.ivyGame||{name:window.ivyManifest?.name||'Ivy Moon',character:'Viking'};
const projectId=new URLSearchParams(location.search).get('project');
// Preserve legacy hooks' unscoped saves unless the project opts in.
const storageScope=window.ivyGame&&!window.ivyManifest?.scopedStorage?'':window.ivyManifest?'.'+window.ivyManifest.id:'.'+(/^[a-z0-9-]{1,64}$/i.test(projectId||'')?projectId:'starter');
const schema={
 Character:{body:['Body scale',1,.65,1.45,.01],reverse:['Flip GLB',0,0,1,1],cadence:['Clip rate',1,.2,2,.05],scrub:['Paused pose',.5,0,1,.01]},
 Movement:{speed:['Run m/s',5,1,12,.1],accel:['Acceleration',22,1,90,1],brake:['Braking',28,1,100,1],turn:['Turn response',14,1,45,1],jump:['Jump m/s',6,2,12,.1],gravity:['Gravity',18,5,40,.5]},
 Camera:{boom:['Distance m',3.32,1,9,.05],shoulder:['Shoulder m',.78,-1.5,1.5,.05],height:['Pivot m',1.53,.5,2.6,.02],fov:['Horizontal °',90,50,120,1],lag:['Follow response',10,1,50,1],look:['Sensitivity',1,.2,3,.05]},

 Combat:{light:['Light damage',22,1,100,1],heavy:['Heavy damage',48,1,150,1],wind:['Light windup s',.14,.02,.7,.01],charge:['Heavy windup s',.36,.05,1,.01],recovery:['Recovery s',.32,.05,1,.01],stop:['Hitstop s',.08,0,.5,.01],push:['Knockback',3.2,0,15,.1],shake:['Camera kick',.06,0,.4,.01],impact:['Flash',.45,0,1,.05]},
 Valley:{dawn:['Daybreak',.84,0,1,.01],sun:['Key light',1,.1,2,.05],fire:['Firelight',1,0,3,.05],fog:['Fog density',.029,0,.12,.001],snow:['Snowfall',950,0,2500,25],scale:['Render scale',1,.45,1.4,.05]},
 Simulation:{time:['Time scale',1,.05,2,.05]}
};
game.configure?.(schema);
const base={},p={},controls={},back=[],ahead=[],bank=new Map(),key=(game.tuningKey||'ivy.tuning'+storageScope)+(location.search==='?qa'?'.test':'');
let paused=false,steps=0,editing=false;
function persist(){
 try{localStorage.setItem(key,JSON.stringify({p,bank:[...bank]}));$('#saved').textContent='AUTO SAVED'}
 catch{$('#saved').textContent='SAVE FAILED'}
}
function sync(){
 for(const k in controls)for(const el of controls[k])el.value=p[k];
 $('#undo').disabled=!back.length;$('#redo').disabled=!ahead.length;
}
function change(data,from=back,to=ahead){
 from.push({...p});if(from.length>100)from.shift();if(to)to.length=0;
 Object.assign(p,data);sync();persist();
}
for(const [title,fields] of Object.entries(schema)){
 const section=document.createElement('details');section.open=title==='Character'||title==='Simulation';
 section.innerHTML='<summary>'+title+'</summary>';$('#groups').append(section);
 for(const [k,[title,v,min,max,step]] of Object.entries(fields)){
  base[k]=p[k]=v;
  const row=document.createElement('label');if(['fire','fog','dawn','snow','sun'].includes(k))row.style.display='none';row.textContent=title;row.title='Double-click label to restore '+v;section.append(row);
  const pair=controls[k]=[];
  for(const type of ['range','number']){
   const input=document.createElement('input');Object.assign(input,{type,min,max,step,value:v});input.setAttribute('aria-label',title);row.append(input);pair.push(input);
   let before;input.onblur=()=>{if(before)input.onchange();else sync()};
   input.oninput=()=>{if(input.value==='')return;before??={...p};p[k]=clamp(+input.value,min,max);pair[1-pair.indexOf(input)].value=p[k]};
   input.onchange=()=>{if(before){const v=p[k];Object.assign(p,before);before=null;change({[k]:v})}else sync()};
  }
  row.ondblclick=e=>{if(e.target===row)change({[k]:v})};
 }
}
try{const saved=JSON.parse(localStorage.getItem(key));if(saved){Object.assign(p,saved.p);for(const [name,val] of saved.bank)bank.set(name,val)}}catch{$('#saved').textContent='LOCAL ONLY'}
function list(){const s=$('#presets');s.replaceChildren(new Option('Original',''),new Option('Exaggerated','!'));for(const n of bank.keys())s.add(new Option(n,'@'+n))}
list();sync();
$('#load').onclick=()=>{let v=$('#presets').value;change(!v?base:v==='!'?{...base,stop:.21,push:9,shake:.22,impact:1,wave:.38,length:1.25}:bank.get(v.slice(1)))};
$('#save').onclick=()=>{let n=$('#name').value.trim();if(!n){$('#name').focus();return}bank.set(n,{...p});list();$('#presets').value='@'+n;persist()};
$('#undo').onclick=()=>{if(back.length)change(back.pop(),ahead,null)};
$('#redo').onclick=()=>{if(ahead.length)change(ahead.pop(),back,null)};
$('#defaults').onclick=()=>change(base);
function pause(v){
 if(v&&!paused&&$('#clip').value!=='-1'){p.scrub=previewClock;sync()}
 paused=v;$('#pause').textContent=v?'Resume':'Pause'}
$('#pause').onclick=()=>pause(!paused);$('#step').onclick=()=>{pause(true);steps++};
function toggle(){if(!editing&&document.pointerLockElement===canvas)document.exitPointerLock();keys.clear();drag=false;editing=!editing;$('aside').hidden=!editing;document.body.classList.toggle('edit',editing);document.activeElement.blur();resize()}
$('#toggle').onclick=$('#close').onclick=toggle;
$('#export').onclick=()=>{
 const link=document.createElement('a');
 link.download=game.name+'-tuning.json';
 link.href=URL.createObjectURL(new Blob([JSON.stringify({version:1,values:p},null,2)],{type:'application/json'}));
 link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000)
};
$('#import').onclick=()=>$('#file').click();
$('#file').onchange=async e=>{
 try{
  const file=e.target.files[0];
  if(!file||file.size>65536)throw Error();
  const {version,values}=JSON.parse(await file.text());
  if(version!==1)throw Error();
  const data={};
  for(const k in base){
   if(!Number.isFinite(values[k]))throw Error();
   const input=controls[k][0];data[k]=clamp(values[k],+input.min,+input.max)
  }
  change(data)
 }catch{$('#saved').textContent='INVALID FILE'}
 e.target.value=''
};
