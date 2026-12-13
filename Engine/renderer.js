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
layout(location=0) in vec3 pos;layout(location=1) in vec3 color;
uniform vec3 eye,R,U,F,light;uniform vec2 proj;uniform vec4 env;
out vec3 tint;out vec3 ray;flat out float mode;
void main(){
 mode=env.w;
 if(mode==0.){
 gl_Position=vec4(pos.xy,1.,1.);ray=F+R*pos.x/proj.x+U*pos.y/proj.y;tint=color;return;}
 vec3 d=pos-eye;float z=dot(d,F);
 gl_Position=vec4(dot(d,R)*proj.x,dot(d,U)*proj.y,1.0008*z-.08003,z);
 gl_PointSize=clamp(10./max(.1,z),1.,4.);
 float haze=1.-exp(-env.z*max(0.,length(d)-2.));
 vec3 c=color*env.x;
 vec3 delta=pos-light;
 c+=vec3(1.,.36,.08)*env.y*4./(1.+dot(delta,delta));
 tint=mix(c,vec3(.40,.56,.69),haze);ray=d;
}`);
compile(gl.FRAGMENT_SHADER,`
in vec3 tint;in vec3 ray;flat in float mode;out vec4 pixel;
uniform float clock,dawn;uniform vec3 light;
uniform vec3 eye;
uniform vec2 player,targetStamp;
float hash(vec2 q){vec3 p=fract(vec3(q.xyx)*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
float noise(vec2 p){
 vec2 i=floor(p),w=fract(p);w=w*w*(3.-2.*w);
 return mix(mix(hash(i),hash(i+vec2(1,0)),w.x),mix(hash(i+vec2(0,1)),hash(i+1.),w.x),w.y);
}
float contact(vec2 p,vec2 centre){
 vec2 q=p-centre;float u=clamp(dot(q,vec2(-.5,.8)),0.,1.6);
 return exp(-7.*length(q+vec2(.5,-.8)*u))*.68+exp(-3.5*length(q))*.42;
}
void main(){
 vec3 c=tint;
 if(mode==0.){
 vec3 v=normalize(ray);float h=max(0.,v.y);
 c=mix(vec3(.40,.56,.69),vec3(.025,.063,.16),smoothstep(0.,.54,h));
 float a=atan(v.x,-v.z);float band=h-.44-.09*sin(a*4.+clock*.06)-.05*sin(a*8.);
 c+=vec3(.025,.42,.36)*exp(-abs(band)*9.)*(.7+.18*sin(74.*a)+.12*sin(151.*a));
 float moon=distance(v,normalize(vec3(.39,.26,-1.)));
 c+=vec3(.8,.95,1.)*(1.-smoothstep(.041,.043,moon)+.23*exp(-moon*12.));
 }

 vec3 dir=normalize(ray),world=ray+eye;
 float angle=distance(dir,normalize(vec3(.49,.22,-1.)));
 if(mode==0.){
  vec3 sky=mix(vec3(1.,.76,.54),vec3(.24,.39,.55),smoothstep(.02,.53,dir.y));
  float cloud=noise(dir.xz*5.+dir.y*4.)*.64+noise(dir.xz*27.)*.19;
  sky=mix(sky,vec3(.98,.88,.82),cloud*.6);
  c=mix(c,sky+vec3(1.,.81,.45)*exp(-angle*10.),dawn);
 }
 if(mode==1.){
 vec2 pt=world.xz;
 if(abs(world.y)<.003&&length(ray)<24.){
  float n=noise(pt*1.3)*.43+noise(pt*4.)*.29+noise(pt*13.)*.18+noise(pt*43.)*.1;
  float trail=1.-smoothstep(.36,1.62,abs(pt.x+1.72-.37*pt.y)+2.2*(n-.54));
  c=mix(c*(.88+.23*n),mix(vec3(.18,.14,.12),vec3(.58,.53,.49),n),trail*smoothstep(.28,.57,n));
  c*=1.-.76*max(contact(pt,player),contact(pt,targetStamp));
  c*=.8+.22*smoothstep(-.6,1.2,pt.x+2.*n);
  c+=vec3(.28,.125,.036)*exp(-.42*distance(pt,light.xz));
 }else{
  c*=.96+.07*hash(floor((world.xy+world.z*.53)*54.));
 }
 c=mix(c,c*vec3(1.11,1.01,.94)+vec3(.63,.37,.18)*exp(-angle*4.)*smoothstep(1.,28.,length(ray)),dawn);
 }
 c=(c-.4)*1.12+.385;
 vec2 q=gl_FragCoord.xy;
 c+=(hash(q)-.5)*.012;
 pixel=vec4(c,1.);
}`);
gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));gl.useProgram(program);
const uniforms={},loc=name=>uniforms[name]??=gl.getUniformLocation(program,name);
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
 gl.uniform4f(loc('env'),p.sun,p.fire,p.fog,mode);
 gl.bindBuffer(gl.ARRAY_BUFFER,obj.buf);
 for(let i=0;i<2;i++){gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,3,gl.FLOAT,false,24,i*12)}
 gl.drawArrays(mode===2?gl.POINTS:gl.TRIANGLES,0,obj.count)
}
function project(v){
 let d=sub(v,eye),z=dot(d,F);return [canvas.clientWidth*(1+dot(d,R)*fx/z)/2,canvas.clientHeight*(1-dot(d,U)*fy/z)/2,z]
}
function render(pos,dir,t,land,particles){
 if(canvas.width!==Math.round(canvas.clientWidth*pixelScale()))resize();
 eye=pos;F=unit(dir);R=unit(cross(F,up));U=cross(R,F);
 fx=1/Math.tan((isEditor()?68:p.fov)*PI/360);fy=fx*canvas.width/canvas.height;
 for(let [k,v] of Object.entries({eye,R,U,F,light:fireOrigin}))gl.uniform3fv(loc(k),v);
 gl.uniform1f(loc('dawn'),p.dawn);gl.uniform2f(loc('player'),hero[0],hero[2]);gl.uniform2f(loc('targetStamp'),enemy[0],enemy[2]);
 gl.uniform2f(loc('proj'),fx,fy);gl.uniform1f(loc('clock'),t);
 gl.clear(gl.DEPTH_BUFFER_BIT);gl.disable(gl.DEPTH_TEST);draw(sky,0);gl.enable(gl.DEPTH_TEST);
 const moving=batch(dynamic,gl.DYNAMIC_DRAW);draw(moving,1);draw(land,1);draw(placed,1);
 vertices=particles;draw(batch(flakes,gl.DYNAMIC_DRAW),2);
 return (land.count+moving.count+placed.count)/3
}
