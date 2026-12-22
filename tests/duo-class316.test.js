import test from 'node:test';
import assert from 'node:assert/strict';
import {Room} from '../apps/server/room.js';
import {aiBuild,aiPolicy,occupants,combatant} from '../apps/server/duo-roster.js';
import {SIGNATURE_RULESET,SIGNATURE_CLASSES} from '../packages/content/signature-v3.js';
import {signatureReady,signaturePreset} from '../packages/content/signature-build.js';
import {effectiveDisplayLevel} from '../packages/content/economy.js';
import {MAX_STUDENTS} from '../packages/protocol/index.js';

function lesson(count=4){
  const r=new Room('123456',0,SIGNATURE_RULESET),host=r.teacher;
  host.socket={readyState:1};
  const students=Array.from({length:count},(_,i)=>{
    const p=r.add(i<2?'동명인':'학생'+i);
    p.socket={readyState:1};
    return p;
  });
  let command=0;
  const send=(p,type,data={},now=0)=>r.dispatch(p,{runId:r.runId,commandId:'t'+(++command),
    type,formationRevision:r.duo.formationRevision,...data},now);
  const teach=(type,data,now)=>send(host,type,data,now);
  teach('settings',{partyMode:'duo',mode:'ranking',finalMode:'league_only'});
  const begin=()=>{teach('formation.start');teach('formation.close');teach('formation.confirm');};
  const active=()=>{
    begin();
    for(let i=0;i<2;i++)teach('advance',{confirm:true});
    assert.equal(r.phase,'ACTIVE');
  };
  return {r,host,students,teach,send,begin,active,c:r.duo};
}
const byId=c=>[...c.duos.values()];
const match=c=>byId(c).slice(0,2).flatMap(d=>occupants(c.room,d));
const sorted=c=>byId(c).flatMap(d=>d.ids).sort();

for(const n of [1,2,3,4,7,26,27,28,MAX_STUDENTS]){
  test('316 roster · '+n+' students, actual room boundaries, unique seats',()=>{
    const {r,students,teach,begin,c}=lesson(n);
    assert.throws(()=>teach('start'));
    if(n<3)return assert.throws(begin,/3명/);
    begin();
    if(n===MAX_STUDENTS)assert.throws(()=>r.add('한 명 더'),/정원/);
    assert.equal(byId(c).length,Math.ceil(n/2));
    assert.equal(byId(c).filter(d=>d.botId).length,n%2);
    assert.equal(new Set(sorted(c)).size,n+n%2);
    for(const p of students)assert.ok(c.forPlayer(p.id));
    assert.equal(r.active().length,n);
    assert.equal(r.ranking.clockMs,0);
    assert.equal(r.phase,'QUIZ');
    assert.equal(c.standings().flatMap(d=>d.seats).filter(s=>s.name.includes('동명인 (')).length,2);
    if(n<MAX_STUDENTS)assert.equal(r.add('지각').waiting,true);
  });
}

test('316 free pairing · preserves 11 teams, shuffles five, crossed requests, close resend, private IDs',()=>{
  const {students:a,teach,send,c,r}=lesson(27);
  teach('formation.start');
  for(let i=0;i<22;i+=2){
    const {pairId}=send(a[i],'pair.request',{targetId:a[i+1].id});
    assert.equal(send(a[i+1],'pair.request',{targetId:a[i].id}).pairId,pairId);
    assert.equal(c.view(a[26],0).pair,undefined);
    assert.throws(()=>send(a[i],'pair.accept',{pairId}));
    send(a[i+1],'pair.accept',{pairId});
  }
  const preserved=structuredClone(byId(c));
  const packet={commandId:'close-1',formationRevision:c.formationRevision};
  const close=teach('formation.close',packet,3000);
  const seats=sorted(c);
  assert.deepEqual(teach('formation.close',packet,3001),close);
  assert.deepEqual(sorted(c),seats);
  assert.equal(byId(c).length,14);
  assert.deepEqual(byId(c).slice(0,11),preserved);
  assert.equal(r.state(a[5],3002).room.duo.duos.length,14);
  teach('formation.reroll');
  assert.deepEqual(byId(c).slice(0,11),preserved);
  teach('formation.confirm',{},3005);
  assert.equal(r.deadline,63005);
});

