# 🔴 HƯỚNG DẪN CÀI ĐẶT VÀ SỬ DỤNG NODE-RED CHO TẦNG MIDDLEWARE (TUẦN 5)

> Tài liệu hướng dẫn bạn thao tác bằng tay từ A đến Z để chạy Node-RED, import toàn bộ luồng xử lý và Dashboard trực quan đã được xây dựng sẵn trong thư mục này.

---

## 1. Cài đặt Node-RED trên máy tính

Máy tính của bạn đã có sẵn **Node.js v22**, vì vậy việc cài đặt cực kỳ đơn giản:

1. Mở cửa sổ **PowerShell** hoặc **Command Prompt** (Terminal).
2. Chạy lệnh sau để cài đặt Node-RED toàn cục:
   ```powershell
   npm install -g --unsafe-perm node-red
   ```
3. Sau khi cài xong, khởi động Node-RED bằng lệnh:
   ```powershell
   node-red
   ```
4. Khi thấy màn hình terminal hiện dòng:
   `Server now running at http://127.0.0.1:1880/`
   nghĩa là Node-RED đã sẵn sàng! *(Lưu ý: Giữ nguyên cửa sổ terminal này khi đang thực hành)*.

---

## 2. Cài đặt thư viện Dashboard (Giao diện đồ họa)

