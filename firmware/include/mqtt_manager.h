#pragma once

#include <Arduino.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>
#include "config.h"
#include "state_machine.h"

class MqttNetworkManager {
private:
  WiFiClientSecure espClient;
  PubSubClient client;
  GasStateManager& stateMgr;

  bool wasMqttConnected = false;
  bool telemetryRequested = false;
  unsigned long lastReconnectAttempt;
  unsigned long lastTelemetryPublish;
  unsigned long lastStatusHeartbeat;

public:
  MqttNetworkManager(GasStateManager& sm) : 
    client(espClient),
    stateMgr(sm),
    lastReconnectAttempt(0),
    lastTelemetryPublish(0),
    lastStatusHeartbeat(0) {}

  void init() {
    Serial.println("[NETWORK] Starting Wi-Fi and MQTT...");
    WiFi.mode(WIFI_STA);
    WiFi.begin(DEFAULT_WIFI_SSID, DEFAULT_WIFI_PASS);

    // shortcut: setInsecure() bo qua kiem tra chung chi server (du cho Wokwi/do an). Production: espClient.setCACert(ISRG Root X1).
    espClient.setInsecure();
    client.setBufferSize(768);
    client.setSocketTimeout(MQTT_SOCKET_TIMEOUT_SEC);
    client.setKeepAlive(MQTT_KEEPALIVE_SEC);
    client.setServer(MQTT_BROKER_HOST, MQTT_BROKER_PORT);
    // Callback must be bound via static or lambda wrapper in main
  }

  void setCallback(MQTT_CALLBACK_SIGNATURE) {
    client.setCallback(callback);
  }

  // Non-blocking loop for maintaining Wi-Fi and MQTT connection
  void loop(unsigned long currentMillis, int filteredADC) {
    // Report a transition once, including the real MQTT error code.
    if (wasMqttConnected && !client.connected()) {
      Serial.printf("[MQTT] LOST at %lus | rc=%d | WiFi=%d (-3=TCP lost, -4=timeout)\r\n",
                    millis()/1000, client.state(), (int)WiFi.status());
      wasMqttConnected = false;
    }
    // 1. Check Wi-Fi Status
    if (WiFi.status() != WL_CONNECTED) {
      if (currentMillis - lastReconnectAttempt >= MQTT_RECONNECT_INTERVAL_MS) {
        lastReconnectAttempt = currentMillis;
        Serial.printf("[WIFI] Dang ket noi Wi-Fi '%s'...\r\n", DEFAULT_WIFI_SSID);
        WiFi.reconnect();
      }
      return; // Do not attempt MQTT if Wi-Fi is not connected
    }

    // 2. Check MQTT Status
    if (!client.connected()) {
      if (currentMillis - lastReconnectAttempt >= MQTT_RECONNECT_INTERVAL_MS) {
        lastReconnectAttempt = currentMillis;
        reconnectMqtt();
        // DNS/TCP may take longer than the backoff; do not retry immediately.
        lastReconnectAttempt = millis();
      }
    } else {
      client.loop(); // Process incoming MQTT packets

      // Heartbeat status dinh ky (30 s) de middleware biet thiet bi con song
      if (currentMillis - lastStatusHeartbeat >= STATUS_HEARTBEAT_MS) {
        lastStatusHeartbeat = currentMillis;
        publishStatus("online");
      }
    }
  }

  void reconnectMqtt() {
    Serial.printf("[MQTT] Dang ket noi toi Broker %s:%d...\r\n", MQTT_BROKER_HOST, MQTT_BROKER_PORT);
    
    // LWT Payload
    const char* lwtTopic = TOPIC_STATUS;
    const char* lwtPayload = "{\"device_id\":\"" DEVICE_ID "\",\"status\":\"offline\"}";
    
    String clientId = String(DEVICE_ID) + "-" + String(random(0xffff), HEX);
    if (client.connect(clientId.c_str(), HIVEMQ_USER, HIVEMQ_PASS, lwtTopic, 1, true, lwtPayload)) {
      wasMqttConnected = true;
      Serial.println("[MQTT] Ket noi thanh cong! Client ID: " + clientId);

      // Publish Online Status
      publishStatus("online");

      // Subscribe to command topic
      client.subscribe(TOPIC_CMD);
      Serial.printf("[MQTT] Da subscribe topic dieu khien: %s\r\n", TOPIC_CMD);
    } else {
      Serial.printf("[MQTT] Ket noi that bai, rc=%d. Se thu lai sau 5s.\r\n", client.state());
    }
  }

