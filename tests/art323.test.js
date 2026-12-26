import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {PNG} from 'pngjs';
import {resolveBallVisual,barrelUrl} from '../public/visual-assets.js';
import {four323} from '../public/visual-map-v323.js';

const url=path=>new URL('../'+path,import.meta.url);
const read=path=>readFileSync(url(path));
const csv=path=>read(path).toString().trim().split(/\r?\n/).slice(1).map(s=>s.split(','));
const files=csv('docs/evidence-v3.23.0/art-checks.csv');
const sha=b=>createHash('sha256').update(b).digest('hex');
const {masters}=JSON.parse(read('art/v323/art-prompts-v323.json'));

test('v3.23 artwork · unique, transparent masters and game textures match reviewed hashes',()=>{
  const wanted=new Set(masters.flatMap(m=>['art/v323/masters/'+m.id+'.png',...m.exports]));
  assert.equal(masters.length,77);
  assert.equal(wanted.size,178);
  const unique=new Set();
  for(const [path,kind,w,h,size,hash,,,l,t,bw,bh]of files){
    assert(wanted.delete(path),path);
    const bytes=read(path),{width,height,data}=PNG.sync.read(bytes);
    assert.equal(sha(bytes),hash,path);
    assert.deepEqual([width,height,bytes.length,bytes[24],bytes[25]],[+w,+h,+size,8,6]);
    assert.equal(width,height);
    assert(+l>=.04&&+t>=.04&&+l+ +bw<=.96&&+t+ +bh<=.96,path);
    assert.equal(data[3],0,path);
    assert(data.some((v,i)=>i%4===3&&v>=128),path);
    unique.add(sha(data));
    if(kind==='body'&&path.endsWith('_core.png')){
      // Measure the sphere, excluding hats and headband tails.
      const mid=data.subarray(128*256*4,129*256*4);
      assert.equal(mid.filter((v,i)=>i%4===3&&v>=128).length,184,path);
    }
  }
  assert.equal(wanted.size,0);
  assert.equal(unique.size,178);
});

test('v3.23 loader · 101 URLs, pivots, two domain symbols and 24 real portraits',()=>{
  const reviewed=csv('docs/evidence-v3.23.0/art-browser.csv');
  const portraits=csv('docs/evidence-v3.23.0/art-portraits.csv');
  const rendered=new Set(reviewed.map(row=>'public'+row[3]));
  assert.equal(rendered.size,101);
  assert.equal(portraits.length,24);
  assert.equal(four323.length,4);
  for(const {classId,id,kind,stage,sourcePx,exports:paths,pivot}of masters){
    const level=({base:10,awaken:16,transcend:20})[stage]??20;
    const ball={classId,targetDisplayLevel:level,abilityRevision:30};
    const v=resolveBallVisual(ball);
    assert.equal(v.classId,classId);
    assert.equal(+files.find(row=>row[0]==='art/v323/masters/'+id+'.png')[2],sourcePx);
    for(const path of paths){
      assert(rendered.delete(path),path);
      const src=url(path).href;
      if(kind==='body'){
        assert.equal(v.stage,stage);
        assert.equal(v.bodyDiameter,.71875);
        assert.deepEqual(v.pivot,pivot);
        const key=path.match(/_(card|core|icon)\.png$/)[1];
        assert.equal(v[key+'Url'],src,path);
        if(key!=='core'){
          assert(portraits.some(([c,s,k,,p])=>c===classId&&s===stage&&k===key&&'public'+p===path));
        }
        if(classId==='sig_baseball'){
          assert.equal(barrelUrl(v),v.parts[stage==='base'?'baseball_bat':'baseball_bat_'+stage]);
        }
      }else{
        const key=kind==='part'?id:id.slice(v.visualId.length+1).replace('symbol_A','symbol').replace('symbol_B','symbol_b');
        assert.equal(v[kind+'s'][key],src,path);
        assert.deepEqual(v.anchors[key].pivot,pivot);
        assert.deepEqual(v.anchors[key].bounds,files.find(row=>row[0]===path).slice(-4).map(Number));
      }
    }
  }
  assert.equal(rendered.size,0);
});
