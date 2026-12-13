// Based on the supplied check-rates.mjs with the final Lv.17–20 targets.
// node qa/check-rates.mjs /path/to/YeomBallForge [--baseline]
import {strict as assert} from 'node:assert';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const root=process.argv[2];
if(!root||root.startsWith('--'))throw Error('Pass repository path first');
const old=process.argv.includes('--baseline');
const load=name=>import(pathToFileURL(resolve(root,'packages/content/'+name+'.js')).href);
const [{signatureQuote,SIGNATURE_ECONOMY:rule,drawHiddenClass},
  {signatureAction,signatureRef,signaturePreset},{SIGNATURE_HIDDEN_CLASSES:classes},{nextChance,BASE_TICKETS,TICKETS_PER_CORRECT}]=
  await Promise.all(['signature-economy','signature-build','signature-v3','economy'].map(load));
const legacy=[0,0,90,87,84,81,78,75,72,69,66,63,60,56,50,44,38,30,24,18,3];
const expected=old?legacy:[...legacy.slice(0,17),25,20,10,4];
const H=old ? .05 : .04;
assert.equal(rule.hiddenFromDisplayLevel,5);
assert.equal(rule.hiddenChance,H,'hidden offer probability');
assert.equal(rule.hiddenOfferMs,30000);
assert.deepEqual(classes,['prism','gravity','hourglass','gomu_pirate','muhahan']);
assert.deepEqual([BASE_TICKETS,TICKETS_PER_CORRECT],[10,2]);
const bld=(lv,id='mace')=>({...signaturePreset(id,lv-1),slotId:0,generation:1,instanceId:'qa-id',tickets:110});
function run(lv,protect,roll,id='mace'){
  const b=bld(lv,id);
  const quote=signatureQuote(b,protect);
  let n=0,hiddenCalls=0;
  const receipt=signatureAction(b,{...signatureRef(b),type:'enhance',commandId:'qa',quote,protect},0,
    {draw:()=>roll,hiddenDraw:()=>{hiddenCalls++;return .99;},unique:()=>String(++n)});
  assert.equal(110-b.tickets,quote.totalCost);
  assert.equal(hiddenCalls,Number(receipt.success&&lv>=4&&id==='mace'));
  return receipt.success;
}
for(let lv=1;lv<20;lv++){
  assert.equal(nextChance(lv-1),legacy[lv+1],'legacy policy');
  for(const prot of [false,true])for(const used of [false,true]){
    const b={...bld(lv),safeguardUsed:used};
    const q=signatureQuote(b,prot);
    const enabled=!prot||lv>=(old?2:3);
    assert.equal(q.available,enabled,'available Lv.'+lv+' protect='+prot);
    if(!enabled){assert.equal(q.totalCost,null);continue;}
    assert.equal(q.sourceDisplayLevel,lv);
    assert.equal(q.targetDisplayLevel,lv+1);
    assert.equal(q.totalCost,(lv<=5?1:lv===19?3:2)*(prot?2:1));
    const fail=prot||lv<=2?lv:lv<=8?lv-1:lv<=10?lv-2:2;
    const save=lv>=9&&!used&&fail<9;
    assert.equal(q.failureDisplayLevel,save?9:fail);
    assert.equal(q.safeguard,save);
    assert.equal(q.chance,expected[lv+1],'target Lv.'+(lv+1));
    if(!used){
      assert.equal(run(lv,prot,expected[lv+1]/100-1e-7),true);
      assert.equal(run(lv,prot,expected[lv+1]/100),false);
    }
  }
}
for(const protect of [true,false]){
  assert.equal(signatureQuote(bld(20),protect).available,false);
  assert.equal(run(5,protect,0,'prism'),true);
}
for(const u of [H,0.999999]){
  let n=0; assert.equal(drawHiddenClass(()=>{n++;return u;}),null);assert.equal(n,1);
}
for(let i=0;i<5;i++)for(const v of [i/5,(i+1)/5-1e-7]){
  const seq=[H-1e-7,v]; assert.equal(drawHiddenClass(()=>seq.shift()),classes[i]);assert.equal(seq.length,0);
}
for(const x of [-1,1,Infinity,NaN])assert.throws(()=>drawHiddenClass(()=>x));
const counts=classes.map(()=>0);
for(let i=0;i<100000;i++){
  const seq=[i/100000,(i%5+.5)/5],id=drawHiddenClass(()=>seq.shift());
  if(id)counts[classes.indexOf(id)]++;
}
assert.deepEqual(counts,Array(5).fill(old?1000:800));
console.log(JSON.stringify({mode:old?'3.3.0':'3.3.1',status:'PASS',target17to20:expected.slice(17),hidden:H,perClassIn100kGrid:counts}));
