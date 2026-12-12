import React, { useEffect, useRef, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  Box,
  Cable,
  CheckCircle2,
  Cpu,
  Flame,
  Gauge,
  Lightbulb,
  Play,
  Radio,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Volume2,
  WifiOff,
  Wind,
  Wrench,
  XCircle,
} from 'lucide-react';
import {
  CommandValidationResult,
  DataSourceMode,
  DeviceCommandType,
  EffectiveDisplayState,
  Esp32HealthStatus,
  MqttConnectionStatus,
  TelemetryPayload,
  ThresholdConfig,
} from '../../shared/gascheckCore';
import {
  DemoPresetScenario,
  LeakScenarioRunnerState,
} from '../../backend/mqttAndSimulationEngine';
import { DemoControls } from '../DemoControls';
import { GasCheckTwin3D, GasCheckTwin3DHandle } from '../twin3d/GasCheckTwin3D';
import { TWIN_COMPONENT_META, TwinComponentId } from '../twin3d/types';

interface DigitalTwin3DPageProps {
  mode: DataSourceMode;
  activeScenario: DemoPresetScenario;
  scenarioRunner: LeakScenarioRunnerState;
  testAlarmActive: boolean;
  telemetry: TelemetryPayload | null;
  effectiveState: EffectiveDisplayState;
  esp32Health: Esp32HealthStatus;
  mqttStatus: MqttConnectionStatus;
  thresholds: ThresholdConfig;
  lastCommandResult: (CommandValidationResult & { command: string; timestamp: number }) | null;
  darkMode: boolean;
  onSelectMode: (mode: DataSourceMode) => void;
  onTriggerScenario: (scenario: DemoPresetScenario) => void;
  onChangeCustomAdc: (adc: number) => void;
  onRunGasLeakScenario: () => void;
  onSendCommand: (command: DeviceCommandType) => void;
}

const COMPONENT_CHIPS: Array<{
  id: TwinComponentId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'gas_cylinder', label: 'Bình Gas', icon: Flame },
  { id: 'mq2_sensor', label: 'Cảm biến MQ2', icon: Gauge },
  { id: 'window_servo', label: 'Van gas Servo', icon: Wind },
  { id: 'esp32_board', label: 'ESP32 DevKit', icon: Cpu },
  { id: 'led_triad', label: '3 Đèn LED', icon: Lightbulb },
  { id: 'buzzer', label: 'Còi Buzzer', icon: Volume2 },
  { id: 'terminal_block', label: 'Cọc đấu dây', icon: Cable },
];

