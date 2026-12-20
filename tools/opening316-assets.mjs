// One-off conversion of the supplied opening. Run from the repository root.
import {readFile,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const pw=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const browser=await pw.chromium.launch({headless:true,executablePath:process.env.CHROME_PATH});
try{
  const image=await readFile('art/duo/BALL_FORGE_DUO_Opening.png');
  const page=await browser.newPage();
  for(const width of [640,960,1440]){
    const webp=await page.evaluate(async({data,width})=>{
      const img=new Image();
      img.src='data:image/png;base64,'+data;await img.decode();
      if(img.width!==1481||img.height!==1062)throw Error('Unexpected source');
      const canvas=document.createElement('canvas');
      canvas.width=width;canvas.height=Math.round(img.height*width/img.width);
      const ctx=canvas.getContext('2d');
      ctx.imageSmoothingQuality='high';ctx.drawImage(img,0,0,width,canvas.height);
      return canvas.toDataURL('image/webp',.91);
    },{data:image.toString('base64'),width});
    assert.match(webp,/^data:image\/webp;base64,/);
    const bytes=Buffer.from(webp.split(',')[1],'base64');
    await writeFile('public/assets/ui/duo-'+width+'.webp',bytes);
    console.log(width,bytes.length);
  }
}finally{await browser.close();}
