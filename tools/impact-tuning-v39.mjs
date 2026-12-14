// Paired local probe. Reset only the new profiles to the appendix's starting
// coefficients first. There are no runtime flags or overrides on the server.
import {SIGNATURE_PROFILES as profiles} from '../packages/content/classes.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createArena,stepArena} from '../packages/sim/arena.js';
import {writeFileSync} from 'node:fs';

const proposal={
  sig_brawler:[1.08,1.08],sig_taichi:[1.10,1.10],sig_rail:[1.12,1.12],sig_bomb:[1.11,1.11],
  sig_one_punch:[1.05,1.05],sig_balloon:[1.08,1.08],sig_warlord:[1.05,1.05]
};
const jobs=Object.keys(proposal),foes=['crimson','beam','summoner','prism','gravity','muhahan',...jobs];
const rows=['mode,classId,level,opponents,games,wins,bodyDamage,skillDamage,damageTaken,meanHpPct'];
for(const mode of ['appendix','candidate']){
  for(const [job,[hp,body]] of Object.entries(proposal)){
    Object.assign(profiles[job],mode==='appendix'?{hpScale:1,bodyPower:1}:{hpScale:hp,bodyPower:body});
  }
  for(const id of jobs)for(const level of [3,9,16,20,22]){
    for(const group of ['old','new']){
      let games=0,wins=0,body=0,skills=0,taken=0,hp=0;
      for(const other of foes.filter(k=>k!==id&&jobs.includes(k)===(group==='new')))
        for(let j=0;j<2;j++)for(let side=0;side<2;side++){
          const pair=side?[other,id]:[id,other],seed=395001+j;
          const a=createArena(pair.map((k,i)=>({id:String(i),name:k,
            ...signaturePreset(k,Math.min(level-1,19),['abc','cba'][j^side^i],j?'b':'a',Math.max(0,level-20))})),{seed});
          while(!a.done){
            stepArena(a);
            for(const e of a.tickEvents)if(e.type==='hit'&&+e.sourceId===side){
              if(e.kind==='body')body+=e.damage;else skills+=e.damage;
            }
          }
          const b=a.balls[side];
          games++;wins+=Number(b.rank===1);taken+=b.maxHp-b.hp;hp+=b.hp/b.maxHp;
        }
      rows.push([mode,id,level,group,games,wins,body.toFixed(1),skills.toFixed(1),taken.toFixed(1),(hp/games*100).toFixed(2)].join(','));
    }
  }
  console.log(mode,rows.length-1);
}
writeFileSync('artifacts/v390/probe.csv',rows.join('\n')+'\n');
