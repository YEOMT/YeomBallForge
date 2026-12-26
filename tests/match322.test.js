import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {recordBattle} from '../apps/server/battle-awards.js';
import {signaturePreset} from '../packages/content/signature-build.js';
const mount=new URL('../public/packages/',import.meta.url).href;
const hooks=registerHooks({resolve(specifier,ctx,next){
  if(specifier.startsWith('./packages/')&&new URL(specifier,ctx.parentURL).href.startsWith(mount))
    return next(new URL('../'+specifier.slice(2),import.meta.url).href,ctx);
  return next(specifier,ctx);
}});
const {damageBars}=await import('../public/battle-awards.js');
const {challengeHint,duoPreview}=await import('../public/matchup322.js');
const {consentPanel}=await import('../public/duo316.js');
const {RankingView}=await import('../public/ranking-view.js');
hooks.deregister();
const first={id:'a',name:'<가>',classId:'sig_daldong',element:'fire',teamId:'A',damage:180};
const second={id:'b',name:'나래',classId:'sig_pure_basic',element:'neutral',teamId:'A',damage:22};
const third={id:'c',name:'다온',classId:'sig_eclosion',element:'nature',teamId:'B',damage:30};
const fourth={id:'d',name:'라온',classId:'sig_angler',element:'water',teamId:'B',damage:45};
const seats=[first,second,third,fourth];
const chart=(balls,sig=true)=>recordBattle({students:new Map()},{done:true,sig,duo:balls.length===4,outcome:{winnerId:'a'},balls});

test('322 · selected battle slot is the only challenge source, never the growth or last-used portrait',()=>{
  const slots=[signaturePreset('sig_pure_basic',19),signaturePreset('sig_daldong',19)];
  const me={id:'me',inventory:{slots,battleSlotId:1,growSlotId:0}},rank={standings:[{id:third.id,name:third.name,entryBall:third,lastBall:fourth}]};
  const view=Object.create(RankingView.prototype);
  view.s={me,room:{phase:'ACTIVE',players:[me,third],settings:{}}};
  assert.match(view.boardMarkup(rank,me),/내 데미지 \+6%/);
  me.inventory.battleSlotId=0;
  assert.match(view.boardMarkup(rank,me),/상성 없음/);
  me.inventory.battleSlotId=null;
  assert.match(view.boardMarkup(rank,me),/출전 공 확정 후 표시/);
  me.inventory.battleSlotId=1;
  delete rank.standings[0].entryBall;
  assert.match(view.boardMarkup(rank,me),/출전 공 확정 후 표시/);
  assert.match(challengeHint(third,first),/상대 데미지 \+6%/);
  assert.match(challengeHint(first,{classId:'basic'}),/출전 공 확정 후 표시/);
  assert.match(challengeHint(first,{classId:'sig_bomb'}),/출전 공 확정 후 표시/);
});

test('322 · consent and confirmed final show each opponent and handle the right-hand team',()=>{
  const s={me:{id:first.id},room:{duo:{invite:{kind:'league',seats}}}};
  const html=consentPanel(s);
  assert.equal((html.match(/<li>/g)??[]).length,2);
  assert.match(html,/다온.*내 데미지 \+6%.*라온.*상대 데미지 \+6%/);
  assert.match(duoPreview([seats.slice(0,2),seats.slice(2)],fourth.id),/&lt;가&gt;.*내 데미지 \+6%.*나래.*상성 없음/);
  assert.equal(duoPreview([seats.slice(0,2),seats.slice(2)],'teacher'),'');
  assert.equal(consentPanel({...s,teacher:true}),'');
});

test('322 · results use final chart damage and frozen elements; no reconstruction for previous records',()=>{
  const saved=chart([first,third]);
  assert.deepEqual(saved.map(p=>p.damage),[180,30]);
  assert.match(damageBars(saved,'a'),/불 vs 자연.*내 데미지 \+6%/);
  assert.match(damageBars(saved,'c'),/자연 vs 불.*상대 데미지 \+6%/);
  assert.match(damageBars(saved),/&lt;가&gt; 데미지 \+6%/);
  const guest=chart([first,third],false);
  assert.doesNotMatch(damageBars(guest.map(p=>({...p,classId:'sig_daldong'}))),/elm322|상성|\+6%/);
  const duo=chart(seats);
  assert.match(damageBars(duo,'a'),/<details.*상대별 상성.*다온.*내 데미지 \+6%.*라온.*상대 데미지 \+6%/);
  assert.equal(damageBars(duo,'teacher').match(/<li>/g).length,4);
  assert.doesNotMatch(damageBars(duo,'teacher'),/<가>|내 데미지/);
});
