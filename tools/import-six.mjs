// Offline, pinned Work master. Use "node tools/import-six.mjs BALL_FORGE_Six_Art.zip".
// Same bounded CRC/ZIP checks as import-art-v392. HTML previews are never executed.
import assert from 'node:assert/strict';
import {crc32,inflateRawSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync,statSync} from 'node:fs';
import {dirname,join,basename} from 'node:path';
import {SIGNATURE_CLASSES} from '../packages/content/signature-v3.js';
import {PNG} from 'pngjs';

const zip=process.argv[2],dest='public/assets/ball-v32',out='docs/evidence-v3.11.0/art';
const sha=buffer=>createHash('sha256').update(buffer).digest('hex');
const json=obj=>JSON.stringify(obj,null,2)+'\n';
const delivery='d833e9aa917e56ae26bd63b8a133a94ddbfdc37b2a2e9c088d8017b6fb029e93';
assert.ok(zip&&statSync(zip).size===50101240,'Expected original BALL_FORGE_Six_Art.zip');
const raw=readFileSync(zip);
assert.equal(sha(raw),delivery,'not the accepted Work delivery');

function readZip(b){
  const end=b.length-22,u16=p=>b.readUInt16LE(p),u32=p=>b.readUInt32LE(p);
  assert.equal(u32(end),0x06054b50);
  assert.deepEqual([u32(end+4),u16(end+8),u16(end+10),u16(end+20)],[0,105,105,0]);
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
    assert.match(name,/^ball-forge-six\/(?:[\w-]+\/)*[\w-]+\.(?:png|csv|html|md|txt|json)$/);
    assert.ok(!seen.has(name.toLowerCase()),name);
    seen.add(name.toLowerCase());
    previous=header+30+len+u16(header+28)+packed;
    total+=size;
    assert.ok([0,8].includes(method)&&previous<=dataEnd&&size>0&&size<8*2**20&&total<64*2**20&&size<100*packed);
    const payload=b.subarray(previous-packed,previous);
    const content=method?inflateRawSync(payload,{maxOutputLength:size}):payload;
    assert.equal(content.length,size);
    assert.equal(crc32(content),u32(i+16),name);
    files.set(name.slice(name.indexOf('/')+1),content);
    i+=46+len+u16(i+30)+u16(i+32);
  }
  assert.equal(i,end);
  assert.equal(files.size,105);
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
assert.equal(checked.size,104);

