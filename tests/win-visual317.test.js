import test from 'node:test';
import assert from 'node:assert/strict';
import {SIGNATURE_CLASSES as classes} from '../packages/content/signature-v3.js';
import {registerHooks} from 'node:module';
import {status317,court315,contacts315,drawReels315,pantryBanner318,focusRing318} from '../public/parts315.js';
import {drawSixParts,drawDiceFace} from '../public/new311-parts.js';
import {drawFour} from '../public/four-parts.js';
import {preloadVisuals} from '../public/visual-assets.js';
import {render314,cocoon318} from '../public/parts314.js';
import {fields317,traces317,rewards317,summonMarks317} from '../public/win-ink.js';
import {SOUND_RECIPES,sound317,winCues317} from '../public/game-audio.js';

const mount=new URL('../public/packages/',import.meta.url).href;
const hooks=registerHooks({resolve(specifier,ctx,next){
  if(specifier.startsWith('./packages/')&&new URL(specifier,ctx.parentURL).href.startsWith(mount))
    return next(new URL('../'+specifier.slice(2),import.meta.url).href,ctx);
  return next(specifier,ctx);
}});
const {choiceInfo}=await import('../public/signature-choice.js');
hooks.deregister();

const ball=(id,extra={})=>({id:'a',classId:'sig_'+id,level:19,abilityRevision:24,r:17,x:60,y:100,alive:true,...extra});
const frame=(tick,...balls)=>({id:'ink',tick,balls,width:244,height:244,mode:'duel',abilityRevision:24});
const quiet={effects:false,low:true,reduced:true};
function log(){
  const calls=[];
  const c=new Proxy({globalAlpha:1,measureText:s=>({width:s.length*9})},{
    get(obj,k){
      return obj[k]??((...args)=>{
        for(const n of args)if(typeof n==='number')assert.ok(Number.isFinite(n),k);
        calls.push([k,...args]);
      });
    }
  });
  return {c,all:key=>calls.filter(call=>call[0]===key),texts:()=>calls.filter(v=>v[0]==='fillText').map(v=>v[1])};
}
test('317 · mixed choices show the actual odds per branch',()=>{
  const odds=(lv,picks={})=>choiceInfo(classes.sig_slot,lv,'a',{augmentPicks:picks}).description;
  assert.equal(odds(3),'트리플 16% → 18%');
  assert.equal(odds(6,{3:'a'}),'트리플 18% → 20%');
  assert.equal(odds(12,{3:'a',6:'a'}),'트리플 20% → 22%');
  assert.equal(odds(12,{3:'c',6:'b'}),'트리플 16% → 18%');
  assert.equal(odds(18,{9:'a'}),'잭팟 4% → 5%');
  assert.equal(odds(18,{9:'b'}),'잭팟 2% → 3%');
});
test('317 · owner status and scope cues survive low FX and do not replay speech on join',()=>{
  const b=ball('daldong',{four:{pantry:{count:14,completed:91}}});
  const text=(tick,arrivalTick)=>{
    const rec=log();
    status317(rec.c,b,frame(tick,b),160,12,150,true,{...quiet,arrivalTick});
    return rec.texts();
  };
  assert.deepEqual(text(92,0),['당신이 15번째 재료입니다']);
  assert.deepEqual(text(92,92),['14/14']);
  assert.deepEqual(text(211,0),['14/14']);
  const aim=ball('shooter',{four:{scope:{ready:1,circles:[]}}});
  for(const blocked of [false,true]){
    const rec=log();
    const trace={tick:25,x:42,y:42,endX:87,endY:106,blocked,bullseye:!blocked};
    const p=fields317(aim,{four:{scope:{trace}}},20,25,[]);
    drawFour(rec.c,p,b,25,frame(25,p,b));
    assert.deepEqual(rec.texts(),[blocked?'차단':'정조준']);
    assert.ok(rec.all('lineTo').some(([,x,y])=>x===87&&y===106));
  }
});
test('317 · paid paths retain only unbroken samples and confirmed rewards',()=>{
  const victim=ball('shooter',{phiSpin:{from:20,until:38,first:true,dir:1}});
  const paths=new Map(),rec=log();
  for(const tick of [20,21,22,23]){
    victim.x++;
    traces317(rec.c,[victim],tick,paths);
  }
  assert.equal(paths.get(victim.id).length,4);
  traces317(rec.c,[{...victim,teleportedAt:24}],24,paths);
  assert.equal(paths.get(victim.id).length,1);
  traces317(rec.c,[victim],38,paths);
  assert.equal(paths.size,0);
  for(const reward317 of ['bolt','bloom','ambush','chain','return','crack','heat','fist']){
    const rec=log(),e={type:'hit',reward317,x:1,y:4,tick:22};
    rewards317(rec.c,[e],new Map(),23,quiet);assert.equal(rec.all('translate').length,0);
    rewards317(rec.c,[{...e,damage:8}],new Map(),23,quiet);
    assert.equal(rec.all('translate').length,1);
  }
});
test('317 · marks select the same owner, target and paid wall pattern',()=>{
  const owner=ball('paint'),target=ball('dice',{id:'b',x:188});
  const byId=new Map([[owner.id,owner],[target.id,target]]);
  owner.link317=[{targetId:'b',until:48}];
  const rec=log();
  summonMarks317(rec.c,byId,48);
  assert.equal(rec.all('strokeRect').length,0);
  summonMarks317(rec.c,byId,47);
  assert.equal(rec.all('strokeRect').length,1);
  const pop={type:'skill',kind:'paint-pop',perfect:true,pattern:1,rootAttackId:'print',
    sourceId:'a',targetId:'b',at:85,x:212,y:110,nx:1,ny:0};
  const hit={...pop,type:'hit',reward317:'print',kind:'paint-print',damage:42};
  const show=e=>{
    const rec=log();
    render314(rec.c,frame(24,owner,target),[owner,target],[pop,e],100,quiet);
    return rec.all('arc').length;
  };
  assert.equal(show(hit),2);
  assert.equal(show({...hit,rootAttackId:'other'}),0);
  assert.equal(show({...hit,targetId:'c'}),0);
  assert.equal(show({...hit,damage:0}),0);
});
test('317 · every announced die has an independent border even with effects off',()=>{
  for(let face=1;face<=6;face++){
    const rec=log(),s={rollAt:1,releaseAt:17,face,origin:{x:33,y:78},
      arms:[{face,x:69,y:78,angle:0,range:60,r:13,spread:.21}]};
    const b=ball('dice',{six:s}),f=frame(10,b);
    drawSixParts(rec.c,b,null,10,quiet,f);
    if(face===3||face===6)assert.deepEqual(rec.all('arc')[0].slice(1,4),face===3?[0,0,60]:[69,78,13]);
    else if(face===4)assert.deepEqual(rec.all('rect')[0].slice(1),[56,65,26,26]);
    else assert.equal(rec.all('rect').length,face===2?2:1);
    if(face===6){
      b.six.double=true;drawDiceFace(rec.c,b,10,f,quiet);
      assert.equal(rec.all('roundRect').length,2);
    }
  }
});
test('317 · skill sounds distinguish phases, stop on skips and obey crossed timestamps',()=>{
  const slot=ball('slot',{four:{start:90}});
  assert.deepEqual([90,123,144,174].flatMap(t=>winCues317(frame(t,slot),t-5,t).map(e=>sound317(e))),['reels','brake1','brake2','brake3']);
  assert.deepEqual(winCues317(frame(180,slot),72,180),[]);
  assert.deepEqual(winCues317(frame(124,slot),123,124),[]);
  for(const [kind,grade,expected] of [['slot-paid','jackpot','fever'],['slot-paid','triple','triple'],
    ['dice311-roll',null,'tumble'],['dice311-release',null,'settle'],['golden-shot',null,'volley'],
    ['golden-goal',null,'stadium'],['pantry-smash',null,'sear'],['pendulum-smash',null,'toll']]){
    const e={type:'skill',kind,grade};
    assert.equal(sound317({...e,abilityRevision:24}),expected);
    assert.equal(sound317({...e,abilityRevision:23}),undefined);
    assert.ok(SOUND_RECIPES[expected].length);
  }
});
test('317 · Golden windup is visible between packets and one-touch never paints a boot',async t=>{
  const previous=globalThis.Image;
  t.after(()=>{if(previous)globalThis.Image=previous;else delete globalThis.Image;});
  globalThis.Image=class{
    naturalWidth=256;naturalHeight=256;
    set src(v){this.url=v;queueMicrotask(()=>this.onload?.());}
    get src(){return this.url;}
  };
  const g=ball('golden',{four:{goal:{wall:'top',x:100,y:0,width:68}}}),v=ball('pure_basic',{id:'b',x:93});
  const slot=ball('slot',{four:{start:1,reels:['star','star','star'],grade:'jackpot',prize:'star'}});
  await preloadVisuals([g,v,slot]);
  const events=[{type:'skill',kind:'golden-windup',sourceId:g.id,targetId:v.id,tick:12,until:20},
    {type:'skill',kind:'golden-cancel',sourceId:g.id,tick:16}];
  const at=t=>fields317(g,g,10,t,events);
  assert.equal(at(11),g);assert.equal(at(16).four.windup,null);
  const show=b=>{
    const rec=log();
    court315(rec.c,frame(14,b,v),[b,v],14,quiet,new Map());
    contacts315(rec.c,frame(14,b,v),[b,v],14,[],quiet);
    return rec.all('drawImage').map(([,img])=>img.src);
  };
  assert.ok(show(at(14)).some(src=>src.includes('golden_boot')));
  const contact={...g,four:{...g.four,shot:{oneTouch:true,targetId:v.id,at:12,until:120,startX:v.x,startY:v.y}}};
  assert.ok(!show(contact).some(src=>src.includes('golden_boot')));
  const showReels=t=>{
    const rec=log();
    drawReels315(rec.c,frame(t,slot),[slot],t,new Map(),quiet);
    return rec.texts();
  };
  assert.deepEqual(showReels(84),[]);
  assert.deepEqual(showReels(85),['GOLDEN FEVER']);
});

