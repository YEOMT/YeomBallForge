import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import WebSocket from 'ws';
import {PROTOCOL_VERSION,readReplayChunk} from '../packages/protocol/index.js';
import {CONTENT_VERSION} from '../packages/content/balls.js';
import {RULESET_VERSION} from '../packages/sim/index.js';

export class TestPeer {
  static async connect(url, options) {
    const peer = new TestPeer();
    peer.ws = new WebSocket(url, options);
    peer.ws.on('message', raw => peer.receive(raw));
    peer.ws.on('close', code => {
      // A dropped connection cannot deliver an ACK. Distinguish this from
      // a live peer timing out, even when the disconnect precedes send().
      peer.closeCode = code;
      for (const entry of peer.pending.values()) {
        clearTimeout(entry.timer);
        entry.reject(new Error('socket closed (' + code + ') during ' + entry.payload.type));
      }
      peer.pending.clear();
    });
    await once(peer.ws, 'open');
    return peer;
  }
  constructor() {
    this.pending = new Map();
    this.bytes = 0; this.frames = 0; this.maxArenas = 0;
  }
  receive(raw) {
    this.bytes += raw.length;
    let msg = JSON.parse(raw);
    if(msg.type==='replayChunk'){
      const entry=this.pending.get(msg.commandId);
      if(!entry)return;
      msg=readReplayChunk(entry,msg);
      if(!msg)return;
    }
    if (msg.type === 'state') this.state = msg;
    if (msg.type === 'battle') {
      this.frames++;
      this.lastFrame = msg.battle;
      this.maxArenas = Math.max(this.maxArenas, msg.battle.arenas.length);
    }
    if (msg.type === 'ack') {
      const entry = this.pending.get(msg.commandId);
      if (entry) {
        clearTimeout(entry.timer);
        this.pending.delete(msg.commandId);
        if (msg.ok) entry.resolve(msg.data);
        else entry.reject(new Error(msg.error));
      }
    }
  }
  send(type, fields = {}, commandId = randomUUID(), timeoutMs = 3500) {
    if (this.ws.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error('socket closed (' + (this.closeCode ?? 'closing') + ') before ' + type));
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(commandId); reject(new Error('ack timeout: ' + type)); }, timeoutMs);
      this.pending.set(commandId, { resolve, reject, timer, payload:{type,commandId} });
      this.ws.send(JSON.stringify({ version:PROTOCOL_VERSION,contentVersion:CONTENT_VERSION,combatVersion:RULESET_VERSION,runId:this.state?.room.runId,phase:this.state?.room.phase,...fields,type,commandId }));
    });
  }
  async until(check, limit = 3000) {
    const end = performance.now() + limit;
    while (!check(this)) {
      if (performance.now() >= end) throw Error('state timeout');
      await new Promise(resolve => setTimeout(resolve, 8));
    }
  }
  disconnect() { this.ws.terminate(); }
}
