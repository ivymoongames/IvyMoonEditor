'use strict';
// One scene resolve for edge AA and optional bloom. Only bloom needs a
// separate radiance mask and downsample chain.
window.ivyBloom=(()=>{
 const fb=gl.FRAMEBUFFER,tex=gl.TEXTURE_2D,color=gl.COLOR_ATTACHMENT0;
 const floatTargets=!!gl.getExtension('EXT_color_buffer_float');
 let lastMeter=0,historyMode='',meterScene=null;
 let shader,vao,uniform={},target,settings,failedKey='',draws=0,glow=false,fxaa=0;
 const cleanup=[];
 function dispose(){while(cleanup.length)cleanup.pop()();target=null}
 function init(){
  shader=gl.createProgram();
  function stage(type,src){
   attachSceneShader(shader,type,src)
  }
  stage(gl.VERTEX_SHADER,`
   out vec2 uv;
   void main(){
    uv=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));
    gl_Position=vec4(uv*2.-1.,0.,1.);
   }`);
  stage(gl.FRAGMENT_SHADER,`
   in vec2 uv;
   uniform sampler2D sourceMap,sceneMap;
   uniform int passKind;
   uniform float threshold,weight,fxaaStrength;
   uniform highp sampler2D depthMap;
   uniform sampler2D meterMap;
   uniform vec4 grade,finishParams,focusParams,meterParams;
   uniform vec3 depthProjection;
   uniform bool hdrScene,filmic;
   out vec4 result;
   float luma(vec3 c){return dot(c,vec3(.299,.587,.114));}
   vec3 sceneAt(vec2 p){return textureLod(sceneMap,p,0.).rgb;}
   float meterValue(){return textureLod(meterMap,vec2(.5),0.).r*12.-6.;}
   float brightness(vec3 rgb){
    return hdrScene?luma(rgb):pow(max(0.,luma(rgb)),2.2);
   }
   // Log-average metering stays on the GPU. The center samples receive
   // more weight so a small bright effect does not dominate the exposure.
   float meter(){
    float sum=0.,weights=0.;
    for(int y=0;y<8;y++)for(int x=0;x<8;x++){
     vec2 p=(vec2(float(x),float(y))+.5)/8.;
     float w=1.-length(p-.5);
     sum+=w*log2(max(.003,brightness(sceneAt(p))));
     weights+=w;
    }
    float ev=clamp(log2(.18)-sum/weights,-4.,4.);
    return mix(meterValue(),ev,meterParams.y);
   }
   float depthAt(vec2 p){
    float z=textureLod(depthMap,p,0.).r*2.-1.;
    return depthProjection.z>.5?(z-depthProjection.y)/depthProjection.x:
      depthProjection.y/(z-depthProjection.x);
   }
   vec3 defocus(vec3 original){
    if(focusParams.z<=0.)return original;
    float z=max(.001,depthAt(uv));
    float radius=min(focusParams.z,focusParams.y*abs(z-focusParams.x)/z);
    if(radius<.5)return original;
    vec2 stepUV=radius/vec2(textureSize(sceneMap,0));
    float total=1.;
    vec3 sum=original;
    for(int i=0;i<16;i++){
     float angle=float(i)*2.39996323;
     vec2 p=uv+stepUV*sqrt((float(i)+.5)/16.)*vec2(cos(angle),sin(angle));
     float other=depthAt(p);
     float w=smoothstep(z*.88,z*.99,other);
     sum+=sceneAt(p)*w;total+=w;
    }
    return mix(original,sum/total,smoothstep(.5,1.5,radius));
   }
   vec3 finishColor(vec3 c,vec3 halo){
    c=defocus(c);
    float ev=0.;
    if(meterParams.x>0.)ev=meterValue()*meterParams.x;
    if(meterParams.z>0.){
     vec2 d=vec2(.035,.035);
     vec3 nearby=.25*(sceneAt(uv+d)+sceneAt(uv-d)+sceneAt(uv+vec2(d.x,-d.y))+sceneAt(uv+vec2(-d.x,d.y)));
     ev+=meterParams.z*clamp(log2(.18/max(.003,brightness(nearby)))-ev,-1.5,1.5);
    }
    if(hdrScene){
     c=max(c+halo,vec3(0.))*exp2(finishParams.w+ev);
     if(filmic){
      c=min(c*.7,vec3(1000.));
      c=clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14),0.,1.);
     }
     c=mix(12.92*c,1.055*pow(c,vec3(1./2.4))-.055,step(vec3(.0031308),c));
    }else{
     c=(c+(1.-c)*(1.-exp(-halo)))*exp2(ev/2.2);
    }
    c*=exp2(vec3(grade.x+.25*grade.y,-.5*grade.y,-grade.x+.25*grade.y));
    c=mix(vec3(luma(c)),c,grade.w);
    c=pow(max(vec3(0.),(c-.5)*grade.z+.5),vec3(1./finishParams.x));
    float edge=smoothstep(.2,.72,length(uv-.5));
    return c*(1.-finishParams.y*edge);
   }
   // Directional FXAA with a local contrast gate and a bounded search.
   vec3 resolveScene(){
    vec3 mid=sceneAt(uv);
    if(fxaaStrength<=0.)return mid;
    vec2 stepUV=1./vec2(textureSize(sceneMap,0));
    float a=luma(sceneAt(uv-stepUV)),b=luma(sceneAt(uv+vec2(stepUV.x,-stepUV.y)));
    float c=luma(sceneAt(uv+vec2(-stepUV.x,stepUV.y))),d=luma(sceneAt(uv+stepUV));
    float lo=min(luma(mid),min(min(a,b),min(c,d)));
    float hi=max(luma(mid),max(max(a,b),max(c,d)));
    if(hi-lo<max(.045,hi*.125))return mid;
    vec2 dir=vec2(c+d-a-b,a+c-b-d);
    float reduce=max((a+b+c+d)*.03125,.0078125);
    dir=clamp(dir/(min(abs(dir.x),abs(dir.y))+reduce),vec2(-6.),vec2(6.))*stepUV;
    vec3 innerColor=.5*(sceneAt(uv-dir/6.)+sceneAt(uv+dir/6.));
    vec3 wideColor=.5*innerColor+.25*(sceneAt(uv-dir*.5)+sceneAt(uv+dir*.5));
    float value=luma(wideColor);
    return mix(mid,value<lo||value>hi?innerColor:wideColor,fxaaStrength);
   }
   vec3 tap(vec2 offset){
    vec3 c=texture(sourceMap,uv+offset).rgb;
    if(passKind==0){
     float peak=max(c.r,max(c.g,c.b));
     c*=smoothstep(threshold*.72,threshold+.035,peak);
    }
    return c;
   }
   void main(){
    if(passKind==5){result=vec4((meter()+6.)/12.,0.,0.,1.);return;}
    if(passKind==4){result=vec4(finishColor(resolveScene(),vec3(0.)),1.);return;}
    vec2 d=1./vec2(textureSize(sourceMap,0));
    if(passKind<2){
     d*=.5;
     result=vec4(.25*(tap(d)+tap(-d)+tap(vec2(d.x,-d.y))+tap(vec2(-d.x,d.y))),1.);
    }else{
     vec2 x=vec2(d.x,0.),y=vec2(0.,d.y);
     vec3 glow=(4.*tap(vec2(0.))+2.*(tap(x)+tap(-x)+tap(y)+tap(-y))
              +tap(x+y)+tap(x-y)+tap(y-x)+tap(-x-y))/16.;
     if(passKind==2)result=vec4(glow,weight);
     else{
      vec3 scene=resolveScene();
      result=vec4(finishColor(scene,glow*weight),1.);
     }
    }
   }`);
  gl.linkProgram(shader);
  checkSceneProgram(shader,'Post process');
  for(const k of ['sceneMap','sourceMap','passKind','weight','threshold','fxaaStrength'])uniform[k]=gl.getUniformLocation(shader,k);
  for(const k of ['grade','finishParams','focusParams','meterParams','depthProjection','meterMap','depthMap','hdrScene','filmic'])uniform[k]=gl.getUniformLocation(shader,k);
  vao=gl.createVertexArray()
 }
 function allocate(w,h,samples,hdr){
  const format=hdr?gl.RGBA16F:gl.RGBA8;
  function framebuffer(){
   const f=gl.createFramebuffer();cleanup.push(()=>gl.deleteFramebuffer(f));
   gl.bindFramebuffer(fb,f);return f
  }
  function complete(){
   if(gl.checkFramebufferStatus(fb)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Bloom framebuffer unavailable')
  }
  function image(width,height,storage=format){
   const texture=gl.createTexture();cleanup.push(()=>{textureBudget.release(texture);gl.deleteTexture(texture)});
   gl.bindTexture(tex,texture);gl.texStorage2D(tex,1,storage,width,height);
   textureBudget.allocate(texture,width,height,1,storage===gl.RGBA16F?8:4);
   gl.texParameteri(tex,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(tex,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
   for(const axis of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(tex,axis,gl.CLAMP_TO_EDGE);
   const f=framebuffer();gl.framebufferTexture2D(fb,color,tex,texture,0);complete();
   return {texture,f,width,height}
  }
  const images=[image(w,h)],levels=[];
  const meters=settings.autoExposure?[image(1,1,gl.RGBA8),image(1,1,gl.RGBA8)]:[];
  if(glow){
   images.push(image(w,h));
   for(let scale=2;scale<=64;scale*=2)levels.push(image(Math.ceil(w/scale),Math.ceil(h/scale)))
  }
  gl.bindTexture(tex,null);
  const scene=framebuffer();
  function buffer(attachment,format){
   const b=gl.createRenderbuffer();cleanup.push(()=>gl.deleteRenderbuffer(b));
   gl.bindRenderbuffer(gl.RENDERBUFFER,b);
   gl.renderbufferStorageMultisample(gl.RENDERBUFFER,samples,format,w,h);
   gl.framebufferRenderbuffer(fb,attachment,gl.RENDERBUFFER,b)
  }
  images.forEach(({texture},i)=>{
   if(samples)buffer(color+i,format);
   else gl.framebufferTexture2D(fb,color+i,tex,texture,0)
  });
  buffer(gl.DEPTH_ATTACHMENT,gl.DEPTH_COMPONENT24);gl.bindRenderbuffer(gl.RENDERBUFFER,null);
  gl.drawBuffers(glow?[color,color+1]:[color]);complete();
  return {w,h,samples,hdr,meters,sceneSamples:gl.getParameter(gl.SAMPLES),images,levels,scene}
 }
 function begin(post){
  draws=0;
  glow=false;fxaa=0;
  const focus=cineFrame?.depthOfField&&cineFrame.blurLimit>0;
  if(!post?.visible&&!focus){dispose();return false}
  if(isEditor()&&viewStyle!==0)return false;
  settings=post?.visible?{...gradeDefaults,...post}:{...gradeDefaults,exposure:0,bloomThreshold:0};
  glow=!!settings.bloom&&settings.bloomStrength>0;
  const method=imageQuality.edgeAA;
  fxaa=method.includes('FXAA')?imageQuality.fxaaStrength:0;
  // Auto keeps the original canvas fast path. Explicit Off renders to
  // one sample even when the browser supplied a multisampled canvas.
  const cinematic=focus||settings.hdr||settings.autoExposure||settings.localExposure||
   settings.temperature||settings.tintShift||settings.contrast!==1||settings.saturation!==1||
   settings.liftGamma!==1||settings.vignette;
  const cap=activeBudget?.samples??Infinity;
  if(!glow&&!cinematic&&method==='Auto'&&canvasSamples<=cap){dispose();return false}
  const w=canvas.width,h=canvas.height;
  if(!w||!h)return false;
  const requested=cap===1?0:Math.min(cap,method==='Auto'?(w*h<=2100000?Math.min(4,canvasSamples):0):parseInt(method,10)||0);
  const key=[w,h,requested,glow,settings.hdr,settings.autoExposure].join('/');
  if(key===failedKey)return false;
  try{
   if(!vao)init();
   if(target?.key!==key){
    dispose();
    // Both attachments need the same sample count. Avoid promoting a 2x
    // request to 4x on devices offering only four samples.
    gl.activeTexture(gl.TEXTURE0);
    const saved=gl.getParameter(gl.TEXTURE_BINDING_2D);
    try{
     for(const hdr of settings.hdr&&floatTargets?[true,false]:[false]){
      try{
       let samples=0;
       if(requested>1){
        const counts=format=>gl.getInternalformatParameter(gl.RENDERBUFFER,format,gl.SAMPLES);
        const depth=counts(gl.DEPTH_COMPONENT24);
        for(const n of counts(hdr?gl.RGBA16F:gl.RGBA8)){
         if(n>1&&n<=requested&&n*w*h<=8400000&&depth.includes(n))samples=Math.max(samples,n)
        }
       }
       try{target=allocate(w,h,samples,hdr)}
       catch(e){if(!samples)throw e;dispose();target=allocate(w,h,0,hdr)}
       break
      }catch(e){dispose();if(!hdr)throw e}
     }
     lastMeter=0;
     target.key=key;failedKey=''
    }finally{gl.bindTexture(tex,saved)}
   }
   gl.bindFramebuffer(fb,target.scene);
   return true
  }catch(e){
   gl.bindFramebuffer(fb,null);dispose();failedKey=key;
   if(shader&&!vao){gl.deleteProgram(shader);shader=null}
   console.warn('Scene resolve unavailable for this configuration. Using canvas antialiasing.',e);return false
  }
 }
 function finish(){
  const {w,h,samples,scene,images,levels}=target;
  if(samples){
   gl.bindFramebuffer(gl.READ_FRAMEBUFFER,scene);
   for(let i=0;i<(glow&&settings.bloomFXOnly?2:1);i++){
    gl.readBuffer(color+i);gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,images[i].f);
    gl.blitFramebuffer(0,0,w,h,0,0,w,h,gl.COLOR_BUFFER_BIT,gl.NEAREST)
   }
   gl.readBuffer(color)
  }
  gl.useProgram(shader);gl.bindVertexArray(vao);gl.disable(gl.DEPTH_TEST);gl.disable(gl.BLEND);
  gl.uniform1i(uniform.sourceMap,0);gl.uniform1i(uniform.sceneMap,1);
  gl.uniform1f(uniform.threshold,settings.bloomThreshold);
  gl.uniform1f(uniform.fxaaStrength,fxaa);
  const s=settings,lens=cineFrame;
  gl.uniform1i(uniform.hdrScene,target.hdr);
  gl.uniform1i(uniform.filmic,!!s.filmic);
  gl.uniform4f(uniform.grade,s.temperature,s.tintShift,s.contrast,s.saturation);
  gl.uniform4f(uniform.finishParams,s.liftGamma,s.vignette,0,s.exposure+(lens?.offset||0));
  gl.uniform1i(uniform.depthMap,9);gl.uniform3fv(uniform.depthProjection,clipParams);
  const blur=lens?.depthOfField?lens.blurLimit:0;
  const focal=lens?.focalLength||35,focus=lens?.focus||5;
  // Thin-lens circle of confusion, converted from sensor mm to pixel radius.
  const strength=blur?(.5*w/lens.sensorWidth)*focal*focal/(lens.aperture*Math.max(1,1000*focus-focal)):0;
  gl.uniform4f(uniform.focusParams,focus,strength,blur,0);
  const now=performance.now(),owner=spawn('postprocess');
  const dt=Math.min(.25,(now-lastMeter)/1000);
  const adapt=!lastMeter||mode!==historyMode||meterScene!==owner||mode==='edit'?1:1-Math.exp(-dt*s.adaptSpeed);
  gl.uniform4f(uniform.meterParams,s.autoExposure?s.meterStrength:0,adapt,s.localExposure,0);
  gl.uniform1i(uniform.meterMap,2);
  gl.activeTexture(gl.TEXTURE2);gl.bindTexture(tex,target.meters[0]?.texture||images[0].texture);
  gl.activeTexture(gl.TEXTURE1);gl.bindTexture(tex,images[0].texture);gl.activeTexture(gl.TEXTURE0);
  function pass(input,output,kind,weight=1){
   gl.bindFramebuffer(fb,output?.f??null);gl.viewport(0,0,output?.width??w,output?.height??h);
   gl.bindTexture(tex,input.texture);
   gl.uniform1i(uniform.passKind,kind);gl.uniform1f(uniform.weight,weight);
   gl.drawArrays(gl.TRIANGLES,0,3);draws++
  }
  try{
   if(s.autoExposure){
    pass(images[0],target.meters[1],5,1);
    target.meters.reverse();lastMeter=now;historyMode=mode;meterScene=owner;
    gl.activeTexture(gl.TEXTURE2);gl.bindTexture(tex,target.meters[0].texture);gl.activeTexture(gl.TEXTURE0)
   }
   if(!glow){pass(images[0],null,4,1);return draws}
   pass(images[settings.bloomFXOnly?1:0],levels[0],0);
   const radius=settings.bloomRadius;
   const wide=clamp((radius-.5)*3,0,1);
   const count=wide>0?levels.length:4;
   for(let i=1;i<count;i++)pass(levels[i-1],levels[i],1);
   gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
   // Fade in the outer glow while keeping a tight luminous core.
   for(let i=count-1;i>0;i--)pass(levels[i],levels[i-1],2,i>=4?wide*.76:radius);
   gl.disable(gl.BLEND);pass(levels[0],null,3,settings.bloomStrength)
  }finally{
   gl.bindFramebuffer(fb,null);gl.viewport(0,0,w,h);
   gl.disable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ZERO);gl.enable(gl.DEPTH_TEST);
   gl.bindTexture(tex,null);gl.activeTexture(gl.TEXTURE1);gl.bindTexture(tex,null);
   gl.activeTexture(gl.TEXTURE2);gl.bindTexture(tex,null);gl.activeTexture(gl.TEXTURE0);
   gl.bindVertexArray(null);gl.useProgram(program)
  }
  return draws
 }
 return {begin,finish,get draws(){return draws},get sceneSamples(){return draws?target?.sceneSamples:undefined},
  get linear(){return !!target?.hdr},get blooming(){return !!draws&&glow},get smoothing(){return !!draws&&fxaa>0}}
})();
