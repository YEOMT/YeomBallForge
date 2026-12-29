import test from 'node:test';
import assert from 'node:assert/strict';
import {Room} from '../tools/connected-room.js';
import {LAST_PICK_IDS} from '../packages/content/last-pick.js';

function start(settings={},count=4){
  const room=new Room('325003',0,'signature-v3');
  const ps=Array.from({length:count},(_,i)=>room.add('학생'+i));
  let now=0,n=0;
  const act=(type,fields={},p=room.teacher)=>room.dispatch(p,{
    type,runId:room.runId,phaseRevision:room.phaseRevision,phase:room.phase,commandId:'c'+(++n),
    formationRevision:room.duo.formationRevision,matchId:room.teamFinal?.currentMatchId,
    stageRevision:room.teamFinal?.stageRevision,...fields
  },now);
  const tick=ms=>room.tick(now+=ms);
  const view=(p=room.teacher)=>room.state(p,now);
  act('settings',{mode:'ranking',finalMode:'individual_tournament',lastPick:true,...settings});
  if(settings.partyMode==='duo'){
    act('formation.start');act('formation.close');act('formation.confirm');
  }else act('start');
  tick(120000);
  const end=()=>{act('endSession',{confirm:true});tick(5000);};
  return {room,ps,act,view,tick,end};
}

test('last pick is opt-in, cannot run in league-only and accepts boolean settings only',()=>{
  for(const settings of [{lastPick:'true'},{overdrive:1}])assert.throws(()=>start(settings),/특별 규칙/);
  const legacy=new Room('325009',0);
  assert.equal(legacy.settings.lastPick,false);
  assert.throws(()=>legacy.teacherAction({type:'settings',lastPick:true,finalMode:'individual_tournament'},0),/특별 규칙/);
  const bye=start({mode:'tournament'},1);
  assert.equal(bye.room.phase,'LOCKED');
  assert.equal(bye.room.lastPickIds,null);
  const league=start({finalMode:'league_only'});
  assert.equal(league.room.settings.lastPick,false);
  league.end();
  assert.equal(league.room.phase,'RESULTS');
  assert.equal(league.view().room.lastPickIds,undefined);
  const disabled=start({lastPick:false,mode:'tournament'});
  assert.equal(disabled.room.phase,'LOCKED');
  assert.equal(disabled.room.lastPickIds,null);
});

test('solo tournament pick is private, resumable, pause-aware, one per seat and final-only',()=>{
  const {room,act,ps,tick,view}=start({mode:'tournament',overdrive:true});
  assert.equal(room.phase,'LAST_PICK');
  assert.equal(room.competition,null);
  assert.deepEqual(view().room.lastPick,{total:4,selected:0,durationMs:15000});
  assert.equal(view().me.lastPick,undefined);
  const [a,b]=ps,offer=view(a).me.lastPick;
  assert.equal(offer.choices.length,3);
  assert.equal(new Set(offer.choices).size,3);
  assert.ok(offer.choices.every(id=>LAST_PICK_IDS.includes(id)));
  assert.equal(offer.chosenId,null);
  const lastPickId=offer.choices[1];
  const late=room.add('대기자');
  assert.equal(view(late).me.lastPick,undefined);
  for(const p of [room.teacher,late])assert.throws(()=>act('chooseLastPick',{lastPickId},p));
  tick(5000);act('pause');tick(30000);
  assert.equal(view(a).room.remainingMs,10000);
  assert.throws(()=>act('chooseLastPick',{lastPickId},a));
  act('resumeGame');
  a.socket=null;
  a.epoch++;
  a.socket={readyState:1};
  assert.deepEqual(view(a).me.lastPick,offer);
  for(const invalid of [{phaseRevision:0},{phaseRevision:undefined},{connectionEpoch:a.epoch-1},
    {lastPickId:LAST_PICK_IDS.find(id=>!offer.choices.includes(id))}]){
    assert.throws(()=>act('chooseLastPick',{lastPickId,...invalid},a));
  }
  const choose=()=>act('chooseLastPick',{lastPickId,commandId:'manual'},a);
  assert.deepEqual(choose(),{lastPickId});
  assert.deepEqual(choose(),{lastPickId});
  assert.throws(()=>act('chooseLastPick',{lastPickId:offer.choices[0]},a));
  assert.equal(view().room.lastPick.selected,1);
  assert.equal(view(a).me.lastPick.chosenId,lastPickId);
  assert.equal(view(b).me.lastPick.chosenId,null);
  assert.equal(view(b).room.lastPickIds,undefined);
  const ids={[a.id]:lastPickId};
  for(const p of ps.slice(1)){
    ids[p.id]=view(p).me.lastPick.choices[2];
    act('chooseLastPick',{lastPickId:ids[p.id]},p);
  }
  assert.equal(room.phase,'LOCKED');
  assert.deepEqual(view().room.lastPickIds,ids);
  assert.ok(Object.isFrozen(room.lastPickIds));
  assert.equal(view(a).me.lastPick,undefined);
  assert.deepEqual(choose(),{lastPickId});
  assert.throws(()=>act('chooseLastPick',{lastPickId},a));
  for(const p of ps){
    assert.equal(room.competition.byId.get(p.id).lastPickId,ids[p.id]);
    assert.equal(p.build.lastPickId,undefined);
    assert.ok(p.inventory.slots.every(build=>!build?.lastPickId));
  }
});

