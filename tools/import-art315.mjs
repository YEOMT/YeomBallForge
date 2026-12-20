// Run from repo root with the extracted R2 directory and Asset_Map.csv as arguments.
// Verify even the 70 master-only files before writing any of the 115 web assets.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {createHash} from 'node:crypto';
const [art,csv]=process.argv.slice(2);
const m=JSON.parse(readFileSync(join(art,'manifest.json'),'utf8'));
const sha=b=>createHash('sha256').update(b).digest('hex');
const zipTable=readFileSync(csv,'utf8');
const rows=zipTable.trim().split(/\r?\n/).slice(1).map(line=>line.split(','));
const table=new Map(rows.map(([path,dest,size,hash])=>[path,{dest,size:+size,hash}]));
assert.match(m.version,/^R2 /);
assert.equal(rows.length,185);
assert.equal(table.size,185);
const accents={potential:'#ffe983',meteor:'#ff8c1a',daesong:'#39cd91',slot:'#da254b',golden:'#f6bd41'};
const roster=Object.keys(accents).map(visualId=>({
  classId:'sig_'+visualId,visualId,name:m.assets.find(a=>a.key===visualId+'_base').ball,accent:accents[visualId],
  images:{},parts:{},effects:{},pivots:{},diameters:{},anchors:{}
}));
const pending=new Map(),checks=[];
for(const asset of m.assets){
  const {key,kind}=asset;
  const id=key.split('_')[0],r=roster.find(r=>r.visualId===id);
  assert.ok(r);
  for(const row of asset.measurements){
    const {path,gamePath:g,pivot,usage,sha256}=row;
    assert.match(path,/^(runtime|originals)\/[a-z]+\/(body|effects|parts)\/[\w]+\.png$/);
    const data=readFileSync(join(art,path)),{dest,size,hash}=table.get(path);
    assert.equal(sha(data),hash,path);
    assert.equal(sha256,hash);
    assert.equal(data.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
    assert.deepEqual([data.readUInt32BE(16),data.readUInt32BE(20),data[24],data[25]],[size,size,8,6]);
    table.delete(path);
    if(!g){assert.equal(dest,'SOURCE_ONLY');continue}
    assert.equal(dest,'public/assets/ball-v32/'+g);
    assert.ok(g.startsWith('classes/'+id+'/')&&!g.includes('..')&&!g.includes('\\'));
    assert.ok(!pending.has(dest));
    pending.set(dest,data);
    checks.push([g,size,hash].join(','));
    const tag=key.slice(id.length+1);
    if(kind==='body'){
      r.images[(tag==='base'?'':tag+'_')+usage]=g;
      if(usage==='core'){
        r.pivots[tag]=pivot;
        r.diameters[tag]=asset.bodyDiameter/512;
      }
    }else if(kind==='parts'){
      r.parts[key]=g;
      const [left,top,right,bottom]=row.opaqueBounds128;
      r.anchors[key]={pivot,bounds:[left,top,right,bottom].map(n=>n/size)};
    }else r.effects[({domain_symbol_A:'domain_symbol',domain_symbol_B:'domain_symbol_b'})[tag]??tag]=g;
  }
}
assert.equal(table.size,0);
assert.equal(pending.size,115);
for(const [file,data]of pending){
  mkdirSync(dirname(file),{recursive:true});
  writeFileSync(file,data);
}
writeFileSync('public/visual-map-v315-R2.js','// Approved R2 manifest. Regenerate via tools/import-art315.mjs.\nexport const five315 = [\n'+roster.map(row=>'  {\n'+Object.entries(row).map(([k,v])=>'    '+k+': '+JSON.stringify(v)).join(',\n')+'\n  }').join(',\n')+'\n];\n');
mkdirSync('spec/data',{recursive:true});
writeFileSync('spec/data/art-v315.csv','path,px,sha256\n'+checks.join('\n')+'\n');
console.log('185 R2 files verified, 115 web destinations. Catalog digest:',sha(checks.join('\n')));
