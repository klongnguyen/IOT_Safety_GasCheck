# Báo cáo kiểm thử — GasCheck Safety 06

Ngày 12/12/2026. Sửa trực tiếp repository hiện tại, giữ nhánh `fix/core-safety`; không merge vào main. Bản cập nhật được commit/push lên nhánh này theo yêu cầu bàn giao để kiểm thử. Mọi cơ cấu là mô phỏng học tập.

## Kết quả đã thực hiện

| Hạng mục | Kết quả và giới hạn |
|---|---|
| PlatformIO ESP32 | **PASS**. Tạo firmware/.pio/build/esp32dev/firmware.bin và firmware.elf. RAM 45,388 / 327,680 bytes (13.9%); flash 778,269 / 1,310,720 (59.4%). |
| FSM C++ firmware | **PASS**. Biên dịch/chạy tests/native/safety.cpp, include trực tiếp state_machine.h; GPIO, ADC, semaphore được stub, không liên kết Wi-Fi/MQTT. |
| WebApp unit tests | **PASS 11/11**: parser, FSM, latch, hysteresis, alert lifecycle, safety reset và payload mới. |
| TypeScript | **PASS**, npm run lint. |
| Production frontend | **PASS**, npm run build. Có cảnh báo bundle >500 kB và cấu hình Vite __dirname; không chặn build. |
| Node-RED functions | **PASS 4/4**: biên dịch function, Telegram payload/chống spam/thiếu config, gas kéo dài, MQ135 độc lập trạng thái gas. Chạy function trực tiếp với context giả lập, chưa chạy trong runtime Node-RED. |
| API backend | **PASS 8 bước**: NORMAL, AIR_POOR, GAS_TRIP, PERSISTENT_GAS, RECOVERY_LATCH, RESET_STAYS_CLOSED, PRESET_RESPECTS_FILTERED, OFFLINE_DISPLAY. |
| HiveMQ thật | **PASS kết nối backend**, brokerUrl mqtt://broker.hivemq.com:1883, connected=true. Không chứng minh có ESP32 đang gửi telemetry. |
| Trình duyệt/WebGL | Đã mở WebApp, quan sát sa bàn có van/quạt và nhãn MQ135. Sau reload không có console error; có cảnh báo WebGL/Vite. Chưa kiểm tra toàn bộ tương tác trên mọi kích thước màn hình. |

Ba regression test ban đầu đã fail đúng với code cũ (danger mở Servo, tự clear khi gas giảm, thiếu xử lý không khí), sau sửa đã pass. Rà soát riêng còn phát hiện preset DEMO dùng raw thay filtered khi hạ cảnh báo; lỗi này đã sửa và kiểm thử lại.

## Sáu kịch bản bắt buộc

| Kịch bản | Đầu vào/Thao tác | Kết quả đã kiểm thử | Cần xác minh thêm trong Wokwi |
|---|---|---|---|
| Bình thường | MQ2=680, MQ135=680 ADC, phiên mới | FSM C++ NORMAL, van OPEN, quạt OFF | Quan sát Servo 90°, LED xanh |
| Không khí kém | MQ2=680, MQ135=2600; giảm MQ135=1900 rồi1700 | WARNING/quạt ON; hysteresis giữ POOR ở1900, hết POOR ở1700 | Xoay biến trở GPIO35 và đối chiếu Serial |
| Gas nguy hiểm/đóng van | raw MQ2=3000, filtered còn680 | Lập tức DANGER, van CLOSED, quạt/còi/LED đỏ ON | Servo phải quay về0°; không có cảm biến xác nhận vị trí |
| Gas vẫn nguy hiểm | raw/filtered=3000 nhiều chu kỳ | Duy trì DANGER/còi/quạt/van đóng; Node-RED tạo escalation | Giữ tín hiệu cao sau đóng van; kiểm tra Telegram thật |
| Gas giảm sau sự cố | raw=680, filtered2400 rồi680 | Giữ DANGER khi filtered cao, sau đó RECOVERY; van vẫn CLOSED. REQUEST_RESET khi đủ thấp vẫn CLOSED | Quan sát không tự quay lại90° |
| Mất MQTT | Chạy FSM C++ không liên kết bất kỳ mã mạng, đưa MQ2=3100; API giả lập MQTT_DISCONNECTED | Logic firmware tại chỗ vẫn DANGER/còi/quạt/LED đỏ; Web OFFLINE | Chưa thử mất kết nối của tác vụ MQTT thực tế trong simulator |

