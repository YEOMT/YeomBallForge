// Browser-only test driver. Each tree has its own module graph. No application
// state or event payloads are modified. Only the presentation clock is stepped.
const stage=(()=>{
  const next=()=>new Promise(r=>requestAnimationFrame(r));
  const check=(ok,why)=>{if(!ok)throw Error(why);};
  const canvas=document.querySelector('canvas');
  const clock=performance.now.bind(performance);
  let now=clock();
  performance.now=()=>now;
  async function source(which,clips,target){
    const load=file=>import('/'+which+'/'+file+'.js');
    const [{ArenaView},audio,{preloadVisuals},{withArtRevision},fonts]=await Promise.all([
      load('arena'),load('game-audio'),load('visual-assets'),load('awakened-visuals'),load('damage-ink')
    ]);
    await Promise.all([fonts.digitsReady,fonts.rushDigitsReady,document.fonts.ready,
      ...clips.map(c=>preloadVisuals(withArtRevision(c.frames[0]).balls))]);
    let view,cursor,clip,origin;
    const stop=()=>{view?.destroy();view=null;};
    function begin(c,options){
      stop();clip=c;cursor=0;origin=now+=5000;
      view=new ArenaView(target,{playerId:'p0',music:false,haptics:false,...options});
      cancelAnimationFrame(view.frameId);
      for(let tick=clip.frames[0].tick;tick<clip.start;tick+=2)draw(tick-clip.start);
    }
    function draw(ticks){
      now=origin+ticks*1000/60;
      while(clip.frames[cursor]?.tick<=clip.start+ticks)view.update(clip.frames[cursor++]);
      view.frame(now);cancelAnimationFrame(view.frameId);
      return view;
    }
    return {begin,draw,stop,audio};
  }
  let stageView,records,side;
  async function screen(which,clips){
    side=which;records=clips;
    stageView=await source(which,clips,canvas);
  }
  async function inspect(full){
    if(full)await canvas.requestFullscreen();
    await next();await next();
    const width=innerWidth,height=innerHeight;
    let checked=0,labels=0,minEdge=Infinity;
    const options=[{low:true},{effects:false},{reduced:true},{shake:false},{}];
    const configs=[];
    for(const [i,opts] of options.entries()){
      stageView.begin(records[i%2],opts);
      let peak=0,trail=0;
      for(let tick=0;tick<135;tick+=3){
        const v=stageView.draw(tick);
        peak=Math.max(peak,v.fx.length);checked++;
        for(const samples of v.motionTrails.values())trail=Math.max(trail,samples.length);
        for(const rect of v.placements){
          labels++;
          check(rect.left>=0&&rect.right<=width&&rect.top>=0&&rect.bottom<=height,'offscreen label '+JSON.stringify(rect));
          check(!/NaN|Infinity/.test(rect.text),'invalid text');
        }
        for(const {x,y,r} of v.targets){
          minEdge=Math.min(minEdge,x-r,y-r,width-x-r,height-y-r);
        }
        if(opts.reduced||opts.effects===false)check(!v.impactPulse,'disabled effect');
      }
      check(peak<=(opts.low?24:96),'effect budget '+peak);
      if(side==='after'){
        check(trail<=6,'trail limit');
        if(opts.reduced||opts.effects===false)check(!trail,'unexpected trail');
      }
      configs.push({opts,peak,trail});
    }
    const v=stageView.draw(135);
    const rgba=[...v.ctx.getImageData(0,canvas.height-1,1,1).data];
    if(side==='after')check(minEdge>=0&&labels>0,'body clipping or no labels');
    if(side==='after')check(Math.max(...rgba.slice(0,3))<80&&rgba[3]===255,'bright corner '+rgba);
    check(canvas.width===width*devicePixelRatio&&canvas.height===height*devicePixelRatio,'wrong DPR');
    check(!full||document.fullscreenElement===canvas,'fullscreen');
    stageView.stop();
    return {fullscreen:full,checked,labels,minEdge,configs,rgba};
  }
  function soundtrack(seconds){
    const hz=48000;
    const context=new OfflineAudioContext(2,Math.ceil(hz*seconds),hz);
    // Pause the offline graph at each video frame. Present it to game-audio
    // as an unlocked context, so it schedules the shipping synth recipes.
    Object.defineProperty(context,'state',{get:()=> 'running'});
    window.AudioContext=class{constructor(){return context;}};
    let rendered;
    async function advance(at){
      const paused=context.suspend(at);
      if(rendered)await context.resume();
      else rendered=context.startRendering();
      await paused;
    }
    async function encode(muxer){
      await context.resume();
      const samples=await rendered;
      const encoder=new AudioEncoder({
        output:(chunk,meta)=>muxer.addAudioChunk(chunk,meta),
        error:e=>{throw e;}
      });
      encoder.configure({codec:'opus',numberOfChannels:2,sampleRate:hz,bitrate:128000});
      let peak=0;
      for(let i=0;i<samples.length;i+=960){
        const n=Math.min(960,samples.length-i);
        const data=new Float32Array(n*2);
        for(let channel=0;channel<2;channel++){
          data.set(samples.getChannelData(channel).subarray(i,i+n),channel*n);
        }
        for(const v of data)peak=Math.max(peak,Math.abs(v));
        const block=new AudioData({format:'f32-planar',sampleRate:hz,numberOfChannels:2,
          numberOfFrames:n,timestamp:Math.round(1e6*i/hz),data});
        encoder.encode(block);block.close();
      }
      await encoder.flush();encoder.close();
      check(peak>.0001,'silent soundtrack');
      return peak;
    }
    return {advance,encode};
  }
  function slate(ctx,clip,views,tick,progress,index,count,sound){
    const type=clip.level===20?'초월':clip.level===16?'각성':'기본';
    ctx.fillStyle='#09111d';ctx.fillRect(0,0,1220,764);
    function print(str,x,y,size,color='#eaf2ff',align='left'){
      ctx.fillStyle=color;ctx.textAlign=align;ctx.font='bold '+size+'px "Segoe UI", "Malgun Gothic", sans-serif';
      ctx.fillText(str,x,y);
    }
    print(String(index+1).padStart(2,'0')+'  /  '+String(count).padStart(2,'0'),20,38,17,'#9fb6ce');
    print(clip.title,114,40,26);
    print('Lv.'+clip.level+' '+clip.lane.toUpperCase()+'    '+type+(clip.label?'    '+clip.label:''),610,38,18,'#c3d6e9','center');
    print((clip.rate===1?'':'×0.25   ·   ')+'SEED '+clip.seed+'    /    '+(sound?'3.6 효과음':'무음'),1200,38,17,'#a6efdc','right');
    for(const [i,v] of views.entries()){
      const x=20+i*600;
      const color=i?'#b6f567':'#aac5de';
      print(i?'3.6   IMPACT':'3.5   CLASSROOM LIVE',x,78,17,color);
      print('TICK   '+v.current.tick,x+580,78,15,'#aabbd0','right');
      ctx.drawImage(v.canvas,x,90,580,656);
      ctx.fillStyle='#263955';ctx.fillRect(x,752,580,3);
      ctx.fillStyle=color;ctx.fillRect(x,752,580*progress,3);
    }
  }
  async function reel({clips,audio}){
    canvas.width=1220;canvas.height=764;
    const ctx=canvas.getContext('2d',{alpha:false,willReadFrequently:true});
    const players=await Promise.all(['before','after'].map(which=>{
      const target=document.createElement('canvas');document.body.append(target);
      target.style.cssText='position:absolute;width:580px;height:656px;top:0;left:0;visibility:hidden';
      target.getContext('2d',{willReadFrequently:true});
      return source(which,clips.map(c=>c[which]),target);
    }));
    const {Muxer,ArrayBufferTarget}=await import('/muxer.js');
    const fps=24;
    const total=clips.reduce((sum,c)=>sum+Math.round(c.seconds*fps),0);
    const sound=audio?soundtrack((total+1)/fps):null;
    if(sound)players[1].audio.unlockAudio();
    const muxer=new Muxer({
      target:new ArrayBufferTarget(),
      video:{codec:'V_VP8',width:canvas.width,height:canvas.height,frameRate:fps},
      ...(audio?{audio:{codec:'A_OPUS',sampleRate:48000,numberOfChannels:2}}:{}),
      firstTimestampBehavior:'offset'
    });
    const encoder=new VideoEncoder({
      output:(chunk,meta)=>muxer.addVideoChunk(chunk,meta),
      error:e=>{throw e;}
    });
    encoder.configure({codec:'vp8',width:canvas.width,height:canvas.height,
      bitrate:2150000,framerate:fps,latencyMode:'realtime',hardwareAcceleration:'prefer-software'});
    const scenes=[];
    let frameIndex=0;
    for(const [i,clip] of clips.entries()){
      players[0].begin(clip.before,{sound:false});
      players[1].begin(clip.after,{sound:audio});
      const frames=Math.round(clip.seconds*fps);
      const played=players[1].audio.audioDiagnostics().played;
      for(let j=0;j<frames;j++,frameIndex++){
        if(sound)await sound.advance(frameIndex/fps);
        const tick=j/fps*clip.rate*60,views=players.map(p=>p.draw(tick));
        slate(ctx,clip,views,tick,(j+1)/frames,i,clips.length,audio);
        const frame=new VideoFrame(canvas,{timestamp:Math.round(1e6*frameIndex/fps),duration:Math.round(1e6/fps)});
        encoder.encode(frame,{keyFrame:j%fps===0});frame.close();
        if(encoder.encodeQueueSize>12)await encoder.flush();
      }
      const cues=players[1].audio.audioDiagnostics().played-played;
      check(audio?cues>0:cues===0,'audio mismatch '+cues);
      scenes.push({frames,cues});
      console.log('clip',i+1,'of',clips.length,frameIndex,'frames');
    }
    await encoder.flush();encoder.close();
    const peak=sound?await sound.encode(muxer):0;
    muxer.finalize();
    players.forEach(p=>p.stop());
    const stats=players[1].audio.audioDiagnostics();
    check(!stats.voices&&!stats.nodes&&!stats.owners,'leaked voices');
    check(stats.peakVoices<=4&&stats.peakNodes<=8,'audio limits');
    const blob=new Blob([muxer.target.buffer],{type:'video/webm'});
    const video=document.createElement('video');video.muted=true;video.src=URL.createObjectURL(blob);
    await video.play();video.pause();
    const decoded=[video.videoWidth,video.videoHeight];
    check(decoded[0]===1220&&decoded[1]===764,'decode');
    let offset=0;
    for(const [i,scene] of scenes.entries()){
      const at=(offset+Math.floor(scene.frames*.63))/fps;
      const sought=new Promise(r=>video.onseeked=r);
      video.currentTime=at;await sought;
      ctx.drawImage(video,0,0);
      await savePreview(i,canvas.toDataURL('image/jpeg',.95).split(',')[1]);
      offset+=scene.frames;
    }
    URL.revokeObjectURL(video.src);
    const arr=new Uint8Array(muxer.target.buffer);
    for(let pos=0;pos<arr.length;pos+=524288){
      let data='';
      for(let offset=pos;offset<Math.min(arr.length,pos+524288);offset+=32768){
        data+=String.fromCharCode(...arr.subarray(offset,offset+32768));
      }
      await saveChunk(btoa(data));
    }
    return {decoded,scenes,peak,stats,fps};
  }
  async function endings(clips){
    const player=await source('after',clips.map(c=>c.after),canvas);
    const image=name=>saveStill(name,canvas.toDataURL().split(',')[1]);
    const checks=[];
    for(const {after,offset,cause} of clips){
      const {end}=after;
      if(offset){
        // Exercise the actual engine partition after only one domain ends.
        const ctx=canvas.getContext('2d'),line=ctx.lineTo;
        let split=0;
        ctx.lineTo=function(x,y){
          if(x===122&&y===244)split++;
          line.call(this,x,y);
        };
        player.begin(after,{});
        const boundaries=[];
        for(let dt=0;dt<=110;dt+=2){
          split=0;
          const v=player.draw(dt),tick=v.current.tick;
          const zones=v.current.balls.map(b=>b.signature.zone).filter(Boolean).sort((a,b)=>a.left-b.left);
          const halves=zones.length===2;
          check(zones[0].left===0&&zones.at(-1).right===244,'field coverage');
          check(halves===(tick<645)&&halves===(split>0),'divider mismatch at '+tick);
          if(halves)check(zones[0].right===122&&zones[1].left===122,'split bounds');
          if(dt===30||dt===100){
            boundaries.push({tick,zones:zones.map(z=>[z.left,z.right]),split});
            await image('domain-'+zones.length);
          }
        }
        ctx.lineTo=line;checks.push({offset,boundaries});continue;
      }
      const expected=end.hits.find(h=>h.targetId!==end.winner);
      check(end.reason===cause||expected?.kind===cause,'unexpected seed result '+cause);
      for(const [mode,options] of Object.entries({
        live:{},replay:{replay:true},low:{low:true},off:{effects:false,shake:false},reduced:{reduced:true}
      })){
        player.begin(after,options);
        let settled;
        for(let dt=0;dt<68;dt+=2){
          const v=player.draw(dt);
          if(!v.current.done)continue;
          if(settled)continue;
          const {winner,loser,verdict,shatter}=v.finish;
          const receipt=v.readout.receipts.get(winner.id);
          check(v.current.tick===end.tick&&v.current.outcome.reason===end.reason,'wrong result');
          check(winner.id===end.winner&&v.current.balls.every((b,i)=>b.hp===end.hp[i]),'HP or winner');
          check(shatter===(end.reason!=='decision_time')&&(!shatter||loser.hp===0),'shatter');
          const title={ko:'K.O.',decision_double_ko:'동시 KO 판정승',decision_time:'판정승'}[end.reason];
          check(verdict.title===title,'title');
          if(expected){
            check(receipt?.finishing&&receipt.tick===end.tick&&receipt.targetId===loser.id,
              'lethal receipt '+cause+' '+mode+' '+JSON.stringify(receipt));
            check(receipt.damage===expected.damage,'lethal damage '+cause);
          }
          settled={mode,cause,tick:end.tick,title,winner:winner.id,hp:end.hp,
            receipt:expected?receipt.text:null,damage:expected?.damage,delayTicks:dt-32};
          if(mode==='live'&&['body','wallslam','burn','shard'].includes(cause))await image(cause);
        }
        check(settled,'missed result '+cause);
        const v=player.draw(150);
        if(mode==='live'&&cause.startsWith('decision'))await image(cause);
        check(v.finish.winner.id===end.winner,'winner changed');
        checks.push(settled);
      }
    }
    player.stop();
    return checks;
  }
  return {screen,check:inspect,reel,endings};
})();
