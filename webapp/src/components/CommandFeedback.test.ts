import test from 'node:test';
import assert from 'node:assert/strict';
import { shouldShowCommandFeedback } from './CommandFeedback.tsx';
const result = {command:'REQUEST_RESET',status:'REJECTED',timestamp:1000,reasonVi:'ESP32 từ chối lệnh',allowed:false,code:'MQTT_DEVICE_REJECTED'} as const;
test('completed command notice expires after ten seconds even if backend retains its result', () => {
 assert.equal(shouldShowCommandFeedback({sending:false,error:'',result},1001),true);
 assert.equal(shouldShowCommandFeedback({sending:false,error:'',result},11000),false);
 assert.equal(shouldShowCommandFeedback({sending:false,error:'',result:{...result,status:'ACK'}},11000),false);
});
test('pending requests remain visible and an empty result never shows a notice', () => {
 assert.equal(shouldShowCommandFeedback({sending:false,error:'',result:{...result,status:'PENDING'}},999999),true);
 assert.equal(shouldShowCommandFeedback({sending:true,error:'',result:null},999999),true);
 assert.equal(shouldShowCommandFeedback({sending:false,error:'Backend unavailable',result:null},999999),true);
 assert.equal(shouldShowCommandFeedback({sending:false,error:'',result:null},999999),false);
});
