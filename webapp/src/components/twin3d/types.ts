export type TwinComponentId =
  | 'gas_cylinder'
  | 'stove'
  | 'mq2_sensor'
  | 'mq135_sensor'
  | 'ventilation_fan'
  | 'valve_servo'
  | 'esp32_board'
  | 'led_triad'
  | 'buzzer'
  | 'terminal_block';

export type CameraPresetId =
  | 'overview'
  | 'kitchen_mq2'
  | 'valve_servo'
  | 'air_quality'
  | 'control_panel'
  | 'top_wiring';

export interface ProjectedLabel {
  id: TwinComponentId;
  x: number;
  y: number;
  visible: boolean;
}

export interface TwinComponentMeta {
  id: TwinComponentId;
  nameVi: string;
  subtitleEn: string;
  gpio: string;
  category: 'sensor' | 'actuator' | 'controller' | 'power' | 'environment';
  cameraPreset: CameraPresetId;
  descriptionVi: string;
  safetyNoteVi: string;
  clickHintVi: string;
}

export const TWIN_COMPONENT_META: Record<TwinComponentId, TwinComponentMeta> = {
  gas_cylinder: {
    id: 'gas_cylinder',
    nameVi: 'Bình Gas Mô phỏng & Van Cổ Bình',
    subtitleEn: 'Simulated LPG Source (No Real Gas)',
    gpio: 'Khu vực giám sát (Sa bàn)',
    category: 'environment',
    cameraPreset: 'kitchen_mq2',
    descriptionVi:
      'Bình gas mô phỏng nối với van do servo điều khiển, ống dẫn màu cam và bếp. Hệ thống đóng van khi MQ2 báo nguy hiểm; quạt hoạt động theo telemetry.',
    safetyNoteVi:
      'Chỉ dùng mô phỏng tín hiệu ADC trong học tập — tuyệt đối không xả khí gas thật để thử nghiệm phần cứng.',
    clickHintVi: 'Chọn để xem đường dẫn từ bình gas qua van đến bếp',
  },
  stove: {
    id: 'stove',
    nameVi: 'Khu vực Bếp Gas Đôi',
    subtitleEn: 'Kitchen Burner Zone',
    gpio: 'Vùng nguy cơ rò rỉ',
    category: 'environment',
    cameraPreset: 'kitchen_mq2',
    descriptionVi:
      'Khu vực bếp nấu nối với bình gas qua ống dẫn mềm. Khi có rò rỉ tại mối nối, khí gas tích tụ quanh khu vực bếp và được cảm biến MQ2 ghi nhận.',
    safetyNoteVi:
      'Khi có cảnh báo khí gas, không bật thiết bị điện hoặc tạo tia lửa gần khu vực bếp.',
    clickHintVi: 'Click để xem cận cảnh khu vực bếp và vùng phủ cảm biến MQ2',
  },
  mq2_sensor: {
    id: 'mq2_sensor',
    nameVi: 'Cảm biến Khí Gas MQ2',
    subtitleEn: 'MQ-2 Semiconductor Gas Sensor',
    gpio: 'GPIO34 (ADC1 · 12-bit 0–4095)',
    category: 'sensor',
    cameraPreset: 'kitchen_mq2',
    descriptionVi:
      'Đọc tín hiệu analog liên tục qua chân AO (có mạch chia áp bảo vệ 3.3V vào ADC1 ESP32), lọc nhiễu bằng bộ lọc EMA để chống báo động giả.',
    safetyNoteVi:
      'Giá trị ADC 0–4095 dùng kiểm thử luồng điều khiển theo ngưỡng WARNING/DANGER và phát hiện lỗi cảm biến (FAULT).',
    clickHintVi: 'Chọn để xem tín hiệu ADC và ngưỡng MQ2',
  },
  mq135_sensor: {
    id: 'mq135_sensor',
    nameVi: 'Cảm biến chất lượng không khí MQ135',
    subtitleEn: 'MQ135 · ADC Simulation Proxy',
    gpio: 'GPIO35 (ADC1 · 12-bit 0–4095)',
    category: 'sensor',
    cameraPreset: 'air_quality',
    descriptionVi: 'MQ135 được mô phỏng bằng biến trở trong Wokwi. Hiển thị air_raw và trạng thái NORMAL/POOR từ telemetry; ngưỡng POOR 2000 ADC, phục hồi 1800 ADC.',
    safetyNoteVi: 'ADC là tín hiệu cảm biến, không phải AQI hay ppm. Không quy đổi sang nồng độ chất ô nhiễm.',
    clickHintVi: 'Chọn để xem MQ135 và trạng thái chất lượng không khí',
  },
  ventilation_fan: {
    id: 'ventilation_fan',
    nameVi: 'Quạt thông gió tự động',
    subtitleEn: 'Automatic Ventilation Fan',
    gpio: 'GPIO19 (Digital · AUTO)',
    category: 'actuator',
    cameraPreset: 'air_quality',
    descriptionVi: 'Cánh quạt và hiệu ứng thông gió chỉ hoạt động khi telemetry báo fan ON. LED xanh dương trong Wokwi đại diện cho quạt.',
    safetyNoteVi: 'Quạt bật không chứng minh môi trường đã an toàn và không tự làm giảm giá trị ADC trên WebApp.',
    clickHintVi: 'Chọn để xem trạng thái ON/OFF/UNKNOWN của quạt',
  },
  valve_servo: {
    id: 'valve_servo',
    nameVi: 'Van gas mô phỏng & Servo SG90',
    subtitleEn: 'SG90 Simulated Gas Valve',
    gpio: 'GPIO18 (PWM 50Hz · 0° / 90°)',
    category: 'actuator',
    cameraPreset: 'valve_servo',
    descriptionVi: 'Servo mô phỏng van gas LPG: 90° mở, 0° đóng khi MQ2 nguy hiểm. Van giữ đóng sau sự cố và sau reset cảnh báo.',
    safetyNoteVi: 'Góc servo phản ánh lệnh điều khiển; không có cảm biến xác nhận vị trí van cơ khí. Reset cảnh báo vẫn giữ van đóng. Chỉ mô phỏng học tập.',
    clickHintVi: 'Xem van gas và chốt giữ đóng',
  },
  esp32_board: {
    id: 'esp32_board',
    nameVi: 'Vi điều khiển ESP32 DevKit',
    subtitleEn: 'ESP-WROOM-32 · Local Safety FSM',
    gpio: 'Wi-Fi 2.4GHz · MQTT Broker',
    category: 'controller',
    cameraPreset: 'control_panel',
    descriptionVi:
      'Trung tâm xử lý máy trạng thái an toàn cục bộ (NORMAL / WARNING / DANGER / RECOVERY / FAULT), hoạt động độc lập ngay cả khi mất Wi-Fi/MQTT, đồng thời đồng bộ telemetry lên Dashboard.',
    safetyNoteVi:
      'Mọi lệnh từ xa (REQUEST_RESET, TEST_ALARM) đều được ESP32 kiểm duyệt an toàn trước khi phản hồi ACK/REJECTED.',
    clickHintVi: 'Click để kiểm tra sức khỏe ESP32, gửi lệnh TEST_ALARM hoặc REQUEST_RESET',
  },
  led_triad: {
    id: 'led_triad',
    nameVi: 'Cụm 3 Đèn LED Trạng thái',
    subtitleEn: 'Green / Yellow / Red + 220Ω Resistors',
    gpio: 'GPIO25 (Xanh) · GPIO26 (Vàng) · GPIO27 (Đỏ)',
    category: 'actuator',
    cameraPreset: 'control_panel',
    descriptionVi:
      'Hiển thị trực quan tại chỗ: Xanh (NORMAL), Vàng (WARNING), Đỏ (DANGER), Vàng nhấp nháy (RECOVERY), Đỏ nhấp nháy (FAULT). Mỗi LED có điện trở hạn dòng 220–330Ω riêng.',
    safetyNoteVi:
      'Đèn trạng thái đồng bộ trực tiếp với máy trạng thái ESP32 để người trong phòng nhận biết tức thì.',
    clickHintVi: 'Chọn để xem cụm đèn LED theo telemetry',
  },
  buzzer: {
    id: 'buzzer',
    nameVi: 'Còi Báo động Active Buzzer',
    subtitleEn: 'Local Acoustic Alarm Driver',
    gpio: 'GPIO23 (Digital / Pulse)',
    category: 'actuator',
    cameraPreset: 'control_panel',
    descriptionVi:
      'Phát cảnh báo âm thanh tại chỗ: ngắt quãng khi WARNING, hai tiếng ngắn mỗi 2 giây khi DANGER, một tiếng nhắc mỗi 2 giây khi RECOVERY, và nhịp báo lỗi khi FAULT.',
    safetyNoteVi:
      'Không cho phép tắt còi cưỡng bức từ giao diện web khi đang có nguy cơ rò rỉ DANGER.',
    clickHintVi: 'Chọn để xem trạng thái còi báo động',
  },
  terminal_block: {
    id: 'terminal_block',
    nameVi: 'Cọc Đấu dây Vít ren 5V / GND',
    subtitleEn: 'Power Distribution Screw Terminal',
    gpio: 'Bus nguồn +5V · GND chung · 3.3V',
    category: 'power',
    cameraPreset: 'top_wiring',
    descriptionVi:
      'Điểm phân phối nguồn 5V ổn định và nối chung mass (GND) cho ESP32, cảm biến MQ2 và Servo SG90 — tránh kéo dòng động cơ trực tiếp từ chân GPIO.',
    safetyNoteVi:
      'Tách biệt rõ đường nguồn 5V và đường tín hiệu ADC 3.3V để bảo vệ bo mạch ESP32.',
    clickHintVi: 'Click để bật/tắt chế độ nổi bật sơ đồ dây nối (Wiring Highlight)',
  },
};

