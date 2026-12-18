> **Cập nhật giao diện 12/12/2026:** Dashboard có hai gauge MQ2/MQ135, quạt riêng, biểu đồ hai cảm biến; LIVE/DEMO và lịch sử/cảnh báo tách nguồn. Reset LIVE chờ phản hồi MQTT thật (timeout 10 giây). Xem [báo cáo hoàn thiện UI](docs/UI_COMPLETION_REPORT.md). Các ngưỡng và cấu hình Wokwi đã thử bởi người dùng được giữ nguyên.

# GasCheck — Đề tài 06: Safety, cảnh báo rò rỉ gas & chất lượng không khí

Bản cập nhật 12/12/2026 cho **mô phỏng học tập**, bối cảnh căn bếp gia đình sử dụng bình LPG. Tận dụng ESP32, FSM, HiveMQ, Node-RED và giao diện WebApp/Digital Twin hiện có.

## Phạm vi và giới hạn

- MQ2 giám sát tín hiệu gas; MQ135 được **mô phỏng bằng biến trở analog** GPIO35. Mọi giá trị là **ADC 0–4095**, chưa hiệu chuẩn thành ppm, %LEL hoặc AQI.
- Servo GPIO18 mô phỏng **van gas**: 90° mở, 0° đóng. LED xanh dương GPIO19 mô phỏng **quạt thông gió**, không phải động cơ thật.
- Đóng van giúp mô phỏng ngắt nguồn cấp khi rò ở dây dẫn, mối nối hoặc bếp. Rò ở **thân bình hoặc chính van khóa** có thể vẫn tiếp diễn: không suy diễn “van đóng = hết rò”.
- Không có cảm biến phản hồi vị trí van. Trường `valve` là trạng thái điều khiển mô phỏng, không xác nhận cơ khí đóng thành công.
- Không tự mở lại van khi ADC giảm hoặc khi REQUEST_RESET. Chốt giữ đóng tồn tại trong phiên chạy; khởi động lại mô phỏng khởi tạo phiên mới với van mở. Không triển khai thực tế.
- Broker là **HiveMQ Cloud** `wittytawny-b506545c.a01.euc1.aws.hivemq.cloud:8883` (TLS + user/pass `gascheck_n19`; mật khẩu hỏi nhóm trưởng, điền vào file local gitignore — xem `docs/TEAM_QUICKSTART.md`), giữ nguyên bốn topic `gascheck/n19/{telemetry,event,status,cmd}`.

## Chạy nhanh trong VS Code

