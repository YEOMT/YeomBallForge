// Skill/constraint instrumentation. Seeded native duels, not a win-rate grid.
// node tools/six-telemetry-v311.mjs [output-directory]
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {SIGNATURE_CLASSES,SIGNATURE_META} from '../packages/content/signature-v3.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';

const directory=process.argv[2]??'docs/evidence-v3.11.0/telemetry';
const all=Object.keys(SIGNATURE_CLASSES);
const ids=['sig_bomb_reborn','sig_current','sig_dice','sig_mason','sig_pendulum','sig_sporearmor'];
const range=n=>Array.from({length:n},(_,i)=>i);
const plans=['abcabc','babbac','cabcba','aaaaaa','bbbbbb','cccccc'];
const zero=()=>range(6).fill(0);
const fraction=(n,d)=>d?+(n/d).toFixed(5):null;
const increment=(obj,k)=>obj[k]=(obj[k]??0)+1;
const ceilUpdate=(obj,k,n)=>obj[k]=Math.max(obj[k]??0,n);
const hash=createHash('sha256');
const started=performance.now(),cpu=process.cpuUsage();
const rows=[],elapsed=[],rootsCSV=[],timeouts=[];
const classes=Object.fromEntries(ids.map(id=>[id,{matches:0,ko:0,noContact:0,zeroSkillHits:0,
  ultimateUses:0,skills:{},hits:{},damage:{}}]));
const bomb={cancelBeforeFirst:0,peakRawPerRoot:0,peakActualPerRoot:0,roots:0,single:0,double:0,overBudget:0};
const current={bothPaid:0,onlyReturnPaid:0,onlyOutPaid:0,unpaid:0,maxObjectLife:0,launched:0,missed:0};
const dice={natural:zero(),commitments:zero(),released:zero(),hits:zero(),hpLost:zero(),
  wonWhenUsed:zero(),forced:0,held:0,twins:0,rerolls:0};
const mason={actualBodyWallCollision:0,projectileWallHit:0,ownerHit:0,protectedPassage:0,
  terminalInstalls:0,overlapSpawn:0,maxStuckTicks:0,duplicateWallDamage:0,actorInWall:0,arenaExit:0};
const pendulum={lengthErrorMax:0,thetaBounds:[0,0],peakTangentialSpeed:0,
  arcContacts:0,central:0,teleportLikeCorrection:0,wallExit:0,zoneCastingWhenAnchorOutside:0,
  maxStep:0,anchorChanges:0,reverse:0};
const spore={directHitBlocked:0,cloudContact:0,dotApplied:0,dotRoots:0,maxDOTRawPerRoot:0,
  maxDOTActualPerRoot:0,poisonStackCap:0,cloudCap:0,poisonAfterKO:0,selfProc:0,
  fireMatchup:{matches:0,wins:0},recoveryStall:0,direct:0,body:0,overBudget:0};
const summary={node:process.version,version:SIGNATURE_META,classes,bomb,current,dice,mason,pendulum,spore,
  faults:{illegalHP:0,nonfinite:0,eventOverflow:0,budget:0,nonterminal:0},rssPeak:0};
