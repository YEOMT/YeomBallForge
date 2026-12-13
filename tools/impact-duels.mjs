// node tools/impact-duels.mjs <3.5 checkout> <fixed|fresh|reseed> <conditions comma list> <threads> [all|sample|probe|review|remaining]
// Read-only hooks in isolated workers. No engine debug controls exposed to clients.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { registerHooks } from 'node:module';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { setPriority, constants } from 'node:os';

const versions = {
  base: [240, false, .020, 0], display: [240, false, .020, 0],
  field: [244, false, .020, 0], wall: [240, true, .020, 0], mace: [240, false, .018, 0],
  recoil: [240, false, .020, .08], soft: [244, true, .018, 0],
  full: [244, true, .018, .08], oldMace: [244, true, .020, .08],
  oldWall: [244, false, .018, .08], narrowFull: [242, true, .018, .08], narrower: [242, false, .020, 0],
};
const out=process.env.IMPACT_OUT||'artifacts/v360/complete';
function inSample(m){return m.rep===0 && [9,15,20].includes(m.lv)}
if (isMainThread) {
  const [tree, group='fixed', selection='base,display,field,wall,mace,recoil,soft,full', workers='5', scope='sample']=process.argv.slice(2);
  assert(tree && ['fixed','fresh','reseed'].includes(group));
  mkdirSync(out,{recursive:true});
  const { SIGNATURE_CLASSES } = await import('../packages/content/signature-v3.js');
  const ids=Object.keys(SIGNATURE_CLASSES);
  assert.equal(ids.length,17);
  const gen=readFileSync('tools/clarity-duels.mjs','utf8');
  const series=new Function('ids','assert','const subset=null;function series'+gen.split('function series')[1].split('if(isMainThread)')[0]+';return series;')(ids,assert);
  const schedule=key=>[...series(key),...series(key==='fixed'?'20':'20fresh')];
  assert(['all','sample','probe','review','remaining'].includes(scope));
  const full=schedule(group==='reseed'?'fixed':group);
  assert.equal(full.length,5440);
  if(group==='reseed'){
    const next=schedule('fresh'),previous=new Set(full.map(r=>r.seed));
    for(const [i,m] of full.entries()){
      const row=next[i];
      assert(!previous.has(row.seed) && m.a===row.a && m.b===row.b && m.swap===row.swap);
      m.seed=row.seed;
    }
  }
  const focus=process.env.IMPACT_CLASSES?.split(',')??[];
  assert(focus.every(id=>ids.includes(id)));
  for(const mode of selection.split(',')){
    assert(Object.hasOwn(versions,mode));
    const sample=scope==='remaining'?full.filter(m=>m.rep>0):scope==='review'?full.filter(m=>m.rep===0):
      scope==='all'||scope==='sample'&&['full','base'].includes(mode)?full:full.filter(inSample);
    const list=sample.filter(m=>!focus.length||focus.includes(m.a)||focus.includes(m.b));
    assert(list.length && Number.isInteger(+workers) && +workers>0);
    const root=resolve(mode==='base'?tree:'.'), start=Date.now();
    const run=i=>new Promise((res,rej)=>{
      const matches=list.filter((_,idx)=>idx%+workers===i);
      const w=new Worker(new URL(import.meta.url),{workerData:{root,mode,matches,scope,group,index:i}});
      w.on('message',res);w.on('error',rej);
      w.on('exit',code=>{if(code)rej(Error(mode+': worker '+code))});
    });
    const results=await Promise.all(Array.from({length:+workers},(_,i)=>run(i)));
    for(let i=0;i<results.length;i++)assert.equal(results[i].length,list.filter((_,k)=>k%+workers===i).length);
    const rows=list.map((m,k)=>({...m,...results[k%+workers][Math.floor(k/+workers)]}));
    const csv=[Object.keys(rows[0]).join(','),...rows.map(r=>Object.values(r).join(','))].join('\n')+'\n';
    writeFileSync(out+'/'+group+'-'+mode+'.csv',csv);
    const sum=key=>rows.reduce((s,v)=>s+v[key],0);
    console.log(mode,group,(Date.now()-start)/1000,'seconds',sum('ticks')/60/rows.length,sum('contact'),sum('fast'),sum('boost'));
  }
} else {
  const {root,mode,matches}=workerData, [side,wall,mace,recoil]=versions[mode];
  const src=pathToFileURL(resolve(root,'packages')+'/');
  if(process.env.IMPACT_PRIORITY!=='normal')setPriority(0,constants.priority.PRIORITY_BELOW_NORMAL);
  registerHooks({load(url,context,next){
    const result=next(url,context);
    if(url!==new URL('sim/arena.js',src).href)return result;
    let source=String(result.source);
    function replace(s,t){assert.equal(source.split(s).length,2,s);source=source.replace(s,()=>t)}
    // 'full' is the four-change candidate from the design. 'oldMace'
    // runs the selected production constants untouched (3.5 mace turn).
    if(mode!=='base'&&mode!=='oldMace'){
      replace('const IMPACT_SIDE = 244;', 'const IMPACT_SIDE = '+side+';');
      replace('const IMPACT_WALL = true;', 'const IMPACT_WALL = '+wall+';');
      replace('const IMPACT_MACE = .020;', 'const IMPACT_MACE = '+mace+';');
      replace('const IMPACT_REBOUND = .08;', 'const IMPACT_REBOUND = '+recoil+';');
    }
    replace('const inflated=b.hero', 'if(measuredClosing>0)a.probe.touch(a.tick,measuredClosing);const inflated=b.hero');
    replace('b.vx = ux * speed;', 'a.probe.turn(a.tick,Math.abs(direction-current)*180/Math.PI);b.vx = ux * speed;');
    return {...result,source};
  }});
  const load=file=>import(new URL(file+'.js',src));
  const { signaturePreset }=await load('content/signature-build');
  const { createArena,stepArena }=await load('sim/arena');
  const { ABILITY_REVISION:revision }=await load('content/signature-v3');
  assert.equal(revision,mode==='base'?6:7);
  const results=[];
  for(const match of matches){
    const {a,b,p,q,d,e,swap,seed,lv}=match;
    if(results.length%64===0)writeFileSync(out+'/'+workerData.group+'-'+mode+'-'+workerData.index+'.progress',String(results.length));

    const builds=[{id:'p',name:'p',...signaturePreset(a,lv-1,p,d)},{id:'q',name:'q',...signaturePreset(b,lv-1,q,e)}];
    if(swap)builds.reverse();
    const ar=createArena(builds,{id:'augQA',seed,outcomePolicy:'ranking'});
    assert.equal(ar.width,side);assert.equal(ar.height,side);
    const r={revision,side,contact:0,fast:0,gap:0,nudge:0,degrees:0,recontact:0,wall:0,slam:0,hits:0,boost:0};
    let last=0,touch=-999;
    const turns=[];
    const digest=['base','display'].includes(mode)?createHash('sha256'):null;
    ar.probe={
      touch(t,speed){
        if(t-touch>5){
          r.gap=Math.max(r.gap,t-last);last=t;r.contact++;
          if(speed>=230)r.fast++;
          r.recontact+=turns.filter(at=>t-at<=60).length;
          turns.length=0;
        }
        touch=t;
      },
      turn(t,angle){r.degrees+=angle;r.nudge++;turns.push(t)}
    };
    while(!ar.done){
      stepArena(ar);assert(!ar.eventOverflow&&ar.tick<=2400);
      for(const ev of ar.tickEvents){
        if(ev.type==='wall')r.wall++;
        if(ev.type==='hit'&&ev.damage>0){r.hits++;if(ev.kind==='wallslam')r.slam++}
        if(digest){
          const {bodyContact,accelerated,...payload}=ev;
          digest.update(JSON.stringify(payload));
        }
      }
      if(ar.impact?.boostAt===ar.tick)r.boost++;
    }
    r.degrees=r.degrees.toFixed(4);
    r.gap=Math.max(r.gap,ar.tick-last);r.ticks=ar.tick;r.ko=+(ar.outcome.reason==='ko');
    assert(['p','q'].includes(ar.outcome.winnerId));
    r.winner=ar.outcome.winnerId==='p'?a:b;
    if(digest)r.digest=digest.update(JSON.stringify([ar.outcome,ar.balls.map(b=>[b.id,b.hp,b.damage,b.effective,b.score])])).digest('hex');
    results.push(r);
  }
  parentPort.postMessage(results);
}
