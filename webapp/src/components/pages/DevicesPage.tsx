import React from 'react';
import { Cpu, Fan, Gauge, Lightbulb, RefreshCw, ShieldCheck, Volume2, Wind } from 'lucide-react';
import { CommandValidationResult, DeviceCommandType, EffectiveDisplayState, Esp32HealthStatus, TelemetryPayload, ThresholdConfig } from '../../shared/gascheckCore';
import { DeviceStatusCards } from '../DeviceStatusCard';

interface DevicesPageProps {
  telemetry: TelemetryPayload | null;
  esp32Health: Esp32HealthStatus;
  effectiveState: EffectiveDisplayState;
  thresholds: ThresholdConfig;
  lastCommandResult: (CommandValidationResult & { command: string; timestamp: number }) | null;
  onSendCommand: (command: DeviceCommandType) => void;
  commandPending?: boolean;
}
export const DevicesPage: React.FC<DevicesPageProps> = ({ telemetry, esp32Health, effectiveState, thresholds, lastCommandResult, onSendCommand, commandPending = false }) => {
  const current = effectiveState !== 'OFFLINE' && effectiveState !== 'STALE' && !!telemetry;
  const binary = (value?: boolean) => current && typeof value === 'boolean' ? value ? 'ON' : 'OFF' : 'UNKNOWN';
  const entities = [
    { name: 'ESP32', icon: Cpu, detail: 'Bộ điều khiển trung tâm · MQTT telemetry', value: current && esp32Health.online ? 'ONLINE' : effectiveState === 'STALE' ? 'STALE' : 'OFFLINE', note: esp32Health.rssi === null ? 'RSSI: N/A' : `RSSI: ${esp32Health.rssi} dBm` },
    { name: 'Cảm biến MQ2', icon: Gauge, detail: 'GPIO34 · ADC 12-bit 0–4095', value: current ? `${telemetry.gas_raw} ADC` : 'UNKNOWN', note: current ? `Đã lọc: ${telemetry.gas_filtered} ADC` : 'Chưa có dữ liệu hiện tại' },
    { name: 'Cảm biến MQ135', icon: Wind, detail: 'GPIO35 · mô phỏng bằng biến trở', value: current && telemetry.air_raw !== undefined ? `${telemetry.air_raw} ADC` : 'UNKNOWN', note: current ? telemetry.air_quality ?? 'UNKNOWN' : 'Chưa có dữ liệu hiện tại' },
    { name: 'Servo van gas', icon: ShieldCheck, detail: 'GPIO18 PWM · mở 90° / đóng 0°', value: current ? telemetry.valve ?? telemetry.window : 'UNKNOWN', note: current && telemetry.servo_angle !== null ? `Góc lệnh: ${telemetry.servo_angle}° · chưa có phản hồi cơ khí` : 'Góc lệnh: N/A' },
    { name: 'Quạt thông gió', icon: Fan, detail: 'GPIO19 · điều khiển tự động', value: binary(telemetry?.fan), note: 'LED xanh dương Wokwi đại diện cho quạt' },
    { name: 'Buzzer', icon: Volume2, detail: 'GPIO23 · còi cảnh báo', value: binary(telemetry?.buzzer), note: 'Theo trạng thái do ESP32 cung cấp' },
    { name: 'LED cảnh báo', icon: Lightbulb, detail: 'GPIO25 / 26 / 27 · xanh / vàng / đỏ', value: current ? telemetry.led : 'UNKNOWN', note: 'Theo trạng thái do ESP32 cung cấp' },
  ];
  return <div className="space-y-6">
    <div><h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">Thiết bị</h1><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">7 thành phần của hệ thống cảnh báo gas và chất lượng không khí. Trạng thái phản ánh nguồn dữ liệu đang chọn trên header.</p></div>
    <DeviceStatusCards telemetry={telemetry} esp32Health={esp32Health} effectiveState={effectiveState} />
    <div className="grid gap-6 xl:grid-cols-12">
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 xl:col-span-7"><h2 className="font-semibold text-slate-900 dark:text-white">Danh sách linh kiện</h2><div className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">{entities.map(({ name, icon: Icon, detail, value, note }) => <div key={name} className="flex flex-wrap items-center justify-between gap-3 py-4"><div className="flex items-center gap-3"><Icon className={`h-5 w-5 shrink-0 text-cyan-600 dark:text-cyan-400 ${name === 'Quạt thông gió' && current && telemetry?.fan ? 'motion-safe:animate-spin' : ''}`} /><div><p className="text-sm font-semibold text-slate-900 dark:text-white">{name}</p><p className="mt-1 text-xs text-slate-500">{detail}</p></div></div><div className="text-right"><p className="font-mono text-xs font-bold text-slate-900 dark:text-white">{value}</p><p className="mt-1 max-w-64 text-[11px] text-slate-500">{note}</p></div></div>)}</div></section>
      <section className="h-fit rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 xl:col-span-5"><h2 className="font-semibold text-slate-900 dark:text-white">Lệnh thiết bị</h2><p className="mt-1 text-xs leading-relaxed text-slate-500">Trong LIVE, lệnh đi qua MQTT và chỉ được xác nhận khi ESP32 phản hồi. Trong DEMO, lệnh chỉ áp dụng cho phiên mô phỏng.</p><div className="mt-4 space-y-4">
        <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800"><h3 className="text-sm font-semibold text-slate-900 dark:text-white">Kiểm tra còi & đèn</h3><p className="mt-1 text-xs text-slate-500">TEST_ALARM yêu cầu ESP32 kiểm tra cảnh báo. Không thay thế quy trình kiểm tra thiết bị thực tế.</p><button type="button" disabled={!current || commandPending || effectiveState === 'DANGER'} onClick={() => onSendCommand('TEST_ALARM')} className="mt-3 rounded-lg bg-cyan-600 px-4 py-2 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">Gửi TEST_ALARM</button></div>
        <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800"><h3 className="text-sm font-semibold text-slate-900 dark:text-white">Reset cảnh báo</h3><p className="mt-1 text-xs leading-relaxed text-slate-500">REQUEST_RESET chỉ được ESP32 chấp nhận khi đáp ứng điều kiện phục hồi, MQ2 thô và đã lọc dưới {thresholds.warning - thresholds.hysteresis} ADC, không còn lỗi và MQ135 đã phục hồi. Reset giữ nguyên khóa van; không mở lại van.</p><button type="button" disabled={!current || commandPending} onClick={() => onSendCommand('REQUEST_RESET')} className="mt-3 inline-flex items-center gap-2 rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-900 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:text-white"><RefreshCw className={`h-3.5 w-3.5 ${commandPending ? 'animate-spin' : ''}`} />Reset cảnh báo</button></div>
      </div>{commandPending && <p role="status" className="mt-4 text-xs font-medium text-cyan-700 dark:text-cyan-400">Đang gửi lệnh / chờ phản hồi từ thiết bị…</p>}{lastCommandResult && <div role="status" className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"><strong className="font-mono">{lastCommandResult.command} · {lastCommandResult.status}</strong><p className="mt-1 leading-relaxed">{lastCommandResult.reasonVi}</p><p className="mt-2 font-mono text-[11px] text-slate-500">{lastCommandResult.code} · {new Date(lastCommandResult.timestamp).toLocaleTimeString('vi-VN')}</p></div>}<p className="mt-4 border-t border-slate-100 pt-3 text-[11px] leading-relaxed text-slate-500 dark:border-slate-800">NORMAL mô tả trạng thái giám sát; van có thể vẫn đóng sau sự cố. Góc servo và trạng thái van là dữ liệu điều khiển, chưa có cảm biến xác nhận vị trí cơ khí.</p></section>
    </div>
  </div>;
};
