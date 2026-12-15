// Complement the live 31-socket test. No transport or real-time claims here.
import {Room} from './connected-room.js';
import {continueCup} from './cup-controls.mjs';
import assert from 'node:assert/strict';
import {SIGNATURE_RULESET,SIGNATURE_CLASSES} from '../packages/content/signature-v3.js';
import {signaturePreset} from '../packages/content/signature-build.js';

const room=new Room('393939',0,SIGNATURE_RULESET);
const students=Array.from({length:30},(_,n)=>room.add('학생'+(n+1)));
let clock=0,id=0;
const send=(type,fields={})=>room.dispatch(room.teacher,{type,commandId:'absence'+(++id),
  runId:room.runId,phaseRevision:room.phaseRevision,connectionEpoch:room.teacher.epoch,...fields},clock);
send('settings',{mode:'ranking',finalTournament:true});
send('start');
send('advance',{confirm:true});
const classes=Object.keys(SIGNATURE_CLASSES);
for(const [i,p] of students.entries()){
  Object.assign(p.inventory.slots[0],signaturePreset(classes[i%classes.length],19,'abc','a',i%3));
}
send('advance',{confirm:true});
assert.equal(room.phase,'ACTIVE');
const away=students.at(-1);
away.socket.close();
away.socket=null;
send('endSession',{confirm:true});
let peak=0;
while(room.phase!=='RESULTS'&&clock<1200000){
  room.tick(clock+=250);
  continueCup(room,clock);
  const simultaneous=room.competition?.active?.filter(a=>!a.done&&a.tick>0).length??0;
  peak=Math.max(peak,simultaneous);
}
assert.equal(room.phase,'RESULTS');
assert.equal(peak,4);
assert.equal(away.socket,null);
const {bracket}=room.competition;
assert.equal(bracket.length,31);
assert.equal(bracket.filter(m=>m.bye).length,2);
assert.ok(bracket.every(m=>m.done&&m.ids.includes(m.winnerId)));
const matches=[...room.duelReports.values()];
assert.equal(matches.length,29);
const awayMatches=matches.filter(m=>m.players.some(p=>p.id===away.id)).length;
assert.ok(awayMatches>0);
const podium=room.state(room.teacher,clock).room.results.tournament;
assert.equal(podium[0].id,bracket.at(-1).winnerId);
assert.equal(new Set(podium.map(p=>p.id)).size,30);
console.log(JSON.stringify({mode:'in-memory accelerated room, 250ms steps',phase:room.phase,
  peak,offlineDuringCup:1,awayMatches,settled:matches.length,entrants:podium.length,championAgrees:true}));
