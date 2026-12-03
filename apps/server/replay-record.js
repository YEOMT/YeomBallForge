import {deflateSync,inflateSync} from 'node:zlib';
import {encodeReplayFrame,parseReplayFrame,validateEncodedFrame} from '../../packages/replay/frame-codec.js';

export const packFrame=frame=>encodeReplayFrame(frame,text=>deflateSync(text,{level:1}).toString('base64'));
export function unpackFrame(frame){
 validateEncodedFrame(frame);
 const bytes=inflateSync(Buffer.from(frame.data,'base64'),{maxOutputLength:frame.byteLength});
 return parseReplayFrame(new TextDecoder('utf-8',{fatal:true}).decode(bytes),frame);
}
// Highlights only need a forward iteration and the last frame. Decode one
// recorded frame at a time instead of retaining the expanded whole match.
export function recordedFrames(frames){return {length:frames.length,at(index){const frame=frames.at(index);return frame?unpackFrame(frame):undefined;},*[Symbol.iterator](){for(const frame of frames)yield unpackFrame(frame);}};}
