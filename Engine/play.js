'use strict';
const keys=new Set(),target=$('#target'),feedback=$('#feedback');
let velocity=[0,0,0],vy=0,grounded=true,locked=false,freeze=0,flash=0,notice=0,follow=[...hero],drag=false,padMode=false;
function distance(n=focusNpc){return n?flatDistance(hero,n.pos):Infinity}
function aim(n=focusNpc){return n?atan2(hero[0]-n.pos[0],hero[2]-n.pos[2]):facing}
function delta(a,b){return atan2(sin(b-a),cos(b-a))}
function message(s){feedback.textContent=s;notice=.8}
function resetEnemy(){
 if(attack&&spawn('player'))animatorState(spawn('player')).cast=null;
 resetOneNpc(focusNpc||nearestNpc(PI,true));locked=false;kick=freeze=flash=0;attack=null;
 message(focusNpc?'Target reset':'No NPC')
}
function reset(){
 resetAnimator(spawn('player'));
 hero.splice(0,3,...spawnPos("player"));velocity=[0,0,0];vy=pace=yaw=facing=time=0;grounded=true;locked=false;
 if(profile?.collision)hero[1]=Math.max(hero[1],ground(hero[0],hero[2]));
 yaw=facing=(spawn("player")?.rot[1]||0)*PI/180;pitch=-.195;follow=[...hero];game.reset?.();kick=freeze=flash=0;attack=null;syncNpcs(true)
}
function strike(kind){
 const player=spawn('player');
 if(portrait||paused||!player||attack||freeze||mode!=='play'||!healthOf(player))return;
 const item=player.components.abilities?.items?.find(a=>a.trigger===kind[0].toUpperCase()+kind.slice(1)+' input');
 if(!item)return;
 if(!locked)setNpcFocus(nearestNpc(1.22));
 if(!activateAbility(player,item,{kind}))return;
 $('#clip').value='-1';
 if(hp&&distance()<=Math.max(2.8,item.range||0)&&Math.abs(delta(facing,aim()))<1.22)facing=aim()
}
$('#dummy').onclick=resetEnemy;$('#reset').onclick=reset;
$('#test').onclick=()=>{if(portrait)inspectHero();$('#clip').value='-1';reset();if(!focusNpc)return message('Add an NPC first');hero[0]=enemy[0]-.66;hero[2]=enemy[2]+1.65;hero[1]=enemy[1];yaw=facing=0;pitch=-.36;follow=[...hero];message('');strike('heavy')};
const actions={Space:()=>{if(!portrait&&grounded&&!attack&&spawn('player')&&healthOf(spawn('player'))){vy=p.jump;grounded=false}},KeyJ:()=>strike('light'),KeyK:()=>strike('heavy'),KeyE:()=>strike('reach'),KeyQ:()=>{if(!locked)setNpcFocus(nearestNpc());locked=!locked&&hp>0&&distance()<8},KeyR:resetEnemy,KeyT:reset,KeyP:()=>pause(!paused),Period:()=>$('#step').click(),F1:toggle};
window.onkeydown=e=>{
 if(!$('#resumeGame').hidden)return;
 if(e.code==='F2'){e.preventDefault();if(!e.repeat)inspectHero();return}
 if(e.code==='F1'||(editing&&e.code==='Escape')){e.preventDefault();if(!e.repeat)toggle();return}
 if(e.target.matches?.('input,select')||e.target.matches?.('button,summary')&&['Space','Enter'].includes(e.code))return;
 if(!e.repeat&&/^Digit[1-4]$/.test(e.code)&&mode==='play'&&!paused&&!editing)triggerAbilities(spawn('player'),'Key '+e.code.at(-1));
 keys.add(e.code);padMode=false;if(actions[e.code]){e.preventDefault();if(!e.repeat)actions[e.code]()}
};
window.onkeyup=e=>keys.delete(e.code);window.onblur=()=>{keys.clear();drag=false};
canvas.oncontextmenu=e=>e.preventDefault();
canvas.onpointerdown=e=>{if(e.pointerType==='touch'||paused||editing)return;document.activeElement.blur();padMode=false;if(e.button===0)strike('light');if(e.button===1)strike('heavy');if(e.button===2&&document.pointerLockElement!==canvas){drag=true;canvas.setPointerCapture(e.pointerId)}};
canvas.onpointerup=canvas.onlostpointercapture=()=>drag=false;
function look(dx,dy){if(portrait){portraitYaw-=dx;portraitPitch=clamp(portraitPitch-dy,-1,.49);return}
 if(!locked){yaw-=dx*p.look;pitch=clamp(pitch-dy*p.look,-1.04,.46)}}
