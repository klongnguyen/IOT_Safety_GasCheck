var data = msg.payload;
if (typeof data === 'string') { try { data = JSON.parse(data); } catch (e) { return null; } }
var active = flow.get('nrCommandPending');
var pending = active || flow.get('nrTimedOutCommand');
var late = !active;
if (msg.retain || !pending || !data || data.device_id !== pending.device || data.command !== pending.command || Date.now()-pending.sentAt > 120000) return null;
if (data.request_id && data.request_id !== pending.requestId) return null;
if (late && (data.request_id !== pending.requestId || data.requested_at !== pending.sentAt)) return null;
if (data.result !== 'ACCEPTED' && data.result !== 'REJECTED' && !(data.command === 'TEST_ALARM' && data.result === 'EXECUTING')) return null;
flow.set('nrCommandPending',null);
flow.set('nrTimedOutCommand',null);
var prefix = late ? 'Phản hồi đến muộn. ' : '';
if (data.result === 'REJECTED') return {payload:prefix+'ESP32 từ chối '+data.command+'. '+(data.message || 'Điều kiện chưa phù hợp.')};
if (data.command === 'TEST_ALARM') return {payload:prefix+'ESP32 đã nhận TEST_ALARM: đang thử còi trong 2 giây. Quan sát/nghe Buzzer trong Wokwi.'};
return {payload:prefix+'ESP32 đã xác nhận Reset cảnh báo. Van gas vẫn giữ đóng; chờ telemetry cập nhật.'};
