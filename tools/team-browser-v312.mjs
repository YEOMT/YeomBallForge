// Run after npm run build. Uses 3 independent browser contexts + 9 synthetic WS students.
// Optional PLAYWRIGHT_MODULE (path to index.mjs) and CHROME_PATH for local installations.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {once} from 'node:events';
import {setTimeout as wait} from 'node:timers/promises';
import {pathToFileURL} from 'node:url';
import {createGameServer} from '../apps/server/index.js';
import {signatureRef} from '../packages/content/signature-build.js';
import {signatureQuote} from '../packages/content/signature-economy.js';
import {SIGNATURE_HANDSHAKE as meta} from '../packages/protocol/index.js';
import {TestPeer} from './ws-client.js';

const engine=process.argv[2]||'chromium',out=process.argv[3]||'docs/evidence-v3.14.0/ui';
const pw=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const password=randomUUID(),game=createGameServer({production:false,origins:[],password});

await mkdir(out,{recursive:true});
const browser=await pw[engine].launch({headless:true,executablePath:engine==='chromium'?process.env.CHROME_PATH:undefined});
game.server.listen(0,'127.0.0.1');await once(game.server,'listening');
const base='http://127.0.0.1:'+game.server.address().port+'/',ws=base.replace('http:','ws:')+'ws';
const report={engine,version:browser.version(),entry:[],errors:[],layouts:[],matches:[],replayChunks:0,clock:"accelerated between captures"};
const shot=async(p,name)=>p.screenshot({path:out+'/'+engine+'-'+name+'.png',scale:'css',animations:'disabled'});
async function page(width,height,path=''){
  const p=await browser.newPage({viewport:{width,height},deviceScaleFactor:width<900?2:1,
    isMobile:width<900,hasTouch:width<=1024,reducedMotion:width===390?"reduce":"no-preference",serviceWorkers:'block'});
  p.setDefaultTimeout(12000);
  p.on('websocket',socket=>socket.on('framereceived',({payload})=>{
    if(typeof payload!=='string')return;
    const message=JSON.parse(payload);
    if(message.type==='state')p.packet=message;
    if(message.type==='replayChunk')report.replayChunks++;
  }));
  p.on('pageerror',e=>report.errors.push(e.message.slice(0,200)));
  p.on('response',r=>{if(r.status()>=400)report.errors.push(r.status()+' '+new URL(r.url()).pathname);});
  await p.addInitScript(reduced=>{localStorage.setItem("ballforge-auto-next","off");localStorage.setItem('ballforge-prefs',JSON.stringify({music:false,sound:false,reduced,low:reduced}));},width===390);
  await p.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());await p.goto(base+path);return p;
}
async function until(fn,label,step=0,ms=18000){
  const end=performance.now()+ms;
  while(!fn()){assert.ok(performance.now()<end,label);skew+=step;await wait(28);}
}
// Probe an isolated copy of the optional loader. All three future URLs fail;
// ordinary game modules and the real approval list remain unchanged.
async function checkArtFallback(p){
  const failed=[];
  await p.route('**/team-art.js?missing-test',async route=>{
    const response=await route.fetch();
    const source=await response.text();
    await route.fulfill({response,body:source.replace('new Set([])','new Set(Object.keys(paths))')});
  });
  await p.route('**/assets/ui/*.webp',async route=>{
    failed.push(new URL(route.request().url()).pathname);await route.abort();
  });
  await p.evaluate(async()=>{
    const probe=await import('./team-art.js?missing-test');
    for(const key of ['opening','teamLobby','teamResults'])probe.loadTeamArt(key);
  });
  await until(()=>failed.length>=3,'all optional art failures');
  assert.equal(new Set(failed).size,3);
  await p.unroute('**/assets/ui/*.webp');
  assert.equal(await p.evaluate(()=>[...document.documentElement.classList].some(k=>k.startsWith('has-bw-'))),false);
  report.artFailureProbe=failed;
}
const peers=[],pages=[];
const act=(p,key)=>p.locator('[data-action="'+key+'"]:visible').first();
const submit=p=>p.locator('.entry-form [type=submit]').click();
const approve=async(p,key)=>{await act(p,key).click();await p.locator('dialog[open] [value=ok]').click();};

