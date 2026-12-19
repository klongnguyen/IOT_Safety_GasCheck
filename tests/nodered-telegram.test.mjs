import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const flows=()=>JSON.parse(fs.readFileSync(new URL('../nodered/flows.json',import.meta.url),'utf8'));
function harness() {
 const values=new Map(),sent=[],timers=[];let now=1_000_000;
 const clock=class extends Date {constructor(...args){super(...(args.length?args:[now]));} static now(){return now;}};
 const flow={get:k=>values.get(k),set:(k,v)=>values.set(k,v)};
 const h={values,sent,timers,setNow:t=>now=t,now:()=>now,run(id,msg={},config={TELEGRAM_BOT_TOKEN:'MOCK_TOKEN',TELEGRAM_CHAT_ID:'MOCK_CHAT'}) {
  const f=flows().find(n=>n.id===id);assert.ok(f,`Missing ${id}`);
  return new Function('msg','flow','node','env','setTimeout','Date',f.func)(msg,flow,{status(){},warn(){},send:m=>sent.push(m)},{get:k=>config[k]},(fn,ms)=>{timers.push({fn,at:now+ms});},clock);
 },format(a){return h.run('node_fn_telegram_format',{payload:a});},enqueue(a,config){return h.run('node_fn_telegram_dispatch',h.format(a),config);},complete(req,body,statusCode=200){return h.run('node_fn_telegram_dispatch',h.run('node_fn_telegram_response',{...req,payload:body,statusCode}));}};return h;
}
const sample=(state='DANGER',extra={})=>({device_id:'n19-gascheck-01',state,gas_raw:3100,gas_filtered:2800,air_raw:680,air_quality:'NORMAL',valve:'CLOSED',fan:true,...extra});
const one=r=>Array.isArray(r)?r[0][0]:r;
const danger={alert:'GAS_DANGER',device_id:'n19-gascheck-01',incident_id:'incident-1',state:'DANGER',gas_raw:3100,gas_filtered:2800,valve:'CLOSED',fan:true};
test('normal Telegram messages are friendly and never expose technical jargon or raw readings',()=>{
 const h=harness();
 for(const code of ['GAS_WARNING','GAS_NORMAL','AIR_NORMAL','GAS_DANGER','SUSTAINED_DANGER_ESCALATION','GAS_RECOVERY','AIR_POOR','SENSOR_FAULT','DEVICE_OFFLINE','DEVICE_ONLINE','ALARM_RESET','TEST']){
  const text=h.format({...danger,alert:code})._tgAlert.text;
  assert.match(text,/Bếp gia đình/);assert.match(text,/Thời gian:/);
  assert.doesNotMatch(text,/ESP32|telemetry|MQTT|MQ2|MQ135|ADC|firmware|heuristic|n19-gascheck|GAS_DANGER|3100|2800|ppm|AQI/i);
  assert.ok(!text.includes('undefined'));
 }
 const text=h.format(danger)._tgAlert.text;
 assert.match(text,/dấu hiệu rò rỉ gas/);assert.match(text,/yêu cầu đóng van gas/);
 const unknown=h.format({alert:'GAS_DANGER'})._tgAlert.text;
 assert.doesNotMatch(unknown,/đã yêu cầu đóng van|Quạt thông gió đang bật/);
});
test('technical details only appear with explicit debug enabled, preserving data for diagnostics',()=>{
 const h=harness();const out=h.run('node_fn_telegram_format',{payload:danger},{TELEGRAM_DEBUG:'true',TELEGRAM_LOCATION:'Bếp nhà An'});
 assert.match(out._tgAlert.text,/Chi tiết chẩn đoán/);assert.match(out._tgAlert.text,/3100 ADC/);assert.match(out._tgAlert.text,/n19-gascheck-01/);assert.match(out._tgAlert.text,/Bếp nhà An/);
 const normal=h.run('node_fn_telegram_format',{payload:danger},{TELEGRAM_DEBUG:'false'});
 assert.doesNotMatch(normal._tgAlert.text,/Chi tiết chẩn đoán|3100 ADC/);
});
test('event/telemetry deduplicate same incident; startup DANGER and a new incident are detected',()=>{
 const h=harness();const first=one(h.run('node_fn_automation_escalation',{payload:sample()}));assert.equal(first.payload.alert,'GAS_DANGER');
 assert.equal(h.run('node_fn_danger_event_alert',{payload:{...sample(),event:'STATE_CHANGED',to_state:'DANGER'}}),null);
 assert.equal(one(h.run('node_fn_automation_escalation',{payload:sample('RECOVERY',{gas_raw:900,gas_filtered:1100})})).payload.alert,'GAS_RECOVERY');
 const again=one(h.run('node_fn_automation_escalation',{payload:sample()}));assert.equal(again.payload.alert,'GAS_DANGER');assert.notEqual(first.payload.incident_id,again.payload.incident_id);
 assert.equal(h.run('node_fn_automation_escalation',{payload:sample(),retain:true}),null);
 assert.equal(h.run('node_fn_automation_escalation',{payload:sample('DANGER',{device_id:'other'})}),null);
});
test('sustained danger uses elapsed time at 0.5/1/2 second telemetry intervals',()=>{
 for(const interval of [500,1000,2000]){
  const h=harness();h.run('node_fn_automation_escalation',{payload:sample()});
  for(let t=interval;t<20000;t+=interval){h.setNow(1_000_000+t);assert.equal(h.run('node_fn_automation_escalation',{payload:sample()}),null);}
  h.setNow(1_020_000);assert.equal(one(h.run('node_fn_automation_escalation',{payload:sample()})).payload.rule,'SUSTAINED_DANGER_ESCALATION');
  h.setNow(1_050_000);assert.equal(h.run('node_fn_automation_escalation',{payload:sample()}),null);
  h.setNow(1_079_999);assert.equal(h.run('node_fn_automation_escalation',{payload:sample()}),null);
  h.setNow(1_080_000);assert.ok(h.run('node_fn_automation_escalation',{payload:sample()}));
 }
});
test('missing configuration reports status without marking delivery success or leaking token',()=>{
 const h=harness();const out=h.enqueue(danger,{});assert.equal(out[0],null);assert.match(out[1].payload,/Chưa cấu hình/);assert.deepEqual(h.values.get('tgSuccess'),{});
});
test('in-flight dedup and success only after ok:true with message_id',()=>{
 const h=harness();const req=h.enqueue(danger)[0];assert.equal(req.method,'POST');assert.equal(req.requestTimeout,10000);
 assert.equal(h.enqueue(danger)[0],null);assert.equal(h.values.get('tgSuccess')[req._tgId],undefined);
 const out=h.complete(req,{ok:true,result:{message_id:123}});assert.match(out[1].payload,/Đã gửi/);
 assert.equal(h.enqueue(danger)[0],null);assert.ok(!JSON.stringify(out).includes('MOCK_TOKEN'));
});
test('200 ok:false, 401 and 403 are failures with sanitized status, no automatic auth retry',()=>{
 for(const [status,body] of [[200,{ok:false,error_code:401,description:'token MOCK_TOKEN'}],[401,{ok:false,error_code:401}],[403,{ok:false,error_code:403}]]){
  const h=harness();const req=h.enqueue(danger)[0];const out=h.complete(req,body,status);
  assert.match(out[1].payload,/thất bại/);assert.ok(!JSON.stringify(out).includes('MOCK_TOKEN'));
  assert.equal(h.values.get('tgQueue').length,0);assert.equal(h.values.get('tgSuccess')[req._tgId],undefined);
 }
});
test('429 respects retry_after, limits retries and ignores stale HTTP replies',()=>{
 const h=harness();let req=h.enqueue(danger)[0];h.complete(req,{ok:false,error_code:429,parameters:{retry_after:3}},429);
 h.setNow(1_002_999);assert.equal(h.run('node_fn_telegram_dispatch',{_tgTick:true})[0],null);
 h.setNow(1_003_000);let next=h.run('node_fn_telegram_dispatch',{_tgTick:true})[0];assert.ok(next);assert.notEqual(next._tgId,req._tgId);
 assert.equal(h.complete(req,{ok:true,result:{message_id:1}}),null);
 req=next;h.complete(req,{ok:false},503);h.setNow(1_007_000);req=h.run('node_fn_telegram_dispatch',{_tgTick:true})[0];assert.ok(req);
 const final=h.complete(req,{ok:false},503);assert.match(final[1].payload,/thất bại/);assert.equal(h.values.get('tgQueue').length,0);
});
test('recovery discards queued retry of old danger, but sends recovery separately',()=>{
 const h=harness();const first=one(h.run('node_fn_automation_escalation',{payload:sample()})).payload;
 const req=h.enqueue(first)[0];h.complete(req,{ok:false},503);
 const recovery=one(h.run('node_fn_automation_escalation',{payload:sample('RECOVERY',{gas_filtered:1200})})).payload;
 h.setNow(1_005_000);const out=h.enqueue(recovery);assert.ok(out[0]);assert.match(out[0].payload.text,/Khí gas đã giảm/);assert.ok(!out[0].payload.text.includes('Có dấu hiệu rò rỉ gas'));
});
test('transport timeout enters bounded retry and queue never grows without bound',()=>{
 const h=harness();const req=h.enqueue({...danger,alert:'TEST'})[0];
 for(let i=0;i<30;i++)h.enqueue({...danger,alert:'TEST',incident_id:'test-'+i});
 assert.ok(h.values.get('tgQueue').length<=10);
 h.setNow(1_012_001);const out=h.run('node_fn_telegram_dispatch',{_tgTick:true});assert.ok(out);
 const result=h.run('node_fn_telegram_response',{...req,error:{message:'https://api.telegram.org/botMOCK_TOKEN/sendMessage'}});
 assert.ok(!JSON.stringify(result).includes('MOCK_TOKEN'));
});


