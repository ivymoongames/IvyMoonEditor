'use strict';
// Values use project units. Tangents are slopes per normalized time unit.
const animationCurve=(()=>{
 const modes=['Smooth','Linear','Hold'];
 function validate(keys,spec){
  if(!Array.isArray(keys)||keys.length<2||keys.length>256)throw Error('Expected 2–256 keys');
  for(const [i,k] of keys.entries()){
   if(!Array.isArray(k)||k.length!==5||!k.slice(0,4).every(Number.isFinite)||!modes.includes(k[4])||
    (i===0?k[0]!==0:k[0]-keys[i-1][0]<.000099)||Math.abs(k[1])>10000||
    Math.abs(k[2])>10000||Math.abs(k[3])>10000)throw Error('Invalid key in '+spec.title)
  }
  if(keys.at(-1)[0]!==1||spec.fixedEnds&&(keys[0][1]!==spec.keys[0][1]||keys.at(-1)[1]!==spec.keys.at(-1)[1]))
   throw Error('Invalid endpoints in '+spec.title)
 }
 function sample(keys,time){
  if(time<=0)return keys[0][1];
  if(time>=1)return keys.at(-1)[1];
  let lo=0,hi=keys.length-1;
  while(hi-lo>1){
   const mid=(lo+hi)>>1;
   if(keys[mid][0]<=time)lo=mid;else hi=mid
  }
  const a=keys[lo],b=keys[hi],span=b[0]-a[0],u=(time-a[0])/span;
  if(a[4]==='Hold')return a[1];
  if(a[4]==='Linear')return a[1]+u*(b[1]-a[1]);
  const v=1-u;
  return a[1]*v*v*(1+2*u)+b[1]*u*u*(3-2*u)+span*u*v*(v*a[3]-u*b[2])
 }
 function resolve(data,definitions,name){
  return data.motionCurves?.[name]??definitions[name].keys
 }
 return {sample,resolve,validate,modes}
})();
