# Telegram tiếng Việt và khôi phục gửi cảnh báo — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Khôi phục thông báo Telegram trên HiveMQ Cloud, nội dung tiếng Việt có dấu, rõ trạng thái, nhìn thấy lỗi gửi và không bỏ cảnh báo do chống spam sai.

**Architecture:** ESP32 → HiveMQ Cloud → Node-RED → Telegram. Giữ Node-RED là nơi gửi Telegram; web không gửi thêm một bản. Tách chuẩn hóa cảnh báo, định dạng tin và xử lý kết quả gửi bằng các function nhỏ, được generator đưa vào flows.json. Giữ nguyên firmware an toàn, chốt van, giao diện web và MQTT topic.

**Tech Stack:** Node-RED đang dùng, function JavaScript, Telegram Bot API HTTPS/JSON UTF-8, PowerShell launcher, node:test.

**Spec:** Yêu cầu người dùng trong chat: lập plan sửa Telegram đang không thông báo, đổi nội dung sang tiếng Việt có dấu, rõ ràng. Đối chiếu README.md, docs/MQTT_Topic_Map.md và nodered/README.md hiện hành.

## Bằng chứng và giới hạn điều tra

- Baseline `fix/core-safety` tại e2a3d7d; chưa chỉnh source khi lập plan này.
- `nodered/.env` tồn tại nhưng TELEGRAM_BOT_TOKEN và TELEGRAM_CHAT_ID đều trống. Không đọc/in giá trị secret ra báo cáo.
- Launcher nạp `.env` vào môi trường tiến trình; dispatcher không tạo request Telegram khi thiếu token/chat ID. Đây là nguyên nhân cấu hình tìm thấy, chưa đọc được env của tiến trình đang chạy để kết luận đó là nguyên nhân duy nhất.
- Node-RED cổng 1880 truy cập được, các node alert → dispatcher → HTTP request vẫn tồn tại và được nối. Chưa khẳng định MQTT hiện có telemetry mới chỉ từ việc editor truy cập được.
- Các mẫu GAS_DANGER, GAS_RECOVERY, AIR_POOR, SENSOR_FAULT, offline/online và cảnh báo kéo dài đang không dấu; tiêu đề dùng mã kỹ thuật.
- Dispatcher ghi thời điểm chống spam trước khi gửi, chặn cùng loại trong 60 giây. HTTP response chỉ ra Debug, chưa phân biệt Telegram `ok:true` với lỗi HTTP/API, chưa có xử lý thất bại rõ ràng.
- Cảnh báo DANGER phụ thuộc event chuyển trạng thái. Nếu Node-RED khởi động khi ESP32 đã DANGER, có thể không nhận lại event cũ dù telemetry mới đang nguy hiểm.
- Cảnh báo kéo dài đang đếm gói; telemetry vừa đổi từ 2 giây xuống 1 giây và có gói tức thời, nên cách đếm không còn biểu thị thời gian ổn định.
- Chưa gọi Telegram hay gửi tin nhắn trong lượt lập kế hoạch. Không có token hợp lệ để xác minh bot/chat.

## Ràng buộc

- Giữ HiveMQ Cloud, TLS 8883, xác thực và hệ thống topic hiện tại; không đổi broker.
- Không tự suy diễn đóng van cơ khí thành công, hết rò rỉ, ppm hoặc AQI từ ADC. Không đổi điều kiện reset/chốt van.
- Không hardcode/in token, URL chứa token hoặc chat ID trong log/Debug/commit. Giữ ba file secret local được gitignore.
- Giữ lịch sử/flow tùy chỉnh và credential của runtime. Không thay toàn bộ flow một cách mù quáng; không tự dừng web 3000.
- Kế hoạch không bao gồm merge main; commit/push theo yêu cầu khi triển khai.

## Task 1 — Chẩn đoán cấu hình và đường truyền trước khi sửa nghiệp vụ

**Files:** nodered/start-nodered.ps1, nodered/.env.example, nodered/README.md; thêm nodered/check-telegram.ps1.

