'use strict';
// The fixed light camera covers the playable valley. A second, snapped region
// preserves close-up detail without moving the texel grid on every camera drag.
// The underside pass measures clearance above the actual receiving terrain.
const groundContact=`
uniform highp sampler2DShadow undersideDepth;
uniform bool isTerrain;
float groundOcclusion(vec3 world){
 vec2 uv=world.xz/68.+.5;
 if(!isTerrain||!shadowsEnabled||any(greaterThan(abs(uv-.5),vec2(.48))))return 1.;
 float amount=0.;
 float spin=6.283185*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
 for(int i=0;i<12;i++){
  float radius=(float(i)+.5)/12.;
  float angle=spin+float(i)*2.39996323;
  vec2 offset=vec2(cos(angle),sin(angle))*radius*(.17/68.);
  float clearance=.045+.13*fract(float(i)*.4166667+.25);
  amount+=1.-texture(undersideDepth,vec3(uv+offset,.5+(world.y+clearance)/96.));
 }
 return 1.-.63*amount/12.;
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
uniform highp sampler2D cameraDepth;
uniform vec3 clipParams;uniform vec4 aoParams; // radius, strength, inverse projection scales
uniform vec2 viewportSize;
uniform mat3 cameraAxes;
float screenOcclusion(vec3 ray,vec3 face){
 if(aoParams.y<=0.)return 1.;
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
vec3 hazeColor(){return vec3(.133,.274,.434)*skyRadiance;}
uniform vec2 shadowStep;
uniform bool shadowsEnabled;
float filteredDepth(highp sampler2DShadow map,mat4 transform,vec3 p,vec3 normal,float stepSize){
 float facing=dot(normal,sunVector);
 vec3 push=normal*(facing<0.?-1.:1.)*(1.-abs(facing));
 vec3 uv=(transform*vec4(p+stepSize*(push*.95+sunVector*.35),1.)).xyz*.5+.5;
 vec2 d=.62/vec2(textureSize(map,0));
 return .25*(texture(map,uv+vec3(d,0))+texture(map,uv-vec3(d,0))+
             texture(map,uv+vec3(d.x,-d.y,0))+texture(map,uv+vec3(-d.x,d.y,0)));
}
float sunlightAt(vec3 p,vec3 normal){
 if(!shadowsEnabled)return 1.;
 vec2 closeXY=abs((detailLight*vec4(p,1.)).xy);
 float blend=smoothstep(.78,.99,max(closeXY.x,closeXY.y));
 float nearLight=1.,farLight=1.;
 if(blend<1.)nearLight=filteredDepth(detailDepth,detailLight,p,normal,shadowStep.y);
 if(blend>0.){
  vec2 farXY=abs((valleyLight*vec4(p,1.)).xy);
  farLight=mix(filteredDepth(valleyDepth,valleyLight,p,normal,shadowStep.x),1.,smoothstep(.93,1.,max(farXY.x,farXY.y)));
 }
 return mix(nearLight,farLight,blend);
}`;
let sunlightPass,shadowDraws=0;
function createSunlightPass(){
 let light,horizontal,vertical,lastDirection;
 const depthProgram=gl.createProgram();
 for(const [stage,src] of [
  [gl.VERTEX_SHADER,skinVertexSource+'layout(location=0) in vec3 position;layout(location=5) in mat4 instancePose;uniform bool instanced;uniform mat4 projection,model;void main(){gl_Position=projection*(skinned?vec4(skinPosition(position),1.):(instanced?instancePose:model)*vec4(position,1.));}'],
  [gl.FRAGMENT_SHADER,'void main(){}']
 ]){
  const shader=gl.createShader(stage);
  gl.shaderSource(shader,'#version 300 es\nprecision highp float;\n'+src);
  gl.compileShader(shader);gl.attachShader(depthProgram,shader);gl.deleteShader(shader)
 }
 gl.linkProgram(depthProgram);
 if(!gl.getProgramParameter(depthProgram,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(depthProgram));
 const projection=gl.getUniformLocation(depthProgram,'projection'),model=gl.getUniformLocation(depthProgram,'model');
 const vao=gl.createVertexArray();
 function target(span,resolution,unitIndex){
  const texture=gl.createTexture(),buffer=gl.createFramebuffer();
  gl.activeTexture(gl.TEXTURE0+unitIndex);gl.bindTexture(gl.TEXTURE_2D,texture);
  gl.texStorage2D(gl.TEXTURE_2D,1,gl.DEPTH_COMPONENT24,resolution,resolution);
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
  gl.uniform2f(location('shadowStep'),wide.step,near.step);
  gl.uniform1i(location('cameraDepth'),9);
  gl.uniform1i(location('skyProbe'),10);
  return {shader,count:location('lightCount'),positions:location('lightPosition[0]'),beams:location('lightBeam[0]'),energy:location('lightEnergy[0]'),reflection:location('reflectionGain'),ao:location('aoParams'),axes:location('cameraAxes'),size:location('viewportSize'),sky:location('skyRadiance'),display:location('displaySettings'),direction:location('sunVector'),radiance:location('sunRadiance'),wide:location('valleyLight'),near:location('detailLight'),enabled:location('shadowsEnabled')}
 });
 const instanced=gl.getUniformLocation(depthProgram,'instanced');
 function caster(mesh,matrix=identity,batchInfo){
  if(!mesh.count)return;
  gl.uniform1i(instanced,!!batchInfo);gl.uniformMatrix4fv(model,false,matrix);
  gl.bindBuffer(gl.ARRAY_BUFFER,mesh.buf);
  gl.vertexAttribPointer(0,3,gl.FLOAT,false,mesh.stride||24,0);
  drawMeshInstances(mesh.count,batchInfo);shadowDraws++
 }
 function paint(layer,center,moving){
  const {step,span,matrix,resolution}=layer;
  const offset=axis=>-2*Math.round(dot(center,axis)/step)/resolution;
  const x=offset(horizontal),y=offset(vertical);
  if(layer.stamp===revision&&layer.mode===mode&&(!moving||(mode==='edit'&&!actorPreview))&&matrix[12]===x&&matrix[13]===y)return;
  layer.stamp=revision;layer.mode=mode;
  for(let i=0;i<3;i++)matrix.set([2*horizontal[i]/span,2*vertical[i]/span,-light[i]/48,0],4*i);
  matrix.set([x,y,0,1],12);
  if(layer===underside)matrix.set([2/span,0,0,0, 0,0,1/48,0, 0,2/span,0,0, 0,0,0,1]);
  gl.bindFramebuffer(gl.FRAMEBUFFER,layer.buffer);
  gl.viewport(0,0,resolution,resolution);gl.clear(gl.DEPTH_BUFFER_BIT);
  gl.uniformMatrix4fv(projection,false,matrix);
  drawDepth(layer,moving)
 }
 function drawDepth(layer,moving){
  if(layer!==underside)caster(land);
  caster(placed);
  for(const {object,matrix,batchInfo,parts} of (layer===cameraBuffer?visibleMeshes:staticInstances)){
   if(layer!==cameraBuffer&&!object.components.renderer.cast)continue;
   const asset=materialFor(object);
   if(!asset)continue;
   const distance=layer===cameraBuffer?staticDistance(object,matrix):layer===near?0:Infinity;
   for(const part of parts||(layer===wide&&asset.coarse)||asset.partsAt?.(distance)||asset.parts){
    caster({buf:part.buf,count:part.count,stride:part.stride||32},matrix,batchInfo)
   }
  }
  if(moving){caster(moving);drawSkins(depthProgram,vao);shadowDraws+=skinDraws.length}
 }
 function paintCamera(moving){
  resizeDepth(canvas.width,canvas.height);
  const matrix=new Float32Array(16);
  for(let i=0;i<3;i++)matrix.set([fx*R[i],fy*U[i],clipParams[0]*F[i],F[i]],4*i);
  const z=-dot(F,eye);
  matrix.set([-fx*dot(R,eye),-fy*dot(U,eye),clipParams[0]*z+clipParams[1],z],12);
  gl.bindFramebuffer(gl.FRAMEBUFFER,cameraBuffer);
  gl.viewport(0,0,cameraWidth,cameraHeight);gl.clear(gl.DEPTH_BUFFER_BIT);
  gl.uniformMatrix4fv(projection,false,matrix);
  drawDepth(cameraBuffer,moving)
 }
 return moving=>{
  shadowDraws=0;
  const sun=spawn('directional');
  const active=sun?.visible&&sun.intensity>0;
  const enabled=!!(active&&sun.castShadows&&(!isEditor()||viewStyle===0));
  const direction=sun?.rot.join(',')||'default';
  if(lastDirection!==direction){
   lastDirection=direction;
   light=axesFor(sun?.rot||[-49.68,-51.34,0])[2];
   horizontal=unit(cross(Math.abs(light[1])>.9999?[0,0,1]:up,light));
   vertical=cross(light,horizontal);
   wide.stamp=near.stamp=-1
  }
  const radiance=o=>o?.visible?[1,3,5].map(i=>o.intensity*Math.pow(parseInt(o.color.slice(i,i+2),16)/255,2.2)):[0,0,0];
  const environment=spawn('skylight');
  const rgb=radiance(sun),sky=radiance(environment),post=spawn('postprocess');
  const gain=environment?.visible&&environment.reflections&&environment.intensity>0&&(!isEditor()||viewStyle===0)?environment.reflectionStrength:0;
  if(gain>0)updateSkyProbe(atmosphere?.day??0);
  const occlude=!parallel&&post?.visible&&post.ssao&&post.aoStrength>0&&(!isEditor()||viewStyle===0);
  if(enabled||occlude){
   gl.bindVertexArray(vao);gl.enableVertexAttribArray(0);
   gl.useProgram(depthProgram);gl.enable(gl.DEPTH_TEST);
   if(enabled){
   gl.enable(gl.POLYGON_OFFSET_FILL);gl.polygonOffset(1,2);
   paint(wide,[0,1,0],mode==='edit'?moving:null);
   paint(near,add(eye,mul(F,isEditor()?2.3:3.4)),moving);
   gl.disable(gl.POLYGON_OFFSET_FILL);
   paint(underside,[0,0,0],null);
   }
   if(occlude)paintCamera(moving);
   gl.bindVertexArray(null);
   gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,canvas.width,canvas.height)
  }
  const dist=item=>hypot(...sub(item.o.pos,eye));
  const sources=localLights.slice().sort((a,b)=>dist(a)-dist(b)).slice(0,16);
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
   gl.uniform2f(binding.display,post?.visible?post.exposure:0,post?.visible&&post.filmic?1:0);
   gl.uniform3fv(binding.direction,light);
   gl.uniform3fv(binding.radiance,rgb);
   gl.uniform1i(binding.enabled,enabled);
   gl.uniformMatrix4fv(binding.wide,false,wide.matrix);
   gl.uniformMatrix4fv(binding.near,false,near.matrix)
  }
  gl.useProgram(program)
 }
}