for(const at of [29999,30000,30001]){
  test('316 cutoff · acceptance at '+at,()=>{
    const {students:[a,b],send,teach,c}=lesson();
    teach('formation.start',{seconds:30});
    const {pairId}=send(a,'pair.request',{targetId:b.id},26000);
    const decide=()=>send(b,'pair.accept',{pairId},at);
    if(at<30000){decide();assert.equal(c.forPlayer(a.id).source,'free');}
    else{assert.throws(decide);assert.equal(c.forPlayer(a.id).source,'auto');}
  });
}
test('316 formation · pause, extend, edit conflicts, lock, swap, attendance, undo and no reassignment on disconnect',()=>{
  const {students:[a,b,d,e],send,teach,c,r}=lesson();
  teach('formation.start',{seconds:30});
  const req=send(a,'pair.request',{targetId:b.id});
  teach('pause',{},9000);
  r.tick(50000);
  assert.equal(c.view(a).remainingMs,21000);
  teach('resumeGame',{},50000);
  teach('formation.extend',{},51000);
  assert.equal(c.view(a).remainingMs,50000);
  assert.throws(()=>send(b,'pair.accept',req,56000));
  teach('formation.pair',{ids:[a.id,b.id]},56001);
  const id=c.forPlayer(a.id).id;
  const rev=c.formationRevision;
  assert.throws(()=>send(a,'formation.close'));
  teach('formation.pin',{duoId:id,locked:true});
  assert.throws(()=>teach('formation.close',{formationRevision:rev}));
  assert.throws(()=>send(b,'pair.leave',{duoId:id}));
  assert.throws(()=>teach('formation.split',{duoId:id}));
  teach('formation.close');
  assert.throws(()=>teach('formation.swap',{ids:[a.id,e.id]}));
  teach('formation.pin',{duoId:id,locked:false});
  teach('formation.swap',{ids:[a.id,e.id]});
  assert.equal(c.forPlayer(e.id).id,id);
  teach('formation.undo');
  assert.equal(c.forPlayer(a.id).id,id);
  assert.throws(()=>teach('formation.undo'));
  d.socket=null;c.disconnect(d);
  assert.equal(c.forPlayer(d.id).botId,undefined);
  teach('formation.attendance',{targetId:d.id,absent:true});
  assert.throws(()=>teach('formation.confirm'));
  teach('formation.shuffle');
  const bot=c.forPlayer(e.id).botId;
  teach('formation.swap',{ids:[bot,b.id]});
  assert.equal(c.forPlayer(bot).id,id);
  assert.equal(c.forPlayer(b.id).id,c.forPlayer(e.id).id);
  teach('formation.confirm');
  assert.equal(r.active().length,3);
});
test('316 AI · all 69 levels, full picks, fixed class, reset, reselect and immutable invitation',()=>{
  const policy=aiPolicy('fixed');
  assert.equal(Object.values(SIGNATURE_CLASSES).filter(c=>!c.hidden).length,35);
  for(const delta of [-1,0,1])for(let l=1;l<=23;l++){
    const bot=aiBuild({...policy,delta},l);
    const actual=l===1?1:Math.min(23,Math.max(1,l+delta));
    assert.equal(effectiveDisplayLevel(bot),actual);
    assert.ok(signatureReady(bot)&&!bot.hidden);
    assert.equal(bot.classId,actual===1?'basic':policy.classId);
    assert.deepEqual(Object.keys(bot.augmentPicks).map(Number),[3,6,9,12,15,18,20].filter(x=>x<=actual));
    assert.equal(Boolean(bot.awakeningPick),actual>=16);
    assert.equal(Boolean(bot.finalBulkPick),actual===23);
  }
  const {active,r,c}=lesson(3);active();
  const team=byId(c).find(d=>d.botId);
  const human=r.students.get(team.ids[0]);
  const bot=()=>occupants(r,team).find(p=>p.ai);
  const b=bot();
  human.inventory.slots[1]={...signaturePreset('sig_potential',19,'abc','b',3,'c'),slotId:1};
  human.inventory.battleSlotId=1;
  const high=bot();
  assert.ok(effectiveDisplayLevel(high.build)>=22);
  human.inventory.battleSlotId=null;
  assert.deepEqual(bot(),b);
  assert.equal(c.view(human).duos.find(d=>d.id===team.id).seats[0].ready,false);
  human.inventory.battleSlotId=1;
  assert.deepEqual(bot(),high);
  assert.ok(!r.students.has(high.id));
});
test('316 consent · enforcement, stale builds, disconnect, timeout, four independent approvals and withdrawal while queued',()=>{
  const {c,r,active,send,students,host}=lesson();active();
  let count=0,capacity=false,started;
  r.ranking.startDuoMatch=inv=>{if(!capacity)return false;count++;started=inv;};
  const [a,b,d,e]=match(c);
  const ask=()=>send(a,'duo.challenge',{duoId:c.forPlayer(d.id).id});
  const res=ask();
  assert.equal(c.view(host).invite,undefined);
  assert.equal(c.view(d).invite.seats.filter(s=>s.accepted).length,1);
  assert.throws(()=>send(b,'duo.consent',{...res,playerId:d.id}));
  assert.throws(()=>send(d,'duo.challenge',{duoId:c.forPlayer(a.id).id}));
  send(b,'duo.consent',res);
  send(d,'duo.consent',res);
  assert.equal(count,0);
  send(e,'duo.consent',res);
  assert.equal(c.view(e).invite.status,'ready');
  send(a,'duo.withdraw',res);
  assert.equal(c.invites.live.size,0);
  r.tick(10000);ask();
  d.inventory.slots[0].revision++;
  c.validateLeague();
  assert.equal(c.invites.bySeat.size,0);
  r.tick(20000);ask();
  c.disconnect(d);
  assert.equal(c.invites.live.size,0);
  assert.throws(ask,/10초/);
  r.tick(30000);ask();r.tick(60001);
  ask();
  r.tick(80001);
  assert.equal(c.invites.live.size,0);
  const next=send(a,'duo.quick',{},80002);
  assert.ok(c.view(a).invite.seats.every(s=>!s.accepted));
  for(const s of students.slice(0,3))send(s,'duo.consent',next,80003);
  assert.equal(count,0);
  capacity=true;
  const packet={...next,commandId:'last'};
  send(students[3],'duo.consent',packet,80004);
  send(students[3],'duo.consent',packet,80004);
  assert.equal(count,1);
  assert.equal(c.invites.bySeat.size,0);
  assert.deepEqual(started.ratings,[1000,1000]);
  const copy=structuredClone(started.builds);
  students[0].inventory.slots[0].level=1;
  assert.deepEqual(started.builds,copy);
  assert.equal(c.canReopen,false);
});
test('316 AI consent · only bot responds automatically, no hidden bonus, reconnection after official start',()=>{
  const {r,c,active,students,send}=lesson(3);active();
  let launches=0;
  const [a,b,d]=students;
  r.ranking.startDuoMatch=inv=>{launches++;assert.equal(inv.seats.length,4);};
  const ask=send(a,'duo.quick');
  assert.equal(c.view(d).invite.seats.filter(s=>s.accepted).length,1);
  for(const p of [a,b])send(p,'duo.consent',ask);
  assert.equal(launches,0);
  send(d,'duo.consent',ask);
  c.disconnect(a);
  assert.equal(launches,1);
  assert.equal(r.active().length,3);
});
test('316 reopen · cancels outstanding seats only, progression and clock survive reconfirmation',()=>{
  const {active,r,c,teach,send,students:[a]}=lesson();active();
  send(a,'duo.quick',{},500);
  const stable=structuredClone(a.inventory);
  teach('formation.reopen',{},1000);
  assert.ok(r.paused);
  assert.equal(c.invites.live.size,0);
  r.tick(31000);
  assert.equal(r.ranking.clockMs,1000);
  teach('formation.confirm',{},31000);
  assert.equal(r.paused,false);
  assert.deepEqual(a.inventory,stable);
  assert.equal(r.deadline,930000);
});
test('316 final · four seats consent each round, no teacher consent, no implicit timeout start',()=>{
  const {c,r,active,students,send,host}=lesson();active();
  const builds=match(c).map(p=>combatant(r,p));
  const offer=c.offerFinal('final',builds,0);
  assert.throws(()=>send(host,'duo.consent',{inviteId:offer.id}));
  r.tick(20000);
  assert.equal(c.finalReady('final'),false);
  assert.equal(c.finalStatus('final').status,'expired');
  const next=c.offerFinal('final',builds,20001);
  assert.notEqual(next.id,offer.id);
  for(const s of students){
    assert.equal(c.finalReady('final'),false);
    send(s,'duo.consent',{inviteId:next.id},20002);
  }
  assert.equal(c.finalReady('final'),true);
  assert.ok(c.finalStatus('final').seats.every(s=>s.accepted));
  assert.equal(c.finalStatus('final').id,undefined);
  c.consumeFinal('final');
  assert.equal(c.finalReady('final'),false);
  assert.equal(c.invites.live.size,0);
});
test('316 registration · team Elo and participation credited once, opponent and class caps',()=>{
  const {c,active,students}=lesson(14);active();
  const [d,...others]=byId(c);
  const pair=[d.id,others[0].id];
  const prior=c.project(pair,d.id);
  assert.equal(d.officialMatches,0);
  assert.equal(c.settle('first',pair,d.id),true);
  assert.deepEqual(c.standings(),prior);
  assert.equal(c.settle('first',pair,d.id),false);
  assert.equal(d.officialMatches,1);
  assert.equal(d.rating,1020);
  for(let i=0;i<6;i++)c.settle('loop'+i,pair,d.id);
  assert.equal(d.activityPoints,15);
  for(const x of others.slice(1))for(let i=0;i<6;i++)c.settle(x.id+i,[d.id,x.id],d.id);
  assert.equal(d.activityPoints,90);
  assert.ok(students.every(p=>p.activityPoints===0&&p.wins===0));
});
test('316 quiz · eleven awards, incorrect reset, private wallet and zero shared rewards',()=>{
  const {begin,c,students:[a],send}=lesson();begin();
  const b=occupants(c.room,c.forPlayer(a.id)).find(p=>p!==a);
  const answer=correct=>{
    const q=a.rankingQuestion;
    const choice=q.answers.find(x=>(x.id===q.correctAnswer.id)===correct);
    return send(a,'answer',{questionId:q.id,attemptId:q.attemptId,answerId:choice.id}).awarded;
  };
  assert.deepEqual(Array.from({length:11},()=>answer(true)),[2,2,3,3,4,4,5,5,5,6,6]);
  assert.equal(answer(false),0);
  assert.equal(answer(true),2);
  assert.equal(b.inventory.tickets,10);
  assert.equal(b.quizStreak,0);
  assert.doesNotMatch(JSON.stringify(c.view(b)),/correctAnswer|pendingChoice|classOffer|tickets|hiddenOffer/);
});

