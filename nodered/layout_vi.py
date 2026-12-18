"""Project-owned Vietnamese labels and six readable flow lanes.
Only coordinates, groups, labels and equivalent link routing are changed here.
"""
def apply_layout(flows):
    retired={'node_fn_air_alert','node_debug_blocked'}
    flows[:]=[n for n in flows if n['id'] not in retired]
    nodes={n['id']:n for n in flows}
    names={
      'tab_gascheck':'GasCheck • Giám sát và cảnh báo an toàn',
      'mqtt_broker_hivemq':'Kết nối HiveMQ Cloud','tls_hivemq':'Bảo mật kết nối HiveMQ Cloud',
      'ui_tab_main':'GasCheck • Bảng giám sát',
      'ui_group_sensor':'1. Theo dõi cảm biến khí gas','ui_group_actuators':'2. Trạng thái thiết bị và cảnh báo',
      'ui_group_control':'3. Điều khiển và kiểm tra an toàn','ui_group_events':'4. Nhật ký sự kiện',
      'node_mqtt_telemetry_in':'Nhận số liệu cảm biến','node_json_telemetry':'Đọc bản tin số liệu',
      'node_fn_telemetry_processor':'Kiểm tra và lưu số liệu','node_debug_telemetry':'Xem số liệu nhận được',
      'node_mqtt_event_in':'Nhận sự kiện thiết bị','node_json_event':'Đọc bản tin sự kiện',
      'node_fn_event_logger':'Lưu nhật ký sự kiện','node_debug_event':'Xem sự kiện nhận được',
      'node_fn_automation_escalation':'Nhận diện cảnh báo từ số liệu','node_debug_escalation':'Xem cảnh báo được tạo',
      'node_fn_danger_event_alert':'Nhận diện cảnh báo từ sự kiện',
      'ui_btn_reset':'Nút đặt lại cảnh báo','ui_btn_test_alarm':'Nút thử còi báo động',
      'node_fn_safety_interlock_check':'Kiểm tra an toàn trước khi gửi lệnh',
      'node_mqtt_cmd_out':'Gửi lệnh xuống thiết bị','node_debug_downlink':'Xem lệnh đã gửi',
      'node_fn_command_feedback':'Đọc phản hồi lệnh từ thiết bị',
      'ui_text_command_result':'Hiển thị kết quả điều khiển','ui_toast_command':'Thông báo kết quả điều khiển',
      'node_inject_watchdog':'Kiểm tra kết nối mỗi 5 giây','node_fn_watchdog':'Theo dõi mất và kết nối lại',
      'node_debug_watchdog':'Xem tình trạng kết nối','node_fn_dashboard_liveness':'Tính độ mới của số liệu',
      'ui_text_liveness':'Hiển thị độ mới của số liệu','ui_gauge_gas':'Đồng hồ cảm biến khí gas',
      'ui_text_state':'Hiển thị trạng thái hệ thống','ui_text_window':'Hiển thị van, quạt và không khí',
      'ui_text_buzzer':'Hiển thị trạng thái còi','ui_template_event_history':'Bảng nhật ký sự kiện',
      'node_fn_telegram_format':'Soạn nội dung cảnh báo tiếng Việt',
      'node_fn_alert_dispatcher':'Phân phối thông báo và chống trùng',
      'ui_toast_alert':'Thông báo cảnh báo trên màn hình',
      'node_fn_telegram_dispatch':'Xếp hàng và gửi lại khi cần',
      'node_http_telegram':'Gửi tin nhắn Telegram','node_fn_telegram_response':'Kiểm tra kết quả gửi tin',
      'node_catch_telegram':'Tiếp nhận lỗi gửi tin','node_debug_telegram':'Xem kết quả gửi tin đã ẩn thông tin riêng',
      'node_inject_telegram_health':'Kiểm tra trạng thái Telegram',
      'node_inject_telegram_test':'Gửi một tin thử Telegram','ui_text_telegram_status':'Hiển thị kết quả gửi Telegram'
    }
    for nid,name in names.items():
        if nodes[nid]['type']=='tab':nodes[nid]['label']=name
        else:nodes[nid]['name']=name
    nodes['tab_gascheck']['info']='Luồng giám sát an toàn bếp gia đình. Đọc từ trái sang phải trong từng khu. Các nút liên kết nối giữa các khu, thay cho dây dài. Mã lệnh và topic được giữ nguyên.'
    nodes['ui_btn_reset'].update(label='ĐẶT LẠI CẢNH BÁO',tooltip='Chỉ gửi khi các chỉ số đã về mức cho phép; van gas không tự mở lại')
    nodes['ui_btn_test_alarm'].update(label='THỬ CÒI BÁO ĐỘNG (2 GIÂY)',tooltip='Kiểm tra còi báo động trên thiết bị')
    nodes['ui_gauge_gas']['title']='Tín hiệu cảm biến khí gas (ADC)'
    # A full-width group starts its own row below the three six-unit cards.
    nodes['ui_group_events']['width']='18'
    nodes['ui_template_event_history'].update(width='18',format='''<style>
/* Keep the history on its own row; the default masonry layout fills gaps. */
.masonry-container:has(> ui-card-panel[node-id="ui_group_events"]) {
  display: grid !important;
  grid-template-columns: repeat(3, 320px);
  justify-content: center;
  align-items: start;
  gap: 12px;
  padding: 6px;
  box-sizing: border-box;
  max-width: 100%;
  min-height: 0 !important;
}
.masonry-container:has(> ui-card-panel[node-id="ui_group_events"]) > ui-card-panel {
  position: relative !important;
  top: auto !important;
  left: auto !important;
  min-width: 0;
}
ui-card-panel[node-id="ui_group_events"] { grid-column: 1 / -1; }
ui-card-panel[node-id="ui_group_events"] .nr-dashboard-cardcontainer,
ui-card-panel[node-id="ui_group_events"] .nr-dashboard-template {
  width: 100% !important;
  box-sizing: border-box;
}
ui-card-panel[node-id="ui_group_events"] .nr-dashboard-cardtitle { width: auto !important; }
ui-card-panel[node-id="ui_group_events"] table {
  width: 100%;
  table-layout: fixed;
  border-collapse: collapse;
  font-size: 13px;
  overflow-wrap: anywhere;
}
ui-card-panel[node-id="ui_group_events"] th,
ui-card-panel[node-id="ui_group_events"] td {
  text-align: left;
  padding: 10px;
  border-bottom: 1px solid rgba(128,128,128,.18);
  vertical-align: top;
}
ui-card-panel[node-id="ui_group_events"] th:nth-child(1),
ui-card-panel[node-id="ui_group_events"] th:nth-child(2) { width: 25%; }
@media (max-width: 1020px) {
  .masonry-container:has(> ui-card-panel[node-id="ui_group_events"]) { grid-template-columns: repeat(2, 320px); }
}
@media (max-width: 680px) {
  .masonry-container:has(> ui-card-panel[node-id="ui_group_events"]) { grid-template-columns: minmax(0, 320px); }
}
</style>
<div style="height:100%;overflow:auto" ng-bind-html="msg.payload"></div>''')
    for n in flows:
        if n['type']=='ui_toast':n['ok']='Đóng'
    # Presentation strings are translated without changing state/topic/command values.
    labels="var tenTrangThai={NORMAL:'Bình thường',WARNING:'Cảnh báo',DANGER:'Nguy hiểm',RECOVERY:'Chờ xác nhận an toàn',FAULT:'Bất thường cảm biến'};\n"
    processor=nodes['node_fn_telemetry_processor']['func']
    processor=labels+processor
    processor=processor.replace("'Trang thai nhan gan nhat: ' + data.state", "'Trạng thái nhận gần nhất: ' + tenTrangThai[data.state]")
    processor=processor.replace("data.state + ' · '","tenTrangThai[data.state] + ' · '")
    processor=processor.replace("'telemetry khong hop le'","'Số liệu không hợp lệ'")
    processor=processor.replace("'Coi bao dong: ' + (data.buzzer ? 'ON' : 'OFF')","'Còi báo động: ' + (data.buzzer ? 'Bật' : 'Tắt')")
    old="'Van gas: ' + (data.valve || data.window) + ' | Quat: ' + data.fan + ' | MQ135: ' + data.air_raw + ' ADC (' + data.air_quality + ')'"
    new="'Van gas: ' + ((data.valve || data.window)==='CLOSED'?'Đang đóng':(data.valve || data.window)==='OPEN'?'Đang mở':'Chưa rõ') + ' | Quạt: ' + (typeof data.fan==='boolean'?(data.fan?'Bật':'Tắt'):'Chưa rõ') + ' | Không khí (MQ135): ' + data.air_raw + ' ADC · ' + (data.air_quality==='POOR'?'Kém':data.air_quality==='NORMAL'?'Bình thường':'Chưa rõ')"
    processor=processor.replace(old,new)
    nodes['node_fn_telemetry_processor']['func']=processor
    from pathlib import Path
    nodes['node_fn_event_logger']['func']=(Path(__file__).parent/'functions/dashboard_history.js').read_text(encoding='utf-8')
    watchdog=nodes['node_fn_watchdog']['func']
    translations={
      'cho telemetry dau tien':'Chờ số liệu đầu tiên',
      'Dang cho goi tin telemetry dau tien tu ESP32...':'Đang chờ số liệu đầu tiên từ thiết bị…',
      'Thiet bi mat tin hieu qua 45 giay! Kiem tra nguon hoac Wi-Fi.':'Thiết bị mất tín hiệu quá 45 giây. Kiểm tra nguồn điện và Wi-Fi.',
      'Thiet bi da ket noi lai':'Thiết bị đã kết nối lại',
      'Thiet bi dang hoat dong binh thuong. Do tre: ':'Thiết bị đang hoạt động bình thường. Độ trễ: ',
      'online · tre ':'Đang nhận số liệu · trễ ',
      "text: 'online'":"text: 'Đã kết nối'",
      "'OFFLINE '":"'Mất kết nối · '"
    }
    for old,new in translations.items():watchdog=watchdog.replace(old,new)
    nodes['node_fn_watchdog']['func']=watchdog
    nodes['node_fn_dashboard_liveness']['func']=nodes['node_fn_dashboard_liveness']['func'].replace('CHƯA NHẬN TELEMETRY từ ESP32','CHƯA NHẬN SỐ LIỆU từ thiết bị')
    lanes=[
      ('data','1. SỐ LIỆU CẢM BIẾN VÀ HIỂN THỊ',60,390,'#3b82f6',{
       'node_mqtt_telemetry_in':(180,140),'node_json_telemetry':(400,140),'node_fn_telemetry_processor':(720,140),
       'ui_gauge_gas':(1190,100),'ui_text_state':(1190,160),'ui_text_window':(1190,220),'ui_text_buzzer':(1190,280),'node_debug_telemetry':(1190,340),
       'node_fn_automation_escalation':(720,400),'node_debug_escalation':(1190,400)}),
      ('events','2. SỰ KIỆN VÀ NHẬT KÝ',510,270,'#8b5cf6',{
       'node_mqtt_event_in':(180,580),'node_json_event':(400,580),'node_fn_event_logger':(720,560),
       'node_debug_event':(1190,540),'ui_template_event_history':(1190,600),'node_fn_danger_event_alert':(720,660)}),
      ('control','3. ĐIỀU KHIỂN VÀ PHẢN HỒI',840,330,'#f59e0b',{
       'ui_btn_reset':(190,920),'ui_btn_test_alarm':(190,1000),'node_fn_safety_interlock_check':(530,960),
       'node_mqtt_cmd_out':(960,900),'node_debug_downlink':(960,960),'node_fn_command_feedback':(860,1100),
       'ui_text_command_result':(1280,1030),'ui_toast_command':(1280,1110)}),
      ('connection','4. GIÁM SÁT KẾT NỐI',1230,240,'#06b6d4',{
       'node_inject_watchdog':(210,1310),'node_fn_watchdog':(560,1310),'node_debug_watchdog':(1000,1290),
       'node_fn_dashboard_liveness':(930,1390),'ui_text_liveness':(1280,1390)}),
      ('alerts','5. NỘI DUNG VÀ PHÂN PHỐI CẢNH BÁO',1530,210,'#ef4444',{
       'node_fn_telegram_format':(460,1610),'node_fn_alert_dispatcher':(820,1610),'ui_toast_alert':(1290,1580)}),
      ('telegram','6. GỬI TELEGRAM VÀ KIỂM TRA KẾT QUẢ',1800,420,'#22c55e',{
       'node_fn_telegram_dispatch':(580,1900),'node_http_telegram':(960,1860),'node_fn_telegram_response':(1270,1860),
       'ui_text_telegram_status':(1010,1990),'node_debug_telegram':(1060,2050),'node_catch_telegram':(1270,1940),
       'node_inject_telegram_health':(240,1990),'node_inject_telegram_test':(240,2130)})
    ]
    group_members={}
    for key,title,y,height,color,positions in lanes:
        gid='group_vi_'+key;group_members[key]=[]
        for nid,(x,ny) in positions.items():nodes[nid].update(x=x,y=ny,g=gid);group_members[key].append(nid)
        flows.append({'id':gid,'type':'group','z':'tab_gascheck','name':title,
                      'style':{'stroke':color,'fill':color,'fill-opacity':'0.04','label':True,'color':color,'label-position':'nw'},
                      'nodes':group_members[key],'x':40,'y':y,'w':1500,'h':height})
    def link(sid,port,targets,key,label,outxy,inxy,source_lane,target_lane):
        outid='link_out_vi_'+key;inid='link_in_vi_'+key
        nodes[sid]['wires'][port]=[outid if t in targets else t for t in nodes[sid]['wires'][port]]
        # Fan-out to selected targets is carried once through the link pair.
        nodes[sid]['wires'][port]=list(dict.fromkeys(nodes[sid]['wires'][port]))
        out={'id':outid,'type':'link out','z':'tab_gascheck','g':'group_vi_'+source_lane,'name':label,'mode':'link','links':[inid],'x':outxy[0],'y':outxy[1],'wires':[],'l':True}
        inn={'id':inid,'type':'link in','z':'tab_gascheck','g':'group_vi_'+target_lane,'name':label,'links':[outid],'x':inxy[0],'y':inxy[1],'wires':[targets],'l':True}
        flows.extend([out,inn]);group_members[source_lane].append(outid);group_members[target_lane].append(inid)
    link('node_fn_automation_escalation',0,['node_fn_telegram_format'],'sensor_alert','Cảnh báo từ số liệu',(960,430),(160,1580),'data','alerts')
    link('node_fn_danger_event_alert',0,['node_fn_telegram_format'],'event_alert','Cảnh báo từ sự kiện',(1050,680),(160,1640),'events','alerts')
    link('node_json_event',0,['node_fn_command_feedback'],'command_reply','Phản hồi điều khiển',(680,730),(550,1100),'events','control')
    link('node_fn_watchdog',1,['node_fn_telegram_format'],'connection_alert','Cảnh báo kết nối',(810,1440),(160,1700),'connection','alerts')
    link('node_fn_alert_dispatcher',1,['node_fn_telegram_dispatch'],'telegram_job','Chuyển tin cần gửi',(1140,1680),(200,1870),'alerts','telegram')
    link('node_fn_telegram_response',0,['node_fn_telegram_dispatch'],'telegram_result','Trả kết quả gửi',(1460,1870),(200,1930),'telegram','telegram')
    link('node_fn_telegram_dispatch',2,['node_fn_telegram_dispatch'],'telegram_retry','Hẹn kiểm tra lại',(840,2140),(440,2140),'telegram','telegram')
    link('node_inject_telegram_test',0,['node_fn_telegram_format'],'telegram_test','Tin nhắn thử',(490,2180),(160,1550),'telegram','alerts')
    return flows
