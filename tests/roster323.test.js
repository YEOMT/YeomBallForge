import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {SIGNATURE_META,SIGNATURE_CLASSES as classes,signaturePick} from '../packages/content/signature-v3.js';
import {SIGNATURE_CATALOG_ORDER,signatureBonus,signatureElement} from '../packages/content/signature-elements.js';
import {signaturePreset,initialSignature,signatureRef,signatureOwnerView,signatureAction} from '../packages/content/signature-build.js';
import {signatureQuote,HIDDEN_OFFER_SIZE} from '../packages/content/signature-economy.js';
import {signatureProfile} from '../packages/content/signature-stats.js';
import {focusText} from '../packages/content/specialization318.js';
import {contractFor} from '../packages/content/signature-contracts.js';
import {createPracticeLesson,practiceForge,tickPracticeLesson,practiceForgeView,acknowledgePracticeForge} from '../packages/content/practice-loop.js';

const hook=registerHooks({resolve(spec,ctx,next){
  if(spec.startsWith('./packages/'))return next(new URL('../'+spec.slice(2),import.meta.url).href,ctx);
  return next(spec,ctx);
}});
const {choiceInfo}=await import('../public/signature-choice.js');
const {signatureForge,signatureDraft,signatureCommand}=await import('../public/signature-forge.js');
const {guideMarkup,bindGuide}=await import('../public/signature-guide.js');
hook.deregister();
const data=name=>readFileSync(new URL('../spec/data/'+name+'-v323.csv',import.meta.url),'utf8')
  .trim().split(/\r?\n/).slice(1).map(r=>r.split(','));
const ids=['sig_stormcloud','sig_blackfang','sig_tagbomb','sig_baseball'];

test('323 · one active roster, four rarity and two element changes, all ordered matchup cells',()=>{
  const changes=[],affinities=[],groups={},order=Object.keys(classes);
  assert.deepEqual(order.slice(-4),ids);
  assert.deepEqual(SIGNATURE_CATALOG_ORDER,data('catalog').map(r=>r[1]));
  assert.equal(HIDDEN_OFFER_SIZE,4);
  for(const [,id,name,prior,before,grade,element] of data('catalog')){
    const profile=signatureProfile(id,1);
    assert.equal(classes[id].n[0],name);assert.equal(classes[id].hidden,grade==='hidden');
    assert.equal(profile.hidden,classes[id].hidden);assert.equal(profile.element,element);
    if(prior!=='-'&&prior!==grade)changes.push(id);
    if(before!=='-'&&before!==element)affinities.push(id);
    const pair=groups[element]??=[0,0];pair[Number(classes[id].hidden)]++;
  }
  assert.deepEqual(changes,['sig_one_punch','sig_angler','gravity','sig_siege']);
  assert.deepEqual(affinities,['sig_taichi','sig_shooter']);
  assert.equal(Object.keys(groups).length,11);
  for(const [key,pair] of Object.entries(groups))assert.deepEqual(pair,key==='neutral'?[8,6]:[3,1]);
  const cells=order.flatMap(x=>order.map(y=>signatureBonus(signatureElement(x),signatureElement(y))));
  assert.equal(cells.filter(x=>x===1.06).length,160);assert.equal(cells.filter(x=>x===1).length,2756);
});

