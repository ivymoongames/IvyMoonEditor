'use strict';
const skyFields={
 ambientStrength:['Sky fill',1,3],indirectStrength:['Bounce strength',1,3],skyOcclusion:['Sky occlusion',1,1]
};
const skyDefaults=Object.fromEntries(Object.entries(skyFields).map(([key,row])=>[key,row[1]]));
let probeVersion=0;
const sceneProbes=[];
function invalidateProbes(){probeVersion++}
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
uniform highp samplerCube localA,localB;
uniform vec3 indirectSettings;
uniform bool captureMode;
uniform int probeCount;
uniform vec3 probeCenter[2],probeExtent[2];
uniform mat3 probeBasis[2];
uniform vec4 probeMix[2]; // fade width, specular, diffuse, projection
vec4 probeSample(int i,vec3 dir,float lod){
 return i==0?textureLod(localA,dir,lod):textureLod(localB,dir,lod);
}
// RGB stores linear radiance / 4. Zero alpha means open sky. Occupied
// texels carry radial distance for the probe-to-receiver visibility check.
vec4 capturePixel(vec3 radiance,float distanceToEye){
 return vec4(max(radiance,vec3(0.))*.25,.5+.5/(1.+distanceToEye*.2));
}
float probeWeight(int i,vec3 delta){
 vec3 d=abs(delta*probeBasis[i])/probeExtent[i];
 float w=1.-smoothstep(1.-probeMix[i].x,1.,max(d.x,max(d.y,d.z)));
 float dist=length(delta);
 if(w<=0.||dist<.01)return w;
 float code=probeSample(i,delta,0.).a;
 if(code<=.5)return w;
 float limit=5.*(1./(2.*code-1.)-1.);
 return w*(1.-smoothstep(limit+.08,limit+.3+limit*.035,dist));
}
vec3 projectedRay(int i,vec3 delta,vec3 ray){
 if(probeMix[i].w<.5)return ray;
 vec3 v=ray*probeBasis[i],p=delta*probeBasis[i];
 vec3 t=(probeExtent[i]-p*sign(v))/max(abs(v),vec3(.00001));
 return delta+ray*min(t.x,min(t.y,t.z));
}
vec3 indirectLight(vec3 pos,vec3 n,vec3 sky){
 sky*=indirectSettings.x;
 if(captureMode||probeCount==0)return sky;
 vec3 sum=vec3(0.);float total=0.;
 for(int i=0;i<2;i++){
  if(i>=probeCount)break;
  float w=probeWeight(i,pos-probeCenter[i])*probeMix[i].z;
  if(w<=0.)continue;
  // Broad directional average of the captured hemisphere.
  vec3 a=normalize(cross(n,abs(n.y)<.95?vec3(0,1,0):vec3(1,0,0)))*.75;
  vec3 b=cross(n,a);
  vec4 sampleLight=.25*(probeSample(i,n+a,5.)+probeSample(i,n-a,5.)+
                       probeSample(i,n+b,5.)+probeSample(i,n-b,5.));
  float blocked=clamp(sampleLight.a*1.45,0.,1.);
  sum+=w*(sampleLight.rgb*4.*indirectSettings.y-sky*blocked*indirectSettings.z);
  total+=w;
 }
 return max(vec3(0.),sky+sum/max(1.,total));
}
uniform float reflectionGain;
uniform vec2 highlightFilter;
// Widen the GGX lobe only when a pixel covers varying normals. Filter the
// fourth power of perceptual roughness, with a cap to retain glossy shapes.
float filteredRoughness(float rough,vec3 geometric,vec3 detail,float strength){
 vec3 x=dFdx(geometric),y=dFdy(geometric);
 vec3 dx=dFdx(detail),dy=dFdy(detail);
 float variation=dot(x,x)+dot(y,y)+strength*strength*(dot(dx,dx)+dot(dy,dy));
 float lost=max(0.,.99-dot(detail,detail))*strength*strength;
 float variance=min(.12,.18*highlightFilter.x*variation+.25*highlightFilter.y*lost);
 return variance>0.?min(1.,sqrt(sqrt(rough*rough*rough*rough+variance))):rough;
}
vec3 environmentSpecular(vec3 pos,vec3 n,vec3 v,vec3 color,float metallic,float roughness,float occlusion){
 if(captureMode||reflectionGain<=0.)return vec3(0.);
 float nv=clamp(dot(n,v),0.,1.);
 vec3 reflected=reflect(-v,n);
 vec3 incoming=textureLod(skyProbe,reflected,6.*roughness).rgb*2.*skyRadiance;
 vec3 sum=vec3(0.);float total=0.;
 for(int i=0;i<2;i++){
  if(i>=probeCount)break;
  vec3 delta=pos-probeCenter[i];
  float w=probeWeight(i,delta)*probeMix[i].y;
  if(w<=0.)continue;
  vec4 hit=probeSample(i,projectedRay(i,delta,reflected),6.*roughness);
  sum+=w*(hit.rgb*4.-incoming*clamp(hit.a*1.45,0.,1.));
  total+=w;
 }
 incoming=max(vec3(0.),incoming+sum/max(1.,total));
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
 textureBudget.allocate(cube,size,size,7,4,6);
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
  attachSceneShader(shader,stage,source)
 }
 gl.linkProgram(shader);
 checkSceneProgram(shader,'Sky probe');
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

