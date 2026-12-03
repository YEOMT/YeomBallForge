// Shared read-only replay format. Compression adapters stay in their host;
// no simulator is invoked to reconstruct a recorded frame.
export const REPLAY_FRAME_ENCODING='deflate-json-frames-v1';
export const REPLAY_CODEC_LIMITS=Object.freeze({recordBytes:2*1024*1024,responseBytes:2*1024*1024+128*1024,frames:402,events:40000,ticks:2400,cachedFrames:2});
const utf8=new TextEncoder(),badKeys=new Set(['__proto__','prototype','constructor']);
const fail=message=>{throw new Error('원본 기록 형식 오류: '+message);};
export const replayJsonBytes=value=>utf8.encode(JSON.stringify(value)).byteLength;
function safeTree(value){
 const stack=[{value,depth:0}];let nodes=0;
 while(stack.length){const {value:node,depth}=stack.pop();if(typeof node==='number'&&!Number.isFinite(node))fail('유한하지 않은 수');if(!node||typeof node!=='object')continue;if(++nodes>100000||depth>64)fail('구조 한도 초과');for(const key of Object.keys(node)){if(badKeys.has(key))fail('허용되지 않은 객체 키');const child=node[key];if(typeof child==='number'&&!Number.isFinite(child))fail('유한하지 않은 수');if(child&&typeof child==='object')stack.push({value:child,depth:depth+1});}}
 return value;
}
export function validateEncodedFrame(frame){
 if(!frame||typeof frame!=='object'||Array.isArray(frame)||Object.keys(frame).some(key=>!['tick','byteLength','data'].includes(key)))fail('프레임 헤더');
 if(!Number.isInteger(frame.tick)||frame.tick<0||frame.tick>REPLAY_CODEC_LIMITS.ticks)fail('프레임 시각');
 if(!Number.isInteger(frame.byteLength)||frame.byteLength<=0||frame.byteLength>REPLAY_CODEC_LIMITS.recordBytes/2)fail('복원 크기 한도');
 if(typeof frame.data!=='string'||frame.data.length>REPLAY_CODEC_LIMITS.recordBytes||!frame.data.length||frame.data.length%4||!/^[A-Za-z0-9+/]+={0,2}$/.test(frame.data))fail('base64 데이터');
 return frame;
}
export function encodeReplayFrame(frame,compressToBase64){
 safeTree(frame);
 const text=JSON.stringify(frame),encoded={tick:frame.tick,byteLength:utf8.encode(text).byteLength,data:compressToBase64(text)};
 validateEncodedFrame(encoded);return encoded;
}
export function parseReplayFrame(text,encoded){
 validateEncodedFrame(encoded);if(typeof text!=='string'||utf8.encode(text).byteLength!==encoded.byteLength)fail('선언된 복원 크기 불일치');
 let frame;try{frame=JSON.parse(text);}catch{fail('프레임 JSON');}safeTree(frame);
 if(!frame||frame.tick!==encoded.tick||!Array.isArray(frame.balls)||!Array.isArray(frame.objects)||!Array.isArray(frame.events)||frame.events.length)fail('원본 전장 프레임');
 return frame;
}
export function validateReplayRecord(record,{allowLocalPractice=false}={}){
 const local=allowLocalPractice&&record?.practice===true&&record.frameEncoding===undefined;
 if(!record||typeof record!=='object'||!Array.isArray(record.frames)||!record.frames.length||record.frames.length>(local?802:REPLAY_CODEC_LIMITS.frames)||!Array.isArray(record.events)||record.events.length>REPLAY_CODEC_LIMITS.events)fail('기록 개수 한도');
 const encoded=record.frameEncoding!==undefined;
 if(encoded&&record.frameEncoding!==REPLAY_FRAME_ENCODING)fail('지원되지 않는 프레임 버전');
 safeTree(record);
 let previous=-1,maxFrameBytes=0;
 for(const frame of record.frames){if(encoded)validateEncodedFrame(frame);if(!Number.isInteger(frame.tick)||frame.tick<=previous||frame.tick>REPLAY_CODEC_LIMITS.ticks)fail('프레임 순서');previous=frame.tick;maxFrameBytes=Math.max(maxFrameBytes,encoded?frame.byteLength:0);}
 const bytes=replayJsonBytes(record),limit=encoded?REPLAY_CODEC_LIMITS.recordBytes:REPLAY_CODEC_LIMITS.responseBytes;
 if(!local&&(bytes>limit||encoded&&bytes+maxFrameBytes*REPLAY_CODEC_LIMITS.cachedFrames>limit))fail('기록 및 복원 작업 메모리 한도');
 return {encoded,bytes,maxFrameBytes,workingBytes:bytes+maxFrameBytes*REPLAY_CODEC_LIMITS.cachedFrames};
}
async function inflateBrowserFrame(encoded,{signal}={}){
 if(typeof DecompressionStream!=='function')throw new Error('이 브라우저는 원본 압축 프레임 복원을 지원하지 않습니다. 최신 브라우저에서 다시 열어 주세요.');
 validateEncodedFrame(encoded);
 let bytes;try{const binary=atob(encoded.data);bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));}catch{fail('base64 데이터');}
 let reader;try{reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();}catch{throw new Error('이 브라우저는 deflate 원본 프레임 복원을 지원하지 않습니다.');}
 const abort=()=>reader.cancel(new Error('닫힌 원본 기록입니다.')).catch(()=>{});signal?.addEventListener('abort',abort,{once:true});
 const chunks=[];let size=0;
 try{for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>encoded.byteLength)fail('압축 복원 크기 초과');chunks.push(value);}if(size!==encoded.byteLength)fail('선언된 복원 크기 불일치');}
 catch(error){await reader.cancel().catch(()=>{});if(signal?.aborted)throw new Error('닫힌 원본 기록입니다.');throw new Error('압축 원본 프레임이 손상되었거나 복원 크기를 초과하여 읽을 수 없습니다.',{cause:error});}finally{signal?.removeEventListener('abort',abort);reader.releaseLock();}
 if(signal?.aborted)throw new Error('닫힌 원본 기록입니다.');
 const output=new Uint8Array(size);let offset=0;for(const chunk of chunks){output.set(chunk,offset);offset+=chunk.byteLength;}
 let text;try{text=new TextDecoder('utf-8',{fatal:true}).decode(output);}catch{fail('UTF-8 데이터');}return parseReplayFrame(text,encoded);
}
function freezeTree(value){if(value&&typeof value==='object'&&!Object.isFrozen(value)){for(const child of Object.values(value))freezeTree(child);Object.freeze(value);}return value;}
export function createReplayFrameReader(record,{inflate=inflateBrowserFrame,allowLocalPractice=false}={}){
 const info=validateReplayRecord(record,{allowLocalPractice}),cache=new Map();let closed=false,inflight=null,controller=null;
 const reader={length:record.frames.length,ticks:Object.freeze(record.frames.map(f=>f.tick)),encoded:info.encoded,workingBytes:info.workingBytes,
  async get(index){
   if(!Number.isInteger(index)||index<0||index>=reader.length)fail('프레임 번호');
   for(;;){if(closed)throw new Error('닫힌 원본 기록입니다.');if(!info.encoded)return record.frames[index];if(cache.has(index)){const value=cache.get(index);cache.delete(index);cache.set(index,value);return value;}if(!inflight)break;await inflight.catch(()=>{});}
   while(cache.size>=REPLAY_CODEC_LIMITS.cachedFrames)cache.delete(cache.keys().next().value);
   controller=new AbortController();const signal=controller.signal;
   const pending=(async()=>{const frame=await inflate(record.frames[index],{signal});if(closed)throw new Error('닫힌 원본 기록입니다.');
    // Injected host adapters must meet the same decoded shape and size contract.
    const text=JSON.stringify(frame);if(utf8.encode(text).byteLength!==record.frames[index].byteLength||frame.tick!==record.frames[index].tick||!Array.isArray(frame.balls)||!Array.isArray(frame.objects)||!Array.isArray(frame.events)||frame.events.length)fail('원본 전장 프레임');safeTree(frame);freezeTree(frame);cache.set(index,frame);return frame;})();
   inflight=pending;try{return await pending;}finally{if(inflight===pending)inflight=null;}
  },releaseExcept(index){for(const key of cache.keys())if(key!==index)cache.delete(key);},close(){closed=true;controller?.abort();cache.clear();},get cachedFrames(){return cache.size;}};
 return reader;
}
