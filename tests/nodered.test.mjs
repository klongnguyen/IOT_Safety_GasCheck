import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const flows = JSON.parse(fs.readFileSync(new URL('../nodered/flows.json', import.meta.url)));
const context = new Map();
const flow = { get: k => context.get(k), set: (k,v) => context.set(k,v) };
const node = {warn(){},status(){}};
function run(id, payload, vars={},extra={}) { const f=flows.find(n=>n.id===id); assert.ok(f); return new Function('msg','flow','node','env','setTimeout',f.func)({payload,...extra},flow,node,{get:k=>vars[k]},()=>{}); }
test('all Node-RED functions compile',()=>{for(const f of flows.filter(n=>n.type==='function'))new Function('msg','flow','node','env',f.func);});
test('Telegram emergency payload uses Vietnamese and missing configuration is visible',()=>{
 context.clear();
 run('node_fn_automation_escalation',{device_id:'n19-gascheck-01',state:'NORMAL',gas_filtered:680});
 const danger=run('node_fn_danger_event_alert',{device_id:'n19-gascheck-01',event:'STATE_CHANGED',to_state:'DANGER',gas_filtered:3000,valve:'CLOSED',fan:true});
 assert.equal(danger.payload.severity,'CRITICAL');
 const formatted=run('node_fn_telegram_format',danger.payload);
 const out=run('node_fn_telegram_dispatch',null,{TELEGRAM_BOT_TOKEN:'TEST_TOKEN',TELEGRAM_CHAT_ID:'TEST_CHAT'},formatted);
 assert.equal(out[0].method,'POST');assert.match(out[0].payload.text,/yêu cầu đóng van gas/);assert.equal(out[0].payload.chat_id,'TEST_CHAT');
 context.clear();assert.match(run('node_fn_telegram_dispatch',null,{},formatted)[1].payload,/Chưa cấu hình/);
});
test('poor-air event and sustained-danger escalation remain active',()=>{
 context.clear();run('node_fn_automation_escalation',{device_id:'n19-gascheck-01',state:'NORMAL',gas_filtered:680});const air=run('node_fn_danger_event_alert',{device_id:'n19-gascheck-01',event:'STATE_CHANGED',to_state:'WARNING',air_quality:'POOR',air_raw:2600});
 assert.equal(air.payload.alert,'AIR_POOR');
 const id='node_fn_automation_escalation';
 context.clear();
 assert.equal(run(id,{device_id:'n19-gascheck-01',state:'DANGER',gas_filtered:3000}).payload.alert,'GAS_DANGER');
 assert.equal(run(id,{device_id:'n19-gascheck-01',state:'DANGER',gas_filtered:3000}),null);
});


test('MQ135 warning can trigger while gas state already WARNING',()=>{
 context.clear();assert.equal(run('node_fn_automation_escalation',{device_id:'n19-gascheck-01',gas_filtered:1800,state:'WARNING',air_raw:680,air_quality:'NORMAL'}).payload.alert,'GAS_WARNING');
 assert.equal(run('node_fn_automation_escalation',{device_id:'n19-gascheck-01',gas_filtered:1800,state:'WARNING',air_raw:2600,air_quality:'POOR'}).payload.alert,'AIR_POOR');
 assert.equal(run('node_fn_automation_escalation',{device_id:'n19-gascheck-01',gas_filtered:1800,state:'WARNING',air_raw:2600,air_quality:'POOR'}),null);
});
