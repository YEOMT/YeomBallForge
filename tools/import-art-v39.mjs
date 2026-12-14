// Offline import of the approved v3.9-art-2 delivery. Never execute archive code.
// Usage: node tools/import-art-v39.mjs <extracted ball-forge-v39 directory>
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync,existsSync,readdirSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {PNG} from 'pngjs';

const src=process.argv[2]??'artifacts/v390/art/ball-forge-v39';
const dest='public/assets/ball-v32',report='docs/evidence-v3.9.0/art';
const sha=data=>createHash('sha256').update(data).digest('hex');
const checks=readFileSync(join(src,'SHA256SUMS.txt'));
assert.equal(sha(checks),'2f8ab104adfe53d0fa29d20c353151f6867045405a7cddcd5aa49e2a80d707ae');
const hashes=new Map();
for(const line of checks.toString().trimEnd().split(/\r?\n/)){
  const [hash,path]=line.split('  ');
  assert.match(path,/^(?:[\w-]+\/)*[\w.-]+\.(?:png|md|html|json|jpg|csv)$/);
  assert.ok(!hashes.has(path));
  assert.equal(sha(readFileSync(join(src,path))),hash,path);
  hashes.set(path,hash);
}
assert.equal(hashes.size,83);
const disk=readdirSync(src,{recursive:true,withFileTypes:true});
assert.ok(disk.every(d=>d.isDirectory()||d.isFile()));
assert.equal(disk.filter(d=>d.isFile()).length,84);
const art=JSON.parse(readFileSync(join(src,'manifest.json')));
assert.equal(art.documentVersion,'v3.9-art-2');
assert.equal(art.originals.length,28);
assert.equal(art.assets.length,70);
const catalog={
  brawler:['#ff6939','fist'],taichi:['#72deff','guard'],rail:['#12e8ca','shoe'],
  bomb:['#ff9739','charge'],one_punch:['#f5c248','fist'],balloon:['#ff83b3'],
  warlord:['#c18bff','grip_open','grip_closed']
};
const manifest=JSON.parse(readFileSync(join(dest,'manifest.json')));
assert.equal(manifest.sourceManifestSha256,'ad46784be34898351c56668cef023c4e548a294a06c7747cc16b8af167b29556');
const roster=manifest.roster.slice(0,17),files=manifest.files.slice(0,234);
assert.equal(roster.length,17);
assert.equal(files.length,234);
const paths=new Set(files.map(f=>f.path)),digests=new Set(files.map(f=>f.sha256));
const staged=new Map(),measurements=[];
function audit(entry,path,side){
  const {file,kind,sourceOriginalId,assetId,pivot}=entry;
  assert.equal(file,path);
  assert.ok(!paths.has(path)&&!digests.has(entry.sha256),path);
  paths.add(path);digests.add(entry.sha256);
  const original=art.originals.find(o=>o.id===sourceOriginalId);
  assert.ok(original.outputs.includes(assetId));
  assert.equal(entry.sourceMasterSha256,original.masterSha256);
  if(kind==='card')assert.equal(entry.sha256,original.masterSha256);
  if(kind==='core'||kind==='icon')assert.equal(hashes.get(entry.deriveFrom),original.masterSha256);
  const png=readFileSync(join(src,path));
  assert.equal(sha(png),entry.sha256,path);
  assert.equal(entry.sha256,hashes.get(path));
  assert.equal(png.length,entry.bytes);
  assert.deepEqual([entry.width,entry.height,png.readUInt32BE(16),png.readUInt32BE(20)],[side,side,side,side]);
  assert.equal(png.subarray(24,29).toString('hex'),'0806000000');
  const {data}=PNG.sync.read(png,{checkCRC:true});
  const alphaPixels={transparent:0,partial:0,opaque:0};
  let l=side,t=side,r=0,b=0,margin=side;
  for(let i=0;i<side*side;i++){
    const a=data[i*4+3];
    if(!a){
      assert.equal(data[i*4]|data[i*4+1]|data[i*4+2],0);
      alphaPixels.transparent++;
      continue;
    }
    if(a===255)alphaPixels.opaque++;
    else alphaPixels.partial++;
    const x=i%side,y=Math.floor(i/side);
    margin=Math.min(margin,x,y,side-x-1,side-y-1);
    if(a<128)continue;
    l=Math.min(l,x);t=Math.min(t,y);r=Math.max(r,x);b=Math.max(b,y);
  }
  assert.deepEqual(alphaPixels,entry.alphaPixels);
  assert.ok(Object.values(alphaPixels).every(n=>n>0));
  const bounds=[l,t,r-l+1,b-t+1];
  assert.deepEqual(bounds,entry.alphaBounds,path);
  assert.ok(margin>0);
  assert.deepEqual(pivot.map(x=>x*side),entry.pivotPixels);
  const a=(x,y)=>data[4*(side*y+x)+3];
  for(const k of ['pivot','contactPoint','attachmentPoint','fuseTip','palmPoint']){
    if(entry[k]==null)continue;
    const [x,y]=entry[k].map(v=>Math.floor(v*side));
    assert.ok(a(x,y)>=128,path+' '+k);
  }
  let offset=null;
  if(kind!=='part'){
    assert.deepEqual(pivot,[.5,.5]);
    assert.ok(entry.bodyDiameterNormalized>.82&&entry.bodyDiameterNormalized<.86);
    // Median centre of horizontal and vertical sections ignores knots and caps.
    offset=[true,false].map(row=>{
      const centres=[];
      for(let y=0;y<side;y++){
        const alpha=x=>row?a(x,y):a(y,x);
        let first=0,last=side-1;
        while(first<side&&alpha(first)<128)first++;
        if(first===side)continue;
        while(last>first&&alpha(last)<128)last--;
        centres.push((first+last+1-side)/2);
      }
      centres.sort((a,b)=>a-b);
      return (centres[(centres.length-1)>>1]+centres[centres.length>>1])/2;
    });
    assert.ok(offset.every(v=>Math.abs(v)<=1),path+' centre '+offset);
  }
  measurements.push({path,sha256:entry.sha256,bytes:png.length,side,bounds,margin,alphaPixels,offset,
    pivot,contactPoint:entry.contactPoint,bodyDiameterNormalized:entry.bodyDiameterNormalized});
  if(existsSync(join(dest,path)))assert.equal(sha(readFileSync(join(dest,path))),entry.sha256,'refusing overwrite '+path);
  files.push({path,width:side,height:side,bytes:png.length,sha256:entry.sha256,sourceSha256:entry.sha256});
  staged.set(path,png);
  return path;
}

