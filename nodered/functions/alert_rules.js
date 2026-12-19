// Shared by telemetry and state events; one incident across both MQTT paths.
var d=msg.payload;
if(typeof d==='string'){try{d=JSON.parse(d);}catch(e){return null;}}
if(msg.retain || !d || d.device_id!=='n19-gascheck-01' || d.is_simulation) return null;
if(d.command==='REQUEST_RESET' && d.result==='ACCEPTED'){
 if(Number.isFinite(d.requested_at) && Date.now()-d.requested_at>120000)return null;
 return {payload:{alert:'ALARM_RESET',severity:'INFO',device_id:d.device_id,incident_id:d.request_id||String(d.requested_at||'legacy'),received_at:Date.now()}};
}
var event=d.event==='STATE_CHANGED';
var state=event?d.to_state:d.state;
if(['NORMAL','WARNING','DANGER','RECOVERY','FAULT'].indexOf(state)<0) return null;
if(!event && (!Number.isFinite(d.gas_filtered)||d.gas_filtered<0||d.gas_filtered>4095)) return null;
var now=Date.now();
if(!event && typeof d.timestamp==='number' && (now-d.timestamp>45000 || d.timestamp>now+5000)) return null;
var cached=flow.get('tgLatestTelemetry');
// Stale queued state events must not rewind a newer telemetry snapshot.
if(event){
 if(!cached || now-cached.receivedAt>3000)return null;
 var knownMs=Number.isFinite(cached.uptime_sec)?cached.uptime_sec*1000:null;
 if(knownMs!==null && Number.isFinite(cached.alarm_phase_ms))knownMs=Math.floor(cached.uptime_sec/2)*2000+cached.alarm_phase_ms;
 if(knownMs!==null && Number.isFinite(d.timestamp_ms) && d.timestamp_ms<knownMs)return null;
}
var details=event?{}:d;
if(event && cached && cached.device_id===d.device_id && cached.state===state && now-cached.receivedAt<=3000) details=cached;
if(!event) flow.set('tgLatestTelemetry',Object.assign({},d,{receivedAt:now}));
var before=flow.get('tgObserved') || {state:null,episode:0,airPoor:false};
// Unknown/offline time does not count as continuously observed danger.
if(Number.isFinite(before.at) && now-before.at>45000)before=Object.assign({},before,{state:null,airPoor:false,gasWarning:false});
var changed=state!==before.state;
var next=Object.assign({},before,{state:state,at:now});
var alerts=[];
if(changed){
 next.episode=(before.episode||0)+1;
 next.incident=String(now)+'-'+next.episode;
 if(state==='DANGER'){next.dangerSince=now;next.escalatedAt=null;}
 else{next.dangerSince=null;next.escalatedAt=null;}
}
function alert(code,severity){
 var a={alert:code,severity:severity,device_id:d.device_id,incident_id:next.incident,state:state,received_at:now};
 ['gas_raw','gas_filtered','air_raw','air_quality','valve','fan'].forEach(function(k){if(details[k]!==undefined)a[k]=details[k];});
 ['gas_filtered','air_raw','air_quality','valve','fan'].forEach(function(k){if(d[k]!==undefined)a[k]=d[k];});
 alerts.push({payload:a});
}
if(changed && state==='DANGER') alert('GAS_DANGER','CRITICAL');
if(changed && state==='FAULT') alert('SENSOR_FAULT','FAULT');
if(changed && state==='RECOVERY') alert('GAS_RECOVERY','INFO');
if(state==='DANGER' && now-next.dangerSince>=20000 && (next.escalatedAt==null || now-next.escalatedAt>=60000)){
 next.escalatedAt=now;alert('SUSTAINED_DANGER_ESCALATION','CRITICAL');
 alerts[alerts.length-1].payload.rule='SUSTAINED_DANGER_ESCALATION';
}
// WARNING is shared by both sensors. Track the MQ2 hysteresis independently.
if(state==='WARNING' && Number.isFinite(d.gas_filtered)){
 next.gasWarning=d.gas_filtered>=1500 || (!!before.gasWarning && d.gas_filtered>=1300);
}else if(state!=='WARNING')next.gasWarning=false;
if(next.gasWarning && !before.gasWarning){
 next.gasIncident=String(now)+'-gas-'+next.episode;
 alert('GAS_WARNING','WARNING');
 alerts[alerts.length-1].payload.incident_id=next.gasIncident;
}
if(before.gasWarning && !next.gasWarning && (state==='NORMAL'||state==='WARNING')){
 alert('GAS_NORMAL','INFO');
 alerts[alerts.length-1].payload.incident_id=next.gasIncident;
}
var poor=d.air_quality==='POOR' || (Number.isFinite(d.air_raw)&&d.air_raw>=2000);
if(d.air_quality==='NORMAL' || d.air_quality==='POOR' || Number.isFinite(d.air_raw)){
 if(before.airPoor && !poor && (!Number.isFinite(d.air_raw) || d.air_raw<1800)){
  alert('AIR_NORMAL','INFO');
  alerts[alerts.length-1].payload.incident_id=next.airIncident;
 }else if(before.airPoor)poor=true;
 if(poor && !before.airPoor){next.airIncident=String(now)+'-air-'+next.episode;alert('AIR_POOR','WARNING');alerts[alerts.length-1].payload.incident_id=next.airIncident;}
 next.airPoor=poor;
}
flow.set('tgObserved',next);
if(!alerts.length)return null;
return alerts.length===1?alerts[0]:[alerts];
