import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { CommandValidationResult } from '../shared/gascheckCore';

interface CommandFeedbackProps {
  sending: boolean;
  error: string;
  result: (CommandValidationResult & { command: string; timestamp: number }) | null;
}

const NOTICE_DURATION_MS = 10_000;

export function shouldShowCommandFeedback(props: CommandFeedbackProps, now: number): boolean {
  if (props.sending || props.error || props.result?.status === 'PENDING') return true;
  return Boolean(props.result && now - props.result.timestamp < NOTICE_DURATION_MS);
}

// This transient result notice is separate from the current safety state.
// Keep the original result in the backend for the Devices page.
export function CommandFeedback(props: CommandFeedbackProps) {
  const { sending, error, result } = props;
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);
  const key = JSON.stringify([sending, error, result?.command, result?.timestamp, result?.status]);
  const pending = sending || result?.status === 'PENDING';

  useEffect(() => {
    if (pending || (!error && !result)) return;
    const remaining = error ? NOTICE_DURATION_MS : Math.max(0, result!.timestamp + NOTICE_DURATION_MS - Date.now());
    const timer = setTimeout(() => setDismissedKey(key), remaining);
    return () => clearTimeout(timer);
  }, [key, pending, error, result?.timestamp]);

  if (dismissedKey === key || !shouldShowCommandFeedback(props, Date.now())) return null;

  const color = pending
    ? 'border-cyan-200 bg-cyan-50 text-cyan-900 dark:border-cyan-900 dark:bg-cyan-950/30 dark:text-cyan-200'
    : error || result?.status !== 'ACK'
      ? 'border-red-200 bg-red-50 text-red-900 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200'
      : 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200';

  return (
    <div role="status" aria-live="polite" className={`mb-4 flex items-start justify-between gap-3 rounded-xl border p-3 text-sm ${color}`}>
      <div>
        <p className="text-xs font-semibold">
          {pending ? 'Đang gửi lệnh / chờ phản hồi ESP32' : `Kết quả lệnh gần nhất${result && !error ? ` · ${new Date(result.timestamp).toLocaleTimeString('vi-VN')}` : ''}`}
        </p>
        <p className="mt-1">{error || (sending ? 'Đang gửi lệnh…' : `${result?.command}: ${result?.reasonVi}`)}</p>
      </div>
      {!pending && <button type="button" aria-label="Đóng thông báo kết quả lệnh" onClick={() => setDismissedKey(key)} className="shrink-0 rounded p-1 hover:bg-black/5 dark:hover:bg-white/10"><X className="h-4 w-4" /></button>}
    </div>
  );
}
