'use strict';
// Shared ranges for the scene loader, Inspector and animation tracks.
// [label, default, minimum, maximum, scrub step, help]
const shadowFields={
 shadowBias:['Depth bias',.35,0,5,.05,'Offset toward the sun in shadow texels. Lower this if shadows float.'],
 shadowNormalBias:['Normal bias',.95,0,5,.05,'Offset along the surface normal at grazing angles, in texels.'],
 shadowSlopeBias:['Slope bias',1,0,5,.05,'Depth slope multiplier. Raise slightly to suppress stripes on slopes.'],
 shadowSoftness:['Softness',.62,0,2,.02,'Filter radius in shadow texels. Wide filters can soften thin silhouettes.'],
 shadowSpan:['World span (m)',90,4,256,.5,'Width of the outer map around the world origin. Larger spans reduce detail.'],
 shadowDetailSpan:['Detail span (m)',8,1,64,.25,'Width of the camera detail region. Keep smaller than World span.'],
 shadowFocus:['Focus distance (m)',0,0,250,.1,'Distance ahead of the camera. Zero uses automatic framing.'],
 contactStrength:['Contact strength',.63,0,1,.01,'Amount of nearby ambient darkening.'],
 contactReach:['Contact reach (m)',.175,.01,2,.005,'Maximum gap between caster and receiver along the light direction, or vertical gap on terrain.'],
 contactRadius:['Terrain radius (m)',.17,.01,1,.01,'Width of the underside sampling area on terrain.']
};
const shadowDefaults={contactShadows:true,...Object.fromEntries(Object.entries(shadowFields).map(([key,row])=>[key,row[1]]))};
// The outer light camera covers the scene. A second, snapped region
// preserves close-up detail without moving the texel grid on every camera drag.
// The underside pass measures clearance above the actual receiving terrain.
const groundContact=`
uniform highp sampler2DShadow undersideDepth;
float groundOcclusion(vec3 world){
 vec2 uv=world.xz/68.+.5;
 if(!isTerrain||!shadowsEnabled||contactSettings.x<=0.||any(greaterThan(abs(uv-.5),vec2(.48))))return 1.;
 float amount=0.;
 for(int i=0;i<12;i++){
  float radius=(float(i)+.5)/12.;
  float angle=float(i)*2.39996323;
  vec2 offset=vec2(cos(angle),sin(angle))*radius*(contactSettings.z/68.);
  float clearance=contactSettings.y*(.25+.75*fract(float(i)*.4166667+.25));
  amount+=1.-texture(undersideDepth,vec3(uv+offset,.5+(world.y+clearance)/96.));
 }
 return 1.-contactSettings.x*amount/12.;
}
`;
const shadowSampling=`
uniform highp sampler2DShadow valleyDepth,detailDepth;
uniform mat4 valleyLight,detailLight;
uniform vec3 sunVector,sunRadiance,skyRadiance;
${reflectionSource}
uniform int lightCount;
uniform vec4 lightPosition[16],lightBeam[16];
uniform vec3 lightEnergy[16];
vec3 localEnergy(int i,vec3 d){
 float radius=lightPosition[i].w;
 float falloff=max(0.,1.-dot(d,d)/(radius*radius));
 vec4 beam=lightBeam[i];
 float cone=beam.w<0.?1.:smoothstep(beam.w,mix(beam.w,1.,.35),dot(-d/max(.001,length(d)),beam.xyz));
 return lightEnergy[i]*cone*falloff*falloff/(1.+dot(d,d));
}
uniform vec2 displaySettings;
uniform bool linearScene;
uniform highp sampler2D cameraDepth;
uniform vec3 clipParams;uniform vec4 aoParams; // radius, strength, inverse projection scales
uniform vec2 viewportSize;
uniform mat3 cameraAxes;
float screenOcclusion(vec3 ray,vec3 face){
 if(captureMode||aoParams.y<=0.)return 1.;
 vec3 p=ray*cameraAxes;
 float radius=aoParams.x;
 float pixels=min(.22*viewportSize.x,.5*viewportSize.x*radius/(aoParams.z*p.z));
 if(pixels<1.5)return 1.;
 vec3 normal=face*cameraAxes;
 vec2 uv=gl_FragCoord.xy/viewportSize;
 ivec2 dims=textureSize(cameraDepth,0);
 float angle=6.283185*fract(52.982*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))));
 vec2 turn=vec2(cos(angle),sin(angle));
 float total=0.;
 for(int i=0;i<12;i++){
  float f=(float(i)+.5)/12.;
  vec2 sampleUV=uv+turn*(pixels*(.08+.92*f*f))/viewportSize;
  turn=mat2(-.737369,.67549,-.67549,-.737369)*turn;
  if(any(lessThan(sampleUV,vec2(0)))||any(greaterThanEqual(sampleUV,vec2(1))))continue;
  ivec2 cell=ivec2(sampleUV*vec2(dims));
  float depth=texelFetch(cameraDepth,cell,0).r;
  if(depth>=1.)continue;
  // Invert the same clip-space projection used by both scene shaders.
  float z=-clipParams.y/(clipParams.x+1.-2.*depth);
  vec2 ndc=(vec2(cell)+.5)*2./vec2(dims)-1.;
  vec3 delta=vec3(ndc*aoParams.zw,1.)*z-p;
  float distanceToSample=max(.0001,length(delta));
  float above=max(0.,(dot(normal,delta)-.002)/distanceToSample-.075);
  total+=above*(1.-smoothstep(.2*radius,radius,distanceToSample));
 }
 return 1.-min(.72,total*aoParams.y*(2.4/12.)*smoothstep(1.5,5.,pixels));
}
vec3 sceneDisplay(vec3 linearColor){
 if(linearScene)return max(linearColor,vec3(0.));
 vec3 x=max(linearColor,vec3(0))*exp2(displaySettings.x);
 if(displaySettings.y>.5){
  // Fitted filmic shoulder, scaled to preserve midtone detail.
  x*=.7;
  x=clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);
 }
 return mix(12.92*x,1.055*pow(x,vec3(1./2.4))-.055,step(vec3(.0031308),x));
}
vec3 skyFill(vec3 n){
 return mix(vec3(.18,.14,.12),vec3(.5,.61,.75),.5+.5*n.y)*skyRadiance;
}
vec3 probeView(int style,vec3 p,vec3 n,vec3 v,float rough){
 if(style==15)return sceneDisplay(indirectLight(p,n,skyFill(n)));
 if(style==16)return sceneDisplay(environmentSpecular(p,n,v,vec3(1.),1.,rough,1.));
 vec3 result=vec3(.045);
 for(int i=0;i<2;i++){
  if(i>=probeCount)break;
  result+=probeWeight(i,p-probeCenter[i])*(i==0?vec3(.02,.65,.48):vec3(.68,.17,.6));
 }
 return result;
}
vec3 hazeColor(){return vec3(.133,.274,.434)*skyRadiance;}
uniform vec2 shadowStep;
uniform bool shadowsEnabled;
uniform vec4 shadowFilter; // depth bias, normal bias, radius, inverse light-space depth range
uniform vec3 contactSettings; // strength, reach, terrain radius
float shadowEdge(mat4 transform,vec3 p,float inner){
 vec3 q=abs((transform*vec4(p,1.)).xyz);
 return smoothstep(inner,.995,max(max(q.x,q.y),q.z));
}
vec3 coverageAt(vec3 p){
 if(!shadowsEnabled)return vec3(.16);
 vec3 outer=mix(vec3(.15,.42,.95),vec3(.8,.16,.1),shadowEdge(valleyLight,p,.93));
 return mix(vec3(.12,.85,.52),outer,shadowEdge(detailLight,p,.78));
}
// X is direct sun visibility. Y attenuates ambient light near the closest
// blocker. Compare the same map toward the sun to reject distant blockers.
vec2 filteredDepth(highp sampler2DShadow map,mat4 transform,vec3 p,vec3 normal,float stepSize,bool contacts){
 float facing=dot(normal,sunVector);
 vec3 push=normal*(facing<0.?-1.:1.)*(1.-abs(facing));
 vec3 uv=(transform*vec4(p+stepSize*(push*shadowFilter.y+sunVector*shadowFilter.x),1.)).xyz*.5+.5;
 vec2 d=shadowFilter.z/vec2(textureSize(map,0));
 float center=texture(map,uv);
 float direct=center;
 if(shadowFilter.z>0.){
  // Keep a center tap so a narrow blocker cannot fall between the four corners.
  direct=.36*center+.16*(texture(map,uv+vec3(d,0))+texture(map,uv-vec3(d,0))+
             texture(map,uv+vec3(d.x,-d.y,0))+texture(map,uv+vec3(-d.x,d.y,0)));
 }
 float local=0.;
 if(contacts&&contactSettings.x>0.&&center<1.&&facing>0.){
  float dz=contactSettings.y*shadowFilter.w;
  float shortTap=texture(map,uv-vec3(0.,0.,dz*.33));
  float longTap=texture(map,uv-vec3(0.,0.,dz));
  local=max(0.,.65*shortTap+.35*longTap-center)*smoothstep(.05,.4,facing);
 }
 return vec2(direct,1.-contactSettings.x*local);
}
vec2 shadowAt(vec3 p,vec3 normal,bool contacts){
 if(!shadowsEnabled)return vec2(1.);
 float blend=captureMode?1.:shadowEdge(detailLight,p,.78);
 vec2 nearLight=vec2(1.),farLight=vec2(1.);
 if(blend<1.)nearLight=filteredDepth(detailDepth,detailLight,p,normal,shadowStep.y,contacts);
 if(blend>0.){
  float edge=shadowEdge(valleyLight,p,.93);
  if(edge<1.)farLight=mix(filteredDepth(valleyDepth,valleyLight,p,normal,shadowStep.x,contacts),vec2(1.),edge);
 }
 return mix(nearLight,farLight,blend);
}`;
let sunlightPass,shadowDraws=0;
// Shared by terrain, camera depth and both sunlight passes. Detail edges
// interpolate the two displaced coarse endpoints to avoid T-junction cracks.
const snowVertexSource=`
 uniform highp sampler2D snowField,snowSoles;
 uniform int snowCount;
 uniform vec4 snowScale;
 float snowShift(vec2 p,float height){
  if(height<=0.)return 0.;
  vec2 uv=p*snowScale.x+.5;
  vec2 ink=textureLod(snowField,uv,0.).rg;
  float pressed=-ink.x+ink.y*.55*(1.-smoothstep(0.,.18,ink.x));
  float sole=snowScale.y>0.?max(0.,textureLod(snowSoles,uv,0.).r-.2)*1.25:0.;
  return max(-height,pressed*height-sole*snowScale.y);
 }
 vec3 snowVertex(vec3 p,vec3 packInfo){
  if(gl_VertexID>=snowCount)return p;
  if(packInfo.z<.5){
   float shift=snowShift(p.xz,packInfo.x);
   if(packInfo.z<0.&&packInfo.x>0.){
    vec2 f=fract(p.xz*2.),q=p.xz-f*.5;
    vec2 side=f.x>f.y?vec2(.5,0.):vec2(0.,.5);
    float coarse=snowShift(q,packInfo.x)*(1.-max(f.x,f.y))
      +snowShift(q+.5,packInfo.x)*min(f.x,f.y)+snowShift(q+side,packInfo.x)*abs(f.x-f.y);
    shift=mix(shift,coarse,-packInfo.z);
   }
   p.y+=shift;
  }
  else{
   vec2 axis=packInfo.z<1.5?vec2(1.,0.):vec2(0.,1.);
   float t=fract(dot(p.xz,axis)*2.);
   vec2 q=p.xz-axis*t*.5;
   p.y+=mix(snowShift(q,packInfo.x),snowShift(q+axis*.5,packInfo.y),t);
  }
  return p;
 }`;
