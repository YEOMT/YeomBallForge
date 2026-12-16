import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/index.js';
import {resolveCast} from '../packages/sim/attack-names.js';
import {impactCategory,feedbackFor} from '../public/combat-feedback.js';
import {elasticPose,drawContactSkill} from '../public/contact-art.js';
import {drawSixParts} from '../public/new311-parts.js';
import {terminalCue} from '../public/four-parts.js';
import {resolveBallVisual} from '../public/visual-assets.js';
import {four} from '../public/visual-map-v313.js';

function context(){
  const arcs=[],points=[],words=[];
  return new Proxy({arcs,points,words,globalAlpha:1,arc:(...v)=>arcs.push(v),translate:(...v)=>points.push(v),
    fillText:t=>words.push(t)}, {get:(o,k)=>o[k]??(()=>{})});
}

test('all 56 approved assets · byte equality and forms on either side of Lv16/20',()=>{
  const receipt=JSON.parse(readFileSync('docs/evidence-v3.13.0/art/verified.json'));
  const paths=new Set();
  for(const row of four){
    for(const [level,stage] of [[1,'base'],[14,'base'],[15,'awaken'],[18,'awaken'],[19,'transcend']]){
      const visual=resolveBallVisual({classId:row.classId,level,abilityRevision:18,targetDisplayLevel:level+1});
      assert.deepEqual(visual.pivot,row.pivots[stage]);assert.equal(visual.bodyDiameter,row.diameters[stage]);
      assert.equal(visual.stage,stage);assert.ok(visual.coreUrl.includes('/'+row.visualId+'/'));
    }
    for(const path of [...Object.values(row.images),...Object.values(row.parts),...Object.values(row.effects)]){
      const absolute='public/assets/ball-v32/'+path;
      const entry=receipt.files.find(r=>r.path===absolute);
      assert.ok(entry,absolute);paths.add(path);
      assert.equal(createHash('sha256').update(readFileSync(absolute)).digest('hex'),entry.sha256);
    }
  }
  assert.equal(paths.size,56);
});

test('terminal-audit · actual tick 1465 detonation, silent bounded finish and variable fuse progress',()=>{
  const players=[{...signaturePreset('sig_bomb_reborn',19,'bbbbbbb','b',3,'b'),id:'a',name:'A'},
    {...signaturePreset('sig_pure_basic',18,'abc','a'),id:'b',name:'B'}];
  const a=createArena(players,{id:'terminal-audit',seed:3,mode:'duel',outcomePolicy:'ranking',limitTicks:2400});
  while(!a.done)stepArena(a);
  const f=arenaSnapshot(a),hit=a.tickEvents.find(e=>e.type==='hit'&&e.kind==='bomb311-blast');
  assert.equal(f.tick,1465);assert.ok(hit.damage>64&&hit.damage<66);assert.equal(impactCategory(hit),'blast');
  const frozen=JSON.stringify(f),ctx=context();
  terminalCue(ctx,f,80,{low:true,effects:false});assert.ok(ctx.arcs.length);
  const n=ctx.arcs.length;terminalCue(ctx,f,250,{});assert.equal(ctx.arcs.length,n);
  assert.equal(JSON.stringify(f),frozen);
  for(const length of [11,30,56]){
    const c=context();
    drawSixParts(c,{...f.balls[0],six:{attached:{x:0,y:0,r:18,start:2,until:2+length}}},null,
      2+length/2,{effects:false},f);
    const [x,y,r,from,to]=c.arcs.at(-1);
    assert.ok(x>=r&&y>=r);assert.ok(Math.abs(to-from-Math.PI)<1e-6);
  }
});
test('spore DOT carries its number without a body hit, cast or deformation',()=>{
  const e={type:'hit',kind:'spore311-dot',damage:20,sourceId:'a',abilityRevision:18};
  const fx=feedbackFor(e);
  assert.equal(fx.category,'dot');assert.equal(fx.squash,0);assert.equal(fx.stopMs,0);
  assert.equal(resolveCast(e,[{id:'a',classId:'sig_sporearmor'}]),null);
  assert.notEqual(impactCategory({...e,kind:'spore311-bloom'}),'dot');
});
test('elastic recovery, wave identity across array reorder, and real grab denial only',()=>{
  const b={classId:'sig_balloon',abilityRevision:18,signature:{},x:0,y:0,r:18,alive:true};
  const hit={at:0,elastic:true,duration:316},pose={power:1,sx:1,sy:1};
  assert.ok(elasticPose(pose,b,hit,0,{}).sx<1);
  assert.ok(elasticPose(pose,b,hit,200,{}).sx>1);
  assert.equal(elasticPose(pose,b,hit,90,{reduced:true}),pose);
  const wave=(streamId,x)=>({streamId,x,y:12,r:10,angle:0,returning:false});
  const c=context();
  drawSixParts(c,{...b,classId:'sig_current',six:{waves:[wave('A',20)]}},null,100,{low:true},{},
    {six:{waves:[wave('B',7),wave('A',30)]}},.5);
  assert.deepEqual(c.points[0],[25,12]);
  const grab={type:'skill',kind:'grab-cancel',x:10,y:10,nx:1,ny:0};
  for(const cancelReason of ['expired','super-armor'])drawContactSkill(c,{...grab,cancelReason},
    {...b,classId:'sig_warlord'},20,100,{low:true,effects:false});
  assert.deepEqual(c.words,['잡기 저항']);
});
