import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {Room} from '../tools/connected-room.js';
import {continueCup,cupFields} from '../tools/cup-controls.mjs';
import {unpackFrame} from '../apps/server/replay-record.js';
import {createGameServer} from '../apps/server/index.js';
import {TestPeer} from '../tools/ws-client.js';
import {SIGNATURE_HANDSHAKE,MAX_PAYLOAD,readReplayChunk,replayChunks} from '../packages/protocol/index.js';

test('v3 replay ACK reassembles within 128 KiB per packet and rejects a gap, duplicate or unrelated request',()=>{
  const commandId='a'.repeat(96);
  const data={matchId:'m',text:'🔥'.repeat(14000)+'수업'.repeat(20000)+'\\'.repeat(80000)};
  const original={type:'ack',ok:true,commandId,data};
  const stream=Array.from(replayChunks(JSON.stringify(original),commandId));
  assert.ok(stream.length>3);
  assert.ok(stream.every(text=>Buffer.byteLength(text)<=MAX_PAYLOAD));
  const payload={commandId,type:'replay'};
  const parts=stream.map(text=>JSON.parse(text));
  const entry={payload};
  assert.throws(()=>readReplayChunk(entry,parts[1]));
  assert.throws(()=>readReplayChunk({payload:{commandId,type:'queue'}},parts[0]));
  assert.equal(readReplayChunk(entry,parts[0]),null);
  assert.throws(()=>readReplayChunk(entry,parts[0]));
  for(const part of parts.slice(1,-1))assert.equal(readReplayChunk(entry,part),null);
  assert.deepEqual(readReplayChunk(entry,parts.at(-1)),original);
  assert.equal(entry.parts,undefined);
});
import {SIGNATURE_CLASSES, SIGNATURE_META, SIGNATURE_RULESET, AUGMENT_LEVELS, activeSignature,
  SIGNATURE_HIDDEN_CLASSES as HIDDEN_CLASSES} from '../packages/content/signature-v3.js';
import {signaturePreset, signatureRef, signatureCombatFields} from '../packages/content/signature-build.js';
import {SIGNATURE_LEVELS,SIGNATURE_ECONOMY,drawHiddenClass,signatureFailure,signatureResetQuote} from '../packages/content/signature-economy.js';
import {buildReady,forgeQuote} from '../packages/content/forge.js';
import {HIDDEN_CLASSES as LEGACY_HIDDEN} from '../packages/content/economy.js';
import {forgeDisplayMs,sameEntry} from '../public/classroom-flow.js';

function setup(mode='ranking',count=2) {
  const room=new Room('300003',0,SIGNATURE_RULESET);
  room.settings.mode=mode;room.signatureCandidateDraw=()=>.085;
  const students=Array.from({length:count},(_,i)=>room.add('학생'+i));
  const [p,q]=students;
  let now=0,seq=0;
  room.startQuiz(now);room.advance(now);
  function advance(n=0){now+=n;room.tick(now);}
  const slot=(id=0,s=p)=>s.inventory.slots[id];
  function packet(type,fields={},s=p,id=0){
    const b=slot(id,s);
    return {runId:room.runId,commandId:'m'+(++seq),type,
      ...(b?signatureRef(b):{slotId:id,generation:s.inventory.generations[id]}),
      resultId:b?.resetChoiceId??b?.lastForge?.resultId,
      ...(type==='resetBall'&&b?{confirm:true,quote:signatureResetQuote(b)}:{}),...fields};
  }
  const send=(m,s=p)=>room.dispatch(s,m,now);
  const command=(type,fields,s,id)=>send(packet(type,fields,s,id),s);
  const assign=(classId,level,s=p,id=0)=>Object.assign(slot(id,s),signaturePreset(classId,Math.min(19,level),'abc','b',Math.max(0,level-19),level===22?'a':null));
  function roll(draws=[0,.5],protect=false,id=0,s=p){
    const input=[...draws];
    room.signatureDraw=()=>{assert.ok(input.length,'unexpected RNG call');return input.shift();};
    const msg=packet('enhance',{protect,quote:forgeQuote(slot(id,s),protect)},s,id);
    const result=send(msg,s);
    assert.equal(input.length,0);
    assert.deepEqual(send(msg,s),result);
    return result;
  }
  function ack(id=0){advance(800);command('ackForge',{},p,id);}
  function waitForEnd(){
    for(let i=0;i<550&&(room.phase==='BATTLE'||room.ranking.active.size);i++){
      advance(100);
      continueCup(room,now);
    }
  }
  return {room,p,q,students,slot,assign,command,roll,ack,send,packet,advance,waitForEnd,now:()=>now};
}

test('signature-v3 · all 54 jobs can grow through the same server transaction with seven mixed picks',()=>{
  assert.equal(Object.keys(SIGNATURE_CLASSES).length,54);
  assert.deepEqual(Object.values(SIGNATURE_CLASSES).filter(c=>c.hidden).map(c=>c.id).sort(),[...HIDDEN_CLASSES].sort());
  for(const row of Object.values(SIGNATURE_CLASSES)){
    const {p,room,slot,roll,ack,command,advance}=setup();
    assert.equal(p.inventory.tickets,10);
    p.inventory.tickets=100;
    const pool=Object.values(SIGNATURE_CLASSES).filter(c=>!c.hidden&&c.id!=='sig_pure_basic');
    room.signatureCandidateDraw=()=>Math.max(0,pool.findIndex(c=>c.id===(row.hidden?'mace':row.id))+.5)/pool.length;
    let paid=0;
    for(let lv=2;lv<=23;lv++){
      const hidden=row.hidden&&!slot().hidden&&lv===5;
      const draws=hidden?[0,0,(HIDDEN_CLASSES.indexOf(row.id)+.5)/HIDDEN_CLASSES.length]:lv<5||slot().hidden?[0]:[0,.2];
      const result=roll(draws);
      paid+=result.ticketCost;
      assert.equal(result.level,Math.min(19,lv-1));
      assert.equal(result.displayLevel,lv);
      assert.equal(result.prestige,Math.max(0,lv-20));
      assert.equal(forgeDisplayMs(result),[16,20].includes(lv)?750:400);
      assert.equal(p.inventory.tickets,100-paid);
      assert.throws(()=>command('ackForge'));
      assert.throws(()=>command('chooseClass',{classId:'crimson'}));
      assert.equal(buildReady(slot()),false);
      ack();
      if(lv===2){
        assert.equal(result.immutableCandidates.classes.length,6);
        assert.equal(slot().pendingChoice,'class');
        for(const id of [...HIDDEN_CLASSES,'constructor','invalid'])assert.throws(()=>command('chooseClass',{classId:id}));
        command('chooseClass',{classId:row.hidden?'mace':row.id});
        assert.throws(()=>command('chooseClass',{classId:'seed'}));
      }
      if(hidden){
        assert.equal(slot().pendingChoice,'hidden-offer');
        command('hidden',{offerId:slot().hiddenOffer.offerId,accept:true,classId:row.id});
        assert.equal(slot().classId,row.id);
        assert.equal(slot().level,1);
        assert.equal(slot().investedTickets,0);
        assert.equal(p.inventory.tickets,100-paid);
        lv=2; // New profession must earn all its picks from Lv.3 again.
      }
      if(AUGMENT_LEVELS.includes(lv)){
        assert.equal(slot().pendingChoice,'augment');
        assert.throws(()=>command('chooseAugment',{pick:'x'}));
        command('chooseAugment',{pick:'abc'[AUGMENT_LEVELS.indexOf(lv)%3]});
      }else if(lv===16){
        assert.equal(slot().pendingChoice,'awakening');
        assert.throws(()=>command('chooseAwakening',{pick:'c'}));
        command('chooseAwakening',{pick:'b'});
      }else if(lv===23){
        assert.equal(slot().pendingChoice,'bulk');
        assert.equal(buildReady(slot()),false);
        command('chooseBulk',{pick:'c'});
      }else assert.equal(slot().pendingChoice,null);
      assert.ok(buildReady(slot()));
      if(slot().hidden||!row.hidden)assert.equal(slot().classId,row.id);
      assert.equal(activeSignature(slot()).picks.length,AUGMENT_LEVELS.filter(n=>n<=lv).length);
      assert.equal(Boolean(activeSignature(slot()).domain),lv>=16);
      assert.equal(room.state(p,0).me.inventory.slots[0].ballName,slot().ballName);
      advance();
    }
    assert.equal(slot().ballName,row.n[4]);
    assert.equal(activeSignature(slot()).picks.at(-1).id,'v3:'+row.id+':20:a');
    assert.equal(forgeQuote(slot()).available,false);assert.throws(()=>roll([]));assert.equal(p.inventory.tickets,100-paid);
  }
});

