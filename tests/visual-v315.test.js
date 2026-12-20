import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {PNG} from 'pngjs';
import {five315} from '../public/visual-map-v315-R2.js';
import {resolveBallVisual,preloadVisuals} from '../public/visual-assets.js';
import {court315,contacts315,drawReels315,status315} from '../public/parts315.js';
import {render314} from '../public/parts314.js';
import {drawFour} from '../public/four-parts.js';
import {startFinish,drawFinishTitle} from '../public/final-impact.js';

const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
test('315 · R2 allowlist and 115 original checksums, dimensions and identity-preserving variants',()=>{
  const lines=readFileSync(new URL('../spec/data/art-v315.csv',import.meta.url),'utf8').trim().split(/\r?\n/).slice(1);
  assert.equal(sha(lines.join('\n')),'e89247fe550abf7531f5b671bfcbcd4e70992670af2a68418157eee78075a2c0');
  const inventory=new Map(lines.map(line=>line.split(',')).map(([file,size,hash])=>[file,{size:+size,hash}]));
  assert.equal(inventory.size,115);
  for(const m of five315){
    assert.equal(Object.keys(m.images).length,9);
    assert.equal(Object.keys(m.effects).length,4);
    for(const level of [1,15,19]){
      const v=resolveBallVisual({classId:m.classId,level,abilityRevision:21});
      assert.ok(v.bodyDiameter>.71&&v.bodyDiameter<.73);
      assert.deepEqual(v.pivot,[.5,.5]);
      for(const path of [...v.coreSources,...v.iconSources,...v.cardSources])assert.ok(path.includes('/'+m.visualId+'/'));
    }
    for(const file of [...Object.values(m.images),...Object.values(m.parts),...Object.values(m.effects)]){
      const {size,hash}=inventory.get(file);
      const bytes=readFileSync(new URL('../public/assets/ball-v32/'+file,import.meta.url));
      assert.equal(sha(bytes),hash,file);
      const png=PNG.sync.read(bytes);
      assert.deepEqual([png.width,png.height],[size,size]);
      assert.equal(png.data[3],0);
      assert.ok(png.data.some((x,i)=>i%4===3&&x>192));
      inventory.delete(file);
    }
  }
  assert.equal(inventory.size,0);
});

function recorder(){
  const draws=[],texts=[],origins=[];
  const c=new Proxy({
    globalAlpha:1,translate(...p){origins.push(p)},drawImage(img,...args){
      assert.ok(args.every(Number.isFinite),img.src);
      draws.push([img.src.split('/').at(-1).slice(0,-4),args]);
    },fillText(text){texts.push(text);},measureText(text){return {width:text.length*11};}
  },{get:(obj,key)=>obj[key]??(()=>{})});
  return {draws,texts,c,origins};
}
const ball=(id,i=0)=>({id:String(i),classId:'sig_'+id,level:19,abilityRevision:21,r:17,x:i?182:60,y:120,vx:1,vy:0,hp:50,maxHp:100,name:'test',alive:true});
const frame=(balls,tick)=>({id:'unit',tick,balls,width:244,height:244,mode:'duel',abilityRevision:21,rulesetId:'signature-v3',events:[],objects:[]});
const quiet={effects:false,low:true,reduced:true};
test('315 · no previous frame needed for masked sequential stops, scores, charge or directional attacks',async t=>{
  const loads=new Set();
  const previous=globalThis.Image;
  t.after(()=>{if(previous)globalThis.Image=previous;else delete globalThis.Image});
  globalThis.Image=class {
    naturalWidth=256;naturalHeight=256;
    set src(v){this.url=v;loads.add(v);queueMicrotask(()=>this.onload?.())}
    get src(){return this.url}
  };
  const p=ball('potential'),m=ball('meteor',1),s=ball('slot'),d=ball('daesong'),g=ball('golden');
  await preloadVisuals([p,m,s,d,g]);
  assert.equal(loads.size,75); // 50 parts + 20 effects + 5 cores
  const used=new Set();
  function observe(draws){for(const [key]of draws)used.add(key)}
  const partners=[s,m];
  const spin={start:90,reels:['gem','gem','star'],prize:'gem',grade:'triple'};
  const results=[];
  for(const age of [19,20,33,54,84,126]){
    const tick=age+90,f=frame(partners,tick);
    s.four=spin;
    const {draws,c,origins}=recorder();
    drawReels315(c,f,partners,tick,new Map(),quiet);
    assert.equal(draws.filter(([key])=>key==='slot_reel_stop').length,[33,54,84].filter(x=>age>=x&&age<x+8||age>=84&&age<126).length);
    assert.equal(draws.filter(([key])=>key==='slot_reel_back').length,age>=126?0:3);
    results.push(origins);observe(draws);
  }
  assert.notDeepEqual(results[0],results[1]);
  function show(a,b,events=[],options={}){
    const f=frame([a,b],180),{c,texts,draws}=recorder();
    court315(c,f,f.balls,180,options);
    contacts315(c,f,f.balls,180,events,options);
    status315(c,a,f,0,0,160,true,options);
    observe(draws);
    return {texts,keys:draws.map(row=>row[0])};
  }
  p.four={charge:85,distance:.45,repelUntil:184};
  m.four={phase:'burst',tail:3.5,half:.48,angle:.4,front:true,split:true};
  const pair=show(p,m,[{tick:179,type:'wall',sourceId:m.id,wallX:0,wallY:12,nx:-1,ny:0}]);
  assert.equal(pair.keys.filter(k=>k==='meteor_tail').length,2);
  assert.deepEqual(pair.texts,['거리 45%','전하 85']);
  p.four.flashUntil=188;
  m.four.ult='b';
  show(p,m,['meteor-front','meteor-tail'].map(kind=>({tick:179,type:'hit',kind,sourceId:m.id,x:15,y:22,nx:1,ny:0,damage:12})));
  m.four.phase='ignite';show(p,m);
  m.four.phase='cool';assert.ok(!show(p,m).keys.some(k=>k.startsWith('meteor_')));
  for(const prize of ['star','cherry','miss']){
    s.four={...spin,shield:18,fireUntil:195,lightningUntil:210,grade:prize==='star'?'jackpot':'double',prize};
    show(s,m);
  }
  for(const style of ['power','combo','chase']){
    d.four={phase:style==='chase'?'chase':'windup',angle:.2,reach:3,style,launchX:60,launchY:120,jabAt:179,jabIndex:1};
    const test=(kind)=>show(d,m,[{tick:179,type:'hit',kind:'daesong-'+kind,sourceId:d.id,x:111,y:115,nx:1,ny:0,damage:12}]);
    assert.ok(test('jab').keys.includes('daesong_jab'));
    d.four.heavyAt=180;d.four.stampUntil=192;
    assert.ok(test('heavy').keys.includes('daesong_crest'));
    d.four.stampUntil=180;assert.ok(!show(d,m).keys.includes('daesong_crest'));
  }
  const goal={wall:'top',x:120,y:0,width:66};
  g.four={goal,goals:2,shot:{targetId:m.id,at:176,until:200,startX:111,startY:111}};
  const first=show(g,m,[],quiet);
  assert.equal(first.keys.filter(k=>k==='golden_pip_goal').length,2);
  assert.ok(first.keys.includes('golden_shot_mark'));
  g.four.shot=null;g.four.lastGoal={...goal,at:179,impactX:123,impactY:0};
  assert.ok(!show(g,m,[],quiet).keys.includes('golden_shot_mark'));
  const finish={...frame([g,m],180),done:true,outcome:{reason:'golden_goal',winnerId:g.id,goals:{0:3}}};
  const fin=startFinish(finish,null,0);
  assert.equal(fin.shatter,false);
  const {c,texts,draws}=recorder();
  drawFinishTitle(c,fin,{age:2200,reveal:1},{x:0,y:0,width:244,height:244});
  assert.ok(texts.some(x=>x.includes('3골 승리')));
  observe(draws);
  assert.deepEqual(new Set(five315.flatMap(r=>Object.keys(r.parts))),used);
});

