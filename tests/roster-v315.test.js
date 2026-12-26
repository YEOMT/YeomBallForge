import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {signaturePick,SIGNATURE_CLASSES as classes,SIGNATURE_HIDDEN_CLASSES as hidden} from '../packages/content/signature-v3.js';
import {NORMAL_OFFER_SIZE,initialSignature,signatureAction,signaturePreset,signatureReady,signatureRef,resumeOffers} from '../packages/content/signature-build.js';
import {signatureQuote} from '../packages/content/signature-economy.js';
import {createArena} from '../packages/sim/arena.js';
import {dispatch} from '../packages/sim/signature-expansion.js';
import {guard314,view314} from '../packages/sim/four314.js';
import {resolveBallVisual} from '../public/visual-assets.js';

test('315 • all 115 unique contracted choices resolve in game, elemental and Lv.23 profiles survive',()=>{
  const ids=new Set(),totals={augment:0,domain:0,transcend:0};
  const csv=readFileSync(new URL('../spec/data/abilities-v315.csv',import.meta.url),'utf8');
  for(const row of csv.trim().split(/\r?\n/).slice(1)){
    const [id,level,lane,name,summary]=row.split(',');
    const p=signaturePick(id,level==='16'?'domain':level,lane);
    assert.equal(p.name,name);
    if(id==='sig_slot')assert.equal(p.summary,summary);
    assert.ok(p.summary&&p.trigger&&!ids.has(p.id));
    ids.add(p.id);totals[p.effectType]++;
  }
  assert.deepEqual(totals,{augment:90,domain:10,transcend:15});
  for(const [slug,element] of Object.entries({potential:'lightning',meteor:'fire',daesong:'nature',slot:'neutral',golden:'neutral'})){
    for(const bulk of 'abc'){
      const build=signaturePreset('sig_'+slug,19,'abcbacc','b',3,bulk);
      assert.ok(signatureReady(build));assert.equal(build.element,element);
      assert.equal(build.finalBulkPick,bulk);
    }
  }
});

test('315 • exact six-card pool and paid legacy offers never reroll on restoration',()=>{
  const normal=Object.keys(classes).filter(k=>!classes[k].hidden);
  assert.equal(normal.length,38);assert.equal(hidden.length,16);assert.equal(NORMAL_OFFER_SIZE,6);
  assert.ok(!normal.includes('sig_bomb')&&hidden.every(id=>!normal.includes(id)));
  const seen=new Set();
  for(let i=0;i<37;i++){
    const b=Object.assign(initialSignature(),{slotId:0,generation:4,instanceId:'live',tickets:10});
    signatureAction(b,{...signatureRef(b),type:'enhance',protect:false,commandId:'paid',quote:signatureQuote(b)},0,
      {draw:()=>0,candidateDraw:()=>(i+.5)/37});
    const ids=b.classOffer.candidates;
    assert.equal(ids[0],'sig_pure_basic');assert.equal(new Set(ids).size,6);
    seen.add(ids[1]);assert.ok(ids.every(id=>normal.includes(id)));
    for(const count of [6,5]){
      ids.length=count;
      const before=structuredClone(b.classOffer);
      resumeOffers(b,531,()=>assert.fail('unexpected draw'));
      assert.deepEqual(b.classOffer,before);
    }
  }
  assert.deepEqual(seen,new Set(normal.filter(id=>id!=='sig_pure_basic')));
});

test('315 • all three polarity faces follow 180 ticks even after the interlock is spent',()=>{
  for(const level of [9,15,19]){
    const a=createArena(['sig_polarity','crimson'].map((k,i)=>({...signaturePreset(k,level,'b','a'),id:'p'+i,name:k})),{seed:315});
    const b=a.balls[0],c=b.sig.adapter;
    function at(tick){
      a.tick=tick;dispatch(b,'before');
      const four=view314(c);
      const art=resolveBallVisual({classId:b.classId,level,abilityRevision:21,four});
      assert.equal(art.form,four.form);
      for(const path of [art.coreUrl,art.cardUrl,art.iconUrl])assert.equal(path.includes('_attack_'),four.form==='attack');
      assert.equal(art.stage,level===19?'transcend':level===15?'awaken':'base');
      return four;
    }
    at(1);guard314(c,{attackId:'body',share314:1},10);
    at(30);guard314(c,{attackId:'spell',share314:0},10);
    assert.equal(at(30).form,'defense');
    assert.equal(at(31).formTicks,180);
    assert.equal(b.cl.mass,b.baseCombat.mass*.9);assert.equal(b.sig.state.drive,1.30);
    const event={body:{power:b.cl.bodyPower},nx:1,ny:0,x:120,y:125,rootAttackId:'strike'};
    dispatch(b,'contact',event);
    assert.ok(event.body.signatureDirect>0);
    assert.equal(at(32).interlock,false);assert.equal(at(210).form,'attack');
    assert.equal(b.cl.bodyPower,b.baseCombat.bodyPower*1.45);
    assert.equal(at(211).form,'defense');
    assert.equal(b.cl.mass,b.baseCombat.mass*1.2);assert.equal(b.sig.state.drive,.9);
    assert.equal(b.cl.bodyPower,b.baseCombat.bodyPower*.8);
  }
});
