import test from 'node:test';
import assert from 'node:assert/strict';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {dispatch} from '../packages/sim/signature-expansion.js';
import {transfer323,TAG_FUSE323} from '../packages/sim/tagbomb323.js';
import {swingResult} from '../packages/sim/baseball323.js';
import {risk323} from '../packages/sim/shared323.js';
import {progress318} from '../packages/content/specialization318.js';
import {inflateSync} from 'node:zlib';
import {Room} from '../apps/server/room.js';
import {RankingSession} from '../apps/server/ranking.js';
import {recordBattle,battleAwards} from '../apps/server/battle-awards.js';
import {sealDuo,DUO_FRAME_INTERVAL} from '../apps/server/league316.js';
import {createReplayFrameReader,validateReplayRecord,REPLAY_CODEC_LIMITS} from '../packages/replay/frame-codec.js';
import {MAX_PAYLOAD,replayChunks,readReplayChunk} from '../packages/protocol/index.js';

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-7,x+' != '+y);
const ids=['stormcloud','blackfang','tagbomb','baseball'];
const names=ids.map(k=>'sig_'+k);
function fixture(name,{level=1,picks='abcabca',zone='a',duo=false,opponents=[],seed=323}={}){
  const players=Array.from({length:duo?4:2},(_,i)=>({
    ...signaturePreset(i?opponents[i-1]??'sig_rebound':'sig_'+name,i?1:level,picks,zone),
    id:'s'+i,name:'s'+i}));
  const a=createArena(players,{mode:duo?'duo':'duel',seed,id:'new'});
  const b=a.balls[0],s=b.sig,c=s.adapter,f=s.state.v323,t=a.balls[duo?2:1],hits=[];
  a.traceHit317=(h,amount)=>{if(h.signatureRoot)hits.push({...h,target:h.target.id,amount});};
  function park(v,x,y=70){
    v.x=v.px=x;v.y=v.py=y;v.kx=v.ky=v.vx=v.vy=v.cl.speed=0;
  }
  const profile={speed:b.cl.speed,hp:b.hp};
  for(const [i,v] of a.balls.entries()){
    park(v,i>=(duo?2:1)?108:24,duo&&i%2?214:70);
    v.hp=v.maxHp=v.initialMaxHp=10000;
  }
  const until=at=>{while(a.tick<at&&!a.done)stepArena(a);};
  const view=()=>arenaSnapshot(a).balls[0].four[name];
  const wall=(x,y,tick)=>{a.tick=tick;dispatch(b,'wall',{x,y});};
  return {a,b,t,f,c,s,hits,view,park,until,wall,profile};
}