// Two resident local cubemaps fit alongside the shared material, shadow,
// palette and panel samplers on the WebGL 2 minimum texture-unit budget.
let probeDraws=0;
const updateLocalProbes=(()=>{
 const size=64,cache=new Map();
 let bindings,buffer,depth,unavailable=false;
 const sides=[
  [[1,0,0],[0,0,-1],[0,-1,0]],[[-1,0,0],[0,0,1],[0,-1,0]],
  [[0,1,0],[1,0,0],[0,0,1]],[[0,-1,0],[1,0,0],[0,0,-1]],
  [[0,0,1],[1,0,0],[0,-1,0]],[[0,0,-1],[-1,0,0],[0,-1,0]]
 ];
 function createBindings(shader){
  const u=k=>gl.getUniformLocation(shader,k);
  return {shader,count:u('probeCount'),capture:u('captureMode'),settings:u('indirectSettings'),
   slots:[0,1].map(i=>({map:u(i?'localB':'localA'),pos:u('probeCenter['+i+']'),extent:u('probeExtent['+i+']'),
    basis:u('probeBasis['+i+']'),mix:u('probeMix['+i+']')}))}
 }
 function bind(list,sky,capturing){
  for(const b of bindings){
   gl.useProgram(b.shader);
   gl.uniform1i(b.capture,capturing);
   gl.uniform1i(b.count,list.length);
   gl.uniform3f(b.settings,sky?.ambientStrength??1,sky?.indirectStrength??1,sky?.skyOcclusion??1);
   for(const [i,s] of b.slots.entries()){
    const o=list[i];
    gl.uniform1i(s.map,o?13+i:10);
    if(!o)continue;
    const p=o.components.probe;
    gl.activeTexture(gl.TEXTURE0+13+i);gl.bindTexture(gl.TEXTURE_CUBE_MAP,cache.get(o.id).texture);
    gl.uniform3fv(s.pos,o.pos);gl.uniform3fv(s.extent,mul(o.scale,p.radius));
    gl.uniformMatrix3fv(s.basis,false,axesFor(o.rot).flat());
    gl.uniform4f(s.mix,p.fade,p.specular,p.bounce,p.projection?1:0)
   }
  }
  gl.activeTexture(gl.TEXTURE0);gl.useProgram(program)
 }
 function capture(o,item,terrain,props){
  const saved=[eye,R,U,F,fx,fy,parallel,clipParams,visibleMeshes];
  const cube=gl.TEXTURE_CUBE_MAP;
  try{
   if(!buffer){
    buffer=gl.createFramebuffer();depth=gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER,depth);
    gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,size,size);gl.bindRenderbuffer(gl.RENDERBUFFER,null)
   }
   gl.bindFramebuffer(gl.FRAMEBUFFER,buffer);
   gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth);
   gl.activeTexture(gl.TEXTURE0+13);gl.bindTexture(cube,item.texture);
   if(!item.allocated){
    gl.texStorage2D(cube,7,gl.RGBA8,size,size);
    gl.texParameteri(cube,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    textureBudget.allocate(item.texture,size,size,7,4,6);item.allocated=true
   }
   gl.activeTexture(gl.TEXTURE0);
   gl.viewport(0,0,size,size);gl.enable(gl.DEPTH_TEST);gl.disable(gl.BLEND);
   const far=o.components.probe.distance,near=.025;
   eye=o.pos;fx=fy=1;parallel=false;clipParams=[(far+near)/(far-near),-2*far*near/(far-near),0];
   gl.uniform3fv(loc('clipParams'),clipParams);gl.uniform2f(loc('proj'),1,1);
   gl.uniform1i(loc('viewStyle'),0);gl.uniform1i(loc('showEdges'),0);gl.uniform1i(loc('skinned'),0);
   gl.uniform2f(loc('player'),1000,1000);
   for(const [i,axes] of sides.entries()){
    [F,R,U]=axes;
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_CUBE_MAP_POSITIVE_X+i,item.texture,0);
    if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Incomplete reflection target');
    gl.clearBufferfv(gl.COLOR,0,new Float32Array(4));gl.clear(gl.DEPTH_BUFFER_BIT);
    for(const [k,v] of Object.entries({eye,R,U,F}))gl.uniform3fv(loc(k),v);
    bindLayers();
    gl.uniform1i(loc('isTerrain'),1);draw(terrain,1);
    gl.uniform1i(loc('isTerrain'),0);draw(props,1);
    collectVisibleMeshes(far);
    visibleMeshes=visibleMeshes.filter(e=>e.object.id!==o.id&&!e.object.components?.screenUI);
    drawStatics(true);probeDraws+=2+staticDraws
   }
   gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.activeTexture(gl.TEXTURE0+13);
   gl.bindTexture(cube,item.texture);gl.generateMipmap(cube);
   item.version=probeVersion
  }finally{
   [eye,R,U,F,fx,fy,parallel,clipParams,visibleMeshes]=saved;
   gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,canvas.width,canvas.height);
   gl.activeTexture(gl.TEXTURE0);gl.useProgram(program);gl.uniform1i(loc('isTerrain'),0)
  }
 }
 return (terrain,props)=>{
  probeDraws=0;
  bindings??=[program,surfaceProgram].map(createBindings);
  const sky=window.propertyAnimator?.pose(spawn('skylight'))||spawn('skylight');
  const lit=!isEditor()||viewStyle===0||viewStyle===4||viewStyle>=15;
  const distance=o=>hypot(...sub(o.pos,eye));
  const list=sky?.visible&&sky.intensity>0&&!unavailable?sceneProbes.map(o=>window.propertyAnimator?.pose(o)||o)
   .sort((a,b)=>distance(a)-distance(b)).slice(0,2):[];
  for(const [id,item] of cache)if(!list.some(o=>o.id===id)){
   textureBudget.release(item.texture);gl.deleteTexture(item.texture);cache.delete(id)
  }
  if(!lit||!list.length){bind([],sky,false);return}
  try{
   for(const o of list){
    if(!cache.has(o.id))cache.set(o.id,{texture:gl.createTexture()});
    const item=cache.get(o.id);
    const position=o.pos.join(',');
    if(item.version===probeVersion&&item.position===position)continue;
    bind([],sky,true);capture(o,item,terrain,props);item.position=position
   }
   bind(list,sky,false)
  }catch(error){
   unavailable=true;bind([],sky,false);
   console.warn('Local probes unavailable, using sky lighting.',error)
  }
 }
})();
