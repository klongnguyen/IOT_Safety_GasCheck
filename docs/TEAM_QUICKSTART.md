# Quickstart hiện hành — 12/12/2026

1. Mở `firmware/` trong VS Code, PlatformIO Build; Wokwi: Start Simulator.
2. MQ2 GPIO34, biến trở MQ135 GPIO35; Servo van GPIO18; LED quạt GPIO19.
3. `cd webapp`, `npm install`, `npm run dev`; mở http://localhost:3000.
4. DEMO: thử MQ135, DANGER, giảm ADC; van vẫn đóng. LIVE: nhận từ firmware Wokwi.
5. Import `nodered/flows.json`; Telegram theo `nodered/README.md`.
6. Báo cáo kiểm thử tại `docs/TEST_REPORT.md`; kiến trúc và giới hạn tại README gốc.

Không có linh kiện thật, không mở van tự động sau sự cố, ADC không phải ppm/AQI. Các báo cáo tuần là lịch sử thiết kế.