test('316 invitation occupancy · AI challenge cancellation and stable AI core, class and direction',()=>{
  const {active,r,c,send}=lesson(3);active();
  const team=byId(c).find(x=>x.botId),other=byId(c).find(x=>!x.botId);
  const [human]=occupants(r,team);
  const slot=human.inventory.slots[0];
  Object.assign(slot,signaturePreset('sig_meteor',19,'abb','a',3,'a'));
  const ask=()=>send(human,'duo.challenge',{duoId:other.id});
  const before=ask();
  const inv=c.invites.bySeat.get(human.id);
  const ai=structuredClone(inv.builds[1]);
  assert.equal(ai.ai,true);
  assert.ok(signatureReady(ai));
  send(human,'duo.withdraw',before);
  r.tick(10000);ask();
  assert.deepEqual(c.invites.bySeat.get(human.id).builds[1],ai);
  human.inventory.battleSlotId=null;
  c.validateLeague();
  assert.equal(c.invites.live.size,0);
  assert.equal(c.invites.ready.size,0);
  assert.equal(c.invites.bySeat.size,0);
  assert.equal(c.completed.size,0);
  assert.equal(c.forPlayer(human.id).rating,null);
});

test('316 official lock · placement average before the first start, never on later upgrades',()=>{
  const {active,r,c,send}=lesson();active();
  const [a,b,d,e]=match(c);
  Object.assign(a.inventory.slots[0],signaturePreset('sig_meteor',3));
  Object.assign(b.inventory.slots[0],signaturePreset('sig_potential',4));
  const started=[];
  r.ranking.startDuoMatch=inv=>{started.push(inv.ratings);return true;};
  const launch=()=>{
    const packet=send(a,'duo.challenge',{duoId:c.forPlayer(d.id).id});
    for(const p of [b,d,e])send(p,'duo.consent',packet);
  };
  launch();
  assert.deepEqual(started[0],[1018,1000]);
  Object.assign(a.inventory.slots[0],signaturePreset('sig_meteor',19,'a','b',3,'b'));
  r.tick(10000);launch();
  assert.deepEqual(started[1],started[0]);
});