// Separable low-pass resampling in premultiplied alpha. Keeping the master
// composition intact avoids clipping hooks, fuses and crowns. The battle
// renderer normalizes each sprite to its measured pivot and body diameter.
function resample(image,w){
  const {width:n,data}=image;
  if(n===w)return image;
  const scale=n/w,sinc=x=>x?Math.sin(Math.PI*x)/(Math.PI*x):1;
  const taps=Array.from({length:w},(_,i)=>{
    const mid=(i+.5)*scale-.5,weights=[];
    let sum=0;
    for(let j=Math.max(0,Math.ceil(mid-3*scale));j<=Math.min(n-1,mid+3*scale);j++){
      const x=(j-mid)/scale,v=sinc(x)*sinc(x/3);
      sum+=v;weights.push([j,v]);
    }
    return weights.map(([j,v])=>[j,v/sum]);
  });
  const mid=new Float32Array(w*n*4),result=new PNG({width:w,height:w});
  for(let y=0;y<n;y++)for(let x=0;x<w;x++){
    const dst=(y*w+x)*4;
    for(const [j,k] of taps[x]){
      const src=(y*n+j)*4,a=k*data[src+3];
      mid[dst+3]+=a;
      for(let q=0;q<3;q++)mid[dst+q]+=a*data[src+q];
    }
  }
  const byte=x=>Math.min(255,Math.max(0,Math.round(x)));
  for(let y=0;y<w;y++)for(let x=0;x<w;x++){
    let a=0,r=0,g=0,b=0;
    for(const [j,k] of taps[y]){
      const src=(j*w+x)*4;
      r+=mid[src]*k;g+=mid[src+1]*k;b+=mid[src+2]*k;a+=mid[src+3]*k;
    }
    const dst=(y*w+x)*4;
    result.data[dst+3]=byte(a);
    if(byte(a)){
      result.data[dst]=byte(r/a);result.data[dst+1]=byte(g/a);result.data[dst+2]=byte(b/a);
    }
  }
  return result;
}
function decode(buf,w){
  const p=PNG.sync.read(buf);
  assert.deepEqual([p.colorType,p.depth,p.width,p.height],[6,8,w,w]);
  let margin=w;
  for(let y=0;y<w;y++)for(let x=0;x<w;x++)if(p.data[(y*w+x)*4+3])margin=Math.min(margin,y,x,w-x-1,w-y-1);
  assert.ok(margin>=1&&margin<w,'expected clear boundaries around visible pixels');
  return {p,margin};
}
const manifest=JSON.parse(files.get('manifest.json')),effects=JSON.parse(files.get('effect-map.json'));
assert.deepEqual(manifest.counts,{body:18,object:31,domain_symbol:14,aura:14,ultimate_overlay:14});
const art=[],colors={bomb_reborn:'#ff783c',current:'#4aeaff',dice:'#dc9dff',mason:'#27ebdb',pendulum:'#adb0ff',sporearmor:'#adff50'};
const roster=Object.entries(colors).map(([visualId,accent])=>({
  classId:'sig_'+visualId,visualId,name:SIGNATURE_CLASSES['sig_'+visualId].n[0],accent,
  images:{},parts:{},effects:{},anchors:{},pivots:{},diameters:{},suspension:{}
}));
const byId=new Map(roster.map(c=>[c.visualId,c]));
const approved={},sources=[],outputs=new Set();
const plan=readFileSync(join(out,'Asset_Import_Plan_127.csv'),'utf8').trim().split(/\r?\n/).slice(1).map(s=>s.split(',').slice(0,8));
assert.equal(plan.length,127);
for(const item of manifest.assets){
  const {path,role,visualId:old,stage}=item;
  const id=old==='bomb'?'bomb_reborn':old,cls='sig_'+id;
  const data=files.get(path),row=byId.get(id);
  const isPart=role==='object',isBody=role==='body';
  const {p,margin}=decode(data,isBody||isPart?512:1024);
  assert.equal(sha(data),item.sha256,path);
  assert.equal(margin,Math.min(...item.marginLTRB));
  assert.ok(margin>=13);
  sources.push({path,bytes:data.length,sha256:item.sha256,side:p.width,margin});
  const key=basename(path,'.png'),stageKey=({base:'base',awakened:'awaken',transcendent:'transcend'})[stage];
  const pivot=item.pivotPx.map(v=>v/p.width);
  if(isBody){
    row.pivots[stageKey]=pivot;
    row.diameters[stageKey]=item.bodyDiameterPx/p.width;
    assert.ok(Math.abs(row.diameters[stageKey]-item.bodyDiameterRatio)<.00001);
    if(item.suspensionPx)row.suspension[stageKey]=item.suspensionPx.map(n=>n/p.width);
  }else if(isPart){
    const norm=values=>values?.map(n=>n/p.width);
    row.anchors[key]={pivot,attachment:norm(item.attachmentPx),endpoints:item.endpointsPx?.map(norm)};
  }else assert.equal(effects[old].effects[role],path);
  for(const [kind,size] of isBody?[['card',512],['core',256],['icon',128]]:[[role,256]]){
    const variant=isBody&&stageKey!=='base'?stageKey+'_'+kind:kind;
    const rel='classes/'+id+'/'+(isPart?'parts/'+key:'ball_'+id+'_'+variant)+'.png';
    const target=dest+'/'+rel;
    assert.ok(!outputs.has(rel)&&!rel.startsWith('classes/bomb/'));
    outputs.add(rel);
    const match=plan.find(r=>r[6]===target);
    assert.ok(match&&match[7].startsWith(size+'x'+size),target);
    assert.deepEqual(match.slice(0,4),['ball-forge-six/'+path,item.sha256,cls,id]);
    if(isBody)row.images[variant]=rel;
    else if(isPart)row.parts[key]=rel;
    else if(row)row.effects[kind]=rel;
    else (approved[cls]??={})[kind]=rel;
    const packed=size===p.width?data:PNG.sync.write(resample(p,size));
    const checked=decode(packed,size);
    mkdirSync(dirname(target),{recursive:true});writeFileSync(target,packed);
    art.push({classId:cls,visualId:id,sourcePath:match[0],sourceSHA256:item.sha256,outputPath:target,
      stage:stageKey??null,role:kind,pivot,bodyDiameter:item.bodyDiameterPx?item.bodyDiameterPx/p.width:null,
      sha256:sha(packed),bytes:packed.length,width:size,height:size,margin:checked.margin});
  }
}
assert.equal(art.length,127);assert.equal(new Set(sources.map(e=>e.sha256)).size,91);
assert.equal(Object.keys(approved).length,8);
const receipt={version:'3.11.0',source:'BALL_FORGE_Six_Art.zip',zipSHA256:delivery,
  verified:checked.size,sourceBytes:manifest.bytes,outputBytes:art.reduce((s,f)=>s+f.bytes,0),assets:art};
writeFileSync(join(dest,'manifest-v311.json'),json(receipt));
writeFileSync(join(out,'source-audit.json'),json({zipSHA256:delivery,checked:checked.size,sources}));
writeFileSync(join(out,'SHA256SUMS.txt'),art.map(f=>f.sha256+'  '+f.outputPath+'\n').join('')+
  sha(json(receipt))+'  '+dest+'/manifest-v311.json\n');
writeFileSync(join(out,'source-SHA256SUMS.txt'),files.get('SHA256SUMS.txt'));
writeFileSync('public/visual-map-v311.js','// Generated by tools/import-six.mjs\n'+
  'export const six='+JSON.stringify(roster,null,2)+';\nexport const previousEffects='+JSON.stringify(approved,null,2)+';\n');
console.log({sourceBytes:manifest.bytes,outputBytes:receipt.outputBytes,sources:sources.length,assets:art.length,verified:checked.size});
