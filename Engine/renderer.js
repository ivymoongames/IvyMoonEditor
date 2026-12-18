'use strict';
const contextReady=startupProfile.span('WebGL context');
const canvas=$('#world'), gl=canvas.getContext('webgl2',{antialias:true,alpha:false});
if(!gl)throw Error('WebGL 2 required. Enable browser hardware acceleration.');
const canvasSamples=gl.getParameter(gl.SAMPLES);
contextReady();
const {sin,cos,sqrt,PI,hypot,atan2,exp}=Math, tau=PI*2;
const add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]],mul=(a,m)=>[a[0]*m,a[1]*m,a[2]*m],sub=(a,b)=>add(a,mul(b,-1)),
dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],
unit=a=>mul(a,1/(hypot(...a)||1)),mix=(a,b,t)=>add(a,mul(sub(b,a),t)),
up=[0,1,0],right=y=>[cos(y),0,-sin(y)],front=y=>[-sin(y),0,-cos(y)];
const softwareGL=gl.getExtension('WEBGL_debug_renderer_info');
const slowGPU=softwareGL&&/swiftshader|llvmpipe|software/i.test(gl.getParameter(softwareGL.UNMASKED_RENDERER_WEBGL));
// Scene settings are authored on Post Process. Keep the existing device scale
// independent so a project never writes the local performance preference.
const qualityFields={
 renderScale:['Render scale',1,.5,1.5,.05,'Multiplier on the local render scale. Larger frames cost more memory.'],
 fxaaStrength:['FXAA strength',.75,0,1,.05,'Edge smoothing for modes with FXAA. High values can soften fine text.'],
 specularAA:['Specular AA',.5,0,1,.05,'Soften glossy highlights where surface normals change rapidly.'],
 normalFilter:['Normal filtering',.5,0,1,.05,'Compensate for unresolved detail in normal map mip levels.']
};
const qualityChoices={
 edgeAA:['Anti-aliasing',['Auto','Off','FXAA','2× MSAA','4× MSAA','4× MSAA + FXAA']],
 textureFilter:['Texture filtering',['Trilinear','Bilinear','Pixel art']],
 textureAnisotropy:['Anisotropy',['Auto','1×','2×','4×','8×','16×']]
};
const qualityDefaults=Object.fromEntries([
 ...Object.entries(qualityFields).map(([k,row])=>[k,row[1]]),
 ...Object.entries(qualityChoices).map(([k,row])=>[k,row[1][0]])
]);
const neutralQuality={...qualityDefaults,specularAA:0,normalFilter:0};
// These are scene policies, separate from image settings and animation tracks.
const budgetFields={},budgetChoices={budgetMode:['Profile',['Off','Auto','Desktop','Mobile']]};
for(const device of ['Desktop','Mobile']){
 const mobile=device==='Mobile';
 budgetFields[device+'FPS']=['Target FPS',mobile?30:60,10,240,1,'Frame-time goal for F3. Simulation and refresh rate are unchanged.'];
 budgetFields[device+'Pixels']=['Max megapixels',mobile?1:2.1,.1,32,.1,'Upper limit for the internal scene buffer.'];
 budgetChoices[device+'Samples']=['Max MSAA',mobile?['2×','1×','4×']:['4×','2×','1×']];
 budgetFields[device+'Draws']=['Draw calls',mobile?250:750,1,50000,1,'Estimated submissions per frame including shadows and post effects.'];
 budgetFields[device+'Tris']=['Triangles (k)',mobile?250:1000,1,50000,1,'Main view triangle estimate in thousands.'];
 budgetFields[device+'Textures']=['Textures (MiB)',mobile?128:512,1,16384,1,'Warning threshold for tracked texture allocations.']
}
const budgetDefaults=Object.fromEntries([
 ...Object.entries(budgetFields).map(([key,row])=>[key,row[1]]),
 ...Object.entries(budgetChoices).map(([key,row])=>[key,row[1][0]])
]);
let activeBudget=null;
function resolveBudget(post){
 const mode=post?.visible&&post.budgetMode;
 if(!mode||mode==='Off')return null;
 const device=mode==='Auto'?(document.body.classList.contains('touchUI')?'Mobile':'Desktop'):mode;
 const read=suffix=>post[device+suffix]??budgetDefaults[device+suffix];
 return {device,fps:read('FPS'),pixels:read('Pixels')*1e6,samples:parseInt(read('Samples'),10),
  draws:read('Draws'),triangles:read('Tris')*1000,textures:read('Textures')}
}
const cinemaFields={
 enabled:['Enabled',true],source:['Play camera',''],physicalLens:['Use physical lens',true],
 focalLength:['Focal length (mm)',35,8,250],sensorWidth:['Sensor width (mm)',36,5,70],
 aperture:['Aperture (f/)',2.8,.7,32],physicalExposure:['Camera exposure',false],
 shutter:['Shutter (1/s)',60,1,8000],iso:['ISO',400,25,25600],
 depthOfField:['Depth of field',false],focusTarget:['Focus target',''],
 focusDistance:['Focus distance (m)',5,.05,500],focusOffset:['Focus offset (m)',0,-50,50],
 blurLimit:['Blur limit (px)',8,0,24]
};
const gradeFields={
 temperature:['Warmth',0,-1,1],tintShift:['Green / magenta',0,-1,1],
 contrast:['Contrast',1,0,2],saturation:['Saturation',1,0,2],
 liftGamma:['Gamma',1,.25,3],vignette:['Vignette',0,0,1],
 meterStrength:['Metering strength',.7,0,1],adaptSpeed:['Adaptation rate',3,.1,12],
 localExposure:['Local exposure',0,0,1]
};
const gradeDefaults={hdr:false,autoExposure:false,...Object.fromEntries(Object.entries(gradeFields).map(([k,row])=>[k,row[1]]))};
let cinemaPreview='',cineFrame=null;
function cinematicShot(view){
 const pose=o=>window.propertyAnimator?.pose(o)||o;
 const find=id=>scene.objects.find(o=>o.id===id&&o.visible&&!hiddenObjects.has(o));
 const owner=isEditor()?cinemaPreview&&find(cinemaPreview):spawn('player');
 cineFrame=null;
 const c=owner?.components?.cinematicCamera;
 if(!c?.enabled)return view;
 const source=owner.type==='player'&&c.source?find(c.source):owner;
 const camera=pose(source);
 const data=camera?.components?.cinematicCamera;
 if(!data?.enabled||!isEditor()&&camera.type!=='player'&&camera.type!=='cinecamera')return view;
 const placed=camera.type==='cinecamera';
 const shot={...view};
 if(placed){
  const axes=axesFor(camera.rot);
  shot.pos=camera.pos;shot.dir=axes[2];shot.cameraRight=mul(axes[0],-1);
  shot.width=0;shot.fov=68;shot.near=.025;shot.fixed=true
 }
 if(data.physicalLens){
  shot.width=0;shot.fov=360/PI*Math.atan(data.sensorWidth/(2*data.focalLength))
 }
 const target=data.focusTarget&&find(data.focusTarget);
 const point=target&&(actor(target)?liveActor(target):
  staticInstances.find(e=>e.object===target)?.pose?.pos||pose(target).pos);
 const ev=Math.log2(data.aperture*data.aperture*data.shutter*100/data.iso);
 cineFrame={...data,point,ev,offset:data.physicalExposure?clamp(7-ev,-10,10):0};
 return shot
}
let imageQuality=neutralQuality;
const maxSceneSide=Math.min(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),gl.getParameter(gl.MAX_TEXTURE_SIZE));
function pixelScale(){
 const device=p.scale*(slowGPU&&document.body.classList.contains('playing') ? .64 : 1);
 const w=canvas.clientWidth,h=canvas.clientHeight;
 const scale=Math.min(device*imageQuality.renderScale,maxSceneSide/Math.max(1,w,h));
 if(!activeBudget||Math.round(w*scale)*Math.round(h*scale)<=activeBudget.pixels)return scale;
 // Leave half a pixel on each axis for the integer canvas dimensions.
 return Math.max(0,Math.sqrt(activeBudget.pixels/Math.max(1,w*h))-.5/Math.max(1,Math.min(w,h)))
}
function resize(){canvas.width=Math.round(canvas.clientWidth*pixelScale());canvas.height=Math.round(canvas.clientHeight*pixelScale());gl.viewport(0,0,canvas.width,canvas.height)}
window.onresize=resize;resize();
// Payload estimates only. Track allocations by object so replacements and resizes
// don't accumulate. No driver readback or per-frame walk of the material catalog.
const textureBudget=(()=>{
 const sizes=new WeakMap();
 let bytes=0;
 function release(id){bytes-=sizes.get(id)||0;sizes.delete(id)}
 function allocate(id,w,h,levels=1,bpp=4,faces=1){
  release(id);
  let size=0;
  while(levels-- > 0){
   size+=w*h*bpp*faces;
   if(w===1&&h===1)break;
   w=Math.max(1,w>>1);h=Math.max(1,h>>1)
  }
  sizes.set(id,size);bytes+=size
 }
 return {allocate,release,get mib(){return bytes/1048576}}
})();
// Shared by world and material shaders. Mip is an isotropic footprint estimate.
const diagnosticShader=`
const vec4 layerCost=vec4(.125,.039,.008,1.);
vec3 mipTint(vec2 uv,ivec2 size){
 vec2 st=uv*vec2(size);
 float lod=log2(max(1.,max(length(dFdx(st)),length(dFdy(st)))));
 float level=min(floor(lod),floor(log2(float(max(size.x,size.y)))));
 return level<1.?vec3(.13,.38,1.):level<2.?vec3(.06,.9,1.):
        level<3.?vec3(.2,.86,.34):level<4.?vec3(1.,.83,.1):
        level<5.?vec3(1.,.32,.05):vec3(.96,.12,.57);
}
vec3 channelView(int style,vec3 n,float visibility,float ao,vec2 rm,vec3 emission){
 if(style==5)return vec3(visibility);
 if(style==6)return vec3(ao);
 if(style==7)return n*.5+.5;
 if(style==8)return vec3(rm.x);
 if(style==9)return vec3(rm.y);
 if(style==10)return emission/(1.+emission);
 return vec3(.16);
}
`;
// Submit both scene programs before asking the driver for their status.
// Link success also guarantees that the attached stages compiled.
const parallelCompile=gl.getExtension('KHR_parallel_shader_compile');
function attachSceneShader(target,type,source){
 const shader=gl.createShader(type);
 gl.shaderSource(shader,'#version 300 es\nprecision highp float;\n'+source);
 gl.compileShader(shader);gl.attachShader(target,shader);gl.deleteShader(shader)
}
function checkSceneProgram(target,name){
 if(gl.getProgramParameter(target,gl.LINK_STATUS))return;
 const logs=(gl.getAttachedShaders(target)||[]).map(s=>gl.getShaderInfoLog(s));
 throw Error(name+' shader link failed: '+[gl.getProgramInfoLog(target),...logs].filter(Boolean).join('\n'))
}
function finishScenePrograms(){
 for(const [target,name] of [[program,'Main'],[surfaceProgram,'Mesh']]){
  const done=startupProfile.span(name+' shader link check and remaining wait');
  const pending=parallelCompile&&!gl.getProgramParameter(target,parallelCompile.COMPLETION_STATUS_KHR);
  try{checkSceneProgram(target,name)}
  catch(error){done('failed');throw error}
  done(pending?'pending at check':parallelCompile?'already linked':'')
 }
 gl.useProgram(program)
}
const mainShaderReady=startupProfile.span('Main shader submission');
const program=gl.createProgram();
function compile(type,src){attachSceneShader(program,type,src)}
compile(gl.VERTEX_SHADER,`
${skinVertexSource}
${snowVertexSource}
out vec3 smoothNormal;
uniform vec4 actorTint;
out vec3 clothPoint;
layout(location=0) in vec3 pos;layout(location=1) in vec3 color;
layout(location=5) in vec3 ribbonData;
layout(location=6) in vec2 spriteCorner;
out vec3 ribbon;
uniform vec3 eye,R,U,F,light;uniform vec3 clipParams;uniform vec2 proj;uniform vec4 env;

uniform int terrainVertices;flat out highp int terrainPart;uniform highp int viewStyle;out vec3 edgeCoord;out vec3 tint;out vec3 ray;flat out float mode;
uniform bool isTerrain;
uniform highp sampler2D snowNormals;
uniform float snowSmoothing;
uniform highp ivec2 contactVertices;
void main(){
 clothPoint=pos;
 smoothNormal=vec3(0.);
 ribbon=ribbonData;
 terrainPart=gl_VertexID<terrainVertices?1:0;mode=env.w;
 edgeCoord=vec3(0.);edgeCoord[gl_VertexID%3]=1.;
 if(mode==0.){
 gl_Position=vec4(pos.xy,1.,1.);ray=clipParams.z>.5?F:F+R*pos.x/proj.x+U*pos.y/proj.y;tint=color;return;}
 vec3 d=snowVertex(pos,color);
 if(isTerrain&&terrainPart==1&&snowSmoothing>0.&&
    (gl_VertexID<contactVertices.x||gl_VertexID>=contactVertices.y)){
  vec4 packedNormal=textureLod(snowNormals,(pos.xz*2.+60.5)/121.,0.);
  smoothNormal=(packedNormal.xyz*255.-128.)/127.;
  ribbon.x=snowSmoothing*packedNormal.w;
 }
 if(mode==6.){
  float a=ribbonData.z;
  vec2 q=mat2(cos(a),sin(a),-sin(a),cos(a))*spriteCorner;
  d+=.5*ribbonData.y*(R*q.x+U*q.y);
  ribbon=vec3(ribbonData.x,spriteCorner);
 }
 if(skinned){d=skinPosition(pos);smoothNormal=posedNormal;}
 d-=eye;float z=dot(d,F);
 gl_Position=vec4(dot(d,R)*proj.x,dot(d,U)*proj.y,clipParams.x*z+clipParams.y,mix(z,1.,clipParams.z));
 gl_PointSize=clamp(10./max(.1,z),1.,4.);
 tint=skinned?mix(color*actorTint.rgb,actorTint.rgb,actorTint.a):color;
 ray=d;
}`);
compile(gl.FRAGMENT_SHADER,`
in vec3 smoothNormal;
in vec3 clothPoint;
uniform vec3 actorCoat,coatTint;
in vec3 ribbon;
uniform vec2 ribbonStyle;
uniform float snowSmoothing;
uniform bool isTerrain;
vec3 surfaceNormal(vec3 r){
 vec3 face=normalize(cross(dFdx(r),dFdy(r)));
 if(dot(smoothNormal,smoothNormal)<1e-8)return face;
 vec3 n=normalize(smoothNormal);
 if(isTerrain&&snowSmoothing>0.){
  // Retain the derivative of GPU contact displacement across the rounded base.
  vec3 raw=normalize(cross(dFdx(clothPoint),dFdy(clothPoint)));
  if(dot(n,raw)<0.)n=-n;
  return normalize(face+(n-raw)*ribbon.x);
 }
 return dot(n,face)<0.?-n:n;
}
uniform bool skinned;uniform highp int viewStyle;uniform bool showEdges;in vec3 edgeCoord;in vec3 tint;in vec3 ray;flat in float mode;
layout(location=0) out vec4 pixel;
layout(location=1) out vec4 bloomMask;
${shadowSampling}
${diagnosticShader}
${groundContact}
flat in highp int terrainPart;
uniform sampler2D layer0,layer1,layer2,layer3,layer4,weightMap,canvasMap;
uniform vec3 layerTint[5];
uniform vec2 layerResponse[5];
uniform float clock,dawn;uniform vec3 light;
uniform vec3 eye;uniform vec4 backdrop;

uniform vec4 env;
uniform vec2 player;
uniform bool panelReceives;
uniform bool tracksOn;
uniform highp sampler2D trackMap;
uniform vec4 trackArea,trackStyle;
uniform vec3 trackTrace;
uniform vec2 trackFinish;
float stampAt(vec2 uv){return textureLod(trackMap,uv,0.).r;}
float cavityDepth(float raw){return max(0.,(raw-.2)*1.25);}
float bankHeight(float raw){
 return smoothstep(0.,.15,raw)*(1.-smoothstep(.15,.36,raw));
}
float compressionAt(vec2 uv){
 float raw=stampAt(uv);
 return cavityDepth(raw)-trackFinish.x*.36*bankHeight(raw);
}
// A height below the undisturbed surface is positive. Stop at the first
// crossing, then interpolate the last interval to soften discrete layers.
void imprint(vec2 xz,float snow,inout vec3 color,inout float rough,out vec3 slope,out float sun){
 slope=vec3(0.);sun=1.;
 float dist=length(ray);
 float mask=mix(1.,snow,trackTrace.z)*(1.-smoothstep(.72*trackArea.w,trackArea.w,dist));
 if(mask<=0.)return;
 vec2 uv=xz*trackArea.x+.5;
 float raw=stampAt(uv);
 if(raw<.003)return;
 float h=cavityDepth(raw);
 // Parallax shortens the visible cavity at grazing angles. Keep the
 // compressed surface tinted across the original sole, including its lip.
 float contact=h;
 float nearWeight=1.-smoothstep(.55*trackArea.z,trackArea.z,dist);
 float depth=trackStyle.x*mask;
 if(nearWeight>0.&&depth>0.){
  if(h>0.&&trackStyle.w>0.&&clipParams.z<.5){
   vec3 view=normalize(ray);
   vec2 shift=view.xz/max(-view.y,.32)*trackArea.x*depth*trackStyle.w*nearWeight;
   float gap=h;
   for(int i=1;i<=16;i++){
    float layer=float(i)/trackTrace.x;
    float nextGap=cavityDepth(stampAt(uv+shift*layer))-layer;
    if(nextGap<=0.){
     h=layer-(1.-gap/(gap-nextGap))/trackTrace.x;
     uv+=shift*h;break;
    }
    gap=nextGap;
   }
  }
  vec2 e=vec2(trackArea.y,0.);
  vec2 grad=vec2(compressionAt(uv+e)-compressionAt(uv-e),compressionAt(uv+e.yx)-compressionAt(uv-e.yx));
  slope.xz=grad*(.5*trackArea.x/trackArea.y)*depth*nearWeight*trackStyle.y;
  if(h>0.&&trackTrace.y>0.&&sunVector.y>0.){
   vec2 toward=sunVector.xz*depth*trackArea.x/max(.16,sunVector.y);
   float block=0.;
   for(int i=1;i<=4;i++){
    float rise=h*float(i)*.2;
    block=max(block,h-rise-compressionAt(uv+toward*rise));
   }
   sun-=smoothstep(.035,.38,block)*trackTrace.y*mask*nearWeight;
  }
 }
 float pressed=mix(contact,h,.28)*mask;
 float bank=bankHeight(raw)*trackFinish.x*mask*nearWeight;
 color*=1.+bank*.19-pressed*trackStyle.z;
 color=mix(color,color*vec3(.72,.94,1.12)+vec3(.035,.062,.085),pressed*trackFinish.y);
 rough=mix(rough,min(rough,mix(.48,.13,trackFinish.y)),pressed);
}
${skySource}
float terrainContact(vec3 world){
 float dist=length(world-eye);
 if(!shadowsEnabled||contactSettings.x<=0.||dist>=24.)return 1.;
 float foot=.89*contactSettings.x*exp(-6.*length(world.xz-player));
 return mix(groundOcclusion(world)*(1.-foot),1.,smoothstep(14.,24.,dist));
}
void main(){
 bloomMask=vec4(0.);
 if(viewStyle==12){pixel=mode==0.?vec4(0.,0.,0.,1.):layerCost;return;}
 if(mode==3.){pixel=vec4(tint,.42);return;}
 if(mode==6.){
  vec2 q=abs(ribbon.yz);
  float r=length(q);
  float mask=pow(max(0.,1.-r),2.);
  if(env.y==1.)mask=1.-smoothstep(.65,1.,q.x+q.y);
  if(env.y==2.)mask=max(mask,(1.-smoothstep(.0,.055,q.x*q.y))*(1.-smoothstep(.0,1.,r)));
  if(env.y==3.){
   float band=abs(r-.81);
   float aa=clamp(fwidth(r),.008,.12);
   mask=.76*(1.-smoothstep(.025,.025+aa,band))+.24*(1.-smoothstep(.0,.18,band));
  }
  if(env.y==4.){
   float wisps=noise(ribbon.yz*3.1+2.7)*.65+noise(ribbon.yz*7.8)*.35;
   mask=(1.-smoothstep(.05,.96,r))*(.25+wisps)*(1.-smoothstep(.38,.92,r-.33*wisps));
  }
  if(env.y==5.)mask=1.-smoothstep(.48,.94,length(q*vec2(1.5,1.))+.16*q.x);
  if(env.y==6.){
   float edge=r+.105*noise(ribbon.yz*4.1+3.)+.045*noise(ribbon.yz*11.);
   mask=1.-smoothstep(.86,.96,edge);
   float shading=.69+.27*sqrt(max(0.,1.-r*r))+.24*ribbon.z-.12*ribbon.y;
   pixel=vec4(tint*shading,ribbon.x*mask);return;
  }
  pixel=vec4(tint,ribbon.x*mask);
  if(env.y<4.)bloomMask=pixel;
  return;
 }
 if(mode==5.){
  float d=abs(ribbon.y);
  float core=1.-smoothstep(.0,.24,d);
  float veil=1.-smoothstep(.0,1.,d);
  vec4 texel=vec4(1.);
  if(ribbonStyle.y>0.)texel=texture(canvasMap,vec2(ribbon.z,.5+.5*ribbon.y));
  float strength=mix(veil,.34*veil+.66*core,ribbonStyle.x);
  vec3 rgb=mix(tint,vec3(1.),.44*core*ribbonStyle.x)*texel.rgb;
  pixel=vec4(rgb,ribbon.x*strength*texel.a);bloomMask=pixel;return;
 }
 if(mode==4.){
  vec4 texel=texture(canvasMap,tint.xy);
  if(texel.a<.5)discard;
  vec3 normal=surfaceNormal(ray);
  vec2 shadow=panelReceives?shadowAt(ray+eye,normal,true):vec2(1.);
  float visibility=shadow.x;
  float lit=visibility*max(0.,dot(normal,sunVector));
  vec3 lightLevel=indirectLight(ray+eye,normal,skyFill(normal))*shadow.y+sunRadiance*lit;
  lightLevel*=mix(.52,1.,visibility);
  vec3 shaded=sceneDisplay(pow(texel.rgb,vec3(2.2))*lightLevel);
  if(viewStyle>=15)pixel=vec4(probeView(viewStyle,ray+eye,normal,-normalize(ray),.85),1.);
  else if(viewStyle==13)pixel=vec4(panelReceives?coverageAt(ray+eye):vec3(.16),1.);
  else if(viewStyle==14)pixel=vec4(vec3(shadow.y),1.);
  else if(viewStyle==4)pixel=vec4(sceneDisplay(.5*lightLevel),1.);
  else if(viewStyle==11)pixel=vec4(mipTint(tint.xy,textureSize(canvasMap,0)),1.);
  else if(viewStyle>=5)pixel=vec4(channelView(viewStyle,normal,visibility,1.,vec2(.85,0.),texel.rgb*tint.z),1.);
  else pixel=vec4(viewStyle==0?mix(shaded,linearScene?pow(texel.rgb,vec3(2.2)):texel.rgb,tint.z):texel.rgb,1.);
  return;
 }
 vec3 c=tint;

 vec2 material=vec2(.85,0.);
 vec3 trackSlope=vec3(0.);
 float trackSun=1.;
 if(isTerrain&&terrainPart==1){
  vec2 xz=ray.xz+eye.xz,uv=xz*.5;
  vec4 w=texture(weightMap,(xz*2.+60.5)/121.);
  float snowWeight=max(0.,1.-dot(w,vec4(1.)));
  vec3 blended=texture(layer0,uv).rgb*layerTint[0]*snowWeight+
    texture(layer1,uv).rgb*layerTint[1]*w.r+texture(layer2,uv).rgb*layerTint[2]*w.g+
    texture(layer3,uv).rgb*layerTint[3]*w.b+texture(layer4,uv).rgb*layerTint[4]*w.a;
  material=layerResponse[0]*snowWeight+layerResponse[1]*w.r+layerResponse[2]*w.g+
     layerResponse[3]*w.b+layerResponse[4]*w.a;
  c=pow(blended,vec3(1./2.2));
  if(viewStyle==0)c*=.92+.1*noise(xz*2.)+.06*noise(xz*23.);
  if(tracksOn&&!captureMode&&viewStyle!=3)imprint(xz,snowWeight,c,material.x,trackSlope,trackSun);
 }
 if(skinned&&actorCoat.y>.001&&actorCoat.z>0.){
  vec2 field=clothPoint.xy+clothPoint.z*vec2(.48,.73);
  float grain=noise(field*25.)*.65+noise(field*77.)*.35;
  float relative=ray.y+eye.y-actorCoat.x;
  float wet=1.-smoothstep(actorCoat.y-.12,actorCoat.y+.075,relative+.17*(grain-.5));
  float snow=wet*actorCoat.z*smoothstep(.1,.59,grain+.12*surfaceNormal(ray).y)*smoothstep(0.,.08,actorCoat.y);
  c=mix(c,coatTint*(.82+.24*grain),snow);
  material.x=mix(material.x,.91,snow);
 }
 if(mode==1.&&skinned)material.x=filteredRoughness(material.x,smoothNormal,vec3(0.),0.);
 if(viewStyle>=5&&mode==1.){
  vec3 n=normalize(surfaceNormal(ray)+trackSlope);
  vec2 shadow=shadowAt(ray+eye,n,!isTerrain);
  vec3 result=channelView(viewStyle,n,shadow.x,screenOcclusion(ray,n),material,vec3(0.));
  if(viewStyle==13)result=coverageAt(ray+eye);
  if(viewStyle==14)result=vec3(isTerrain?terrainContact(ray+eye):shadow.y);
  if(viewStyle>=15)result=probeView(viewStyle,ray+eye,n,-normalize(ray),material.x);
  if(viewStyle==11&&isTerrain&&terrainPart==1)result=mipTint((ray.xz+eye.xz)*.5,textureSize(layer0,0));
  pixel=vec4(result,1.);return;
 }
 if(viewStyle>0&&viewStyle<4&&mode==1.){
  vec3 widths=max(fwidth(edgeCoord),vec3(.000001));
  vec3 edge=smoothstep(vec3(0.),widths*(viewStyle==3?1.05:.86),edgeCoord);
  float wire=1.-min(edge.x,min(edge.y,edge.z));
  if(viewStyle==3){
   pixel=vec4(mix(vec3(.095,.117,.147),vec3(.56,.89,.82),wire),1.);return;
  }
  if(viewStyle==2){
   vec3 normal=surfaceNormal(ray);
   float key=max(dot(normal,normalize(vec3(-.4,.77,.45))),0.);
   c=vec3(.45,.49,.55)*(.48+.83*key+.17*normal.y);
  }
  if(viewStyle!=0){
   pixel=vec4(showEdges?mix(c,vec3(.025,.09,.10),wire*.9):c,1.);return;
  }
 }
 if(mode==0.&&viewStyle!=0){pixel=vec4(.095,.117,.147,1.);return;}
 vec3 dir=normalize(ray),world=ray+eye;
 float angle=distance(dir,sunVector);
 if(mode==0.){
  c=environmentSky(dir,dawn,clock)*skyRadiance
    +sunRadiance*vec3(1.,.81,.45)*exp(-angle*10.)*dawn;
 }
 if(mode==1.){
 if(viewStyle==4){c=vec3(.73);material=vec2(.85,0.);}
 else if(!isTerrain&&!skinned){
  c*=.96+.07*hash(floor((world.xy+world.z*.53)*54.));
 }
 if(isTerrain)c*=terrainContact(world);
 vec3 geometric=surfaceNormal(world);
 vec2 shadow=shadowAt(world,geometric,!isTerrain);
 geometric=normalize(geometric+trackSlope);
 float visibility=shadow.x*trackSun;
 float facing=max(dot(geometric,sunVector),0.);
 vec3 albedo=pow(max(c,vec3(0)),vec3(2.2));
 vec3 fire=vec3(0.);
 for(int i=0;i<lightCount;i++){
  vec3 d=lightPosition[i].xyz-world;
  fire+=albedo*max(0.,dot(geometric,d/max(length(d),.001)))*localEnergy(i,d);
 }
 float ambientVisibility=screenOcclusion(ray,geometric)*shadow.y;
 c=albedo*(indirectLight(world,geometric,skyFill(geometric))*ambientVisibility+.7*sunRadiance*visibility*facing)+fire;
 // Vertex-colored surfaces have no material maps. Use a rough dielectric.
 c+=environmentSpecular(world,geometric,-dir,albedo,material.y,material.x,ambientVisibility);
 if(captureMode){pixel=capturePixel(c,length(ray));return;}
 float haze=1.-exp(-env.z*max(0.,length(ray)-2.));
 if(viewStyle!=4)c=mix(c,hazeColor()+sunRadiance*vec3(.63,.37,.18)*exp(-angle*4.)*dawn,haze);
 }
 if(mode==2.)c*=skyRadiance+.35*sunRadiance;
 c=sceneDisplay(c);
 if(mode==0.&&backdrop.w>0.)c=backdrop.rgb*(1.22-.56*length(vec2(1.-abs(dir.y),0.)));
 vec2 q=gl_FragCoord.xy;
 if(!linearScene)c+=(hash(q)-.5)*.012;
 if(showEdges&&mode==1.){
  vec3 e=smoothstep(vec3(0.),max(fwidth(edgeCoord),vec3(.000001))*.86,edgeCoord);
  c=mix(vec3(.04,.19,.2),c,min(e.x,min(e.y,e.z)));
 }
 pixel=vec4(c,1.);
}`);
gl.linkProgram(program);
mainShaderReady();
const uniforms={},loc=name=>uniforms[name]??=gl.getUniformLocation(program,name);
let viewStyle=0,showEdges=false,panelDraws=0,fxDraws=0;
let vertices=[],eye,R,U,F,fx,fy;
function tri(a,b,c,col,shade=1){let r=(col>>16)*shade/255,g=((col>>8)&255)*shade/255,l=(col&255)*shade/255;vertices.push(...a,r,g,l,...b,r,g,l,...c,r,g,l)}
function quad(a,b,c,d,col,s){tri(a,b,c,col,s);tri(a,c,d,col,s)}
function box(o,x,y,z,col,yaw=0){
 let a=mul(right(yaw),x/2),b=[0,y/2,0],c=mul(front(yaw),z/2);
 for(const [n,u,v,s,t] of [[a,b,c,.83,.61],[b,c,a,1.12,.48],[c,a,b,.68,.91]]){
 for(let sign of [1,-1]){let m=add(o,mul(n,sign));quad(sub(sub(m,u),v),add(sub(m,v),u),add(add(m,u),v),add(sub(m,u),v),col,sign===1?s:t)}
 }
}
function rod(a,b,r,t,col,n=7){
 let axis=unit(sub(b,a)),x=unit(cross(axis,Math.abs(axis[1])>.95?[0,0,1]:up)),y=cross(x,axis),q=x;
 for(let i=1;i<=n;i++){
 let f=tau*i/n,w=add(mul(x,cos(f)),mul(y,sin(f))),A=add(a,mul(q,r)),B=add(a,mul(w,r)),C=add(b,mul(w,t)),D=add(b,mul(q,t));
 quad(A,B,C,D,col,.82+.29*dot(w,[-.6,.7,.35]));if(t)tri(b,C,D,col,1.1);if(r)tri(a,A,B,col,.68);q=w
 }
}
function batch(buf=gl.createBuffer(),usage=gl.STATIC_DRAW){gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(vertices),usage);const count=vertices.length/6;vertices=[];return {buf,count}}
tri([-1,-1,0],[3,-1,0],[-1,3,0],0);const sky=batch(),dynamic=gl.createBuffer(),flakes=gl.createBuffer();
function draw(obj,mode){
 const displaced=obj===land&&surfaceTracks.bindGeometry(program,true);
 gl.uniform4f(loc('env'),p.sun,1,atmosphere?.fog||0,mode);
 gl.bindBuffer(gl.ARRAY_BUFFER,obj.buf);
 for(let i=0;i<2;i++){gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,3,gl.FLOAT,false,24,i*12)}
 gl.drawArrays(mode===2?gl.POINTS:gl.TRIANGLES,0,obj.count);
 if(displaced)surfaceTracks.bindGeometry(program,false)
}
let clipParams,parallel=false;
function project(v){
 let d=sub(v,eye),z=dot(d,F);if(parallel)z=z>0?1:-1;return [canvas.clientWidth*(1+dot(d,R)*fx/z)/2,canvas.clientHeight*(1-dot(d,U)*fy/z)/2,z]
}
function render(pos,dir,t,land,particles){
 panelDraws=fxDraws=0;
 const source=spawn('postprocess'),post=window.propertyAnimator?.pose(source)||source;
 imageQuality=post?.visible?{...qualityDefaults,...post}:neutralQuality;
 activeBudget=resolveBudget(post);
 prepareTextureFilters();
 const scale=pixelScale();
 if(canvas.width!==Math.round(canvas.clientWidth*scale)||canvas.height!==Math.round(canvas.clientHeight*scale))resize();
 const orbit=!isEditor()&&orbitPlayer();
 const width=orbit?orbitInput.width:isEditor()&&lens.view!=='Perspective'?lens.width:0;
 const fov=isEditor()?lens.fov:orbit?orbitInput.fov:p.fov;
 // Trusted projects can sample a temporary lens without changing the editor or player camera.
 const view=cinematicShot({pos,dir,width,fov,aspect:canvas.width/canvas.height});
 const shot=view.fixed?view:game.cameraShot?.(view,mode);
 eye=shot?.pos??pos;surfaceTracks.update(eye);F=unit(shot?.dir??dir);
 if(cineFrame){
  const distance=cineFrame.point?dot(sub(cineFrame.point,eye),F):0;
  cineFrame.focus=Math.max(.05,(distance>0?distance:cineFrame.focusDistance)+cineFrame.focusOffset)
 }
 R=view.fixed?view.cameraRight:Math.abs(F[1])>.99999999?right(orbit?orbitInput.heading:az):unit(cross(F,up));U=cross(R,F);
 if(shot?.roll){R=add(mul(R,cos(shot.roll)),mul(U,sin(shot.roll)));U=cross(R,F)}
 const halfWidth=shot?.width??view.width;
 parallel=!!halfWidth;
 const [n,f]=shot?[clamp(shot.near??.04,.01,249),250]:isEditor()?[lens.near,lens.far]:[.04,orbit?200:100];
 clipParams=parallel?[2/(f-n),-(f+n)/(f-n),1]:[(f+n)/(f-n),-2*f*n/(f-n),0];
 fx=parallel?1/halfWidth:1/Math.tan((shot?.fov??view.fov)*PI/360);fy=fx*canvas.width/canvas.height;
 const moving=batch(dynamic,gl.DYNAMIC_DRAW);
 sunlightPass??=createSunlightPass();
 collectVisibleMeshes(f,true);sunlightPass(moving);updateLocalProbes(land,placed);bindLayers();
 surfaceTracks.bind();
 for(let [k,v] of Object.entries({eye,R,U,F}))gl.uniform3fv(loc(k),v);
 const bg=atmosphere&&spawn('weather')?.components.backdrop;
 const rgb=bg?parseInt(bg.color.slice(1),16):0;
 gl.uniform4f(loc('backdrop'),(rgb>>16)/255,((rgb>>8)&255)/255,(rgb&255)/255,bg?1:0);
 gl.uniform1f(loc('dawn'),atmosphere?.day??0);gl.uniform2f(loc('player'),spawn('player')?hero[0]:1000,hero[2]);
 gl.uniform3fv(loc('clipParams'),clipParams);gl.uniform2f(loc('proj'),fx,fy);gl.uniform1f(loc('clock'),t);
 gl.uniform1i(loc('viewStyle'),isEditor()?viewStyle:0);
 gl.uniform2f(loc('highlightFilter'),imageQuality.specularAA,imageQuality.normalFilter);
 gl.uniform1i(loc('showEdges'),isEditor()&&showEdges&&viewStyle<4);
 const postActive=window.ivyBloom?.begin(post);
 const hdr=!!(postActive&&ivyBloom.linear);
 gl.useProgram(surfaceProgram);gl.uniform1i(surfaceLoc('linearScene'),hdr);
 gl.useProgram(program);gl.uniform1i(loc('linearScene'),hdr);
 gl.clear(gl.DEPTH_BUFFER_BIT);gl.disable(gl.DEPTH_TEST);draw(sky,0);gl.enable(gl.DEPTH_TEST);
 const layersView=isEditor()&&viewStyle===12;
 if(layersView){
  gl.disable(gl.DEPTH_TEST);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE)
 }
 let surfaces,trails,sprites;
 try{
  draw(moving,1);drawSkins(program);
  gl.uniform1i(loc('isTerrain'),1);draw(land,1);
  gl.uniform1i(loc('isTerrain'),0);draw(placed,1);
  surfaces=drawStatics();
  trails=window.ivyTrails?.draw()||0;
  sprites=window.ivyParticles?.draw()||0;
 }finally{
  if(layersView){
   gl.enable(gl.DEPTH_TEST);gl.disable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ZERO)
  }
 }
 if(isEditor()&&navOverlay&&viewStyle<4)renderNavSurface();
 if(!isEditor()||!viewStyle){vertices=particles;draw(batch(flakes,gl.DYNAMIC_DRAW),2)}
 const passes=postActive?ivyBloom.finish():0;
 return (land.count+moving.count+placed.count+surfaces+skinVertices+trails+sprites)/3+passes+panelDraws*2
}
