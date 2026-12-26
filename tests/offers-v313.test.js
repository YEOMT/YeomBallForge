import test from 'node:test';
import assert from 'node:assert/strict';
import {initialSignature,signatureAction,signatureRef,signatureOwnerView,signaturePreset,
  resetSignature,expireSignatureOffer} from '../packages/content/signature-build.js';
import {drawHiddenOffer,signatureQuote} from '../packages/content/signature-economy.js';
import {SIGNATURE_CLASSES as classes} from '../packages/content/signature-v3.js';

function wallet(build=initialSignature()){
  return Object.assign(build,{tickets:100,generation:3,slotId:'A',instanceId:'private'});
}
function command(b,type,fields={}){
  return {...signatureRef(b),resultId:b.lastForge?.resultId,type,...fields};
}
function success(b){
  signatureAction(b,command(b,'enhance',{commandId:'forge',protect:false,quote:signatureQuote(b,false)}),0,
    {draw:()=>0,hiddenDraw:()=>0,candidateDraw:()=>.99});
}
function ack(b){signatureAction(b,command(b,'ackForge'),500);}
test('paid first upgrade · one free, disjoint replacement set, same choice on resume',()=>{
  const b=wallet();success(b);
  assert.throws(()=>signatureAction(b,command(b,'rerollClass'),490));
  ack(b);
  const first=structuredClone(b.classOffer),balance=b.tickets,msg=command(b,'rerollClass');
  for(const extra of [{slotId:'B'},{instanceId:'other'},{generation:4},{offerId:'fake'},{candidates:[]}]){
    assert.throws(()=>signatureAction(b,{...msg,...extra},501));
    assert.deepEqual(b.classOffer,first);
  }
  signatureAction(b,msg,502,{candidateDraw:()=>.99});
  const next=b.classOffer;
  assert.notEqual(first.offerId,next.offerId);
  assert.equal(b.tickets,balance);assert.equal(next.rerollsRemaining,0);
  for(const o of [first,next]){
    assert.equal(o.candidates.length,6);assert.equal(o.candidates[0],'sig_pure_basic');
    assert.ok(o.candidates.every(id=>!classes[id].hidden));
  }
  assert.equal(new Set([...first.candidates,...next.candidates]).size,11);
  assert.deepEqual(signatureOwnerView(structuredClone(b)).classOffer,next);
  assert.throws(()=>signatureAction(b,msg,503));
  assert.throws(()=>signatureAction(b,command(b,'rerollClass'),503));
  assert.throws(()=>signatureAction(b,command(b,'chooseClass',{classId:first.candidates[1]}),503));
  signatureAction(b,command(b,'chooseClass',{classId:next.candidates[2]}),503);
  assert.equal(b.classId,next.candidates[2]);assert.ok(!b.classOffer);
});

test('hidden · one 4% gate, 16 equiprobable first selections, ordered distinct fours',()=>{
  let n=0;
  assert.equal(drawHiddenOffer(()=>{n++;return .04;}),null);assert.equal(n,1);
  const outcomes=new Set(),sets=new Map(),counts=new Map();
  for(let i=0;i<16;i++)for(let j=0;j<15;j++)for(let k=0;k<14;k++)for(let m=0;m<13;m++){
    const rolls=[.039999,(i+.5)/16,(j+.5)/15,(k+.5)/14,(m+.5)/13];
    const ids=drawHiddenOffer(()=>rolls.shift());
    assert.equal(rolls.length,0);assert.equal(new Set(ids).size,4);
    outcomes.add(ids.join('/'));
    const key=[...ids].sort().join('/');sets.set(key,(sets.get(key)??0)+1);
    for(const id of ids){assert.ok(classes[id].hidden);counts.set(id,(counts.get(id)??0)+1);}
  }
  assert.equal(outcomes.size,43680);assert.equal(counts.size,16);
  assert.equal(sets.size,1820);assert.deepEqual(new Set(sets.values()),new Set([24]));
  assert.deepEqual(new Set(counts.values()),new Set([10920]));
});

test('ack, decline, expiry, forged identity and replay of accepted offer',()=>{
  for(const action of ['accept','decline','expire']){
    const b=wallet(signaturePreset('sig_shooter',3));success(b);
    const {candidates,offerId,expiresAt}=b.hiddenOffer;
    const accept=command(b,'hidden',{accept:true,offerId,classId:candidates[3]});
    assert.equal(signatureOwnerView(b).hiddenOffer,null);
    assert.throws(()=>signatureAction(b,accept,490));
    ack(b);
    assert.deepEqual(signatureOwnerView(b).hiddenOffer.candidates,candidates);
    const other={...structuredClone(b),generation:b.generation+1};
    assert.throws(()=>signatureAction(other,{...accept,...signatureRef(other)},501));
    const balance=b.tickets,extra=Object.keys(classes).find(id=>classes[id].hidden&&!candidates.includes(id));
    for(const bad of [{offerId:'wrong'},{classId:extra},{classId:'sig_rebound'},{classId:undefined}])
      assert.throws(()=>signatureAction(b,{...accept,...bad},510));
    assert.throws(()=>signatureAction(b,command(b,'rerollClass'),511));
    if(action==='expire'){
      assert.throws(()=>signatureAction(b,accept,expiresAt));
      assert.ok(expireSignatureOffer(b,expiresAt));
    }else signatureAction(b,action==='accept'?accept:command(b,'hidden',{accept:false,offerId}),520);
    assert.equal(b.classId,action==='accept'?candidates[3]:'sig_shooter');
    assert.equal(b.level,action==='accept'?1:4);
    assert.equal(b.tickets,balance);assert.equal(b.hiddenOffer,null);
    assert.throws(()=>signatureAction(b,accept,530));
  }
});
test('reset · normal, hidden, awakened, ultimate, Lv23 become unselected Lv1. Single floor refund',()=>{
  for(const job of ['sig_daldong','sig_rebound'])for(const lv of [1,15,19,22]){
    const b=wallet(signaturePreset(job,Math.min(lv,19),'abc','b',lv===22?3:0,lv===22?'c':null));
    b.investedTickets=23;resetSignature(b);
    assert.equal(b.level,0);assert.equal(b.tickets,113);assert.equal(b.classLocked,false);
    assert.ok(!b.classOffer&&!b.hiddenOffer&&!b.awakeningPick&&!b.finalBulkPick);
    assert.deepEqual(b.augmentPicks,{});assert.equal(b.investedTickets,0);
    assert.throws(()=>resetSignature(b));assert.equal(b.tickets,113);
    signatureAction(b,command(b,'enhance',{commandId:'fail',protect:false,quote:signatureQuote(b,false)}),0,
      {draw:()=>.99});
    ack(b);assert.equal(b.level,0);assert.ok(!b.classOffer);assert.equal(b.tickets,112);
    success(b);ack(b);assert.equal(b.classOffer.candidates.length,6);
    signatureAction(b,command(b,'chooseClass',{classId:b.classOffer.candidates[1]}),600);
    success(b);assert.equal(b.level,2);
  }
});
