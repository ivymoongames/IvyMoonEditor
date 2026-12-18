'use strict';
// Single ground layer. Grid cells use the same coordinates as sculpt samples.
let navGrid=null,navOverlay=false,brain;
const flatDistance=(a,b)=>hypot(a[0]-b[0],a[2]-b[2]);
function newBrain(o,pos){
 return {state:'Idle',behavior:o.components.agent?.behavior,provoked:false,home:[...pos],heading:o.rot[1]*PI/180,path:[],timer:0,watch:0,patrol:0,search:0}
}
let patrolCache=new WeakMap(),searchBudget=0;
const splineRoutes=new Map();
function invalidateNavigation(){
 navGrid=null;patrolCache=new WeakMap();splineRoutes.clear();
 for(const n of npcStates.values())stopRouting(n.brain)
}
// Index obstacle footprints once per grid. Expand for both local axes of rotated boxes.
function obstacleBins(radius){
 const bins=new Map();
 for(const o of obstacles){
  // Driven bodies move between grid rebuilds. Live collision still sees them.
  if(o.owner&&o.owner===vehicles.active)continue;
  const reach=hypot(o.w+radius,o.d+radius);
  const lo=v=>Math.max(-8,Math.floor((v-reach)/4)),hi=v=>Math.min(7,Math.floor((v+reach)/4));
  for(let z=lo(o.z);z<=hi(o.z);z++)for(let x=lo(o.x);x<=hi(o.x);x++){
   const id=z*16+x;
   if(!bins.has(id))bins.set(id,[]);
   bins.get(id).push(o)
  }
 }
 return bins
}
function clearAt(x,z,y,r,h,step){
 const nearby=navGrid?.bins&&r<=navGrid.cfg.radius&&Math.max(Math.abs(x),Math.abs(z))<=30?
  navGrid.bins.get(Math.floor(z/4)*16+Math.floor(x/4)):obstacles;
 return !nearby?.some(o=>intersects(o,x,z,r)&&o.bottom<y+h&&o.top>y+step)
}
function buildNavigation(){
 if(navGrid)return navGrid;
 const cfg=worldSettings('navigation'),cells=new Map();
 navGrid={cfg,cells};
 if(!cfg||!profile?.nav||!profile.collision)return navGrid;
 navGrid.bins=obstacleBins(cfg.radius);
 navGrid.edges=new Uint8Array(121*121*8);
 const extent=terrainExtent()-cfg.radius,limit=Math.tan(cfg.slope*PI/180);
 for(let j=-60;j<=60;j++)for(let i=-60;i<=60;i++){
  const x=i/2,z=j/2;
  if(Math.abs(x)>extent||Math.abs(z)>extent||Math.abs(x-cfg.x)>cfg.width/2||Math.abs(z-cfg.z)>cfg.depth/2)continue;
  const y=ground(x,z);
  if(!clearAt(x,z,y,cfg.radius,cfg.height,cfg.step))continue;
  if(hypot(ground(x+.25,z)-ground(x-.25,z),ground(x,z+.25)-ground(x,z-.25))>limit*.5)continue;
  cells.set(terrainIndex(i,j),[x,y,z])
 }
 return navGrid
}
function walkSegment(a,b,grid){
 const {cfg,cells}=grid,dist=flatDistance(a,b),count=Math.max(1,Math.ceil(dist/.15));
 let last=a;
 for(let i=1;i<=count;i++){
  const [x,,z]=mix(a,b,i/count),node=cells.get(terrainIndex(Math.round(x*2),Math.round(z*2)));
  if(!node||Math.abs(node[1]-last[1])>cfg.step+.0001||!clearAt(x,z,ground(x,z),cfg.radius,cfg.height,cfg.step))return false;
  last=node
 }
 return true
}
function nearestCell(cells,p,radius=1.6){
 let best=null,d=radius*radius;
 for(let j=Math.ceil((p[2]-radius)*2);j<=Math.floor((p[2]+radius)*2);j++)
 for(let i=Math.ceil((p[0]-radius)*2);i<=Math.floor((p[0]+radius)*2);i++){
  if(Math.abs(i)>60||Math.abs(j)>60)continue;
  const id=terrainIndex(i,j),node=cells.get(id);
  if(!node)continue;
  const cost=(p[0]-node[0])**2+(p[2]-node[2])**2;
  if(cost<=d){d=cost;best=id}
 }
 return best
}
// Synchronous callers and incremental gameplay use the same planner.
function route(a,b){
 const job=planRoute(a,b);
 let result;do{result=job.next()}while(!result.done);
 return result.value
}
const neighborSteps=[-1,1,-121,121,-120,120,-122,122];
function* planRoute(a,b){
 const grid=buildNavigation(),{cells,edges}=grid;
 if(!cells.size||Math.abs(a[0])>30||Math.abs(a[2])>30)return [];
 const start=nearestCell(cells,a,.8),end=nearestCell(cells,b);
 if(start===null||end===null)return [];
 if(walkSegment(a,b,grid))return [b];
 if(walkSegment(a,cells.get(end),grid))return [cells.get(end)];
 // A fully exhausted search proves every node reached from its source
 // also cannot reach anything outside that set, until the grid changes.
 if(grid.reached?.has(start)&&!grid.reached.has(end))return [];
 const queue=[],cost=new Map([[start,0]]),prev=new Map(),closed=new Set();
 function push(id,score){
  let i=queue.length;
  while(i&&queue[(i-1)>>1].score>score){queue[i]=queue[(i-1)>>1];i=(i-1)>>1}
  queue[i]={id,score}
 }
 function pop(){
  const root=queue[0],last=queue.pop();
  if(queue.length){
   let i=0;
   while(2*i+1<queue.length){
    let j=2*i+1;if(queue[j+1]?.score<queue[j].score)j++;
    if(queue[j].score>=last.score)break;
    queue[i]=queue[j];i=j
   }
   queue[i]=last
  }
  return root.id
 }
 let work=0;
 push(start,0);
 while(queue.length){
  if(++work%16===0)yield;
  const id=pop();if(closed.has(id))continue;closed.add(id);
  if(id===end){
   const raw=[],path=[];
   for(let k=end;k!==start;k=prev.get(k))raw.push(cells.get(k));
   raw.reverse();
   let from=a;
   for(let i=0;i<raw.length;){
    let k=i;
    while(k+1<raw.length&&k-i<12&&walkSegment(from,raw[k+1],grid))k++;
    yield;
    path.push(from=raw[k]);i=k+1
   }
   return path
  }
  for(let i=0;i<8;i++){
   const step=neighborSteps[i];
   const next=id+step,node=cells.get(next);
   if(!node||closed.has(next))continue;
   const g=cost.get(id)+hypot(...sub(node,cells.get(id)));
   if(g>=(cost.get(next)??Infinity))continue;
   const edge=id*8+i;
   if(!edges[edge])edges[edge]=walkSegment(cells.get(id),node,grid)?1:2;
   if(edges[edge]===2)continue;
   cost.set(next,g);prev.set(next,id);push(next,g+flatDistance(node,cells.get(end)))
  }
 }
 grid.reached=closed;
 return []
}
function sees(a,b){
 const count=Math.ceil(flatDistance(a,b)/.18);
 for(let i=1;i<count;i++){
  const [x,y,z]=mix(a,b,i/count);
  if(ground(x,z)>y+1.45||!clearAt(x,z,y+1.45,0,.05,0))return false
 }
 return true
}
function patrolPoints(o){
 if(patrolCache.has(o))return patrolCache.get(o);
 const points=collectPatrolPoints(o);
 patrolCache.set(o,points);return points
}
function collectPatrolPoints(o){
 if(o.patrolSpline){
  if(splineRoutes.has(o.patrolSpline))return splineRoutes.get(o.patrolSpline);
  const curve=scene.objects.find(v=>v.id===o.patrolSpline&&v.type==='spline'&&v.visible);
  const points=[];
  if(curve){
   const knots=new Set(),samples=curveSamples(curve,knots);
   let index=0;
   for(let i=0;i<samples.length;i++){
    const pos=onSurface(samples[i]),knot=knots.has(i),last=points.at(-1);
    if(last&&!knot&&flatDistance(last.pos,pos)<.8)continue;
    if(last&&knot&&!last.knot&&flatDistance(last.pos,pos)<.42)points.pop();
    points.push({pos,knot,index:knot?index++:null})
   }
   points.push(...points.slice(1,-1).reverse())
  }
  splineRoutes.set(o.patrolSpline,points);return points
 }
 const points=scene.objects.filter(v=>v.type==='waypoint'&&!hiddenObjects.has(v));
 if(o.useAllWaypoints??!o.routeIds?.length)return points;
 const byId=new Map(points.map(p=>[p.id,p]));
 return (o.routeIds||[]).map(id=>byId.get(id)).filter(Boolean)
}
function alertDefender(n){
 const {brain}=n,agent=n.o.components.agent;
 if(agent?.enabled&&agent.behavior==='Defensive'&&brain){
  brain.provoked=true;brain.last=[...hero];brain.watch=agent.memory;brain.search=1.8;brain.timer=0
 }
}
function stopRouting(b){
 b.job=null;b.path=[];b.timer=0;b.retry=0
}
function advancePatrol(b,arrived=false){
 b.patrol++;stopRouting(b);
 b.dwell=arrived?b.pointPause:0
}
function updateRoute(b,goal,prior,enemy){
 if(prior!==b.state)stopRouting(b);
 if(b.retry>0)return;
 if(!b.job&&b.timer<=0){
  b.job=planRoute([...enemy],[...goal])
 }
 if(!b.job||searchBudget<=0)return;
 const start=performance.now();
 let result;
 do{
  result=b.job.next()
 }while(!result.done&&performance.now()-start<Math.min(.5,searchBudget));
 searchBudget-=performance.now()-start;
 if(!result.done)return;
 b.job=null;b.path=result.value;
 if(!b.path.length){
  if(b.state==='Patrol')advancePatrol(b);
  b.retry=.75;b.timer=0;return
 }
 b.timer=b.state==='Patrol'||b.state==='Return'?Infinity:.45;
 if(b.state==='Investigate')b.search=1.8
}
function advanceAgent(dt,n){
 const {o,pos:enemy,hp,hit,brain:b}=n,a=o.components.agent;
 n.engaged=false;
 if(!hp||!a?.enabled)return;
 const combat=o.components.combat;
 if(combat?.enabled&&combat.stop&&animatorState(o).cast?.combat){stopRouting(b);return}
 if(b.behavior!==a.behavior){
  stopRouting(b);b.dwell=0;
  Object.assign(b,{behavior:a.behavior,state:'Idle',last:null,path:[],timer:0,watch:0,search:0,provoked:false})
 }
 if(a.behavior==='Stationary'){b.state='Stationary';return}
 if(!worldSettings('navigation')||!profile?.nav||!profile.collision||hit>.2)return;
 const player=spawn('player'),following=a.behavior==='Follow';
 if(following&&!player){b.state='Idle';stopRouting(b);return}
 const canDetect=player&&healthOf(player)>0&&(a.behavior==='Aggressive'||a.behavior==='Defensive'&&b.provoked);
 const d=distance(n),toward=atan2(hero[0]-enemy[0],hero[2]-enemy[2]),prior=b.state;
 const inRange=canDetect&&flatDistance(b.home,hero)<=a.leash&&d<=a.vision;
 const looking=inRange&&(d<1||Math.abs(delta(b.heading,toward))<=a.fov*PI/360);
 const hz=looking&&a.sight&&activation.sightRate(o);
 if(!hz)b.sightSample=null;
 else if(!b.sightSample||b.sightSample.hz!==hz||time-b.sightSample.time>=1/hz||time<b.sightSample.time){
  b.sightSample={time,hz,clear:sees(enemy,hero)}
 }
 const seen=looking&&(!a.sight||(hz?b.sightSample.clear:sees(enemy,hero)));
 const heard=inRange&&pace>.55&&d<a.vision*.42;
 b.watch-=dt;b.timer-=dt;b.search-=dt;b.retry=Math.max(0,(b.retry||0)-dt);
 let goal;
 if(following||seen||heard)b.dwell=0;
 if(following){
  b.state='Follow';
  if(d<=a.stop){stopRouting(b);return}
  goal=hero
 }else if(seen){
  b.state='Chase';b.last=[...hero];b.watch=a.memory;b.search=1.8;
  const item=combat?.enabled&&o.components.abilities?.enabled&&o.components.abilities.items?.find(v=>v.id===combat.ability&&v.trigger==='Manual');
  const start=item?Math.min(combat.start,item.range||Infinity):Infinity;
  if(item&&d<=start)n.engaged=true;
  if(d<=Math.min(a.stop,start)){
   if(!item||combat.face&&!animatorState(o).cast?.combat)b.heading=toward;
   stopRouting(b);return
  }
  goal=hero
 }else if(b.last&&b.watch>0){
  goal=b.last;b.state='Investigate';
  if(flatDistance(enemy,goal)<.4)b.watch=0
 }else if(heard){
  b.last=[...hero];b.watch=a.memory;b.search=1.8;goal=b.last;b.state='Investigate'
 }else if(b.last&&b.search>0){
  b.heading+=dt*2;b.state='Search';stopRouting(b);return
 }else{
  b.last=null;b.provoked=false;
  if(prior==='Chase'||prior==='Investigate'||prior==='Search'||prior==='Return'){
   if(flatDistance(enemy,b.home)>.4){goal=b.home;b.state='Return'}
  }
  if(!goal){
   const points=patrolPoints(o);
   if(!points.length){b.state='Idle';b.path=[];return}
   if(b.dwell>0){b.dwell-=dt;b.state='Waiting';return}
   const point=points[b.patrol%points.length];
   const override=o.patrolSpline
    ?o.pointPauses?.find(v=>v.spline===o.patrolSpline&&v.index===point.index)
    :o.pointPauses?.find(v=>v.waypoint===point.id);
   b.pointPause=o.patrolSpline&&!point.knot?0:(override?.seconds??a.pause??0);
   b.state='Patrol';goal=point.pos;
   if(flatDistance(enemy,goal)<(b.pointPause ? .09 : o.patrolSpline ? .22 : .4)){advancePatrol(b,true);return}
  }
 }
 updateRoute(b,goal,prior,enemy);
 const next=b.path[0];if(!next)return;
 const len=flatDistance(enemy,next);
 if(len<.055){
  b.path.shift();
  if(!b.path.length){
   if(b.state==='Patrol')advancePatrol(b,flatDistance(enemy,goal)<.4);
   else if(b.state==='Return'&&flatDistance(enemy,b.home)>.4)b.state='Idle';
   else if(flatDistance(enemy,goal)>.4)b.retry=.45
  }
  return
 }
 const step=Math.min(len,(b.state==='Patrol'?a.patrol:a.speed)*abilitySpeed(o)*dt);
 const dir=atan2(next[0]-enemy[0],next[2]-enemy[2]);
 b.heading+=delta(b.heading,dir)*Math.min(1,dt*10);
 const x=enemy[0]+sin(dir)*step,z=enemy[2]+cos(dir)*step,cfg=navGrid.cfg;
 if(clearAt(x,z,ground(x,z),cfg.radius,cfg.height,cfg.step)){
  enemy[0]=x;enemy[2]=z;enemy[1]=ground(x,z)
 }else{
  stopRouting(b);b.retry=.5
 }
}

