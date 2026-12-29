import {lastPickById} from './packages/content/last-pick.js';

// Use only the empty part of the name line, after reserving space for the
// character's own status badge. Never compress a name to make this fit.
export function drawLastPick(c,ball,name,left,y,available){
  if(!ball.lastPickId||!ball.alive||available<40)return;
  const pick=lastPickById(ball.lastPickId);
  if(!pick)return;
  const suffix=ball.lastPickUsed&&!ball.lastPickActive?' · 사용 완료':pick.id==='accelerate'?' '+(ball.lastPickStacks??0)+'/8':'';
  const text=pick.name+suffix;
  const offset=c.measureText(name).width+9;
  if(offset+c.measureText(text).width+4>available)return;
  const color=c.fillStyle;
  c.fillStyle=ball.lastPickActive?'#ffdc89':'#a6b4c4';
  c.fillText(text,left+offset,y);
  c.fillStyle=color;
}
