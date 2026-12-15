import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {makeContext,absorbSignature,rememberLink} from '../packages/sim/signature-primitives.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {signaturePick,SIGNATURE_AUGMENTS,SIGNATURE_DOMAINS} from '../packages/content/signature-v3.js';
import {SIGNATURE_HANDSHAKE,checkCompatibility} from '../packages/protocol/index.js';
import {contractFor} from '../packages/content/signature-contracts.js';
import {signatureStyle} from '../public/signature-feedback.js';

const make=(level=19)=>createArena(['mace','crystal'].map((c,i)=>({
  ...signaturePreset(c,level,i?'bca':'a',i?'a':'b'),id:i?'r':'l',name:i?'R':'L'
})),{id:'trace',seed:31030,outcomePolicy:'ranking'});

test('v3.12.0 handshake isolates old clients and preserves signature choice IDs',()=>{
  assert.equal(SIGNATURE_HANDSHAKE.economyVersion,'signature-economy-v3.11.0');
  assert.equal(SIGNATURE_HANDSHAKE.abilityRevision,17);
  for(const field of ['combatVersion','contentVersion','buildVersion'])assert.equal(SIGNATURE_HANDSHAKE[field],field==='combatVersion'?'3.11.1':'3.12.0');
  assert.equal(checkCompatibility(SIGNATURE_HANDSHAKE,{}),'signature-v3');
  for(const override of [{economyVersion:'signature-economy-v3.3'},{abilityRevision:1},{abilityRevision:2},{abilityRevision:3},{abilityRevision:4},{abilityRevision:5},{abilityRevision:6},{abilityRevision:7},{abilityRevision:8},{abilityRevision:9},{abilityRevision:10},{abilityRevision:11},{economyVersion:'signature-economy-v3.9.0'},{buildVersion:"3.4.1"},{economyVersion:'signature-economy-v3.3.1'},{economyVersion:'signature-economy-v3.2'},{economyVersion:'signature-economy-v3'},
    ...['3.0.0','3.1.0','3.2.0','3.3.0','3.3.1','3.4.0','3.5.0','3.6.0','3.7.0','3.8.0','3.9.0','3.9.1','3.9.2','3.9.3','3.9.4','3.9.5','3.10.0'].flatMap(version=>[{combatVersion:version},{contentVersion:version},{buildVersion:version}])])
    assert.throws(()=>checkCompatibility({...SIGNATURE_HANDSHAKE,...override},{}),e=>e.code==='VERSION_MISMATCH');
  for(const p of [...SIGNATURE_AUGMENTS,...SIGNATURE_DOMAINS]){
    const row=contractFor(p.id);
    assert.equal(row.payoff,p.summary);assert.ok(row.feedback&&row.setup&&row.counterplay);
    assert.equal(signatureStyle(row.id).job,p.classId);
  }
});
test('two live ingredients alter a linked cast without loaning an unchosen augment',()=>{
  const a=make(14),[b,e]=a.balls;
  const start=(level,direction)=>makeContext(a,b,e,{emit(){}}).select(signaturePick('mace',level,direction));
  const primary=start(3,'a'),second=start(6,'b');
  rememberLink(primary,primary.pick);
  assert.equal(start(9,'a').rootFor().links,null);
  rememberLink(second,second.pick);
  const c=start(15,'c');
  const spec={kind:'test',life:12,damage:4,r:5,knockback:100};
  const one=c.spawn(spec),two=c.spawn(spec);
  assert.equal(one.root,two.root);
  assert.equal(one.expires,15);assert.equal(one.knockback,118);
  assert.equal(rememberLink(c,c.pick),3);
  a.tick+=241;
  assert.equal(start(15,'c').rootFor().links,null);
});
test('two simultaneous guards attribute absorbed HP once, never as health damage',()=>{
  const a=make(),[b,e]=a.balls;
  const ledger=[],events=[];
  a.sig.monitor=(owner,id,key,n)=>{if(key==='blocked')ledger.push([id,n]);};
  const m={emit:(a,t,k,b,e,x,y,data)=>events.push(data)};
  const ctx=makeContext(a,b,e,m);
  ctx.select(signaturePick('mace',3,'a')).shield(3);
  ctx.select(signaturePick('mace',9,'b')).shield(5);
  const hp=b.hp;
  assert.equal(absorbSignature(a,{target:b,source:e,x:b.x,y:b.y},12,m),4);
  assert.equal(hp,b.hp);assert.equal(events.length,1);
  assert.equal(events[0].blocked,8);
  assert.deepEqual(ledger,[['v3:mace:3:a',3],['v3:mace:9:b',5]]);
  assert.equal(b.sig.lastGuardBreak.tick,a.tick);
});
test('optional contribution counters never affect events, HP, snapshot bytes or winner',()=>{
  const run=monitor=>{
    const a=make(),hash=createHash('sha256');let n=0,hits=0;
    if(monitor)a.sig.monitor=()=>{n++;};
    while(!a.done){
      stepArena(a);hash.update(JSON.stringify(arenaSnapshot(a)));
      for(const event of a.tickEvents){
        if(!event.abilityId)continue;
        if(event.type==='hit'&&event.damage>0){assert.ok(event.strike>=1);hits++;}
        if(event.phase==='impact')assert.ok(event.damage>0||event.blocked>0||event.healing>0);
      }
    }
    assert.ok(hits);assert.equal(n>0,monitor);
    return hash.digest('hex');
  };
  assert.equal(run(true),run(false));
});