canvas.onpointermove=e=>{if(!paused&&!editing&&drag&&document.pointerLockElement!==canvas)look(e.movementX*.004,e.movementY*.004)};
document.addEventListener('mousemove',e=>{
 if(mode==='play'&&!paused&&!editing&&document.pointerLockElement===canvas)look(e.movementX*.004,e.movementY*.004)
});
const touchMove=[0,0];
let pressed=[],axes=[0,0,0,0],nav=-1;
function navigate(i){
 const items=[...document.querySelectorAll('aside button,aside summary,aside input[type=range],aside select')].filter(el=>el.offsetWidth&&!el.disabled);
 if(i===1){toggle();return}
 if(i===12||i===13||nav<0){nav=(nav+(i===12?-1:1)+items.length)%items.length;items[nav].focus();return}
 const el=items[nav];if(!el)return;
 if(i===0)el.click();
 if(i===14||i===15){
 if(el.type==='range'){i===14?el.stepDown():el.stepUp();el.oninput();el.onchange()}
 if(el.tagName==='SELECT')el.selectedIndex=clamp(el.selectedIndex+(i===14?-1:1),0,el.options.length-1)
 }
}
function controller(){
 const pad=Array.from(navigator.getGamepads?.()||[]).find(Boolean);
 if(!pad){pressed=[];axes=[0,0,0,0];padMode=false;return}
 const deadzone=v=>Math.sign(v)*Math.max(0,Math.abs(v)-.18)/.82;
 axes=[0,1,2,3].map(i=>deadzone(pad.axes[i]||0));if(axes.some(Boolean))padMode=true;
 pad.buttons.forEach((b,i)=>{
 if(b.pressed&&!pressed[i]){
 padMode=true;
 if(i===9){toggle();nav=-1}
 else if(editing)navigate(i);
 else actions[({0:'Space',2:'KeyJ',5:'KeyE',7:'KeyK',11:'KeyQ',3:'KeyR',8:'KeyT'})[i]]?.()
 }
 pressed[i]=b.pressed
 });
 if(editing)axes.fill(0)
}
const keyAxis=(a,b)=>Number(keys.has(a))-Number(keys.has(b));
function simulate(dt){
 if(freeze>0){freeze=Math.max(0,freeze-dt);return}
 time+=dt;kick*=exp(-12*dt);flash*=exp(-14*dt);
 tickAbilities(spawn('player'),dt);
 frameProfiler.navigation(dt);
 if(!spawn('player'))return;
 if(distance()>10)locked=false;
 if(locked){yaw+=delta(yaw,aim())*(1-exp(-8*dt));pitch+=(-.34-pitch)*(1-exp(-6*dt))}
 let x=keyAxis('KeyD','KeyA')+axes[0]+touchMove[0],z=keyAxis('KeyW','KeyS')-axes[1]-touchMove[1],amount=hypot(x,z);
 if(portrait||!healthOf(spawn('player'))){x=z=amount=0}
 let wish=add(mul(right(yaw),x),mul(front(yaw),z)),v=mul(wish,p.speed*abilitySpeed(spawn('player'))*(attack ? .17 : 1)/Math.max(1,amount));
 let diff=sub(v,velocity);velocity=add(velocity,mul(unit(diff),Math.min(hypot(...diff),(amount?p.accel:p.brake)*dt)));
 if(!attack&&(amount||locked))facing+=delta(facing,locked?aim():atan2(-wish[0],-wish[2]))*(1-exp(-p.turn*dt));
 const startX=hero[0],startZ=hero[2];
 travel(hero,velocity[0]*dt,velocity[2]*dt);
 for(const n of activeNpcs){
  if(!n.hp||!n.o.components.movement.collision||Math.abs(hero[1]-n.pos[1])>=1.6)continue;
  const gap=distance(n),radius=.385+n.o.components.movement.radius;
  if(gap<radius){const d=mul(front(aim(n)),gap-radius);travel(hero,d[0],d[2])}
 }
 const y=floorAt(hero[0],hero[2],hero[1]);
 // Follow terrain only from a supported stride. Bound the drop by actual
 // horizontal travel and keep a hard cap so ledges still start a fall.
 const stride=hypot(hero[0]-startX,hero[2]-startZ);
 const followSlope=grounded&&vy<=0&&stride>0&&hero[1]-y<=Math.min(.35,.015+1.2*stride);
 vy-=p.gravity*dt;hero[1]+=vy*dt;grounded=followSlope||hero[1]<=y;
 if(grounded){hero[1]=y;vy=0}
 pace=Math.min(1,hypot(...velocity)/5);advanceAnimator(spawn('player'),stride,dt,p.cadence);
 follow=mix(follow,hero,1-exp(-p.lag*dt));

}

