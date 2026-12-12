# Chạy mô phỏng GasCheck

Dùng dự án PlatformIO chuẩn tại `firmware/`: mở thư mục đó trong VS Code, PlatformIO Build, sau đó Wokwi: Start Simulator. Bản `diagram.json` ở đây đồng bộ với firmware, `wokwi.toml` tham chiếu file build từ firmware/.pio.

MQ2 là Wokwi gas sensor, MQ135 là biến trở analog GPIO35, LED xanh dương GPIO19 đại diện quạt. Servo là van gas 0° đóng / 90° mở. Không còn nghiệp vụ mở cửa sổ. Hai sketch ở đây chỉ là chỉ dẫn/chuyển tiếp, không dùng thay dự án PlatformIO chuẩn.

Xem README gốc và docs/TEST_REPORT.md cho sáu kịch bản. Cần Wokwi Extension và quyền chạy simulator hợp lệ. Không dùng mô hình cho thiết bị gas thực tế.
