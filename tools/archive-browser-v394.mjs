// Open genuine v2.4 server records with the current browser player. Seek
// through the UI and compare the received frames with the frozen bytes.
import assert from 'node:assert/strict';
import {gunzipSync} from 'node:zlib';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {once} from 'node:events';
import {createHash} from 'node:crypto';
import {createGameServer} from '../apps/server/index.js';
import {unpackFrame} from '../apps/server/replay-record.js';

const out=process.argv[2]??'docs/evidence-v3.9.4/replay-ui';
const pw=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const archive=JSON.parse(gunzipSync(await readFile('tests/fixtures/replay-original-v24.json.gz'),{maxOutputLength:8*1024*1024}));
const expected=JSON.parse(await readFile('tests/fixtures/replay-record-v24.json','utf8'));
const app=createGameServer({production:false,origins:[]});
app.server.listen(0,'127.0.0.1');await once(app.server,'listening');
const origin='http://127.0.0.1:'+app.server.address().port;
await mkdir(out,{recursive:true});
const report={baseline:archive.baseline,scope:'Local browser replay viewer, repository archives only',browsers:[]};
try{
  for(const engine of ['webkit','chromium']){
    const browser=await pw[engine].launch({headless:true,executablePath:engine==='chromium'?process.env.CHROME_PATH:undefined});
    const result={engine,version:browser.version(),errors:[],cases:[]};
    try{
      const page=await browser.newPage({viewport:{width:1366,height:900},reducedMotion:'reduce',serviceWorkers:'block'});
      page.setDefaultTimeout(10000);
      page.on('pageerror',error=>result.errors.push(error.message));
      page.on('response',r=>{if(r.status()>=400)result.errors.push(r.status()+' '+new URL(r.url()).pathname);});
      await page.goto(origin);
      await page.evaluate(async()=>{
        const {ArenaView}=await import('/arena.js');
        const render=ArenaView.prototype.update;
        ArenaView.prototype.update=function(f){window.latest=f;window.viewer=this;return render.call(this,f);};
        window.dialog=document.body.appendChild(document.createElement('dialog'));
        window.lab=await import('/replay-lab.js');
      });
      for(const [i,record] of archive.records.entries()){
        const final=unpackFrame(record.frames.at(-1));
        const digest=createHash('sha256').update(JSON.stringify({frame:final,events:record.events,outcome:final.outcome})).digest('hex');
        assert.equal(digest,expected[i].originalHash);
        assert.equal(digest,record.finalHash);
        const row={ruleset:record.rulesetVersion,hash:digest,ticks:[]};
        await page.evaluate(async record=>{
          await window.lab.openReplay(window.dialog,record,{sound:false,shake:false,reduced:true});
          const canvas=window.dialog.querySelector('canvas');
          if(!window.dialog.open||canvas.hidden)throw new Error(window.dialog.innerText.slice(0,250));
          window.dialog.querySelector('[data-replay-toggle]').click();
        },record);
        for(const index of [0,Math.floor(record.frames.length/2),record.frames.length-1]){
          const frame=unpackFrame(record.frames[index]);
          await page.evaluate(tick=>{
            window.latest=null;
            const seek=window.dialog.querySelector('[data-replay-seek]');
            seek.value=String(tick);
            seek.dispatchEvent(new Event('input',{bubbles:true}));
          },frame.tick);
          await page.waitForFunction(tick=>window.latest?.tick===tick&&window.viewer.current?.tick===tick,frame.tick);
          const actual=await page.evaluate(()=>({balls:window.latest.balls,objects:window.latest.objects,outcome:window.latest.outcome}));
          assert.deepEqual(actual.balls,frame.balls);
          assert.deepEqual(actual.objects,frame.objects);
          assert.deepEqual(actual.outcome,frame.outcome);
          row.ticks.push(frame.tick);
          if(index===Math.floor(record.frames.length/2)){
            const image=engine+'-'+(i+1)+'.png';
            // The paused frame and dialog are already visible and verified.
            // WebKit can stall in locator auto-scroll on a busy headless host.
            const clip=await page.locator('dialog[open]').boundingBox();
            assert.ok(clip?.width>0&&clip.height>0);
            await page.screenshot({path:out+'/'+image,clip,animations:'disabled',timeout:30000});
            row.image=image;
          }
        }
        await page.evaluate(()=>window.lab.closeLab(window.dialog));
        result.cases.push(row);
      }
      assert.deepEqual(result.errors,[]);
      report.browsers.push(result);
      console.log(engine,browser.version(),result.cases.length,'original recordings passed');
    }finally{await browser.close();}
  }
  await writeFile(out+'/archive.json',JSON.stringify(report,null,2)+'\n');
}finally{app.server.closeAllConnections();await app.close();}
