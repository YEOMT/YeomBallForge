import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {HERO_INSIGNIA,HERO_OBJECT_KINDS,heroGeometry,drawHeroObject,drawHeroState} from '../public/hero-render.js';
import {impactCategory,feedbackFor,retainEffect} from '../public/combat-feedback.js';
import {soundCategory,SOUND_RECIPES} from '../public/game-audio.js';
import {lucideShapes} from '../public/assets/ui/lucide-icons.js';
import {CLASSES} from '../packages/content/classes.js';

test('78 portrait manifest preserves the 50 prior hashes and adds 28 unique original silhouettes',async()=>{
  const root=new URL('../public/',import.meta.url),old=JSON.parse(await fs.readFile(new URL('assets/balls/manifest-v2.2.json',root),'utf8')),all=JSON.parse(await fs.readFile(new URL('assets/balls/manifest-v2.3.json',root),'utf8'));
  assert.equal(all.profiles,78);assert.equal(all.assets.length,78);assert.equal(Object.keys(CLASSES).length,78);assert.equal(new Set(all.assets.map(a=>a.path)).size,78);assert.equal(all.aliases,0);
  for(const before of old.assets)assert.deepEqual(all.assets.find(a=>a.profileId===before.profileId),before);
  const geometry=new Set();
  for(const asset of all.assets){const data=await fs.readFile(new URL(asset.path,root));assert.equal(createHash('sha256').update(data).digest('hex'),asset.sha256);if(asset.introduced==='2.3.0'){const svg=data.toString();assert.ok(HERO_INSIGNIA[asset.profileId]);assert.doesNotMatch(svg,/<(?:script|image|use|foreignObject)\b/);geometry.add([...svg.matchAll(/<(?:path|circle|ellipse|rect)[^>]*>/g)].map(m=>m[0].replace(/(?:fill|stroke)="[^"]*"/g,'')).join(''));}}
  assert.equal(geometry.size,28);assert.equal(new Set(Object.values(HERO_INSIGNIA)).size,28);
  // Path2D may silently stop at an incomplete command, leaving a partial glyph.
  // Keep every hand-authored command's coordinates explicit and complete.
  const arity={M:2,L:2,H:1,V:1,Q:4,C:6,S:4,T:2,A:7,Z:0};
  for(const [id,d]of Object.entries(HERO_INSIGNIA))for(const command of d.matchAll(/([a-zA-Z])([^a-zA-Z]*)/g)){const values=command[2].match(/[-+]?(?:\d*\.\d+|\d+)(?:e[-+]?\d+)?/gi)||[];assert.ok(command[1] in arity);if(arity[command[1]])assert.equal(values.length%arity[command[1]],0,`${id}: incomplete ${command[0]}`);}
});
test('the actual inline Lucide subset comes from pinned, licensed local originals without external references',async()=>{
  const root=new URL('../public/assets/ui/lucide/',import.meta.url),manifest=JSON.parse(await fs.readFile(new URL('manifest.json',root),'utf8')),license=await fs.readFile(new URL('LICENSE',root),'utf8');
  assert.match(license,/ISC License/);assert.match(license,/Cole Bemis/);assert.equal(manifest.assets.length,15);
  for(const asset of manifest.assets){assert.ok(asset.source.includes(manifest.commit));const data=await fs.readFile(new URL(asset.file,new URL('../public/',import.meta.url)));assert.equal(createHash('sha256').update(data).digest('hex'),asset.sha256);assert.ok(data.toString().includes(lucideShapes[asset.key]));assert.doesNotMatch(lucideShapes[asset.key],/href=|<script|\bon\w+=/);}
  assert.ok(lucideShapes.hammer&&lucideShapes.swords&&lucideShapes.book);
});
function context(){const calls=[];return {calls,save(){},restore(){},beginPath(){},closePath(){},setLineDash(){},translate(){},rotate(){},moveTo(){},lineTo(){},fill(){},stroke(){},arc(...args){calls.push(['arc',...args]);},fillRect(...args){calls.push(['fillRect',...args]);},strokeRect(){}};}
test('hero rendering consumes actual circle, capsule and sector geometry and draws only supplied state',()=>{
  const segment={kind:'hero-tentacle-body',x:11,y:12,x2:38,y2:41,r:4,lineR:2};assert.deepEqual(heroGeometry(segment),{kind:'capsule',x:11,y:12,x2:38,y2:41,r:2});
  const sector={kind:'hero-guard',x:7,y:9,r:18,angle:.5,halfAngle:.6};assert.deepEqual(heroGeometry(sector),{kind:'sector',x:7,y:9,r:18,angle:.5,halfAngle:.6});
  const c=context();drawHeroObject(c,sector,{color:'#445566'});assert.ok(c.calls.some(v=>v[0]==='arc'&&v[1]===7&&v[2]===9&&v[3]===18&&v[4]===-.09999999999999998&&v[5]===1.1));
  assert.equal(drawHeroObject(c,{kind:'body',x:0,y:0,r:10},{}),false);assert.equal(heroGeometry({kind:'hero-ice',x:NaN,y:0,r:10}),null);
  for(const kind of HERO_OBJECT_KINDS){const d=context();assert.equal(drawHeroObject(d,{kind,x:40,y:50,r:9,angle:.3,hp:7,maxHp:10,warning:false},{x:20,y:25,color:'#445566'},20),true,kind);}
  const empty=context();drawHeroState(empty,{r:12});assert.equal(empty.calls.length,0);const state=context();drawHeroState(state,{r:12,hero:{resource:1,resourceMax:3,parts:[{hp:4},{hp:0}]}});assert.equal(state.calls.filter(c=>c[0]==='arc').length,5);
});
test('hero impacts, broken parts, spatial swaps and local time are materially different without zero-damage shakes',()=>{
  const cases=[['hero-fist','heavy'],['hero-sand-hand','heavy'],['hero-tentacle-tip','organic'],['hero-bubble','pop'],['hero-reaper-tip','slash'],['hero-bomb','blast'],['hero-needle','time']];
  for(const [kind,category] of cases){assert.equal(impactCategory({type:'hit',kind,damage:20}),category);assert.equal(feedbackFor({type:'hit',kind,damage:0}).stopMs,0);assert.ok(SOUND_RECIPES[soundCategory({type:'hit',kind,damage:20})]);}
  assert.equal(soundCategory({type:'hit',kind:'hero-fist',damage:50}),'heavy');
  for(const type of ['part-break','control-start','control-end','swap','return-complete']){const e={type,kind:'hero-time-field'};assert.equal(feedbackFor(e).shake,0);assert.equal(feedbackFor(e).stopMs,0);assert.ok(SOUND_RECIPES[soundCategory(e)]);}
  const fx=Array.from({length:24},()=>({type:'shot'}));retainEffect(fx,{type:'control-start',kind:'hero-time-field'},24);retainEffect(fx,{type:'part-break'},24);assert.equal(fx.length,24);assert.ok(fx.some(e=>e.type==='control-start'));assert.ok(fx.some(e=>e.type==='part-break'));
});

test('dash warning keeps the movement route and authoritative blade reach separate after a reflected turn',()=>{
  const c=context(),segments=[];let from;
  c.moveTo=(x,y)=>{from={x,y};};c.lineTo=(x,y)=>{segments.push({from:{...from},to:{x,y}});};
  const warning={kind:'hero-path',warning:true,x:10,y:20,r:14,tipReach:11.5,waypoints:[{x:100,y:20},{x:100,y:80}],angle:0};
  const original=structuredClone(warning);drawHeroObject(c,warning,{color:'#445566'});
  assert.ok(segments.some(s=>s.from.x===10&&s.from.y===20&&s.to.x===100&&s.to.y===20));
  assert.ok(segments.some(s=>s.from.x===100&&s.from.y===20&&s.to.x===111.5&&s.to.y===20));
  assert.ok(segments.some(s=>s.from.x===100&&s.from.y===80&&s.to.x===100&&s.to.y===91.5));
  assert.equal(segments.some(s=>s.from.x===100&&s.from.y===80&&s.to.x===111.5),false);
  assert.ok(c.calls.some(call=>call[0]==='arc'&&call[1]===100&&call[2]===91.5&&call[3]===14));
  assert.deepEqual(warning,original,'rendering cannot change the authoritative movement route');
});
