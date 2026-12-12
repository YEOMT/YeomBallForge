import {roster,legacyKeys} from './visual-map.js';

// Only shipped class IDs can select artwork. Never accept a path, level, hidden
// status or skin from a saved replay as authority to select a different class.
const url=path=>new URL('./assets/ball-v27/'+path,import.meta.url).href;
const mapped=new Map(roster.map(row=>[row.classId,row]));
const byClass=new Map(),byVisual=new Map();
for(const classId of legacyKeys){
  const art=mapped.get(classId);
  const record=Object.freeze({
    classId,visualId:art?.visualId??null,accent:art?.accent??null,
    coreUrl:art?url(art.core):null,cardUrl:art?url(art.card):null,iconUrl:art?url(art.icon):null,
    fallbackPortraitUrl:new URL('./assets/balls/'+classId+'.svg',import.meta.url).href,
    parts:Object.freeze(Object.fromEntries(Object.entries(art?.parts??{}).map(([k,path])=>[k,url(path)])))
  });
  byClass.set(classId,record);
  if(art)byVisual.set(art.visualId,record);
}
export function resolveBallVisual(ball){
  return byClass.get(ball?.classId??ball?.portraitKey)??byClass.get('basic');
}

// A-2 can supply per-path variants here without changing saved builds.
const variants=new Map();
export function getCoreVariant(visualId,{form='base',awakeningPath=null}={}){
  return variants.get(visualId)?.get(form)?.get(awakeningPath)??byVisual.get(visualId)?.coreUrl??null;
}

const cache=new Map();
const stats={loaded:0,failed:0,decodedBytes:0,decodeMs:0};
function request(src){
  if(!src||typeof Image==='undefined')return null;
  if(cache.has(src))return cache.get(src);
  const img=new Image(),started=performance.now();
  const item={image:null,pending:true};
  cache.set(src,item);
  item.ready=new Promise(resolve=>{
    const finish=ok=>{
      if(!item.pending)return;
      item.pending=false;
      img.onload=img.onerror=null;
      stats.decodeMs+=performance.now()-started;
      if(ok&&img.naturalWidth&&img.naturalHeight){
        item.image=img;
        stats.loaded++;
        stats.decodedBytes+=img.naturalWidth*img.naturalHeight*4;
      }else stats.failed++;
      resolve(item.image);
    };
    img.decoding='async';
    img.onerror=()=>finish(false);
    img.onload=async()=>{
      try{await img.decode?.();finish(true);}catch{finish(false);}
    };
    img.src=src;
  });
  return item;
}
export function assetLoadStats(){
  const pending=cache.size-stats.loaded-stats.failed;
  return {...stats,decodeMs:Math.round(stats.decodeMs*10)/10,requests:cache.size,
    cacheSize:cache.size,pending,listeners:pending*2,
    portraits:[...cache.keys()].filter(k=>k.endsWith('.svg')).length};
}
export function preloadVisuals(balls){
  return Promise.all(balls.map(ball=>{
    const v=resolveBallVisual(ball);
    return request(v.coreUrl||v.fallbackPortraitUrl)?.ready;
  }));
}
export function coreImage(ball){
  return request(resolveBallVisual(ball).coreUrl)?.image??null;
}
export function partImage(owner,key){
  const {parts}=resolveBallVisual(owner);
  return Object.hasOwn(parts,key)?request(parts[key])?.image??null:null;
}
export function legacyImage(ball){
  return request(resolveBallVisual(ball).fallbackPortraitUrl)?.image??null;
}

// One-shot UI canvases get one completion per URL. An old decode must never
// repaint a recycled slot, or keep a closed dialog alive.
const subscriptions=new WeakMap();
export function refreshEmblem(canvas,ball,draw){
  const v=resolveBallVisual(ball);
  const key=v.coreUrl||v.fallbackPortraitUrl;
  if(subscriptions.get(canvas)===key)return;
  subscriptions.set(canvas,key);
  const entry=request(key);
  if(!entry)return;
  const weak=new WeakRef(canvas);
  const update=()=>{
    const el=weak.deref();
    if(el?.isConnected&&subscriptions.get(el)===key)draw(el,ball);
  };
  const refresh=img=>{
    if(!img&&v.coreUrl){
      const legacy=request(v.fallbackPortraitUrl);
      if(legacy?.pending)legacy.ready.then(update);
    }
    update();
  };
  if(entry.pending)entry.ready.then(refresh);
  else if(!entry.image&&v.coreUrl&&request(v.fallbackPortraitUrl)?.pending)
    request(v.fallbackPortraitUrl).ready.then(update);
}

// HTML uses native loading="lazy". One capture listener covers replaced
// roster nodes, including decode errors, without inline handlers.
globalThis.document?.addEventListener?.('error',e=>{
  const img=e.target;
  if(img?.tagName!=='IMG'||!img.hasAttribute('data-ball-fallback'))return;
  const fallback=resolveBallVisual({classId:img.dataset.ballFallback}).fallbackPortraitUrl;
  img.removeAttribute('data-ball-fallback');
  if(img.src!==fallback)img.src=fallback;
},true);
