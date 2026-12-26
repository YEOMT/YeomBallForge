// node tools/report321.mjs artifacts/v321/final artifacts/v321/hold-final
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {SIGNATURE_CLASSES} from '../packages/content/signature-v3.js';
import assert from 'node:assert/strict';
const [path,hold]=process.argv.slice(2),root='docs/evidence-v3.21.0/';
mkdirSync(root,{recursive:true});
const read=dir=>JSON.parse(gunzipSync(readFileSync(dir+'/battles.json.gz')));
const matches=read(path),fresh=read(hold);
const ids=Object.keys(SIGNATURE_CLASSES),newIds=ids.slice(-5);
const sum=(a,f)=>a.reduce((n,x)=>n+f(x),0);
const ratio=(n,d)=>d?+(100*n/d).toFixed(2):null;
const median=a=>a.length?+((a.sort((a,b)=>a-b)[a.length>>1]+a[(a.length-1)>>1])/120).toFixed(2):null;
const by=(list,key)=>Map.groupBy(list,key);
const totals=Object.fromEntries([...by(matches,m=>m.mode)].map(([k,v])=>[k,v.length]));
assert.deepEqual(totals,{duel:11280,duo:2880,mirror:60,coverage:990,bw:60,low:60,prestige:60});
assert.equal(fresh.length,2820);
assert.equal(new Set(matches.filter(m=>['coverage','duel'].includes(m.mode)).map(m=>m.players.map(b=>b.id).sort().join('/'))).size,1225);
const stats={},pairs=[],parties=[],opts=[];
function win(rows){return ratio(sum(rows,p=>p.win),rows.length)}
function summarize(rows){
  const fields={},achieved=rows.filter(p=>p.stats.firstAt>0);
  const active=k=>rows.filter(p=>p.stats[k]>0).length;
  for(const k of new Set(rows.flatMap(p=>Object.keys(p.stats)))){
    if(/At$/.test(k))continue;
    if(k==='codes')fields.codes=Array.from({length:10},(_,i)=>sum(rows,p=>p.stats.codes[i]||0));
    else fields[k]=[sum(rows,p=>p.stats[k]||0),active(k),ratio(active(k),rows.length)];
  }
  const focusEligible=rows.filter(p=>p.lane<3&&p.m.L>=12);
  return {samples:rows.length,win:win(rows),medianSeconds:median(rows.map(p=>p.m.t)),firstOutOrEnd:median(rows.map(p=>p.m.first)),
    timeLimit:ratio(rows.filter(p=>p.m.t>=2400).length,rows.length),
    skill:ratio(sum(rows,p=>p.skill),sum(rows,p=>p.damage)),
    body:ratio(sum(rows,p=>p.damage-p.skill),sum(rows,p=>p.damage)),
    trigger:ratio(achieved.length,rows.length),firstSeconds:median(achieved.map(p=>p.stats.firstAt)),
    winTriggered:win(achieved),winWithout:win(rows.filter(p=>!p.stats.firstAt)),
    focusPerEligible:ratio(focusEligible.filter(p=>p.stats.focus).length,focusEligible.length),focusEligible:focusEligible.length,fields};
}
const players=m=>m.players.map((p,i)=>({...p,m,opponent:m.players[1-i]?.id}));
for(const [group,list] of [...by(matches,m=>m.mode+'-'+m.L),['independent',fresh]]){
  const data=list.flatMap(players);
  stats[group]={};
  for(const id of newIds){
    const rows=data.filter(p=>p.id===id);
    if(rows.length)stats[group][id]=summarize(rows);
    if(group==='duel-20'||group==='independent')for(let i=0;i<6;i++){
      const build=rows.filter(p=>p.lane===i);
      opts.push([group,id,'ab'[i%2],'abc'[i%3],i<3?'focus':'mixed',build.length,win(build),build.filter(p=>p.stats.ult).length]);
    }
  }
  if(list[0].mode==='duel')for(const [id,rows]of by(data,p=>p.id)){
    for(const [op,v] of by(rows,p=>p.opponent))pairs.push([group,id,op,v.length,win(v)]);
  }
  if(group==='duo-20'){
    const groups=by(list,m=>m.players.slice(m.flip?2:0,m.flip?4:2).map(p=>p.id).join('/'));
    assert.equal(groups.size,240);
    for(const [team,v] of groups){
      assert.equal(v.length,12);
      const foes=by(v,m=>m.players.slice(m.flip?0:2,m.flip?2:4).map(p=>p.id).join('/'));
      assert.equal(foes.size,6);
      const rate=v=>win(v.map(m=>m.players[m.flip?2:0]));
      parties.push([team,v.length,rate(v),...Array.from(foes,([id,x])=>id+'='+rate(x))]);
    }
  }
}
const file=(name,rows)=>writeFileSync(root+name,rows.map(r=>r.join(',')).join('\n')+'\n');
file('matchups.csv',[['group','job','vs','n','winPct'],...pairs]);
file('builds.csv',[['group','job','zone','ultimate','lane','n','winPct','activated'],...opts]);
file('teams.csv',[['team','n','winPct','opponent1','opponent2','opponent3','opponent4','opponent5','opponent6'],...parties]);
writeFileSync(root+'balance.json',JSON.stringify({totals,independent:fresh.length,stats},null,2)+'\n');
const summary=[];
for(const k of ['duel-10','duel-16','duel-20','independent','duel-23','duo-20']){
  const row=[k,...newIds.map(id=>stats[k][id].win)];
  console.log(row.join(' '));summary.push(row);
}
file('overview.csv',[['mode',...newIds],...summary]);
console.log('zero ultimate builds',opts.filter(r=>!r.at(-1)));
