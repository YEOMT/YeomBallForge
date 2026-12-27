import {PROTOCOL_VERSION,SIGNATURE_HANDSHAKE,MAX_PAYLOAD,readReplayChunk,versionMismatch} from './packages/protocol/index.js';

const STORAGE_KEY = "ds-ball-forge-session-v1";
const terminalMessages = {
  4001: "다른 창에서 이 참가 정보로 접속했습니다.",
  4002: "수업 방이 닫혔거나 만료되었습니다.",
  4003: "교사가 이 방에서 참가를 종료했습니다.",
};

// Teacher credentials stay in the current tab. A student can explicitly
// reclaim a seat from another tab on this browser by entering its room code.
const studentPrefix='ds-ball-forge-seat-v1:';
const lifetime=12*3600_000;
const seatKey=(endpoint,code)=>studentPrefix+endpoint+'#'+code;
function readSeat(key){
  const seat=JSON.parse(localStorage.getItem(key));
  if(!seat)return null;
  if(seat.expiresAt>Date.now()&&seat.role==='student'&&seat.token&&seat.playerId&&
    seatKey(seat.endpoint,seat.code)===key)return seat;
  localStorage.removeItem(key);
  return null;
}

export function getSavedSession(address=globalThis.BALLFORGE_CONFIG?.wsUrl) {
  try {
    const value=JSON.parse(sessionStorage.getItem(STORAGE_KEY));
    if(!value?.token||!value.code||value.endpoint&&value.endpoint!==socketAddress(address).href)return null;
    if(value.expiresAt&&value.expiresAt<=Date.now()){sessionStorage.removeItem(STORAGE_KEY);return null;}
    return value;
  } catch { return null; }
}

export function savedStudent(code,address=globalThis.BALLFORGE_CONFIG?.wsUrl){
  if(!/^\d{6}$/.test(code))return null;
  const tab=getSavedSession(address);
  try{
    const seat=readSeat(seatKey(socketAddress(address).href,code));
    if(seat)return seat;
  }catch{ /* Private browsing may disable persistent storage. */ }
  return tab?.role==='student'&&tab.code===code?tab:null;
}

export function forgetStudent(seat){
  if(seat?.role!=='student')return;
  const endpoint=seat.endpoint??socketAddress(globalThis.BALLFORGE_CONFIG?.wsUrl).href;
  if(getSavedSession(endpoint)?.token===seat.token)remember(null);
  try{
    const key=seatKey(endpoint,seat.code);
    if(readSeat(key)?.token===seat.token)localStorage.removeItem(key);
  }catch{ /* Storage unavailable. */ }
}

function remember(value) {
  try {
    if (value) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(value));
    else sessionStorage.removeItem(STORAGE_KEY);
  } catch { /* A live connection also works with storage disabled. */ }
  if(value?.role!=='student')return;
  try{
    const {endpoint,role,code,playerId,token,connectionEpoch,pending,expiresAt}=value;
    const key=seatKey(endpoint,code),old=readSeat(key);
    if(old?.token===token&&old.connectionEpoch>connectionEpoch)return;
    localStorage.setItem(key,JSON.stringify({endpoint,role,code,playerId,token,connectionEpoch,pending,expiresAt}));
  }catch{ /* Keep tab-only recovery when storage is full. */ }
}

// Remove expired records even when the room number is never used again.
try{
  for(const key of Object.keys(localStorage))if(key.startsWith(studentPrefix))readSeat(key);
}catch{ /* Storage unavailable. */ }

function requestId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
}

export function socketAddress(address) {
  const url = new URL(address || "/ws", location.href);
  if (url.protocol === "https:") url.protocol = "wss:";
  if (url.protocol === "http:") url.protocol = "ws:";
  return url;
}

