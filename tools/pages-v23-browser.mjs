import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {sourceFingerprint} from './source-fingerprint.mjs';
const {chromium}=await import(pathToFileURL(path.resolve(process.env.PLAYWRIGHT_MODULE)));
const root=path.resolve('dist'),prefix='/YeomBallForge/',errors=[],requests=[],report={scope:'Functional verification of local dist under the actual Pages subpath; not a public deployment or performance measurement',startedAt:new Date().toISOString(),checks:[],errors};
async function distFingerprint(){
 const files=[];
 async function walk(rel=''){for(const entry of await fs.readdir(path.join(root,rel),{withFileTypes:true})){const next=rel?rel+'/'+entry.name:entry.name;if(entry.isDirectory())await walk(next);else if(entry.isFile())files.push(next);else throw Error('Unsupported dist entry: '+next);}}
 await walk();assert.ok(files.length,'dist must contain a completed build');
 const hash=createHash('sha256'),manifest=[];let bytes=0;
 for(const file of files.sort()){const data=await fs.readFile(path.join(root,file));hash.update(file+'\0');hash.update(data);hash.update('\0');bytes+=data.length;manifest.push({path:file,bytes:data.length,sha256:createHash('sha256').update(data).digest('hex')});}
 return {algorithm:'SHA-256 of sorted dist-relative paths and bytes',scope:['dist'],files:files.length,bytes,sha256:hash.digest('hex'),manifest};
}
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2'};
const server=http.createServer(async(req,res)=>{try{const url=new URL(req.url,'http://localhost');if(!url.pathname.startsWith(prefix)){res.writeHead(404).end();return;}const rel=decodeURIComponent(url.pathname.slice(prefix.length))||'index.html',file=path.resolve(root,rel);if(!file.startsWith(root+path.sep))throw Error('invalid path');res.setHeader('Content-Type',mime[path.extname(file)]??'application/octet-stream');res.end(await fs.readFile(file));}catch{res.writeHead(404).end();}});
let browser,checksComplete=false;
try{
 report.sourceBefore=await sourceFingerprint(process.cwd());report.distBefore=await distFingerprint();
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});const origin='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({headless:true});
 const page=await browser.newPage({viewport:{width:390,height:844}});page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{requests.push(r.url());if(r.status()>=400)errors.push(r.status()+' '+r.url());});page.on('websocket',ws=>errors.push('Unexpected network classroom attempt '+ws.url()));
 await page.goto(origin+prefix);await page.waitForFunction(()=>typeof window.openForgePractice==='function');assert.equal(await page.evaluate(()=>window.BALLFORGE_CONFIG.version),'2.3.0');
 await page.locator('[data-open=practice]').click();await page.locator('[data-action=beginGrowth]').click();await page.locator('[data-action=growthAnswer]').first().waitFor();report.checks.push('offline practice at /YeomBallForge/');
 const result=await page.evaluate(async()=>{const [{openDemo,closeLab},{BALL_CATALOG},{CLASSES}]=await Promise.all([import('./replay-lab.js'),import('./packages/content/balls.js'),import('./packages/content/classes.js')]);let count=0;const d=document.createElement('dialog');document.body.append(d);for(const profile of Object.keys(CLASSES))for(const awakening of profile==='basic'?[false]:[false,true]){const b=BALL_CATALOG.find(b=>b.classId===profile&&b.tier===(awakening?1:profile==='basic'?20:5));await openDemo(d,b.id,{awakening,sound:false,reduced:true});if(!d.open||!d.querySelector('canvas'))throw new Error(profile);closeLab(d);count++;}d.remove();const assets=[...new Set(BALL_CATALOG.map(b=>b.portraitKey))];for(const key of assets){const r=await fetch('./assets/balls/'+key+'.svg');if(!r.ok)throw Error('portrait '+key);}return {demos:count,portraits:assets.length};});assert.equal(result.demos,155);assert.equal(result.portraits,78);report.checks.push(result);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 await new Promise(r=>setTimeout(r,100));assert.deepEqual(errors,[]);checksComplete=true;
}catch(e){report.failure=e.stack;}
finally{
 try{await browser?.close();}catch(e){report.failure??=e.stack;}
 try{if(server.listening)await new Promise(r=>server.close(r));}catch(e){report.failure??=e.stack;}
 try{
  report.sourceAfter=await sourceFingerprint(process.cwd());report.distAfter=await distFingerprint();
  report.sourceStable=report.sourceBefore?.sha256===report.sourceAfter.sha256;
  report.distStable=report.distBefore?.sha256===report.distAfter.sha256;
  if(!report.sourceStable)report.failure??='Runtime source changed during Pages verification';
  if(!report.distStable)report.failure??='dist changed during Pages verification';
 }catch(e){report.failure??=e.stack;report.sourceStable=false;report.distStable=false;}
 report.status=checksComplete&&!report.failure&&!errors.length&&report.sourceStable&&report.distStable?'PASS':'FAIL';
 report.finishedAt=new Date().toISOString();report.requests=requests.length;
 await fs.mkdir('artifacts',{recursive:true});await fs.writeFile('artifacts/v23-pages-browser.json',JSON.stringify(report,null,2));
}
console.log(JSON.stringify({status:report.status,checks:report.checks,errors,sourceStable:report.sourceStable,distStable:report.distStable,sourceSha:report.sourceAfter?.sha256,distSha:report.distAfter?.sha256,failure:report.failure}));
if(report.status!=='PASS')process.exitCode=1;