Để hiển thị đồng hồ đo nồng độ gas và nút bấm điều khiển:
1. Mở trình duyệt web (Chrome/Edge), truy cập: [http://127.0.0.1:1880](http://127.0.0.1:1880)
2. Bấm vào biểu tượng **Menu (☰)** ở góc trên cùng bên phải → chọn **Manage palette**.
3. Chuyển sang thẻ **Install**, gõ tìm kiếm: `node-red-dashboard`.
4. Bấm nút **Install** bên cạnh mục `node-red-dashboard` và chờ khoảng 30 giây để hoàn tất.

---

## 3. Import Flow Middleware hoàn chỉnh (Chỉ mất 1 click)

Toàn bộ logic xử lý dữ liệu và các quy tắc tự động hóa (Automation Rules) đã được nén sẵn trong file [flows.json](flows.json):

1. Trong giao diện Node-RED ([http://127.0.0.1:1880](http://127.0.0.1:1880)):
   - Bấm vào biểu tượng **Menu (☰)** góc phải trên → Chọn **Import**.
2. Chọn thẻ **select a file to import** rồi trỏ tới file:
   `d:\Study\2026\Nam04_HK1\IOT_T.HoangHai\IOT_Safey_GasCheck\nodered\flows.json`
   *(Hoặc mở file `flows.json` bằng Notepad, copy toàn bộ nội dung và dán vào ô trống)*.
3. Chọn **Import out of current flow** (hoặc import vào flow mới).
4. Bấm nút **Import** màu đỏ.
5. Bấm nút **Deploy** màu đỏ ở góc trên cùng bên phải để kích hoạt luồng hoạt động!

---

## 4. Chi tiết các thành phần trong Flow đã tạo

Flow bao gồm 4 nhóm chức năng chính thể hiện đúng chuẩn **Tầng 3 - Middleware**:

### Nhóm 1: Tiếp nhận và chuẩn hóa dữ liệu Telemetry (Uplink)
- Node `Sub: Telemetry` lắng nghe topic `gascheck/n19/telemetry`.
- Node `Middleware Data Processor & Context Storage` parse JSON, lưu trữ các biến môi trường vào bộ nhớ đệm (`flow.set`), tách dữ liệu sang đồng hồ đo và card trạng thái.

### Nhóm 2: Tiếp nhận sự kiện và Lưu lịch sử (Event History Buffer)
- Node `Sub: Events` nhận các cảnh báo khẩn cấp hoặc phản hồi lệnh từ ESP32.
- Node `Rule & Event History Buffer` định dạng ngày giờ chuẩn Việt Nam, tạo bảng HTML hiển thị 20 sự kiện gần nhất lên Dashboard (sự kiện DANGER có màu đỏ, ACCEPTED có màu xanh).

### Nhóm 3: Các quy tắc tự động hóa cốt lõi (Automation Rules)
1. **Automation Rule 1 (Sustained Danger Escalation):**
   - Theo dõi nếu gas duy trì mức nguy hiểm `DANGER >= 2500` liên tục qua 3 chu kỳ đo (khoảng 6 giây trở lên), Node-RED tự động kích hoạt cảnh báo leo thang cấp độ 2 (`CRITICAL`) và chuyển sang Rule 5 để hiện toast trên Dashboard và gửi Telegram.
2. **Automation Rule 2 (Safety Interlock Reset Dispatcher - Chứng minh Middleware có xử lý):**
   - Khi người dùng bấm nút Reset trên Dashboard, Node-RED **không chuyển tiếp mù quáng** mà kiểm tra an toàn trước:
     - Nếu trạng thái **khác** `RECOVERY` hoặc `Gas >= 1300`: Node-RED **CHẶN LẠI NGAY LẬP TỨC**, ghi cảnh báo từ chối vào nhật ký và không gửi gói tin xuống thiết bị (cùng điều kiện với `attemptReset()` trên ESP32).
     - Nếu `Gas < 1300` và trạng thái là `RECOVERY`: Node-RED cho phép phát lệnh `{"cmd": "REQUEST_RESET"}` xuống `gascheck/n19/cmd`.
3. **Automation Rule 3 (Test Alarm Dispatcher):**
   - Bấm nút test còi từ xa, tự động phát lệnh `{"cmd": "TEST_ALARM"}` xuống ESP32.
4. **Automation Rule 4 (Heartbeat & Network Watchdog Scheduler):**
   - Bộ đếm thời gian kích hoạt mỗi 5 giây kiểm tra thời điểm nhận telemetry gần nhất. Nếu quá 10 giây không có tín hiệu, phát cảnh báo `DEVICE_OFFLINE` (chỉ gửi 1 lần khi chuyển sang offline, báo lại khi online).
5. **Rule 5 (Alert Dispatcher: Dashboard toast + Telegram):**
   - Gom cảnh báo từ Rule 1, Rule 4 và sự kiện ESP32 chuyển sang `DANGER` / `FAULT` / `RECOVERY`; chống spam cùng loại trong 60 giây.
   - Hiện thông báo nổi (toast) trên Dashboard Node-RED.
   - Gửi tin nhắn Telegram kèm giá trị cảm biến qua node `http request` (không cần cài thêm package). Cấu hình trước khi chạy Node-RED:
     ```bash
     # Windows PowerShell
     $env:TELEGRAM_BOT_TOKEN="123456:ABC..."   # lấy từ @BotFather
     $env:TELEGRAM_CHAT_ID="123456789"          # nhắn bot 1 tin, rồi mở https://api.telegram.org/bot<TOKEN>/getUpdates để lấy chat.id
     node-red
     ```
     Không đặt hai biến này thì Rule 5 vẫn chạy toast, node hiện trạng thái vàng "chưa cấu hình Telegram".
6. **Kiểm tra định dạng telemetry:** node xử lý bỏ gói tin thiếu `gas_filtered`, `state` hoặc có ADC ngoài 0–4095 và ghi cảnh báo `INVALID_TELEMETRY`.

---

## 5. Trải nghiệm Giao diện Dashboard

1. Mở tab mới trên trình duyệt và truy cập: [http://127.0.0.1:1880/ui](http://127.0.0.1:1880/ui)
2. Bạn sẽ thấy một Dashboard chuyên nghiệp với:
   - **Đồng hồ đo Gauge:** Kim đo nồng độ gas từ 0 đến 4095 với 3 dải màu Xanh (<1500), Vàng (1500–2500), Đỏ (>2500).
   - **Card trạng thái:** Hiển thị thời gian thực State (`NORMAL`, `WARNING`, `DANGER`), trạng thái Cửa sổ (`CLOSED`/`OPEN`), Còi (`ON`/`OFF`).
   - **Nút điều khiển:** Nút "🔄 YÊU CẦU RESET HỆ THỐNG" và "🔔 TEST CÒI BÁO ĐỘNG (2s)".
   - **Bảng lịch sử sự kiện:** Cập nhật tức thì các biến cố của hệ thống theo thời gian thực.

---

## 6. Chụp bằng chứng cho Báo cáo Tuần 5
Để hoàn thành báo cáo Tuần 5:
1. Chụp ảnh màn hình toàn bộ Flow trên Node-RED Editor (`http://127.0.0.1:1880`).
2. Chụp ảnh màn hình Dashboard (`http://127.0.0.1:1880/ui`) khi gas đang thay đổi.
3. Chụp ảnh cột Debug bên phải hiển thị Rule 1 (Escalation) hoặc Rule 2 (Chặn reset khi gas cao).
## Cập nhật nghiệp vụ 12/12/2026

Flow hiện hành giữ HiveMQ Public và topic cũ. UI cơ cấu nay hiển thị **van gas, quạt và MQ135 ADC**. DANGER gửi cảnh báo khẩn; MQ135 POOR gửi AIR_POOR; gas còn nguy hiểm sau đóng van gửi cảnh báo kéo dài ở telemetry thứ ba, nhắc lại sau khoảng 60 giây. Không tự giả định đã hết rò.

Telegram dùng biến môi trường của **tiến trình Node-RED**, không phải .env của WebApp:

```powershell
$env:TELEGRAM_BOT_TOKEN='<bot token của bạn>'
$env:TELEGRAM_CHAT_ID='<chat id của bạn>'
node-red
```

Mở chat với bot và nhấn Start trước khi thử. Import flows.json, Deploy rồi chạy Wokwi, tăng MQ2 qua 2500 ADC. Kiểm tra node debug Telegram và tin nhắn trong chat. Không gửi token lên repository. Chưa có token/chat ID thì flow vẫn hiển thị Dashboard, không gửi Telegram.

Kiểm thử logic không cần bot thật: `node --test tests/nodered.test.mjs` từ repo root. Kiểm thử này không chứng minh Telegram đã nhận được tin hoặc Node-RED đã Deploy. Nếu sửa generator, tái tạo flow bằng `python nodered/generate_flows.py` từ repo root.
## Phản hồi hai nút điều khiển — cập nhật 12/12/2026

Cả Reset và Test còi đi qua một bộ điều phối lệnh. Dashboard có dòng Kết quả lệnh và thông báo nổi: đang gửi/chờ ESP32, chấp nhận/từ chối, hoặc timeout 10 giây. Gửi MQTT không được coi là ESP32 đã xác nhận.

Reset chỉ gửi khi telemetry còn mới (<45 giây), trạng thái RECOVERY, MQ2 raw/filtered trong (25,1300), MQ135 có trạng thái NORMAL. Lệnh thử còi được chặn khi đang DANGER hoặc chưa có dữ liệu mới. Reset không mở lại van.

- `python nodered/generate_flows.py` tạo flow chuẩn từ source, gồm hai function trong `nodered/functions/`.
- `node --test tests/nodered.test.mjs tests/nodered-commands.test.mjs`: 9 kiểm thử logic.
- `python nodered/deploy_command_feedback.py`: cập nhật riêng các node điều khiển/phản hồi vào Node-RED local cổng1880, có backup ở E:/CodexBuildCache/nodered và kiểm tra revision để tránh ghi đè thay đổi đồng thời. Không thay thế các flow/broker/Telegram khác.

Đã Deploy bản vá vào runtime local và thử nút Test còi: quan sát MQTT nhận TEST_ALARM, ESP32 trả EXECUTING và telemetry buzzer=true rồi false. Chưa đánh giá âm thanh loa thực tế. Đối chiếu phản hồi theo device+command; firmware chưa echo request_id nên không phân biệt tuyệt đối phản hồi cũ bị trễ nhưng cùng loại lệnh. Retained event bị bỏ qua.
Lần thử Reset trên Dashboard trong lượt này đã hiện timeout; chưa nhận phản hồi xác nhận nên không khẳng định reset thực tế thành công. Khi kết nối MQTT chập chờn, cần thử lại sau khi Wokwi có telemetry mới.
## Node-RED kẹt connecting do IPv6 — 12/12/2026

Đã quan sát tiến trình Node-RED ở TCP SYN_SENT tới địa chỉ IPv6 của broker, trong khi backend WebApp có kết nối IPv4 ESTABLISHED và nhận telemetry mới. Khi cấu hình riêng runtime Node-RED tới một địa chỉ IPv4 vừa phân giải của cùng broker HiveMQ Public, MQTT chuyển connected và telemetry cập nhật lại. Không chuyển broker riêng, không đổi topic/TLS/xác thực.

Địa chỉ IPv4 dùng trong runtime là giải pháp tạm cho phiên mạng hiện tại, không hardcode vào flows.json trong repository vì DNS broker có thể thay đổi. Flow chuẩn vẫn dùng broker.hivemq.com; Client ID để trống để Node-RED tự tạo ID riêng, tránh đụng ID trên broker public.

Để chạy những phiên sau theo hostname và ưu tiên IPv4:

1. Dừng riêng Node-RED đang chạy, giữ WebApp cổng3000.
2. Trong cùng PowerShell có các biến Telegram, từ repo root chạy `./nodered/start-node-red.ps1`.
3. Trong cấu hình MQTT broker của Node-RED, đặt Server trở lại `broker.hivemq.com`, port1883, rồi Deploy. Không thay toàn bộ flow hiện có nếu có cấu hình riêng.

Launcher dùng NODE_OPTIONS=--dns-result-order=ipv4first chỉ cho tiến trình con, kiểm tra cổng1880 để không chạy trùng, không dừng tiến trình có sẵn và giữ biến môi trường Telegram của PowerShell đang dùng. Đã kiểm tra cú pháp và đường dẫn entry point trên máy; chưa restart tiến trình Node-RED hiện tại bằng launcher vì cần giữ môi trường phiên đang chạy.

WebApp cũng đã sửa banner khẩn cấp: chỉ hiển thị khi trạng thái hiện tại DANGER/FAULT. Cảnh báo lịch sử chưa reset vẫn được giữ trong lịch sử; RECOVERY không còn mang tiêu đề DANGER chỉ vì bản ghi cũ.
## Hiển thị dữ liệu cũ rõ ràng

Dashboard bổ sung dòng tuổi telemetry (MỚI / QUÁ HẠN / CHƯA NHẬN), cập nhật theo watchdog; trạng thái cảm biến ghi rõ là trạng thái nhận gần nhất. Không coi giá trị 843 ADC giữ trên màn hình là bằng chứng đang online. Watchdog của flow chuẩn thống nhất ngưỡng45 giây với interlock; bản runtime đang dùng giữ ngưỡng45 giây đã có.

Sau khắc phục IPv4 đã quan sát MQTT của Node-RED connected và telemetry mới. Ở lần kiểm tra sau đó, ESP32 ngừng gửi >100 giây và cả backend WebApp cũng OFFLINE; trường hợp này chặn nút điều khiển là đúng. Không bảo đảm phiên mô phỏng luôn có mạng. Bộ test hiện có 21 tests WebApp và 10 tests Node-RED đạt; production build đạt. Thay đổi này chưa commit/push.
