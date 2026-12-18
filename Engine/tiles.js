'use strict';
// Plain scene data. Each elevation is an integer number of steps.
const tileGrid={
 generate(size,seed){
  let state=seed>>>0;
  const random=()=>((state=Math.imul(1664525,state)+1013904223>>>0)/4294967296);
  let channel=Math.floor(size/2),phase=random()*6;
  const cells=[];
  for(let z=0;z<size;z++){
   if(z%3===0)channel=clampColumn(channel+Math.floor(random()*3)-1);
   const crossing=[.2,.5,.8].some(f=>z===Math.floor(size*f));
   for(let x=0;x<size;x++){
    const distance=Math.abs(x-channel),water=distance===0&&!crossing;
    const relief=Math.sin(.66*x+phase)+Math.cos(.65*z-phase)+random()*.55;
    const level=water?0:distance<=1?1:Math.min(distance,Math.max(1,Math.round(2+relief)));
    cells.push({level,kind:water?'Water':'Land',walkable:!water})
   }
  }
  return cells;
  function clampColumn(x){return Math.min(size-2,Math.max(1,x))}
 },
 validate(g){
  if(g.battle!==undefined&&typeof g.battle!=='boolean')throw Error('Invalid grid battle setting');
  if(!Number.isInteger(g.size)||!Number.isInteger(g.seed)||!Array.isArray(g.cells)||g.cells.length!==g.size*g.size||
   g.cells.some(c=>!c||!Number.isInteger(c.level)||c.level<0||c.level>12||!['Land','Water'].includes(c.kind)||
   typeof c.walkable!=='boolean'||(c.spawn!==undefined&&(!['None','A','B'].includes(c.spawn)||(!c.walkable&&c.spawn!=='None')))))throw Error('Invalid tile grid')
 },
 center(g,i){
  return [(i%g.size-(g.size-1)/2)*g.spacing,g.base+g.cells[i].level*g.step,(Math.floor(i/g.size)-(g.size-1)/2)*g.spacing]
 },
 index(g,x,z){
  const a=Math.floor(x/g.spacing+g.size/2),b=Math.floor(z/g.spacing+g.size/2);
  return a<0||b<0||a>=g.size||b>=g.size?-1:b*g.size+a
 }
};
if(typeof module!=='undefined')module.exports=tileGrid;