test('C01–C02 outer wall pin cadence, minimum separation, flat triangle recovery and corner clamp',()=>{
  const {a,b,f,wall}=fixture('stormcloud');
  b.x=b.r;b.y=b.r;b.vx=b.vy=-210;
  stepArena(a);
  assert.equal(f.pins.length,1);
  wall(110,0,42);assert.equal(f.pins.length,1);
  wall(5,0,43);assert.equal(f.pins.length,1);
  wall(110,0,43);wall(200,0,85);
  assert.deepEqual(f.pins,[{x:110,y:0},{x:200,y:0}]);
  wall(0,200,127);assert.equal(f.cast.at,163);
  wall(244,120,173);assert.equal(f.pins.length,3);
});
test('C03 only wire entry shocks, with shared target cooldown and no teleport hit',()=>{
  const {a,t,f,wall,park}=fixture('stormcloud');
  wall(100,0,1);wall(100,244,43);
  const cross=()=>{park(t,100-t.r-5);t.vx=t.cl.speed=410;stepArena(a);};
  cross();assert.equal(f.stats.wires,1);
  park(t,100);
  for(let i=0;i<34;i++)stepArena(a);
  cross();assert.equal(f.stats.wires,1);
  cross();assert.equal(f.stats.wires,2);
  a.tick+=36;t.teleportedAt=a.tick+1;cross();assert.equal(f.stats.wires,2);
});
function triangle(o){
  o.wall(0,0,1);o.wall(244,0,43);o.wall(0,244,85);
}
test('C04–C06 edge inclusive, each strike retests positions, one charge per cast, allies safe, surge cannot recharge',()=>{
  const o=fixture('stormcloud',{duo:true});
  const {a,f,t,park,until,hits}=o,[,ally,,other]=a.balls;
  triangle(o);
  park(t,80,80);park(other,122,122);park(ally,145,50);
  until(121);park(other,210,210);until(133);
  assert.equal(hits.filter(h=>h.target===other.id).length,1);
  assert.equal(hits.filter(h=>h.target===t.id).length,4);
  assert.equal(ally.hp,10000);
  assert.equal(f.stats.hits,1);assert.equal(f.stats.center,1);
  assert.equal(f.charge,1);assert.equal(f.pins.length,2);
  f.charge=3;o.wall(0,0,283);
  assert.equal(f.charge,0);assert.equal(f.cast.surge,true);
  park(t,80,80);until(331);park(t,210,210);until(340);
  assert.equal(f.charge,0);assert.equal(hits.filter(h=>h.kind==='storm-surge').length,0);
});
test('C07 domain B and net C share a fixed fence and expire independently',()=>{
  const o=fixture('stormcloud',{level:19,picks:'abcabcc',zone:'b'});
  const {s,f,c,a,b,view}=o;
  s.charged=true;c.zone=()=> 'b';triangle(o);
  const end=f.cast.last;
  a.tick=end;dispatch(b,'step');dispatch(b,'post');
  assert.equal(view().fence.end,end+120);
  assert.equal(view().fence.netUntil,end+54);
  a.tick=end+121;dispatch(b,'step');assert.equal(view().fence,undefined);
});
test('F01–F02 shadow is intangible, ignores the scope, projectiles, body and running DoT, emerges vulnerable',()=>{
  const {a,b,t,f,c,park,until}=fixture('blackfang',{opponents:['sig_shooter']});
  b.dots.set('test',{end:97,next:1,owner:t,kind:'burn',power:1,stacks:1});
  park(t,125);park(b,125);b.vx=198;
  assert.equal(c.m.aimTarget(a,t),undefined);
  until(107);assert.equal(b.hp,10000);assert.equal(t.hp,10000);assert.equal(b.dots.size,0);
  assert.equal(f.phase,'warning');assert.equal(a.events.some(e=>e.kind==='scope-shot'),false);
  b.dots.set('test',{end:108,next:108,owner:t,kind:'burn',power:1,stacks:1});
  until(108);assert.equal(f.phase,'windup');assert.ok(b.hp<10000);assert.equal(c.m.aimTarget(a,t),b);
});
test('F03–F05 mirror emergence is simultaneous, missed hunts do not shorten exposure, two successes prepare one devour',()=>{
  const o=fixture('blackfang',{opponents:['sig_blackfang']});
  const {a,b,t,park,until,f}=o;
  for(const v of [b,t])v.sig.state.v323.motor=0;
  until(108);assert.equal(f.target,t);assert.equal(t.sig.state.v323.target,b);
  until(239);assert.equal(f.stats.exposedTicks,132);until(240);assert.ok(b.submerged323&&t.submerged323);
  const q=fixture('blackfang');
  for(let k=0;k<3;k++){
    q.f.motor=0;q.park(q.b,32);q.park(q.t,132);
    q.until(140+k*240);
    assert.equal(q.f.stats.bites,k+1);assert.equal(q.f.charge,(k+1)%3);
    q.until(240+k*240);
  }
  assert.equal(q.f.stats.devours,1);
  const miss=fixture('blackfang',{level:19,picks:'abcabca'});
  miss.f.motor=0;miss.park(miss.t,220);miss.until(120);
  miss.park(miss.t,220,200);miss.until(139);
  assert.equal(miss.f.follow?.mode,'retry');assert.equal(miss.f.realEnd,240);
  miss.until(150);assert.equal(miss.f.mode,'retry');
});
test('F06–F07 carried bomb, grip, forced shot and last three seconds prevent hiding',()=>{
  for(const kind of ['bomb','grip','kickPair','final']){
    const {b,t,a,f}=fixture('blackfang',{opponents:['sig_tagbomb']});
    a.tick=239;b.submerged323=false;f.phase='exposed';f.realEnd=240;
    if(kind==='final')a.limitTicks=420;
    else if(kind==='bomb')t.sig.state.v323.bomb={holderId:b.id,end:320};
    else b[kind]={};
    stepArena(a);assert.equal(b.submerged323,false,kind);
  }
});
test('T01 exact 5s and 4s solo clocks, separate normal/skull duo clocks, passes never extend either',()=>{
  assert.deepEqual(TAG_FUSE323.solo,[300,240]);
  assert.deepEqual(TAG_FUSE323.duo,[192,156]);
  for(const duo of [false,true])for(const skull of [false,true]){
    const {a,b,f,t}=fixture('tagbomb',{duo});
    f.charge=skull?2:0;
    a.tick=89;stepArena(a);
    const expected=TAG_FUSE323[duo?'duo':'solo'][Number(skull)];
    assert.equal(f.bomb.start,90);assert.equal(f.bomb.end,90+expected);
    a.tick++;transfer323(a,b,t,120,64);
    assert.equal(f.bomb.end,90+expected);
    a.tick=f.bomb.end-1;stepArena(a);
    assert.equal(f.bomb,null);assert.equal(f.last.tick,90+expected);
  }
});

