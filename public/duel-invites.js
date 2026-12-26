import {challengeHint} from './matchup322.js';
import {portrait,ballOf,htmlEsc as esc} from './ball-ui.js';
import {effectiveDisplayLevel} from './packages/content/economy.js';
import {preloadCores} from './visual-assets.js';
import {who} from './classroom-live.js';

export const invited=m=>m.incomingChallenge??m.outgoingChallenge;

// Keep the existing guide, ranking, replay and confirmation dialog intact.
// Native modal focus containment also works while a different dialog is open.
export class InvitePanel {
  constructor(session,app){
    this.s=session;
    this.bar=document.createElement('div');
    this.bar.className='dc-bar';
    this.bar.setAttribute('role','status');
    this.bar.hidden=true;
    app.prepend(this.bar);
    const modal=this.modal=document.createElement('dialog');
    modal.className='dc-invite';
    modal.setAttribute('aria-labelledby','dc-who');
    modal.setAttribute('aria-describedby','dc-ball');
    modal.addEventListener('cancel',e=>{
      e.preventDefault();
      if(this.current)this.act('declineInvite',this.current.inviteId);
    });
    session.root.append(modal);
  }
  act(action,id){
    const s=this.s,m=s.me,question=invited(m);
    if(!question||id!==question.inviteId||question.status!=='pending'||s.busy||s.locked||
      s.room.phase!=='ACTIVE'||s.room.paused)return;
    if(action==='cancelInvite'&&m.outgoingChallenge)return s.cmd('challengeCancel',{inviteId:id});
    if(m.incomingChallenge&&['acceptInvite','declineInvite'].includes(action))
      return s.cmd('challengeRespond',{inviteId:id,accept:action==='acceptInvite'});
  }
  dismiss(){
    if(!this.modal.open)return;
    this.modal.close();
    const source=this.source;
    // The authoritative reply can replace the disabled quiz/forge buttons.
    // Return focus after that render, without taking it from a new dialog.
    cancelAnimationFrame(this.restore);
    if(source&&source!==document.body)this.restore=requestAnimationFrame(()=>{
      if(!this.modal.isConnected||this.modal.open||this.s.locked)return;
      const next=source.isConnected?source:[...this.s.root.querySelectorAll('[data-action]')].find(el=>
        el.dataset.action===source.dataset?.action&&el.dataset.value===source.dataset?.value);
      if(next&&!next.disabled&&(document.activeElement===document.body||document.activeElement===source))
        next.focus({preventScroll:true});
    });
    this.source=null;
  }
  update(){
    const s=this.s,m=s.me,inv=s.room.phase==='ACTIVE'&&!s.locked?invited(m):null;
    const id=inv?.inviteId,accepted=inv?.status==='accepted',receive=inv&&m.incomingChallenge&&!accepted;
    const own=m.inventory?.slots?.[m.inventory.battleSlotId];
    const name=inv?esc(who(s.room,inv.opponent.id,inv.opponent.name)):'';
    if(!receive||id!==this.current?.inviteId)this.dismiss();
    if(inv&&id!==this.current?.inviteId&&s.options?.skin!=='orb'){
      void preloadCores([own,inv.opponent].filter(b=>b?.classId));
    }
    this.current=inv;
    if(receive&&!this.modal.open){
      const b=inv.opponent;
      this.source=document.activeElement;
      this.modal.innerHTML=`<div class="dc-head"><strong>대결 신청</strong><time data-dc-time></time></div>
        <div class="dc-hero">${portrait(b,'dc-portrait')}</div>
        <h2 id="dc-who" tabindex="-1" autofocus>${name}님이<br>대결을 신청했습니다</h2>
        <p id="dc-ball">Lv.${effectiveDisplayLevel(b)} · ${esc(b.ballName||ballOf(b).name)}<br>${challengeHint(own,b)}</p>
        <div class="dc-actions"><button type="button" data-action="declineInvite" data-value="${esc(id)}">거절</button>
        <button type="button" data-action="acceptInvite" data-value="${esc(id)}">수락</button></div>`;
      this.modal.showModal();
      this.modal.querySelector('h2').focus({preventScroll:true});
    }
    const notice=s.locked?'':m.challengeNotice;
    const key=[id,accepted,notice].join('/');
    if(this.barKey!==key){
      this.barKey=key;
      this.bar.hidden=!!receive||(!inv&&!notice);
      this.bar.innerHTML=accepted?'<strong>'+name+' · 대결 확정 · 전장 대기</strong><time data-dc-time></time>':
        inv&&!receive?'<strong>'+name+'에게 도전장을 보냈어요</strong><time data-dc-time></time><button type="button" data-action="cancelInvite" data-value="'+esc(id)+'">초대 취소</button>':
        notice?'<strong>'+esc(notice)+'</strong>':'';
    }
    this.refresh();
  }
  refresh(){
    if(!this.current)return;
    const s=this.s,r=s.room;
    const delta=r.paused?0:Math.max(0,Date.now()+s.serverOffset-r.serverTime);
    const remaining=this.current.expiresAtClockMs-r.ranking.clockMs-delta;
    const panel=this.modal.open?this.modal:this.bar;
    const time=panel.querySelector('time');
    if(time)time.textContent=r.paused?'잠시 멈춤':remaining>0?Math.ceil(remaining/1000)+'초 남음':'확인 중';
    for(const btn of panel.querySelectorAll('button'))btn.disabled=!!(s.busy||s.locked||r.paused||remaining<=0);
  }
  destroy(){this.dismiss();cancelAnimationFrame(this.restore);this.modal.remove();this.bar.remove();}
}
