// Never forward the original HTTP message: its URL includes the bot token.
if(!msg._tgId)return null;
var b=msg.payload;
if(typeof b==='string'){try{b=JSON.parse(b);}catch(e){b={};}}
b=b||{};
var status=Number(msg.statusCode)||0;
var code=Number(b.error_code)||status;
var ok=!msg.error && status>=200 && status<300 && b.ok===true && Number.isFinite(b.result&&b.result.message_id);
var kind=ok?'ok':code===401?'auth':code===403?'forbidden':code===400?'chat':code===429?'rate':(!status||status>=500)?'network':'api';
var descriptions={ok:'Đã gửi',auth:'Token bot không hợp lệ.',forbidden:'Bot bị chặn hoặc không có quyền gửi vào chat.',chat:'Chat ID hoặc nội dung gửi không hợp lệ.',rate:'Telegram đang giới hạn tốc độ gửi.',network:'Lỗi mạng hoặc máy chủ Telegram.',api:'Telegram từ chối yêu cầu.'};
var retryAfter=Number(b.parameters&&b.parameters.retry_after);
return {_tgResult:{id:msg._tgId,ok:ok,kind:kind,message:descriptions[kind],messageId:ok?b.result.message_id:null,retryMs:Number.isFinite(retryAfter)&&retryAfter>0?Math.ceil(retryAfter*1000):3000}};
