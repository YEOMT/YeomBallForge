import assert from 'node:assert/strict';
import {SIGNATURE_HANDSHAKE as handshake,MAX_PAYLOAD} from '../packages/protocol/index.js';
import {SIGNATURE_CLASSES,SIGNATURE_META} from '../packages/content/signature-v3.js';
import {signatureRef,signaturePreset} from '../packages/content/signature-build.js';
export {handshake};
export const ids=Object.keys(SIGNATURE_CLASSES);
export function identify(type,fields,b,actor){
  if(type==='resume')return {...fields,...handshake};
  if(type==='createBall')return {...fields,generation:actor.inventory.generations[fields.slotId]};
  return b&&fields.slotId!==undefined?{...fields,...signatureRef(b)}:fields;
}
export function assign(b,i){
  const pattern=['abc','bca','cab'][i%3],domain=i%2?'a':'b';
  Object.assign(b,signaturePreset(ids[i%ids.length],Number(process.env.LOAD_LEVEL)-1,pattern,domain));
}
export function decide(command,peer,fields,b){
  switch(b.pendingChoice){
    case 'class':return command(peer,'chooseClass',{...fields,classId:'mace'});
    case 'augment':return command(peer,'chooseAugment',{...fields,pick:'b'});
    case 'awakening':return command(peer,'chooseAwakening',{...fields,pick:'a'});
    case 'hidden-offer':return command(peer,'hidden',{...fields,offerId:b.hiddenOffer.offerId,accept:false});
    default:throw Error('unexpected v3 choice');
  }
}

const maxima={student:0,teacher:0,studentBattle:0,teacherBattle:0,replayPacket:0,replayPackets:0,request:0};
export function monitor(peer,role){
  const send=peer.ws.send.bind(peer.ws);
  peer.ws.send=(data,...args)=>{
    maxima.request=Math.max(maxima.request,Buffer.byteLength(data));
    return send(data,...args);
  };
  peer.ws.on('message',bytes=>{
    if(bytes.subarray(0,30).toString().includes('"type":"replayChunk"')){
      maxima.replayPacket=Math.max(bytes.length,maxima.replayPacket);
      maxima.replayPackets++;
    }
    maxima[role]=Math.max(maxima[role],bytes.length);
    if(bytes.subarray(0,30).toString().includes('"type":"battle"')){
      maxima[role+'Battle']=Math.max(maxima[role+'Battle'],bytes.length);
    }
  });
}
export function check(room,replay,ledger){
  assert.equal(room.rulesetId,'signature-v3');
  assert.ok(Math.max(maxima.student,maxima.teacher,maxima.request)<=MAX_PAYLOAD,'WS message exceeds 128 KiB');
  assert.ok(maxima.studentBattle>0&&maxima.teacherBattle>0);
  for(const [key,value] of Object.entries(SIGNATURE_META))assert.equal(replay.snapshot[key],value);
  assert.ok(room.active().every(p=>p.inventory.changePasses===undefined));
  ledger.check(room);
  const summaries=ledger.snapshot();
  assert.equal(summaries.length,30);
  assert.ok(summaries.every(s=>s.settlements===1));
  return {maxBytes:maxima,reassembledRecordBytes:Buffer.byteLength(JSON.stringify(replay)),liveLimit:MAX_PAYLOAD,pupilsWithOnePass:30,verifiedSettlements:summaries.length,
    verifiedWalletCommands:summaries.reduce((sum,x)=>sum+x.walletChecks,0),verifiedReplayVersions:true};
}
