'use strict';
// Run only in an isolated editor test context. Never write to a linked user project.
async function testEditor(){
 const checks=[];
 function check(label,ok){checks.push((ok?'PASS ':'FAIL ')+label)}
 const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const start=copy(scene);
 check('Content thumbnails',document.querySelectorAll('#assets canvas').length>=16);
 check('Map schema',validate(scene).version===3);
 let bad=copy(scene);bad.objects.push(copy(bad.objects[0]));
 try{validate(bad);check('Duplicate ID rejected',false)}catch{check('Duplicate ID rejected',true)}
 selectObject('crate-4');const first=selected().pos[0];
 let input=document.querySelector('[data-axis="pos0"]');input.value=3.6;input.oninput();input.onchange();
 check('Inspector edit',selected().pos[0]===3.6);
 undoScene();check('Undo',selected().pos[0]===first);
 undoScene(true);check('Redo',selected().pos[0]===3.6);
 undoScene();duplicate();check('Duplicate',scene.objects.length===24&&selected().id!=='crate-4');
 removeObject();check('Delete',scene.objects.length===23);
 addObject('barrel',[0,0,0]);check('New collision',blocked(0,0,0));
 let barrel=selected();mutate(()=>barrel.pos=[-1.3,0,0]);check('Moved collision',!blocked(0,0,0)&&blocked(-1.3,0,0));
 mutate(()=>barrel.solid=false);check('Collision flag',!blocked(-1.3,0,0));
 mutate(()=>barrel.locked=true);removeObject();check('Lock',!!selected());
 mutate(()=>barrel.locked=false);
 const original=copy(scene);switchMode('play');hero[2]-=2;switchMode('sim');
 check('Eject at current pose',mode==='sim'&&spawn('player').pos[2]===2);
 addObject('rock',[2,0,-1]);switchMode('play');check('Possess',mode==='play'&&hero[2]===2);
 switchMode('edit');check('Stop restores edit snapshot',equal(scene,original)&&hero[2]===4);
 switchMode('sim');addObject('beam',[2,0,1]);switchMode('edit',true);
 check('Keep simulation',scene.objects.at(-1).type==='beam');
 undoScene();check('Undo keep',equal(scene,original));
 switchMode('play',false,[3,0,1]);check('Play from here',hero[0]===3&&hero[2]===1);
 switchMode('edit');check('Spawn preserved',hero[0]===0&&hero[2]===4);
 check('Autosaved layout',equal(JSON.parse(localStorage.getItem(mapKey)),scene));
 check('Round trip',equal(validate(JSON.parse(JSON.stringify(scene))),scene));
 let savedPrompt=window.prompt;
 try{
 const root=await navigator.storage.getDirectory();
 projectDir=await root.getDirectoryHandle('test-'+crypto.randomUUID(),{create:true});
 for(let n of ['Characters','Maps','Prefabs'])await projectDir.getDirectoryHandle(n,{create:true});
 await scanContent();selectObject(barrel.id);
 window.prompt=()=> 'Reusable barrel';await makePrefab();
 check('Prefab file',templates.has('Reusable barrel')&&!!(await (await projectDir.getDirectoryHandle('Prefabs')).getFileHandle('Reusable barrel.prefab.json')));
 placePrefab('Reusable barrel',[1,0,-1]);check('Prefab instance',selected().type==='barrel'&&!selected().solid);
 await saveScene();check('Scene file',mapFiles.has(scene.name));
 const before=copy(scene);removeObject();await loadSceneFile(mapFiles.get(scene.name));check('Scene reload',equal(before,scene));
 }catch(e){checks.push('CHECK file writing '+e.message)}
 finally{projectDir=null;window.prompt=savedPrompt}
 openScene(start);check('Restore original',equal(scene,start));
 return checks
}