const connectionError = () => Object.assign(new Error('수업 서버 연결이 지연됩니다. 연결을 확인한 뒤 다시 시도해 주세요.'),{code:'CONNECTION_FAILED'});
const changedRun = () => new Error('새 판이 시작됐어요. 현재 상태를 확인하세요.');
function ackError(msg) {
  if(msg.code==='VERSION_MISMATCH')return versionMismatch();
  return Object.assign(new Error(msg.error || '요청을 처리할 수 없습니다.'), {code:msg.code});
}
function verifyRelease(reply) {
  // SHA identifies the deployed artifacts for operator checks. A documentation
  // commit can differ without changing any of the compatibility fields.
  const config=globalThis.BALLFORGE_CONFIG || {};
  if(Object.keys(SIGNATURE_HANDSHAKE).some(k=>reply?.[k]!==SIGNATURE_HANDSHAKE[k]) ||
     (config.version && config.version!==reply.buildVersion))throw versionMismatch();
}

// Only the teacher entry dialog opens a diagnostic socket. There are no
// credentials, seat allocation or polling in this exchange.
export function probeServer(address,signal) {
  return new Promise((resolve,reject)=>{
    const ws=new WebSocket(socketAddress(address)), commandId=requestId();
    const timer=setTimeout(fail,6000);
    function finish(error,release){
      clearTimeout(timer);
      signal?.removeEventListener('abort',fail);
      ws.onclose=ws.onerror=ws.onopen=ws.onmessage=null;
      ws.close();
      if(error)reject(error);else resolve(release);
    }
    function fail(){finish(connectionError());}
    signal?.addEventListener('abort',fail,{once:true});
    if(signal?.aborted)return fail();
    ws.onerror=ws.onclose=fail;
    ws.onopen=()=>ws.send(JSON.stringify({...SIGNATURE_HANDSHAKE,type:'probe',commandId}));
    ws.onmessage=event=>{
      try{
        const m=JSON.parse(event.data);
        if(m.type!=='ack'||m.commandId!==commandId)return;
        if(!m.ok)throw ackError(m);
        verifyRelease(m.data);
        finish(null,m.data);
      }catch(error){finish(error);}
    };
  });
}

const reads=new Set(['bankPreview','replay','momentReplay']);
const noSnapshot=new Set([...reads,'watch','close']);
const interrupted=()=>new Error('처리 기록이 없어요. 현재 상태를 확인하고 다시 시도하세요.');
export class GameConnection {
  constructor(url,handlers){
    this.url=socketAddress(url);
    this.handlers=handlers;
    this.requests=new Map();
    this.closed=false;
    this.ready=false;
    this.retries=0;
    this.checkLive=()=>{
      if(this.closed||globalThis.document?.hidden)return;
      if(this.retryTimer){
        clearTimeout(this.retryTimer);
        this.retryTimer=null;
        return this.dial({mode:'resume'});
      }
      if(!this.ready||this.ping)return;
      const commandId=requestId();
      this.ping={commandId,timer:setTimeout(()=>this.recover(),4000)};
      this.send({...SIGNATURE_HANDSHAKE,type:'probe',commandId});
    };
  }

  // A refresh keeps only opaque references to uncertain commands, never
  // answers, bank contents or a copy of a replay.
  save(){
    if(!this.identity||this.closed)return;
    const pending=[];
    for(const {payload:{commandId,type,runId}} of this.requests.values()){
      if(!reads.has(type))pending.push({commandId,type,runId});
    }
    remember({...this.identity,endpoint:this.url.href,expiresAt:this.expiresAt,pending});
  }

