// Observe the production engine after each complete tick. All damage and
// healing below refer to paid events, never to a predicted envelope.
const PURE='sig_pure_basic',GOLD='sig_golden_spin',VAMP='sig_vampire';
const keys=`games wins ko ticks firstTick noContact firstOver8 gap8 contacts hpShare
 body bodyHits skill skillHits wallHits zoneTicks inZoneTicks ultimateWarnings ultimates
 throws throwRoots ricochets steelContacts steelHits steelDamage steelImpulse spinBodyHits spinBodyDamage spinEchoHits spinEchoDamage
 warnings fangContacts fangHits fangDamage heals healing leechSourceDamage bodyOnlyFailures`.split(/\s+/);
const peaks=['maxObjects','maxFields','maxDamage','maxMatchLeechPct'];
export const totals=()=>Object.fromEntries([...keys,...peaks].map(k=>[k,0]));
export function addTo(s,p){
  for(const k of keys)s[k]+=p[k];
  for(const k of peaks)s[k]=Math.max(s[k],p[k]);
}
function track(b,s){
  return {b,s,job:b.classId,releases:new Map(),fangs:new Map(),paid:new Map(),settled:new Set(),
    body:new Set(),echo:new Set(),healed:0};
}

function watch(t,a){
  const {b,s,job}=t,st=b.sig.state;
  if(!Number.isFinite(b.x+b.y+b.vx+b.vy+b.kx+b.ky+b.hp+b.maxHp)||b.maxHp<=0||
      b.hp<0||b.hp>b.maxHp+1e-6||b.x<b.r-.01||b.y<b.r-.01||
      b.x>a.width-b.r+.01||b.y>a.height-b.r+.01)throw Error('position/HP '+job);
  let p=(st.punch39?1:0)+(st.steel?.length??0),f=0;
  for(const o of a.objects)if(o.owner===b)o.field?f++:p++;
  for(const o of a.sig.objects)if(o.owner===b)o.field?f++:p++;
  s.maxObjects=Math.max(p,s.maxObjects);
  s.maxFields=Math.max(f,s.maxFields);
  if(p>6||f>3)throw Error('objects over budget '+job);
  if(job===PURE&&(p||f||b.sig.zone||b.sig.charged))throw Error('passive spawned objects or a zone');
  const z=b.sig.zone;
  if(z){
    s.zoneTicks++;
    if(b.x>=z.left&&(z.rightClosed?b.x<=z.right:b.x<z.right)&&b.y>=0&&b.y<=z.bottom)s.inZoneTicks++;
  }
}
function unique(set,key){
  if(!key||set.has(key))throw Error('duplicate or absent root '+key);
  set.add(key);
}
function consume(pair,e,kinds){
  if(e.sourceId==null)return;
  const t=pair[+e.sourceId],{job,s}=t;
  const {type,kind:k,damage:d,rootAttackId:root}=e;
  if(job===PURE&&(type==='skill'||type==='shot'||type==='field'||type==='heal'||
      type.startsWith('signature')||type==='hit'&&(k!=='body'||e.abilityId))){
    s.bodyOnlyFailures++;
    throw Error('pure action '+type+' / '+k);
  }
  if(k==='transcend'){
    if(type==='signature-warning')s.ultimateWarnings++;
    if(type==='signature')s.ultimates++;
  }
  if(type==='skill'&&job===GOLD){
    if(k==='steelball-release'){
      s.throws++;
      if(!t.releases.has(root)){s.throwRoots++;t.releases.set(root,{sent:0,hits:0});}
      if(!root||++t.releases.get(root).sent>2)throw Error('excess throws per root');
    }
    if(k==='steelball-wall')s.ricochets++;
  }
  if(type==='skill'&&job===VAMP&&k==='fang-warning'){
    if(t.fangs.has(root)||!root)throw Error('duplicate fang warning');
    s.warnings++;t.fangs.set(root,0);
  }
  if(type==='heal'&&k==='vampire-heal'){
    unique(t.settled,root);
    const paid=t.paid.get(root);
    if(job!==VAMP||!paid||!Number.isFinite(e.healAmount+e.actualDamage)||e.healAmount<=0||
       e.healAmount>e.actualDamage+.11||Math.abs(e.actualDamage-paid)>.11||
       t.b.hp<=0)throw Error('healing without a paid source '+root);
    t.healed+=e.healAmount;
    s.heals++;s.healing+=e.healAmount;s.leechSourceDamage+=e.actualDamage;
  }
  if(type!=='hit')return;
  if(!Number.isFinite(d)||d<0)throw Error('invalid damage');
  if(job===GOLD&&k==='steelball-impact'){
    const pair=t.releases.get(root);
    if(!pair||++pair.hits>pair.sent)throw Error('unreleased or duplicate steelball hit');
    s.steelContacts++;
    if(d>0){
      s.steelHits++;s.steelDamage+=d;
      s.steelImpulse+=Math.abs(e.impulse??0);
      t.paid.set(root,d);
    }
  }
  if(job===GOLD&&k==='spin-echo'){
    unique(t.echo,root);
    if(!t.paid.has(root))throw Error('echo without paid steelball');
    if(d>0){s.spinEchoHits++;s.spinEchoDamage+=d;}
  }
  if(job===GOLD&&k==='spin-body-hit'){
    unique(t.body,root);
    if(d>0){s.spinBodyHits++;s.spinBodyDamage+=d;}
  }
  if(job===VAMP&&k==='fang-impact'){
    if(t.fangs.get(root)!==0)throw Error('duplicate or unwarned bite');
    t.fangs.set(root,1);s.fangContacts++;
    if(d>0){s.fangHits++;s.fangDamage+=d;t.paid.set(root,d);}
  }
  if(!d)return;
  if(k==='body'){s.body+=d;s.bodyHits++;}
  else{s.skill+=d;s.skillHits++;}
  if(k==='wallslam')s.wallHits++;
  s.maxDamage=Math.max(s.maxDamage,d);
  const key=job+','+k;
  if(!kinds.has(key))kinds.set(key,{hits:0,damage:0});
  const slot=kinds.get(key);
  slot.hits++;slot.damage+=d;
}
export function play(a,stepArena,stats,timer,kinds){
  const pair=a.balls.map((b,j)=>track(b,stats[j]));
  let first=0,prev=0,longest=0,contacts=0;
  while(!a.done){
    const started=performance.now();
    stepArena(a);
    const us=(performance.now()-started)*1000;
    timer.hist[Math.min(Math.floor(us),10000)]++;timer.us+=us;timer.ticks++;
    timer.maxEvents=Math.max(timer.maxEvents,a.tickEvents.length);
    if(a.eventOverflow||a.tick>2400)throw Error('event/tick overflow');
    if(a.impact.last>prev){
      contacts++;if(!first)first=a.impact.last;
      longest=Math.max(longest,a.impact.last-prev);prev=a.impact.last;
    }
    watch(pair[0],a);watch(pair[1],a);
    for(const e of a.tickEvents)consume(pair,e,kinds);
  }
  if(!['0','1'].includes(a.outcome?.winnerId))throw Error('invalid winner');
  for(const {b,s,healed} of pair){
    s.games++;s.wins+=Number(b.id===a.outcome.winnerId);
    s.ko+=Number(pair.some(t=>t.b.hp===0));
    s.ticks+=a.tick;s.firstTick+=first;s.noContact+=Number(!first);
    s.contacts+=contacts;s.firstOver8+=Number((first||a.tick)>=480);
    s.gap8+=Number(Math.max(longest,a.tick-prev)>=480);
    s.hpShare+=b.hp/b.maxHp;
    s.maxMatchLeechPct=Math.max(s.maxMatchLeechPct,100*healed/b.maxHp);
  }
}
