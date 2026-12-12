# WebApp GasCheck — Safety 06

Giữ giao diện, backend MQTT/REST/WebSocket và Three.js hiện có. Van gas thay Servo cửa sổ; thêm MQ135 ADC và quạt mô phỏng.

`npm install`, `npm run dev`, mở http://localhost:3000. Chọn DEMO để diễn tập độc lập; LIVE để nhận ESP32 Wokwi qua HiveMQ Public. Preset MQ135 mô phỏng không khí kém. Gas giảm sau DANGER vẫn RECOVERY và van CLOSED; REQUEST_RESET chỉ xóa cảnh báo khi đủ điều kiện, vẫn giữ van CLOSED.

`npm test`, `npm run lint`, `npm run build`. Từ repo root, khi server đang chạy: `node tests/api-smoke.mjs`.

MQ135/quạt có thể UNKNOWN với payload cũ. Phải build lại firmware mới để thống nhất nghĩa `window` (alias của van). Cấu hình ngưỡng giao diện chỉ phục vụ DEMO, không cập nhật ngưỡng firmware. Xem README gốc và docs/TEST_REPORT.md.