test('v394 · reset issues one owner-bound choice, cancels entry and returns 24 of 40 only once',()=>{
  const {p,q,slot,command,assign,packet,send,room,roll,ack}=setup();
  command('createBall',{},p,1);
  assign('seed',9,p,1).investedTickets=90;
  const b=assign('sig_vampire',17);
  Object.assign(b,{investedTickets:40,best:19,safeguardUsed:true});
  p.inventory.safeguardUsed=slot(1).safeguardUsed=true;
  command('selectBattleSlot');
  const before=structuredClone(slot(1));
  const quote=signatureResetQuote(b);
  assert.equal(quote.refundedTickets,24);
  for(const payload of [{confirm:false},{resultId:'stale'},{quote:{...quote,investedTickets:41}},
    {quote:{...quote,refundedTickets:25}},{generation:100},{buildRevision:999},{instanceId:'fake'}]){
    assert.throws(()=>command('resetBall',payload));
  }
  assert.throws(()=>command('chooseClass',{classId:'mace'}));
  const req=packet('resetBall'),result=send(req);
  assert.deepEqual(send(req),result);
  assert.equal(result.refundedTickets,24);
  assert.equal(p.inventory.tickets,34);
  assert.equal(p.inventory.battleSlotId,null);
  assert.deepEqual(slot(1),before);
  assert.deepEqual([slot().level,slot().classId,slot().classLocked,slot().pendingChoice,slot().lastForge],
    [0,'basic',false,null,null]);
  assert.deepEqual([slot().investedTickets,slot().best,slot().safeguardUsed,slot().awakeningPick],[0,19,true,null]);
  assert.deepEqual(slot().augmentPicks,{});
  assert.ok(!slot().hidden&&buildReady(slot()));
  assert.ok(!slot().classOffer&&!JSON.stringify(room.state(q,0)).includes(result.resultId));
  for(const type of ['resetBall','changeClass','chooseClass'])assert.throws(()=>command(type,{classId:'mace'}));
  roll([.99]);ack();assert.equal(slot().level,0);assert.ok(!slot().classOffer);
  roll([0]);ack();assert.equal(slot().classOffer.candidates.length,6);
  assert.throws(()=>command('chooseClass',{classId:'mace',resultId:'fake'}));
  assert.throws(()=>command('chooseClass',{classId:'sig_angler'}));
  const choose=packet('chooseClass',{classId:'mace'});
  const answer=send(choose);assert.deepEqual(send(choose),answer);
  assert.throws(()=>send({...choose,commandId:'again'}));
  assert.ok(buildReady(slot()));assert.equal(slot().classId,'mace');
  assert.equal(p.inventory.tickets,32);
  assert.throws(()=>send({...req,commandId:'old'}));
  assert.equal(signatureResetQuote({...slot(),investedTickets:undefined}).refundedTickets,0);
});

test('E02 · final user thresholds, both sides of every late paid roll and a replayed command',()=>{
  for(const [target,rate] of [[17,.25],[18,.20],[19,.15],[20,.10],[21,.08],[22,.06],[23,.04]]){
    for(const protect of [false,true])for(const success of [true,false]){
      const {assign,roll,p}=setup();
      assign('mace',target-2);
      const receipt=roll(success?[rate-.000001,.04]:[rate],protect);
      assert.equal(receipt.success,success);
      assert.equal(receipt.displayLevel,success?target:protect?target-1:[10,9,9,9,10,11,12][target-17]);
      assert.equal(p.inventory.tickets,10-(protect?[6,6,7,8,8,8,8][target-17]:target>=20?3:2));
    }
  }
});

test('E01/N04 · unavailable, capped and stale quotes fail before spending or drawing',()=>{
  for(const [lv,protect] of [[1,true],[2,true],[23,true],[23,false],[17,false]]){
    const {assign,slot,command,p,room}=setup();
    if(lv>1)assign('mace',lv-1);
    const quote=forgeQuote(slot(),protect);
    if(lv===17)quote.version=quote.economyVersion='signature-economy-v3.3';
    const before=structuredClone(p.inventory);
    let draws=0;room.signatureDraw=()=>{draws++;return 0;};
    assert.throws(()=>command('enhance',{quote,protect}),lv===17?/새로고침/:undefined);
    assert.equal(draws,0);
    assert.deepEqual(p.inventory,before);
  }
});

