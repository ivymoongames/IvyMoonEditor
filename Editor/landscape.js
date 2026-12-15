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
 const sample=(i,j)=>baseGround(i*.5,j*.5)+gridSample(source,i,j,121);
 if(!profile||spawn('landscape').locked)return;
 const min=-Math.round(profile.size),max=-min;
 x*=2;z*=2;const r=radius*2;
 let changed=false;
 for(let iz=Math.max(min,Math.ceil(z-Math.max(.72,r)));iz<=Math.min(max,Math.floor(z+Math.max(.72,r)));iz++){
 for(let ix=Math.max(min,Math.ceil(x-Math.max(.72,r)));ix<=Math.min(max,Math.floor(x+Math.max(.72,r)));ix++){
 const distance=hypot(ix-x,iz-z);if(distance>=Math.max(.72,r))continue;
 const index=terrainIndex(ix,iz),weight=(1-distance/Math.max(r,1.25))**2*strength;
 if(brush==='paint'||brush==='erase'){
  scene.paint??=Array(14641).fill(0);currentPaint=scene.paint;
  scene.paint[index]=brush==='erase'?0:paintWeights(ix,iz,$('#terrainLayer').value,weight);
  changed=true;continue
 }
 const base=baseGround(ix/2,iz/2),current=base+source[index];
 let next;
 if(brush==='raise'||brush==='lower')next=current+(brush==='raise'?weight:-weight);
 else{
 const target=brush==='flatten'?level:(
 sample(ix-1,iz)+sample(ix+1,iz)+sample(ix,iz-1)+sample(ix,iz+1))/4;
 next=current+(target-current)*weight
 }
 const offset=Math.round(clamp(next-base,-terrainLimit,terrainLimit)*1000)/1000;
 if(heights[index]!==offset){heights[index]=offset;changed=true}
 }
 }
 if(!changed)return;
 if(brush!=='paint'&&brush!=='erase'){scene.terrain=heights;activeTerrain=heights;foliageDirty=true;invalidateNavigation()}
 const bounds=[Math.floor(x-r)-2,Math.floor(z-r)-2,Math.ceil(x+r)+2,Math.ceil(z+r)+2];
 if(dirtyRect)dirtyRect=bounds.map((v,i)=>i<2?Math.min(v,dirtyRect[i]):Math.max(v,dirtyRect[i]));
 else if(!terrainDirty)dirtyRect=bounds;
 terrainDirty=true;revision++;stroke.moved=true
}

function startLandscapeStroke(point){
 if(!profile||spawn('landscape').locked){toast('Create or unlock the landscape first');return null}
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

landscapeRadius.oninput=()=>{$('#radiusRead').textContent=landscapeRadius.value+' m';updateLandscapeHover(landscapeHover)};
function exportHeight(){
 const canvas=imageCanvas(121,121),ctx=canvas.getContext('2d'),img=ctx.createImageData(121,121);
 for(let i=0;i<14641;i++){
  const v=clamp(Math.round(ground((i%121-60)/2,(Math.floor(i/121)-60)/2)*8)+128,0,255);
  img.data.set([v,v,v,255],i*4)
 }
 ctx.putImageData(img,0,0);const a=document.createElement('a');a.download=scene.name+'-height.png';a.href=canvas.toDataURL();a.click()
}
function importHeight(){
 const file=document.createElement('input'),original=spawn('landscape');file.type='file';file.accept='image/png,image/jpeg';
 file.onchange=async()=>{
  try{
   const image=await createImageBitmap(file.files[0]),ctx=imageCanvas(121,121).getContext('2d');
   ctx.drawImage(image,0,0,121,121);image.close();
   const pixels=ctx.getImageData(0,0,121,121).data;
   if(original!==spawn('landscape')||original.locked)return;
   mutate(()=>{
    Object.assign(original.components.landscape,{shape:'Flat',height:0});
    scene.terrain=Array.from({length:14641},(_,i)=>(pixels[4*i]-128)/8)
   })
  }catch(e){toast(e.message)}
 };file.click()
}
