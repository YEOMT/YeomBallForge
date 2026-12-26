// Chromium, real local WebSockets and server. Only builds and the lesson clock are fixtures.
import {strict as assert} from 'node:assert';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {setTimeout as wait} from 'node:timers/promises';
import {extname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createGameServer} from '../apps/server/index.js';
import {signaturePreset} from '../packages/content/signature-build.js';

const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const out=process.argv[2]||'docs/evidence-v3.22.0/match';
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
const sizes=[[390,844],[768,1024],[844,390],[1366,768]];
const root='/YeomBallForge/';
const mime={'.html':'text/html','.css':'text/css','.js':'application/javascript','.mjs':'application/javascript','.svg':'image/svg+xml',
  '.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2','.woff':'font/woff','.json':'application/json','.ogg':'audio/ogg','.mp3':'audio/mpeg'};
// Serve dist through a real loopback HTTP request. Synthetic page responses
// do not have a trustworthy address space for Chromium's WebSocket checks.
function mountPages(server){
  const [serve]=server.listeners('request');
  server.off('request',serve);
  server.on('request',async(req,res)=>{
    if(!req.url.startsWith(root))return serve(req,res);
    try{
      const file=req.url.slice(root.length).split('?')[0]||'index.html';
      if(!/^[a-zA-Z0-9_./-]+$/.test(file)||file.includes('..'))throw Error('asset');
      const bytes=await readFile('dist/'+file);
      res.setHeader('Content-Type',mime[extname(file)]??'application/octet-stream');
      if(file==='config.js')return res.end(bytes+'\nwindow.BALLFORGE_CONFIG.wsUrl="/ws";');
      res.end(bytes);
    }catch{res.writeHead(404).end();}
  });
}
const originals=Date.now;
const report={chromium:browser.version(),cases:[],errors:[],screens:[]};
await mkdir(out,{recursive:true});

