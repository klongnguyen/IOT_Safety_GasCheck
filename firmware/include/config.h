#pragma once

#include <Arduino.h>

// ==========================================
// 1. PIN CONFIGURATION (ESP32 DevKit V4)
// ==========================================
#define PIN_POT_GAS        34   // ADC1 Channel 6 (GPIO34 - Input Only)
#define PIN_LED_GREEN      25   // Green LED (Normal state)
#define PIN_LED_YELLOW     26   // Yellow LED (Warning / Recovery state)
#define PIN_LED_RED        27   // Red LED (Danger / Fault state)
#define PIN_BUZZER         23   // Active/Passive Buzzer output
#define PIN_MQ135          35   // Potentiometer simulates MQ135 analog signal
#define PIN_FAN            19   // Blue LED simulates ventilation fan
#define AIR_WARN_ON        2000
#define AIR_WARN_OFF       1800
#define SERVO_VALVE_CLOSED  0
#define SERVO_VALVE_OPEN    90
#define PIN_SERVO          18   // PWM output for SG90 Servo

// ==========================================
// 2. THRESHOLDS & HYSTERESIS (ADC 12-bit: 0 - 4095)
// ==========================================
#define THRESHOLD_WARN_ON      1500  // ADC >= 1500 -> Transition into WARNING
#define THRESHOLD_WARN_OFF     1300  // ADC < 1300  -> Return to NORMAL (Hysteresis 200)
#define THRESHOLD_DANGER_ON    2500  // ADC >= 2500 -> Transition into DANGER
#define THRESHOLD_DANGER_OFF   2200  // ADC < 2200  -> Transition into RECOVERY (Hysteresis 300)
#define SAFE_RESET_THRESHOLD   1300  // Maximum gas level allowed to perform Reset

// Fault Detection Bounds (Heuristic ADC rail check)
// ADC <= 25 lien tuc > 2 s: nghi dut day AO / chap GND -> FAULT (khong coi la an toan).
// Khong dat nguong tren: ADC bao hoa (4095) nghia la gas rat cao, phai giu DANGER chu khong chuyen FAULT.
#define FAULT_ADC_MIN          25
#define FAULT_ADC_MAX          4096  // > 4095: vo hieu hoa kiem tra nguong tren

// ==========================================
// 3. ACTUATOR SETTINGS
// ==========================================

// ==========================================
// 4. TIMING INTERVALS (milliseconds)
// ==========================================
#define SAMPLING_INTERVAL_MS        100   // Sensor ADC sampling period
#define TELEMETRY_INTERVAL_MS       1000  // Periodic publish; state/command changes publish immediately
#define STATUS_HEARTBEAT_MS         30000 // Periodic MQTT status publish
#define MQTT_RECONNECT_INTERVAL_MS  5000  // Wait after each reconnect attempt completes
#define MQTT_SOCKET_TIMEOUT_SEC    15    // Allow delayed responses over Wokwi gateway
#define MQTT_KEEPALIVE_SEC         60    // More tolerance for a slow simulator clock

// Moving Average Filter Size
#define FILTER_WINDOW_SIZE          10

// ==========================================
// 5. NETWORK & MQTT CONFIGURATION
// ==========================================
// Default Wi-Fi credentials (Wokwi-GUEST connects out-of-the-box on Wokwi)
#define DEFAULT_WIFI_SSID           "Wokwi-GUEST"
#define DEFAULT_WIFI_PASS           ""

// HiveMQ Cloud (TLS 8883 + username/password). Host/user khong bi mat nen de o day;
// MAT KHAU nam trong firmware/include/secrets.h (gitignore) - copy tu secrets.h.example.
#define MQTT_BROKER_HOST            "wittytawny-b506545c.a01.euc1.aws.hivemq.cloud"
#define MQTT_BROKER_PORT            8883
#define HIVEMQ_USER                 "gascheck_n19"
#if __has_include("secrets.h")
#include "secrets.h"            // dinh nghia HIVEMQ_PASS
#else
#define HIVEMQ_PASS ""          // thieu secrets.h: native test van build, nhung ket noi MQTT se bi tu choi
#endif
#define DEVICE_ID                   "n19-gascheck-01"

// MQTT Topic Map
#define TOPIC_TELEMETRY             "gascheck/n19/telemetry"
#define TOPIC_EVENT                 "gascheck/n19/event"
#define TOPIC_STATUS                "gascheck/n19/status"
#define TOPIC_CMD                   "gascheck/n19/cmd"