test('v3.4 E01 / E02 · every D price, threshold and insufficient wallet through the authoritative command',()=>{
  const rules=JSON.parse(readFileSync(new URL('../spec/rules.json',import.meta.url),'utf8'));
  assert.deepEqual(SIGNATURE_LEVELS,rules.levels);
  assert.equal(SIGNATURE_ECONOMY.version,rules.economyVersion);
  assert.equal(SIGNATURE_ECONOMY.hiddenChance,rules.hidden.threshold);
  assert.equal(SIGNATURE_ECONOMY.hiddenFromDisplayLevel,rules.hidden.fromDisplayLevel);
  assert.equal(SIGNATURE_ECONOMY.hiddenOfferMs,rules.hidden.offerMs);
  assert.deepEqual(HIDDEN_CLASSES,rules.hidden.uniform);
  for(const {to,chancePct,normal,protectedTotal} of rules.levels)for(const protect of [false,true]){
    const cost=protect?protectedTotal:normal;
    if(cost===null)continue;
    for(const step of [-1,0,1]){
      const {room,p,assign,roll,command}=setup();
      const b=assign('mace',to-2),quote=forgeQuote(b,protect);
      p.inventory.tickets=cost-1;
      let draws=0;
      room.signatureDraw=()=>{draws++;return 0;};
      const before=structuredClone(p.inventory);
      assert.throws(()=>command('enhance',{protect,quote}),/부족/);
      assert.equal(draws,0);
      assert.deepEqual(p.inventory,before);
      p.inventory.tickets++;
      const trial=chancePct/100+step*Number.EPSILON;
      const rng=step<0&&to>=5?[trial,.04]:[trial];
      const receipt=roll(rng,protect);
      assert.equal(receipt.success,step<0);
      assert.equal(receipt.ticketCost,cost);
      assert.equal(receipt.displayLevel,step<0?to:quote.failureDisplayLevel);
      assert.equal(p.inventory.tickets,0);
      assert.equal(p.inventory.safeguardUsed,step>=0&&quote.safeguard);
    }
  }
});

test('v3.4 E02 · concurrent slot requests spend the same wallet at most once and reject invalid draws atomically',()=>{
  const {p,room,slot,assign,packet,send,command}=setup();
  command('createBall',{},p,1);
  p.inventory.tickets=8;
  const requests=[0,1].map(i=>{
    const b=assign('blade',18,p,i);
    return packet('enhance',{protect:true,quote:forgeQuote(b,true)},p,i);
  });
  const before=structuredClone(p.inventory);
  for(const draws of [[1],[-1],[NaN],[Infinity],[0,NaN],[0,0,1]]){
    room.signatureDraw=()=>draws.shift();
    assert.throws(()=>send(packet('enhance',{protect:true,quote:forgeQuote(slot(),true)})),/난수/);
    assert.deepEqual(p.inventory,before);
  }
  let draws=0;
  room.signatureDraw=()=>{draws++;return .99;};
  const receipt=send(requests[0]);
  assert.throws(()=>send(requests[1]),/부족/);
  assert.deepEqual(send(requests[0]),receipt);
  assert.equal(draws,1);
  assert.equal(p.inventory.tickets,0);
  assert.deepEqual(slot(1),before.slots[1]);
});

test('signature-v3 · every failure level, protection cost, one shared safety and dormant choices',()=>{
  const chances=[90,87,84,81,78,75,72,69,65,60,55,50,45,40,35,25,20,15,10];
  for(let level=0;level<19;level++){
    for(const used of [true,false])for(const protect of [false,true]){
      const {slot,assign,p,roll}=setup();
      const b=assign('mace',level);b.safeguardUsed=p.inventory.safeguardUsed=used;
      const cost=level<5?1:level===18?3:2;
      const q=forgeQuote(b,protect);
      assert.equal(q.chance,chances[level]);
      if(protect&&level<2){assert.equal(q.available,false);assert.equal(q.totalCost,null);assert.throws(()=>roll([],true));continue;}
      assert.equal(q.totalCost,protect?[null,null,2,2,2,4,4,4,4,4,5,5,5,5,5,6,6,7,8][level]:cost);
      const drop=[0,1,1,2,3,4,5,6,6,7,9,9,9,9,9,9,8,7,8][level];
      const target=protect?level:!used&&level>=8?Math.max(8,drop):drop;
      assert.equal(q.failureDisplayLevel,target+1);
      const previous=structuredClone(b.augmentPicks);
      const result=roll([.99],protect);
      assert.equal(result.displayLevel,target+1);
      assert.equal(result.ticketCost,q.totalCost);
      assert.equal(result.refundedTickets,0);
      assert.equal(p.inventory.tickets,10-q.totalCost);
      assert.deepEqual(slot().augmentPicks,previous);
      assert.equal(slot().classId,level?'mace':'basic');
      assert.equal(p.inventory.safeguardUsed,used||q.safeguard);
    }
  }
  const {p,slot,assign,command,roll,ack}=setup();
  p.inventory.tickets=100;
  command('createBall',{},p,1);
  assign('blade',17);assign('frost',10,p,1);
  const stale=forgeQuote(slot(1));
  roll([.99]);ack();assert.equal(slot().level,8);
  assert.equal(slot().awakeningPick,'b');
  assert.equal(signatureCombatFields(slot()).awakeningPick,null);
  assert.deepEqual(Object.keys(signatureCombatFields(slot()).augmentPicks),['3','6','9']);
  assert.throws(()=>command('enhance',{quote:stale,protect:false},p,1));
  roll([.99],false,1);ack(1);assert.equal(slot(1).level,9);
  for(let lv=10;lv<=19;lv++){roll();ack();assert.ok(buildReady(slot()));}
  assert.equal(activeSignature(slot()).domain.id,'v3:blade:domain:b');
  assert.equal(activeSignature(slot()).picks.length,6);
  const tickets=p.inventory.tickets,resetRefund=Math.floor(slot().investedTickets*.6);
  assert.ok(resetRefund>0);
  command('resetBall');assert.equal(slot().level,0);assert.equal(slot().classLocked,false);
  assert.equal(slot().awakeningPick,null);assert.deepEqual(slot().augmentPicks,{});
  assert.throws(()=>command('chooseClass',{classId:'mace'}));
  command('deleteBall');command('createBall');
  assert.equal(slot().safeguardUsed,true);
  assert.equal(p.inventory.tickets,tickets+resetRefund);
  assert.equal(signatureFailure(14,slot().safeguardUsed,false).failureLevel,9);
});

test('signature-v3 · stale generation, forged result, rapid retry, lock and malformed random draw cannot spend',()=>{
  const {p,slot,command,room,packet,send,roll,ack}=setup();
  const stale=packet('enhance',{quote:forgeQuote(slot()),protect:false});
  command('deleteBall');command('createBall');
  assert.throws(()=>send(stale));
  const q=forgeQuote(slot());
  for(const field of ['totalCost','chance','sourceLevel','targetLevel','generation','instanceId','failureDisplayLevel','investedTickets']){
    assert.throws(()=>command('enhance',{protect:false,quote:{...q,[field]:null}}));
  }
  for(const field of ['success','classId','level','prestige','displayLevel','hiddenChance','augmentPicks']){
    assert.throws(()=>command('enhance',{protect:false,quote:q,[field]:true}));
  }
  room.signatureDraw=()=>1;
  assert.throws(()=>command('enhance',{quote:q,protect:false}));
  assert.equal(p.inventory.tickets,10);
  const result=roll([0]);ack();
  assert.throws(()=>command('ackForge'));
  assert.throws(()=>command('chooseClass',{resultId:'different',classId:'mace'}));
  assert.throws(()=>command('enhance',{protect:false,quote:forgeQuote(slot())}));
  const choice=packet('chooseClass',{resultId:result.resultId,classId:'seed'});
  const first=send(choice);assert.deepEqual(send(choice),first);
  assert.throws(()=>send({...choice,commandId:'retry'}));
  assert.equal(p.inventory.tickets,9);
  command('storageLock',{enabled:true});
  for(const type of ['enhance','resetBall','deleteBall','changeClass'])assert.throws(()=>command(type));
  assert.equal(p.inventory.tickets,9);
  assert.equal(slot().classId,'seed');
});

