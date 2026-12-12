import React from 'react';
import { Wind } from 'lucide-react';
import { TelemetryPayload, EffectiveDisplayState } from '../shared/gascheckCore';
export function AirGauge({telemetry,effectiveState,historyPoints}: {telemetry:TelemetryPayload|null;effectiveState:EffectiveDisplayState;historyPoints:TelemetryPayload[]}) {
 const value=telemetry?.air_raw;
 const known=typeof value==='number';
 const stale=effectiveState==='OFFLINE'||effectiveState==='STALE';
 const state=stale||!known?'UNKNOWN':telemetry?.air_quality??'UNKNOWN';
 const samples=historyPoints.flatMap(p=>typeof p.air_raw==='number'?[p.air_raw]:[]);
 const color=stale||!known?'#94a3b8':state==='POOR'?'#d97706':'#0891b2';
 return <section className="flex h-full flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900" aria-label="Cảm biến chất lượng không khí MQ135">
  <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white"><Wind className="h-5 w-5 text-cyan-600"/>Không khí MQ135 (ADC)</h3><span className="rounded-md bg-slate-100 px-2.5 py-1 font-mono text-xs dark:bg-slate-800">{state}</span></div>
  <div className="my-4 flex flex-col items-center"><div className="relative w-full max-w-[270px]">
   <svg viewBox="0 0 260 150" role="img" aria-label={`MQ135: ${known?value:'chưa có dữ liệu'} ADC`}><path d="M22 132 A108 108 0 0 1 238 132" pathLength="100" fill="none" stroke="currentColor" strokeWidth="18" strokeLinecap="round" className="text-slate-100 dark:text-slate-800"/><path d="M22 132 A108 108 0 0 1 238 132" pathLength="100" fill="none" stroke={color} strokeWidth="18" strokeLinecap="round" strokeDasharray="100" strokeDashoffset={100-(known?value/4095*100:0)} style={{transition:'stroke-dashoffset 350ms ease'}}/><text x="16" y="148" className="fill-slate-400 text-[11px]">0</text><text x="225" y="148" className="fill-slate-400 text-[11px]">4095</text></svg>
   <div className="absolute bottom-3 left-0 right-0 text-center"><p className="text-xs text-slate-500">TÍN HIỆU ANALOG</p><p className="font-mono text-4xl font-bold text-slate-900 dark:text-white">{known?value:'--'}<span className="text-xs font-normal text-slate-500"> / 4095</span></p></div></div>
   <p className="text-center text-xs text-slate-500">{stale?'Dữ liệu cũ · chưa xác định trạng thái hiện tại':`Mẫu ESP32: ${telemetry?.uptime_sec??'--'}s`}</p>
   <div className="mt-3 grid w-full grid-cols-2 gap-2 rounded-lg bg-slate-50 p-3 text-center text-xs dark:bg-slate-800/50"><span>Phục hồi &lt; <strong>1800 ADC</strong></span><span className="text-amber-600">POOR ≥ <strong>2000 ADC</strong></span></div>
  </div>
  <div className="border-t border-slate-100 pt-3 dark:border-slate-800"><div className="grid grid-cols-3 gap-2 text-center text-xs text-slate-500">{[['Trung bình',samples.length?Math.round(samples.reduce((a,b)=>a+b,0)/samples.length):'--'],['Cao nhất',samples.length?Math.max(...samples):'--'],['Số mẫu',samples.length]].map(([label,n])=><div key={label} className="rounded-lg bg-slate-50 p-2 dark:bg-slate-800/50"><span className="block">{label}</span><strong className="font-mono text-sm text-slate-900 dark:text-white">{n}</strong></div>)}</div><p className="mt-3 text-[11px] text-slate-500">Biến trở đại diện MQ135. ADC chưa hiệu chuẩn thành ppm/AQI; lịch sử thiếu dữ liệu được giữ trống.</p></div>
 </section>;
}
