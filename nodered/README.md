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
   - Theo dõi nếu gas duy trì mức nguy hiểm `DANGER >= 2500` theo thời gian quan sát từ 20 giây trở lên, nhắc lại mỗi 60 giây (không đếm số gói), Node-RED tự động kích hoạt cảnh báo leo thang cấp độ 2 (`CRITICAL`) và chuyển sang Rule 5 để hiện toast trên Dashboard và gửi Telegram.
2. **Automation Rule 2 (Safety Interlock Reset Dispatcher - Chứng minh Middleware có xử lý):**
   - Khi người dùng bấm nút Reset trên Dashboard, Node-RED **không chuyển tiếp mù quáng** mà kiểm tra an toàn trước:
     - Nếu trạng thái **khác** `RECOVERY` hoặc `Gas >= 1300`: Node-RED **CHẶN LẠI NGAY LẬP TỨC**, ghi cảnh báo từ chối vào nhật ký và không gửi gói tin xuống thiết bị (cùng điều kiện với `attemptReset()` trên ESP32).
     - Nếu `Gas < 1300` và trạng thái là `RECOVERY`: Node-RED cho phép phát lệnh `{"cmd": "REQUEST_RESET"}` xuống `gascheck/n19/cmd`.
3. **Automation Rule 3 (Test Alarm Dispatcher):**
   - Bấm nút test còi từ xa, tự động phát lệnh `{"cmd": "TEST_ALARM"}` xuống ESP32.
4. **Automation Rule 4 (Heartbeat & Network Watchdog Scheduler):**
   - Bộ đếm thời gian kích hoạt mỗi 5 giây kiểm tra thời điểm nhận telemetry gần nhất. Nếu quá 45 giây không có tín hiệu, phát cảnh báo `DEVICE_OFFLINE` (chỉ gửi 1 lần khi chuyển sang offline, báo lại khi online).
5. **Rule 5 (Thông báo Dashboard và Telegram):**
   - Nhận từ event và telemetry mới để không bỏ lỡ sự cố khi Node-RED khởi động giữa DANGER; loại retained/sai thiết bị và event cũ hơn telemetry.
   - Các loại tin đều bằng tiếng Việt có dấu, ADC đúng đơn vị, giờ Việt Nam. RECOVERY không có nghĩa đã hết rò rỉ; thông báo reset chỉ khi có phản hồi ACCEPTED từ ESP32, không tự mở van.
   - Hàng chờ Telegram tối đa 10 tin, một yêu cầu HTTP tại một thời điểm, retry tối đa 2 lần cho lỗi mạng/5xx/429. Tôn trọng retry_after cho toàn bộ chat; không gửi lại DANGER/offline lỗi thời sau khi đã recovery/online.
   - Chỉ đánh dấu đã gửi khi Telegram trả ok:true và message_id. Thiếu cấu hình/lỗi quyền/lỗi mạng hiển thị ở trạng thái node và dòng Telegram trên dashboard Node-RED; Debug chỉ nhận kết quả đã lọc secret.
6. **Kiểm tra định dạng telemetry:** node xử lý bỏ gói tin thiếu `gas_filtered`, `state` hoặc có ADC ngoài 0–4095 và ghi cảnh báo `INVALID_TELEMETRY`.

---

## 5. Trải nghiệm Giao diện Dashboard