let portrait=false,spin=false,portraitYaw=2.84,portraitPitch=-.07,zoom=2.1;
function inspectHero(){
 portrait=!portrait;spin=false;keys.clear();drag=false;
 $('#inspectHero').textContent=portrait?'F2 · Back to game':'F2 · Inspect character';
 $('#spinHero').textContent='Turntable';
 if(!portrait)$('#clip').value='-1';
}
$('#inspectHero').onclick=inspectHero;
$('#spinHero').onclick=()=>{if(!portrait)inspectHero();spin=!spin;$('#spinHero').textContent=spin?'Stop turntable':'Turntable'};
canvas.onwheel=e=>{if(portrait){e.preventDefault();zoom=clamp(zoom+e.deltaY*.001,.78,5)}};
function camera(){
 if(portrait){
 const dir=add(mul(front(portraitYaw),cos(portraitPitch)),mul(up,sin(portraitPitch)));
 return [add(add(hero,[0,p.body*(zoom<2?1.48:1.13),0]),mul(dir,-zoom)),dir]
 }

 const dir=add(mul(front(yaw),cos(pitch)),mul(up,sin(pitch)));
 let pivot=add(follow,[0,p.height,0]),end=add(add(pivot,mul(right(yaw),p.shoulder)),mul(dir,-p.boom));
 for(let d=.06;d<p.boom;d+=.06){
 const q=mix(pivot,end,d/p.boom);
 if(q[1]<ground(q[0],q[2])+.15||obstacles.some(o=>intersects(o,q[0],q[2],.12)&&q[1]<o.top+.1&&q[1]>o.bottom-.1)){end=mix(pivot,end,Math.max(.06,d-.09)/p.boom);break}
 }
 return [add(end,[kick*sin(time*125),kick*cos(time*92),0]),dir]
}
let last=performance.now(),acc=0,elapsed=0,frames=0;
let lastViewKey='';
function frame(now){
 frameProfiler.begin();
 const wall=(now-last)/1000, real=Math.min(.15,wall);last=now;if(isEditor()){fly(real);axes.fill(0)}else controller();
 look((axes[2]+keyAxis('ArrowRight','ArrowLeft'))*real*2.4,(axes[3]+keyAxis('ArrowDown','ArrowUp'))*real*1.7);
 if(spin)portraitYaw+=real*.62;
 const dt=mode==='edit'?0:paused?(steps?1/60:0):real*p.time;steps=Math.max(0,steps-1);
 // All fixed simulation ticks in this rendered frame share one search allowance.
 searchBudget=1.5;roundRobin=(roundRobin+1)%Math.max(1,activeNpcs.length);
 acc+=dt;while(acc>=1/120){simulate(1/120);acc-=1/120}
 // In Edit, render the static scene only when the view or geometry changes.
 if(mode==='edit'){
 const viewKey=[...cam,az,el,revision,canvas.width,canvas.height,canvas.clientWidth,canvas.clientHeight,selection.join(','),tool,grid,rig.triangleCount,...Object.values(p)].join('|');
 const previewing=advanceActorPreview(real);
 if(!previewing&&lastViewKey===viewKey){frameProfiler.noDraw();requestAnimationFrame(frame);return}
 lastViewKey=viewKey;
 }else lastViewKey='';
 if(foliageDirty)rebuild();
 frameProfiler.stage('sim');
 frameProfiler.gpuBegin();
 syncTerrainMesh();torches(time);
 frameProfiler.stage('world');
 beginActors();advanceClip(dt);
 if(spawn('player')&&!hiddenObjects.has(spawn('player')))drawPlayer(freeze?0:dt);
 for(const npc of activeNpcs)drawEnemy(npc);
 releaseUnusedSkins();frameProfiler.stage('actors');
 const count=render(...(isEditor()?editorCamera():camera()),time,land,weather(time,hero[0],hero[2]));
 frameProfiler.gpuEnd();frameProfiler.stage('render');
 if(mode==='edit'&&window.thumbnailPending)captureScenePreview();
 drawNpcBars();
 notice-=real;if(notice<=0)feedback.textContent='';
 canvas.style.filter=flash>.01?'brightness('+(1+flash)+')':'';
 $('#status').textContent=paused?'PAUSED':p.time!==1?p.time+'×':'';
 $('#guide').textContent=padMode?(editing?'D-pad  Navigate / Adjust     A  Select     B  Back':'LS Move   ·   RS Look   ·   A Jump   ·   X Light   ·   RT Heavy   ·   RB Reach   ·   R3 Lock   ·   Y Reset   ·   Menu Designer'):'WASD Move   ·   RMB drag Look   ·   Space Jump   ·   J / K Light / Heavy   ·   E Reach   ·   Q Lock   ·   R Target   ·   T Restart';
 if(document.pointerLockElement===canvas)$('#guide').textContent='WASD Move   ·   Mouse Look   ·   Space Jump   ·   J / K Light / Heavy   ·   Esc Pause';
 if(portrait)$('#guide').textContent='RMB drag Orbit   ·   Wheel Zoom   ·   F2 Back to game';
 frames++;elapsed+=wall;
 if(elapsed>.45){$('#stats').textContent=Math.round(frames/elapsed)+' FPS   '+(elapsed*1000/frames).toFixed(1)+' ms\n'+Math.round(count/1000)+'k tris   '+(5+staticDraws+shadowDraws+skinDraws.length)+' draws';elapsed=frames=0}
 updateMotionReadout();editorFrame();
 frameProfiler.finish(count,4+Number(!isEditor()||!viewStyle)+Number(isEditor()&&navOverlay)+staticDraws+shadowDraws+skinDraws.length);
 requestAnimationFrame(frame)
}
window.addEventListener("load",()=>requestAnimationFrame(frame));
