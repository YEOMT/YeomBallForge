// Read-only instrumentation for both the 3.9.0 and 3.9.1 server engines.
// Only event IDs, timing and post-solver state are examined. No synthetic hits.
const special=new Set(['brawler-start','taichi-release','rail-slide','bomb-spawn','punch-contact','balloon-contact','grab-start']);
const legacy=new Set(['skill','signature','shot','field','signature-spawn']);
const keys=`games wins ko ticks firstTick noContact firstOver8 gap8 contacts near far wall body
 skill damageTaken bodyHits skillHits ready casts connected skillRoots reflections shields ultimateReady ultimates
 ultDamage domainDamage inZoneTicks activeTicks railLaunch railHit railDamage railWall railWallHit railWaitTicks
 bombSpawns blasts blastHit retakes returned returnedDamage bombX bombY stores expired returnedQi qiTicks
 counters wallHits grabTicks fistSwings fistHits timeout
 auditedRoots bodyAllocated bodySpent skillAllocated skillSpent rawBeforeModifiers rawAfterModifiers actualHpLost
 actualSkillLoss dealtSkill rootCapped`.split(/\s+/);
export function totals(){
  return {...Object.fromEntries(keys.map(k=>[k,0])),maxObjects:0,maxFields:0,maxSingle:0};
}
export function addTo(s,part){
  for(const key of keys)s[key]+=part[key];
  for(const key of ['maxObjects','maxFields','maxSingle'])s[key]=Math.max(s[key],part[key]);
}
function track(b,total){
  return {b,s:total,extra:b.classId.startsWith('sig_'),ready:false,warning:0,qi:0,
    roots:new Set(),paid:new Set(),walls:new Set(),objects:new Set(),grab:0,rail:0,bank:false};
}
function watch(t,a,j){
  const {s,b}=t,st=b.sig.state;
  if(!Number.isFinite(b.x+b.y+b.hp+b.vx+b.vy+b.kx+b.ky)||b.hp<0||
      b.x<b.r-.01||b.y<b.r-.01||b.x>a.width-b.r+.01||b.y>a.height-b.r+.01)
    throw Error('position or health limit');
  let p=(st.bombs39?.length??0)+(st.punch39?1:0),f=0;
  for(const o of a.objects)if(o.owner===b)o.field?f++:p++;
  for(const o of a.sig.objects)if(o.owner===b)o.field?f++:p++;
  if(p>s.maxObjects)s.maxObjects=p;
  if(f>s.maxFields)s.maxFields=f;
  if(p>6||f>3)throw Error('projectile or field limit');
  const z=b.sig.zone;
  if(z){
    s.activeTicks++;
    if(b.x>=z.left&&(z.rightClosed?b.x<=z.right:b.x<z.right)&&b.y>=0&&b.y<=z.bottom)s.inZoneTicks++;
  }
  if(t.warning===a.tick)s.ultimateReady++;
  if(!t.extra)return;
  // A ready window starts once per natural cooldown, including one available
  // on the exact cast tick; no artificial retries are counted during the wait.
  if(!t.ready&&(t.next??0)<=a.tick){s.ready++;t.ready=true;}
  if(!t.ready)t.next=st.readyAt??st.ready;
  if(t.qi&&(!st.stored||st.stored.born!==t.qi)&&!a.done&&
    !a.tickEvents.some(e=>+e.sourceId===j&&e.kind==='taichi-release')){
    s.expired++;t.qi=0;
  }
}
function consume(a,trackers,e,kinds){
  if(e.sourceId==null)return;
  const t=trackers[+e.sourceId],{b,s}=t,st=b.sig.state;
  const k=e.kind,root=e.rootAttackId,tick=a.tick;
  if(k==='transcend'){
    if(e.type==='signature-warning')t.warning=e.from;
    if(e.type==='signature')s.ultimates++;
  }
  if((t.extra?e.type==='skill'&&special.has(k):legacy.has(e.type))&&!t.roots.has(root)){
    t.roots.add(root);
    s.casts++;
    if(t.extra){t.ready=false;t.next=st.readyAt??st.ready;}
  }
  if(e.type==='skill'){
    switch(k){
      case 'rail-launch': t.rail=tick;t.bank=false;s.railLaunch++;break;
      case 'bomb-spawn': s.bombSpawns++;break;
      case 'bomb-retake': s.retakes++;break;
      case 'bomb-explode':
        if(t.objects.has(e.objectId))throw Error('bomb detonated twice');
        t.objects.add(e.objectId);s.blasts++;s.bombX+=e.x;s.bombY+=e.y;break;
      case 'taichi-store': t.qi=tick;s.stores++;break;
      case 'taichi-release':
        if(t.qi){s.qiTicks+=tick-t.qi;s.returnedQi++;t.qi=0;}
        break;
      case 'grab-start': t.grab=tick;break;
      case 'grab-release':case 'grab-cancel':
        if(t.grab){
          if(tick-t.grab>18)throw Error('grab duration');
          s.grabTicks+=tick-t.grab;t.grab=0;
        }break;
    }
  }
  if(e.type==='wall'&&t.rail&&tick>t.rail&&!t.bank){t.bank=true;s.railWall++;}
  if(e.type!=='hit')return;
  const receiver=trackers[+e.targetId];
  if(e.blocked>0)receiver.s.shields+=e.blocked;
  if(e.reflected)s.reflections++;
  if(!Number.isFinite(e.damage)||e.damage<0)throw Error('invalid damage');
  if(k==='rail-ram'){
    s.railHit++;s.railDamage+=e.damage;if(t.bank)s.railWallHit++;
    if(t.rail)s.railWaitTicks+=tick-t.rail;t.rail=0;
  }else if(k==='bomb-blast'){
    // A reflected bomb keeps its creator's attack and fuse. Damage, however,
    // belongs to the new owner. Explosion success is measured by creator.
    const creator=trackers[+e.creatorId];
    creator.s.blastHit++;
    if(e.sourceId!==e.creatorId){creator.s.returned++;creator.s.returnedDamage+=e.damage;}
  }else if(k==='taichi-counter')s.counters++;
  else if(k==='brawler-fist')s.fistHits++;
  if(e.damage===0)return;
  const d=e.damage,other=receiver.b;
  const kindKey=b.classId+','+k;
  let v=kinds.get(kindKey);
  if(!v){v={hits:0,damage:0};kinds.set(kindKey,v);}
  v.hits++;v.damage+=d;
  if(d>s.maxSingle)s.maxSingle=d;
  if(e.abilityId?.includes(':20:'))s.ultDamage+=d;
  if(e.domainId||e.abilityId?.includes(':domain:'))s.domainDamage+=d;
  if(k==='wallslam'){
    s.wall+=d;s.wallHits++;
    if(t.extra){
      if(t.walls.has(root))throw Error('duplicate wall follow-up');
      t.walls.add(root);
    }
  }else if((b.x-other.x)**2+(b.y-other.y)**2<=(b.r+other.r+17)**2)s.near+=d;
  else s.far+=d;
  if(k==='body'){s.bodyHits++;s.body+=d;}
  else{
    s.skillHits++;s.skill+=d;t.paid.add(root);
  }
}
function hand(t,prior,index){
  const current=prior??t.b.sig.state.punch39;
  if(current&&current.index>index)t.s.fistSwings++;
}
// Version 10 exposes a local-only per-hit ledger. Accumulate budgets once
// per root, even for twins. Reflecting the bomb transfers the damage tally
// (dealtSkill), not the original creator's budget or attempt count.
function ledger(players){
  const roots=new Map();
  return row=>{
    const {id,bodySpent,skillSpent,bodyAllocated,skillAllocated,actualHpLost,rawBeforeModifiers,rawAfterModifiers}=row;
    const owner=players.find(t=>t.roots.has(id))??players[+row.source];
    let r=roots.get(id);
    if(!r){
      const s=owner.s;
      s.auditedRoots++;s.bodyAllocated+=bodyAllocated;s.skillAllocated+=skillAllocated;
      roots.set(id,r={s,body:0,skill:0,before:0});
    }
    const s=r.s;
    // Simultaneous hits are applied target by target, which may differ from
    // the order in which the two bomb allocations were reserved.
    const body=Math.max(0,bodySpent-r.body),skill=Math.max(0,skillSpent-r.skill);
    r.body+=body;r.skill+=skill;r.before+=rawBeforeModifiers;
    if(!Number.isFinite(r.before+actualHpLost+rawAfterModifiers)||r.body>bodyAllocated+1e-6||
       r.skill>skillAllocated+1e-6||r.before>row.limit+1e-6)throw Error('budget exceeded '+id);
    s.bodySpent+=body;s.skillSpent+=skill;
    s.rawBeforeModifiers+=rawBeforeModifiers;s.rawAfterModifiers+=rawAfterModifiers;
    s.actualHpLost+=actualHpLost;s.rootCapped+=Number(row.rootCapped);
    // For a fused direct strike, attribute its single post-defense loss
    // pro rata to H0 and B. Non-fused hits have one or the other.
    const portion=rawBeforeModifiers?actualHpLost*Math.max(0,1-body/rawBeforeModifiers):0;
    s.actualSkillLoss+=portion;players[+row.source].s.dealtSkill+=portion;
  };
}
export function play(a,stepArena,totals,timing,kinds){
  const t0=track(a.balls[0],totals[0]),t1=track(a.balls[1],totals[1]),ts=[t0,t1];
  if(a.expansion&&a.abilityRevision>=10)a.traceContactDamage=ledger(ts);
  let first=0,prev=0,longest=0,count=0;
  while(!a.done){
    const p0=t0.b.sig.state.punch39,p1=t1.b.sig.state.punch39;
    const i0=p0?.index??0,i1=p1?.index??0;
    const now=performance.now();
    stepArena(a);
    const us=(performance.now()-now)*1000;
    timing.hist[Math.min(Math.floor(us),10000)]++;timing.us+=us;timing.ticks++;
    if(a.tickEvents.length>timing.maxEvents)timing.maxEvents=a.tickEvents.length;
    if(a.eventOverflow||a.tick>2400)throw Error('event/tick limit');
    const hit=a.impact.last;
    if(hit>prev){
      count++;if(!first)first=hit;
      longest=Math.max(longest,hit-prev);prev=hit;
    }
    watch(t0,a,0);watch(t1,a,1);
    for(const e of a.tickEvents)consume(a,ts,e,kinds);
    if(t0.rail&&!t0.b.sig.state.rail39)t0.rail=0;
    if(t1.rail&&!t1.b.sig.state.rail39)t1.rail=0;
    hand(t0,p0,i0);hand(t1,p1,i1);
  }
  if(!['0','1'].includes(a.outcome?.winnerId))throw Error('missing result');
  const ko=t0.b.hp===0||t1.b.hp===0;
  for(const {b,s,roots,paid} of ts){
    s.games++;s.wins+=Number(b.id===a.outcome.winnerId);s.ko+=Number(ko);s.timeout+=Number(!ko);
    s.ticks+=a.tick;s.firstTick+=first;s.noContact+=Number(!first);
    s.contacts+=count;s.firstOver8+=Number((first||a.tick)>=480);
    s.gap8+=Number(Math.max(longest,a.tick-prev)>=480);
    s.damageTaken+=b.maxHp-b.hp;
    s.skillRoots+=paid.size;
    for(const id of roots)if(paid.has(id))s.connected++;
  }
}
