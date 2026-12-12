import React, { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import {
  Cable,
  Camera,
  Eye,
  EyeOff,
  Maximize2,
  Minimize2,
  RotateCw,
  Wind,
} from 'lucide-react';
import {
  EffectiveDisplayState,
  TelemetryPayload,
  ThresholdConfig,
} from '../../shared/gascheckCore';
import { GasCheckScene3D } from './GasCheckScene3D';
import {
  CAMERA_PRESETS,
  CameraPresetId,
  ProjectedLabel,
  TWIN_COMPONENT_META,
  TwinComponentId,
} from './types';

export interface GasCheckTwin3DHandle {
  setCameraPreset: (presetId: CameraPresetId) => void;
  focusComponent: (id: TwinComponentId) => void;
}

interface GasCheckTwin3DProps {
  telemetry: TelemetryPayload | null;
  effectiveState: EffectiveDisplayState;
  thresholds: ThresholdConfig;
  esp32Online: boolean;
  mqttConnected: boolean;
  testAlarmActive: boolean;
  darkMode: boolean;
  selectedId: TwinComponentId | null;
  onSelectComponent: (id: TwinComponentId | null) => void;
  compact?: boolean;
  onExpandToFullPage?: () => void;
  className?: string;
}

const HOTSPOT_IDS: TwinComponentId[] = [
  'gas_cylinder',
  'mq2_sensor',
  'mq135_sensor',
  'ventilation_fan',
  'valve_servo',
  'esp32_board',
  'led_triad',
  'buzzer',
];

export const GasCheckTwin3D = React.forwardRef<GasCheckTwin3DHandle, GasCheckTwin3DProps>(
  function GasCheckTwin3D(
    {
      telemetry,
      effectiveState,
      thresholds,
      esp32Online,
      mqttConnected,
      testAlarmActive,
      darkMode,
      selectedId,
      onSelectComponent,
      compact = false,
      className = '',
    },
    ref
  ) {
    const wrapperRef = useRef<HTMLDivElement | null>(null);
    const canvasMountRef = useRef<HTMLDivElement | null>(null);
    const sceneRef = useRef<GasCheckScene3D | null>(null);
    const labelDomRefs = useRef<Partial<Record<TwinComponentId, HTMLButtonElement | null>>>({});

    const [activePreset, setActivePreset] = useState<CameraPresetId>('overview');
    const [showLabels, setShowLabels] = useState<boolean>(!compact);
    const [highlightWiring, setHighlightWiring] = useState<boolean>(false);
    const [showParticles, setShowParticles] = useState<boolean>(true);
    const [autoRotate, setAutoRotate] = useState<boolean>(false);
    const [hoveredId, setHoveredId] = useState<TwinComponentId | null>(null);
    const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
    const [webglError, setWebglError] = useState<string | null>(null);

    const onSelectRef = useRef(onSelectComponent);
    onSelectRef.current = onSelectComponent;

    const handleLabelsUpdate = useCallback((labels: ProjectedLabel[]) => {
      for (const lbl of labels) {
        const el = labelDomRefs.current[lbl.id];
        if (!el) continue;
        if (!lbl.visible) {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
        } else {
          el.style.opacity = '1';
          el.style.pointerEvents = 'auto';
          el.style.transform = `translate3d(${lbl.x.toFixed(1)}px, ${lbl.y.toFixed(1)}px, 0) translate(-50%, -100%)`;
        }
      }
    }, []);

    // Initialize Three.js scene once
    useEffect(() => {
      const mount = canvasMountRef.current;
      if (!mount) return;

      try {
        const engine = new GasCheckScene3D(
          mount,
          {
            telemetry,
            effectiveState,
            thresholds,
            esp32Online,
            mqttConnected,
            testAlarmActive,
            darkMode,
            selectedId,
            highlightWiring,
            showParticles,
            autoRotate,
          },
          {
            onSelect: (id) => {
              onSelectRef.current(id);
            },
            onHover: (id) => {
              setHoveredId(id);
            },
            onLabelsUpdate: handleLabelsUpdate,
          }
        );
        sceneRef.current = engine;
        setWebglError(null);
      } catch (err) {
        setWebglError(
          err instanceof Error ? err.message : 'Trình duyệt không hỗ trợ WebGL 3D.'
        );
      }

      return () => {
        sceneRef.current?.dispose();
        sceneRef.current = null;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Push live telemetry & visual options into Three.js engine
    useEffect(() => {
      sceneRef.current?.updateState({
        telemetry,
        effectiveState,
        thresholds,
        esp32Online,
        mqttConnected,
        testAlarmActive,
        darkMode,
        selectedId,
        highlightWiring,
        showParticles,
        autoRotate,
      });
    }, [
      telemetry,
      effectiveState,
      thresholds,
      esp32Online,
      mqttConnected,
      testAlarmActive,
      darkMode,
      selectedId,
      highlightWiring,
      showParticles,
      autoRotate,
    ]);

    useEffect(() => {
      const onFsChange = () => {
        setIsFullscreen(document.fullscreenElement === wrapperRef.current);
      };
      document.addEventListener('fullscreenchange', onFsChange);
      return () => document.removeEventListener('fullscreenchange', onFsChange);
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        setCameraPreset: (presetId) => {
          setActivePreset(presetId);
          setAutoRotate(false);
          sceneRef.current?.setCameraPreset(presetId);
        },
        focusComponent: (id) => {
          setAutoRotate(false);
          sceneRef.current?.focusComponent(id);
        },
      }),
      []
    );

    const handleSelectPreset = (presetId: CameraPresetId) => {
      setActivePreset(presetId);
      setAutoRotate(false);
      sceneRef.current?.setCameraPreset(presetId);
    };

    const handleToggleFullscreen = async () => {
      if (!wrapperRef.current) return;
      try {
        if (!document.fullscreenElement) {
          await wrapperRef.current.requestFullscreen();
        } else {
          await document.exitFullscreen();
        }
      } catch {
        // Ignore fullscreen API error
      }
    };

    const getHotspotBadgeText = (id: TwinComponentId): { title: string; sub: string; tone: string } => {
      const online = Boolean(telemetry && esp32Online && effectiveState !== 'OFFLINE' && effectiveState !== 'STALE');
      switch (id) {
        case 'gas_cylinder':
          return {
            title: 'Bình Gas',
            sub: online ? 'Nguồn gas mô phỏng' : 'UNKNOWN',
            tone:
              online && (telemetry?.gas_raw ?? 0) >= thresholds.danger
                ? 'border-red-500/80 bg-red-950/90 text-red-200'
                : online && (telemetry?.gas_raw ?? 0) >= thresholds.warning
                  ? 'border-amber-500/80 bg-amber-950/90 text-amber-200'
                  : 'border-slate-600/80 bg-slate-900/85 text-slate-100',
          };
        case 'mq2_sensor':
          return {
            title: 'MQ2 · GPIO34',
            sub: online ? `${telemetry?.gas_raw ?? 0} ADC` : effectiveState === 'STALE' ? 'STALE' : 'OFFLINE',
            tone:
              effectiveState === 'DANGER' || effectiveState === 'FAULT'
                ? 'border-red-500/90 bg-red-950/90 text-red-200'
                : effectiveState === 'WARNING' || effectiveState === 'RECOVERY'
                  ? 'border-amber-500/90 bg-amber-950/90 text-amber-200'
                  : 'border-cyan-500/80 bg-slate-900/88 text-cyan-200',
          };
        case 'mq135_sensor':
          return {
            title: 'MQ135 · GPIO35',
            sub: online && telemetry?.air_raw !== undefined ? `${telemetry.air_raw} ADC · ${telemetry.air_quality ?? 'UNKNOWN'}` : 'UNKNOWN',
            tone: online && telemetry?.air_quality === 'POOR' ? 'border-amber-500/80 bg-amber-950/90 text-amber-200' : 'border-cyan-500/80 bg-slate-900/88 text-cyan-200',
          };
        case 'ventilation_fan':
          return {
            title: 'Quạt · GPIO19',
            sub: online && typeof telemetry?.fan === 'boolean' ? telemetry.fan ? 'ON' : 'OFF' : 'UNKNOWN',
            tone: online && telemetry?.fan ? 'border-cyan-500/80 bg-cyan-950/90 text-cyan-200' : 'border-slate-600/80 bg-slate-900/85 text-slate-200',
          };
        case 'valve_servo': {
          const valveState = telemetry?.valve ?? telemetry?.window;
          const angle = telemetry?.servo_angle ?? (valveState === 'OPEN' ? 90 : valveState === 'CLOSED' ? 0 : null);
          const isOpen = online && valveState === 'OPEN';
          return {
            title: 'Lệnh van · G18',
            sub: online && (valveState === 'OPEN' || valveState === 'CLOSED') ? `${isOpen ? 'MỞ' : 'ĐÓNG'} (${angle ?? '--'}°)` : 'UNKNOWN',
            tone: isOpen
              ? 'border-cyan-400/90 bg-cyan-950/90 text-cyan-200'
              : 'border-slate-600/80 bg-slate-900/85 text-slate-200',
          };
        }
        case 'esp32_board':
          return {
            title: 'ESP32 N19',
            sub: online ? effectiveState : effectiveState === 'STALE' ? 'STALE' : 'OFFLINE',
            tone: !online
              ? 'border-red-500/80 bg-red-950/90 text-red-200'
              : effectiveState === 'DANGER' || effectiveState === 'FAULT'
                ? 'border-red-500/90 bg-red-950/90 text-red-200'
                : effectiveState === 'WARNING' || effectiveState === 'RECOVERY'
                  ? 'border-amber-500/90 bg-amber-950/90 text-amber-200'
                  : 'border-emerald-500/80 bg-slate-900/88 text-emerald-300',
          };
        case 'led_triad':
          return {
            title: '3 LED · G25-27',
            sub: testAlarmActive && online ? 'TEST CHASE' : online ? (telemetry?.led ?? 'UNKNOWN') : 'UNKNOWN',
            tone: 'border-slate-600/80 bg-slate-900/85 text-slate-100',
          };
        case 'buzzer': {
          const active = online && (Boolean(telemetry?.buzzer) || testAlarmActive);
          return {
            title: 'Buzzer · G23',
            sub: !online ? 'UNKNOWN' : active ? 'ON' : 'OFF',
            tone: active
              ? 'border-red-500/90 bg-red-950/90 text-red-200'
              : 'border-slate-600/80 bg-slate-900/85 text-slate-200',
          };
        }
        default:
          return {
            title: TWIN_COMPONENT_META[id].nameVi,
            sub: '',
            tone: 'border-slate-600/80 bg-slate-900/85 text-slate-100',
          };
      }
    };

    const statePillClass =
      effectiveState === 'DANGER'
        ? 'border-red-500/60 bg-red-600 text-white animate-pulse'
        : effectiveState === 'FAULT'
          ? 'border-rose-500/60 bg-rose-700 text-white'
          : effectiveState === 'WARNING' || effectiveState === 'RECOVERY'
            ? 'border-amber-400/60 bg-amber-500 text-slate-950'
            : effectiveState === 'OFFLINE' || effectiveState === 'STALE'
              ? 'border-slate-500/60 bg-slate-700 text-slate-100'
              : 'border-emerald-400/60 bg-emerald-600 text-white';

    return (
      <div
        ref={wrapperRef}
        className={`relative overflow-hidden rounded-xl border border-slate-200 bg-slate-950 dark:border-slate-800 ${
          compact ? 'h-[360px] sm:h-[400px]' : 'h-[520px] sm:h-[600px]'
        } ${isFullscreen ? '!h-screen !rounded-none !border-0' : ''} ${className}`}
      >
        {/* WebGL Canvas Container */}
        <div
          ref={canvasMountRef}
          aria-label="Mô hình 3D tương tác hệ thống an toàn khí gas GasCheck V2"
          className="h-full w-full touch-none select-none"
        />

        {/* Fallback if WebGL fails */}
        {webglError && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-900/95 p-6 text-center text-sm text-red-300">
            <div>
              <p className="font-semibold">Không thể khởi tạo WebGL 3D</p>
              <p className="mt-1 text-xs text-slate-400">{webglError}</p>
            </div>
          </div>
        )}

        {/* 3D-Projected Floating Hotspot Labels */}
        {showLabels && !webglError && (
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            {HOTSPOT_IDS.map((id) => {
              const badge = getHotspotBadgeText(id);
              const isSelected = selectedId === id;
              return (
                <button
                  key={id}
                  ref={(el) => {
                    labelDomRefs.current[id] = el;
                  }}
                  type="button"
                  onClick={() => {
                    onSelectComponent(id);
                    sceneRef.current?.focusComponent(id);
                    setAutoRotate(false);
                  }}
                  style={{ opacity: 0, left: 0, top: 0 }}
                  className={`absolute flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[10px] font-medium shadow-md backdrop-blur-xs transition-colors cursor-pointer ${
                    badge.tone
                  } ${isSelected ? 'ring-2 ring-cyan-400 scale-105' : 'hover:border-cyan-400'}`}
                >
                  <span className="font-semibold whitespace-nowrap">{badge.title}</span>
                  <span className="font-mono font-bold opacity-95 whitespace-nowrap">
                    {badge.sub}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Top-Left Live HUD Badge */}
        <div className="pointer-events-none absolute left-3 top-3 flex flex-col items-start gap-2">
          <div
            className={`pointer-events-auto inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-[11px] font-bold shadow-sm ${statePillClass}`}
          >
            <span className="h-2 w-2 rounded-full bg-current opacity-90" />
            <span>{testAlarmActive && !['OFFLINE', 'STALE'].includes(effectiveState) ? 'TEST_ALARM' : effectiveState}</span>
          </div>

          <div className="pointer-events-auto hidden sm:inline-flex items-center gap-2 rounded-lg border border-slate-700/70 bg-slate-900/80 px-2.5 py-1 font-mono text-[11px] text-slate-200 backdrop-blur-xs">
            <span>
              MQ2:{' '}
              <strong className="text-cyan-300 tabular-nums">
                {esp32Online && telemetry && !['OFFLINE', 'STALE'].includes(effectiveState) ? `${telemetry.gas_raw} ADC` : '--'}
              </strong>
            </span>
            <span className="text-slate-600">|</span>
            <span>
              Van gas:{' '}
              <strong className="text-cyan-300 tabular-nums">
                {esp32Online && telemetry && !['OFFLINE', 'STALE'].includes(effectiveState)
                  ? `${telemetry.valve ?? telemetry.window} (${telemetry.servo_angle ?? '--'}°)`
                  : '--'}
              </strong>
            </span>
          </div>
        </div>

        {/* Top-Right Display Controls */}
        <div className="absolute right-3 top-3 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowLabels((v) => !v)}
            title={showLabels ? 'Ẩn nhãn 3D' : 'Hiện nhãn 3D'}
            className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-[11px] font-medium backdrop-blur-xs transition-colors cursor-pointer ${
              showLabels
                ? 'border-cyan-500/70 bg-cyan-950/85 text-cyan-200'
                : 'border-slate-700/70 bg-slate-900/80 text-slate-300 hover:bg-slate-800/90'
            }`}
          >
            {showLabels ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
            <span className="hidden md:inline">Nhãn</span>
          </button>

          <button
            type="button"
            onClick={() => setHighlightWiring((v) => !v)}
            title="Chế độ X-Ray / Nổi bật sơ đồ dây nối GPIO"
            className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-[11px] font-medium backdrop-blur-xs transition-colors cursor-pointer ${
              highlightWiring
                ? 'border-amber-400/80 bg-amber-950/90 text-amber-200'
                : 'border-slate-700/70 bg-slate-900/80 text-slate-300 hover:bg-slate-800/90'
            }`}
          >
            <Cable className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Dây nối</span>
          </button>

          {!compact && (
            <button
              type="button"
              onClick={() => setShowParticles((v) => !v)}
              title="Bật/tắt hiệu ứng đám mây khí gas & luồng gió"
              className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-[11px] font-medium backdrop-blur-xs transition-colors cursor-pointer ${
                showParticles
                  ? 'border-cyan-500/70 bg-cyan-950/85 text-cyan-200'
                  : 'border-slate-700/70 bg-slate-900/80 text-slate-300 hover:bg-slate-800/90'
              }`}
            >
              <Wind className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Khí & Gió</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setAutoRotate((v) => !v)}
            title={autoRotate ? 'Dừng xoay tự động' : 'Xoay 360° tự động'}
            className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border backdrop-blur-xs transition-colors cursor-pointer ${
              autoRotate
                ? 'border-cyan-500/70 bg-cyan-950/85 text-cyan-200'
                : 'border-slate-700/70 bg-slate-900/80 text-slate-300 hover:bg-slate-800/90'
            }`}
          >
            <RotateCw className={`h-3.5 w-3.5 ${autoRotate ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            onClick={handleToggleFullscreen}
            title={isFullscreen ? 'Thoát toàn màn hình' : 'Xem toàn màn hình'}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700/70 bg-slate-900/80 text-slate-200 backdrop-blur-xs hover:bg-slate-800 cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
        </div>

        {/* Bottom-Left Camera Presets Bar */}
        <div className="absolute bottom-3 left-3 right-3 flex items-center gap-1.5 overflow-x-auto">
          <div className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-700/70 bg-slate-900/82 p-1 backdrop-blur-xs">
            <Camera className="ml-1.5 mr-0.5 h-3.5 w-3.5 text-slate-400 hidden sm:block" />
            {CAMERA_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleSelectPreset(preset.id)}
                className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  activePreset === preset.id
                    ? 'bg-cyan-600 text-white'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                {preset.labelVi}
              </button>
            ))}
          </div>
        </div>

        {/* Bottom-Right Interactive Hover Hint */}
        <div className="pointer-events-none absolute bottom-14 right-3 hidden lg:block">
          <div className="rounded-lg border border-slate-700/70 bg-slate-900/82 px-2.5 py-1.5 text-[11px] text-slate-200 backdrop-blur-xs">
            {hoveredId ? (
              <span>
                <strong className="text-cyan-300">{TWIN_COMPONENT_META[hoveredId].nameVi}</strong>
                {' · '}
                <span className="text-slate-300">Chọn để xem thông số</span>
              </span>
            ) : (
              <span className="text-slate-400">
                Kéo để xoay 360° · Cuộn để thu phóng · Chọn linh kiện để xem thông số
              </span>
            )}
          </div>
        </div>
      </div>
    );
  }
);
