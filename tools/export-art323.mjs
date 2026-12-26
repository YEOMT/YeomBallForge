// Rebuild the shipping assets from committed, individually editable RGBA layers.
// No generated artwork is fetched at build time.
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {dirname} from 'node:path';
import {createHash} from 'node:crypto';
import {PNG} from 'pngjs';
import {SIGNATURE_CLASSES} from '../packages/content/signature-v3.js';

const src='art/v323/', prefix='public/assets/ball-v32/';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const parsed=JSON.parse(readFileSync(src+'art-prompts-v323.json'));
const sources=new Map(), outputs=new Map(), map={}, hashes=new Set();
const log=['path,kind,width,height,bytes,sha256,pivotX,pivotY,boundsX,boundsY,widthRatio,heightRatio'];

// Quoted commas, escaped double quotes and newlines in CSV descriptions.
function records(text){
  let field='',row=[],quoted=false;
  const rows=[];
  for(let i=0;i<text.length;i++){
    const ch=text[i];
    if(ch==='"'){
      if(quoted&&text[i+1]==='"'){field+='"';i++}
      else quoted=!quoted;
    }else if(!quoted&&(ch===','||ch==='\n')){
      row.push(field);field='';
      if(ch==='\n'){rows.push(row);row=[]}
    }else if(ch!=='\r'||quoted)field+=ch;
  }
  if(quoted)throw Error('Unclosed CSV field');
  const keys=rows.shift();
  return rows.map(cells=>{
    if(cells.length!==keys.length)throw Error('Malformed manifest');
    return Object.fromEntries(cells.map((v,i)=>[keys[i],v]));
  });
}

function measure(path,bytes,{width:n,height,data},px,kind,pivot){
  if(n!==px||height!==n||bytes[24]!==8||bytes[25]!==6)throw Error('Not square RGBA8: '+path);
  let l=n,t=n,r=-1,b=-1;
  for(let i=0;i<data.length;i+=4)if(data[i+3]>=128){
    const x=i/4%n,y=Math.floor(i/4/n);
    l=Math.min(x,l);t=Math.min(t,y);r=Math.max(x,r);b=Math.max(y,b);
  }
  if(l>=r||t>=b||Math.min(l,t,n-r-1,n-b-1)<Math.floor(n*.04))throw Error('Empty or cropped: '+path);
  const hash=sha(data);
  if(hashes.has(hash))throw Error('Duplicate art: '+path);
  hashes.add(hash);
  const bounds=[l,t,r+1-l,b+1-t].map(v=>v/n);
  log.push([path,kind,n,n,bytes.length,sha(bytes),...pivot,...bounds].join(','));
  return bounds;
}

// Every target is an integer reduction. Premultiply alpha to avoid dark
// fringes on the cream page and pale fringes over the battle floor.
function shrink(source,n){
  const step=source.width/n, result=new PNG({width:n,height:n});
  if(!Number.isInteger(step)||step<1)throw Error('Unexpected atlas scale');
  const data=source.data;
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    let r=0,g=0,b=0,a=0;
    for(let j=0;j<step;j++)for(let i=0;i<step;i++){
      const p=((y*step+j)*source.width+x*step+i)*4;
      const opacity=data[p+3];
      r+=opacity*data[p];g+=opacity*data[p+1];b+=opacity*data[p+2];a+=opacity;
    }
    if(!a)continue;
    const p=(y*n+x)*4;
    result.data[p]=Math.round(r/a);result.data[p+1]=Math.round(g/a);
    result.data[p+2]=Math.round(b/a);result.data[p+3]=Math.round(a/(step*step));
  }
  return result;
}

// Static portraits pose a single bat. The live core is weapon-free so it can
// swing independently around the grip recorded in the runtime map.
function portrait(body,bat){
  const n=body.width, dst=new PNG({width:n,height:n}), c=Math.cos(-.26),s=Math.sin(-.26);
  dst.data.set(body.data);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const dx=(x/n-.52)/.8,dy=(y/n-.782)/.8;
    const u=Math.floor((c*dx+s*dy+.5)*bat.width),v=Math.floor((c*dy-s*dx+.5)*bat.height);
    if(u<0||u>=bat.width||v<0||v>=bat.height)continue;
    const i=4*(v*bat.width+u),j=4*(y*n+x);
    const a=bat.data[i+3]/255,b=(1-a)*dst.data[j+3]/255;
    if(a===0)continue;
    for(let k=0;k<3;k++)dst.data[j+k]=Math.round((bat.data[i+k]*a+dst.data[j+k]*b)/(a+b));
    dst.data[j+3]=Math.round(255*(a+b));
  }
  return dst;
}

for(const m of parsed.masters){
  const path=src+'masters/'+m.id+'.png',bytes=readFileSync(path),img=PNG.sync.read(bytes);
  measure(path,bytes,img,m.sourcePx,'master',m.pivot);
  sources.set(m.id,{img,m});
}
for(const {class:id,source,kind,stage,key,px,pivotX,pivotY,path} of records(readFileSync(src+'assets-v323.csv','utf8').trim()+'\n')){
  const c=SIGNATURE_CLASSES[id], rel=path.slice(prefix.length), pivot=[+pivotX,+pivotY];
  const entry=map[id]??={classId:id,visualId:c.visualId,name:c.n[0],accent:c.c,images:{},parts:{},effects:{},anchors:{},diameters:{},pivots:{}};
  const {img,m}=sources.get(source);
  if(m.classId!==id||m.kind!==kind||!m.exports.includes(path)||!path.startsWith(prefix+'classes/'+c.visualId+'/')||
    path.includes('..')||outputs.has(path)||pivot.some((v,i)=>m.pivot[i]!==v))throw Error('Manifest mismatch: '+path);
  let raster=img;
  if(kind==='body'){
    entry.images[key]=rel;entry.diameters[stage]=.71875;entry.pivots[stage]=pivot;
    if(id==='sig_baseball'&&!key.endsWith('core')){
      raster=portrait(img,sources.get('baseball_bat'+(stage==='base'?'':'_'+stage)).img);
    }
  }else entry[kind+'s'][key]=rel;
  const output=shrink(raster,+px), png=PNG.sync.write(output,{colorType:6});
  const bounds=measure(path,png,output,+px,kind,pivot);
  if(kind!=='body')entry.anchors[key]={pivot,bounds};
  outputs.set(path,png);
}
if(sources.size!==77||outputs.size!==101)throw Error('Expected 77 sources and 101 sprites');
for(const [path,bytes]of outputs){
  mkdirSync(dirname(path),{recursive:true});writeFileSync(path,bytes);
}
writeFileSync('public/visual-map-v323.js','// Generated by tools/export-art323.mjs\nexport const four323='+JSON.stringify(Object.values(map),null,2)+';\n');
mkdirSync('docs/evidence-v3.23.0',{recursive:true});
writeFileSync('docs/evidence-v3.23.0/art-checks.csv',log.join('\n')+'\n');
console.log(sources.size+' masters / '+outputs.size+' RGBA sprites');
