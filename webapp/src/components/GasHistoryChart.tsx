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
  const [hover, setHover] = useState<{fraction:number; vertical:number} | null>(null);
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
    ...(showGas ? [{ value: thresholds.warning, label: 'MQ2 cảnh báo', color: '#d97706' }, { value: thresholds.danger, label: 'MQ2 nguy hiểm', color: '#dc2626' }] : []),
    ...(showAir ? [{ value: 2000, label: 'MQ135 không khí kém', color: '#0d9488' }, { value: 1800, label: 'MQ135 phục hồi', color: '#64748b' }] : []),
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
  const duration = lastTime - firstTime;
  const series = [
    { key: 'gas_raw', label: 'MQ2 thô', color: '#0891b2', enabled: showGas },
    { key: 'gas_filtered', label: 'MQ2 đã lọc', color: '#6366f1', enabled: showGas && showFiltered },
    { key: 'air_raw', label: 'MQ135', color: '#10b981', enabled: showAir },
  ] as const;
  const lines = series.filter(line => line.enabled);
  const active = useMemo(() => {
    if (!hover || !visible.length || loading || (sensor === 'MQ135' && !airCount)) return;
    const time = firstTime + hover.fraction * duration;
    let lo = 0, hi = visible.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (visible[mid].timestamp < time) lo = mid + 1;
      else hi = mid;
    }
    return lo && time - visible[lo - 1].timestamp < visible[lo].timestamp - time ? visible[lo - 1] : visible[lo];
  }, [hover, visible, firstTime, duration, loading, sensor, airCount]);
  const tickLabel = (time: number) => {
    const date = new Date(time);
    if (duration >= 4 * 86400000) return date.toLocaleDateString('vi-VN', { day:'2-digit', month:'2-digit' });
    return date.toLocaleTimeString('vi-VN', { hour:'2-digit', minute:'2-digit', second:duration < 240000 ? '2-digit' : undefined });
  };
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
    <div className="relative mt-3">
      {loading ? <div className="flex h-[285px] items-center justify-center text-sm text-slate-500">Đang tải lịch sử cảm biến…</div> : visible.length === 0 || (sensor === 'MQ135' && airCount === 0) ? <div className="flex h-[285px] items-center justify-center rounded-lg border border-dashed border-slate-200 px-4 text-center text-sm text-slate-500 dark:border-slate-800">{sensor === 'MQ135' && visible.length > 0 ? 'Các bản ghi này chưa lưu air_raw. Chưa có lịch sử MQ135.' : `Chưa có dữ liệu ${source} trong khoảng thời gian này.`}</div> : <svg role="img" aria-label={`Biểu đồ ${sensor === 'BOTH' ? 'MQ2 và MQ135' : sensor}, ADC theo thời gian, nguồn ${source}`} viewBox={`0 0 ${width} ${height}`} className="block h-auto w-full select-none">
        {[0, .25, .5, .75, 1].map(step => <g key={step}><line x1={left} x2={width - right} y1={y(step * yMax)} y2={y(step * yMax)} className="stroke-slate-100 dark:stroke-slate-800" /><text x={left - 8} y={y(step * yMax) + 4} textAnchor="end" className="fill-slate-400 font-mono text-[10px]">{Math.round(step * yMax)}</text></g>)}
        {thresholdLines.map(l => <line key={l.label} x1={left} x2={width-right} y1={y(l.value)} y2={y(l.value)} stroke={l.color} strokeOpacity=".7" strokeDasharray="5 4" />)}
        {lines.map(l => <path key={l.key} d={linePath(l.key)} fill="none" stroke={l.color} strokeWidth={l.key === 'gas_filtered' ? 1.7 : 2.3} strokeDasharray={l.key === 'gas_filtered' ? '3 3' : undefined} strokeLinejoin="round" />)}
        {showAir && visible.map((p, i) => p.air_raw !== undefined && visible[i - 1]?.air_raw === undefined && visible[i + 1]?.air_raw === undefined ? <circle key={`air-${p.timestamp}-${i}`} cx={x(p)} cy={y(p.air_raw)} r="3" fill="#10b981" /> : null)}
        {visible.length === 1 && <g>{showGas && <circle cx={x(visible[0])} cy={y(visible[0].gas_raw)} r="3" fill="#0891b2" />}{showAir && visible[0].air_raw !== undefined && <circle cx={x(visible[0])} cy={y(visible[0].air_raw)} r="3" fill="#10b981" />}</g>}
        {(duration === 0 ? [.5] : duration < 4000 ? [0,1] : [0,.25,.5,.75,1]).map(f =>
          <text key={f} x={left + f * plotW} y={height - 8} textAnchor={f===1?'end':'middle'} className="fill-slate-500 font-mono text-[11px] dark:fill-slate-400">{tickLabel(firstTime + f * duration)}</text>)}
        {active && <g>
          <line x1={x(active)} x2={x(active)} y1={top} y2={top+plotH} stroke="#94a3b8" strokeDasharray="3 3" />
          {lines.map(l => {
            const value = active[l.key];
            return typeof value === 'number' && Number.isFinite(value) && <circle key={l.key} cx={x(active)} cy={y(value)} r={4} fill={l.color} stroke="white" strokeWidth={1.5} />;
          })}
        </g>}
        <rect x={left} y={top} width={plotW} height={plotH} fill="transparent" className="cursor-crosshair"
          onPointerMove={e => {
            const rect = e.currentTarget.getBoundingClientRect();
            setHover({fraction:(e.clientX-rect.left)/rect.width, vertical:(e.clientY-rect.top)/rect.height});
          }}
          onPointerLeave={() => setHover(null)} onPointerCancel={() => setHover(null)} />
      </svg>}
      {active && hover && <div role="tooltip" className="pointer-events-none absolute z-10 w-48 max-w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 shadow-lg dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
        style={{left: `clamp(0px, calc(${100*x(active)/width}% ${x(active)>width/2?'- 204px':'+ 12px'}), 100% - 192px)`,
          top: `${100*(top+hover.vertical*plotH)/height}%`, transform: `translateY(-${hover.vertical*100}%)`}}>
        <div className="mb-1 font-semibold">{new Date(active.timestamp).toLocaleString('vi-VN')}</div>
        {lines.map(l => <div key={l.key} className="flex items-center gap-1.5 py-0.5">
          <span className="h-2 w-2 rounded-full" style={{background:l.color}} />{l.label}
          <strong className="ml-auto tabular-nums">{Number.isFinite(active[l.key]) ? active[l.key] + ' ADC' : '—'}</strong>
        </div>)}
        <div className="mt-1 border-t border-slate-200 pt-1 dark:border-slate-600">{active.state}</div>
      </div>}
    </div>
    <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 border-t border-slate-100 pt-3 text-xs text-slate-700 dark:border-slate-800 dark:text-slate-200">
      {lines.map(l => <span key={l.key} className="inline-flex items-center gap-2"><span className="w-6 border-t-[3px]" style={{borderColor:l.color,borderStyle:l.key==='gas_filtered'?'dashed':'solid',borderWidth:'3px 0 0'}} />{l.label}</span>)}
    </div>
    <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-500 dark:text-slate-400">
      {thresholdLines.map(l => <span key={l.label} className="inline-flex items-center gap-2"><span className="w-6 border-t border-dashed" style={{borderColor:l.color}} />{l.label} · {l.value} ADC</span>)}
    </div>
    {showAir && airCount < visible.length && <p className="mt-2 text-xs text-slate-500">Khoảng trống MQ135 là dữ liệu chưa được lưu; không quy đổi thành 0 ADC.</p>}
  </section>;
};
