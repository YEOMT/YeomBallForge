import test from 'node:test';
import assert from 'node:assert/strict';
import {forgeChoiceAllowed,forgeDisplayMs,recommendChoices,classroomClock,ForegroundReceipt} from '../public/classroom-flow.js';

test('forge UI guards distinguish view-only phases from allowed receipt completion',()=>{
  const build={};
  for(const phase of ['LOBBY','QUIZ','LOCKED','BATTLE','RESULTS'])assert.equal(forgeChoiceAllowed({phase},build),false);
  assert.equal(forgeChoiceAllowed({phase:'ACTIVE',ranking:{remainingMs:100}},build),true);
  assert.equal(forgeChoiceAllowed({phase:'DRAINING',ranking:{remainingMs:100}},build),true);
  assert.equal(forgeChoiceAllowed({phase:'DRAINING',ranking:{remainingMs:0}},build),false);
  assert.equal(forgeChoiceAllowed({phase:'ACTIVE',paused:true},build),false);
  assert.equal(forgeChoiceAllowed({phase:'ACTIVE'},{locked:true}),false);
  assert.equal(forgeChoiceAllowed({phase:'FORGE',deadline:30},build,31),false);
  assert.equal(forgeDisplayMs({success:true,tier:10}),1000);
  assert.equal(forgeDisplayMs({success:true,tier:19}),600);
  assert.equal(forgeDisplayMs({success:true,tier:1},true),1000);
});
test('recommendation is a deterministic view over the original legal pool',()=>{
  const pool=[{id:'hidden',classId:'secret',hidden:true},{id:'a',classId:'a'},{id:'b',classId:'b'},{id:'c',classId:'c',common:true},{id:'d',common:true}];
  const original=JSON.stringify(pool),selection=recommendChoices(pool,'b');
  assert.deepEqual(selection.map(x=>x.id),['b','a','c']);
  assert.deepEqual(recommendChoices(pool,'b'),selection);assert.equal(JSON.stringify(pool),original);
  assert.deepEqual(recommendChoices(pool.slice(1,3),'b'),pool.slice(1,3));
});
test('clock uses ranking logical remainder and never fabricates BATTLE zero from null deadline',()=>{
  assert.equal(classroomClock({phase:'ACTIVE',serverTime:1000,ranking:{remainingMs:60000}},null,3000),58000);
  assert.equal(classroomClock({phase:'ACTIVE',paused:true,ranking:{remainingMs:60000}},null,3000),60000);
  assert.equal(classroomClock({phase:'BATTLE',deadline:null},{arenas:[]}),null);
  assert.equal(classroomClock({phase:'BATTLE'},{arenas:[{tick:120,limitTicks:2400}]}),38000);
  assert.equal(classroomClock({phase:'BATTLE'},{waitTicks:60,arenas:[{tick:120,limitTicks:2400}]}),null);
  assert.equal(classroomClock({phase:'LOBBY'}),null);
});
test('foreground acknowledgement cancels stale results, hidden panels and pause, and never retries automatically',async()=>{
  const old={document:globalThis.document,window:globalThis.window,innerWidth:globalThis.innerWidth,innerHeight:globalThis.innerHeight};
  const doc=new EventTarget(),win=new EventTarget();doc.visibilityState='visible';doc.querySelector=()=>null;
  Object.assign(globalThis,{document:doc,window:win,innerWidth:800,innerHeight:600});
  const node={isConnected:true,getBoundingClientRect:()=>({width:100,height:100,top:50,bottom:150,left:0,right:100})};
  let current={eligible:true,node,key:'run:0:old',delay:20},calls=[];
  const controller=new ForegroundReceipt(()=>current,async c=>calls.push(c.key)),sleep=ms=>new Promise(r=>setTimeout(r,ms));
  try{
    controller.refresh();current={...current,key:'run:1:new'};await sleep(35);assert.equal(calls.length,0);
    current={...current,eligible:false};controller.refresh();await sleep(25);assert.equal(calls.length,0);
    current={...current,eligible:true};doc.visibilityState='hidden';controller.refresh();await sleep(25);assert.equal(calls.length,0);
    doc.visibilityState='visible';doc.querySelector=()=>({open:true});controller.refresh();await sleep(25);assert.equal(calls.length,0);
    doc.querySelector=()=>null;controller.refresh();await sleep(35);assert.deepEqual(calls,['run:1:new']);
    controller.refresh();await sleep(30);assert.equal(calls.length,1);
    current={...current,key:'run:2:offscreen',node:{...node,getBoundingClientRect:()=>({width:100,height:100,top:800,bottom:900,left:0,right:100})}};controller.refresh();await sleep(30);assert.equal(calls.length,1);
    current={...current,key:'run:2:one-pixel',node:{...node,getBoundingClientRect:()=>({width:100,height:100,top:599,bottom:699,left:0,right:100})}};controller.refresh();await sleep(30);assert.equal(calls.length,1,'one visible pixel cannot acknowledge');
    current={...current,key:'run:2:half-visible',node:{...node,getBoundingClientRect:()=>({width:100,height:100,top:550,bottom:650,left:0,right:100})}};controller.refresh();await sleep(30);assert.equal(calls.length,1,'half a result is insufficient');
    current={...current,key:'run:2:hidden-headline',node:{...node,querySelector:()=>({getBoundingClientRect:()=>({width:80,height:30,top:-20,bottom:10,left:0,right:80})})}};controller.refresh();await sleep(30);assert.equal(calls.length,1,'clipped result headline cannot acknowledge');
  }finally{controller.destroy();for(const[k,v]of Object.entries(old))if(v===undefined)delete globalThis[k];else globalThis[k]=v;}
});
