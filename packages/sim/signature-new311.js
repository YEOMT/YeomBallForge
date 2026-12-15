import {bomb311,bombSnapshot} from './bomb311.js';
import {current311,currentSnapshot} from './current311.js';
import {dice311,diceSnapshot} from './dice311.js';
import {mason311,masonSnapshot} from './mason-walls311.js';
import {pendulum311,pendulumSnapshot} from './pendulum-constraint311.js';
import {sporearmor311,sporearmorSnapshot} from './sporearmor311.js';

// Adapter state stays private. Renderers only get the bounded view of
// the current step, including a target marker when the owner is offscreen.
const adapters=new Map([
  ['sig_bomb_reborn',{run:bomb311,snapshot:bombSnapshot}],
  ['sig_current',{run:current311,snapshot:currentSnapshot}],
  ['sig_dice',{run:dice311,snapshot:diceSnapshot}],
  ['sig_mason',{run:mason311,snapshot:masonSnapshot}],
  ['sig_pendulum',{run:pendulum311,snapshot:pendulumSnapshot}],
  ['sig_sporearmor',{run:sporearmor311,snapshot:sporearmorSnapshot}],
]);
export const sixAdapter=id=>adapters.get(id)?.run;
export const sixSnapshot=b=>b.sig?.adapter&&adapters.get(b.classId)?.snapshot(b);
