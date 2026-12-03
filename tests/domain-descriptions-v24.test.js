import test from 'node:test';
import assert from 'node:assert/strict';
import {DOMAINS} from '../packages/content/domains.js';
import {DOMAIN_DESCRIPTIONS} from '../packages/content/domain-descriptions.js';
import {BALL_CATALOG} from '../packages/content/balls.js';

test('all 77 legal domain profiles have distinct player-readable grade descriptions',()=>{
 const legal=[...new Set(BALL_CATALOG.filter(b=>b.level===17).map(b=>b.classId))].sort();
 assert.equal(legal.length,77);assert.deepEqual(Object.keys(DOMAIN_DESCRIPTIONS).sort(),legal);
 for(const id of legal)for(const key of ['grade18','grade19','grade20','counterplay']){
  const text=DOMAINS[id][key];assert.ok(typeof text==='string'&&text.length>5,id+' '+key);
  assert.match(text,/[가-힣]/);assert.doesNotMatch(text,/hero-|domain-|\b(?:root|proc|signature|tick)\b|고유 시그니처|T(?:1|2|3)\b/);
 }
 assert.equal(new Set(legal.map(id=>DOMAINS[id].grade18)).size,77);
 assert.equal(new Set(legal.map(id=>DOMAINS[id].grade19)).size,77);
 assert.match(DOMAINS.vampire.grade19,/실제로 흡혈/,'earned melee reach follows real healing');
 assert.match(DOMAINS.flash_draw.grade19,/실제로 벽에 반사/);
 assert.match(DOMAINS.wall_runner.grade19,/실제로 코너/);
 assert.match(DOMAINS.balloon_brawler.grade19,/다음 팽창/);
 assert.match(DOMAINS.volt_yoyo.grade20,/머리/);
 assert.match(DOMAINS.scrap_mech.grade20,/돌아온/);
});