  send(packet){
    try{this.ws.send(JSON.stringify(packet));}catch{this.recover();}
  }
  request(type,fields={}){
    if(this.ready&&this.ws?.readyState!==WebSocket.OPEN)this.recover();
    if(!this.ready)
      return Promise.reject(new Error('서버에 다시 연결한 뒤 시도해 주세요.'));
    const commandId=requestId();
    const payload={...fields,type,commandId,version:PROTOCOL_VERSION,runId:this.runId,
      connectionEpoch:this.identity.connectionEpoch,phase:fields.phase??this.phase,
      phaseRevision:fields.phaseRevision??this.phaseRevision};
    if(new TextEncoder().encode(JSON.stringify(payload)).length>MAX_PAYLOAD)
      return Promise.reject(new Error('전송 크기가 128KiB를 넘습니다. 파일을 줄여 주세요. 기존 문제은행은 유지됩니다.'));
    return new Promise((resolve,reject)=>{
      const entry={payload,resolve,reject};
      this.requests.set(commandId,entry);
      this.save();
      this.transmit(entry);
    });
  }
  transmit(entry){
    // A missing ACK isn't a rejection. Re-establish ownership and consult
    // the server instead of unlocking a paid button on timeout.
    const forge=['enhance','ackForge'].includes(entry.payload.type);
    entry.timer=entry.payload.type==='momentReplay'?
      setTimeout(()=>this.finish(entry.payload.commandId,new Error('명장면을 불러오지 못했습니다.')),6000):
      setTimeout(()=>this.recover(),forge?5000:15000);
    this.send(entry.payload);
  }
  finish(id,error,data){
    const entry=this.requests.get(id);
    if(!entry)return;
    clearTimeout(entry.timer);
    this.requests.delete(id);
    this.save();
    if(error)entry.reject(error);else entry.resolve(data||{});
  }
  cancelMoment(){
    for(const [id,e] of this.requests)if(e.payload.type==='momentReplay')this.finish(id,new Error('명장면을 닫았습니다.'));
  }
  cancelReplay(){
    for(const [id,e] of this.requests)if(e.payload.type==='replay')this.finish(id,new Error('다시보기를 닫았어요.'));
  }

  open(args){
    if(this.closed||this.ws)return Promise.reject(connectionError());
    if(args.mode==='resume'){
      const saved=args.code?savedStudent(args.code,this.url):getSavedSession(this.url);
      this.expiresAt=saved?.expiresAt;
      if(!saved)return Promise.reject(new Error('복원할 참가 정보가 없습니다.'));
      const {pending=[],...identity}=saved;
      this.identity=identity;
      for(const payload of pending)this.requests.set(payload.commandId,{payload,resolve(){},reject:()=>this.handlers.notice?.(interrupted().message)});
    }
    return new Promise((resolve,reject)=>{
      this.initial={resolve,reject};
      this.dial(args);
    });
  }
  dial(args){
    if(this.closed||this.ws)return;
    const mode=args.mode;
    const fields=mode==='create'?{finalTournament:args.finalTournament===true,
      ...(args.partyMode==='duo'?{partyMode:'duo',formationSeconds:Number(args.formationSeconds)||60}:{partyMode:'solo'})}:mode==='join'?
      {code:String(args.code).trim(),name:String(args.name).trim()}:{code:this.identity.code,token:this.identity.token};
    const commandId=requestId();
    let ws;
    try{ws=new WebSocket(this.url);}catch{return this.recover();}
    this.ws=ws;
    this.handshake={mode,commandId,code:fields.code};
    this.timer=setTimeout(()=>this.recover(),10000);
    ws.onopen=()=>{
      if(ws===this.ws)this.send({...fields,type:mode,commandId,...SIGNATURE_HANDSHAKE});
    };
    ws.onmessage=event=>{
      if(ws!==this.ws)return;
      let msg;
      try{msg=JSON.parse(event.data);}catch{return;}
      this.receive(msg);
    };
    ws.onclose=event=>{
      if(ws!==this.ws)return;
      if(terminalMessages[event.code])this.stop(Object.assign(new Error(terminalMessages[event.code]),{code:event.code}),true);
      else this.recover();
    };
  }

