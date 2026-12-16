import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {SIGNATURE_AUGMENTS,SIGNATURE_RULESET} from '../packages/content/signature-v3.js';
import {createArena} from '../packages/sim/arena.js';
import {makeContext} from '../packages/sim/signature-primitives.js';
import {augmentTrigger,runAugment,signatureCooldown} from '../packages/sim/signature-augments.js';

// These 306 recipes use runAugment. Contact recipes use the real solver in v39-{normal,hidden}.test.js.
const abilities=SIGNATURE_AUGMENTS.filter(p=>p.level<20&&!p.classId.startsWith('sig_'));
const seed=300731, T=320;
const point=(x,y)=>({x,y});
const body=(id,classId,level)=>({id,classId,level,name:id,rulesetId:SIGNATURE_RULESET});
const type=p=>augmentTrigger(p.classId,p.level,p.direction);
const cooldown=p=>signatureCooldown(p.classId,p.level,p.direction);

// Isolate each card from every other upgrade. The fixture explicitly primes
// contacts, charge/cast history, replay coordinates, armor and cue bounces.
// Geometry, shields, launch, impulse, pull and object caps are the same
// implementation used during a server tick. No random combat timing needed.
function fixture(pick){
  const {classId,level,direction}=pick;
  const a=createArena([body('owner',classId,level-1),body('rival','basic',0)],{id:'card',seed});
  a.tick=T;
  const [b,e]=a.balls;
  Object.assign(b,{x:19,y:84,vx:100,vy:48,next:T+59,aim:0,angle:1.5*Math.PI,hp:b.maxHp*.4});
  Object.assign(e,{x:60,y:84,vx:120,vy:55});
  let attack={crimson:'blaze',frost:'icewave',bolt:'dash',mace:'mace',seed:'bloom',blade:'crescent',
    portal:'portal',summoner:'shadow',crystal:'shard',beam:'beam',cue_master:'hero-cue',scrap_mech:'scrap_mech',
    prism:'prism',gravity:'collapse',hourglass:'echo'}[classId];
  const m=b.sig.state.augments={
    ready:{},path:[point(52,152),point(37,136),point(36,113),point(23,93)],
    trail:[point(71,128),point(68,93)],wall:point(166,17),lastWall:point(a.width-b.r,53),
    wallAt:T-10,hit:T-112,hurt:T-64,hits:2,wound:point(71,172),lastHit:point(96,43),
    mace:T-19,prevHurt:T-120
  };
  if(level===18){
    b.sig.zone={id:'fixture-zone',x:a.width/4,y:a.height/2,left:0,right:a.width/2,rightClosed:false,
      top:0,bottom:a.height,until:T+(type(pick)==='landfall-warning'?13:type(pick)==='domain-end'?20:480)};
  }
  const key=classId+'-'+level+direction;
  switch(key){
    case 'gomu_pirate-9a':
    case 'gomu_pirate-15a':
      b.sig.state.knuckle={...point(e.x,e.y),tick:T};
      b.sig.state.prevKnuckle={...point(100,109),tick:T-92};
      break;
    case 'gomu_pirate-12c':b.sig.state.knuckle={...point(e.x,e.y),tick:T-9};break;
    case 'muhahan-9a':
    case 'muhahan-15a':b.sig.state.fold={...point(75,73),tick:T-(level===9?14:28)};break;
    case 'muhahan-9c':
    case 'muhahan-12c':b.sig.state.intercept={...point(42,87),tick:T-(level===9?0:10)};break;
    case 'mace-15a':m.slam={side:1,x:a.width-e.r,y:84,tick:T-28,opposite:false};break;
    case 'mace-9b':m.fullTurn=T;break;
    case 'mace-15b':m.secondHead=T-2;break;
    case 'cue_master-15b':m.auxHit=T-1;m.cueHit=T-7;break;
    case 'mace-12c':
    case 'gravity-12c': e.x=178;break;
    case 'mace-12b':m.mace=T-120;break;
    case 'crimson-9a':
    case 'prism-9a':m.flight={lastWallTick:T-1,wallX:0,wallY:82};break;
    case 'prism-15a':m.spectrum=[1,2,3].map(i=>({contactTick:T-i}));break;
    case 'gravity-15c':
    case 'gravity-9c':a.objects.push({id:'sat',kind:'star',owner:b,x:58,y:84,r:7,
      vx:0,vy:0,contactTick:T-1,contactX:e.x,contactY:e.y});break;
    case 'frost-9c':b.sig.lastGuardBreak={tick:T-1};break;
    case 'bolt-15c':m.dash=T-24;break;
    case 'blade-15a':m.turns=3;m.fullTurn=T;break;
    case 'portal-9b':a.objects.push({id:'trap',kind:'trapdoor',owner:b,x:e.x,y:e.y,r:22,vx:0,vy:0});break;
    case 'summoner-3c':
    case 'summoner-9c':m.souls=1;a.objects.push({id:'soul',kind:'soul',owner:b,x:b.x,y:b.y,r:7,vx:0,vy:0});break;
    case 'mace-9a':
    case 'mace-12a': e.x=a.width-e.r;m.slamSide=2;attack='wallslam';break;
    case 'crimson-15c':e.x=a.width-e.r;m.blaze=T-6;attack='bounce';break;
    case 'crimson-9c':m.hit=T-20;break;
    case 'frost-9a':m.layers=2;break;
    case 'gravity-15b':m.touch=T-7;break;
    case 'frost-18a':
    case 'frost-12b':
    case 'crystal-12c':e.x=18;m.wallCount=[1,0,0,0];break;
    case 'bolt-9a':
    case 'bolt-9c':m.dash=T-31;break;
    case 'bolt-12a':m.dash=T-37;break;
    case 'seed-12b':m.hits=1;break;
    case 'seed-15a':m.crossLine='first';m.crossAt=T-11;
      a.objects.push({id:'second',kind:'bramble',owner:b,x:66,y:84,r:7,vx:0,vy:0,contactTick:T-1,contactX:e.x,contactY:e.y});
      break;
    case 'seed-15b':m.blooms=[point(22,68),point(63,128)];break;
    case 'seed-3c':
    case 'seed-9c':
    case 'seed-15c':
      m.harvested=2;
      a.objects.push({id:'seed3',kind:'seed',leftOwner:true,owner:b,x:35,y:84,r:7,vx:0,vy:0});
      break;
    case 'portal-9c':m.hurt=T-1;break; // no projectile, one beat after a body hit
    case 'portal-12a':attack='portal-warning';b.state.portalExit=point(a.width/2,53);break;
    case 'portal-15a':m.entry=point(120,22);m.gate=T-25;break;
    case 'beam-3a':attack='beamcharge';break;
    case 'beam-9c':m.beam=T-13;break;
    case 'beam-12c':m.beam=T-18;break;
    case 'beam-12b':e.x=181;break;
    case 'scrap_mech-12b':break;
    case 'scrap_mech-3b':
    case 'scrap_mech-9b':
      b.hero.resource=1;
      a.objects.push({id:'detached',kind:'plate',owner:b,x:38,y:84,r:7,vx:0,vy:0});
      break;
    case 'scrap_mech-15b':m.losses=1;b.hero.resource=0;break;
    case 'scrap_mech-9c':b.hero.resource=0;break;
    default:if(b.hero&&classId==='scrap_mech')b.hero.resource=1;
  }
  if(classId==='cue_master'){
    const o={id:'cue1',kind:'hero-cue',owner:b,x:key==='cue_master-18a'?a.width/2-5:92,y:110,r:10,vx:-200,vy:63,bounces:level===3?1:level===9?2:3};
    a.objects.push(o);m.cueId=o.id;m.rail=3;m.cueHits=type(pick)==='tick'?0:o.bounces;
    if(key==='cue_master-9b')a.objects.push({id:'cue2',kind:'cue',owner:b,x:107,y:110,r:7,vx:166,vy:0});
  }
  if(type(pick)==='hurt')attack='body';
  if(classId==='crystal'&&[9,15].includes(level))attack='block';
  if(type(pick)==='wall')attack='bounce';
  const event={kind:type(pick),attack,tick:T,damage:15,x:e.x,y:e.y};
  const ctx=makeContext(a,b,e,{emit(){}}).select(pick);
  return {a,b,e,m,ctx,event};
}

