# MQTT — GasCheck 12/12/2026

Broker HiveMQ Cloud `wittytawny-b506545c.a01.euc1.aws.hivemq.cloud:8883`, TLS + user/pass `gascheck_n19`. Device `n19-gascheck-01`.

| Topic | Chiều | Nội dung |
|---|---|---|
| gascheck/n19/telemetry | ESP32 → ứng dụng | Mỗi 2 giây, ADC và cơ cấu |
| gascheck/n19/event | ESP32 → ứng dụng | STATE_CHANGED, phản hồi lệnh; không retained |
| gascheck/n19/status | ESP32 → ứng dụng | online/offline, heartbeat 30 giây, retained/LWT |
| gascheck/n19/cmd | ứng dụng → ESP32 | REQUEST_RESET, TEST_ALARM, PING |

```json
{"device_id":"n19-gascheck-01","gas_raw":3000,"gas_filtered":2800,"air_raw":2600,"air_quality":"POOR","state":"DANGER","led":"RED","buzzer":true,"valve":"CLOSED","window":"CLOSED","servo_angle":0,"valve_latched":true,"fan":true,"sensor_fault":false,"uptime_sec":20}
```

`window` giữ làm alias tương thích nhưng **nay mang nghĩa trạng thái van**, không phải cửa sổ. `valve` là trường chính. Bản firmware cũ gửi window theo nghĩa cửa sổ không tương thích về nghiệp vụ: phải build lại firmware cùng bản cập nhật này.

`gas_raw`, `gas_filtered`, `air_raw`: ADC 0–4095, không ppm/AQI. `air_quality` NORMAL/POOR chỉ là phân ngưỡng tín hiệu mô phỏng. Khi payload cũ không có MQ135/quạt, UI hiển thị UNKNOWN thay vì tự coi an toàn.

Van là lệnh điều khiển, không phản hồi vị trí. Event bổ sung air_raw, air_quality, valve, fan. Thời gian firmware là uptime, backend gán thời điểm nhận. Không giữ event cũ trên broker để tránh cảnh báo khẩn bị phát lại khi Node-RED khởi động.

```json
{"cmd":"REQUEST_RESET"}
```

Reset chỉ xóa trạng thái cảnh báo khi gas đủ thấp và không khí hết POOR. **Không mở lại van**. Không có lệnh mở van. Web dùng `PING_STATUS`, backend chuyển thành `PING` trước khi gửi.


Telemetry có thêm `alarm_phase_ms` tùy chọn (0–1999): vị trí trong chu kỳ còi 2 giây, để dashboard căn nhịp gần đúng với firmware. `buzzer` vẫn là pha GPIO hiện tại (có thể false giữa hai tiếng), không phải chế độ cảnh báo. DANGER dùng hai tiếng 150 ms tại pha 0 và 300 ms; RECOVERY một tiếng 100 ms ở pha 0. MQTT không bảo đảm đồng pha âm thanh tuyệt đối.


### Phản hồi lệnh và độ trễ mô phỏng
Web/Node-RED gửi `request_id`, `requested_at`, `device_id` cùng `cmd`; firmware echo mã và thời điểm trong phản hồi event. Mỗi bên chờ 30 giây. Sau timeout, phản hồi muộn chỉ được cập nhật nếu khớp mã lệnh/thời điểm và trong 120 giây kể từ lúc gửi; bắt đầu lệnh khác sẽ bỏ theo dõi lệnh timeout cũ. Không tự suy diễn ACK từ telemetry NORMAL và không tự gửi lại lệnh. Firmware cũ không echo mã chỉ được hỗ trợ phản hồi trong lúc đang chờ, không hỗ trợ xác nhận muộn.

Firmware gửi telemetry mỗi 1 giây mô phỏng và yêu cầu gửi ngay sau chuyển trạng thái/xử lý lệnh. Bộ lọc 10 mẫu/100 ms, hysteresis, trễ TLS/MQTT và tốc độ Wokwi vẫn ảnh hưởng thời điểm web cập nhật. Log Serial dùng BUZZER=ON/OFF theo pha còi tại thời điểm in; nhãn dashboard mô tả chế độ còi.
