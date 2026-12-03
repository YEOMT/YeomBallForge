import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createGameServer} from '../apps/server/index.js';
import {sourceFingerprint} from './source-fingerprint.mjs';
const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href),out=process.env.UI_DETAILS_OUT||'artifacts/v24-ui-details';await fs.mkdir(out,{recursive:true});
const report={scope:'Focused actual browser render of explicit UI fixtures. Candidate stats and Lv18 exterior come from legal shared content/engine; result summary is a labeled presentation fixture, not combat outcome evidence. Hit-target measurements are CSS boxes, not physical touch tests.',sourceBefore:await sourceFingerprint('.'),checks:[],errors:[],screenshots:[],targets:[]};
const app=createGameServer({password:'v24-ui-details',production:false});await new Promise(r=>app.server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage();page.on('pageerror',e=>report.errors.push(e.stack));page.on('response',r=>{if(r.status()>=400)report.errors.push(r.status()+' '+r.url());});await page.goto('http://127.0.0.1:'+app.server.address().port);
 for(const [width,height]of [[1920,1080],[1280,720],[1024,768],[390,844],[360,800],[844,390]]){
  await page.setViewportSize({width,height});
  for(const screen of ['candidate','unlock','result']){
   const data=await page.evaluate(async screen=>{
    window.detailView?.destroy();const[{renderForge},{paintForgePreview},{getBall},{initialBuild},{RankingView,summaryLines}]=await Promise.all([import('/forge-view.js'),import('/forge-preview.js'),import('/packages/content/balls.js'),import('/packages/content/forge.js'),import('/ranking-view.js')]);
    document.body.innerHTML='<main class="sf-session" style="padding:16px;max-width:1100px;margin:auto"><section id="fixture"></section></main>';const root=document.querySelector('#fixture'),old=getBall('earth-4-mace'),b={...initialBuild(),...old,ballId:old.id,classId:'mace',id:'me',instanceId:'ui-fixture',level:17,slotId:0,revision:1,path:'earth',element:'earth',traitId:'steady',pendingChoice:true,tickets:50},receipt={resultId:'ui-unlock',success:true,level:17,tier:3,previous:16,ticketCost:2,acknowledged:screen==='candidate'};b.lastForge=receipt;
    if(screen==='result'){
     const ready=getBall('earth-3-mace'),chosen={...b,...ready,ballId:ready.id,pendingChoice:false,lastForge:null},summary={slotId:0,instanceId:'ui-fixture',buildRevision:2,level:17,damage:40,rankBefore:2,rankAfter:1},recent={matchId:'ui-record-fixture',result:'win',ratingDelta:16,summary,highlights:[{id:'ui-record-fixture:impact:1',label:'가장 큰 실제 타격',damage:40,fromTick:0,toTick:240}]};
     const s={teacher:false,root,options:{sound:false},busy:false,connection:{ready:true},me:{id:'me',name:'테스트',rating:1016,rank:1,inventory:{slots:[chosen,null,null],growSlotId:0,battleSlotId:0,tickets:50},recentMatches:[recent]},room:{phase:'ACTIVE',paused:false,runId:'ui-fixture',players:[],ranking:{top10:[]}},cmd:async()=>{},notify:()=>{}};
     const view=new RankingView(root,s);window.detailView=view;view.tab='live';view.update();const h=root.querySelector('[data-action=highlight]');if(!h||JSON.parse(h.dataset.value)[0]!==recent.matchId)throw Error('No direct original clip');if(summaryLines(summary).some(x=>/slotId|revision|level|buildRevision/.test(x)))throw Error('Internal identity leaked');return {directClip:true,identityHidden:true};
    }
    root.innerHTML=renderForge({me:b,room:{phase:'ACTIVE',paused:false,ranking:{remainingMs:10000}},busy:false,receiptReady:false},{ranking:true});
    if(screen==='candidate'){const d=root.querySelector('.sf-candidate-detail');if(!d)throw Error('Missing candidate comparison');d.open=true;if(d.querySelectorAll('tbody tr').length!==3||!d.textContent.includes('약점'))throw Error('Missing actual comparison');return {comparison:true,rows:3};}
    paintForgePreview(root,b);const c=root.querySelector('[data-domain-unlock-preview]');if(c?.dataset.previewDomain!=='domain-mace'||c.dataset.previewLevel!=='18')throw Error('Preview did not use actual domain state');return {actualDomain:c.dataset.previewDomain,disclosure:root.querySelector('.sf-unlock-preview figcaption').textContent};
   },screen);
   await page.waitForTimeout(screen==='unlock'?1200:80);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,screen+' overflow');
   const targets=await page.locator('button:visible,summary:visible').evaluateAll(nodes=>nodes.map(n=>({label:n.textContent.trim().slice(0,45),width:n.getBoundingClientRect().width,height:n.getBoundingClientRect().height,disabled:n.disabled??false})));const small=targets.filter(n=>n.width<43.9||n.height<43.9);assert.deepEqual(small,[],screen+' targets below 44px');
   const first=page.locator('button:visible,summary:visible').first();await first.focus();await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>document.activeElement!==document.body),true);report.targets.push({width,height,screen,count:targets.length,minimumWidth:Math.min(...targets.map(n=>n.width)),minimumHeight:Math.min(...targets.map(n=>n.height))});report.checks.push({width,height,screen,...data});const file=screen+'-'+width+'x'+height+'.png';await page.screenshot({path:path.join(out,file),fullPage:false});report.screenshots.push(file);
  }
 }
 assert.deepEqual(report.errors,[]);report.complete=true;
}catch(error){report.failure=error.stack;}
finally{await browser.close();await app.close();report.sourceAfter=await sourceFingerprint('.');report.sourceStable=report.sourceBefore.sha256===report.sourceAfter.sha256;report.status=report.complete&&!report.failure&&report.sourceStable?'PASS':'FAIL';await fs.writeFile(path.join(out,'report.json'),JSON.stringify(report,null,2));}
console.log(JSON.stringify({status:report.status,checks:report.checks.length,sourceStable:report.sourceStable,errors:report.errors,failure:report.failure,out}));if(report.status!=='PASS')process.exitCode=1;