function wallGap(w,b,x,y){
  const d=Math.max(-w.length/2,Math.min(w.length/2,(x-w.x)*w.tx+(y-w.y)*w.ty));
  return Math.hypot(x-w.x-d*w.tx,y-w.y-d*w.ty)-b.r-w.thickness/2;
}
function pendingWalls(a,b){
  // Sample before the movement step. A wall can be installed and win a KO
  // on this same tick, clearing the live array before a post-step reader.
  return a.mason311.filter(w=>w.ownerId===b.id&&w.activeTick===a.tick+1).map(w=>{
    const edge=Math.min(w.ax,w.ay,w.bx,w.by,a.width-w.ax,a.height-w.ay,a.width-w.bx,a.height-w.by)-w.thickness/2;
    return {w,passage:edge>=2*Math.max(...a.balls.map(o=>o.r))+8-1e-7,
      overlap:a.balls.some(o=>wallGap(w,o,o.x,o.y)<-1e-6)};
  });
}
function walls(a,b,stuck){
  for(const w of a.mason311){
    if(!w.active||w.ownerId!==b.id)continue;
    for(const o of a.balls){
      const key=o.id+'/'+w.wallId;
      if(wallGap(w,o,o.x,o.y)<-1e-6){
        mason.actorInWall++;
        ceilUpdate(mason,'maxStuckTicks',increment(stuck,key));
      }else stuck[key]=0;
    }
  }
}
function arc(a,b,prev){
  const p=b.sig.state.pendulum,v=Math.abs(p.speed);
  if(p.motion==='swing'){
    ceilUpdate(pendulum,'lengthErrorMax',Math.abs(Math.hypot(b.x-p.ax,b.y-p.ay)-p.L));
    pendulum.thetaBounds[0]=Math.min(pendulum.thetaBounds[0],p.theta);
    pendulum.thetaBounds[1]=Math.max(pendulum.thetaBounds[1],p.theta);
    ceilUpdate(pendulum,'peakTangentialSpeed',v);
    if(prev.speed*p.speed<0)pendulum.reverse++;
  }
  if(prev.ax!==p.ax||prev.ay!==p.ay)pendulum.anchorChanges++;
  const step=Math.hypot(b.x-prev.x,b.y-prev.y);
  ceilUpdate(pendulum,'maxStep',step);
  if(step>p.L*(p.cap/60+.018)+1e-6)pendulum.teleportLikeCorrection++;
  prev.x=b.x;prev.y=b.y;prev.speed=p.motion==='swing'?p.speed:0;
  if(a.tick%6===0||a.done)hash.update(JSON.stringify(arenaSnapshot(a,{sinceTick:a.tick-6})));
}
function trackEvent(a,b,e,k,st,meta){
  if(e.sourceId!==b.id)return;
  if(e.kind==='transcend'&&e.type==='signature')st.ultimateUses++;
  const id=e.rootAttackId;
  if(e.type==='hit'&&e.damage>0){
    if(e.bodyContact)meta.contact=true;
    if(e.kind.includes('311-')){
      increment(st.hits,e.kind);
      st.damage[e.kind]=(st.damage[e.kind]??0)+e.damage;
      meta.hits++;
    }
    if(e.kind==='current311-out')meta.leg.set(id,(meta.leg.get(id)??0)|1);
    if(e.kind==='current311-back')meta.leg.set(id,(meta.leg.get(id)??0)|2);
    if(e.kind==='mason311-impact')increment(meta.impacts,id);
    return;
  }
  if(e.type!=='skill')return;
  increment(st.skills,e.kind);
  switch(e.kind){
    case 'dice311-roll':
      if(meta.rolled&&meta.rolled.awaiting)dice.rerolls++;
      meta.rolled={awaiting:true,face:e.face,second:e.second};
      dice.commitments[e.face-1]++;
      if(e.second)dice.commitments[e.second-1]++;
      break;
    case 'dice311-release':
      assert.equal(meta.rolled.face,e.face);
      assert.equal(meta.rolled.second,e.second);
      assert.ok(meta.rolled.awaiting);
      meta.rolled.awaiting=false;
      dice.released[e.face-1]++;meta.used[e.face-1]++;
      if(e.second){dice.released[e.second-1]++;meta.used[e.second-1]++;}
      break;
    case 'mason311-installed':{
      increment(meta.installed,id);
      const site=meta.sites.find(({w})=>w.sourceRoot===id&&Math.hypot(w.x-e.x,w.y-e.y)<.1);
      assert.ok(site,'same-tick activation record');
      if(site.passage)mason.protectedPassage++;
      if(site.overlap)mason.overlapSpawn++;
      if(a.done)mason.terminalInstalls++;
      break;
    }
    case 'mason311-body':
      mason.actualBodyWallCollision++;
      if(e.ownerHit)mason.ownerHit++;
      break;
    case 'mason311-projectile':mason.projectileWallHit++;break;
    case 'pendulum311-contact':
      pendulum.arcContacts++;
      meta.contact=true;
      if(e.central)pendulum.central++;
      break;
    case 'spore311-guard':spore.directHitBlocked+=e.blocked;break;
    case 'spore311-mark':spore.cloudContact++;break;
    case 'spore311-cloud':
      if(e.trigger==='direct'||e.trigger==='body')spore[e.trigger]++;
      const fromHit=a.tickEvents.some(h=>h.type==='hit'&&h.damage>0&&
        (e.trigger==='body'?h.sourceId===b.id&&h.kind==='body':
          h.targetId===b.id&&h.sourceId===b.sig.enemy.id&&!h.kind.startsWith('spore311-')));
      if(!fromHit)spore.selfProc++;
      break;
  }
}
function duel(k,index,lv){
  const id=ids[k],other=all[index%all.length];
  const seed=31170000+10000*k+100*index+lv;
  const side=index%2;
  const builds=[id,other].map((classId,i)=>{
    const j=index+i*3+k;
    const path=plans[j%plans.length]+'abc'[(j+lv)%3];
    return {...signaturePreset(classId,Math.min(19,lv-1),path,'ab'[j%2],
      Math.max(0,lv-20),lv===23?'abc'[(j+1)%3]:null),id:i?'rival':'owner',name:classId};
  });
  const t0=performance.now();
  const a=createArena(side?builds.reverse():builds,{seed,id:'six-'+seed,mode:'duel',outcomePolicy:'ranking',limitTicks:2400});
  const b=a.balls[side],state=b.sig.state,st=classes[id];
  const prev={...state.pendulum,x:b.x,y:b.y};
  const installed={},stuck={},meta={installed,leg:new Map(),hits:0,used:zero(),impacts:{},contact:false};
  const roots=new Map();
  a.traceContactDamage=h=>{
    if(h.used>h.limit+1e-6||h.skillSpent>h.skillAllocated+1e-6)summary.faults.budget++;
    if(h.source!==b.id||!['bomb311-blast','spore311-dot'].includes(h.kind))return;
    const root=roots.get(h.id)??{n:0,amount:0,raw:0,limit:h.skillAllocated};
    root.n++;root.amount+=h.actualHpLost;root.raw+=h.rawBeforeModifiers;
    roots.set(h.id,root);
  };
  let maxLife=0;
  while(!a.done&&a.tick<2400){
    if(k===3)meta.sites=pendingWalls(a,b);
    stepArena(a);
    for(const o of a.balls){
      if(!Number.isFinite(o.x+o.y+o.hp+o.vx+o.vy))summary.faults.nonfinite++;
      if(o.hp<0||o.hp>o.maxHp+1e-6)summary.faults.illegalHP++;
      if(o.x<o.r-1e-6||o.y<o.r-1e-6||o.x>a.width-o.r+1e-6||o.y>a.height-o.r+1e-6){
        if(k===3)mason.arenaExit++;
        if(k===4&&o===b)pendulum.wallExit++;
      }
    }
    if(k===1&&state.current311.cast)maxLife=Math.max(maxLife,a.tick-state.current311.cast.started);
    if(k===3)walls(a,b,stuck);
    if(k===4){
      arc(a,b,prev);
      if(b.sig.zone&&b.sig.releasedAt===a.tick&&!b.sig.adapter.zone({x:prev.ax,y:prev.ay}))
        pendulum.zoneCastingWhenAnchorOutside++;
    }
    if(k===5){
      ceilUpdate(spore,'poisonStackCap',state.spore.marks.length);
      ceilUpdate(spore,'cloudCap',state.spore.clouds.length);
    }
    for(const e of a.tickEvents)trackEvent(a,b,e,k,st,meta);
  }
  const ms=performance.now()-t0;
  elapsed.push(ms);
  if(!a.done||!a.outcome)summary.faults.nonterminal++;
  if(a.eventOverflow)summary.faults.eventOverflow++;
  const won=a.outcome.winnerId===b.id,ko=a.outcome.reason==='ko';
  st.matches++;st.ko+=Number(ko);st.noContact+=Number(!meta.contact);
  st.zeroSkillHits+=Number(!meta.hits);
  if(a.tick===2400)timeouts.push(ms);
  for(const [key,r] of roots)rootsCSV.push([seed,id,key,r.n,r.limit,r.raw,r.amount].join(','));
  if(k===0||k===1){
    const out=k===0?bomb:current;
    const stats=(k===0?state.bomb311:state.current311).stats;
    for(const [name,v] of Object.entries(stats)){
      if(name==='maxObjectLife')ceilUpdate(out,name,Math.max(maxLife,v));
      else out[name]=(out[name]??0)+v;
    }
  }
  if(k===0){
    if(ko)bomb.cancelBeforeFirst+=state.bomb311.stats.attached-state.bomb311.stats.fused;
    for(const r of roots.values()){
      bomb.roots++;
      if(r.n===2)bomb.double++;
      if(r.n===1)bomb.single++;
      if(r.n>2||r.raw>r.limit+1e-6)bomb.overBudget++;
      ceilUpdate(bomb,'peakRawPerRoot',r.raw);
      ceilUpdate(bomb,'peakActualPerRoot',r.amount);
    }
  }
  if(k===1){
    for(const mask of meta.leg.values())current[['','onlyOutPaid','onlyReturnPaid','bothPaid'][mask]]++;
    current.unpaid+=state.current311.stats.launched-meta.leg.size;
  }
  if(k===2){
    const d=state.dice311.stats;
    for(const i of range(6)){
      dice.natural[i]+=d.rolls[i];dice.hits[i]+=d.hits[i];
      dice.hpLost[i]+=d.damage[i];
      if(won)dice.wonWhenUsed[i]+=meta.used[i];
    }
    for(const key of ['forced','held','twins'])dice[key]+=d[key];
  }
  if(k===3){
    for(const [root,n] of Object.entries(meta.impacts))
      if(n>(installed[root]??0))mason.duplicateWallDamage++;
  }
  if(k===5){
    if(other==='crimson'){spore.fireMatchup.matches++;spore.fireMatchup.wins+=Number(won);}
    if(!ko)spore.recoveryStall++;
    if(state.spore.marks.length||state.spore.clouds.length)spore.poisonAfterKO++;
    for(const r of roots.values()){
      spore.dotRoots++;spore.dotApplied+=r.n;
      if(r.raw>r.limit+1e-6)spore.overBudget++;
      ceilUpdate(spore,'maxDOTRawPerRoot',r.raw);
      ceilUpdate(spore,'maxDOTActualPerRoot',r.amount);
    }
  }
  ceilUpdate(summary,'rssPeak',process.memoryUsage.rss());
  rows.push([seed,id,other,lv,side,Number(won),Number(ko),a.tick,Number(meta.contact),meta.hits,
    roots.size,Array.from(roots.values(),r=>r.n).join('|'),ms.toFixed(3)].join(','));
}
for(let k=0;k<ids.length;k++){
  for(let i=0;i<all.length;i++)for(const lv of [10,16,20,23])duel(k,i,lv);
  for(let i=0;i<4;i++)for(const lv of [2,21,22])duel(k,all.length+i,lv);
}
elapsed.sort((x,y)=>x-y);
timeouts.sort((x,y)=>x-y);
function timing(list){
  const result={n:list.length};
  for(const p of [50,95,99])result['p'+p]=list.length?+list[Math.ceil(list.length*p/100)-1].toFixed(3):null;
  return result;
}
const used=process.cpuUsage(cpu);
summary.performance={sampleSize:elapsed.length,duelMs:timing(elapsed),limitTickMs:timing(timeouts),
  cpuMs:(used.user+used.system)/1000,elapsedMs:Math.round(performance.now()-started)};
