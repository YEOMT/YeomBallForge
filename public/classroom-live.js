// The public roster order is stable across reconnects. Never expose private
// identifiers (or a piece of a recovery token) to distinguish equal names.
export function who(room,id,fallback='참가자'){
  const players=room.players??[];
  const seat=players.findIndex(p=>p.id===id);
  if(seat<0)return fallback;
  const {name}=players[seat];
  return players.some((p,i)=>i!==seat&&p.name===name)?name+' · '+(seat+1)+'번':name;
}

export function attendance(room){
  const active=room.players.filter(p=>!p.waiting);
  const waiting=room.players.filter(p=>p.waiting);
  const offline=active.filter(p=>!p.connected);
  const online=active.filter(p=>p.connected);
  return {active,waiting,offline,online};
}

export function drainingText(rank){
  const reasons=[];
  if(rank?.activeCount)reasons.push(rank.activeCount+'경기 마무리 중');
  if(rank?.pendingStudents)reasons.push('선택 마무리 대기 '+rank.pendingStudents+'명');
  return reasons.join(' · ')||'최종 결과 확인 중';
}

export function voidText(match){
  const reason=String(match.reason||match.summary?.reason||'').replace(/:?\s*무효 경기$/,'').trim();
  return '무효 경기 · '+(reason||'경기 판정 오류')+' · 점수 변동 없음';
}

export function studentLink(href,code,joinOrigin){
  if(typeof code!=='string'||!/^\d{6}$/.test(code))throw new Error('참가 코드를 확인해 주세요.');
  const page=new URL(href);
  // Start from the origin only, then copy pathname (including the Pages prefix).
  // Neither page query, hash, login information nor LAN discovery params survive.
  const url=new URL(page.origin);
  if(joinOrigin&&['localhost','127.0.0.1','[::1]'].includes(page.hostname)){
    const origin=new URL(joinOrigin);
    if(['https:','http:'].includes(origin.protocol)){
      url.protocol=origin.protocol;
      url.host=origin.host;
    }
  }
  url.pathname=page.pathname;
  url.searchParams.set('code',code);
  return url.href;
}

// The connection checks the final byte count again with its real command envelope.
export async function bankFields(file){
  if(file.size>100000)throw new Error('문제은행 파일은 100,000바이트 이하로 선택하세요.');
  let text;
  try{text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());}
  catch{throw new Error('파일을 UTF-8 TXT 형식으로 저장해 주세요.');}
  if(text.split(/\r\n?|\n/).length>1500)throw new Error('문제은행 파일은 1,500줄까지 올릴 수 있어요.');
  const fields={filename:file.name,text};
  if(new TextEncoder().encode(JSON.stringify(fields)).byteLength>128*1024)
    throw new Error('전송 크기가 128KiB를 넘어요. 문항 수나 특수 문자를 줄여 주세요.');
  return fields;
}

export function samePhase(before,after){
  return !!before&&!!after&&before.runId===after.runId&&before.runGeneration===after.runGeneration&&
    before.phase===after.phase&&before.phaseRevision===after.phaseRevision&&
    before.choiceOnly===after.choiceOnly&&before.paused===after.paused;
}
