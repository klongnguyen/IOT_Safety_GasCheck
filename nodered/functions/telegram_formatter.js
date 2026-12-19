var a=msg.payload;
if(!a || typeof a!=='object')return null;
var code=a.alert||a.rule;
var titles={
 GAS_WARNING:'⚠️ Khí gas trong bếp tăng cao',
 GAS_NORMAL:'✅ Khí gas đã giảm dưới mức cảnh báo',
 AIR_NORMAL:'✅ Chất lượng không khí đã cải thiện',
 GAS_DANGER:'🚨 Có dấu hiệu rò rỉ gas',
 SUSTAINED_DANGER_ESCALATION:'🚨 Khẩn cấp cấp 2 · Khí gas vẫn ở mức nguy hiểm',
 GAS_RECOVERY:'🟡 Khí gas đã giảm, cần kiểm tra lại',
 AIR_POOR:'🌫 Không khí trong bếp chưa tốt',
 SENSOR_FAULT:'⚠️ Bộ cảnh báo cần được kiểm tra',
 DEVICE_OFFLINE:'📡 Tạm mất kết nối với bộ cảnh báo',
 DEVICE_ONLINE:'✅ Đã kết nối lại với bộ cảnh báo',
 ALARM_RESET:'✅ Đã đặt lại cảnh báo',
 TEST:'🧪 Tin nhắn thử từ GasCheck'
};
if(!titles[code])return null;
var device=a.device_id||'n19-gascheck-01';
var location=String(env.get('TELEGRAM_LOCATION')||'Bếp gia đình').trim().slice(0,80)||'Bếp gia đình';
if(code==='TEST' && !a.incident_id){var sequence=(flow.get('tgTestSequence')||0)+1;flow.set('tgTestSequence',sequence);a=Object.assign({},a,{incident_id:String(Date.now())+'-test-'+sequence});}
var notes={
 GAS_WARNING:'Bộ cảnh báo ghi nhận lượng khí gas cao hơn bình thường. Vui lòng chú ý đến cảnh báo trong bếp.',
 GAS_NORMAL:'Cảm biến khí gas đã trở về mức bình thường. Nếu vẫn còn mùi gas, đừng coi khu vực bếp là an toàn.',
 AIR_NORMAL:'Chỉ số không khí trong bếp đã về mức bình thường. Cảnh báo khí gas được theo dõi riêng.',
 GAS_DANGER:'Bộ cảnh báo phát hiện khí gas bất thường trong bếp. Vui lòng kiểm tra khu vực bếp ngay.',
 SUSTAINED_DANGER_ESCALATION:'Hệ thống vẫn ghi nhận khí gas ở mức nguy hiểm sau ít nhất 20 giây kể từ cảnh báo đầu tiên. Chưa thể xem khu vực bếp là an toàn; cần tiếp tục kiểm tra.',
 GAS_RECOVERY:'Lượng khí gas được ghi nhận đã giảm. Cảnh báo vẫn được duy trì để bạn kiểm tra lại; chưa thể khẳng định đã hết rò rỉ.',
 AIR_POOR:'Bộ cảnh báo ghi nhận chất lượng không khí giảm. Vui lòng kiểm tra lại khu vực bếp.',
 SENSOR_FAULT:'Cảm biến có dấu hiệu hoạt động bất thường. Thông tin về khí gas có thể không chính xác; vui lòng kiểm tra lại thiết bị.',
 DEVICE_OFFLINE:'Ứng dụng chưa nhận được thông tin mới về khu vực bếp. Vui lòng kiểm tra nguồn điện và Wi-Fi của bộ cảnh báo.',
 DEVICE_ONLINE:'Bạn đã có thể nhận lại thông tin mới từ khu vực bếp. Kết nối lại không đồng nghĩa với việc khu vực bếp đã an toàn.',
 ALARM_RESET:'Đã đặt lại cảnh báo theo yêu cầu của bạn. Thao tác này không tự mở lại van gas.',
 TEST:'Bạn đã nhận được tin nhắn thử từ GasCheck. Đây là tin kiểm tra thông báo, không phải sự cố gas.'
};
var lines=[titles[code],'📍 '+location,'',notes[code]];
if(['GAS_DANGER','SUSTAINED_DANGER_ESCALATION','GAS_RECOVERY','AIR_POOR','SENSOR_FAULT'].indexOf(code)>=0){
 if(a.valve==='CLOSED')lines.push('Hệ thống đã yêu cầu đóng van gas.');
 if(a.valve==='OPEN')lines.push('Van gas đang được điều khiển ở chế độ mở.');
 if(a.fan===true)lines.push('Quạt thông gió đang bật.');
 if(code==='GAS_RECOVERY')lines.push('Chỉ đặt lại cảnh báo sau khi đã kiểm tra và xác nhận an toàn.');
}
lines.push('','Thời gian: '+new Date(a.received_at||Date.now()).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}));
// Explicit opt-in only. Ordinary alerts stay understandable without hardware knowledge.
if(String(env.get('TELEGRAM_DEBUG')||'false').toLowerCase()==='true'){
 function adc(v){return Number.isFinite(v)&&v>=0&&v<=4095?String(v)+' ADC':'chưa có dữ liệu';}
 lines.push('','🔧 Chi tiết chẩn đoán','Mã sự kiện: '+code,'Thiết bị ESP32: '+device,
  'MQ2: thô '+adc(a.gas_raw)+' · lọc '+adc(a.gas_filtered),'MQ135: '+adc(a.air_raw),
  'Trạng thái báo cáo: '+(a.state||'chưa có dữ liệu'),
  'Lệnh van: '+(a.valve==='CLOSED'?'ĐÓNG (mô phỏng)':a.valve==='OPEN'?'MỞ (mô phỏng)':'chưa có dữ liệu'));
}
msg._tgAlert=Object.assign({},a,{alert:code,title:titles[code],device_id:device,text:lines.join('\n'),createdAt:Date.now()});
return msg;
