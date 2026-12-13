'use strict';

const landscapePanel=$('#landscapePanel');
const landscapeBrush=$('#landscapeBrush');
const landscapeRadius=$('#landscapeRadius');
const landscapeStrength=$('#landscapeStrength');
let landscapeHover=null,landscapePreviewPending=false;

function syncLandscapeControls(){
 $('[data-tool="landscape"]').disabled=mode!=='edit';
 landscapePanel.hidden=tool!=='landscape'||mode!=='edit';
 if(landscapePanel.hidden)landscapeHover=null
}

function updateLandscapeHover(point){
 landscapeHover=point;
 if(landscapePreviewPending)return;
 landscapePreviewPending=true;
 requestAnimationFrame(()=>{
 landscapePreviewPending=false;
 if(tool==='landscape'&&mode==='edit')editorFrame()
 })
}

function drawLandscapeBrush(){
 if(!landscapeHover)return;
 const [x,,z]=landscapeHover,radius=Number(landscapeRadius.value);
 let previous;
 for(let i=0;i<=52;i++){
 const angle=tau*i/52,px=x+radius*cos(angle),pz=z+radius*sin(angle);
 const point=project([px,ground(px,pz)+.05,pz]);
 if(previous){line(previous,point,'#101e28cc',4);line(previous,point,'#a6ffdc',2)}
 previous=point
 }
}

function paintLandscape(x,z,stroke){
 const {brush,radius,strength,level}=stroke;
 const heights=scene.terrain??Array(terrainSide**2).fill(0);
 const source=brush==='smooth'?heights.slice():heights;
 const min=-terrainRadius+1,max=terrainRadius-1;
 let changed=false;
 for(let iz=Math.max(min,Math.ceil(z-radius));iz<=Math.min(max,Math.floor(z+radius));iz++){
 for(let ix=Math.max(min,Math.ceil(x-radius));ix<=Math.min(max,Math.floor(x+radius));ix++){
 const distance=hypot(ix-x,iz-z);if(distance>=radius)continue;
 const index=terrainIndex(ix,iz),weight=(1-distance/radius)**2*strength;
 const base=baseGround(ix,iz),current=base+source[index];
 let next;
 if(brush==='raise'||brush==='lower')next=current+(brush==='raise'?weight:-weight);
 else{
 const target=brush==='flatten'?level:(
 baseGround(ix-1,iz)+source[index-1]+baseGround(ix+1,iz)+source[index+1]+
 baseGround(ix,iz-1)+source[index-terrainSide]+baseGround(ix,iz+1)+source[index+terrainSide])/4;
 next=current+(target-current)*weight
 }
 const offset=Math.round(clamp(next-base,-terrainLimit,terrainLimit)*1000)/1000;
 if(heights[index]!==offset){heights[index]=offset;changed=true}
 }
 }
 if(!changed)return;
 scene.terrain=heights;setActiveTerrain(heights);terrainDirty=true;revision++;stroke.moved=true
}

function startLandscapeStroke(point){
 const stroke={kind:'landscape',before:copy(scene),brush:landscapeBrush.value,radius:Number(landscapeRadius.value),
 strength:Number(landscapeStrength.value),level:point[1],last:point};
 paintLandscape(point[0],point[2],stroke);
 return stroke
}

function moveLandscapeStroke(point,stroke){
 if(!point){stroke.last=null;return}
 if(!stroke.last){
 stroke.last=point;paintLandscape(point[0],point[2],stroke);return
 }
 const [x,,z]=stroke.last,dx=point[0]-x,dz=point[2]-z,distance=hypot(dx,dz);
 const spacing=Math.max(.2,stroke.radius*.2),count=Math.floor(distance/spacing);
 for(let i=1;i<=count;i++){
 const t=i*spacing/distance;
 paintLandscape(x+dx*t,z+dz*t,stroke)
 }
 if(count)stroke.last=[x+dx*count*spacing/distance,point[1],z+dz*count*spacing/distance]
}

landscapeRadius.oninput=()=>updateLandscapeHover(landscapeHover);
