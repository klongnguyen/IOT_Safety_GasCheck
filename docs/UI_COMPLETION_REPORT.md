# Báo cáo hoàn thiện WebApp GasCheck — 12/12/2026

## Thay đổi chính

- Giữ React/Three.js, màu cyan/slate, typography và light/dark mode. Dashboard theo thứ tự: header kết nối/nguồn → cảnh báo → trạng thái → 3D → hai gauge → cơ cấu → biểu đồ → workbench DEMO.
- Gauge MQ135 độc lập: ADC 0–4095, NORMAL/POOR từ telemetry, ngưỡng 2000/1800, chú thích biến trở và thống kê trên dữ liệu đã lưu. Giá trị thiếu không bị thay bằng 0.
- Quạt có card riêng, biểu tượng quay khi ON, UNKNOWN khi dữ liệu cũ/thiếu; GPIO19/LED xanh dương Wokwi được ghi rõ.
- Biểu đồ MQ2/MQ135/cả hai, chọn khoảng thời gian, phóng to, đường ngưỡng; khoảng trống air_raw giữ trống. Trang Giám sát môi trường, Thiết bị, Cảnh báo, Lịch sử/CSV và Cài đặt được cập nhật.
- DEMO có hai slider độc lập, 8 preset, diễn tập và phiên mới. Van chỉ mở lại khi bắt đầu phiên mô phỏng mới; reset cảnh báo vẫn giữ đóng. LIVE không có workbench và không nhận API tạo dữ liệu DEMO.
- Backend giữ riêng trạng thái LIVE/DEMO, lưu telemetry LIVE kể cả khi đang xem DEMO; lịch sử, cảnh báo, CSV và thông báo trình duyệt phân nguồn. Đồng bộ đổi mode từ nhiều trình duyệt cũng làm mới lịch sử.
- Lệnh LIVE hiển thị PENDING và chờ MQTT thực: ACCEPTED/EXECUTING → ACK, REJECTED → từ chối; timeout 10 giây. Chặn dữ liệu cũ, offline, sai device và command, retained event. Không tự sửa telemetry theo phản hồi reset.
- MQTT status hỗ trợ cả chuỗi online/offline và online boolean. IP/RSSI/RAM/uptime không có dữ liệu thì null/N/A, không hardcode thông số thiết bị.
- Sa bàn nối bình → Servo van → dây gas → bếp, bổ sung MQ135 dạng board/can/biến trở và quạt có cánh quay. Linh kiện có nhãn, preset camera và inspector. Camera nhìn toàn cảnh desktop/mobile, trạng thái UNKNOWN không bị biến thành CLOSED.

## Đã loại bỏ

- Dòng MQ135/quạt ghép tạm ở Dashboard; nút NORMAL/WARNING/DANGER và diễn tập trùng quanh 3D.
- Nút chuyển mode ngoài header; workbench và mọi thao tác tạo kịch bản trong LIVE; thao tác click bình gas tự chuyển DEMO.
- Nút Mở 3D Studio trùng sidebar; cơ cấu/dây truyền động/mô tả cửa sổ tự động cũ.
- ACK giả từ validation, metadata thiết bị giả, nhãn EMA áp lên dữ liệu SMA của ESP32 và cách gọi ADC là nồng độ.

## Kiểm thử thực hiện trong lượt này

- TypeScript check đạt.
- 19 unit tests đạt: 6 backend và 13 shared/core. Bao gồm pending/matching ACK/rejected/timeout/retained, offline/stale, source isolation, status string/boolean, giữ nguyên MQ135 status theo telemetry, chốt van và cấu hình số hợp lệ.
- API smoke 12 bước đạt: bình thường, POOR, slider độc lập, danger, gas kéo dài, recovery latch, reset giữ đóng, filtered vẫn nguy hiểm, offline display, phiên mới, lịch sử nguồn và LIVE từ chối DEMO.
- Production build đạt; còn cảnh báo Vite config native/__dirname và bundle khoảng 1 MB.
- 4 kiểm thử function Node-RED đạt; đây là test logic, không phải Deploy runtime.
- Đã mở 7 trang trong trình duyệt desktop 1440×1000 và mobile 390×844, light/dark. Không ghi nhận console error. Đã sửa tràn bộ lọc trang Cảnh báo/Lịch sử và kiểm tra lại hai theme; không còn tràn ngang ngoài vùng cuộn bảng chủ động.
- Kiểm tra LIVE ẩn workbench, DEMO hiện 2 slider, không có bộ nút kịch bản trùng; console còn cảnh báo Three.Clock/shadow-map của Three.js hiện có.
- Rà source frontend/backend/Node-RED không còn nội dung cửa sổ cũ hiển thị cho người dùng; alias window trong MQTT được giữ để tương thích.

## Bảo toàn và giới hạn

- Không sửa firmware/diagram.json hoặc ngưỡng firmware trong lượt này. Giữ mq2:AOUT, attrs gas:0.1 và đồng bộ bản đó sang simulation/diagram.json. Không đổi HiveMQ, topic, xác thực hoặc TLS.
- Người dùng đã xác nhận Wokwi → HiveMQ → WebApp và REQUEST_RESET → ESP32 hoạt động trước lượt sửa này. Lượt này không tự chạy lại Wokwi/Node-RED/Telegram end-to-end; không suy ra từ unit tests rằng thiết bị đã ACK thực tế.
- Firmware chưa echo request_id. Backend chỉ cho một lệnh chờ, đối chiếu device+command trong 10 giây, bỏ retained event; vẫn không thể phân biệt tuyệt đối một phản hồi cũ bị trễ nhưng trùng device/command. Bổ sung correlation ID sẽ cần một thay đổi firmware riêng.
- Không có cảm biến phản hồi vị trí van. Trạng thái valve/servo là lệnh mô phỏng; đóng van không bảo đảm dừng rò tại thân bình/chính van. NORMAL chỉ nghĩa tín hiệu dưới ngưỡng mô phỏng.
- Dữ liệu lịch sử thiếu MQ135 không được lấp giả. Chưa có bài thử hiệu năng nhiều giờ hay kiểm tra mọi kích thước thiết bị.
- Toàn bộ cơ cấu chỉ dùng mô phỏng học tập, ADC không phải ppm/AQI. Không commit, push hoặc merge trong lượt này.

## Chạy lại

Từ webapp/: npm run lint, npm test, npm run build, npm run dev.

Từ repo root khi server chạy: node tests/api-smoke.mjs; node --test tests/nodered.test.mjs.

API mới: POST /api/demo/air-adc với {"adc":2600}; POST /api/demo/new-session. Hai route chỉ chạy khi mode DEMO. GET /api/history?mode=LIVE hoặc DEMO trả riêng từng nguồn.
