import http from 'node:http';
import {channel} from 'node:diagnostics_channel';
import { randomInt } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import QRCode from 'qrcode';
import { replayChunks, SIGNATURE_HANDSHAKE, versionMismatch, checkEnvelope, checkCompatibility, ensure, MAX_PAYLOAD, PROTOCOL_VERSION } from '../../packages/protocol/index.js';
import { CONTENT_VERSION } from '../../packages/content/balls.js';
import { RULESET_VERSION } from '../../packages/sim/index.js';
import { Room } from './room.js';
import { RANKING_RULES } from './ranking.js';
import {clearReel} from './showreel324.js';
import {validateReplayRecord} from '../../packages/replay/frame-codec.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp',
  '.jpg': 'image/jpeg', '.txt': 'text/plain', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.mp3': 'audio/mpeg' };
const clock = () => Date.now();
const MAX_BUFFER = 256 * 1024;
const STALE_BUFFER = 1024 * 1024;
// Private growth commands acknowledge the actor immediately. The
// teacher's progress counters are refreshed on the regular one-second summary.
const PRIVATE_PROGRESS = new Set(['answer','nextQuestion','enhance','ackForge','chooseClass',
  'chooseAugment','chooseAwakening','chooseBulk','hidden']);
// A recorded match is bounded separately from live packets. The extra 128 KiB
// covers JSON separators, frozen builds, summary/highlights and the ACK envelope.
export const REPLAY_OUTPUT_LIMITS = Object.freeze({maxBytes:RANKING_RULES.maxRecordBytes+128*1024,timeoutMs:15000});
const outputStates = new WeakMap();
const contentPaths = new Set([
  '/packages/content/signature-four323.js','/packages/sim/four323.js','/packages/sim/shared323.js',
  '/packages/sim/stormcloud323.js','/packages/sim/blackfang323.js','/packages/sim/tagbomb323.js','/packages/sim/baseball323.js',
  '/packages/content/signature-elements.js',
  '/packages/content/signature-five321.js','/packages/sim/five321.js','/packages/sim/iai321.js',
  '/packages/sim/siege321.js','/packages/sim/angler321.js','/packages/sim/bido321.js','/packages/sim/judge321.js',
  '/packages/content/signature-five315.js','/packages/sim/five315.js','/packages/sim/meteor315.js',
  '/packages/sim/slot315.js','/packages/sim/golden315.js',
  '/packages/content/signature-four314.js','/packages/sim/four314.js','/packages/sim/paint314.js',
  '/packages/content/signature-four313.js',
  '/packages/sim/four313.js','/packages/sim/shadow313.js','/packages/sim/geometry313.js',
  '/packages/sim/rebound313.js','/packages/sim/scope313.js','/packages/sim/pantry313.js',
  '/packages/content/signature-new311.js',
  '/packages/content/signature-expansion.js','/packages/content/signature-roster392.js',
  '/packages/sim/signature-new311.js',
  '/packages/sim/bomb311.js',
  '/packages/sim/current311.js',
  '/packages/sim/dice311.js',
  '/packages/sim/mason-walls311.js',
  '/packages/sim/pendulum-constraint311.js',
  '/packages/sim/sporearmor311.js',
  '/packages/sim/signature-expansion.js','/packages/sim/signature-grab39.js',
  '/packages/sim/signature-normal39.js','/packages/sim/signature-hidden39.js',
  '/packages/sim/signature-growth391.js','/packages/sim/signature-fang392.js','/packages/sim/signature-steel392.js',
  '/packages/sim/phi3132.js','/packages/sim/identity3132.js',
  '/packages/sim/unstoppable-v393.js','/packages/sim/contact-budget393.js','/packages/sim/tuning-v393.js','/packages/sim/middle-rewards394.js',
  '/packages/content/last-pick.js','/packages/sim/last-pick.js',
  '/packages/content/specialization318.js','/packages/content/signature-v3.js','/packages/content/signature-stats.js','/packages/content/signature-build.js','/packages/content/signature-economy.js','/packages/content/signature-data.js',
  '/packages/sim/signature-v3.js','/packages/sim/signature-hidden.js','/packages/sim/signature-augments.js','/packages/sim/signature-domains.js','/packages/sim/signature-finishers.js','/packages/sim/signature-primitives.js',
  '/packages/content/league.js', '/packages/content/classes.js', '/packages/content/economy.js', '/packages/content/balls.js', '/packages/content/forge.js', '/packages/content/inventory.js',
  '/packages/content/traits.js','/packages/content/new-profiles.js','/packages/content/packs.js','/packages/content/practice-loop.js','/packages/content/default-quiz.js','/packages/protocol/index.js',
  '/packages/content/evolution.js','/packages/content/awakening.js','/packages/content/domains.js','/packages/content/domain-geometry.js','/packages/sim/domains.js','/packages/sim/domain-demo.js','/packages/sim/domain-legacy-motion.js','/packages/sim/domain-projectiles.js','/packages/sim/domain-profile-actions.js',
  '/packages/content/heroes.js','/packages/content/interactions.js','/packages/content/domain-descriptions.js','/packages/sim/heroes.js','/packages/sim/hero-contracts.js','/packages/sim/domain-hero-parts.js','/packages/sim/domain-hero-kinetics.js','/packages/sim/domain-restoration.js','/packages/sim/domain-control.js','/packages/sim/domain-hero-finishers.js','/packages/sim/domain-finishers.js',
  '/packages/sim/index.js', '/packages/sim/arena.js','/packages/sim/duo.js','/packages/sim/area-hit.js', '/packages/sim/random.js','/packages/sim/mechanics.js','/packages/sim/knockout.js','/packages/sim/tactics.js','/packages/sim/replay.js','/packages/sim/attack-names.js','/packages/sim/demo.js',
  '/packages/sim/evolution.js','/packages/sim/awakening.js','/packages/sim/moments324.js','/packages/content/moments324.js','/packages/sim/highlights.js','/packages/replay/frame-codec.js']);
