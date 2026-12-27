import {duoPreview} from './matchup322.js';
import {portrait,htmlEsc as esc} from './ball-ui.js';

const primary='sf-primary';
const off=b=>b?' disabled':'';
const control=(action,title,value='',disabled=false,style='')=>'<button type="button" class="sf-button '+style+'" data-action="'+action+'" data-value="'+esc(value)+'"'+off(disabled)+'>'+title+'</button>';
const selected=on=>on?' selected':'';
export const isDuo=room=>room?.settings?.partyMode==='duo';
const reopened=room=>room.phase!=='LOBBY'&&room.duo?.phase==='review';
export const composing=room=>['forming','review'].includes(room?.duo?.phase);
const partyOf=(d,id)=>d?.duos?.find(team=>team.seats.some(p=>p.id===id));
const face=p=>p.classId?portrait({...p,targetDisplayLevel:p.displayLevel},'d316-face'):'<span class="d316-face d316-wait">?</span>';
const lv=p=>p.displayLevel??(p.level??0)+1+(p.prestige||0);
const teamList=d=>d.duos??[];
const badge=p=>p.ai?'AI 짝 '+(p.delta===0?'같은 레벨':p.delta>0?'+1':'−1'):!p.online?'재접속 대기':p.currentMatch?'경기 중':p.ready?'준비':'선택 중';
const shortName=(p,id)=>'<span>'+esc(p.name)+(p.id===id?' <em>나</em>':'')+'</span>';
const bName=p=>'Lv.'+lv(p)+' '+esc(p.ballName||(!p.ready?'선택 중':''));
function player(p,id){
  return '<div class="d316-player">'+face(p)+'<div>'+shortName(p,id)+'<small>'+bName(p)+' · '+badge(p)+'</small></div></div>';
}
export function partySettings(cfg,locked=false,entry=false){
  const party=cfg.partyMode==='duo';
  const mode=entry?'<fieldset><legend>참가 방식</legend>'+
    ['solo','duo'].map(value=>'<label><input type="radio" name="partyMode" value="'+value+'"'+((value==='duo')===party?' checked':'')+'><span>'+(value==='duo'?'듀오전':'개인전')+'</span></label>').join('')+'</fieldset>':
    '<label>참가 방식<select name="partyMode"'+off(locked)+'><option value="solo"'+selected(!party)+'>개인</option><option value="duo"'+selected(party)+'>듀오 · 2 대 2</option></select></label>';
  return mode+
    '<div class="d316-intro"'+(party?'':' hidden')+'><label>짝 정하기 시간<select name="formationSeconds"'+off(locked||(entry&&!party))+'>'+
    [30,60,90,120].map(n=>'<option value="'+n+'"'+selected(n===Number(cfg.formationSeconds||60))+'>'+n+'초</option>').join('')+
    '</select></label><p>직접 짝을 정해요. 남은 학생은 마감 때 자동으로 짝이 됩니다. 홀수면 한 명은 출전 공과 한 레벨 이내인 AI와 함께해요. AI가 먼저 각성할 수도 있어요.</p></div>';
}
export function teacherOperation(room,busy){
  const d=room.duo;
  if(!isDuo(room))return '';
  if(composing(room)){
    const missing=d.roster.filter(p=>!p.absent&&!partyOf(d,p.id));
    return (d.phase==='review'?'':control(room.paused?'resumeGame':'pause',room.paused?'계속':'일시정지','',busy))+(d.phase==='forming'?
      control('formation.extend','30초 추가','',busy||room.paused)+control('formation.close','지금 마감','',busy||room.paused,primary):
      control('formation.confirm','편성 확정','',busy||room.paused&&!reopened(room)||missing.length||d.duos.length<2,primary));
  }
  if(room.phase!=='LOBBY')return '';
  if(d?.phase==='confirmed')return control('formation.reopen','다시 편성','',busy)+control('start','문제 시작','',busy,primary);
  const count=room.players.filter(p=>!p.waiting).length;
  return control('formation.start',count<3?'학생 3명부터 시작':'짝 정하기 시작','',busy||count<3||!room.bank?.count,primary);
}

