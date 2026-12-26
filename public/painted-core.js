import {four323,restBat323} from './parts323.js';
import {coreImage,resolveBallVisual} from './visual-assets.js';
import {five315} from './parts315.js';
import {five321,siegeBarrel} from './parts321.js';

// Loading crest for a current roster ball. Preserve its hit radius and
// class color while the approved same-stage PNG chain decodes. Explicit orb
// skins and historical art have a separate renderer.
export function paintCorePlaceholder(ctx,ball,x,y,r){
  const art=resolveBallVisual(ball);
  if(!art.coreSources||!(r>0))return false;
  // R2 newcomers warm their approved artwork before combat. Never substitute
  // an unrelated ball or a geometric crest while the decoder is pending.
  if(five315.has(ball.classId)||(five321.has(ball.classId)||four323.has(ball.classId)))return true;
  ctx.save();
  ctx.translate(x,y);ctx.scale(r,r);
  ctx.fillStyle='#0e192b';ctx.strokeStyle=art.accent;ctx.lineWidth=.07;
  ctx.beginPath();ctx.arc(0,0,.96,0,Math.PI*2);ctx.fill();ctx.stroke();
  ctx.lineCap='round';ctx.lineWidth=.13;
  for(const dx of [-.32,0,.32]){
    ctx.beginPath();ctx.moveTo(dx-.1,.29);ctx.lineTo(dx+.1,-.29);ctx.stroke();
  }
  ctx.restore();return true;
}

// The original 896px body sits within a 928px mask. Use a little extra rim
// for small displays. This scale is purely visual; b.r stays authoritative.
export function paintCore(ctx,ball,x,y,r,live=false){
  const image=coreImage(ball);
  if(!image||!(r>0))return false;
  const art=resolveBallVisual(ball);
  const radius=r*((ball.abilityRevision>=25||art.bodyDiameter===.71875||five315.has(ball.classId))?1:.95)/(art.bodyDiameter??(896/1024));
  ctx.save();
  try{
    ctx.translate(x,y);
    if(art.pivot){
      // The fuse, eyelet and crown belong outside the collision circle.
      // Normalise the ball itself, never the full alpha bounds.
      const side=2*radius;
      ctx.imageSmoothingEnabled=true;
      ctx.drawImage(image,-art.pivot[0]*side,-art.pivot[1]*side,side,side);
      if(!live&&ball.classId==='sig_baseball')restBat323(ctx,ball,r);
      if(!live&&ball.classId==='sig_siege')siegeBarrel(ctx,ball,0,0,r);
      return true;
    }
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
