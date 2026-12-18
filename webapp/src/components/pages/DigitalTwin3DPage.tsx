import React, { useRef, useState } from 'react';
import { Box, Cable, CheckCircle2, Cpu, Flame, Gauge, Lightbulb, LoaderCircle, RefreshCw, ShieldCheck, Volume2, Wind, XCircle } from 'lucide-react';
import { CommandValidationResult, DataSourceMode, DeviceCommandType, EffectiveDisplayState, Esp32HealthStatus, MqttConnectionStatus, TelemetryPayload, ThresholdConfig } from '../../shared/gascheckCore';
import { DemoPresetScenario, LeakScenarioRunnerState } from '../../backend/mqttAndSimulationEngine';
import { GasCheckTwin3D, GasCheckTwin3DHandle } from '../twin3d/GasCheckTwin3D';
import { TWIN_COMPONENT_META, TwinComponentId } from '../twin3d/types';

interface DigitalTwin3DPageProps {
  mode: DataSourceMode;
  testAlarmActive: boolean;
  telemetry: TelemetryPayload | null;
  effectiveState: EffectiveDisplayState;
  esp32Health: Esp32HealthStatus;
  mqttStatus: MqttConnectionStatus;
  thresholds: ThresholdConfig;
  lastCommandResult: (CommandValidationResult & { command: string; timestamp: number }) | null;
  darkMode: boolean;
  onSendCommand: (command: DeviceCommandType) => void;
  activeScenario?: DemoPresetScenario;
  scenarioRunner?: LeakScenarioRunnerState;
  onSelectMode?: (mode: DataSourceMode) => void;
  onTriggerScenario?: (scenario: DemoPresetScenario) => void;
  onChangeCustomAdc?: (adc: number) => void;
  onRunGasLeakScenario?: () => void;
}

const COMPONENT_CHIPS: Array<{ id: TwinComponentId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'gas_cylinder', label: 'Bình gas', icon: Flame },
  { id: 'stove', label: 'Bếp', icon: Flame },
  { id: 'mq2_sensor', label: 'MQ2', icon: Gauge },
  { id: 'mq135_sensor', label: 'MQ135', icon: Gauge },
  { id: 'valve_servo', label: 'Servo van gas', icon: RefreshCw },
  { id: 'ventilation_fan', label: 'Quạt', icon: Wind },
  { id: 'esp32_board', label: 'ESP32', icon: Cpu },
  { id: 'led_triad', label: 'LED', icon: Lightbulb },
  { id: 'buzzer', label: 'Buzzer', icon: Volume2 },
  { id: 'terminal_block', label: 'Nguồn', icon: Cable },
];

