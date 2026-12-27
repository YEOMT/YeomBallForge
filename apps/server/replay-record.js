import {deflateSync,inflateSync} from 'node:zlib';
import {encodeReplayFrame,parseReplayFrame,validateEncodedFrame} from '../../packages/replay/frame-codec.js';

export const packFrame=frame=>encodeReplayFrame(frame,text=>deflateSync(text,{level:1}).toString('base64'));
export function unpackFrame(frame){
 validateEncodedFrame(frame);
 const bytes=inflateSync(Buffer.from(frame.data,'base64'),{maxOutputLength:frame.byteLength});
 return parseReplayFrame(new TextDecoder('utf-8',{fatal:true}).decode(bytes),frame);
}
// Comeback detection needs only the two HP ratios. Keep a projection for
// live league frames, never the expanded recording. Identity plus the three
// encoded fields bind it to the exact frame produced here. Replaced or
// edited frames must still go through the bounded decoder before settlement.
const healthByFrame=new WeakMap();
export function packLeagueFrame(frame){
  const packed=packFrame(frame);
  if(frame.balls.length===2){
    const balls=frame.balls.map(({hp,maxHp})=>({hp,maxHp}));
    healthByFrame.set(packed,{data:packed.data,byteLength:packed.byteLength,sample:{tick:packed.tick,balls}});
  }
  return packed;
}
export function* healthSamples(frames){
  for(const f of frames){
    const entry=healthByFrame.get(f);
    if(entry&&entry.data===f.data&&entry.byteLength===f.byteLength&&entry.sample.tick===f.tick){
      yield entry.sample;
    }else{
      yield unpackFrame(f);
    }
  }
}
// Highlights only need a forward iteration and the last frame. Decode one
// recorded frame at a time instead of retaining the expanded whole match.
export function recordedFrames(frames){return {length:frames.length,at(index){const frame=frames.at(index);return frame?unpackFrame(frame):undefined;},*[Symbol.iterator](){for(const frame of frames)yield unpackFrame(frame);}};}
