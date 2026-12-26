// Optional art intake. The committed masters are sufficient for export.
// Input: the image generator's original transparent PNGs with names from
// alignment.json. See docs/art323.md before importing a new set.
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {PNG} from 'pngjs';

const [dir,...selected]=process.argv.slice(2);
if(!dir)throw Error('Usage: node tools/import-art323.mjs <source-directory> [sheet names]');
const path='art/v323/', plan=JSON.parse(readFileSync(path+'alignment.json'));
const specs=new Map(JSON.parse(readFileSync(path+'art-prompts-v323.json')).masters.map(m=>[m.id,m]));
const clean=value=>Math.round(value);
function range(img,box,threshold){
  const [x0,y0,x1,y1]=box;
  let l=x1,r=x0,t=y1,b=y0;
  for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
    if(img.data[(y*img.width+x)*4+3]<threshold)continue;
    l=Math.min(x,l);r=Math.max(x+1,r);t=Math.min(y,t);b=Math.max(y+1,b);
  }
  if(l>=r||t>=b)throw Error('Empty source region '+box);
  return [l,t,r,b];
}

// Constrain oversized accessories in their own margin, never resize a sphere
// to the size of its cap or crown. Pixel coordinates are measured at edges.
function bodyScale(c,r,l,h){
  const offset=368/r,low=c-r*.6,high=c+r*.6;
  const px=x=>512+(x-c)*offset;
  return x=>{
    if(px(l)<48&&x<px(low))return low+(x-px(low))*(low-l)/(px(low)-48);
    if(px(h)>976&&x>px(high))return high+(x-px(high))*(h-high)/(976-px(high));
    return c+(x-512)/offset;
  };
}

function master(img,id,box,body){
  const [x0,y0,x1,y1]=box;
  const [l,t,r,b]=range(img,box,48);
  if(l===x0||t===y0||r===x1||b===y1)console.warn('Review edge',id,box,[l,t,r,b]);
  const n=specs.get(id).sourcePx;
  let toX,toY;
  if(body){
    const [cx,cy,rx,ry]=body;
    toX=bodyScale(cx,rx,l,r);toY=bodyScale(cy,ry,t,b);
  }else{
    const scale=(plan.scales?.[id]??.895)*n/Math.max(r-l,b-t);
    const [dx,dy]=plan.offsets?.[id]??[0,0];
    toX=x=>(l+r)/2+(x-n*(.5+dx))/scale;
    toY=y=>(t+b)/2+(y-n*(.5+dy))/scale;
  }
  // Bilinear interpolation in premultiplied RGBA, ignoring adjacent cells.
  const out=new PNG({width:n,height:n});
  const xs=Array.from({length:n},(_,x)=>toX(x+.5)-.5);
  for(let y=0;y<n;y++){
    const v=toY(y+.5)-.5,j=Math.floor(v),fy=v-j;
    if(j+1<y0||j>=y1)continue;
    for(let x=0;x<n;x++){
      const u=xs[x],i=Math.floor(u),fx=u-i;
      if(i+1<x0||i>=x1)continue;
      let a=0,r=0,g=0,b=0;
      for(let k=0;k<4;k++){
        const sx=i+(k&1),sy=j+(k>>1);
        if(sx<x0||sx>=x1||sy<y0||sy>=y1)continue;
        const q=4*(sy*img.width+sx);
        const weight=img.data[q+3]*(k&1?fx:1-fx)*(k>>1?fy:1-fy);
        a+=weight;r+=weight*img.data[q];g+=weight*img.data[q+1];b+=weight*img.data[q+2];
      }
      if(a<3)continue;
      const p=4*(y*n+x);
      out.data[p]=clean(r/a);out.data[p+1]=clean(g/a);out.data[p+2]=clean(b/a);out.data[p+3]=Math.round(a);
    }
  }
  const bytes=PNG.sync.write(out,{colorType:6});
  writeFileSync(path+'masters/'+id+'.png',bytes);
  console.log(id,bytes.length,box.join(','),[l,t,r,b].join(','));
}
for(const name of selected.length?selected:[...Object.keys(plan.bodies),...Object.keys(plan.sheets)]){
  const file=join(dir,name+'.png');
  if(!existsSync(file))throw Error('Missing source '+file);
  const img=PNG.sync.read(readFileSync(file)),w=img.width,h=img.height;
  if(plan.bodies[name]){
    const id=name.includes('_')?name:name+'_base';
    master(img,id,[0,0,w,h],plan.bodies[name]);
  }else{
    const {columns,keys}=plan.sheets[name],rows=keys.length/columns;
    const {xs,ys}=plan.cuts[name]??{};
    const cutX=i=>xs?.[i]??Math.round(i*w/columns),cutY=i=>ys?.[i]??Math.round(i*h/rows);
    for(const [index,key]of keys.entries()){
      const x=index%columns,y=Math.floor(index/columns);
      master(img,key,plan.boxes[key]??[cutX(x),cutY(y),cutX(x+1),cutY(y+1)]);
    }
  }
}
