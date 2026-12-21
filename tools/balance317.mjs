// Reproduce the packaged match schedule. Writes compact, restartable, per-side measurements.
import {Worker,isMainThread,parentPort} from 'node:worker_threads';
import {mkdirSync,writeFileSync,existsSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {createArena,stepArena} from '../packages/sim/arena.js';
import {resolveCast} from '../packages/sim/attack-names.js';
import {fixtures,ids,swap,builds} from './fixtures317.mjs';
const aim=[
'blaze','icewave','dash','wallslam','bloom','crescent','portalstrike','shadow','shard','beam',
'hero-cue','scrap_mech','white-light','collapse','echo','signature-knuckle','signature-boundary',
'brawler-fist','taichi-counter','rail-ram','body','wallslam','balloon-contact','wallslam','phi-complete','vampire-heal',
'bomb311-blast','current311-back','dice311-release','mason311-impact','pendulum-max','spore311-dot','shadow-fuse',
'pantry-complete','scope-shot','heat-release','fencing-touch','eclosion-open','polarity-switch','paint-print','potential-discharge','meteor-front','daesong-heavy','slot-paid','golden-goal'];
function activated(i,e){
  if(i===16)return /fold|repel|gap|ward/.test(e.kind)&&e.type==='hit'&&e.damage>0;
  if(i===11)return /robot|scrap|mech|drone|pulse|lazer|laser|rocket/.test(e.kind)&&e.type==='hit'&&e.damage>0;
  if(i===35)return e.reward317==='heat'&&e.damage>0;
  if(i===7)return e.reward317==='chain'&&e.damage>0;
  if(i===29)return e.reward317==='crack'&&e.damage>0;
  if(i===15)return e.type==='hit'&&/knuckle|piston|gomu|giant/.test(e.kind)&&e.damage>0;
  if(aim[i]!==e.kind)return false;
  if(i===43)return e.grade==='triple'||e.grade==='jackpot';
  if(i===36)return e.second;
  if(i===25)return e.healing>0;
  if(i===44||i===32||i===12||i===38||i===30||i===28||i===24||i===33||i===37)return e.type!=='hit';
  if(e.type!=='hit'||!(e.damage>0))return false;
  return i===17?e.final&&e.paidIndex===e.comboIndex:i===10?e.cushions>=3:i===27?e.reward317==='return':true;
}
const add=(s,k,x=1)=>s[k]=(s[k]??0)+x;
const round=n=>Math.round(n*100)/100;
function run(job,group,team,flip){
  const duo=team.length===4;
  const a=createArena(team,{id:'audit',mode:duo?'duo':'duel',duoParty:duo&&group!=='BW',seed:job.seed,
    outcomePolicy:'ranking',limitTicks:2400});
  const rows=a.balls.map(b=>({i:ids.indexOf(b.classId),idx:job.p[Number(b.id[1])][1],
    win:0,damage:0,skill:0,land:0,opportunities:0,at:0,kinds:{},cue:{},bonus:0}));
  const player=Object.fromEntries(a.balls.map((b,j)=>[b.id,rows[j]]));
  const last={};
  // The independent run also measures which announced casts share their
  // authoritative root with damage. A matching name alone is insufficient.
  const ledgers=job.seed>=100000000?rows.map(()=>({released:new Set(),landed:new Set()})):null;
  const byOwner=ledgers&&Object.fromEntries(a.balls.map((b,j)=>[b.id,ledgers[j]]));
  const arm=a.balls.find(b=>b.classId==='sig_pure_basic');
  const pend=a.balls.find(b=>b.classId==='sig_pendulum');
  let maxEvents=0;
  a.traceHit317=(h,amount)=>{
    const b=h.source,t=h.target;if(!b||b===t||amount<=0)return;
    if(duo&&b.teamId===t.teamId)throw Error('friendly hit '+job.seed);
    const s=player[b.id];last[t.id]=[b.id,h.kind];
    s.damage+=amount;
    const ratio=h.signatureBody?Math.min(1,(h.signatureDirect??0)/(b.atk*h.power||1)):h.channel==='body'||h.kind==='body'?0:1;
    s.skill+=amount*ratio;
    if(h.reward317)s.bonus+=amount;
    if(ratio>0)s.land++;
    add(s.kinds,h.kind,amount);
    if(s.at){s.first??=a.tick;add(s,'after');}
    if(h.blocked)add(s,'guarded');
    if(h.diceFace)add(s.cue,'hit'+h.diceFace);
    if(s.i===32&&h.kind==='body'&&b.sig.state.shadow?.state==='fusion')s.fused=true;
    if(s.i===38&&b.sig.state.v314?.form==='attack')s.aggressive=true;
  };
  while(!a.done){
    stepArena(a);
    if(a.eventOverflow||a.tick>2400)throw Error('overflow '+job.seed);
    maxEvents=Math.max(maxEvents,a.tickEvents.length);
    if(arm?.alive&&arm.armor)add(player[arm.id],'arm');
    if(pend?.alive&&pend.sig.state.pendulum?.maxUntil>a.tick)add(player[pend.id],'arm');
    for(const e of a.tickEvents){
      const r=player[e.sourceId];if(!r)continue;
      const i=r.i,b=a.index.get(e.sourceId);
      if(ledgers&&e.rootAttackId){
        const ledger=byOwner[e.sourceId];
        if(e.type==='hit'){
          if(e.damage>0&&e.kind!=='body')ledger.landed.add(e.rootAttackId);
        }else if(resolveCast(e,team)||['shot','field'].includes(e.type))
          ledger.released.add(e.rootAttackId);
      }
      if(e.type==='skill'||e.type==='signature'&&e.kind==='transcend')add(r.cue,e.kind);
      if(e.type==='skill'||e.type==='spawn')r.opportunities++;
      if(e.type==='hit'&&e.damage>0&&e.reward317)add(r.cue,'paid-'+e.reward317);
      if(e.type==='skill'){
        if(e.kind==='slot-paid'){
          add(r.cue,'natural-'+e.natural);add(r.cue,'result-'+e.grade);
          if(e.grade==='triple')add(r.cue,'triple-'+e.prize);
        }
        if(e.kind==='pantry-pick')r.pantry=e.count;
        if(e.kind==='eclosion-graze'&&e.large)add(r.cue,'large');
        if(e.kind==='dice311-roll')add(r.cue,'roll'+e.face);
        if(e.kind==='scope-preview')add(r.cue,'plan-'+e.plan);
        if(e.kind==='scope-shot')add(r.cue,'shot-'+(e.reason||'clear'));
      }
      if(activated(i,e)){
        add(r,'count');if(r.at)continue;
        r.at=a.tick;r.hp=round(b.hp/b.maxHp*100);
        const foes=duo?b.foes:[b.sig.enemy];
        r.behind=foes.some(t=>t.alive&&t.hp/t.maxHp>b.hp/b.maxHp);
      }
    }
  }
  const out=a.outcome;
  if(!out?.winnerId||!a.balls.every(b=>[b.x,b.y,b.hp,b.vx,b.vy].every(Number.isFinite)))throw Error('invalid '+job.seed);
  for(const [j,b] of a.balls.entries()){
    const r=rows[j];
    if(ledgers){
      const {released,landed}=ledgers[j];
      r.releases=released.size;
      r.connected=[...released].filter(root=>landed.has(root)).length;
    }
    r.win=+(b.rank===1);r.left=round(b.hp);r.kills=b.kills;r.damage=round(r.damage);r.skill=round(r.skill);r.bonus=round(r.bonus);
    r.alive=b.elimTick||a.tick;
    for(const k of Object.keys(r.kinds))r.kinds[k]=round(r.kinds[k]);
    if(b.classId==='sig_golden'){
      r.goals=duo?b.totalGoals:out.goals?.[b.id]??0;
      r.outs=b.goalEliminations??0;
    }
    if(!b.alive&&last[b.id]&&b.elimination!=='golden_out'){
      const [src,k]=last[b.id];add(player[src].cue,'last-'+k);
    }
  }
  return {g:group,L:job.L,seed:job.seed,flip,t:a.tick,reason:out.reason,maxEvents,rows};
}

if(isMainThread){
  const [output,groups='duel,A,B,BW',workers='8',filter='',stride='1']=process.argv.slice(2);
  mkdirSync(output,{recursive:true});
  const tasks=[];
  for(const group of groups.split(',')){
    const hold=group.startsWith('new-'),check=group.startsWith('check-'),g=group.replace(/^(new|check)-/,'');
    const targets=filter.replace(/^!/,'').split(',');
    const jobs=[...fixtures(g,hold,check)].filter(job=>!filter||job.p.some(([i])=>targets.includes(ids[i]))!==filter.startsWith('!'))
      .filter(job=>(!check||job.k%6===0)&&job.k%Number(stride)===0);
    for(let j=0;j<jobs.length;j+=48)tasks.push({g,jobs:jobs.slice(j,j+48),key:group+'-'+j});
  }
  if(process.env.PRIORITY){
    const focus=process.env.PRIORITY.split(',');
    const score=t=>t.jobs.reduce((n,job)=>n+job.p.some(([i])=>focus.includes(ids[i])),0);
    tasks.sort((a,b)=>score(b)-score(a));
  }
  const start=Date.now(),total=tasks.reduce((s,t)=>s+t.jobs.length*2,0);
  let finished=0,index=0,done=0;
  function dispatch(w){
    while(index<tasks.length){
      const task=tasks[index++],file=output+'/'+task.key+'.json.gz';
      if(existsSync(file)){finished+=task.jobs.length*2;continue;}
      w.postMessage({...task,file});
      return;
    }
    w.terminate();
  }
  for(let i=0;i<Math.min(+workers,tasks.length);i++){
    const w=new Worker(new URL(import.meta.url));
    w.on('message',n=>{
      finished+=n;
      if(++done%10===1||finished===total)console.log(finished+'/'+total,'matches',Math.round((Date.now()-start)/1000)+'s');
      dispatch(w);
    });
    dispatch(w);
  }
}else parentPort.on('message',({g,jobs,file})=>{
  const results=[];
  for(const job of jobs){
    const players=builds(job);
    results.push(run(job,g,players,0),run(job,g,swap(players),1));
  }
  writeFileSync(file,gzipSync(JSON.stringify(results),{level:1}));
  parentPort.postMessage(results.length);
});
