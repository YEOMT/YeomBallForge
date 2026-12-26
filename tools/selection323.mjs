// Use the real local server and student UI. Only the starting level and
// enhancement draws are fixed, to exercise all four new portraits in order.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {setTimeout as wait} from 'node:timers/promises';
import {createGameServer} from '../apps/server/index.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {SIGNATURE_HANDSHAKE as meta} from '../packages/protocol/index.js';
import {TestPeer} from './ws-client.js';

const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
const password=randomUUID(),game=createGameServer({production:false,password,origins:[]});
game.server.listen(0,'127.0.0.1');await once(game.server,'listening');
const base='http://127.0.0.1:'+game.server.address().port+'/',ws=base.replace('http:','ws:')+'ws';
const report={version:meta.buildVersion,browser:browser.version(),checks:[],errors:[]};
const out=process.argv[2]??'docs/evidence-v3.23.0/selection';
await mkdir(out,{recursive:true});
const expected=['sig_stormcloud','sig_blackfang','sig_tagbomb','sig_baseball'];
async function until(condition){
  const end=Date.now()+12000;
  while(!condition()){assert.ok(Date.now()<end,'Room did not update');await wait(30);}
}
async function check(width,height){
  const teacher=await TestPeer.connect(ws),other=await TestPeer.connect(ws);
  const {code}=await teacher.send('create',{...meta,password});
  await other.send('join',{...meta,name:'다온',code});
  const room=game.rooms.get(code),mobile=width<1024;
  const p=await browser.newPage({viewport:{width,height},isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
  const shot=label=>p.screenshot({path:out+'/'+label+'-'+width+'x'+height+'.png',scale:'css',animations:'disabled'});
  const press=async el=>mobile?el.tap():el.click();
  const action=id=>p.locator('[data-action="'+id+'"]:visible').first();
  p.setDefaultTimeout(24000);
  p.on('pageerror',e=>report.errors.push(e.message));
  p.on('response',r=>{if(r.status()>=400)report.errors.push(r.status()+' '+new URL(r.url()).pathname)});
  await p.route('**/*',route=>route.request().url().startsWith(base)?route.continue():route.abort());
  try{
    await p.goto(base+'?code='+code);
    await p.locator('.entry-form [name=name]').fill('한빛');
    await press(p.locator('.entry-form [type=submit]'));
    await until(()=>room.active().length===2);
    await teacher.send('start');await teacher.until(t=>t.state?.room.phase==='QUIZ');
    const [,student]=room.active(),ball=()=>student.inventory.slots[0];
    Object.assign(ball(),signaturePreset('sig_pure_basic',3));
    const draws=[0,.039999,12.5/16];
    const extras=[12.5/15,12.5/14,12.5/13];
    room.signatureDraw=()=>draws.shift();room.signatureCandidateDraw=()=>extras.shift();
    await teacher.send('advance',{confirm:true});
    await press(action('enhance')); // Student UI acknowledges the animation automatically.
    const cards=p.locator('.rare-picks .rare-pick'),confirm=action('sigConfirm');
    await cards.nth(3).waitFor();
    const original=structuredClone(ball().hiddenOffer);
    assert.deepEqual(original.candidates,expected);
    assert.equal(draws.length,0);
    if(width===360){
      await p.reload();await cards.nth(3).waitFor();
      assert.deepEqual(ball().hiddenOffer,original);
    }
    assert.deepEqual(await cards.evaluateAll(nodes=>nodes.map(n=>n.dataset.value)),expected);
    await p.evaluate(async()=>{
      await document.fonts.ready;
      await Promise.all([...document.querySelectorAll('.rare-picks img')].map(el=>el.decode()));
    });
    const measure=()=>p.evaluate(()=>{
      const box=el=>{const {x,y,width,height}=el.getBoundingClientRect();return [x,y,width,height].map(Math.round)};
      const area=[...document.querySelectorAll('.rare-picks .rare-pick,.sig-rare time,.sig-rare-keep button')];
      const overflow=Math.max(document.documentElement.scrollWidth-innerWidth,...area.map(el=>el.scrollWidth-el.clientWidth));
      return {cards:area.slice(1,5).map(box),timer:box(area[0]),actions:area.slice(5).map(box),overflow};
    });
    const before=await measure();
    const info=p.locator('.rare-picks .sig-inspect').last();
    await press(info);
    assert.equal(await info.getAttribute('aria-expanded'),'true');assert.ok(await confirm.isDisabled());
    await press(info);
    await press(cards.nth(3));await p.waitForFunction(()=>document.querySelector('.rare-pick[aria-pressed=true]'));
    assert.equal(await cards.nth(3).getAttribute('aria-pressed'),'true');
    assert.ok(await confirm.isEnabled());
    const layout=await measure();
    assert.deepEqual(layout.cards,before.cards);
    assert.deepEqual(layout.actions,before.actions);
    await shot('offer');
    console.log(width,JSON.stringify(layout));
    assert.ok(layout.overflow<=1);
    const columns=new Set(layout.cards.map(r=>r[0])).size;
    assert.equal(columns,width<500?2:4);
    assert.ok([...layout.cards,layout.timer,...layout.actions].every(([x,y,w,h])=>x>=0&&y>=0&&w>0&&h>0&&x+w<=width+1&&y+h<=height+1));
    await press(confirm);await until(()=>ball().classId==='sig_baseball');
    assert.equal(ball().level,1);assert.equal(student.inventory.tickets,9);
    report.checks.push({width,height,...layout,columns,order:expected,tipIndependent:true,layoutShiftPx:0,reloaded:width===360,
      accepted:ball().classId,displayLevel:ball().level+1,tickets:student.inventory.tickets});
  }catch(e){
    await shot('error').catch(()=>{});console.error(report.errors);throw e;
  }finally{await p.close();other.disconnect();teacher.disconnect()}
}
try{
  for(const [width,height] of [[360,800],[390,844],[844,390],[768,1024],[1440,900]])await check(width,height);
  assert.deepEqual(report.errors,[]);
  await writeFile(out+'/selection.json',JSON.stringify(report,null,2)+'\n');
}finally{await game.close();await browser.close()}
