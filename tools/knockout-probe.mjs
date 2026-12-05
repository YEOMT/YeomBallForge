// Small, disclosed natural-combat tuning sample. No fixture activation or HP edits.
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
const root=resolve(process.argv[2]??'.');
const combatTuning=process.argv[3]?JSON.parse(process.argv[3]):undefined;
const {createArena,stepArena}=await import(pathToFileURL(resolve(root,'packages/sim/arena.js')));
const {BALL_CATALOG}=await import(pathToFileURL(resolve(root,'packages/content/balls.js')));
const build=(classId,id)=>{const f=BALL_CATALOG.find(f=>f.classId===classId&&f.level===14);return {...f,id,name:classId,ballId:f.id};};
const subjects=['mace','blade','summoner','chain','portal','symbiote','one_punch','balloon_brawler','flash_draw','tai_chi','sand_regent','infinity_adept','fuse_bomber','beam'];
const opponents=['mace','blade','one_punch','balloon_brawler','sand_regent','infinity_adept'];
const result={root,combatTuning,seeds:[401,402],level:14,rows:[],matches:0,attackKO:0,pressureKO:0,selfKO:0,otherKO:0,time:0,draw:0};
for(const subject of subjects){const row={profile:subject,n:0,wins:0,attackKO:0,ownHits:0,ownUniqueDamage:0,seconds:0};for(const opponent of opponents)for(const seed of result.seeds){if(subject===opponent)continue;
  const a=createArena([build(subject,'a'),build(opponent,'b')],{seed,id:`probe-${subject}-${opponent}-${seed}`,outcomePolicy:'ranking',combatTuning});
  if(combatTuning?.pressure===false)a.pressureTick=Infinity; // Explicit v2.4 laboratory counterfactual only.
  while(!a.done){stepArena(a);for(const e of a.tickEvents)if(e.type==='hit'&&e.sourceId==='a'&&e.damage>0){row.ownHits++;if(e.kind!=='body')row.ownUniqueDamage+=e.damage;}}
  const dead=a.balls.filter(b=>b.hp<=0),pressure=dead.some(b=>b.cause==='pressure'),self=dead.some(b=>b.cause==='self'),ko=dead.length>0&&!pressure&&!self&&dead.every(b=>b.killedById!=null);
  row.n++;row.wins+=a.outcome?.winnerId==='a';row.attackKO+=ko;row.seconds+=a.tick/60;result.matches++;result.attackKO+=ko;result.pressureKO+=pressure;result.selfKO+=!pressure&&self;result.otherKO+=dead.length>0&&!pressure&&!self&&!ko;result.time+=!dead.length;result.draw+=!!a.outcome?.draw;
}row.ownUniqueDamage=Math.round(row.ownUniqueDamage/row.n*10)/10;row.seconds=Math.round(row.seconds/row.n*10)/10;result.rows.push(row);}
console.log(JSON.stringify(result,null,2));
