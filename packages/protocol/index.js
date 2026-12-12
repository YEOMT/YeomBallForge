export const PROTOCOL_VERSION = 6;
export const PREPARATION = Object.freeze({quizMs:60000,forgeMs:60000});
export const CLASSROOM_MODES = Object.freeze(['ranking','tournament']);
export const DEFAULTS = Object.freeze({ mode: 'ranking', sessionMinutes:15, packId:'all', questionCount: 40, quizSeconds: PREPARATION.quizMs/1000, forgeSeconds: PREPARATION.forgeMs/1000 });
export const MAX_STUDENTS = 30;
export const MAX_PAYLOAD = 128 * 1024;
export const EMOJI = Object.freeze(['🔥', '👏', '⚡', '💫']);
export const PHASES = Object.freeze(['LOBBY', 'ACTIVE', 'DRAINING', 'QUIZ', 'FORGE', 'LOCKED', 'BATTLE', 'RESULTS']);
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
  if(packet.version!==PROTOCOL_VERSION||packet.contentVersion!==contentVersion||packet.combatVersion!==combatVersion)throw versionMismatch();
}
