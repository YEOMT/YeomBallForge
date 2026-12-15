// Offline lab only. Rebuild probe copies in a clean checkout at the PR head.
// The five local commits are deliberately kept as separate stage boundaries.
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const lab='artifacts/v393/';
const git=(...args)=>execFileSync('git',args,{maxBuffer:20e6});
const reverse=entries=>Object.fromEntries(Object.entries(entries).map(([k,list])=>[k,list.map(([x,y])=>[y,x])]));
function clone(name,base,changes={}){
  const root=join(lab,name);
  assert.ok(!fs.existsSync(root),'Use a fresh checkout for '+name);
  if(base.startsWith('@')){
    const sha=base.slice(1);
    fs.mkdirSync(root,{recursive:true});
    const data=git('archive','--format=tar',sha,'packages','package.json');
    execFileSync('tar',['-xf','-','-C',root],{input:data});
  }else fs.cpSync(join(lab,base),root,{recursive:true});
  for(const [file,list] of Object.entries(changes)){
    const path=join(root,'packages',file+'.js');
    let raw=fs.readFileSync(path,'utf8').replaceAll('\r','');
    for(const [from,to] of list){
      assert.ok(raw.includes(from),file+' '+from);
      raw=raw.replaceAll(from,to);
    }
    fs.writeFileSync(path,raw);
  }
}
clone('base','@95ac5d7ad338a3255df56de2c05a63bd6e48e701');
clone('A1','@8e711eb');
clone('S2','@6974fb5');
clone('S3','@a3c542c');
const a={"A2":{},"A3":{"content/signature-stats":[["value('bodyPower')*body","value('bodyPower')*body*(internalLevel===19?1.10:1)"]]},"A4":{"content/signature-stats":[["value('hpScale')*hp","value('hpScale')*hp*(internalLevel===19?1.10:1)"]]},"A5":{"content/classes":[["spawn:{hpScale:1.39","spawn:{hpScale:1.3344"]]}};
clone('A2','S2',reverse({...a.A3,...a.A5}));
for(const name of ['A3','A4','A5'])clone(name,'A2',a[name]);
const g={"G8":{"sim/signature-normal39":[["1.47,1.15+","1.47,(b.level===19?1.30:1.15)+"]],"sim/signature-growth391":[["10.85,11.4]","10.85,12.31]"],["8.9,9.85]","8.9,10.64]"],["5.35,5.65]","5.35,6.1]"]]},"G14":{"sim/signature-normal39":[["1.47,1.15+","1.47,(b.level===19?1.30:1.15)+"]],"sim/signature-growth391":[["10.85,11.4]","10.85,12.996]"],["8.9,9.85]","8.9,11.23]"],["5.35,5.65]","5.35,6.44]"]]}};
clone('unscaled','S3',reverse(g.G14));
for(const [name,diffs] of Object.entries({"F0":{"sim/unstoppable-v393":[["  if(!b.sig||","  if(ticks!==null)return false;\n  if(!b.sig||"]],"sim/contact-budget393":[["if(!eligible)","if(true)"],["eligible&&lane?eligible[lane]:1","1"]]},"F1":{"sim/unstoppable-v393":[["  if(!b.sig||","  if(ticks!==null)return false;\n  if(!b.sig||"]],"sim/contact-budget393":[["if(!eligible)","if(true)"]]},"F2":{"sim/unstoppable-v393":[["  if(!b.sig||","  if(ticks!==null)return false;\n  if(!b.sig||"]],"sim/contact-budget393":[["eligible&&lane?eligible[lane]:1","1"]]},"F3":{"sim/unstoppable-v393":[["  if(!b.sig||","  if(ticks!==null)return false;\n  if(!b.sig||"]]},"F4":{"sim/contact-budget393":[["if(!eligible)","if(true)"],["eligible&&lane?eligible[lane]:1","1"]]},"F5":{"sim/contact-budget393":[["if(!eligible)","if(true)"]]},"F6":{"sim/contact-budget393":[["eligible&&lane?eligible[lane]:1","1"]]},"F7":{},"F8":{"sim/contact-budget393":[["lane?14:10","lane?16:12"]]},"F9":{"sim/signature-normal39":[["1.47,1.15+","1.47,(b.level===19?1.30:1.15)+"]]}}))clone(name,'unscaled',diffs);
for(const [name,diffs] of Object.entries({...g,...{"H1":{"sim/signature-normal39":[["1.47,1.15+","1.47,(b.level===19?1.30:1.15)+"],["const v=r.speed*(1+gain);","const v=r.speed*(1+gain)*(r.ult?1.06:1);"]],"sim/signature-growth391":[["10.85,11.4]","10.85,12.996]"],["8.9,9.85]","8.9,11.23]"],["5.35,5.65]","5.35,6.44]"],["const gain=drive[b.classId]-1;","const gain=(drive[b.classId]-1)*(b.level===19&&['sig_one_punch','sig_taichi'].includes(b.classId)&&s.charged?1.25:1);"]]},"H2":{"sim/signature-normal39":[["1.47,1.15+","1.47,(b.level===19?1.30:1.15)+"],["const v=r.speed*(1+gain);","const v=r.speed*(1+gain)*(r.ult?1.12:1);"]],"sim/signature-growth391":[["10.85,11.4]","10.85,12.996]"],["8.9,9.85]","8.9,11.23]"],["5.35,5.65]","5.35,6.44]"],["const gain=drive[b.classId]-1;","const gain=(drive[b.classId]-1)*(b.level===19&&['sig_one_punch','sig_taichi'].includes(b.classId)&&s.charged?1.5:1);"]]}}}))clone(name,'unscaled',diffs);
for(const [name,diffs] of Object.entries({"R1":{"sim/signature-normal39":[["const v=r.speed*(1+gain);","const v=r.speed*Math.min(1.35,(1+gain)*(r.ult?1.12:1));"]]},"R2":{"sim/signature-normal39":[["const v=r.speed*(1+gain);","const v=r.speed*(1+gain+(r.ult?.75*(.35-gain):0));"]]}}))clone(name,'S3',diffs);