export interface CameraPresetConfig {
  id: CameraPresetId;
  labelVi: string;
  position: [number, number, number];
  target: [number, number, number];
}

export const CAMERA_PRESETS: CameraPresetConfig[] = [
  {
    id: 'overview',
    labelVi: 'Tổng thể',
    position: [8.0, 6.8, 8.5],
    target: [0, 0.9, 0.1],
  },
  {
    id: 'kitchen_mq2',
    labelVi: 'Bếp & MQ2',
    position: [-0.2, 2.9, 3.6],
    target: [-1.85, 1.0, -0.55],
  },
  {
    id: 'valve_servo',
    labelVi: 'Van gas Servo',
    position: [-0.4, 2.9, 2.5],
    target: [-2.25, 1.3, 0.1],
  },
  {
    id: 'air_quality',
    labelVi: 'MQ135 & Quạt',
    position: [3.7, 3.0, 4.8],
    target: [0.3, 1.15, -0.35],
  },
  {
    id: 'control_panel',
    labelVi: 'Mạch ESP32',
    position: [0.9, 2.75, 4.9],
    target: [0.45, 0.45, 1.65],
  },
  {
    id: 'top_wiring',
    labelVi: 'Sơ đồ dây',
    position: [0.2, 8.6, 2.6],
    target: [0, 0.3, 0.1],
  },
];
