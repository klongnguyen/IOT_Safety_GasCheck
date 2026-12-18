import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  Bell,
  Box,
  ChevronLeft,
  ChevronRight,
  Cpu,
  FileBarChart2,
  Flame,
  Gauge,
  LayoutDashboard,
  Menu,
  Moon,
  Play,
  Settings,
  ShieldAlert,
  Sun,
  X,
} from 'lucide-react';
import {
  AlertEvent,
  DataSourceMode,
  DEFAULT_THRESHOLDS,
  DeviceCommandType,
  TelemetryPayload,
  ThresholdConfig,
} from './shared/gascheckCore';
import {
  DemoPresetScenario,
  FullSystemSnapshot,
} from './backend/mqttAndSimulationEngine';
import { soundAndNotificationService } from './services/soundAndNotification';
import { AlertBanner } from './components/AlertBanner';
import { CommandFeedback } from './components/CommandFeedback';
import { SystemStatusCard } from './components/SystemStatusCard';
import { AirGauge } from './components/AirGauge';
import { GasGauge } from './components/GasGauge';
import { DeviceStatusCards } from './components/DeviceStatusCard';
import { GasHistoryChart, TimeRangeOption } from './components/GasHistoryChart';
import { NotificationCenter } from './components/NotificationCenter';
import { DemoControls } from './components/DemoControls';
import { GasCheckTwin3D } from './components/twin3d/GasCheckTwin3D';
import { TwinComponentId } from './components/twin3d/types';
import { DigitalTwin3DPage } from './components/pages/DigitalTwin3DPage';
import { GasMonitorPage } from './components/pages/GasMonitorPage';
import { DevicesPage } from './components/pages/DevicesPage';
import { AlertsPage } from './components/pages/AlertsPage';
import { HistoryReportsPage } from './components/pages/HistoryReportsPage';
import { SettingsPage } from './components/pages/SettingsPage';

export type NavSectionId =
  | 'overview'
  | 'digital-twin-3d'
  | 'gas-monitor'
  | 'devices'
  | 'alerts'
  | 'history'
  | 'settings';

const NAV_ITEMS: Array<{
  id: NavSectionId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'overview', label: 'Tổng quan', icon: LayoutDashboard },
  { id: 'digital-twin-3d', label: 'Mô hình 3D', icon: Box },
  { id: 'gas-monitor', label: 'Giám sát môi trường', icon: Gauge },
  { id: 'devices', label: 'Thiết bị', icon: Cpu },
  { id: 'alerts', label: 'Cảnh báo & Thông báo', icon: ShieldAlert },
  { id: 'history', label: 'Lịch sử & Báo cáo', icon: FileBarChart2 },
  { id: 'settings', label: 'Cài đặt', icon: Settings },
];