function bombs(n=1){
  const q=fixture('tagbomb',{duo:true,opponents:Array(n-1).fill('sig_tagbomb')});
  q.a.tick=89;stepArena(q.a);
  for(const v of q.a.balls)q.park(v,v.x,v.y);
  return q;
}
test('T01–T03 allies and enemies exchange independent bombs only once per body contact',()=>{
  const {a,b,f,park}=bombs(2),[,ally,t,u]=a.balls;
  park(b,35,70);park(ally,70,70);b.vx=180;ally.vx=-180;
  stepArena(a);
  const other=ally.sig.state.v323.bomb;
  assert.equal(f.bomb.holderId,ally.id);assert.equal(other.holderId,b.id);
  assert.equal(ally.hp,10000);assert.equal(b.hp,10000);
  assert.ok(b.vx<0&&ally.vx>0);
  transfer323(a,ally,t,80,70);assert.equal(f.bomb.holderId,ally.id);
  park(b,35);park(ally,35+b.r+ally.r);b.vx=160;ally.vx=-160;
  stepArena(a);assert.equal(f.bomb.passes,1);
  park(b,35);park(ally,120);stepArena(a);
  park(b,35);park(ally,35+b.r+ally.r);b.vx=160;ally.vx=-160;
  stepArena(a);assert.equal(f.bomb.passes,2);
  a.tick++;transfer323(a,b,t,80,70);
  a.tick++;transfer323(a,t,u,80,70);
  a.tick++;transfer323(a,u,ally,80,70);
  assert.equal(f.bomb.holderId,ally.id);assert.equal(f.bomb.passes,5);
  assert.equal(f.bomb.end,90+TAG_FUSE323.duo[0]);
});
test('T04 clutch interval includes 1..60 ticks and excludes transfer at expiry',()=>{
  for(const remaining of [61,60,1,0]){
    const {a,b,t,f}=bombs();
    a.tick=f.bomb.end-remaining;
    transfer323(a,b,t,0,0);
    a.tick=f.bomb.end;dispatch(b,'step');
    assert.equal(f.last.clutch,remaining===1||remaining===60);
    assert.equal(f.last.holderId,remaining?t.id:b.id);
  }
});
test('T05–T09 only final carrier pays shield then HP, no hostile credit, unrelated bombs not transferable',()=>{
  for(const self of [true,false]){
    const {a,b,f,c}=bombs(),t=a.balls[self?0:1];
    f.bomb.holderId=t.id;t.sig.guard=2;t.sig.guardUntil=420;
    a.tick=f.bomb.end-1;stepArena(a);near(t.riskDamage,Math.min(7.5,3.1*risk323.scale)*c.D*.5-2);
    assert.equal(t.sig.guard,0);assert.equal(b.damage,0);assert.equal(t.receivedDamage??0,0);
    a.tick=f.next-1;stepArena(a);f.bomb.holderId=t.id;t.hp=.1;
    a.tick=f.bomb.end-1;stepArena(a);
    assert.equal(t.cause,self?'self-bomb':'ally-bomb');assert.equal(t.killedById,null);
    assert.equal(b.kills,0);assert.equal(t.alive,false);assert.equal(a.done,false);
    assert.equal(a.tickEvents.filter(e=>e.type==='ko').length,1);
  }
  const q=bombs(2);
  q.f.bomb.holderId=q.t.id;q.t.hp=0;stepArena(q.a);
  assert.equal(q.f.bomb,null);assert.equal(q.f.next,q.a.tick+120);
  q.a.balls[1].hp=0;stepArena(q.a);
  assert.equal(q.a.balls[1].sig.state.v323.bomb,null);
});
test('T06 two real hostile explosions earn one skull, skull and ultimate C do not stack or fund themselves',()=>{
  const {a,b,t,f}=bombs();
  for(let i=0;i<2;i++){
    f.bomb.holderId=t.id;
    a.tick=f.bomb.end-1;stepArena(a);assert.equal(f.charge,i+1);
    a.tick=f.next-1;stepArena(a);
  }
  assert.equal(f.bomb.skull,true);assert.equal(f.bomb.end-a.tick,TAG_FUSE323.duo[1]);
  f.bomb.holderId=t.id;a.tick=f.bomb.end-1;stepArena(a);
  assert.equal(f.charge,0);assert.equal(f.stats.skulls,1);assert.ok(b.damage>0);
});

