import {resolveBallVisual} from './visual-assets.js';
import {ABILITY_REVISION} from './packages/content/signature-v3.js';

export const skillCanvas='<canvas class="skill-demo" width="1000" height="400" aria-hidden="true"></canvas>';
const clamp=n=>Math.min(1,Math.max(0,n));
const tau=Math.PI*2;
const range=(t,from,to)=>clamp((t-from)/(to-from));

// The miniature stage is 500 x 200. These are illustrative movement paths
// using each class's actual parts. No arena, rewards or random draws run here.
function frame(ctx,id,t,sprite,accent){
  const phase=(start,end)=>range(t,start,end);
  const rush=phase(.27,.69)**2,travel=phase(.12,.82);
  const finish=phase(.68,.97),arc=Math.sin(travel*Math.PI);
  const x=94+210*rush;
  const body=(x=96,y=100,r=0,size=155,opacity=1)=>sprite('body',x,y,size,r,opacity);
  const line=(x,y,tx,ty,width=4,color=accent)=>{
    ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(tx,ty);ctx.stroke();
  };
  const ring=(x,y,r,color=accent,width=3,start=0,end=tau)=>{
    ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();ctx.arc(x,y,r,start,end);ctx.stroke();
  };
  const blast=(x=382,y=100,p=finish,color=accent)=>{
    if(!p)return;
    const reach=30+48*p;
    ctx.save();ctx.globalAlpha=1-p*.6;
    for(let i=0;i<15;i++){
      const a=i*tau/15+p*.2,dx=Math.cos(a),dy=Math.sin(a);
      const end=reach*(i%3===0?1.22:.92);
      line(x+dx*22*p,y+dy*22*p,x+dx*end,y+dy*end,i%2?3:6,i%3?color:'#fff');
    }
    ring(x,y,reach*.7,'#fff',2);ctx.restore();
  };
  const bolt=(start,end,y=100)=>{
    for(let i=0;i<11;i++){
      const at=n=>n===0||n===11?0:Math.sin(n*2.8+t*15)*20;
      line(start+(end-start)*i/11,y+at(i),start+(end-start)*(i+1)/11,y+at(i+1),5,'#ffe872');
    }
  };
  const crosshair=(x,y,r)=>{
    ring(x,y,r,accent);ring(x,y,6,'white');
    for(const a of [0,tau/4,tau/2,tau*.75]){
      const dx=Math.cos(a),dy=Math.sin(a);
      line(x+dx*(r-11),y+dy*(r-11),x+dx*(r+13),y+dy*(r+13),3,'#fff');
    }
  };
  const shots=(part,n,size,spread=1)=>{
    for(let i=0;i<n;i++){
      const a=tau*i/n+t,d=24+55*travel;
      sprite(part,335+d*Math.cos(a)*spread,100+d*Math.sin(a),size,a);
    }
  };
  switch(id){
    case 'sig_pure_basic':
      for(let i=0;i<4;i++)line(28,64+24*i,x-30,64+24*i,3,'#d3eaff');
      body(x+24*rush,100,.12*arc,167);blast(395);break;
    case 'sig_brawler':
    case 'sig_daesong':
    case 'sig_one_punch':
    case 'gomu_pirate':{
      const count=id==='sig_brawler'?4:id==='sig_daesong'?3:1;
      const beat=Math.min(count-.01,phase(.03,.88)*count);
      const last=beat>=count-1,jab=Math.sin(Math.PI*clamp((beat%1)*.72));
      const px=149+218*jab,py=last?100:82+36*(Math.floor(beat)%2);
      const heavy=id==='sig_one_punch'||last;
      line(115,106,px,py,heavy?21:10,accent);
      if(id==='gomu_pirate')sprite('coil',195,100,112);
      body(97+(count===1?-15:14)*jab,100,-jab*.13);
      blast(px+43,py,phase(.5,.83)*jab);
      sprite(id==='sig_daesong'?(last?'daesong_heavy':'daesong_jab'):'fist',px,py,heavy?124:85);
      if(id==='sig_one_punch'){
        line(424,8,424,192,8,'#97b9db');
        for(let i=-1;i<2;i++)line(424,100,469,100+finish*i*68,3,'#ffe999');
      }
      break;
    }
    case 'cue_master':{
      const cx=140+260*travel,cy=106-81*(1-Math.abs(2*travel-1));
      line(169,8,388,8,5);line(140,106,270,25,2);
      line(270,25,400,106,2);body();blast(426);
      sprite('cue_ball',cx,cy,52,travel*6);break;
    }
    case 'sig_dice':
      body();sprite('dice_roll_fx',316,100,190,travel*5);
      sprite('dice_pips_6',316,100-27*arc,120,(travel-1)*10);break;
    case 'sig_rebound':{
      line(158,15,451,15,3);line(158,185,451,185,3);
      for(let i=4;i>=0;i--){
        const p=clamp(travel-.043*i),y=100-Math.sin(p*Math.PI*3)*42;
        body(88+p*299,y,6*p,106,i?.11*(5-i):1);
      }
      blast(430);break;
    }
    case 'sig_taichi':
      ring(276,100,72,'#fff',13,t*5,t*5+Math.PI);ring(276,100,72,'#171e38',13,t*5+Math.PI,t*5+tau);
      sprite('guard',276,100,148,-t*5);body(104+87*arc,100,-.18*arc);break;
    case 'sig_shooter':
      crosshair(389,100,60-29*rush);line(131,100,152+234*rush,100,4,'#ffe975');
      body();sprite('shooter_hit_star',390,100,123*finish);break;
    case 'crimson':
    case 'sig_meteor':
      line(32,32,32,168,5,'#ff844e');
      for(let i=0;i<8;i++)sprite(id==='crimson'?'ember':'meteor_ember',x-(x-28)*i/8,100+28*Math.sin(3*i+t*9),54-i*3);
      if(id==='sig_meteor')sprite('meteor_tail_hot',x-64,100,174);
      body(x);blast(385,100,finish,'#ff8545');break;
    case 'sig_bomb_reborn':
      body();sprite('bomb_warning',349,100,158,0,.55+.38*Math.cos(17*t));
      sprite('bomb_attach',174+175*travel,100-47*arc,90);break;
    case 'seed':
      body();sprite('seed',184+152*travel,108-53*arc,64);
      sprite('bud',334,95,105*travel);blast(339,96);
      sprite('bloom',338,94,141*finish);break;
    case 'sig_sporearmor':
      sprite('spore_cloud',280,100,192*rush);shots('spore_node',9,40,1.43);
      body(109+44*travel);break;
    case 'mace':{
      const a=(travel-1)*1.95,px=145+241*Math.cos(a),py=101+75*Math.sin(a);
      line(106,100,px,py,9,'#d5d9e1');line(444,10,444,190,7);body();blast(434);
      sprite('head',px,py,117,a);break;
    }
    case 'crystal':
      body();sprite('reflector',199,100,149);
      for(let i=-2;i<3;i++)line(208,100,235+189*travel,100+i*36*travel,6,'#9aeeff');
      break;
    case 'sig_mason':
      sprite('mason_circle',375,100,150,-t);
      sprite('mason_wall_short',375,100,173*phase(0,.45));body(x);sprite('mason_break',388,98,152*finish);break;
    case 'bolt':
      line(117,102,438,102,2);bolt(42,x+20);body(x);sprite('spark',388,100,165*finish);break;
    case 'sig_potential':
      sprite('potential_positive',100,38,48);sprite('potential_negative',418,100,78);
      if(t>.46)bolt(125,415);
      body();sprite('potential_shock_hit',414,101,130*finish);break;
    case 'sig_polarity':
      sprite('polarity_switch_arc',243,100,188,t*4);body(128,100,0,154,1-travel*.55);
      sprite('attack',352,100,169,0,.18+.82*travel);
      sprite('polarity_fist_shield',411,131,87);break;
    case 'frost':
      body();ring(325,100,75*travel,'#9ff6ff',10);shots('shard',8,52);blast(325);break;
    case 'sig_current':
      body();sprite('current_wave',147+262*arc,100,162,0,t<.54?1:0);
      sprite('current_return_wave',147+262*arc,100,162,0,t>=.54?1:0);break;
    case 'sig_paint':
      body();line(426,21,426,179,10);sprite('paint_stamp_flower',177+225*travel,100-44*arc,116);
      sprite('paint_burst',398,100,166*finish);break;
    case 'prism':
      line(118,100,268,100,8,'#fff');body();sprite('shard',261,100,85,travel);
      ['#ff6565','#ffbc49','#fffb6f','#80ffbc','#69cdff','#cb98ff'].forEach((color,i)=>
        line(269,100,281+180*travel,100+(i-2.5)*32*travel,6,color));
      break;
    case 'beam':
      line(134,100,153+301*rush,100,22*travel);line(134,100,153+301*rush,100,8*travel,'white');
      sprite('pulse',173,100,113*travel);body();blast(430);break;
    case 'blade':
      body();sprite('crescent',157+225*travel,100-21*arc,161,-.4+.8*travel);break;
    case 'summoner':
      body();for(let i=0;i<3;i++)sprite('wisp',160+260*phase(i*.18,.56+i*.18),50+i*49,93);blast(411);break;
    case 'sig_twin_shadow':
      body(386-209*finish,100,0,144,.6);sprite('twin_shadow_guard_seam',335-143*finish,100,153);
      body(126+51*travel);sprite('twin_shadow_fusion_clasp',238,100,105*finish);break;
    case 'sig_vampire':
      ring(99,100,21+67*travel,'#fd6a8e',7);body();sprite('bat_open',166+198*arc,100,105);
      for(const i of [-1,1])line(360+23*i,33,360+14*i,35+94*rush,9,'white');break;
    case 'portal':
      for(const px of [175,332])sprite('portal',px,99,157,t*6);
      body(90+77*travel,100,0,142,1-travel);body(331+72*travel,100,0,142,travel);break;
    case 'hourglass':
      sprite('gear',340,100,170,-travel*4);
      for(let i=0;i<15;i++)line(239+i*10,168-132*((i*.327+t)%1),245+i*10,168-132*((i*.327+t)%1),4,'#ffe295');
      body();break;
    case 'gravity':
      body();for(let i=0;i<4;i++){
        const a=i*tau/4+t*7;
        sprite('satellite',333+(1-finish)*82*Math.cos(a),100+(1-finish)*68*Math.sin(a),49);
      }
      blast(333,100,finish,'#ca8aff');break;
    case 'scrap_mech':
      body();sprite('armor',154+56*travel,88-24*arc,117,travel);
      sprite('drone',153+255*travel,112-53*arc,103);break;
    case 'sig_pendulum':{
      const a=1.51*Math.sin(travel*tau),px=246+157*Math.sin(a),py=43+89*Math.cos(a);
      line(246,11,px,py,8);sprite('pendulum_anchor',246,18,46);
      body(px,py,-a,135);blast(246,142);break;
    }
    case 'sig_rail':
      for(const i of [-1,1])line(60,128+9*i,337,128+9*i,5);
      body(86+314*travel,92-41*finish,-finish*.26);sprite('shoe',115+314*travel,142-41*finish,80);break;
    case 'sig_balloon':
      ring(287,100,81*travel,'#ffdfef',5);
      body(140+145*travel,100,-arc*.2,128-36*arc+69*finish);blast(391);break;
    case 'sig_fencing':
      sprite('fencing_precision_diamond',353+55*Math.cos(t*9),100,78);
      sprite('fencing_rapier',180+91*rush,98,206);body(94+57*rush);
      sprite('fencing_hit_flash',356,101,104*finish);break;
    case 'sig_iai':
      sprite('iai_draw',222,100,222,-.2);line(61,160,150+295*rush,36,5,'white');
      sprite('iai_cut',237,100,184*travel);body(95+291*rush,115-34*rush,-.17);break;
    case 'sig_angler':
      body();sprite('angler_rod',171,85,146);
      line(192,30,401,122+37*travel,2,'#cfedff');
      sprite('angler_float',401,120+37*travel,72);sprite('angler_splash',402,138,144*finish);break;
    case 'muhahan':
      body();sprite('barrier',226,100,190);sprite('pull',419-148*travel,100,92,-travel*2);break;
    case 'sig_siege':
      body();sprite('siege_barrel',181,82,152,-.18);
      for(let i=0;i<3;i++){
        const p=phase(i*.17,.55+i*.17);
        sprite('siege_flash',233,77,85*Math.sin(p*Math.PI));
        sprite('siege_shell',229+181*p,83+41*p-54*Math.sin(p*Math.PI),52,0,p?1:0);
      }break;
    case 'sig_warlord':
      body(147,100,-arc*.38);sprite('grip_closed',240+130*finish,102-40*arc,127,travel*tau);
      blast(432);break;
    case 'sig_golden_spin':
      body();sprite('golden_ratio',328,100,189,0,travel);
      sprite('steelball',305+106*Math.cos(t*9)*(1-travel),100+74*Math.sin(t*9)*(1-travel),103,t*7);
      blast(306);break;
    case 'sig_daldong':
      body();sprite('ingredient_chili_powder',157+186*travel,107-64*arc,86,t*6);
      for(let i=0;i<6;i++)line(249+i*33,118,249+i*33,164,5,'#ffad47');
      sprite('daldong_complete_seal',330,96,162*finish);break;
    case 'sig_eclosion':
      sprite('eclosion_cocoon',249,100,184,0,1-travel);
      sprite('eclosion_wing_left',239-90*travel,100,182*travel);
      sprite('eclosion_wing_right',261+90*travel,100,182*travel);
      body(250,100,0,137,travel);break;
    case 'sig_slot':
      body();for(let i=0;i<3;i++){
        const reel=phase(0,.4+i*.24);
        sprite('slot_reel_back',212+i*94,100,108);
        sprite('slot_star',212+i*94,100-18*Math.sin(reel*tau*4),87,reel*tau*3);
      }break;
    case 'sig_golden':
      sprite('golden_net',407,99,145);sprite('golden_boot',169,127,95,-arc*.7);body();
      sprite('golden_shot_mark',171+236*travel,120-62*arc,83,travel*6);sprite('golden_goal_pop',400,100,135*finish);break;
    case 'sig_bido':
      body();for(let i=0;i<3;i++)sprite('bido_knife',411-267*rush,44+i*56+(1-i)*48*rush,78,Math.PI);
      sprite('bido_recall',195,98,123*finish);break;
    case 'sig_judge':
      body();for(let i=0;i<3;i++)sprite('judge_paper',219+89*i,100,98);
      sprite('judge_seal',311,32+70*rush,133*rush,-.3);break;
    case 'sig_stormcloud':
      body();for(let i=0;i<3;i++)sprite('stormcloud_live_rod',214+107*i,148,99);
      line(214,119,214+214*travel,119,4,'#ffe675');
      sprite('stormcloud_greatbolt',321,83,159*finish);break;
    case 'sig_blackfang':
      sprite('blackfang_pool',208,145,190);
      body(115+93*rush,114-37*arc);sprite('blackfang_upper_jaw',347,30+40*finish,139);
      sprite('blackfang_lower_jaw',347,170-40*finish,139);break;
    case 'sig_tagbomb':
      body();sprite('tagbomb_pass',268,103,186*rush);
      sprite('tagbomb_hotbomb',170+227*travel,112-54*arc,113,travel);break;
    case 'sig_baseball':
      body();sprite('baseball_swing',187,92,142,-1.2+2.4*travel);
      sprite('baseball_ball',202+214*rush,117-81*rush,55);sprite('baseball_homer',341,100,183*finish);break;
  }
}

