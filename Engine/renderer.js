'use strict';
const canvas=$('#world'), gl=canvas.getContext('webgl2',{antialias:true,alpha:false});
if(!gl)throw Error('WebGL 2 required. Enable browser hardware acceleration.');
const {sin,cos,sqrt,PI,hypot,atan2,exp}=Math, tau=PI*2;
const add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]],mul=(a,m)=>[a[0]*m,a[1]*m,a[2]*m],sub=(a,b)=>add(a,mul(b,-1)),
dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],
unit=a=>mul(a,1/(hypot(...a)||1)),mix=(a,b,t)=>add(a,mul(sub(b,a),t)),
up=[0,1,0],right=y=>[cos(y),0,-sin(y)],front=y=>[-sin(y),0,-cos(y)];
const softwareGL=gl.getExtension('WEBGL_debug_renderer_info');
const slowGPU=softwareGL&&/swiftshader|llvmpipe|software/i.test(gl.getParameter(softwareGL.UNMASKED_RENDERER_WEBGL));
function pixelScale(){return p.scale*(slowGPU&&document.body.classList.contains('playing') ? .64 : 1)}
function resize(){canvas.width=Math.round(canvas.clientWidth*pixelScale());canvas.height=Math.round(canvas.clientHeight*pixelScale());gl.viewport(0,0,canvas.width,canvas.height)}
window.onresize=resize;resize();
const program=gl.createProgram();
function compile(type,src){let sh=gl.createShader(type);gl.shaderSource(sh,'#version 300 es\nprecision highp float;\n'+src);gl.compileShader(sh);if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));gl.attachShader(program,sh)}
compile(gl.VERTEX_SHADER,`
${skinVertexSource}
out vec3 smoothNormal;
uniform vec4 actorTint;
layout(location=0) in vec3 pos;layout(location=1) in vec3 color;
uniform vec3 eye,R,U,F,light;uniform vec3 clipParams;uniform vec2 proj;uniform vec4 env;

uniform int terrainVertices;flat out highp int terrainPart;uniform highp int viewStyle;out vec3 edgeCoord;out vec3 tint;out vec3 ray;flat out float mode;
void main(){
 smoothNormal=vec3(0.);
 terrainPart=gl_VertexID<terrainVertices?1:0;mode=env.w;
 edgeCoord=vec3(0.);edgeCoord[gl_VertexID%3]=1.;
 if(mode==0.){
 gl_Position=vec4(pos.xy,1.,1.);ray=clipParams.z>.5?F:F+R*pos.x/proj.x+U*pos.y/proj.y;tint=color;return;}
 vec3 d=pos;
 if(skinned){d=skinPosition(pos);smoothNormal=posedNormal;}
 d-=eye;float z=dot(d,F);
 gl_Position=vec4(dot(d,R)*proj.x,dot(d,U)*proj.y,clipParams.x*z+clipParams.y,mix(z,1.,clipParams.z));
 gl_PointSize=clamp(10./max(.1,z),1.,4.);
 tint=skinned?mix(color*actorTint.rgb,actorTint.rgb,actorTint.a):color;
 ray=d;
}`);
compile(gl.FRAGMENT_SHADER,`
in vec3 smoothNormal;
vec3 surfaceNormal(vec3 r){
 vec3 face=normalize(cross(dFdx(r),dFdy(r)));
 if(dot(smoothNormal,smoothNormal)<1e-8)return face;
 vec3 n=normalize(smoothNormal);
 return dot(n,face)<0.?-n:n;
}
uniform bool skinned;uniform highp int viewStyle;uniform bool showEdges;in vec3 edgeCoord;in vec3 tint;in vec3 ray;flat in float mode;out vec4 pixel;
${shadowSampling}
${groundContact}
flat in highp int terrainPart;
uniform sampler2D layer0,layer1,layer2,layer3,layer4,weightMap;
uniform vec3 layerTint[5];
uniform vec2 layerResponse[5];
uniform float clock,dawn;uniform vec3 light;
uniform vec3 eye;

uniform vec4 env;
uniform vec2 player;
${skySource}
float contact(vec2 p,vec2 centre){
 return .56*exp(-6.*length(p-centre));
}
void main(){
 if(mode==3.){pixel=vec4(tint,.42);return;}
 vec3 c=tint;

 vec2 material=vec2(.85,0.);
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
 }
 if(viewStyle!=0&&mode==1.){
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
 vec2 pt=world.xz;
 if(!isTerrain&&!skinned){
  c*=.96+.07*hash(floor((world.xy+world.z*.53)*54.));
 }
 if(isTerrain&&length(ray)<24.){
  float occ=groundOcclusion(world)*(1.-contact(pt,player));
  c*=mix(occ,1.,smoothstep(14.,24.,length(ray)));
 }
 vec3 geometric=surfaceNormal(world);
 float visibility=sunlightAt(world,geometric);
 float facing=max(dot(geometric,sunVector),0.);
 vec3 albedo=pow(max(c,vec3(0)),vec3(2.2));
 vec3 fire=vec3(0.);
 for(int i=0;i<lightCount;i++){
  vec3 d=lightPosition[i].xyz-world;
  fire+=albedo*max(0.,dot(geometric,d/max(length(d),.001)))*localEnergy(i,d);
 }
 float ambientVisibility=screenOcclusion(ray,geometric);
 c=albedo*(skyFill(geometric)*ambientVisibility+.7*sunRadiance*visibility*facing)+fire;
 // Vertex-colored surfaces have no material maps. Use a rough dielectric.
 c+=environmentSpecular(geometric,-dir,albedo,material.y,material.x,ambientVisibility);
 float haze=1.-exp(-env.z*max(0.,length(ray)-2.));
 c=mix(c,hazeColor()+sunRadiance*vec3(.63,.37,.18)*exp(-angle*4.)*dawn,haze);
 }
 if(mode==2.)c*=skyRadiance+.35*sunRadiance;
 c=sceneDisplay(c);
 vec2 q=gl_FragCoord.xy;
 c+=(hash(q)-.5)*.012;
 if(showEdges&&mode==1.){
  vec3 e=smoothstep(vec3(0.),max(fwidth(edgeCoord),vec3(.000001))*.86,edgeCoord);
  c=mix(vec3(.04,.19,.2),c,min(e.x,min(e.y,e.z)));
 }
 pixel=vec4(c,1.);
}`);
gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));gl.useProgram(program);
const uniforms={},loc=name=>uniforms[name]??=gl.getUniformLocation(program,name);
let viewStyle=0,showEdges=false;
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
 gl.uniform4f(loc('env'),p.sun,1,atmosphere?.fog||0,mode);
 gl.bindBuffer(gl.ARRAY_BUFFER,obj.buf);
 for(let i=0;i<2;i++){gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,3,gl.FLOAT,false,24,i*12)}
 gl.drawArrays(mode===2?gl.POINTS:gl.TRIANGLES,0,obj.count)
}
let clipParams,parallel=false;
function project(v){
 let d=sub(v,eye),z=dot(d,F);if(parallel)z=z>0?1:-1;return [canvas.clientWidth*(1+dot(d,R)*fx/z)/2,canvas.clientHeight*(1-dot(d,U)*fy/z)/2,z]
}
function render(pos,dir,t,land,particles){
 if(canvas.width!==Math.round(canvas.clientWidth*pixelScale()))resize();
 eye=pos;F=unit(dir);R=Math.abs(F[1])>.99999999?right(az):unit(cross(F,up));U=cross(R,F);
 parallel=isEditor()&&lens.view!=='Perspective';
 const [n,f]=isEditor()?[lens.near,lens.far]:[.04,100];
 clipParams=parallel?[2/(f-n),-(f+n)/(f-n),1]:[(f+n)/(f-n),-2*f*n/(f-n),0];
 fx=parallel?1/lens.width:1/Math.tan((isEditor()?lens.fov:p.fov)*PI/360);fy=fx*canvas.width/canvas.height;
 const moving=batch(dynamic,gl.DYNAMIC_DRAW);
 sunlightPass??=createSunlightPass();
 collectVisibleMeshes();sunlightPass(moving);bindLayers();
 for(let [k,v] of Object.entries({eye,R,U,F}))gl.uniform3fv(loc(k),v);
 gl.uniform1f(loc('dawn'),atmosphere?.day??0);gl.uniform2f(loc('player'),spawn('player')?hero[0]:1000,hero[2]);
 gl.uniform3fv(loc('clipParams'),clipParams);gl.uniform2f(loc('proj'),fx,fy);gl.uniform1f(loc('clock'),t);
 gl.uniform1i(loc('viewStyle'),isEditor()?viewStyle:0);
 gl.uniform1i(loc('showEdges'),isEditor()&&showEdges);
 gl.clear(gl.DEPTH_BUFFER_BIT);gl.disable(gl.DEPTH_TEST);draw(sky,0);gl.enable(gl.DEPTH_TEST);
 draw(moving,1);drawSkins(program);
 gl.uniform1i(loc('isTerrain'),1);draw(land,1);
 gl.uniform1i(loc('isTerrain'),0);draw(placed,1);
 const surfaces=drawStatics();
 if(isEditor()&&navOverlay)renderNavSurface();
 if(!isEditor()||!viewStyle){vertices=particles;draw(batch(flakes,gl.DYNAMIC_DRAW),2)}
 return (land.count+moving.count+placed.count+surfaces+skinVertices)/3
}