test('B01 swing geometry oracle including exact boundary values',()=>{
  const v=fixture('baseball').view();
  for(const d of [35,47.999,48,75.999,76,93,93.001,105,105.001,155,155.001])
    for(const a of [0,10,10.001,25,25.001,35,35.001,180]){
      const expected=d>155?'볼':d>105||a>35?'헛스윙':d<48||a>25?'파울':
        d>=76&&d<=93&&a<=10?'홈런':'안타';
      assert.equal(swingResult(d,a,v),expected);
    }
});
function atBat(o,dist){
  const {a,f,park,b,t,until}=o;
  const next=f.next;
  park(b,24,90);park(t,24+dist,90);
  until(next+15);
  return f.last;
}
test('B02–B05 pre-swing bonus, B limit, fouls strike out, successful hits retain outs',()=>{
  const q=fixture('baseball'),{f,hits,c}=q;
  const line=()=>[f.b,f.s,f.o];
  for(const d of [170,170,170])assert.equal(atBat(q,d),'볼');
  assert.deepEqual(line(),[2,0,0]);assert.equal(q.view().boost,70);
  assert.equal(atBat(q,82),'홈런');near(hits.at(-1).amount/c.D,7.8);
  assert.deepEqual(line(),[0,0,0]);
  atBat(q,165);atBat(q,55);near(hits.at(-1).amount/c.D,1.2825);
  atBat(q,165);atBat(q,125);atBat(q,55);near(hits.at(-1).amount/c.D,.95);
  for(const d of [125,43,165,43])atBat(q,d);
  assert.equal(f.struck,true);assert.deepEqual(line(),[0,0,1]);
  f.o=2;f.s=2;atBat(q,55);assert.deepEqual(line(),[0,0,2]);
  f.s=2;atBat(q,90);assert.deepEqual(line(),[0,0,2]);
  assert.equal(f.stats.swings,f.stats.hit+f.stats.homer+f.stats.ball+f.stats.miss+f.stats.foul);
});
test('B06–B08 3 outs bypass guard and health with no hostile credit, simultaneous outs and duo survival',()=>{
  for(const duo of [false,true]){
    const q=fixture('baseball',{duo,opponents:['sig_baseball','sig_baseball','sig_baseball']});
    const {a,b,t,f,s}=q;
    s.guard=1000;s.guardUntil=90;
    f.s=f.o=2;
    if(!duo)t.sig.state.v323.s=t.sig.state.v323.o=2;
    assert.equal(atBat(q,43),'파울');
    assert.equal(a.done,!duo);
    assert.equal(b.hp,0);assert.equal(b.cause,'three-outs');
    assert.equal(q.view().o,3);assert.equal(q.view().struck,true);
    assert.equal(b.killedById,null);assert.equal(t.kills,0);assert.equal(t.damage,0);
    if(!duo)assert.equal(t.cause,'three-outs');
    else assert.equal(a.balls[1].alive,true);
  }
});
test('B09 home run wall reaction once, shared cap, transcend A/B/C each emit a single outcome',()=>{
  for(const [u,d,want] of [['a',39,'안타'],['b',72,'홈런'],['c',60,'홈런']]){
    const q=fixture('baseball',{level:19,picks:'bbbbbb'+u});
    const {f,s,hits,c,until,a,park,t}=q;
    s.charged=true;
    if(u==='c')f.o=2;
    assert.equal(atBat(q,d),want);
    assert.equal(f.seq,1);assert.equal(f.stats.ult,1);
    assert.equal(a.tickEvents.filter(e=>e.kind==='baseball-swing').length,1);
    if(u!=='a'){
      park(t,244-t.r-.3,90);t.vx=200;
      until(49);
      const wall=hits.filter(h=>h.kind==='baseball-wall');
      assert.ok(wall.length<=1);assert.ok(wall.length===1||hits[0].signatureRoot.used>=7.8*c.D-1e-6);
      assert.ok(hits.reduce((sum,h)=>sum+h.amount,0)<=7.8*c.D+1e-6);
    }
  }
});
test('B10–B11 four simultaneous independent boards, no mutation or recount from repeated snapshots',()=>{
  const q=fixture('baseball',{duo:true,opponents:Array(3).fill('sig_baseball')});
  const {a,f,until}=q;f.b=2;f.o=2;
  until(48);
  const x=arenaSnapshot(a),y=arenaSnapshot(a);
  assert.equal(a.tickEvents.filter(e=>e.kind==='baseball-swing').length,4);
  assert.deepEqual(x,y);
  for(const [i,b] of x.balls.entries()){
    assert.equal(b.four.baseball.seq,1);
    assert.equal(b.four.baseball.o,i?0:2);
  }
  until(120);assert.equal(x.balls[0].four.baseball.seq,1);
  assert.deepEqual(x,y);
});
test('Q02 full-charge clock commits on legal release only',()=>{
  const {a,b,s,until,f,park,t}=fixture('baseball',{level:19,picks:'abcabca'});
  park(t,205);
  until(70);assert.equal(s.charged,true);
  until(120);assert.equal(s.charged,true);assert.equal(f.stats.ult,0);
  park(t,b.x+40);
  until(192);assert.equal(s.charged,false);assert.equal(f.stats.ult,1);
  until(411);assert.equal(s.charged,false);
  until(412);assert.equal(s.charged,true);
  assert.equal(a.done,false);
});
test('Q04 regression 43231025 simultaneous first sprint and ultimate have a finite speed',()=>{
  function replay(){
    const a=createArena([{...signaturePreset('sig_daesong',19,'bbbbbbb','b'),id:'s1'},
      {...signaturePreset('sig_tagbomb',19,'aaaaaaa','a'),id:'s0'}],{mode:'duel',seed:43231025,id:'sim'});
    while(!a.done){
      stepArena(a);
      for(const b of a.balls)assert.ok(Number.isFinite(b.x+b.y+b.vx+b.vy+b.hp+b.damage));
    }
    return {outcome:a.outcome,results:a.results,frame:arenaSnapshot(a)};
  }
  assert.deepEqual(replay(),replay());
});