test('signature-v3 · paid normal and protected hidden offers, expiry, refusal and replay are idempotent',()=>{
  for(const protect of [false,true])for(const decision of ['accepted','declined','expired']){
    const {p,room,slot,assign,roll,command,send,packet,ack,advance}=setup();
    assign('crimson',15);p.inventory.changePasses=1;
    const r=roll([0,.039999,.5/HIDDEN_CLASSES.length],protect);
    const raw=slot().hiddenOffer;
    assert.equal(raw.candidates[0],'sig_angler');
    assert.equal(room.state(p,0).me.inventory.slots[0].hiddenOffer,null);
    assert.equal(room.state(room.teacher,0).me.inventory,undefined);
    assert.equal(p.inventory.tickets,10-(protect?6:2));
    ack();
    assert.deepEqual(room.state(p,0).me.inventory.slots[0].hiddenOffer,raw);
    const accept=decision==='accepted';
    const req=packet('hidden',{accept,offerId:raw.offerId,...(accept?{classId:raw.candidates[0]}:{})});
    assert.throws(()=>send({...req,offerId:'fake'}));
    assert.throws(()=>send({...req,classId:'mace'}));
    if(decision==='expired'){
      command('createBall',{},p,1);
      room.paused=true;advance(31000);assert.equal(slot().hiddenOffer.offerId,raw.offerId);
      room.paused=false;advance(31000);assert.throws(()=>send(req));
    }else{
      const res=send(req);assert.deepEqual(send(req),res);
      assert.throws(()=>command('hidden',{accept,offerId:raw.offerId,...(accept?{classId:raw.candidates[0]}:{})}));
    }
    assert.ok(buildReady(slot()));
    assert.equal(slot().hiddenOffer,null);
    assert.equal(slot().lastForge.resultId,r.resultId);
    assert.equal(slot().lastForge.resolvedOffer.decision,decision);
    assert.equal(p.inventory.changePasses,1);
    assert.equal(slot().classId,accept?'sig_angler':'crimson');
    assert.equal(slot().level,accept?1:16);
    assert.equal(activeSignature(slot()).domain?.id,accept?undefined:'v3:crimson:domain:b');
    assert.equal(slot().augmentPicks[15],accept?undefined:'b');
    assert.equal(p.inventory.tickets,10-(protect?6:2));
  }
});

test('v3.4 E03 · candidate draw is conditional, uniform and preserves the three legacy classes',()=>{
  assert.deepEqual(LEGACY_HIDDEN,['prism','gravity','hourglass']);
  assert.deepEqual(HIDDEN_CLASSES,["sig_angler","gomu_pirate","muhahan","sig_siege","sig_warlord","sig_golden_spin","sig_daldong","sig_eclosion","sig_slot","sig_golden","sig_bido","sig_judge","sig_stormcloud","sig_blackfang","sig_tagbomb","sig_baseball"]);
  assert.equal(SIGNATURE_ECONOMY.hiddenChance,.04);
  assert.equal(SIGNATURE_ECONOMY.hiddenFromDisplayLevel,5);
  for(const [index,expected] of HIDDEN_CLASSES.entries())for(const v of [index/HIDDEN_CLASSES.length,(index+1)/HIDDEN_CLASSES.length-Number.EPSILON]){
    const rng=[.039999,v];
    assert.equal(drawHiddenClass(()=>rng.shift()),expected);
    assert.equal(rng.length,0);
  }
  for(const u of [.04,.999999]){
    const rng=[u];
    assert.equal(drawHiddenClass(()=>rng.shift()),null);
    assert.equal(rng.length,0);
  }
  for(const bad of [-.1,1,NaN,Infinity]){
    assert.throws(()=>drawHiddenClass(()=>bad));
    const rng=[0,bad];
    assert.throws(()=>drawHiddenClass(()=>rng.shift()));
  }
  const counts=Array(16).fill(0);
  for(let i=0;i<120000;i++){
    const rng=[i/120000,(i%16+.5)/HIDDEN_CLASSES.length];
    const id=drawHiddenClass(()=>rng.shift());
    if(id)counts[HIDDEN_CLASSES.indexOf(id)]++;
  }
  assert.deepEqual(counts,Array(16).fill(300));
  const kinds=Array(16).fill(0);
  for(let i=0;i<120000;i++){
    const rng=[0,i/120000];
    kinds[HIDDEN_CLASSES.indexOf(drawHiddenClass(()=>rng.shift()))]++;
  }
  assert.deepEqual(kinds,Array(16).fill(7500));
});

test('v3.2 · normal and protected Lv.4→5 success, repeat reach, and draw exclusions',()=>{
  for(const protect of [false,true]){
    const {slot,assign,command,roll,ack,p}=setup();
    p.inventory.tickets=30;
    assign('seed',2); // displayed Lv.3
    assert.equal(roll([0],protect).displayLevel,4);ack();
    assert.equal(roll([.99],protect).success,false);ack();
    if(!protect){assert.equal(roll([0]).displayLevel,4);ack();}
    assert.equal(roll([0,.04],protect).displayLevel,5);ack();
    assert.equal(slot().hiddenOffer,null);
    assert.equal(roll([.99]).displayLevel,4);ack();
    const target=roll([0,.039999,1/HIDDEN_CLASSES.length],protect);
    assert.equal(target.displayLevel,5);
    assert.equal(target.ticketCost,protect?2:1);
    assert.equal(slot().hiddenOffer.candidates[0],'gomu_pirate');
    assert.throws(()=>command('hidden',{accept:true,classId:slot().hiddenOffer.candidates[0],offerId:slot().hiddenOffer.offerId}));
    ack();
    command('hidden',{accept:true,classId:slot().hiddenOffer.candidates[0],offerId:slot().hiddenOffer.offerId});
    assert.equal(slot().classId,'gomu_pirate');
    assert.equal(slot().level,1);
    assert.deepEqual(slot().augmentPicks,{});
    assert.equal(roll([0]).displayLevel,3);ack();
    command('chooseAugment',{pick:'b'});
    for(const lv of [4,5,6]){assert.equal(roll([0],protect).displayLevel,lv);ack();}
    assert.equal(slot().hiddenOffer,null);
    assert.equal(slot().pendingChoice,'augment');
  }
});

