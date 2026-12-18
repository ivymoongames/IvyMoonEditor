'use strict';
const folPanel=$('#foliagePanel'),folRadius=$('#folRadius'),folAsset=$('#folAsset');
let folMode='paint',folHover=null,folSelected=new Set(),folScene;
function editableLayer(o){
 return foliageLayer(o)&&o.visible&&!o.locked&&(!o.scenery||profile?.decor)&&(!meshFilename(o.asset)||staticMeshes.has(o.asset))
}
function syncFoliagePanel(){
 const button=$('[data-tool="foliage"]');button.disabled=mode!=='edit';
 // The Content browser also builds before the viewport has initialized.
 folPanel.hidden=!button.classList.contains('on')||mode!=='edit';
 if(folPanel.hidden)return;
 const list=$('#folList'),layers=scene.objects.filter(foliageLayer),prev=folAsset.value;
 if(folScene!==scene.name){folSelected.clear();folScene=scene.name}
 const assets=[...foliageKinds,...meshResidency.names()];
 folAsset.replaceChildren(...assets.map(key=>new Option(catalog[key]?.[0]||key,key)));
 if(assets.includes(prev))folAsset.value=prev;
 list.replaceChildren();
 for(const layer of layers){
  const row=control(list,'div',''),check=control(row,'input','');
  check.type='checkbox';check.disabled=!editableLayer(layer);check.checked=folSelected.has(layer.id);
  check.setAttribute('aria-label','Paint '+layer.name);
  check.onchange=()=>{
   if(check.checked)folSelected.add(layer.id);else folSelected.delete(layer.id);
   selectObject(layer.id);syncFoliagePanel()
  };
  const b=action(row,layer.name,()=>{selectObject(layer.id);syncFoliagePanel()});
  b.classList.toggle('on',selected()===layer);b.title='Edit '+layer.name;
  control(row,'small',check.disabled?(layer.locked?'Locked':!layer.visible?'Hidden':layer.scenery&&!profile?.decor?'Scenery off':'Missing'):String(layer.instances.length))
 }
 const active=layers.filter(o=>editableLayer(o)&&folSelected.has(o.id));
 for(const b of document.querySelectorAll('[data-fol]'))b.classList.toggle('on',b.dataset.fol===folMode);
 $('#folHint').textContent=!profile?'Enable the landscape first.':!active.length?'Choose an asset and add a layer, or check existing layers.':
  folMode==='pick'?'Click near the base to make an object.':active.length+' active · Shift erases · [ ] radius';
 if(!layers.length)control(list,'small','Add your first layer above.')
}
function activateFoliage(layer,mode='paint'){
 if(!editableLayer(layer))return toast('Enable the layer and its scenery, or link the mesh');
 folSelected=new Set([layer.id]);folScene=scene.name;folMode=mode;selectObject(layer.id);setTool('foliage')
}
for(const b of document.querySelectorAll('[data-fol]'))b.onclick=()=>{folMode=b.dataset.fol;syncFoliagePanel();editorFrame()};
for(const input of document.querySelectorAll('#foliagePanel input[type=range]')){
 input.oninput=()=>{
  input.previousElementSibling.textContent=input.value+(input===folRadius?' m':'%');
  if(folHover)editorFrame()
 }
}
$('#folAdd').onclick=()=>addPaintLayer(folAsset.value);
function addPaintLayer(asset,source){
 if(mode!=='edit')return;
 if(!profile)return toast('Enable or create a landscape first');
 if(scene.objects.length>=2000)return toast('Scene object limit reached');
 const layer=makeLayer(asset);
 if(source){
  for(const key in meshDetailFields)layer.components.foliage[key]=source.components.renderer[key]??meshDetailFields[key][1];
  for(const key of ['materials','roughness','bump','relief'])if(source[key]!=null)layer[key]=copy(source[key]);
  if(source.components.vegetation){
   const v=layer.components.vegetation=copy(source.components.vegetation);
   v.cover=source.components.renderer.snow;
   v.trunk=source.components.collider?.width??v.trunk
  }else delete layer.components.vegetation;
  layer.components.foliage.collision=source.solid;
  folSelected.clear();folScene=scene.name
 }
 const names=new Set(scene.objects.map(o=>o.name));
 for(let i=2;names.has(layer.name);i++)layer.name=layer.name.replace(/ · [0-9]+$/,'')+' · '+i;
 folSelected.add(layer.id);folMode='paint';
 mutate(()=>{scene.objects.push(layer);selection=[layer.id]});setTool('foliage')
}
function drawFoliageBrush(){
 if(!folHover||!profile)return;
 const [x,,z]=folHover,r=folMode==='pick'?.55:+folRadius.value;
 for(const radius of [r,r*(1-$('#folFalloff').value/100)]){
  if(!radius)continue;
  ctx.beginPath();let started=false;
  for(let i=0;i<=64;i++){
   const a=tau*i/64,px=x+radius*cos(a),pz=z+radius*sin(a);
   const pt=project([px,snowSurface(px,pz)+.06,pz]);
   if(pt[2]<.05){started=false;continue}
   if(started)ctx.lineTo(pt[0],pt[1]);else ctx.moveTo(pt[0],pt[1]);started=true
  }
  ctx.strokeStyle='#11192399';ctx.lineWidth=radius===r?4:2;ctx.stroke();
  ctx.strokeStyle=folMode==='erase'||gesture?.erase?'#ff9b83':'#86ffce';ctx.lineWidth=radius===r?2:1;ctx.stroke()
 }
}
function beginFoliage(point,shift){
 const layers=scene.objects.filter(o=>editableLayer(o)&&folSelected.has(o.id));
 if(!profile||!layers.length){toast('Enable a landscape and check a foliage layer');return null}
 if(folMode==='pick'&&!shift){
  let closest=.55,best,index;
  for(const layer of layers)layer.instances.forEach(([x,z],i)=>{
   const d=hypot(x-point[0],z-point[2]);
   if(d<closest){closest=d;best=layer;index=i}
  });
  if(best)promoteInstance(best,index);else toast('Click closer to the base of a checked instance');
  return null
 }
 const stroke={kind:'foliage',before:copy(scene),radius:+folRadius.value,density:$('#folDensity').value/100,
  falloff:$('#folFalloff').value/100,erase:shift||folMode==='erase',layers,last:point,
  count:scene.objects.reduce((n,o)=>n+(o.instances?.length||0),0),buckets:new Map(),moved:false};
 if(!stroke.erase)for(const o of scene.objects.filter(foliageLayer)){
  if(!o.visible||o.scenery&&!profile.decor)continue;
  for(const [x,z,size] of o.instances)reserve(stroke,x,z,o.components.foliage.spacing*size)
 }
 stampFoliage(stroke,point,1);
 return stroke
}
// A two-metre spatial hash avoids scanning every painted object per candidate.
function reserve(s,x,z,spacing){
 const key=Math.floor(x/2)+128*Math.floor(z/2);
 if(!s.buckets.has(key))s.buckets.set(key,[]);
 s.buckets.get(key).push([x,z,spacing])
}
function tooClose(s,x,z,spacing){
 const ix=Math.floor(x/2),iz=Math.floor(z/2),reach=Math.ceil(spacing/2);
 for(let i=ix-reach;i<=ix+reach;i++)for(let j=iz-reach;j<=iz+reach;j++){
  const near=s.buckets.get(i+j*128);if(!near)continue;
  for(const [a,b,gap] of near)if((x-a)**2+(z-b)**2<Math.min(gap,spacing)**2)return true
 }
 return false
}
function stampFoliage(s,[cx,,cz],fraction){
 const r=s.radius;
 let changed=false;
 if(s.erase){
  for(const o of s.layers){
   const kept=o.instances.filter(([x,z])=>(x-cx)**2+(z-cz)**2>r*r);
   if(kept.length!==o.instances.length){o.instances=kept;changed=true}
  }
 }else{
  const configs=s.layers.map(o=>o.components.foliage);
  const weight=configs.reduce((n,c)=>n+c.weight,0);
  const meanArea=configs.reduce((n,c)=>n+c.weight*c.spacing**2,0)/weight;
  const attempts=Math.min(3000,Math.ceil(fraction*PI*r*r*s.density/meanArea));
  for(let i=0;i<attempts;i++){
   if(s.count>=50000){if(!s.warned)toast('50,000 foliage instances reached');s.warned=true;break}
   let pick=Math.random()*weight,j=0;
   while(j<configs.length-1&&pick>=configs[j].weight){pick-=configs[j].weight;j++}
   const cfg=configs[j],layer=s.layers[j];
   const radius=i===0&&fraction===1?0:sqrt(Math.random()),angle=randomAngle();
   if(s.falloff&&Math.random()*s.falloff>1-radius)continue;
   const x=+(cx+r*radius*cos(angle)).toFixed(3),z=+(cz+r*radius*sin(angle)).toFixed(3);
   const size=+(cfg.low+Math.random()*(cfg.high-cfg.low)).toFixed(3);
   if(Math.max(Math.abs(x),Math.abs(z))>terrainExtent()||tooClose(s,x,z,cfg.spacing*size))continue;
   if(surfaceUp(x,z)[1]<cos(cfg.slope*PI/180))continue;
   layer.instances.push([x,z,size,cfg.randomYaw?+randomAngle().toFixed(4):0]);
   reserve(s,x,z,cfg.spacing*size);s.count++;changed=true
  }
 }
 if(changed){s.moved=true;foliageDirty=true;invalidateNavigation();revision++}
}
function randomAngle(){return Math.random()*tau}
function moveFoliage(s,point){
 if(!point){s.last=null;return}
 if(!s.last){s.last=point;stampFoliage(s,point,1);return}
 const distance=flatDistance(s.last,point),step=s.radius*.38;
 if(distance<step)return;
 const start=s.last;
 for(let d=step;d<=distance;d+=step){
  s.last=mix(start,point,d/distance);stampFoliage(s,s.last,.25)
 }
}