1. Mở thư mục **firmware/** với PlatformIO và Wokwi Extension.
2. Build bằng nút PlatformIO Build hoặc `pio run` trong thư mục firmware. File `firmware/wokwi.toml` trỏ thẳng tới `.pio/build/esp32dev/firmware.bin` và `.elf`.
3. Chạy **Wokwi: Start Simulator**. Dùng MQ2 thay đổi mức gas, dùng biến trở có nhãn MQ135 thay đổi chất lượng không khí. Theo dõi Serial 115200, Servo và LED quạt.
4. WebApp: vào `webapp`, chạy `npm install`, `npm run dev`; mở [localhost:3000](http://localhost:3000). DEMO chạy độc lập; chọn LIVE khi ESP32 Wokwi đã nối HiveMQ.
5. Node-RED: import `nodered/flows.json`, cài `node-red-dashboard` nếu thiếu node giao diện, Deploy. Hướng dẫn Telegram trong [nodered/README.md](nodered/README.md).

Nếu ổ C thiếu chỗ cài đặt, chuyển **cache** sang E, không cần thay đổi kết nối MQTT:

```powershell
$env:npm_config_cache='E:/CodexBuildCache/npm'
$env:TEMP='E:/CodexBuildCache/tmp'
$env:TMP=$env:TEMP
$env:PLATFORMIO_CORE_DIR='E:/CodexBuildCache/platformio'
```

Tạo thư mục TEMP trước khi dùng. Chạy PlatformIO bằng môi trường đã cài trên máy nếu `pio` chưa có trong PATH:
`& "$env:USERPROFILE/.platformio/penv/Scripts/platformio.exe" run -d firmware` (từ repo root).

## Hành vi bắt buộc

| Tình huống | FSM | Van | Quạt | Cảnh báo |
|---|---|---|---|---|
| Gas <1300, MQ135 <1800 ADC, phiên mới | NORMAL | Mở 90° | Tắt | LED xanh |
| MQ135 >=2000 ADC | WARNING | Không tự thay đổi van | Bật | LED vàng, cảnh báo không khí |
| MQ2 raw hoặc filtered >=2500 ADC | DANGER | Đóng 0°, chốt giữ | Bật | LED đỏ, còi tít tít ngắt quãng, Telegram khẩn qua Node-RED |
| Gas vẫn >=2200 sau đóng van | DANGER | Giữ đóng | Bật | Duy trì còi/LED; Node-RED nhắc kéo dài |
| Cả raw và filtered <2200 sau DANGER | RECOVERY | Giữ đóng | Bật | LED vàng nhấp nháy, còi nhắc |
| REQUEST_RESET, raw/filtered trong (25,1300), không khí không POOR | NORMAL | **Vẫn giữ đóng** | Theo không khí/FSM | Reset cảnh báo, không mở van |
| Mất MQTT | FSM cục bộ tiếp tục | Theo chốt | Theo cảm biến | Còi/LED tại ESP32; Web hiển thị OFFLINE |

MQ2 cảnh báo sớm từ 1500, thoát WARNING dưới 1300; MQ135 có hysteresis 2000/1800. ADC MQ2 sát 0 kéo dài >2 giây chỉ là heuristic lỗi tín hiệu, không phải chẩn đoán cảm biến đầy đủ.

Buzzer piezo Wokwi dùng PWM 880 Hz (GPIO23, LEDC channel 2, timer riêng servo), volume mô phỏng 0.12. DANGER: 150 ms bật, 150 ms nghỉ, 150 ms bật, nghỉ đến hết chu kỳ 2 giây; RECOVERY: 100 ms bật mỗi 2 giây. Còi lặp trong trạng thái cảnh báo, không hú kéo dài. TEST_ALARM vẫn thử 2 giây rồi trở về nhịp FSM. Build xong cần Stop/Start Wokwi để nạp bản mới.

## Kiến trúc và kiểm thử

[Kiến trúc 4 tầng](docs/KienTrucVatLy_GasCheck_V2.md) · [MQTT](docs/MQTT_Topic_Map.md) · [Pinout](docs/wiring/Pinout_V2.md) · [Kịch bản & kết quả](docs/TEST_REPORT.md).

```powershell
# Từ repo root
node --test tests/nodered.test.mjs
# Từ webapp/
npm test
npm run lint
npm run build
# Khi server webapp đang chạy: từ repo root
node tests/api-smoke.mjs
```

Digital Twin hiển thị van/quạt theo telemetry, không tự làm giảm tín hiệu gas khi van đóng. DEMO giữ nguyên bố cục giao diện, thêm preset MQ135 và thông tin ADC/quạt. DEMO không chứng minh ESP32 hay Telegram thật đã hoạt động.

Các báo cáo tuần và file PowerPoint cũ là lịch sử thiết kế cửa sổ trước ngày 12/12/2026; phạm vi hiện hành theo README này. Tất cả cơ cấu chấp hành chỉ phục vụ mô phỏng học tập, **không khẳng định đủ điều kiện triển khai an toàn ngoài thực tế**.

Âm dashboard: bật **Âm thanh** trong tab **Cài đặt** (hoặc tương tác trang nếu âm được bật sẵn) để mở AudioContext theo chính sách trình duyệt. DANGER/RECOVERY phát lặp theo cùng nhịp và cao độ 880 Hz, âm sin nhẹ; NORMAL/OFFLINE/STALE dừng âm trạng thái. `alarm_phase_ms` trong telemetry giúp căn chu kỳ web theo ESP32; có thể lệch do MQTT/trình duyệt hoặc tốc độ mô phỏng. Hai nguồn âm phát cùng lúc vẫn cộng âm lượng; có thể tắt riêng âm web trong tab Cài đặt.
