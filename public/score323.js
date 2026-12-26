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
