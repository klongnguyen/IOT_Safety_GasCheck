var data = msg.payload;
if (typeof data === 'string') { try { data = JSON.parse(data); } catch (e) { return null; } }
var pending = flow.get('nrCommandPending');
if (msg.retain || !pending || !data || data.device_id !== pending.device || data.command !== pending.command || Date.now()-pending.sentAt > 10000) return null;
if (data.result !== 'ACCEPTED' && data.result !== 'REJECTED' && !(data.command === 'TEST_ALARM' && data.result === 'EXECUTING')) return null;
flow.set('nrCommandPending',null);
if (data.result === 'REJECTED') return {payload:'ESP32 từ chối '+data.command+'. '+(data.message || 'Điều kiện chưa phù hợp.')};
if (data.command === 'TEST_ALARM') return {payload:'ESP32 đã nhận TEST_ALARM: đang thử còi trong 2 giây. Quan sát/nghe Buzzer trong Wokwi.'};
return {payload:'ESP32 đã xác nhận Reset cảnh báo. Van gas vẫn giữ đóng; chờ telemetry cập nhật.'};
