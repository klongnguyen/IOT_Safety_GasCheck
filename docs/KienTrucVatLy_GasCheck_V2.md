# Kiến trúc GasCheck — bản 12/12/2026

## Bài toán và lựa chọn

Căn bếp gia đình LPG: MQ2 phát hiện tín hiệu gas, MQ135 đại diện chất lượng không khí. Giữ kiến trúc/source hiện tại để ưu tiên chạy được; đổi duy nhất nghiệp vụ cơ cấu cửa sổ sang van gas, thêm quạt và tín hiệu không khí. Không viết lại project, không đổi HiveMQ.

Đóng van là hành động mô phỏng ngắt nguồn cấp, không chứng minh chặn rò tại thân bình hoặc chính van. Không có phản hồi đóng van; “đóng thành công” trong kiểm thử chỉ nghĩa là firmware xuất lệnh 0° và Servo mô phỏng theo lệnh.

## Kiến trúc IoT 4 tầng

```mermaid
flowchart LR
 subgraph L1[Tầng 1: Thiết bị]
 MQ2[MQ2 ADC34] --> ESP[ESP32: lọc SMA, FSM cục bộ]
 AIR[Biến trở MQ135 ADC35] --> ESP
 ESP --> VALVE[Servo van LPG GPIO18]
 ESP --> FAN[LED quạt GPIO19]
 ESP --> LED[LED GPIO25/26/27 và còi GPIO23]
 end
 subgraph L2[Tầng 2: Kết nối]
 WIFI[Wi-Fi Wokwi-GUEST] --> MQTT[HiveMQ Public 1883]
 end
 subgraph L3[Tầng 3: Middleware]
 NR[Node-RED: schema, sự kiện, cảnh báo kéo dài, reset interlock]
 BE[Backend: MQTT, lưu lịch sử, REST và WebSocket]
 end
 subgraph L4[Tầng 4: Ứng dụng]
 WEB[WebApp và Digital Twin 3D]
 TG[Telegram]
 end
 ESP <--> WIFI
 MQTT <--> NR
 MQTT <--> BE
 NR --> TG
 BE <--> WEB
```

Node-RED và backend cùng subscribe MQTT; backend không phụ thuộc Node-RED để hiển thị dữ liệu. Telegram phụ thuộc Node-RED, cấu hình bot, Internet và broker. An toàn tại chỗ không phụ thuộc các tầng trên.

## FSM và chốt van

```mermaid
stateDiagram-v2
 [*] --> NORMAL
 NORMAL --> WARNING: MQ2 >=1500 hoặc MQ135 >=2000
 WARNING --> NORMAL: MQ2 <1300 và không khí hết POOR
 NORMAL --> DANGER: MQ2 raw/filtered >=2500
 WARNING --> DANGER: MQ2 raw/filtered >=2500
 DANGER --> DANGER: gas vẫn cao, tiếp tục cảnh báo
 DANGER --> RECOVERY: cả raw và filtered <2200
 RECOVERY --> DANGER: gas >=2500
 RECOVERY --> NORMAL: REQUEST_RESET khi gas thấp và không khí hết POOR
 NORMAL --> FAULT: ADC MQ2 sát 0 kéo dài
 FAULT --> RECOVERY: tín hiệu trở lại hợp lệ
```

Bất kỳ DANGER hoặc FAULT đặt `valveLatched=true`. Chốt độc lập FSM, chỉ khởi tạo lại khi bắt đầu phiên mô phỏng mới; reset cảnh báo không xóa chốt. Không có lệnh mở van từ Web/MQTT.

Lấy mẫu 100ms, SMA 10 mẫu cho MQ2, nhưng **raw nguy hiểm kích hoạt ngay** để không chờ lọc. MQ135 dùng ADC và hysteresis 2000/1800. Tác vụ MQTT tách khỏi vòng lấy mẫu/actuator; hàng đợi 16 sự kiện chuyển trạng thái chuyển cho tác vụ mạng. Nếu mạng mất lâu, hàng đợi có thể đầy; telemetry hiện tại gửi lại khi nối mạng, không bảo đảm mọi sự kiện lịch sử được giao.

MQTT giữ QoS/kiến trúc hiện tại; event không retained để tránh phát lại sự kiện khẩn cũ khi subscribe. Status retained/LWT giữ nguyên. Chốt không lưu NVS; không có watchdog an toàn, chứng nhận, cảm biến vị trí hoặc mô hình vật lý rò gas thật.

## Digital Twin

Van mô phỏng thay cơ cấu cửa sổ; cánh quạt quay theo `fan`, dòng khí theo quạt, van theo `servo_angle`, OLED hiển thị ADC MQ2/MQ135. Hạt gas vẫn tồn tại nếu đầu vào gas còn cao dù van đóng. Không giả định tự khắc phục rò rỉ.
