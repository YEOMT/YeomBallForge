// Local only. Real classroom sockets, preset Lv.19 / deterministic success,
// then an isolated presentation clock over snapshots from the same engine.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {once} from 'node:events';
import {setTimeout as wait} from 'node:timers/promises';
import {pathToFileURL} from 'node:url';
import {createGameServer} from '../apps/server/index.js';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {signaturePreset,signatureRef} from '../packages/content/signature-build.js';
import {SIGNATURE_HANDSHAKE as meta} from '../packages/protocol/index.js';
import {TestPeer} from './ws-client.js';

const engine=process.argv[2]||'chromium',out=process.argv[3]||'docs/evidence-v3.9.3/tests/browser';
const pw=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const password=randomUUID(),game=createGameServer({production:false,origins:[],password});
const pure='sig_pure_basic',jobs=['sig_brawler','sig_taichi','sig_rail','sig_one_punch'];
const phrase='상시 저지불가: 피해는 받지만 상대 공격에 밀리거나 경직되지 않음';
await mkdir(out,{recursive:true});
const browser=await pw[engine].launch({headless:true,executablePath:engine==='chromium'?process.env.CHROME_PATH:undefined});
game.server.listen(0,'127.0.0.1');await once(game.server,'listening');
const base='http://127.0.0.1:'+game.server.address().port+'/',ws=base.replace('http:','ws:')+'ws';
const report={engine,version:browser.version(),layouts:[],duels:[],errors:[]};
const dimensions=[[360,800],[390,844],[844,390],[1024,768],[1366,768],[1920,1080]];
const shot=async(p,name)=>p.screenshot({path:out+'/'+engine+'-'+name+'.png',scale:'css',animations:'disabled'});
async function page(width,height,path=''){
  const p=await browser.newPage({viewport:{width,height},deviceScaleFactor:width<900?2:1,
    isMobile:width<900,hasTouch:width<=1024,serviceWorkers:'block'});
  p.setDefaultTimeout(18000);
  p.on('pageerror',e=>report.errors.push(e.message.slice(0,200)));
  p.on('response',r=>{if(r.status()>=400)report.errors.push(r.status()+' '+new URL(r.url()).pathname);});
  await p.addInitScript(()=>localStorage.setItem('ballforge-prefs',JSON.stringify({music:false,sound:false})));
  await p.goto(base+path);return p;
}
async function until(fn,label,ms=14000){
  const end=Date.now()+ms;
  while(!fn()){assert.ok(Date.now()<end,label);await wait(25);}
}
async function student(){
  const teacher=await TestPeer.connect(ws),other=await TestPeer.connect(ws);
  const {code}=await teacher.send('create',{...meta,password});
  await other.send('join',{...meta,name:'레일',code});
  const room=game.rooms.get(code),p=await page(360,800,'?code='+code);
  const act=key=>p.locator('[data-action="'+key+'"]:visible').first();
  await p.locator('.entry-form [name=name]').fill('한빛');
  await p.locator('.entry-form [type=submit]').click();
  await until(()=>room.active().length===2,'join');
  await teacher.send('start');await teacher.until(peer=>peer.state.room.phase==='QUIZ');
  const [rail,me]=room.active();
  Object.assign(me.inventory.slots[0],signaturePreset(pure,18,'abc','b'));
  Object.assign(rail.inventory.slots[0],signaturePreset('sig_rail',19,'abc','b'));
  const draws=[.001,.95];room.signatureDraw=()=>draws.shift();
  const tickets=me.inventory.tickets;
  await teacher.send('advance',{confirm:true});
  await act('protectedEnhance').tap();
  const choices=p.locator('[data-decision="finisher"] [data-action="sigPreview"]');
  await choices.first().waitFor();
  assert.equal(await choices.count(),3);
  for(const text of await choices.allTextContents())assert.ok(text.includes(phrase)&&text.includes('초월 시전 없음'));
  await p.evaluate(()=>document.fonts.ready);
  for(const [width,height] of dimensions){
    await p.setViewportSize({width,height});
    const boxes=await choices.evaluateAll(async nodes=>{
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
      return nodes.map(node=>{
        node.scrollIntoView({block:'center',behavior:'instant'});
        const rect=node.getBoundingClientRect();
        return {w:Math.round(rect.width),h:Math.round(rect.height),
          overflow:Math.max(node.scrollWidth-node.clientWidth,document.documentElement.scrollWidth-innerWidth),
          reachable:rect.left>=-1&&rect.right<=innerWidth+1&&rect.top>=-1&&rect.bottom<=innerHeight+1&&
            node.contains(document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2))};
      });
    });
    report.layouts.push({width,height,boxes});
    await choices.first().evaluate(node=>node.scrollIntoView({block:'nearest',behavior:'instant'}));
    if(width===360||width===1366||boxes.some(x=>!x.reachable||x.overflow>1))await shot(p,'student-'+width);
    assert.ok(boxes.every(x=>x.reachable&&x.overflow<=1),'forge '+width+' '+JSON.stringify(boxes));
  }
  await p.setViewportSize({width:390,height:844});
  await choices.last().tap();await act('sigConfirm').tap();
  await until(()=>me.inventory.slots[0].augmentPicks[20]==='c','choice C');
  assert.equal(tickets-me.inventory.tickets,8);
  await teacher.send('advance',{confirm:true});
  await other.until(peer=>peer.state.room.phase==='ACTIVE',20000);
  await other.send('challenge',{...signatureRef(rail.inventory.slots[0]),targetId:me.id});
  await act('acceptInvite').waitFor();
  assert.equal(room.ranking.active.size,0);
  await act('acceptInvite').tap();
  await until(()=>room.ranking.active.get(me.currentMatch)?.arena.tick>10,'live duel');
  const duel=room.ranking.active.get(me.currentMatch).arena;
  const ball=arenaSnapshot(duel).balls.find(b=>b.id===me.id);
  assert.equal(ball.superArmor.reason,'pure-lv20');
  await p.locator('canvas.bf-game-canvas:visible').first().waitFor();
  await shot(p,'duel-390');
  report.student={transport:'loopback WS',presetLevel:19,fixedDraws:2,protectedCost:tickets-me.inventory.tickets,
    selected:me.inventory.slots[0].augmentPicks[20],consent:true,classId:ball.classId,maxHp:ball.maxHp,armor:ball.superArmor.reason};
  await p.close();other.disconnect();teacher.disconnect();
}

