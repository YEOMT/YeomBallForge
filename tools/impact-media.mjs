// Compare two complete trees in separate browser realms on loopback. See the evidence README.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer } from 'node:http';
import { once } from 'node:events';
import assert from 'node:assert/strict';

const job=process.argv[2]??'frames';
assert(['frames','baseline','endings','roster','sound','silent','slow'].includes(job),'Unknown capture job');
const out=resolve(process.env.IMPACT_OUT??'docs/evidence-v3.6.0/visual');
const trees={before:resolve(process.env.IMPACT_BASE??'artifacts/v360/base'),after:resolve('.')};
const pairs=[
  ['mace','gomu_pirate','철퇴 × 고무해적'],
  ['crimson','frost','불꽃 × 얼음'],
  ['cue_master','summoner','당구 × 소환'],
  ['gravity','muhahan','중력 × 무하한'],
  ['seed','scrap_mech','씨앗 × 로봇'],
  ['bolt','portal','번개 × 차원'],
  ['beam','blade','파동 × 달빛'],
  ['crystal','prism','수정 × 프리즘'],
  ['hourglass','crimson','모래시계 × 불꽃']
];
async function engine(dir){
  const load=path=>import(pathToFileURL(resolve(dir,'packages',path)));
  const {createArena,stepArena,arenaSnapshot}=await load('sim/arena.js');
  const {signaturePreset}=await load('content/signature-build.js');
  function run({pair,level,lane,seed,mirror=false,offset=0},sample){
    const builds=pairs[pair].slice(0,2).map((id,i)=>({
      ...signaturePreset(mirror?pairs[pair][0]:id,level-1,lane),id:'p'+i,name:i?'바다':'하늘'
    }));
    const arena=createArena(builds,{mode:'duel',seed,id:'impact-'+seed,outcomePolicy:'ranking'});
    if(offset)arena.balls[1].sig.offset=offset; // isolate a staggered expiry in Q08
    const frames=[];
    for(;;){
      if(sample&&(arena.tick%5===0||arena.done))frames.push(arenaSnapshot(arena));
      if(arena.done)break;
      assert(arena.tick<2400);stepArena(arena);
    }
    const last=frames.at(-1)??arenaSnapshot(arena);
    const hits=last.events.filter(e=>e.tick===last.tick&&e.type==='hit'&&e.damage>0);
    return {frames,end:{revision:last.abilityRevision,tick:last.tick,reason:last.outcome.reason,winner:last.outcome.winnerId,
      hp:last.balls.map(b=>b.hp),hits:hits.map(({kind,damage,targetId,seq})=>({kind,damage,targetId,seq}))}};
  }
  return run;
}
const engines={before:await engine(trees.before),after:await engine(trees.after)};
function scene(pair,level,lane,seed,from,seconds,extra={}){
  return {pair,title:pairs[pair][2],level,lane,seed,from,seconds,rate:1,...extra};
}
function excerpt(s,variant){
  const {frames,end}=engines[variant](s,true);
  const start=s.from<0?end.tick+s.from:s.from;
  const stop=Math.ceil(start+s.seconds*s.rate*60);
  return {start,end,frames:frames.filter(f=>f.tick>=Math.max(0,start-20)&&f.tick<=stop)};
}
const field=/^signature-(icepath|scorch|wildfire|tail|ice-wall|thorn-maze)$/;
function findField(){
  for(let seed=3607;seed<=3730;seed++){
    const s=scene(1,15,'b',seed,-82,3.1,{label:'장판 KO'});
    const {end}=engines.after(s,false);
    if(end.reason==='ko'&&end.hits.length===1&&field.test(end.hits[0].kind)&&end.hits[0].damage>=1)return s;
  }
  throw Error('No lethal field in search range');
}
function scenes(){
  if(job==='endings')return [
    scene(0,9,'a',3602,-32,3,{cause:'body'}),
    scene(7,20,'b',3608,-32,3,{cause:'shard'}),
    scene(1,9,'a',3604,-32,3,{mirror:true,title:'불꽃 × 불꽃',cause:'burn'}),
    scene(0,20,'c',3665,-32,3,{cause:'wallslam'}),
    scene(1,15,'b',3607,-32,3,{cause:'signature-scorch'}),
    scene(7,1,'a',3601,-32,3,{title:'기본 공 × 기본 공',cause:'decision_time'}),
    scene(2,9,'b',3604,-32,3,{cause:'decision_double_ko'}),
    scene(3,16,'b',3601,585,2,{offset:90})
  ];
  if(job==='roster')return [9,16,20].flatMap(level=>pairs.map((_,i)=>
    scene(i,level,['a','b','c'][i%3],3601+i,level===16?128:level===20?29:28,1.5)));
  if(job==='sound'||job==='silent')return [
    scene(0,9,'a',3601,458,2.7),scene(1,16,'b',3602,385,2.5),
    scene(2,20,'a',3603,30,2.8),scene(3,20,'c',3604,130,3.3),
    scene(0,20,'c',3661,10,3.9),scene(0,20,'c',3665,-82,3.1,{label:'벽꿍 KO'}),findField()
  ];
  if(job==='slow')return [
    scene(0,20,'c',3665,-60,8.5,{rate:.25,label:'벽꿍 KO'}),
    {...findField(),from:-60,seconds:8.5,rate:.25}
  ];
  return [scene(3,20,'c',3604,130,2.5),scene(0,20,'b',3601,110,2.5)];
}
const clips=scenes().map(s=>({...s,before:excerpt(s,'before'),after:job==='baseline'?null:excerpt(s,'after')}));
const sources=clips.map(s=>({...s,before:s.before.end,after:s.after?.end}));
console.log('Loaded',sources.length,'scenes');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE):'playwright');
await mkdir(out,{recursive:true});

