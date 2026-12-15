import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createReplayFrameReader} from '../packages/replay/frame-codec.js';
import {unpackFrame} from '../apps/server/replay-record.js';
import {resolveBallVisual} from '../public/visual-assets.js';
import {attackName} from '../packages/sim/attack-names.js';
import {signatureName} from '../packages/content/signature-v3.js';

const bytes=name=>readFileSync(new URL('../docs/'+name,import.meta.url));
const saved=name=>JSON.parse(gunzipSync(bytes(name+'.json.gz')));
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
async function read(record,version,expected){
  const hash=createHash('sha256');
  for(const packet of record.frames){
    const frame=unpackFrame(packet);
    assert.equal(frame.abilityRevision,expected.revision);
    assert.equal(frame.combatVersion,version);
    hash.update(JSON.stringify(frame));
  }
  assert.equal(record.frames.length,expected.frames);
  assert.equal(hash.digest('hex'),expected.frameSHA??expected.sha);
  if(expected.eventSHA)assert.equal(digest(record.events),expected.eventSHA);
  const reader=createReplayFrameReader(record);
  try{
    const frame=await reader.get(reader.length-1);
    assert.equal(frame.outcome.winnerId,expected.winner);
    assert.equal(record.summary.winnerId,expected.winner);
    assert.equal(record.finalHash,digest({frame,events:record.events,outcome:frame.outcome}));
    if(expected.finalHash)assert.equal(record.finalHash,expected.finalHash);
    // Late read, seek to start, then inspect a middle frame and re-read KO.
    for(const n of [0,Math.floor(reader.length/2),reader.length-1]){
      assert.deepEqual(await reader.get(n),unpackFrame(record.frames[n]));
      assert.ok(reader.cachedFrames<=2);
    }
    return frame;
  }finally{reader.close();}
}
for(const version of ['3.7.0','3.8.0']){
  test('original '+version+' remains readable without resimulation',async()=>{
    const expected=JSON.parse(bytes('evidence-v3.9.1/replays/legacy-'+version+'.json'));
    await read(saved('evidence-v3.9.2/archive/'+version),version,expected);
  });
}
const v392='evidence-v3.9.2/replays/';
for(const entry of JSON.parse(bytes(v392+'index.json'))){
  test('v3.9.2 original '+entry.classId+' replays revision 11 without new movement state',async()=>{
    const record=saved(v392+entry.classId);
    assert.equal(entry.revision,11);
    const frame=await read(record,'3.9.2',entry);
    assert.ok(frame.balls.every(b=>!b.superArmor));
    const hit=record.events.find(e=>e.tick===entry.tick&&e.kind===entry.kind&&e.rootAttackId===entry.rootAttackId);
    assert.equal(hit.damage,entry.damage);
    assert.equal(attackName(hit,record.snapshot.frozenBuilds),entry.name);
  });
}
for(const version of ['3.9.0','3.9.1']){
  const base='evidence-v'+version+'/replays/';
  for(const entry of JSON.parse(bytes(base+'index.json'))){
    test('preserved '+version+' '+entry.classId+' frames, events and retired bomb identity',async()=>{
      const record=saved(base+entry.classId);
      const frame=await read(record,version,{revision:version==='3.9.0'?9:10,...entry});
      const owner=frame.balls.find(b=>b.classId==='sig_bomb');
      assert.ok(owner);
      const art=resolveBallVisual({...owner,abilityRevision:frame.abilityRevision});
      assert.equal(art.visualId,'bomb');
      assert.match(art.coreUrl,/classes\/bomb\/ball_bomb_transcend_core\.png$/);
      assert.match(art.parts.charge,/ball_bomb_part_charge\.png$/);
      assert.equal(owner.ballName,signatureName('sig_bomb',owner.level));
      assert.ok(!frame.balls.some(b=>b.classId==='sig_pure_basic'));
      if(entry.classId==='sig_bomb'){
        const hit=record.events.find(e=>e.tick===entry.tick&&e.kind==='bomb-blast'&&e.damage===entry.damage);
        assert.ok(hit);
        assert.equal(attackName(hit,record.snapshot.frozenBuilds),entry.name);
      }
    });
  }
}
