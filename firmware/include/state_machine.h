#pragma once

#include <Arduino.h>
#ifndef GASCHECK_NATIVE_TEST
#include <freertos/semphr.h>
#endif
// Built-in LEDC PWM keeps the simulated servo compatible with the pinned ESP32 core.
#define USE_EXTERNAL_SERVO_LIB 0
#include "config.h"

enum SystemState {
  STATE_NORMAL,
  STATE_WARNING,
  STATE_DANGER,
  STATE_RECOVERY,
  STATE_FAULT
};

inline const char* stateToString(SystemState state) {
  switch (state) {
    case STATE_NORMAL:   return "NORMAL";
    case STATE_WARNING:  return "WARNING";
    case STATE_DANGER:   return "DANGER";
    case STATE_RECOVERY: return "RECOVERY";
    case STATE_FAULT:    return "FAULT";
    default:             return "UNKNOWN";
  }
}

class GasStateManager {
private:
  SemaphoreHandle_t guard = nullptr;
  SystemState currentState;
  SystemState previousState;
#if USE_EXTERNAL_SERVO_LIB
  Servo valveServo;
#else
  #define SERVO_LEDC_CH   0
  #define SERVO_LEDC_FREQ 50
  #define SERVO_LEDC_RES  12
#endif

  // Filter buffer
  int samples[FILTER_WINDOW_SIZE];
  int sampleIndex;
  int sampleCount;
  long sampleSum;

  // Timers for non-blocking operations
  unsigned long lastBuzzerToggle;
  bool buzzerState;
  unsigned long lastLedToggle;
  bool ledBlinkState;
  unsigned long faultTriggerTime;
  bool faultCandidate;

  // Actuator status
  int latestGasRaw = 0;
  bool valveLatched = false;
  bool airPoor = false;
  int airRaw = 0;
  bool fanActive = false;
  bool buzzerActive;
  int currentValveAngle;

  // Test alarm (lenh TEST_ALARM tu xa) - do GasStateManager quan ly de khong tranh chap chan buzzer
  bool testAlarmOn;
  unsigned long testAlarmUntil;

  // Piezo needs an audio waveform. On the pinned ESP32 core, channel 2 uses
  // timer 1, separate from the servo's channel 0 / timer 0 at 50 Hz.
  static constexpr int BUZZER_LEDC_CH = 2;
  static constexpr int BUZZER_LEDC_FREQ = 880;
  static constexpr int BUZZER_LEDC_RES = 10;

  void setBuzzerOutput(bool enabled) {
    const int duty = enabled ? (1 << (BUZZER_LEDC_RES - 1)) : 0;
#if defined(ESP_ARDUINO_VERSION_MAJOR) && (ESP_ARDUINO_VERSION_MAJOR >= 3)
    ledcWrite(PIN_BUZZER, duty);
#else
    ledcWrite(BUZZER_LEDC_CH, duty);
#endif
  }

public:
  GasStateManager() : 
    currentState(STATE_NORMAL),
    previousState(STATE_NORMAL),
    sampleIndex(0),
    sampleCount(0),
    sampleSum(0),
    lastBuzzerToggle(0),
    buzzerState(false),
    lastLedToggle(0),
    ledBlinkState(false),
    faultTriggerTime(0),
    faultCandidate(false),
    buzzerActive(false),
    currentValveAngle(-1),
    testAlarmOn(false),
    testAlarmUntil(0) {}

  void lock() { xSemaphoreTake(guard, portMAX_DELAY); }
  void unlock() { xSemaphoreGive(guard); }