**“Đóng thành công” chỉ là xuất lệnh/đổi trạng thái mô phỏng**, không chứng minh khóa van cơ khí thật hoặc ngăn mọi điểm rò. Gas ở thân bình/chính van có thể vẫn cao; hệ thống tiếp tục cảnh báo.

## Cách chạy lại

Từ repo root:

```powershell
node --test tests/nodered.test.mjs
# Khi web server đang chạy
node tests/api-smoke.mjs
# Có Zig hoặc g++ trong PATH
powershell -ExecutionPolicy Bypass -File tests/run-native.ps1 -Compiler zig
# hoặc -Compiler g++
```

Trên máy hiện tại, compiler kiểm thử native được cài ở E:/CodexBuildCache/zig/ziglang/zig.exe, cache tại E:/CodexBuildCache/zig-cache. Có thể truyền đường dẫn đó vào -Compiler. Test native dùng GPIO giả lập, không kiểm tra PWM/FreeRTOS thực.

Trong webapp/: `npm test`, `npm run lint`, `npm run build`, `npm run dev`.

Build firmware từ root:

```powershell
$env:PLATFORMIO_CORE_DIR='E:/CodexBuildCache/platformio'
$env:TEMP='E:/CodexBuildCache/tmp'
$env:TMP=$env:TEMP
& "$env:USERPROFILE/.platformio/penv/Scripts/platformio.exe" run -d firmware
```

Mở firmware/ trong VS Code và chạy Wokwi: Start Simulator. File .bin/.elf đã có sẵn. Toolchain PlatformIO được cache ở E do ổ C thiếu dung lượng; lần build đầu đã phải tải platform/framework. Dự án pin espressif32@6.10.0, dùng PWM LEDC có sẵn thay phụ thuộc thư viện Servo.

## Chưa xác minh

- Chưa chạy firmware mới trong Wokwi Extension, chưa quan sát PWM Servo, đọc ADC MQ2/MQ135 hoặc reconnect Wi-Fi/MQTT trong simulator. Việc build và test C++ không thay thế kiểm thử này.
- Chưa Deploy flow trong runtime Node-RED và chưa kiểm tra giao nhận end-to-end Wokwi → HiveMQ → Node-RED/WebApp.
- Chưa gửi/nhận Telegram thật vì không có TELEGRAM_BOT_TOKEN và TELEGRAM_CHAT_ID trong môi trường hiện tại. Đã kiểm thử logic tạo HTTP POST, nội dung cảnh báo, chống spam và nhánh thiếu cấu hình, với giá trị giả; không gọi Telegram bằng token giả.
- Không có linh kiện thực; không kiểm định cảm biến, van, quạt, nguồn điện hoặc tiêu chuẩn an toàn gas. ADC không phải ppm/AQI. Chốt van chỉ nằm trong RAM và khởi tạo lại khi bắt đầu phiên mô phỏng mới.


## Tích hợp PR #2 với cấu hình HiveMQ Cloud

Đã giải quyết conflict `nodered/flows.json` và `nodered/generate_flows.py`: giữ Cloud hostname, TLS 8883, credential local; Client ID Node-RED tự sinh. Toàn bộ function Node-RED của nhánh trước được đối chiếu và giữ nguyên. Generator tái tạo đúng flows.json, bao gồm nhãn còi RECOVERY. Firmware giữ PWM buzzer riêng timer servo; web giữ thông báo lệnh tự ẩn sau 10 giây.

Kiểm thử trên bản tích hợp: 23 test web, TypeScript và build web; 10 test Node-RED; FSM native (còi PWM, test hết hạn, chốt van, an toàn cục bộ); cú pháp hai launcher PowerShell. TLS handshake từ máy tính tới host Cloud port 8883 thành công (TLS 1.3).

