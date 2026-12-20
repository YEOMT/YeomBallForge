import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {combatTarget} from '../public/duo-target.js';
import {EndPresentation,hasDuelResult} from '../public/end-presentation.js';

const mount=new URL('../public/packages/',import.meta.url).href;
const hooks=registerHooks({resolve(specifier,ctx,next){
  if(specifier.startsWith('./packages/')&&new URL(specifier,ctx.parentURL).href.startsWith(mount))
    return next(new URL('../'+specifier.slice(2),import.meta.url).href,ctx);
  return next(specifier,ctx);
}});
const {actDuo,formation,consentPanel,duoOutcome,teacherOperation,namesFor,partnerInfo}=await import('../public/duo316.js');
hooks.deregister();

function session(){
  const roster=['<별>','가을','하늘','겨울'].map((name,i)=>({id:'p'+i,name,ready:true,online:true,displayLevel:1,available:true}));
  const duos=[0,1].map(i=>({id:'d'+i,seats:roster.slice(i*2,i*2+2),source:'free',locked:false}));
  const duo={duos,roster,phase:'forming',formationRevision:4,remainingMs:1000};
  const room={settings:{partyMode:'duo',formationSeconds:60},players:roster,phase:'LOBBY',bank:{count:50},duo};
  const commands=[];
  return {room,commands,me:roster[0],teacher:false,render(){},cmd:(...args)=>commands.push(args)};
}

test('DUO 316 · paired seats do not expose extra controls, HTML or other pending requests',async()=>{
  const s=session(),d=s.room.duo;
  const html=formation(s);
  assert.doesNotMatch(html,/<별>|짝 신청|고정 해제|하늘|겨울/);
  assert.match(html,/&lt;별&gt;/);
  assert.match(html,/짝 풀기/);
  d.duos[0].locked=true;
  assert.doesNotMatch(formation(s),/짝 풀기/);
  assert.match(partnerInfo(s),/가을/);
  s.teacher=true;
  d.duos[0].locked=false;
  await actDuo(s,'duo.pick','p0');
  s.modal=async(title,details)=>{
    assert.match(details,/하늘 × 가을/);
    d.formationRevision++;
    return true;
  };
  await actDuo(s,'duo.pick','p2');
  assert.deepEqual(s.commands,[['formation.swap',{formationRevision:4,ids:['p0','p2']}]]);
});

test('DUO 316 · reopened roster stays editable while paused, rejects incomplete confirmation',async()=>{
  const s=session(),r=s.room,d=r.duo;
  s.teacher=true;r.phase='ACTIVE';r.paused=true;d.phase='review';
  const confirm=/data-action="formation.confirm"[^>]*disabled/;
  assert.doesNotMatch(teacherOperation(r,false),confirm);
  await actDuo(s,'formation.confirm');
  assert.deepEqual(s.commands,[['formation.confirm',{formationRevision:4}]]);
  d.duos.pop();
  assert.match(teacherOperation(r,false),confirm);
});

test('DUO 316 · four-slot consent is visible only to participants and does not send a chosen seat',async()=>{
  const s=session(),d=s.room.duo;
  d.invite={kind:'final',id:'ask1',remainingMs:14000,seats:d.roster.map((p,i)=>({...p,accepted:i!==0}))};
  assert.match(consentPanel(s),/3\/4 수락/);
  assert.match(consentPanel(s),/대결 수락/);
  await actDuo(s,'duo.consent','ask1');
  assert.deepEqual(s.commands,[['duo.consent',{formationRevision:4,inviteId:'ask1'}]]);
  d.invite.seats[0].accepted=true;
  assert.match(consentPanel(s),/수락 취소/);
  s.teacher=true;
  assert.equal(consentPanel(s),'');
  s.teacher=false;s.me={id:'spectator'};
  assert.equal(consentPanel(s),'');
});

test('DUO 316 · visual targeting reads the actual live enemy and never substitutes a second target',()=>{
  const balls=['A1','A2','B1','B2'].map(id=>({id,teamId:id[0],alive:true}));
  balls[0].targetId='B2';
  assert.equal(combatTarget(balls[0],balls),balls[3]);
  assert.equal(combatTarget(balls[0],balls,'B1'),balls[2]);
  assert.equal(combatTarget(balls[0],balls,'A2'),undefined);
  balls[3].alive=false;
  assert.equal(combatTarget(balls[0],balls),undefined);
  assert.equal(combatTarget({id:'A1'},balls),balls[1]);
});

test('DUO 316 · one four-person ending for a comeback and two names on each side',()=>{
  const players=session().room.players.map((p,i)=>({...p,teamId:i<2?'A':'B'}));
  const outcome={winnerTeamId:'A',reason:'ko',comeback:true,winnerId:'p1'};
  const frame={done:true,id:'cup',mode:'duo',tick:2400,balls:players,outcome};
  assert.equal(hasDuelResult(frame),false);
  const clock=new EndPresentation(()=>{});
  try{
    assert.ok(clock.start(frame,'cup'));
    assert.equal(clock.frame,frame);
    assert.match(duoOutcome(outcome,players),/&lt;별&gt; × 가을 승리.*혼자서 역전/);
    assert.equal(namesFor(players.map(p=>p.name)),'<별> × 가을 vs 하늘 × 겨울');
  }finally{clock.cancel();}
});
