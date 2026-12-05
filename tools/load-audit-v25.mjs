import assert from 'node:assert/strict';

// Test-harness checks only. Never sanitizes or changes a production packet.
export function studentPacketIssues(packet,studentId,{v25=true}={}){
  const issues=[],state=packet.type==='state',battle=state?packet.room?.battle:packet.type==='battle'?packet.battle:null;
  if(state){
    if(studentId&&packet.me?.id!==studentId)issues.push('foreign-me');
    if(packet.me?.role!=='student')issues.push('student-role');
    if(Object.hasOwn(packet.me??{},'token'))issues.push('state-token');
    for(const p of packet.room?.players??[])if(['tickets','inventory','quizLedger','token','initialBuilds','initialCorrect','correct'].some(k=>Object.hasOwn(p,k)))issues.push('private-roster');
    if(Object.hasOwn(packet.room?.ranking??{},'featured'))issues.push('teacher-featured');
    if(v25&&Object.hasOwn(packet.room?.ranking??{},'initialStandings'))issues.push('teacher-initial-roster');
    if(packet.me?.question&&['correctAnswer','correctAnswerId','correctId','explanation'].some(k=>Object.hasOwn(packet.me.question,k)))issues.push('unsubmitted-answer');
    if(studentId)for(const b of [...(packet.me?.inventory?.slots??[]),...(packet.me?.initialBuilds??[])])if(b?.instanceId&&!b.instanceId.startsWith(studentId+'-'))issues.push('foreign-inventory');
  }
  if(battle?.arenas?.length){
    if(battle.arenas.length!==1)issues.push('multiple-arenas');
    if(studentId&&battle.arenas.some(a=>!a.balls?.some(b=>b.id===studentId)))issues.push('foreign-arena');
  }
  return issues;
}

export function eventSequenceAudit(match){
  let previous=0,missing=0,duplicate=0,outOfOrder=0;const seen=new Set();
  for(const e of match.events){
    if(!Number.isInteger(e.seq)||e.seq<1){outOfOrder++;continue;}
    if(seen.has(e.seq))duplicate++;else seen.add(e.seq);
    if(e.seq<previous)outOfOrder++;
    if(e.seq>previous+1)missing+=e.seq-previous-1;
    previous=Math.max(previous,e.seq);
  }
  missing+=Math.max(0,match.arena.seq-previous);
  const tailMismatch=previous!==match.lastSeq||match.lastSeq!==match.arena.seq;
  return {events:match.events.length,missing,duplicate,outOfOrder,tailMismatch,lastSeq:previous,arenaSeq:match.arena.seq};
}

export class ActiveTickAudit{
  constructor(){this.raw=[];this.worked=[];this.calls=0;this.zeroArenaStepCalls=0;this.arenaSteps=0;this.roomSteps=0;}
  observe(ranking,invoke){
    if(ranking.room.paused||!['ACTIVE','DRAINING'].includes(ranking.room.phase))return invoke();
    // Retain arena references across settle(), which removes completed matches
    // from active. A room-clock step with no arena advancement is not sim work.
    const before=[...ranking.active.values()].map(m=>[m.arena,m.arena.tick]),roomTick=ranking.metrics.ticks;
    const result=invoke(),batch=ranking.metrics.tickMs.at(-1);
    const steps=before.reduce((n,[arena,tick])=>n+arena.tick-tick,0);
    assert.ok(Number.isFinite(batch)&&Number.isInteger(steps)&&steps>=0);
    this.calls++;this.raw.push(batch);this.roomSteps+=ranking.metrics.ticks-roomTick;this.arenaSteps+=steps;
    if(steps>0)this.worked.push(batch);else this.zeroArenaStepCalls++;
    return result;
  }
  summary(){return {calls:this.calls,zeroArenaStepCalls:this.zeroArenaStepCalls,nonemptyCalls:this.worked.length,arenaSteps:this.arenaSteps,roomSteps:this.roomSteps};}
}

export class LoadLedgerAudit{
  constructor({minimumWinnerPoint=1}={}){this.rows=new Map();this.minimumWinnerPoint=minimumWinnerPoint;}
  key(runId,id){return runId+':'+id;}
  register(room){
    for(const p of room.active()){
      const key=this.key(room.runId,p.id);if(this.rows.has(key))continue;
      assert.equal(p.inventory.tickets,10,'new run must fund each inventory once');
      const rating=p.initialRating??1000;assert.equal(p.rating,rating);
      this.rows.set(key,{runId:room.runId,id:p.id,initialTickets:10,awarded:0,spent:0,expectedTickets:10,walletChecks:0,initialRating:rating,expectedRating:rating,ratingDelta:0,settlements:0});
    }
  }
  capture(room,p,type,fields){
    if(!p?.inventory)return null;
    const row=this.rows.get(this.key(room.runId,p.id));if(!row)return null;
    return {row,type,cost:type==='enhance'?fields.quote?.totalCost:0,
      award:type==='answer'&&p.rankingQuestion?.correctAnswer.id===fields.answerId?2:0};
  }
  observe(p,entry,response){
    if(!entry)return;const {row,type,cost,award}=entry;
    if(type==='answer'){assert.equal(response.awarded,award,'answer reward differs from the submitted answer');row.awarded+=award;row.expectedTickets+=award;}
    if(type==='enhance'){assert.ok(Number.isInteger(cost)&&cost>0);assert.equal(response.ticketCost,cost,'forge charge differs from accepted quote');row.spent+=cost;row.expectedTickets-=cost;}
    row.walletChecks++;assert.equal(p.inventory.tickets,row.expectedTickets,'wallet differs from independent command ledger');
    if(response?.walletAfter)assert.equal(response.walletAfter.tickets,row.expectedTickets);
  }
  settle(room,match){
    const s=match.summary;assert.equal(s.players.reduce((n,p)=>n+p.delta,0),0);
    for(const p of s.players){
      const row=this.rows.get(this.key(room.runId,p.id));assert.ok(row);
      assert.equal(p.ratingBefore,row.expectedRating,'settlement must begin at prior audited rating');
      assert.equal(p.ratingAfter,p.ratingBefore+p.delta,'settled score arithmetic');
      if(s.status==='void')assert.equal(p.delta,0);
      else if(!s.draw)assert.ok(p.id===s.winnerId?p.delta>=this.minimumWinnerPoint:p.delta<=-this.minimumWinnerPoint,'winner/loser score direction');
      row.ratingDelta+=p.delta;row.expectedRating+=p.delta;row.settlements++;
      assert.equal(room.students.get(p.id).rating,row.expectedRating,'rating must be applied exactly once');
    }
  }
  check(room){
    for(const p of room.active()){
      const row=this.rows.get(this.key(room.runId,p.id));if(!row)continue;
      assert.equal(p.inventory.tickets,row.expectedTickets);assert.equal(p.rating,row.expectedRating);
    }
  }
  snapshot(){return [...this.rows.values()].map(r=>({...r}));}
}
