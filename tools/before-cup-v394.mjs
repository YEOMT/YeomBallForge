// Historical reproduction only. Run with the v3.9.3 checkout (33c00e6).
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {Room} from './connected-room.js';
import {SIGNATURE_RULESET} from '../packages/content/signature-v3.js';
import {signaturePreset} from '../packages/content/signature-build.js';

const room=new Room('394003',0,SIGNATURE_RULESET);
const pupils=Array.from({length:4},(_,n)=>room.add('학생'+(n+1)));
let time=0,serial=0;
const command=(type,fields={})=>room.dispatch(room.teacher,{runId:room.runId,
  connectionEpoch:room.teacher.epoch,commandId:'before'+(++serial),
  phaseRevision:room.phaseRevision,type,...fields},time);
const tick=ms=>room.tick(time+=ms);
const frame=(p=room.teacher)=>room.state(p,time).room.battle.arenas[0];
command('settings',{mode:'tournament'});
command('start');command('advance',{confirm:true});
for(const p of pupils)Object.assign(p.inventory.slots[0],signaturePreset('sig_pure_basic',19,'b'));
command('advance',{confirm:true});
tick(4000);tick(250);tick(250);
const {competition:c,cup}=room;
const [a,b]=c.active,owner=room.students.get(a.balls[0].id);
const view=m=>command('watch',{stageId:cup.stageId,matchId:m.id});
view(a);tick(250);view(b);
const firstViewTick=frame().tick,own=frame(owner);
assert.ok(firstViewTick>0);
assert.equal(firstViewTick,b.tick);
assert.equal(own.id,a.id);
for(let i=0;i<200&&cup.stage==='round-live';i++)tick(250);
assert.ok(a.done&&b.done);
tick(4500);
assert.equal(cup.stage,'round-results');
assert.throws(()=>view(b));
const reports=room.duelReports.size;
tick(4000);
assert.equal(c.round,2);
assert.equal(cup.stage,'round-intro');
const data={baseline:'33c00e6',students:4,firstViewTick,ownMatchPriority:own.id===a.id,
  completedWatchRejected:true,firstRoundReports:reports,roundAfter4000msWithoutInput:c.round};
mkdirSync('docs/evidence-v3.9.4',{recursive:true});
writeFileSync('docs/evidence-v3.9.4/before-cup.json',JSON.stringify(data,null,2)+'\n');
console.log(data);
