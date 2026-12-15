'use strict';
// The backdrop and reflection map share a linear sky. Direct sunlight is shaded separately.
const skySource=`
float hash(vec2 q){vec3 p=fract(vec3(q.xyx)*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
float noise(vec2 p){
 vec2 i=floor(p),w=fract(p);w=w*w*(3.-2.*w);
 return mix(mix(hash(i),hash(i+vec2(1,0)),w.x),mix(hash(i+vec2(0,1)),hash(i+1.),w.x),w.y);
}
vec3 environmentSky(vec3 dir,float dawn,float clock){
 vec3 v=dir;
 vec3 c;float h=max(0.,v.y);
 c=mix(vec3(.40,.56,.69),vec3(.025,.063,.16),smoothstep(0.,.54,h));
 float a=atan(v.x,-v.z);float band=h-.44-.09*sin(a*4.+clock*.06)-.05*sin(a*8.);
 c+=vec3(.025,.42,.36)*exp(-abs(band)*9.)*(.7+.18*sin(74.*a)+.12*sin(151.*a));
 float moon=distance(v,normalize(vec3(.39,.26,-1.)));
 c+=vec3(.8,.95,1.)*(1.-smoothstep(.041,.043,moon)+.23*exp(-moon*12.));
  vec3 sky=mix(vec3(1.,.76,.54),vec3(.24,.39,.55),smoothstep(.02,.53,dir.y));
  float cloud=noise(dir.xz*5.+dir.y*4.)*.64+noise(dir.xz*27.)*.19;
  sky=mix(sky,vec3(.98,.88,.82),cloud*.6);
 return pow(max(mix(c,sky,dawn),vec3(0)),vec3(2.2));
}
`;

// Split-sum specular IBL. The map holds incident light before material response.
const reflectionSource=`
uniform highp samplerCube skyProbe;
uniform float reflectionGain;
vec3 environmentSpecular(vec3 n,vec3 v,vec3 color,float metallic,float roughness,float occlusion){
 if(reflectionGain<=0.)return vec3(0.);
 float nv=clamp(dot(n,v),0.,1.);
 vec3 reflected=reflect(-v,n);
 vec3 incoming=textureLod(skyProbe,reflected,6.*roughness).rgb*2.*skyRadiance;
 // Analytic approximation of the integrated GGX BRDF.
 vec4 r=roughness*vec4(-1.,-.0275,-.572,.022)+vec4(1.,.0425,1.04,-.04);
 float a=min(r.x*r.x,exp2(-9.28*nv))*r.x+r.y;
 vec2 ab=vec2(-1.04,1.04)*a+r.zw;
 vec3 f0=mix(vec3(.04),color,metallic);
 return incoming*max(vec3(0.),f0*ab.x+ab.y)*reflectionGain*occlusion;
}
`;

// Unit 10. Generate the six faces and their roughness levels only when
// daybreak changes. Sky tint and intensity are applied at draw time.
function createSkyProbe(){
 const cube=gl.createTexture(),target=gl.TEXTURE_CUBE_MAP,buffer=gl.createFramebuffer();
 const vao=gl.createVertexArray(),shader=gl.createProgram(),size=64;
 gl.activeTexture(gl.TEXTURE0+10);gl.bindTexture(target,cube);
 gl.texStorage2D(target,7,gl.RGBA8,size,size);
 gl.texParameteri(target,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
 gl.texParameteri(target,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
 gl.activeTexture(gl.TEXTURE0);
 const vertex=`
 out vec2 uv;
 void main(){
  uv=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);
  gl_Position=vec4(uv,0.,1.);
 }`;
 const fragment=`
 ${skySource}
 in vec2 uv;out vec4 pixel;
 uniform int side;
 uniform float day,rough;
 vec3 direction(vec2 q){
  if(side==0)return vec3(1.,-q.y,-q.x);
  if(side==1)return vec3(-1.,-q.y,q.x);
  if(side==2)return vec3(q.x,1.,q.y);
  if(side==3)return vec3(q.x,-1.,-q.y);
  if(side==4)return vec3(q.x,-q.y,1.);
  return vec3(-q.x,-q.y,-1.);
 }
 vec3 incident(vec3 d){
  vec3 ground=mix(vec3(.18,.14,.12),vec3(.31,.35,.4),1.+min(d.y,0.));
  return mix(ground,environmentSky(d,day,0.),smoothstep(-.12,.03,d.y));
 }
 void main(){
  vec3 n=normalize(direction(uv));
  if(rough==0.){pixel=vec4(incident(n)*.5,1.);return;}
  vec3 t=normalize(cross(abs(n.y)<.999?vec3(0,1,0):vec3(1,0,0),n));
  vec3 b=cross(n,t),sum=vec3(0.);
  float weight=0.,alpha=rough*rough;
  // Importance sample GGX half vectors with the view aligned to the normal.
  for(int i=0;i<32;i++){
   float u=(float(i)+.5)/32.,phi=float(i)*2.39996323;
   float c=sqrt((1.-u)/(1.+(alpha*alpha-1.)*u));
   vec3 h=n*c+(t*cos(phi)+b*sin(phi))*sqrt(max(0.,1.-c*c));
   vec3 l=reflect(-n,h);
   float w=max(0.,dot(n,l));
   if(w>0.){sum+=incident(l)*w;weight+=w;}
  }
  pixel=vec4(.5*sum/max(.0001,weight),1.);
 }`;
 for(const [stage,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
  const part=gl.createShader(stage);
  gl.shaderSource(part,'#version 300 es\nprecision highp float;\n'+source);
  gl.compileShader(part);
  if(!gl.getShaderParameter(part,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(part));
  gl.attachShader(shader,part);gl.deleteShader(part)
 }
 gl.linkProgram(shader);
 if(!gl.getProgramParameter(shader,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(shader));
 const location=name=>gl.getUniformLocation(shader,name);
 const side=location('side'),rough=location('rough'),day=location('day');
 let cachedDay;
 return dawn=>{
  if(cachedDay===dawn)return;
  gl.bindFramebuffer(gl.FRAMEBUFFER,buffer);gl.bindVertexArray(vao);
  gl.useProgram(shader);gl.disable(gl.DEPTH_TEST);gl.uniform1f(day,dawn);
  for(let mip=0;mip<=6;mip++){
   gl.viewport(0,0,size>>mip,size>>mip);gl.uniform1f(rough,mip/6);
   for(let face=0;face<6;face++){
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_CUBE_MAP_POSITIVE_X+face,cube,mip);
    gl.uniform1i(side,face);gl.drawArrays(gl.TRIANGLES,0,3)
   }
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.bindVertexArray(null);
  gl.viewport(0,0,canvas.width,canvas.height);gl.enable(gl.DEPTH_TEST);
  cachedDay=dawn
 }
}
