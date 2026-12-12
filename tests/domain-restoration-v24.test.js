import test from 'node:test';
import assert from 'node:assert/strict';
import {createDemoArena} from '../packages/sim/demo.js';
import {stepArena} from '../packages/sim/arena.js';
import {domainTick,domainObjectBefore,refreshDomains,domainPrepareHit} from '../packages/sim/domains.js';
import {awakeningObject} from '../packages/sim/awakening.js';
import {trackDomainObjectUpgrade,restoreDomainObject,ordinaryDomainFieldHit,domainFieldValue} from '../packages/sim/domain-restoration.js';
import {armOldestDomainSeed,resolveDomainSeed} from '../packages/sim/domain-finishers.js';
const c={emit:()=>{},nearby:()=>[]};
function fixture(id){const a=createDemoArena(id,{domain:true,level:20});a.tick=19;const [b,q]=a.balls;b.domainState.status='warning';b.domainState.warningAt=1;q.domainState.status='locked';domainTick(a,c);b.domainState.signatureRunning=true;b.awakeningState.objectCount=0;return {a,b,q};}
test('actual Lv20 seed, gravity and current lose only their temporary upgrade at expiry while ordinary lifetime survives',()=>{
 for(const [id,kind,extra]of [['seed','seed','mythicRange'],['gravity','gravity','mythicPull'],['current','watercurrent','currentPower']]){
  const {a,b}=fixture(id),props={x:b.x,y:b.y,r:40,power:.7,expires:a.tick+600,hit:new Set(),field:true};
  awakeningObject(a,b,kind,props,c);if(id!=='seed')assert.ok(props[extra]>0,id+' real upgrade');else assert.equal(props.mythicRange,undefined,'new seeds are never silently upgraded');
  const o={...props,id:'real-field',kind,owner:b,born:0};a.objects.push(o);
  if(id==='seed'){assert.equal(armOldestDomainSeed(a,b,c),true);assert.ok(o.domainSeedFinisher,'existing seed carries the actual fixed warning');}
  a.tick=b.domainState.endsAt;domainTick(a,c);domainObjectBefore(a,o,c);if(id==='seed'){assert.equal(resolveDomainSeed(a,o,c,new Set()),false);assert.equal(o.domainSeedFinisher,undefined);}
  assert.equal(o[extra],undefined,id);assert.equal(o.mythicRange,undefined);assert.equal(o.r,40);assert.equal(o.power,.7);assert.equal(o.expires,619);assert.equal(o.awakeningId,undefined);assert.equal(o.awakeningRoot,undefined);
 }
});
test('nested ordinary/domain/ultimate object layers restore the original field without rewinding motion or healing a durable part',()=>{
 const ordinary={r:7,fireIntervalScale:1,expires:900,hp:24,maxHp:24,budgetIds:['inherited']},o={...ordinary,x:80,y:90,vx:120,vy:30,domainOriginal:{r:7,fireIntervalScale:1},r:10,fireIntervalScale:.75};
 const before={...ordinary};o.greaterUntil=500;o.awakeningId='temporary';o.expires=500;o.hp=30;o.maxHp=34;trackDomainObjectUpgrade(o,before,'familiar');o.hp=12;o.x=125;o.vx=-120;
 restoreDomainObject(o);assert.equal(o.r,7);assert.equal(o.fireIntervalScale,1);assert.equal(o.greaterUntil,undefined);assert.equal(o.expires,900);assert.equal(o.hp,12);assert.equal(o.maxHp,24);assert.equal(o.x,125);assert.equal(o.vx,-120);assert.deepEqual(o.budgetIds,['inherited']);
});
test('static widened wall endpoints restore exactly, preserving the existing contacted-root set',()=>{
 const ordinary={x:80,y:50,x2:80,y2:100,r:3,expires:700},o={...ordinary,y:40,y2:110,expires:715,struck:new Set(['old'])};trackDomainObjectUpgrade(o,ordinary,'wallsegment');restoreDomainObject(o);assert.equal(o.y,50);assert.equal(o.y2,100);assert.equal(o.expires,700);assert.deepEqual([...o.struck],['old']);
});
test('an active gravity core applies only ordinary pull across the opponent half and keeps an ordinary collapse there',()=>{
 const {a,b,q}=fixture('gravity');b.domainState.side='left';q.domainState.side='right';q.domainState.status='warning';q.domainState.warningAt=1;domainTick(a,c);b.x=80;b.y=100;q.x=a.width/2+10;q.y=100;
 const o={owner:b,kind:'gravity',x:a.width/2-5,y:100,r:44.8,mythicPull:1.22,mythicRange:56.4,domainBase:{r:40,power:.7},domainRestoreKeys:['mythicPull','mythicRange'],awakeningId:b.awakeningState.id,awakeningRoot:b.awakeningState.root};
 assert.equal(domainFieldValue(a,o,q,'mythicPull',1),1);q.x=a.width/2-15;assert.equal(domainFieldValue(a,o,q,'mythicPull',1),1.22);q.x=a.width/2+10;
 const h={source:b,target:q,kind:'collapse',power:.9,awakeningId:o.awakeningId,awakeningRoot:o.awakeningRoot,...ordinaryDomainFieldHit(o,56.4,.7)};
 domainPrepareHit(a,h,o);assert.notEqual(h.cancelled,true);assert.equal(h.power,.7);assert.equal(h.domainFallback,true);
 q.x=210;const outside={...h,power:.9,awakeningRoot:o.awakeningRoot,domainFallback:false};domainPrepareHit(a,outside,o);assert.equal(outside.cancelled,true);
});
