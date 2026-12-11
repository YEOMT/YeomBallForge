import test from 'node:test';
import assert from 'node:assert/strict';
import {battleVerdict, drawHealthImpact, strongestHealthCue} from '../public/impact-hud.js';
import {hapticPattern, shapeSoundLayer, SOUND_RECIPES, soundCategory} from '../public/game-audio.js';

const target={id:'defender',hp:150,maxHp:250};
const hit={type:'hit',kind:'mace',targetId:target.id,at:200,damage:28,initialMaxHp:250,impactStrength:.76};

test('HP chip prioritizes applied damage, respects real lost space and preserves reduced motion',()=>{
  const small={...hit,damage:.8,impactStrength:1,presentationTier:4};
  const large={...hit,damage:40,impactStrength:.3,presentationTier:1};
  const strongest=strongestHealthCue([small,large],target,220);
  assert.equal(strongest.tier,1);
  assert.ok(strongest.strength>12*strongestHealthCue([small],target,220).strength);
  assert.equal(strongestHealthCue([{...large,damage:0}],target,220),null);
  assert.equal(strongestHealthCue([{...large,kind:'poison'}],target,220),null);
  assert.equal(strongestHealthCue([large],target,500),null);
  for(const tier of [undefined,-1,1.5,5,'4']){
    assert.equal(strongestHealthCue([{...large,presentationTier:tier}],target,220).tier,0);
  }
  const chip=(tier,extra={})=>{
    const fills=[];
    const c={save(){},restore(){},fillRect(...rect){fills.push(rect);}};
    drawHealthImpact(c,{x:0,y:5,width:100,height:20,hp:60,maxHp:100,
      geometry:{blueX:0,blueWidth:60,redWidth:88},right:false,impact:1,tier,...extra});
    return fills.filter(r=>r[1]!==20); // Ignore permanent quarter marks.
  };
  const spark=chip(4);
  assert.ok(spark.length>chip(0).length);
  assert.ok(spark.every(([x,y,w,h])=>x>=60&&x+w<=88&&y>=5&&y+h<=25));
  assert.equal(chip(4,{low:true}).length,1);
  assert.equal(chip(4,{reduced:true}).length,0);
});

test('finish badge uses the declared winner and the displayed-level breakpoints',()=>{
  for(const [level,tier] of [[0,0],[3,0],[4,1],[9,2],[14,3],[19,4]]){
    const frame={done:true,mode:'duel',outcome:{winnerId:'w',reason:'ko'},
      balls:[{id:'l',level:19,name:'상대'},{id:'w',level,name:'우승자'}]};
    assert.equal(battleVerdict(frame).tier,tier);
    assert.equal(battleVerdict(frame).name,'우승자');
  }
});

test('skill flight, windup, impact and domain resolution keep their own audio identities',()=>{
  const cases=[
    ['skill','beamcharge','beam-charge'],['skill','beam','beam-fire'],['hit','beam','beam'],
    ['shot','wave','wave-shot'],['shot','prism','prism-shot'],['shot','missile','missile-launch'],
    ['shot','hero-disc','ricochet'],['hit','hero-disc','ricochet'],['hit','portalstrike','teleport'],
    ['domain-finisher-resolve','bubble-pop','bubble-finish'],
    ['domain-finisher-resolve','pact-release','pact-finish'],
    ['domain-finisher-resolve','puppet-cross','puppet-finish'],
  ];
  for(const [type,kind,material] of cases){
    assert.equal(soundCategory({type,kind}),material);
    assert.ok(SOUND_RECIPES[material].length<=2);
  }
  assert.equal(soundCategory({type:'hit',kind:'poison'}),'dot');
  assert.equal(soundCategory({type:'shot',kind:'hero-disc',summon:true}),'summon-shot');
});

test('tier alters weight and resonance on the existing sources without extending the source budget',()=>{
  let previousBass=Infinity,previousRing=0;
  for(let tier=0;tier<=4;tier++){
    const event={...hit,presentationTier:tier};
    const bass=shapeSoundLayer(event,'heavy',0);
    const crystal=shapeSoundLayer(event,'prism-shot',1);
    assert.ok(bass[0]<previousBass&&crystal[0]>previousRing);
    assert.equal(crystal[3],SOUND_RECIPES['prism-shot'][1][3]);
    assert.ok(bass[2]<=.36&&crystal[2]<=.36);
    assert.equal(Boolean(crystal[5]),tier>=2);
    previousBass=bass[0];previousRing=crystal[0];
  }
  assert.equal(shapeSoundLayer({...hit,presentationTier:8},'heavy',0),SOUND_RECIPES.heavy[0]);
  assert.equal(shapeSoundLayer({...hit,type:'wall',presentationTier:4},'bounce',0),SOUND_RECIPES.bounce[0]);
});

test('haptic rhythm follows the material and tier while remaining independent of direction',()=>{
  for(let tier=0;tier<=4;tier++){
    const event={...hit,presentationTier:tier};
    const heavy=hapticPattern(event),electric=hapticPattern({...event,kind:'arc'}),slash=hapticPattern({...event,kind:'blade'});
    assert.notDeepEqual(heavy,electric);
    assert.notDeepEqual(heavy,slash);
    for(const kind of ['mace','arc','blade','beam','wallslam','hero-disc','ko']){
      const e={...event,kind,type:kind==='ko'?'ko':'hit'};
      const pulse=hapticPattern(e);
      assert.deepEqual(pulse,hapticPattern({...e,x:-30,nx:-1}));
      assert.ok(pulse.length<=3&&Math.max(...pulse)<=44);
      assert.ok(pulse.reduce((total,ms)=>total+ms,0)<=93);
    }
    assert.equal(hapticPattern({...event,damage:0}),null);
    assert.equal(hapticPattern({...event,kind:'burn'}),null);
  }
});
