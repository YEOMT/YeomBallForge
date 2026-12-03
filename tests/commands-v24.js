import {forgeQuote} from '../packages/content/forge.js';
// Existing scenario fixtures construct an explicit current quote/identity just
// as a newly rendered button does. Stale/missing payload tests bypass this helper.
export function commandFields(player,type,fields={}){
  const inv=player.inventory??player.state?.me.inventory;
  const slotId=fields.slotId??inv?.selectedSlotId??0;
  const build=inv?.slots[slotId]??player.build??player.state?.me;
  if(type==='enhance'&&build)return {protect:false,quote:forgeQuote(build,fields.protect===true),...fields};
  if((type==='queue'||type==='selectBattleSlot')&&build)return {slotId,instanceId:build.instanceId,buildRevision:build.revision,...fields};
  return fields;
}
