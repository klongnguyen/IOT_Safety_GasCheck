import React, { useMemo, useState } from 'react';
import { LineChart, Maximize2, Minimize2 } from 'lucide-react';
import { DataSourceMode, TelemetryPayload, ThresholdConfig } from '../shared/gascheckCore';

export type TimeRangeOption = 15 | 60 | 360 | 1440 | 10080;
interface GasHistoryChartProps {
  points: TelemetryPayload[];
  thresholds: ThresholdConfig;
  selectedRangeMinutes: TimeRangeOption;
  onSelectRangeMinutes: (range: TimeRangeOption) => void;
  loading?: boolean;
  mode?: DataSourceMode;
}
const RANGE_OPTIONS: Array<{ value: TimeRangeOption; label: string }> = [
  { value: 15, label: '15 phút' }, { value: 60, label: '1 giờ' },
  { value: 360, label: '6 giờ' }, { value: 1440, label: '24 giờ' }, { value: 10080, label: '7 ngày' },
];
type SensorView = 'MQ2' | 'MQ135' | 'BOTH';

export const GasHistoryChart: React.FC<GasHistoryChartProps> = ({ points, thresholds, selectedRangeMinutes, onSelectRangeMinutes, loading = false, mode }) => {
  const [sensor, setSensor] = useState<SensorView>('BOTH');
  const [showFiltered, setShowFiltered] = useState(true);
  const [autoZoomY, setAutoZoomY] = useState(false);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const source = mode ?? (points[points.length - 1]?.is_simulation ? 'DEMO' : 'LIVE');
  const visible = useMemo(() => {
    const cutoff = Date.now() - selectedRangeMinutes * 60_000;
    return points.filter(p => p.timestamp >= cutoff && p.is_simulation === (source === 'DEMO')).sort((a, b) => a.timestamp - b.timestamp);
  }, [points, selectedRangeMinutes, source]);
  const showGas = sensor !== 'MQ135';
  const showAir = sensor !== 'MQ2';
  const airCount = visible.filter(p => typeof p.air_raw === 'number' && Number.isFinite(p.air_raw)).length;
  const width = 820, height = 285, left = 48, right = 20, top = 24, bottom = 32;
  const plotW = width - left - right, plotH = height - top - bottom;
  const thresholdLines = [
    ...(showGas ? [{ value: thresholds.warning, label: 'MQ2 WARNING', color: '#d97706' }, { value: thresholds.danger, label: 'MQ2 DANGER', color: '#dc2626' }] : []),
    ...(showAir ? [{ value: 2000, label: 'MQ135 POOR', color: '#10b981' }, { value: 1800, label: 'MQ135 phục hồi', color: '#64748b' }] : []),
  ];
  const maximum = Math.max(500, ...thresholdLines.map(l => l.value + 200), ...visible.flatMap(p => [showGas ? p.gas_raw : 0, showGas && showFiltered ? p.gas_filtered : 0, showAir ? p.air_raw ?? 0 : 0]));
  const yMax = autoZoomY ? Math.min(4095, Math.ceil(maximum / 500) * 500) : 4095;
  const y = (v: number) => top + plotH * (1 - Math.max(0, Math.min(yMax, v)) / yMax);
  const firstTime = visible[0]?.timestamp ?? 0;
  const lastTime = visible[visible.length - 1]?.timestamp ?? firstTime;
  const x = (p: TelemetryPayload) => lastTime === firstTime ? left + plotW / 2 : left + (p.timestamp - firstTime) / (lastTime - firstTime) * plotW;
  // Start a new segment after a missing sample; never interpolate missing MQ135 history.
  const linePath = (key: 'gas_raw' | 'gas_filtered' | 'air_raw') => {
    let connected = false;
    return visible.map(p => {
      const value = p[key];
      if (typeof value !== 'number' || !Number.isFinite(value)) { connected = false; return ''; }
      const command = connected ? 'L' : 'M'; connected = true;
      return `${command}${x(p).toFixed(1)},${y(value).toFixed(1)}`;
    }).join(' ');
  };
  const active = hoveredIdx !== null ? visible[hoveredIdx] : visible[visible.length - 1];
  const button = (selected: boolean) => `rounded-md px-2.5 py-1.5 text-xs font-medium cursor-pointer ${selected ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white' : 'text-slate-600 dark:text-slate-400'}`;
  return <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h3 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white"><LineChart className="h-5 w-5 text-cyan-600 dark:text-cyan-400" />Lịch sử tín hiệu cảm biến <span className="text-xs text-slate-500">{source}</span></h3><p className="mt-1 text-xs text-slate-500">ADC 0–4095 · chỉ hiển thị mẫu đã nhận và lưu trong khoảng thời gian được chọn.</p></div>
      <div role="group" aria-label="Chọn cảm biến biểu đồ" className="flex rounded-lg bg-slate-100 p-1 dark:bg-slate-800">{(['MQ2', 'MQ135', 'BOTH'] as const).map(value => <button key={value} type="button" aria-pressed={sensor === value} onClick={() => setSensor(value)} className={button(sensor === value)}>{value === 'BOTH' ? 'Cả hai' : value}</button>)}</div>
    </div>
    <div className="mt-4 flex flex-wrap items-center gap-2">
      <div role="group" aria-label="Chọn khoảng thời gian biểu đồ" className="flex flex-wrap rounded-lg bg-slate-100 p-1 dark:bg-slate-800">{RANGE_OPTIONS.map(opt => <button key={opt.value} type="button" aria-pressed={selectedRangeMinutes === opt.value} onClick={() => onSelectRangeMinutes(opt.value)} className={button(selectedRangeMinutes === opt.value)}>{opt.label}</button>)}</div>
      {showGas && <button type="button" aria-pressed={showFiltered} onClick={() => setShowFiltered(v => !v)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs text-indigo-600 dark:border-slate-700 dark:text-indigo-400">{showFiltered ? 'Ẩn MQ2 đã lọc' : 'Hiện MQ2 đã lọc'}</button>}
      <button type="button" aria-pressed={autoZoomY} onClick={() => setAutoZoomY(v => !v)} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-700 dark:border-slate-700 dark:text-slate-300">{autoZoomY ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}{autoZoomY ? 'Toàn dải 4095' : 'Phóng to'}</button>
    </div>
    {active && <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 rounded-lg bg-slate-50 px-3 py-2 font-mono text-xs text-slate-600 dark:bg-slate-800/50 dark:text-slate-300"><span>{new Date(active.timestamp).toLocaleTimeString('vi-VN')}</span>{showGas && <span className="text-cyan-700 dark:text-cyan-400">MQ2: {active.gas_raw} ADC{showFiltered ? ` · đã lọc ${active.gas_filtered}` : ''}</span>}{showAir && <span className="text-emerald-700 dark:text-emerald-400">MQ135: {active.air_raw === undefined ? 'N/A' : `${active.air_raw} ADC`}</span>}<span>{active.state}</span></div>}
    <div className="relative mt-3">
      {loading ? <div className="flex h-[285px] items-center justify-center text-sm text-slate-500">Đang tải lịch sử cảm biến…</div> : visible.length === 0 || (sensor === 'MQ135' && airCount === 0) ? <div className="flex h-[285px] items-center justify-center rounded-lg border border-dashed border-slate-200 px-4 text-center text-sm text-slate-500 dark:border-slate-800">{sensor === 'MQ135' && visible.length > 0 ? 'Các bản ghi này chưa lưu air_raw. Chưa có lịch sử MQ135.' : `Chưa có dữ liệu ${source} trong khoảng thời gian này.`}</div> : <svg role="img" aria-label={`Biểu đồ ${sensor === 'BOTH' ? 'MQ2 và MQ135' : sensor}, ADC theo thời gian, nguồn ${source}`} viewBox={`0 0 ${width} ${height}`} className="h-auto min-h-[200px] w-full select-none" onMouseLeave={() => setHoveredIdx(null)}>
        {[0, .25, .5, .75, 1].map(step => <g key={step}><line x1={left} x2={width - right} y1={y(step * yMax)} y2={y(step * yMax)} className="stroke-slate-100 dark:stroke-slate-800" /><text x={left - 8} y={y(step * yMax) + 4} textAnchor="end" className="fill-slate-400 font-mono text-[10px]">{Math.round(step * yMax)}</text></g>)}
        {thresholdLines.map(l => <g key={l.label}><line x1={left} x2={width - right} y1={y(l.value)} y2={y(l.value)} stroke={l.color} strokeDasharray="5 4" /><text x={width - right - 4} y={y(l.value) - 5} textAnchor="end" fill={l.color} className="font-mono text-[10px]">{l.label} {l.value}</text></g>)}
        {showGas && <path d={linePath('gas_raw')} fill="none" stroke="#0891b2" strokeWidth="2.3" />}{showGas && showFiltered && <path d={linePath('gas_filtered')} fill="none" stroke="#6366f1" strokeWidth="1.7" strokeDasharray="3 3" />}{showAir && <path d={linePath('air_raw')} fill="none" stroke="#10b981" strokeWidth="2.3" />}
        {showAir && visible.map((p, i) => p.air_raw !== undefined && visible[i - 1]?.air_raw === undefined && visible[i + 1]?.air_raw === undefined ? <circle key={`air-${p.timestamp}-${i}`} cx={x(p)} cy={y(p.air_raw)} r="3" fill="#10b981" /> : null)}
        {visible.length === 1 && <g>{showGas && <circle cx={x(visible[0])} cy={y(visible[0].gas_raw)} r="3" fill="#0891b2" />}{showAir && visible[0].air_raw !== undefined && <circle cx={x(visible[0])} cy={y(visible[0].air_raw)} r="3" fill="#10b981" />}</g>}
        {[0, .25, .5, .75, 1].map((fraction, i) => <text key={i} x={left + fraction * plotW} y={height - 8} textAnchor="middle" className="fill-slate-400 font-mono text-[10px]">{new Date(firstTime + fraction * (lastTime - firstTime)).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}</text>)}
        {hoveredIdx !== null && active && <line x1={x(active)} x2={x(active)} y1={top} y2={top + plotH} stroke="#64748b" strokeDasharray="2 2" />}
        <rect x={left} y={top} width={plotW} height={plotH} fill="transparent" className="cursor-crosshair" onMouseMove={e => { const rect = e.currentTarget.getBoundingClientRect(); const time = firstTime + Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)) * (lastTime - firstTime); let nearest = 0; visible.forEach((p, i) => { if (Math.abs(p.timestamp - time) < Math.abs(visible[nearest].timestamp - time)) nearest = i; }); setHoveredIdx(nearest); }} />
      </svg>}
    </div>
    <div className="mt-2 flex flex-wrap gap-4 text-xs text-slate-500">{showGas && <span className="text-cyan-700 dark:text-cyan-400">━ MQ2 thô</span>}{showGas && showFiltered && <span className="text-indigo-600 dark:text-indigo-400">┄ MQ2 đã lọc</span>}{showAir && <span className="text-emerald-700 dark:text-emerald-400">━ MQ135 · {airCount}/{visible.length} mẫu có dữ liệu</span>}</div>
    {showAir && airCount < visible.length && <p className="mt-2 text-xs text-slate-500">Khoảng trống MQ135 là dữ liệu chưa được lưu; không quy đổi thành 0 ADC.</p>}
  </section>;
};
