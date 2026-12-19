// Mỗi lần chỉ chờ một lệnh; gửi bản tin chưa đồng nghĩa thiết bị đã xác nhận.
var command = msg.payload === 'TRIGGER_RESET' ? 'REQUEST_RESET' : '';
if (!command) {
    try { var data = typeof msg.payload === 'string' ? JSON.parse(msg.payload) : msg.payload; command = data.cmd; }
    catch (e) { command = ''; }
}
function feedback(text) { return [null, {payload:text}]; }
if (command !== 'REQUEST_RESET' && command !== 'TEST_ALARM') return feedback('Lệnh không được hỗ trợ.');
var commandLabel=command==='REQUEST_RESET'?'đặt lại cảnh báo':'thử còi báo động';
var pending = flow.get('nrCommandPending');
if (pending && Date.now() - pending.sentAt < 30000) return feedback('Đang chờ phản hồi lệnh trước. Vui lòng chờ.');
var last = flow.get('lastTelemetryTime');
if (!last || Date.now() - last > 45000) return feedback('Không gửi lệnh: chưa có số liệu mới hoặc thiết bị đã mất kết nối.');
if (command === 'REQUEST_RESET') {
    var gas = flow.get('currentGas'), raw = flow.get('currentRawGas'), air = flow.get('currentAir');
    const state = flow.get('currentState'), quality = flow.get('currentAirQuality'), limit = 1300;
    const reasons = [];
    if (state === 'NORMAL') reasons.push('Hệ thống đã bình thường, không cần đặt lại.');
    else if (state === 'DANGER') reasons.push('Hệ thống vẫn đang báo nguy hiểm.');
    else if (state === 'FAULT') reasons.push('Cảm biến đang báo lỗi. Hãy kiểm tra thiết bị.');
    else if (state !== 'RECOVERY') reasons.push('Hệ thống chưa ở trạng thái chờ phục hồi.');
    if (quality === 'POOR' || (air ?? 0) >= 2000) {
      const reading = Number.isFinite(air) ? ' (' + air + ' ADC)' : '';
      reasons.push('Chất lượng không khí vẫn kém' + reading + '. Chờ MQ135 giảm xuống dưới 1800 ADC.');
    }
    for (const [label, value] of [['MQ2 thô', raw], ['MQ2 đã lọc', gas]]) {
      if (!Number.isFinite(value)) reasons.push('Thiếu số đo ' + label + '.');
      else if (value <= 25) reasons.push(label + ' quá thấp (' + value + ' ADC). Hãy kiểm tra cảm biến.');
      else if (value >= limit) reasons.push(label + ' đang ở ' + value + ' ADC, cần dưới ' + limit + ' ADC.');
    }
    if (!Number.isFinite(air) || !['POOR','NORMAL'].includes(quality)) reasons.push('Thiếu dữ liệu chất lượng không khí MQ135.');
    if (reasons.length) return feedback('Chưa thể đặt lại cảnh báo. ' + reasons.join(' '));
}
if (command === 'TEST_ALARM' && flow.get('currentState') === 'DANGER') return feedback('Thiết bị đang báo nguy hiểm, còi đã báo động; không cần thử còi.');
var sentAt = Date.now();
var request = {command:command, device:'n19-gascheck-01', sentAt:sentAt, requestId:String(sentAt)+'-'+Math.random().toString(16).slice(2)};
flow.set('nrTimedOutCommand',null);
flow.set('nrCommandPending', request);
node.status({fill:'yellow',shape:'ring',text:'chờ thiết bị: '+commandLabel});
setTimeout(function() {
    var current = flow.get('nrCommandPending');
    if (current && current.requestId === request.requestId && current.command === request.command) {
        flow.set('nrTimedOutCommand', current);
        flow.set('nrCommandPending', null);
        node.status({fill:'red',shape:'ring',text:'Hết thời gian chờ: '+commandLabel});
        node.send([null, {payload:'Hết thời gian chờ thiết bị xác nhận '+commandLabel+' (30 giây). Lệnh có thể còn được xử lý; sẽ cập nhật phản hồi muộn nếu đúng mã lệnh.'}]);
    }
},30000);
return [{payload:JSON.stringify({cmd:command,device_id:request.device,request_id:request.requestId,requested_at:request.sentAt}),retain:false}, {payload:'Đang gửi '+commandLabel+' — chờ phản hồi MQTT từ thiết bị…'}];