1. Mở tab mới trên trình duyệt và truy cập: [http://127.0.0.1:1880/ui](http://127.0.0.1:1880/ui)
2. Bạn sẽ thấy một Dashboard chuyên nghiệp với:
   - **Đồng hồ đo Gauge:** Kim đo nồng độ gas từ 0 đến 4095 với 3 dải màu Xanh (<1500), Vàng (1500–2500), Đỏ (>2500).
   - **Card trạng thái:** Hiển thị thời gian thực State (`NORMAL`, `WARNING`, `DANGER`), lệnh van gas (`CLOSED`/`OPEN`), Còi (`ON`/`OFF`).
   - **Nút điều khiển:** Nút "🔄 YÊU CẦU RESET HỆ THỐNG" và "🔔 TEST CÒI BÁO ĐỘNG (2s)".
   - **Bảng lịch sử sự kiện:** Cập nhật tức thì các biến cố của hệ thống theo thời gian thực.

---

## 6. Chụp bằng chứng cho Báo cáo Tuần 5
Để hoàn thành báo cáo Tuần 5:
1. Chụp ảnh màn hình toàn bộ Flow trên Node-RED Editor (`http://127.0.0.1:1880`).
2. Chụp ảnh màn hình Dashboard (`http://127.0.0.1:1880/ui`) khi gas đang thay đổi.
3. Chụp ảnh cột Debug bên phải hiển thị Rule 1 (Escalation) hoặc Rule 2 (Chặn reset khi gas cao).
## Cập nhật nghiệp vụ 12/12/2026

Flow dùng **HiveMQ Cloud** (TLS 8883, user/pass) và topic cũ; chạy bằng `nodered/start-nodered.ps1` (xem `docs/TEAM_QUICKSTART.md`). UI cơ cấu nay hiển thị **van gas, quạt và MQ135 ADC**. MQ2 báo khi vào mức cảnh báo và khi tự giảm dưới 1300 ADC. MQ135 báo phục hồi dưới 1800 ADC. Hai cảm biến được theo dõi riêng. DANGER gửi cảnh báo khẩn; MQ135 POOR gửi AIR_POOR; gas còn nguy hiểm sau đóng van gửi cảnh báo kéo dài sau ít nhất 20 giây quan sát DANGER, nhắc lại sau khoảng 60 giây. Không tự giả định đã hết rò.

Telegram dùng biến môi trường của **tiến trình Node-RED**, không phải .env của WebApp:

```powershell
$env:TELEGRAM_BOT_TOKEN='<bot token của bạn>'
$env:TELEGRAM_CHAT_ID='<chat id của bạn>'
node-red
```

Mở chat với bot và nhấn Start trước khi thử. Import flows.json, Deploy rồi chạy Wokwi, tăng MQ2 qua 2500 ADC. Kiểm tra node debug Telegram và tin nhắn trong chat. Không gửi token lên repository. Chưa có token/chat ID thì flow vẫn hiển thị Dashboard, không gửi Telegram.

Kiểm thử logic không cần bot thật: `node --test tests/nodered.test.mjs` từ repo root. Kiểm thử này không chứng minh Telegram đã nhận được tin hoặc Node-RED đã Deploy. Nếu sửa generator, tái tạo flow bằng `python nodered/generate_flows.py` từ repo root.
## Phản hồi hai nút điều khiển — cập nhật 12/12/2026

Cả Reset và Test còi đi qua một bộ điều phối lệnh. Dashboard có dòng Kết quả lệnh và thông báo nổi: đang gửi/chờ ESP32, chấp nhận/từ chối, hoặc timeout 30 giây. Gửi MQTT không được coi là ESP32 đã xác nhận.

Reset chỉ gửi khi telemetry còn mới (<45 giây), trạng thái RECOVERY, MQ2 raw/filtered trong (25,1300), MQ135 có trạng thái NORMAL. Lệnh thử còi được chặn khi đang DANGER hoặc chưa có dữ liệu mới. Reset không mở lại van.

- `python nodered/generate_flows.py` tạo flow chuẩn từ source, đọc các function trong `nodered/functions/`.
- `node --test tests/nodered*.test.mjs`: kiểm thử điều khiển, cảnh báo, định dạng và gửi lại Telegram (mock API).
- `python nodered/deploy_command_feedback.py`: cập nhật riêng các node điều khiển/phản hồi vào Node-RED local cổng1880, có backup ở E:/CodexBuildCache/nodered và kiểm tra revision để tránh ghi đè thay đổi đồng thời. Không thay thế các flow/broker/Telegram khác.

**Kết quả lịch sử trước cập nhật request_id:** Đã Deploy bản vá vào runtime local và thử nút Test còi: quan sát MQTT nhận TEST_ALARM, ESP32 trả EXECUTING và telemetry buzzer=true rồi false. Chưa đánh giá âm thanh loa thực tế. Đối chiếu phản hồi theo device+command; firmware chưa echo request_id nên không phân biệt tuyệt đối phản hồi cũ bị trễ nhưng cùng loại lệnh. Retained event bị bỏ qua.
Lần thử Reset trên Dashboard trong lượt này đã hiện timeout; chưa nhận phản hồi xác nhận nên không khẳng định reset thực tế thành công. Khi kết nối MQTT chập chờn, cần thử lại sau khi Wokwi có telemetry mới.
## Kết nối HiveMQ Cloud sau khi tích hợp

Flow hiện hành dùng `wittytawny-b506545c.a01.euc1.aws.hivemq.cloud:8883`, TLS và user `gascheck_n19`. Client ID để trống để Node-RED tự sinh ID riêng. Không dùng địa chỉ IP public tạm thời của phiên cũ: TLS cần hostname Cloud.

1. Copy `nodered/.env.example` thành `nodered/.env`, điền `HIVEMQ_PASS`; Telegram là tùy chọn.
2. Dừng riêng Node-RED cũ nếu đang dùng cổng 1880, giữ WebApp 3000 chạy.
3. Từ repo root chạy `./nodered/start-nodered.ps1`. Script nạp cấu hình riêng, ghi credential local và mở flow của repository. `start-node-red.ps1` là alias của cùng script.

Launcher giữ ưu tiên IPv4 trong tiến trình con, kiểm tra cổng 1880 để không chạy trùng và giữ biến Telegram hiện có nếu `.env` không ghi đè. Script không tự dừng bất kỳ tiến trình nào.

Các kết quả thử trên broker public trước đây chỉ là lịch sử. Phiên Cloud cần xác minh lại end-to-end sau khi điền mật khẩu. Web vẫn hiển thị cảnh báo khẩn theo trạng thái hiện tại DANGER/FAULT; kết quả lệnh hoàn tất tự ẩn sau 10 giây.


Phản hồi lệnh hiện được đối chiếu thêm `request_id` và `requested_at`. Chờ 30 giây; nếu timeout, phản hồi muộn đúng mã được cập nhật trong 120 giây kể từ lúc gửi, miễn chưa bắt đầu lệnh khác. Firmware cũ thiếu mã không được dùng để xác nhận muộn.


## Telegram hiện hành — cấu hình, chẩn đoán và gửi thử

1. Mở @BotFather → `/mybots` → chọn đúng bot → API Token; điền `TELEGRAM_BOT_TOKEN` trong `nodered/.env`.
2. Mở chat riêng với đúng bot và gửi `/start` hoặc một tin nhắn. Bot không trả lời là bình thường: dự án chỉ gửi cảnh báo, không có phần trả lời hội thoại.
3. Từ repo root chạy `./nodered/check-telegram.ps1 -DiscoverChat`, lấy Chat ID rồi điền `TELEGRAM_CHAT_ID`. Không đưa token vào URL trình duyệt/log/git.
4. `./nodered/check-telegram.ps1` chỉ gọi getMe/getChat, không gửi tin. Thêm `-SendTest` khi chủ động muốn gửi một tin kiểm tra kết nối.
5. Dừng riêng Node-RED cũ và chạy `./nodered/start-nodered.ps1`. Không cần dừng web 3000. `.env` rỗng không xóa biến hợp lệ từ môi trường cha; dùng `TELEGRAM_ENABLED=false` để tắt chủ động.
6. Trong editor Node-RED, bấm inject **Gửi 1 tin KIỂM TRA Telegram** để thử đúng pipeline. Đọc dòng Telegram trên `/ui/`: “Đang gửi”, “Đã gửi”, “Gửi thất bại” hoặc “Chưa cấu hình”. Không chỉ nhìn Debug HTTP 200: cần API ok:true.

`python nodered/prepare_telegram_runtime.py` lấy snapshot runtime và chuẩn bị bản có backup ở E:/CodexBuildCache/nodered/telegram-runtime, giữ các node ngoài dự án, broker/TLS; áp dụng bố cục của source cho các node GasCheck. Script chỉ chuẩn bị, không dừng tiến trình, không gửi tin. Nó điền biến local `NODERED_FLOW_FILE` để launcher dùng đúng runtime đã bảo toàn. Chạy generator trước khi chuẩn bị; nếu có sửa source sau đó cần chuẩn bị/deploy lại. Trước khi khởi động lại, bảo đảm không có người khác đang Deploy cùng lúc.

Mẫu tin gồm tiêu đề tiếng Việt, thiết bị, MQ2 raw/filtered và MQ135 nếu có, lệnh van/quạt, mô tả còi và giờ nhận tại Node-RED (Asia/Ho_Chi_Minh). Thiếu dữ liệu ghi rõ, không gán 0 hay NORMAL. Lệnh van đóng chỉ là mô phỏng, chưa có cảm biến xác nhận cơ khí.

Chống trùng theo thiết bị/loại/vòng sự cố; cooldown toast độc lập với trạng thái gửi Telegram. Một lần DANGER mới sau RECOVERY vẫn được cảnh báo ngay. Tin retry có thể bị bỏ nếu đã lỗi thời; timeout HTTP vẫn có khả năng đã gửi đến Telegram nên không bảo đảm đúng một lần tuyệt đối.


## Nội dung Telegram dành cho người dùng thông thường

Mặc định tin chỉ gồm: chuyện gì đang xảy ra, tên khu vực, hành động hệ thống đã yêu cầu (nếu có thông tin), điều cần lưu ý và thời gian. Không hiển thị ESP32, telemetry, MQTT, mã cảm biến, ADC, mã thiết bị hoặc mã sự kiện. Tin lỗi cảm biến/mất kết nối cũng dùng lời dễ hiểu; phần chẩn đoán dành cho người kiểm tra lỗi.

- `TELEGRAM_DEBUG=false` (mặc định): mẫu thân thiện, không có số đo/mã kỹ thuật.
- `TELEGRAM_DEBUG=true`: thêm mục **Chi tiết chẩn đoán** bên dưới tin, gồm mã sự kiện, thiết bị, số đo và trạng thái. Chỉ bật khi cần kiểm tra lỗi.
- `TELEGRAM_LOCATION="Bếp gia đình"`: tên khu vực hiển thị thay cho mã thiết bị, có thể đổi thành “Bếp tầng 1” hoặc tên phù hợp.

Sau khi đổi biến môi trường, chạy lại launcher Node-RED để nạp cấu hình. Không cần bật debug để nhận cảnh báo lỗi: các tin lỗi vẫn được gửi bình thường bằng ngôn ngữ dễ hiểu.


## Bố cục trình biên tập bằng tiếng Việt

Flow chia thành 6 khu đánh số: (1) số liệu cảm biến và hiển thị; (2) sự kiện và nhật ký; (3) điều khiển và phản hồi; (4) giám sát kết nối; (5) nội dung và phân phối cảnh báo; (6) gửi Telegram và kiểm tra kết quả. Đọc trái sang phải trong mỗi khu. Các nút mũi tên có cùng tên là liên kết giữa các khu, thay cho dây chạy dài qua toàn sơ đồ; nhấp đúp để xem nơi đến/đi.

Tên node, nhóm, nút và trạng thái do GasCheck quản lý được Việt hóa. Bảng nhật ký hiển thị mô tả tiếng Việt; bản tin gốc giữ trong node “Xem sự kiện nhận được” ở bảng chẩn đoán của editor. Topic/mã lệnh/giá trị giao thức không đổi. Các nút/menu/trạng thái tích hợp của Node-RED (như Deploy, inject, connected) theo gói ngôn ngữ của bộ cài; bản hiện tại không có locale tiếng Việt.

`nodered/layout_vi.py` là nơi quản lý tên và tọa độ. Sau khi sửa, chạy `python nodered/generate_flows.py`, rồi kiểm tra `node --test tests/nodered*.test.mjs`. Hai node cũ không được sử dụng đã bỏ khỏi flow chuẩn. Script prepare runtime giữ lại node ngoài dự án và broker/TLS, đưa nhóm/nút liên kết của source vào runtime. Script vá phản hồi lệnh cũ kiểm tra topology trước khi cập nhật để không thêm đường phản hồi trùng.

Bảng nhật ký ở dashboard là nhóm riêng rộng 18 ô, nằm dưới ba nhóm giám sát/điều khiển. Bố cục lưới tách hàng nhật ký khỏi cơ chế tự lấp khoảng trống; màn hình nhỏ chuyển còn hai hoặc một cột. Bảng cuộn dọc và tự xuống dòng nội dung dài.
