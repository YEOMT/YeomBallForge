import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {Room} from '../apps/server/room.js';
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
import {SIGNATURE_CLASSES, SIGNATURE_META, SIGNATURE_RULESET, AUGMENT_LEVELS, activeSignature} from '../packages/content/signature-v3.js';
import {signaturePreset, signatureRef, signatureCombatFields} from '../packages/content/signature-build.js';
import {drawHiddenClass,signatureFailure} from '../packages/content/signature-economy.js';
import {buildReady,forgeQuote} from '../packages/content/forge.js';
import {HIDDEN_CLASSES} from '../packages/content/economy.js';

function setup(mode='ranking',count=2) {
  const room=new Room('300003',0,SIGNATURE_RULESET);
  room.settings.mode=mode;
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
      resultId:b?.lastForge?.resultId,...fields};
  }
  const send=(m,s=p)=>room.dispatch(s,m,now);
  const command=(type,fields,s,id)=>send(packet(type,fields,s,id),s);
  const assign=(classId,level,s=p,id=0)=>Object.assign(slot(id,s),signaturePreset(classId,level,'abc','b'));
  function roll(draws=[0,.5],protect=false,id=0){
    const input=[...draws];
    room.signatureDraw=()=>{assert.ok(input.length,'unexpected RNG call');return input.shift();};
    const msg=packet('enhance',{protect,quote:forgeQuote(slot(id),protect)},p,id);
    const result=send(msg);
    assert.equal(input.length,0);
    assert.deepEqual(send(msg),result);
    return result;
  }
  function ack(id=0){advance(800);command('ackForge',{},p,id);}
  function waitForEnd(){
    for(let i=0;i<550&&(room.phase==='BATTLE'||room.ranking.active.size);i++)advance(100);
  }
  return {room,p,q,students,slot,assign,command,roll,ack,send,packet,advance,waitForEnd,now:()=>now};
}

test('signature-v3 · all 15 jobs can grow through the same server transaction with seven mixed picks',()=>{
  for(const row of Object.values(SIGNATURE_CLASSES)){
    const {p,room,slot,roll,ack,command,advance}=setup();
    assert.equal(p.inventory.tickets,10);
    p.inventory.tickets=100;
    let paid=0;
    for(let lv=2;lv<=20;lv++){
      const hidden=row.hidden&&lv===3;
      const draws=hidden?[0,0,(HIDDEN_CLASSES.indexOf(row.id)+.5)/3]:lv===2||slot().hidden?[0]:[0,.2];
      const result=roll(draws);
      paid+=result.ticketCost;
      assert.equal(result.level,lv-1);
      assert.equal(p.inventory.tickets,100-paid);
      assert.throws(()=>command('ackForge'));
      assert.throws(()=>command('chooseClass',{classId:'crimson'}));
      assert.equal(buildReady(slot()),false);
      ack();
      if(lv===2){
        assert.equal(result.immutableCandidates.classes.length,12);
        assert.equal(slot().pendingChoice,'class');
        for(const id of [...HIDDEN_CLASSES,'constructor','invalid'])assert.throws(()=>command('chooseClass',{classId:id}));
        command('chooseClass',{classId:row.hidden?'mace':row.id});
        assert.throws(()=>command('chooseClass',{classId:'seed'}));
      }
      if(hidden){
        assert.equal(slot().pendingChoice,'hidden-offer');
        command('hidden',{offerId:slot().hiddenOffer.offerId,accept:true});
      }
      if(AUGMENT_LEVELS.includes(lv)){
        assert.equal(slot().pendingChoice,'augment');
        assert.throws(()=>command('chooseAugment',{pick:'x'}));
        command('chooseAugment',{pick:'abc'[AUGMENT_LEVELS.indexOf(lv)%3]});
      }else if(lv===16){
        assert.equal(slot().pendingChoice,'awakening');
        assert.throws(()=>command('chooseAwakening',{pick:'c'}));
        command('chooseAwakening',{pick:'b'});
      }else assert.equal(slot().pendingChoice,null);
      assert.ok(buildReady(slot()));
      if(lv>=3||!row.hidden)assert.equal(slot().classId,row.id);
      assert.equal(activeSignature(slot()).picks.length,AUGMENT_LEVELS.filter(n=>n<=lv).length);
      assert.equal(Boolean(activeSignature(slot()).domain),lv>=16);
      assert.equal(room.state(p,0).me.inventory.slots[0].ballName,slot().ballName);
      advance();
    }
    assert.equal(slot().ballName,row.n[4]);
    assert.equal(activeSignature(slot()).picks.at(-1).id,'v3:'+row.id+':20:a');
    assert.throws(()=>roll([]));assert.equal(p.inventory.tickets,100-paid);
  }
});