export const DigitalTwin3DPage: React.FC<DigitalTwin3DPageProps> = ({
  mode,
  activeScenario,
  scenarioRunner,
  testAlarmActive,
  telemetry,
  effectiveState,
  esp32Health,
  mqttStatus,
  thresholds,
  lastCommandResult,
  darkMode,
  onSelectMode,
  onTriggerScenario,
  onChangeCustomAdc,
  onRunGasLeakScenario,
  onSendCommand,
}) => {
  const twinRef = useRef<GasCheckTwin3DHandle | null>(null);
  const [selectedId, setSelectedId] = useState<TwinComponentId>('mq2_sensor');
  const [sliderAdc, setSliderAdc] = useState<number>(telemetry?.gas_raw ?? 685);

  useEffect(() => {
    if (telemetry?.gas_raw !== undefined) {
      setSliderAdc(telemetry.gas_raw);
    }
  }, [telemetry?.gas_raw]);

  const currentAdc = telemetry?.gas_raw ?? 0;
  const selectedMeta = TWIN_COMPONENT_META[selectedId];
  const isOnline = esp32Health.online && effectiveState !== 'OFFLINE';

  const handleSelectComponent = (id: TwinComponentId | null) => {
    if (!id) return;
    setSelectedId(id);
  };

  const handleChipClick = (id: TwinComponentId) => {
    setSelectedId(id);
    twinRef.current?.focusComponent(id);
  };

  const applyAdc = (val: number) => {
    setSliderAdc(val);
    onChangeCustomAdc(val);
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-cyan-700 dark:text-cyan-400">
            <Box className="h-4 w-4" />
            <span>DIGITAL TWIN 3D · ĐỒNG BỘ THỜI GIAN THỰC VỚI BẢNG ĐIỀU KHIỂN IOT</span>
          </div>
          <h1 className="mt-0.5 text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            Mô hình Sa bàn 3D Tương tác GasCheck V2
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Tương tác trực tiếp trên mô hình 3D (Bình gas, Cảm biến MQ2, Van gas Servo SG90, ESP32, 3 LED, Buzzer) — mọi thay đổi đồng bộ 2 chiều với Telemetry, Biểu đồ và Cảnh báo.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onRunGasLeakScenario}
            className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-cyan-700 cursor-pointer"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            <span>Diễn tập Rò rỉ 3D (5 bước)</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectMode(mode === 'DEMO' ? 'LIVE' : 'DEMO')}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
              mode === 'LIVE'
                ? 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                : 'border-cyan-300 bg-cyan-50 text-cyan-700 dark:border-cyan-800 dark:bg-cyan-950/60 dark:text-cyan-300'
            }`}
          >
            <Radio className="h-3.5 w-3.5" />
            <span>Nguồn: {mode === 'LIVE' ? 'LIVE MQTT' : 'DEMO 3D'}</span>
          </button>
        </div>
      </div>

      {/* Scenario Runner Live Banner */}
      {scenarioRunner.active && (
        <div className="rounded-xl border border-cyan-300 bg-cyan-50/70 p-3.5 dark:border-cyan-800 dark:bg-cyan-950/40">
          <div className="flex items-center justify-between text-xs font-semibold text-cyan-900 dark:text-cyan-200">
            <span>{scenarioRunner.stepLabelVi}</span>
            <span className="font-mono tabular-nums">
              Bước {scenarioRunner.stepIndex}/{scenarioRunner.totalSteps}
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-cyan-200/80 dark:bg-cyan-900">
            <div
              style={{
                width: `${Math.round((scenarioRunner.stepIndex / scenarioRunner.totalSteps) * 100)}%`,
              }}
              className="h-full bg-cyan-600 transition-all duration-300"
            />
          </div>
        </div>
      )}

      {/* Main 3D Interactive Studio + Side Control Dock */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Left: 3D Viewport + Quick Component Selector Strip */}
        <div className="space-y-3 xl:col-span-8">
          <GasCheckTwin3D
            ref={twinRef}
            telemetry={telemetry}
            effectiveState={effectiveState}
            thresholds={thresholds}
            esp32Online={esp32Health.online}
            mqttConnected={mqttStatus.connected}
            testAlarmActive={testAlarmActive}
            darkMode={darkMode}
            selectedId={selectedId}
            onSelectComponent={handleSelectComponent}
          />

          {/* Quick Component Focus Chips */}
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
            <span className="mr-1 text-xs font-semibold text-slate-500 dark:text-slate-400">
              Linh kiện 3D:
            </span>
            {COMPONENT_CHIPS.map((chip) => {
              const Icon = chip.icon;
              const active = selectedId === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => handleChipClick(chip.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? 'border-cyan-600 bg-cyan-600 text-white shadow-xs'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{chip.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Synchronized IoT Control Dock & Component Inspector */}
        <div className="space-y-4 xl:col-span-4">
          {/* 1. Selected 3D Component Inspector & Direct Actions */}
          <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
              <div>
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-cyan-600 dark:text-cyan-400">
                  {selectedMeta.gpio}
                </span>
                <h2 className="mt-0.5 text-sm font-bold text-slate-900 dark:text-white">
                  {selectedMeta.nameVi}
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {selectedMeta.subtitleEn}
                </p>
              </div>
              <button
                type="button"
                onClick={() => twinRef.current?.focusComponent(selectedId)}
                className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
              >
                Cận cảnh
              </button>
            </div>

            <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {selectedMeta.descriptionVi}
            </p>

            {/* Live Contextual Readout & Interactive Buttons per 3D Component */}
            <div className="mt-3.5 space-y-2.5">
              {(selectedId === 'gas_cylinder' || selectedId === 'stove') && (
                <div className="space-y-2 rounded-lg bg-slate-50 p-3 dark:bg-slate-800/50">
                  <span className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                    Tương tác nguồn khí mô phỏng (Đồng bộ tức thì lên MQ2 & Servo):
                  </span>
                  <div className="grid grid-cols-1 gap-1.5">
                    <button
                      type="button"
                      onClick={() => onTriggerScenario('WARNING')}
                      className="flex items-center justify-between rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300 cursor-pointer"
                    >
                      <span>Mở van rò rỉ nhẹ (WARNING)</span>
                      <span className="font-mono">~1860 ADC</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onTriggerScenario('DANGER')}
                      className="flex items-center justify-between rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800 hover:bg-red-100 dark:border-red-800 dark:bg-red-950/50 dark:text-red-300 cursor-pointer"
                    >
                      <span>Rò rỉ nghiêm trọng (DANGER + Mở cửa)</span>
                      <span className="font-mono">~2880 ADC</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => applyAdc(1180)}
                      className="flex items-center justify-between rounded-lg border border-cyan-300 bg-cyan-50 px-3 py-2 text-xs font-semibold text-cyan-800 hover:bg-cyan-100 dark:border-cyan-800 dark:bg-cyan-950/50 dark:text-cyan-300 cursor-pointer"
                    >
                      <span>Khóa van giảm khí (Đủ điều kiện Reset)</span>
                      <span className="font-mono">1180 ADC</span>
                    </button>
                  </div>
                </div>
              )}

              {selectedId === 'mq2_sensor' && (
                <div className="space-y-2.5 rounded-lg bg-slate-50 p-3 dark:bg-slate-800/50">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-500 dark:text-slate-400">ADC Raw / EMA lọc:</span>
                    <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                      {isOnline && telemetry
                        ? `${telemetry.gas_raw} / ${telemetry.gas_filtered} ADC`
                        : '--'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-500 dark:text-slate-400">Điện áp chân AO (3.3V max):</span>
                    <span className="font-mono font-semibold text-cyan-700 dark:text-cyan-400 tabular-nums">
                      {isOnline && telemetry ? `${((telemetry.gas_raw / 4095) * 3.3).toFixed(2)} V` : '--'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onTriggerScenario('FAULT')}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-2 text-xs font-semibold text-rose-800 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300 cursor-pointer"
                    >
                      <Wrench className="h-3.5 w-3.5" />
                      <span>Giả lập FAULT</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onTriggerScenario('NORMAL')}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300 cursor-pointer"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Khôi phục MQ2</span>
                    </button>
                  </div>
                </div>
              )}

              {selectedId === 'window_servo' && (
                <div className="space-y-2.5 rounded-lg bg-slate-50 p-3 dark:bg-slate-800/50">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-500 dark:text-slate-400">Trạng thái & Góc SG90:</span>
                    <span className="font-mono font-bold text-cyan-700 dark:text-cyan-400 tabular-nums">
                      {isOnline && telemetry
                        ? `${telemetry.window} · ${telemetry.servo_angle ?? 0}°`
                        : 'UNKNOWN'}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-1.5">
                    <button
                      type="button"
                      onClick={() => onSendCommand('REQUEST_RESET')}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-cyan-600 dark:hover:bg-cyan-500 cursor-pointer"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Gửi REQUEST_RESET (Đóng cửa khi an toàn)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onSendCommand('FORCE_CLOSE_WINDOW')}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300 cursor-pointer"
                    >
                      <ShieldAlert className="h-3.5 w-3.5" />
                      <span>Thử ép đóng cửa (Kiểm thử Khóa An toàn)</span>
                    </button>
                  </div>
                </div>
              )}

              {selectedId === 'esp32_board' && (
                <div className="space-y-2.5 rounded-lg bg-slate-50 p-3 dark:bg-slate-800/50">
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <span className="text-slate-500">Trạng thái:</span>
                      <p className="font-mono font-bold text-slate-900 dark:text-white">
                        {esp32Health.online ? 'ONLINE' : 'OFFLINE'}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-500">RSSI Wi-Fi:</span>
                      <p className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                        {esp32Health.rssi ? `${esp32Health.rssi} dBm` : '--'}
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => onSendCommand('TEST_ALARM')}
                      className="rounded-lg bg-cyan-600 px-2.5 py-2 text-xs font-semibold text-white hover:bg-cyan-700 cursor-pointer"
                    >
                      Gửi TEST_ALARM
                    </button>
                    <button
                      type="button"
                      onClick={() => onSendCommand('REQUEST_RESET')}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white cursor-pointer"
                    >
                      REQUEST_RESET
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onTriggerScenario(esp32Health.online ? 'ESP32_OFFLINE' : 'NORMAL')
                    }
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
                  >
                    <WifiOff className="h-3.5 w-3.5" />
                    <span>
                      {esp32Health.online ? 'Giả lập mất nguồn / ESP32 OFFLINE' : 'Bật lại ESP32 ONLINE'}
                    </span>
                  </button>
                </div>
              )}

              {selectedId === 'led_triad' && (
                <div className="space-y-2.5 rounded-lg bg-slate-50 p-3 dark:bg-slate-800/50">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-500">Đèn đang kích hoạt:</span>
                    <span className="font-mono font-bold text-slate-900 dark:text-white">
                      {testAlarmActive ? 'TEST_CHASE (3 LED)' : isOnline ? telemetry?.led ?? 'OFF' : 'OFF'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSendCommand('TEST_ALARM')}
                    className="w-full rounded-lg bg-cyan-600 px-3 py-2 text-xs font-semibold text-white hover:bg-cyan-700 cursor-pointer"
                  >
                    Chạy kiểm tra 3 LED + Buzzer (TEST_ALARM)
                  </button>
                </div>
              )}

              {selectedId === 'buzzer' && (
                <div className="space-y-2.5 rounded-lg bg-slate-50 p-3 dark:bg-slate-800/50">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-500">Trạng thái còi GPIO23:</span>
                    <span
                      className={`font-mono font-bold ${
                        isOnline && (telemetry?.buzzer || testAlarmActive)
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {isOnline && (telemetry?.buzzer || testAlarmActive) ? 'ON · ĐANG HÚ' : 'OFF · IM LẶNG'}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-1.5">
                    <button
                      type="button"
                      onClick={() => onSendCommand('TEST_ALARM')}
                      className="rounded-lg bg-cyan-600 px-3 py-2 text-xs font-semibold text-white hover:bg-cyan-700 cursor-pointer"
                    >
                      Kích hoạt TEST_ALARM (3.5 giây)
                    </button>
                    <button
                      type="button"
                      onClick={() => onSendCommand('SILENCE_BUZZER')}
                      className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300 cursor-pointer"
                    >
                      Thử tắt còi cưỡng bức (SILENCE_BUZZER)
                    </button>
                  </div>
                </div>
              )}

              {selectedId === 'terminal_block' && (
                <div className="space-y-2 rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-800/50">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Nguồn phân phối:</span>
                    <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                      +5V DC · GND Chung
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => twinRef.current?.setCameraPreset('top_wiring')}
                    className="w-full rounded-lg border border-cyan-300 bg-cyan-50 px-3 py-2 text-xs font-semibold text-cyan-800 hover:bg-cyan-100 dark:border-cyan-800 dark:bg-cyan-950/50 dark:text-cyan-300 cursor-pointer"
                  >
                    Xem góc nhìn Sơ đồ dây nối từ trên xuống
                  </button>
                </div>
              )}
            </div>

            <div className="mt-3 flex items-start gap-2 rounded-lg border border-slate-200/80 bg-slate-50/70 p-2.5 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-300">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-cyan-600 dark:text-cyan-400" />
              <span>{selectedMeta.safetyNoteVi}</span>
            </div>
          </section>

          {/* 2. Real-time MQ2 ADC & Quick State Control synced with 3D */}
          <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <label
                htmlFor="twin-adc-slider"
                className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white"
              >
                <Sliders className="h-4 w-4 text-cyan-600 dark:text-cyan-400" />
                <span>Điều chỉnh MQ2 ADC trực tiếp</span>
              </label>
              <span className="font-mono text-sm font-bold text-cyan-700 dark:text-cyan-400 tabular-nums">
                {currentAdc} ADC
              </span>
            </div>

            <input
              id="twin-adc-slider"
              type="range"
              min={0}
              max={4095}
              step={20}
              value={sliderAdc}
              onChange={(e) => {
                const next = Number(e.target.value);
                setSliderAdc(next);
                onChangeCustomAdc(next);
              }}
              className="mt-3 h-2 w-full cursor-pointer appearance-none rounded-lg bg-slate-200 accent-cyan-600 dark:bg-slate-700"
            />
            <div className="mt-1 flex justify-between font-mono text-[10px] text-slate-500 tabular-nums">
              <span>0</span>
              <span className="text-amber-600">WARN {thresholds.warning}</span>
              <span className="text-red-600">DANGER {thresholds.danger}</span>
              <span>4095</span>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setSliderAdc(680);
                  onTriggerScenario('NORMAL');
                }}
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 py-1.5 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300 cursor-pointer"
              >
                <CheckCircle2 className="h-3 w-3" />
                NORMAL
              </button>
              <button
                type="button"
                onClick={() => {
                  setSliderAdc(1860);
                  onTriggerScenario('WARNING');
                }}
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-amber-300 bg-amber-50 py-1.5 text-[11px] font-bold text-amber-700 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300 cursor-pointer"
              >
                <AlertTriangle className="h-3 w-3" />
                WARNING
              </button>
              <button
                type="button"
                onClick={() => {
                  setSliderAdc(2880);
                  onTriggerScenario('DANGER');
                }}
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-red-300 bg-red-50 py-1.5 text-[11px] font-bold text-red-700 hover:bg-red-100 dark:border-red-800 dark:bg-red-950/50 dark:text-red-300 cursor-pointer"
              >
                <AlertOctagon className="h-3 w-3" />
                DANGER
              </button>
            </div>
          </section>

          {/* 3. Live Command Feedback (ACK / REJECTED) */}
          {lastCommandResult && (
            <div
              role="status"
              className={`rounded-xl border p-3.5 text-xs ${
                lastCommandResult.status === 'ACK'
                  ? 'border-emerald-300 bg-emerald-50/85 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                  : 'border-red-300 bg-red-50/85 text-red-950 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200'
              }`}
            >
              <div className="flex items-start gap-2">
                {lastCommandResult.status === 'ACK' ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                )}
                <div>
                  <p className="font-mono font-bold">
                    ESP32 {lastCommandResult.status} · {lastCommandResult.command}
                  </p>
                  <p className="mt-1 leading-relaxed">{lastCommandResult.reasonVi}</p>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Full Simulation Workbench (9 presets + auto runner) */}
      <DemoControls
        mode={mode}
        activeScenario={activeScenario}
        currentAdc={currentAdc}
        thresholds={thresholds}
        scenarioRunner={scenarioRunner}
        onSelectMode={onSelectMode}
        onTriggerScenario={onTriggerScenario}
        onChangeCustomAdc={onChangeCustomAdc}
        onRunGasLeakScenario={onRunGasLeakScenario}
      />
    </div>
  );
};
