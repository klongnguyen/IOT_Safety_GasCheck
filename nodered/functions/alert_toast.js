// Toast de-duplication is independent from Telegram delivery status.
if(msg.retain)return null;
var a=msg._tgAlert||msg.payload||{};var code=a.alert||a.rule;
if(!code)return null;
var key=(a.device_id||'n19-gascheck-01')+':'+code+':'+(a.incident_id||'default');
var seen=flow.get('tgToastSeen')||{};var now=Date.now();
Object.keys(seen).forEach(function(k){if(now-seen[k]>=60000)delete seen[k];});
var toast=seen[key]!==undefined?null:{payload:a.text||a.message||'GasCheck: '+code,topic:a.title||code};
seen[key]=now;Object.keys(seen).sort(function(a,b){return seen[b]-seen[a];}).slice(100).forEach(function(k){delete seen[k];});flow.set('tgToastSeen',seen);
return [toast,{_tgAlert:a}];
