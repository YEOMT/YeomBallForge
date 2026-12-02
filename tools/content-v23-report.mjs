import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {CLASSES} from '../packages/content/classes.js';
import {BALL_CATALOG,CONTENT_VERSION,getBallChoices,PATHS} from '../packages/content/balls.js';
import {HEROES,HERO_IDS} from '../packages/content/heroes.js';
import {EVOLUTIONS} from '../packages/content/evolution.js';
import {AWAKENINGS} from '../packages/content/awakening.js';
import {compatibleTraits} from '../packages/content/traits.js';
import {ATTACK_INTERACTIONS} from '../packages/content/interactions.js';
import {HERO_LIMITS} from '../packages/sim/hero-contracts.js';
import {sourceFingerprint} from './source-fingerprint.mjs';

const source=await sourceFingerprint('.',{directories:['packages']}),manifest=JSON.parse(await fs.readFile('public/assets/balls/manifest-v2.3.json','utf8'));
const digest=data=>createHash('sha256').update(data).digest('hex');
for(const asset of manifest.assets)assert.equal(digest(await fs.readFile('public/'+asset.path)),asset.sha256,asset.profileId);
const rows=Object.values(CLASSES).map(p=>({id:p.id,name:p.name,newHero:!!p.hero,path:HEROES[p.id]?.path??null,element:p.element,description:p.description,weakness:p.weakness,forms:BALL_CATALOG.filter(f=>f.classId===p.id).map(f=>({id:f.id,tier:f.tier,element:f.element,modifiers:f.modifiers})),evolution:EVOLUTIONS[p.id],awakening:AWAKENINGS[p.id]??null,traits:compatibleTraits(p.id),heroTuning:HEROES[p.id]??null,asset:manifest.assets.find(a=>a.profileId===p.id),implementation:{simulation:p.hero?'packages/sim/heroes.js':'packages/sim/arena.js + mechanics.js + evolution.js + awakening.js',tests:p.hero?['tests/heroes-v23.test.js','tests/hero-traits-v23.test.js','tests/hero-budget-v23.test.js']:['tests/combat-v21.test.js','tests/evolution-v22.test.js','tests/awakening-v22.test.js'],note:'Registration counts are not a standalone implementation acceptance result; see validation and balance reports.'}}));
const packs=[];for(const packId of ['all','intro','defense'])for(const path of Object.keys(PATHS)){
 const choices=getBallChoices({level:10,path,packId,pendingChoice:true});packs.push({packId,path,count:choices.length,common:choices.filter(c=>c.common).length,newHeroes:choices.filter(c=>HEROES[c.classId]).map(c=>c.classId),ids:choices.map(c=>c.id)});
}
const counts={profiles:rows.length,evolutions:Object.keys(EVOLUTIONS).length,legalT1:Object.keys(AWAKENINGS).length,forms:BALL_CATALOG.length,portraits:manifest.assets.length,uniquePortraitFiles:new Set(manifest.assets.map(a=>a.path)).size,uniquePortraitHashes:new Set(manifest.assets.map(a=>a.sha256)).size,newHeroes:HERO_IDS.length,newForms:BALL_CATALOG.filter(f=>HEROES[f.classId]).length,newTraitCombinations:HERO_IDS.reduce((n,id)=>n+compatibleTraits(id).length,0)};
assert.deepEqual(counts,{profiles:78,evolutions:78,legalT1:77,forms:788,portraits:78,uniquePortraitFiles:78,uniquePortraitHashes:78,newHeroes:28,newForms:280,newTraitCombinations:84});
assert.equal(new Set(BALL_CATALOG.map(f=>f.id)).size,788);assert.equal(AWAKENINGS.basic,undefined);assert.ok(packs.filter(p=>p.packId==='all').every(p=>p.count===18&&p.common===10));
assert.equal((await sourceFingerprint('.',{directories:['packages']})).sha256,source.sha256,'content changed during report');
const report={version:CONTENT_VERSION,source,counts,limits:HERO_LIMITS,legacyProjectileTags:ATTACK_INTERACTIONS,packs,profiles:rows};
await fs.writeFile('docs/v2.3-content.json',JSON.stringify(report,null,2));console.log(JSON.stringify(counts));