const realNow=Date.now;
let skew=0;
Date.now=()=>realNow()+skew;
const view=p=>p.packet?.room.teamFinal;
const current=p=>view(p)?.matches.find(m=>m.matchId===view(p)?.currentMatchId);
const stage=(label,step=0)=>until(()=>pages.every(p=>view(p)?.stage===label),label,step);
async function capture(p,label){
  await p.evaluate(()=>document.fonts.ready);
  const layout=await p.evaluate(()=>({
    width:innerWidth,height:innerHeight,scrollWidth:document.documentElement.scrollWidth,
    broken:[...document.images].filter(i=>i.complete&&!i.naturalWidth).map(i=>new URL(i.src).pathname)
  }));
  const name=label+'-'+layout.width;
  report.layouts.push({name,...layout});
  await shot(p,name);
  assert.ok(layout.scrollWidth<=layout.width+1,name+' horizontal overflow');
  assert.deepEqual(layout.broken,[],name+' broken images');
}
async function resized(p,label,targets){
  const origin=p.viewportSize();
  for(const [width,height] of targets){
    await p.setViewportSize({width,height});await wait(160);
    await capture(p,label);
    if(label==='skip')assert.equal(await act(p,'teamSkipResult').isVisible(),true);
  }
  await p.setViewportSize(origin);await wait(160);
}
const all=label=>Promise.all(pages.map(p=>capture(p,label)));
async function preparePeer(p,classId){
  const ball=()=>p.state.me.inventory.slots[0];
  const send=async(type,args)=>{
    const id=randomUUID(),result=await p.send(type,{connectionEpoch:p.epoch,phaseRevision:p.state.room.phaseRevision,...signatureRef(ball()),...args},id);
    await p.until(()=>p.applied.has(id));return result;
  };
  const {resultId}=await send('enhance',{quote:signatureQuote(ball()),protect:false});
  await wait(500);
  await send('ackForge',{resultId});
  await send('chooseClass',{resultId,classId:ball().classOffer.candidates.includes(classId)?classId:'sig_rebound'});
}
try{
  const h=await page(1280,720);pages.push(h);
  await h.locator('[data-open=create]').waitFor();
  await checkArtFallback(h);await capture(h,'opening');
  await h.locator('[data-open=create]').click();
  await h.getByText('수업 서버 연결됨',{exact:true}).waitFor();
  await h.locator('[name=password]').fill(password);await submit(h);
  await h.locator('[data-qr]').waitFor();
  const code=h.packet.room.code,room=game.rooms.get(code);
  const {PNG}=await import('pngjs'),{default:jsQR}=await import('jsqr');
  const qr=await h.locator('img[data-qr]').first().evaluate(async img=>{
    await img.decode();
    const canvas=document.createElement('canvas');canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;
    canvas.getContext('2d').drawImage(img,0,0);return canvas.toDataURL().split(',')[1];
  });
  const png=PNG.sync.read(Buffer.from(qr,'base64'));
  const url=new URL(jsQR(new Uint8ClampedArray(png.data),png.width,png.height).data);
  assert.equal(url.searchParams.get('code'),code);report.qrDecoded=true;
  const final=h.locator('[name=finalMode]');
  assert.equal(await final.inputValue(),'individual_tournament');
  await final.selectOption('black_white');
  await h.locator('.sf-team-note').waitFor();await capture(h,'settings');
  await h.locator('[data-form=settings] [type=submit]').click();
  await until(()=>h.packet.room.settings.finalMode==='black_white','settings');
  const [a,t]=await Promise.all([[390,844,'작은별번개돌이'],[1024,768,'달리는푸른고래']].map(async([w,height,name])=>{
    const p=await page(w,height,w===390?url.search:'');
    if(w===1024){
      await p.locator('[data-open=join]').click();
      await p.locator('.entry-form [name=code]').fill(code);
      report.entry.push('manual code');
    }else report.entry.push('decoded QR');
    await p.locator('.entry-form [name=name]').fill(name);
    await submit(p);await p.locator('.bw-lobby .sf-team-note').waitFor();return p;
  }));
  pages.push(a,t);
  for(const name of ['반짝반짝민들레','둥실둥실구름빵','하늘나는다람쥐','따뜻한봄날햇살','푸른하늘구름별','웃음꽃햇병아리','예쁜보라색포도','데굴데굴도토리','빙글빙글팽이왕']){
    const peer=await TestPeer.connect(ws,{perMessageDeflate:false});peers.push(peer);
    peer.applied=new Set();
    peer.ws.on('message',raw=>{const id=JSON.parse(raw).ackCommandId;if(id)peer.applied.add(id);});
    peer.epoch=(await peer.send('join',{...meta,name,code})).connectionEpoch;
  }
  await until(()=>h.packet.room.players.length===11,'roster');
  await h.evaluate(()=>window.scrollTo(0,0));await wait(250);
  await all('lobby');console.log('Lobby');
  await act(h,'start').click();await until(()=>room.phase==='QUIZ','quiz');
  room.signatureDraw=()=>0;room.signatureCandidateDraw=()=>.999;
  await approve(h,'advance');
  await until(()=>peers.every(p=>p.state?.room.phase==='FORGE'),'forge peers');
  await Promise.all([
    ...peers.map((p,i)=>preparePeer(p,['sig_fencing','sig_twin_shadow','sig_rail','crimson','blade','sig_dice','sig_mason','crimson','sig_current'][i])),
    ...[a,t].map(async p=>{
      await act(p,'enhance').tap();
      await p.locator('.sig-classes [data-value=sig_shooter]').waitFor();
      await capture(p,'normal');
      if(p===a)await resized(p,'normal',[[360,740],[1366,768]]);
      if(p===t){
        await act(p,'rerollClass').tap();
        await p.locator('[data-action=rerollClass]').waitFor({state:'detached'});
        await capture(p,'reroll');
        await resized(p,'reroll',[[360,740],[390,844],[1366,768]]);
      }
      const id=p===a?'sig_fencing':'sig_pure_basic';
      await p.locator('.sig-classes [data-value='+id+']').tap();await act(p,'sigConfirm').tap();
      await until(()=>p.packet.me.inventory.slots[0]?.classId===id,'choose class');
      assert.equal(p.packet.me.inventory.slots[1],null);
      await p.locator('.sig-current').waitFor();
      assert.equal(await p.locator('[data-action=createBall],[data-action=deleteBall],[data-action=selectSlot],[data-action=selectBattleSlot]').count(),0);
      await wait(320);await capture(p,'forge');
    })
  ]);console.log('Forge');
  for(const p of [a,t]){
    await act(p,'enhance').tap();
    await act(p,'sigPreview').tap();await act(p,'sigConfirm').tap();
    await act(p,'enhance').tap();
    await until(()=>p.packet.me.inventory.slots[0].level===3,'Lv4');
    await act(p,'enhance').tap();
    await p.locator('.rare-picks').waitFor();
    assert.equal(await p.locator('.rare-pick').count(),3);
    await wait(900);await capture(p,'hidden');
    if(p===a)await resized(p,'hidden',[[360,740],[1366,768]]);
    const id=p===a?'sig_polarity':'sig_paint';
    await p.locator('[data-action=hidden][data-value='+id+']').tap();
    await until(()=>p.packet.me.inventory.slots[0].classId===id,'hidden selection');
  }
  await approve(h,'advance');
  await until(()=>pages.every(p=>p.packet.room.phase==='ACTIVE'),'league',100);
  await approve(h,'endRanking');
  await stage('reveal-ready',65);
  await a.locator('.bw-unrevealed').first().waitFor();
  await act(h,'teamReveal').click();
  await stage('revealing');
  await a.locator('.bw-finals.bw-still').waitFor();
  await wait(800);await all('teams');console.log('Teams');
  await stage('ready');
  assert.equal(view(h).matches.length,5);
  for(const [index,kind] of ['regular','regular','vice2','vice1','captain'].entries()){
    await stage('ready');
    const match=current(h);
    assert.equal(match.kind,kind);
    const value=[1,1,4,3,5][index];
    if(index>1){
      await h.locator('[data-action=teamSetPoints][data-value="'+value+'"]').click();
      await until(()=>pages.every(p=>current(p).points===value),'points sync');
      await h.locator('[data-action=teamSetPoints][aria-pressed=true][data-value="'+value+'"]').waitFor();
    }else assert.equal(await act(h,'teamSetPoints').count(),0);
    assert.equal(await a.locator('[data-action=teamSetPoints],[data-action=teamStartMatch]').count(),0);
    if(index===2)await all('points');
    console.log('Start',kind);
    await act(h,'teamStartMatch').click();await stage('countdown');
    await stage('live',index?160:0);
    await Promise.all(pages.map(p=>p.locator('.bw-screen canvas:visible').first().waitFor()));
    if(!index){
      await wait(850);await all('live');
      await act(a,'cheer').tap();
      await h.locator('.bw-cheers span').first().waitFor();
      report.mobileCheer=true;
      await resized(h,'skip',[[768,1024],[390,844],[360,740]]);
    }
    if(index>=1&&index<=3&&process.env.BALLFORGE_REJOIN){
      const p=[null,a,t,h][index];
      const score=view(h).score,id=current(h).matchId;
      p.packet=null;
      await p.reload();
      await until(()=>view(p)?.stage==='live','reconnect');
      assert.equal(current(p).matchId,id);
      assert.deepEqual(view(p).score,score);
      await p.locator('.bw-screen canvas:visible').first().waitFor();
      await wait(400);await capture(p,'reconnect');
    }
    assert.equal(await act(a,'teamSkipResult').count(),0);
    await act(h,'teamSkipResult').click();
    await stage('holding',60);await stage('result',230);
    const result=current(h);
    assert.equal(result.points,value);
    assert.ok(result.winnerTeam);
    for(const p of pages)assert.deepEqual(view(p).score,view(h).score);
    report.matches.push({kind,value,winner:result.winnerTeam,score:view(h).score});
    if(index===2)await capture(h,'settled');
    await act(h,'teamNext').click();
  }
  await stage('finished');
  await Promise.all(pages.map(p=>p.locator('.bw-award').waitFor()));
  assert.equal(view(h).score.black+view(h).score.white,14);
  await wait(350);await all('final');
  await act(t,'replay').tap();
  await t.locator('dialog[open] .sf-replay canvas').first().waitFor();
  await wait(650);await capture(t,'replay');
  assert.match(await t.locator('dialog[open] .sf-replay').innerText(),/흑백 팀 결정전/);
  assert.ok(Number(await t.locator('[data-replay-seek]').inputValue())>0);
  assert.ok(report.replayChunks>0);
  await t.locator('dialog[open] [value=close]').tap();
  await act(h,'rematch').click();
  await until(()=>pages.every(p=>p.packet.room.phase==='LOBBY'&&!view(p)),'rematch');
  assert.ok(pages.every(p=>p.packet.room.settings.finalMode==='black_white'));
  report.rematch=true;
  assert.deepEqual(report.errors,[]);
  report.done=true;console.log('PASS',report.matches);
}catch(error){
  console.error(report.errors,report.layouts.at(-1));
  for(const p of pages)console.error(p.packet?.room.phase,view(p)?.stage,(await p.locator('body').innerText()).slice(-380));
  throw error;
}finally{
  Date.now=realNow;
  for(const p of peers)p.disconnect();
  await browser.close();game.server.closeAllConnections();await game.close();
  await writeFile(out+'/'+engine+'.json',JSON.stringify(report,null,2)+'\n');
}