// T10 is the S4 engine before the overlap follow-up. S5 has no tuning.
const s4='189910e';
clone('U2','@'+s4);
const u={"U1":{"sim/tuning-v393":[["'signature-flash','signature-rainbow'","'signature-flash','signature-rainbow',\n        'signature-halo','signature-gather','signature-white','signature-white-night','signature-rebound'"],["level<=16&&kind==='scrap_mech'","level<=16&&['scrap_mech','signature-plate','signature-booster',\n        'signature-magnet','signature-pincer','signature-reverse','signature-magnet-dive'].includes(kind)"]]},"U2":{"sim/tuning-v393":[["'signature-flash','signature-rainbow'","'signature-flash','signature-rainbow',\n        'signature-halo','signature-gather','signature-white','signature-white-night','signature-rebound'"],["level<=16&&kind==='scrap_mech'","level<=16&&['scrap_mech','signature-plate','signature-booster',\n        'signature-magnet','signature-pincer','signature-reverse','signature-magnet-dive'].includes(kind)"]],"sim/signature-domains":[["b.level<19?80:69","b.level<19?88:69"],["b.level<19?120:105","b.level<19?132:105"]]}};
clone('T10','U2',reverse(u.U2));
clone('T5','T10',{"sim/tuning-v393":[["return 1.05;","return 1.025;"],["return .95;","return .975;"],["return 1.10;","return 1.05;"],["return .90;","return .95;"]],"sim/signature-growth391":[["6.93,7.92,8.965,9.79","6.615,7.56,8.5575,9.345"],["sig_balloon:[3.57","sig_balloon:[3.485"]],"content/signature-stats":[["internalLevel===19?1.05:1","internalLevel===19?1.025:1"]]});
clone('U1','T10',u.U1);
clone('P1','U2',{"sim/signature-hidden":[["state.wardNext=!state.wardNext;b.next=t+b.cl.cooldown;","state.wardNext=!state.wardNext;b.next=t+Math.round(b.cl.cooldown*(b.level>=15&&b.level<19?1.08:1));"]],"sim/tuning-v393":[["'signature-magnet-dive'].includes(kind))return 1.10;","'signature-magnet-dive'].includes(kind))return level===16?1.15:1.10;"],["'signature-corequake'].includes(kind))return 1.10;","'signature-corequake'].includes(kind))return level>=9?1.15:1.10;"]],"sim/contact-budget393":[["a:1.13,b:1.08,c:1.24","a:1.18,b:1.08,c:1.30"]]});