test('v3.2 · accepting a new job removes the dormant domain until a new choice at Lv.16',()=>{
  const {slot,assign,roll,ack,command,p}=setup();
  p.inventory.tickets=30;
  assign('seed',15);
  assert.equal(activeSignature(slot()).domain.id,'v3:seed:domain:b');
  assert.equal(roll([.99]).displayLevel,10);ack();
  assert.equal(activeSignature(slot()).domain,null);
  assert.equal(slot().awakeningPick,'b');
  for(let lv=11;lv<16;lv++){
    assert.equal(roll([0,.04]).displayLevel,lv);ack();
    assert.equal(slot().pendingChoice,null);
    assert.equal(activeSignature(slot()).domain,null);
  }
  roll([0,.01,2/HIDDEN_CLASSES.length]);ack();
  command('hidden',{accept:true,classId:slot().hiddenOffer.candidates[0],offerId:slot().hiddenOffer.offerId});
  assert.equal(slot().pendingChoice,null);
  assert.equal(activeSignature(slot()).domain,null);
  assert.equal(slot().awakeningPick,null);
  assert.throws(()=>command('chooseAwakening',{pick:'a'}));
  p.inventory.tickets=30;
  for(let lv=3;lv<=16;lv++){
    assert.equal(roll([0]).displayLevel,lv);ack();
    if(AUGMENT_LEVELS.includes(lv))command('chooseAugment',{pick:'a'});
  }
  command('chooseAwakening',{pick:'a'});
  assert.equal(activeSignature(slot()).domain.id,'v3:muhahan:domain:a');
  assert.equal(buildReady(slot()),true);
});

test('v3.2 · an offer can expire before the receipt is acknowledged without being revealed or renewed',()=>{
  const {p,room,slot,assign,command,packet,send,roll,advance,now}=setup();
  assign('seed',14);
  const receipt=roll([0,.01,.6]),offer=slot().hiddenOffer;
  const stale=packet('ackForge');
  advance(receipt.readyAt+30000);
  assert.throws(()=>send(stale));
  assert.equal(slot().lastForge.resolvedOffer.decision,'expired');
  assert.equal(slot().pendingChoice,'awakening');
  assert.throws(()=>command('chooseAwakening',{pick:'b'}));
  command('ackForge');
  assert.ok(!JSON.stringify(room.state(p,now())).includes(offer.offerId));
  assert.throws(()=>command('hidden',{accept:true,offerId:offer.offerId}));
  command('chooseAwakening',{pick:'a'});
  assert.equal(activeSignature(slot()).domain.id,'v3:seed:domain:a');
  assert.equal(p.inventory.tickets,8);
});

test('v3.4 E04 · hidden decision precedes the final class’s Lv.16 domain or Lv.20 finisher once',()=>{
  for(const lv of [16,20])for(const decision of ['accepted','declined','expired']){
    const {slot,assign,p,q,room,command,packet,send,roll,ack,advance,now}=setup();
    const accepted=decision==='accepted',candidate=lv===16?'gomu_pirate':'muhahan';
    const classId=accepted?candidate:'seed',pickType=lv===16?'chooseAwakening':'chooseAugment';
    const pick=lv===16?'a':'c';
    assign('seed',lv-2);
    const previous=structuredClone(slot().augmentPicks);
    const receipt=roll([0,0,lv===16 ? 1/HIDDEN_CLASSES.length : 2/HIDDEN_CLASSES.length]);
    const offer=slot().hiddenOffer;
    assert.equal(offer.candidates[0],candidate);
    assert.equal(offer.expiresAt,receipt.readyAt+30000);
    assert.deepEqual(receipt.immutableCandidates,{});
    assert.ok(!JSON.stringify(room.state(p,now())).includes(offer.offerId));
    ack();
    for(const viewer of [room.teacher,q])assert.ok(!JSON.stringify(room.state(viewer,now())).includes(offer.offerId));
    assert.equal(slot().pendingChoice,'hidden-offer');
    assert.equal(buildReady(slot()),false);
    assert.throws(()=>command('selectBattleSlot'));
    assert.throws(()=>command(pickType,{pick}));
    const req=packet('hidden',{offerId:offer.offerId,accept:accepted,...(accepted?{classId:candidate}:{})});
    for(const field of ['slotId','instanceId','generation','buildRevision','offerId','resultId'])
      assert.throws(()=>send({...req,[field]:null}));
    command('createBall',{},p,1);
    command('selectBattleSlot',{},p,1);
    roll([0],false,1);ack(1);command('chooseClass',{classId:'bolt'},p,1);
    assert.deepEqual(slot().hiddenOffer,offer);
    const other=structuredClone(slot(1)),balance=p.inventory.tickets;
    if(decision==='expired'){
      advance(offer.expiresAt-room.ranking.clockMs-1);
      assert.deepEqual(slot().hiddenOffer,offer);
      advance(1);
      assert.throws(()=>send(req));
    }else{
      const result=send(req);
      assert.deepEqual(send(req),result);
      assert.equal(result.ready,accepted);
    }
    assert.throws(()=>command('hidden',{offerId:offer.offerId,accept:!accepted}));
    assert.equal(slot().classId,classId);
    assert.equal(slot().lastForge.resolvedOffer.decision,decision);
    assert.equal(slot().level,accepted?1:lv-1);
    assert.deepEqual(slot().augmentPicks,accepted?{}:previous);
    assert.equal(slot().pendingChoice,accepted?null:lv===16?'awakening':'augment');
    assert.equal(buildReady(slot()),accepted);
    if(!accepted){
      assert.equal(room.announcements.some(item=>item.kind==='hidden'),false);
      const confirm=packet(pickType,{pick});
      const result=send(confirm);
      assert.deepEqual(send(confirm),result);
    }
    assert.throws(()=>command(pickType,{pick}));
    assert.equal(buildReady(slot()),true);
    assert.equal(room.announcements.filter(item=>item.kind==='hidden').length,accepted?1:0);
    const resolved=activeSignature(slot());
    assert.ok(resolved.picks.every(row=>row.classId===classId));
    if(accepted){
      assert.equal(resolved.domain,null);
      assert.deepEqual(resolved.picks,[]);
    }else{
      assert.equal(resolved.domain.id,'v3:'+classId+':domain:'+(lv===16?'a':'b'));
      if(lv===20)assert.equal(resolved.picks.at(-1).id,'v3:'+classId+':20:c');
    }
    assert.deepEqual(slot(1),other);
    assert.equal(p.inventory.tickets,balance);
    assert.equal(p.inventory.battleSlotId,1);
  }
});

test('v3.2 · a Lv.5 offer expiring or declined updates the same highest-build ledger',()=>{
  for(const expired of [false,true]){
    const {p,room,slot,command,roll,ack,advance,now}=setup();
    roll([0]);ack();command('chooseClass',{classId:'seed'});
    roll([0]);ack();command('chooseAugment',{pick:'b'});
    assert.equal(p.inventory.highestBuild.level,2);
    roll([0]);ack();
    roll([0,0,.6]);ack();
    const offerId=slot().hiddenOffer.offerId;
    assert.equal(p.inventory.highestBuild.level,3);
    if(expired)advance(31000);
    else command('hidden',{accept:false,offerId});
    assert.equal(slot().pendingChoice,null);
    assert.equal(slot().lastForge.resolvedOffer.decision,expired?'expired':'declined');
    assert.equal(p.inventory.highestBuild.level,4);
    const highest=room.state(p,now()).me.inventory.highestBuild;
    assert.equal(highest.ballId,'v3:seed:5');
    assert.deepEqual(highest.augmentPicks,{3:'b'});
    assert.equal(p.inventory.tickets,6);
  }
});

