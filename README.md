# 🛡️ IOT-Safety-GasCheck

> **GasCheck V2 — Mô hình IoT phát hiện và cảnh báo rò rỉ khí gas, mô phỏng mở cửa sổ tự động**  
> Nhóm N19 · Đề tài 06 · Safety · **Thiết kế vật lý cập nhật: 17/10/2026**  
> 
> 🚀 **Dành cho thành viên nhóm:** Xem ngay **[HƯỚNG DẪN TRIỂN KHAI & SỬ DỤNG DỰ ÁN (QUICKSTART)](docs/TEAM_QUICKSTART.md)** để chạy thử Wokwi, MQTT và WebApp trong 5 phút!

## Mục lục

- [1. Tổng quan và phạm vi](#tong-quan)
- [2. Kiến trúc 4 tầng](#kien-truc)
- [3. Mô hình vật lý và BOM](#mo-hinh-vat-ly)
- [4. Nguyên lý hoạt động](#nguyen-ly)
- [5. Giao tiếp MQTT và ứng dụng](#mqtt)
- [6. Hướng dẫn cài đặt và sử dụng (Quick Start)](#cai-dat-su-dung)
- [7. Lộ trình và phân công](#lo-trinh)
- [8. Tài liệu và báo cáo](#tai-lieu)
- [9. Trạng thái triển khai](#trang-thai)
- [10. Giới hạn an toàn](#an-toan)

<a id="tong-quan"></a>
## 1. Tổng quan và phạm vi

Dự án xây dựng mô hình học tập dùng **MQ2** phát hiện tín hiệu liên quan khí gas, **ESP32** phân mức trạng thái và điều khiển **03 LED, buzzer, servo mở cửa sổ mini**. Thiết bị vẫn cảnh báo cục bộ ngay cả khi mất Wi-Fi/MQTT. Dữ liệu sau đó có thể đi qua **Wi-Fi → MQTT Broker → Node-RED → Dashboard/Telegram** để giám sát và thông báo từ xa.

**Bài toán thực tế:** rò rỉ có thể ở van, cổ bình, thân bình, ống dẫn, khớp nối hoặc thiết bị sử dụng gas. Do đó **không giả định đóng van là giải pháp cho mọi vị trí rò rỉ**. Servo của đồ án **chỉ mô phỏng mở cửa sổ nhỏ**, không điều khiển van gas.

> **Thay đổi so với thiết kế V1:** bỏ MQ135 khỏi cấu hình phần cứng hiện tại; bỏ quạt; bỏ relay không còn tải sử dụng; đổi servo từ mô phỏng van sang mô phỏng cửa sổ; dùng 3 LED cố định. Tên đề tài được giao ban đầu có cụm “& chất lượng không khí”; nhóm cần xác nhận với giảng viên về việc thu hẹp phạm vi nếu MQ135 là tiêu chí bắt buộc.

<a id="kien-truc"></a>
## 2. Kiến trúc IoT 4 tầng

```mermaid
flowchart LR
  subgraph L1["Tầng 1 — Sensing / Physical"]
    MQ2["MQ2 / nguồn tín hiệu giả lập"]
    ESP["ESP32: ADC, lọc, state machine, local alarm"]
    LED["3 LED: xanh / vàng / đỏ"]
    BUZ["Buzzer"]
    SV["Servo mở cửa sổ mini"]
    MQ2 --> ESP
    ESP --> LED
    ESP --> BUZ
    ESP --> SV
  end
  subgraph L2["Tầng 2 — Network"]
    WIFI["Wi-Fi"] --> BROKER["MQTT Broker"]
  end
  subgraph L3["Tầng 3 — Middleware"]
    NR["Node-RED: validation, log, rule, alert"]
  end
  subgraph L4["Tầng 4 — Application"]
    DB["Dashboard"]
    TG["Telegram Bot"]
  end
  ESP -->|"telemetry / event / status"| WIFI
  BROKER --> NR
  NR --> DB
  NR --> TG
  DB -->|"lệnh kiểm thử / yêu cầu reset"| NR
  NR -->|"publish cmd"| BROKER
  BROKER -->|"subscribe cmd"| ESP
```

**Safety rule cục bộ nằm ở ESP32**: đường truyền mạng không phải điều kiện để phát còi hoặc thay đổi LED. Node-RED và Dashboard không được gửi lệnh làm tắt cảnh báo nguy hiểm khi cảm biến vẫn báo mức nguy hiểm.

<a id="mo-hinh-vat-ly"></a>
## 3. Mô hình vật lý và BOM

```mermaid
flowchart TD
  MQ2["MQ2 (analog)"] -->|"ADC1 GPIO34"| ESP["ESP32 DevKit"]
  ESP -->|"GPIO25"| G["LED xanh + R 220–330Ω"]
  ESP -->|"GPIO26"| Y["LED vàng + R 220–330Ω"]
  ESP -->|"GPIO27"| R["LED đỏ + R 220–330Ω"]
  ESP -->|"GPIO23"| B["Buzzer qua mạch lái nếu cần"]
  ESP -->|"PWM GPIO18"| S["Servo SG90 → cửa sổ mini"]
  P["Nguồn 5V phù hợp"] --> TERM["Cọc đấu dây / vít ren"]
  TERM --> ESP
  TERM --> S
  TERM --> MQ2
```

| Thiết bị | Số lượng | Vai trò |
|---|---:|---|
| ESP32 DevKit | 1 | Xử lý và kết nối Wi-Fi/MQTT |
| MQ2 module | 1 | Đầu vào phát hiện khí gas/khói (không đo chính xác ppm nếu chưa hiệu chuẩn) |
| Servo mini (ví dụ SG90) | 1 | Mở cửa sổ **trong sa bàn** |
| Buzzer | 1 | Cảnh báo âm thanh |
| LED xanh, vàng, đỏ | 1 mỗi loại | Mức bình thường, cảnh báo, nguy hiểm |
| Điện trở LED 220–330Ω | 3 | Hạn dòng LED |
| Dây nối và cọc đấu dây vít ren | 1 bộ | Kết nối và phân phối nguồn gọn |
| Nguồn 5V đủ dòng / cáp USB | Theo mạch | Cấp nguồn phù hợp |
| Mạch chia áp bảo vệ ADC / mạch lái buzzer | Khi cần | Tương thích điện áp và dòng điện |

**Không sử dụng trong V2:** MQ135, quạt thông gió, relay và servo đóng van gas.

Sơ đồ GPIO là **đề xuất để triển khai**, chưa xác nhận trên mạch thật. Chi tiết nguồn, mass chung, giới hạn ADC 3,3V và kiểm tra mạch xem [Pinout V2](docs/wiring/Pinout_V2.md). Cọc đấu dây không tự động biến mạch điện thành thiết bị chống cháy nổ.

<a id="nguyen-ly"></a>
## 4. Nguyên lý hoạt động

| Trạng thái | Đèn báo | Buzzer | Servo cửa sổ (demo) |
|---|---|---|---|
| `NORMAL` | Xanh | Tắt | Đóng |
| `WARNING` | Vàng | Kêu ngắt quãng | Giữ vị trí đóng |
| `DANGER` | Đỏ | Kêu liên tục | Mở |
| `RECOVERY` | Vàng nhấp nháy | Theo chính sách cảnh báo chờ xác nhận | Giữ mở |
| `FAULT` | Đỏ nhấp nháy | Mẫu báo lỗi riêng | Không ra lệnh tự đóng khi đang cảnh báo |

- ESP32 đọc MQ2 qua ADC1, lọc nhiễu và so sánh **ngưỡng thử nghiệm**; ngưỡng ADC mô phỏng **không phải ngưỡng nồng độ gas an toàn thực tế**.
- Sử dụng hysteresis/debounce để tránh đảo trạng thái liên tục.
- Khi vào `DANGER`, ưu tiên còi và LED; servo mô phỏng mở cửa sổ mini. Khi tín hiệu giảm, vào `RECOVERY`; chỉ về `NORMAL` sau khi giá trị ổn định và có xác nhận/reset theo thiết kế.
- Mất Wi-Fi/MQTT: cảnh báo tại ESP32 vẫn hoạt động; gửi lại trạng thái mới khi mạng phục hồi.
- Lỗi cảm biến: hiển thị `FAULT`, không mặc định coi mất tín hiệu là an toàn.

<a id="mqtt"></a>
## 5. Giao tiếp MQTT và ứng dụng (kế hoạch)

| Topic | Hướng | Dữ liệu |
|---|---|---|
| `gascheck/n19/telemetry` | ESP32 → Broker | `gas_raw`, `state`, `window`, `buzzer` |
| `gascheck/n19/event` | ESP32 → Broker | Sự kiện chuyển trạng thái, cảnh báo |
| `gascheck/n19/status` | ESP32 → Broker | Online/offline, trạng thái đầu ra, lỗi |
| `gascheck/n19/cmd` | Node-RED → ESP32 | `REQUEST_RESET`, `TEST_ALARM` có kiểm tra điều kiện |

Payload mẫu:

```json
{
  "device_id": "n19-gascheck-01",
  "gas_raw": 1200,
  "state": "NORMAL",
  "window": "CLOSED",
  "buzzer": false,
  "led": "GREEN"
}
```

Các topic và lệnh đang ở mức **đặc tả**, đã được kiểm chứng hoạt động hoàn chỉnh qua MQTTX, Wokwi và WebApp.

<a id="cai-dat-su-dung"></a>
## 6. Hướng dẫn cài đặt và sử dụng (Quick Start)

> **💡 Lưu ý quan trọng cho cả nhóm:** Hệ thống sử dụng Public Cloud Broker (`broker.hivemq.com:1883`), do đó **hoàn toàn KHÔNG cần cài đặt hay chạy MQTT Server (như Mosquitto) trên máy tính cá nhân**. Mọi thành viên chỉ cần có kết nối Internet là có thể chạy Wokwi và WebApp đồng bộ tức thì!

Chi tiết đầy đủ xem thêm tại: **[docs/TEAM_QUICKSTART.md](docs/TEAM_QUICKSTART.md)**.

### Bước 1: Clone dự án về máy
```bash
git clone https://github.com/klongnguyen/IOT_Safety_GasCheck.git
cd IOT_Safety_GasCheck
```

### Bước 2: Chạy ESP32 mô phỏng trên Wokwi (Tầng 1 & Tầng 2)
1. Mở trình duyệt truy cập: [https://wokwi.com/projects/new/esp32](https://wokwi.com/projects/new/esp32).
2. **Nạp sơ đồ mạch:** Mở file [simulation/diagram.json](simulation/diagram.json), copy toàn bộ và dán đè vào tab `diagram.json` trên Wokwi.
3. **Thêm thư viện:** Vào tab **Library Manager** (biểu tượng cuốn sách) thêm 3 thư viện:
   ```text
   ESP32Servo
   PubSubClient
   ArduinoJson
   ```
4. **Nạp mã nguồn:** Mở file [simulation/sketch.ino](simulation/sketch.ino), copy toàn bộ và dán đè vào tab `sketch.ino`.
5. **Bấm Play:** Bấm nút **Start Simulation** màu xanh lá. Khi Serial Monitor in ra `[MQTT] Ket noi thanh cong!`, ESP32 ảo đã bắt đầu gửi dữ liệu cảm biến lên đám mây.

### Bước 3: Chạy giao diện Web Dashboard (Tầng 4)
1. Mở terminal tại thư mục dự án:
   ```bash
   cd webapp
   ```
2. Tạo file cấu hình môi trường `.env`:
   ```bash
   # Windows PowerShell:
   Copy-Item .env.example .env

   # Linux/macOS/Git Bash:
   cp .env.example .env
   ```
3. Cài đặt thư viện & chạy ứng dụng:
   ```bash
   npm install --legacy-peer-deps
   npm run dev
   ```
4. Mở trình duyệt truy cập: **`http://localhost:3000`**. Giao diện sẽ hiển thị ở chế độ **LIVE**, tự động nhận dữ liệu thời gian thực từ Wokwi mỗi 2 giây!

### Bước 4: (Tùy chọn) Soi gói tin qua MQTTX hoặc chạy Node-RED
- **MQTTX:** Kết nối tới `broker.hivemq.com:1883`, subscribe `gascheck/n19/#` để xem telemetry, hoặc publish `{"cmd": "REQUEST_RESET"}` vào `gascheck/n19/cmd`.
- **Node-RED:** Chạy `node-red` trên máy, import file [nodered/flows.json](nodered/flows.json), bấm Deploy và truy cập `http://localhost:1880/ui`.

### Kịch bản phối hợp Demo toàn diện (E2E Walkthrough)
1. **Trạng thái bình thường:** Để biến trở Wokwi ở mức thấp (`ADC < 1500`) ➔ LED Xanh sáng, Còi tắt, Cửa sổ đóng (0°), WebApp báo `NORMAL` an toàn.
2. **Sự cố rò rỉ:** Vặn biến trở Wokwi lên cao (`ADC >= 2500`) ➔ LED Đỏ sáng, Còi hú, **Servo tự MỞ CỬA SỔ 90°**, WebApp viền đỏ hú còi báo động (`DANGER`).
3. **Nồng độ giảm - Khóa an toàn:** Vặn biến trở Wokwi giảm xuống (`ADC < 1300`) ➔ ESP32 chuyển sang `RECOVERY`, LED Vàng nhấp nháy, **Cửa sổ VẪN MỞ 90°**, WebApp hiện nút màu vàng **[XÁC NHẬN AN TOÀN & ĐÓNG CỬA SỔ (RESET)]**.
4. **Khôi phục an toàn:** Bấm nút **[XÁC NHẬN AN TOÀN]** trên WebApp ➔ Lệnh gửi qua MQTT xuống ESP32, Servo **ĐÓNG CỬA SỔ về 0°**, hệ thống chuyển lại `NORMAL` màu xanh!

### ⚠️ Lưu ý tránh trùng kênh (Topic Collision) khi làm việc nhóm
- **Khi demo chung:** 1 bạn bật Wokwi phát dữ liệu, các bạn còn lại chỉ cần mở WebApp `http://localhost:3000` trên máy mình để cùng xem và điều khiển đồng bộ.
- **Khi mỗi bạn tự test độc lập tại nhà:** Mở `sketch.ino` và `webapp/.env`, đổi tiền tố topic thành tên mình (ví dụ `gascheck/n19_an/...`, `gascheck/n19_long/...`) để tránh dữ liệu bị gián đoạn.

<a id="lo-trinh"></a>
## 7. Lộ trình và phân công

| Tuần | Trọng tâm |
|---|---|
| 1 | Phân tích yêu cầu, kiến trúc, BOM; cập nhật thay đổi sang V2 |
| 2 | Simulation MQ2 → ESP32 → LED/buzzer/servo mở cửa sổ |
| 3 | Firmware: lọc, state machine, lỗi đầu vào, reset |
| 4 | Wi-Fi/MQTT, uplink/downlink, reconnect |
| 5 | Node-RED, log, automation |
| 6 | Dashboard và Telegram |
| 7 | Kiểm thử mất mạng, lỗi cảm biến, an toàn command |
| 8 | Tích hợp E2E |
| 9 | Test report, wiring, minh chứng |
| 10 | Demo và nghiệm thu |

| Thành viên | Phụ trách |
|---|---|
| Trình Quốc An | Sensing / Embedded — mạch, MQ2, servo cửa sổ, LED, buzzer, firmware |
| Nguyễn Kim Long | Network / Middleware — MQTT, Node-RED, tích hợp |
| Nguyễn Long Vỹ | Application / Automation — Dashboard, Telegram, QA |

<a id="tai-lieu"></a>
## 8. Tài liệu, Báo cáo & Deliverables

| Hạng mục | Đường dẫn | Nội dung & Vai trò |
|---|---|---|
| **Hướng dẫn nhanh cho nhóm** | [docs/TEAM_QUICKSTART.md](docs/TEAM_QUICKSTART.md) | **Cẩm nang chạy E2E Wokwi, MQTT, WebApp trong 5 phút** |
| **Báo cáo Tuần 1** | [Baocaodoan_Tuan01.md](Bao%20cao%20hang%20tuan/Baocaodoan_Tuan01.md) | Phân tích bài toán, Use cases, BOM, Sơ đồ 4 tầng, Phân công nhóm |
| **Báo cáo Tuần 2** | [Baocaodoan_Tuan02.md](Bao%20cao%20hang%20tuan/Baocaodoan_Tuan02.md) | **Milestone M1**: Simulation Tầng 1 (Sensing/Physical), Sơ đồ nối dây, Ma trận test |
| **Báo cáo Tuần 3** | [Baocaodoan_Tuan03.md](Bao%20cao%20hang%20tuan/Baocaodoan_Tuan03.md) | Firmware & Embedded logic: Bộ lọc MA 10 mẫu, FSM 5 trạng thái, Hysteresis, Safety Interlock |
| **Báo cáo Tuần 4** | [Baocaodoan_Tuan04.md](Bao%20cao%20hang%20tuan/Baocaodoan_Tuan04.md) | **Milestone M2**: Connected Device, Chứng minh Uplink & Downlink qua MQTT, Log hai chiều |
| **Báo cáo Tuần 5** | [Baocaodoan_Tuan05.md](Bao%20cao%20hang%20tuan/Baocaodoan_Tuan05.md) | Tầng 3 Middleware: Node-RED flows, 4 Automation Rules, Event History, Downlink Dispatcher |
| **Mô phỏng Wokwi** | [simulation/](simulation/) | [diagram.json](simulation/diagram.json), [sketch.ino](simulation/sketch.ino), [Hướng dẫn chạy](simulation/README.md) |
| **Mã nguồn ESP32** | [firmware/](firmware/) | PlatformIO project: [config.h](firmware/include/config.h), [state_machine.h](firmware/include/state_machine.h), [main.cpp](firmware/src/main.cpp) |
| **Ứng dụng Web Dashboard** | [webapp/](webapp/) | Full-stack React + Express + MQTT Live Dashboard, [Hướng dẫn chạy](webapp/README.md) |
| **Đặc tả MQTT** | [docs/MQTT_Topic_Map.md](docs/MQTT_Topic_Map.md) | Bản đồ Topic, QoS, JSON Schema cho Telemetry, Event, Status, Command |
| **Công cụ MQTTX** | [mqttx/](mqttx/) | [Kịch bản mẫu](mqttx/mqttx_scenario.json), [Hướng dẫn thao tác tay chi tiết](mqttx/README.md) |
| **Middleware Node-RED**| [nodered/](nodered/) | [flows.json](nodered/flows.json) (31 nodes), [Hướng dẫn cài đặt & Dashboard](nodered/README.md) |
| **Kiến trúc V2** | [docs/KienTrucVatLy_GasCheck_V2.md](docs/KienTrucVatLy_GasCheck_V2.md) | Đặc tả thiết kế hiện hành |
| **Sơ đồ chân Pinout** | [docs/wiring/Pinout_V2.md](docs/wiring/Pinout_V2.md) | GPIO, nguồn và lưu ý điện áp ADC |

<a id="trang-thai"></a>
## 9. Trạng thái triển khai

- [x] **Tuần 1:** Chốt kiến trúc 4 tầng, Use Case, BOM dự kiến và phân công nhóm.
- [x] **Tuần 2 (Milestone M1):** Dựng circuit Wokwi đầy đủ (ESP32, biến trở gas MQ2, 3 LED, buzzer, servo cửa sổ), sensor/actuator chạy đúng yêu cầu.
- [x] **Tuần 3:** Firmware hoàn chỉnh với lọc nhiễu trung bình động, FSM 5 trạng thái, Hysteresis, Safety Latch, Serial JSON logging.
- [x] **Tuần 4 (Milestone M2):** Tầng 2 Network, chứng minh Uplink (Telemetry/Event) và Downlink (Command/Interlock) qua MQTT, kiểm thử với MQTTX.
- [x] **Tuần 5:** Tầng 3 Middleware Node-RED, import flow 31 nodes, 4 Automation Rules, lưu trữ nhật ký sự kiện và Dashboard giám sát trực quan.
- [x] **Tuần 6 (Sớm):** Hoàn thiện Tầng 4 (Application Platform Full-Stack React WebApp tích hợp MQTT Live).
- [x] **Cập nhật 05/12:** thống nhất ngưỡng giữa ESP32, Node-RED, WebApp (WARNING 1500, DANGER 2500, Reset < 1300 khi RECOVERY); bật phát hiện `FAULT` (ADC ≤ 25 quá 2 s); heartbeat status 30 s; sửa lỗi biên dịch firmware PlatformIO; Node-RED thêm Rule 5 gửi cảnh báo lên Dashboard và Telegram (cần đặt `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, xem [nodered/README.md](nodered/README.md)).
- [ ] **Tuần 7:** Kiểm thử tình huống bất thường (mất mạng, sensor rail, ngắt nguồn, lệnh nguy hiểm).
- [ ] **Tuần 8:** Tích hợp End-to-End toàn diện.
- [ ] **Tuần 9:** Báo cáo tổng kết, video demo và tối ưu hệ thống.
- [ ] **Tuần 10:** Nghiệm thu chung cuộc đề tài.

<a id="an-toan"></a>
## 10. Giới hạn an toàn

> **Prototype phục vụ học tập, KHÔNG phải hệ thống bảo vệ an toàn gas đã chứng nhận.** Không dùng khí gas thật để tạo tình huống rò rỉ khi demo; dùng potentiometer hoặc tín hiệu giả lập. MQ2/ESP32, buzzer, servo, cọc đấu dây tự lắp không được xem là thiết bị an toàn trong môi trường có khí dễ cháy. Servo motor có thể là nguồn đánh lửa; cơ cấu mở cửa sổ bằng servo chỉ phù hợp cho sa bàn không có gas thật. Trong một hệ thống thực tế cần giải pháp phát hiện và ứng phó được đánh giá/chứng nhận phù hợp, không được mặc định bật động cơ hay đóng/ngắt điện khi có rò rỉ.

**Phương pháp triển khai:** Simulation-First → Local Logic → MQTT/Node-RED → Application → E2E Testing.


