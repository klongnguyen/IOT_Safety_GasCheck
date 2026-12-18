var eventData=msg.payload||{};
var logs=flow.get('eventLogs')||[];
if(!msg._refreshOnly)logs.unshift({time:new Date().toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}),event:eventData.event||eventData.command||'EVENT',detail:JSON.stringify(eventData)});
if(logs.length>20)logs=logs.slice(0,20);
flow.set('eventLogs',logs);
var states={NORMAL:'Bình thường',WARNING:'Cảnh báo',DANGER:'Nguy hiểm',RECOVERY:'Chờ xác nhận an toàn',FAULT:'Bất thường cảm biến'};
var types={STATE_CHANGED:'Thay đổi trạng thái',REQUEST_RESET:'Đặt lại cảnh báo',TEST_ALARM:'Thử còi báo động',PING:'Kiểm tra kết nối',PING_STATUS:'Kiểm tra kết nối',EVENT:'Sự kiện thiết bị'};
function esc(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
var html='<table style="width:100%;table-layout:fixed;overflow-wrap:anywhere;border-collapse:collapse;font-size:13px"><tr><th style="text-align:left;padding:6px;width:25%">Thời gian</th><th style="text-align:left;padding:6px;width:25%">Sự kiện</th><th style="text-align:left;padding:6px;width:50%">Nội dung</th></tr>';
logs.forEach(function(row){
 var d={};try{d=JSON.parse(row.detail);}catch(e){}
 var detail=d.event==='STATE_CHANGED'?(states[d.from_state]||'Chưa xác định')+' → '+(states[d.to_state]||'Chưa xác định'):d.result==='ACCEPTED'?'Thiết bị đã đồng ý':d.result==='REJECTED'?'Thiết bị từ chối yêu cầu':d.result==='EXECUTING'?'Thiết bị đang thực hiện':'Đã nhận phản hồi từ thiết bị';
 html+='<tr><td style="padding:6px">'+esc(row.time)+'</td><td>'+esc(types[row.event]||'Sự kiện thiết bị')+'</td><td>'+esc(detail)+'</td></tr>';
});
html+='</table>';
return [msg._refreshOnly?null:{payload:eventData},{payload:html}];
