// One music player belongs to the page, so changing arenas, menus or rounds
// cannot restart the song or create overlapping copies.
export const MUSIC_DEFAULTS=Object.freeze({music:true,volume:.6,musicVolume:.2});
const bounded=(value,fallback)=>Number.isFinite(value)?Math.min(1,Math.max(0,value)):fallback;

export class BackgroundMusic {
  constructor({createAudio=src=>new Audio(src),isHidden=()=>document.hidden,
    src=new URL('./assets/audio/ball-forge.mp3',import.meta.url).href}={}){
    this.createAudio=createAudio;this.isHidden=isHidden;this.src=src;
    this.options={...MUSIC_DEFAULTS};this.unlocked=false;this.suspended=false;this.disposed=false;
  }
  configure(options={}){
    this.options={music:options.music??MUSIC_DEFAULTS.music,
      volume:bounded(options.volume,MUSIC_DEFAULTS.volume),musicVolume:bounded(options.musicVolume,MUSIC_DEFAULTS.musicVolume)};
    this.sync();
  }
  unlock(){this.unlocked=true;this.sync();}
  allowed(){return !this.disposed&&!this.suspended&&this.unlocked&&!this.isHidden()&&this.options.music&&this.options.volume*this.options.musicVolume>0;}
  sync(){
    if(this.audio)this.audio.volume=this.options.volume*this.options.musicVolume;
    if(!this.allowed()){if(this.pending)this.pendingInterrupted=true;this.audio?.pause();return;}
    if(!this.audio){
      this.audio=this.createAudio(this.src);this.audio.loop=true;this.audio.preload='none';
      this.audio.volume=this.options.volume*this.options.musicVolume;
    }
    if(this.pending||!this.audio.paused)return;
    try{
      this.blocked=false;this.pendingInterrupted=false;let failure;
      this.pending=Promise.resolve(this.audio.play()).catch(error=>{this.blocked=true;failure=error;}).finally(()=>{
        const interrupted=this.pendingInterrupted;this.pending=null;this.pendingInterrupted=false;
        if(!this.allowed())this.audio?.pause();
        else if(interrupted&&this.audio?.paused&&(!failure||failure.name==='AbortError'))this.sync();
      });
    }catch{this.blocked=true;}
  }
  suspend(){this.suspended=true;this.sync();}
  resume(){this.suspended=false;this.sync();}
  destroy(){this.disposed=true;this.audio?.pause();}
}

let player;
export function startBackgroundMusic(){
  if(player)return player;
  player=new BackgroundMusic();
  let volatilePrefs={},storageBlocked=false;
  const prefs=()=>{if(storageBlocked)return volatilePrefs;try{return volatilePrefs=JSON.parse(localStorage.getItem('ballforge-prefs'))||{};}catch{return volatilePrefs;}};
  const refresh=()=>{
    player.configure(prefs());
    for(const control of document.querySelectorAll('[data-bgm]')){
      control.textContent=player.options.music?'♪ 음악 끄기':'♪ 음악 켜기';
      control.setAttribute('aria-pressed',String(player.options.music));
    }
  };
  document.addEventListener('pointerdown',e=>{if(!e.target.closest?.('[data-bgm]'))player.unlock();},{capture:true,passive:true});
  document.addEventListener('keydown',e=>{if(!e.repeat&&!e.ctrlKey&&!e.metaKey&&!e.altKey)player.unlock();},{capture:true});
  document.addEventListener('click',e=>{
    if(!e.target.closest?.('[data-bgm]'))return;
    const next={...prefs(),music:!player.options.music};volatilePrefs=next;
    try{localStorage.setItem('ballforge-prefs',JSON.stringify(next));}catch{storageBlocked=true;}
    player.configure(next);player.unlock();
    window.dispatchEvent(new Event('forge-settings'));
  });
  document.addEventListener('visibilitychange',()=>player.sync());
  window.addEventListener('pagehide',()=>player.suspend());
  window.addEventListener('pageshow',()=>player.resume());
  window.addEventListener('forge-settings',refresh);
  window.addEventListener('storage',e=>{if(e.key==='ballforge-prefs')refresh();});
  refresh();return player;
}
