'use strict';
const hero=[0,0,4];
let enemy=[10000,0,10000];
let yaw=0,facing=0,pitch=-.195,time=0,pace=0,attack=null,hp=0,kick=0,dead=0;
function local(o,yaw){
 const r=right(yaw),f=front(yaw);
 return (x,y,z)=>[o[0]+r[0]*x+f[0]*z,o[1]+y,o[2]+r[2]*x+f[2]*z]
}

function drawPlayer(dt){
 const player=spawn('player'),base=local(hero,facing);
 const fall=animatorState(player).death||0;
 const at=fall&&!motionClip(player,'death')?fallenPose(base,fall):base;
 const mount=drawAnimatedActor(player,at,{
  airborne:!grounded,verticalSpeed:vy,body:p.body,flip:p.reverse>.5?-1:1,
  preview:rig.clips[+$('#clip').value],previewTime:paused?p.scrub:previewClock
 });
 if(mount)game.draw?.(mount,dt)
}
function fallenPose(base,fall,hit=0){
 const angle=fall*1.52+.14*hit,c=cos(angle),s=sin(angle);
 return (x,y,z)=>base(x,y*c-z*s+.16*fall,y*s+z*c)
}
function npcHeading({o,brain}){
 // Navigation points along +Z. Rendering and surface contacts face -Z.
 return (mode!=='edit'&&(o.components.agent?.enabled||o.components.gridUnit)?brain.heading:o.rot[1]*PI/180)+PI
}
function drawEnemy(n){
 if(n.o.components.gridUnit&&!n.hp)return;
 const {o,pos:enemy,hit,dead}=n;
 const base=local(enemy,npcHeading(n));
 const animated=dead&&o.components.skeletal.source!=='Training thrall'&&motionClip(o,'death');
 const at=fallenPose(o.components.gridUnit?(x,y,z)=>base(x,y+.065,z):base,animated?0:dead,hit);
 if(o.components.skeletal.source==='Training thrall'){
  const scale=visualScale(o);
  if(dead&&snowPack)surfaceTracks.bodyContact(o,role=>({Chest:at(0,1.35*scale,0),Pelvis:at(0,.78*scale,0),Head:at(0,1.7*scale,0)})[role],scale);
  return thrall((x,y,z)=>at(x*scale,y*scale,z*scale),hit)
 }
 drawAnimatedActor(o,at,{flash:hit>0})
}
function thrall(at,hit){
 let c=hit>0?0xffdfb2:0x973729;
 const pt=(x,y,z)=>at(-x,y,z);
 for(let s of [-1,1]){
 rod(pt(.16*s,.8,0),pt(.23*s,.08,0),.125,.09,wood);
 rod(pt(.29*s,1.35,0),pt(.55*s,.92,.12),.14,.092,wood)
 }
 rod(pt(0,.66,0),pt(0,1.4,0),.285,.355,c,9);rod(pt(0,1.33,0),pt(0,1.53,0),.41,.17,0x392934);
 rod(pt(0,1.47,0),pt(0,1.8,0),.15,.185,0xac774f);
 rod(pt(0,1.74,0),pt(0,1.96,0),.22,.05,0x526076);
 for(let [r,color] of [[.39,wood],[.33,c],[.235,0xffbf74],[.13,0x344358]])rod(pt(.15,1,.28),pt(.15,1,.45-r*.32),r,r,color,12)
}
