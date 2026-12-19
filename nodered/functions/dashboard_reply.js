var data = msg.payload;
if (typeof data === 'string') { try { data = JSON.parse(data); } catch (e) { return null; } }
var commandLabel=data&&data.command==='REQUEST_RESET'?'đặt lại cảnh báo':'thử còi báo động';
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
if (data.result === 'REJECTED') return {payload:prefix+'Thiết bị từ chối '+commandLabel+'. '+(typeof data.message==='string' ? data.message : 'Hãy kiểm tra trạng thái thiết bị.')};
if (data.command === 'TEST_ALARM') return {payload:prefix+'Thiết bị đã nhận yêu cầu thử còi: đang thử còi trong 2 giây. Quan sát và nghe còi trong mô phỏng.'};
return {payload:prefix+'Thiết bị đã xác nhận đặt lại cảnh báo. Van gas vẫn giữ đóng; đang chờ số liệu mới.'};