function mechanics({a,b,e}){
  const bodyFields=o=>[o.x,o.y,o.vx,o.vy,o.kx,o.ky,o.angle,o.next,o.hp,o.slowUntil,o.slowFactor,
    o.sig.guard,o.state.portalExit?.x??0,o.state.portalExit?.y??0];
  const attrs=[...bodyFields(b),...bodyFields(e),...a.objects.flatMap(o=>[o.vx,o.vy])];
  assert.ok(attrs.every(Number.isFinite));
  const shapes=a.sig.objects.map(o=>{
    assert.ok([o.x,o.y,o.vx,o.vy,o.r,o.from,o.expires,o.damage].every(Number.isFinite));
    assert.ok(o.from<o.expires&&(o.damage>0||['vine-bud','concentrate','hourmark','corepull'].includes(o.kind))&&o.owner===b);
    return [o.x,o.y,o.x2,o.y2,o.vx,o.vy,o.r,o.from,o.expires,o.damage,o.orbit,o.spin,
      o.knockback,o.pull,o.slow,o.interval,o.bounces,o.homing,o.pierce,o.follow];
  });
  return {attrs,shapes};
}

function one(pick){
  const fixtureScene=fixture(pick);
  const {a,ctx,event}=fixtureScene;
  const before=mechanics(fixtureScene);
  const applied=runAugment(ctx,pick,event);
  const after=mechanics(fixtureScene);
  assert.equal(applied,true,pick.id+' missing trigger');
  assert.notDeepEqual(after,before,pick.id+' did not change authoritative state');
  assert.ok(a.sig.objects.every(o=>o.abilityId===pick.id&&o.root===ctx.root));
  assert.equal(runAugment(ctx,pick,event),false,pick.id+' duplicate activation');
  const summary={id:pick.id,summary:pick.summary,trigger:event.kind,
    ...(['skill','hurt','hit','enemy-wall','wall','slam'].includes(event.kind)?{attack:event.attack}:{}),
    cooldownTicks:cooldown(pick),ok:applied,owner:[before.attrs[0],before.attrs[1]],target:[before.attrs[14],before.attrs[15]],
    changed:after.attrs.flatMap((v,i)=>v!==before.attrs[i]?[{i,from:before.attrs[i],to:v}]:[]),
    spawned:a.sig.objects.map(o=>[o.kind,o.r,o.damage,o.from-T,o.expires-o.from])};
  assert.ok(Number.isSafeInteger(summary.cooldownTicks)&&summary.cooldownTicks>0);
  const control=fixture(pick);
  assert.deepEqual(mechanics(control),before);
  control.b.level--;
  assert.equal(runAugment(control.ctx,pick,control.event),false,pick.id+' active under level');
  control.b.level++;
  assert.deepEqual(mechanics(control),before);
  assert.equal(runAugment(control.ctx,pick,control.event),true);
  assert.deepEqual(mechanics(control),after,pick.id+' not repeatable');
  return summary;
}
export function verifyAugments(){
  const rows=[],errors=[];
  for(const pick of abilities){
    try{rows.push(one(pick));}catch(e){errors.push(pick.id+' '+e.message.slice(0,140));}
  }
  assert.deepEqual(errors,[]);
  assert.equal(rows.length,306);
  assert.equal(new Set(rows.map(row=>row.id)).size,306);
  return {seed,tick:T,count:rows.length,scope:'Isolated event fixtures. Every card is run alone, then below its gate, then enabled again using the same setup. Actual physical state/geometry is compared before and after. No timing or activation rate claims.',
    changedIndex:'0..13 owner, 14..27 target, followed by pairs of object velocity components',
    fields:'x y vx vy kx ky angle next hp slowUntil slowFactor guard exitX exitY',
    spawnedFields:'kind radius flatDamage delayTicks activeTicks',rows};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const report=verifyAugments();
  await mkdir('docs/evidence-v3.4',{recursive:true});
  await writeFile('docs/evidence-v3.4/augments.json',JSON.stringify(report,null,2)+'\n');
  console.log('PASS',report.count,'isolated card fixtures');
}
