import test from 'node:test';
import assert from 'node:assert/strict';
import {drawSkillTelegraph,drawSkillSignature} from '../public/skill-effects.js';

function canvasLog() {
  const ops=[],stack=[];
  const ctx={globalAlpha:1,ops};
  for(const method of ['translate','rotate','beginPath','moveTo','lineTo','closePath','arc','stroke','fill']){
    ctx[method]=(...args)=>{
      assert.ok(args.every(v=>typeof v!=='number'||Number.isFinite(v)),method+' only receives finite coordinates');
      ops.push([method,...args]);
    };
  }
  ctx.save=()=>{stack.push(ctx.globalAlpha);ops.push(['save']);};
  ctx.restore=()=>{assert.ok(stack.length);ctx.globalAlpha=stack.pop();ops.push(['restore']);};
  ctx.balanced=()=>assert.equal(stack.length,0);
  return ctx;
}
const owner={color:'#345678'};
const warning=Object.freeze({id:'warning',kind:'blade-warning',x:10,y:25,x2:110,y2:25,lineR:4,r:4,warning:true});

test('increasing weapon tiers add interior guide marks inside the fixed authority corridor',()=>{
  const counts=[];
  for(let tier=0;tier<=4;tier++){
    const c=canvasLog();
    assert.equal(drawSkillTelegraph(c,warning,owner,{tier,tick:12}),true);
    const vertices=c.ops.filter(([k])=>k==='moveTo'||k==='lineTo'); counts.push(vertices.length);
    for(const [,x,y] of vertices){assert.ok(x>0&&x<100);assert.ok(Math.abs(y)<warning.lineR);}
    c.balanced();
  }
  assert.ok(counts[0]<counts[1]&&counts[1]<counts[2]&&counts[2]<counts[3]);
  assert.ok(counts[4]>=counts[3]);
  const cheap=canvasLog();drawSkillTelegraph(cheap,warning,owner,{tier:4,low:true});
  assert.equal(cheap.ops.filter(([k])=>k==='lineTo').length,2);
});

test('flying skills have different silhouettes; wake uses only the observed movement segment',()=>{
  const o={id:'orb1',kind:'crescent',x:52,y:76,r:7,angle:0};
  const from={id:'orb1',x:45,y:76};
  const draw=(shot,opts={})=>{const c=canvasLog();assert.ok(drawSkillTelegraph(c,shot,owner,{tier:4,tick:10,...opts}));c.balanced();return c.ops;};
  const recorded=draw(o,{from}), staticMarks=draw(o);
  assert.ok(recorded.length>staticMarks.length);
  // The first world-space endpoint of the taper sits exactly on the prior sample.
  assert.ok(recorded.some(([op,x,y])=>op==='lineTo'&&x===from.x&&y===from.y));
  assert.deepEqual(draw(o,{from:{...from,id:'new-flight'}}),staticMarks);
  assert.deepEqual(draw(o,{from,reduced:true}),staticMarks);
  const signatures=['prism','crescent','snipe','wave','starcounter','cardshot','shadow'].map(kind=>JSON.stringify(draw({...o,kind})));
  assert.equal(new Set(signatures).size,7);
});

test('domain-clipped attacks, missing geometry and unavailable guards never gain inferred threat area',()=>{
  const c=canvasLog();
  for(const o of [
    {...warning,domainId:'clipped'}, {...warning,x2:undefined,y2:undefined},
    {kind:'cloudmark',x:1,y:3,r:12,halfAngle:.2,angle:0}, {kind:'hero-time-field',x:1,y:2,r:10,innerR:5},
    {kind:'shield',x:1,y:2,r:12,angle:0,ready:false}, {...warning,r:0}, {...warning,x:NaN},
  ])assert.equal(drawSkillTelegraph(c,o,owner,{tier:4}),false);
  assert.deepEqual(c.ops,[]);
  assert.ok(drawSkillTelegraph(c,{kind:'crystal',x:1,y:2,r:16,angle:0,ready:true},owner,{tier:4}));
  c.balanced();
});

test('guard, arc, beam and earned finisher signatures require their own recorded outcomes',()=>{
  const arc=Object.freeze({type:'hit',kind:'arc',x:52,y:25,fromX:10,fromY:15,damage:8,presentationTier:4});
  const draw=e=>{const c=canvasLog(),painted=drawSkillSignature(c,e,40,{color:'#451824'});c.balanced();return {painted,ops:c.ops};};
  for(const e of [arc,{type:'skill',kind:'beam',x:5,y:10,r:3,endX:160,endY:20,presentationTier:3},
    {...arc,kind:'greatslash'}, {...arc,type:'block',kind:'crystal',blocked:3}])assert.ok(draw(e).painted);
  for(const e of [{...arc,damage:0},{...arc,fromX:undefined},{...arc,domainId:'zone'},{...arc,kind:'body'},
    {...arc,kind:'burn'},{...arc,type:'skill',kind:'beam'},{...arc,type:'block',blocked:0}])assert.equal(draw(e).painted,false);
  assert.deepEqual(draw(arc),draw(arc));
  const expired=canvasLog();assert.equal(drawSkillSignature(expired,arc,260),false);assert.deepEqual(expired.ops,[]);
});

test('field marks stay within the recorded radius and wind-up never invents a trajectory',()=>{
  const field={kind:'gravity',x:0,y:0,r:31};
  const c=canvasLog();drawSkillTelegraph(c,field,owner,{tier:4,tick:28,reduced:true});
  for(const [,x,y,r] of c.ops.filter(([op])=>op==='arc'))assert.ok(Math.hypot(x,y)+r<field.r);
  const still=canvasLog();drawSkillTelegraph(still,field,owner,{tier:4,tick:500,reduced:true});
  assert.deepEqual(still.ops,c.ops);
  const cue=canvasLog(),e={type:'skill',kind:'beamcharge',angle:.8,r:310,x:0,y:0,presentationTier:4};
  assert.ok(drawSkillSignature(cue,e,25,{reduced:true}));
  for(const [,x,y] of cue.ops.filter(([op])=>op==='moveTo'||op==='lineTo'))assert.ok(Math.hypot(x,y)<15);
  assert.equal(drawSkillSignature(cue,{...e,angle:undefined},25),false);
});
