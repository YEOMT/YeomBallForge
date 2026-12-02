import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
if(!process.env.V23_BASELINE||!process.env.PLAYWRIGHT_MODULE)throw Error('V23_BASELINE and PLAYWRIGHT_MODULE required');
const {createGameServer}=await import(pathToFileURL(path.resolve(process.env.V23_BASELINE,'apps/server/index.js')).href);
const {chromium}=await import(pathToFileURL(path.resolve(process.env.PLAYWRIGHT_MODULE)).href);
const app=createGameServer({password:'v23-baseline-only',production:false});await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+app.server.address().port,out='artifacts/v2.3-ui-before';await fs.mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true}),host=await browser.newPage({viewport:{width:1440,height:900}}),student=await browser.newPage({viewport:{width:360,height:800}});
try{
  await host.goto(origin);await host.screenshot({path:out+'/home-before.png',fullPage:true});await host.locator('[data-open=create]').click();await host.locator('[name=password]').fill('v23-baseline-only');await host.locator('.entry-form [type=submit]').click();await host.locator('.sf-code').waitFor();const code=(await host.locator('.sf-code').innerText()).replace(/\s/g,'');
  await student.goto(origin+'/?code='+code);await student.locator('[name=name]').waitFor();await student.screenshot({path:out+'/entry-before.png',fullPage:true});await student.locator('[name=name]').fill('별사탕');await student.locator('.entry-form [type=submit]').click();await student.locator('.sf-wait').waitFor();await student.screenshot({path:out+'/lobby-before.png',fullPage:true});await host.screenshot({path:out+'/host-lobby-before.png',fullPage:true});
  await fs.writeFile(out+'/baseline-capture.json',JSON.stringify({baseline:path.resolve(process.env.V23_BASELINE),scope:'Actual untouched v2.2 main 628c81a HTTP/browser; local, no deployment',screens:['home-before.png','entry-before.png','lobby-before.png','host-lobby-before.png']},null,2));
}finally{await browser.close();await app.close();}
