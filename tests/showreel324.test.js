import test from 'node:test';
import assert from 'node:assert/strict';
import {createObserver,orderMoments,rules} from '../apps/server/moment-rules324.js';
import {beginReel,clearReel,finishReel,readMoment,saveMoment,trackMoment,usage,reelSummary,MAX_CLIP,MAX_TOTAL,windowTicks} from '../apps/server/showreel324.js';
import {Room} from '../apps/server/room.js';
import {readReplayChunk} from '../packages/protocol/index.js';
import {packFrame,unpackFrame} from '../apps/server/replay-record.js';
import {createArena,arenaSnapshot,stepArena} from '../packages/sim/arena.js';
import {signaturePreset} from '../packages/content/signature-build.js';

const classByRule=['','sig_baseball','sig_pure_basic','sig_pure_basic','sig_golden','sig_baseball','sig_tagbomb','sig_daldong','sig_golden_spin','sig_slot','sig_blackfang','sig_stormcloud','sig_eclosion','sig_pendulum','sig_iai','sig_pure_basic','sig_golden','sig_pure_basic','sig_pure_basic'];
const kinds=['','baseball-homer','body','body',null,'baseball-homer','tag-blast','body','body','body','fang-devour','storm-surge','eclosion-cut','body','iai-flash','body',null,'body','body'];
// Tick fixtures intentionally exercise near misses which are rare in seeded play.
function sample(n,bad=false,opt={}){
  const duo=n===2||n===16||opt.duo;
  const balls=['p','q',...(duo?['c','d']:[])].map((id,i)=>({id,name:id,teamId:duo?i%2?'B':'A':undefined,
    alive:true,hp:100,maxHp:100,classId:i?'bolt':classByRule[n],sig:{state:{v315:{jackpotUntil:opt.until??90},v323:{cast:{last:32}}}}}));
  const [b,t,mate,second]=balls,obs=createObserver({final:n===18&&!bad,finals:n===18,order:1,key:'run/cup'});
  const a={balls,index:new Map(balls.map(b=>[b.id,b])),duo};
  const note=(kind,props={})=>({type:'skill',kind,sourceId:'p',targetId:'q',...props});
  const run=(tick,...events)=>{
    a.tick=tick;a.tickEvents=events.map((e,i)=>({tick,eventId:tick+'-'+i,...e}));
    a.tickEvents.push(...a.tickEvents);
    obs.step(a);obs.step(a);
  };
  if(n===2)mate.alive=false;
  if(n===3){b.hp=bad?5.0001:5;t.hp=opt.enemy??30;}
  if(n===9)b.hp=bad?100:49;
  run(1);
  const start={
    1:note('baseball-swing',{s:bad?1:2,o:2,result:'파울'}),
    6:note('tag-pass',{holderId:'q',fromId:opt.sender??'p',bombId:bad?'other':'x'}),
    7:note('pantry-complete',{count:bad?13:14}),
    9:note('slot-paid',{grade:'jackpot'}),
    11:note('storm-closed',{surge:!bad}),
    12:note(bad?'eclosion-cocoon':'eclosion-open'),
    13:note('pendulum-max',{duration:bad?1:150}),
  }[n];
  run(11,...(start?[start]:[]));
  function lethal(target,sourceId,kind='body',damage=10){
    target.hp=0;target.alive=false;
    const hit={type:'hit',kind,sourceId,targetId:target.id,attackId:'x',rootAttackId:'r',damage,bombId:opt.bombId??'x'};
    return [hit,{type:'ko',kind:'ko',targetId:target.id,sourceId,killedById:sourceId,
      lethalKind:kind,lethalAttackId:opt.orphan?'z':'x',rootAttackId:'unrelated'}];
  }
  if(n===2)run(20,...lethal(second,bad?'c':'p'));
  a.done=n!==16;a.outcome=a.done?{winnerId:'p',winnerTeamId:duo?'A':undefined,reason:n===4&&!duo?'golden_goal':'ko'}:null;
  if(opt.draw)a.outcome.draw=true;
  if(opt.simultaneous){b.hp=0;b.alive=false;}
  if(n===4||n===16){
    t.alive=false;
    if(n===4&&duo)second.alive=false;
    run(41,note('golden-goal',{goals:bad?2:3}),...(duo?[{type:'elimination',kind:'golden_out',sourceId:'p',targetId:'q'}]:[]));
  }else{
    const skill={
      1:note('baseball-swing',{result:'홈런'}),5:note('baseball-swing',{result:bad?'안타':'홈런'}),
      6:note('tag-detonate',{bombId:'x',holderId:'q',friendly:opt.friendly}),
      7:note('pantry-smash',{rootAttackId:'r'}),8:note('phi-impact',{rootAttackId:bad?'u':'x'}),
      11:note('storm-surge'),13:note('pendulum-smash',{rootAttackId:'r'})
    }[n];
    const damage=n===15?bad?24.9:25:n===17?bad?14.9:15:10;
    const events=lethal(t,'p',bad&&[10,14].includes(n)?'other':kinds[n],damage);
    if(skill)events.splice(opt.reverse?0:1,0,skill);
    if(opt.onlySkill)events.splice(events.findIndex(e=>e.type==='hit'),1);
    run(opt.tick??41,...events);
  }
  return obs.best()?.ruleId;
}
for(let n=1;n<=18;n++)test('ALL STARS · H'+String(n).padStart(2,'0')+' accepts evidence once and rejects near miss',()=>{
  const id='H'+String(n).padStart(2,'0');
  assert.equal(sample(n),id);
  assert.equal(sample(n,false,{reverse:true}),id);
  assert.notEqual(sample(n,true),id);
  if(![4,16].includes(n))assert.notEqual(sample(n,false,{orphan:true}),id);
});
test('causality and inclusive boundaries',()=>{
  assert.equal(sample(1,true),'H05');
  assert.equal(sample(1,false,{onlySkill:true}),undefined);
  assert.equal(sample(4,false,{duo:true}),'H04');
  assert.equal(sample(3,false,{enemy:29.99}),undefined);
  for(const n of [2,3])for(const opt of [{draw:true},{simultaneous:true}])
    assert.equal(sample(n,false,opt),undefined);
  assert.equal(sample(6,false,{tick:41}),'H06');
  assert.equal(sample(6,false,{tick:40}),'H06');
  for(const props of [{tick:42},{friendly:true},{bombId:'z'},{sender:'q'}])assert.equal(sample(6,false,props),undefined);
  assert.equal(sample(7,false,{tick:312}),undefined);
  assert.equal(sample(9,false,{until:41}),undefined);
  assert.equal(sample(9,false,{until:42}),'H09');
  assert.deepEqual(windowTicks(3,180),{fromTick:0,toTick:180,focusTick:3});
  assert.deepEqual(windowTicks(275,1000),{fromTick:5,toTick:365,focusTick:275});
  assert.deepEqual(windowTicks(990,1000),{fromTick:640,toTick:1000,focusTick:990});
  assert.equal(rules.size,18);
  const c={score:90,base:90,key:'x',order:1,eventId:'a',tick:14,ruleId:'H06'};
  for(const patch of [{score:89},{base:89},{order:2},{tick:15},{key:'y'},{eventId:'b'},{ruleId:'H07'}])
    assert.ok(orderMoments(c,{...c,...patch})<0);
});
function mockRoom(mode='top3',scope='allOfficial'){
  const r=new Room('000123',0,'signature-v3');
  r.teacherAction({type:'settings',showreel:mode,showScope:scope},0);
  beginReel(r);return r;
}
function finish(r,id,where='league',opts={}){
  const a=createArena(['sig_pure_basic','bolt'].map((j,i)=>({...signaturePreset(j,4),id:i?'q':'p',name:'선수'})),{id,seed:33});
  const frames=[packFrame({...arenaSnapshot(a),...(opts.data?{objects:[{data:opts.data}]}:{}),events:[],password:'blocked'})];
  if(where==='cup')r.competition={bracket:[{id,roundSize:2}]};
  a.tick=34;a.done=true;a.outcome={winnerId:'p',reason:'ko'};
  a.balls[1].hp=0;
  const events=a.tickEvents=[{eventId:'1',tick:34,type:'hit',kind:'body',attackId:'x',damage:80,sourceId:'p',targetId:'q',token:'blocked'},
    {eventId:'2',tick:34,type:'ko',kind:'ko',lethalAttackId:'x',lethalKind:'body',killedById:'p',sourceId:'p',targetId:'q'}];
  trackMoment(r,a,where);
  frames.push(packFrame({...arenaSnapshot(a),...(opts.data?{objects:[{data:opts.data}]}:{}),events:[],cueWindow:events}));
  if(opts.broken)frames[0].data='?';
  const rec={frames,...(where==='league'?{events}:{}),recordLimited:!!opts.voided};
  saveMoment(r,a,rec);saveMoment(r,a,rec);saveMoment(r,a,rec);
  return a;
}
test('scope, limits, damaged additional copy and read-only membership',()=>{
  for(const mode of ['off','best1','top3'])for(const scope of ['finals','allOfficial']){
    const r=mockRoom(mode,scope);
    try{
      for(let j=0;j<4;j++)finish(r,'l'+j);
      const count=mode==='off'?0:mode==='best1'?1:3;
      assert.equal(r.reel?.cards.length??0,scope==='finals'?0:count);
      finish(r,'bad','cup',{voided:true});
      finish(r,'final','cup');r.phase='RESULTS';finishReel(r);
      const {moments=[]}=reelSummary(r);
      assert.equal(moments.length,scope==='finals'?Math.min(1,count):count);
      if(!count)continue;
      assert.equal(moments[0].mode,'cup');
      assert.ok(!JSON.stringify(moments).includes('frames'));
      const msg={type:'momentReplay',commandId:'check',runId:r.runId,phaseRevision:r.phaseRevision,
        clipId:moments[0].clipId,connectionEpoch:r.teacher.epoch};
      const clip=readMoment(r,r.teacher,msg);
      assert.equal(clip.events.length,2);
      assert.equal(unpackFrame(clip.frames.at(-1)).tick,34);
      assert.equal(JSON.stringify(unpackFrame(clip.frames[0])).includes('blocked'),false);
      assert.equal(JSON.stringify(clip.events).includes('blocked'),false);
      assert.equal(r.teacher.seen.size,0);
      for(const patch of [{matchId:'x'},{code:'123'},{fromTick:22},{clipId:'wrong'},{runId:'old'},{phaseRevision:100}])
        assert.throws(()=>readMoment(r,r.teacher,{...msg,...patch}));
      assert.throws(()=>readMoment(r,mockRoom('off').teacher,msg));
      assert.ok(usage(r).room<=3*MAX_CLIP&&usage(r).total<=MAX_TOTAL);
    }finally{clearReel(r);}
  }
  assert.equal(usage().total,0);
  const r=mockRoom();
  finish(r,'broken','cup',{broken:true});finishReel(r);
  assert.equal(reelSummary(r).moments[0].available,false);
  assert.throws(()=>readReplayChunk({payload:{type:'momentReplay',commandId:'id'}},{commandId:'id',count:2,index:1,text:'x'}));
  clearReel(r);
});