test('signature-v3 · every failure level, protection cost, one shared safety and dormant choices',()=>{
  const chances=[90,87,84,81,78,75,72,69,66,63,60,56,50,44,38,30,24,18,3];
  for(let level=0;level<19;level++){
    for(const used of [true,false])for(const protect of [false,true]){
      const {slot,assign,p,roll}=setup();
      const b=assign('mace',level);b.safeguardUsed=p.inventory.safeguardUsed=used;
      const cost=level<5?1:level===18?3:2;
      const q=forgeQuote(b,protect);
      assert.equal(q.chance,chances[level]);
      if(protect&&!level){assert.throws(()=>roll([],true));continue;}
      assert.equal(q.totalCost,cost*(protect?2:1));
      const target=protect?level:level<=1?level:level<8?level-1:!used?8:level<10?level-2:1;
      assert.equal(q.failureDisplayLevel,target+1);
      const previous=structuredClone(b.augmentPicks);
      const result=roll([.99],protect);
      assert.equal(result.displayLevel,target+1);
      assert.equal(result.ticketCost,q.totalCost);
      assert.equal(p.inventory.tickets,10-q.totalCost);
      assert.deepEqual(slot().augmentPicks,previous);
      assert.equal(slot().classId,level?'mace':'basic');
      assert.equal(p.inventory.safeguardUsed,used||q.safeguard);
    }
  }
  const {p,slot,assign,command,roll,ack}=setup();
  p.inventory.tickets=100;
  command('createBall',{},p,1);
  assign('blade',18);assign('frost',10,p,1);
  const stale=forgeQuote(slot(1));
  roll([.99]);ack();assert.equal(slot().level,8);
  assert.equal(slot().awakeningPick,'b');
  assert.equal(signatureCombatFields(slot()).awakeningPick,null);
  assert.deepEqual(Object.keys(signatureCombatFields(slot()).augmentPicks),['3','6','9']);
  assert.throws(()=>command('enhance',{quote:stale,protect:false},p,1));
  roll([.99],false,1);ack(1);assert.equal(slot(1).level,1);
  for(let lv=10;lv<=19;lv++){roll();ack();assert.ok(buildReady(slot()));}
  assert.equal(activeSignature(slot()).domain.id,'v3:blade:domain:b');
  assert.equal(activeSignature(slot()).picks.length,6);
  const tickets=p.inventory.tickets;
  command('resetBall');assert.equal(slot().level,0);assert.equal(slot().classLocked,false);
  assert.equal(slot().awakeningPick,null);assert.deepEqual(slot().augmentPicks,{});
  command('deleteBall');command('createBall');
  assert.equal(slot().safeguardUsed,true);
  assert.equal(p.inventory.tickets,tickets);
  assert.equal(signatureFailure(14,slot().safeguardUsed,false).failureLevel,1);
});

