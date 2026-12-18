'use strict';
function imageQualityReadout(){
 const samples=Math.max(1,window.ivyBloom?.sceneSamples??canvasSamples);
 const colorAF=imageQuality.textureFilter==='Pixel art'?1:filterAnisotropy;
 const fx=window.ivyBloom?.smoothing?' · FXAA':'';
 const bloom=window.ivyBloom?.blooming?' · bloom':'';
 const lines=[canvas.width+'×'+canvas.height+' · '+samples+'× samples'+fx+bloom,
  imageQuality.textureFilter+' · '+colorAF+'× color AF'];
 if(isEditor()&&viewStyle!==0)lines.push('Diagnostic view · edge AA bypassed');
 else if(!window.ivyBloom?.draws&&(imageQuality.edgeAA!=='Auto'||imageQuality.bloom&&imageQuality.bloomStrength>0))lines.push('Canvas fallback');
 else if(parseInt(imageQuality.edgeAA,10)>samples)lines.push('MSAA reduced by budget, device or resolution');
 if(window.ivyBloom?.draws){
  lines.push((ivyBloom.linear?'HDR · RGBA16F':imageQuality.hdr?'HDR fallback · RGBA8':'SDR · RGBA8')+
   (imageQuality.autoExposure?' · auto EV':'')+(cineFrame?.depthOfField&&cineFrame.blurLimit?' · focus blur':''))
 }else if(imageQuality.hdr&&(!isEditor()||!viewStyle))lines.push('HDR fallback · canvas');
 return lines
}
let lastBudgetReadout='';
function budgetSummary(triangles,draws,wall,gpu){
 const b=activeBudget;
 if(!b)return [];
 const ms=1000/b.fps,over=[];
 if(mode!=='edit'&&wall>ms*1.01)over.push('frame time');
 if(gpu>ms)over.push('GPU');
 if(draws>b.draws)over.push('draws');
 if(triangles>b.triangles)over.push('triangles');
 if(textureBudget.mib>b.textures)over.push('textures');
 if((!isEditor()||!viewStyle)&&(window.ivyBloom?.sceneSamples??canvasSamples)>b.samples)over.push('MSAA');
 return [b.device+' · '+b.fps+' FPS / '+ms.toFixed(1)+' ms',
  over.length?'Over budget: '+over.join(', '):'Within measured limits']
}
// Timers are opt-in. Read only completed GPU samples without waiting on the driver.
const frameProfiler=(()=>{
 const box=document.createElement('pre');
 box.id='frameProfiler';box.hidden=true;$('#view').append(box);
 let ext,active=false,query=null,pending=[],gpu=null,modeKey,lastFrame=0,displayed=0;
 let start,mark,frames=0,total={},navigation=0,lastSummary='',idle=false;
 function discard(){
  for(const q of pending)gl.deleteQuery(q);
  pending=[];gpu=null
 }
 function poll(){
  if(!ext||!pending.length)return;
  if(gl.getParameter(ext.GPU_DISJOINT_EXT)){discard();return}
  while(pending.length&&gl.getQueryParameter(pending[0],gl.QUERY_RESULT_AVAILABLE)){
   const q=pending.shift(),ms=gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6;
   gl.deleteQuery(q);
   if(Number.isFinite(ms))gpu=gpu===null?ms:gpu*.8+ms*.2
  }
 }
 function begin(){
  if(!guides.stats){
   if(active){active=false;box.hidden=true;discard()}
   return
  }
  if(!active||modeKey!==mode){
   if(ext===undefined)ext=gl.getExtension('EXT_disjoint_timer_query_webgl2');
   discard();active=true;modeKey=mode;box.hidden=false;idle=false;
   total={};frames=lastFrame=displayed=0;lastSummary=''
  }
  poll();start=mark=performance.now();navigation=0
 }
 function stage(key){
  if(startupProfile.first)startupProfile.stage('First frame · '+key);
  if(!active)return;
  const now=performance.now();
  total[key]=(total[key]||0)+now-mark;mark=now
 }
 function gpuBegin(){
  if(!active||!ext||pending.length>=6||query)return;
  query=gl.createQuery();
  if(query)gl.beginQuery(ext.TIME_ELAPSED_EXT,query)
 }
 function gpuEnd(){
  if(!query)return;
  gl.endQuery(ext.TIME_ELAPSED_EXT);pending.push(query);query=null
 }
 function noDraw(){
  if(!active||idle||start-lastFrame<250)return;
  idle=true;lastFrame=displayed=frames=0;total={};
  box.textContent='F3   EDITOR IDLE  ·  last draw\n'+lastSummary
 }
 function finish(triangles,draws){
  if(activeBudget&&isEditor()){
   const label=$('#budgetReadout');
   if(label){
    const lines=budgetSummary(triangles,draws);
    lastBudgetReadout=[...lines,canvas.width+' × '+canvas.height+' · ~'+draws+' draws',
     Math.round(triangles/1000)+'k tris · ~'+textureBudget.mib.toFixed(1)+' MiB textures','Frame timing in F3 during Play'].join('\n');
    if(label.textContent!==lastBudgetReadout)label.textContent=lastBudgetReadout
   }
  }
  if(!active)return;
  stage('ui');
  const end=performance.now();
  total.cpu=(total.cpu||0)+end-start;total.nav=(total.nav||0)+navigation;
  if(lastFrame){
   total.wall=(total.wall||0)+start-lastFrame;total.intervals=(total.intervals||0)+1
  }
  lastFrame=start;frames++;idle=false;
  if(displayed&&end-displayed<400)return;
  const avg=k=>((total[k]||0)/frames).toFixed(2).padStart(6);
  const wall=total.wall/total.intervals;
  const tracks=surfaceTracks.report(),weatherInfo=climate.report();
  const lines=[
   'Startup  '+(startupProfile.elapsed==null?'pending':Math.round(startupProfile.elapsed)+' ms')+' · Shift+F3',
   ...budgetSummary(triangles,draws,wall,gpu),
   ...(activation.stats?[activation.stats]:[]),
   ...(tracks?[tracks]:[]),
   ...(weatherInfo?[weatherInfo]:[]),
   'CPU frame     '+avg('cpu')+' ms',
   '  Simulation  '+avg('sim')+' ms',
   '    Navigation'+avg('nav')+' ms',
   '  World prep  '+avg('world')+' ms',
   '  Actors      '+avg('actors')+' ms',
   '  Rendering   '+avg('render')+' ms',
   '  UI          '+avg('ui')+' ms',
   'GPU frame     '+(!ext?'unavailable':gpu===null?'pending':gpu.toFixed(2).padStart(6)+' ms'),
   'Skinned tris  '+Math.round(skinVertices/3).toLocaleString(),
   'Bone upload   '+(skinUploadBytes/1024).toFixed(2)+' KiB',
   'Textures  ~'+textureBudget.mib.toFixed(1).padStart(8)+' MiB',
   'GLB meshes    '+staticMeshes.size+' resident',
   'Camera        '+visibilityStats.culled+' culled · '+visibilityStats.distant+' distant',
   ...(visibilityStats.blockers?['Occlusion     '+visibilityStats.occluded+' hidden · '+visibilityStats.blockers+' boxes']:[]),
   'Instancing    '+visibilityStats.saved+' draws saved',
   ...(sceneProbes.length?['Probe draws   '+probeDraws+' · '+sceneProbes.length+' enabled']:[]),
   ...imageQualityReadout(),
   Math.round(triangles).toLocaleString()+' tris   ·   ~'+draws+' draws'
  ];
  lastSummary=lines.join('\n');
  box.textContent='F3   '+(wall>0?Math.round(1000/wall)+' FPS   '+wall.toFixed(1)+' ms':'Sampling…')+'\n'+lastSummary;
  displayed=end;frames=0;total={}
 }
 return {begin,stage,finish,gpuBegin,gpuEnd,noDraw,
  navigation(dt){
   if(!active)return stepNpcs(dt);
   const t=performance.now();stepNpcs(dt);navigation+=performance.now()-t
  }}
})();