export default function App() {
  const [activeNav, setActiveNav] = useState<NavSectionId>('overview');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notificationDrawerOpen, setNotificationDrawerOpen] = useState(false);
  const [selectedAlertId, setSelectedAlertId] = useState<string | null>(null);
  const [overviewTwinSelectedId, setOverviewTwinSelectedId] = useState<TwinComponentId | null>(null);

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('gascheck_theme') === 'dark';
    } catch {
      return false;
    }
  });

  const [snapshot, setSnapshot] = useState<FullSystemSnapshot | null>(null);
  const [historyPoints, setHistoryPoints] = useState<TelemetryPayload[]>([]);
  const [selectedRangeMinutes, setSelectedRangeMinutes] = useState<TimeRangeOption>(60);
  const sourceModeRef = useRef<DataSourceMode>('DEMO');
  const [commandSending,setCommandSending] = useState(false);
  const [commandError,setCommandError] = useState('');
  const [wsConnected, setWsConnected] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);

  // Sync Dark Mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('gascheck_theme', darkMode ? 'dark' : 'light');
    } catch {
      // Ignore
    }
  }, [darkMode]);

  const fetchHistory = useCallback(async (rangeMins: number) => {
    try {
      const requestedMode=sourceModeRef.current;
      const res = await fetch(`/api/history?rangeMinutes=${rangeMins}&mode=${requestedMode}`);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.points) && data.mode === sourceModeRef.current) {
          setHistoryPoints(data.points);
        }
      }
    } catch {
      // Ignore transient network error
    }
  }, []);

  const fetchSnapshot = useCallback(async () => {
    try {
      const res = await fetch('/api/snapshot');
      if (res.ok) {
        const data: FullSystemSnapshot = await res.json();
        sourceModeRef.current=data.mode;
        setSnapshot(data);
        void fetchHistory(selectedRangeMinutes);
      }
    } catch {
      // Ignore
    }
  }, [fetchHistory, selectedRangeMinutes]);

  // Connect WebSocket for realtime updates
  useEffect(() => {
    fetchSnapshot();
    fetchHistory(selectedRangeMinutes);

    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let isUnmounted = false;

    const connectWs = () => {
      if (isUnmounted) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!isUnmounted) setWsConnected(true);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'system:snapshot' && msg.payload) {
            const nextSnap = msg.payload as FullSystemSnapshot;
            const sourceChanged=sourceModeRef.current!==nextSnap.mode;
            sourceModeRef.current=nextSnap.mode;
            if(sourceChanged){setHistoryPoints([]);void fetchHistory(selectedRangeMinutes);}
            setSnapshot(nextSnap);
            if (nextSnap.telemetry) {
              setHistoryPoints((prev) => {
                prev = prev.filter(p=>p.is_simulation === nextSnap.telemetry!.is_simulation);
                const last = prev[prev.length - 1];
                if (last && last.timestamp === nextSnap.telemetry!.timestamp) {
                  return prev;
                }
                return [...prev.slice(-799), nextSnap.telemetry!];
              });
            }
          } else if (msg.type === 'alert:created' && msg.payload) {
            const alert = msg.payload as AlertEvent;
            if(Boolean(alert.isSimulation)===(sourceModeRef.current==='DEMO')) soundAndNotificationService.notifyNewAlert(alert);
          }
        } catch {
          // Ignore malformed WS message
        }
      };

      ws.onclose = () => {
        if (!isUnmounted) {
          setWsConnected(false);
          reconnectTimer = setTimeout(connectWs, 3000);
        }
      };
    };

    connectWs();

    return () => {
      isUnmounted = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (wsRef.current) wsRef.current.close();
    };
  }, [fetchSnapshot, fetchHistory, selectedRangeMinutes]);

  // Refetch history when time range changes
  const handleSelectRangeMinutes = (range: TimeRangeOption) => {
    setSelectedRangeMinutes(range);
    fetchHistory(range);
  };

  // API Handlers
  const handleSelectMode = async (mode: DataSourceMode) => {
    const res = await fetch('/api/mode', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode }),
    });
    if (res.ok) {
      sourceModeRef.current=mode;
      setHistoryPoints([]);
      setCommandError('');
      setSnapshot(await res.json());
      fetchHistory(selectedRangeMinutes);
    }
  };

  const handleTriggerScenario = async (scenario: DemoPresetScenario) => {
    if (snapshot?.mode !== 'DEMO') return;
    const res = await fetch('/api/demo/scenario', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scenario }),
    });
    if (res.ok) {
      setSnapshot(await res.json());
    }
  };

  const handleChangeCustomAdc = async (adc: number) => {
    if (snapshot?.mode !== 'DEMO') return;
    const res = await fetch('/api/demo/adc', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ adc }),
    });
    if (res.ok) {
      setSnapshot(await res.json());
    }
  };

  const handleRunGasLeakScenario = async () => {
    if (snapshot?.mode !== 'DEMO') return;
    const res = await fetch('/api/demo/run-leak-scenario', {
      method: 'POST',
    });
    if (res.ok) {
      setSnapshot(await res.json());
    }
  };

  const handleChangeAirAdc = async (adc: number) => {
    if(snapshot?.mode !== 'DEMO')return;
    const r=await fetch('/api/demo/air-adc',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({adc})});
    if(r.ok)setSnapshot(await r.json());
  };
  const handleNewDemoSession = async () => {
    if(snapshot?.mode !== 'DEMO')return;
    const r=await fetch('/api/demo/new-session',{method:'POST'});
    if(r.ok){setSnapshot(await r.json());fetchHistory(selectedRangeMinutes);}
  };

  const handleAcknowledgeAlert = async (alertId: string) => {
    const res = await fetch(`/api/alerts/${encodeURIComponent(alertId)}/ack`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ acknowledgedBy: 'Trực ban Hệ thống' }),
    });
    if (res.ok) {
      setSnapshot(await res.json());
    }
  };

  const handleMarkAllRead = async () => {
    const res = await fetch('/api/alerts/read-all', { method: 'POST' });
    if (res.ok) {
      setSnapshot(await res.json());
    }
  };

  const handleSendCommand = async (command: DeviceCommandType) => {
    if(commandSending || snapshot?.lastCommandResult?.status==='PENDING')return;
    if(snapshot?.mode==='LIVE' && (!wsConnected || snapshot.effectiveState.isStale)){setCommandError('Dữ liệu cũ hoặc mất kết nối, không gửi lệnh.');return;}
    setCommandSending(true);setCommandError('');
    try {
      const res=await fetch('/api/command',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({command,deviceId:telemetry?.device_id??'n19-gascheck-01'})});
      const data=await res.json();
      if(data.snapshot)setSnapshot(data.snapshot);
      if(!res.ok)setCommandError(data.error??'Không thể gửi lệnh');
    } catch {setCommandError('Không kết nối được backend để gửi lệnh');}
    finally {setCommandSending(false);}
  };

  const handleSaveThresholds = async (
    next: Partial<ThresholdConfig>
  ): Promise<{ ok: boolean; error?: string }> => {
    const res = await fetch('/api/thresholds', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(next),
    });
    const data = await res.json();
    if (res.ok && data.snapshot) {
      setSnapshot(data.snapshot);
      return { ok: true };
    }
    return { ok: false, error: data.error };
  };

  const effectiveStateInfo = snapshot && !wsConnected ? {effectiveState:'OFFLINE' as const,isStale:true,ageMs:null,statusLabelVi:'MẤT KẾT NỐI WEB',descriptionVi:'Không có luồng cập nhật từ backend. Không coi dữ liệu cuối cùng là trạng thái hiện tại.'} : snapshot?.effectiveState ?? {
    effectiveState: 'OFFLINE' as const,
    isStale: true,
    ageMs: null,
    statusLabelVi: 'ĐANG KẾT NỐI...',
    descriptionVi: 'Đang đồng bộ trạng thái từ máy chủ GasCheck...',
  };

  const telemetry = snapshot?.telemetry ?? null;
  const thresholds = snapshot?.thresholds ?? DEFAULT_THRESHOLDS;
  const alerts = snapshot?.alerts ?? [];
  const unreadCount = snapshot?.unreadAlertCount ?? 0;
  const mode = snapshot?.mode ?? 'DEMO';
  const esp32Online = snapshot?.esp32Health.online ?? false;
  const mqttConnected = snapshot?.mqttStatus.connected ?? false;

  useEffect(() => {
    soundAndNotificationService.startSafetyMonitor();
    const unlock = () => {
      if (soundAndNotificationService.isSoundEnabled()) {
        void soundAndNotificationService.activateAudio();
      }
    };
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      soundAndNotificationService.stopSafetyMonitor();
    };
  }, []);

  useEffect(() => {
    soundAndNotificationService.updateSafetyState(
      effectiveStateInfo.effectiveState,
      telemetry?.alarm_phase_ms ?? ((telemetry?.uptime_sec ?? 0) * 1000) % 2000,
    );
  }, [effectiveStateInfo.effectiveState, telemetry?.timestamp, telemetry?.alarm_phase_ms, mode]);

  const lastUpdateStr = telemetry?.timestamp
    ? new Date(telemetry.timestamp).toLocaleTimeString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : '--:--:--';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <div className="flex min-h-screen">
        {/* Desktop Left Sidebar (Home Assistant Style) */}
        <aside
          aria-label="Thanh điều hướng chính"
          className={`hidden flex-col justify-between border-r border-slate-200 bg-white transition-all duration-200 lg:flex dark:border-slate-800 dark:bg-slate-900 ${
            sidebarCollapsed ? 'w-20' : 'w-64'
          }`}
        >
          <div>
            {/* Sidebar Brand Header */}
            <div className="flex h-16 items-center justify-between border-b border-slate-200 px-4 dark:border-slate-800">
              <div className="flex items-center gap-3 overflow-hidden">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-cyan-600 text-white shadow-xs">
                  <Flame className="h-5 w-5" />
                </div>
                {!sidebarCollapsed && (
                  <div className="min-w-0">
                    <span className="block truncate text-base font-bold tracking-tight text-slate-900 dark:text-white">
                      GasCheck
                    </span>
                    <span className="block truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      IoT Safety Dashboard V2
                    </span>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => setSidebarCollapsed((c) => !c)}
                aria-label={sidebarCollapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
              >
                {sidebarCollapsed ? (
                  <ChevronRight className="h-4 w-4" />
                ) : (
                  <ChevronLeft className="h-4 w-4" />
                )}
              </button>
            </div>

            {/* Navigation Items */}
            <nav className="space-y-1 p-3">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeNav === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveNav(item.id)}
                    title={sidebarCollapsed ? item.label : undefined}
                    className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-cyan-50 text-cyan-700 dark:bg-cyan-950/60 dark:text-cyan-300'
                        : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-white'
                    }`}
                  >
                    <div className="flex items-center gap-3 overflow-hidden">
                      <Icon
                        className={`h-5 w-5 shrink-0 ${
                          isActive ? 'text-cyan-600 dark:text-cyan-400' : ''
                        }`}
                      />
                      {!sidebarCollapsed && (
                        <span className="truncate whitespace-nowrap">{item.label}</span>
                      )}
                    </div>

                    {!sidebarCollapsed && item.id === 'alerts' && unreadCount > 0 && (
                      <span className="font-mono text-xs font-bold text-red-600 dark:text-red-400 tabular-nums">
                        {unreadCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Sidebar Footer Hardware Node Info */}
          <div className="border-t border-slate-200 p-4 dark:border-slate-800">
            {!sidebarCollapsed ? (
              <div className="space-y-1.5 text-xs text-slate-500 dark:text-slate-400">
                <div className="flex items-center justify-between">
                  <span>Thiết bị:</span>
                  <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                    n19-gascheck-01
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span>WebSocket:</span>
                  <span
                    className={`font-mono font-semibold ${
                      wsConnected ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600'
                    }`}
                  >
                    {wsConnected ? 'REALTIME' : 'RECONNECTING'}
                  </span>
                </div>
              </div>
            ) : (
              <div className="flex justify-center">
                <Activity
                  className={`h-4 w-4 ${
                    wsConnected ? 'text-emerald-500' : 'text-amber-500'
                  }`}
                />
              </div>
            )}
          </div>
        </aside>

        {/* Mobile Sidebar Drawer */}
        {mobileMenuOpen && (
          <div
            className="fixed inset-0 z-50 flex bg-slate-950/50 lg:hidden"
            onClick={() => setMobileMenuOpen(false)}
          >
            <div
              className="flex h-full w-64 flex-col justify-between bg-white p-4 dark:bg-slate-900"
              onClick={(e) => e.stopPropagation()}
            >
              <div>
                <div className="flex items-center justify-between border-b border-slate-200 pb-4 dark:border-slate-800">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-600 text-white">
                      <Flame className="h-4 w-4" />
                    </div>
                    <span className="text-base font-bold text-slate-900 dark:text-white">
                      GasCheck V2
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen(false)}
                    aria-label="Đóng menu điều hướng"
                    className="rounded-lg p-1 text-slate-500"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <nav className="mt-4 space-y-1">
                  {NAV_ITEMS.map((item) => {
                    const Icon = item.icon;
                    const isActive = activeNav === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setActiveNav(item.id);
                          setMobileMenuOpen(false);
                        }}
                        className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium ${
                          isActive
                            ? 'bg-cyan-50 text-cyan-700 dark:bg-cyan-950/60 dark:text-cyan-300'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <Icon className="h-5 w-5" />
                          <span>{item.label}</span>
                        </div>
                        {item.id === 'alerts' && unreadCount > 0 && (
                          <span className="font-mono text-xs font-bold text-red-600 tabular-nums">
                            {unreadCount}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </nav>
              </div>
            </div>
          </div>
        )}

        {/* Right Main Column (Top Navigation + Viewport Content) */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Top Navigation Bar */}
          <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white/95 px-4 backdrop-blur-xs sm:px-6 dark:border-slate-800 dark:bg-slate-900/95">
            {/* Left Zone: Mobile Menu Button + Page Title / Brand */}
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Mở menu điều hướng"
                className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <Menu className="h-5 w-5" />
              </button>

              <div className="flex items-center gap-2.5 min-w-0">
                <span className="font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
                  {NAV_ITEMS.find((n) => n.id === activeNav)?.label ?? 'Tổng quan'}
                </span>
                <span aria-hidden="true" className="hidden text-slate-300 sm:inline dark:text-slate-700">
                  /
                </span>
                <span className="hidden truncate text-xs text-slate-500 sm:inline dark:text-slate-400">
                  ESP32 · MQ2 · MQ135 · Van gas · Quạt
                </span>
              </div>
            </div>

            {/* Center Zone: Connection Telemetry Text Status (Unboxed clean metadata) */}
            <div className="hidden xl:flex items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
              <span>
                ESP32:{' '}
                <strong
                  className={`font-mono ${
                    esp32Online
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {esp32Online ? 'ONLINE' : 'OFFLINE'}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                MQTT:{' '}
                <strong
                  className={`font-mono ${
                    mqttConnected
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {mqttConnected ? 'CONNECTED' : 'DISCONNECTED'}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Cập nhật:{' '}
                <strong className="font-mono text-slate-900 dark:text-white tabular-nums">
                  {lastUpdateStr}
                </strong>
              </span>
            </div>

            {/* Right Zone: Mode Switch + Notification Bell + Dark Mode Toggle */}
            <div className="flex items-center gap-2.5 shrink-0">
              {/* LIVE MQTT / DEMO 3D Mode Switcher */}
              <div
                role="group"
                aria-label="Chuyển đổi chế độ nguồn dữ liệu"
                className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800"
              >
                <button
                  type="button"
                  onClick={() => handleSelectMode('DEMO')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                    mode === 'DEMO'
                      ? 'bg-cyan-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  <Box className="h-3.5 w-3.5" />
                  <span>DEMO 3D</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectMode('LIVE')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                    mode === 'LIVE'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  <span className="relative flex h-2 w-2">
                    {mode === 'LIVE' && (
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-200 opacity-75"></span>
                    )}
                    <span
                      className={`relative inline-flex rounded-full h-2 w-2 ${
                        mode === 'LIVE' ? 'bg-white' : 'bg-emerald-500'
                      }`}
                    ></span>
                  </span>
                  <span>LIVE MQTT</span>
                </button>
              </div>

              {/* Notification Center Bell Button */}
              <button
                type="button"
                onClick={() => setNotificationDrawerOpen(true)}
                aria-label={`Trung tâm thông báo (${unreadCount} chưa đọc)`}
                className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 font-mono text-[10px] font-bold text-white tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </button>

              {/* Light / Dark Mode Button */}
              <button
                type="button"
                onClick={() => setDarkMode((d) => !d)}
                aria-label={darkMode ? 'Chuyển sang chế độ sáng' : 'Chuyển sang chế độ tối'}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
              >
                {darkMode ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
              </button>
            </div>
          </header>

          {/* Main Workspace Content */}
          <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 sm:p-6">
            {/* Global Real-time Danger Alert Banner & Persistent Critical Toast */}
            <AlertBanner
              effectiveState={effectiveStateInfo.effectiveState}
              telemetry={telemetry}
              alerts={alerts}
              onAcknowledgeAlert={handleAcknowledgeAlert}
              onOpenNotificationCenter={() => setNotificationDrawerOpen(true)}
              onNavigateToAlerts={() => setActiveNav('alerts')}
            />

            <CommandFeedback sending={commandSending} error={commandError} result={snapshot?.lastCommandResult ?? null} />

            {/* View 1: Overview Dashboard */}
            {activeNav === 'overview' && (
              <div className="space-y-6">
                {/* 4.1 System Status Card */}
                <SystemStatusCard
                  effectiveState={effectiveStateInfo.effectiveState}
                  statusLabelVi={effectiveStateInfo.statusLabelVi}
                  descriptionVi={effectiveStateInfo.descriptionVi}
                  ageMs={effectiveStateInfo.ageMs}
                  telemetry={telemetry}
                  mode={mode}
                  onReset={commandSending || snapshot?.lastCommandResult?.status==='PENDING' ? undefined : () => handleSendCommand('REQUEST_RESET')}
                />

                {/* 4.1.5 Interactive 3D Digital Twin Live Panel */}
                <section
                  aria-label="Mô hình 3D tương tác đồng bộ IoT"
                  className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="mb-3 flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                    <div>
                      <div className="flex items-center gap-2">
                        <Box className="h-4 w-4 text-cyan-600 dark:text-cyan-400" />
                        <h3 className="text-base font-bold text-slate-900 dark:text-white">
                          Mô hình Sa bàn 3D Tương tác (Digital Twin V2)
                        </h3>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        Đồng bộ thời gian thực với cảm biến MQ2, 3 LED, còi Buzzer và cơ cấu Servo van gas SG90.
                      </p>
                    </div>

                  </div>

                  <GasCheckTwin3D
                    compact
                    telemetry={telemetry}
                    effectiveState={effectiveStateInfo.effectiveState}
                    thresholds={thresholds}
                    esp32Online={esp32Online}
                    mqttConnected={mqttConnected}
                    testAlarmActive={snapshot?.testAlarmActive ?? false}
                    darkMode={darkMode}
                    selectedId={overviewTwinSelectedId}
                    onSelectComponent={(id) => setOverviewTwinSelectedId(id)}
                    onExpandToFullPage={() => setActiveNav('digital-twin-3d')}
                  />
                </section>

                <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                  <GasGauge telemetry={telemetry} effectiveState={effectiveStateInfo.effectiveState} thresholds={thresholds} historyPoints={historyPoints}/>
                  <AirGauge telemetry={telemetry} effectiveState={effectiveStateInfo.effectiveState} historyPoints={historyPoints}/>
                </div>
                <DeviceStatusCards telemetry={telemetry} effectiveState={effectiveStateInfo.effectiveState} esp32Health={snapshot?.esp32Health ?? {online:false,lastSeen:null,rssi:null,uptimeSec:null,firmwareVersion:'N/A',ipAddress:null,freeHeapBytes:null}}/>

                {/* 4.4 Gas History Chart */}
                <GasHistoryChart
                mode={mode}
                  points={historyPoints}
                  thresholds={thresholds}
                  selectedRangeMinutes={selectedRangeMinutes}
                  onSelectRangeMinutes={handleSelectRangeMinutes}
                />

                {/* 4.5 Simulation Workbench (synced with 3D Twin & Dashboard) */}
                <DemoControls
                  mode={mode}
                  activeScenario={snapshot?.demoScenario ?? 'NORMAL'}
                  currentAdc={telemetry?.gas_raw ?? 685}
                  currentAirAdc={telemetry?.air_raw}
                  onChangeAirAdc={handleChangeAirAdc}
                  onNewSession={handleNewDemoSession}
                  thresholds={thresholds}
                  scenarioRunner={
                    snapshot?.scenarioRunner ?? {
                      active: false,
                      stepIndex: 0,
                      totalSteps: 5,
                      stepLabelVi: 'Sẵn sàng chạy kịch bản mô phỏng',
                      startedAt: null,
                    }
                  }
                  onSelectMode={handleSelectMode}
                  onTriggerScenario={handleTriggerScenario}
                  onChangeCustomAdc={handleChangeCustomAdc}
                  onRunGasLeakScenario={handleRunGasLeakScenario}
                />
              </div>
            )}

            {/* View 1.5: Interactive 3D Digital Twin Studio */}
            {activeNav === 'digital-twin-3d' && (
              <DigitalTwin3DPage
                mode={mode}
                activeScenario={snapshot?.demoScenario ?? 'NORMAL'}
                scenarioRunner={
                  snapshot?.scenarioRunner ?? {
                    active: false,
                    stepIndex: 0,
                    totalSteps: 5,
                    stepLabelVi: 'Sẵn sàng chạy kịch bản mô phỏng 3D',
                    startedAt: null,
                  }
                }
                testAlarmActive={snapshot?.testAlarmActive ?? false}
                telemetry={telemetry}
                effectiveState={effectiveStateInfo.effectiveState}
                esp32Health={
                  snapshot?.esp32Health ?? {
                    online: false,
                    lastSeen: null,
                    rssi: null,
                    uptimeSec: null,
                    firmwareVersion: 'N/A',
                    ipAddress: null,
                    freeHeapBytes: null,
                  }
                }
                mqttStatus={
                  snapshot?.mqttStatus ?? {
                    connected: false,
                    brokerUrl: 'mqtt://broker.hivemq.com:1883',
                    lastMessageAt: null,
                    reconnectCount: 0,
                    subscribedTopics: [],
                    error: null,
                  }
                }
                thresholds={thresholds}
                lastCommandResult={snapshot?.lastCommandResult ?? null}
                darkMode={darkMode}
                onSelectMode={handleSelectMode}
                onTriggerScenario={handleTriggerScenario}
                onChangeCustomAdc={handleChangeCustomAdc}
                onRunGasLeakScenario={handleRunGasLeakScenario}
                onSendCommand={handleSendCommand}
              />
            )}

            {/* View 2: Detailed Gas Monitoring */}
            {activeNav === 'gas-monitor' && (
              <GasMonitorPage
                telemetry={telemetry}
                effectiveState={effectiveStateInfo.effectiveState}
                thresholds={thresholds}
                historyPoints={historyPoints}
                alerts={alerts}
                selectedRangeMinutes={selectedRangeMinutes}
                onSelectRangeMinutes={handleSelectRangeMinutes}
              />
            )}

            {/* View 3: Devices & Safe Hardware Commands */}
            {activeNav === 'devices' && (
              <DevicesPage
                commandPending={commandSending || snapshot?.lastCommandResult?.status==='PENDING'}
                telemetry={telemetry}
                esp32Health={
                  snapshot?.esp32Health ?? {
                    online: false,
                    lastSeen: null,
                    rssi: null,
                    uptimeSec: null,
                    firmwareVersion: 'N/A',
                    ipAddress: null,
                    freeHeapBytes: null,
                  }
                }
                effectiveState={effectiveStateInfo.effectiveState}
                thresholds={thresholds}
                lastCommandResult={snapshot?.lastCommandResult ?? null}
                onSendCommand={handleSendCommand}
              />
            )}

            {/* View 4: Alerts & Lifecycle Management */}
            {activeNav === 'alerts' && (
              <AlertsPage
                mode={mode}
                alerts={alerts}
                selectedAlertId={selectedAlertId}
                onSelectAlertId={setSelectedAlertId}
                onAcknowledgeAlert={handleAcknowledgeAlert}
                onMarkAllRead={handleMarkAllRead}
              />
            )}

            {/* View 5: History & CSV Reports */}
            {activeNav === 'history' && (
              <HistoryReportsPage
                mode={mode}
                historyPoints={historyPoints}
                alerts={alerts}
                stateLogs={snapshot?.stateLogs ?? []}
              />
            )}

            {/* View 6: Settings */}
            {activeNav === 'settings' && (
              <SettingsPage
                darkMode={darkMode}
                onToggleDarkMode={() => setDarkMode((d) => !d)}
                mode={mode}
                onSelectMode={handleSelectMode}
                mqttStatus={
                  snapshot?.mqttStatus ?? {
                    connected: false,
                    brokerUrl: 'mqtt://broker.hivemq.com:1883',
                    lastMessageAt: null,
                    reconnectCount: 0,
                    subscribedTopics: [],
                    error: null,
                  }
                }
                thresholds={thresholds}
                onSaveThresholds={handleSaveThresholds}
              />
            )}
          </main>
        </div>
      </div>

      {/* Notification Center Drawer */}
      <NotificationCenter
                mode={mode}
        open={notificationDrawerOpen}
        alerts={alerts}
        onClose={() => setNotificationDrawerOpen(false)}
        onAcknowledgeAlert={handleAcknowledgeAlert}
        onMarkAllRead={handleMarkAllRead}
        onViewAlertDetail={(alertId) => {
          setSelectedAlertId(alertId);
          setActiveNav('alerts');
        }}
      />
    </div>
  );
}