test('323 · 92 cards, 12 focus paths, personal alias search and anonymous portraits',()=>{
  const seen=new Set();
  for(const [id,name,lv,pick,lane,kind,card,ui] of data('abilities')){
    const row=signaturePick(id,kind==='domain'?'domain':lv,pick),details=choiceInfo(classes[id],Number(lv),pick);
    assert.equal(row.name,card);assert.equal(row.summary,ui);assert.equal(details.name,card);
    assert.equal(details.description,ui);assert.equal(classes[id].n[0],name);
    assert.ok(contractFor(row.id)?.counterplay);seen.add(row.id);
  }
  assert.equal(seen.size,92);
  const focus=data('focus');assert.equal(focus.length,12);
  for(const [id,,lv,pick,lane,,,ui] of focus){
    assert.equal(lv,'focus');assert.equal(classes[id].u['abc'.indexOf(pick)][0],lane);
    assert.ok(focusText(id,pick).endsWith(ui));
  }
  const html=guideMarkup([]);
  for(const id of ids)for(const key of [id,classes[id].n[0],'/classes/'+classes[id].visualId+'/'])assert.ok(!html.includes(key));
  for(const known of [[],['sig_tagbomb']]){
    const list={},shelf={querySelector:()=>list};
    bindGuide({querySelector:()=>shelf},known);
    shelf.oninput({target:{matches:()=>true,value:'자폭볼'}});
    assert.equal(list.innerHTML.includes('술래볼'),known.length===1);
    assert.doesNotMatch(list.innerHTML,/sig_bomb|sg-mystery|발견 [0-9]/);
  }
});

const old={buildVersion:'3.22.0',contentVersion:'3.22.0',combatVersion:'3.22.0',
  economyVersion:'signature-economy-v3.18.0',abilityRevision:27};
