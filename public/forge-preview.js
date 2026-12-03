import {BALL_CATALOG} from './packages/content/balls.js';
import {createDemoArena} from './packages/sim/demo.js';
import {stepArena,arenaSnapshot} from './packages/sim/arena.js';
import {drawEmblem} from './arena.js';

const snapshots=new Map();
// Static, disclosed example of the newly unlocked exterior. It never changes
// the player's pending choice or marks a classroom battle as awakened.
export function paintForgePreview(root,build){
 const canvas=root.querySelector('[data-domain-unlock-preview]');if(!canvas||canvas.dataset.drawn)return;
 const form=BALL_CATALOG.find(b=>b.classId===build.classId&&b.level===17);if(!form)return;
 let ball=snapshots.get(form.id);
 if(!ball){
  const arena=createDemoArena({...form,ballId:form.id},{domain:true,level:18,seed:240018});
  for(let i=0;i<24&&!arena.done;i++)stepArena(arena);
  const frame=arenaSnapshot(arena),actual=frame.balls.find(b=>b.id==='demo');
  if(actual?.awakeningState?.status!=='active')return;
  ball={...actual,previewTick:frame.tick};if(snapshots.size>=12)snapshots.delete(snapshots.keys().next().value);snapshots.set(form.id,ball);
 }
 canvas.dataset.drawn='true';canvas.dataset.previewDomain=ball.awakeningState.domainId;canvas.dataset.previewLevel='18';
 drawEmblem(canvas,ball);
}
