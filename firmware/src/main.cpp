/*
 * =========================================================================
 *  DU AN IOT: IOT-SAFETY-GASCHECK (NHOM N19 - DETAI 06 - SAFETY)
 *  He thong giam sat canh bao ro ri khi Gas & dieu khien thong thoang mo hinh
 *  Firmware ESP32 DevKit V4 - Kien truc IoT 4 tang
 * =========================================================================
 */

#include <Arduino.h>
#include <freertos/queue.h>
#include <freertos/task.h>
#include "config.h"
#include "state_machine.h"
#include "mqtt_manager.h"

// Doi tuong quan ly trang thai va mang
GasStateManager stateManager;
MqttNetworkManager mqttManager(stateManager);

// Bien toan cuc luu gia tri cam bien
int globalRawADC = 0;
int globalFilteredADC = 0;
struct StateEvent { SystemState from; SystemState to; int gas; int air; bool airPoor; bool fan; bool valveClosed; unsigned long at; };
QueueHandle_t eventQueue;
unsigned long lastSampleTime = 0;
unsigned long lastSerialPrint = 0;

// Callback xu ly goi tin downlink tu MQTT Broker
void mqttCallback(char* topic, byte* payload, unsigned int length) {
  mqttManager.handleCommand(topic, payload, length, globalFilteredADC);
}

void networkTask(void*) {
  for (;;) {
    mqttManager.loop(millis(), globalFilteredADC);
    if (mqttManager.isConnected()) {
      StateEvent event;
      while (xQueueReceive(eventQueue, &event, 0) == pdTRUE)
        mqttManager.publishEvent("STATE_CHANGED", stateToString(event.from), stateToString(event.to), event.gas, event.air, event.airPoor, event.fan, event.valveClosed, event.at);
    }
    mqttManager.publishTelemetry(globalRawADC, globalFilteredADC, millis());
    vTaskDelay(pdMS_TO_TICKS(10));
  }
}

void setup() {
  Serial.begin(115200);
  delay(1000);

  Serial.println();
  Serial.println("============================================================");
  Serial.println("  GASCHECK | SAFETY 06 | LPG + AIR MONITOR (SIMULATION)");
  Serial.println("  ADC 0-4095 | Valve: 0=CLOSED, 90=OPEN | No ppm/AQI");
  Serial.println("============================================================");

  // 1. Khoi tao phan cung cuc bo (Sensing / Physical - Tang 1)
  stateManager.init();
  Serial.println("[SYSTEM] Khoi tao phan cung cuc bo thanh cong.");

  // 2. Khoi tao mang Wi-Fi va MQTT (Network - Tang 2)
  mqttManager.setCallback(mqttCallback);
  eventQueue = xQueueCreate(16, sizeof(StateEvent));
  mqttManager.init();
  xTaskCreatePinnedToCore(networkTask, "mqtt", 8192, nullptr, 1, nullptr, 0);

  Serial.println("[SYSTEM] Ready. Local safety runs independently of MQTT.");
}

void loop() {
  unsigned long currentMillis = millis();

  // =========================================================================
  // 1. CHU KY DOC VA LOC DU LIEU CAM BIEN (Moi 100ms)
  // =========================================================================
  if (currentMillis - lastSampleTime >= SAMPLING_INTERVAL_MS) {
    lastSampleTime = currentMillis;

    // Doc ADC tu GPIO34 (0 - 4095)
    globalRawADC = analogRead(PIN_POT_GAS);

    // Loc trung binh dong 10 mau de khu nhieu
    stateManager.lock();
    globalFilteredADC = stateManager.updateFilter(globalRawADC);

    stateManager.updateAir(analogRead(PIN_MQ135));

    // Danh gia chuyen doi trang thai (FSM + Hysteresis + Safety Latch)
    bool stateChanged = stateManager.evaluate(globalRawADC, globalFilteredADC, currentMillis);

    stateManager.updateActuators(currentMillis);
    StateEvent event{stateManager.getPreviousState(), stateManager.getState(), globalFilteredADC, stateManager.getAirRaw(), stateManager.isAirPoor(), stateManager.isFanActive(), stateManager.isValveLatched(), currentMillis};
    stateManager.unlock();

    // Neu co su kien thay doi trang thai -> Phat canh bao ngay lap tuc
    if (stateChanged) {
      const char* fromState = stateToString(event.from);
      const char* toState = stateToString(event.to);

      Serial.printf("[%5lus] EVENT %s -> %s | GAS=%d ADC\r\n",
                    currentMillis / 1000, fromState, toState, event.gas);

      // Publish event khan cap len MQTT
      xQueueSend(eventQueue, &event, 0);
    }
  }

  // =========================================================================
  // 2. DIEU KHIEN ACTUATOR CUC BO (Non-blocking: LED, Buzzer, Servo)
  // =========================================================================
  stateManager.lock();
  stateManager.updateActuators(currentMillis);
  stateManager.unlock();

  // =========================================================================
  // 3. XU LY MANG WI-FI & MQTT (Tang 2 - Connectivity)
  // =========================================================================
  // Network runs in its own task; slow TCP reconnect cannot stall local safety.

  // =========================================================================
  // 4. PUBLISH TELEMETRY DINH KY (Moi 2 giay)
  // =========================================================================


  // Compact presentation log, with CRLF for the Wokwi terminal.
  if (currentMillis - lastSerialPrint >= 3000) {
    lastSerialPrint = currentMillis;
    stateManager.lock();
    const auto state = stateManager.getState();
    const int air = stateManager.getAirRaw();
    const bool poor = stateManager.isAirPoor();
    const bool latched = stateManager.isValveLatched();
    const bool fan = stateManager.isFanActive();
    const bool buzzer = stateManager.isBuzzerActive();
    const char* led = stateManager.getLedColor();
    stateManager.unlock();
    Serial.printf("[%5lus] %-8s | GAS raw=%4d avg=%4d | AIR=%4d %s\r\n",
                  currentMillis / 1000, stateToString(state), globalRawADC,
                  globalFilteredADC, air, poor ? "POOR" : "OK");
    Serial.printf("         VALVE=%s | FAN=%s | BUZZER=%s | LED=%s\r\n",
                  latched ? "CLOSED" : "OPEN", fan ? "ON" : "OFF",
                  state == STATE_RECOVERY ? "Còi nhắc ngắt quãng" : state == STATE_DANGER ? "Tit tit (2 nhip/2s)" : buzzer ? "ON" : "OFF", led);
  }
  // Yield between checks; sampling still runs every 100 ms.
  // Avoid a busy loop consuming simulator CPU needed by its network gateway.
  delay(1);

}