const clock=(key,ms)=>'<time data-duo-time="'+key+'">'+time(ms)+'</time>';
const time=ms=>Math.floor(Math.ceil(ms/1000)/60)+':'+String(Math.ceil(ms/1000)%60).padStart(2,'0');
export function tickDuo(s){
  const d=s.room?.duo;if(!d)return;
  const dt=s.room.paused?0:Math.max(0,Date.now()+s.serverOffset-s.room.serverTime);
  for(const el of s.root.querySelectorAll('[data-duo-time]')){
    const field=el.dataset.duoTime;
    const left=(field==='formation'?d:d[field])?.remainingMs;
    if(!Number.isFinite(left))continue;
    const txt=time(Math.max(0,left-dt));
    if(el.textContent!==txt)el.textContent=txt;
  }
}

export function formation(s){
  const {room,teacher,me}=s,d=room.duo;
  const teams=teamList(d),mine=partyOf(d,me.id),pair=d.pair,students=d.roster.filter(p=>!p.absent);
  const pool=students.filter(p=>!partyOf(d,p.id)),review=d.phase==='review',lock=s.busy||room.paused&&!reopened(room);
  const title=review?'짝 확인':d.phase==='confirmed'?'짝 확정':'짝 정하기';
  const head='<div class="d316-heading"><div><h2>'+title+'</h2><small>참가 '+students.length+'명 · 결성 '+teams.length+'팀 · 남은 '+pool.length+'명</small></div>'+
    (d.phase==='forming'?clock('formation',d.remainingMs):'')+'</div>';
  const notice=d.notice?'<p class="d316-note" role="status">'+esc(d.notice)+'</p>':'';
  const card=t=>'<article class="d316-pair'+(t===mine?' mine':'')+'"><header><strong>'+({free:'자유',auto:'자동',teacher:'교사'}[t.source]||'듀오')+(t.locked?' · 고정':'')+'</strong>'+
    (teacher?control('formation.pin',t.locked?'고정 해제':'고정',t.id,lock)+control('formation.split','풀기',t.id,t.locked||lock):'')+'</header>'+
    t.seats.map(p=>teacher?seat(p,t.locked):player(p,me.id)).join('')+'</article>';
  const picked=s.duoPick?.revision===d.formationRevision?s.duoPick.id:null;
  function seat(p,pinned=false){
    return '<div class="d316-edit" data-position="'+esc(p.id)+'" draggable="'+(!pinned&&!lock)+'">'+control('duo.pick',shortName(p,me.id)+'<small>'+badge(p)+'</small>',p.id,pinned||lock,picked===p.id?'sf-selected':'')+
      (!p.ai&&!partyOf(d,p.id)?control('formation.attendance',p.absent?'참여':'제외',p.id,lock):'')+'</div>';
  }
  let body;
  if(teacher){
    const tools=control('formation.shuffle','남은 학생 섞기','',lock||!pool.length)+
      (review?control('formation.reroll','자동 배정 다시','',lock):'')+control('formation.undo','되돌리기','',lock||!d.canUndo);
    body='<div class="d316-tools">'+tools+'</div><p class="d316-note">'+(picked?'다음 자리를 선택하세요. 다시 누르면 취소합니다.':'두 자리를 차례로 누르면 짝을 만들거나 맞바꿔요. 고정한 팀은 먼저 고정을 풀어 주세요.')+'</p>'+
      (pool.length?'<h3>짝을 기다려요</h3><div class="d316-cards">'+pool.map(p=>seat(p)).join('')+'</div>':'')+
      '<div class="d316-cards">'+teams.map(card).join('')+'</div>'+
      d.roster.filter(p=>p.absent).map(p=>'<div class="d316-edit">'+esc(p.name)+(p.nextRun?'다음 판 대기':control('formation.attendance','참여',p.id,lock))+'</div>').join('');
  }else if(me.waiting){
    body='<p>관전 중이에요.</p>';
  }else if(mine){
    body='<section class="d316-self"><h3>'+(review||d.phase==='confirmed'?'우리 듀오':'짝이 됐어요!')+'</h3>'+card(mine)+
      (!mine.locked&&d.phase==='forming'?control('pair.leave','짝 풀기',mine.id,lock):'')+
      '<p>선생님이 시작하면 각자 문제를 풀어요.</p></section>';
  }else if(pair){
    const inbound=pair.toId===me.id,other=students.find(p=>p.id===(inbound?pair.fromId:pair.toId));
    body='<section class="d316-self"><h3>'+esc(other?.name)+(inbound?'님과 짝이 될까요?':'님의 수락을 기다려요')+'</h3>'+clock('pair',pair.remainingMs)+
      '<div class="d316-tools">'+(inbound?control('pair.accept','짝 수락',pair.id,lock,primary):'')+control('pair.cancel',inbound?'거절':'신청 취소',pair.id,lock)+'</div></section>';
  }else if(review){
    body='<p>선생님이 짝을 확인하고 있어요.</p>';
  }else{
    body='<p>같이할 친구를 선택하세요. 시간이 끝나면 자동으로 짝을 찾아요.</p><div class="d316-cards">'+
      pool.filter(p=>p.id!==me.id).map(p=>control('pair.request',shortName(p,me.id)+' <small>'+(p.available?'짝 신청':p.online?'대기 중':'연결 대기')+'</small>',p.id,lock||!p.available)).join('')+'</div>';
  }
  return '<section class="sf-panel d316-formation">'+head+notice+body+'</section>';
}