function localJoinOrigin(req, listener) {
  if (!req.headers.origin || !listener || typeof listener === 'string') return;
  const origin = new URL(req.headers.origin);
  if (!['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname) || origin.protocol !== 'http:') return;
  if (!['::', '0.0.0.0'].includes(listener.address) || origin.host !== req.headers.host) return;
  const adapters = Object.entries(networkInterfaces()).sort(([a],[b]) =>
    Number(/virtual|hyper-v|vethernet|vmware|docker|wsl|vpn/i.test(a)) - Number(/virtual|hyper-v|vethernet|vmware|docker|wsl|vpn/i.test(b)));
  for (const [,addresses] of adapters) for (const a of addresses || []) {
    if (a.internal || a.family !== 'IPv4' || !/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address)) continue;
    origin.hostname = a.address;
    return origin.origin;
  }
}

// Keep the short physical-contact tail available to new viewers and dropped
// frames. Advance an individual socket's cursor only after an accepted write.
function liveArena(packet) {
  const arenas=packet.battle?.arenas??packet.room?.battle?.arenas;
  return arenas?.length===1 ? arenas[0] : null;
}
// Before the next wave, idle students have only a bracket, a clock in
// whole seconds and the teacher's two public HP values. Do not queue 12
// copies of an unchanged scoreboard behind the next live match.
const idleCups=new WeakMap();
const traffic=channel('ballforge.delivery');
export function sendCupSnapshot(ws,packet,prepared){
  const b=packet.battle;
  const cp=b.cupPresentation,arena=b.arenas[0];
  // One immutable film frame can span multiple sends (especially the 3s
  // countdown and 4.5s KO). Do not queue redundant compression ahead of
  // controls. A new playback, changed bracket or countdown digit must pass.
  if(arena&&!cp){idleCups.delete(ws);return output(ws,packet,true);}
  // A running film has another sample in 80ms. Do not queue a second
  // compression job in front of watch/advance. Start, KO, control states
  // and playback changes still pass in order, as do the usual buffer limits.
  const pending=outputStates.get(ws);
  if(arena?.tick>0&&!arena.done&&!b.done&&pending?.cup===cp?.playbackId&&
      pending?.ordinaryBytes>0&&ws.bufferedAmount<=MAX_BUFFER){
    if(traffic.hasSubscribers)traffic.publish({kind:'skip'});
    return false;
  }
  const cached=prepared?.get(packet);
  const key=cached?.key??JSON.stringify([packet.runId,b.battleId,b.round,b.done,Math.ceil(b.waitTicks/60),
    b.matches,b.broadcast,cp?.playbackId,cp?.stageId,cp?.canAdvance,cp?.bracketRevision,
    Math.ceil((cp?.remainingMs??0)/1000),Math.ceil((b.countdownRemainingMs??0)/1000),
    arena?.id,arena?.tick,arena?.done]);
  if(idleCups.get(ws)===key)return false;
  // 'prepared' lives for one room tick, keyed by the exact public packet.
  // Contact cursors are private, so those packets always go through output.
  const start=traffic.hasSubscribers?performance.now():0;
  const wire=cached?.wire??(arena?.contacts?.length?packet:JSON.stringify(packet));
  if(!cached){
    prepared?.set(packet,{key,wire});
    if(start)traffic.publish({kind:'prepare',ms:performance.now()-start});
  }
  if(!output(ws,wire,true))return false;
  outputStates.get(ws).cup=cp?.playbackId;
  idleCups.set(ws,key);
  return true;
}
function liveWire(packet) {
  // Preserve the match id until the per-socket pressure check, even when
  // this sample has no contacts. Live league views are viewer-specific.
  const arena=liveArena(packet);
  return arena&&(arena.contacts?.length||packet.battle.mode==='ranking') ? packet : JSON.stringify(packet);
}
function contactDelta(packet, arena, previous) {
  if(previous?.id!==arena.id || previous.tick<arena.contacts[0].tick)return packet;
  const next={...arena},fresh=arena.contacts.filter(c=>c.tick>previous.tick);
  if(fresh.length)next.contacts=fresh;
  else delete next.contacts;
  const battle={...(packet.battle??packet.room.battle),arenas:[next]};
  return packet.battle ? {...packet,battle} : {...packet,room:{...packet.room,battle}};
}

export function output(ws, packet, frame = false, replay = false, chunked = false, validTransfer = null) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return false;
  let state=outputStates.get(ws);
  if(!state){
    state={ordinaryBytes:0,replay:null};outputStates.set(ws,state);
    ws.once('close',()=>{clearTimeout(state.replay?.timer);state.replay=null;state.ordinaryBytes=0;outputStates.delete(ws);});
  }
  // ws counts the uncompressed replay while zlib is pending. Exclude only that
  // one packet; separately counted ordinary writes cannot borrow its allowance.
  const backlog=Math.max(state.ordinaryBytes,ws.bufferedAmount-(state.replay?.bytes??0));
  if(backlog>STALE_BUFFER){ws.close(1013,'slow connection');return false;}
  if(frame&&ws.bufferedAmount>MAX_BUFFER)return false;
  ensure(!replay||!state.replay,'리플레이를 전송 중입니다. 완료 후 다시 열어 주세요.');
  const arena=typeof packet==='object'&&!replay ? liveArena(packet) : null;
  const battle=arena&&(packet.battle??packet.room.battle);
  const playbackId=battle?.cupPresentation?.playbackId;
  // Do not queue more compressed intermediate samples behind a previous
  // write for the same match. Never suppress a state, control, terminal
  // packet, countdown or the first frame after a change of focus.
  if(frame&&battle?.mode==='ranking'&&arena.tick>0&&!arena.done&&!battle.done&&
      !battle.finalArena&&state.league===arena.id&&state.ordinaryBytes>0){
    if(traffic.hasSubscribers)traffic.publish({kind:'skip'});
    return false;
  }
  if(arena?.contacts?.length&&state.contactCursor?.playbackId===playbackId)
    packet=contactDelta(packet,arena,state.contactCursor);
  const start=traffic.hasSubscribers?performance.now():0;
  const text=typeof packet==='string'?packet:JSON.stringify(packet),bytes=Buffer.byteLength(text);
  const control=!replay&&(packet?.type==='ack'||!!packet?.ackCommandId)&&bytes<=8192;
  const sent=start?performance.now():0;
  if(replay){
    const record=packet?.data;
    ensure(packet?.type==='ack'&&packet.ok===true&&record&&typeof record.matchId==='string'&&
      Array.isArray(record.frames)&&record.frames.length<=Math.ceil(RANKING_RULES.recordMaxTicks/RANKING_RULES.frameEveryTicks)+2&&
      Array.isArray(record.events)&&record.events.length<=RANKING_RULES.recordMaxEvents&&bytes<=REPLAY_OUTPUT_LIMITS.maxBytes,
    '리플레이 응답이 전송 상한을 초과했습니다.');
    if(record.frameEncoding!==undefined)validateReplayRecord(record);
  } else if(state.ordinaryBytes+bytes>STALE_BUFFER){ws.close(1013,'slow connection');return false;}
  const pending=replay?{bytes,timer:null}:null;
  if(pending){
    state.replay=pending;
    pending.timer=setTimeout(()=>{if(state.replay===pending)ws.close(1013,'replay send timeout');},REPLAY_OUTPUT_LIMITS.timeoutMs).unref();
  } else state.ordinaryBytes+=bytes;
  let settled=false;
  const finish=error=>{
    if(settled)return;settled=true;
    if(pending){clearTimeout(pending.timer);if(state.replay===pending)state.replay=null;}
    else state.ordinaryBytes=Math.max(0,state.ordinaryBytes-bytes);
    if(sent)traffic.publish({kind:replay?'replay':control?'control':frame?'frame':'state',
      ms:performance.now()-sent,serializeMs:sent-start,bytes,backlog,plain:control});
    if(error&&ws.readyState===WebSocket.OPEN)ws.close(1011,'send failed');
  };
  if(replay&&chunked&&bytes>MAX_PAYLOAD){
    const parts=replayChunks(text,packet.commandId);
    const next=error=>{
      if(error||ws.readyState!==WebSocket.OPEN||validTransfer&&!validTransfer())return finish(error);
      const part=parts.next();
      if(part.done)return finish();
      try{ws.send(part.value,next);}catch(sendError){finish(sendError);}
    };
    next();
    return true;
  }
  // Keep FIFO (including ACK before its authoritative snapshot). Small
  // controls do not compete for deflate workers with the other 30 peers.
  try{
    if(control&&ws instanceof WebSocket)ws.send(text,{compress:false},finish);
    else ws.send(text,finish);
  }catch(error){finish(error);return false;}
  if(battle?.mode==='ranking')state.league=arena.id;
  if(arena?.contacts?.length)state.contactCursor={id:arena.id,tick:arena.tick,playbackId};
  return true;
}