test('316 final retry · disconnect releases every seat, cancellation clears all including AI, cannot approve an old offer',()=>{
  const {active,r,c,students,send}=lesson(3);active();
  const roster=match(c).map(p=>combatant(r,p));
  const offer=c.offerFinal('m',roster,0);
  const [a,b]=students;
  send(a,'duo.consent',{inviteId:offer.id});
  c.disconnect(b);
  assert.equal(c.finalStatus('m').status,'expired');
  assert.equal(c.invites.bySeat.size,0);
  const next=c.offerFinal('m',roster,1);
  assert.notEqual(offer.id,next.id);
  assert.throws(()=>send(a,'duo.consent',{inviteId:offer.id}));
  assert.throws(()=>send(a,'duo.consent',{inviteId:next.id,studentId:b.id}));
  assert.equal(c.finalStatus('m').seats.filter(s=>s.accepted).length,1);
  c.cancelFinal('m');
  assert.equal(c.finalStatus('m'),null);
  assert.equal(c.invites.live.size,0);
});

test('316 privacy · shared standings exclude host-only reasons and precise invitation identities',()=>{
  const {active,host,c,teach,send}=lesson(6);active();
  const [a,b,d]=match(c);
  const idle=byId(c)[2];
  send(a,'duo.challenge',{duoId:c.forPlayer(d.id).id});
  const why='교사가 기록한 기권 사유';
  teach('formation.forfeit',{duoId:idle.id,reason:why});
  assert.equal(c.view(host).duos.find(t=>t.id===idle.id).forfeitReason,why);
  const view=c.view(b);
  assert.ok(view.invite);
  assert.ok(!JSON.stringify(view).includes(why));
  assert.equal(c.view(c.room.students.get(idle.ids[0])).invite,undefined);
  assert.equal(c.view(host).invite,undefined);
  assert.equal(c.standings().find(t=>t.id===idle.id).eligible,false);
  c.endLeague();
  assert.equal(c.invites.live.size,0);
  assert.equal(c.invites.bySeat.size,0);
  assert.equal(c.invites.ready.size,0);
});