function saved(kind,origin='sig_angler',size=3,cap=false){
  const lesson=createPracticeLesson([['단어',['뜻','보기'],0]],'old',{rulesetId:SIGNATURE_META.rulesetId});
  const at=lesson.deadline;
  tickPracticeLesson(lesson,at);
  const slot=()=>lesson.inventory.slots[0];
  const b=slot(),rare=kind==='hidden-offer';
  const base=cap||kind==='bulk'?signaturePreset('seed',19,'a','b',2):rare?signaturePreset('sig_iai',3):initialSignature();
  Object.assign(b,base,{tickets:40});
  signatureAction(b,{...signatureRef(b),type:'enhance',commandId:'paid',protect:false,quote:signatureQuote(b)},at,
    {draw:()=>0,candidateDraw:()=>0,hiddenDraw:()=>rare?0:.5});
  Object.assign(b,old);
  const r=b.lastForge;
  r.version=r.quote.version=r.quote.economyVersion=old.economyVersion;
  if(rare){
    b.classId=b.profileId=r.before.classId=r.after.classId=origin;
    b.hiddenOffer.candidates=['gravity','sig_one_punch','sig_slot'].slice(0,size);
    if(size===1){b.hiddenOffer.classId='gravity';delete b.hiddenOffer.candidates;}
  }else if(kind==='class'){
    b.classOffer.candidates=['sig_pure_basic','sig_angler','sig_siege','crimson','seed','bolt'].slice(0,size);
    r.immutableCandidates.classes=[...b.classOffer.candidates];
  }
  lesson.inventory.tickets=b.tickets;delete b.tickets;
  return {lesson,slot,at:at+500,paid:structuredClone(r),wallet:lesson.inventory.tickets};
}
function migrate(fixture){
  const {lesson,slot,at,paid}=fixture;
  tickPracticeLesson(lesson,at);
  const first=structuredClone(slot());
  tickPracticeLesson(lesson,at+1);
  assert.deepEqual(slot(),first);
  assert.deepEqual(slot().lastForge,paid);
  assert.equal(slot().abilityRevision,28);
  if(slot().hiddenOffer){
    const view=signatureOwnerView(slot());
    assert.equal(view.hiddenOffer,null);assert.ok(!view.localOffer);
  }
  acknowledgePracticeForge(lesson,0,paid.resultId,at+2);
}
for(const [kind,origin,size,pick] of [
  ['class',null,5,'sig_siege'],['class',null,6,'sig_angler'],
  ['hidden-offer','sig_angler',3,'sig_one_punch'],['hidden-offer','sig_siege',1,'gravity'],
  ['hidden-offer','sig_rail',3,'gravity'],['bulk',null,0,'b']
])test('323 · purchased '+kind+' ('+size+') → '+pick+' from '+origin,()=>{
  const fixture=saved(kind,origin,size),{lesson,slot,at,wallet}=fixture;
  const offer=structuredClone(slot().classOffer??slot().hiddenOffer);
  migrate(fixture);
  const me=practiceForgeView(lesson),draft=signatureDraft(me,'sigPreview',pick);
  const html=signatureForge({room:{phase:'FORGE'},me,draft});
  const command=signatureCommand(me,draft);
  if(offer){
    assert.deepEqual([...html.matchAll(/data-action="sigPreview" data-value="([^"]+)"/g)].map(m=>m[1]),
      offer.candidates??[offer.classId]);
    assert.equal((me.classOffer??me.hiddenOffer).expiresAt,offer.expiresAt);
    assert.equal((me.classOffer??me.hiddenOffer).offerId,offer.offerId);
  }
  assert.ok(command);
  assert.throws(()=>signatureAction(structuredClone(me),{type:command[0],...command[1]},at+3));
  practiceForge(lesson,0,...command,at+3);
  assert.equal(slot().localOffer,undefined);assert.equal(lesson.inventory.tickets,wallet);
  if(kind==='bulk'){
    assert.equal(slot().finalBulkPick,pick);assert.equal(slot().lastForge.version,old.economyVersion);
  }else{
    assert.equal(slot().classId,pick);assert.equal(slot().hidden,classes[pick].hidden);
    assert.equal(slot().level,1);assert.equal(slot().element,signatureElement(pick));
  }
});
test('323 · locked, unknown and foreign practice slots stay byte-for-byte unchanged',()=>{
  for(const flag of [{locked:true},{storageLocked:true},{abilityRevision:26},{economyVersion:'other'}]){
    const {lesson,slot}=saved('hidden-offer');
    Object.assign(slot(),flag);
    const before=structuredClone(slot());
    tickPracticeLesson(lesson,before.hiddenOffer.expiresAt+1);assert.deepEqual(slot(),before);
  }
});
test('323 · a legacy reroll clears its private allowance, and an expired offer keeps the promoted class',()=>{
  const f=saved('class',null,5);migrate(f);
  const oldIds=f.slot().classOffer.candidates;
  practiceForge(f.lesson,0,'rerollClass',{},f.at+3);
  const {classOffer,localOffer}=f.slot();
  assert.equal(localOffer,undefined);assert.equal(classOffer.rerollsRemaining,0);assert.equal(classOffer.candidates.length,6);
  assert.ok(classOffer.candidates.slice(1).every(id=>!classes[id].hidden&&!oldIds.includes(id)));
  const g=saved('hidden-offer');migrate(g);
  const expiry=g.slot().hiddenOffer.expiresAt;
  tickPracticeLesson(g.lesson,expiry);
  assert.equal(g.slot().classId,'sig_angler');assert.ok(g.slot().hidden);assert.equal(g.slot().localOffer,undefined);
  assert.equal(g.slot().lastForge.resolvedOffer.decision,'expired');assert.equal(g.lesson.inventory.tickets,g.wallet);
});

for(const decision of ['decline','expire'])test('323 · a paid Lv.23 hidden offer can '+decision+' before the bulk choice',()=>{
  const f=saved('hidden-offer','seed',3,true);migrate(f);
  const {lesson,slot,at,wallet}=f;
  const {offerId,expiresAt}=slot().hiddenOffer;
  if(decision==='decline')practiceForge(lesson,0,'hidden',{offerId,accept:false},at+3);
  else tickPracticeLesson(lesson,expiresAt);
  assert.equal(slot().pendingChoice,'bulk');
  practiceForge(lesson,0,'chooseBulk',{pick:'a'},expiresAt+1);
  assert.equal(slot().finalBulkPick,'a');assert.equal(slot().localOffer,undefined);
  assert.equal(slot().lastForge.version,old.economyVersion);assert.equal(lesson.inventory.tickets,wallet);
});