export function consentPanel(s){
  const d=s.room.duo,invite=d?.invite;
  if(!invite||s.teacher)return '';
  const mine=invite.seats.find(p=>p.id===s.me.id);
  if(!mine)return '';
  const count=invite.seats.filter(p=>p.accepted).length;
  const seat=p=>'<div class="d316-voter'+(p.accepted?' ok':'')+'">'+face(p)+'<div>'+shortName(p,s.me.id)+'<small>'+bName(p)+'</small></div><b>'+(p.accepted?'✓ 수락':'대기')+'</b></div>';
  const off=s.room.paused||s.busy;
  const rows=invite.seats.map(seat);
  return '<section role="region" aria-label="듀오 대결 수락" class="d316-consent">'+
    '<header><strong>'+(invite.kind==='final'?'결선':'듀오 도전')+' · '+count+'/4 수락</strong>'+(count===4?'전장 대기':clock('invite',invite.remainingMs))+'</header>'+
    '<div class="d316-versus"><div>'+rows.slice(0,2).join('')+'</div><div>'+rows.slice(2).join('')+'</div></div>'+
    duoPreview([invite.seats.slice(0,2),invite.seats.slice(2)],s.me.id)+
    '<div class="d316-tools">'+(!mine.accepted?control('duo.consent','대결 수락',invite.id,off,primary):'')+
    control('duo.withdraw',mine.accepted?'수락 취소':'거절',invite.id,off)+'</div></section>';
}

