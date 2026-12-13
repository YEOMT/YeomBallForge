// Isolate the repeated Lv.20 prism change with the exact high-pairs schedule.
import { registerHooks } from 'node:module';
import { setPriority, constants } from 'node:os';
import { readFileSync, writeFileSync } from 'node:fs';
import { strict as assert } from 'node:assert';
import { signaturePreset } from '../packages/content/signature-build.js';

setPriority(0, constants.priority.PRIORITY_BELOW_NORMAL);
const from = new URL('../docs/evidence-v3.6.0/', import.meta.url);
const [header,...lines] = readFileSync(new URL('high-pairs.csv',from),'utf8').trim().split(/\r?\n/);
const keys = header.split(',');
const schedule = lines.map(row => Object.fromEntries(row.split(',').map((value,i)=>[keys[i],value])))
  .filter(({a,b}) => a==='prism'||b==='prism');
assert.equal(schedule.length,384);
const extra=schedule.map(m=>({...m,seed:String((+m.seed ^ 0x93b87a4d)>>>0),set:'extra-'+m.set}));
const used=new Set(schedule.map(m=>m.seed));
assert(extra.every(m=>+m.seed&&!used.has(m.seed)));
const variants = {
  original:[240,false,0], field242:[242,false,0], field244:[244,false,0],
  noRecoil:[244,true,0], noCorrection:[244,false,.08], combined242:[242,true,.08], selected:[244,true,.08],
};
const src = new URL('../packages/sim/arena.js',import.meta.url).href;
registerHooks({load(url,ctx,next){
  const result=next(url,ctx);
  if(!url.startsWith(src+'?probe='))return result;
  const [size,wall,recoil]=variants[new URL(url).searchParams.get('probe')];
  let source=String(result.source);
  for(const [key,initial,value] of [['SIDE','244',size],['WALL','true',wall],['REBOUND','.08',recoil]]) {
    const old='const IMPACT_'+key+' = '+initial+';';
    assert.equal(source.split(old).length,2);
    source=source.replace(old,'const IMPACT_'+key+' = '+value+';');
  }
  return {...result,source};
}});
const engines={};
for(const mode of Object.keys(variants)) engines[mode]=await import(mode==='selected'?src:src+'?probe='+mode);
const output=[];
for(const row of [...schedule,...extra]){
  const {a,b,p,q,d,e,seed,swap}=row;
  const result={set:row.set,a,b,seed,swap,p,q,d,e};
  for(const [mode,engine] of Object.entries(engines)){
    const builds=[{id:'p',name:'p',...signaturePreset(a,19,p,d)},{id:'q',name:'q',...signaturePreset(b,19,q,e)}];
    if(+swap)builds.reverse();
    const arena=engine.createArena(builds,{id:'augQA',seed:+seed,outcomePolicy:'ranking'});
    assert.equal(arena.width,variants[mode][0]);
    while(!arena.done){engine.stepArena(arena);assert(!arena.eventOverflow&&arena.tick<=2400)}
    assert.ok(['p','q'].includes(arena.outcome.winnerId));
    const winner=arena.outcome.winnerId==='p'?a:b;
    result[mode]=winner;
    result[mode+'Ticks']=arena.tick;
    const ref={original:35,selected:36}[mode];
    if(ref&&!row.set.startsWith('extra-')){
      assert.equal(winner,row['winner'+ref]);
      assert.equal(arena.tick,+row['ticks'+ref]);
      assert.equal(+(arena.outcome.reason==='ko'),+row['ko'+ref]);
    }
  }
  output.push(result);
}
for(const set of ['20','20fresh','20hold','all','extra-20','extra-20fresh','extra-20hold','extra-all']){
  const sub=output.filter(row=>set.endsWith('all')?row.set.startsWith('extra-')===set.startsWith('extra-'):row.set===set);
  assert.equal(sub.length,set.endsWith('all')?384:128);
  console.log(set,...Object.keys(variants).map(mode=>mode+'='+sub.filter(row=>row[mode]==='prism').length));
}
writeFileSync(new URL('prism.csv',from),[Object.keys(output[0]),...output.map(Object.values)].map(row=>row.join(',')).join('\n')+'\n');