test('316 simultaneous pairing · fifteen independent approvals, no last-writer loss or stale host edits',()=>{
  const {students,c,send,teach}=lesson(30);
  teach('formation.start');
  const formationRevision=c.formationRevision;
  const responses=[];
  for(let i=0;i<students.length;i+=2){
    const {pairId}=send(students[i],'pair.request',{targetId:students[i+1].id},1000);
    responses.push({pairId,formationRevision});
  }
  for(const [index,reply] of responses.entries())send(students[index*2+1],'pair.accept',reply,1250);
  assert.throws(()=>teach('formation.close',{formationRevision},1250));
  teach('formation.close',{},1300);
  assert.equal(c.duos.size,15);
  assert.equal(new Set(sorted(c)).size,30);
  assert.ok(byId(c).every(d=>d.source==='free'));
});

test('318 shared outgoing cooldown survives refusal and alternation, fourth request within a minute',()=>{
  const {active,c,send}=lesson();active();
  const [a,b,d]=match(c);
  for(let i=0;i<5;i++){
    const at=i*10000;
    const inv=send(i%2?a:b,'duo.quick',{},at);
    send(d,'duo.withdraw',inv,at);
    assert.equal(c.view(a).challenge.remainingMs,10000);
    assert.throws(()=>send(i%2?b:a,'duo.challenge',{duoId:c.forPlayer(d.id).id},at+9999),/1초/);
  }
});
test('318 partner-only atomic gift, journal replay and locked wallets',()=>{
  const {active,c,send,r,teach}=lesson();active();
  const [a,b,d]=match(c);
  a.inventory.tickets=13;b.inventory.tickets=1;
  const gift={amount:10,partnerId:b.id,commandId:'once'};
  const pay=fields=>send(a,'duo.gift',fields);
  assert.equal(pay(gift).tickets,3);
  assert.deepEqual(pay(gift),{amount:10,partnerId:b.id,tickets:3});
  assert.match(c.view(b).notice,/10장/);
  for(const amount of [4,0,-1,1.5,'2',Infinity])assert.throws(()=>pay({amount,partnerId:b.id}));
  for(const partnerId of [a.id,d.id])assert.throws(()=>pay({amount:1,partnerId}));
  const payOne=()=>pay({amount:1,partnerId:b.id});
  b.currentMatch='match';assert.throws(payOne);b.currentMatch=null;
  const inv=send(d,'duo.quick');assert.throws(payOne);send(a,'duo.withdraw',inv);
  teach('pause');assert.throws(payOne);teach('resumeGame');
  r.choiceOnly=true;assert.throws(payOne);r.choiceOnly=false;
  assert.deepEqual([a.inventory.tickets,b.inventory.tickets],[3,11]);
  assert.equal(payOne().tickets,2);
  assert.equal(b.inventory.tickets,12);
});
test('318 AI cannot receive gifts',()=>{
  const {active,c,send}=lesson(3);active();
  const d=byId(c).find(x=>x.botId);
  assert.throws(()=>send(occupants(c.room,d)[0],'duo.gift',{amount:1,partnerId:d.botId}));
});
test('318 gifts during quiz and forge preserve the combined wallet and require a live, current partner',()=>{
  const {begin,c,send,teach,r}=lesson();begin();
  const [a,b]=match(c);
  const give=(extra={})=>send(a,'duo.gift',{amount:2,partnerId:b.id,...extra});
  a.inventory.tickets=9;b.inventory.tickets=1;
  for(const phase of ['QUIZ','FORGE']){
    assert.equal(r.phase,phase);
    const before=[a.inventory.tickets,b.inventory.tickets];
    b.socket.readyState=3;assert.throws(()=>give());b.socket.readyState=1;
    assert.throws(()=>give({formationRevision:c.formationRevision-1}));
    give();
    assert.deepEqual([a.inventory.tickets,b.inventory.tickets],[before[0]-2,before[1]+2]);
    if(phase==='QUIZ')teach('advance',{confirm:true});
  }
});