- [x] Thêm kiểm tra biến thiếu/rỗng/placeholder và chỉ báo trạng thái cấu hình, không hiện secret. `.env` có giá trị rỗng không được âm thầm xóa biến hợp lệ đã cung cấp từ môi trường cha; thông báo rõ nguồn cấu hình, vẫn có cách tắt Telegram chủ động.
- [x] Script chẩn đoán đọc cùng quy tắc cấu hình với launcher. Mặc định chỉ đọc: kiểm tra DNS/HTTPS, getMe và getChat khi có đủ cấu hình. Không tự gửi sendMessage hoặc getUpdates để tiêu thụ cập nhật.
- [x] Trả thông báo tiếng Việt phân biệt thiếu token, token không hợp lệ, không truy cập được chat/quyền bot, DNS/TLS/timeout. Với lỗi bot bị chặn, hướng dẫn mở chat và nhấn /start nếu phù hợp, không yêu cầu tạo lại bot ngay.
- [x] Kiểm tra runtime Cloud có telemetry mới, đúng device/topic, node không bị disable và flow đang deploy. Không coi giá trị cũ trên dashboard là bằng chứng MQTT đang chạy.
- [x] Kiểm thử cấu hình đầy đủ/thiếu/rỗng và bảo đảm đầu ra không chứa token. Chỉ xác minh API thật sau khi người dùng điền token/chat ID vào nodered/.env; không đưa secret vào file kế hoạch.

**Done:** Biết điểm hỏng là cấu hình, Cloud/telemetry, quyền bot/chat hay HTTP Telegram; có cách kiểm tra lại mà không phát tin ngoài ý muốn.

## Task 2 — Tin nhắn tiếng Việt có dấu và dữ liệu nhất quán

**Files:** thêm nodered/functions/telegram_formatter.js; chỉnh nodered/generate_flows.py; tái tạo nodered/flows.json; thêm tests/nodered-telegram.test.mjs.

- [x] Viết test mẫu tin trước, chạy để thấy lỗi với nội dung cũ.
- [x] Chuẩn hóa dữ liệu cảnh báo thành object có event code nội bộ, tiêu đề tiếng Việt, thiết bị, thời điểm, dữ liệu MQ2 raw/filtered nếu có, MQ135, trạng thái điều khiển van/quạt và chất lượng kết nối. Thiếu dữ liệu ghi “chưa có dữ liệu”, không gán 0/NORMAL.
- [x] Định dạng UTF-8 plain text, không cần parse_mode để tránh lỗi escape. Dùng múi giờ Asia/Ho_Chi_Minh; ghi rõ thời gian nhận ở Node-RED nếu không có thời gian thiết bị đáng tin cậy. Không dùng timestamp_ms/uptime làm Unix timestamp.
- [x] Mẫu cho 7 nhóm: gas nguy hiểm, gas vẫn cao sau đóng van, hồi phục chờ reset, không khí kém, nghi lỗi cảm biến, mất kết nối, kết nối lại. Thông báo reset/chốt van không khẳng định van tự mở lại.
- [x] Phân biệt lệnh điều khiển van đóng với phản hồi cơ khí: ghi “Lệnh van: ĐÓNG (mô phỏng)”. Gas giảm ghi “đang hồi phục”, không kết luận “đã hết rò rỉ”. Còi mô tả đúng nhịp mới, không còn “đang hú liên tục”.
- [x] Nếu event DANGER chỉ có filtered thấp do raw vừa kích hoạt, không viết rằng filtered đã vượt 2500. Chỉ dùng MQ2 mới nhất cùng thiết bị và đủ mới; nếu không có thì hiển thị phần dữ liệu sẵn có, không ghép mẫu cũ.

**Mẫu DANGER khi có dữ liệu tương ứng:**

🚨 CẢNH BÁO KHÍ GAS NGUY HIỂM
Thiết bị: n19-gascheck-01
MQ2: thô 3.100 ADC · lọc 2.850 ADC
Lệnh van: ĐÓNG (mô phỏng) · Quạt: BẬT
Còi: hai tiếng ngắn mỗi 2 giây
Gas còn cao sau khi ra lệnh đóng van vẫn tiếp tục cảnh báo.
Thời gian nhận: … (giờ Việt Nam)

