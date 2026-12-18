# Quickstart hiện hành — 12/12/2026

1. Điền ba file cấu hình HiveMQ Cloud bên dưới trước. Mở `firmware/` trong VS Code, PlatformIO Build; Wokwi: Start Simulator với `firmware/wokwi.toml`.
2. MQ2 GPIO34, biến trở MQ135 GPIO35; Servo van GPIO18; LED quạt GPIO19.
3. `cd webapp`, `npm install`, `npm run dev`; mở http://localhost:3000.
4. DEMO: thử MQ135, DANGER, giảm ADC; van vẫn đóng. LIVE: nhận từ firmware Wokwi.
5. Chạy `nodered/start-nodered.ps1` từ repo root; script dùng flow repository và credential local, không cần import. Telegram theo `nodered/README.md`.
6. Báo cáo kiểm thử tại `docs/TEST_REPORT.md`; kiến trúc và giới hạn tại README gốc.

Không có linh kiện thật, không mở van tự động sau sự cố, ADC không phải ppm/AQI. Các báo cáo tuần là lịch sử thiết kế.

## Cấu hình HiveMQ Cloud (làm 1 lần, mật khẩu hỏi nhóm trưởng — KHÔNG commit)

Broker: `wittytawny-b506545c.a01.euc1.aws.hivemq.cloud:8883` (TLS), user `gascheck_n19`. Host/user đã nằm sẵn trong code, mỗi người chỉ điền **mật khẩu** vào 3 file local (đều đã gitignore):

| Thành phần | Copy từ | Điền |
|---|---|---|
| Firmware/Wokwi | `firmware/include/secrets.h.example` → `secrets.h` | `HIVEMQ_PASS` |
| WebApp | `webapp/.env.example` → `webapp/.env` | `MQTT_PASSWORD` |
| Node-RED | `nodered/.env.example` → `nodered/.env` | `HIVEMQ_PASS` |

Chạy: Wokwi như bước 1; `cd webapp && npm install && npm run dev`; `powershell -ExecutionPolicy Bypass -File nodered\start-nodered.ps1` (chạy thẳng `nodered/flows.json`, không cần import; editor http://localhost:1880, dashboard /ui). MQTTX: host trên, `mqtts://`, 8883, bật SSL/TLS. Mỗi client phải có Client ID khác nhau.


Sau khi điền mật khẩu:
- Firmware: build lại bằng PlatformIO, sau đó Stop/Start Wokwi để nạp firmware mới.
- WebApp: tiến trình đã chạy trước khi cập nhật không tự đổi cấu hình backend. Khi sẵn sàng, khởi động lại bằng `npm run dev` trong `webapp/`, mở cổng 3000 và chọn LIVE MQTT.
- Node-RED: dừng riêng phiên cũ ở 1880 trước khi chạy launcher Cloud. Giữ hostname Cloud và TLS 8883, không dùng IP broker public cũ.
- Không gửi mật khẩu vào PR/chat hoặc commit. Ba file `.env`/`secrets.h` là local, chỉ các file `.example` được đưa vào git.
