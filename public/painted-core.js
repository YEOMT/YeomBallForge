import {coreImage,resolveBallVisual} from './visual-assets.js';

// The original 896px body sits within a 928px mask. Use a little extra rim
// for small displays. This scale is purely visual; b.r stays authoritative.
export function paintCore(ctx,ball,x,y,r){
  const image=coreImage(ball);
  if(!image||!(r>0))return false;
  const art=resolveBallVisual(ball);
  const radius=r*.95/(art.bodyDiameter??(896/1024));
  ctx.save();
  try{
    ctx.translate(x,y);
    ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2);ctx.clip();
    ctx.fillStyle='#142037';ctx.fillRect(-r,-r,2*r,2*r);
    ctx.imageSmoothingEnabled=true;
    ctx.drawImage(image,-radius,-radius,2*radius,2*radius);
    // A narrow highlight follows the rim. Keep the center and face clear.
    ctx.lineWidth=r*.035;ctx.lineCap='round';
    ctx.beginPath();ctx.arc(0,0,r*.978,-2.98,-1.38);
    ctx.strokeStyle='#f3fbffcb';ctx.stroke();
    ctx.beginPath();ctx.arc(0,0,r*.972,.17,1.44);
    ctx.strokeStyle=art.accent;ctx.stroke();
    return true;
  }catch{
    return false;
  }finally{ctx.restore();}
}
