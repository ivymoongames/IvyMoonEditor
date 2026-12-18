'use strict';
function buildTileGrid(){
 const g=worldSettings('tilegrid');if(!g)return;
 const s=g.spacing,w=g.size*s,b=g.base;
 box([0,b-.4*s,0],w+.65*s,.4*s,w+.65*s,0x243444);
 box([0,b-.235*s,0],w+.53*s,.07*s,w+.53*s,0xc69755);
 box([0,b-.13*s,0],w+.4*s,.18*s,w+.4*s,0x35434a);
 for(const i of [-1,1])for(const j of [-1,1])rod([i*w/2,b-.05*s,j*w/2],[i*w/2,b+.006*s,j*w/2],s*.14,s*.11,0xe3b366,8);
 g.cells.forEach((c,i)=>{
  const [x,y,z]=tileGrid.center(g,i),water=c.kind==='Water',t=(i*17+Math.floor(i/g.size)*5+g.seed)%3;
  const palette=c.level>=4?[0xc7bb72,0xcdb772,0xc6b971]:c.level>=2?[0x94b26b,0x9fba73,0x8eae64]:[0x70a776,0x73aa79,0x77ae7b];
  const color=water?[0x299cb1,0x288eac,0x379eba][t]:palette[t];
  const h=y-b+.05*s;
  box([x,y-h/2-.018*s,z],s*.974,h,s*.974,water?0x175269:0x826047);
  box([x,y-.027*s,z],s*.969,.054*s,s*.969,color);
  if(water){
   for(const k of [-1,1])box([x+k*.13*s,y+.004*s,z+k*.16*s],(.16+t*.07)*s,.008*s,.025*s,0x9be2df)
  }
  if(!c.walkable&&!water)for(const k of [-1,1])box([x,y+.01*s,z],.63*s,.02*s,.09*s,0x643a32,k*.7854);
  if(c.walkable&&water)box([x,y+.01*s,z],s*.48,.02*s,s*.48,0xc3b998);
 })
}
// Pick the nearest exposed top, including in orthographic views.
function pickTile(g,pt){
 const origin=rayOrigin(pt),d=ray(...pt);
 if(d[1]>=-.0001)return -1;
 for(let level=12;level>=0;level--){
  const t=(g.base+level*g.step-origin[1])/d[1];if(t<=0)continue;
  const p=add(origin,mul(d,t)),i=tileGrid.index(g,p[0],p[2]);
  if(i!==-1&&g.cells[i].level===level)return i
 }
 return -1
}
function frameTiles(o){
 const g=o.components.tilegrid;
 lens.width=g.size*g.spacing*.755*Math.max(1,canvas.clientWidth/canvas.clientHeight);
 perspectiveAt([0,g.base+g.step,0],.48,-.84)
}
let tileIndex=-1;
function tileInspector(o,el){
 const g=o.components.tilegrid;
 const battle=control(control(el,'label','Turn-based combat'),'input','');
 battle.type='checkbox';battle.checked=g.battle!==false;
 battle.onchange=()=>mutate(()=>g.battle=battle.checked);
 control(el,'small','With two teams, each unit uses its AI profile on its turn. Disable for free movement.');
 action(el,'Frame grid',()=>frameTiles(o));
 action(el,'Generate from seed',()=>{
  if(confirm('Regenerate terrain? Units keep their positions. Undo restores the tiles.'))mutate(()=>{g.cells=tileGrid.generate(g.size,g.seed);tileIndex=-1})
 });
 control(el,'small','Select a tile in the scene. Crosses block land. Water is blocked unless marked with a stone.');
 const c=g.cells[tileIndex];if(!c)return;
 control(el,'h4','Tile '+(tileIndex%g.size+1)+' × '+(Math.floor(tileIndex/g.size)+1));
 const level=control(control(el,'label','Height steps'),'input','');
 Object.assign(level,{type:'number',min:0,max:12,step:1,value:c.level});
 level.onchange=()=>mutate(()=>c.level=clamp(Math.round(+level.value||0),0,12));
 choice(el,'Surface',[['Land','Land'],['Water','Water']],c.kind,v=>mutate(()=>{
  c.kind=v;c.walkable=v==='Land';
 }));
 const walk=control(control(el,'label','Walkable'),'input','');walk.type='checkbox';walk.dataset.setting='tile/walkable';walk.checked=c.walkable;
 walk.onchange=()=>mutate(()=>{c.walkable=walk.checked});
 if(c.walkable){
  const here=scene.objects.find(v=>v.components.gridUnit&&gridAddress(g,v.pos)===tileIndex);
  if(here)action(el,'Select '+here.name,()=>selectObject(here.id));
  else for(const team of ['A','B'])action(el,'Place unit · '+team,()=>mutate(()=>{
   const unit=gridUnitAt(g,tileIndex,team);scene.objects.push(unit);selection=[unit.id]
  }))
 }
}
function selectTile(pt){
 const o=spawn('tilegrid');
 if(!o?.visible||o.locked||mode!=='edit'||!['select','move'].includes(tool)||nearest(pt)||hitObject(pt))return false;
 const i=pickTile(o.components.tilegrid,pt);if(i<0)return false;
 tileIndex=i;selectObject(o.id);properties();revision++;
 const panel=$('#properties');panel.scrollTop=panel.scrollHeight;return true
}
function drawTileOutline(){
 if(selection.length!==1)return;
 const g=selected()?.components.tilegrid;
 if(!g?.cells[tileIndex]||!selected().visible)return;
 const [x,y,z]=tileGrid.center(g,tileIndex),r=g.spacing*.48;
 const corners=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>project([x+a*r,y+.02,z+b*r]));
 corners.forEach((p,i)=>line(p,corners[(i+1)%4],'#ffec82',3))
}