for(const [visualId,[accent,...keys]] of Object.entries(catalog)){
  const classId='sig_'+visualId,images={},parts={},anchors={},diameters={};
  assert.ok(!roster.some(v=>v.classId===classId||v.visualId===visualId));
  const rows=art.assets.filter(a=>a.visualId===visualId);
  assert.equal(rows.length,9+keys.length);
  assert.ok(rows.every(a=>a.classId===classId));
  const folder='classes/'+visualId+'/',prefix='ball_'+visualId+'_';
  for(const stage of ['base','awaken','transcend']){
    for(const [kind,n] of Object.entries({core:256,card:512,icon:128})){
      const row=rows.find(a=>a.stage===stage&&a.kind===kind);
      const key=(stage==='base'?'':stage+'_')+kind;
      images[key]=audit(row,folder+prefix+key+'.png',n);
      if(kind==='core')diameters[stage]=row.bodyDiameterNormalized;
    }
  }
  for(const key of keys){
    const row=rows.find(a=>a.kind==='part'&&a.assetId===visualId+'_'+key);
    parts[key]=audit(row,folder+'parts/'+prefix+'part_'+key+'.png',256);
    const {pivot,contactPoint,palmPoint,attachmentPoint,fuseTip,bodyDiameterNormalized}=row;
    const scale=row.nominalDiameter.value*row.width/Math.max(...row.alphaBounds.slice(2));
    anchors[key]={pivot,contactPoint,palmPoint,attachmentPoint,fuseTip,bodyDiameterNormalized,scale};
  }
  if(visualId==='warlord'){
    assert.deepEqual(anchors.grip_open.pivot,anchors.grip_closed.pivot);
    anchors.grip_closed.scale=anchors.grip_open.scale;
  }
  roster.push({classId,visualId,name:rows[0].displayName.replace('(가칭)',''),accent,images,effects:{},parts,anchors,diameters});
}
assert.equal(staged.size,70);
// Logic levels stay 0..19. Prestige 1 or 2 reuses the same transcend body.
const displayLevels=Array.from({length:20},(_,i)=>i+1);
const expansion={collection:art.documentVersion,sourceManifestSha256:hashes.get('manifest.json')};
const summary={...expansion,zipSha256:'cbf6737a83335a7cf97b12b3d8167be681be4becea04b0f8f9b0b3bcabd5c0b4',
  checksums:hashes.size,images:staged.size,bytes:measurements.reduce((n,f)=>n+f.bytes,0),classes:roster.length};
for(const [path,png] of staged){
  mkdirSync(join(dest,dirname(path)),{recursive:true});
  writeFileSync(join(dest,path),png);
}
writeFileSync(join(dest,'manifest.json'),JSON.stringify({...manifest,displayLevels,roster,files,expansion},null,2)+'\n');
writeFileSync('public/visual-map-v32.js','// Generated by tools/import-art-v32.mjs followed by tools/import-art-v39.mjs.\n'+
  'export const displayLevels='+JSON.stringify(displayLevels)+';\nexport const roster=[\n'+
  roster.map(c=>'  '+JSON.stringify(c)).join(',\n')+'\n];\n');
mkdirSync(report,{recursive:true});
writeFileSync(join(report,'verified.json'),JSON.stringify({...summary,measurements},null,2)+'\n');
console.log(summary);