  authenticate(m){
    const {mode,code}=this.handshake;
    if(!m.ok){
      const error=ackError(m);
      if(!this.initial&&!['VERSION_MISMATCH','SESSION_EXPIRED'].includes(error.code))return this.recover();
      return this.stop(error,m.code==='SESSION_EXPIRED');
    }
    const who=m.data;
    try{verifyRelease(who);}catch(error){return this.stop(error,false);}
    if(!who.playerId||!who.token||!/^\d{6}$/.test(who.code)||!Number.isInteger(who.connectionEpoch)||
      (code&&code!==who.code)||(mode==='create'&&who.role!=='teacher')||(mode==='join'&&who.role!=='student')||
      (mode==='resume'&&(who.playerId!==this.identity.playerId||who.role!==this.identity.role||who.token!==this.identity.token))){
      return this.stop(new Error('참가 정보를 확인할 수 없습니다.'),false);
    }
    this.handshake=null;
    this.identity=who;
    this.expiresAt??=Date.now()+lifetime;
    this.accepted=true;
    this.save();
    this.handlers.admitted?.(who);
    this.handlers.status('내 공과 점수를 확인 중');
  }

  receive(msg){
    if(this.handshake){
      if(msg.type==='ack'&&msg.commandId===this.handshake.commandId)this.authenticate(msg);
      return;
    }
    if(msg.type==='state'||msg.type==='battle')return this.snapshot(msg);
    if(msg.type==='replayChunk'){
      const entry=this.requests.get(msg.commandId);
      if(!entry||!this.ready)return;
      try{msg=readReplayChunk(entry,msg);}
      catch{return this.finish(msg.commandId,new Error('리플레이를 다시 열어 주세요.'));}
      if(!msg)return;
    }
    if(msg.type!=='ack')return;
    const id=msg.commandId;
    if(this.ping?.commandId===id){
      clearTimeout(this.ping.timer);this.ping=null;
      if(!msg.ok)return this.stop(ackError(msg),false);
      try{verifyRelease(msg.data);}catch(error){this.stop(error,false);}
      return;
    }
    if(this.queries?.has(id)){
      const target=this.queries.get(id);
      this.queries.delete(id);
      if(!msg.ok)return this.recover();
      this.finish(target,msg.data?.applied?null:interrupted(),msg.data?.result);
      if(!this.queries.size)this.unlock();
      return;
    }
    const entry=this.requests.get(id);
    if(!entry||!this.ready)return;
    if(!msg.ok)return this.finish(id,ackError(msg));
    if(entry.payload.type==='momentReplay'&&entry.payload.clipId!==msg.data?.matchId)
      return this.finish(id,new Error('명장면 정보가 다릅니다.'));
    if(entry.payload.type==='replay'&&entry.payload.matchId!==msg.data?.matchId)
      return this.finish(id,new Error('다시보기 경기 정보가 다릅니다.'));
    if(noSnapshot.has(entry.payload.type))return this.finish(id,null,msg.data);
    // Do not resolve the action before its authoritative state is installed.
    entry.approved=msg.data||{};
  }

  snapshot(msg){
    const full=msg.type==='state', stamp=full?msg.room:msg;
    if(!full&&(!this.hasState||stamp.runId!==this.runId||stamp.runGeneration!==this.runGeneration||
      stamp.phaseRevision!==this.phaseRevision))return;
    if(full&&(stamp?.code!==this.identity.code||msg.me?.id!==this.identity.playerId||msg.me.role!==this.identity.role))return;
    if(!stamp.runId||![stamp.runGeneration,stamp.stateSeq,stamp.phaseRevision].every(Number.isSafeInteger)||
       stamp.runGeneration<(this.runGeneration??0)||stamp.stateSeq<=(this.stateSeq??-1)||
       (stamp.runGeneration===this.runGeneration&&(stamp.runId!==this.runId||stamp.phaseRevision<this.phaseRevision)))return;
    this.stateSeq=stamp.stateSeq;
    if(!full)return this.handlers.message(msg);
    const nextRun=this.runId&&stamp.runId!==this.runId;
    this.runId=stamp.runId;this.runGeneration=stamp.runGeneration;
    this.phase=stamp.phase;this.phaseRevision=stamp.phaseRevision;
    this.handlers.message(msg);
    const ack=this.requests.get(msg.ackCommandId);
    if(ack?.approved)this.finish(msg.ackCommandId,null,ack.approved);
    if(nextRun||!this.hasState){
      this.hasState=true;
      this.reconcile(msg.me);
    }
  }

