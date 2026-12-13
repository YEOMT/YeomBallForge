// Run after npm run build. Uses the shipped renderer, CSS, vocabulary and static preview.
import {createServer} from 'node:http';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {once} from 'node:events';
import {resolve,extname,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const output='docs/evidence-v3.3.1/student';
await mkdir(output,{recursive:true});
const engines=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const root=resolve('dist');
const server=createServer(async(req,res)=>{
  try{
    const file=resolve(root,'.'+(new URL(req.url,'http://localhost').pathname.replace(/\/$/,'/index.html')));
    if(!file.startsWith(root+sep))throw Error();
    const data=await readFile(file);
    const mime={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml','.json':'application/json','.webp':'image/webp','.woff2':'font/woff2'};
    res.writeHead(200,{'content-type':mime[extname(file)]||'application/octet-stream'});res.end(data);
  }catch{res.writeHead(404);res.end();}
});
server.listen(0,'127.0.0.1');await once(server,'listening');
const sizes=[[360,640],[360,740],[390,844],[412,915],[844,390]];
try{
 for(const name of process.argv.length>2?process.argv.slice(2):['chromium','webkit']){
  const browser=await engines[name].launch();
  const results={version:browser.version(),screens:[],errors:[]};
  try{
    const p=await browser.newPage({viewport:{width:360,height:740},hasTouch:true});
    p.on('pageerror',e=>results.errors.push(e.message));
    p.on('websocket',()=>results.errors.push('Unexpected public connection'));
    await p.goto('http://127.0.0.1:'+server.address().port);
    assert.equal(await p.evaluate(()=>!!window.BALLFORGE_CONFIG?.requiresBackend&&!window.BALLFORGE_CONFIG.wsUrl),true);
    await p.getByText('실시간 수업 연결 준비 중',{exact:true}).first().waitFor();
    await p.locator('.primary[data-open=practice]').waitFor();
    await p.screenshot({path:output+'/static-'+name+'.png'});
    await p.evaluate(async()=>{
      const [{quizMarkup,QuizAdvance},{DEFAULT_PRACTICE_QUESTIONS:q}]=await Promise.all([import('./quiz-v331.js'),import('./packages/content/default-quiz.js')]);
      if(q.length!==50)throw Error('bank size');
      window.bank=q;window.markup=quizMarkup;
      document.body.innerHTML='<main id="session"><div class="sf-shell is-student" data-phase="QUIZ"><header class="sf-top"><button class="sf-brand">DS BALL FORGE</button><div class="sf-top-tools"><button>도감</button><button>환경 설정</button></div></header><div class="sf-wrap"><section class="ranking-app" data-activity="quiz"><div class="rank-overview" hidden></div><nav class="rank-tabs" hidden></nav><div class="rank-layout"><aside class="rank-inventory" hidden></aside><main class="rank-main"></main><aside class="rank-standings" hidden></aside></div></section></div></div></main>';
      await document.fonts.ready;
      const wait=ms=>new Promise(r=>setTimeout(r,ms));
      const timer=new QuizAdvance();let passed=0;const done=()=>passed++;
      timer.sync('paused',true,done);timer.sync('paused',false,done);await wait(540);
      if(passed)throw Error('advanced during pause');
      Object.defineProperty(document,'hidden',{value:true,configurable:true});
      timer.sync('paused',true,done);await wait(570);
      if(passed)throw Error('advanced while hidden');
      delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));await wait(570);
      if(passed!==1)throw Error('timer did not advance once after resume');
      timer.sync('aborted',true,done);timer.destroy();await wait(540);
      if(passed!==1)throw Error('old timer');
    });
    for(const [width,height] of sizes){
      await p.setViewportSize({width,height});
      const measured=await p.evaluate(()=>{
        const root=document.querySelector('.rank-main');
        let buttons=0,views=0;
        for(const [index,[text,labels,answer,explanation]] of bank.entries()){
          const q={text,answers:labels.map((text,id)=>({text,id})),attemptId:'id'+index};
          for(const correct of [null,false,true]){
            const feedback=correct===null?null:{correct,choice:correct?answer:1,correctText:labels[answer],explanation};
            root.innerHTML=markup({q,feedback,answerAction:'answer',nextAction:'next',number:index+1,total:50,correct:index,tickets:10+2*index,clock:'00:40'});
            const controls=[...root.querySelectorAll('button:not(.quiz-auto)')];
            if(controls.length!==(feedback?5:4))throw Error('missing button');
            const region=root.querySelector('.quiz-content');
            if(region.scrollHeight>region.clientHeight+1||region.scrollWidth>region.clientWidth+1)throw Error('unexpected scroll '+index+' '+region.clientHeight+'/'+region.scrollHeight);
            for(const b of controls){
              const r=b.getBoundingClientRect();
              const label=b.querySelector('span:nth-child(2)');
              if(label&&label.getBoundingClientRect().height>r.height)throw Error('clipped label '+index);
              if(r.top<0||r.left<0||r.bottom>innerHeight+.1||r.right>innerWidth+.1||r.width<44||r.height<44||b.scrollWidth>b.clientWidth+1)throw Error('bounds '+index+' '+JSON.stringify(r));
              for(const [x,y] of [[.5,.5],[.2,.25],[.8,.25],[.2,.75],[.8,.75]]){
                if(!b.contains(document.elementFromPoint(r.x+r.width*x,r.y+r.height*y)))throw Error('covered '+innerWidth+' '+index+' '+b.dataset.action+' '+b.dataset.value+' '+document.elementFromPoint(r.x+r.width*x,r.y+r.height*y)?.className);
              }
              buttons++;
            }
            views++;
          }
        }
        return {buttons,views};
      });
      results.screens.push({width,height,...measured});
    }
    await p.setViewportSize({width:360,height:640});
    await p.evaluate(()=>{
      const root=document.querySelector('.rank-main');
      const q={text:'긴 지문에서 맨 끝 단어를 살펴보세요. '.repeat(16),answers:[0,1,2,3].map(id=>({id,text:'여러 줄에 걸친 보기 '.repeat(7)+id})),attemptId:'long'};
      const show=feedback=>{root.innerHTML=markup({q,feedback,answerAction:'answer',nextAction:'next',number:1,total:50,correct:0,tickets:10,clock:'00:40'});};
      const style=document.createElement('style');
      style.textContent='.quiz-word h3{font-size:40px!important}.quiz-content .sf-answer{font-size:32px!important}.quiz-explanation{font-size:28px!important}';
      document.head.append(style);
      show(null);
      root.addEventListener('click',e=>{
        if(e.target.closest('[data-action=answer]'))show({correct:false,choice:3,correctText:q.answers[0].text,explanation:'충분히 긴 해설입니다. '.repeat(20)});
        if(e.target.closest('[data-action=next]'))root.innerHTML='<p class="passed">완료</p>';
      });
    });
    await p.locator('[data-action=answer]').last().tap();
    await p.locator('summary').tap();
    assert.equal(await p.locator('details').evaluate(el=>el.open),true);
    assert.equal(await p.locator('.quiz-content').evaluate(el=>el.scrollHeight>el.clientHeight&&el.scrollWidth<=el.clientWidth+1),true);
    await p.locator('[data-action=next]').tap();
    await p.locator('.passed').waitFor();
    results.quotes=await p.evaluate(async()=>{
      const [{signatureForge},{signaturePreset},{RankingView}]=await Promise.all([
        import('./signature-forge.js'),import('./packages/content/signature-build.js'),import('./ranking-view.js')
      ]);
      const root=document.querySelector('.rank-main');
      const quotes=[];
      for(const lv of [9,11])for(const safeguardUsed of [false,true])for(const tickets of [2,4]){
        const me={...signaturePreset('mace',lv-1),tickets,safeguardUsed,slotId:0};
        const model={me,room:{phase:'ACTIVE',ranking:{remainingMs:50000}}};
        root.innerHTML=signatureForge(model);
        const normal=root.querySelector('.normal'),safe=root.querySelector('.safe');
        const failure=!safeguardUsed?9:lv===9?7:2;
        const wanted=lv-failure>=2;
        if(!normal.textContent.includes('Lv.'+failure)||normal.disabled||!normal.textContent.includes('2장'))throw Error('normal quote');
        if(!safe.textContent.includes('4장')||safe.disabled!==(tickets===2)||safe.classList.contains('recommended')!==wanted)throw Error('protected quote');
        if(normal.classList.contains('recommended')===wanted)throw Error('silent replacement');
        if(tickets===2&&!root.querySelector('.sig-short').textContent.includes('정답 1개면 보호 가능'))throw Error('deficit');
        if(tickets===2&&!root.querySelector('[data-value=quiz]'))throw Error('no path to quiz');
        model.room.phase='FORGE';
        root.innerHTML=signatureForge(model);
        if(root.querySelector('[data-value=quiz]'))throw Error('premature quiz');
        quotes.push({lv,safeguardUsed,tickets,failure,recommendProtected:wanted});
      }
      const top10=Array.from({length:10},(_,i)=>({id:i+1,name:'참가자 '+(i+1),rank:i+1}));
      for(const rank of [1,10,11,30]){
        root.innerHTML=RankingView.prototype.boardMarkup({top10},{id:rank,rank});
        if(root.querySelectorAll('li').length!==10||root.querySelectorAll('.mine,.rank-own').length!==1)throw Error('duplicate or missing rank');
      }
      const season={phase:'ACTIVE'},ball={...signaturePreset('mace',10),slotId:0};
      const sample={matchId:'old',participants:[{id:'a',name:'학생'}],players:[{id:'a',rankBefore:2,rankAfter:1,ratingAfter:1040,delta:14,hp:9}],winnerId:'a',result:'win'};
      const me={id:'a',recentMatches:[sample],achievements:{matches:1}};
      const fixture={s:{room:season,me},battleSelected:()=>ball};
      for(const [reasonCode,expected] of [['ko','KO 승리'],['decision_time','시간 판정 승리'],['decision_double_ko','동시 타격 판정 승리'],['void','무효 경기']]){
        sample.reasonCode=reasonCode;sample.status=reasonCode==='void'?'void':'completed';
        root.innerHTML=RankingView.prototype.entryMarkup.call(fixture);
        if(!root.textContent.includes(expected)||root.querySelectorAll('[data-action=retryMatch]').length!==1)throw Error('result '+expected);
        if(reasonCode==='void'&&/승리|[+]14점|패배/.test(root.textContent))throw Error('void credit');
        if(reasonCode!=='void'&&!root.textContent.includes('2위 → 1위'))throw Error('wrong rank');
      }
      season.phase='DRAINING';
      root.innerHTML=RankingView.prototype.entryMarkup.call(fixture);
      if(root.querySelector('button'))throw Error('new actions in drain');
      return quotes;
    });
    assert.deepEqual(results.errors,[]);
    results.longText=results.timer=results.staticPreview='PASS';
    console.log(name,results.version,results.screens.length,'PASS');
    await writeFile(output+'/quiz-'+name+'.json',JSON.stringify(results,null,2)+'\n');
  }finally{await browser.close();}
 }
}finally{server.close();}
