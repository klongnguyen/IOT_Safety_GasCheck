import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const flows=JSON.parse(fs.readFileSync(new URL('../nodered/flows.json',import.meta.url),'utf8'));
const by=new Map(flows.map(n=>[n.id,n]));
function follow(id,seen=new Set()){
 const n=by.get(id);assert.ok(n,`Missing node ${id}`);
 if(!['link in','link out'].includes(n.type))return [id];
 assert.ok(!seen.has(id),'Link-only cycle');const next=new Set([...seen,id]);
 return (n.type==='link out'?n.links:n.wires.flat()).flatMap(t=>follow(t,next));
}
function routes(id,port=0){return [...new Set(by.get(id).wires[port].flatMap(t=>follow(t)))].sort();}
test('linked layout preserves command, alarm, response and retry routes',()=>{
 const expected={
  node_json_event:[['node_fn_event_logger','node_fn_danger_event_alert','node_fn_command_feedback']],
  node_fn_automation_escalation:[['node_debug_escalation','node_fn_telegram_format']],
  node_fn_danger_event_alert:[['node_fn_telegram_format']],
  node_fn_safety_interlock_check:[['node_mqtt_cmd_out','node_debug_downlink'],['ui_text_command_result','ui_toast_command']],
  node_fn_watchdog:[['node_debug_watchdog','node_fn_dashboard_liveness'],['node_fn_telegram_format']],
  node_fn_telegram_format:[['node_fn_alert_dispatcher']],
  node_fn_alert_dispatcher:[['ui_toast_alert'],['node_fn_telegram_dispatch']],
  node_fn_telegram_dispatch:[['node_http_telegram'],['ui_text_telegram_status','node_debug_telegram'],['node_fn_telegram_dispatch']],
  node_http_telegram:[['node_fn_telegram_response']],node_fn_telegram_response:[['node_fn_telegram_dispatch']],
  node_inject_telegram_health:[['node_fn_telegram_dispatch']],node_inject_telegram_test:[['node_fn_telegram_format']]
 };
 for(const [id,ports] of Object.entries(expected))ports.forEach((targets,i)=>assert.deepEqual(routes(id,i),[...targets].sort(),`${id} output ${i}`));
});
test('six distinct groups contain each visible node exactly once; Cloud configuration remains intact',()=>{
 const groups=flows.filter(n=>n.type==='group');assert.equal(groups.length,6);
 for(const n of flows.filter(n=>n.x!==undefined&&n.type!=='group')){
  assert.ok(n.g,`Ungrouped ${n.id}`);assert.equal(groups.filter(g=>g.nodes.includes(n.id)).length,1);
  assert.ok(n.name);assert.doesNotMatch(n.name,/Sub:|Pub:|Middleware|Watchdog|Heartbeat|Event History|Command feedback|Telemetry freshness|UI State|sendMessage|secret/);
 }
 assert.equal(by.get('mqtt_broker_hivemq').broker,'wittytawny-b506545c.a01.euc1.aws.hivemq.cloud');
 assert.equal(String(by.get('mqtt_broker_hivemq').port),'8883');assert.equal(by.get('mqtt_broker_hivemq').usetls,true);
});
test('Vietnamese display labels preserve raw safety-state values and escape diagnostic history',()=>{
 const context=new Map();const flow={get:k=>context.get(k),set:(k,v)=>context.set(k,v)};
 const node={status(){},warn(){}};
 const data={device_id:'n19-gascheck-01',state:'RECOVERY',gas_filtered:900,gas_raw:843,air_raw:680,air_quality:'NORMAL',valve:'CLOSED',fan:true,buzzer:false};
 const result=new Function('msg','flow','node',by.get('node_fn_telemetry_processor').func)({payload:data},flow,node);
 assert.equal(context.get('currentState'),'RECOVERY');assert.match(result[2].payload,/Chờ xác nhận an toàn/);
 assert.match(result[3].payload,/Đang đóng/);assert.match(result[3].payload,/Bình thường/);
 context.set('eventLogs',[{time:'<img src=x>',event:'EVENT',detail:'{}'}]);
 const history=new Function('msg','flow',by.get('node_fn_event_logger').func)({payload:{event:'STATE_CHANGED',from_state:'DANGER',to_state:'RECOVERY',message:'<img src=x onerror=alert(1)>'}},flow);
 assert.match(history[1].payload,/Thay đổi trạng thái/);assert.match(history[1].payload,/Nguy hiểm/);
 assert.ok(!history[1].payload.includes('<img'));assert.ok(history[1].payload.includes('&lt;img'));
 const count=context.get('eventLogs').length;
 const refresh=new Function('msg','flow',by.get('node_fn_event_logger').func)({_refreshOnly:true},flow);
 assert.equal(refresh[0],null);assert.equal(context.get('eventLogs').length,count);
});
