import React, { useMemo } from 'react';
import { Activity, WifiOff } from 'lucide-react';
import { AlertEvent, EffectiveDisplayState, TelemetryPayload, ThresholdConfig } from '../../shared/gascheckCore';
import { GasGauge } from '../GasGauge';
import { AirGauge } from '../AirGauge';
import { GasHistoryChart, TimeRangeOption } from '../GasHistoryChart';

interface GasMonitorPageProps {
  telemetry: TelemetryPayload | null;
  effectiveState: EffectiveDisplayState;
  thresholds: ThresholdConfig;
  historyPoints: TelemetryPayload[];
  alerts: AlertEvent[];
  selectedRangeMinutes: TimeRangeOption;
  onSelectRangeMinutes: (range: TimeRangeOption) => void;
}
export const GasMonitorPage: React.FC<GasMonitorPageProps> = ({ telemetry, effectiveState, thresholds, historyPoints, alerts, selectedRangeMinutes, onSelectRangeMinutes }) => {
  const source = telemetry?.is_simulation ? 'DEMO' : 'LIVE';
  const points = useMemo(() => historyPoints.filter(p => p.is_simulation === (source === 'DEMO') && p.timestamp >= Date.now() - selectedRangeMinutes * 60_000), [historyPoints, source, selectedRangeMinutes]);
  const airPoints = points.filter(p => typeof p.air_raw === 'number');
  const exceedances = points.filter(p => p.sensor_fault || p.gas_raw >= thresholds.warning || p.air_quality === 'POOR' || (p.air_raw ?? 0) >= 2000).slice(-15).reverse();
  const avg = (values: number[]) => values.length ? `${Math.round(values.reduce((sum, v) => sum + v, 0) / values.length)} ADC` : 'N/A';
  const stats = [
    ['MQ2 trung bình', avg(points.map(p => p.gas_raw)), `${points.length} mẫu`],
    ['MQ135 trung bình', avg(airPoints.map(p => p.air_raw!)), `${airPoints.length} mẫu có air_raw`],
    ['MQ135 POOR', `${airPoints.filter(p => p.air_quality === 'POOR' || p.air_raw! >= 2000).length} mẫu`, 'Theo telemetry / ngưỡng 2000 ADC'],
    ['Sự kiện đã ghi', `${alerts.filter(a => a.isSimulation === (source === 'DEMO')).length}`, `Nguồn ${source}`],
  ];
  return <div className="space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-2"><div><h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">Giám sát môi trường</h1><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">MQ2 và MQ135 · tín hiệu ADC 0–4095 · dữ liệu {source}.</p></div><span className="font-mono text-xs font-semibold text-slate-600 dark:text-slate-300">{effectiveState}</span></div>
    {(effectiveState === 'OFFLINE' || effectiveState === 'STALE' || telemetry?.sensor_fault) && <div className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"><WifiOff className="h-5 w-5 shrink-0" /><div><strong>{telemetry?.sensor_fault ? 'Thiết bị báo lỗi cảm biến' : `Dữ liệu ${effectiveState}`}</strong><p className="mt-1">Cần kiểm tra tín hiệu và kết nối. Giá trị cuối cùng chỉ dùng để tham khảo, không xác nhận tình trạng môi trường hiện tại.</p></div></div>}
    <div className="grid items-stretch gap-6 xl:grid-cols-2"><GasGauge telemetry={telemetry} effectiveState={effectiveState} thresholds={thresholds} historyPoints={points} /><AirGauge telemetry={telemetry} effectiveState={effectiveState} historyPoints={points} /></div>
    <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">{stats.map(([label, value, note]) => <div key={label} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"><p className="text-xs text-slate-500">{label}</p><p className="mt-2 font-mono text-xl font-bold text-slate-900 dark:text-white">{value}</p><p className="mt-1 text-[11px] text-slate-500">{note}</p></div>)}</div>
    <GasHistoryChart points={points} mode={source} thresholds={thresholds} selectedRangeMinutes={selectedRangeMinutes} onSelectRangeMinutes={onSelectRangeMinutes} />
    <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"><h3 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white"><Activity className="h-5 w-5 text-cyan-600" />Mẫu vượt ngưỡng gần nhất</h3><p className="mt-1 text-xs text-slate-500">MQ2 WARNING {thresholds.warning} / DANGER {thresholds.danger} ADC. MQ135 POOR 2000 / phục hồi 1800 ADC. ADC là tín hiệu điện, không phải AQI hoặc ppm.</p>
      <div className="mt-4 overflow-x-auto"><table className="w-full whitespace-nowrap text-left text-xs"><thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800"><tr>{['Thời gian', 'Trạng thái', 'MQ2 thô / đã lọc', 'MQ135', 'Van theo telemetry', 'Quạt'].map(t => <th key={t} className="px-3 py-3 font-semibold">{t}</th>)}</tr></thead><tbody className="divide-y divide-slate-100 text-slate-700 dark:divide-slate-800 dark:text-slate-300">{exceedances.length ? exceedances.map((p, i) => <tr key={`${p.timestamp}-${i}`}><td className="px-3 py-3 font-mono">{new Date(p.timestamp).toLocaleTimeString('vi-VN')}</td><td className="px-3 py-3 font-semibold">{p.state}</td><td className="px-3 py-3 font-mono">{p.gas_raw} / {p.gas_filtered} ADC</td><td className="px-3 py-3 font-mono">{p.air_raw === undefined ? 'N/A' : `${p.air_raw} ADC`} · {p.air_quality ?? 'UNKNOWN'}</td><td className="px-3 py-3">{p.valve ?? p.window}</td><td className="px-3 py-3">{typeof p.fan === 'boolean' ? p.fan ? 'ON' : 'OFF' : 'UNKNOWN'}</td></tr>) : <tr><td colSpan={6} className="py-8 text-center text-slate-500">Chưa ghi nhận mẫu vượt ngưỡng trong khoảng thời gian này.</td></tr>}</tbody></table></div>
    </section>
  </div>;
};
