// Opt-in observations for classroom-v25-browser.mjs. Only instrument local
// Playwright documents. The observer never writes to the room or the canvas.
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';

function observeDraws(){
  const counters=new WeakMap(),proto=CanvasRenderingContext2D.prototype,draw=proto.drawImage;
  proto.drawImage=function(image,...args){
    const result=draw.call(this,image,...args);
    if(image instanceof HTMLImageElement&&image.naturalWidth&&image.src.includes('/assets/ball-v27/')){
      let counts=counters.get(this.canvas);
      if(!counts)counters.set(this.canvas,counts={});
      const filename=image.src.split('/').at(-1);
      counts[filename]=(counts[filename]||0)+1;
    }
    return result;
  };
  window.readArenaDraws=canvas=>counters.get(canvas)||{};
}

export async function liveAudit({host,pupil,peer,room,student,other,report,out}){
  const match=room.ranking.active.get(student.currentMatch);
  assert.equal(other.currentMatch,match.id);
  await mkdir(out,{recursive:true});
  const audit=report.liveVisuals={observations:[],screenshots:[]};
  const expected=['ball_mace_core.png','ball_moon_core.png','ball_mace_part_head.png','ball_mace_part_chain.png'];
  const standings=structuredClone(room.ranking.initialStandings);
  const players=[student,other];
  const balances=()=>players.map(p=>({rating:p.rating,tickets:p.inventory.tickets}));
  const health=()=>pupil.evaluate(async()=>{
    const response=await fetch('/health');
    return response.ok&&(await response.json()).ok;
  });
  let original;
  pupil.on('websocket',socket=>socket.on('framereceived',({payload})=>{
    const packet=JSON.parse(payload);
    if(packet.type==='ack'&&packet.ok&&packet.data?.matchId===match.id&&Array.isArray(packet.data.events))
      original=packet.data;
  }));
  audit.before=balances();
  async function observe(page,stage,takeShot=false){
    const selector=stage==='replay'?'dialog[open] .sf-replay canvas':'.rank-canvas:not([hidden])';
    await page.waitForFunction(({selector,expected})=>{
      const canvas=document.querySelector(selector);
      if(!canvas?.getClientRects().length)return false;
      const counts=window.readArenaDraws(canvas);
      return expected.every(file=>counts[file]>0);
    },{selector,expected},{timeout:8000});
    const data=await page.locator(selector).evaluate(canvas=>({
      draws:window.readArenaDraws(canvas),navigation:performance.getEntriesByType('navigation')[0]?.type,
      viewport:[innerWidth,innerHeight],canvas:[canvas.width,canvas.height]
    }));
    if(stage==='reconnected')assert.equal(data.navigation,'reload');
    if(takeShot){
      await page.screenshot({path:join(out,stage+'.png')});
      audit.screenshots.push(stage+'.png');
    }
    return {stage,...data};
  }
  await pupil.addInitScript(observeDraws);
  await Promise.all([host,pupil,peer].map(p=>p.evaluate(observeDraws)));
  audit.observations.push(...await Promise.all([
    observe(host,'teacher',true),observe(pupil,'student-one'),observe(peer,'student-two')
  ]));
  assert.equal(room.ranking.focus(room.teacher),match.id);
  assert.equal(host.publicState.room.ranking.top10.length,2);
  return {
    async reconnected(){
      audit.observations.push(await observe(pupil,'reconnected',true));
      assert.equal(student.currentMatch,match.id);
      assert.equal(pupil.publicState.me.id,student.id);
      assert.equal(pupil.publicState.me.currentMatch,match.id);
      audit.healthyAfterReconnect=await health();
      assert.equal(audit.healthyAfterReconnect,true);
    },
    settled(){
      assert.equal(match.status,'complete');
      assert.ok(players.some(p=>p.id===match.summary.winnerId));
      assert.deepEqual(room.ranking.initialStandings,standings);
      for(const p of players){
        assert.equal(p.recentMatches[0],match.id);
        assert.equal(p.inventory.slots[0].locked,false);
      }
      const entry=pupil.publicState.me.recentMatches[0];
      assert.equal(entry.matchId,match.id);
      assert.equal(entry.winnerId,match.summary.winnerId);
      assert.equal(entry.finalHash,match.summary.finalHash);
      audit.result={status:match.status,reason:match.summary.reasonCode,ticks:match.summary.durationTicks,
        unchangedInitialRanks:true,matchedOriginalResult:true,unlockedAfterMatch:true};
      audit.settled=balances();
      for(const [i,p] of players.entries()){
        const row=host.publicState.room.ranking.top10.find(row=>row.id===p.id);
        assert.equal(row.rating,p.rating);
        assert.equal(audit.before[i].rating+match.summary.players.find(row=>row.id===p.id).delta,p.rating);
      }
    },
    async replayed(){
      audit.observations.push(await observe(pupil,'replay',true));
      assert.equal(original.finalHash,match.summary.finalHash);
      assert.equal(JSON.stringify(original.events),JSON.stringify(match.events));
      audit.replayEventsInOrder=original.events.length;
      audit.healthyAfterReplay=await health();
      assert.equal(audit.healthyAfterReplay,true);
      audit.afterReplay=balances();
      assert.deepEqual(audit.afterReplay,audit.settled);
      audit.replayDidNotChangeRatingsOrTickets=true;
    },
  };
}