  void init() {
    guard = xSemaphoreCreateMutex();
    pinMode(PIN_POT_GAS, INPUT);
    pinMode(PIN_MQ135, INPUT);
    pinMode(PIN_FAN, OUTPUT);
    pinMode(PIN_LED_GREEN, OUTPUT);
    pinMode(PIN_LED_YELLOW, OUTPUT);
    pinMode(PIN_LED_RED, OUTPUT);
    pinMode(PIN_BUZZER, OUTPUT);

    digitalWrite(PIN_LED_GREEN, LOW);
    digitalWrite(PIN_LED_YELLOW, LOW);
    digitalWrite(PIN_LED_RED, LOW);
    digitalWrite(PIN_BUZZER, LOW);

    // Setup Servo
#if USE_EXTERNAL_SERVO_LIB
    ESP32PWM::allocateTimer(0);
    valveServo.setPeriodHertz(50);
    valveServo.attach(PIN_SERVO, 500, 2400);
#else
  #if defined(ESP_ARDUINO_VERSION_MAJOR) && (ESP_ARDUINO_VERSION_MAJOR >= 3)
    ledcAttach(PIN_SERVO, SERVO_LEDC_FREQ, SERVO_LEDC_RES);
  #else
    ledcSetup(SERVO_LEDC_CH, SERVO_LEDC_FREQ, SERVO_LEDC_RES);
    ledcAttachPin(PIN_SERVO, SERVO_LEDC_CH);
  #endif
#endif
    setValve(SERVO_VALVE_OPEN);

    // Hardware PWM keeps sounding between loop iterations without blocking safety.
#if defined(ESP_ARDUINO_VERSION_MAJOR) && (ESP_ARDUINO_VERSION_MAJOR >= 3)
    ledcAttachChannel(PIN_BUZZER, BUZZER_LEDC_FREQ, BUZZER_LEDC_RES, BUZZER_LEDC_CH);
#else
    ledcSetup(BUZZER_LEDC_CH, BUZZER_LEDC_FREQ, BUZZER_LEDC_RES);
    ledcAttachPin(PIN_BUZZER, BUZZER_LEDC_CH);
#endif
    setBuzzerOutput(false);

    // Prime filter with initial reading
    int initVal = analogRead(PIN_POT_GAS);
    for (int i = 0; i < FILTER_WINDOW_SIZE; ++i) {
      samples[i] = initVal;
    }
    sampleSum = (long)initVal * FILTER_WINDOW_SIZE;
    sampleCount = FILTER_WINDOW_SIZE;
  }

  // Update filter with new raw ADC sample
  int updateFilter(int rawADC) {
    sampleSum -= samples[sampleIndex];
    samples[sampleIndex] = rawADC;
    sampleSum += rawADC;
    sampleIndex = (sampleIndex + 1) % FILTER_WINDOW_SIZE;
    return (int)(sampleSum / FILTER_WINDOW_SIZE);
  }

  // Evaluate transitions
  bool evaluate(int rawADC, int filteredADC, unsigned long currentMillis) {
    previousState = currentState;
    latestGasRaw = rawADC;

    // Trip on raw OR filtered gas: do not delay the emergency behind filtering.
    if (rawADC >= THRESHOLD_DANGER_ON || filteredADC >= THRESHOLD_DANGER_ON) {
      valveLatched = true;
      currentState = STATE_DANGER;
      setValve(SERVO_VALVE_CLOSED);
    }
    // 1. Check Sensor Hardware Fault Heuristics
    bool isOutOfBounds = (rawADC <= FAULT_ADC_MIN || rawADC >= FAULT_ADC_MAX);
    if (isOutOfBounds) {
      if (!faultCandidate) {
        faultCandidate = true;
        faultTriggerTime = currentMillis;
      } else if (currentMillis - faultTriggerTime > 2000) {
        // Sustained out of bounds for 2s -> FAULT
        currentState = STATE_FAULT;
      }
    } else {
      faultCandidate = false;
      if (currentState == STATE_FAULT) {
        // Recover from fault
        currentState = valveLatched ? STATE_RECOVERY : STATE_NORMAL;
      }
    }

    // 2. FSM Logic (if not in fault)
    if (currentState != STATE_FAULT) {
      switch (currentState) {
        case STATE_NORMAL:
          if (filteredADC >= THRESHOLD_DANGER_ON) {
            currentState = STATE_DANGER;
          } else if (filteredADC >= THRESHOLD_WARN_ON) {
            currentState = STATE_WARNING;
          }
          break;

        case STATE_WARNING:
          if (filteredADC >= THRESHOLD_DANGER_ON) {
            currentState = STATE_DANGER;
          } else if (filteredADC < THRESHOLD_WARN_OFF) {
            currentState = STATE_NORMAL;
          }
          break;

        case STATE_DANGER:
          // Gas supply valve must close immediately
          setValve(SERVO_VALVE_CLOSED);
          // Hysteresis exit: only leave DANGER once gas drops below 2200
          if (filteredADC < THRESHOLD_DANGER_OFF && rawADC < THRESHOLD_DANGER_OFF) {
            currentState = STATE_RECOVERY;
          }
          break;

        case STATE_RECOVERY:
          // Re-escalate if gas surges back to Danger
          if (filteredADC >= THRESHOLD_DANGER_ON) {
            currentState = STATE_DANGER;
          }
          // Valve remains closed throughout recovery and after reset
          setValve(SERVO_VALVE_CLOSED);
          break;

        default:
          break;
      }
    }

    if (currentState == STATE_FAULT) valveLatched = true;
    if (currentState == STATE_NORMAL && airPoor) currentState = STATE_WARNING;
    if (currentState == STATE_WARNING && !airPoor && filteredADC < THRESHOLD_WARN_OFF) currentState = STATE_NORMAL;
    // Return true if state changed
    return (currentState != previousState);
  }