test('old buffered event cannot rewind newer recovery telemetry; reset ACK stays a command result',()=>{
 const h=harness();h.run('node_fn_automation_escalation',{payload:sample('RECOVERY',{uptime_sec:10,alarm_phase_ms:900,gas_filtered:1200})});
 const event={...sample(),event:'STATE_CHANGED',to_state:'DANGER',timestamp_ms:10300};
 assert.equal(h.run('node_fn_danger_event_alert',{payload:event}),null);
 h.setNow(h.now()+5000);assert.equal(h.run('node_fn_danger_event_alert',{payload:{...event,timestamp_ms:16000}}),null);
 const accepted=h.run('node_fn_danger_event_alert',{payload:{device_id:'n19-gascheck-01',command:'REQUEST_RESET',result:'ACCEPTED',request_id:'reset-1',requested_at:h.now()}});
 assert.equal(accepted.payload.alert,'ALARM_RESET');assert.equal(h.values.get('tgObserved').state,'RECOVERY');
 assert.match(h.format(accepted.payload)._tgAlert.text,/không tự mở lại van/);
});


test('rate limit pauses new messages too, offline retry is dropped once device is online',()=>{
 const h=harness();const req=h.enqueue(danger)[0];h.complete(req,{ok:false,error_code:429,parameters:{retry_after:5}},429);
 assert.equal(h.enqueue({...danger,alert:'TEST',incident_id:'manual'})[0],null);
 h.setNow(h.now()+5000);assert.ok(h.run('node_fn_telegram_dispatch',{_tgTick:true})[0]);
 const h2=harness();h2.values.set('deviceOffline',true);h2.values.set('tgConnectionEpisode','connection-1');
 const offline={alert:'DEVICE_OFFLINE',device_id:'n19-gascheck-01',incident_id:'connection-1'};
 const offlineReq=h2.enqueue(offline)[0];h2.complete(offlineReq,{ok:false},503);
 h2.values.set('deviceOffline',false);h2.setNow(h2.now()+5000);
 const online=h2.enqueue({...offline,alert:'DEVICE_ONLINE'});
 assert.ok(online[0]);assert.match(online[0].payload.text,/Đã kết nối lại/);
});


