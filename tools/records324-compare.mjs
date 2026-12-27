// node tools/records324-compare.mjs ../baseline324
// The baseline is an unmodified archive of 3ed4809. Keep imports separate
// so each release constructs its own valid builds and version metadata.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {mkdir,writeFile} from 'node:fs/promises';

const folder='docs/evidence-v3.24.0/records';
async function load(dir){
  const get=name=>import(pathToFileURL(resolve(dir,'packages',name+'.js')).href);
  return {...await get('sim/arena'),...await get('content/signature-build'),...await get('content/signature-economy'),
    ...await get('content/signature-v3'),...await get('sim/random'),...await import(pathToFileURL(resolve(dir,'apps/server/battle-awards.js')).href)};
}
const baseline=await load(process.argv[2]??'../baseline324'),current=await load('.');
const classes=Object.keys(baseline.SIGNATURE_CLASSES);
assert.equal(classes.length,54);
assert.deepEqual(baseline.SIGNATURE_CLASSES,current.SIGNATURE_CLASSES);
assert.deepEqual(baseline.SIGNATURE_ECONOMY,current.SIGNATURE_ECONOMY);
assert.deepEqual(baseline.SIGNATURE_LEVELS,current.SIGNATURE_LEVELS);

function forge(api,to,protect,chance){
  const slot={...api.signaturePreset('sig_pure_basic',Math.min(19,to-2),'abc','a',Math.max(0,to-21)),
    slotId:0,instanceId:'ball',generation:1,tickets:100};
  const quote=api.signatureQuote(slot,protect);
  if(!quote.available)return;
  const draws=[chance],rng=api.randomStream('receipts'+to);
  let serial=0;
  const draw=()=>{const n=rng();draws.push(n);return n;};
  const result=api.signatureAction(slot,{type:'enhance',commandId:'test',protect,quote,...api.signatureRef(slot)},1000,
    {draw:()=>chance,hiddenDraw:draw,candidateDraw:draw,unique:()=>String(++serial)});
  return {result,draws,level:slot.level,prestige:slot.prestige,tickets:slot.tickets,
    offer:slot.hiddenOffer,choices:slot.classOffer,investment:api.signatureInvestedTickets(slot),refund:api.signatureResetRefund(slot)};
}
let forgeChecks=0;
for(let lv=2;lv<=23;lv++)for(const protect of [false,true]){
  if(protect&&lv<4)continue;
  for(const roll of [0,.99999]){
    const before=forge(baseline,lv,protect,roll);
    assert.ok(before);assert.deepEqual(forge(current,lv,protect,roll),before);forgeChecks++;
  }
}

function battle(api,line,mode,seed,level){
  const builds=line.map((job,i)=>({id:'f'+i,name:'P'+i,
    ...api.signaturePreset(job,level,['abc','a','b','c'][(seed+i)%4],(seed+i)%2?'a':'b')}));
  const a=api.createArena(builds,{seed,mode,id:'rel-'+seed,outcomePolicy:'ranking'});
  const hash=createHash('sha256'),rng=a.random;
  let calls=0;
  a.random=()=>{calls++;return rng();};
  while(!a.done){
    api.stepArena(a);
    if(a.tickEvents.length)hash.update(JSON.stringify(a.tickEvents));
    if(a.tick%60===0||a.done){
      hash.update(JSON.stringify(a.balls.map(b=>[b.x,b.y,b.vx,b.vy,b.hp,b.damage,b.kills])));
    }
  }
  const room={students:new Map(builds.map(b=>[b.id,b]))};
  api.recordBattle(room,a);
  return {seed,mode,line,level,tick:a.tick,outcome:a.outcome,reason:a.reason,results:a.results,
    players:a.balls.map(b=>[b.id,b.hp,b.damage,b.receivedDamage,b.riskDamage,b.blocked,b.kills,b.elimTick,b.cause]),
    awards:api.battleAwards(room),calls,tail:[rng(),rng(),rng()],trace:hash.digest('hex')};
}
const matches=[];
// Cyclic offsets ensure every class takes each seat exactly once per wave.
for(const [wave,level] of [1,8,14,15,19,8,19].entries())for(const [i,job] of classes.entries()){
  const seed=324000+wave*100+i, mode=wave<5?'duel':'duo';
  const line=[job,classes[(i+[1,7,13,17,21,5,11][wave])%54]];
  if(mode==='duo')line.push(classes[(i+29)%54],classes[(i+38+wave)%54]);
  const before=battle(baseline,line,mode,seed,level),after=battle(current,line,mode,seed,level);
  assert.deepEqual(after,before);
  const digest=obj=>createHash('sha256').update(JSON.stringify(obj)).digest('hex');
  matches.push({mode,seed,line,level:level+1,tick:after.tick,reason:after.reason,winner:after.outcome.winnerTeamId??after.outcome.winnerId,
    hp:after.players.map(p=>p[1]),damage:after.players.map(p=>p[2]),draws:after.calls,before:digest(before),after:digest(after)});
}
await mkdir(folder,{recursive:true});
const summary={before:baseline.SIGNATURE_META.combatVersion,after:current.SIGNATURE_META.combatVersion,
  economyVersion:current.SIGNATURE_META.economyVersion,forgeChecks,matched:matches.length,
  perClass:Object.fromEntries(['duel','duo'].map(mode=>[mode,Math.min(...classes.map(job=>
    matches.filter(m=>m.mode===mode&&m.line.includes(job)).length))])),
  ticks:matches.reduce((sum,m)=>sum+m.tick,0),mismatches:matches.filter(m=>m.before!==m.after).length};
assert.deepEqual(summary.perClass,{duel:10,duo:8});
await writeFile(folder+'/rel01.json',JSON.stringify({...summary,matches})+'\n');
console.log(summary);
