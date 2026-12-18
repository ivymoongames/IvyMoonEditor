'use strict';
const playPrefs={full:false,capture:false,hide:false,blur:true};
try{const saved=JSON.parse(localStorage.getItem('ivy.play.options'));for(const k in playPrefs)if(typeof saved?.[k]==='boolean')playPrefs[k]=saved[k]}catch{}
const prefsPanel=$('#playPrefs');
for(const input of prefsPanel.querySelectorAll('input')){
 const key=input.dataset.play;input.checked=playPrefs[key];
 input.onchange=()=>{
  playPrefs[key]=input.checked;
  try{localStorage.setItem('ivy.play.options',JSON.stringify(playPrefs))}catch{toast('Settings retained for this session')}
 };
 if(key==='capture'&&!canvas.requestPointerLock||key==='full'&&!document.fullscreenEnabled)input.disabled=true
}
prefsPanel.addEventListener('beforetoggle',e=>{
 if(e.newState!=='open')return;
 const r=$('#playOptions').getBoundingClientRect();
 prefsPanel.style.left=clamp(r.left-80,6,innerWidth-266)+'px';prefsPanel.style.top=(r.bottom+6)+'px'
});
let playOwnsScreen=false,mouseCaptured=false;
function updateScreen(){
 const full=!!document.fullscreenElement;
 for(const b of [$('#fullEditor'),$('#fullGame')]){
  b.setAttribute('aria-pressed',String(full));b.textContent=full?'⤡':'⛶';
  b.title=(full?'Exit fullscreen':'Enter fullscreen')+' · Shift F11'
 }
 if(!full){
  if(playOwnsScreen&&mode==='play'&&!paused)suspendPlay();
  playOwnsScreen=false
 }
 revision++;resize()
}
async function toggleScreen(){
 try{
  if(document.fullscreenElement){await document.exitFullscreen();return}
  if(!document.fullscreenEnabled)return toast('Fullscreen unavailable in this browser window');
  const forGame=mode==='play';
  await document.documentElement.requestFullscreen();
  if(forGame&&mode!=='play'){await document.exitFullscreen();return}
  playOwnsScreen=forGame
 }catch{toast('Fullscreen unavailable · continuing in window')}
}
$('#fullEditor').onclick=$('#fullGame').onclick=toggleScreen;
document.addEventListener('fullscreenchange',updateScreen);
function captureGame(){
 if(orbitPlayer()||!playPrefs.capture||!canvas.requestPointerLock||document.pointerLockElement===canvas)return;
 try{canvas.requestPointerLock()?.catch(()=>toast('Mouse lock unavailable · hold RMB to look'))}catch{toast('Use RMB to look')}
}
function releaseGame(){
 orbitInput.clear();window.ivyTouch?.reset();
 keys.clear();axes.fill(0);drag=false;held.clear();
 if(document.pointerLockElement===canvas)document.exitPointerLock()
}
function suspendPlay(){
 if(mode!=='play'||editing||qaMode||paused)return;
 pause(true);releaseGame();
 $('#resumeGame').hidden=false;$('#continueGame').focus()
}
function resumePlay(){
 if(mode!=='play')return;
 $('#resumeGame').hidden=true;document.activeElement.blur();pause(false);captureGame()
}
$('#resumeGame').addEventListener('click',e=>{if(e.target.id==='resumeGame')resumePlay()});
$('#leaveGame').hidden=playOnly;
$('#continueGame').onclick=resumePlay;
$('#leaveGame').onclick=()=>switchMode('edit');
document.addEventListener('pointerlockchange',()=>{
 const previous=mouseCaptured;
 mouseCaptured=document.pointerLockElement===canvas;
 if(mouseCaptured&&(mode!=='play'||paused||editing))releaseGame();
 if(previous&&!mouseCaptured&&mode==='play'&&!editing&&!paused)suspendPlay()
});
document.addEventListener('pointerlockerror',()=>toast('Mouse lock unavailable · hold RMB to look'));
window.addEventListener('blur',()=>{if(playPrefs.blur)suspendPlay()});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&playPrefs.blur)suspendPlay()});
function displayModeChanged(previous,to){
 orbitInput.start();window.ivyTouch?.modeChanged();
 $('#resumeGame').hidden=true;
 document.body.classList.toggle('hideGamePointer',to==='play'&&!orbitPlayer()&&playPrefs.hide);
 $('#menu').hidden=$('#context').hidden=true;
 prefsPanel.hidePopover?.();
 if(to==='play'){
  captureGame();
  if(playPrefs.full&&!document.fullscreenElement)toggleScreen()
 }else if(previous==='play'){
  releaseGame();
  if(playOwnsScreen&&document.fullscreenElement)toggleScreen()
 }
}
function displayShortcut(e){
 if(e.code==='F11'&&e.shiftKey){if(!e.repeat)toggleScreen();return true}
 if(mode!=='play'||editing)return false;
 if(!$('#resumeGame').hidden){
  if(e.target.id==='leaveGame'&&['Enter','Space'].includes(e.code))return false;
  if(!e.repeat&&['Enter','Space','KeyP'].includes(e.code))resumePlay();
  return !['F5','F8','Tab'].includes(e.code)
 }
 if(e.code==='Escape'||(e.code==='KeyP'&&!e.ctrlKey&&!e.metaKey)){
  if(!e.repeat)suspendPlay();return true
 }
 return false
}