test('settled league seeds persist and timeout locks the first card for disconnected players',()=>{
  const {room,ps,end,act,tick,view}=start();
  assert.equal(room.phase,'ACTIVE');
  assert.equal(view(ps[0]).me.lastPick,undefined);
  end();
  assert.equal(room.phase,'LAST_PICK');
  const defaults=Object.fromEntries(ps.map(p=>[p.id,view(p).me.lastPick.choices[0]]));
  ps[0].socket=null;
  tick(14999);
  assert.equal(view().room.remainingMs,1);
  tick(1);
  assert.equal(room.phase,'LOCKED');
  assert.deepEqual(room.lastPickIds,defaults);
  assert.deepEqual(room.competition.seedOrder,room.ranking.leagueStandings.map(x=>x.id));
  assert.throws(()=>act('chooseLastPick',{lastPickId:defaults[ps[1].id]},ps[1]));
});

test('solo black/white excludes the odd reserve and only a confirmed teacher can end early',()=>{
  const {room,ps,end,act,view}=start({finalMode:'black_white'},5);
  end();
  const eligible=ps.filter(p=>view(p).me.lastPick);
  assert.equal(eligible.length,4);
  const id=view(eligible[0]).me.lastPick.choices[1];
  act('chooseLastPick',{lastPickId:id},eligible[0]);
  assert.throws(()=>act('advance',{confirm:true},eligible[0]));
  assert.throws(()=>act('advance'));
  assert.throws(()=>act('advance',{confirm:true,phaseRevision:undefined}));
  act('advance',{confirm:true});
  assert.equal(room.teamFinal.builds.get(eligible[0].id).lastPickId,id);
  for(const p of ps)assert.equal(room.teamFinal.builds.get(p.id)?.lastPickId,room.lastPickIds[p.id]);
  assert.equal(Object.keys(room.lastPickIds).length,4);
});

for(const settings of [{mode:'tournament'},{finalMode:'individual_tournament'},{finalMode:'black_white'}]){
  test('duo picks include AI, survive match/replay and reset on rematch / '+JSON.stringify(settings),()=>{
    const {room,ps,end,act,view,tick}=start({partyMode:'duo',...settings},3);
    if(room.phase==='ACTIVE')end();
    assert.equal(room.phase,'LAST_PICK');
    assert.equal(view().room.lastPick.total,3);
    for(const p of ps)act('chooseLastPick',{lastPickId:view(p).me.lastPick.choices[1]},p);
    const tf=room.teamFinal;
    assert.equal(Object.keys(room.lastPickIds).length,4);
    for(const build of tf.builds.values()){
      assert.ok(LAST_PICK_IDS.includes(build.lastPickId));
      assert.equal(build.lastPickId,room.lastPickIds[build.id]);
    }
    act('teamReveal');act('teamReveal');act('teamStartMatch');
    if(tf.stage==='intro')tick(4000);
    assert.equal(tf.stage,'countdown',tf.lastFailure);
    tick(3000);act('teamSkipResult');
    for(let i=0;i<41&&tf.stage==='live';i++)tick(1000);
    assert.equal(tf.stage,'holding',tf.lastFailure);
    tick(5000);
    const {snapshot}=tf.replay(tf.current.matchId);
    assert.equal(snapshot.frozenBuilds.length,4);
    for(const build of snapshot.frozenBuilds)assert.equal(build.lastPickId,room.lastPickIds[build.id]);
    act('teamNext');
    assert.equal(room.phase,'RESULTS');
    const previous=room.runId;
    act('rematch');
    assert.notEqual(room.runId,previous);
    assert.equal(room.lastPickIds,null);
    assert.equal(room.pickRound,null);
    assert.ok(ps.every(p=>!p.build.lastPickId));
  });
}

test('full classroom · serialized offers are private, 28 explicit picks + two timeouts, no duplicate credit',()=>{
  const {room,ps,end,act,view,tick}=start({overdrive:true},30);
  end();
  const wire=p=>JSON.parse(JSON.stringify(view(p)));
  const offers=new Map(ps.map(p=>[p.id,wire(p).me.lastPick.choices]));
  assert.equal(offers.size,30);
  const expected={};
  for(const [index,p] of ps.entries()){
    const lastPickId=offers.get(p.id)[index<28?2:0];
    expected[p.id]=lastPickId;
    if(index>=28)continue;
    const message={commandId:'select-'+p.id,lastPickId};
    act('chooseLastPick',message,p);
    assert.deepEqual(act('chooseLastPick',message,p),{lastPickId});
    if(index===10){
      tick(3000);act('pause');
      const next=ps[index+1];
      assert.throws(()=>act('chooseLastPick',{lastPickId:offers.get(next.id)[1]},next));
      tick(30000);
      assert.equal(wire(next).room.remainingMs,12000);
      act('resumeGame');
    }
    if(index===20)tick(6000);
  }
  ps[29].socket=null;
  // Inspect the complete payload after a JSON round-trip. Only the recipient's
  // own offer may contain a pick identifier or private selection state.
  for(const p of [room.teacher,...ps]){
    const state=wire(p);
    assert.deepEqual(state.room.lastPick,{total:30,selected:28,durationMs:15000});
    assert.equal(state.room.lastPickIds,undefined);
    if(p===room.teacher)assert.equal(state.me.lastPick,undefined);
    else{
      assert.deepEqual(state.me.lastPick,{
        choices:offers.get(p.id),chosenId:ps.indexOf(p)<28?expected[p.id]:null
      });
      delete state.me.lastPick;
    }
    JSON.stringify(state,(key,value)=>{
      assert.ok(!['lastPickId','chosenId','lastPickIds'].includes(key),key);
      if(typeof value==='string')assert.ok(!LAST_PICK_IDS.includes(value),key);
      return value;
    });
  }
  tick(5999);
  assert.equal(wire().room.remainingMs,1);
  tick(1);
  assert.equal(room.phase,'LOCKED');
  assert.deepEqual(wire().room.lastPickIds,expected);
  assert.equal(room.competition.byId.size,30);
  for(const p of ps)assert.equal(room.competition.byId.get(p.id).lastPickId,expected[p.id]);
});
