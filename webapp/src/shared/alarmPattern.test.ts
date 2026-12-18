import test from 'node:test';
import assert from 'node:assert/strict';
import { safetyBeepOn } from './alarmPattern';
import { SoundAndNotificationService } from '../services/soundAndNotification';

test('danger has two short beeps and recovery one; normal/offline/stale stay silent', () => {
  for (const phase of [0, 25, 149, 150, 299, 300, 449, 450, 1000, 1999, 2000, 2300]) {
    const p = phase % 2000;
    assert.equal(safetyBeepOn('DANGER', phase), p < 150 || (p >= 300 && p < 450));
    assert.equal(safetyBeepOn('RECOVERY', phase), p < 100);
    for (const state of ['NORMAL', 'OFFLINE', 'STALE']) assert.equal(safetyBeepOn(state,phase),false);
  }
});

test('web audio resumes after user activation, follows phase, mutes and stops on offline', async () => {
  let now = 0, starts = 0, stops = 0;
  const stopTimes: number[] = [];
  const oldWindow = globalThis.window, oldPerformance = globalThis.performance;
  Object.defineProperty(globalThis,'performance',{value:{now:()=>now},configurable:true});
  class AudioMock {
    state = 'suspended'; currentTime = 0; destination = {};
    async resume() { this.state = 'running'; }
    createOscillator() { return { type:'',frequency:{setValueAtTime(){}},connect(){},start(){starts++},stop(t: number){stopTimes.push(t); if(t < 0.1) stops++}}; }
    createGain() { return {connect(){},gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}}}; }
  }
  globalThis.window = { AudioContext: AudioMock } as any;
  try {
    const sound = new SoundAndNotificationService();
    sound.updateSafetyState('DANGER',0); assert.equal(starts,0);
    assert.equal(await sound.activateAudio(),true);
    sound.refreshSafetyAudio(); assert.equal(starts,1);
    now=160; sound.refreshSafetyAudio(); assert.equal(stops,1);
    now=310; sound.refreshSafetyAudio(); assert.equal(starts,2);
    now=460; sound.refreshSafetyAudio(); assert.equal(stops,2);
    sound.updateSafetyState('RECOVERY',0); assert.equal(starts,3);
    now+=110; sound.refreshSafetyAudio(); assert.equal(stops,3);
    sound.updateSafetyState('DANGER',0); sound.setSoundEnabled(false); assert.equal(stops,4);
    now+=2000; sound.refreshSafetyAudio(); assert.equal(starts,4);
    sound.setSoundEnabled(true); sound.refreshSafetyAudio(); assert.equal(starts,5);
    sound.updateSafetyState('OFFLINE',0); assert.equal(stops,5);
    now+=2000; sound.refreshSafetyAudio(); assert.equal(starts,5);
    assert.ok(stopTimes.includes(0.15) && stopTimes.includes(0.1));
    sound.stopSafetyMonitor();
  } finally {
    globalThis.window=oldWindow;
    Object.defineProperty(globalThis,'performance',{value:oldPerformance,configurable:true});
  }
});
