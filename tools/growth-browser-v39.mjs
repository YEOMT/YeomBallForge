// Local browser checks with real components and deterministic inventory fixtures.
import {pathToFileURL} from 'node:url';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const engine=process.argv[2]||'chromium',out=process.argv[3]||'artifacts/v391/growth';
const driver=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const b=await driver[engine].launch(engine==='chromium'?{executablePath:process.env.CHROME_PATH||undefined}:{});
await mkdir(out,{recursive:true});
const report={engine,version:b.version(),layouts:[],errors:[]};
try{
  for(const [width,height,dpr] of [[360,800,2],[390,844,2],[844,390,2],[1024,768,1],[1366,768,1],[1920,1080,1]]){
    const p=await b.newPage({viewport:{width,height},deviceScaleFactor:dpr,hasTouch:width<1200,isMobile:width<900});
    p.setDefaultTimeout(60000);
    p.on('pageerror',e=>report.errors.push(e.message));
    await p.route('**/*',async route=>{
      const f=decodeURIComponent(new URL(route.request().url()).pathname).slice(1)||'index.html';
      if(f.includes('..')||f.includes('\\'))return route.abort();
      try{await route.fulfill({path:f.startsWith('packages/')?f:'public/'+f});}catch{await route.abort();}
    });
    await p.goto('http://127.0.0.1/');
    await p.click('[data-open="art"]');
    await p.click('[data-stage="20"]');
    assert.equal(await p.locator('.art-grid:not(.art-rare) .sg-card').count(),16);
    assert.equal(await p.locator('.art-rare .sg-card').count(),8);
    await p.click('[data-guide-job="sig_bomb"]');
    await p.locator('.sg-pick select').last().selectOption('20');
    assert.match(await p.locator('.sg-info').innerText(),/도화왕복/);
    if(width===360){
      // A newly opened guide must still hide undiscovered art. Then install
      // the complete discovery list on a local, student-owned guide fixture.
      assert.equal(await p.locator('.art-rare .sg-card.is-secret').count(),8);
      report.guide=await p.evaluate(async()=>{
        const {guideMarkup,bindGuide}=await import('./signature-guide.js');
        const {SIGNATURE_CLASSES:jobs,signaturePick}=await import('./packages/content/signature-v3.js');
        const {choiceInfo}=await import('./signature-choice.js');
        const ids=Object.keys(jobs).filter(id=>id.startsWith('sig_'));
        const root=document.querySelector('#dialog-content');
        root.innerHTML=guideMarkup(ids);
        bindGuide(root,ids);
        const level=root.querySelector('.sg-pick select:last-child');
        const checked=[];
        for(const id of ids){
          root.querySelector('[data-guide-job="'+id+'"]').click();
          const panel=root.querySelector('.sg-info');
          const intro=jobs[id].intro||jobs[id].desc;
          if(!panel.textContent.includes(intro))throw Error('Missing guide intro '+id);
          checked.push('v3:'+id+':base:a');
          for(const n of [3,6,9,12,15,16,18,20]){
            level.value=String(n);level.dispatchEvent(new Event('change'));
            const choices=[...panel.querySelectorAll('li')];
            if(choices.length!==(n===16?2:3))throw Error('Wrong card count '+id+' '+n);
            for(const [i,row] of choices.entries()){
              const dir='abc'[i];
              const expected=signaturePick(id,n===16?'domain':n,dir);
              const info=choiceInfo(jobs[id],n,dir);
              if(expected.name!==(n===16||n===20?info.name:info.name+' Lv.'+n)||
                 !row.textContent.includes(info.name)||!info.description||
                 !row.textContent.includes(info.description)||!row.getBoundingClientRect().width)
                throw Error('Missing card '+expected.id);
              checked.push(expected.id);
            }
          }
        }
        return checked;
      });
      assert.equal(new Set(report.guide).size,168);
    }
    await p.click('#dismiss');
    await p.evaluate(async()=>{
      const {signaturePreset,initialSignature,signatureAction,signatureRef}=await import('./packages/content/signature-build.js');
      const {signatureQuote}=await import('./packages/content/signature-economy.js');
      const {signatureForge,refreshOfferClock,signatureDraft}=await import('./signature-forge.js');
      const {drawEmblem}=await import('./arena.js');
      const root=document.querySelector('#dialog-content');
      document.querySelector('#dialog-title').textContent='강화';
      document.querySelector('#overlay').showModal();
      const forge=(me,draft)=>{
        root.innerHTML=signatureForge({me,draft,room:{phase:'ACTIVE'},options:{},busy:false,receiptReady:true});
        refreshOfferClock(root,1000);drawEmblem(root.querySelector('[data-emblem]'),me);root.scrollTop=0;root.closest("dialog").scrollTop=0;
      };
      const prep=b=>Object.assign(b,{instanceId:'demo',generation:1,slotId:0,tickets:30});
      const upgrade=(b,draws)=>{
        const receipt=signatureAction(b,{type:'enhance',commandId:'enhance',protect:false,quote:signatureQuote(b),...signatureRef(b)},0,{draw:()=>draws.shift()});
        signatureAction(b,{type:'ackForge',resultId:receipt.resultId,...signatureRef(b)},1000);
      };
      window.stage=async step=>{
        if(step==='roster'){
          const me=prep(initialSignature());upgrade(me,[0]);
          forge(me,signatureDraft(me,'sigPreview','sig_brawler'));
        }else if(step==='offer'){
          const me=prep(signaturePreset('sig_bomb',19,'abc','a',1));upgrade(me,[0,0,.99]);forge(me);
        }else if(step==='ultimate'){
          const me=prep(signaturePreset('sig_bomb',18));upgrade(me,[0,.9]);forge(me);
        }else forge(prep(signaturePreset('sig_brawler',19,'cab','b',step-20)));
        await Promise.all([...root.querySelectorAll('img')].map(i=>{i.loading='eager';return i.decode();}));
        const buttons=[...root.querySelectorAll('button')];
        const bad=buttons.filter(btn=>{
          btn.scrollIntoView({block:'nearest',behavior:'instant'});
          const r=btn.getBoundingClientRect();
          return r.width===0||r.left<0||r.right>innerWidth+1||r.bottom>innerHeight+1||r.top<0||btn.scrollWidth>btn.clientWidth+2;
        }).map(b=>b.textContent.slice(0,14));
        root.scrollTop=0;root.closest("dialog").scrollTop=0;
        return {width:innerWidth,height:innerHeight,dpr:devicePixelRatio,step,bad,buttons:buttons.length,
          overflow:root.scrollWidth-root.clientWidth,text:root.innerText};
      };
    });
    for(const step of ['roster','offer','ultimate',20,21,22]){
      const row=await p.evaluate(s=>window.stage(s),step);
      const {text,...metrics}=row;
      report.layouts.push(metrics);
      if(step==='offer'){assert.match(text,/Lv.2로 전직/);assert.match(text,/27장/);assert.match(text,/환급/);}
      if(step==='roster')assert.equal(row.buttons,17);
      if(step==='ultimate')assert.match(text,/도화왕복/);
      if(step===20||step===21)assert.ok(text.includes('성공 '+(step===20?3:2)+'%'));
      if(step===22)assert.ok(text.includes('최고 레벨')&&!text.includes('Lv.23'));
      if(row.bad.length||row.overflow>1||engine==='chromium'&&[360,1366].includes(width)&&['offer','roster',21,22,'ultimate'].includes(step)){
        await p.screenshot({path:out+'/'+engine+'-'+width+'-'+step+'.png',animations:'disabled',scale:'css'});
      }
    }
    await p.close();console.log(width);
  }
  assert.deepEqual(report.errors,[]);
  assert.ok(report.layouts.every(r=>!r.bad.length&&r.overflow<=1));
}finally{
  await writeFile(out+'/'+engine+'.json',JSON.stringify(report,null,2)+'\n');
  await b.close();
}
