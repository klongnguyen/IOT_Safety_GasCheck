// One pending dashboard command. A sent packet is not an ESP32 acknowledgement.
var command = msg.payload === 'TRIGGER_RESET' ? 'REQUEST_RESET' : '';
if (!command) {
    try { var data = typeof msg.payload === 'string' ? JSON.parse(msg.payload) : msg.payload; command = data.cmd; }
    catch (e) { command = ''; }
}
function feedback(text) { return [null, {payload:text}]; }
if (command !== 'REQUEST_RESET' && command !== 'TEST_ALARM') return feedback('Lệnh không được hỗ trợ.');
var pending = flow.get('nrCommandPending');
if (pending && Date.now() - pending.sentAt < 10000) return feedback('Đang chờ phản hồi lệnh trước. Vui lòng chờ.');
var last = flow.get('lastTelemetryTime');
if (!last || Date.now() - last > 45000) return feedback('Không gửi lệnh: chưa có telemetry mới hoặc ESP32 đã mất kết nối.');
if (command === 'REQUEST_RESET') {
    var gas = flow.get('currentGas'), raw = flow.get('currentRawGas'), air = flow.get('currentAir');
    if (flow.get('currentState') !== 'RECOVERY' || !Number.isFinite(gas) || !Number.isFinite(raw) ||
        gas <= 25 || gas >= 1300 || raw <= 25 || raw >= 1300 || !Number.isFinite(air) ||
        air >= 2000 || flow.get('currentAirQuality') !== 'NORMAL') {
        return feedback('Từ chối Reset: cần RECOVERY, MQ2 raw/avg trong (25, 1300) ADC và không khí NORMAL. Van không được mở lại.');
    }
}
if (command === 'TEST_ALARM' && flow.get('currentState') === 'DANGER') return feedback('ESP32 đang DANGER, còi đã báo động; không cần thử còi.');
var request = {command:command, device:'n19-gascheck-01', sentAt:Date.now()};
flow.set('nrCommandPending', request);
node.status({fill:'yellow',shape:'ring',text:'chờ ESP32: '+command});
setTimeout(function() {
    var current = flow.get('nrCommandPending');
    if (current && current.sentAt === request.sentAt && current.command === request.command) {
        flow.set('nrCommandPending', null);
        node.status({fill:'red',shape:'ring',text:'timeout: '+command});
        node.send([null, {payload:'Hết thời gian chờ ESP32 xác nhận '+command+' (10 giây). Kiểm tra Wokwi/MQTT; chưa xác nhận lệnh thành công.'}]);
    }
},10000);
return [{payload:JSON.stringify({cmd:command}),retain:false}, {payload:'Đang gửi '+command+' — chờ phản hồi MQTT từ ESP32…'}];
