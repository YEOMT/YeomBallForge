// Offline only. Point this at the extracted ball-forge-art/ directory.
// No archive scripts, gallery code, source-sized textures or build dependencies ship.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {crc32,deflateSync,inflateSync} from 'node:zlib';
import {publicLevel} from '../packages/content/economy.js';
import {roster as legacy} from '../public/visual-map.js';

const source=process.argv[2]||'artifacts/v32-source/ball-forge-art', dest='public/assets/ball-v32';
const sha=data=>createHash('sha256').update(data).digest('hex');
const read=path=>readFileSync(join(source,path));
const checksums=new Map();
for(const line of read('SHA256SUMS.txt').toString().trimEnd().split(/\r?\n/)){
  const [digest,path]=line.split('  ');
  assert.match(path,/^(?:[\w-]+\/)*[\w.-]+\.[a-z]+$/);
  assert.ok(!checksums.has(path),path);
  assert.equal(sha(read(path)),digest,path);
  checksums.set(path,digest);
}
const sourceManifestSha256=checksums.get('manifest.json');
const raw=read('manifest.json').toString();
const m=JSON.parse(raw);
// JSON.parse silently accepts repeated names. Check them before taking any paths.
const objects=[];
for(const [token,key] of raw.matchAll(/("(?:[^"\\]|\\.)*")\s*:?|[{}]/g)){
  if(token==='{')objects.push(new Set());
  else if(token==='}')objects.pop();
  else if(token.endsWith(':')){
    const field=JSON.parse(key),seen=objects.at(-1);
    assert.ok(!seen.has(field),'duplicate manifest field '+field);
    seen.add(field);
  }
}
assert.equal(m.schemaVersion,2);
assert.equal(m.collection,'v3.2');
assert.deepEqual(m.displayLevels,[
  {min:2,max:15,prefix:''},{min:16,max:19,prefix:'awaken_'},{min:20,max:20,prefix:'transcend_'}
]);
const expected=new Map(legacy.map(c=>[c.classId,[c.visualId,Object.keys(c.parts)]]));
expected.set('gomu_pirate',['gomu_pirate',['fist','coil','burst']]);
expected.set('muhahan',['muhahan',['pull','push','barrier']]);
assert.equal(m.classes.length,expected.size);
assert.deepEqual(new Set(m.classes.map(c=>c.classId)),new Set(expected.keys()));
assert.deepEqual(m.hiddenClassIds,['prism','gravity','hourglass','gomu_pirate','muhahan']);
assert.deepEqual(m.selection.classIds,legacy.filter(c=>!c.hidden).map(c=>c.classId));

// This collection consists solely of straight RGBA8, non-interlaced PNGs.
// Decode the five PNG row filters to check the *actual* alpha channel.
function paeth(a,b,c){
  const p=a+b-c,x=Math.abs(p-a),y=Math.abs(p-b),z=Math.abs(p-c);
  return x<=y&&x<=z?a:y<=z?b:c;
}
function pixels(png,n){
  assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.equal(png.readUInt32BE(16),n);
  assert.equal(png.readUInt32BE(20),n);
  assert.equal(png.subarray(24,29).toString('hex'),'0806000000');
  const chunks=[];
  for(let p=8;p<png.length;){
    const end=p+8+png.readUInt32BE(p);
    assert.equal(crc32(png.subarray(p+4,end)),png.readUInt32BE(end));
    if(png.toString('ascii',p+4,p+8)==='IDAT')chunks.push(png.subarray(p+8,end));
    p=end+4;
  }
  const stride=n*4,rows=inflateSync(Buffer.concat(chunks),{maxOutputLength:(stride+1)*n});
  assert.equal(rows.length,(stride+1)*n);
  const data=Buffer.alloc(n*stride);
  for(let y=0,i=0,j=0;y<n;y++){
    const filter=rows[j++];
    assert.ok(filter<=4);
    for(let x=0;x<stride;x++,i++,j++){
      const a=x>=4?data[i-4]:0,b=y?data[i-stride]:0,c=x>=4&&y?data[i-stride-4]:0;
      data[i]=rows[j]+(filter===0?0:filter===1?a:filter===2?b:filter===3?(a+b)>>1:paeth(a,b,c));
    }
  }
  return data;
}
function auditAlpha(data,size,path){
  let l=size,t=size,r=0,b=0,opaque=false;
  const clear=path.endsWith('_aura.png')?51:path.endsWith('_ultimate_overlay.png')?67:0;
  for(let y=0,i=3;y<size;y++)for(let x=0;x<size;x++,i+=4){
    const a=data[i];
    if(!a)continue;
    if(!x||!y||x===size-1||y===size-1)assert.fail('nontransparent edge '+path);
    const d2=(x+.5-size/2)**2+(y+.5-size/2)**2;
    if(d2<clear**2)assert.fail('obscured center '+path);
    if(a<32)continue;
    if(size===1024&&path.endsWith('_core.png')&&d2>464**2)assert.fail('outside mask '+path);
    l=Math.min(l,x);t=Math.min(t,y);r=Math.max(r,x);b=Math.max(b,y);
    if(a===255)opaque=true;
  }
  assert.ok(opaque,path);
  return [l,t,r-l+1,b-t+1];
}
function chunk(type,bytes){
  const h=Buffer.alloc(8),crc=Buffer.alloc(4);
  h.writeUInt32BE(bytes.length);h.write(type,4);
  crc.writeUInt32BE(crc32(bytes,crc32(h.subarray(4))));
  return Buffer.concat([h,bytes,crc]);
}
// Exact 4x4 area average in premultiplied alpha keeps transparent borders dark-fringe free.
function battleCopy(png,data){
  const header=Buffer.from(png.subarray(16,29));
  header.writeUInt32BE(256);header.writeUInt32BE(256,4);
  const rows=Buffer.alloc(256*1025);
  for(let y=0;y<256;y++)for(let x=0;x<256;x++){
    let r=0,g=0,b=0,a=0;
    for(let dy=0;dy<4;dy++)for(let dx=0;dx<4;dx++){
      const i=4*((4*y+dy)*1024+4*x+dx),alpha=data[i+3];
      a+=alpha;r+=alpha*data[i];g+=alpha*data[i+1];b+=alpha*data[i+2];
    }
    const i=y*1025+x*4+1;
    rows[i+3]=Math.round(a/16);
    if(!rows[i+3])continue;
    rows[i]=Math.round(r/a);rows[i+1]=Math.round(g/a);rows[i+2]=Math.round(b/a);
  }
  return Buffer.concat([png.subarray(0,8),chunk('IHDR',header),chunk('IDAT',deflateSync(rows,{level:9})),chunk('IEND',Buffer.alloc(0))]);
}