// Differential contract probes. Park the same two actors at a reachable
// prerequisite, change one pick, and inspect the live adapter before the
// shared per-root cap. Tests above separately exercise the full HP ledger.
function probe(name,key,on){
  const lane=key.at(-1),lv=key.slice(0,-1);
  const pattern=Array.from('abcabca');
  const index=[3,6,9,12,15,18,20].indexOf(Number(lv));
  if(index>=0)pattern[index]=on?lane:lane==='a'?'b':'a';
  const o=fixture(name,{level:19,picks:pattern.join('')});
  const {a,b,s,c,t,park,profile}=o;
  const staticKey=name+'-'+key;
  if(staticKey==='stormcloud-6a')return profile.speed;
  if(['blackfang-6c','blackfang-15c','tagbomb-12b'].includes(staticKey))return profile.hp;
  s.public.augmentPicks=on&&index>=0?{[lv]:lane}:{};
  s.focus=on&&lv==='focus'?lane:undefined;
  c.zone=()=>lv==='16'?(on?lane:undefined):lv==='18'?'a':undefined;
  s.charged=lv==='20'&&on;
  a.four323=[];a.fangs323=[];a.tags323=[];
  dispatch(b,'init');
  const f=o.f=s.state.v323;
  const run=(tick,phase='step',data)=>{a.tick=tick;dispatch(b,phase,data);};
  const hit=kind=>a.pending.find(h=>h.kind===kind);
  const total=()=>a.pending.reduce((sum,h)=>sum+h.power,0);
  const landed=h=>dispatch(b,'hit',{h,amount:1});
  if(name==='stormcloud'){
    if(key==='6b')return f.centerScale;
    if(key==='6c')return f.halfWidth;
    if(key==='12a'){b.vx=80;o.wall(0,0,1);return b.vx;}
    if(key==='15a'){o.wall(0,0,1);o.wall(39,0,43);return f.pins.length;}
    if(['3c','9c','12c','15c','18c','focusc'].includes(key)){
      f.pins=[{x:100,y:0},{x:100,y:244}];
      park(t,82);t.px=76;f.count.set(t.id,1);run(12);
      if(key==='9c')return f.cd.get(t.id);
      if(key==='12c')return hit('storm-wire').slowTicks;
      return total();
    }
    triangle(o);
    if(key==='3a')return f.ready;
    const w=f.cast;
    if(key==='18a')return w.at;
    if(key==='15b')return w.last;
    park(t,key==='focusa'?218:80,key==='focusa'?210:80);
    run(w.last);
    if(['9a','focusa'].includes(key)){run(w.last,'post');return f.ready;}
    if(['16b','20c'].includes(key))return f.fence?.end??0;
    if(key==='20a')return w.end;
    if(key==='12b')return hit('storm-center').push;
    if(key==='focusb'){for(const h of a.pending)landed(h);return f.charge;}
    return total();
  }
  if(name==='blackfang'){
    if(key==='3c')return f.motor;
    if(key==='9a')return f.hiddenEnd;
    b.cl.speed=profile.speed;f.motor=0;
    if(['6b','15b','20b','focusb'].includes(key))f.charge=2;
    if(key==='12b'||key==='focusb')t.hp=.3*t.maxHp;
    a.tick=107;stepArena(a);
    if(key==='12c')return b.cl.mass;
    if(key==='16b')return f.until;
    if(key==='18c'){
      const initial=b.hp;
      c.m.hit(a,t,b,'body',1,t,{channel:'body'});
      stepArena(a);return initial-b.hp;
    }
    if(!f.target)throw Error('missing emergence target');
    run(f.until,'before');
    if(key==='3a'||key==='15a'||key==='18a')return f.distance;
    if(key==='6a')return f.motor;
    if(key==='12a')return f.radius;
    if(key==='focusa'){
      park(t,150,150);run(Math.floor((f.start+f.until)/2),'before');
      return f.angle;
    }
    b.px=b.x;b.x+=2;park(t,b.x+35,b.y);
    run(a.tick);
    if(key==='9c')return Math.hypot(b.vx,b.vy);
    if(key==='9b'||key==='15b')return a.pending[0].push;
    for(const h of a.pending)landed(h);
    if(key==='16a')return f.follow?.at??0;
    if(key==='focusc'||key==='20c')return f.shield;
    return total();
  }
  if(name==='tagbomb'){
    run(90,'before');
    const q=f.bomb;
    if(key==='20c')return q.end;
    if(key==='15a')return b.cl.mass;
    if(['6b','15b','16a','16b','20b','focusb'].includes(key)){
      b.vx=100;a.tick=91;transfer323(a,b,t,66,70);
      if(key==='6b')return b.vx;
      if(key==='16a')return t.slowFactor;
      if(key==='16b')return q.stack;
      if(key==='focusb')return Math.abs(b.kx);
      run(92,'before');return s.state.drive;
    }
    if(['3a','3b','6a','9a','9b','12a','18a','18b','20a','focusa'].includes(key)){
      const now=key==='focusa'?320:332;
      if(['3b','9b','18b'].includes(key))q.holderId=t.id;
      b.vx=0;b.vy=60;f.pulse=now;
      run(now,'before');
      if(key==='6a'||key==='9b')return f.pulse;
      if(key==='12a')return b.vx;
      return Math.hypot(b.vx,b.vy);
    }
    if(key!=='6c')q.holderId=t.id;
    q.passes=5;run(q.end);
    if(key==='6c')return a.losses323[0].raw;
    if(key==='9c')return a.pending[0].push;
    return total();
  }
  f.b=1;f.s=f.o=2;
  if(['3a','6c','18a','focusa'].includes(key))return o.view().reach;
  if(['6a','9c'].includes(key))return o.view().arc;
  if(key==='9a')return o.view().min;
  if(key==='12a')return o.view().fair;
  if(['9b','15c','16b'].includes(key))return o.view().sweetMax;
  if(key==='15b')return o.view().sweet;
  if(['3c','18c'].includes(key))return o.view().boost;
  const d=key==='20a'?40:['6b','12b','18b','focusb'].includes(key)?85:58;
  park(t,b.x+d);run(33,'before');run(48);
  if(key==='15a')return f.next;
  if(key==='6b')return a.pending[0].push;
  if(key==='focusb')return Number(a.pending[0].king323);
  return total();
}