function reduced(){
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)return true;
  try{
    const settings=JSON.parse(localStorage.getItem('ballforge-prefs'));
    return settings?.reduced||settings?.low;
  }catch{return false;}
}

const active=new WeakMap();
export function playSkill(canvas,id,{image}={}){
  active.get(canvas)?.();
  const ctx=canvas.getContext('2d'),v=resolveBallVisual({classId:id,level:1});
  if(!ctx)return;
  const assets=new Map(),pending=[];
  if(image?.naturalWidth)assets.set('body',image);
  function load(key){
    if(assets.has(key))return;
    const src=key==='body'?v.iconUrl:key==='attack'?
      resolveBallVisual({classId:id,level:1,abilityRevision:ABILITY_REVISION,four:{form:'attack'}}).iconUrl:v.parts[key];
    if(!src)return;
    const img=new Image();
    img.src=src;assets.set(key,img);
    pending.push(img.decode().catch(()=>{}));
  }
  function paint(t){
    ctx.setTransform(2,0,0,2,0,0);
    ctx.clearRect(0,0,500,200);ctx.lineCap='round';
    frame(ctx,id,t,(key,x,y,size,r=0,alpha=1)=>{
      load(key);
      const pic=assets.get(key);
      if(!pic?.naturalWidth||!size||alpha<=0)return;
      const scale=size/Math.max(pic.naturalWidth,pic.naturalHeight);
      ctx.save();ctx.translate(x,y);ctx.rotate(r);ctx.scale(scale,scale);
      ctx.globalAlpha=alpha;
      ctx.drawImage(pic,-pic.naturalWidth/2,-pic.naturalHeight/2);
      ctx.restore();
    },v.accent);
  }
  const visible=()=>canvas.isConnected&&canvas.getClientRects().length&&!document.hidden&&
    !canvas.closest('dialog:not([open])')&&(!canvas.closest('#home')||!document.querySelector('dialog[open]'));
  let request,start;
  function stop(){
    if(active.get(canvas)!==stop)return;
    active.delete(canvas);cancelAnimationFrame(request);
    document.removeEventListener('visibilitychange',stop);
    window.removeEventListener('forge-settings',stop);
    if(canvas.isConnected)paint(.88);
  }
  function animate(now){
    if(!visible()||reduced())return stop();
    start??=now;
    const progress=(now-start)/1050;
    if(progress>=1)return stop();
    paint(progress);
    request=requestAnimationFrame(animate);
  }
  active.set(canvas,stop);
  if(id==='sig_daesong')load('daesong_heavy');
  paint(.01); // Request only the chosen illustration and its parts.
  Promise.all(pending).then(()=>{
    if(active.get(canvas)!==stop)return;
    if(!visible()||reduced())return stop();
    document.addEventListener('visibilitychange',stop);
    window.addEventListener('forge-settings',stop);
    request=requestAnimationFrame(animate);
  });
  return stop;
}