async function run(duo){
  console.log('Start',duo?'duo':'solo');
  const password=randomUUID(),app=createGameServer({production:false,password,origins:[]});
  mountPages(app.server);
  app.server.listen(0,'127.0.0.1');await once(app.server,'listening');
  const base='http://127.0.0.1:'+app.server.address().port,clients=[];
  let skew=0;
  // Keep invitations active during captures. No gameplay timer is changed.
  const start=originals();
  Date.now=()=>start+Math.floor((originals()-start)/8)+skew;
  async function until(fn,label,step=0){
    const end=performance.now()+90000;
    while(!fn()){
      assert.ok(performance.now()<end,label);
      skew+=step;await wait(30);
    }
  }
  async function client(prefix='',code=''){
    const p=await browser.newPage({viewport:{width:1366,height:768},deviceScaleFactor:1,reducedMotion:'reduce',serviceWorkers:'block'});
    p.source=prefix?'dist':'local';
    clients.push(p);p.setDefaultTimeout(90000);
    p.on('websocket',ws=>{if(!p.packet)console.log(p.source,'socket opened',new URL(ws.url()).pathname);ws.on('socketerror',e=>report.errors.push(String(e)));});
    p.on('pageerror',e=>report.errors.push(e.message));
    p.on('response',r=>{if(r.status()>=400)report.errors.push(r.status()+' '+new URL(r.url()).pathname);});
    p.on('websocket',socket=>socket.on('framereceived',({payload})=>{
      if(typeof payload!=='string')return;
      const m=JSON.parse(payload);
      if(m.type==='state')p.packet=m;
      if(m.type==='ack'&&!m.ok)report.errors.push(m.error);
    }));
    await p.addInitScript(()=>localStorage.setItem('ballforge-prefs',JSON.stringify({music:false,sound:false,low:true,reduced:true})));
    await p.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
    await p.goto(base+(prefix||'/')+(code?'?code='+code:''));
    await p.evaluate(async()=>{await import('./session.js')});
    return p;
  }
  const act=(p,k)=>p.locator('[data-action="'+k+'"]:visible').first();
  const submit=p=>p.locator('.entry-form [type=submit]').click();
  const pick=(p,k,id)=>p.locator('[data-action="'+k+'"][data-value="'+id+'"]:visible').first().click();
  async function snap(p,label,selector){
    const target=p.locator(selector).first();await target.waitFor();
    for(const [width,height] of sizes){
      await p.setViewportSize({width,height});
      await p.evaluate(()=>document.fonts.ready);
      await target.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
      await wait(130);
      const layout=await target.evaluate(el=>({
        overflow:Math.max(0,document.documentElement.scrollWidth-innerWidth),
        broken:[...document.images].filter(i=>i.complete&&!i.naturalWidth).length,
        clipped:[...el.querySelectorAll('.elm322')].filter(i=>i.scrollWidth>i.clientWidth+1&&i.clientWidth>0).length,
        text:[...el.querySelectorAll('.elm322')].map(i=>i.textContent)
      }));
      const file=p.source+'-'+label+'-'+width+'.png';
      report.screens.push({file,width,height,...layout});
      await p.screenshot({path:out+'/'+file,animations:'disabled',maskColor:'#2b3948',
        mask:[p.locator('.bf-copyable:visible,[data-qr]:visible,input[type=password]:visible')]});
      assert.deepEqual([layout.overflow,layout.broken,layout.clipped],[0,0,0],file);
      assert.ok(layout.text.length>0,file);
    }
  }
  try{
    const h=await client();
    await h.locator('[data-open=create]').click();
    await h.getByText('수업 서버 연결됨',{exact:true}).waitFor();
    await h.locator('.entry-form [name=partyMode]').selectOption(duo?'duo':'solo');
    await h.locator('[name=password]').fill(password);await submit(h);
    await h.locator('[data-qr]').waitFor();
    const code=h.packet.room.code,room=app.rooms.get(code);
    const names=['누리','하늘','여울','새봄'];
    const students=[];
    for(const [i,name] of names.slice(0,duo?4:2).entries()){
      const p=await client(i%2?root:'',code);
      await p.locator('.entry-form [name=name]').fill(name);
      assert.equal(await p.evaluate(()=>new URL(window.BALLFORGE_CONFIG?.wsUrl||'/ws',location.href).host),new URL(base).host);
      await submit(p);await until(()=>!!p.packet,'join '+i);
      students.push(p);
    }
    const [a,b,c,d]=students;
    const phase=key=>until(()=>clients.every(p=>p.packet?.room.phase===key),key,40);
    await until(()=>h.packet.room.players.length===students.length,'all students');
    if(duo){
      await act(h,'formation.start').click();
      await until(()=>clients.every(p=>p.packet.room.duo?.phase==='forming'),'forming');
      for(const p of students)await pick(h,'duo.pick',p.packet.me.id);
      await until(()=>h.packet.room.duo.duos.length===2,'pairs');
      await act(h,'formation.close').click();
      await act(h,'formation.confirm').click();
    }else await act(h,'start').click();
    await phase('QUIZ');
    const next=async()=>{await act(h,'advance').click();await h.locator('dialog[open] [value=ok]').click();};
    await next();await phase('FORGE');
    const classes=duo?['sig_daldong','sig_angler','sig_eclosion','frost']:['sig_daldong','sig_eclosion'];
    students.forEach((p,i)=>{
      const ball=room.students.get(p.packet.me.id).inventory.slots[0];
      Object.assign(ball,signaturePreset(classes[i],19,'abc','a'));
    });
    await next();await phase('ACTIVE');
    await wait(2800);
    console.log('Active',classes);
    if(duo){
      await act(a,'duo.challenge').click();
      await until(()=>students.every(p=>p.packet.room.duo?.invite),'invited');
      await Promise.all([act(c,'duo.consent').click(),act(d,'duo.consent').click()]);
      await until(()=>b.packet.room.duo.invite?.seats.filter(p=>p.accepted).length===3,'accepted');
      assert.ok(!room.ranking.active.size);
      await Promise.all([a,b].map(p=>snap(p,'duo','.d316-consent')));
      await act(b,'duo.consent').click();
    }else{
      await Promise.all([a,b].map(p=>snap(p,'challenge','.challenge-board')));
      await pick(a,'challenge',b.packet.me.id);
      await snap(b,'invite','.dc-invite');
      assert.ok(!room.ranking.active.size);
      await act(b,'acceptInvite').click();
    }
    await until(()=>room.ranking.active.size===1,'challenge accepted');
    const match=[...room.ranking.active.values()][0];
    await until(()=>match.arena.tick>=80,'live',65);
    await a.locator('.rank-canvas:visible').waitFor();
    assert.equal(await a.locator('[data-rank-live] .elm322:visible').count(),0);
    await until(()=>match.status==='complete','end',200);
    await until(()=>students.every(p=>p.packet.me.recentMatches?.[0]?.matchId===match.id),'results',100);
    const chart=match.summary.damageChart;
    assert.deepEqual(chart.map(p=>p.element),match.arena.balls.map(b=>b.element));
    report.cases.push({classes,mode:duo?'duo':'solo',elements:chart.map(p=>p.element),
      hits:chart.map(p=>p.damage),tick:match.arena.tick});
    for(const p of [a,b]){
      await p.locator('[data-live-entry] .damage319:visible').first().waitFor();
      if(duo)await p.locator('[data-live-entry] .match322 summary').first().click();
    }
    await Promise.all([a,b].map(p=>snap(p,duo?'duo-result':'solo-result','[data-live-entry] .damage319')));
    console.log('Completed',classes);
  }catch(e){
    console.log(report.errors);
    for(const p of clients)console.log(p.source,p.packet?.room.phase,(await p.locator('body').innerText({timeout:3000}).catch(()=>'' )).replace(/\d{6}/g,'***').slice(-290));
    throw e;
  }finally{
    Date.now=originals;
    const shutdown=app.close();app.server.closeAllConnections();
    await Promise.all(clients.map(p=>p.context().close()));await shutdown;
  }
}
try{
  await run(false);await run(true);assert.deepEqual(report.errors,[]);
  assert.equal(report.screens.length,36);console.log('PASS',report.screens.length);
}finally{
  await browser.close();
  await writeFile(out+'/report.json',JSON.stringify(report,null,2)+'\n');
}
