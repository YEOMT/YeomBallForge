import test from 'node:test';
import assert from 'node:assert/strict';
import {createArena,stepArena} from '../packages/sim/arena.js';
import {BALL_CATALOG} from '../packages/content/balls.js';
const form=id=>{const f=BALL_CATALOG.find(x=>x.classId===id&&x.tier===(id==='basic'?19:5));return {...f,ballId:f.id,name:id};};
function scene(id,foe='basic'){const a=createArena([{...form(id),id:'owner'},{...form(foe),id:'foe'}],{seed:2300});for(const b of a.balls){b.next=9999;b.cl.speed=0;b.cl.bodyPower=0;b.hp=b.maxHp=10000;}pose(a.balls[0],40,100);pose(a.balls[1],170,100);return a;}
function pose(b,x,y){Object.assign(b,{x,y,px:x,py:y,vx:0,vy:0,kx:0,ky:0});}
function step(a,n=1){for(let i=0;i<n;i++)stepArena(a);}
const hits=(a,kind)=>a.events.filter(e=>e.type==='hit'&&e.kind===kind&&e.damage>0);
test('wall rebound needs a real armed enemy collision and cannot farm repeat collisions or hurt its owner',()=>{
 const a=scene('mason'),[b,q]=a.balls,wall={id:'wall',kind:'wallsegment',field:true,owner:b,x:100,y:70,x2:100,y2:130,r:3,armAt:3,expires:120,born:-1};a.objects.push(wall);pose(q,98,100);step(a);assert.equal(hits(a,'wall-rebound').length,0);step(a,2);assert.equal(hits(a,'wall-rebound').length,1);
 const hp=q.hp;pose(q,98,100);step(a);assert.equal(q.hp,hp);pose(b,98,100);pose(q,220,100);step(a);assert.equal(b.hp,b.maxHp);assert.equal(hits(a,'wall-rebound').length,1);
});
test('current release follows an actual bend, has an escape window and never repeatedly charges a stationary occupant',()=>{
 const run=escape=>{const a=scene('current'),[b,q]=a.balls;const flow={id:'flow',kind:'watercurrent',field:true,owner:b,x:130,y:100,r:65,angle:0,expires:120,born:-1};a.objects.push(flow);pose(q,130,100);q.cl.speed=20;q.vy=20;step(a);assert.ok(a.events.some(e=>e.kind==='current-release-charge'));assert.equal(hits(a,'current-release').length,0);if(escape)pose(q,250,180);step(a,18);return {a,flow};};
 const hit=run(false);assert.equal(hits(hit.a,'current-release').length,1);assert.equal(hit.flow.releases.length,1);step(hit.a,12);assert.equal(hits(hit.a,'current-release').length,1);assert.equal(hits(run(true).a,'current-release').length,0);
 const a=scene('current'),[b,q]=a.balls;pose(q,130,100);q.cl.speed=20;q.vx=20;a.objects.push({id:'collinear',kind:'watercurrent',field:true,owner:b,x:130,y:100,r:65,angle:0,born:-1,expires:120});step(a,5);assert.equal(a.events.filter(e=>e.kind==='current-release-charge').length,0);
});
test('decoy retaliation requires positive interception and fires once after its fixed telegraph even when the decoy breaks',()=>{
 const a=scene('decoy'),[b,q]=a.balls,clone={id:'clone',kind:'decoy',field:true,owner:b,x:120,y:100,r:12,hp:8,maxHp:8,expires:200,born:-1};a.objects.push(clone);
 step(a,2);assert.equal(b.state.mirrorReturns,undefined);
 a.objects.push({id:'shot',kind:'fixture',field:false,owner:q,x:120,y:100,r:5,vx:-200,vy:0,power:1,born:-1,expires:80,hit:new Set(),maxTargets:1,reflected:0});step(a);assert.equal(a.objects.includes(clone),false);assert.equal(a.events.find(e=>e.kind==='decoy'&&e.type==='block').blocked,8);assert.equal(b.state.mirrorReturns.length,1);assert.equal(a.objects.filter(o=>o.kind==='mirror-return').length,0);
 pose(q,220,160);step(a,17);assert.equal(a.objects.filter(o=>o.kind==='mirror-return').length,0);step(a);const shot=a.objects.find(o=>o.kind==='mirror-return');assert.ok(shot);assert.ok(Math.abs(shot.vy)<1e-6,'aim stays at intercepted attacker location');step(a,10);assert.equal(b.state.mirrorReturns.length,0);assert.equal(a.events.filter(e=>e.type==='shot'&&e.kind==='mirror-return').length,1);assert.equal(a.balls.length,2);
});
test('unsupported mimic opponents get a weak honest fallback without charging successful-copy evolution',()=>{
 const a=scene('mimic','summoner'),[b,q]=a.balls;b.next=0;step(a);const shot=a.objects.find(o=>o.kind==='memory-bolt');assert.ok(shot);assert.equal(b.state.copied,null);assert.equal(shot.power,b.cl.fallbackPower);pose(q,shot.x+12,shot.y);step(a);assert.ok(hits(a,'memory-bolt').length);assert.equal(b.evolution.value,0);assert.equal(a.events.filter(e=>e.kind==='copy'&&e.type==='skill').length,0);
});
