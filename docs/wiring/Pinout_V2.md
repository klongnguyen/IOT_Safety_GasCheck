# Pinout mô phỏng — 12/12/2026

| Thành phần | GPIO | Ghi chú |
|---|---|---|
| MQ2 AO | 34 | Wokwi gas sensor, ADC 0–4095 |
| MQ135 đại diện | 35 | Biến trở 3.3V/GND/SIG; không phải MQ135 thật |
| Servo van gas | 18 | 0° đóng, 90° mở, PWM LEDC |
| Quạt mô phỏng | 19 | LED xanh dương qua 220 ohm, HIGH=bật |
| LED xanh/vàng/đỏ | 25/26/27 | Qua điện trở 220 ohm |
| Buzzer | 23 | Buzzer có driver trong Wokwi |

Giữ ESP32 DevKit, MQ2, LED, Buzzer. `firmware/diagram.json` là sơ đồ chuẩn; bản simulation giống hệt. Chỉ mô phỏng, không dùng sơ đồ cấp nguồn/tín hiệu này làm hướng dẫn lắp đặt thiết bị thực tế.