export const DigitalTwin3DPage: React.FC<DigitalTwin3DPageProps> = ({ mode, testAlarmActive, telemetry, effectiveState, esp32Health, mqttStatus, thresholds, lastCommandResult, darkMode, onSendCommand }) => {
  const twinRef = useRef<GasCheckTwin3DHandle | null>(null);
  const [selectedId, setSelectedId] = useState<TwinComponentId>('mq2_sensor');
  const selectedMeta = TWIN_COMPONENT_META[selectedId];
  const current = Boolean(telemetry && esp32Health.online && effectiveState !== 'OFFLINE' && effectiveState !== 'STALE');
  const commandStatus = String(lastCommandResult?.status ?? '');
  const pending = ['PENDING', 'SENDING', 'SENT'].includes(commandStatus);
  const accepted = ['ACK', 'ACCEPTED'].includes(commandStatus);
  const canSend = current && (mode === 'DEMO' || mqttStatus.connected) && !pending;
  const valve = telemetry?.valve ?? telemetry?.window ?? 'UNKNOWN';
  const row = (label: string, value: React.ReactNode) => (
    <div className="flex items-start justify-between gap-3 text-xs"><span className="text-slate-500 dark:text-slate-400">{label}</span><span className="text-right font-mono font-semibold text-slate-900 dark:text-white">{value}</span></div>
  );
  const select = (id: TwinComponentId) => { setSelectedId(id); twinRef.current?.focusComponent(id); };

  return (
    <div className="space-y-5">
      <div>
        <div className="flex items-center gap-2 text-xs font-semibold text-cyan-700 dark:text-cyan-400"><Box className="h-4 w-4" />DIGITAL TWIN 3D · {mode === 'LIVE' ? 'LIVE MQTT' : 'DEMO'}</div>
        <h1 className="mt-1 text-xl font-bold tracking-tight text-slate-900 dark:text-white">Mô hình hệ thống GasCheck</h1>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Chọn linh kiện để xem vị trí, telemetry và luồng tín hiệu. Mô hình phản ánh nguồn dữ liệu đang chọn trên header.</p>
      </div>
      {!current && <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300">{effectiveState === 'STALE' ? 'STALE · Telemetry đã quá hạn.' : 'OFFLINE · Chưa có telemetry hiện thời.'} Trạng thái thiết bị chưa xác định; lệnh điều khiển tạm khóa.</div>}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="min-w-0 space-y-3 xl:col-span-8">
          <GasCheckTwin3D ref={twinRef} telemetry={telemetry} effectiveState={effectiveState} thresholds={thresholds} esp32Online={esp32Health.online} mqttConnected={mqttStatus.connected} testAlarmActive={testAlarmActive} darkMode={darkMode} selectedId={selectedId} onSelectComponent={(id) => { if (id) setSelectedId(id); }} />
          <div className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
            {COMPONENT_CHIPS.map(({ id, label, icon: Icon }) => <button key={id} type="button" onClick={() => select(id)} className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${selectedId === id ? 'border-cyan-600 bg-cyan-600 text-white' : 'border-slate-200 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800'}`}><Icon className="h-3.5 w-3.5" />{label}</button>)}
          </div>
        </div>
        <div className="space-y-4 xl:col-span-4">
          <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
              <div><span className="font-mono text-[10px] font-bold text-cyan-600 dark:text-cyan-400">{selectedMeta.gpio}</span><h2 className="mt-1 text-sm font-bold text-slate-900 dark:text-white">{selectedMeta.nameVi}</h2><p className="text-[11px] text-slate-500 dark:text-slate-400">{selectedMeta.subtitleEn}</p></div>
              <button type="button" onClick={() => twinRef.current?.focusComponent(selectedId)} className="shrink-0 rounded-lg border border-slate-200 px-2 py-1 text-xs text-slate-700 dark:border-slate-700 dark:text-slate-300">Cận cảnh</button>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{selectedMeta.descriptionVi}</p>
            <div className="mt-3 space-y-3 rounded-lg bg-slate-50 p-3 dark:bg-slate-800/50">
              {selectedId === 'mq2_sensor' && <>{row('MQ2 raw / EMA', current ? `${telemetry!.gas_raw} / ${telemetry!.gas_filtered} ADC` : 'UNKNOWN')}{row('WARNING / DANGER', `${thresholds.warning} / ${thresholds.danger} ADC`)}</>}
              {selectedId === 'mq135_sensor' && <>{row('MQ135', current && telemetry?.air_raw !== undefined ? `${telemetry.air_raw} ADC` : 'UNKNOWN')}{row('Chất lượng không khí', current ? telemetry?.air_quality ?? 'UNKNOWN' : 'UNKNOWN')}{row('POOR / Phục hồi', '2000 / 1800 ADC')}<p className="text-[11px] text-slate-500 dark:text-slate-400">Wokwi: tín hiệu MQ135 được mô phỏng bằng biến trở.</p></>}
              {selectedId === 'ventilation_fan' && <>{row('Quạt thông gió', current && typeof telemetry?.fan === 'boolean' ? telemetry.fan ? 'ON' : 'OFF' : 'UNKNOWN')}{row('Điều khiển', 'AUTO · GPIO19')}<p className="text-[11px] text-slate-500 dark:text-slate-400">LED xanh dương trong Wokwi đại diện cho quạt.</p></>}
              {selectedId === 'valve_servo' && <>{row('Lệnh trạng thái van', current ? valve : 'UNKNOWN')}{row('Góc servo', current && telemetry?.servo_angle != null ? `${telemetry.servo_angle}°` : 'UNKNOWN')}{row('Quy ước', '90° mở · 0° đóng')}<p className="text-[11px] text-slate-500 dark:text-slate-400">Không có phản hồi vị trí cơ khí. Reset cảnh báo vẫn giữ van đóng.</p></>}
              {selectedId === 'esp32_board' && <>{row('Kết nối thiết bị', current ? 'ONLINE' : effectiveState === 'STALE' ? 'STALE' : 'OFFLINE')}{row('Wi-Fi RSSI', current && esp32Health.rssi != null ? `${esp32Health.rssi} dBm` : 'N/A')}{row('Nguồn dữ liệu', mode)}</>}
              {selectedId === 'buzzer' && row('Còi báo động', current ? effectiveState === 'RECOVERY' ? 'Còi nhắc ngắt quãng' : effectiveState === 'DANGER' ? 'Cảnh báo tít tít' : telemetry?.buzzer || testAlarmActive ? 'ON' : 'OFF' : 'UNKNOWN')}
              {selectedId === 'led_triad' && row('LED telemetry', current ? telemetry?.led ?? 'UNKNOWN' : 'UNKNOWN')}
              {(selectedId === 'gas_cylinder' || selectedId === 'stove') && <>{row('Tín hiệu MQ2', current ? `${telemetry!.gas_raw} ADC` : 'UNKNOWN')}{row('Lệnh van gas', current ? valve : 'UNKNOWN')}</>}
              {selectedId === 'terminal_block' && <button type="button" onClick={() => twinRef.current?.setCameraPreset('top_wiring')} className="text-xs font-semibold text-cyan-700 dark:text-cyan-400">Xem sơ đồ dây nối</button>}
            </div>
            <div className="mt-3 flex items-start gap-2 rounded-lg border border-slate-200 p-2.5 text-[11px] text-slate-600 dark:border-slate-800 dark:text-slate-300"><ShieldCheck className="h-4 w-4 shrink-0 text-cyan-600" /><span>{selectedMeta.safetyNoteVi}</span></div>
          </section>
          <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Lệnh {mode === 'LIVE' ? 'ESP32' : 'mô phỏng'}</h2>
            <div className="mt-3 grid grid-cols-2 gap-2"><button type="button" disabled={!canSend} onClick={() => onSendCommand('TEST_ALARM')} className="rounded-lg bg-cyan-600 px-3 py-2 text-xs font-semibold text-white hover:bg-cyan-700 disabled:cursor-not-allowed disabled:opacity-40">TEST_ALARM</button><button type="button" disabled={!canSend} onClick={() => onSendCommand('REQUEST_RESET')} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">Reset cảnh báo</button></div>
            <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">{mode === 'LIVE' ? 'Lệnh chờ phản hồi MQTT từ ESP32. Reset cảnh báo không mở lại van.' : 'Lệnh chỉ tác động phiên DEMO. Các kịch bản và ADC nằm trong bảng mô phỏng ở Tổng quan.'}</p>
          </section>
          {lastCommandResult && <div role="status" aria-live="polite" className={`flex items-start gap-2 rounded-xl border p-3 text-xs ${pending ? 'border-cyan-300 bg-cyan-50 text-cyan-900 dark:border-cyan-800 dark:bg-cyan-950/40 dark:text-cyan-200' : accepted ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200' : 'border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200'}`}>{pending ? <LoaderCircle className="h-4 w-4 shrink-0 animate-spin" /> : accepted ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <XCircle className="h-4 w-4 shrink-0" />}<div><p className="font-mono font-bold">{lastCommandResult.command} · {pending ? 'ĐANG CHỜ PHẢN HỒI' : commandStatus}</p><p className="mt-1 leading-relaxed">{lastCommandResult.reasonVi}</p></div></div>}
        </div>
      </div>
    </div>
  );
};
