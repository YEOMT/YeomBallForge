// Static floor only. Burning, shaking, moving hazards and changing insets are
// drawn outside the cache, so a pulse never allocates another surface.
export class ArenaFloor{
  draw(c,f,w,h,dpr,low){
    const width=Math.max(1,Math.round(w*dpr)),height=Math.max(1,Math.round(h*dpr));
    const key=[width,height,dpr,!!low].join('/');
    if(this.key!==key){
      const tile=this.tile??=document.createElement('canvas');
      tile.width=width;tile.height=height;
      const g=tile.getContext('2d');
      if(low)g.fillStyle='#142439';
      else{
        const gradient=g.createRadialGradient(width/2,height/2,0,width/2,height/2,Math.hypot(width,height)/2);
        gradient.addColorStop(0,'#1D344A');gradient.addColorStop(1,'#101B2B');
        g.fillStyle=gradient;
      }
      g.fillRect(0,0,width,height);
      if(!low){
        const r=Math.min(width,height)/2;
        g.strokeStyle='#A2CCE51A';g.lineWidth=Math.max(1,r/220);
        g.beginPath();g.arc(width/2,height/2,.28*r,0,Math.PI*2);g.stroke();
        g.fillStyle='#AED2F016';
        for(let x=-6;x<=6;x++)for(let y=-6;y<=6;y++){
          g.beginPath();g.arc(width/2+x*r/7,height/2+y*r/7,Math.max(.8,r*.005),0,Math.PI*2);g.fill();
        }
      }
      this.key=key;
    }
    c.drawImage(this.tile,f.inset,f.inset,f.width-2*f.inset,f.height-2*f.inset);
  }
}

export function drawWalls(c,f){
  const s=f.inset,w=f.width-2*s,h=f.height-2*s,burning=f.burning||f.pressure;
  c.save();
  c.strokeStyle=burning?'#E45D26':'#344861';c.lineWidth=3;
  c.strokeRect(s-1,s-1,w+2,h+2);
  c.strokeStyle=burning?'#FFBE75':'#7A96AC';c.lineWidth=.85;c.strokeRect(s,s,w,h);
  c.strokeStyle=burning?'#FFE1A8':'#B1C8D9';c.lineWidth=1.35;
  for(const dx of [-1,1])for(const dy of [-1,1]){
    const x=s+(dx<0?w:0),y=s+(dy<0?h:0);
    c.beginPath();c.moveTo(x+dx*8,y);c.lineTo(x,y);c.lineTo(x,y+dy*8);c.stroke();
  }
  c.restore();
}