Chưa xác minh đăng nhập MQTT Cloud, telemetry Wokwi → Cloud → web/Node-RED, downlink và gửi Telegram thực tế trên Cloud: máy local chưa được điền mật khẩu. TLS handshake không thay thế kiểm thử xác thực MQTT hay kết nối từ Wokwi. Không dừng web 3000 hoặc chuyển broker của runtime đang chạy trong lượt tích hợp này. Cần điền ba file cấu hình local theo TEAM_QUICKSTART, build/chạy lại và thử end-to-end.


## Cập nhật xử lý phản hồi muộn
Đã kiểm thử hồi quy web và Node-RED: timeout rồi phản hồi đúng mã → ACK; sai mã/retained bị bỏ qua; phản hồi cũ không xác nhận lệnh mới; ACK không tự thay trạng thái telemetry. Thời gian chờ mặc định 30 giây, cửa sổ nhận muộn 120 giây. Telemetry định kỳ 1 giây và gửi ngay khi đổi trạng thái/xử lý lệnh; Serial trả về nhãn BUZZER=ON/OFF. Bộ lọc và điều kiện reset không thay đổi. Chưa đo độ trễ end-to-end Wokwi/Cloud với firmware mới; cần build/chạy lại Wokwi và backend để áp dụng đồng bộ.


## Telegram tiếng Việt và xác minh luồng thực tế — 18/12/2026

- Đã bổ sung shared dotenv loader, chẩn đoán getMe/getChat, formatter tiếng Việt có dấu/giờ Việt Nam, hàng chờ giới hạn 10 tin và retry tối đa 2 lần. Chỉ đánh dấu gửi thành công khi Telegram trả ok:true và message_id.
- Có fallback telemetry khi mất event; chống trùng event/telemetry theo vòng sự cố; bỏ event cũ hơn mẫu mới; reset thời gian quan sát sau gap >45 giây. DANGER kéo dài tính bằng thời gian (6 giây, nhắc 60 giây), không đếm gói. HTTP 429 chặn toàn chat theo retry_after. Tin retry DANGER/offline cũ bị bỏ sau recovery/online.
- Đã xác minh API bot/chat hợp lệ. Tin KIỂM TRA gửi qua đúng inject → formatter → worker → HTTP → response Node-RED, Telegram trả message_id 92 và người dùng xác nhận đã thấy tin.
- Đã dùng MQ2 trong Wokwi thật: NORMAL → DANGER (thô/lọc khoảng 2585 ADC), Telegram xác nhận GAS_DANGER và cảnh báo kéo dài (đến mã tin 94). Hạ MQ2 về thô/lọc 843 ADC → RECOVERY, Telegram xác nhận mã tin 95.
- Đã gửi REQUEST_RESET qua Web API ở chế độ LIVE, sau khi xác nhận RECOVERY, MQ2 raw/filtered trong ngưỡng và MQ135 NORMAL. Web nhận ACK; telemetry về NORMAL, van CLOSED, quạt OFF. Telegram xác nhận reset mã tin 96; ACK không tự thay thế telemetry.
- Đã tăng biến trở MQ135 trong Wokwi lên khoảng 3202 ADC: WARNING/POOR, quạt ON, van CLOSED; Telegram xác nhận AIR_POOR mã tin 97. Đã đưa biến trở về giá trị ban đầu 170 (~680 ADC).
- Kiểm thử tự động bao gồm các loại tin, 401/403, HTTP 200 ok:false, 429, 5xx/timeout, bounded queue/retry, phản hồi HTTP cũ, chống trùng, loại tin lỗi thời và không đếm thời gian mất tín hiệu là gas nguy hiểm liên tục. Test gửi Telegram được mock, không gửi hàng loạt tin thật.
- Chưa thử lỗi cảm biến MQ2 bằng ngắt dây trong Wokwi; nhánh FAULT được kiểm bằng dữ liệu mô phỏng trong test Node-RED. Không mô phỏng lỗi mạng Telegram/429 thật lên dịch vụ; dùng mock.
- Đã backup runtime và giữ broker/TLS cùng 33 node không liên quan. Khởi động lại Node-RED do người dùng thao tác sau khi cơ chế tự động chặn lệnh restart; web 3000 được giữ chạy. Các function cuối được cập nhật vào runtime qua API revision v2 với deployment type nodes, không đổi broker hoặc credential.

