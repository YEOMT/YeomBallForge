import test from 'node:test';
import assert from 'node:assert/strict';
import {damageNumber,damageGroups,damageLettering,placeDamageLabel} from '../public/combat-feedback.js';
import {rememberLabel,labelCount,labelBytes,LABEL_LIMIT,LABEL_BYTES,drawDamageLayer} from '../public/damage-ink.js';
import {battleVerdict} from '../public/impact-hud.js';

const number=(e,width=960)=>damageNumber({type:'hit',initialMaxHp:400,...e},{width,abilityRevision:4});
test('v3.3 labels use the original HP denominator and exact applied damage tiers',()=>{
  for(const [value,grade,size] of [[.1,0,17],[5.9,0,17],[6,1,24],[15.9,1,24],[16,2,34],[35.9,2,34],[36,3,49],[63.9,3,49],[64,4,65]]){
    const event={damage:value};
    const label=number(event);
    assert.equal(label.ratio,value/400);
    assert.equal(label.text,'−'+value);
    assert.equal(label.grade,grade);
    assert.equal(label.size,size);
    assert.equal(number(event,390).size,Math.round(size*.76));
    assert.equal(label.critical,false);
    const still=damageLettering(label,{classId:'bolt'},event,.08,true);
    assert.deepEqual([still.dx,still.dy,still.pop],[0,0,1]);
    const moving=damageLettering(label,{classId:'bolt'},event,.08,false);
    assert.equal(moving.pop>1,grade>0);
  }
  assert.equal(number({damage:12,initialMaxHp:75}).grade,4);
  assert.equal(number({damage:40,kind:'burn'}).grade,0);
  assert.equal(number({damage:50,critical:true}).critical,false);
  assert.equal(number({damage:12,critical:true,criticalReason:'server'}).text,'치명 −12');
  for(const event of [{damage:0},{damage:-1},{damage:3,type:'ko'},{damage:2,type:'wall'}])assert.equal(number(event),null);
});

test('v3.3 DOT grouping conserves ledger IDs, separates types, never guesses HP loss from defense',()=>{
  const events=[
    {type:'hit',kind:'burn',damage:.1},{type:'block',blocked:7,kind:'absorb'},
    {type:'hit',kind:'burn',damage:.2},{type:'heal',healing:3.5},
    {type:'hit',kind:'bolt',damage:31.2},{type:'hit',kind:'burn',damage:.5,targetId:'B'},
    {type:'block',kind:'guard',blocked:13.6},{type:'part-hit',damage:3.1},
    {type:'hit',kind:'burn',damage:5,tick:12}
  ].map((e,i)=>({tick:i,eventId:'E'+i,at:i*17,targetId:'A',...e}));
  const original=structuredClone(events);
  const groups=damageGroups(events);
  assert.deepEqual(groups.flatMap(g=>g.eventIds).sort(),events.map(e=>e.eventId));
  assert.deepEqual(groups.map(e=>number(e).text),['−0.3','흡수 7','+3.5','−31.2','−0.5','방어 13.6','부품 −3.1','−5']);
  assert.equal(number({type:'block',blocked:0,captured:true}).text,'포획');
  assert.deepEqual(original,events);
  assert.equal(number({type:'hit',damage:0,blocked:10}),null);
});

test('v3.3 limited cache, visibility priority and constrained placement',t=>{
  for(let i=0;i<500;i++)rememberLabel('item'+i,()=>({i}));
  assert.equal(labelCount(),LABEL_LIMIT);
  const bounds={left:5,right:355,top:98,bottom:796};
  assert.equal(placeDamageLabel({x:0,y:0,width:360,height:40,bounds},[]),null);
  const original=globalThis.document;
  t.after(()=>{if(original)globalThis.document=original;else delete globalThis.document;});
  const ctx={font:'',scale(){},translate(){},strokeText(){},fillText(){},
    measureText(t){return {width:10*t.length,actualBoundingBoxLeft:0,actualBoundingBoxRight:10*t.length,
      actualBoundingBoxAscent:10,actualBoundingBoxDescent:2};},
    createLinearGradient(){return {addColorStop(){}};}};
  globalThis.document={createElement:()=>({getContext:()=>ctx})};
  const draw=[],c={save(){},restore(){},beginPath(){},rect(){},clip(){},drawImage(...a){draw.push(a);}};
  const fx=Array.from({length:24},(_,i)=>({tick:i*10,type:'hit',kind:i===0?'body':'poison',damage:i===0?86.5:11,
    seq:i+1,x:100,y:200,sourceId:'B',targetId:'A',at:10}));
  const frame={abilityRevision:4,balls:[{id:'A',maxHp:400,r:22}]};
  drawDamageLayer(c,frame,fx,[],{w:360,h:800,ox:0,oy:0,scale:1,hudHeight:97,now:20},{low:true,reduced:true});
  assert.ok(draw.length>=1&&draw.length<=8);
  assert.ok(draw[0][3]>draw[1][3]);
  for(const [,x,y,w,h] of draw)assert.ok(x>=5&&y>97&&x+w<=355&&y+h<=796);
  assert.equal(labelCount(),LABEL_LIMIT);
  for(let i=0;i<40;i++){
    rememberLabel('large'+i,()=>({canvas:{width:1024,height:512}}));
    assert.ok(labelBytes()<=LABEL_BYTES);
  }
  assert.equal(labelCount(),4);
});

test('replay keeps recorded signature name while legacy winner stays unchanged',()=>{
  const winner={id:'A',ballName:'기록된 진화명',name:'나래'};
  const finish={balls:[winner,{id:'B'}],done:true,outcome:{reason:'ko',winnerId:'A'}};
  const previous=battleVerdict({...finish,rulesetId:'signature-v3',abilityRevision:2});
  assert.equal(previous.name,winner.ballName);
  assert.equal(previous.player,winner.name);
  assert.equal(battleVerdict(finish).name,winner.name);
});
