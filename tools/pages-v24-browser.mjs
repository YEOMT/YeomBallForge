import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {sourceFingerprint} from './source-fingerprint.mjs';

const smoke=process.argv.includes('--smoke'),out=process.env.PAGES_OUT||'docs/evidence-v2.4/performance/pages'+(smoke?'-smoke':'')+'.json';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(path.resolve(process.env.PLAYWRIGHT_MODULE)).href:'playwright');
const root=path.resolve('dist'),prefix='/YeomBallForge/',errors=[],requests=[];
const report={startedAt:new Date().toISOString(),scope:'Local production dist served at /YeomBallForge/. Exact copied-source freshness, subpath imports, offline practice, 78 portraits and 77 domains at Lv18/19/20. This is not a GitHub Pages deployment, WSS connection or performance test.',smoke,checks:[],errors};
const sha=data=>createHash('sha256').update(data).digest('hex');
async function manifest(directory){
 const entries=[];
 async function walk(rel=''){for(const entry of await fs.readdir(path.join(directory,rel),{withFileTypes:true})){const next=rel?rel+'/'+entry.name:entry.name;if(entry.isDirectory())await walk(next);else if(entry.isFile()){const data=await fs.readFile(path.join(directory,next));entries.push({path:next,bytes:data.length,sha256:sha(data)});}else throw Error('Unsupported file '+next);}}
 await walk();entries.sort((a,b)=>a.path.localeCompare(b.path));return entries;
}
async function distFingerprint(){const files=await manifest(root);assert.ok(files.length,'Run npm run build first');return {files:files.length,bytes:files.reduce((n,f)=>n+f.bytes,0),sha256:sha(JSON.stringify(files)),algorithm:'SHA-256 of sorted relative paths, sizes and SHA-256 content hashes',manifest:files};}
async function verifyFreshBuild(dist){
 const actual=new Map(dist.manifest.map(f=>[f.path,f]));let checked=0;
 for(const [source,prefix]of [['public',''],['packages/content','packages/content/'],['packages/protocol','packages/protocol/'],['packages/sim','packages/sim/'],['packages/replay','packages/replay/']])for(const entry of await manifest(path.resolve(source))){if(source==='public'&&entry.path==='config.js')continue;const expected=actual.get(prefix+entry.path);assert.ok(expected,'Missing built '+prefix+entry.path);assert.equal(expected.sha256,entry.sha256,'Stale build '+prefix+entry.path);checked++;}
 assert.ok(actual.has('.nojekyll'));return {comparedFiles:checked,config:'generated config verified in browser',exactCopiedSource:true};
}
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2'};
const server=http.createServer(async(req,res)=>{try{const url=new URL(req.url,'http://localhost');if(!url.pathname.startsWith(prefix)){res.writeHead(404).end();return;}const rel=decodeURIComponent(url.pathname.slice(prefix.length))||'index.html',file=path.resolve(root,rel);if(!file.startsWith(root+path.sep))throw Error('invalid path');res.setHeader('Content-Type',mime[path.extname(file)]??'application/octet-stream');res.end(await fs.readFile(file));}catch{res.writeHead(404).end();}});
let browser,checksComplete=false;
try{
 report.sourceBefore=await sourceFingerprint('.');report.distBefore=await distFingerprint();report.freshness=await verifyFreshBuild(report.distBefore);
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 browser=await chromium.launch({headless:true});report.browser=browser.version();report.node=process.version;
 const page=await browser.newPage({viewport:{width:390,height:844}});page.on('pageerror',e=>errors.push(e.stack));page.on('response',r=>{requests.push(r.url());if(r.status()>=400)errors.push(r.status()+' '+r.url());});page.on('websocket',ws=>errors.push('Unexpected network classroom attempt '+ws.url()));
 await page.goto('http://127.0.0.1:'+server.address().port+prefix);await page.waitForFunction(()=>typeof window.openForgePractice==='function');assert.equal(await page.evaluate(()=>window.BALLFORGE_CONFIG.version),'2.4.0');assert.equal(await page.evaluate(()=>window.BALLFORGE_CONFIG.wsUrl),'');assert.equal(await page.evaluate(()=>window.BALLFORGE_CONFIG.requiresBackend),true);
 await page.locator('[data-open=practice]:visible').click();await page.locator('[data-action=beginGrowth]').click();await page.locator('[data-action=growthAnswer]').first().waitFor();report.checks.push('Offline quiz practice at actual /YeomBallForge/ subpath, no WSS configured or attempted');
 const coverage=await page.evaluate(async({smoke})=>{
  const [{openDemo,closeLab},{BALL_CATALOG},{CLASSES},{DOMAINS,domainFor},{createDemoArena},{stepArena,arenaSnapshot}]=await Promise.all([import('./replay-lab.js'),import('./packages/content/balls.js'),import('./packages/content/classes.js'),import('./packages/content/domains.js'),import('./packages/sim/demo.js'),import('./packages/sim/arena.js')]);
  if(Object.keys(CLASSES).length!==78||Object.keys(DOMAINS).length!==77)throw Error('Profile/domain count mismatch');
  const definitions=[];for(const [id,d]of Object.entries(DOMAINS)){for(const level of [18,19,20]){const form=BALL_CATALOG.find(b=>b.classId===id&&b.level===level-1);if(!form||!d['grade'+level]||!d.counterplay||domainFor({...form,ballId:form.id})?.domainId!==d.domainId)throw Error('Missing legal domain '+id+' '+level);definitions.push({id,level,domainId:d.domainId,ballId:form.id});}}
  const ids=smoke?['basic','mace','chronarch']:Object.keys(CLASSES),d=document.createElement('dialog'),demos=[];document.body.append(d);
  for(const profile of ids){
   const normal=BALL_CATALOG.find(b=>b.classId===profile&&b.level===(profile==='basic'?0:15));await openDemo(d,normal.id,{sound:false,reduced:true});if(!d.open||!d.querySelector('canvas'))throw Error('No ordinary scene '+profile);closeLab(d);demos.push({profile,kind:'ordinary',level:normal.level+1});
   if(profile==='basic')continue;
   for(const level of [18,19,20]){const form=BALL_CATALOG.find(b=>b.classId===profile&&b.level===level-1),arena=createDemoArena(form,{domain:true,level,seed:240403});for(let i=0;i<20;i++)stepArena(arena);const snapshot=arenaSnapshot(arena),owner=snapshot.domain?.regions?.find(r=>r.ownerId==='demo');if(owner?.domainId!==DOMAINS[profile].domainId||owner.level!==level)throw Error('Domain failed actual activation '+profile+' '+level);await openDemo(d,form.id,{awakening:true,level,sound:false,reduced:true});if(!d.open||!d.querySelector('canvas'))throw Error('No domain canvas '+profile+' '+level);closeLab(d);demos.push({profile,kind:'prepared-domain',level,domainId:owner.domainId});}
  }
  d.remove();const assets=[...new Set(BALL_CATALOG.map(b=>b.portraitKey))];for(const key of assets){const response=await fetch('./assets/balls/'+key+'.svg');if(!response.ok||!(await response.text()).includes('<svg'))throw Error('Invalid portrait '+key);}
  return {profiles:Object.keys(CLASSES).length,domainProfiles:Object.keys(DOMAINS).length,definitions,demos,portraits:assets.length};
 },{smoke});
 assert.equal(coverage.definitions.length,231);assert.equal(coverage.portraits,78);assert.equal(coverage.demos.length,smoke?9:309);report.coverage=coverage;report.checks.push('All 77 domain definitions × 3 grades have legal forms and text');report.checks.push((smoke?'9 smoke':'309 complete')+' actual demo dialogs / canvas paths; every checked domain activated through engine');assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await page.waitForTimeout(100);assert.deepEqual(errors,[]);checksComplete=true;
 if(!smoke){
  const corrections=JSON.parse(await fs.readFile('docs/evidence-v2.4/description-corrections.json','utf8'));
  const metadata=await page.evaluate(async()=>{const[{BALL_CATALOG},{CLASSES},{DOMAINS},{AWAKENINGS}]=await Promise.all([import('./packages/content/balls.js'),import('./packages/content/classes.js'),import('./packages/content/domains.js'),import('./packages/content/awakening.js')]);return['bubble_crafter','thread_puppet','ember_pact'].map(id=>({id,name:CLASSES[id].name,ballId:BALL_CATALOG.find(b=>b.classId===id&&b.level===19).id,grade20:DOMAINS[id].grade20,trigger:AWAKENINGS[id].trigger,effect:AWAKENINGS[id].effect,actionTiming:AWAKENINGS[id].actionTiming}));});
  const texts=JSON.stringify(metadata);for(const file of corrections.files)for(const replacement of file.replacements){assert.ok(texts.includes(replacement.new),'Fresh built metadata missing correction: '+replacement.new);assert.ok(!texts.includes(replacement.old),'Old incorrect metadata remained: '+replacement.old);}
  const evidenceDir=path.join(path.dirname(out),'corrected-descriptions-final');await fs.mkdir(evidenceDir,{recursive:true});report.correctedDescriptions={metadata,exactCorrections:12,views:[],screenshots:[]};
  for(const viewport of[{width:1280,height:900},{width:390,height:844}])for(const row of metadata){
   await page.setViewportSize(viewport);await page.evaluate(()=>window.openForgeCodex());await page.locator('[data-codex-tier]').selectOption('1');await page.locator('[data-codex-search]').fill(row.name);await page.locator('.sf-ball-details summary').first().click();
   const paragraph=page.locator('.sf-ball-details .ball-awakening').first();await paragraph.scrollIntoViewIfNeeded();assert.ok(await paragraph.isVisible());const cardText=await paragraph.innerText();assert.ok(cardText.includes(row.grade20));assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);const cardShot=row.id+'-card-'+viewport.width+'.png';await page.screenshot({path:path.join(evidenceDir,cardShot),fullPage:false});
   await page.locator('.sf-domain-demos summary').first().click();await page.locator('[data-codex-awakening="'+row.ballId+'"]').click();const status=page.locator('dialog[open] [data-replay-status]');await status.waitFor();await status.scrollIntoViewIfNeeded();const demoText=await status.innerText();assert.ok(demoText.startsWith(row.grade20));assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);const demoShot=row.id+'-demo-'+viewport.width+'.png';await page.screenshot({path:path.join(evidenceDir,demoShot),fullPage:false});
   report.correctedDescriptions.views.push({id:row.id,viewport,cardText,demoText,cardVisible:true,demoVisible:await status.isVisible(),noHorizontalOverflow:true});report.correctedDescriptions.screenshots.push(cardShot,demoShot);await page.locator('dialog[open] .sf-replay button[value=close]').click();
  }
  report.checks.push('Three corrected Lv20 profiles visibly match current descriptions in actual codex cards and demo status at PC/mobile widths; all12 metadata replacements present');
 }
}catch(error){report.failure=error.stack;}
finally{
 await browser?.close();if(server.listening)await new Promise(r=>server.close(r));
 try{report.sourceAfter=await sourceFingerprint('.');report.distAfter=await distFingerprint();report.sourceStable=report.sourceBefore?.sha256===report.sourceAfter.sha256;report.distStable=report.distBefore?.sha256===report.distAfter.sha256;if(!report.sourceStable)report.failure??='Runtime source changed during Pages verification';if(!report.distStable)report.failure??='dist changed during Pages verification';}catch(error){report.failure??=error.stack;}
 report.finishedAt=new Date().toISOString();report.requests=requests.length;report.status=checksComplete&&!report.failure&&!errors.length&&report.sourceStable&&report.distStable?(smoke?'SMOKE_PASS':'PASS'):'FAIL';await fs.mkdir(path.dirname(out),{recursive:true});await fs.writeFile(out,JSON.stringify(report,null,2));
}
console.log(JSON.stringify({status:report.status,checks:report.checks,demos:report.coverage?.demos.length,portraits:report.coverage?.portraits,sourceStable:report.sourceStable,distStable:report.distStable,failure:report.failure,errors,out}));if(report.status==='FAIL')process.exitCode=1;
