import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {SIGNATURE_CLASSES,SIGNATURE_AUGMENTS,SIGNATURE_DOMAINS,AUGMENT_LEVELS,signatureName} from '../packages/content/signature-v3.js';
import {augmentTrigger,signatureCooldown} from '../packages/sim/signature-augments.js';
import {DOMAIN_TIMING} from '../packages/sim/signature-domains.js';
import {ULTIMATE_RULES} from '../packages/sim/signature-finishers.js';
import {roster} from '../public/visual-map-v32.js';

const read=file=>readFile('spec/data/signature-v3-'+file,'utf8');
const source=JSON.parse(await read('classes.json'));
// RFC 4180, including the quoted commas in Korean descriptions.
function splitRow(line){
  let field='',quoted=false;
  const fields=[];
  for(let i=0;i<line.length;i++){
    const c=line[i];
    if(c==='"'){
      if(quoted&&line[i+1]==='"'){field+='"';i++;}
      else quoted=!quoted;
    }else if(!quoted&&c===','){fields.push(field);field='';}
    else field+=c;
  }
  assert.ok(!quoted);
  return [...fields,field];
}
const [header,...rows]=(await read('cards.csv')).trim().split(/\r?\n/).map(splitRow);
assert.equal(header.length,19);
assert.equal(rows.length,119);
assert.equal(source.length,17);
assert.equal(Object.keys(SIGNATURE_CLASSES).length,17);
const hidden=source.filter(s=>SIGNATURE_CLASSES[s.id].hidden);
assert.equal(hidden.length,5);
const ids=new Set();
for(const cl of source){
  const {hidden,visualId,...record}=SIGNATURE_CLASSES[cl.id];
  assert.deepEqual(record,cl);
  const art=roster.find(r=>r.classId===cl.id);
  assert.ok(art,cl.id);
  assert.equal(art.visualId,visualId);
  for(const path of [...Object.values(art.images),...Object.values(art.effects),...Object.values(art.parts)]){
    const png=await readFile('public/assets/ball-v32/'+path);
    assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  }
  assert.deepEqual([2,5,10,16,20].map(n=>signatureName(cl.id,n-1)),cl.n);
  assert.equal(cl.a.length,2);assert.equal(cl.u.length,3);
  for(const [i,lv] of AUGMENT_LEVELS.entries()){
    const row=rows.find(r=>r[1]===cl.id&&r[12]===String(lv));
    const expected=[hidden?'히든':'일반',cl.id,...cl.n,cl.desc,...cl.a.flat(),String(lv),...cl.u.flatMap(v=>[v[0],v[i+1]])];
    assert.deepEqual(row,expected);
  }
}
for(const p of [...SIGNATURE_AUGMENTS,...SIGNATURE_DOMAINS]){
  assert.ok(!ids.has(p.id)&&p.name&&p.summary);
  ids.add(p.id);
  const {classId,level,direction}=p;
  if(p.effectType==='augment'){
    assert.ok(augmentTrigger(classId,level,direction),p.id);
    assert.ok(signatureCooldown(classId,level,direction)>0,p.id);
  }else if(p.effectType==='domain'){
    assert.ok(level===16&&DOMAIN_TIMING.duration>0&&DOMAIN_TIMING.warning<DOMAIN_TIMING.start);
  }else{
    assert.equal(p.effectType,'transcend');
    assert.ok(level===20&&ULTIMATE_RULES.windup>0&&ULTIMATE_RULES.damageScale>0&&ULTIMATE_RULES.interval>0);
  }
}
assert.equal(ids.size,391);
const stats={classes:source.length,normal:source.length-hidden.length,hidden:hidden.length,rows:rows.length,names:source.flatMap(c=>c.n).length,
  augments:SIGNATURE_AUGMENTS.length,domains:SIGNATURE_DOMAINS.length,finishers:SIGNATURE_AUGMENTS.filter(p=>p.level===20).length};
assert.deepEqual(stats,{classes:17,normal:12,hidden:5,rows:119,names:85,augments:357,domains:34,finishers:51});
await mkdir('docs/evidence-v3.3',{recursive:true});
await writeFile('docs/evidence-v3.3/content.json',JSON.stringify(stats,null,2)+'\n');
console.log(stats);