  reconcile(me){
    this.queries=new Map();
    this.queueCancelled=me.queueCancelled&&!me.currentMatch&&this.phase==='ACTIVE';
    for(const [id,e] of this.requests){
      const {type,runId}=e.payload;
      if(runId!==this.runId){this.finish(id,changedRun());continue;}
      if(type==='replay')continue;
      if(type==='bankPreview'){this.finish(id,new Error('문제 목록을 다시 열어 주세요.'));continue;}
      const commandId=requestId();
      this.queries.set(commandId,id);
      this.send({type:'commandStatus',commandId,targetType:type,targetId:id,runId,
        connectionEpoch:this.identity.connectionEpoch,version:PROTOCOL_VERSION});
      if(!this.ws)return;
    }
    if(!this.queries.size)this.unlock();
  }
  unlock(){
    clearTimeout(this.timer);
    this.retries=0;
    this.ready=true;
    if(this.initial){
      this.initial.resolve(this.identity);this.initial=null;
      for(const event of ['pageshow','online'])globalThis.addEventListener?.(event,this.checkLive);
      globalThis.document?.addEventListener('visibilitychange',this.checkLive);
    }
    this.handlers.status('');
    if(this.queueCancelled)this.handlers.notice?.('대기가 취소됐어요 · 다시 신청');
    for(const e of this.requests.values()){
      if(e.payload.type!=='replay')continue;
      // Only this read can restart, from chunk zero on the new connection.
      Object.assign(e.payload,{connectionEpoch:this.identity.connectionEpoch,phase:this.phase,phaseRevision:this.phaseRevision});
      this.transmit(e);
    }
  }

  detach(){
    this.cancelMoment();
    this.ready=this.hasState=false;
    clearTimeout(this.timer);
    clearTimeout(this.ping?.timer);this.ping=null;
    this.queries=null;
    const old=this.ws;this.ws=null;
    if(old){old.onopen=old.onclose=old.onmessage=null;old.close();}
    for(const e of this.requests.values()){clearTimeout(e.timer);delete e.parts;}
  }
  recover(){
    if(this.closed||this.retryTimer)return;
    this.detach();
    if(this.initial&&!this.accepted)return this.stop(connectionError(),false);
    if(this.initial&&this.retries>=2){
      return this.stop(Object.assign(new Error('방에 등록됐어요. 다시 연결해 주세요.'),{code:'RECOVERY_REQUIRED'}),false);
    }
    this.handlers.status('다시 연결 중');
    const delay=Math.min(8000,500*2**this.retries++*(.9+Math.random()*.2));
    this.retryTimer=setTimeout(()=>{
      this.retryTimer=null;
      this.dial({mode:'resume'});
    },delay);
  }
  stop(error,clear){
    const opening=this.initial;
    this.end(clear,error);
    if(!opening)this.handlers.terminal(error.message);
  }
  end(clearIdentity,error=new Error('연결이 종료되었습니다.')){
    this.closed=true;
    clearTimeout(this.retryTimer);
    this.detach();
    for(const event of ['pageshow','online'])globalThis.removeEventListener?.(event,this.checkLive);
    globalThis.document?.removeEventListener('visibilitychange',this.checkLive);
    for(const id of this.requests.keys())this.finish(id,error);
    this.initial?.reject(error);this.initial=null;
    if(clearIdentity&&this.identity){
      if(this.identity.token===getSavedSession(this.url)?.token)remember(null);
      // A replacement tab owns the same token. Its seat must survive this close.
      if(error.code!==4001)forgetStudent({...this.identity,endpoint:this.url.href});
    }
  }
}
