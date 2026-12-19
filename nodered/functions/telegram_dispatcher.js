// Bounded single-flight worker. Only output 1 ever contains a secret URL.
var now=Date.now();
var queue=flow.get('tgQueue')||[];
var flight=flow.get('tgInFlight')||null;
var success=flow.get('tgSuccess')||{};
var status=null;
var rateUntil=flow.get('tgRateLimitUntil')||0;
function report(text,fill){status={payload:text};flow.set('tgDeliveryStatus',text);node.status({fill:fill||'blue',shape:'dot',text:text});}
function relevant(job){
 if(now-job.createdAt>120000)return false;
 if(job.alert==='DEVICE_OFFLINE')return flow.get('deviceOffline')===true && job.incident_id===flow.get('tgConnectionEpisode');
 if(job.alert==='DEVICE_ONLINE')return flow.get('deviceOffline')===false && job.incident_id===flow.get('tgConnectionEpisode');
 var observed=flow.get('tgObserved');
 if(!observed)return true;
 if(job.alert==='GAS_DANGER'||job.alert==='SUSTAINED_DANGER_ESCALATION')return observed.state==='DANGER' && now-observed.at<=45000 && job.incident_id===observed.incident;
 if(job.alert==='GAS_RECOVERY')return observed.state==='RECOVERY' && now-observed.at<=45000 && job.incident_id===observed.incident;
 if(job.alert==='SENSOR_FAULT')return observed.state==='FAULT' && now-observed.at<=45000 && job.incident_id===observed.incident;
 if(job.alert==='GAS_WARNING'||job.alert==='GAS_NORMAL'){
  return now-observed.at<=45000 && job.incident_id===observed.gasIncident &&
   (job.alert==='GAS_WARNING'?observed.gasWarning:!observed.gasWarning && ['NORMAL','WARNING'].includes(observed.state));
 }
 if(job.alert==='AIR_NORMAL')return !observed.airPoor && now-observed.at<=45000 && job.incident_id===observed.airIncident;
 if(job.alert==='AIR_POOR')return observed.airPoor && now-observed.at<=45000 && job.incident_id===observed.airIncident;
 return true;
}
function save(){flow.set('tgQueue',queue);flow.set('tgInFlight',flight);flow.set('tgSuccess',success);}
function wake(at){
 var planned=flow.get('tgWakeAt')||0;
 if(planned && planned<=at)return;
 flow.set('tgWakeAt',at);
 setTimeout(function(){if(flow.get('tgWakeAt')===at){flow.set('tgWakeAt',0);node.send([null,null,{_tgTick:true}]);}},Math.max(1,at-now));
}
var outcome=msg._tgResult;
if(outcome && (!flight || outcome.id!==flight.id))return null;
if(!outcome && flight && now>=flight.deadline)outcome={id:flight.id,ok:false,kind:'network',message:'Hết thời gian chờ phản hồi Telegram.',retryMs:3000};
if(outcome){
 if(outcome.kind==='rate'){rateUntil=Math.max(rateUntil,now+outcome.retryMs);flow.set('tgRateLimitUntil',rateUntil);}
 var old=flight;flight=null;
 if(outcome.ok){success[old.key]=now;report('Đã gửi Telegram · '+(old.title||old.alert)+' · mã tin '+outcome.messageId,'green');}
 else {
  var retryable=outcome.kind==='rate'||outcome.kind==='network';
  var wait=outcome.kind==='rate'?outcome.retryMs:Math.min(10000,2000*(old.attempt+1));
  if(retryable && old.attempt<2 && relevant(old) && now+wait-old.createdAt<=120000){
   old.attempt++;old.notBefore=now+wait;queue.unshift(old);report('Gửi thất bại: '+outcome.message+' Thử lại lần '+old.attempt+'/2.','yellow');
  }else report('Gửi thất bại: '+outcome.message+' Kiểm tra cấu hình/kết nối Telegram.','red');
 }
}
// Keep only bounded metadata, and discard stale physical-state alerts before retry.
Object.keys(success).forEach(function(k){if(now-success[k]>=60000)delete success[k];});
Object.keys(success).sort(function(a,b){return success[b]-success[a];}).slice(100).forEach(function(k){delete success[k];});
queue=queue.filter(relevant);
var enabled=String(env.get('TELEGRAM_ENABLED')||'true').toLowerCase()!=='false';
var token=String(env.get('TELEGRAM_BOT_TOKEN')||'').trim();
var chat=String(env.get('TELEGRAM_CHAT_ID')||'').trim();
if(!enabled || !token || !chat){
 queue=[];save();report(!enabled?'Telegram đã tắt bằng cấu hình.':'Chưa cấu hình Telegram: cần TELEGRAM_BOT_TOKEN và TELEGRAM_CHAT_ID.','yellow');
 return [null,status,null];
}
if(msg._tgAlert){
 var a=msg._tgAlert;
 var key=a.device_id+':'+a.alert+':'+(a.incident_id||'default');
 var duplicate=(flight&&flight.key===key)||queue.some(function(j){return j.key===key;})||success[key]!==undefined;
 if(!duplicate && relevant(a)){
  if(queue.length>=10)report('Hàng chờ Telegram đầy (10 tin); bỏ tin mới, kiểm tra kết nối.','yellow');
  else queue.push(Object.assign({},a,{key:key,attempt:0,notBefore:now}));
 }
}
if(flight){save();wake(flight.deadline);return [null,status,null];}
if(rateUntil>now){save();wake(Math.min(rateUntil,now+120000));if(!status)report('Telegram giới hạn tốc độ; chờ '+Math.ceil((rateUntil-now)/1000)+' giây.','yellow');return [null,status,null];}
// A delayed network retry must not hold a fresh state transition behind it.
var ready=queue.findIndex(function(j){return j.notBefore<=now;});
if(ready<0){save();if(queue.length)wake(Math.min.apply(null,queue.map(function(j){return j.notBefore;})));if(!status&&!queue.length){var previous=flow.get('tgDeliveryStatus');if(previous && !/Chưa cấu hình|đã tắt/.test(previous))status={payload:previous};else report('Telegram đã cấu hình · sẵn sàng gửi cảnh báo.','green');}return [null,status,null];}
var job=queue.splice(ready,1)[0];
var seq=(flow.get('tgSequence')||0)+1;flow.set('tgSequence',seq);
flight=Object.assign({},job,{id:String(now)+'-'+seq,deadline:now+12000});
save();wake(flight.deadline);
report('Đang gửi Telegram · '+(job.title||job.alert),'blue');
return [{_tgId:flight.id,url:'https://api.telegram.org/bot'+token+'/sendMessage',method:'POST',requestTimeout:10000,followRedirects:false,headers:{'Content-Type':'application/json'},payload:{chat_id:chat,text:job.text}},status,null];
