import test from 'node:test';
import assert from 'node:assert/strict';
import {createArena,arenaSnapshot} from '../packages/sim/arena.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {drawSuperArmor} from '../public/super-armor.js';

function canvas(){
  return {
    strokes:[],save(){},restore(){},beginPath(){},
    arc(x,y,r){this.radius=r;},
    stroke(){this.strokes.push([this.radius,this.lineWidth,this.strokeStyle]);}
  };
}

test('S2 · silver rim follows only an active permanent snapshot, never an inferred class or level',()=>{
  for(const level of [19,20,21,22])for(const lane of 'abc'){
    const a=createArena([
      {...signaturePreset('sig_pure_basic',Math.min(19,level-1),lane,'b',Math.max(0,level-20)),id:'p'},
      {...signaturePreset('beam',19),id:'e'}
    ]);
    const [b,e]=arenaSnapshot(a).balls,c=canvas();
    assert.equal(drawSuperArmor(c,b,0),level>=20);
    assert.equal(drawSuperArmor(c,{...b,superArmor:undefined},100),false);
    assert.equal(drawSuperArmor(c,{...b,superArmor:{...b.superArmor,active:false}},100),false);
    assert.equal(drawSuperArmor(c,{...b,alive:false},100),false);
    assert.equal(drawSuperArmor(c,{...e,superArmor:b.superArmor},100),false);
    assert.deepEqual(c.strokes,level>=20?[[b.r+.4,.75,'#edf3facc']]:[]);
  }
});