// Exercise real deflate accounting, including the encoded restoration frames.
test('clip cap, cross-room FIFO eviction and reset without damaging sources',()=>{
  let seed=14327;
  const entropy=Buffer.alloc(230400);
  for(let i=0;i<entropy.length;i++){
    seed=(Math.imul(1664525,seed)+1013904223)>>>0;
    entropy[i]=seed>>>24;
  }
  const rooms=[];
  const record=(i,bytes)=>{
    const r=mockRoom('best1');rooms.push(r);
    finish(r,'cup'+i,'cup',{data:entropy.subarray(0,bytes).toString('base64')});
    assert.ok(usage(r).room<=MAX_CLIP);
    assert.ok(usage().total<=MAX_TOTAL);
    return r;
  };
  try{
    const big=record('big',entropy.length);
    finishReel(big);
    assert.equal(reelSummary(big).moments[0].available,false);
    const active=record(0,174000);
    assert.ok(usage(active).room>449000);
    const retired=record(1,174000);
    finishReel(retired);
    assert.equal(reelSummary(retired).moments[0].available,true);
    for(let i=2;i<40&&usage(retired).room;i++)record(i,174000);
    assert.equal(reelSummary(retired).moments[0].available,false);
    assert.ok(usage(active).room>0);
    assert.equal(usage().videos,rooms.length-2);
  }finally{rooms.forEach(clearReel);}
  assert.deepEqual(usage(),{total:0,room:0,videos:0});
});
test('server selection survives batching, viewer order and reuse of the cup archive',()=>{
  function settled(batch){
    const r=mockRoom('top3','finals');
    try{
      r.runId=r.reel.run='fixed';
      r.competition={bracket:[{id:'title',roundSize:2}]};
      const a=createArena(['sig_pure_basic','sig_one_punch'].map((j,i)=>({
        ...signaturePreset(j,19,'abcabc','b'),id:'p'+i,name:'참가'+i
      })),{id:'title',seed:324001,final:true});
      const frames=[];
      const capture=()=>{
        const {events,...frame}=arenaSnapshot(a);
        frames.push(packFrame({...frame,events:[],cueWindow:events}));
      };
      capture();
      while(!a.done){
        for(let i=0;i<batch&&!a.done;i++){
          stepArena(a);
          trackMoment(r,a,'cup');
          if(a.tick%6===0||a.done)capture();
        }
        if(batch===1)arenaSnapshot(a);
      }
      saveMoment(r,a,{frames});
      saveMoment(r,a,{frames});
      frames.length=0;
      finishReel(r);
      const {moments}=reelSummary(r);
      assert.equal(moments?.length,1);
      const [c]=r.reel.cards;
      const clip=JSON.parse(c.buffer);
      assert.equal(c.focusTick,a.tick);
      assert.equal(unpackFrame(clip.frames.at(-1)).tick,a.tick);
      assert.ok(clip.events.some(e=>e.eventId===c.eventId&&e.type==='hit'));
      assert.equal(new Set(clip.events.map(e=>e.eventId)).size,clip.events.length);
      return moments;
    }finally{clearReel(r);}
  }
  assert.deepEqual(settled(1),settled(120));
});

test('one transfer per socket, timeout and stale round cancellation',async t=>{
  const {output,REPLAY_OUTPUT_LIMITS}=await import('../apps/server/index.js');
  const {EventEmitter}=await import('node:events');
  t.mock.timers.enable({apis:['setTimeout']});
  const socket=new EventEmitter(),sent=[],closed=[];
  Object.assign(socket,{readyState:1,bufferedAmount:0,send:(s,callback)=>sent.push({s,callback}),close:code=>closed.push(code)});
  const packet={type:'ack',commandId:'read',ok:true,data:{matchId:'clip',frames:[],events:[],padding:'x'.repeat(220000)}};
  let current=true;
  const send=()=>output(socket,packet,false,true,true,()=>current);
  assert.ok(send());
  assert.equal(sent.length,1);
  assert.throws(send,/리플레이/);
  current=false;
  sent[0].callback();
  assert.equal(sent.length,1);
  t.mock.timers.tick(REPLAY_OUTPUT_LIMITS.timeoutMs);
  assert.deepEqual(closed,[]);
  current=true;
  assert.ok(send());
  t.mock.timers.tick(REPLAY_OUTPUT_LIMITS.timeoutMs);
  assert.deepEqual(closed,[1013]);
  socket.emit('close');
});
