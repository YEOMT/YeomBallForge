import test from 'node:test';
import assert from 'node:assert/strict';
import {createArena,arenaSnapshot,stepArena} from '../packages/sim/arena.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {audioOptions,audioDiagnostics,unlockAudio,playCombatSound,soundCategory,releaseAudio} from '../public/game-audio.js';
import {drawSuperArmor} from '../public/super-armor.js';

function canvas(){
  return {
    strokes:[],rotate(){},moveTo(){},lineTo(){},save(){},restore(){},beginPath(){},
    arc(x,y,r){this.radius=r;},
    stroke(){this.strokes.push([this.radius,this.lineWidth,this.strokeStyle]);}
  };
}

test('S2 · actual armor windows, warning, visible gap and vintage permanent rim',()=>{
  for(const level of [19,20,21,22])for(const lane of 'abc'){
    const a=createArena([
      {...signaturePreset('sig_pure_basic',Math.min(19,level-1),lane,'b',Math.max(0,level-20)),id:'p'},
      {...signaturePreset('beam',19),id:'e'}
    ]);
    const [b,e]=arenaSnapshot(a).balls,c=canvas();
    b.abilityRevision=a.abilityRevision;
    assert.equal(drawSuperArmor(c,b,0),level>=20);
    assert.deepEqual(c.strokes,level>=20?[[b.r+2,2.4,'#e8faff']]:[]);
    if(level>=20){
      const warning=canvas(),gap=canvas(),vintage=canvas();
      assert.ok(drawSuperArmor(warning,b,b.superArmor.untilTick-30));
      assert.equal(warning.strokes.length,7);
      assert.equal(drawSuperArmor(gap,b,b.superArmor.untilTick),false);
      assert.equal(gap.strokes.length,3);
      assert.ok(drawSuperArmor(vintage,{...b,abilityRevision:23,superArmor:{...b.superArmor,mode:'permanent',untilTick:null}},999));
      assert.deepEqual(vintage.strokes,[[b.r+.4,.75,'#edf3facc']]);
    }
    assert.equal(drawSuperArmor(c,{...b,superArmor:undefined},100),false);
    assert.equal(drawSuperArmor(c,{...b,superArmor:{...b.superArmor,active:false}},100),false);
    assert.equal(drawSuperArmor(c,{...b,alive:false},100),false);
    assert.equal(drawSuperArmor(c,{...e,superArmor:b.superArmor},100),false);
  }
});

const jobs={sig_brawler:'brawler',sig_one_punch:'one-punch',sig_taichi:'taichi',sig_rail:'rail'};
const start={type:'armor',kind:'armor-start',sourceId:'a',tick:44,fromTick:44,untilTick:52,
  rootAttackId:'armor:2',abilityRevision:12,reason:'taichi'};

test('S3 · only recorded intervals paint a single signature rim, including short guards and early ends',()=>{
  for(const [classId,reason] of Object.entries(jobs)){
    const b={id:'a',classId,alive:true,color:'#a0c8e3',r:11};
    const open={...start,reason},close={...open,tick:47,kind:'armor-end'};
    const events=[open,{...close,tick:45,sourceId:'b'},{...close,tick:46,rootAttackId:'armor:1'},close];
    const c=canvas();
    for(const tick of [40,43.9,44,45,46.9,47,48,56])
      assert.equal(drawSuperArmor(c,b,tick,40,events),tick>=44&&tick<47);
    assert.deepEqual(c.strokes,Array.from({length:3},()=>[11.4,1.05,b.color]));
    const guard={active:true,mode:'window',reason,fromTick:44,untilTick:52,root:open.rootAttackId};
    const armed={...b,superArmor:guard};
    assert.equal(drawSuperArmor(c,armed,51.8),true);
    assert.equal(drawSuperArmor(c,armed,52),false);
    assert.equal(drawSuperArmor(c,armed,47,46,[close]),false);
    assert.equal(drawSuperArmor(c,b,48,46,[open]),false);
    assert.equal(drawSuperArmor(c,{...b,id:'b'},45,40,events),false);
    assert.equal(drawSuperArmor(c,{...b,classId:'beam'},45,40,events),false);
  }
});

test('S3 · guard audio plays once per root, never on end, mute or older revisions',t=>{
  const param=()=>({setValueAtTime(){},exponentialRampToValueAtTime(){},linearRampToValueAtTime(){}});
  const node=()=>({connect(){},disconnect(){},start(){},stop(){},gain:param(),frequency:param()});
  const previous=Object.getOwnPropertyDescriptor(globalThis,'AudioContext');
  const owner={};
  t.after(()=>{
    releaseAudio(owner);
    if(previous)Object.defineProperty(globalThis,'AudioContext',previous);
    else delete globalThis.AudioContext;
  });
  globalThis.AudioContext=class {
    state='running';currentTime=0;
    resume(){return Promise.resolve();}
    createDynamicsCompressor(){return {...node(),threshold:{},knee:{},ratio:{},attack:{},release:{}};}
    createOscillator(){return node();}
    createGain(){return node();}
  };
  unlockAudio();
  audioOptions(owner,{sound:true});
  assert.equal(soundCategory(start),'armor');
  playCombatSound({...start,abilityRevision:11,rootAttackId:'old'},owner);
  playCombatSound({...start,kind:'armor-end',rootAttackId:'end'},owner);
  assert.equal(audioDiagnostics().played,0);
  for(const seq of [2,3,4])playCombatSound({...start,seq},owner);
  assert.equal(audioDiagnostics().played,1);
  playCombatSound({...start,rootAttackId:'armor:3',sourceId:'b'},owner);
  assert.equal(audioDiagnostics().played,2);
  audioOptions(owner,{sound:false});
  playCombatSound({...start,rootAttackId:'armor:4'},owner);
  assert.equal(audioDiagnostics().played,2);
  assert.equal(audioDiagnostics().sfxNodes,0);
});

test('S3 · live and interpolated six-tick replay rims agree on real contacts and rail departures',()=>{
  for(const [id,reason] of Object.entries(jobs)){
    const players=[id,'sig_pure_basic'].map((job,i)=>({...signaturePreset(job,19,'abc','b'),id:i?'e':'p'}));
    const a=createArena(players,{seed:39392,id:'armor-test'});
    let last=arenaSnapshot(a),first,stop;
    const c=canvas(),active=[];
    while(!a.done&&(!stop||a.tick%6)){
      stepArena(a);
      const frame=arenaSnapshot(a);
      first??=frame.events.find(e=>e.kind==='armor-start'&&e.sourceId==='p');
      stop??=frame.events.find(e=>e.kind==='armor-end'&&e.sourceId==='p');
      active[a.tick]=!!frame.balls[0].superArmor;
      assert.equal(drawSuperArmor(c,frame.balls[0],a.tick),active[a.tick]);
      if(a.tick%6===0||a.done){
        for(let at=last.tick+1;at<=a.tick;at++)
          assert.equal(drawSuperArmor(c,last.balls[0],at,last.tick,frame.events),active[at],id+' @'+at);
        last=frame;
      }
    }
    assert.ok(first&&stop,id);
    assert.equal(first.reason,reason);
    assert.equal(stop.rootAttackId,first.rootAttackId);
    assert.ok(active[first.tick]&&!active[stop.tick]);
  }
});
