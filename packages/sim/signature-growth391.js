// B only. Attack, normal body damage, elemental and burn multipliers are unchanged.
// Columns unlock at displayed Lv.3 / 6 / 9 / 12 / 15 / 16 / 20. Lv.18
// modifies the active domain only. Prestige retains the Lv.20 coefficient.
const growth={
  sig_brawler:[3.8,5.15,6.7,7.8,8.6,9.25,10.85],
  sig_taichi:[5.9,7.5,9.1,9.6,10.3,10.85,12.996],
  sig_rail:[4.5,5.12,6.93,7.92,8.965,9.79,11.23],
  sig_bomb:[6.3,7.2,8.3,8.7,9.25,9.8,10.45],
  sig_one_punch:[2.6,3.45,4.35,4.65,4.95,5.35,6.44],
  sig_balloon:[3.57,4.5,6,7.4,8.35,8.95,10.45],
  sig_warlord:[2.65,3.5,4.35,4.9,5.45,5.95,6.85],
};
export function contactGain(id,internalLevel){
  const col=internalLevel>=19?6:internalLevel>=15?5:Math.floor((internalLevel+1)/3)-1;
  return growth[id]?.[col]??1;
}

// Additional drive during a real zone or stored charge. Scale the motor's
// speed target only. No target vector, change in heading, extra impulse or hit.
const drive={sig_taichi:1.52,sig_bomb:1.18,sig_one_punch:1.42,sig_warlord:1.38,
  sig_brawler:1.12,sig_balloon:1.15};
export function contactDrive(b,tick){
  const c=b.sig?.adapter;
  if(!c||b.level<15||!drive[b.classId])return 1;
  const s=c.s.state;
  if((s.readyAt??s.ready??0)>tick||s.bombs39?.length||s.punch39||s.grabUntil>=tick)return 1;
  const gain=drive[b.classId]-1;
  // Return an already stored impulse faster. A new charge still needs
  // two physically separate body contacts.
  const strength=b.classId==='sig_taichi'&&!s.stored ? .5:1;
  return 1+gain*strength*(c.s.charged?1:c.zone() ? .65:0);
}
