import test from 'node:test';
import assert from 'node:assert/strict';
import {healthImpact, battleVerdict, drawBattleOverlay} from '../public/impact-hud.js';
import {audioOptions, audioDiagnostics, silenceAudio, releaseAudio, unlockAudio, playCombatSound,
  contactWeight, hapticPattern, playCombatHaptics} from '../public/game-audio.js';

const hit={seq:1,at:100,targetId:'r',type:'hit',kind:'mace',damage:40,initialMaxHp:200,impactStrength:.9};
const duel={mode:'duel',tick:6,balls:[{id:'l',name:'도전자',maxHp:200},{id:'r',name:'수호자',maxHp:200}]};
const layout={width:390,height:460,hudHeight:152};
function mock(t,key,value){
  const prev=Object.getOwnPropertyDescriptor(globalThis,key);
  Object.defineProperty(globalThis,key,{configurable:true,value});
  t.after(()=>{if(prev)Object.defineProperty(globalThis,key,prev);else delete globalThis[key];});
}
function contextStub(){
  const result={ops:[],measureText:s=>({width:s.length*9})};
  for(const op of ['save','restore','translate','scale','fillText','fillRect','strokeRect']){
    result[op]=(...args)=>result.ops.push([op,...args]);
  }
  result.createLinearGradient=()=>({addColorStop(){}});
  return result;
}

test('chip glow follows applied loss on the victim and fades in display time',()=>{
  const [,target]=duel.balls;
  assert.equal(healthImpact([hit],duel.balls[0],100),0);
  assert.equal(healthImpact([hit],target,99),0);
  const peak=healthImpact([hit],target,100);
  assert.ok(peak>.7);
  assert.ok(healthImpact([hit],target,180)<peak);
  assert.equal(healthImpact([hit],target,400),0);
  for(const edit of [{damage:0},{type:'block',blocked:40},{kind:'poison'},{kind:'burn'},{impactKind:'dot'}]){
    assert.equal(healthImpact([{...hit,...edit}],target,100),0);
  }
  for(const options of [{reduced:true},{shake:false}]){
    const c=contextStub();
    drawBattleOverlay(c,duel,layout,100,[hit],options);
    assert.deepEqual(c.ops,[]);
  }
  const c=contextStub();
  drawBattleOverlay(c,duel,layout,100,[hit],{low:true});
  assert.ok(c.ops.some(([op,x,y])=>op==='fillRect'&&x>layout.width/2&&y===layout.hudHeight));
  const weak={...duel,balls:[{...duel.balls[0],hp:35},{...duel.balls[1],hp:90}]};
  for(const options of [{},{low:true},{reduced:true}]){
    const edge=contextStub();
    drawBattleOverlay(edge,weak,layout,2000,[],options);
    const box=edge.ops.find(([op])=>op==='fillRect');
    assert.ok(box&&box[1]===0&&box[3]<layout.width*.09);
  }
});

test('finish card is driven by official winner and distinguishes double KO decisions',()=>{
  assert.equal(battleVerdict({...duel,done:false,outcome:{winnerId:'l',reason:'ko'}}),null);
  assert.equal(battleVerdict({...duel,done:true,outcome:null}),null);
  for(const [reason,title] of [['ko','K.O.'],['decision_double_ko','동시 KO 판정승'],['decision_time','판정승']]){
    const frame={...duel,done:true,outcome:{reason,winnerId:'r'}};
    assert.equal(battleVerdict(frame).title,title);
    const c=contextStub();
    drawBattleOverlay(c,frame,layout,120,[],{reduced:true});
    assert.ok(c.ops.some(([op,txt])=>op==='fillText'&&txt==='수호자 승리'));
    assert.ok(c.ops.some(([op,x,y])=>op==='scale'&&x===1&&y===1));
  }
});

test('vibration requires foreground opt-in and gesture, deduplicates contacts, cancels on switch',t=>{
  const pulses=[],nav={userActivation:{hasBeenActive:false},vibrate:p=>{pulses.push(p);return true;}};
  let focus=true;
  mock(t,'navigator',nav);
  mock(t,'document',{hidden:false,hasFocus:()=>focus});
  const owner={},overlay={};
  t.after(()=>{releaseAudio(owner);releaseAudio(overlay);});
  audioOptions(owner,{});
  assert.equal(playCombatHaptics(hit,owner),false);
  audioOptions(owner,{haptics:true});
  assert.equal(playCombatHaptics(hit,owner),false);
  nav.userActivation.hasBeenActive=true;
  focus=false;
  assert.equal(playCombatHaptics(hit,owner),false);
  focus=true;
  assert.equal(playCombatHaptics(hit,owner),true);
  assert.equal(playCombatHaptics(hit,owner),false);
  audioOptions(overlay,{haptics:true});
  assert.deepEqual(pulses,[hapticPattern(hit),0]);
  assert.equal(playCombatHaptics(hit,owner),false);
  audioOptions(overlay,{reduced:true});
  assert.equal(playCombatHaptics(hit,overlay),false);
  audioOptions(overlay,{reduced:false});
  assert.equal(playCombatHaptics(hit,overlay),true);
  silenceAudio(overlay);
  assert.equal(pulses.at(-1),0);
  assert.equal(hapticPattern({...hit,kind:'burn'}),null);
  assert.equal(hapticPattern({...hit,damage:0}),null);
  assert.equal(hapticPattern({...hit,type:'shot'}),null);
  assert.ok(hapticPattern({...hit,kind:'wallslam'}).length>1);
});

test('material weight changes on real impulses and audio panning shares the voice budget',t=>{
  const params=[],panners=[];
  class Param{
    setValueAtTime(v){this.value=v;}
    exponentialRampToValueAtTime(){}
    linearRampToValueAtTime(){}
  }
  class AudioNode{
    constructor(){this.frequency=new Param();this.gain=new Param();this.pan=new Param();this.Q={};}
    connect(other){return other;}
    disconnect(){this.disconnected=true;}
    start(){}
    stop(){}
  }
  class AudioEngine{
    constructor(){this.destination={};this.state='running';this.currentTime=0;}
    resume(){return Promise.resolve();}
    createDynamicsCompressor(){
      const n=new AudioNode();
      for(const k of ['threshold','knee','ratio','attack','release'])n[k]=new Param();
      return n;
    }
    createGain(){return new AudioNode();}
    createOscillator(){const n=new AudioNode();params.push(n.frequency);return n;}
    createStereoPanner(){const n=new AudioNode();panners.push(n);return n;}
  }
  const owner={};t.after(()=>releaseAudio(owner));
  mock(t,'AudioContext',AudioEngine);
  assert.equal(contactWeight({...hit,impactStrength:undefined,damage:1,impulse:{x:160,y:0}}),.5);
  audioOptions(owner,{sound:true});unlockAudio();
  playCombatSound({...hit,x:20},owner,300);
  const active=audioDiagnostics();
  assert.equal(active.voices,1);
  assert.equal(active.sfxNodes,2);
  assert.ok(panners[0].pan.value<0);
  assert.ok(params[0].value<100);
  playCombatSound({...hit,x:280},owner,300);
  assert.equal(audioDiagnostics().voices,1);
  releaseAudio(owner);
  assert.equal(audioDiagnostics().voices,0);
  assert.equal(audioDiagnostics().graphNodes,1);
  assert.ok(panners[0].disconnected);
});
