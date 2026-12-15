'use strict';
// Shared prop-local mesh. The secondary vertex attribute stores UV and occlusion.
// The upper half of the atlas is 4 x 2 cut ends. Bark wraps from the underside.
const logLayout=stackLayout();
function seededLogRandom(state){
 return ()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296)
}
function buildLogMesh(slot,height,sides,segments){
 const vertices=[];
 function logMesh(log,pile){
  const rand=seededLogRandom(28093+pile.indexOf(log)*2309);
  const {x,y,r,z}=log,phase=rand()*tau,twist=rand()*tau;
  const cell=log.tile,cu=(cell%4+.5)/4,cv=(Math.floor(cell/4)+.5)/4;
  const u0=.025+rand()*.36,brightness=.84+rand()*.21;
  const flipU=log.tile%2,flipV=log.tile%3===0;
  const vSpan=.32+rand()*.15,v0=.514+rand()*(.47-vSpan);
  const barkV=t=>v0+vSpan*(flipV?1-t:t);
  const back=-.42+rand()*.09,slant=.013*(rand()-.5);
  const cap=(radius,a,depth,shade)=>[
   x+radius*cos(a),y+radius*sin(a),depth,
   cu+.12*radius/r*cos(a+twist),cv+.12*radius/r*sin(a+twist),shade*brightness
  ];
  const centre=cap(0,0,z,1);
  const sections=[],rear=[];
  for(let i=0;i<sides;i++){
   const a=i*tau/sides-PI/2,dx=cos(a),dy=sin(a);
   const radius=r*(1+.036*sin(2*a+phase)+.022*sin(5*a+twist)+.033*(rand()-.5));
   const rim=z+slant*dx+.004*(rand()-.5),lip=radius*(.87+.082*rand());
   const cut=z+slant*dx*lip/r;
   const X=x+radius*dx,Y=y+radius*dy;
   let gap=Y,frontGap=Y;
   for(const other of pile){
    if(other===log)continue;
    const d=hypot(X-other.x,Y-other.y)-other.r;
    gap=Math.min(gap,d);
    frontGap=Math.min(frontGap,d+Math.max(0,z-other.z))
   }
   const ao=d=>.35+.65*clamp(d/.097,0,1);
   const bark=(length,depth,scale,shade)=>[
    x+radius*dx*scale,y+radius*dy*scale,depth,
    u0+.57*(flipU?1-length:length),barkV(i/sides),shade*brightness
   ];
   rear.push(cap(radius*.9,a,back,.68));
   const strip=[];
   for(let j=0;j<=segments;j++){
    const t=j/segments;
    const v=bark(.98*t,back+(rim-.012-back)*t,1.02-.02*t,
     ao(gap+(frontGap-gap)*t**6)*(.58+.42*Math.min(1,t*3)));
    // Coarse physical relief from the same bark texels used for fine shading.
    const displacement=height(v[3],v[4])+.002*sin(7*a+phase+6*t);
    v[0]+=dx*displacement;v[1]+=dy*displacement;
    strip.push(v)
   }
   strip.push(bark(1,rim+.003,.98,1.17*ao(frontGap)),
    bark(.986,cut,lip/radius,ao(frontGap)),
    cap(lip,a,cut,.75+.28*ao(frontGap)),cap(lip*.78,a,cut*.78+z*.22,.99));
   sections.push(strip)
  }
  for(let i=0;i<sides;i++){
   const a=sections[i],b=sections[(i+1)%sides];
   if(i===sides-1)for(let j=0;j<=segments+2;j++)b[j][4]=barkV(1);
   for(let j=0;j<a.length-1;j++)if(j!==segments+2)vertices.push(...a[j],...b[j],...a[j+1],...a[j+1],...b[j],...b[j+1]);
   vertices.push(...centre,...a.at(-1),...b.at(-1),x,y,back,cu,cv,.48,...rear[(i+1)%sides],...rear[i])
  }
 }
 for(const log of logLayout)logMesh(log,logLayout);
 // Expand generated triangles into the shared position / normal / UV format.
 const data=new Float32Array(vertices.length/6*9);
 for(let j=0,k=0;j<vertices.length;j+=18){
  const a=vertices.slice(j,j+3),b=vertices.slice(j+6,j+9),c=vertices.slice(j+12,j+15);
  const n=unit(cross(sub(b,a),sub(c,a)));
  for(let i=j;i<j+18;i+=6){
   data.set([...vertices.slice(i,i+3),...n,...vertices.slice(i+3,i+6)],k);k+=9
  }
 }
 const buf=gl.createBuffer();
 gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
 if(!slot.uvSets.length)slot.uvSets.push(surfaceUVs(data,9));
 return {buf,count:data.length/9,stride:36,slot,base:[1,1,1],factors:[.82,1,1,1]}
}
function stackLayout(){
 const rand=seededLogRandom(28093);
  let lower=[];
  const pile=[];
  for(let count=5;count>1;count--){
   const row=[];
   for(let i=0;i<count;i++){
    const r=.107+rand()*.032;
    let x=-.49,y=r-.006;
    if(!lower.length){
     if(i)x=row[i-1].x+(row[i-1].r+r)
    }else{
     // Rest the centre on the upper intersection of the two support circles.
     const a=lower[i],b=lower[i+1],dx=b.x-a.x,dy=b.y-a.y,d=hypot(dx,dy);
     const along=((a.r+r)**2-(b.r+r)**2+d*d)/(2*d);
     const rise=sqrt(Math.max(0,(a.r+r)**2-along**2));
     x=a.x+(along*dx-rise*dy)/d;
     y=a.y+(along*dy+rise*dx)/d
    }
    const log={x,y,r,z:.29+rand()*.17,tile:(pile.length*5)%8};
    row.push(log);pile.push(log)
   }
   lower=row
  }
  return pile
}
let logsMesh,distantLogs;
// Estimate only once from the original art. Color edits never modify height.
function estimateBarkHeight(original){
 const map=grayImage(original),ctx=map.getContext('2d'),w=map.width,h=map.height;
 const blurred=imageCanvas(w,h),low=blurred.getContext('2d');
 low.filter='blur(8px)';low.drawImage(map,0,0);
 const smooth=low.getImageData(0,0,w,h).data,pixels=ctx.getImageData(0,0,w,h),a=pixels.data;
 for(let i=0;i<a.length;i+=4){
  const end=i<a.length/2;
  const relief=(a[i]-smooth[i])*(end ? .36 : 1.35)+(end?0:.54*(smooth[i]-95));
  a[i]=a[i+1]=a[i+2]=128+relief
 }
 ctx.putImageData(pixels,0,0);return map
}
function rebuildBark(slot,image){
 const ctx=imageCanvas(128,128).getContext('2d');
 ctx.drawImage(image,0,0,128,128);
 const pixels=ctx.getImageData(0,0,128,128).data;
 const height=(u,v)=>clamp((pixels[4*(Math.floor(v*128)*128+Math.floor(u*128))]-128)*.00013,-.007,.008);
 if(logsMesh){gl.deleteBuffer(logsMesh.buf);gl.deleteBuffer(distantLogs.buf)}
 logsMesh=buildLogMesh(slot,height,32,14);
 distantLogs=buildLogMesh(slot,height,16,2)
}
const logImage=new Image();
logImage.onload=()=>{
 const height=estimateBarkHeight(logImage);
 const slot=materialSlot({title:'Spruce wood',prefix:'LogStack',files:{color:'LogStack.png'},images:{color:logImage,height},
  notes:{height:'Estimated from original bark'},
  guide:'Eight cut ends above a strip of bark. The logs share UV space.',
  onChange:ch=>{if(ch.key==='height')rebuildBark(slot,ch.image)}
 });
 rebuildBark(slot,height);
 materialAssets.set('logstack',{name:'Log Stack',slots:[slot],partsAt:d=>[d<4?logsMesh:distantLogs]});
 if(typeof revision!=='undefined')revision++
};
logImage.src=spruceAtlas;
