import {randomInt} from 'node:crypto';
import {LAST_PICK_IDS} from '../../packages/content/last-pick.js';
import {ensure} from '../../packages/protocol/index.js';

const DURATION_MS=15000;

// Use an independent draw for each seat. Reconnecting and pausing only read
// the original offer. The first card is also the advertised timeout default.
function drawThree(){
  const pool=[...LAST_PICK_IDS];
  return Object.freeze(Array.from({length:3},()=>pool.splice(randomInt(pool.length),1)[0]));
}

// Defer just the hand-off from the already settled league / frozen forge to
// the bracket. No arena, match clock or unplayed round exists during the pick.
export function withLastPick(room,now,units,launch){
  if(!room.settings.lastPick||units.length<2)return launch(now);
  const offers=new Map(),automatic=new Map();
  for(const row of units){
    for(const seat of room.duo.enabled?row.seats:[row]){
      const choices=drawThree();
      if(seat.ai)automatic.set(seat.id,choices[0]);
      else offers.set(seat.id,{choices,chosenId:null});
    }
  }
  room.pickRound=new LastPickRound(offers,automatic,launch);
  room.setPhase('LAST_PICK',now,DURATION_MS/1000);
}

class LastPickRound {
  constructor(offers,automatic,launch){
    this.offers=offers;
    this.automatic=automatic;
    this.launch=launch;
    this.selected=0;
  }
  summary(){
    return {total:this.offers.size,selected:this.selected,durationMs:DURATION_MS};
  }
  privateView(id){
    const offer=this.offers.get(id);
    return offer?{lastPick:{...offer}}:{};
  }
  choose(room,player,msg,now){
    const offer=this.offers.get(player.id);
    ensure(!room.paused&&msg.phaseRevision===room.phaseRevision,'현재 선택 단계를 확인하세요.');
    ensure(offer&&!offer.chosenId,'결선에서 한 번만 선택할 수 있습니다.');
    ensure(offer.choices.includes(msg.lastPickId),'제시된 한 수를 선택하세요.');
    offer.chosenId=msg.lastPickId;
    this.selected++;
    if(this.selected===this.offers.size)this.finish(room,now);
    return {lastPickId:offer.chosenId};
  }
  finish(room,now){
    const ids=new Map(this.automatic);
    for(const [id,offer] of this.offers)ids.set(id,offer.chosenId??offer.choices[0]);
    room.lastPickIds=Object.freeze(Object.fromEntries(ids));
    room.pickRound=null;
    this.launch(now);
  }
}

// Apply only to final combat copies. Keep the student's inventory, original
// tournament entry, league records and subsequent rematch free of the buff.
export function finalBuild(room,build){
  const lastPickId=room.lastPickIds?.[build.id];
  return lastPickId?Object.freeze({...build,lastPickId}):build;
}