test('signature-v3 · stale generation, forged result, rapid retry, lock and malformed random draw cannot spend',()=>{
  const {p,slot,command,room,packet,send,roll,ack}=setup();
  const stale=packet('enhance',{quote:forgeQuote(slot()),protect:false});
  command('deleteBall');command('createBall');
  assert.throws(()=>send(stale));
  const q=forgeQuote(slot());
  for(const field of ['totalCost','chance','sourceLevel','targetLevel','generation','instanceId','failureDisplayLevel']){
    assert.throws(()=>command('enhance',{protect:false,quote:{...q,[field]:null}}));
  }
  for(const field of ['success','classId','level','hiddenChance','augmentPicks']){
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
    const r=roll([0,.001499999,.45],protect);
    const raw=slot().hiddenOffer;
    assert.equal(raw.classId,'gravity');
    assert.equal(room.state(p,0).me.inventory.slots[0].hiddenOffer,null);
    assert.equal(room.state(room.teacher,0).me.inventory,undefined);
    assert.equal(p.inventory.tickets,10-(protect?4:2));
    ack();
    assert.deepEqual(room.state(p,0).me.inventory.slots[0].hiddenOffer,raw);
    const accept=decision==='accepted';
    const req=packet('hidden',{accept,offerId:raw.offerId});
    assert.throws(()=>send({...req,offerId:'fake'}));
    assert.throws(()=>send({...req,classId:'prism'}));
    if(decision==='expired'){
      command('createBall',{},p,1);
      room.paused=true;advance(31000);assert.equal(slot().hiddenOffer.offerId,raw.offerId);
      room.paused=false;advance(31000);assert.throws(()=>send(req));
    }else{
      const res=send(req);assert.deepEqual(send(req),res);
      assert.throws(()=>command('hidden',{accept,offerId:raw.offerId}));
    }
    assert.ok(buildReady(slot()));
    assert.equal(slot().hiddenOffer,null);
    assert.equal(slot().lastForge.resultId,r.resultId);
    assert.equal(slot().lastForge.resolvedOffer.decision,decision);
    assert.equal(p.inventory.changePasses,1);
    assert.equal(activeSignature(slot()).domain.id,accept?'v3:gravity:domain:b':'v3:crimson:domain:b');
    assert.equal(slot().augmentPicks[15],'b');
  }
  assert.equal(drawHiddenClass(()=>.0015),null);
  const counts=[0,0,0];
  for(let i=0;i<100000;i++){
    const rng=[i/100000,(i%3+.5)/3];
    const id=drawHiddenClass(()=>rng.shift());
    if(id)counts[HIDDEN_CLASSES.indexOf(id)]++;
  }
  assert.deepEqual(counts,[50,50,50]);
});

