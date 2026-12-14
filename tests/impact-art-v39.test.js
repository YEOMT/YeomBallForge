import {test} from 'node:test';
import assert from 'node:assert/strict';
import {preloadVisuals,resolveBallVisual,partImage,assetLoadStats} from '../public/visual-assets.js';
import {drawCharge,drawContactSkill,drawContactState,elasticPose} from '../public/contact-art.js';
import {drawGate,impactMotif} from '../public/impact-motifs.js';
import {feedbackFor,FEEDBACK_LIMITS} from '../public/combat-feedback.js';
import {drawLink} from '../public/signature-ink.js';
import {signatureSignal,signatureStyle} from '../public/signature-feedback.js';
import {soundCategory} from '../public/game-audio.js';
import {SIGNATURE_AUGMENTS,SIGNATURE_DOMAINS} from '../packages/content/signature-v3.js';

function paint(){
  const records=[];
  const context=new Proxy({globalAlpha:1},{get:(t,k)=>t[k]??((...args)=>records.push([k,...args]))});
  return {context,calls:name=>records.filter(([cmd])=>cmd===name).map(([, ...args])=>args)};
}
function mock(t){
  const prior=globalThis.Image;
  t.after(()=>{if(prior)globalThis.Image=prior;else delete globalThis.Image;});
  globalThis.Image=class {
    naturalWidth=256;naturalHeight=256;
    set src(url){this.url=url;queueMicrotask(()=>this.onload());}
  };
}
const ball=(classId,signature={})=>({classId,id:classId,signature,alive:true,abilityRevision:9,
  level:19,r:17,x:90,y:100,vx:180,vy:0});
const note={type:'skill',tick:25,x:107,y:100,nx:1,ny:0};
const hit={...note,type:'hit',damage:7,abilityRevision:9,kind:'brawler-fist',comboIndex:3,
  sourceClassId:'sig_brawler',abilityId:'v3:sig_brawler:base:a'};

test('v3.9 · short, giant and elastic gloves stay independent. No paid punch means no jab',async t=>{
  mock(t);
  const [jab,giant,stretch]=['sig_brawler','sig_one_punch','gomu_pirate'].map(k=>ball(k));
  await preloadVisuals([jab,giant,stretch]);
  const icons=[jab,giant,stretch].map(b=>partImage(b,'fist'));
  assert.equal(new Set(icons).size,3);
  assert.match(icons[1].url,/one_punch_part_fist/);
  assert.equal(resolveBallVisual({classId:'one_punch',level:19}).stage,'legacy');
  const {calls,context}=paint();
  drawContactSkill(context,{...hit,damage:0},jab,0,25,{});
  drawContactSkill(context,hit,jab,100,31,{});
  assert.equal(calls('drawImage').length,0);
  drawContactSkill(context,hit,jab,0,25,{});
  drawContactSkill(context,{...note,kind:'punch-contact'},giant,0,25,{});
  drawContactSkill(context,{...hit,kind:'punch-contact'},giant,0,25,{});
  const images=calls('drawImage');
  assert.deepEqual(images.map(row=>row[0]),icons.slice(0,2));
  assert.ok(images[1][3]>images[0][3]*3);
  assert.equal(soundCategory({...note,kind:'punch-contact',sourceClassId:'sig_one_punch'}),undefined);
  assert.equal(soundCategory({kind:'punch-contact',contact:{paid:1,strength:.75}}),'haymaker');
  assert.equal(assetLoadStats().failed,0);
});

test('v3.9 · grip changes at fixed wrist, release or cancellation removes both poses immediately',async t=>{
  mock(t);
  const b=ball('sig_warlord',{grabUntil:36}),target=ball('crimson');
  target.x+=34;
  await preloadVisuals([b]);
  const start={...note,kind:'grab-start',duration:11,sourceId:b.id};
  const {calls,context}=paint();
  drawContactState(context,b,target,25,{},[start]);
  drawContactState(context,b,target,28,{},[start]);
  drawContactState(context,b,target,36,{},[start]);
  for(const kind of ['grab-cancel','grab-release']){
    drawContactState(context,b,target,31,{},[start,{...start,kind,tick:30}]);
  }
  const frames=calls('drawImage');
  assert.equal(frames.length,2);
  assert.match(frames[0][0].url,/grip_open/);
  assert.match(frames[1][0].url,/grip_closed/);
  assert.deepEqual(frames[0].slice(1),frames[1].slice(1));
});

test('v3.9 · creator retains the bomb body, owner inherits the rim. Expiry ends it with no afterglow',async t=>{
  mock(t);
  const b=ball('sig_bomb'),owner=ball('crimson');
  const o=Object.freeze({kind:'sig-bomb',ownerId:owner.id,creatorId:b.id,r:7,x:12,y:58,born:4,expires:35});
  const {calls,context}=paint();
  await preloadVisuals([b]);
  for(const tick of [3,23,35])drawCharge(context,o,b,owner,tick,{low:true});
  drawCharge(context,o,owner,b,24,{});
  assert.equal(calls('drawImage').length,1);
  assert.match(calls('drawImage')[0][0].url,/bomb_part_charge/);
  assert.ok(calls('setLineDash').some(([arr])=>arr.length));
  assert.deepEqual(calls('translate')[0],[12,58]);
});

test('v3.9 · two gates are disjoint. Only an actual ward crack gets a ripple',async t=>{
  mock(t);
  const b=ball('portal');
  await preloadVisuals([b]);
  const {calls,context}=paint();
  drawGate(context,{...note,kind:'portal',fromX:20,fromY:40},b,27,{});
  assert.deepEqual(calls('translate'),[[20,40],[107,100]]);
  assert.equal(calls('lineTo').length,0);
  const e={...note,type:'signature-cue',phase:'resolve',objectId:'ward',kind:'gap-crack',abilityId:'v3:muhahan:base:a'};
  drawLink(context,{...e,signal:signatureSignal(e,9)},60,{});
  assert.equal(calls('ellipse').length,2);
  impactMotif(context,{...e,type:'hit',damage:0},ball('muhahan'),0,{});
  assert.equal(calls('ellipse').length,2);
});

test('v3.9 · elastic pose is visual only. Jab rhythm never exceeds the existing feedback caps',()=>{
  const b=Object.freeze(ball('sig_balloon'));
  const pose={power:1,sx:1,sy:1,x:0,y:0},impact={elastic:true,at:0,duration:210};
  assert.ok(elasticPose(pose,b,impact,0,{}).sx<1);
  assert.ok(elasticPose(pose,b,impact,140,{}).sx>1);
  assert.equal(elasticPose(pose,b,impact,0,{reduced:true}),pose);
  assert.equal(b.r,17);
  const mid={...hit,signal:signatureSignal(hit,9)};
  const last={...hit,impulse:155,final:true,strike:4};
  last.signal=signatureSignal(last,9);
  assert.equal(feedbackFor(mid).stopMs,0);
  assert.equal(feedbackFor(mid).shake,0);
  assert.ok(feedbackFor(last).stopMs>0);
  assert.deepEqual(FEEDBACK_LIMITS,{maxStopMs:90,stopPerSecondMs:120,normalEffects:96,lowEffects:24,sfxVoices:4,sfxNodes:8});
  const newDomains=SIGNATURE_DOMAINS.filter(c=>['sig_pure_basic','sig_golden_spin','sig_vampire'].includes(c.classId));
  for(const card of [...SIGNATURE_AUGMENTS.filter(c=>c.classId.startsWith('sig_')),...newDomains]){
    assert.equal(signatureStyle(card.id).contactLabel,card.name,card.id);
  }
});