export async function actDuo(s,action,value){
  const d=s.room.duo,formationRevision=d?.formationRevision??0;
  if(s.busy||s.room.paused&&!(s.teacher&&reopened(s.room)))return;
  const send=(name,fields)=>s.cmd(name,{formationRevision,...fields});
  const ask=(title,copy,label)=>s.modal(title,'<p>'+esc(copy)+'</p>',label);
  switch(action){
    case 'formation.start':
      if(s.settingsDraft)return s.notify('변경한 수업 설정을 먼저 저장하세요.');
      return send(action,{seconds:s.room.settings.formationSeconds||60});
    case 'duo.pick':{
      const prev=s.duoPick?.revision===formationRevision?s.duoPick.id:null;
      s.duoPick=null;
      if(prev===value)return s.render();
      if(!prev){s.duoPick={revision:formationRevision,id:value};return s.render();}
      const ids=[prev,value];
      const assigned=ids.map(id=>partyOf(d,id));
      if(assigned.some(Boolean)){
        if(assigned[0]===assigned[1])return s.render();
        const name=id=>d.roster.find(p=>p.id===id)?.name??'AI 파트너';
        const preview=assigned.map((t,i)=>t?t.seats.map(p=>p.id===ids[i]?name(ids[1-i]):p.name).join(' × '):name(ids[i])+' 대기').join(' / ');
        if(await ask('자리를 맞바꿀까요?',preview,'맞교환'))return send('formation.swap',{ids});
        return s.render();
      }
      return send('formation.pair',{ids});
    }
    case 'formation.attendance':return send(action,{targetId:value,absent:!d.roster.find(p=>p.id===value)?.absent});
    case 'formation.pin':return send(action,{duoId:value,locked:!d.duos.find(t=>t.id===value)?.locked});
    case 'formation.split':case 'pair.leave':return send(action,{duoId:value});
    case 'pair.accept':case 'pair.cancel':return send(action,{pairId:value});
    case 'pair.request':return send(action,{targetId:value});
    case 'duo.gift':{
      const mate=myDuo(s)?.seats.find(p=>p.id!==s.me.id);
      const tickets=s.me.inventory?.tickets;
      if(!mate||mate.ai||!tickets)return;
      const answer=s.modal('강화권 보내기','<p>받는 사람 <b>'+esc(mate.name)+'</b><br>내 강화권 '+tickets+'장</p>'+
        '<div class="d316-tools">'+[1,5,10].map(n=>'<button type="button" class="sf-button" data-amount="'+n+'"'+off(n>tickets)+'>'+n+'장</button>').join('')+'</div>'+
        '<label>직접 입력 (장)<input data-gift-count type="number" inputmode="numeric" min="1" max="'+tickets+'" value="1"></label>','수량 확인');
      const dialog=s.root.querySelector('dialog'),field=dialog.querySelector('[data-gift-count]');
      for(const button of dialog.querySelectorAll('[data-amount]'))button.onclick=()=>{field.value=button.dataset.amount;};
      if(!await answer)return;
      const amount=field.valueAsNumber;
      if(!Number.isSafeInteger(amount)||amount<1||amount>tickets)return s.notify('보낼 수량을 확인하세요.');
      if(await ask('강화권을 보낼까요?',mate.name+' 님에게 '+amount+'장 · 남는 강화권 '+(tickets-amount)+'장','보내기'))
        return s.cmd(action,{formationRevision,partnerId:mate.id,amount},()=>s.notify(mate.name+' 님에게 '+amount+'장 보냈어요.'));
      return;
    }
    case 'duo.challenge':
      s.root.querySelector('dialog[open]:has([data-mobile-standings])')?.close();
      return send(action,{duoId:value});
    case 'duo.consent':case 'duo.withdraw':return send(action,{inviteId:value});
    case 'formation.reroll':if(!await ask('다시 배정할까요?','고정되지 않은 자동 편성 팀만 다시 섞습니다.','다시 배정'))return;break;
    case 'formation.reopen':if(!await ask('편성을 다시 열까요?','진행 중인 도전이 취소돼요. 개인 성장 기록은 유지돼요.','편성 다시 열기'))return;break;
    case 'formation.forfeit':{
      const name=d.duos.find(t=>t.id===value)?.name;
      if(!await ask('기권 처리할까요?',name+' · 장기 이탈로 기록됩니다.','기권 확정'))return;
      return send(action,{duoId:value,reason:'장기 이탈'});
    }
  }
  return send(action,{});
}

export function bindDuoDrag(s){
  const root=s.root,slot=e=>e.target.closest('[data-position][draggable=true]');
  let source;
  const start=e=>{
    const p=slot(e);
    if(!p||!s.teacher||!composing(s.room))return;
    source={id:p.dataset.position,runId:s.room.runId,revision:s.room.duo.formationRevision};
    e.dataTransfer.setData('application/x-duo',source.id);
  };
  const over=e=>{if(slot(e))e.preventDefault();};
  const drop=e=>{
    if(!s.teacher||!composing(s.room))return;
    const id=e.dataTransfer.getData('application/x-duo'),target=slot(e)?.dataset.position;
    const original=source;
    source=null;
    if(!id||!target||id===target||id!==original?.id||
      original.runId!==s.room.runId||original.revision!==s.room.duo.formationRevision)return;
    e.preventDefault();
    s.duoPick={id,revision:s.room.duo.formationRevision};
    actDuo(s,'duo.pick',target).catch(e=>s.notify(e.message));
  };
  root.addEventListener('dragstart',start);root.addEventListener('dragover',over);root.addEventListener('drop',drop);
  return ()=>{root.removeEventListener('dragstart',start);root.removeEventListener('dragover',over);root.removeEventListener('drop',drop);};
}