const html=`<!doctype html><meta charset="utf-8"><style>
*{margin:0;border:0}body{background:#09111d}canvas{display:block;width:100vw;height:100vh}
iframe{position:absolute;top:0;left:0;z-index:-1}
</style><canvas></canvas>`;
const types={'.js':'text/javascript','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml',
  '.woff2':'font/woff2','.woff':'font/woff','.json':'application/json'};
const server=createServer(async(req,res)=>{
  try{
    const [,which,...parts]=new URL(req.url,'http://127.0.0.1').pathname.split('/');
    if(which==='muxer.js'){
      const js=await readFile('artifacts/v360/encoder/node_modules/webm-muxer/build/webm-muxer.mjs');
      res.writeHead(200,{'Content-Type':'text/javascript'});return res.end(js);
    }
    if(!parts.join('/')){
      res.writeHead(200,{'Content-Type':'text/html'});return res.end(html);
    }
    if(!Object.hasOwn(trees,which))throw Error('unknown tree');
    const root=parts[0]==='packages'?resolve(trees[which],'packages'):resolve(trees[which],'public');
    if(parts[0]==='packages')parts.shift();
    const path=resolve(root,...parts);
    if(!path.startsWith(root+sep)||!Object.hasOwn(types,extname(path)))throw Error('unexpected path');
    const data=await readFile(path);
    res.writeHead(200,{'Content-Type':types[extname(path)]});res.end(data);
  }catch{res.writeHead(404);res.end();}
});
server.listen(0,'127.0.0.1');await once(server,'listening');
const base='http://127.0.0.1:'+server.address().port;
let browser;
try{
  browser=await chromium.launch({args:['--disable-gpu','--autoplay-policy=no-user-gesture-required']});
  const errors=[];
  const report={browser:browser.version(),sources};
  async function pageFor(width,height,scale=1){
    const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:scale});
    page.on('console',m=>{if(m.type()==='log')console.log(m.text());});
    page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400)errors.push(r.url())});
    await page.goto(base);
    await page.addScriptTag({path:'tools/impact-stage.js'});
    return page;
  }
  if(job==='endings'){
    const page=await pageFor(390,500);
    await page.exposeFunction('saveStill',(name,data)=>writeFile(resolve(out,name+'.png'),Buffer.from(data,'base64')));
    report.endings=await page.evaluate(clips=>stage.endings(clips),clips);
    await page.close();
  }else if(job==='frames'||job==='baseline'){
    report.screens=[];
    const variants=job==='baseline'?['before']:['after'];
    for(const variant of variants)for(const scale of [1,2]){
      const page=await pageFor(360,800,scale);
      await page.evaluate(({variant,clips})=>stage.screen(variant,clips),{variant,clips:clips.map(c=>c[variant])});
      for(const [width,height] of [[360,800],[390,844],[844,390],[1024,768],[1366,768]]){
        await page.setViewportSize({width,height});
        const fullscreen=width===1366;
        const data=await page.evaluate(full=>stage.check(full),fullscreen);
        console.log('checked',width,height,scale,data.minEdge);
        report.screens.push({width,height,scale,...data});
        if(scale===1)await page.screenshot({path:resolve(out,variant+'-'+width+'.png')});
      }
      await page.close();
    }
  }else{
    const page=await pageFor(1220,764);
    const audio=job==='sound';
    const bytes=[];
    const review=resolve('artifacts/v360/movie-review');
    await mkdir(review,{recursive:true});
    await page.exposeFunction('savePreview',(i,base64)=>writeFile(resolve(review,job+'-'+i+'.jpg'),Buffer.from(base64,'base64')));
    await page.exposeFunction('saveChunk',base64=>{bytes.push(Buffer.from(base64,'base64'));});
    report.capture=await page.evaluate(opts=>stage.reel(opts),{clips,audio});
    const data=Buffer.concat(bytes);
    assert(data.length>30_000&&data.length<20e6,'video bytes '+data.length);
    await writeFile(resolve(out,job+'.webm'),data);
    report.bytes=data.length;
    await page.close();
  }
  console.log('Captured');
  assert.deepEqual(errors,[]);
  await writeFile(resolve(out,job+'.json'),JSON.stringify(report,null,2)+'\n');
  console.log(job,report.bytes,report.capture?.decoded,report.screens?.length);
}finally{await browser?.close();server.close();}