const files=[],paths=new Set(),hashes=new Set(),packed=new Map(),roster=[];
function pack(entry,path,size,mask=false){
  assert.equal(entry.path,path);
  assert.ok(!paths.has(path)&&!hashes.has(entry.sha256),'duplicate PNG '+path);
  paths.add(path);hashes.add(entry.sha256);
  assert.equal(entry.sha256,checksums.get(path),path);
  assert.deepEqual(entry.anchor,[.5,.5]);
  assert.equal(entry.width,size);assert.equal(entry.height,size);
  const png=read(path);
  assert.equal(png.length,entry.bytes);
  const data=pixels(png,size);
  assert.deepEqual(auditAlpha(data,size,path),entry.alphaBox,path);
  if(mask)return;
  const downsample=size===1024, out=downsample?battleCopy(png,data):png;
  const width=downsample?256:size;
  if(downsample)auditAlpha(pixels(out,width),width,path);
  files.push({path,width,height:width,bytes:out.length,sha256:sha(out),sourceSha256:entry.sha256});
  packed.set(path,out);
  return path;
}
pack(m.mask,'shared/ui/circle_mask.png',1024,true);
for(const c of m.classes){
  const {classId,id:visualId,name,accent}=c;
  const [id,keys]=expected.get(classId);
  assert.equal(visualId,id);
  assert.match(accent,/^#[a-f0-9]{6}$/i);
  assert.equal(c.hidden,m.hiddenClassIds.includes(classId));
  const images={},effects={},parts={};
  const root='classes/'+id+'/',base='ball_'+id+'_';
  for(const {prefix} of m.displayLevels)for(const [key,size] of Object.entries({core:1024,card:512,icon:128})){
    const k=prefix+key;
    images[k]=pack(c.images[k],root+base+k+'.png',size);
  }
  for(const k of ['aura','domain_symbol','ultimate_overlay'])effects[k]=pack(c.effects[k],root+base+k+'.png',256);
  assert.equal(Object.keys(c.images).length,9);assert.equal(Object.keys(c.effects).length,3);
  assert.equal(c.parts.length,keys.length);
  assert.deepEqual(new Set(c.parts.map(p=>p.key)),new Set(keys));
  for(const p of c.parts){
    assert.match(p.kind,/^(part|projectile|summon)$/);
    parts[p.key]=pack(p,root+'parts/'+base+p.kind+'_'+p.key+'.png',256);
  }
  roster.push({classId,visualId,name,accent,images,effects,parts});
}
assert.equal(files.length,234);
assert.deepEqual(paths,new Set([...checksums.keys()].filter(p=>/^(classes|shared)\//.test(p))));
// public/ is also imported directly by Node tests, before packages/ is copied by build.
// Historical v3.2 input for import-art-v39. Do not include later stages here.
const displayLevels=Array.from({length:20},(_,level)=>publicLevel(level));
assert.equal(displayLevels.length,20);
for(const [path,png] of packed){
  mkdirSync(join(dest,dirname(path)),{recursive:true});
  writeFileSync(join(dest,path),png);
}
const manifest={collection:m.collection,sourceManifestSha256,displayLevels,roster,files};
writeFileSync(join(dest,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
writeFileSync('public/visual-map-v32.js','// Generated from ball-forge-art/manifest.json by tools/import-art-v32.mjs.\n'+
  'export const displayLevels='+JSON.stringify(displayLevels)+';\nexport const roster=[\n'+
  roster.map(c=>'  '+JSON.stringify(c)).join(',\n')+'\n];\n');
console.log({checksums:checksums.size,rgba:paths.size,classes:roster.length,shipped:files.length,bytes:files.reduce((n,f)=>n+f.bytes,0)});