  void requestTelemetry() { telemetryRequested = true; }

  // Publish periodic telemetry
  void publishTelemetry(int rawADC, int filteredADC, unsigned long currentMillis) {
    if (!client.connected()) return;

    if (telemetryRequested || currentMillis - lastTelemetryPublish >= TELEMETRY_INTERVAL_MS) {
      lastTelemetryPublish = currentMillis;
      telemetryRequested = false;

      JsonDocument doc;
      doc["device_id"] = DEVICE_ID;
      doc["gas_raw"] = rawADC;
      doc["gas_filtered"] = filteredADC;
      stateMgr.lock();
      doc["state"] = stateToString(stateMgr.getState());
      doc["led"] = stateMgr.getLedColor();
      doc["buzzer"] = stateMgr.isBuzzerActive();
      doc["window"] = stateMgr.getValveStatus(); // Legacy alias, now valve status
      doc["valve"] = stateMgr.getValveStatus();
      doc["servo_angle"] = stateMgr.isValveLatched() ? 0 : 90;
      doc["valve_latched"] = stateMgr.isValveLatched();
      doc["fan"] = stateMgr.isFanActive();
      doc["air_raw"] = stateMgr.getAirRaw();
      doc["air_quality"] = stateMgr.isAirPoor() ? "POOR" : "NORMAL";
      doc["sensor_fault"] = (stateMgr.getState() == STATE_FAULT);
      stateMgr.unlock();
      doc["uptime_sec"] = currentMillis / 1000;
      doc["alarm_phase_ms"] = currentMillis % 2000;

      char buffer[640];
      serializeJson(doc, buffer, sizeof(buffer));
      client.publish(TOPIC_TELEMETRY, buffer);
      
      // Telemetry JSON is sent to MQTT only; keep Serial readable.
    }
  }

  // Publish state change event immediately
  void publishEvent(const char* eventType, const char* fromState, const char* toState, int filteredADC, int airRaw, bool airPoor, bool fan, bool valveClosed, unsigned long eventTime) {
    if (!client.connected()) return;

    JsonDocument doc;
    doc["device_id"] = DEVICE_ID;
    doc["event"] = eventType;
    doc["from_state"] = fromState;
    doc["to_state"] = toState;
    doc["gas_filtered"] = filteredADC;
    doc["air_raw"] = airRaw;
    doc["air_quality"] = airPoor ? "POOR" : "NORMAL";
    doc["valve"] = (valveClosed ? "CLOSED" : "OPEN");
    doc["fan"] = fan;
    doc["timestamp_ms"] = eventTime;

    char buffer[640];
    serializeJson(doc, buffer, sizeof(buffer));
    client.publish(TOPIC_EVENT, buffer, false); // Do not replay old emergency transitions on subscribe
    // The local loop already logs the state transition.
  }

  // Publish device lifecycle status
  void publishStatus(const char* statusStr) {
    if (!client.connected()) return;

    JsonDocument doc;
    doc["device_id"] = DEVICE_ID;
    doc["status"] = statusStr;
    doc["ip"] = WiFi.localIP().toString();
    doc["rssi"] = WiFi.RSSI();
    doc["uptime_sec"] = millis() / 1000;

    char buffer[640];
    serializeJson(doc, buffer, sizeof(buffer));
    client.publish(TOPIC_STATUS, buffer, true);
  }

