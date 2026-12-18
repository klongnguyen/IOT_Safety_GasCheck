var last = flow.get('lastTelemetryTime');
if (!Number.isFinite(last)) return {payload:'Dữ liệu: CHƯA NHẬN TELEMETRY từ ESP32'};
var age = Math.max(0, Math.floor((Date.now()-last)/1000));
return {payload:age > 45 ? 'Dữ liệu: QUÁ HẠN / MẤT TÍN HIỆU · mẫu cuối '+age+' giây trước' : 'Dữ liệu: MỚI · nhận '+age+' giây trước'};
