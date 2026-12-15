// CPU contention fixture only. Does not connect to the classroom.
import {parentPort,threadId} from 'node:worker_threads';
import {createArena,stepArena} from '../packages/sim/arena.js';
import {signaturePreset} from '../packages/content/signature-build.js';
if(parentPort)for(let i=0;;i++){
  const players=['sig_rail','crystal'].map((key,id)=>({
    ...signaturePreset(key,19,'abcabcb','a'),name:key,id:String(id)
  }));
  const match=createArena(players,{seed:953000+i+threadId*100000});
  while(!match.done)stepArena(match);
  parentPort.postMessage(1);
}
