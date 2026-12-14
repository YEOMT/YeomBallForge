// Offline only: node tools/import-art-v392.mjs <Art.zip> [integration-package-folder]
// Never extract arbitrary members or execute HTML/SVG. This reader accepts only
// this delivery's limited, single-disk ZIP layout (no links, descriptors or ZIP64).
import assert from 'node:assert/strict';
import {crc32,inflateRawSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {existsSync,readFileSync,writeFileSync,mkdirSync,readdirSync,statSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {PNG} from 'pngjs';

const [zip,folder='artifacts/v392/Codex_Integration_Package']=process.argv.slice(2);
const dest='public/assets/ball-v32',out='docs/evidence-v3.9.2/art';
const sha=buffer=>createHash('sha256').update(buffer).digest('hex');
const json=obj=>JSON.stringify(obj,null,2)+'\n';
const delivery='ef5a46fabfcf36bb0f5dac95deeecb20c423e9a414ca4c5494c3134e3b10b295';
assert.ok(zip&&statSync(zip).size<16*1024*1024,'Expected original BALL_FORGE_v3.9.2_Art.zip');
const raw=readFileSync(zip);
assert.equal(sha(raw),delivery,'not the accepted Work delivery');

function readZip(b){
  const end=b.length-22,u16=p=>b.readUInt16LE(p),u32=p=>b.readUInt32LE(p);
  assert.equal(u32(end),0x06054b50);
  assert.deepEqual([u32(end+4),u16(end+8),u16(end+10),u16(end+20)],[0,46,46,0]);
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
    assert.match(name,/^ball-forge-v392\/(?:[\w-]+\/)*[\w-]+\.(?:png|svg|html|md|txt|json)$/);
    assert.ok(!seen.has(name.toLowerCase()),name);
    seen.add(name.toLowerCase());
    previous=header+30+len+u16(header+28)+packed;
    total+=size;
    assert.ok([0,8].includes(method)&&previous<=dataEnd&&size>0&&size<8*2**20&&total<32*2**20&&size<100*packed);
    const payload=b.subarray(previous-packed,previous);
    const content=method?inflateRawSync(payload,{maxOutputLength:size}):payload;
    assert.equal(content.length,size);
    assert.equal(crc32(content),u32(i+16),name);
    files.set(name.slice(name.indexOf('/')+1),content);
    i+=46+len+u16(i+30)+u16(i+32);
  }
  assert.equal(i,end);
  assert.equal(files.size,46);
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
assert.equal(checked.size,45);
const manifest=JSON.parse(files.get('manifest.json'));
assert.equal(manifest.documentVersion,'3.9.2');
assert.equal(manifest.sourceCommit,'711f93a943fe27c6f9d3dbd7ea20cc29da94fcbd');
assert.equal(manifest.originals.length,14);
assert.equal(manifest.assets.length,32);
assert.equal(new Set(manifest.originals.map(r=>r.originalId)).size,14);
const plan=readFileSync(join(folder,'BALL_FORGE_v3.9.2_Asset_Plan.csv'));
assert.equal(sha(plan),manifest.assetPlanSha256);
assert.equal(sha(readFileSync(join(folder,'BALL_FORGE_v3.9.2_Work_Image_Production_Spec.md'))),manifest.specificationSha256);
const rows=plan.toString().trim().split(/\r?\n/).slice(1);
assert.equal(rows.length,32);
for(const row of rows){
  const spec=row.split(',');
  const e=manifest.assets.find(f=>f.path===spec[8]);
  assert.ok(e,spec[8]);
  assert.deepEqual([e.originalId,e.classId,e.visualId,e.displayName,e.rarity,e.stage,e.kind,e.partKey??'',
    e.path,e.width,e.height,e.deriveFrom??'',...e.pivot,e.pivotOpaqueRequired].map(String),spec.slice(0,-1));
}
const oldSource=readFileSync(join(dest,'manifest.json'));
assert.equal(sha(oldSource),'c4f31c289c4c98584da20768fd3c1172f1acc0c46aeb49ed3c7ee824193fc111');
const old=JSON.parse(oldSource);
assert.equal(old.files.length,304);
const bomb=old.files.filter(f=>f.path.startsWith('classes/bomb/'));
assert.equal(bomb.length,10);
for(const f of manifest.referenceArt)assert.equal(sha(readFileSync(f.path)),f.sha256,f.path);
const verifyOld=()=>{for(const f of old.files)assert.equal(sha(readFileSync(join(dest,f.path))),f.sha256,f.path);};
verifyOld();

const geo=manifest.geometry,svg=files.get('masters/golden_ratio.svg');
assert.equal(sha(svg),geo.svgSha256);
assert.doesNotMatch(svg.toString(),/<(?:!|script|foreignObject|image)|@import|href\s*=\s*["'](?!#)|url\((?!#)/i);
const [,width,height]=svg.toString().match(/<rect [^>]*?width="([\d.]+)" height="([\d.]+)"/);
const ratio=Number(width)/Number(height);
assert.deepEqual([Number(width),Number(height)],[geo.masterRectPx.width,geo.masterRectPx.height]);
assert.ok(Math.abs(ratio-(1+Math.sqrt(5))/2)<2e-15);
assert.equal(geo.arcCount,7);

function median(v){
  v.sort((a,b)=>a-b);
  return (v[Math.floor((v.length-1)/2)]+v[Math.floor(v.length/2)])/2;
}
function measure(e){
  const b=files.get(e.path),n=e.width;
  assert.equal(sha(b),e.sha256,e.path);
  assert.equal(b.length,e.bytes);
  assert.equal(sha(files.get(e.sourceMaster)),e.sourceMasterSha256);
  assert.equal(e.originalSha256,e.sourceMasterSha256);
  assert.deepEqual([b.readUInt32BE(16),b.readUInt32BE(20),e.height],[n,n,n]);
  assert.equal(b.subarray(24,29).toString('hex'),'0806000000');
  assert.deepEqual([e.alphaMode,e.colorSpace],['straight','sRGB']);
  let srgb=false;
  for(let i=8;i<b.length;){
    const length=b.readUInt32BE(i);
    if(b.toString('ascii',i+4,i+8)==='sRGB')srgb=true;
    assert.equal(crc32(b.subarray(i+4,i+8+length)),b.readUInt32BE(i+8+length));
    i+=length+12;
  }
  assert.ok(srgb);
  const {data}=PNG.sync.read(b,{checkCRC:true});
  const alpha=(x,y)=>data[4*(y*n+x)+3];
  const pixels={transparent:0,partial:0,opaque:0};
  let left=n,top=n,right=0,bottom=0,l=n,t=n,r=0,bot=0;
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const i=4*(y*n+x),a=data[i+3];
    if(!a){
      assert.equal(data[i]|data[i+1]|data[i+2],0);
      pixels.transparent++;
      continue;
    }
    if(a===255)pixels.opaque++;else pixels.partial++;
    left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x);bottom=Math.max(bottom,y);
    if(a>=128){l=Math.min(l,x);t=Math.min(t,y);r=Math.max(r,x);bot=Math.max(bot,y);}
  }
  assert.deepEqual(e.alphaPixels,pixels);
  const insets=[left,top,n-right-1,n-bottom-1];
  assert.deepEqual(e.alphaBounds,[l,t,r-l+1,bot-t+1]);
  assert.deepEqual(e.alphaBoundsNonzero,[left,top,right-left+1,bottom-top+1]);
  assert.deepEqual(e.safeInsets,insets);
  assert.equal(Math.min(...insets),e.minMargin);
  assert.ok(e.minMargin>0);
  assert.deepEqual(e.pivot,[.5,.5]);
  const c=n/2;
  assert.deepEqual(e.pivotPixels,[c,c]);
  assert.equal(e.pivotOpaqueRequired,e.originalId!=='G06');
  assert.equal(alpha(c,c),e.pivotAlpha);
  assert.equal(e.pivotAlpha,e.pivotOpaqueRequired?255:0);
  const result={path:e.path,sha256:e.sha256,pivotAlpha:e.pivotAlpha,insets,pixels};
  if(e.pivotType==='sphere'){
    const axes=[false,true].map(vertical=>{
      const centers=[],diameters=[];
      for(let y=Math.ceil(.19*n);y<Math.floor(.81*n);y++){
        const val=x=>vertical?alpha(y,x):alpha(x,y);
        let x=0,j=n-1;
        while(x<n&&val(x)<128)x++;
        while(j>=0&&val(j)<128)j--;
        assert.ok(x<=j);
        centers.push((x+j+1)/2);
        diameters.push(Math.hypot(j+1-x,2*(y+.5-c)));
      }
      return [median(centers),median(diameters)];
    });
    result.center=axes.map(v=>v[0]);
    result.diameter=(axes[0][1]+axes[1][1])/2;
    assert.ok(result.center.every((x,k)=>Math.abs(x-c)<=1&&Math.abs(x-e.bodyCenterPx[k])<=.5),e.path);
    assert.ok(Math.abs(result.diameter-e.bodyDiameterPx)<1.5&&Math.abs(result.diameter-n*.84375)<2,e.path);
    assert.ok(e.minMargin>=n/16);
  }
  if(e.pivotType==='torso'){
    let lo=c,hi=c;
    while(alpha(c,lo-1)>=128)lo--;
    while(alpha(c,hi)>=128)hi++;
    assert.deepEqual([[c,lo],[c,hi]],e.bodyBaselinePx);
    assert.equal(hi-lo,n*38/256);
    assert.equal((lo+hi)/2,c);
    assert.equal(e.forwardAxis,'+X');
    result.torso=hi-lo;
    result.wingspan=r-l+1;
  }
  return result;
}
const masterChecks=manifest.originals.map(measure);
const measured=manifest.assets.map(measure);
const steel=measured.filter(row=>row.path.includes('_steelball'));
assert.equal(steel.length,2);
assert.deepEqual(steel[0].center,steel[1].center);
assert.ok(Math.abs(steel[0].diameter-steel[1].diameter)<1);
const allNames=[...old.files,...manifest.assets].map(e=>e.path.toLowerCase());
assert.equal(new Set(allNames).size,336);
assert.equal(new Set([...manifest.assets,...manifest.originals.filter(o=>o.kind==='partMaster')].map(e=>e.sha256)).size,37);

// Only verified operating files cross into public. The pre-3.9.2 manifest
// stays intact for archived frames; its hash is checked above and after copy.
const accents={pure_basic:'#66bcff',golden_spin:'#ffca45',vampire:'#ff5068'};
const roster=Object.entries(accents).map(([visualId,accent])=>{
  const entries=manifest.assets.filter(e=>e.visualId===visualId),images={},parts={},anchors={},diameters={};
  const {classId,displayName:name}=entries[0];
  assert.equal(classId,'sig_'+visualId);
  for(const e of entries){
    if(e.kind==='part'){
      parts[e.partKey]=e.path;
      anchors[e.partKey]={pivot:e.pivot,pivotOpaqueRequired:e.pivotOpaqueRequired,
        bodyDiameterNormalized:e.bodyDiameterNormalized??null,scale:e.bodyDiameterNormalized?1/e.bodyDiameterNormalized:1};
    }else{
      images[(e.stage==='base'?'':e.stage+'_')+e.kind]=e.path;
      if(e.kind==='card')diameters[e.stage]=e.bodyDiameterNormalized;
    }
  }
  assert.equal(Object.keys(images).length,9);
  return {classId,visualId,name,accent,images,effects:{},parts,anchors,diameters};
});
const index={sourceManifestSha256:sha(files.get('manifest.json')),roster,
  files:manifest.assets.map(({path,width,height,bytes,sha256,pivot,pivotOpaqueRequired})=>
    ({path,width,height,bytes,sha256,pivot,pivotOpaqueRequired,sourceSha256:sha256}))};
const unused=new Set(allNames);
for(const name of readdirSync(join(dest,'classes'),{recursive:true})){
  if(!name.endsWith('.png'))continue;
  const path='classes/'+name.replaceAll('\\','/');
  assert.ok(unused.delete(path.toLowerCase()),path);
}
for(const e of index.files){
  const target=join(dest,e.path);
  if(existsSync(target))assert.equal(sha(readFileSync(target)),e.sha256,target);
}
function save(path,bytes){
  mkdirSync(dirname(path),{recursive:true});
  writeFileSync(path,bytes);
}
for(const e of index.files){
  const target=join(dest,e.path);
  if(!existsSync(target))save(target,files.get(e.path));
  assert.equal(sha(readFileSync(target)),e.sha256);
}
verifyOld();
save(join(dest,'manifest-v392.json'),json(index));
save(join(out,'stages.png'),files.get('review/roster_3x3.png'));
save(join(out,'parts.png'),files.get('review/parts_check.png'));
save(join(out,'scale.png'),files.get('review/scale_check.png'));
save(join(out,'manifest.json'),files.get('manifest.json'));
const proof={stage:'G0',status:'PASS',archiveSha256:sha(raw),crcEntries:files.size,shaEntries:checked.size,
  manifestSha256:index.sourceManifestSha256,legacyManifestSha256:sha(oldSource),legacyUnchanged:old.files.length,
  archivedBomb:bomb.length,operational:measured.length,totalImages:allNames.length,originals:masterChecks.length,
  svgAspectRatio:ratio,parts:5,body:27};
save(join(out,'verified.json'),json({...proof,measured,masterChecks}));
console.log(JSON.stringify(proof));
