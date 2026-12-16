// Offline, pinned Work master. Use "node tools/import-four.mjs BALL_FORGE_Four_Balls_Art.zip".
// Same bounded CRC/ZIP checks as import-art-v392. HTML previews are never executed.
import assert from 'node:assert/strict';
import {crc32,inflateRawSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync,statSync,existsSync} from 'node:fs';
import {dirname,join,basename} from 'node:path';
import {SIGNATURE_CLASSES} from '../packages/content/signature-v3.js';
import {PNG} from 'pngjs';

const zip=process.argv[2],dest='public/assets/ball-v32',out='docs/evidence-v3.13.0/art';
const sha=buffer=>createHash('sha256').update(buffer).digest('hex');
const json=obj=>JSON.stringify(obj,null,2)+'\n';
const delivery='a8b0ce724c83e28d6177188e1dd430995ec552cb800c9b38f62cdc76abbaf304';
assert.ok(zip&&statSync(zip).size===12164505,'Expected original BALL_FORGE_Four_Balls_Art.zip');
const raw=readFileSync(zip);
assert.equal(sha(raw),delivery,'not the accepted Work delivery');

function readZip(b){
  const end=b.length-22,u16=p=>b.readUInt16LE(p),u32=p=>b.readUInt32LE(p);
  assert.equal(u32(end),0x06054b50);
  assert.deepEqual([u32(end+4),u16(end+8),u16(end+10),u16(end+20)],[0,102,102,0]);
  const dataEnd=u32(end+16),files=new Map(),seen=new Set();
  assert.equal(dataEnd+u32(end+12),end);
  let i=dataEnd,total=0,previous=0;
  while(i<end){
    assert.equal(u32(i),0x02014b50);
    const header=u32(i+42),size=u32(i+24),packed=u32(i+20),method=u16(i+10),len=u16(i+28);
    assert.equal(u16(i+40),0o100644);
    assert.equal(u16(i+8),0);
    assert.ok(header>=previous&&u32(header)===0x04034b50);
    assert.deepEqual(b.subarray(i+8,i+30),b.subarray(header+6,header+28));
    const bytes=b.subarray(i+46,i+46+len);
    assert.deepEqual(bytes,b.subarray(header+30,header+30+len));
    const name=bytes.toString('utf8');
    assert.match(name,/^(?:[\w-]+\/)*[\w-]+\.(?:png|jpg|csv|html|md|txt|json)$/);
    assert.ok(!seen.has(name.toLowerCase()),name);
    seen.add(name.toLowerCase());
    previous=header+30+len+u16(header+28)+packed;
    total+=size;
    assert.ok([0,8].includes(method)&&previous<=dataEnd&&size>0&&size<8*2**20&&total<64*2**20&&size<100*packed);
    const payload=b.subarray(previous-packed,previous);
    const content=method?inflateRawSync(payload,{maxOutputLength:size}):payload;
    assert.equal(content.length,size);
    assert.equal(crc32(content),u32(i+16),name);
    files.set(name,content);
    i+=46+len+u16(i+30)+u16(i+32);
  }
  assert.equal(i,end);
  assert.equal(files.size,102);
  return files;
}

const files=readZip(raw);
const checked=new Set();
for(const row of files.get('SHA256SUMS.txt').toString().trimEnd().split(/\r?\n/)){
  const [digest,name]=row.split('  ');
  assert.ok(!checked.has(name)&&name!=='SHA256SUMS.txt');
  assert.equal(sha(files.get(name)),digest,name);
  checked.add(name);
}
assert.equal(checked.size,101);
const read=name=>JSON.parse(files.get(name));
const original=read('manifest.json').assets.map(a=>({...a.source_metrics,classId:a.class_id,
  visualId:a.visual_id,kind:a.kind,stage:a.stage,pivot:a.pivot,bodyDiameter:a.bodyDiameter}));
const {base,roster}=read('visual-map-v313.json');
const runtime=read('runtime-manifest.json').assets;
assert.equal(base,dest+'/');
assert.deepEqual([original.length,runtime.length,roster.length],[32,56,4]);
const seen=new Set(),receipt=[];
for(const row of [...original,...runtime]){
  const {path,sha256,width,height}=row,bytes=files.get(path);
  assert(!seen.has(path)&&width===height&&width<=1024&&height>0);
  seen.add(path);
  assert.equal(sha(bytes),sha256,path);
  assert.equal(bytes.length,row.bytes);
  const image=PNG.sync.read(bytes);
  assert.deepEqual([image.width,image.height,image.depth,image.colorType],[width,height,8,6]);
  let transparent=0,solid=0,edge=0;
  for(let i=0;i<width*height;i++){
    const a=image.data[4*i+3];
    transparent+=+(a===0);solid+=+(a>=128);
    if(i<width||i>=width*(height-1)||i%width===0||i%width===width-1)edge=Math.max(edge,a);
  }
  assert.equal(transparent,row.transparent);
  assert(transparent&&solid&&edge<128,path);
  const {classId,visualId,pivot,bodyDiameter,kind,stage,role,sourcePath,sourceSHA256}=row;
  assert.equal(classId,'sig_'+visualId);
  if(sourcePath)assert.equal(sha(files.get(sourcePath)),sourceSHA256);
  if(kind==='body'){
    const map=roster.find(r=>r.classId===classId);
    // Match the measured physical centre, including the extra headroom on daldong.
    assert.deepEqual(map.pivots[stage],pivot);
    assert.equal(map.diameters[stage],bodyDiameter);
    assert.ok(bodyDiameter>0&&bodyDiameter<=1&&pivot.every(k=>k>=0&&k<=1));
    assert.equal(width,({card:512,core:256,icon:128})[role]??512);
  }
  receipt.push({path,sha256,width,height,bytes:bytes.length,classId,visualId,pivot,bodyDiameter,kind,stage,role,
    sourcePath,sourceSHA256,transparent,solid,edge});
}
const paths=new Set();
for(const r of roster){
  assert.equal(r.classId,'sig_'+r.visualId);
  assert.equal(SIGNATURE_CLASSES[r.classId].n[0],r.name);
  assert.equal(Object.keys(r.images).length,9);
  for(const p of [...Object.values(r.images),...Object.values(r.parts),...Object.values(r.effects)]){
    assert.ok(p.startsWith('classes/'+r.visualId+'/')&&runtime.some(a=>a.path===base+p&&a.classId===r.classId),p);
    paths.add(base+p);
  }
}
assert.equal(paths.size,56);
for(const p of paths)if(existsSync(p))assert.equal(sha(readFileSync(p)),sha(files.get(p)),p);
for(const p of paths){
  mkdirSync(dirname(p),{recursive:true});
  if(!existsSync(p))writeFileSync(p,files.get(p),{flag:'wx'});
}
mkdirSync(out,{recursive:true});
writeFileSync(join(out,'verified.json'),json({delivery,original:32,runtime:56,files:receipt}));
writeFileSync('public/visual-map-v313.js','// Generated by tools/import-four.mjs\nexport const four='+json(roster).trimEnd()+';\n');
console.log('ZIP CRC and SHA256',checked.size,'PNG RGBA verified',receipt.length,'mapped',paths.size);
