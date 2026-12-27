// Reserve the scoreboard before the first pitch, even if a batter is out.
// Repainting a paused or rewound frame has no side effects.
const lineup=f=>f?.balls?.filter(b=>b.four?.baseball)??[];
function side(f,b){return b.teamId?+(b.teamId==='B'):+(f.balls[1]===b);}
function rows(f,list){
  const right=list.filter(b=>side(f,b)).length;
  return Math.max(right,list.length-right);
}
export const boardHeight=f=>36*rows(f,lineup(f));
export const loss323=cause=>cause==='three-outs'?'3아웃 · 탈락':
  cause==='self-bomb'?'자폭 탈락':cause==='ally-bomb'?'아군 폭탄 탈락':'';
const colors={'홈런':'#ffdb60','안타':'#7cc9ff','볼':'#65f0ca','파울':'#c9d6e6','헛스윙':'#ff957d'};

const gradeNames={triple:'트리플',jackpot:'잭팟',double:'더블',miss:'꽝'};
// Use only the frame already displayed. In particular, never consult the
// result chart, next snapshot, hidden aim or a wall-clock timer on seek.
export function condition324(b,f,compact=false,viewer){
  if(!b.alive||f.done||!(f.abilityRevision>=28))return;
  const d=b.four,t=f.tick;
  switch(b.classId){
    case 'sig_daldong':
      if(d?.pantry){
        const {count,completed}=d.pantry;
        return {text:completed!=null&&t>=completed?'완성':'재료 '+count+'/14',alert:count===13};
      }
      break;
    case 'sig_golden':{
      const duo=f.mode==='duo',n=duo?b.cycleGoals??d?.cycleGoals:d?.goals;
      if(n==null)return;
      return {text:n+'/3골'+(n===2?(duo?' 탈락 기회':compact?' 매치':' 매치 포인트'):''),alert:n===2};
    }
    case 'sig_blackfang':{
      const v=d?.blackfang;
      if(!v)return;
      if(v.phase==='hide'||v.phase==='warning')return {text:'잠복'};
      if(v.phase==='exposed')return {text:'노출'};
      if(v.phase==='lunge'||v.phase==='windup')return {text:v.devour?'포식':'사냥',alert:v.devour};
      break;
    }
    case 'sig_stormcloud':{
      const cloud=d?.stormcloud;
      if(!cloud)return;
      const cast=cloud.cast;
      if(cast&&t>=cast.start&&t<cast.end)return {text:'감옥 완성',alert:true};
      if(cloud.pins)return {text:'피뢰침 '+cloud.pins.length+'/3'};
      break;
    }
    case 'sig_tagbomb':{
      const q=d?.tagbomb?.bomb;
      if(!q||t<q.start||t>=q.end)return;
      const holder=f.balls.find(p=>p.id===q.holderId);
      if(!holder?.alive)return;
      const me=f.balls.find(p=>p.id===viewer)??b;
      const alert=holder.id===me.id||!!me.teamId&&me.teamId===holder.teamId;
      const sameName=f.balls.some(p=>p.name===holder.name&&p.id!==holder.id);
      const name=viewer===holder.id?'나':sameName&&holder.slot?holder.slot:holder.name;
      const limit=compact?3:6,chars=Array.from(name??'');
      const label=chars.length>limit?chars.slice(0,limit).join('')+'…':name;
      const seconds=(Math.ceil((q.end-t)/6)/10).toFixed(1);
      return {text:(alert?'! ':'')+label+' · '+seconds+'초',alert};
    }
    case 'sig_slot':{
      if(!d?.start||t<d.start)return;
      const age=t-d.start;
      if(age<84){
        const count=[33,54].filter((at,i)=>age>=at&&d.reels?.[i]&&d.reels[i]!=='?').length;
        return {text:'회전 중 '+count+'/3'};
      }
      if(d.grade==='jackpot'&&t<d.jackpotUntil)
        return {text:'잭팟 '+(Math.ceil((d.jackpotUntil-t)/6)/10).toFixed(1)+'초',alert:true};
      if(age<132&&Object.hasOwn(gradeNames,d.grade))return {text:gradeNames[d.grade],alert:d.grade==='triple'};
      break;
    }
    case 'sig_eclosion':
      if(d?.phase==='shell')return {text:'고치'};
      if(d?.phase==='larva')return {text:'유충'};
      if(d?.phase==='adult')return {text:'만개'+(d.flightEnd>t&&d.wings?' · 날개 '+d.wings:'')};
      break;
    case 'sig_golden_spin':{
      const phi=b.signature?.phi;
      if(phi?.left>0&&t<phi.until)return {text:'강타 '+phi.left+'회',alert:true};
      if(b.signature)return {text:'회전 '+(t<phi?.until?phi.points.length:0)+'/4'};
      break;
    }
    case 'sig_pendulum':{
      const p=b.six;
      if(p?.momentum==null)return;
      if(t<p.maxUntil)return {text:'최대 진폭 '+Math.max(0,2-p.maxHits)+'회',alert:p.maxHits<2};
      return {text:'진폭 '+p.momentum+'/4'};
    }
  }
}

export function score323(c,f,w,y,band){
  const list=lineup(f),step=band/rows(f,list),used=[0,0];
  c.save();
  c.fillStyle='#071427';c.fillRect(0,y,w,band);
  c.textAlign='left';c.textBaseline='middle';
  list.forEach(b=>{
    const v=b.four.baseball;
    const width=list.length===1?Math.min(290,w):w/2;
    const lane=side(f,b),x=lane?w-width:0;
    const size=Math.max(166,Math.min(width,295)),scale=width/size;
    const color=colors[v.last]||'#c7d6f4',flash=v.seq&&f.tick>=v.at&&f.tick-v.at<(v.last==='홈런'?27:12);
    c.save();c.translate(x,y+step*used[lane]++);c.scale(scale,step/36);
    c.fillStyle=v.o===3?'#481a2a':flash&&v.last==='홈런'?'#785000':flash?'#233b56':'#101f38';
    c.fillRect(1,1,size-2,34);
    c.fillStyle=b.teamId==='B'?'#ff9477':'#62c4f1';c.fillRect(1,1,2,34);
    c.font='bold 11px sans-serif';
    c.fillText(b.name||'야구볼',6,9,size-123);
    let left=size-113;
    for(const [tag,n,max,col] of [['B',v.b,2,'#6bf4c1'],['S',v.s,2,'#ffde67'],['O',v.o,3,'#ff896e']]){
      if(tag==='O'&&n===2){
        c.strokeStyle='#ffcc85';c.lineWidth=1;c.strokeRect(left-2,2,40,13);
      }
      c.fillStyle=col;c.fillText(tag+n,left,9);
      for(let j=0;j<max;j++){
        c.beginPath();c.arc(left+19+7*j,9,2.45,0,Math.PI*2);
        c.strokeStyle='#a0adc2';c.lineWidth=1;
        if(j<n)c.fill();else c.stroke();
      }
      left+=34;
    }
    c.fillStyle=color;c.font='900 13px sans-serif';c.fillText(v.last||'타석 준비',6,26,60);
    c.textAlign='right';c.fillStyle='#e8f2ff';c.font='bold 11px sans-serif';
    const bonus=v.boost?'다음 +'+v.boost+'%':'';
    const warning=v.o===2&&v.s===2?'마지막 기회':'';
    c.fillText(v.o===3?'3아웃 · 탈락':v.struck?'삼진 · '+v.o+'아웃':
      [warning,bonus].filter(Boolean).join(' · '),size-6,26,size-73);
    c.restore();
  });
  c.restore();
}