test('signature-v3 · a Lv.4 offer expiring or declined updates the same highest-build ledger',()=>{
  for(const expired of [false,true]){
    const {p,room,slot,command,roll,ack,advance,now}=setup();
    roll([0]);ack();command('chooseClass',{classId:'seed'});
    roll();ack();command('chooseAugment',{pick:'b'});
    assert.equal(p.inventory.highestBuild.level,2);
    roll([0,0,.6]);ack();
    const offerId=slot().hiddenOffer.offerId;
    assert.equal(p.inventory.highestBuild.level,2);
    if(expired)advance(31000);
    else command('hidden',{accept:false,offerId});
    assert.equal(slot().pendingChoice,null);
    assert.equal(slot().lastForge.resolvedOffer.decision,expired?'expired':'declined');
    assert.equal(p.inventory.highestBuild.level,3);
    const highest=room.state(p,now()).me.inventory.highestBuild;
    assert.equal(highest.ballId,'v3:seed:4');
    assert.deepEqual(highest.augmentPicks,{3:'b'});
    assert.equal(p.inventory.tickets,7);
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

test('signature-v3 · official results grant one pass to both, preserve all picks and block farming',()=>{
  for(const mode of ['ranking','tournament']){
    const {p,q,room,command,slot,assign,waitForEnd,students,now}=setup(mode);
    assign('mace',15);assign('blade',15,q);
    room.advance(0);
    if(mode==='ranking'){
      for(const s of students)command('queue',{},s);
      const match=[...room.ranking.active.values()][0];
      room.ranking.settle(match,true,'void');
      assert.equal(p.inventory.changePasses,0);
      for(const s of students)command('queue',{},s);
      assert.throws(()=>command('resetBall'));
      assert.throws(()=>command('changeClass',{classId:'frost',confirm:true}));
    }else room.advance(0);
    waitForEnd();
    for(const s of students)assert.equal(s.inventory.changePasses,1);
    if(mode==='ranking'){
      const record=room.ranking.replay(p,p.recentMatches[0]);
      for(const [key,value] of Object.entries(SIGNATURE_META))assert.equal(record.snapshot[key],value);
      const frozen=record.snapshot.frozenBuilds.find(b=>b.id===p.id);
      assert.equal(frozen.awakeningPick,'b');
      const before=structuredClone(slot().augmentPicks);
      assert.throws(()=>command('changeClass',{classId:'mace',confirm:true}));
      assert.throws(()=>command('changeClass',{classId:'gravity',confirm:true}));
      assert.throws(()=>command('changeClass',{classId:'bolt',confirm:false}));
      command('changeClass',{classId:'bolt',confirm:true});
      assert.equal(slot().classId,'bolt');assert.deepEqual(slot().augmentPicks,before);
      assert.equal(activeSignature(slot()).domain.id,'v3:bolt:domain:b');
      assert.equal(frozen.classId,'mace');
      room.ranking.replay(p,p.recentMatches[0]);
      assert.equal(p.inventory.changePasses,0);
      assert.throws(()=>command('changeClass',{classId:'mace',confirm:true}));
      for(const s of students)command('queue',{},s);
      waitForEnd();
      assert.equal(p.inventory.changePasses,0);
      room.ranking.finish();
    }
    room.reset(now());room.startQuiz(now());
    assert.equal(q.inventory.changePasses,1);
    assert.equal(p.inventory.changePasses,mode==='ranking'?0:1);
    room.ranking.awardChangePass(p);
    assert.equal(p.inventory.changePasses,mode==='ranking'?0:1);
  }
  const solo=setup('tournament',1);
  solo.room.advance(0);solo.room.advance(0);
  assert.equal(solo.p.inventory.changePasses,0);
});

test('signature-v3 · real WebSocket reconnect replays one receipt and excludes incompatible room versions',async t=>{
  const password='local-classroom-test';
  const app=createGameServer({production:false,password,origins:[]});
  app.server.listen(0,'127.0.0.1');await once(app.server,'listening');
  const peers=[],open=async()=>{const peer=await TestPeer.connect('ws://127.0.0.1:'+app.server.address().port+'/ws');peers.push(peer);return peer;};
  t.after(async()=>{for(const p of peers)p.disconnect();await app.close();});
  const teacher=await open(),student=await open(),other=await open();
  const {code}=await teacher.send('create',{...SIGNATURE_HANDSHAKE,password});
  await teacher.until(p=>p.state?.room.rulesetId===SIGNATURE_RULESET);
  await assert.rejects(other.send('join',{code,name:'v2'}));
  await assert.rejects(other.send('join',{...SIGNATURE_HANDSHAKE,abilityRevision:0,code,name:'v3'}));
  const {token}=await student.send('join',{...SIGNATURE_HANDSHAKE,code,name:'서버'});
  await teacher.send('start');await teacher.until(p=>p.state.room.phase==='QUIZ');
  await teacher.send('advance',{confirm:true});await student.until(p=>p.state?.room.phase==='FORGE');
  const room=app.rooms.get(code);
  const b=student.state.me.inventory.slots[0];
  room.signatureDraw=()=>0;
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
  let draws=0;
  room.signatureDraw=()=>{draws++;return 0;};
  const next=current(resumed);
  const upgrade={...signatureRef(next),protect:false,quote:forgeQuote(next)};
  const paid=await resumed.send('enhance',upgrade,'hidden-payment');
  await resumed.until(peer=>current(peer).lastForge?.resultId===paid.resultId);
  assert.equal(current(resumed).hiddenOffer,null);
  await acknowledge(resumed,paid);
  const offer=current(resumed).hiddenOffer;
  assert.ok(offer.offerId);
  resumed.disconnect();
  const third=await open();
  await third.send('resume',{...SIGNATURE_HANDSHAKE,code,token});
  await third.until(peer=>current(peer)?.hiddenOffer?.offerId===offer.offerId);
  assert.deepEqual(await third.send('enhance',upgrade,'hidden-payment'),paid);
  const accept={...signatureRef(current(third)),offerId:offer.offerId,resultId:paid.resultId,accept:true};
  const result=await third.send('hidden',accept,'accept');
  assert.deepEqual(await third.send('hidden',accept,'accept'),result);
  await assert.rejects(third.send('hidden',accept,'late'));
  await third.until(peer=>current(peer).classId===offer.classId);
  assert.equal(current(third).pendingChoice,'augment');
  assert.equal(third.state.me.inventory.tickets,8);
  assert.equal(draws,3);
  assert.equal(room.students.size,1);
});
