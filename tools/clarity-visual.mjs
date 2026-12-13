// In a Chromium install: node tools/clarity-visual.mjs
// PLAYWRIGHT_MODULE can also refer to an external local index.mjs.
// The loopback server, players, records and captures are isolated from rooms.
import {mkdir,readFile,readdir,writeFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {join,dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import {createGameServer} from '../apps/server/index.js';

const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE):'playwright');
const out='docs/evidence-v3.4/visual/';
await mkdir(out,{recursive:true});
const server=createGameServer({production:false,origins:[]});
server.server.listen(0,'127.0.0.1');
await once(server.server,'listening');
let browser;
try{
  browser=await chromium.launch({headless:true});
  const page=await browser.newPage({viewport:{width:360,height:740},deviceScaleFactor:1});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+server.server.address().port+'/');
  const fixture=JSON.parse(await readFile('tests/fixtures/clarity-v34.json','utf8'));
  await page.evaluate(async fixture=>{
    const {ArenaView}=await import('./arena.js');
    const {simulateRecord,openReplay,closeLab}=await import('./replay-lab.js');
    const {signaturePreset}=await import('./packages/content/signature-build.js');
    const {preloadVisuals}=await import('./visual-assets.js');
    const {withArtRevision}=await import('./awakened-visuals.js');
    const {digitsReady,rushDigitsReady}=await import('./damage-ink.js');
    const {separated}=await import('./clarity-ink.js');
    const canvas=document.createElement('canvas');
    canvas.id='duel-view';document.body.replaceChildren(canvas);
    Object.assign(canvas.style,{position:'fixed',left:'0px',top:'0px',width:'360px',height:'457px'});
    await Promise.all([digitsReady,rushDigitsReady,document.fonts.ready]);
    const records=new Map();
    const init=async(key,a,b,level,lane='a')=>{
      const builds=[a,b].map((id,i)=>({...signaturePreset(id,level-1,lane),id:'p'+i,name:i?'바다':'하늘'}));
      const record=simulateRecord(builds,{seed:11223});
      await preloadVisuals(withArtRevision(record.frames[0]).balls);
      records.set(key,record);
    };
    await init('hidden','gravity','muhahan',18);
    await init('mirror','gravity','gravity',20);
    await init('mace','mace','crystal',15,'b');
    // Independent historical display fixture. The supplied excerpt has no
    // positions. Use two stationary points and zero live events or objects.
    const base=records.get('hidden').frames[0];
    const actors=base.balls.map((b,i)=>({...b,id:fixture.roster[i].id,x:i?178:62,y:i?151:89}));
    const signals=fixture.events.map(([tick,seq,signal,sourceId,targetId,abilityId,rootAttackId,damage])=>{
      const [type,kind]=signal.split('/');
      const p=actors.find(b=>b.id===(targetId||sourceId));
      return {tick,seq,type,kind,sourceId,targetId,abilityId,rootAttackId,damage,
        matchId:fixture.matchId,x:p.x,y:p.y,initialMaxHp:p.maxHp};
    });
    records.set('fixture',{events:signals,frames:[...new Set(signals.map(e=>e.tick))].map(tick=>({
      ...base,id:fixture.matchId,tick,events:[],objects:[],balls:actors.map(b=>({...b,
        hp:b.maxHp-signals.filter(e=>e.tick<=tick&&e.targetId===b.id).reduce((sum,e)=>sum+e.damage,0)}))
    }))});
    const at=(record,frame,first)=>({...frame,events:record.events.filter(e=>e.tick>first&&e.tick<=frame.tick)});
    function audit(view){
      const labels=view.placements;
      const top=view.canvas.clientWidth<540?97:110;
      for(const [i,l] of labels.entries()){
        if(l.left<0||l.top<top||l.right>view.canvas.clientWidth||l.bottom>view.canvas.clientHeight||
            !labels.slice(0,i).every(o=>separated(l,o)))throw Error('label collision '+JSON.stringify(l));
        for(const {x,y,r} of view.targets){
          if(!separated(l,{left:x-r,right:x+r,top:y-r,bottom:y+r}))throw Error('body collision '+l.text);
        }
      }
      return {tick:view.current.tick,reason:view.current.outcome?.reason,labels:labels.map(l=>[l.type,l.sourceId,l.text]),
        receipts:[...view.readout.receipts.values()].map(r=>[r.sourceId,r.text]),unknown:[...view.readout.unknown]};
    }
    const next=()=>new Promise(resolve=>requestAnimationFrame(resolve));
    const capture=async({key,tick,config={},result=false})=>{
      window.duel?.destroy();
      const record=records.get(key),frames=record.frames;
      const wanted=tick===-1?frames.at(-1).tick:tick;
      const view=window.duel=new ArenaView(canvas,{replay:true,playerId:'p0',sound:false,...config});
      cancelAnimationFrame(view.frameId);
      // Step the product view at the exact recorded ticks, retaining real FX
      // and HP trails. Use a single battle-clock instant for each screenshot.
      const end=frames.findLastIndex(f=>f.tick<=wanted);
      let previous=-1;
      for(let i=Math.max(0,end-22);i<=end;i++){
        const frame=frames[i];
        view.update(at(record,frame,previous));
        view.timeline.reset(view.latest);
        view.frame(performance.now());cancelAnimationFrame(view.frameId);
        previous=frame.tick;
      }
      if(result){
        view.frame(view.finish.start+1630);cancelAnimationFrame(view.frameId);
      }
      return audit(view);
    };
    const size=(width,height)=>{
      canvas.style.width=width+'px';canvas.style.height=height+'px';
    };
    const verify=async()=>{
      const expected=await capture({key:'hidden',tick:90});
      for(const config of [{low:true},{effects:false},{reduced:true},{playerId:null,replay:false},{playerId:'p1',replay:false}]){
        const actual=await capture({key:'hidden',tick:90,config});
        if(JSON.stringify(actual.receipts)!==JSON.stringify(expected.receipts))throw Error('inconsistent receipts');
      }
      const record=records.get('hidden');
      const view=window.duel;
      const oldSeq=view.seq;
      view.accept({...view.current,events:record.events.filter(e=>e.tick<=90)},1500);
      if(view.seq!==oldSeq||view.readout.seq!==oldSeq)throw Error('duplicate events');
      const mirror=records.get('mirror');
      view.accept(withArtRevision({...at(mirror,mirror.frames[0],-1),id:'switch'}),1500);
      if(view.readout.seq>0||view.readout.receipts.size||view.fx.length)throw Error('broadcast switch');
      view.destroy();canvas.hidden=true;
      const dialog=document.createElement('dialog');document.body.append(dialog);
      const draw=ArenaView.prototype.frame;
      let replay;
      ArenaView.prototype.frame=function(now){draw.call(this,now);replay=this;};
      try{
        await openReplay(dialog,record,{allowLocalPractice:true,effects:false,sound:false});
        const seek=dialog.querySelector('[data-replay-seek]'),toggle=dialog.querySelector('[data-replay-toggle]');
        if(seek.hidden||!dialog.querySelector('[data-replay-events]').textContent.includes('이중 수렴!'))throw Error(dialog.innerText);
        toggle.click();
        const speed=dialog.querySelector('[data-replay-speed]');
        for(const rate of [.5,1,2]){
          speed.value=String(rate);speed.dispatchEvent(new Event('change'));
          for(const n of [90,6,87,90]){
            seek.value=n;seek.dispatchEvent(new Event('input'));
            for(let i=0;i<60;i++){await next();if(replay?.current?.tick===n)break;}
            if(replay?.current?.tick!==n||replay.options.playbackRate!==rate||replay.fx.length)throw Error('seek at '+n);
            const receipt=replay.readout.receipts.get('p1');
            if(n===6?receipt:receipt?.damage!==(n===90?9:4.5))throw Error('seek receipt '+JSON.stringify(receipt));
          }
          toggle.click();for(let i=0;i<60&&replay.current?.tick===90;i++)await next();
          if(replay.current?.tick===90)throw Error('stalled '+rate);
          toggle.click();
        }
        dialog.querySelector('[data-replay-last]').click();
        const last=record.frames.at(-1).tick;
        for(let i=0;i<60&&(replay.current?.tick??-1)<last-246;i++)await next();
        if(!(replay.current?.tick>=last-246))throw Error('last 4s');
      }finally{
        closeLab(dialog);dialog.remove();canvas.hidden=false;ArenaView.prototype.frame=draw;
      }
      return expected;
    };
    const video=async()=>{
      window.duel?.destroy();
      const view=window.duel=new ArenaView(canvas,{replay:true,sound:false,playerId:'p0'});
      const record=records.get('hidden');
      // H01 uses a second, muted canvas with no identifying words. Copy
      // pixels from the exact same playthrough, omitting the whole HUD.
      const board=document.createElement('canvas');
      const hud=110;
      board.width=canvas.clientWidth;board.height=canvas.clientHeight-hud;
      const c=board.getContext('2d');
      const mask=()=>{
        c.drawImage(canvas,0,hud,board.width,board.height,0,0,board.width,board.height);
        for(const {type,left,top,right,bottom} of view.placements){
          if(type==='damage')continue;
          c.fillStyle='#1b2b3b';c.fillRect(left-1,top-hud-1,right-left+2,bottom-top+2);
        }
      };
      // Advance the actual presentation clock in 50ms steps. Capturing
      // wall time under CPU contention can silently omit the important hit.
      cancelAnimationFrame(view.frameId);
      const full=[],blind=[];
      let still;
      for(let i=0;i<100;i++){
        const frame=record.frames[i];
        view.update(at(record,frame,record.frames[i-1]?.tick??-1));
        view.frame(i*50);cancelAnimationFrame(view.frameId);
        full.push(canvas.toDataURL('image/jpeg',.96).split(',')[1]);
        if(i>=40){
          mask();blind.push(board.toDataURL('image/jpeg',.96).split(',')[1]);
          if(!still&&view.current.tick>=186)still=board.toDataURL().split(',')[1];
        }
      }
      return {full,blind,still};
    };
    window.visual={size,capture,verify,video,records};
  },fixture);
  const results=[],sizes=[];
  async function shot(name,key,tick,config={},result=false){
    const row=await page.evaluate(args=>visual.capture(args),{key,tick,config,result});
    console.log(name,JSON.stringify(row));
    assert.deepEqual(row.unknown,[]);
    await page.locator('#duel-view').screenshot({path:out+name+'.png'});
    results.push({name,...row});return row;
  }
  const setSize=async(w,h,cw,ch)=>{
    await page.setViewportSize({width:w,height:h});
    await page.evaluate(([a,b])=>visual.size(a,b),[cw,ch]);
  };
  for(const [name,tick] of [['cast',84],['hit',87],['double',90],['follow',99]]){
    await shot(name,'hidden',tick);
  }
  await shot('domain-mobile','hidden',186,{playerId:null});
  await shot('mirror-mobile','mirror',81,{playerId:null});
  for(const tick of [438,466,471,474,480,482])await shot('fixture-'+tick,'fixture',tick,{playerId:'l',effects:false,reduced:true});
  await setSize(1280,720,720,720);
  await shot('domain','hidden',186,{playerId:null});
  await shot('mirror','mirror',120,{playerId:null});
  await shot('ko','hidden',-1,{},true);
  await shot('decision','mirror',-1,{},true);
  if(!process.argv.includes('--no-video')){
    const {full,blind,still}=await page.evaluate(()=>visual.video());
    const browsers=process.env.PLAYWRIGHT_BROWSERS_PATH||dirname(dirname(dirname(chromium.executablePath())));
    const folder=join(browsers,(await readdir(browsers)).find(f=>f.startsWith('ffmpeg-')));
    const ffmpeg=join(folder,(await readdir(folder)).find(f=>f.startsWith('ffmpeg-')));
    for(const [file,clip] of [['combat',full],['blind',blind]]){
      const input=Buffer.concat(clip.map(frame=>Buffer.from(frame,'base64')));
      const result=spawnSync(ffmpeg,['-loglevel','error','-f','image2pipe','-r','20','-vcodec','mjpeg','-i','pipe:0',
        '-an','-threads','1','-c:v','libvpx','-pix_fmt','yuv420p','-deadline','realtime','-cpu-used','8',
        '-b:v','2000k','-y',out+file+'.webm'],{input,windowsHide:true});
      assert.equal(result.status,0,String(result.stderr||result.error));
      console.log(file,clip.length+' frames · '+clip.length/20+' s');
    }
    await writeFile(out+'blind.png',Buffer.from(still,'base64'));
  }
  const maceTick=await page.evaluate(()=>{
    const events=visual.records.get('mace').events.filter(e=>e.abilityId==='v3:mace:15:b');
    const move=events.find(e=>e.type==='hit'&&e.damage>0)??events.find(e=>e.type==='signature');
    if(!move)throw Error('missing mace move');
    return Math.ceil(move.tick/3)*3+3;
  });
  await shot('mace-15','mace',maceTick,{playerId:null});
  // Product stroke, glyphs and cache on white and dark grounds at CSS 1:1.
  const sheet=await page.evaluate(async()=>{
    const {themes}=await import('./clarity-themes.js');
    const {labelSprite,labelCount,labelBytes,LABEL_LIMIT,LABEL_BYTES}=await import('./damage-ink.js');
    const {damageNumber}=await import('./combat-feedback.js');
    const canvas=document.createElement('canvas');
    canvas.width=680;canvas.height=Object.keys(themes).length*46;
    const c=canvas.getContext('2d');
    c.fillStyle='#101c28';c.fillRect(0,0,canvas.width,canvas.height);
    c.fillStyle='#fff';c.fillRect(145,0,265,canvas.height);
    Object.keys(themes).forEach((sourceClassId,i)=>{
      c.font='700 14px system-ui';c.fillStyle=themes[sourceClassId].color;c.fillText(sourceClassId,8,29+i*46);
      for(const [j,damage] of [1.7,17.1,71.7].entries()){
        const label=damageNumber({type:'hit',damage,sourceClassId,initialMaxHp:500},{abilityRevision:5,width:360});
        const {canvas:sprite,width,height}=labelSprite(label,2);
        for(const start of [145,410])c.drawImage(sprite,start+[37,111,205][j]-width/2,i*46+23-height/2,width,height);
      }
    });
    if(labelCount()>LABEL_LIMIT||labelBytes()>LABEL_BYTES)throw Error('sprite cache');
    return canvas.toDataURL().split(',')[1];
  });
  await writeFile(out+'themes.png',Buffer.from(sheet,'base64'));
  for(const [w,h,cw,ch] of [[360,640,360,457],[390,844,390,487],[412,915,412,509],
    [844,390,844,390],[1920,1080,1080,1080]]){
    await setSize(w,h,cw,ch);
    const row=await page.evaluate(()=>visual.capture({key:'hidden',tick:90,config:{effects:false}}));
    assert.equal(row.receipts.find(([id])=>id==='p1')?.[1],'이중 수렴 9.0 · 2타');
    sizes.push({viewport:[w,h],canvas:[cw,ch],labels:row.labels.length});
  }
  await setSize(360,740,360,457);
  await page.evaluate(()=>visual.verify());
  const has=(name,type,source,text)=>results.find(row=>row.name===name).labels.some(([t,s,v])=>t===type&&s===source&&v===text);
  assert.ok(has('cast','cast','p1','이중 수렴!'));
  assert.ok(has('mace-15','cast','p0','쌍철퇴 소용돌이!'));
  for(const [n,t] of [['hit','−4.5'],['double','−9.0'],['follow','−7.6']])assert.ok(has(n,'damage','p1',t),n);
  for(const [tick,type,owner,text] of [[438,'cast','l','중력 붕괴!'],[466,'cast','r','이중 수렴!'],
    [471,'damage','r','−4.5'],[474,'damage','r','−9.0'],[480,'damage','l','−36.8'],[482,'damage','r','−7.6']]){
    assert.ok(has('fixture-'+tick,type,owner,text),tick+' '+text);
  }
  assert.equal(results.find(row=>row.name==='ko').reason,'ko');
  assert.match(results.find(row=>row.name==='decision').reason,/^decision_/);
  assert.deepEqual(errors,[]);
  await writeFile(out+'checks.json',JSON.stringify({browser:browser.version(),seed:11223,sizes,results},null,2)+'\n');
}finally{
  await browser?.close();await server.close();
}
