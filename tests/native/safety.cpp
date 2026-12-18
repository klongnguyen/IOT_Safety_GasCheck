// Executes the production FSM with ADC/GPIO stubs, no Wi-Fi or MQTT linked.
#include <cassert>
#include <cstring>
#include "state_machine.h"
void tick(GasStateManager& s,int raw,int filtered,int air,unsigned long now) {
 s.updateAir(air);s.evaluate(raw,filtered,now);s.updateActuators(now);
}
int buzzerDuty() {
 for(int channel=0;channel<16;++channel) {
  if(pwmPin[channel]==PIN_BUZZER && pwmFrequency[channel]>=400) return pwmDuty[channel];
 }
 return 0;
}
int main() {
 GasStateManager s; s.init();
 tick(s,680,680,680,100);
 assert(s.getState()==STATE_NORMAL && !s.isFanActive());
 assert(buzzerDuty()==0);
 assert(!strcmp(s.getValveStatus(),"OPEN"));
 tick(s,680,680,2600,200);
 assert(s.getState()==STATE_WARNING && s.isFanActive() && s.isAirPoor());
 tick(s,680,680,1900,300); assert(s.isAirPoor());
 tick(s,680,680,1700,400); assert(!s.isAirPoor());
 // Raw spike must close the valve immediately even before filtered ADC rises.
 tick(s,3000,680,680,500);
 assert(s.getState()==STATE_DANGER && s.isValveLatched() && s.isFanActive());
 assert(!s.isBuzzerActive() && pins[PIN_LED_RED]==HIGH);
 // Danger remains active through the quiet phase of its audible pattern.
 assert(buzzerDuty()==0);
 assert(pwmFrequency[0]==50 && pwmPin[0]==PIN_SERVO);
 assert(!strcmp(s.getValveStatus(),"CLOSED"));
 assert(!s.attemptReset(680));
 for(unsigned long t=600;t<12000;t+=100) {
  if(t==5000) s.startTestAlarm(2000); // millis() stub: expires at 7000.
  tick(s,3000,3000,680,t);
  const unsigned long phase = t % 2000;
  const bool expected = (t >= 5000 && t < 7000) || phase < 150 || (phase >= 300 && phase < 450);
  assert((buzzerDuty()>0)==expected);
  assert(s.isBuzzerActive()==expected); // Test expiry resumes the safety pattern.
 }
 assert(s.getState()==STATE_DANGER && !s.isBuzzerActive());
 tick(s,680,2400,680,12100);assert(s.getState()==STATE_DANGER);
 tick(s,680,680,680,12200);assert(s.getState()==STATE_RECOVERY);
 assert(!strcmp(s.getValveStatus(),"CLOSED"));
 tick(s,680,680,680,14000); assert(s.isBuzzerActive() && buzzerDuty()>0);
 tick(s,680,680,680,14100); assert(!s.isBuzzerActive() && buzzerDuty()==0);
 assert(s.attemptReset(680));tick(s,680,680,680,14300);
 assert(s.getState()==STATE_NORMAL && !strcmp(s.getValveStatus(),"CLOSED"));
 assert(buzzerDuty()==0);
 // Explicitly no network code: local FSM continues during a simulated broker outage.
 tick(s,3100,3100,680,14400);
 assert(s.getState()==STATE_DANGER && s.isFanActive() && s.isBuzzerActive());
 assert(pins[PIN_LED_RED]==HIGH && pins[PIN_FAN]==HIGH);
 assert(buzzerDuty()>0 && pwmFrequency[0]==50);
 GasStateManager test; test.init();
 test.startTestAlarm(2000);
 tick(test,680,680,680,6000); assert(test.isBuzzerActive() && buzzerDuty()>0);
 tick(test,680,680,680,7100); assert(!test.isBuzzerActive() && buzzerDuty()==0);
 std::puts("PASS firmware FSM: normal, poor air, raw trip, persistent gas, recovery latch, reset latch, local operation without MQTT; double-beep danger, single-beep recovery, quiet gaps, independent servo, test expiry");
}