**Mẫu RECOVERY:**

🟡 KHÍ GAS ĐÃ GIẢM — CHỜ XÁC NHẬN AN TOÀN
MQ2 lọc: … ADC
Van vẫn giữ đóng, quạt bật, còi nhắc ngắt quãng.
Chưa reset cảnh báo; reset không mở lại van gas.

**Done:** Mọi loại tin có dấu, đủ ngữ cảnh, không gây nhầm ADC với ppm/AQI hay RECOVERY với an toàn hoàn toàn.

## Task 3 — Không bỏ cảnh báo, chống spam và xử lý lỗi gửi

**Files:** thêm nodered/functions/telegram_dispatcher.js, telegram_response.js; chỉnh rules và wiring trong generate_flows.py; tái tạo flows.json; tests/nodered-telegram.test.mjs và tests/nodered.test.mjs.

- [x] Viết test cho HTTP 200 nhưng ok:false, 401, 403, 429, 5xx/timeout, thành công, trùng event/telemetry và một sự cố mới xảy ra ngay sau recovery.
- [x] Giữ alert từ event để phản ứng nhanh; thêm fallback từ telemetry mới DANGER/FAULT nếu khởi động giữa sự cố hoặc mất event. Xác thực device/schema, bỏ retained/cached telemetry; hợp nhất cùng sự cố để không gửi hai tin.
- [x] Tách chống spam toast và Telegram. Theo dõi pending, last-success và khóa theo thiết bị + loại + vòng sự cố. Chỉ đánh dấu gửi thành công khi `ok:true` và nhận message_id, không ngay khi tạo HTTP request. Giới hạn pending và hàng chờ, không để mất mạng tạo hàng đợi vô hạn.
- [x] Cho phép RECOVERY và lần DANGER mới đi qua dù sự cố trước chưa đủ 60 giây. Cảnh báo kéo dài tính theo thời gian thực Node-RED: dự kiến lần đầu sau 6 giây, nhắc 60 giây, không đếm số packet; kiểm thử ở chu kỳ 0.5/1/2 giây và gói tức thời. Đánh dấu lần đầu là tiếp tục quan sát khi runtime khởi động giữa sự cố.
- [x] HTTP success/API ok:false phải được coi là thất bại. Phân loại theo status + error_code/description. Không retry vô hạn lỗi xác thực/quyền/chat; 429 tuân theo retry_after và chỉ retry lỗi mạng/5xx hữu hạn (tối đa 2 lần), có giới hạn thời gian và chống gửi lại cùng sự cố.
- [x] Không phát lại cảnh báo DANGER cũ như trạng thái hiện tại sau khi đã RECOVERY. Khi kết nối phục hồi, bỏ tin trạng thái lỗi thời, gửi tổng hợp lịch sử ngắn nếu cần, ghi thời gian xảy ra/nhận rõ ràng. Timeout có thể đã gửi thành công: không hứa bảo đảm đúng một lần tuyệt đối.
- [x] Thêm trạng thái “Chưa cấu hình / Đang gửi / Đã gửi / Gửi thất bại”, Catch/Status hoặc nhánh lỗi HTTP. Tắt Debug payload đầy đủ cho nhánh có token URL; chỉ xuất metadata được lọc. Có nút gửi thử trong Node-RED khi triển khai, chỉ gửi do người dùng chủ động bấm.

**Done:** Không im lặng khi lỗi, không bỏ cảnh báo mới do cooldown cũ, không spam khi nhận event và telemetry cùng một sự cố.

## Task 4 — Tích hợp runtime, kiểm thử và bàn giao

**Files:** tests/nodered.test.mjs, tests/nodered-telegram.test.mjs, nodered/README.md, docs/TEST_REPORT.md.