test('318 · visible reel motion before payout, stable stations, three stops and reduced motion',async t=>{
  const previous=globalThis.Image;
  t.after(()=>{if(previous)globalThis.Image=previous;else delete globalThis.Image;});
  globalThis.Image=class{
    naturalWidth=512;naturalHeight=512;
    set src(v){this.url=v;queueMicrotask(()=>this.onload?.());}
    get src(){return this.url;}
  };
  const b=ball('slot',{abilityRevision:25,x:31,y:34,four:{
    start:1,reels:['fire','fire','fire'],grade:'triple',prize:'fire'
  }});
  await preloadVisuals([b]);
  const stations=new Map();
  const draw=(age,reduced=false,players=[b])=>{
    const r=log();
    const f={...frame(age+1,...players),mode:players.length===4?'duo':'duel',abilityRevision:25};
    const spots=drawReels315(r.c,f,players,age+1,new Map(),{effects:false,low:true,reduced},stations);
    return {text:r.texts(),spots,glyphs:r.all('drawImage').map(a=>a[1].src),positions:r.all('translate')};
  };
  const start=draw(8);
  assert.notDeepEqual(start.positions,draw(13).positions);
  assert.notDeepEqual(draw(10,true).glyphs,draw(20,true).glyphs);
  assert.ok(start.spots[0].x>100||start.spots[0].y>100);
  b.x=213;b.y=209;
  assert.deepEqual(draw(54).spots,start.spots);
  assert.deepEqual(draw(53).text,['회전 중']);
  assert.deepEqual(draw(54).text,['리치!']);
  assert.deepEqual(draw(83).text,['리치!']);
  assert.deepEqual(draw(84).text,['TRIPLE!']);
  assert.deepEqual(draw(126).spots,[]);
  const four=[0,1,2,3].map(i=>({...b,id:String(i)}));
  const spots=draw(20,false,four).spots;
  assert.equal(new Set(spots.map(s=>s.x+','+s.y)).size,4);
});
test('318 · pantry shows one centered warning, shell owns its core and rings reflect active picks',()=>{
  const cook=ball('daldong',{four:{pantry:{completed:62}}});
  const rec=log(),players=[cook,{...cook,id:'cook2'}];
  for(const t of [61,62,151])pantryBanner318(rec.c,players,t,180,210,340,quiet);
  pantryBanner318(rec.c,players,65,180,210,340,{...quiet,arrivalTick:62});
  assert.deepEqual(rec.texts(),['15번째 재료는 당신입니다']);
  assert.deepEqual(rec.all('translate')[0],['translate',180,210]);
  const wing=ball('eclosion',{abilityRevision:25,four:{phase:'shell',shell:50,end:111}});
  assert.equal(cocoon318(rec.c,wing,76,{abilityRevision:24}),false);
  assert.equal(cocoon318(rec.c,wing,76,{abilityRevision:25}),true);
  assert.equal(rec.all('ellipse').length,1);
  wing.four.phase='adult';
  assert.equal(cocoon318(rec.c,wing,111,{abilityRevision:25}),false);
  for(const [picks,n] of [[{3:'a',20:'a'},0],[{3:'a',6:'a',20:'a'},2],[{3:'a',6:'a',9:'a',12:'a'},5]]){
    const r=log();
    focusRing318(r.c,{r:17,signature:{augmentPicks:picks}});
    assert.equal(r.all('arc').length,n);
  }
});
