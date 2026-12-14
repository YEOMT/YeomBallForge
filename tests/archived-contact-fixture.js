// Historical physics scenarios only. No archived preset is admitted by the
// live build or matchmaking API. Start with a neutral body of identical stats,
// then install the retained bomb adapter before the first simulation tick.
import assert from 'node:assert/strict';
import {signaturePreset} from '../packages/content/signature-build.js';
import {SIGNATURE_PROFILES} from '../packages/content/classes.js';
import {activeSignature,signatureName} from '../packages/content/signature-v3.js';
import {createArena} from '../packages/sim/arena.js';
import {configureExpansion} from '../packages/sim/signature-expansion.js';

const bomb='sig_bomb';

export function contactArena(specs,options){
  const builds=specs.map(([id,kind,...args])=>({
    id,...signaturePreset(kind===bomb?'sig_brawler':kind,...args)
  }));
  const arena=createArena(builds,options);
  const index=specs.findIndex(([,kind])=>kind===bomb);
  if(index<0)return arena;

  const ball=arena.balls[index],s=ball.sig,profile=SIGNATURE_PROFILES[bomb];
  for(const key of ['mass','bodyPower','speed','hpScale','element'])
    assert.equal(ball.cl[key],profile[key],key);
  Object.assign(ball,{
    classId:bomb,cl:{...profile},baseCombat:{...profile},glyph:profile.icon,portraitKey:bomb,
    ballId:'v3:'+bomb+':'+(ball.level+1),ballName:signatureName(bomb,ball.level)
  });
  const {picks,domain}=activeSignature({...builds[index],classId:bomb});
  s.picks=picks.filter(p=>p.level<20);
  s.domain=domain;
  s.ultimate=picks.find(p=>p.level===20);
  Object.assign(s.public,{
    picks:picks.map(p=>p.id),
    domainId:s.domain?.id,ultimateId:s.ultimate?.id
  });
  const {m}=s.adapter;
  s.state={};
  configureExpansion(arena,m);
  assert.equal(s.adapter.b.classId,bomb);
  return arena;
}