test('danger after a stale telemetry gap starts a new observation instead of counting the outage',()=>{
 const h=harness();const first=one(h.run('node_fn_automation_escalation',{payload:sample()})).payload;
 h.setNow(h.now()+50000);
 const resumed=one(h.run('node_fn_automation_escalation',{payload:sample()})).payload;
 assert.equal(resumed.alert,'GAS_DANGER');assert.notEqual(resumed.incident_id,first.incident_id);
 h.setNow(h.now()+19999);assert.equal(h.run('node_fn_automation_escalation',{payload:sample()}),null);
 h.setNow(h.now()+1);assert.equal(one(h.run('node_fn_automation_escalation',{payload:sample()})).payload.rule,'SUSTAINED_DANGER_ESCALATION');
});


test('sensor FAULT fallback reports actual zero ADC without turning it into missing data',()=>{
 const h=harness();const fault=one(h.run('node_fn_automation_escalation',{payload:sample('FAULT',{gas_raw:0,gas_filtered:0})}));
 assert.equal(fault.payload.alert,'SENSOR_FAULT');
 const text=h.run('node_fn_telegram_format',{payload:fault.payload},{TELEGRAM_DEBUG:'true'})._tgAlert.text;assert.match(text,/cần được kiểm tra/);assert.match(text,/thô 0 ADC/);
});
test('gas warning clears without reset and duplicate events stay silent',()=>{
 const h=harness();
 const read=(state,gas_filtered)=>h.run('node_fn_automation_escalation',{payload:sample(state,{gas_filtered})});
 assert.equal(read('NORMAL',843),null);
 assert.equal(read('WARNING',1500).payload.alert,'GAS_WARNING');
 assert.equal(read('WARNING',1300),null);
 assert.equal(read('NORMAL',1299).payload.alert,'GAS_NORMAL');
 assert.equal(read('NORMAL',843),null);
 read('WARNING',1600);
 assert.equal(read('DANGER',2800).payload.alert,'GAS_DANGER');
});
test('air and gas warnings recover independently even while the state stays WARNING',()=>{
 const h=harness();
 const read=(gas_filtered,air_raw,state='WARNING')=>h.run('node_fn_automation_escalation',{payload:sample(state,{gas_filtered,air_raw,air_quality:undefined})});
 assert.equal(read(843,2200).payload.alert,'AIR_POOR');
 assert.equal(read(843,1800),null);
 assert.equal(read(1600,1900).payload.alert,'GAS_WARNING');
 assert.equal(read(1600,1799).payload.alert,'AIR_NORMAL');
 assert.equal(read(843,680,'NORMAL').payload.alert,'GAS_NORMAL');
});
test('leaving danger cancels the previous 20 second countdown',()=>{
 const h=harness();
 const read=state=>h.run('node_fn_automation_escalation',{payload:sample(state)});
 read('DANGER');
 h.setNow(1019000);read('RECOVERY');
 h.setNow(1020000);read('DANGER');
 h.setNow(1039999);assert.equal(read('DANGER'),null);
 h.setNow(1040000);assert.match(h.format(read('DANGER').payload)._tgAlert.text,/cấp 2/);
});