test('315 · attack form survives the strike, adult retains both wings and the last ingredient stays marked',async t=>{
  const previous=globalThis.Image,loaded=[];
  t.after(()=>{if(previous)globalThis.Image=previous;else delete globalThis.Image});
  globalThis.Image=class {
    naturalWidth=256;naturalHeight=256;
    set src(v){this.url=v;loaded.push(v);queueMicrotask(()=>this.onload?.())}
    get src(){return this.url}
  };
  const p=ball('polarity'),e=ball('eclosion',1),d=ball('daldong');
  p.four={form:'attack',formTicks:66,interlock:false,guard:'fist'};
  await preloadVisuals([p,e,d]);
  assert.equal(loaded.filter(path=>path.includes('/polarity/')&&path.endsWith('_core.png')).length,6);
  assert.equal(resolveBallVisual(p).form,'attack');
  assert.equal(resolveBallVisual({...p,abilityRevision:20}).form,'defense');
  for(const remaining of [2,1,0]){
    e.four={phase:'adult',opened:115,wings:remaining,flightEnd:425};
    const f=frame([p,e],125),{c,texts,draws}=recorder();
    render314(c,f,f.balls,[],0,quiet,false);
    assert.equal(draws.filter(([k])=>k.startsWith('eclosion_wing_')&&!k.endsWith('eye')).length,2);
    assert.equal(draws.filter(([k])=>k.endsWith('wing_eye')).length,remaining);
    assert.ok(!draws.some(([k])=>k.endsWith('_shield')));
    assert.ok(texts.includes('완전 우화'));
  }
  d.four={pantry:{items:[],mask:16383,count:14,completed:30}};
  for(const tick of [30,149,150,400]){
    const f=frame([d,e],tick),{c,texts}=recorder();
    drawFour(c,d,e,tick,f,null,0);
    assert.equal(texts.includes('당신이 15번째 재료입니다'),tick<150);
    assert.ok(texts.includes('15'));
  }
  // Seed 31502 at tick 879 had the second caption underneath player B.
  const left={...d,x:86,y:109},right={...d,id:'1',x:161,y:179};
  const f=frame([left,right],35),{c,texts}=recorder(),boxes=[];
  for(const b of f.balls)drawFour(c,b,b===left?right:left,35,f,null,0,boxes);
  const rows=boxes.filter(box=>box.height===21);
  assert.equal(texts.filter(s=>s==='당신이 15번째 재료입니다').length,2);
  assert.equal(rows.length,2);
  assert.ok(Math.abs(rows[0].y-rows[1].y)>=22);
  for(const row of rows)for(const p of f.balls)assert.ok(Math.abs(row.y-p.y)>p.r+11);

});
