import test from 'node:test';
import assert from 'node:assert/strict';
import {five321 as roster} from '../packages/content/signature-five321.js';
import {signatureStyle} from '../public/signature-feedback.js';
import {SOUND_RECIPES,sound317} from '../public/game-audio.js';
import {themeFor} from '../public/clarity-themes.js';
import {court321,impacts321,interpolate321,weapons321,status321} from '../public/parts321.js';
import {paintCore} from '../public/painted-core.js';
import {preloadVisuals} from '../public/visual-assets.js';

test('321 · all 115 action labels and their audio use the playable card IDs',()=>{
  let count=0;
  for(const row of roster){
    assert.equal(themeFor(row.id).id,row.id);
    for(const [stage,picks] of Object.entries({...row.pickNames,domain:row.a.map(([title])=>title)})){
      for(const [i,title] of picks.entries()){
        const style=signatureStyle('v3:'+row.id+':'+stage+':'+'abc'[i]);
        assert.equal(style.contactLabel,title);
        assert.ok(SOUND_RECIPES[style.sound]);
        count++;
      }
    }
  }
  assert.equal(count,115);
  for(const kind of ['iai-warning','siege-launch','angler-pull','bido-warning','judge-trial','judge-objection']){
    assert.ok(SOUND_RECIPES[sound317({abilityRevision:26,type:'skill',kind})]);
  }
});

test('321 · interpolate the same travelling ID only, keeping future state out of a replay seek',()=>{
  const ball={classId:'sig_bido',four:{knives:[{id:1,x:90,y:80,start:7,phase:'back'},{id:2,x:12,y:12,start:9,phase:'out'}]}};
  const next={...ball,four:{result:true,knives:[
    {id:2,x:123,y:0,start:12,phase:'wall'},{id:1,x:95,y:89,start:7,phase:'back'},{id:3,x:22,y:16,phase:'out'}
  ]}};
  const v=interpolate321(ball,next,.5);
  assert.equal(v.four.result,undefined);
  assert.equal(v.four.knives.length,2);
  assert.equal(v.four.knives[0].x,92.5);
  assert.deepEqual(v.four.knives[1],ball.four.knives[1]);
  assert.equal(ball.four.knives[0].x,90);
});

test('321 · one painted barrel per portrait, fixed warnings and separate DUO verdicts with effects off',async t=>{
  const before=globalThis.Image;
  t.after(()=>{if(before)globalThis.Image=before;else delete globalThis.Image;});
  globalThis.Image=class{
    naturalWidth=256;naturalHeight=256;
    set src(url){this.url=url;queueMicrotask(()=>this.onload?.());}
    get src(){return this.url;}
  };
  const paths=[],arcs=[],captions=[],saved=[];
  const c=new Proxy({
    globalAlpha:1,save(){saved.push(this.globalAlpha);},restore(){this.globalAlpha=saved.pop();},
    arc(...args){arcs.push(args);},
    drawImage(img,...args){assert.ok(args.every(Number.isFinite));paths.push(img.src.split('/').at(-1));},
    fillText(label){captions.push(label);}
  },{get:(obj,key)=>obj[key]??(()=>{})});
  const make=(classId,id,x,y,four)=>({
    classId:'sig_'+classId,id,x,y,r:17,four,alive:true,level:19,abilityRevision:26,
    slot:['A1','A2','B1','B2'][id],teamId:id<2?'A':'B'
  });
  const shot={x0:30,y0:40,x:100,y:67,r:34,from:90,at:129};
  const siege=make('siege',0,77,50,{form:'deployed',phase:'siege',minRange:61,shots:[shot],angle:-1.3});
  const angler=make('angler',1,82,202,{lines:[
    {id:1,target:2,tension:100,reelAt:99,until:128,chain:true},
    {id:2,target:3,tension:56,until:113}
  ]});
  const cases=[{id:0,need:3,codes:[3,5],guilty:2},{id:1,need:4,codes:[2],guilty:1}];
  const first=make('judge',2,190,50,{cases,result:{id:0,at:99,kind:'objection'}});
  const second=make('judge',3,190,202,{cases,result:{id:1,at:99,kind:'guilty',ult:'c'}});
  const balls=[siege,angler,first,second];
  const f={balls,width:260,height:260,mode:'duo',tick:100};
  const opts={low:true,reduced:true,effects:false};
  await preloadVisuals(balls);
  paintCore(c,siege,18,18,13);
  assert.deepEqual(paths,['ball_siege_deployed_transcend_core.png','siege_rail.png']);
  paths.length=0;
  court321(c,f,balls,100,opts);
  for(const b of balls)paintCore(c,b,b.x,b.y,b.r,true);
  weapons321(c,f,balls,100,opts);
  const reserved=[];
  impacts321(c,f,balls,100,opts,reserved);
  status321(c,first,f,100,12,110,true);
  assert.equal(paths.filter(k=>k==='siege_rail.png').length,1);
  for(const id of ['siege_sight','siege_mortar','angler_chain','angler_tension','angler_float','judge_scale',
    'judge_paper','judge_seal','judge_objection','judge_hammer','judge_guilty'])assert.ok(paths.includes(id+'.png'),id);
  assert.ok(arcs.some(([x,y,r])=>x===shot.x0&&y===shot.y0&&r===61));
  assert.ok(arcs.some(([x,y,r])=>x===shot.x&&y===shot.y&&r===shot.r));
  assert.deepEqual(captions,['이의 있음!','유죄']);
  assert.equal(reserved.length,2);
  assert.ok(Math.abs(reserved[0].y-reserved[1].y)>22);
  assert.equal(saved.length,0);
});
