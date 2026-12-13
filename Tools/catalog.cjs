// Run from the root after editing the packaged defaults. Browser drafts take priority.
const fs = require('node:fs');
const read = path => JSON.parse(fs.readFileSync(path, 'utf8'));
const map = read('Content/Maps/Frostvale.scene.json');
const items = {};
for (const file of fs.readdirSync('Content/Prefabs')) {
 if (file.endsWith('.prefab.json') || !file.endsWith('.json')) continue;
 const {type,name,folder,size}=read('Content/Prefabs/'+file);
 if (!Array.isArray(size)||size.length!==3) throw Error(file);
 items[type]=[name,folder,size];
}
if (!map.objects.every(o=>Object.hasOwn(items,o.type))) throw Error('Missing prefab definition');
fs.writeFileSync('Content/catalog.js','const catalog='+JSON.stringify(items,null,2)+';\nconst frostvale='+JSON.stringify(map)+';\n');