  // Process incoming downlink command from Node-RED or MQTTX
  void handleCommand(char* topic, byte* payload, unsigned int length, int currentGas) {

    
    char jsonStr[length + 1];
    memcpy(jsonStr, payload, length);
    jsonStr[length] = '\0';


    JsonDocument doc;
    DeserializationError error = deserializeJson(doc, jsonStr);
    if (error) {
      Serial.printf("[MQTT-DOWNLINK] Loi parse JSON: %s\r\n", error.c_str());
      return;
    }

    const char* target = doc["device_id"] | DEVICE_ID;
    if (strcmp(target, DEVICE_ID) != 0) return;
    const char* cmd = doc["cmd"] | "";
    requestTelemetry();
    Serial.printf("[COMMAND] %.32s\r\n", cmd);

    // 1. Command: REQUEST_RESET
    if (strcmp(cmd, "REQUEST_RESET") == 0) {
      Serial.println("[SAFETY-INTERLOCK] Dang kiem tra dieu kien an toan de RESET...");
      stateMgr.lock();
      const char* reason = nullptr;
      bool resetOk = stateMgr.attemptReset(currentGas, &reason);
      const auto resetState = stateMgr.getState();
      stateMgr.updateActuators(millis());
      stateMgr.unlock();

      JsonDocument resp;
      resp["device_id"] = DEVICE_ID;
      if (doc["request_id"].is<const char*>()) resp["request_id"] = doc["request_id"].as<const char*>();
      if (doc["requested_at"].is<uint64_t>()) resp["requested_at"] = doc["requested_at"].as<uint64_t>();
      resp["command"] = "REQUEST_RESET";

      if (resetOk) {
        resp["result"] = "ACCEPTED";
        resp["message"] = "He thong an toan, da reset canh bao; van gas van giu dong.";
        resp["state"] = "NORMAL";
        Serial.println("[SAFETY-INTERLOCK] => DONG Y: Reset thanh cong!");
      } else {
        resp["result"] = "REJECTED";
        resp["message"] = reason;
        resp["current_gas"] = currentGas;
        resp["safe_limit"] = SAFE_RESET_THRESHOLD;
        resp["state"] = stateToString(resetState);
        Serial.printf("[SAFETY-INTERLOCK] => TU CHOI: %s\r\n", reason);
      }

      char respBuf[640];
      serializeJson(resp, respBuf);
      client.publish(TOPIC_EVENT, respBuf);
    }
    // 2. Command: TEST_ALARM
    else if (strcmp(cmd, "TEST_ALARM") == 0) {
      Serial.println("[COMMAND] Kich hoat TEST ALARM trong 2 giay...");
      stateMgr.lock();
      stateMgr.startTestAlarm(2000);
      stateMgr.updateActuators(millis());
      stateMgr.unlock();

      JsonDocument resp;
      resp["device_id"] = DEVICE_ID;
      if (doc["request_id"].is<const char*>()) resp["request_id"] = doc["request_id"].as<const char*>();
      if (doc["requested_at"].is<uint64_t>()) resp["requested_at"] = doc["requested_at"].as<uint64_t>();
      resp["command"] = "TEST_ALARM";
      resp["result"] = "EXECUTING";
      resp["duration_ms"] = 2000;
      char respBuf[640];
      serializeJson(resp, respBuf);
      client.publish(TOPIC_EVENT, respBuf);
    }
    // 3. Command: PING
    else if (strcmp(cmd, "PING") == 0) {
      JsonDocument resp;
      resp["device_id"] = DEVICE_ID;
      if (doc["request_id"].is<const char*>()) resp["request_id"] = doc["request_id"].as<const char*>();
      if (doc["requested_at"].is<uint64_t>()) resp["requested_at"] = doc["requested_at"].as<uint64_t>();
      resp["response"] = "PONG";
      resp["uptime_sec"] = millis() / 1000;
      char respBuf[640];
      serializeJson(resp, respBuf);
      client.publish(TOPIC_EVENT, respBuf);
    } else {
      Serial.printf("[COMMAND] Lenh khong xac dinh: '%s'\r\n", cmd);
    }
  }

  bool isConnected() { return client.connected(); }
};
