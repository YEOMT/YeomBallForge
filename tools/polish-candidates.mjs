// Run after extracting main@08614d2 packages/ into artifacts/v341/base.
// Only throwaway trees change. Never override balance from a game client.
import {cpSync,readFileSync,writeFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';

const out='artifacts/v341';
const variants={
  bolt108:['bolt',['{summoner:.78','{bolt:1.08,summoner:.78']],
  lead:['bolt',['{summoner:.78','{bolt:1.08,summoner:.78'],["b.aim = Math.atan2(target.y - b.y, target.x - b.x);","const lead=a.sig&&b.classId==='bolt'&&b.level>=14?3/60:0;\n        b.aim = Math.atan2(target.y + target.vy*lead - b.y, target.x + target.vx*lead - b.x);"]],
  bolt110:['bolt',['{summoner:.78','{bolt:1.10,summoner:.78']],
  bolt112:['bolt',['{summoner:.78','{bolt:1.12,summoner:.78']],
  maceA:['mace',["P,21,'head',20,{r:28","P,21,'head',17,{r:31"]],
  maceC:['mace',["P,35,'head',18,{r:28","P,35,'head',16,{r:31"],['P,99,37,{knockback','P,99,37,{life:15,knockback']],
  swarm:['summoner',["center,15,'wisp',18,{delay:17-10*n,r:19","center,16,'wisp',16,{delay:16-10*n,r:19"]],
  giant:['summoner',["C,6,'wisp',22","C,6,'wisp',19"],["C,e,60,'wisp',{homing","C,e,64,'wisp',{delay:6,homing"]],
  flight:['crimson',["'phoenix-flight',b,e,25,29","'phoenix-flight',b,e,25,27"]],
  sun:['crimson',["'sunburst',P,102,68","'sunburst',P,102,63"]]
};
for(const label of process.argv.slice(2)){
 const [job,...pairs]=variants[label];
 const tree=out+'/'+label+'-tree';
 cpSync(out+'/base/packages',tree+'/packages',{recursive:true});
 const file=tree+'/packages/sim/'+(job==='bolt'?'arena':'signature-finishers')+'.js';
 let code=readFileSync(file,'utf8');
 for(const [from,to] of pairs){
   assert.equal(code.split(from).length,2);
   code=code.replace(from,to);
 }
 writeFileSync(file,code);
 for(const mode of job==='bolt'?['fixed','fresh']:['20','20fresh']){
   const run=spawnSync(process.execPath,['tools/clarity-duels.mjs',tree,label+(job==='bolt'&&mode==='fixed'?'':mode),mode,process.env.WORKERS||'5'],
     {env:{...process.env,DUEL_OUT:out,DUEL_JOB:job},stdio:'inherit'});
   assert.equal(run.status,0);
 }
}
