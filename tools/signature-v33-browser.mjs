import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {SIGNATURE_CLASSES as classes,signatureName} from '../packages/content/signature-v3.js';
const hidden=Object.values(classes).filter(c=>c.hidden);

export async function guideAudit(p,known,report,tag,out){
  const overlay=p.locator('.art-shelf:visible');
  const embedded=tag!=='anonymous';
  if(embedded){
    await p.locator('[data-action="fieldGuide"]').click();
    await overlay.waitFor();
  }
  const guide=overlay.locator('.sig-guide');
  if(!await guide.evaluate(el=>el.open))await guide.locator('summary').click();
  assert.equal(await overlay.locator('.art-grid:not(.art-rare) img').count(),12);
  assert.equal(await overlay.locator('.art-rare img').count(),known.length);
  for(const c of hidden){
    await guide.locator('select').first().selectOption(c.id);
    const text=await guide.locator('.sg-info').innerText();
    if(known.includes(c.id)){
      await guide.locator('select').last().selectOption('20');
      assert.ok((await guide.innerText()).includes(c.n[4]));
      assert.equal(await guide.locator('li').count(),3);
      continue;
    }
    assert.ok(text.includes('???')&&text.includes(c.n[0]),tag+' '+c.id);
    const html=await overlay.innerHTML();
    for(const secret of [...c.n.slice(1),c.desc,...c.a.flat(),...c.u.flat(),'/classes/'+c.visualId+'/']){
      assert(!html.includes(secret),tag+' exposed '+secret);
    }
    assert.equal(await guide.locator('.sg-info img, .sg-info li').count(),0);
  }
  if(known[0]){
    await guide.locator('select').first().selectOption(known[0]);
    await guide.locator('select').last().selectOption('20');
  }
  if(['anonymous','accepted','teacher'].includes(tag)){
    await guide.scrollIntoViewIfNeeded();
    await p.screenshot({path:out+'/codex-'+tag+'.png',animations:'disabled'});
  }
  (report.catalog??=[]).push({tag,known});
  if(embedded)await p.locator('dialog[open] [value=cancel]').click();
}

// Render genuine forge and guide components at the boundary on both sides
// of each evolution. This isolated fixture has no classroom connection.
export async function verifyNames(page,report,out){
  const p=await page('/health');
  const names=(await readFile('spec/data/signature-v33-names.csv','utf8')).trim().split(/\r?\n/).slice(1).map(l=>l.split(','));
  await p.setViewportSize({width:360,height:800});
  const samples=await p.evaluate(async names=>{
    document.body.innerHTML='<main class="sf-session"><div class="ranking-app"><section></section></div></main>';
    await Promise.all(['style','session','ranking','signature','classroom-v33'].map(css=>new Promise((resolve,reject)=>{
      const link=document.createElement('link');link.rel='stylesheet';link.href='/'+css+'.css';
      link.onload=resolve;link.onerror=reject;document.head.append(link);
    })));
    const {signaturePreset}=await import('/packages/content/signature-build.js');
    const {signatureForge}=await import('/signature-forge.js');
    const {drawEmblem}=await import('/arena.js');
    const {weightLine}=await import('/ball-ui.js');
    const {signatureStats}=await import('/packages/content/signature-stats.js');
    for(const [classId] of names)for(let level=0;level<20;level++){
      const {bodyDamage,maxHp}=signatureStats(classId,level);
      const preview=document.createElement('div');
      preview.innerHTML=weightLine({classId,level});
      const [health,contact]=[...preview.querySelectorAll('b')].map(el=>Number(el.textContent));
      const compact=weightLine({classId,level},{compact:true});
      if(compact!=='<small>HP '+health+' · 기본 충돌 '+contact+'</small>'||
          contact!==Math.round(bodyDamage*10)/10||health!==Math.round(maxHp*10)/10)
        throw Error('Stats mismatch '+classId+' '+level);
    }
    const root=document.querySelector('section'),samples=[];
    for(const [job,...namesForJob] of names)for(const [i,lv] of [1,2,4,5,9,10,15,16,19,20].entries()){
      const b={...signaturePreset(job,lv-1,'abc','b'),slotId:0,tickets:90};
      root.innerHTML=signatureForge({me:b,room:{phase:'ACTIVE'},options:{}});
      root.querySelector('details').open=true;
      drawEmblem(root.querySelector('canvas'),b);
      const title=root.querySelector('.sig-current h3'),expected=i===0?'기본 공':namesForJob[Math.floor((i-1)/2)];
      if(title.textContent!==expected||b.ballName!==expected||title.scrollWidth>title.clientWidth+1||
        title.scrollHeight>title.clientHeight+1||document.documentElement.scrollWidth>innerWidth)
        throw Error([job,lv,expected,b.ballName,title.outerHTML,title.offsetWidth,document.documentElement.scrollWidth].join('/'));
      samples.push({job,lv,name:title.textContent,stats:root.querySelector('.sf-weight').textContent});
    }
    const {preloadVisuals}=await import('/visual-assets.js');
    const last=signaturePreset('muhahan',19,'abc','b');
    await preloadVisuals([last]);
    drawEmblem(root.querySelector('canvas'),last);
    return samples;
  },names);
  assert.equal(samples.length,170);
  report.statPreviews=names.length*20;
  report.evolutions=samples;
  await p.screenshot({path:out+'/stats-360.png',animations:'disabled'});
  await p.close();
}

export async function receiptCapture(p,lv,b,report,out){
  const from=signatureName(b.classId,lv-2),to=signatureName(b.classId,lv-1);
  const card=p.locator('.sig-evolved');
  await card.waitFor({state:'attached'});
  const text=await card.textContent();
  assert.equal(text,from+' → '+to);
  (report.receipts??=[]).push({lv,from,to,...p.viewportSize()});
  // Capture the first painted frame before foreground acknowledgement.
  await p.screenshot({path:out+'/receipt-'+lv+'.png',animations:'disabled'});
}
