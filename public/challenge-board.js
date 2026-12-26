import {challengeHint} from './matchup322.js';
import {htmlEsc as esc,ballOf,portrait} from './ball-ui.js';
import {displayLevelText} from './packages/content/economy.js';
import {leagueTotal} from './league-score.js';
import {who} from './classroom-live.js';

// Only order, rank and score are held while browsing. Availability and
// opponent identity are checked again against the newest server state.
export class ChallengeBoard{
  constructor(view){
    this.view=view;
    this.el=document.createElement('section');
    this.el.className='challenge-board';
    this.el.innerHTML=`<header><h3>실시간 순위</h3><button type="button">순위 갱신</button>
      <input type="search" placeholder="이름 검색" aria-label="이름 검색" maxlength="30">
      <label><input type="checkbox"> 도전 가능만</label></header>
      <ol class="rank-board" tabindex="0" aria-label="리그 순위"></ol>`;
    this.list=this.el.querySelector('ol');
    this.search=this.el.querySelector('input');
    this.only=this.el.querySelector('[type=checkbox]');
    this.rows=new Map();
    this.refresh=this.el.querySelector('button');
    const reset=()=>{this.top=0;this.list.scrollTop=0;this.update(true);};
    this.refresh.onclick=reset;
    this.only.onchange=reset;
    this.search.oninput=reset;
    this.list.onscroll=()=>{
      if(!this.el.isConnected||this.el.hidden)return;
      this.top=this.list.scrollTop;
      if(!this.top&&!this.pressing)this.update(true);
    };
    this.list.onpointerdown=()=>{this.pressing=true;};
    this.release=()=>{
      if(!this.pressing)return;
      this.pressing=false;
      if(!this.top)requestAnimationFrame(()=>{if(this.el.isConnected&&!this.pressing)this.update();});
    };
    window.addEventListener('pointerup',this.release);
    window.addEventListener('pointercancel',this.release);
  }
  destroy(){
    window.removeEventListener('pointerup',this.release);
    window.removeEventListener('pointercancel',this.release);
  }
  update(reset=false){
    const v=this.view,{room,me}=v.s;
    if(this.el.hidden||!this.el.isConnected)return;
    // The next state packet can arrive before the browser's scroll event.
    if(!reset&&this.list.scrollTop>0)this.top=this.list.scrollTop;
    const all=room.ranking?.standings??[],current=new Map(all.map(p=>[p.id,p]));
    const chosen=v.battleSelected();
    const ready=v.challengeReady(all,me),query=this.search.value.trim().toLowerCase();
    const hold=!reset&&(this.pressing||this.top>0)&&this.order;
    const fresh=all.filter(p=>(!this.only.checked||p.challengeable)&&
      who(room,p.id,p.name).toLowerCase().includes(query)).map(p=>({id:p.id,rank:p.rank,score:leagueTotal(p)}));
    const old=this.order||[];
    const rowHeight=this.list.firstElementChild?.offsetHeight||1;
    const start=Math.floor((this.top||0)/rowHeight);
    this.order=hold?old.filter(p=>current.has(p.id)):fresh;
    // When a participant leaves, hold the next surviving row at its offset.
    const removed=hold?old.slice(0,start).filter(p=>!current.has(p.id)).length:0;
    const offset=Math.max(0,(this.top||0)-removed*rowHeight);
    const keep=new Set(this.order.map(p=>p.id));
    for(const [id,row] of this.rows)if(!keep.has(id)){row.remove();this.rows.delete(id);}
    this.refresh.classList.toggle('changed',!!hold&&JSON.stringify(this.order)!==JSON.stringify(fresh));
    this.list.querySelector('.rank-board-empty')?.remove();
    this.order.forEach(({id,rank,score},i)=>{
      const p=current.get(id),mine=id===me.id,art=p.entryBall??p.lastBall;
      let row=this.rows.get(id);
      if(!row){
        row=document.createElement('li');row.dataset.player=id;
        row.innerHTML='<span></span><div></div><b></b>'+(mine?'<strong>내 순위</strong>':
          '<button type="button" class="sf-button" data-action="challenge" data-value="'+esc(id)+'"></button>');
        this.rows.set(id,row);row.classList.toggle('mine',mine);
      }
      if(this.list.children[i]!==row)this.list.insertBefore(row,this.list.children[i]??null);
      const name=who(room,id,p.name);
      const info=(art?portrait(art,'rank-badge'):'')+'<strong>'+esc(name)+'</strong><small>'+
        (art?'Lv.'+displayLevelText(art)+' '+esc(art.ballName||ballOf(art).name):esc(p.availabilityLabel||''))+'</small>'+
        (mine?'':challengeHint(chosen,p.entryBall));
      const [place,desc,points,button]=row.children;
      if(row.info!==info){desc.innerHTML=info;row.info=info;}
      if(place.textContent!==String(rank))place.textContent=rank;
      if(points.textContent!==String(score))points.textContent=score;
      if(mine)return;
      const label=me.outgoingChallenge?.opponent.id===id?'수락 대기':v.sendingTo===id?'신청 중':
        p.challengeable?'도전':p.status==='playing'?'경기 중':p.status==='offline'?'접속 끊김':
        p.status==='queued'?'매칭 중':p.challengeReason?.includes('거절')?'쿨타임':p.availabilityLabel||'대기 중';
      button.disabled=!ready||!p.challengeable;
      if(button.textContent!==label)button.textContent=label;
      button.setAttribute('aria-label',name+' · '+label);
      button.title=p.challengeReason||label;
    });
    if(!this.order.length)this.list.innerHTML='<li class="rank-board-empty">표시할 상대가 없습니다.</li>';
    this.list.scrollTop=offset;
    this.top=this.list.scrollTop;
  }
}