test('Q01 single-pick differential readings for all 92 cards and 12 four-pick bonuses',ctx=>{
  let count=0;
  for(const id of ids){
    const rows=[];
    for(const level of [3,6,9,12,15,16,18,20,'focus'])for(const lane of level===16?'ab':'abc'){
      const key=level+lane;
      const off=probe(id,key,false),on=probe(id,key,true);
      assert.ok(Number.isFinite(off)&&Number.isFinite(on)&&Math.abs(off-on)>1e-9,
        id+' '+key+' did not change '+off+' -> '+on);
      rows.push(key+'='+Number(off.toFixed(4))+'→'+Number(on.toFixed(4)));
      count++;
    }
    ctx.diagnostic(id+' '+rows.join(' '));
  }
  assert.equal(count,104);
});
test('Q01 all 24 domain/transcendence pairs and all bulk choices, three and four picks',()=>{
  for(const lane of 'abc'){
    const p={3:lane,6:lane,9:lane};
    assert.equal(progress318(p).focus,undefined);
    p[18]=lane;assert.equal(progress318(p).focus,lane);
  }
  for(const id of names)for(const domain of 'ab')for(const ult of 'abc')for(const bulk of 'abc'){
    const build=signaturePreset(id,19,'abcabc'+ult,domain,3,bulk);
    const a=createArena([{...build,id:'first'},{...signaturePreset('sig_rebound',1),id:'other'}],{mode:'duel',seed:323});
    const b=a.balls[0];
    assert.equal(b.sig.domain.direction,domain);
    assert.equal(b.sig.ultimate.direction,ult);
    assert.equal(b.finalBulkPick,bulk);
    assert.ok(b.sig.adapter.D>0&&Number.isFinite(b.cl.mass+b.hp));
  }
});


test('B08 / T08 third goal, third out and expiring self-bomb in the same step settle once',()=>{
  const q=fixture('baseball',{duo:true,opponents:['sig_golden','sig_tagbomb','sig_rebound']});
  const {a,b,f,t,park}=q,[,gold,,victim]=a.balls;
  a.tick=89;stepArena(a);a.tick=t.sig.state.v323.bomb.end-1;
  Object.assign(f,{target:t,ready:a.tick+1,next:a.tick+61,angle:0,s:2,o:2});
  park(b,40);park(t,82);t.hp=.1;
  park(gold,46,210);park(victim,a.width-victim.r-.5,114);victim.vx=176;
  const goal={wall:'right',x:a.width,y:114,width:60};
  Object.assign(gold.sig.state.v315,{ready:0,goals:2,goal,
    shot:{id:'goal',targetId:victim.id,goal,at:a.tick,until:a.tick+108}});
  gold.totalGoals=2;
  stepArena(a);
  assert.equal(a.done,true);assert.equal(a.outcome.winnerTeamId,'A');
  assert.equal(t.cause,'self-bomb');assert.equal(b.cause,'three-outs');
  assert.equal(victim.elimination,'golden_out');
  assert.equal(a.tickEvents.filter(e=>e.type==='elimination').length,3);
  assert.equal(a.tickEvents.filter(e=>e.type==='ko').length,2);
  const before=JSON.stringify(a.results);stepArena(a);assert.equal(JSON.stringify(a.results),before);
  const room={students:new Map(a.balls.map(v=>[v.id,{id:v.id,name:v.name}]))};
  const graph=recordBattle(room,a);
  assert.equal(recordBattle(room,a),graph);
  assert.equal(graph.find(x=>x.id===b.id).ruleLoss,'three-outs');
  assert.equal(graph.find(x=>x.id===t.id).ruleLoss,'self-bomb');
  assert.equal(room.battleBook.totals.get(t.id).taken,0);
  assert.equal(room.battleBook.totals.get(gold.id).hit,0);
  const awards=battleAwards(room);
  assert.deepEqual(awards.find(x=>x.key==='ko')?.winners,[gold.id]);
  assert.equal(awards.some(x=>['dealt','taken','hit'].includes(x.key)),false);
});