test('signature-v3 · incomplete choices persist past 60 seconds, tournament uses another build or temporary core',()=>{
  for(const mode of ['ranking','tournament']){
    const {p,q,room,command,slot,assign,roll,ack,advance}=setup(mode);
    roll([0]);ack();command('createBall',{},p,1);assign('bolt',15,p,1);
    Object.assign(slot(0,q),signaturePreset('mace',1),{pendingChoice:'class',classLocked:false,classId:'basic'});
    advance(60000);
    assert.equal(p.inventory.slots[0].pendingChoice,'class');
    assert.equal(q.inventory.slots[0].pendingChoice,'class');
    if(mode==='ranking'){
      assert.equal(room.phase,'ACTIVE');
      assert.throws(()=>command('queue'));
      command('chooseClass',{classId:'seed'});
      assert.equal(slot().classId,'seed');
    }else{
      assert.equal(room.phase,'FORGE');assert.equal(room.choiceOnly,true);advance(5000);
      assert.equal(room.phase,'LOCKED');
      assert.equal(p.build.classId,'bolt');
      assert.equal(q.build.classId,'basic');
      assert.equal(q.build.level,0);
      for(const viewer of [room.teacher,p,q]){
        const core=room.state(viewer,60000).room.players.find(s=>s.id===q.id);
        assert.equal(core.level,0);
        assert.equal(core.ballId,'v3:basic:1');
      }
      assert.equal(room.competition.byId.get(p.id).awakeningPick,'b');
      assert.equal(room.competition.byId.get(p.id).rulesetId,SIGNATURE_RULESET);
    }
  }
});

test('signature-v3 · teacher and students see the selected tournament entrant even below the training maximum',()=>{
  const {room,p,q,command,assign,advance}=setup('tournament');
  assign('blade',19);
  command('createBall',{},p,1);
  assign('seed',1,p,1);
  command('selectBattleSlot',{},p,1);
  assert.equal(room.state(room.teacher,0).room.players.find(s=>s.id===p.id).level,19);
  advance(60000);
  assert.equal(p.tournamentSelection.automatic,false);
  assert.equal(p.tournamentSelection.slotId,1);
  for(const viewer of [room.teacher,p,q]){
    const entrant=room.state(viewer,60000).room.players.find(s=>s.id===p.id);
    assert.equal(entrant.level,1);
    assert.equal(entrant.ballId,'v3:seed:2');
    assert.equal(entrant.classId,'seed');
  }
});

test('signature-v3 · official results grant no class passes, preserve all picks and block farming',()=>{
  for(const mode of ['ranking','tournament']){
    const {p,q,room,command,slot,assign,waitForEnd,students,now,advance}=setup(mode);
    assign('mace',15);assign('blade',15,q);
    room.advance(0);
    if(mode==='ranking'){
      for(const s of students)command('queue',{},s);
      const match=[...room.ranking.active.values()][0];
      room.ranking.settle(match,true,'void');
      assert.equal(p.inventory.changePasses,undefined);
      for(const s of students)command('queue',{},s);
      assert.throws(()=>command('resetBall'));
      assert.throws(()=>command('changeClass',{classId:'frost',confirm:true}));
    }else advance(4000);
    waitForEnd();
    for(const s of students)assert.equal(s.inventory.changePasses,undefined);
    if(mode==='ranking'){
      const record=room.ranking.replay(p,p.recentMatches[0]);
      for(const [key,value] of Object.entries(SIGNATURE_META))assert.equal(record.snapshot[key],value);
      const frozen=record.snapshot.frozenBuilds.find(b=>b.id===p.id);
      assert.equal(frozen.awakeningPick,'b');
      const before=structuredClone(slot().augmentPicks);
      assert.throws(()=>command('changeClass',{classId:'mace',confirm:true}));
      for(const classId of HIDDEN_CLASSES)assert.throws(()=>command('changeClass',{classId,confirm:true}));
      assert.throws(()=>command('changeClass',{classId:'bolt',confirm:false}));
      assert.throws(()=>command('changeClass',{classId:'bolt',confirm:true}));
      assert.equal(slot().classId,'mace');assert.deepEqual(slot().augmentPicks,before);
      assert.equal(activeSignature(slot()).domain.id,'v3:mace:domain:b');
      assert.equal(frozen.classId,'mace');
      room.ranking.replay(p,p.recentMatches[0]);
      assert.equal(p.inventory.changePasses,undefined);
      assert.throws(()=>command('changeClass',{classId:'mace',confirm:true}));
      for(const s of students)command('queue',{},s);
      waitForEnd();
      assert.equal(p.inventory.changePasses,undefined);
      room.ranking.finish();
    }
    room.reset(now());room.startQuiz(now());
    for(const s of students)assert.equal(s.inventory.changePasses,undefined);
  }
  const solo=setup('tournament',1);
  solo.room.advance(0);solo.advance(4000);
  assert.equal(solo.p.inventory.changePasses,undefined);
});