  // Non-blocking actuation loop
  void updateActuators(unsigned long currentMillis) {
    // 1. LED Control
    switch (currentState) {
      case STATE_NORMAL:
        digitalWrite(PIN_LED_GREEN, HIGH);
        digitalWrite(PIN_LED_YELLOW, LOW);
        digitalWrite(PIN_LED_RED, LOW);
        break;

      case STATE_WARNING:
        digitalWrite(PIN_LED_GREEN, LOW);
        digitalWrite(PIN_LED_YELLOW, HIGH);
        digitalWrite(PIN_LED_RED, LOW);
        break;

      case STATE_DANGER:
        digitalWrite(PIN_LED_GREEN, LOW);
        digitalWrite(PIN_LED_YELLOW, LOW);
        digitalWrite(PIN_LED_RED, HIGH);
        break;

      case STATE_RECOVERY:
        digitalWrite(PIN_LED_GREEN, LOW);
        digitalWrite(PIN_LED_RED, LOW);
        // Yellow blinking 500ms
        if (currentMillis - lastLedToggle >= 500) {
          lastLedToggle = currentMillis;
          ledBlinkState = !ledBlinkState;
          digitalWrite(PIN_LED_YELLOW, ledBlinkState ? HIGH : LOW);
        }
        break;

      case STATE_FAULT:
        digitalWrite(PIN_LED_GREEN, LOW);
        digitalWrite(PIN_LED_YELLOW, LOW);
        // Red fast blinking 200ms
        if (currentMillis - lastLedToggle >= 200) {
          lastLedToggle = currentMillis;
          ledBlinkState = !ledBlinkState;
          digitalWrite(PIN_LED_RED, ledBlinkState ? HIGH : LOW);
        }
        break;
    }

    // 2. Buzzer Control
    // TEST_ALARM: keu lien tuc trong thoi gian kiem tra, sau do tra ve mau coi cua trang thai hien tai
    if (testAlarmOn) {
      if ((long)(currentMillis - testAlarmUntil) >= 0) {
        testAlarmOn = false;
        setBuzzerOutput(false);
        Serial.println("[COMMAND] Test Alarm ket thuc.");
      } else {
        setBuzzerOutput(true);
        buzzerActive = true;
      }
    }

    if (!testAlarmOn) switch (currentState) {
      case STATE_NORMAL:
        buzzerActive = false;
        setBuzzerOutput(false);
        break;

      case STATE_WARNING:
        // Intermittent beep: 300ms ON, 700ms OFF
        if (buzzerState) {
          if (currentMillis - lastBuzzerToggle >= 300) {
            buzzerState = false;
            lastBuzzerToggle = currentMillis;
            setBuzzerOutput(false);
          }
        } else {
          if (currentMillis - lastBuzzerToggle >= 700) {
            buzzerState = true;
            lastBuzzerToggle = currentMillis;
            setBuzzerOutput(true);
          }
        }
        buzzerActive = buzzerState;
        break;

      case STATE_DANGER: {
        // Two short beeps, then a long quiet gap; repeats while danger persists.
        const unsigned long phase = currentMillis % 2000;
        buzzerActive = phase < 150 || (phase >= 300 && phase < 450);
        setBuzzerOutput(buzzerActive);
        break;
      }

      case STATE_RECOVERY:
        // One short reminder every two seconds.
        buzzerActive = currentMillis % 2000 < 100;
        setBuzzerOutput(buzzerActive);
        break;

      case STATE_FAULT:
        // Fast fault pattern: 100ms ON, 400ms OFF
        if (buzzerState) {
          if (currentMillis - lastBuzzerToggle >= 100) {
            buzzerState = false;
            lastBuzzerToggle = currentMillis;
            setBuzzerOutput(false);
          }
        } else {
          if (currentMillis - lastBuzzerToggle >= 400) {
            buzzerState = true;
            lastBuzzerToggle = currentMillis;
            setBuzzerOutput(true);
          }
        }
        buzzerActive = buzzerState;
        break;
    }

    // Valve latch is independent of state/reset and never opens automatically.
    setValve(valveLatched ? SERVO_VALVE_CLOSED : SERVO_VALVE_OPEN);
    fanActive = airPoor || currentState != STATE_NORMAL;
    digitalWrite(PIN_FAN, fanActive ? HIGH : LOW);
  }

