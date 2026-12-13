// Run from index.html?qa in a separate storage namespace.
function runChecks(){
 const results=[];
 const check=(name,ok)=>results.push([name,!!ok]);
 const tick=n=>{while(n--)simulate(1/120)};
 const press=(code,type='keydown')=>document.body.dispatchEvent(new KeyboardEvent(type,{code,bubbles:true}));
 const set=(k,v)=>{let input=controls[k][0];input.value=v;input.oninput();input.onchange()};

 check('Rig and clips',rig.clips.length===6&&rig.triangleCount===13444);
 for(const clip of rig.clips){
 const a=rig.solve([[clip,0,1]]),b=rig.solve([[clip,.29,1]]);
 check(clip.name+' animates',b.every(m=>m.every(Number.isFinite))&&a.some((m,j)=>m.some((n,k)=>Math.abs(n-b[j][k])>.0001)))
 }
 let invalid=false;
 try{parseRig(new ArrayBuffer(36))}catch{invalid=true}
 check('Reject invalid GLB',invalid);
 check('WebGL 2 context',gl.getError()===0&&land.count>10000);
 change(base);reset();
 press('F1');check('Inspector opens',editing);
 set('speed',9);check('Live setting',p.speed===9);
 $('#undo').click();check('Undo',p.speed===5);
 $('#redo').click();check('Redo',p.speed===9);
 $('#name').value='QA';$('#save').click();set('speed',4);$('#load').click();
 check('Named preset',p.speed===9);
 press('F1');press('KeyW');tick(60);press('KeyW','keyup');check('Movement',hero[2]<2);
 press('Space');tick(20);check('Jump',hero[1]>.1);
 tick(120);check('Landing',hero[1]===0);
 reset();press('KeyD');tick(180);press('KeyD','keyup');check('Slope',hero[1]>1);
 reset();hero[0]=-4;hero[2]=-4;press('KeyW');tick(150);press('KeyW','keyup');check('Longhall collision',hero[2]>-7.5&&hero[2]<-6);
 reset();press('KeyQ');tick(60);check('Lock',locked&&yaw<-.25);
 resetEnemy();check('Reset',hp===100&&!attack);
 hero[0]=enemy[0];hero[2]=1.5;press('KeyJ');press('KeyK');tick(21);check('Light and no buffering',hp===78&&attack.kind==='light');
 $('#presets').value='!';$('#load').click();$('#test').click();tick(45);
 check('Heavy and exaggerated hitstop',hp===52&&freeze>.15&&kick>.2);
 tick(150);check('Knockback',distance()>2.5);
 set('heavy',120);$('#test').click();tick(160);check('Death',hp===0&&dead===1);
 resetEnemy();check('Revive',hp===100&&dead===0);
 reset();change(base);
 vertices=[];
 const fake={axes:[.8,0,.8,0],buttons:Array.from({length:16},()=>({pressed:false}))};
 Object.defineProperty(navigator,'getGamepads',{value:()=>[fake],configurable:true});
 function button(i){fake.buttons[i].pressed=true;controller();fake.buttons[i].pressed=false;controller()}
 controller();check('LS and RS axes',axes[0]>.6&&axes[2]>.6);
 fake.axes.fill(0);
 button(0);check('A jump',vy===p.jump);
 for(const [i,kind] of [[2,'light'],[7,'heavy']]){reset();button(i);check('Controller '+kind,attack?.kind===kind)}
 button(11);check('R3 lock',locked);button(9);check('Menu',editing);button(9);
 delete navigator.getGamepads;controller();reset();
 $('#presets').value='@QA';$('#load').click();
 pause(true);return results
}
if(location.search==='?qa'){
 const results=runChecks();
 const out=document.createElement('pre');out.style='position:absolute;left:10px;top:90px;background:#001a24df;padding:10px;max-height:75vh;overflow:auto';out.id='checks';
 out.textContent=results.map(([name,ok])=>(ok?'PASS ':'FAIL ')+name).join('\n');document.body.append(out)
}