export const myDuo=s=>partyOf(s.room?.duo,s.me.id);
export const namesFor=names=>names.length===4?names.slice(0,2).join(' × ')+' vs '+names.slice(2).join(' × '):names.join(' vs ');
export function duoBoard(s){
  const d=s.room.duo,mine=myDuo(s);
  const off=s.room.paused||s.busy||!mine?.available||!!d.invite||!!d.challenge;
  return '<div class="d316-list">'+d.duos.map((team,i)=>{
    const me=mine?.id===team.id;
    const block=team.forfeit?'기권':team.seats.some(p=>p.currentMatch)?'경기 중':team.seats.some(p=>!p.online)?'연결 대기':
      team.seats.some(p=>!p.ready)?'선택 중':team.available?'':'수락 대기';
    const action=me?(d.challenge?'신청 '+clock('challenge',d.challenge.remainingMs):'<b>우리 팀</b>'):s.teacher?'<span>'+block+'</span>':
      block?'<span>'+block+'</span>':control('duo.challenge','도전하고 수락',team.id,off);
    return '<article class="'+(me?'mine':'')+'"><div><b>'+(team.rank||i+1)+'위</b><small>'+team.leagueScore+'점</small></div><div>'+
      team.seats.map(p=>'<div class="d316-short">'+face(p)+shortName(p,s.me.id)+'<small>Lv.'+lv(p)+'</small></div>').join('')+
      '</div><div>'+action+'</div></article>';
  }).join('')+'</div>';
}
export function partnerInfo(s){
  const t=myDuo(s);
  if(!t)return '';
  const teammate=t.seats.find(p=>p.id!==s.me.id);
  if(!teammate)return '';
  const send=!teammate.ai&&!s.teacher&&!s.room.choiceOnly&&s.me.inventory&&['QUIZ','FORGE','ACTIVE'].includes(s.room.phase)
    ?control('duo.gift','강화권 보내기','',s.busy||s.room.paused||!s.me.inventory.tickets||
      !teammate.online||t.forfeit||teammate.currentMatch||s.me.currentMatch||s.room.duo.invite,'gift318'):'';
  return '<div class="d316-partner">'+face(teammate)+'<span>짝 <b>'+esc(teammate.name)+'</b></span><small>'+
    bName(teammate)+' · '+badge(teammate)+'</small>'+send+'</div>';
}
export function duoEntry(s){
  const t=myDuo(s);
  if(!t)return '';
  const off=!!s.room.duo.challenge||s.busy||!t.available||s.room.paused||!!s.room.duo?.invite||s.room.phase!=='ACTIVE';
  return '<div class="d316-entry"><header><strong>우리 팀 '+(t.rank||'—')+'위 · '+t.leagueScore+'점</strong>'+
    '<small>실력 '+t.rating+' + 참가 '+t.activityPoints+'</small></header>'+
    '<div class="d316-both">'+t.seats.map(p=>player(p,s.me.id)).join('')+'</div>'+
    (t.reason?'<small>'+esc(t.reason)+'</small>':'')+
    '<div class="d316-tools">'+control('duo.quick',s.room.duo.challenge?'신청 '+clock('challenge',s.room.duo.challenge.remainingMs):'빠른 대결 추천','',off,primary)+control('standings','상대 듀오 선택','',s.busy)+'</div>'+
    '<small>네 자리 수락 후 시작 · 듀오 최대HP +20%</small></div>';
}
export function management(s){
  const d=s.room.duo;
  return '<div class="d316-admin">'+(d.canReopen?control('formation.reopen','편성 다시 열기','',s.busy):'')+
    d.duos.map(t=>'<article>'+t.seats.map(p=>player(p,s.me.id)).join('')+
      (t.forfeit?'기권 · '+esc(t.forfeitReason):control('formation.forfeit','기권 처리',t.id,t.seats.some(p=>p.currentMatch)||s.room.paused))+'</article>').join('')+'</div>';
}
export function duoOutcome(outcome,players){
  if(!outcome?.winnerTeamId)return '';
  const rows=players?.length?players.map(p=>({...p,...outcome.players?.find(b=>b.id===p.id)})):outcome.players??[];
  const title=rows.filter(p=>p.teamId===outcome.winnerTeamId).map(p=>p.name).filter(Boolean).join(' × ')||outcome.winnerTeamId+'팀';
  const rule={alive:'생존 수',hpRatio:'남은 체력 비율',effectiveDamage:'실제 피해',seeded_order:'경기 전 추첨'}[outcome.tieRule];
  const reason=outcome.comeback?'혼자서 역전!':outcome.reason==='decision_time'?'시간 판정 · '+rule:outcome.reason==='decision_double_ko'?'동시 탈락 판정 · '+rule:
    outcome.reason==='forfeit'?'기권':'상대 팀 전원 탈락';
  return '<div class="d316-result"><strong>'+esc(title)+' 승리</strong><small>'+reason+'</small>'+
    rows.map(p=>p.totalGoals?'<small>'+esc(p.name)+' · '+p.totalGoals+'골 · 득점 탈락 '+p.goalEliminations+'명</small>':'').join('')+'</div>';
}
