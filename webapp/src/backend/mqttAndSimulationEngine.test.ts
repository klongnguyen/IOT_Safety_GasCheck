import test from 'node:test';
import assert from 'node:assert/strict';
import { GasCheckEngine } from './mqttAndSimulationEngine.ts';
import { StorageService } from './storageService.ts';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

function setup(t: any) {
 const dir = mkdtempSync(path.join(tmpdir(), 'gascheck-test-'));
 const storage = new StorageService(dir);
 const engine = new GasCheckEngine(storage, { connectMqtt:false, startTimers:false, commandTimeoutMs:20 });
 t.after(() => { engine.dispose(); storage.dispose(); rmSync(dir,{recursive:true,force:true}); });
 return {engine, storage, internal: engine as any};
}
function live(engine: any, overrides = {}) {
 engine.handleIncomingLiveTelemetry(JSON.stringify({device_id:'n19-gascheck-01',gas_raw:680,gas_filtered:680,state:'RECOVERY',led:'YELLOW',buzzer:true,valve:'CLOSED',air_raw:680,fan:true,...overrides}));
 engine.mqttBrokerConnected = true;
 engine.mqttClient = { publish() {}, end() {} };
}

test('DEMO sliders are independent, new session clears latch, LIVE rejects DEMO mutations', (t) => {
 const {engine} = setup(t);
 let s = engine.setDemoAirAdc(2600);
 assert.equal(s.telemetry?.gas_raw,685); assert.equal(s.telemetry?.fan,true); assert.equal(s.telemetry?.valve,'OPEN');
 s=engine.setDemoCustomAdc(3000); assert.equal(s.telemetry?.air_raw,2600); assert.equal(s.telemetry?.valve,'CLOSED');
 s=engine.newDemoSession(); assert.equal(s.telemetry?.valve,'OPEN'); assert.equal(s.telemetry?.state,'NORMAL');
 engine.setMode('LIVE');
 assert.throws(()=>engine.setDemoCustomAdc(800)); assert.throws(()=>engine.setDemoAirAdc(900));
 assert.throws(()=>engine.newDemoSession()); assert.throws(()=>engine.applyDemoScenario('NORMAL'));
 assert.equal(engine.getSnapshot().mode,'LIVE'); assert.equal(engine.getSnapshot().telemetry,null);
});

test('live data stays separate from DEMO and history source filters preserve air/fan', (t)=>{
 const {engine,storage,internal}=setup(t); const gas=engine.getSnapshot().telemetry?.gas_raw;
 live(internal,{gas_raw:3210,air_raw:2345});
 assert.equal(engine.getSnapshot().telemetry?.gas_raw,gas);
 assert.equal(storage.getTelemetryHistory(undefined,600,'LIVE')[0].air_raw,2345);
 assert.equal(storage.getTelemetryHistory(undefined,600,'DEMO').every(p=>p.is_simulation),true);
 engine.setMode('LIVE'); assert.equal(engine.getSnapshot().telemetry?.gas_raw,3210);
 engine.setMode('DEMO'); assert.equal(engine.getSnapshot().telemetry?.gas_raw,gas);
});

test('LIVE reset waits for matching actual response; retained/wrong device/wrong command do not acknowledge', (t)=>{
 const {engine,internal}=setup(t); live(internal); engine.setMode('LIVE');
 const result=engine.executeDeviceCommand({command:'REQUEST_RESET',deviceId:'n19-gascheck-01',requestedAt:Date.now()});
 assert.equal(result.validation.status,'PENDING'); assert.equal(result.snapshot.lastCommandResult?.status,'PENDING');
 const response={device_id:'n19-gascheck-01',command:'REQUEST_RESET',result:'ACCEPTED'};
 internal.handleIncomingLiveEvent(JSON.stringify({...response,device_id:'other'}));
 internal.handleIncomingLiveEvent(JSON.stringify({...response,command:'TEST_ALARM'}));
 internal.handleIncomingLiveEvent(JSON.stringify(response),true);
 assert.equal(engine.getSnapshot().lastCommandResult?.status,'PENDING');
 internal.handleIncomingLiveEvent(JSON.stringify(response));
 assert.equal(engine.getSnapshot().lastCommandResult?.status,'ACK');
 assert.equal(engine.getSnapshot().telemetry?.state,'RECOVERY');
});