// State packets, unlike the high-frequency live stream, are not dropped when
// the transport is moderately backed up. Deliver a result once per viewer.
function sendState(room,p,now,ackCommandId) {
  const snapshot=room.state(p,now);
  if(ackCommandId)snapshot.ackCommandId=ackCommandId;
  if(!output(p.socket,snapshot))return false;
  room.ranking?.pendingEndings.delete(p.id);
  room.ranking?.invites?.dirty.delete(p.id);
  return !!snapshot.room.battle?.arenas?.length;
}

// Rolling windows are allocated at connection time; the IP table is expired by the heartbeat.
function take(table, key, now, max, duration) {
  let item = table.get(key);
  if (!item || now >= item.end) {
    item = { count: 0, end: now + duration };
    table.set(key, item);
  }
  return ++item.count <= max;
}
export function createGameServer(options = {}) {
  const prod = options.production ?? process.env.NODE_ENV === 'production';
  const configured = options.origins ?? process.env.ALLOWED_ORIGINS ?? '';
  const allowed = new Set((Array.isArray(configured) ? configured : configured.split(',')).map(s => s.trim()).filter(Boolean));
  ensure(!prod || allowed.size > 0, '운영용 ALLOWED_ORIGINS를 설정하세요.');
  for (const origin of allowed) ensure(new URL(origin).origin === origin && (!prod || origin.startsWith('https://')), 'ALLOWED_ORIGINS에 정확한 웹 주소를 입력하세요.');
  const source = options.buildSha ?? process.env.BALLFORGE_BUILD_SHA ?? process.env.GITHUB_SHA;
  const release = { ...SIGNATURE_HANDSHAKE, buildSha: /^[a-f0-9]{40}$/i.test(source) ? source : null };
  const rooms = new Map(), dirty = new Set(), createLimits = new Map(), connectLimits = new Map(), qrLimits = new Map();
  function originOK(req) {
    const origin = req.headers.origin;
    if (!origin) return !prod;
    if (allowed.has(origin)) return true;
    if (prod || allowed.size) return false;
    try { const u = new URL(origin); return ['http:', 'https:'].includes(u.protocol) && u.host === req.headers.host; }
    catch { return false; }
  }
  const server = http.createServer(async (req, res) => {
    const fail = (status = 404) => { res.writeHead(status, { 'Cache-Control': 'no-store' }); res.end(); };
    try {
      if (!['GET', 'HEAD'].includes(req.method)) return fail(405);
      const u = new URL(req.url, 'http://localhost');
      const pathname = decodeURIComponent(u.pathname);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Referrer-Policy', 'no-referrer');
      if (pathname === '/health' || pathname === '/healthz') {
        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        return res.end(JSON.stringify({ ok: true, protocol: PROTOCOL_VERSION, ...release }));
      }
      if (pathname === '/api/qr') {
        if (!take(qrLimits, req.socket.remoteAddress, clock(), 120, 60_000)) return fail(429);
        const value = u.searchParams.get('url') || u.searchParams.get('text');
        if (!value || value.length > 2048 || !/^https?:\/\//i.test(value)) return fail(400);
        const png = await QRCode.toBuffer(value, { width: 256, margin: 3, errorCorrectionLevel: 'M' });
        res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'private, max-age=60' });
        return res.end(req.method === 'HEAD' ? undefined : png);
      }
      let filename;
      if (contentPaths.has(pathname)) filename = path.join(root, pathname);
      else {
        const relative = pathname.replace(/^\/+/, '') || 'index.html';
        if (relative.split(/[\\/]/).some(part => part.startsWith('.') || part.includes(':')) || relative.includes('\0')) return fail();
        filename = path.resolve(root, 'public', relative);
        if (!filename.startsWith(path.join(root, 'public') + path.sep)) return fail();
      }
      const info = await stat(filename);
      if (!info.isFile()) return fail();
      const ext = path.extname(filename).toLowerCase();
      res.writeHead(200, { 'Content-Type': (mime[ext] ?? 'application/octet-stream') +
        (['.html', '.js', '.css', '.txt', '.json', '.mjs'].includes(ext) ? '; charset=utf-8' : ''),
        'Content-Length': info.size, 'Cache-Control': 'no-cache' });
      if (req.method === 'HEAD') return res.end();
      createReadStream(filename).on('error', () => res.destroy()).pipe(res);
    } catch { if (!res.headersSent) fail(); else res.destroy(); }
  });
  // Repeated fighter fields compress well on classroom Wi-Fi. No persistent zlib
  // history per pupil; cap concurrent compression and only compress large packets.
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_PAYLOAD, perMessageDeflate: {
    serverNoContextTakeover: true, clientNoContextTakeover: true,
    serverMaxWindowBits: 12, concurrencyLimit: 4, threshold: 1024,
    zlibDeflateOptions: { level: 1, memLevel: 5 },
  } });
  server.on('upgrade', (req, socket, head) => {
    if (req.url?.split('?')[0] !== '/ws' || !originOK(req) || wss.clients.size >= 1600 ||
      !take(connectLimits, req.socket.remoteAddress, clock(), 240, 60_000)) {
      return socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
    }
    wss.handleUpgrade(req, socket, head, ws => wss.emit('connection', ws, req));
  });
  function expired(room,now){
    return now-room.createdAt>12*3600_000||room.emptySince!==null&&now-room.emptySince>15*60_000;
  }
  function drop(room, reason) {
    clearReel(room);
    rooms.delete(room.code);
    dirty.delete(room);
    room.ranking?.invites.end();
    room.closed = true;
    for (const user of room.members()) {
      user.socket?.close(4002, reason);
      user.socket = null;
      user.seen.clear();
    }
    room.competition = null;
    room.cup = null;
    room.teamFinal = null;
    room.ranking = null;
  }
  wss.on('connection', (ws, req) => {
    let room, user;
    const limits = new Map();
    ws.alive = true;
    ws.on('error', () => ws.terminate());
    ws.on('pong', () => { ws.alive = true; });
    const idle = setTimeout(() => { if (!user) ws.close(1008, 'authentication timeout'); }, 90_000).unref();
    function attach(r, p) {
      const old = p.socket;
      // Replacement can beat the old close callback. Never requeue a disconnected
      // pupil, and never cancel a duel that has already been allocated.
      r.ranking?.invites.disconnect(p);
      r.duo.disconnect(p);
      if (p.queue) r.ranking.cancel(p, true);
      room = r; user = p; p.epoch++; p.socket = ws; room.emptySince = null;
      clearTimeout(idle);
      if (old && old !== ws) old.close(4001, 'session replaced');
      return { code: r.code, role: p.role, playerId: p.id, token: p.token, connectionEpoch: p.epoch,
        ...(r.rulesetId===SIGNATURE_HANDSHAKE.rulesetId?SIGNATURE_HANDSHAKE:
          {version:PROTOCOL_VERSION,contentVersion:CONTENT_VERSION,combatVersion:RULESET_VERSION}),
        joinOrigin: p.role === 'teacher' && !prod ? localJoinOrigin(req, server.address()) : undefined };
    }
    ws.on('message', (raw, binary) => {
      let msg;
      const now = clock();
      try {
        if (!take(limits, 'messages', now, 160, 10_000)) return ws.close(1008, 'rate limit');
        ensure(!binary, 'JSON 문자 메시지만 사용할 수 있습니다.');
        msg = JSON.parse(raw.toString());
        checkEnvelope(msg);
        if (msg.type === 'probe') {
          if (checkCompatibility(msg, {}) !== SIGNATURE_HANDSHAKE.rulesetId) throw versionMismatch();
          return output(ws, { type:'ack', commandId:msg.commandId, ok:true, data:release });
        }
        if (msg.type === 'commandStatus') {
          ensure(user && user.socket === ws && msg.connectionEpoch === user.epoch, '현재 연결에서 확인하세요.');
          return output(ws, { type:'ack', commandId:msg.commandId, ok:true, data:room.commandStatus(user,msg) });
        }
        let data;
        const invitation=['challenge','challengeRespond','challengeCancel'].includes(msg.type);
        const previousPhase=room?.phaseRevision;
        const progressOnly=user?.role==='student'&&room.rulesetId===SIGNATURE_HANDSHAKE.rulesetId&&
          PRIVATE_PROGRESS.has(msg.type)&&(room.phase==='ACTIVE'||
            (room.settings.partyMode==='solo'&&room.ranking&&['QUIZ','FORGE'].includes(room.phase)));
        const previousNews=progressOnly?room.announcements.at(-1):null;
        const previousRanking=progressOnly?room.ranking?.version:null;
        if (!user) {
          const rulesetId=checkCompatibility(msg,{contentVersion:CONTENT_VERSION,combatVersion:RULESET_VERSION});
          if (msg.type === 'create') {
            ensure(take(createLimits, req.socket.remoteAddress, now, 20, 5 * 60_000), '잠시 후 다시 시도');
            ensure(rooms.size < 100, '사용 가능한 방이 없습니다');
            let code;
            do { code = String(randomInt(1_000_000)).padStart(6, '0'); } while (rooms.has(code));
            const created = new Room(code, now, rulesetId);
            created.duoEnabled=options.duoEnabled??process.env.BALLFORGE_DUO!=='0';
            // Accept settings only. A caller cannot select a room code or assign a role.
            created.teacherAction({type:'settings',overdrive:msg.overdrive,lastPick:msg.lastPick,partyMode:msg.partyMode,formationSeconds:msg.formationSeconds,finalTournament:msg.finalTournament,finalMode:msg.finalMode},now);
            rooms.set(code, created);
            data = attach(created, created.teacher);
          } else {
            ensure(msg.type === 'join' || msg.type === 'resume', '먼저 방에 참가하세요.');
            const r = rooms.get(msg.code);
            // A reconnect can arrive between the expiry deadline and the next runner frame.
            if(r&&expired(r,now))drop(r,'room expired');
            if (!r || r.closed) throw Object.assign(new Error('방을 찾을 수 없습니다. 코드가 다르거나 서버 재시작·만료로 종료되었습니다.'),{code:'SESSION_EXPIRED'});
            if (r.rulesetId!==rulesetId)throw versionMismatch();
            if (msg.type === 'join') data = attach(r, r.add(msg.name));
            else {
              const p = typeof msg.token === 'string' && r.members().find(p => p.token === msg.token);
              if (!p) throw Object.assign(new Error('재접속 정보가 만료되었습니다. 방 코드를 다시 입력하세요.'),{code:'SESSION_EXPIRED'});
              data = attach(r, p);
            }
          }
        } else {
          ensure(user.socket === ws, '다른 창에서 연결이 복원되었습니다.');
          if(msg.type==='replay'||msg.type==='momentReplay'){
            // Reject before replay() inflates another retained archive.
            ensure(!outputStates.get(ws)?.replay,'리플레이를 전송 중입니다. 완료 후 다시 열어 주세요.');
            ensure(take(limits,'replay',now,8,10000),'리플레이 요청이 많습니다. 잠시 후 다시 열어 주세요.');
          }
          const advanced = room.tick(now);
          if (advanced) dirty.add(room);
          ensure(!(advanced && !user.seen.has(msg.commandId) && ['advance', 'pause'].includes(msg.type)), '단계가 변경되었습니다. 현재 단계를 확인하세요.');
          if (!user.seen.has(msg.commandId)) ensure(msg.phase === room.phase, '단계가 변경되었습니다. 현재 단계를 확인하세요.');
          data = room.dispatch(user, msg, now);
        }
        output(ws, { type: 'ack', commandId: msg.commandId, ok: true, data },false,msg.type==='replay'||msg.type==='momentReplay',room.rulesetId===SIGNATURE_HANDSHAKE.rulesetId,
          msg.type==='momentReplay'?()=>room.runId===msg.runId&&!room.closed&&user.socket===ws:null);
        if (room.closed) return drop(room, 'room closed');
        if (msg.type === 'bankPreview' || msg.type === 'replay' || msg.type==='momentReplay') return;
        if(msg.type==='watch'&&room.cup){
          sendState(room,user,now,msg.commandId);
          dirty.add(room);return;
        }
        if (msg.type === 'watch') {
          output(ws, room.battlePacket(user), true);
          return;
        }
        sendState(room,user,now,msg.commandId);
        if (['BATTLE','ACTIVE','DRAINING'].includes(room.phase) && msg.type === 'resume') output(ws, room.battlePacket(user), true);
        // Always acknowledge and send the actor's authoritative state above.
        // Avoid queuing another 30 full snapshots for every private answer.
        // Phase transitions, new headlines, matching and final frames retain
        // their immediate delivery paths.
        // Direct consent has a dedicated private dirty set including the
        // teacher. Everyone else sees availability at the usual summary.
        if(!invitation&&(!progressOnly||previousPhase!==room.phaseRevision||previousNews!==room.announcements.at(-1)||
          previousRanking!==room.ranking?.version&&!room.ranking.invites.dirty.size))dirty.add(room);
      } catch (err) {
        output(ws, { type: 'ack', commandId: typeof msg?.commandId === 'string' ? msg.commandId.slice(0, 96) : null, ok: false,
          error: err instanceof SyntaxError ? '올바른 JSON 요청이 아닙니다.' : err.message, ...(err.code==='SESSION_EXPIRED'?{code:err.code}:{}), ...(err.code==='VERSION_MISMATCH'?{code:err.code,recovery:'refresh'}:{}) });
      }
    });
    ws.on('close', () => {
      clearTimeout(idle);
      if (user?.socket !== ws) return;
      user.socket = null;
      room.ranking?.invites.disconnect(user);
      room.duo.disconnect(user);
      if(room.ranking&&user.queue)room.ranking.cancel(user,true);
      if (!room.closed) {
        dirty.add(room);
        if (!room.members().some(p => p.socket)) room.emptySince = clock();
      }
    });
  });
  let nextSnapshot = 0, nextSummary = 0;
  const runner = setInterval(() => {
    const now = clock(), frameDue = now >= nextSnapshot;
    // Only consume a summary deadline on an iteration that will send packets.
    // Otherwise a 1-second deadline falling between 80ms frames is silently lost.
    const summaryDue = frameDue && now >= nextSummary;
    if (frameDue) nextSnapshot = now + 80;
    if (summaryDue) nextSummary = now + 1000;
    for (const room of rooms.values()) {
      if (expired(room,now)) {
        drop(room, 'room expired');
        continue;
      }
      if (room.tick(now)) dirty.add(room);
      if (!frameDue) continue;
      const cupChange=room.cup&&room.sentCupStage!==room.cup.stageId;
      if(cupChange)room.sentCupStage=room.cup.stageId;
      const changed=dirty.delete(room)||cupChange;
      const stateDue = changed||(summaryDue&&room.duo.phase==='forming')||(summaryDue && ['QUIZ','FORGE','LAST_PICK','LOCKED','BATTLE','ACTIVE','DRAINING'].includes(room.phase));
      const cache = new Map(),prepared=room.cup?new Map():null;
      for (const p of room.members()) {
        if (!p.socket) continue;
        const personal=room.ranking?.pendingEndings.has(p.id)||room.ranking?.invites.dirty.has(p.id);
        // Only a periodic refresh of an unchanged cup can wait behind earlier
        // writes. Stage, user, result, ACK and terminal deliveries never wait.
        if(room.cup&&room.phase==='BATTLE'&&!changed&&!personal&&stateDue&&
          outputStates.get(p.socket)?.ordinaryBytes>MAX_BUFFER)continue;
        if (stateDue || personal) {
          const hasLiveArena=sendState(room,p,now);
          // A full state already contains this viewer's live duel at this
          // tick. Avoid submitting a duplicate job to the compression pool.
          if(hasLiveArena&&room.ranking?.signature)continue;
        }
        if (['BATTLE','ACTIVE','DRAINING'].includes(room.phase) && (!room.paused || stateDue)) {
          const privateRumble = room.isPrivateRumble(p);
          if (privateRumble && !stateDue) continue;
          // A personal summary must never share another student's cached packet.
          const tournament=!!room.cup||!room.teamFinal&&room.ranking?.tournament&&p.role==='student';
          // Tournament students with the same arena see identical public
          // brackets. Never share a teacher, ranked or personal summary.
          // Drop only replaceable deltas under backpressure. Full states
          // (including settlement) always use sendState above.
          if(tournament&&p.socket.bufferedAmount>64*1024){
            if(p.socket.bufferedAmount>STALE_BUFFER&&!outputStates.get(p.socket)?.replay)p.socket.close(1013,'slow connection');
            continue;
          }
          const focus=room.teamFinal?'team':tournament?'cup:'+p.role+':'+(room.cup?.playbackId(p)??room.focus(p)):
            privateRumble||room.ranking?p.role+':'+p.id+':'+room.focus(p):room.focus(p);
          if (!cache.has(focus)) {
            const packet=room.battlePacket(p);
            cache.set(focus,tournament?packet:liveWire(packet));
          }
          if(tournament)sendCupSnapshot(p.socket,cache.get(focus),prepared);
          else output(p.socket,cache.get(focus),true);
        }
      }
    }
  }, 1000 / 60).unref();
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) { ws.terminate(); continue; }
      ws.alive = false;
      ws.ping();
    }
    const now = clock();
    for (const map of [createLimits, connectLimits, qrLimits]) for (const [k, item] of map) if (now >= item.end) map.delete(k);
  }, 30_000).unref();
  async function close() {
    clearInterval(runner); clearInterval(heartbeat);
    for (const ws of wss.clients) ws.terminate();
    for(const r of rooms.values())clearReel(r);
    rooms.clear(); dirty.clear(); wss.close();
    if (server.listening) await new Promise(resolve => server.close(resolve));
  }
  return { server, wss, rooms, close };
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const app = createGameServer();
  const args = process.argv.slice(2);
  const option = flag => { const i = args.indexOf(flag); return i >= 0 ? args[i + 1] : undefined; };
  const port = Number(option('--port') ?? process.env.PORT ?? 3000), host = option('--host') ?? process.env.HOST ?? '0.0.0.0';
  ensure(Number.isInteger(port) && port >= 1 && port <= 65535, '서버 포트는 1~65535 사이 정수여야 합니다.');
  app.server.listen(port, host, () => console.log('DS Ball Forge · http://' + host + ':' + app.server.address().port));
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => app.close());
}
