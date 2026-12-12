import test from 'node:test';
import assert from 'node:assert/strict';
import {preloadVisuals,resolveBallVisual} from '../public/visual-assets.js';
import {withArtRevision,auraArt,zoneArt,hiddenPart,confirmedBurst} from '../public/awakened-visuals.js';

function context(){
  const log=[],stack=[];
  return {log,stack,globalAlpha:1,
    translate(){},rotate(){},
    save(){stack.push(this.globalAlpha);},
    restore(){this.globalAlpha=stack.pop();},
    drawImage(img,...rect){log.push({url:img.url.split('/').at(-1),opacity:this.globalAlpha,rect});}
  };
}
test('presentation copies isolate the v3.1 recording from v3.2 art',()=>{
  const ball=Object.freeze({classId:'crimson',level:19,signature:{}});
  const frame=Object.freeze({rulesetId:'signature-v3',balls:Object.freeze([ball])});
  for(const abilityRevision of [1,2,3]){
    const shown=withArtRevision({...frame,abilityRevision});
    assert.equal(resolveBallVisual(shown.balls[0]).stage,abilityRevision===3?'transcend':'legacy');
    assert.equal(shown.balls[0].signature,ball.signature);
  }
  assert.equal(ball.abilityRevision,undefined);
  assert.equal(resolveBallVisual(withArtRevision(frame).balls[0]).stage,'legacy');
});
test('release tick gates overlay on repeated draws, the zone gates the symbol and real contact gates the burst',async t=>{
  const original=globalThis.Image;
  globalThis.Image=class {
    naturalWidth=256;naturalHeight=256;
    set src(url){this.url=url;queueMicrotask(()=>this.onload());}
  };
  t.after(()=>{if(original)globalThis.Image=original;else delete globalThis.Image;});
  const fighter=classId=>({classId,level:19,abilityRevision:3,x:0,y:0,r:24,
    signature:{ultimateId:'v3:'+classId+':20:a',awakeningPick:'a',releasedAt:70}});
  const a=fighter('gomu_pirate'),b=fighter('muhahan');
  await preloadVisuals([a,b]);
  for(const opts of [{},{low:true},{reduced:true}]){
    const paint=tick=>{
      const c=context();auraArt(c,a,tick,opts);assert.equal(c.stack.length,0);
      return c.log;
    };
    assert.equal(paint(69).length,1);
    assert.match(paint(70)[1].url,/ultimate_overlay/);
    assert.deepEqual(paint(88),paint(88));
    assert.equal(paint(94).length,2);assert.equal(paint(95).length,1);
    const c=context();
    zoneArt(c,b,160,320,80,opts);assert.equal(c.log.length,0);
    zoneArt(c,{...b,signature:{...b.signature,zone:{}}},160,320,80,opts);
    assert.match(c.log[0].url,/domain_symbol/);
    const hit={type:'hit',x:8,y:9,abilityId:a.signature.ultimateId};
    confirmedBurst(c,{...hit,damage:0},a,0,opts);
    confirmedBurst(c,{...hit,damage:10},a,154,opts);
    assert.equal(c.log.length,1);
    confirmedBurst(c,{...hit,damage:10},a,24,opts);
    assert.match(c.log.at(-1).url,/burst/);
    hiddenPart(c,{part:'fist',x:0,y:0,x2:96,y2:24,r:11},a,24,opts);
    assert.match(c.log.at(-1).url,/fist/);
    for(const part of ['pull','push','barrier']){
      hiddenPart(c,{part,x:24,y:8,r:28,readyAt:18},b,24,opts);
      assert.match(c.log.at(-1).url,new RegExp(part));
    }
    assert.equal(c.stack.length,0);
    assert.equal(c.globalAlpha,1);
  }
});