test('LIVE command supports rejection, timeout and stale/offline guards', async(t)=>{
 const {engine,internal}=setup(t); live(internal); engine.setMode('LIVE');
 const request=()=>engine.executeDeviceCommand({command:'REQUEST_RESET',deviceId:'n19-gascheck-01',requestedAt:Date.now()});
 request(); internal.handleIncomingLiveEvent(JSON.stringify({device_id:'n19-gascheck-01',command:'REQUEST_RESET',result:'REJECTED'}));
 assert.equal(engine.getSnapshot().lastCommandResult?.status,'REJECTED');
 request(); await new Promise(r=>setTimeout(r,35)); assert.equal(engine.getSnapshot().lastCommandResult?.status,'TIMEOUT');
 live(internal,{timestamp:Date.now()-55000}); assert.equal(request().validation.allowed,false);
 internal.handleIncomingLiveStatus(JSON.stringify({device_id:'n19-gascheck-01',status:'offline'}));
 assert.equal(engine.getSnapshot().esp32Health.online,false); assert.equal(request().validation.allowed,false);
});


test('MQTT string/boolean status filters device and deduplicates source-scoped offline alerts', (t)=>{
 const {engine,internal}=setup(t); live(internal); engine.setMode('LIVE');
 internal.handleIncomingLiveStatus(JSON.stringify({device_id:'other',status:'offline'}));
 assert.equal(engine.getSnapshot().esp32Health.online,true);
 internal.handleIncomingLiveStatus(JSON.stringify({device_id:'n19-gascheck-01',status:'offline'}));
 internal.handleIncomingLiveStatus(JSON.stringify({device_id:'n19-gascheck-01',status:'offline'}));
 let s=engine.getSnapshot(); assert.equal(s.esp32Health.online,false);
 assert.equal(s.alerts.filter(a=>a.eventCode==='DEVICE_OFFLINE').length,1);
 internal.handleIncomingLiveStatus(JSON.stringify({device_id:'n19-gascheck-01',online:true,ip:'10.0.0.42'}));
 s=engine.getSnapshot(); assert.equal(s.esp32Health.online,true); assert.equal(s.esp32Health.ipAddress,'10.0.0.42');
 assert.equal(s.alerts.find(a=>a.eventCode==='DEVICE_OFFLINE')?.lifecycle,'RESOLVED');
 engine.setMode('DEMO'); assert.equal(engine.getSnapshot().alerts.some(a=>!a.isSimulation),false);
});

test('LIVE uses fixed firmware thresholds and configuration rejects invalid numeric values', (t)=>{
 const {engine}=setup(t);
 assert.equal(engine.updateThresholds({warning:NaN}).ok,false);
 assert.equal(engine.updateThresholds({hysteresis:-1}).ok,false);
 assert.equal(engine.updateThresholds({staleTimeoutMs:0}).ok,false);
 engine.updateThresholds({warning:1700,danger:2700});
 engine.setMode('LIVE'); assert.equal(engine.getSnapshot().thresholds.warning,1500);
 assert.equal(engine.updateThresholds({warning:1800}).ok,false);
});


test('correlated late reset reply replaces timeout, but never acknowledges a newer request', async(t)=>{
 const {engine,internal}=setup(t); live(internal); engine.setMode('LIVE');
 const sent: any[]=[];internal.mqttClient.publish=(_topic: string,payload: string)=>sent.push(JSON.parse(payload));
 const request=()=>engine.executeDeviceCommand({command:'REQUEST_RESET',deviceId:'n19-gascheck-01',requestedAt:Date.now()});
 request();const first=sent[0];assert.ok(first.request_id);
 await new Promise(r=>setTimeout(r,35));assert.equal(engine.getSnapshot().lastCommandResult?.status,'TIMEOUT');
 const reply={device_id:first.device_id,command:'REQUEST_RESET',result:'ACCEPTED',request_id:first.request_id,requested_at:first.requested_at};
 internal.handleIncomingLiveEvent(JSON.stringify({...reply,request_id:'other'}));
 assert.equal(engine.getSnapshot().lastCommandResult?.status,'TIMEOUT');
 internal.handleIncomingLiveEvent(JSON.stringify(reply),true);
 assert.equal(engine.getSnapshot().lastCommandResult?.status,'TIMEOUT');
 internal.handleIncomingLiveEvent(JSON.stringify(reply));
 assert.equal(engine.getSnapshot().lastCommandResult?.status,'ACK');
 assert.match(engine.getSnapshot().lastCommandResult!.reasonVi,/muộn/);
 assert.equal(engine.getSnapshot().telemetry?.state,'RECOVERY'); // Only telemetry determines current state.
 request();internal.handleIncomingLiveEvent(JSON.stringify(reply));
 assert.equal(engine.getSnapshot().lastCommandResult?.status,'PENDING');
 internal.handleIncomingLiveEvent(JSON.stringify({...reply,request_id:sent[1].request_id,requested_at:sent[1].requested_at}));
 assert.equal(engine.getSnapshot().lastCommandResult?.status,'ACK');
});
