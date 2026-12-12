import test from 'node:test';
import assert from 'node:assert/strict';
import { AlertBanner } from './AlertBanner.tsx';
const historic={id:'old-danger',lifecycle:'ACKNOWLEDGED',severity:'CRITICAL',timestamp:Date.now()-60000,peakGasRaw:3806};
const props={telemetry:{gas_raw:843,state:'RECOVERY'},alerts:[historic],onAcknowledgeAlert(){},onOpenNotificationCenter(){},onNavigateToAlerts(){}} as any;
test('historical critical incident does not display current danger during recovery, normal or stale data',()=>{
 for(const effectiveState of ['RECOVERY','NORMAL','STALE','OFFLINE']) assert.equal(AlertBanner({...props,effectiveState}),null);
 assert.equal(props.alerts[0].lifecycle,'ACKNOWLEDGED');
});
test('current danger and sensor fault still display emergency banner',()=>{
 for(const effectiveState of ['DANGER','FAULT']) assert.ok(AlertBanner({...props,effectiveState}));
});
