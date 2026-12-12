import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const flows = JSON.parse(fs.readFileSync(new URL('../nodered/flows.json', import.meta.url)));
const context = new Map();
const flow = { get: k => context.get(k), set: (k,v) => context.set(k,v) };
const node = {warn(){},status(){}};
function run(id, payload, vars={}) { const f=flows.find(n=>n.id===id); assert.ok(f); return new Function('msg','flow','node','env',f.func)({payload},flow,node,{get:k=>vars[k]}); }
test('all Node-RED functions compile',()=>{for(const f of flows.filter(n=>n.type==='function'))new Function('msg','flow','node','env',f.func);});
test('Telegram emergency payload, content, dedup and absent configuration',()=>{
 context.clear();
 const danger=run('node_fn_danger_event_alert',{event:'STATE_CHANGED',to_state:'DANGER',gas_filtered:3000});
 assert.equal(danger.payload.severity,'CRITICAL');
 const out=run('node_fn_alert_dispatcher',danger.payload,{TELEGRAM_BOT_TOKEN:'TEST_TOKEN',TELEGRAM_CHAT_ID:'TEST_CHAT'});
 assert.equal(out[1].method,'POST');assert.match(out[1].payload.text,/van gas da dong/);assert.equal(out[1].payload.chat_id,'TEST_CHAT');
 assert.deepEqual(run('node_fn_alert_dispatcher',danger.payload),[null,null]);
 context.clear();assert.equal(run('node_fn_alert_dispatcher',danger.payload)[1],null);
});
test('poor-air event and sustained-danger escalation remain active',()=>{
 context.clear();const air=run('node_fn_danger_event_alert',{event:'STATE_CHANGED',to_state:'WARNING',air_quality:'POOR',air_raw:2600});
 assert.equal(air.payload.alert,'AIR_POOR');
 const id='node_fn_automation_escalation';
 assert.equal(run(id,{state:'DANGER',gas_filtered:3000}),null);
 assert.equal(run(id,{state:'DANGER',gas_filtered:3000}),null);
 assert.match(run(id,{state:'DANGER',gas_filtered:3000}).payload.message,/sau khi dong van/);
});


test('MQ135 warning can trigger while gas state already WARNING',()=>{
 context.clear();assert.equal(run('node_fn_air_alert',{state:'WARNING',air_raw:680,air_quality:'NORMAL'}),null);
 assert.equal(run('node_fn_air_alert',{state:'WARNING',air_raw:2600,air_quality:'POOR'}).payload.alert,'AIR_POOR');
 assert.equal(run('node_fn_air_alert',{state:'WARNING',air_raw:2600,air_quality:'POOR'}),null);
});