  void updateAir(int adc) {
    airRaw = adc;
    if (adc >= AIR_WARN_ON) airPoor = true;
    else if (adc < AIR_WARN_OFF) airPoor = false;
  }
  int getAirRaw() const { return airRaw; }
  bool isAirPoor() const { return airPoor; }
  bool isFanActive() const { return fanActive; }
  bool isValveLatched() const { return valveLatched; }

  void setValve(int angle) {
    if (currentValveAngle != angle) {
      currentValveAngle = angle;
#if USE_EXTERNAL_SERVO_LIB
      valveServo.write(angle);
#else
      int pulseUs = map(angle, 0, 180, 500, 2400);
      int duty = (pulseUs * 4095) / 20000;
      #if defined(ESP_ARDUINO_VERSION_MAJOR) && (ESP_ARDUINO_VERSION_MAJOR >= 3)
        ledcWrite(PIN_SERVO, duty);
      #else
        ledcWrite(SERVO_LEDC_CH, duty);
      #endif
#endif
    }
  }

  // Bat coi kiem tra trong durationMs (khong doi trang thai FSM)
  void startTestAlarm(unsigned long durationMs) {
    testAlarmOn = true;
    testAlarmUntil = millis() + durationMs;
  }

  // Safety Interlock: Attempt to reset system back to NORMAL
  // Returns: true if successfully reset, false if denied due to safety interlock
  bool attemptReset(int filteredADC, const char** reason = nullptr) {
    const char* blocked = nullptr;
    if (currentState == STATE_NORMAL) blocked = "Hệ thống đã bình thường, không cần đặt lại.";
    else if (currentState == STATE_DANGER) blocked = "Hệ thống vẫn đang báo nguy hiểm.";
    else if (currentState != STATE_RECOVERY && currentState != STATE_FAULT)
      blocked = "Hệ thống đang cảnh báo, chưa ở trạng thái chờ phục hồi.";
    else if (latestGasRaw <= FAULT_ADC_MIN || filteredADC <= FAULT_ADC_MIN)
      blocked = "Tín hiệu MQ2 quá thấp (≤ 25 ADC). Hãy kiểm tra cảm biến.";
    else if (latestGasRaw >= SAFE_RESET_THRESHOLD) blocked = "MQ2 thô chưa giảm xuống dưới 1300 ADC.";
    else if (filteredADC >= SAFE_RESET_THRESHOLD) blocked = "MQ2 đã lọc chưa giảm xuống dưới 1300 ADC.";
    else if (airPoor) blocked = "Không khí vẫn kém. Chờ MQ135 giảm xuống dưới 1800 ADC.";
    if (reason) *reason = blocked;
    if (blocked) return false;
    currentState = STATE_NORMAL; // The valve stays latched closed.
    return true;
  }

  // Getters
  SystemState getState() const { return currentState; }
  SystemState getPreviousState() const { return previousState; }
  bool isBuzzerActive() const { return buzzerActive; }
  const char* getValveStatus() const { return (currentValveAngle == SERVO_VALVE_OPEN) ? "OPEN" : "CLOSED"; }
  const char* getLedColor() const {
    switch (currentState) {
      case STATE_NORMAL:   return "GREEN";
      case STATE_WARNING:  return "YELLOW";
      case STATE_DANGER:   return "RED";
      case STATE_RECOVERY: return "YELLOW_BLINK";
      case STATE_FAULT:    return "RED_BLINK";
      default:             return "UNKNOWN";
    }
  }
};