function createSunlightPass(){
 let light,horizontal,vertical,lastDirection,depthRange=96,lastSlope;
 const depthProgram=gl.createProgram();
 for(const [stage,src] of [
  [gl.VERTEX_SHADER,skinVertexSource+climate.vertex+snowVertexSource+'layout(location=1) in vec3 snowInfo;layout(location=0) in vec3 position;layout(location=5) in mat4 instancePose;uniform bool instanced;uniform mat4 projection,model;void main(){gl_Position=projection*(skinned?vec4(skinPosition(position),1.):vec4(branchWorld(instanced?instancePose:model,snowVertex(position,snowInfo)),1.));}'],
  [gl.FRAGMENT_SHADER,'void main(){}']
 ]){
  attachSceneShader(depthProgram,stage,src)
 }
 gl.linkProgram(depthProgram);
 checkSceneProgram(depthProgram,'Depth');
 const projection=gl.getUniformLocation(depthProgram,'projection'),model=gl.getUniformLocation(depthProgram,'model');
 const vao=gl.createVertexArray();
 function target(span,resolution,unitIndex){
  const texture=gl.createTexture(),buffer=gl.createFramebuffer();
  gl.activeTexture(gl.TEXTURE0+unitIndex);gl.bindTexture(gl.TEXTURE_2D,texture);
  gl.texStorage2D(gl.TEXTURE_2D,1,gl.DEPTH_COMPONENT24,resolution,resolution);
  textureBudget.allocate(texture,resolution,resolution);
  for(const wrap of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,wrap,gl.CLAMP_TO_EDGE);
  for(const filter of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,filter,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_COMPARE_FUNC,gl.LEQUAL);
  gl.bindFramebuffer(gl.FRAMEBUFFER,buffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,texture,0);
  gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE);
  if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Shadow framebuffer unavailable');
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.activeTexture(gl.TEXTURE0);
  return {buffer,resolution,span,step:span/resolution,matrix:new Float32Array(16),stamp:-1}
 }
 const wide=target(90,slowGPU?1024:2048,6),near=target(8,slowGPU?1024:2048,7);
 const underside=target(68,slowGPU?1024:2048,8);
 // Unit 9 holds a non-comparison depth texture for both lit shaders.
 const cameraBuffer=gl.createFramebuffer(),cameraTexture=gl.createTexture();
 let cameraWidth=0,cameraHeight=0;
 function resizeDepth(width,height){
  if(width===cameraWidth&&height===cameraHeight)return;
  gl.activeTexture(gl.TEXTURE0+9);gl.bindTexture(gl.TEXTURE_2D,cameraTexture);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.DEPTH_COMPONENT24,width,height,0,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT,null);
  textureBudget.allocate(cameraTexture,width,height);
  for(const axis of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,axis,gl.CLAMP_TO_EDGE);
  for(const filter of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,filter,gl.NEAREST);
  gl.bindFramebuffer(gl.FRAMEBUFFER,cameraBuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,cameraTexture,0);
  gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE);
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.activeTexture(gl.TEXTURE0);
  cameraWidth=width;cameraHeight=height
 }
 resizeDepth(1,1);
 gl.useProgram(program);
 gl.uniform1i(loc('undersideDepth'),8);
 const updateSkyProbe=createSkyProbe();
 const bindings=[program,surfaceProgram].map(shader=>{
  gl.useProgram(shader);
  const location=key=>gl.getUniformLocation(shader,key);
  gl.uniform1i(location('valleyDepth'),6);gl.uniform1i(location('detailDepth'),7);
  gl.uniform1i(location('cameraDepth'),9);
  gl.uniform1i(location('skyProbe'),10);
  return {shader,step:location('shadowStep'),filter:location('shadowFilter'),contact:location('contactSettings'),
   count:location('lightCount'),positions:location('lightPosition[0]'),beams:location('lightBeam[0]'),energy:location('lightEnergy[0]'),reflection:location('reflectionGain'),ao:location('aoParams'),axes:location('cameraAxes'),size:location('viewportSize'),sky:location('skyRadiance'),display:location('displaySettings'),direction:location('sunVector'),radiance:location('sunRadiance'),wide:location('valleyLight'),near:location('detailLight'),enabled:location('shadowsEnabled')}
 });
 const instanced=gl.getUniformLocation(depthProgram,'instanced');
 function caster(mesh,matrix=identity,batchInfo){
  if(!mesh.count)return;
  gl.uniform1i(instanced,!!batchInfo);gl.uniformMatrix4fv(model,false,matrix);
  gl.bindBuffer(gl.ARRAY_BUFFER,mesh.buf);
  gl.vertexAttribPointer(0,3,gl.FLOAT,false,mesh.stride||24,0);
  drawMeshInstances(mesh.count,batchInfo);shadowDraws++
 }
 function setSpan(layer,span){
  if(span===layer.span)return;
  layer.span=span;layer.step=span/layer.resolution;layer.stamp=-1
 }
 function paint(layer,center,moving){
  const {step,span,matrix,resolution}=layer;
  const offset=axis=>-2*Math.round(dot(center,axis)/step)/resolution;
  const x=offset(horizontal),y=offset(vertical);
  if((layer===underside||layer.surfaceRevision===land.surfaceRevision)&&layer.stamp===revision&&layer.mode===mode&&(!moving||(mode==='edit'&&!actorPreview))&&matrix[12]===x&&matrix[13]===y)return;
  layer.surfaceRevision=land.surfaceRevision;layer.stamp=revision;layer.mode=mode;
  for(let i=0;i<3;i++)matrix.set([2*horizontal[i]/span,2*vertical[i]/span,-2*light[i]/depthRange,0],4*i);
  matrix.set([x,y,0,1],12);
  if(layer===underside)matrix.set([2/span,0,0,0, 0,0,1/48,0, 0,2/span,0,0, 0,0,0,1]);
  gl.bindFramebuffer(gl.FRAMEBUFFER,layer.buffer);
  gl.viewport(0,0,resolution,resolution);gl.clear(gl.DEPTH_BUFFER_BIT);
  gl.uniformMatrix4fv(projection,false,matrix);
  drawDepth(layer,moving)
 }
 function drawDepth(layer,moving){
  climate.uniforms(depthProgram,null);
  if(layer!==underside){
   const gpu=surfaceTracks.bindGeometry(depthProgram,true);
   if(gpu){
    gl.bindBuffer(gl.ARRAY_BUFFER,land.buf);gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1,3,gl.FLOAT,false,24,12)
   }
   caster(land);
   if(gpu){gl.disableVertexAttribArray(1);surfaceTracks.bindGeometry(depthProgram,false)}
  }
  caster(placed);
  // Test the light's orthographic volume, not the camera frustum. An
  // off-camera prop can still cast onto a visible receiver.
  const clip=layer===cameraBuffer?null:layer.matrix;
  const scales=clip&&[0,1,2].map(i=>hypot(clip[i],clip[i+4],clip[i+8]));
  function outside(center,radius){
   for(let i=0;i<3;i++){
    const position=clip[i]*center[0]+clip[i+4]*center[1]+clip[i+8]*center[2]+clip[i+12];
    if(Math.abs(position)>1+radius*scales[i])return true
   }
   return false
  }
  for(const {object,matrix,batchInfo,parts,presentationHidden,pose,asset:chosen} of (layer===cameraBuffer?visibleMeshes:staticInstances)){
   if(presentationHidden||activation.blocked(object,'render'))continue;
   if(layer!==cameraBuffer&&!object.components.renderer.cast)continue;
   const tree=object.components.vegetation?.enabled;
   const proxy=tree&&layer===wide&&staticMeshes.get(object.components.renderer.lodMesh);
   const asset=chosen||proxy||materialFor(object);
   if(!asset)continue;
   if(clip&&!batchInfo&&outside((pose||object).pos,meshRadius(pose||object)))continue;
   let ranges;
   if(clip&&batchInfo?.chunks){
    const visible=batchInfo.chunks.filter(c=>!outside(c.center,c.radius));
    if(!visible.length)continue;
    if(visible.length<batchInfo.chunks.length)ranges=visible
   }
   // Wide and underside maps are cached. Keep their canopy at rest.
   climate.uniforms(depthProgram,layer===wide||layer===underside?null:object);
   const distance=layer===near?0:Infinity;
   for(const part of parts||(layer===wide&&asset.coarse)||asset.partsAt?.(distance)||asset.parts){
    const slot=resolvedSlot(object,asset,asset.slots.indexOf(part.slot))?.slot||part.slot;
    if(transparentSurface(pose||object,slot))continue;
    const mesh={buf:part.buf,count:part.count,stride:part.stride||32};
    if(ranges)for(const range of ranges)caster(mesh,matrix,range);
    else caster(mesh,matrix,batchInfo)
   }
  }
  climate.uniforms(depthProgram,null);
  if(moving){caster(moving);drawSkins(depthProgram,vao);shadowDraws+=skinDraws.length}
 }
 function paintCamera(moving){
  resizeDepth(canvas.width,canvas.height);
  const matrix=new Float32Array(16);
  for(let i=0;i<3;i++)matrix.set([fx*R[i],fy*U[i],clipParams[0]*F[i],parallel?0:F[i]],4*i);
  const z=-dot(F,eye);
  matrix.set([-fx*dot(R,eye),-fy*dot(U,eye),clipParams[0]*z+clipParams[1],parallel?1:z],12);
  gl.bindFramebuffer(gl.FRAMEBUFFER,cameraBuffer);
  gl.viewport(0,0,cameraWidth,cameraHeight);gl.clear(gl.DEPTH_BUFFER_BIT);
  gl.uniformMatrix4fv(projection,false,matrix);
  drawDepth(cameraBuffer,moving)
 }
 return moving=>{
  shadowDraws=0;
  const animated=window.propertyAnimator?.pose||(o=>o);
  const sun=animated(spawn('directional'));
  const active=sun?.visible&&sun.intensity>0;
  const style=isEditor()?viewStyle:0,lit=style===0||style===4||style>=15;
  const enabled=!!(active&&sun.castShadows&&(lit||style===5||style===13||style===14));
  const settings=sun?{...shadowDefaults,...sun}:shadowDefaults;
  const strength=enabled&&settings.contactShadows?settings.contactStrength:0;
  setSpan(wide,settings.shadowSpan);
  setSpan(near,settings.shadowDetailSpan);
  const depth=Math.max(96,wide.span*1.05);
  if(depth!==depthRange||lastSlope!==settings.shadowSlopeBias){
   depthRange=depth;lastSlope=settings.shadowSlopeBias;
   wide.stamp=near.stamp=-1
  }
  const direction=sun?.rot.join(',')||'default';
  if(lastDirection!==direction){
   lastDirection=direction;
   light=axesFor(sun?.rot||[-49.68,-51.34,0])[2];
   horizontal=unit(cross(Math.abs(light[1])>.9999?[0,0,1]:up,light));
   vertical=cross(light,horizontal);
   wide.stamp=near.stamp=-1
  }
  const radiance=o=>o?.visible?[1,3,5].map(i=>o.intensity*Math.pow(parseInt(o.color.slice(i,i+2),16)/255,2.2)):[0,0,0];
  const environment=animated(spawn('skylight'));
  const rgb=radiance(sun),sky=radiance(environment),post=animated(spawn('postprocess'));
  const gain=environment?.visible&&environment.reflections&&environment.intensity>0&&lit?environment.reflectionStrength:0;
  if(gain>0)updateSkyProbe(atmosphere?.day??0);
  const occlude=!parallel&&post?.visible&&post.ssao&&post.aoStrength>0&&(lit||style===6);
  const focusDepth=style===0&&cineFrame?.depthOfField&&cineFrame.blurLimit>0;
  if(enabled||occlude||focusDepth){
   gl.bindVertexArray(vao);gl.enableVertexAttribArray(0);
   gl.useProgram(depthProgram);gl.enable(gl.DEPTH_TEST);
   if(enabled){
   gl.enable(gl.POLYGON_OFFSET_FILL);gl.polygonOffset(settings.shadowSlopeBias,2);
   // A transient pose moves a normally static caster outside the near shadow map.
   const movingProps=staticInstances.some(e=>e.pose||e.presentationHidden);
   if(movingProps||wide.animated)wide.stamp=near.stamp=underside.stamp=-1;
   wide.animated=movingProps;
   paint(wide,[0,1,0],mode==='edit'||movingProps?moving:null);
   const fallback=isEditor()?2.3:3.4;
   const toGround=(eye[1]-(profile?.height??0))/Math.max(.25,-F[1]);
   const focus=settings.shadowFocus||(fallback+(clamp(toGround,fallback,250)-fallback)*clamp((-F[1]-.25)/.35,0,1));
   paint(near,add(eye,mul(F,focus)),moving);
   gl.disable(gl.POLYGON_OFFSET_FILL);
   if(strength>0&&land.count)paint(underside,[0,0,0],null);
   }
   if(occlude||focusDepth)paintCamera(moving);
   gl.bindVertexArray(null);
   gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,canvas.width,canvas.height)
  }
  const dist=item=>hypot(...sub(item.o.pos,eye));
  const sources=localLights.filter(item=>!activation.blocked(item.o,'render')).map(item=>{
   const o=animated(item.o);
   return o===item.o?item:{o,light:o.components.light}
  }).sort((a,b)=>dist(a)-dist(b)).slice(0,16);
  const positions=[],beams=[],energy=[];
  for(const {o,light:l} of sources){
   positions.push(...o.pos,l.range);energy.push(...mul(linearRGB(l.color),l.power));
   beams.push(...axesFor(o.rot)[2],l.kind==='spot'?cos(l.angle*PI/180):-1)
  }
  for(const binding of bindings){
   gl.useProgram(binding.shader);
   gl.uniform1i(binding.count,sources.length);
   if(sources.length){gl.uniform4fv(binding.positions,positions);gl.uniform3fv(binding.energy,energy);gl.uniform4fv(binding.beams,beams)}
   gl.uniform4f(binding.ao,post?.aoRadius??.32,occlude?post.aoStrength:0,1/fx,1/fy);
   gl.uniform2f(binding.size,canvas.width,canvas.height);
   gl.uniformMatrix3fv(binding.axes,false,[...R,...U,...F]);
   gl.uniform1f(binding.reflection,gain);
   gl.uniform3fv(binding.sky,sky);
   gl.uniform2f(binding.display,(post?.visible?post.exposure:0)+(style===0?cineFrame?.offset??0:0),post?.visible&&post.filmic?1:0);
   gl.uniform3fv(binding.direction,light);
   gl.uniform3fv(binding.radiance,rgb);
   gl.uniform1i(binding.enabled,enabled);
   gl.uniform2f(binding.step,wide.step,near.step);
   gl.uniform4f(binding.filter,settings.shadowBias,settings.shadowNormalBias,settings.shadowSoftness,1/depthRange);
   gl.uniform3f(binding.contact,strength,settings.contactReach,settings.contactRadius);
   gl.uniformMatrix4fv(binding.wide,false,wide.matrix);
   gl.uniformMatrix4fv(binding.near,false,near.matrix)
  }
  gl.useProgram(program)
 }
}