function records(id){
  const players=[id,pure].map((job,i)=>({...signaturePreset(job,19,'abc','b'),id:i?'e':'p',name:i?'한빛':'별빛'}));
  const a=createArena(players,{seed:39389,id:'armor-test'});
  const frames=[],active=[];
  let opening,closing;
  while(!a.done&&(!closing||a.tick<=closing.tick+12)){
    stepArena(a);
    active[a.tick]=!!a.balls[0].armor;
    opening??=a.tickEvents.find(e=>e.kind==='armor-start'&&e.sourceId==='p');
    closing??=a.tickEvents.find(e=>e.kind==='armor-end'&&e.sourceId==='p');
    if(a.tick%6===0)frames.push(arenaSnapshot(a));
  }
  assert.ok(opening&&closing,id);
  return {id,active,opening,closing,frames:frames.filter(f=>f.tick>=opening.tick-16)};
}
async function render(width,height){
  const p=await page(width,height);
  await p.evaluate(async()=>{
    const audio=await import('./game-audio.js');
    document.addEventListener('click',()=>audio.unlockAudio(),{once:true,capture:true});
  });
  await p.click('[data-open="art"]');await p.click('[data-guide-job="sig_pure_basic"]');
  await p.locator('.sg-pick select').last().selectOption('20');
  const guide=await p.locator('.sig-guide .sg-info').first().innerText();
  assert.ok(guide.includes('Lv.20 초월 이후 상시 저지불가: 피해는 받지만 공격에 밀리거나 이동이 막히지 않음'));
  assert.equal(guide.split(phrase).length-1,3);
  if(width===1366)await shot(p,'guide');
  await p.click('#dismiss');
  const rows=jobs.map(records);
  const audio=await p.evaluate(async event=>{
    if(!globalThis.AudioContext&&!globalThis.webkitAudioContext)
      return {status:'NOT RUN',reason:'AudioContext and webkitAudioContext unavailable'};
    const {audioOptions,playCombatSound,releaseAudio,audioDiagnostics}=await import('./game-audio.js');
    const owner={},cue={...event,abilityRevision:12},count=()=>audioDiagnostics().played;
    audioOptions(owner,{sound:true});
    const from=count();
    playCombatSound(cue,owner,244);playCombatSound(cue,owner,244);
    const voicesStarted=count()-from;
    const liveNodes=audioDiagnostics().sfxNodes;
    audioOptions(owner,{sound:false});
    playCombatSound({...cue,rootAttackId:'another'},owner,244);
    const afterMute=count()-from;
    releaseAudio(owner);
    return {voicesStarted,liveNodes,afterMute,afterRelease:audioDiagnostics().sfxNodes};
  },rows[0].opening);
  (report.audio??=[]).push({width,...audio});
  if(audio.status==='NOT RUN')console.log(engine,width,audio.status,audio.reason);
  else assert.deepEqual(audio,{voicesStarted:1,liveNodes:2,afterMute:1,afterRelease:0});
  for(const record of rows){
    const reduced=width===360;
    const {png,...result}=await p.evaluate(async({record,reduced,save})=>{
      const {id,frames,active,opening,closing}=record;
      const {ArenaView}=await import('./arena.js');
      const {preloadVisuals,assetLoadStats}=await import('./visual-assets.js');
      await preloadVisuals(frames[0].balls.map(b=>({...b,abilityRevision:12})));
      const canvas=document.createElement('canvas');
      document.body.replaceChildren(canvas);
      const side=Math.min(innerWidth-12,innerHeight-100,640);
      canvas.style.cssText='display:block;width:'+side+'px;height:'+(side+85)+'px';
      const v=new ArenaView(canvas,{replay:true,sound:true,reduced,low:reduced});
      cancelAnimationFrame(v.frameId);
      const raw=JSON.stringify(frames),ctx=v.ctx,arc=ctx.arc.bind(ctx),stroke=ctx.stroke.bind(ctx);
      let radius,guard,silver,cues=0,paid=0,drawn=0,shown=0,png;
      const consume=v.consume.bind(v);
      v.consume=(...args)=>{
        const result=consume(...args);
        for(const e of result?.sounds||[]){
          if(e.type==='armor'&&e.rootAttackId===opening.rootAttackId)cues++;
          if(e.type==='hit'&&e.damage>0||e.type==='contact'&&e.contact?.paid)paid++;
        }
        return result;
      };
      ctx.arc=(x,y,r,...args)=>{radius=r;return arc(x,y,r,...args);};
      ctx.stroke=(...args)=>{
        if(Math.abs(radius-frames[0].balls[0].r-.4)<.001&&Math.abs(ctx.lineWidth-1.05)<.001)guard++;
        if(Math.abs(radius-frames[0].balls[1].r-.4)<.001&&Math.abs(ctx.lineWidth-.75)<.001)silver++;
        return stroke(...args);
      };
      let i=0;
      while(drawn<180){
        if(i<frames.length&&(!i||frames[i-1].tick-v.timeline.tick<6))v.update(frames[i++]);
        guard=0;silver=0;
        v.frame(1000+drawn++*17);cancelAnimationFrame(v.frameId);
        const tick=v.timeline.tick,expected=Number(active[Math.floor(tick)]);
        if(guard!==expected||silver!==1)throw Error(id+' @'+tick+': rims '+[guard,silver]+' expected '+[expected,1]);
        shown+=guard;
        if(save&&guard&&tick>=opening.tick+1&&!png)png=canvas.toDataURL().split(',')[1];
        if(tick>=frames.at(-1).tick)break;
      }
      const result={id,drawn,shown,paid,cues,reduced,from:opening.tick,to:closing.tick,
        end:v.timeline.tick,unchanged:JSON.stringify(frames)===raw,failed:assetLoadStats().failed,
        unknown:[...v.readout.unknown],png};
      v.destroy();return result;
    },{record,reduced,save:engine==='chromium'&&width===1366||record.id==='sig_rail'&&width===360});
    report.duels.push({width,...result});
    if(png)await writeFile(out+'/'+engine+'-'+width+'-'+record.id+'.png',Buffer.from(png,'base64'));
    assert.ok(result.shown>0&&result.cues===1&&result.end>result.to&&result.unchanged&&!result.failed);
    assert.deepEqual(result.unknown,[]);
  }
  assert.ok(report.duels.some(x=>x.width===width&&x.paid>0));
  await p.close();
}
try{
  await student();
  for(const [w,h] of [[360,800],[1366,768]])await render(w,h);
  assert.deepEqual(report.errors,[]);
  console.log(engine,report.version,report.layouts.length,'layouts',report.duels.length,'window replays passed');
  report.passed=true;
}finally{
  await browser.close();await game.close();
  await writeFile(out+'/'+engine+'.json',JSON.stringify(report,null,2)+'\n');
}
