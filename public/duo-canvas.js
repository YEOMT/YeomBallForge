// DUO uses the same world scale, effects and recorded playback clock as 1:1.
// Only the HUD and the portrait marks are drawn on this additional layer.
import {drawLastPick} from './last-pick-hud.js';
import {status317} from './parts315.js';
import {loss323} from './score323.js';
import {status321} from './parts321.js';
import {paintCore} from './painted-core.js';
import {legacyImage} from './visual-assets.js';
import {displayLevelText} from './packages/content/economy.js';
import {healthGeometry} from './combat-feedback.js';
import {drawHealthImpact,strongestHealthCue} from './impact-hud.js';

const TAU=2*Math.PI;
const face='system-ui,"Malgun Gothic",sans-serif';
const hue={A:'#69ddff',B:'#ff967b'};
const solid={A:'#09659c',B:'#b33144'};
const shade=b=>hue[b.teamId];
const arc=(c,x,y,r)=>{c.beginPath();c.arc(x,y,r,0,TAU);};
const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));


function teamMark(c,b,x,y,size){
  c.save();c.translate(x,y);
  if(b.teamId==='A')arc(c,0,0,size);
  else {c.rotate(Math.PI/4);c.beginPath();c.rect(-size*.8,-size*.8,size*1.6,size*1.6);}
  c.fillStyle=shade(b);c.fill();c.lineWidth=1;c.strokeStyle='#07111e';c.stroke();c.restore();
}

export function drawDuoZones(c,f){
  // Split shared edges into halves so a full team zone and two half zones
  // meet on one line even when the fields open on different frames.
  const edges=new Set();
  function edge(x,y,endX,endY){
    const key=[x,y,endX,endY].join(',');
    if(edges.has(key))return;
    edges.add(key);
    c.moveTo(x,y);c.lineTo(endX,endY);
  }
  c.save();c.beginPath();
  for(const b of f.balls){
    const z=b.signature?.zone;
    if(!b.alive||!z)continue;
    const {xMin,xMax,yMin,yMax}=z;
    c.fillStyle=shade(b)+'09';c.fillRect(xMin,yMin,xMax-xMin,yMax-yMin);
    for(const x of [xMin,xMax]){
      if(yMin<f.height/2)edge(x,yMin,x,f.height/2);
      if(yMax>f.height/2)edge(x,f.height/2,x,yMax);
    }
    for(const y of [yMin,yMax]){
      if(xMin<f.width/2)edge(xMin,y,f.width/2,y);
      if(xMax>f.width/2)edge(f.width/2,y,xMax,y);
    }
  }
  c.strokeStyle='#e1f1ff80';c.lineWidth=1;c.stroke();c.restore();
}
export function drawDuoMarks(c,frame,players,playerId){
  c.save();
  for(const b of players){
    const {x,y,r,teamId}=b;
    if(['hide','warning'].includes(b.four?.blackfang?.phase)){
      teamMark(c,b,x+r*.8,y+r*.25,3.1); continue;
    }
    c.save();
    arc(c,x,y,r+1.4);c.strokeStyle='#051123';c.lineWidth=2.9;c.stroke();
    c.strokeStyle=shade(b);c.lineWidth=1.7;
    if(b.slot.endsWith('2'))c.setLineDash([6,1.6]);
    c.stroke();c.restore();
    const side=x>frame.width-2*r?-1:x<2*r?1:teamId==='A'?-1:1;
    const dy=y<1.6*r?1:-1;
    teamMark(c,b,x+side*r*.8,y+dy*r*.8,3.1);
    if(b.id===playerId){
      c.save();c.translate(x,clamp(y+dy*(r+4),4,frame.height-4));c.scale(1,-dy);
      c.beginPath();c.moveTo(0,0);c.lineTo(-5,-7);c.lineTo(5,-7);c.closePath();
      c.strokeStyle='#112004';c.lineWidth=2.6;c.stroke();c.fillStyle='#d5ff47';c.fill();c.restore();
    }
    if(b.classId==='sig_golden'&&b.four?.goal){
      const g=b.four.goal,x=clamp(g.x,11,frame.width-11),y=clamp(g.y,9,frame.height-9);
      teamMark(c,b,x,y,3);
    }
  }
  c.restore();
}

