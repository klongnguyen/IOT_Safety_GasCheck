import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const flows=JSON.parse(fs.readFileSync(new URL('../nodered/flows.json',import.meta.url)));
function harness(){const values=new Map([['currentGas',843],['currentRawGas',843],['currentAir',680],['currentAirQuality','NORMAL'],['currentState','RECOVERY'],['lastTelemetryTime',Date.now()]]), timers=[], sent=[]; const flow={get:k=>values.get(k),set:(k,v)=>values.set(k,v)};const node={warn(){},status(){},send:m=>sent.push(m)};return {values,timers,sent,run(id,payload,extra={}){const f=flows.find(n=>n.id===id);assert.ok(f,`missing ${id}`);return new Function('msg','flow','node','setTimeout',f.func)({payload,...extra},flow,node,(fn)=>timers.push(fn));}};}
test('both dashboard buttons dispatch through command feedback',()=>{assert.deepEqual(flows.find(n=>n.id==='ui_btn_test_alarm').wires,[['node_fn_safety_interlock_check']]);});
test('reset dispatch shows pending and forwards correct command; duplicate click blocked',()=>{const h=harness();const r=h.run('node_fn_safety_interlock_check','TRIGGER_RESET');assert.equal(JSON.parse(r[0].payload).cmd,'REQUEST_RESET');assert.match(r[1].payload,/Đang gửi/);assert.equal(h.run('node_fn_safety_interlock_check','TRIGGER_RESET')[0],null);});
test('unsafe, stale and poor-air reset show rejection and do not publish',()=>{for(const [key,value] of [['currentGas',1500],['lastTelemetryTime',Date.now()-50000],['currentAirQuality','POOR'],['currentRawGas',0]]){const h=harness();h.values.set(key,value);const r=h.run('node_fn_safety_interlock_check','TRIGGER_RESET');assert.equal(r[0],null);assert.ok(r[1].payload);}});
test('only matching non-retained device command replies acknowledge',()=>{const h=harness();h.run('node_fn_safety_interlock_check','TRIGGER_RESET');const e={device_id:'n19-gascheck-01',command:'REQUEST_RESET',result:'ACCEPTED'};assert.equal(h.run('node_fn_command_feedback',{...e,device_id:'other'}),null);assert.equal(h.run('node_fn_command_feedback',e,{retain:true}),null);const r=h.run('node_fn_command_feedback',e);assert.match(r.payload,/đã xác nhận/);assert.equal(h.values.get('nrCommandPending'),null);h.timers[0]();assert.equal(h.sent.length,0);});
test('test alarm accepted, reset rejected and timeout all show feedback',()=>{let h=harness();h.run('node_fn_safety_interlock_check','{"cmd":"TEST_ALARM"}');assert.match(h.run('node_fn_command_feedback',{device_id:'n19-gascheck-01',command:'TEST_ALARM',result:'EXECUTING'}).payload,/2 giây/);h=harness();h.run('node_fn_safety_interlock_check','TRIGGER_RESET');assert.match(h.run('node_fn_command_feedback',{device_id:'n19-gascheck-01',command:'REQUEST_RESET',result:'REJECTED'}).payload,/từ chối/);h=harness();h.run('node_fn_safety_interlock_check','TRIGGER_RESET');h.timers[0]();assert.match(h.sent[0][1].payload,/Hết thời gian/);});

test('dashboard liveness distinguishes cached values from fresh samples',()=>{const h=harness();assert.match(h.run('node_fn_dashboard_liveness',{}).payload,/MỚI/);h.values.set('lastTelemetryTime',Date.now()-60000);assert.match(h.run('node_fn_dashboard_liveness',{}).payload,/QUÁ HẠN/);h.values.delete('lastTelemetryTime');assert.match(h.run('node_fn_dashboard_liveness',{}).payload,/CHƯA NHẬN/);});


test('late correlated dashboard reply updates timeout and cannot match a new pending command',()=>{
 const h=harness();h.run('node_fn_safety_interlock_check','TRIGGER_RESET');
 const old=h.values.get('nrCommandPending');h.timers[0]();
 const reply={device_id:old.device,command:old.command,result:'ACCEPTED',request_id:old.requestId,requested_at:old.sentAt};
 assert.equal(h.run('node_fn_command_feedback',{...reply,request_id:'wrong'}),null);
 assert.match(h.run('node_fn_command_feedback',reply).payload,/muộn/);
 h.run('node_fn_safety_interlock_check','TRIGGER_RESET');
 assert.equal(h.run('node_fn_command_feedback',reply),null);
 assert.ok(h.values.get('nrCommandPending'));
});
