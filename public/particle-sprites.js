// Kenney grayscale textures are used as local alpha masks. Decode once,
// downsample, and tint into a bounded cache shared by the arena views.
const files={
  spark:'spark_05.png',slash:'slash_01.png',flare:'flare_01.png',
  twirl:'twirl_02.png',scorch:'scorch_02.png',star:'star_06.png',
};
const SIZE=96;
const masks=new Map();
const tinted=new Map();
let loading;

function makeCanvas(){
  const canvas=document.createElement('canvas');
  canvas.width=SIZE;
  canvas.height=SIZE;
  return canvas;
}

async function loadMask(key,file){
  try{
    const image=new Image();
    image.src=new URL('./assets/vfx/kenney/'+file,import.meta.url).href;
    await image.decode();
    const canvas=makeCanvas();
    const context=canvas.getContext('2d',{willReadFrequently:true});
    context.drawImage(image,0,0,SIZE,SIZE);
    const pixels=context.getImageData(0,0,SIZE,SIZE);
    for(let i=0;i<pixels.data.length;i+=4){
      const p=pixels.data;
      p[i+3]=Math.round(Math.max(p[i],p[i+1],p[i+2])*p[i+3]/255);
      p[i]=p[i+1]=p[i+2]=255;
    }
    context.putImageData(pixels,0,0);
    masks.set(key,canvas);
    return true;
  }catch{
    // Procedural contact shapes remain visible if optional textures fail.
    return false;
  }
}

export function milestoneAssetsReady(){
  if(typeof document==='undefined'||typeof Image==='undefined')return Promise.resolve([]);
  loading??=Promise.all(Object.entries(files).map(([key,file])=>loadMask(key,file)));
  return loading;
}

export function drawParticle(ctx,key,ink,x,y,width,height,opacity){
  const mask=masks.get(key);
  if(!mask||opacity<=0)return false;
  const colorKey=key+'/'+ink;
  let canvas=tinted.get(colorKey);
  if(!canvas){
    canvas=makeCanvas();
    const context=canvas.getContext('2d');
    context.drawImage(mask,0,0);
    context.globalCompositeOperation='source-in';
    context.fillStyle=ink;
    context.fillRect(0,0,SIZE,SIZE);
    if(tinted.size>=36)tinted.delete(tinted.keys().next().value);
    tinted.set(colorKey,canvas);
  }
  const alpha=ctx.globalAlpha;
  ctx.globalAlpha=alpha*opacity;
  ctx.drawImage(canvas,x-width/2,y-height/2,width,height);
  ctx.globalAlpha=alpha;
  return true;
}