- Đã tạm dừng Wokwi hơn 45 giây khi NORMAL: watchdog báo offline và Telegram xác nhận mã tin 98. Chạy tiếp Wokwi: nhận telemetry mới, online và Telegram xác nhận mã tin 99. Kết thúc mô phỏng đang chạy NORMAL, MQ2 843 ADC, MQ135 680 ADC/NORMAL, van CLOSED, quạt OFF.
- Kết quả cuối: 24 kiểm thử Node-RED và 26 kiểm thử web đều pass (50 tổng cộng), kiểm tra loader UTF-8/rỗng/biến cha/tắt chủ động và cú pháp PowerShell pass. Runtime function khớp source; generator tạo flows.json nhất quán. Không thay source firmware trong lượt sửa Telegram, không commit/push/merge main.


## Mẫu Telegram thân thiện với người dùng

Đổi các tin gas nguy hiểm/kéo dài, hồi phục, không khí kém, cảm biến bất thường, mất/kết nối lại, đặt lại cảnh báo và tin thử sang lời dễ hiểu. Tin mặc định không có ESP32/telemetry/MQTT/MQ2/MQ135/ADC, số đo thô hay mã thiết bị/sự kiện. Chi tiết kỹ thuật chỉ được nối thêm khi TELEGRAM_DEBUG=true; TELEGRAM_LOCATION cho phép đặt tên khu vực quen thuộc.

25 kiểm thử Node-RED pass: kiểm tra toàn bộ loại tin ở chế độ thường không lộ thuật ngữ kỹ thuật, chế độ debug có đủ dữ liệu chẩn đoán, cùng các hồi quy chống trùng/gửi lại/trạng thái cũ. Không thay logic gửi, điều kiện an toàn hay flow MQTT. Không phát thêm cảnh báo giả hoặc gửi tin thử thật trong lượt đổi câu chữ này.


## Bố cục Node-RED và Việt hóa flow

Flow được chia 6 khu có nhãn/màu riêng; dùng các cặp nút liên kết có tên thay dây xuyên toàn sơ đồ. Đã đối chiếu mọi cổng ra còn hoạt động với flow trước: sau khi giải các liên kết, đích xử lý giữ nguyên, gồm lệnh, phản hồi, cảnh báo và vòng gửi lại Telegram. Hai node cũ không dùng đã bỏ khỏi flow chuẩn. Host/port/TLS/credential và các giá trị giao thức không đổi.

Tên node, nhóm, nút, trạng thái hiển thị và bảng nhật ký của GasCheck đã Việt hóa. Bản tin gốc giữ ở bảng chẩn đoán của editor, không trộn vào bảng nhật ký người dùng; dữ liệu HTML được escape. Thời điểm nhận mẫu và giá trị trạng thái dùng cho interlock không thay khi chỉ làm mới chữ. Các tên/menu của chính Node-RED theo bộ cài hiện tại; bộ cài không có locale tiếng Việt.

28 kiểm thử Node-RED pass, gồm kiểm tra đường đi qua các liên kết, đủ nhóm/không thiếu node, cấu hình Cloud, bản dịch không đổi trạng thái thô và an toàn HTML. Đã xem trực tiếp editor/dashboard trên trình duyệt và cập nhật runtime bằng API revision v2, giữ cấu hình broker/TLS; backup trước triển khai nằm trong cache runtime. Chưa commit/push các thay đổi này.

Nhật ký dashboard: nhóm riêng 18 ô, ở hàng dưới toàn bộ ba khu phía trên. Đã triển khai vào runtime đang chạy và kiểm tra trình duyệt ở 1440/1100/390 px: không chồng lấn, bảng sử dụng hết chiều rộng container, không có cuộn ngang. 28 kiểm thử Node-RED vẫn đạt. Không gửi lệnh thiết bị hay tin Telegram trong lượt chỉnh bố cục này.
