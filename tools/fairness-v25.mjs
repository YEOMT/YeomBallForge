import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {sourceFingerprint} from './source-fingerprint.mjs';

const ids=(process.env.FAIR_PROFILES??'mace,blade,chronarch,room_surgeon,summoner,cannon,sand_regent,scrap_mech,balloon_brawler,chain,symbiote,gulper').split(',');
const count=Number(process.env.FAIR_SEEDS??100),mirrorCount=Number(process.env.FAIR_MIRROR_SEEDS??10),level=Number(process.env.FAIR_LEVEL??19);
assert.ok(Number.isInteger(count)&&count>0&&Number.isInteger(mirrorCount)&&mirrorCount>=0&&level>=18&&level<=20);
const targets=[['before',path.resolve(process.env.V25_BASELINE??'../ballforge-v2.4')],['after',path.resolve('.')]].filter(([name])=>!process.env.FAIR_VERSION||process.env.FAIR_VERSION===name);
const out=process.env.FAIR_OUT??'artifacts/fairness.json';
const aliases={'actor-A':'renamed-zulu','actor-B':'renamed-alpha'};
const wilson=(wins,n)=>{if(!n)return null;const z=1.95996398454,p=wins/n,d=1+z*z/n,c=(p+z*z/(2*n))/d,r=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/d;return [c-r,c+r];};
const canonicalId=id=>Object.entries(aliases).find(([,to])=>to===id)?.[0]??id;
function normalize(value){
 if(typeof value==='string'){for(const [from,to]of Object.entries(aliases))value=value.replaceAll(to,from);return value;}
 if(Array.isArray(value))return value.map(normalize);
 if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(k=>[normalize(k),normalize(value[k])]));
 return value;
}
function bodyState(b){return [canonicalId(b.id),b.x,b.y,b.px,b.py,b.vx,b.vy,b.kx,b.ky,b.heading,b.angle,b.r,b.hp,b.alive,b.tie,b.hero?.phase??null];}
function physicalState(a){
 const bodies=a.balls.map(bodyState).sort((p,q)=>p[0].localeCompare(q[0]));
 const objects=[...a.objects,...(a.heroProxies??[])].map(o=>[canonicalId(o.owner?.id??o.ownerId),o.kind,o.born,o.x,o.y,o.x2,o.y2,o.r,o.vx,o.vy,o.power,o.hp,o.cancelled??false]).sort((p,q)=>JSON.stringify(p).localeCompare(JSON.stringify(q)));
 return JSON.stringify([a.tick,a.inset,bodies,objects]);
}
function initialState(a){return a.balls.map(b=>({id:canonicalId(b.id),x:b.x,y:b.y,vx:b.vx,vy:b.vy,heading:b.heading,angle:b.angle,spin:b.cl.spin??null,tie:b.tie,side:b.domainState?.side??null})).sort((p,q)=>p.id.localeCompare(q.id));}
function mirrorInitialState(a){
 // This is deliberately NOT a claim of a full parity transform. Profile
 // algorithms contain fixed signed turns and handed offsets that a fixture
 // cannot invert without changing production rules. Reverse available initial
 // position/vector/angular fields, record all exceptions in the report.
 for(const b of a.balls){
  b.x=a.width-b.x;b.px=a.width-b.px;b.vx=-b.vx;b.kx=-b.kx;b.heading=Math.PI-b.heading;b.angle=Math.PI-b.angle;
  for(const cl of [b.cl,b.baseCombat])if(cl&&Number.isFinite(cl.spin))cl.spin=-cl.spin;
  if(b.hero){for(const key of ['aim','angle','guardAngle','mouthAim'])if(Number.isFinite(b.hero[key]))b.hero[key]=Math.PI-b.hero[key];if(Number.isFinite(b.hero.spin))b.hero.spin=-b.hero.spin;}
  if(b.domainState)b.domainState.side=b.domainState.side==='left'?'right':'left';
 }
}
function recorder(a){
 const eventHash=createHash('sha256'),collisionHash=createHash('sha256');let events=0,finite=true,gaps=0,last=0;
 const leftId=[...a.balls].sort((p,q)=>p.x-q.x||p.tie-q.tie)[0].id,firstId=a.balls[0].id;
 return {a,initial:initialState(a),leftId,firstId,step(stepArena){
  if(a.done)return null;stepArena(a);finite&&=a.balls.every(b=>[b.x,b.y,b.vx,b.vy,b.kx,b.ky,b.hp,b.r].every(Number.isFinite));
  const fresh=a.tickEvents??a.events.filter(e=>e.seq>last);for(const e of fresh){if(e.seq!==last+1)gaps+=Math.max(0,e.seq-last-1);last=e.seq;events++;eventHash.update(JSON.stringify(normalize(e))+'\n');}
  const physical=physicalState(a);collisionHash.update(physical+'\n');return {physical,events:JSON.stringify(normalize(fresh))};
 },finish(){
  const outcome=normalize(a.outcome??{}),winner=canonicalId(a.outcome?.winnerId??null),draw=a.outcome?.draw===true;
  const invalid=!a.done||!finite||a.eventOverflow||gaps>0||typeof a.outcome?.draw!=='boolean'||(!draw&&!a.balls.some(b=>b.id===a.outcome?.winnerId));
  return {winner,draw,reason:a.outcome?.reason??null,tieRule:a.outcome?.tieRule??null,leftWon:winner===canonicalId(leftId),firstWon:winner===canonicalId(firstId),ticks:a.tick,damage:a.balls.map(b=>({id:canonicalId(b.id),effective:b.effective,hp:b.hp})).sort((p,q)=>p.id.localeCompare(q.id)),events,eventHash:eventHash.digest('hex'),collisionHash:collisionHash.digest('hex'),outcomeHash:createHash('sha256').update(JSON.stringify(normalize({outcome,results:a.results.map(r=>({...r,id:canonicalId(r.id)})).sort((p,q)=>p.id.localeCompare(q.id))}))).digest('hex'),finite,eventGaps:gaps,invalid};
 }};
}
const report={generatedAt:new Date().toISOString(),status:'RUNNING',environment:{node:process.version,platform:process.platform,arch:process.arch},scope:'Functional deterministic shared-simulator tests during concurrent balance analysis. No CPU/latency/FPS or deployed capacity claim.',method:{profiles:ids,level,seeds:count,seedFormula:'310013 + index*7919',arrays:'Both participant arrays for every seed; paired observations are correlated, not 200 independent random seeds.',trait:'The first compatible real trait for each profile, identically selected on both participants.',idReplay:'Opposite lexicographic aliases only. Same match ID, seed, build array, initial XY/velocity/heading/weapon angle/tie. Identity tokens are mapped before hashing authoritative events and full-tick body/object physical traces.',mirror:'Separate initial-condition reflection diagnostic only: x/px/vx/kx/heading/weapon angle and exposed spin/hero aim fields plus initial domain side are reflected. Runtime fixed signed rotations, orbit additions, profile offsets and learned paths are not globally parity-transformed. Hash equality or inequality here is NOT proof of full mirror equivalence or unfair bias.',mirrorSeeds:mirrorCount,wilson:'95% binary Wilson intervals are descriptive. Swapped-array pairs are correlated; intervals must not be presented as independent-seed inference.',pass:'Functional completion/finite states/no event loss only; equality and fairness targets are separately reported, never hidden by PASS.'},versions:[],rows:[],mirrors:[]};
await fs.mkdir(path.dirname(out),{recursive:true});
for(const [version,root]of targets){
 const load=p=>import(pathToFileURL(path.join(root,p)));
 const [{createArena,stepArena},{BALL_CATALOG},{compatibleTraits}]=await Promise.all([load('packages/sim/index.js'),load('packages/content/balls.js'),load('packages/content/traits.js')]);
 const source=await sourceFingerprint(root,{directories:['packages'],excludeDirectories:['packages/replay']}),versionRow={version,root,source};report.versions.push(versionRow);
 for(const profile of ids){
  const form=BALL_CATALOG.find(f=>f.classId===profile&&f.level===level-1);assert.ok(form,`${profile} legal Lv${level} in ${version}`);
  const trait=compatibleTraits(profile)[0]?.id;assert.ok(trait,`${profile} compatible real trait`);
  const build=id=>({id,name:'Participant',classId:profile,level:level-1,ballId:form.id,path:form.path,element:form.element,traitId:trait});
  for(let i=0;i<count;i++)for(const swapped of [false,true]){
   const seed=310013+i*7919,builds=['actor-A','actor-B'].map(build);if(swapped)builds.reverse();
   const options={id:'fairness',seed,outcomePolicy:'ranking'},base=recorder(createArena(builds,options)),renamed=recorder(createArena(builds.map(b=>({...b,id:aliases[b.id]})),options));
   assert.deepEqual(base.initial,renamed.initial,'ID change must preserve every reported initial physical field');
   let firstPhysicalDifference=null,firstEventDifference=null;
   while(!base.a.done||!renamed.a.done){const a=base.step(stepArena),b=renamed.step(stepArena);if(a?.physical!==b?.physical)firstPhysicalDifference??=Math.max(base.a.tick,renamed.a.tick);if(a?.events!==b?.events)firstEventDifference??=Math.max(base.a.tick,renamed.a.tick);}
   const a=base.finish(),b=renamed.finish();
   report.rows.push({version,profile,level,trait,seed,swapped,initial:base.initial,base:a,renamed:b,equal:{outcome:a.outcomeHash===b.outcomeHash,events:a.eventHash===b.eventHash,collision:a.collisionHash===b.collisionHash},firstPhysicalDifference,firstEventDifference});
   if(!swapped&&i<mirrorCount){
    const mirrorArena=createArena(builds,options);mirrorInitialState(mirrorArena);const mirror=recorder(mirrorArena);while(!mirror.a.done)mirror.step(stepArena);report.mirrors.push({version,profile,seed,kind:'incomplete parity diagnostic; not fairness proof',initial:mirror.initial,base:a,mirrored:mirror.finish()});
   }
  }
  console.log(JSON.stringify({version,profile,pairs:count*2,completedRows:report.rows.length}));
 }
 versionRow.sourceAfter=await sourceFingerprint(root,{directories:['packages'],excludeDirectories:['packages/replay']});versionRow.sourceStable=versionRow.source.sha256===versionRow.sourceAfter.sha256;
}
const summaries=[];
for(const [version]of targets)for(const profile of [...ids,'ALL']){
 const rows=report.rows.filter(r=>r.version===version&&(profile==='ALL'||r.profile===profile)),valid=rows.filter(r=>!r.base.invalid),decisive=valid.filter(r=>!r.base.draw),leftWins=decisive.filter(r=>r.base.leftWon).length;
 summaries.push({version,profile,n:rows.length,valid:valid.length,draws:valid.length-decisive.length,decisive:decisive.length,leftWins,rightWins:decisive.length-leftWins,leftWinRate:decisive.length?leftWins/decisive.length:null,leftDescriptiveWilson95:wilson(leftWins,decisive.length),identityAWins:decisive.filter(r=>r.base.winner==='actor-A').length,arrayFirstWins:decisive.filter(r=>r.base.firstWon).length,idOutcomeEqual:rows.filter(r=>r.equal.outcome).length,idEventEqual:rows.filter(r=>r.equal.events).length,idCollisionEqual:rows.filter(r=>r.equal.collision).length,idMismatches:rows.filter(r=>!r.equal.outcome||!r.equal.events||!r.equal.collision).map(r=>({seed:r.seed,swapped:r.swapped,equal:r.equal,firstPhysicalDifference:r.firstPhysicalDifference,firstEventDifference:r.firstEventDifference}))});
}
report.summary=summaries;report.status=report.versions.every(r=>r.sourceStable)&&report.rows.every(r=>!r.base.invalid&&!r.renamed.invalid)&&report.mirrors.every(r=>!r.mirrored.invalid)?'FUNCTIONAL_COMPLETE':'FAIL';report.finishedAt=new Date().toISOString();
await fs.writeFile(out,JSON.stringify(report,null,2)+'\n');
await fs.writeFile(out.replace(/\.json$/,'.summary.json'),JSON.stringify({...report,rows:undefined,mirrors:report.mirrors.map(r=>({version:r.version,profile:r.profile,seed:r.seed,baseWinner:r.base.winner,reflectedWinner:r.mirrored.winner,baseTicks:r.base.ticks,reflectedTicks:r.mirrored.ticks})),summary:summaries.map(({idMismatches,...s})=>({...s,idMismatchCount:idMismatches.length,idMismatchExamples:idMismatches.slice(0,8)}))},null,2)+'\n');
console.log(JSON.stringify({status:report.status,out,rows:report.rows.length,mirrors:report.mirrors.length,sourceStable:report.versions.map(r=>[r.version,r.sourceStable]),summary:summaries.filter(s=>s.profile==='ALL').map(({idMismatches,...s})=>({...s,idMismatchCount:idMismatches.length}))},null,2));
if(report.status==='FAIL')process.exitCode=1;