export function duoHud(c,f,w,h,now,trail,options,fit){
  const small=w<540,pad=small?6:12,gap=small?46:82,bw=(w-gap)*.5-2*pad,rowH=h/2;
  const teams={A:0,B:0},r=Math.min(rowH*.31,small?12:18);
  c.save();c.fillStyle='#09121f';c.fillRect(0,0,w,h);c.textBaseline='middle';
  for(const b of f.balls){
    const right=b.teamId==='B',x=right?(w+gap)/2+pad:pad;
    const y=b.slot.endsWith('2')?rowH:0,me=options.playerId===b.id;
    if(b.alive)teams[b.teamId]++;
    const accent=shade(b),size=small?11:14;
    c.fillStyle=b.elimination&&f.tick-b.elimTick<85?'#562c30':me?'#233b31':right?'#2b1f2e':'#122941';
    c.beginPath();c.roundRect(x-3,y+1,bw+6,rowH-3,5);c.fill();
    const cy=y+rowH/2,headY=y+rowH*.26;
    c.save();c.globalAlpha=b.alive?1:.48;
    const left=x+2*r+5,space=bw-2*r-5;
    if(!paintCore(c,b,x+r,cy,r)){
      const image=legacyImage(b);
      if(image)c.drawImage(image,x,cy-r,2*r,2*r);
    }
    c.fillStyle=me?'#dbff67':accent;c.font='900 '+size+'px '+face;c.textAlign='left';
    teamMark(c,b,x+r*1.76,cy+r*.66,3.4);
    const duplicate=f.balls.some(other=>other.id!==b.id&&other.name===b.name);
    const who=(me?'나 ':'')+(duplicate?b.slot:'');
    c.fillText(who,left,headY);const identity=left+c.measureText(who).width+4;
    c.font='700 '+size+'px '+face;c.fillStyle='#f6fbff';
    const name=b.name+(small?'':' · Lv.'+displayLevelText(b));
    const badge=status321(c,b,f,x+bw,headY,x+bw-identity,small)||
      status317(c,b,f,x+bw,headY,x+bw-identity,small,options);
    if(badge>=0)c.fillText(fit(c,name,Math.max(6,x+bw-identity-badge)),identity,headY,Math.max(6,x+bw-identity-badge));
    if(badge>=0)drawLastPick(c,b,name,identity,headY,x+bw-identity-badge);
    const barH=clamp(rowH*.35,11,21),barY=y+rowH*.52;
    const gold=b.classId==='sig_golden'&&!(f.abilityRevision>=28),barW=space-(gold?26:0);
    const hp=trail.value(b.id,b.alive?b.hp:0,b.maxHp,now),g=healthGeometry(left,barW,hp.blue,hp.red,right);
    c.fillStyle='#060e1d';c.fillRect(left,barY,barW,barH);
    if(b.alive){
      c.fillStyle='#ffc660';c.fillRect(g.redX,barY,g.redWidth,barH);
      c.fillStyle=solid[b.teamId];c.fillRect(g.blueX,barY,g.blueWidth,barH);
      c.fillStyle=accent;c.fillRect(g.blueX,barY,g.blueWidth,1.6);
      const hit=options.reduced?null:strongestHealthCue(options.events??[],b,now);
      drawHealthImpact(c,{x:left,y:barY,width:barW,height:barH,hp:b.hp,maxHp:b.maxHp,geometry:g,right,impact:hit?.strength||0,tier:hit?.tier||0,reduced:options.reduced,low:options.low});
    }
    c.globalAlpha=1;c.fillStyle=b.alive?'#fff':'#b5c3de';c.textAlign='center';c.font='800 '+(small?10:13)+'px '+face;
    c.fillText(b.alive?Math.ceil(Math.max(0,b.hp))+' / '+Math.ceil(b.maxHp):loss323(b.cause)?loss323(b.cause):b.elimination==='golden_out'?'3골 탈락':'탈락',left+barW/2,barY+barH/2,barW-2);
    if(gold)for(let j=0;j<3;j++){
      arc(c,x+bw-3-j*8,barY+barH/2,2.9);c.fillStyle=(b.cycleGoals??b.four?.goals)>2-j?'#ffdd41':'#4c5267';c.fill();
      c.strokeStyle='#ffe293';c.lineWidth=.65;c.stroke();
    }
    c.restore();
  }
  c.textAlign='center';c.fillStyle=f.burning?'#ffd889':'#f0fbff';c.font='900 '+(small?16:24)+'px '+face;
  c.fillText(f.done?'종료':Math.max(0,Math.ceil(((f.limitTicks??2400)-f.tick)/60))+'s',w/2,h*.32,gap-4);
  c.font='800 '+(small?12:17)+'px '+face;c.fillStyle='#fff';c.fillText(teams.A+' : '+teams.B,w/2,h*.66);
  c.restore();
}

export function duoVerdict(c,f,w,h,hud){
  const o=f.outcome;
  if(!o?.winnerTeamId||f.skipEndAnimation)return;
  const team=o.winnerTeamId,winners=f.balls.filter(p=>p.teamId===team);
  const names=winners.map(p=>p.name).join(' × ');
  const reason=o.reason==='decision_double_ko'?'동시 탈락':o.reason==='decision_time'?'시간 종료':'상대 전원 탈락';
  const tie={alive:'생존 수',hpRatio:'남은 체력 비율',effectiveDamage:'유효 피해',seeded_order:'경기 전 추첨'}[o.tieRule];
  const width=Math.min(w*.88,460),height=Math.min(145,(h-hud)*.58);
  c.save();c.translate(w/2,(h+hud)/2);
  c.fillStyle='#0c172bee';c.strokeStyle=solid[team];c.lineWidth=2;
  c.beginPath();c.roundRect(-width/2,-height/2,width,height,16);c.fill();c.stroke();
  c.fillStyle=shade(winners[0]);c.textAlign='center';c.textBaseline='middle';c.font='900 '+Math.round(height*.21)+'px '+face;
  c.fillText(o.comeback?'혼자서 역전!':team+'팀 승리',0,-height*.25,width-18);
  c.font='800 '+Math.round(height*.17)+'px '+face;c.fillStyle='#f7fbff';c.fillText(names,0,height*.04,width-18);
  c.font='600 '+Math.round(height*.12)+'px '+face;c.fillStyle='#c8d9ec';c.fillText(reason+(o.reason==='ko'?'':' · '+tie),0,height*.31,width-18);
  c.restore();
}