for(const lineup of [...ids.map(name=>Array(4).fill(name)),ids]){
  const seed=323500+ids.indexOf(lineup[0])+(lineup===ids?4:0);
  test('Q04–05 / B11 server replay codec, seek, packet and ledger · '+lineup.join('/'),async ctx=>{
    const builds=lineup.map((k,i)=>({...signaturePreset('sig_'+k,19,['aaaaaaa','bbbbbbb','ccccccc','abcabca'][i],
      i%2?'b':'a',3,'abca'[i]),id:'32300000-0000-4000-8000-00000000000'+i,name:'시뮬레이션'+i}));
    const room=new Room('323323',0,'signature-v3'),league=new RankingSession(room,0);
    for(const p of builds)room.students.set(p.id,{id:p.id,name:p.name});
    const mode={id:'32300000-0000-4000-8000-999999999999',mode:'duo',seed,duoParty:true,
      limitTicks:2400,outcomePolicy:'ranking'};
    const arena=createArena(builds,mode);
    const m={arena,seed,builds,frames:[],events:[],lastSeq:0,storageBytes:8192,rawBytes:8192,maxDecodedFrameBytes:0};
    let maxLive=0,maxTick=0;
    function record(){
      league.recordFrame(m);
      maxLive=Math.max(maxLive,Buffer.byteLength(JSON.stringify(arenaSnapshot(arena))));
    }
    record();
    while(!arena.done){
      stepArena(arena);league.recordEvents(m,false);
      maxTick=Math.max(maxTick,arena.tickEvents.length);
      if(arena.tick%DUO_FRAME_INTERVAL===0||arena.done)record();
      assert.ok(!m.recordLimited,m.recordFailure);
      for(const v of arena.balls)assert.ok(Number.isFinite(v.x+v.y+v.vx+v.vy+v.hp+v.damage));
    }
    const {bytes,summary}=sealDuo(league,m);
    const replay=JSON.parse(inflateSync(bytes));
    const metrics=validateReplayRecord(replay);
    assert.ok(metrics.workingBytes<=REPLAY_CODEC_LIMITS.recordBytes);
    assert.ok(maxLive<MAX_PAYLOAD);
    assert.ok(replay.frames.length<=REPLAY_CODEC_LIMITS.frames);
    assert.ok(replay.events.length<=REPLAY_CODEC_LIMITS.events);
    const commandId='r'.repeat(128),entry={payload:{type:'replay',commandId}};
    const ack=JSON.stringify({type:'ack',commandId,ok:true,data:replay});
    assert.ok(Buffer.byteLength(ack)<=REPLAY_CODEC_LIMITS.responseBytes);
    let received,largest=0;
    for(const packet of replayChunks(ack,commandId)){
      largest=Math.max(largest,Buffer.byteLength(packet));
      received=readReplayChunk(entry,JSON.parse(packet));
    }
    assert.ok(largest<MAX_PAYLOAD);
    assert.equal(received.data.finalHash,summary.finalHash);
    const reader=createReplayFrameReader(received.data);
    try{
      const i=Math.floor(reader.length/2);
      const mid=await reader.get(i),end=await reader.get(reader.length-1);
      assert.deepEqual(end.outcome,arena.outcome);
      assert.equal((await reader.get(0)).tick,0);
      assert.deepEqual(await reader.get(i),mid);
      assert.ok(reader.cachedFrames<=REPLAY_CODEC_LIMITS.cachedFrames);
      for(const [j,k] of lineup.entries()){
        assert.ok(mid.balls[j].four[k]);
        assert.deepEqual(end.balls[j].four[k],JSON.parse(JSON.stringify(arenaSnapshot(arena).balls[j].four[k])));
      }
    }finally{reader.dispose?.();}
    const copy=createArena(replay.snapshot.frozenBuilds,mode);
    while(!copy.done)stepArena(copy);
    assert.deepEqual(copy.outcome,arena.outcome);
    const graph=recordBattle(room,arena);
    for(const b of arena.balls){
      const hits=replay.events.filter(e=>e.sourceId===b.id&&e.type==='hit'&&e.damage>0);
      assert.ok(hits.every(e=>arena.index.get(e.targetId).teamId!==b.teamId));
      near(hits.reduce((s,h)=>s+h.damage,0),b.damage);
      near(replay.events.filter(e=>e.type==='risk'&&e.targetId===b.id).reduce((s,h)=>s+h.riskDamage,0),b.riskDamage??0);
      assert.equal(graph.find(x=>x.id===b.id).damage,Math.round(b.damage));
      near(room.battleBook.totals.get(b.id).taken,b.receivedDamage??0);
    }
    ctx.diagnostic(JSON.stringify({seed,ticks:arena.tick,frames:m.frames.length,events:m.events.length,
      maxTick,deflate:bytes.length,working:metrics.workingBytes,maxLive,ack:Buffer.byteLength(ack),largest}));
  });
}