pendulum.pendulumReplayHash=hash.digest('hex');
pendulum.arcContactRate=fraction(pendulum.central,pendulum.arcContacts);
pendulum.noContactMatchRate=fraction(classes.sig_pendulum.noContact,classes.sig_pendulum.matches);
dice.faceReport=range(6).map(i=>({face:i+1,hitRate:fraction(dice.hits[i],dice.released[i]),
  meanDamagePerUse:fraction(dice.hpLost[i],dice.released[i]),
  winRatePerUse:fraction(dice.wonWhenUsed[i],dice.released[i])}));
bomb.detonationRate=fraction(bomb.fused,bomb.attached);
bomb.settledAfterKOCancellation=fraction(bomb.fused,bomb.attached-bomb.cancelBeforeFirst);
spore.sporeSpawnFromDirectOnly=!spore.selfProc;
mkdirSync(directory,{recursive:true});
writeFileSync(directory+'/summary.json',JSON.stringify(summary,null,2)+'\n');
writeFileSync(directory+'/roots.csv',['seed,owner,attackRoot,components,skillLimit,rawBeforeModifiers,actualHpLost',...rootsCSV].join('\n')+'\n');
writeFileSync(directory+'/cases.csv',['seed,owner,opponent,level,side,won,ko,ticks,bodyContact,paidSkillHits,bombOrPoisonRoots,hitsPerRoot,ms',...rows].join('\n')+'\n');
console.log(summary.performance,summary.faults);
assert.equal(rows.length,840);
assert.ok(Object.values(summary.faults).every(v=>v===0));
assert.ok(bomb.fused>0&&!bomb.overBudget);
assert.ok(current.outgoingHit>0&&current.returnHit>0&&current.maxObjectLife<=116);
assert.ok(!dice.rerolls&&dice.hits.every(n=>n>0));
assert.equal(mason.protectedPassage,classes.sig_mason.skills['mason311-installed']);
assert.ok(!mason.overlapSpawn&&!mason.arenaExit&&!mason.duplicateWallDamage&&mason.maxStuckTicks<3);
assert.ok(pendulum.lengthErrorMax<1e-6&&!pendulum.teleportLikeCorrection&&!pendulum.wallExit&&!pendulum.anchorChanges);
assert.ok(!spore.selfProc&&!spore.poisonAfterKO&&!spore.overBudget&&spore.cloudCap<=2&&spore.poisonStackCap<=2);
