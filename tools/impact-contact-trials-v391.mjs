// Rebuild candidate engines outside product code. Run from S1 (ea14ff5).
import {cpSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
const dir=process.argv[2]||'artifacts/v391/trials';
const cases={S1:null,A:[330,1.05,0,0,.90,2.2],B:[360,1.15,1,0,.85,2.4],C:[360,1.15,1,42,.90,2.55]};
for(const [id,v] of Object.entries(cases)){
  const root=join(dir,id);
  mkdirSync(root,{recursive:true});
  cpSync('packages',join(root,'packages'),{recursive:true});
  cpSync('package.json',join(root,'package.json'));
  if(!v)continue;
  const [hold,time,bank,coast,fuse,radius]=v;
  const file=join(root,'packages/sim/signature-normal39.js');
  let src=readFileSync(file,'utf8');
  function change(a,b){if(!src.includes(a))throw Error('Expected S1: '+a);src=src.replace(a,b);}
  change("if(!s.stored&&(c.ult!=='c'||tick<s.ready)){","if(!s.stored){");
  change("const hold=252+",'const hold='+hold+'+');
  change("360-hold","504-hold");change("q.born+360","q.born+504");
  change("s.stored?Math.min(1,s.stored.q+(ult==='c'?.15:0)):.5","Math.min(1,s.stored.q*(ult==='c'?1.35:1))");
  change("Math.min(1.10,.75+","Math.min(1.47,"+time+"+");
  if(bank)change("else if(r.ult==='c'&&!r.banked)r.banked=true;","else if((r.banks??0)<(r.ult==='c'?2:1))r.banks=(r.banks??0)+1;");
  if(coast)change("  if(phase==='motor'&&r.sliding){",`  // Recover only the motor's smoothing loss, never restore a lost direction
  // or undo a wall impulse, slow, knockback or flinch.
  if(phase==='motor'&&!r.sliding&&tick-r.launched<=${coast}&&
    b.slowUntil<tick&&(b.flinchUntil??-1)<tick){
    const speed=Math.hypot(b.vx,b.vy);
    if(speed>b.cl.speed){
      const ratio=Math.min(CAP,speed+(speed-b.cl.speed)*.075/.925)/speed;
      b.vx*=ratio;b.vy*=ratio;
    }
  }
  if(phase==='motor'&&r.sliding){`);
  change("Math.max(.65,1-","Math.max(.65,"+fuse+"-");
  change("Math.min(2.8,2.2+","Math.min(2.8,"+radius+"+");
  writeFileSync(file,src);
}
