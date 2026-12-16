// A request only changes state. The existing room timer owns all extra steps.
// Never grant a packet-triggered tick an additional simulation budget.
export function skipBudget(accelerate){
  const until=performance.now()+8;
  let left=accelerate?120:0;
  return ()=>left-->0&&performance.now()<until;
}
