// Real clock, no advance command. Two Chromium pupils plus 28 socket peers.
// PLAYWRIGHT_MODULE and PLAYWRIGHT_BROWSERS_PATH match classroom-v25-browser.mjs.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdir, writeFile} from 'node:fs/promises';
import {setTimeout as sleep} from 'node:timers/promises';
import {pathToFileURL} from 'node:url';
import {createGameServer} from '../apps/server/index.js';
import {TestPeer} from './ws-client.js';
import {studentPacketIssues} from './load-audit-v25.mjs';

const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const out=process.env.IMPACT_OUT||'artifacts/final-impact26-clock';
await mkdir(out,{recursive:true});
const report={phases:[],errors:[],checks:[],screenshots:[],packets:0};
const peers=[];
const password='local-impact-check';
const app=createGameServer({password,production:false,origins:[]});
app.server.listen(0,'127.0.0.1');
await once(app.server,'listening');
const origin='http://127.0.0.1:'+app.server.address().port;
const ws=origin.replace('http:','ws:')+'/ws';
const browser=await chromium.launch({headless:true});
async function until(predicate,timeout=10000){
  const end=performance.now()+timeout;
  while(!predicate()){
    if(performance.now()>end)throw Error('Timeout: '+predicate);
    await sleep(20);
  }
}
function audit(packet,viewer){
  if(!['state','battle'].includes(packet.type))return;
  report.packets++;
  report.errors.push(...studentPacketIssues(packet,viewer));
  const final=(packet.battle??packet.room?.battle)?.finalArena;
  if(final && (!final.balls.some(b=>b.id===viewer)||packet.type!=='state'))report.errors.push('foreign or unreliable final');
}
async function page(width,height,code){
  const p=await browser.newPage({viewport:{width,height}});
  p.setDefaultTimeout(12000);
  p.on('pageerror',e=>report.errors.push(e.message));
  p.on('response',r=>{if(r.status()>=400)report.errors.push(r.status()+' '+new URL(r.url()).pathname);});
  p.finals=[];
  p.on('websocket',socket=>socket.on('framereceived',({payload})=>{
    const msg=JSON.parse(payload);
    if(msg.type==='state'){
      p.state=msg;
      p.id??=msg.me.id;
      if(msg.room.battle?.finalArena)p.finals.push(msg.room.battle.finalArena);
    }
    if(code)audit(msg,p.id);
  }));
  await p.goto(code?origin+'/?code='+code:origin);
  return p;
}
async function shot(p,name){
  const file=name+'.png';
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,name);
  await p.screenshot({path:out+'/'+file});
  report.screenshots.push(file);
}
const act=(p,id)=>p.locator('[data-action="'+id+'"]').first().click();
const tab=(p,id)=>p.locator('.rank-tabs [data-value="'+id+'"]').click();
const submit=p=>p.locator('.entry-form [type=submit]').click();
try{
  const host=await page(1920,1080);
  await host.locator('[data-open=create]').click();
  await host.locator('[name=password]').fill(password);
  await submit(host);
  const code=(await host.locator('.sf-code').innerText()).replace(/\s/g,'');
  const room=app.rooms.get(code);
  const old=await TestPeer.connect(ws);
  try{await assert.rejects(old.send('join',{code,name:'이전버전',combatVersion:'2.5.0'}),/새로고침/);}
  finally{old.disconnect();}
  report.checks.push('2.5.0 rejected with refresh prompt');
  const a=await page(360,800,code),b=await page(1024,768,code);
  for(const [p,name] of [[a,'하늘'],[b,'유진']]){
    await p.locator('[name=name]').fill(name);
    await submit(p);
    await p.locator('.sf-lobby-name').waitFor();
  }
  for(let i=0;i<28;i++){
    const peer=await TestPeer.connect(ws);
    peers.push(peer);
    peer.ws.on('message',raw=>audit(JSON.parse(raw),peer.state?.me.id));
    await peer.send('join',{code,name:'연습'+(i+1)});
  }
  const all=[...room.students.values()];
  assert.equal(all.length,30);
  const student=room.students.get(a.id);
  await act(host,'start');
  const recordPhase=async phase=>{
    await until(()=>[host,a,b,...peers].every(p=>p.state?.room.phase===phase),66000);
    const r=room.ranking;
    report.phases.push({phase,observedMs:r.clockMs,deadline:r.phaseEndAt,seededAt:r.seededAt});
    console.log('31 sessions',report.phases.at(-1));
  };
  await recordPhase('QUIZ');
  assert.equal(room.ranking.phaseEndAt,60000);
  assert.ok(all.every(s=>s.inventory.tickets===10&&s.initialQuestionCount===40));
  await a.locator('[data-action=rankAnswer][data-value="'+student.rankingQuestion.correctAnswer.id+'"]').click();
  await until(()=>student.inventory.tickets===12);
  await shot(a,'quiz-phone');
  await recordPhase('FORGE');
  assert.equal(room.ranking.phaseEndAt,120000);
  assert.equal(room.ranking.seeded,false);
  await a.locator('[data-action=enhance]').first().waitFor();
  await Promise.all([shot(a,'forge-phone'),shot(host,'forge-host'),shot(b,'forge-tablet')]);
  await act(a,'enhance');
  await until(()=>student.inventory.tickets===11);
  await recordPhase('ACTIVE');
  const r=room.ranking;
  assert.equal(r.seededAt,120000);
  assert.equal(r.initialStandings.length,30);
  assert.equal(new Set(r.initialStandings.map(s=>s.id)).size,30);
  assert.equal(host.state.room.ranking.initialStandings.length,30);
  assert.ok([a,b,...peers].every(p=>p.state.room.ranking.top10.length===10));
  assert.equal(student.inventory.tickets,11);
  const standings=structuredClone(r.initialStandings);
  report.checks.push('60s quiz + 60s forge, 10 + 2 - 1 tickets, 30 unique initial ranks');
  await shot(host,'seed-host');
  await tab(a,'live');await tab(b,'live');
  await act(a,'queue');await act(b,'queue');
  await until(()=>student.currentMatch,20000);
  const match=r.active.get(student.currentMatch);
  assert.deepEqual([match.arena.width,match.arena.height,...match.arena.balls.map(x=>x.r)],[232,232,17,17]);
  for(const p of [a,host,b])await p.locator('.rank-canvas:visible').waitFor();
  await tab(b,'quiz');
  await b.locator('.sf-quiz').waitFor();
  await sleep(2300);
  await Promise.all([shot(a,'live-phone'),shot(host,'live-host')]);
  await until(()=>!student.currentMatch,44000);
  const ended=performance.now();
  assert.equal(match.status,'complete');
  assert.equal(student.inventory.slots[0].locked,false);
  await until(()=>[a,b,host].every(p=>p.finals.length===1));
  assert.ok([a,b,host].every(p=>p.finals[0].outcome.winnerId===match.summary.winnerId));
  assert.equal(await b.locator('.sf-quiz').isVisible(),true);
  assert.equal(await b.locator('.rank-canvas:visible').count(),0);
  await sleep(Math.max(0,570-(performance.now()-ended)));
  await shot(host,'finish-host');
  await sleep(Math.max(0,1850-(performance.now()-ended)));
  await Promise.all([shot(a,'winner-phone'),shot(host,'winner-host'),shot(b,'quiz-undisturbed')]);
  for(const p of [host,a])assert.equal(await p.locator('.rank-canvas:visible').count(),1);
  await a.locator('.rank-result-moment').waitFor();
  const releaseMs=Math.round(performance.now()-ended);
  assert.ok(releaseMs>=4300&&releaseMs<6500);
  await host.locator('.rank-canvas').waitFor({state:'hidden'});
  assert.ok([a,b,host].every(p=>p.finals.length===1));
  assert.deepEqual(r.initialStandings,standings);
  assert.equal(r.pendingEndings.size,0);
  report.match={reason:match.summary.reasonCode,ticks:match.arena.tick,releaseMs};
  report.checks.push('live server duel, immediate settlement, single ending, other pupil stays on quiz, rankings retained');
  assert.deepEqual(report.errors,[]);
  report.pass=true;
}finally{
  await browser.close();
  for(const p of peers)p.disconnect();
  await app.close();
  await writeFile(out+'/report.json',JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report));
}