test('v3.2 · both new careers enter ranking and tournament after accepting independent Lv.16 offers',()=>{
  for(const mode of ['ranking','tournament']){
    const {room,p,q,slot,assign,roll,command,advance,now,waitForEnd}=setup(mode);
    assign('seed',14,p);assign('blade',14,q);
    roll([0,.01,1/HIDDEN_CLASSES.length],false,0,p);
    roll([0,.01,2/HIDDEN_CLASSES.length],true,0,q);
    advance(800);
    for(const student of [p,q])command('ackForge',{},student);
    for(const student of [p,q]){
      const offer=slot(0,student).hiddenOffer;
      const privateView=room.state(student,now()).me.inventory.slots[0];
      assert.deepEqual(privateView.hiddenOffer,offer);
      assert.ok(!JSON.stringify(room.state(student===p?q:p,now())).includes(offer.offerId));
      command('hidden',{offerId:offer.offerId,accept:true,classId:offer.candidates[0]},student);
      assert.equal(slot(0,student).level,1);
      student.inventory.tickets=30;
      for(let lv=3;lv<=16;lv++){
        roll([0],false,0,student);
        advance(800);
        command('ackForge',{},student);
        if(AUGMENT_LEVELS.includes(lv))command('chooseAugment',{pick:'b'},student);
      }
      command('chooseAwakening',{pick:student===p?'a':'b'},student);
      command('selectBattleSlot',{},student);
    }
    room.advance(now());
    if(mode==='ranking')for(const student of [p,q])command('queue',{},student);
    else {
      advance(4000);
      // The initial final broadcast shares the competitors' clock. Start a
      // distinct teacher replay once the official countdown has completed.
      const matchId=room.competition.active[0].id;
      advance(3000);
      assert.equal(room.competition.active[0].tick,0);
      advance(200);
      assert.equal(room.frame(p).arenas[0].tick,room.frame(room.teacher).arenas[0].tick);
      room.dispatch(room.teacher,{runId:room.runId,commandId:'hidden-coverage',...cupFields(room),type:'watch',matchId,restart:true},now());
      assert.equal(room.frame(room.teacher).countdownRemainingMs,3000);
    }
    // Both the ranking entrance and a newly chosen cup replay count down for 3 s.
    for(let i=0;i<64;i++)advance(100);
    const jobs=['gomu_pirate','muhahan'];
    const host=room.state(room.teacher,now()).room;
    const featured=mode==='ranking'?host.ranking.featured:host.battle.featured;
    assert.ok(featured[0].reasons.includes('히든 공 출전'));
    assert.ok(featured[0].reasons.includes('두 영역 격돌'));
    const visible=host.battle.arenas[0];
    const identities=frame=>frame.balls.map(b=>b.classId).sort();
    assert.deepEqual(identities(visible),jobs);
    const zones=visible.balls.map(b=>b.signature.zone).sort((a,b)=>a.left-b.left);
    assert.equal(zones[0].right,visible.width/2);
    assert.equal(zones[1].left,zones[0].right);
    for(const student of [p,q]){
      const live=room.state(student,now()).room.battle.arenas[0];
      if(mode==='ranking')assert.deepEqual(live,visible);
      else{
        const recording=room.cup.recordings.get(live.id);
        assert.deepEqual(live,recording.read());
        assert.deepEqual(visible,recording.read(visible.tick));
        assert.ok(live.tick>visible.tick,'personal view leads the teacher replay');
      }
    }
    waitForEnd();
    if(mode==='tournament'){
      assert.equal(room.phase,'RESULTS');
      assert.deepEqual(room.state(p,now()).me.acceptedHidden,['gomu_pirate']);
      assert.deepEqual(room.state(q,now()).me.acceptedHidden,['muhahan']);
      assert.ok(!JSON.stringify(room.state(room.teacher,now())).includes('acceptedHidden'));
      continue;
    }
    const matchId=p.recentMatches[0],record=room.ranking.replay(room.teacher,matchId);
    assert.equal(record.summary.status,'complete');
    assert.deepEqual(record.summary.players.map(b=>b.classId).sort(),jobs);
    for(const student of [p,q]){
      const replay=room.ranking.replay(student,matchId);
      assert.equal(replay.finalHash,record.finalHash);
      assert.deepEqual(replay.frames,record.frames);
      const own=replay.snapshot.frozenBuilds.find(b=>b.id===student.id);
      assert.equal(own.awakeningPick,student===p?'a':'b');
      for(const key of ['hiddenOffer','lastForge','tickets'])assert.ok(!(key in own));
    }
    const saved=unpackFrame(record.frames.find(f=>f.tick===visible.tick));
    // Compare the complete JSON frame seen by a client. Events travel in
    // the separate replay ledger, and undefined keys never cross the wire.
    // The live view repeats the last 12 ticks, the recorder writes each contact once.
    const contacts=record.frames.filter(f=>f.tick<=visible.tick&&f.tick>visible.tick-12)
      .flatMap(f=>unpackFrame(f).contacts??[]).filter(c=>c.tick>visible.tick-12);
    assert.deepEqual({...saved,contacts},JSON.parse(JSON.stringify({...visible,events:[],contacts:visible.contacts??[]})));
    assert.deepEqual(identities(unpackFrame(record.frames.at(-1))),jobs);
    for(const classId of jobs)assert.ok(record.events.some(e=>e.abilityId?.startsWith('v3:'+classId+':domain:')));
  }
});

test('v3.4 U02 · retry follows the settled physical ball and active build, not lock revisions',()=>{
  const b={...signaturePreset('mace',15),instanceId:'a',slotId:0,generation:3,revision:4};
  const match={entryIdentity:{instanceId:'a',slotId:0,generation:3},summary:b};
  assert.ok(sameEntry(match,{...b,revision:8,storageLocked:true}));
  assert.ok(sameEntry(match,{...b,augmentPicks:{...b.augmentPicks,18:'b'}}));
  for(const edit of [{instanceId:'b'},{slotId:1},{generation:4},{level:16},{classId:'blade'},
    {awakeningPick:'b'},{augmentPicks:{...b.augmentPicks,3:'c'}}])
    assert.ok(!sameEntry(match,{...b,...edit}));
  assert.ok(!sameEntry(null,b));
  assert.ok(!sameEntry(match,null));
});

test('v3.4 U02 · only accepted, private, per-run IDs reach results and unlock review',()=>{
  const {room,students,assign,command,slot,roll,advance,now}=setup('ranking',4);
  const [yes,no,expired,none]=students;
  const visible=p=>room.state(p,now());
  const checkPrivate=()=>{
    for(const p of [...students,room.teacher]){
      assert.ok(!JSON.stringify(visible(p).room).includes('acceptedHidden'));
      if(room.phase!=='RESULTS'||p===room.teacher)assert.ok(!('acceptedHidden' in visible(p).me));
    }
  };
  for(const [i,p] of students.entries()){
    assign('seed',3,p);
    roll(p===none?[0,.04]:[0,.039999,i/HIDDEN_CLASSES.length],false,0,p);
  }
  checkPrivate();
  advance(500);
  for(const student of students)command('ackForge',{},student);
  assert.equal(slot(0,none).hiddenOffer,null);
  for(const student of [yes,no]){
    const {offerId}=slot(0,student).hiddenOffer;
    command('hidden',{offerId,accept:student===yes,...(student===yes?{classId:'sig_angler'}:{})},student);
  }
  checkPrivate();
  advance(31000);
  assert.deepEqual(room.ranking.learning.growth,{success:4,eligible:4,offers:3,accepted:1});
  assert.equal(slot(0,expired).hiddenOffer,null);
  assert.equal(slot(0,expired).lastForge.resolvedOffer.decision,'expired');
  room.advance(now());checkPrivate();
  const finish=()=>{
    room.advance(now());advance(100);
    assert.equal(room.phase,'RESULTS');checkPrivate();
  };
  finish();
  assert.deepEqual(visible(yes).me.acceptedHidden,['sig_angler']);
  for(const student of [no,expired,none])assert.deepEqual(visible(student).me.acceptedHidden,[]);
  const copy=visible(yes).me.acceptedHidden;
  copy.push('muhahan');
  yes.epoch++;
  assert.deepEqual(visible(yes).me.acceptedHidden,['sig_angler']);
  room.reset(now());checkPrivate();
  room.startQuiz(now());room.advance(now());room.advance(now());
  finish();
  for(const student of students)assert.deepEqual(visible(student).me.acceptedHidden,[]);
  assert.ok(visible(yes).me.achievements.discovered.includes('sig_angler'),'the room guide and run-specific review have separate lifetimes');
});

