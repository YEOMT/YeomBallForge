import assert from 'node:assert/strict'
import {SIGNATURE_CLASSES as classes} from '../packages/content/signature-v3.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createArena,stepArena} from '../packages/sim/arena.js';
const ids=Object.keys(classes),k=+process.argv[2];
assert.ok(Number.isInteger(k)&&k>=0&&k<6)
assert.equal(ids.length,36)
assert.deepEqual(ids,["crimson", "frost", "bolt", "mace", "seed", "blade", "portal", "summoner", "crystal", "beam", "cue_master", "scrap_mech", "prism", "gravity", "hourglass", "gomu_pirate", "muhahan", "sig_brawler", "sig_taichi", "sig_rail", "sig_pure_basic", "sig_one_punch", "sig_balloon", "sig_warlord", "sig_golden_spin", "sig_vampire", "sig_bomb_reborn", "sig_current", "sig_dice", "sig_mason", "sig_pendulum", "sig_sporearmor", "sig_twin_shadow", "sig_daldong", "sig_shooter", "sig_rebound"])
console.log('level,x,y,i,seed,reverse,winner,ticks')
for(let x=0;x<36;x++)for(let y=x+1;y<36;y++)for(let i=k;i<12;i+=6){
const level=i<6?20:16
const p=[x,y].map((z,j)=>{const t=(i+(j?x:y))%6;return {...signaturePreset(ids[z],level-1,['abcabc','bcabca','cabcab','aaaaaa','bbbbbb','cccccc'][t]+'abc'[t%3],'ab'[t%2]),id:String(z),name:ids[z]}})
for(let side=0;side<2;side++){
const a=createArena(side?p.slice().reverse():p,{id:'audit',seed:780000+x*1000+y*15+i,mode:'duel',outcomePolicy:'ranking',limitTicks:2400})
while(!a.done)stepArena(a)
assert.ok([String(x),String(y)].includes(a.outcome.winnerId))
console.log([level,x,y,i,780000+x*1000+y*15+i,side,a.outcome.winnerId,a.tick].join(','))
}}
