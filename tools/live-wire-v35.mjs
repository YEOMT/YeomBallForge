// Real loopback transport. Only this regression fixture sets a level and advances preparation.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {registerHooks} from 'node:module';
import {setTimeout as wait} from 'node:timers/promises';
import WebSocket from 'ws';
const root=new URL(process.argv.includes('--base')?'../artifacts/v350/base/':'../',import.meta.url);
registerHooks({resolve(name,context,next){
  return next(name.startsWith('./packages/')&&context.parentURL?.includes('/public/')?'../'+name.slice(2):name,context);
}});
const load=file=>import(new URL(file,root));
const {createGameServer}=await load('apps/server/index.js');
const {TestPeer}=await load('tools/ws-client.js');
const {SIGNATURE_HANDSHAKE:meta}=await load('packages/protocol/index.js');
const {signatureRef,signaturePreset}=await load('packages/content/signature-build.js');
const {forgeQuote}=await load('packages/content/forge.js');
const {GameConnection}=await load('public/session-network.js');
globalThis.location={href:'http://127.0.0.1/'};
const deadline=process.argv.includes('--deadline');
for(const cut of deadline?['before-ack']:['before-send','before-ack','after-ack','after-state']){
  const password=randomUUID(),app=createGameServer({production:false,password,origins:[]});
  app.server.listen(0,'127.0.0.1');await once(app.server,'listening');
  const url='ws://127.0.0.1:'+app.server.address().port+'/ws',teacher=await TestPeer.connect(url);
  const observer=await TestPeer.connect(url);
  const trace=[];
  let conn,paid,down=false,latest,attempt=0,draws=0;
  function lose(ws){ws.lost=true;down=true;trace.push('cut');ws.terminate();}
  globalThis.WebSocket=class extends WebSocket{
    send(data,...rest){
      const m=JSON.parse(data);
      trace.push('>'+m.type);
      if(m.type==='enhance'){
        paid=m.commandId;attempt++;
        if(!down&&cut==='before-send')return lose(this);
      }
      return super.send(data,...rest);
    }
    emit(type,...args){
      if(type!=='message')return super.emit(type,...args);
      if(this.lost)return true;
      const m=JSON.parse(args[0]),ack=m.type==='ack'&&m.commandId===paid;
      if(!down&&ack&&cut==='before-ack'){lose(this);return true;}
      if(m.type==='ack')trace.push('<ack');
      const sent=super.emit(type,...args);
      if(!down&&((ack&&cut==='after-ack')||(m.me?.pendingForge&&cut==='after-state')))lose(this);
      return sent;
    }
  };
  try{
    const {code}=await teacher.send('create',{...meta,password});
    await teacher.until(p=>p.state);
    await observer.send('join',{code,name:'참가',...meta});
    conn=new GameConnection(url,{message:m=>{if(m.type==='state'){latest=m;trace.push('<'+m.room.phase);}},status(){},notice(){},terminal(){throw Error('terminal');}});
    const identity=await conn.open({mode:'join',name:'연결',code});
    await teacher.send('start');await teacher.until(p=>p.state.room.phase==='QUIZ');
    await teacher.send('advance',{confirm:true});await teacher.until(()=>latest?.room.phase==='FORGE');
    const room=app.rooms.get(code),p=room.students.get(identity.playerId);
    const b=Object.assign(p.inventory.slots[0],signaturePreset('bolt',13));
    room.signatureDraw=()=>{draws++;return .1;};
    const quote=forgeQuote(b,true),before=p.inventory.tickets;
    if(deadline)await wait(Math.max(0,room.deadline-Date.now()-300));
    const remaining=room.deadline-Date.now();
    const result=conn.request('enhance',{...signatureRef(b),protect:true,quote}).then(data=>data,()=>null);
    await teacher.until(()=>down);
    if(!deadline)await teacher.send('advance',{confirm:true});
    await teacher.until(()=>conn.ready&&latest.room.phase==='ACTIVE',7000);
    const receipt=await result,restored=latest.me.inventory.slots[0];
    const charged=before-p.inventory.tickets;
    assert.equal(latest.me.id,identity.playerId);
    assert.equal(restored.instanceId,b.instanceId);
    assert.equal(latest.me.inventory.tickets,p.inventory.tickets);
    assert.equal(charged,cut==='before-send'?0:quote.totalCost);
    if(charged){
      assert.equal(restored.lastForge.resultId,p.inventory.slots[0].lastForge.resultId);
      assert.equal(restored.lastForge.acknowledged,false);
      assert.equal(receipt?.resultId,p.inventory.slots[0].lastForge.resultId);
    }
    if(!process.argv.includes('--base'))assert.equal(attempt,1);
    const recovery=trace.slice();
    if(charged){
      await wait(600);
      const resultId=receipt.resultId;
      await conn.request('ackForge',{...signatureRef(restored),resultId});
      await teacher.until(()=>latest.me.inventory.slots[0].lastForge.acknowledged);
      const current=latest.me.inventory.slots[0];
      assert.equal(current.pendingChoice,'augment');
      await conn.request('chooseAugment',{...signatureRef(current),resultId,pick:'c'});
      await teacher.until(()=>!latest.me.inventory.slots[0].pendingChoice);
      assert.equal(latest.me.inventory.tickets,before-charged);
    }
    assert.equal(observer.state.me.inventory.tickets,10);
    console.log(JSON.stringify({version:meta.buildVersion,cut,deadline,remaining,trace:recovery,attempt,charged,draws,receipt:!!receipt,choice:!!charged}));
  }finally{conn?.end(true);teacher.disconnect();observer.disconnect();await app.close();}
  await wait(10);
}
