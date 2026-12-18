// Matches the ESP32 safety buzzer cycle. MQTT timing is approximate, not sample-locked.
export function safetyBeepOn(state: string, elapsedMs: number): boolean {
  const phase = ((elapsedMs % 2000) + 2000) % 2000;
  if (state === 'DANGER') return phase < 150 || (phase >= 300 && phase < 450);
  if (state === 'RECOVERY') return phase < 100;
  return false;
}