test('F01 projectile passes through the shadow to the living teammate and a wire never shocks a shadow',()=>{
  const q=fixture('blackfang',{duo:true});
  const {a,b,t,c,park,until,f}=q;
  f.motor=0;park(b,110);park(a.balls[1],178);park(t,45);
  c.m.shoot(a,t,'shard',0,{shotSpeed:300,power:1});
  until(25);
  assert.equal(b.hp,10000);assert.ok(a.balls[1].hp<10000);
  const z=fixture('stormcloud',{opponents:['sig_blackfang']});
  z.wall(100,0,1);z.wall(100,244,43);z.park(z.t,77);z.t.vx=200;
  z.until(56);assert.equal(z.f.stats.wires,0);
});
test('F02 first tangible step accepts a real one-punch impact and knockback',()=>{
  const {a,b,t,park,f}=fixture('blackfang',{opponents:['sig_one_punch']});
  a.tick=107;park(b,60);park(t,95);
  b.vx=190;t.vx=-180;f.motor=0;
  stepArena(a);
  const hit=a.tickEvents.find(e=>e.kind==='punch-contact'&&e.type==='hit');
  assert.ok(hit?.damage>0&&hit.impulse>0);assert.equal(hit.targetId,b.id);
  assert.ok(b.kx<0);
});
test('T06 two independently committed explosions share a shield once, with skull multiplier capped',()=>{
  const {a,b,f,c}=bombs(2),ally=a.balls[1],q=ally.sig.state.v323.bomb;
  q.start=f.bomb.end-TAG_FUSE323.duo[1];q.end=f.bomb.end;q.holderId=b.id;q.skull=true;q.passes=4;q.lastPass=q.end-3;
  b.sig.guard=8;b.sig.guardUntil=q.end+10;a.tick=q.end-1;stepArena(a);
  const raw=3.1*risk323.scale;
  near(b.riskDamage,c.D*.5*(Math.min(7.5,raw)+Math.min(7.5,raw*1.6*1.4*1.5))-8);
  assert.equal(a.tickEvents.filter(e=>e.type==='risk'&&e.targetId===b.id).length,2);
  assert.equal(b.sig.guard,0);assert.equal(ally.damage,0);
});
test('T07 committed enemy bomb survives its issuer being KOed on the same tick',()=>{
  const {a,b,f,t,c}=bombs();
  f.bomb.holderId=t.id;a.tick=f.bomb.end-1;
  b.hp=.1;c.m.hit(a,t,b,'body',1,t,{channel:'body'});
  stepArena(a);
  assert.equal(b.alive,false);assert.ok(t.hp<10000);
  assert.equal(a.tickEvents.filter(e=>e.type==='hit'&&e.kind==='tag-blast').length,1);
});
test('T09 a legacy planted bomb is separate from physical tag ownership',()=>{
  const {a,b,f,t,park}=fixture('tagbomb',{opponents:['sig_bomb_reborn']});
  a.tick=89;stepArena(a);park(b,42);park(t,77);b.vx=170;t.vx=-170;
  stepArena(a);assert.equal(f.bomb.holderId,t.id);assert.equal(f.bomb.passes,1);
  const mark=t.sig.state.bomb311.mark;
  assert.equal(mark.target,b);
  park(t,180);park(b,42);
  for(let i=0;i<24;i++)stepArena(a);
  assert.equal(f.bomb.passes,1);
});

test('F01 / F06 shadow cannot score or spend the opposing pantry, active shots block re-hiding',()=>{
  const {a,b,t,park,f}=fixture('blackfang',{opponents:['sig_golden']});
  const state=t.sig.state.v315;
  state.goals=2;t.totalGoals=2;
  state.goal={wall:'right',x:a.width,y:114,width:60};
  state.shot={id:'test',targetId:b.id,goal:state.goal,at:1,until:109};
  park(b,a.width-b.r-.3,114);b.vx=176;a.tick=5;
  stepArena(a);
  assert.ok(!a.done);assert.equal(state.goals,2);
  Object.assign(state.shot??={}, {id:'real',targetId:b.id,goal:state.goal,at:239,until:300});
  b.submerged323=false;f.realEnd=240;f.phase='exposed';a.tick=239;
  park(b,160);stepArena(a);assert.equal(b.submerged323,false);
  const z=fixture('blackfang',{opponents:['sig_daldong']});
  const pantry=z.t.sig.state.pantry;
  z.park(z.t,218,218);z.park(z.b,85,85);z.f.motor=0;
  Object.assign(pantry.items[0],{x:85,y:85});
  stepArena(z.a);assert.ok(pantry.items.some(i=>i.id===0));
});

test('T03 stable simultaneous contact order, tagging only the earliest seat even with a reversed pair walk',()=>{
  function one(reverse){
    const {a,b,f,t,park}=bombs();
    const ally=a.balls[1];
    park(b,105,104);park(ally,70,104);park(t,140,104);
    ally.vx=140;t.vx=-140;
    if(reverse)a.duo.pairs.reverse();
    stepArena(a);
    return [f.bomb.holderId,f.bomb.passes];
  }
  assert.deepEqual(one(false),['s1',1]);assert.deepEqual(one(true),one(false));
});

test('T06 ultimate C upgrades a natural skull once and commits the original issuer’s risk',()=>{
  const {a,b,c,f,s}=fixture('tagbomb',{level:19,picks:'ababbac'});
  f.charge=2;s.charged=true;
  a.tick=90;dispatch(b,'before');
  assert.equal(f.bomb.end,330);assert.equal(f.bomb.ult,'c');
  assert.equal(f.charge,0);assert.equal(f.stats.skulls,1);
  a.tick=330;dispatch(b,'step');
  assert.equal(a.losses323.length,1);
  near(a.losses323[0].raw,Math.min(7.5,3.1*1.7*risk323.scale)*.5*c.D);
});