- [x] Chạy `python nodered/generate_flows.py`; kiểm tra JSON và tính nhất quán generator/flow. Chạy `node --test tests/nodered*.test.mjs`, test web và kiểm tra cú pháp PowerShell phù hợp. Mock toàn bộ gửi Telegram trong test tự động.
- [x] Backup snapshot/revision runtime; đối chiếu các node Cloud, credential và flow riêng. Chỉ patch các node cần đổi hoặc restart Node-RED có chủ đích nếu cần nạp lại env; giữ web cổng 3000.
- [x] Chỉ sau khi có cấu hình hợp lệ và bước gửi thử được người dùng yêu cầu: gửi 1 tin test có nhãn “KIỂM TRA”, kiểm tra API trả ok:true và người dùng nhìn thấy tin; không coi tạo request là gửi thành công. Không tạo cảnh báo giả trên MQTT topic sản xuất để test.
- [x] Dùng Wokwi kiểm tra NORMAL không spam; DANGER; DANGER kéo dài; RECOVERY; reset vẫn giữ van; MQ135 POOR khi gas bình thường; offline/online. Kiểm tra tiếng Việt/dữ liệu/nhịp còi mô tả trong tin và số lần gửi.
- [x] Thử sai cấu hình, mất Internet/429/timeout bằng mock; kiểm tra hiển thị lỗi, retry hữu hạn, không lộ secret. Ghi rõ kiểm thử thực tế nào chưa làm do thiếu token hoặc chưa chạy Wokwi.
- [x] Báo cáo kết quả, git diff sạch secret; chỉ commit/push fix/core-safety khi được yêu cầu, không merge main.

## Điều kiện cần trước khi xác minh Telegram thật

Người dùng cần cung cấp cấu hình bot/chat hiện có bằng cách điền local `nodered/.env` (không đưa token vào PR). Người nhận phải có quyền nhận tin từ bot; xác minh bằng script chẩn đoán rồi mới gửi thử. Không cần mật khẩu MQTT mới, không cần Docker, không cần thay kiến trúc 4 tầng.


## Execution ledger

- Ruling: triển khai inline theo executing-plans; dùng một lượt rà soát độc lập sau phần code/test chính, không chia nhiều subtask.
- Ruling: bổ sung ALARM_RESET chỉ từ phản hồi ACCEPTED của ESP32, không suy diễn từ telemetry NORMAL, để đồng bộ kết quả reset với sửa RPC trước đó.
- Ruling: bỏ event không có snapshot đủ mới và event có uptime cũ hơn telemetry; lấy telemetry làm fallback. Điều này tránh phát lại DANGER đã cũ khi reconnect, đổi lại event khi chưa có snapshot phải chờ telemetry tức thời/định kỳ.
- Ruling: HTTP 429 tạm dừng toàn chat, không chỉ job bị lỗi. Sau gap telemetry >45 giây, bắt đầu vòng quan sát mới; không dùng thời gian offline để kết luận nguy hiểm liên tục.
- Ruling: không dừng Node-RED bằng lệnh bị hệ thống phê duyệt chặn. Đã chuẩn bị runtime có backup; người dùng khởi động lại launcher và xác nhận. Các bản vá function cuối deploy bằng API revision v2; giữ web 3000 chạy.
- Hoàn tất bot token/getMe/getChat, tự lấy Chat ID từ cuộc hội thoại người dùng vừa nhắn, lưu vào file local được ignore.
- Hoàn tất tin KIỂM TRA qua runtime mới (message_id 92); người dùng xác nhận đã thấy.
- Hoàn tất Wokwi thật: DANGER, sustained danger, RECOVERY, reset ACK giữ van đóng, MQ135 POOR. Offline/online đã xác minh bằng pause/resume Wokwi (mã tin 98/99); đã đưa mô phỏng về NORMAL và ghi kết quả cuối.
- Lượt rà soát độc lập không còn high/medium blocker; gợi ý về gap telemetry đã được tái hiện bằng test đỏ rồi sửa/test xanh.

- Hoàn tất 50 kiểm thử tự động, kiểm tra PowerShell và luồng Telegram thực tế. FAULT ngắt dây và lỗi API Telegram thực tế không cố tình tạo; đã kiểm bằng mock và ghi giới hạn trong TEST_REPORT. Không commit/push/merge.
