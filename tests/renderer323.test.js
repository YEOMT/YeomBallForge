import test from 'node:test';
import assert from 'node:assert/strict';
import {SIGNATURE_CLASSES} from '../packages/content/signature-v3.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {carriers323,overlay323,four323} from '../public/parts323.js';
import {boardHeight,score323} from '../public/score323.js';
import {recordBattle,battleAwards} from '../apps/server/battle-awards.js';
const batter=(id,teamId,last='헛스윙',o=0)=>({id,name:id,teamId,four:{baseball:{
  b:0,s:0,o,seq:1,last,at:100,struck:true,boost:0
}}});
test('B10–11 no board on legacy frames; same-team batters keep their side and the last call after a third out',()=>{
  const f={tick:100,balls:[batter('left','A'),batter('out','A','파울',3),batter('one','B','안타'),batter('two','B','홈런')]};
  assert.equal(boardHeight({balls:[{classId:'sig_baseball'}]}),0);
  assert.equal(boardHeight(f),72);
  const texts=[],spots=[];
  const c=new Proxy({fillText(t){texts.push(t);},translate(x,y){spots.push([x,y]);}},{get:(obj,key)=>obj[key]??(()=>{})});
  const saved=JSON.stringify(f);
  score323(c,f,360,0,72);
  assert.deepEqual(spots,[[0,0],[0,36],[180,0],[180,36]]);
  for(const s of ['파울','O3','3아웃 · 탈락','헛스윙','안타','홈런'])assert(texts.includes(s));
  assert.equal(JSON.stringify(f),saved);
  assert.equal(boardHeight({...f,balls:f.balls.slice(0,2)}),72);
});
test('T06 ownership at seek is sorted by remaining time and then source seat, with exact expiry',()=>{
  const players=[{id:'x'},{id:'y'}];
  const balls=[120,90,90,60].map((end,seat)=>({id:seat,four:{tagbomb:{bomb:{end,holderId:'y'}}}}));
  const batch=t=>carriers323({balls},players,t).get(players[1])?.map(o=>o.seat);
  assert.deepEqual(batch(50),[3,1,2,0]);
  assert.deepEqual(batch(60),[1,2,0]);
  assert.deepEqual(batch(90),[0]);
  assert.deepEqual(batch(50),[3,1,2,0]);
  assert.equal(batch(120),undefined);
});
test('T08 self and ally risk and three outs are separate from kills, dealt, received and peak records',()=>{
  const balls=['self-bomb','ally-bomb','three-outs','body'].map((cause,i)=>({
    id:String(i),name:'P'+i,teamId:i<2?'A':'B',cause,damage:10,receivedDamage:10,largestHit:6,
    riskDamage:i<2?19:0,elimTick:i===3?null:100+i
  }));
  const a={balls,duo:true,sig:true,done:true,outcome:{winnerId:'3',winnerTeamId:'B'}};
  const room={students:new Map(balls.map(b=>[b.id,b]))};
  const chart=recordBattle(room,a);
  assert.equal(recordBattle(room,a),chart);
  assert.equal(chart[1].riskDamage,19);
  assert.equal(chart[2].ruleLoss,'three-outs');
  assert.equal(chart[2].riskDamage,undefined);
  assert.equal(chart[3].ruleLoss,undefined);
  for(const {dealt,taken,hit,ko} of room.battleBook.totals.values())
    assert.deepEqual([dealt,taken,hit,ko],[10,10,6,undefined]);
  assert(!battleAwards(room).some(award=>award.key==='ko'));
});

test('323 · raw snapshots for pre-existing classes do not supply v323 impact records',()=>{
  const roster=Object.keys(SIGNATURE_CLASSES).filter(id=>!four323.has(id));
  // In-memory practice snapshots retain undefined fields that JSON omits.
  const draw=new Proxy({},{get:(_,key)=>{throw Error('unexpected new effect '+String(key));}});
  const inspect=f=>{
    overlay323(draw,f,f.balls,f.tick,{});
    overlay323(draw,f,f.balls,f.tick,{low:true});
  };
  for(let i=0;i<roster.length;i+=4){
    const ids=roster.slice(i,i+4),duo=ids.length===4;
    const builds=ids.map((id,k)=>({...signaturePreset(id,19,'abc'[k%3].repeat(7),'a'),id:'s'+k,name:'P'+k}));
    const arena=createArena(builds,{seed:32310,id:'overlay',mode:duo?'duo':'duel',duoParty:duo,outcomePolicy:'ranking',limitTicks:2400});
    for(let tick=0;tick<=120;tick++){
      if(tick%6===0)inspect(arenaSnapshot(arena));
      if(arena.done)break;
      stepArena(arena);
    }
  }
  inspect({tick:6,balls:[{classId:'sig_siege',four:{form:undefined,deploy:null}}]});
});
