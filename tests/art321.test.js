import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {PNG} from 'pngjs';
import {signatureProfile} from '../packages/content/signature-stats.js';
import {resolveBallVisual,barrelUrl} from '../public/visual-assets.js';

const file=path=>new URL('../'+path,import.meta.url);
const lines=path=>readFileSync(file(path),'utf8').trim().split(/\r?\n/).slice(1).map(row=>row.split(','));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');

test('V01 · every approved master maps to unique RGBA sprites, real URLs, bounds and digests',()=>{
  const hashes=lines('spec/data/art-v321.csv');
  assert.equal(hashes.length,124);
  const unique=new Set(),masters=new Set();
  for(const [id,source,kind,form,stage,key,px,x,y,path] of lines('art/v321/assets-v321.csv')){
    const body=kind==='body',level=({base:1,awaken:15,transcend:19})[stage]??19;
    const v=resolveBallVisual({classId:id,level,abilityRevision:26,four:{form}});
    assert.equal(v.classId,id);
    const url=body?v[key.split('_').at(-1)+'Url']:v[kind+'s'][key];
    assert.equal(url,file(path).href);
    const bytes=readFileSync(new URL(url));
    const {width,height,data}=PNG.sync.read(bytes);
    assert.deepEqual([width,height,bytes[24],bytes[25],data[3]],[+px,+px,8,6,0]);
    assert.deepEqual(hashes.find(([k])=>path.endsWith('/'+k)),[path.slice('public/assets/ball-v32/'.length),px,sha(bytes)]);
    assert(data.some((v,i)=>i%4===3&&v>=128));
    unique.add(sha(data));masters.add(source);
    if(body){
      assert.equal(v.stage,stage);
      assert.equal(v.bodyDiameter,.71875);
      assert.deepEqual(v.pivot,[.5,.5]);
      if(id==='sig_siege'){
        assert.equal(v.form,form==='deployed'?'deployed':'mobile');
        assert.equal(barrelUrl(v),v.parts['siege_'+({base:'barrel',awaken:'twin',transcend:'rail'})[stage]]);
      }
      if(px==='512'){
        const master=readFileSync(file('art/v321/masters/'+source+'.png'));
        assert.deepEqual([master.readUInt32BE(16),master.readUInt32BE(20)],[1024,1024]);
      }
    }else{
      assert.match(readFileSync(file('art/v321/masters/'+source+'.svg'),'utf8'),/<svg/);
      assert.deepEqual(v.anchors[key].pivot,[+x,+y]);
      assert(v.anchors[key].bounds.every(t=>t>=0&&t<=1));
    }
  }
  assert.equal(masters.size,88);
  assert.equal(unique.size,124);
});

test('Tuning table reproduces all three signature growth knots and endgame body power',()=>{
  for(const [id,...values]of lines('spec/data/tuning-v321.csv')){
    for(const [i,lv]of [10,16,20].entries()){
      const p=signatureProfile(id,lv-1);
      assert(Math.abs(p.hpScale-Number(values[i]))<1e-8,id);
      assert(Math.abs(p.technique-Number(values[i+4]))<1e-8,id);
      if(lv===20)assert(Math.abs(p.bodyPower-Number(values[3]))<1e-8,id);
    }
  }
});
