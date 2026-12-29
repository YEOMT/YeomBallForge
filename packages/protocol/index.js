import {SIGNATURE_META} from '../content/signature-v3.js';
export const PROTOCOL_VERSION = 6;
export const SIGNATURE_HANDSHAKE = Object.freeze({version:PROTOCOL_VERSION,...SIGNATURE_META});
export const PREPARATION = Object.freeze({quizMs:60000,forgeMs:60000});
export const CLASSROOM_MODES = Object.freeze(['ranking','tournament']);
export const FINAL_MODES=Object.freeze(['individual_tournament','black_white','league_only']);
// New settings take precedence. Boolean-only clients can still switch either way.
export function finalSettings(settings,msg){
  ensure(msg.finalTournament===undefined||typeof msg.finalTournament==='boolean','최종 토너먼트 설정을 확인하세요.');
  const mode=msg.finalMode!==undefined?msg.finalMode:msg.finalTournament!==undefined?
    (msg.finalTournament?'individual_tournament':'league_only'):settings.finalMode;
  ensure(FINAL_MODES.includes(mode),'리그 종료 방식을 확인하세요.');
  const finalMode=settings.mode==='ranking'?mode:'league_only';
  return {finalMode,finalTournament:finalMode==='individual_tournament'};
}
export const DEFAULTS = Object.freeze({ overdrive:false, lastPick:false, partyMode:'solo', formationSeconds:60, mode: 'ranking', sessionMinutes:15, finalMode:'league_only', finalTournament:false, packId:'all', questionCount: 50, quizSeconds: PREPARATION.quizMs/1000, forgeSeconds: PREPARATION.forgeMs/1000 });
export const MAX_STUDENTS = 30;
export const MAX_PAYLOAD = 128 * 1024;

// 6 bytes per escaped UTF-16 code unit leaves room for the sequence envelope.
// Chunks only transport an existing serialized ACK. The replay format is unchanged.
const CHARS = 20 * 1024, MAX_REPLAY_BYTES = 2 * 1024 * 1024 + MAX_PAYLOAD;
export function* replayChunks(text,commandId){
  const count=Math.ceil(text.length/CHARS);
  for(let index=0;index<count;index++){
    yield JSON.stringify({type:'replayChunk',commandId,index,count,text:text.slice(index*CHARS,(index+1)*CHARS)});
  }
}
export function readReplayChunk(entry,msg){
  const fail='리플레이 전송이 중단됐어요. 다시 열어 주세요.';
  ensure(['replay','momentReplay'].includes(entry.payload.type)&&entry.payload.commandId===msg.commandId&&
    Number.isInteger(msg.count)&&msg.count>0&&msg.count<=Math.ceil(MAX_REPLAY_BYTES/CHARS)&&
    typeof msg.text==='string'&&msg.text.length>0&&msg.text.length<=CHARS,fail);
  const parts=entry.parts??={count:msg.count,items:[]};
  ensure(msg.count===parts.count&&msg.index===parts.items.length&&
    (msg.index===msg.count-1||msg.text.length===CHARS),fail);
  parts.items.push(msg.text);
  if(parts.items.length<parts.count)return null;
  const text=parts.items.join('');
  delete entry.parts;
  ensure(new TextEncoder().encode(text).length<=MAX_REPLAY_BYTES,fail);
  const ack=JSON.parse(text);
  ensure(ack.type==='ack'&&ack.ok===true&&ack.commandId===msg.commandId&&ack.data?.matchId,fail);
  return ack;
}
export const EMOJI = Object.freeze(['🔥', '👏', '⚡', '💫']);
export const PHASES = Object.freeze(['LOBBY', 'ACTIVE', 'DRAINING', 'QUIZ', 'FORGE', 'LAST_PICK', 'LOCKED', 'BATTLE', 'RESULTS']);
export function ensure(condition, message) {
  if (!condition) throw new Error(message);
}
export function checkEnvelope(packet) {
  ensure(packet && typeof packet === 'object' && !Array.isArray(packet), '요청 형식을 확인하세요.');
  ensure(typeof packet.type === 'string' && packet.type.length <= 24, '명령 이름이 올바르지 않습니다.');
  ensure(typeof packet.commandId === 'string' && /^[a-zA-Z0-9._:-]{1,96}$/.test(packet.commandId), '명령 번호가 올바르지 않습니다.');
  if(packet.version !== undefined && packet.version !== PROTOCOL_VERSION)throw versionMismatch();
}
export function versionMismatch(){const error=new Error('새로고침이 필요해요. 게임 창을 새로고침한 뒤 다시 참가해 주세요.');error.code='VERSION_MISMATCH';return error;}
export function checkCompatibility(packet,{contentVersion,combatVersion}){
  if(packet.rulesetId===SIGNATURE_META.rulesetId){
    if(Object.keys(SIGNATURE_HANDSHAKE).some(k=>packet[k]!==SIGNATURE_HANDSHAKE[k]))throw versionMismatch();
    return SIGNATURE_META.rulesetId;
  }
  if(packet.version!==PROTOCOL_VERSION||packet.contentVersion!==contentVersion||packet.combatVersion!==combatVersion||
     packet.rulesetId!==undefined&&packet.rulesetId!=='legacy-v2')throw versionMismatch();
  return 'legacy-v2';
}