for(const [index,expected] of [...HIDDEN_CLASSES,'4th','expired','decline'].entries())
test('signature-v3 · real WebSocket reconnect replays one receipt and excludes incompatible room versions · '+expected,async t=>{
  const app=createGameServer({production:false,origins:[]});
  app.server.listen(0,'127.0.0.1');await once(app.server,'listening');
  const peers=[],open=async()=>{const peer=await TestPeer.connect('ws://127.0.0.1:'+app.server.address().port+'/ws');peers.push(peer);return peer;};
  t.after(async()=>{for(const p of peers)p.disconnect();await app.close();});
  const teacher=await open(),student=await open(),other=await open();
  const {code}=await teacher.send('create',{...SIGNATURE_HANDSHAKE});
  await teacher.until(p=>p.state?.room.rulesetId===SIGNATURE_RULESET);
  await assert.rejects(other.send('join',{code,name:'v2'}));
  const old={...SIGNATURE_HANDSHAKE,buildVersion:'3.3.0',contentVersion:'3.3.0',
    combatVersion:'3.3.0',economyVersion:'signature-economy-v3.3'};
  await assert.rejects(other.send('join',{...old,code,name:'구버전'}),/새로고침/);
  assert.equal(app.rooms.get(code).students.size,0);
  await assert.rejects(other.send('join',{...SIGNATURE_HANDSHAKE,abilityRevision:0,code,name:'v3'}));
  const {token}=await student.send('join',{...SIGNATURE_HANDSHAKE,code,name:'서버'});
  await teacher.send('start');await teacher.until(p=>p.state.room.phase==='QUIZ');
  await teacher.send('advance',{confirm:true});await student.until(p=>p.state?.room.phase==='FORGE');
  const room=app.rooms.get(code);
  const b=student.state.me.inventory.slots[0];
  room.signatureDraw=()=>0;room.signatureCandidateDraw=()=>0;
  const req={...signatureRef(b),protect:false,quote:forgeQuote(b)};
  const receipt=await student.send('enhance',req,'payment');
  student.disconnect();
  const resumed=await open();
  await assert.rejects(other.send('resume',{code,token}));
  await resumed.send('resume',{...SIGNATURE_HANDSHAKE,code,token});
  await resumed.until(p=>p.state?.me.inventory?.slots[0].lastForge?.resultId===receipt.resultId);
  assert.deepEqual(await resumed.send('enhance',req,'payment'),receipt);
  assert.equal(resumed.state.me.inventory.tickets,9);
  assert.equal(resumed.state.me.inventory.slots[0].pendingChoice,'class');
  const current=peer=>peer.state?.me.inventory?.slots[0];
  async function acknowledge(peer,receipt){
    await peer.until(peer=>current(peer)?.lastForge?.resultId===receipt.resultId);
    await new Promise(resolve=>setTimeout(resolve,450));
    await peer.send('ackForge',{...signatureRef(current(peer)),resultId:receipt.resultId});
    await peer.until(peer=>current(peer).lastForge.acknowledged);
  }
  await acknowledge(resumed,receipt);
  await resumed.send('chooseClass',{...signatureRef(current(resumed)),classId:'mace',resultId:receipt.resultId});
  await resumed.until(peer=>current(peer).classId==='mace');
  for(const displayLevel of [3,4]){
    const ball=current(resumed);
    const early=await resumed.send('enhance',{...signatureRef(ball),protect:false,quote:forgeQuote(ball)});
    assert.equal(early.displayLevel,displayLevel);
    await acknowledge(resumed,early);
    assert.equal(current(resumed).hiddenOffer,null);
    if(displayLevel===3){
      await resumed.send('chooseAugment',{...signatureRef(current(resumed)),resultId:early.resultId,pick:'c'});
      await resumed.until(peer=>current(peer).pendingChoice===null);
    }
  }
  const position=index%HIDDEN_CLASSES.length;
  const draws=[0,.039999,(position+.5)/HIDDEN_CLASSES.length];
  room.signatureDraw=()=>draws.shift();
  const next=current(resumed);
  const upgrade={...signatureRef(next),protect:false,quote:forgeQuote(next)};
  const paid=await resumed.send('enhance',upgrade,'hidden-payment');
  await resumed.until(peer=>current(peer).lastForge?.resultId===paid.resultId);
  assert.equal(current(resumed).hiddenOffer,null);
  await acknowledge(resumed,paid);
  const offer=current(resumed).hiddenOffer;
  assert.ok(offer.offerId);
  assert.equal(offer.candidates[0],HIDDEN_CLASSES[position]);
  assert.equal(new Set(offer.candidates).size,4);
  assert.equal(offer.expiresAt,paid.readyAt+30000);
  resumed.disconnect();
  const third=await open();
  await third.send('resume',{...SIGNATURE_HANDSHAKE,code,token});
  await third.until(peer=>current(peer)?.hiddenOffer?.offerId===offer.offerId);
  assert.deepEqual(current(third).hiddenOffer,offer);
  assert.deepEqual(await third.send('enhance',upgrade,'hidden-payment'),paid);
  const classId=index<HIDDEN_CLASSES.length?expected:offer.candidates[3];
  const choice={...signatureRef(current(third)),offerId:offer.offerId,resultId:paid.resultId};
  const accept={...choice,accept:true,classId};
  if(index>=HIDDEN_CLASSES.length){
    const extra=HIDDEN_CLASSES.find(id=>!offer.candidates.includes(id));
    await assert.rejects(third.send('hidden',{...accept,classId:extra},'forged'));
    await assert.rejects(third.send('hidden',{...accept,practice:true,localOffer:offer},'forged-local'));
    assert.deepEqual(current(third).hiddenOffer,offer);
    if(expected==='expired'||expected==='decline'){
      if(expected==='expired')room.ranking.clockMs=offer.expiresAt;
      else await third.send('hidden',{...choice,accept:false},'decline');
      await assert.rejects(third.send('hidden',accept,'stale'));
      await third.until(peer=>!current(peer).hiddenOffer);
      assert.equal(current(third).classId,'mace');
      assert.equal(current(third).level,4);
      assert.equal(third.state.me.inventory.tickets,6);
      return;
    }
  }
  const result=await third.send('hidden',accept,'accept');
  assert.deepEqual(await third.send('hidden',accept,'accept'),result);
  await assert.rejects(third.send('hidden',accept,'late'));
  await third.until(peer=>current(peer).classId===classId);
  assert.equal(current(third).pendingChoice,null);
  assert.equal(current(third).level,1);
  assert.deepEqual(current(third).augmentPicks,{});
  assert.equal(current(third).investedTickets,0);
  assert.equal(third.state.me.inventory.tickets,6);
  assert.equal(draws.length,0);
  assert.equal(room.students.size,1);
});
