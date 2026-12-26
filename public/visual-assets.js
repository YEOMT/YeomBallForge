import {roster,legacyKeys} from './visual-map.js';
import {roster as signatureArt,visualArchive,displayLevels,approvedDomainArt,domainArtPaths} from './visual-map-v32.js';

// Only shipped class IDs can select artwork. Neither a replay nor a server
// message supplies URLs, and upgrading never substitutes a different class.
const url=path=>new URL('./assets/ball-v27/'+path,import.meta.url).href;
const mapped=new Map(roster.map(row=>[row.classId,row]));
const byClass=new Map();
for(const classId of legacyKeys){
  const art=mapped.get(classId);
  const record=Object.freeze({
    classId,visualId:art?.visualId??null,accent:art?.accent??null,
    coreUrl:art?url(art.core):null,cardUrl:art?url(art.card):null,iconUrl:art?url(art.icon):null,
    fallbackPortraitUrl:new URL('./assets/balls/'+classId+'.svg',import.meta.url).href,
    parts:Object.freeze(Object.fromEntries(Object.entries(art?.parts??{}).map(([k,path])=>[k,url(path)]))),
    stage:'legacy',effects:Object.freeze({})
  });
  byClass.set(classId,record);
}
const url32=path=>new URL('./assets/ball-v32/'+path,import.meta.url).href;
const urls=paths=>Object.freeze(Object.fromEntries(Object.entries(paths).map(([k,path])=>[k,url32(path)])));
const stages=new Map(),visualClasses=new Map();
for(const {classId,visualId,accent,images,forms,effects,parts,anchors,diameters,pivots,suspension} of [...signatureArt,...visualArchive]){
  const legacy=byClass.get(classId);
  const approved=approvedDomainArt.includes(classId)?domainArtPaths[classId]:effects;
  const art={classId,visualId,accent,effects:urls(approved),parts:urls(parts),anchors,
    fallbackPortraitUrl:legacy?.fallbackPortraitUrl??null};
  const variants=new Map();
  for(const [form,paths] of Object.entries(forms??{defense:images})){
    const src=urls(paths);
    for(const [stage,prefix] of [['base',''],['awaken','awaken_'],['transcend','transcend_']]){
      const coreUrl=src[prefix+'core'],cardUrl=src[prefix+'card'],iconUrl=src[prefix+'icon'];
      const chain=(...order)=>Object.freeze([...new Set([...order,legacy?.coreUrl,legacy?.iconUrl,art.fallbackPortraitUrl].filter(Boolean))]);
      variants.set(['attack','deployed'].includes(form)?form+'-'+stage:stage,Object.freeze({...art,form,stage,coreUrl,cardUrl,iconUrl,bodyDiameter:diameters?.[stage],
        pivot:pivots?.[stage],suspension:suspension?.[stage],
        coreSources:chain(coreUrl,cardUrl,iconUrl,src.core,src.card,src.icon),
        cardSources:chain(cardUrl,iconUrl,coreUrl,src.card,src.icon,src.core),
        iconSources:chain(iconUrl,cardUrl,coreUrl,src.icon,src.card,src.core)
      }));
    }
  }
  stages.set(classId,variants);
  visualClasses.set(visualId,classId);
}
export function resolveBallVisual(ball){
  const classId=ball?.classId??ball?.portraitKey,variants=stages.get(classId);
  const legacy=byClass.get(classId)??byClass.get('basic');
  if(!variants)return legacy;
  // Old catalogs and snapshots have renderMode. V3.2's renderer copies the
  // frame revision onto its presentation-only ball records.
  if(ball.abilityRevision!=null?ball.abilityRevision<3:ball.signature||ball.renderMode)return legacy;
  if(ball.level==null&&ball.targetDisplayLevel==null)
    return byClass.get(classId)??variants.get('base');
  const level=ball.targetDisplayLevel??displayLevels[Math.max(0,Math.min(displayLevels.length-1,Math.trunc(ball.level)||0))];
  if(level<2)return byClass.get('basic');
  const stage=level>=20?'transcend':level>=16?'awaken':'base';
  // Since revision 21 the empowered strike is consumed separately from the form.
  const attack=ball.abilityRevision>=21?ball.four?.form==='attack':ball.four?.interlock;
  if(classId==='sig_siege'&&ball.four?.form==='deployed')return variants.get('deployed-'+stage);
  return variants.get(classId==='sig_polarity'&&attack?'attack-'+stage:stage);
}
export function getCoreVariant(visualId,options={}){
  const classId=visualClasses.get(visualId);
  return classId?resolveBallVisual({...options,classId}).coreUrl:null;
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
// Do not fetch the entire fallback chain or a higher stage on a successful load.
function firstAvailable(sources){
  for(const src of sources){
    const entry=request(src);
    if(entry?.pending||entry?.image)return entry;
  }
  return null;
}
async function loadFirst(sources){
  for(const src of sources){
    const image=await request(src)?.ready;
    if(image)return image;
  }
  return null;
}
// Warm only the two confirmed competitors. Never request an entire classroom
// of cores, attachments or future levels while the bracket is on screen.
export function preloadCores(balls){
  return Promise.all(balls.map(ball=>{
    const v=resolveBallVisual(ball);
    const core=loadFirst(v.coreSources??[v.coreUrl||v.fallbackPortraitUrl]);
    return barrelUrl(v)?Promise.all([core,request(barrelUrl(v))?.ready]).then(([image])=>image):core;
  }));
}
export function preloadVisuals(balls){
  return Promise.all(balls.flatMap(ball=>{
    const v=resolveBallVisual(ball);
    if(!v.coreSources)return [request(v.coreUrl||v.fallbackPortraitUrl)?.ready];
    const extra=Object.entries(v.parts).filter(([key,url])=>
      !key.startsWith('baseball_bat')||url===barrelUrl(v)).map(([,url])=>url);
    if(v.classId==='sig_siege')extra.push(stages.get(v.classId).get((v.form==='deployed'?'':'deployed-')+v.stage).coreUrl);
    if(ball.classId==='sig_polarity'){
      for(const variant of stages.get(ball.classId).values())extra.push(variant.coreUrl);
    }
    if(v.stage!=='base')extra.push(v.effects.aura,v.effects.domain_symbol,v.effects.domain_symbol_b);
    if(v.stage==='transcend')extra.push(v.effects.ultimate_overlay);
    return [loadFirst(v.coreSources),...extra.filter(Boolean).map(path=>request(path)?.ready)];
  }));
}
export function coreImage(ball){
  const v=resolveBallVisual(ball);
  return (v.coreSources?firstAvailable(v.coreSources):request(v.coreUrl))?.image??null;
}
export function effectImage(ball,key){
  const {effects,stage}=resolveBallVisual(ball);
  if(stage==='base'||(key==='ultimate_overlay'&&stage!=='transcend'))return null;
  if(key==='domain_symbol'&&effects.domain_symbol_b&&(ball.signature?.awakeningPick??ball.awakeningPick)==='b')key='domain_symbol_b';
  return Object.hasOwn(effects,key)?request(effects[key])?.image??null:null;
}
export function partImage(owner,key){
  const {parts}=resolveBallVisual(owner);
  return Object.hasOwn(parts,key)?request(parts[key])?.image??null:null;
}
export function legacyImage(ball){
  const v=resolveBallVisual(ball);
  return v.coreSources?firstAvailable(v.coreSources)?.image??null:request(v.fallbackPortraitUrl)?.image??null;
}

// One-shot UI canvases get one completion per URL. An old decode must never
// repaint a recycled slot, or keep a closed dialog alive.
export function barrelUrl(v){
  if(v.classId==='sig_baseball')return v.parts[v.stage==='base'?'baseball_bat':'baseball_bat_'+v.stage];
  if(v.classId==='sig_siege')return v.parts[{base:'siege_barrel',awaken:'siege_twin',transcend:'siege_rail'}[v.stage]];
}
const subscriptions=new WeakMap();
export function refreshEmblem(canvas,ball,draw){
  const v=resolveBallVisual(ball);
  const key=v.coreUrl||v.fallbackPortraitUrl;
  const current=subscriptions.get(canvas);
  if(current?.key===key){current.ball=ball;current.draw=draw;return;}
  const token={key,ball,draw};
  subscriptions.set(canvas,token);
  const sources=v.coreSources??[v.coreUrl,v.fallbackPortraitUrl].filter(Boolean);
  const barrel=request(barrelUrl(v));
  if(!firstAvailable(sources)?.pending&&!barrel?.pending)return;
  const weak=new WeakRef(canvas);
  Promise.all([loadFirst(sources),barrel?.ready]).then(([image])=>{
    const el=weak.deref();
    if(image&&el?.isConnected&&subscriptions.get(el)===token)token.draw(el,token.ball);
  });
}

// HTML uses native loading="lazy". One capture listener covers replaced
// roster nodes, including decode errors, without inline handlers.
globalThis.document?.addEventListener?.('error',e=>{
  const img=e.target;
  if(img?.tagName!=='IMG'||!img.hasAttribute('data-ball-fallback'))return;
  const {ballFallback,ballStage,ballKind}=img.dataset;
  const v=stages.get(ballFallback)?.get(ballStage)??byClass.get(ballFallback);
  if(!v||img.currentSrc&&img.currentSrc!==img.src)return;
  const chain=(ballKind==='card'?v.cardSources:v.iconSources)??[ballKind==='card'?v.cardUrl:v.iconUrl,v.fallbackPortraitUrl];
  const i=chain.indexOf(img.src);
  if(i<0)return;
  if(chain[i+1]){img.src=chain[i+1];return;}
  img.removeAttribute('data-ball-fallback');
  img.hidden=true;
},true);
