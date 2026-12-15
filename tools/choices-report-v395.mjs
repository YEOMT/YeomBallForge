// node tools/choices-report-v395.mjs [source-dir] [output-dir]
// Aggregate counts before forming rates. Paired trials score only the selected hero.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import {SIGNATURE_CLASSES as classes} from '../packages/content/signature-v3.js';

const [src='artifacts/v395',out='docs/evidence-v3.9.5']=process.argv.slice(2);
mkdirSync(out,{recursive:true});
const table=(file)=>{
  const [names,...lines]=readFileSync(file,'utf8').trim().split(/\r?\n/).map(l=>l.split(','));
  return lines.map(values=>Object.fromEntries(names.map((key,i)=>[key,values[i]])));
};
const save=(stem,rows)=>{
  const keys=Object.keys(rows[0]);
  writeFileSync(out+'/'+stem+'.csv',[keys.join(','),...rows.map(r=>keys.map(k=>r[k]).join(','))].join('\n')+'\n');
};
const fixed=n=>+n.toFixed(3);
const risk=r=>r<30||r>=80?'FAIL':r<40||r>=70?'REVIEW':r<=60?'TARGET':'WATCH';
const melee=new Set(['mace','sig_pure_basic','sig_brawler','sig_one_punch','sig_warlord','sig_balloon',
  'sig_taichi','sig_rail','sig_vampire','gomu_pirate','crimson','bolt']);
const cohorts=new Map(),byMode=new Map(),averages=new Map(),matchups=new Map();
const totals=['games','wins','ko','soloKO1','noContact','gap8','secs','hp','enemyHp','warns','diedPending',
  'releases','used','paidCasts','hits','paidGames','damage','heal','burn','wall','contacts','armorStart',
  'armorEnd','slides','cancels','launches','rams','grabs','throws'];
function merge(map,key,data){
  const acc=map.get(key)??{};
  for(const item of totals)acc[item]=(acc[item]??0)+Number(data[item]);
  map.set(key,acc);
}
const key=r=>[r.group,r.id,r.level,r.choice].join();
const key2=r=>[r.id,r.level,r.choice,r.opponent].join();
function compare(newer,older,matcher){
  const original=new Map(older.map(r=>[matcher(r),r]));
  assert.equal(original.size,newer.length);
  return newer.map(r=>{
    const before=original.get(matcher(r));
    assert.equal(r.games,before.games);
    return [r,before];
  });
}
const v394=new Map(table('docs/evidence-v3.9.4/balance/balanced/builds.csv')
  .filter(x=>x.group==='combo').map(x=>[[x.id,x.level,x.pick].join(),x.wins]));
for(const mode of ['main','holdout','paired']){
  const source=(version,ext='')=>table(src+'/'+version+'-'+mode+ext+'.csv');
  const all=compare(source('new'),source('old'),key);
  const expected=mode==='paired'?728:364;
  assert.equal(all.length,expected);
  const rows=[];
  for(const [r,b] of all){
    const {id,level,choice,group}=r;
    assert.equal(+r.games,50);
    if(mode==='main'&&level!=='16')assert.equal(b.wins,v394.get([id,level,choice].join()),'3.9.4 '+key(b));
    rows.push({group,id,level,choice,oldPct:b.pct,oldLo:b.lo,oldHi:b.hi,deltaPP:fixed(r.pct-b.pct),
      flag:risk(+r.pct),...r,...Object.fromEntries(totals.map(k=>['old_'+k,b[k]]))});
    for(const [version,v] of [['old',b],['new',r]]){
      merge(byMode,[mode,version,level].join(),v);
      for(const metric of ['all','domain-'+choice[0],...(choice[1]?['ultimate-'+choice[1]]:[])]){
        merge(averages,[mode,group,id,level,metric,version].join(),v);
      }
    }
  }
  save('balance-choice-'+mode,rows);
  const vs=compare(source('new','-pairs'),source('old','-pairs'),key2);
  assert.equal(vs.length,364*25);
  for(const [r,b] of vs){
    const {id,level,choice,opponent}=r;
    assert.equal(+r.games,mode==='paired'?4:2);
    for(const [version,v] of [['old',b],['new',r]]){
      merge(matchups,[mode,id,level,opponent,version].join(),v);
      for(const cohort of [classes[opponent].hidden?'hidden':'regular',melee.has(opponent)?'contact':'range']){
        merge(cohorts,[mode,id,level,choice,cohort,version].join(),v);
      }
    }
  }
}
function summary(map,names){
  const keys=names.split(',');
  return [...map.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>{
    const values=k.split(','),g=v.games;
    assert.ok(g>0&&Number.isFinite(v.damage)&&v.armorStart===v.armorEnd);
    const pct=fixed(100*v.wins/g);
    return {...Object.fromEntries(keys.map((key,i)=>[key,values[i]])),games:g,wins:v.wins,pct,
      koPct:fixed(100*v.ko/g),soloKO1:v.soloKO1,noContact:v.noContact,gap8:v.gap8,
      meanSec:fixed(v.secs/g),hpPct:fixed(100*v.hp/g),enemyHpPct:fixed(100*v.enemyHp/g),
      casts:v.releases,usedPct:fixed(100*v.used/g),paidPct:fixed(100*v.paidGames/g),
      paidCastPct:v.releases?fixed(100*v.paidCasts/v.releases):'',
      damagePerGame:fixed(v.damage/g),pendingDeaths:v.diedPending,healedPerGame:fixed(v.heal/g),
      armorStarts:v.armorStart,armorEnds:v.armorEnd,burnDamage:fixed(v.burn),
      slides:v.slides,cancels:v.cancels,launches:v.launches,rams:v.rams};
  });
}
save('balance-totals',summary(byMode,'mode,version,level'));
save('balance-averages',summary(averages,'mode,group,id,level,metric,version'));
save('balance-cohorts',summary(cohorts,'mode,id,level,choice,cohort,version'));
save('balance-matchups',summary(matchups,'mode,id,level,opponent,version'));
const findings=new Map();
for(const mode of ['main','holdout','paired']){
  for(const row of table(out+'/balance-choice-'+mode+'.csv')){
    const {id,level,choice,group}=row,k=[id,level,choice].join();
    if(!findings.has(k))findings.set(k,{id,level,choice});
    const r=findings.get(k);
    r['old_'+group]=+row.oldPct;r['new_'+group]=+row.pct;
  }
}
for(const row of findings.values()){
  for(const version of ['old','new']){
    const [main,holdout,a,b]=['main','holdout','0','1'].map(g=>row[version+'_'+g]);
    const rates=[main,holdout,a,b];
    assert.ok(rates.every(Number.isFinite));
    row[version+'_severe']=rates.filter(v=>risk(v)==='FAIL').length;
    const same=(x,y)=>x<30&&y<30||x>=80&&y>=80;
    row[version+'_paired']=same(a,b)?'FAIL':'';
    row[version+'_screen']=same(main,holdout)?'FAIL':'';
    row[version+'_repeat']=rates.filter(v=>v<30).length>1||rates.filter(v=>v>=80).length>1?'FAIL':'';
  }
}
save('balance-review',[...findings.values()]);
console.log('26 classes, 364 choices, 312 original endgame rows, 25 opponents, two seats validated.');
