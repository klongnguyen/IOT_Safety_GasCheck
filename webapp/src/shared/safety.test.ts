import test from 'node:test';
import assert from 'node:assert/strict';
import { deriveHardwareStateFromAdc as derive, DEFAULT_THRESHOLDS as t } from './gascheckCore.ts';
test('gas danger closes valve, starts fan and keeps alarm while gas persists', () => {
 const d = derive(3000, false, 'NORMAL', t);
 assert.equal(d.window, 'CLOSED'); assert.equal(d.fan, true); assert.equal(d.buzzer, true);
 assert.equal(derive(2400, false, 'DANGER', t).state, 'DANGER');
});
test('gas reduction does not reopen valve or automatically clear incident', () => {
 const r = derive(680, false, 'DANGER', t);
 assert.equal(r.state, 'RECOVERY'); assert.equal(r.window, 'CLOSED');
 assert.equal(derive(680, false, 'RECOVERY', t).window, 'CLOSED');
});
test('poor air starts ventilation without gas valve trip', () => {
 const a = derive(680, false, 'NORMAL', t, 2600);
 assert.equal(a.state, 'WARNING'); assert.equal(a.fan, true); assert.equal(a.window, 'OPEN');
});

test('filtered gas and MQ135 hysteresis retain hazard; reset keeps valve latch', () => {
 const d = derive(680, false, 'DANGER', t, 680, true, 2400);
 assert.equal(d.state, 'DANGER');
 const a = derive(680, false, 'WARNING', t, 1900, false, 680, true);
 assert.equal(a.airPoor, true); assert.equal(a.fan, true);
 const reset = derive(680, false, 'NORMAL', t, 680, true);
 assert.equal(reset.window, 'CLOSED'); assert.equal(reset.state, 'NORMAL');
});
