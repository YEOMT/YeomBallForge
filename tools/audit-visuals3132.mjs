// Enumerate the shipped files independently of browser preloading.
import {readFileSync,readdirSync,writeFileSync,existsSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {PNG} from 'pngjs';
import assert from 'node:assert/strict';
import {roster,visualArchive} from '../public/visual-map-v32.js';
const dir='docs/evidence-v3.13.2';
mkdirSync(dir,{recursive:true});
const files=new Map(),active=new Set(roster);
for(const row of [...roster,...visualArchive]){
  for(const group of ['images','effects','parts'])for(const [role,name] of Object.entries(row[group])){
    const path='assets/ball-v32/'+name;
    const use=[row.classId,group,role,active.has(row)?'live':'archive'].join('/');
    files.set(path,[...(files.get(path)??[]),use]);
  }
}
assert.equal(roster.length,36);
const table=['path,sha256,width,height,alpha,bytes,dist,usage'];
let checked=0,linked=0;
for(const name of readdirSync('public/assets',{recursive:true}).map(f=>f.replaceAll('\\','/')).sort()){
  if(!/\.(png|jpe?g|webp|svg|gif|avif)$/i.test(name))continue;
  const path='assets/'+name,data=readFileSync('public/'+path);
  const hash=createHash('sha256').update(data).digest('hex');
  let w='',h='',alpha='';
  if(name.endsWith('.png')){
    const image=PNG.sync.read(data);
    w=image.width;h=image.height;checked++;
    let visible=false,transparent=false;
    for(let i=3;i<image.data.length;i+=4){
      if(image.data[i])visible=true;
      if(image.data[i]<255)transparent=true;
      if(visible&&transparent)break;
    }
    assert.ok(visible,path);
    alpha=transparent?'yes':'opaque';
  }
  const shipped=existsSync('dist/'+path)&&readFileSync('dist/'+path).equals(data);
  if(files.has(path)){assert.ok(shipped,path);linked++}
  table.push([path,hash,w,h,alpha,data.length,+shipped,(files.get(path)||[]).join('|')].join(','));
  files.delete(path);
}
assert.deepEqual([...files.keys()],[]);
writeFileSync(dir+'/art.csv',table.join('\n')+'\n');
console.log({classes:roster.length,total:table.length-1,checked,linked});
