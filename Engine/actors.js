'use strict';
const hero=[0,0,4],enemy=[1.75,0,.05];
let yaw=0,facing=0,pitch=-.195,time=0,gait=0,pace=0,attack=null,hp=100,hit=0,kick=0,dead=0;
function local(o,yaw){
 const r=right(yaw),f=front(yaw);
 return (x,y,z)=>[o[0]+r[0]*x+f[0]*z,o[1]+y,o[2]+r[2]*x+f[2]*z]
}
function shade(o){
 let y=floorAt(o[0],o[2],o[1])+.012;
 rod([o[0],y-.006,o[2]],[o[0],y,o[2]],.43,.42,0x60788f,13)
}
function drawViking(){
 if(ground(hero[0],hero[2])>.001||floorAt(hero[0],hero[2],hero[1])>.01)shade(hero);
 animateHero(local(hero,facing))
}
function drawTarget(){
 if(enemy[1]>.05)shade(enemy);let c=hit>0?0xffdfb2:0x973729;
 function pt(x,y,z){let a=dead*1.52+.14*hit,z2=-z;return local(enemy,spawn("target").rot[1]*PI/180)(x,y*cos(a)+z2*sin(a)+.16*dead,y*sin(a)-z2*cos(a))}
 for(let s of [-1,1]){
 rod(pt(.16*s,.8,0),pt(.23*s,.08,0),.125,.09,wood);
 rod(pt(.29*s,1.35,0),pt(.55*s,.92,.12),.14,.092,wood)
 }
 rod(pt(0,.66,0),pt(0,1.4,0),.285,.355,c,9);rod(pt(0,1.33,0),pt(0,1.53,0),.41,.17,0x392934);
 rod(pt(0,1.47,0),pt(0,1.8,0),.15,.185,0xac774f);
 rod(pt(0,1.74,0),pt(0,1.96,0),.22,.05,0x526076);
 for(let [r,color] of [[.39,wood],[.33,c],[.235,0xffbf74],[.13,0x344358]])rod(pt(.15,1,.28),pt(.15,1,.45-r*.32),r,r,color,12)
}
