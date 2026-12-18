import mqtt, { MqttClient } from 'mqtt';
import {
  AlertEvent,
  DEFAULT_THRESHOLDS,
  CommandRequest,
  CommandValidationResult,
  DataSourceMode,
  Esp32HealthStatus,
  GasSystemState,
  MQTT_TOPICS,
  MqttConnectionStatus,
  TelemetryPayload,
  ThresholdConfig,
  acknowledgeAlertEvent,
  computeFilteredAdc,
  deriveHardwareStateFromAdc,
  parseAndValidateTelemetry,
  processTelemetryForAlerts,
  resolveEffectiveSystemState,
  validateSafetyCommand,
} from '../shared/gascheckCore.ts';
import { StateLogEntry, StorageService } from './storageService.ts';

export type DemoPresetScenario =
  | 'GAS_PERSISTENT'
  | 'AIR_POOR'
  | 'NORMAL'
  | 'WARNING'
  | 'DANGER'
  | 'RECOVERY'
  | 'FAULT'
  | 'ESP32_OFFLINE'
  | 'MQTT_DISCONNECTED'
  | 'STALE_DATA'
  | 'RECOVERY_AFTER_DANGER';

export interface LeakScenarioRunnerState {
  active: boolean;
  stepIndex: number;
  totalSteps: number;
  stepLabelVi: string;
  startedAt: number | null;
}

export interface FullSystemSnapshot {
  mode: DataSourceMode;
  demoScenario: DemoPresetScenario;
  scenarioRunner: LeakScenarioRunnerState;
  testAlarmActive: boolean;
  telemetry: TelemetryPayload | null;
  effectiveState: ReturnType<typeof resolveEffectiveSystemState>;
  esp32Health: Esp32HealthStatus;
  mqttStatus: MqttConnectionStatus;
  thresholds: ThresholdConfig;
  alerts: AlertEvent[];
  unreadAlertCount: number;
  stateLogs: StateLogEntry[];
  lastCommandResult: (CommandValidationResult & { command: string; timestamp: number; deviceId?: string; source?: DataSourceMode }) | null;
}

export class GasCheckEngine {
  private storage: StorageService;
  private mode: DataSourceMode = 'DEMO';
  private demoScenario: DemoPresetScenario = 'NORMAL';
  private demoAirPoor = false;
  private demoAirAdc = 680;
  private demoValveLatched = false;
  private demoTargetAdc = 685;
  private demoSensorFault = false;
  private demoEsp32Online = true;
  private demoMqttConnected = true;
  private demoFreezeTimestamp = false;
  private seqCounter = 3000;
  private uptimeCounter = 29200;

  private currentTelemetry: TelemetryPayload | null = null;
  private liveTelemetry: TelemetryPayload | null = null;
  private liveEsp32Online = false;
  private liveLastSeen: number | null = null;

  private mqttClient: MqttClient | null = null;
  private mqttBrokerConnected = false;
  private mqttLastMessageAt: number | null = null;
  private mqttReconnectCount = 0;
  private mqttError: string | null = null;

  private scenarioTimer: ReturnType<typeof setTimeout> | null = null;
  private testAlarmTimer: ReturnType<typeof setTimeout> | null = null;
  private testAlarmActive = false;
  private simulationTickTimer: ReturnType<typeof setInterval> | null = null;
  private scenarioRunner: LeakScenarioRunnerState = {
    active: false,
    stepIndex: 0,
    totalSteps: 5,
    stepLabelVi: 'Sẵn sàng chạy kịch bản mô phỏng 3D',
    startedAt: null,
  };

  private lastCommandResult: (CommandValidationResult & { command: string; timestamp: number; deviceId?: string; source?: DataSourceMode }) | null = null;
  private listeners: Set<(event: { type: string; payload: unknown }) => void> = new Set();

  private commandTimeoutMs = 30_000;
  private pendingCommand: { request: CommandRequest; requestId: string; sentAt: number; timer: ReturnType<typeof setTimeout> } | null = null;
  private timedOutCommand: { request: CommandRequest; requestId: string; sentAt: number } | null = null;
  private liveIpAddress: string | null = null;
  private liveFirmwareVersion = 'N/A';
  private liveFreeHeap: number | null = null;

  constructor(storage: StorageService, options: { connectMqtt?: boolean; startTimers?: boolean; commandTimeoutMs?: number } = {}) {
    this.storage = storage;
    this.mode = process.env.GASCHECK_DEFAULT_MODE === 'LIVE' ? 'LIVE' : 'DEMO';
    this.seedInitialDemoTelemetry();
    this.commandTimeoutMs = options.commandTimeoutMs ?? 30_000;
    if (options.startTimers !== false) this.startSimulationLoop();
    if (options.connectMqtt !== false) this.initMqttClient();
  }

  public dispose(): void {
    this.stopScenarioRunner();
    if (this.simulationTickTimer) clearInterval(this.simulationTickTimer);
    if (this.testAlarmTimer) clearTimeout(this.testAlarmTimer);
    if (this.pendingCommand) clearTimeout(this.pendingCommand.timer);
    this.mqttClient?.end(true);
  }

  private requireDemo(): void {
    if (this.mode !== 'DEMO') throw new Error('Chỉ sử dụng mô phỏng trong DEMO MODE.');
  }

  public newDemoSession(): FullSystemSnapshot {
    this.requireDemo();
    this.stopScenarioRunner();
    if (this.testAlarmTimer) clearTimeout(this.testAlarmTimer);
    this.testAlarmTimer = null; this.testAlarmActive = false;
    this.demoValveLatched = false; this.demoAirPoor = false;
    this.demoAirAdc = 680; this.demoTargetAdc = 685; this.demoSensorFault = false;
    this.demoEsp32Online = true; this.demoMqttConnected = true; this.demoFreezeTimestamp = false;
    this.demoScenario = 'NORMAL'; this.uptimeCounter = 0; this.lastCommandResult = null;
    const now = Date.now();
    this.storage.setAlerts(this.storage.getAlerts().map(a => a.isSimulation && a.lifecycle !== 'RESOLVED' ? {...a, lifecycle:'RESOLVED', resolvedAt:now, updatedAt:now} : a));
    this.seedInitialDemoTelemetry(); this.broadcastSnapshot();
    return this.getSnapshot();
  }

  private seedInitialDemoTelemetry(): void {
    const now = Date.now();
    this.currentTelemetry = {
      device_id: 'n19-gascheck-01',
      gas_raw: 685,
      gas_filtered: 685,
      state: 'NORMAL',
      led: 'GREEN',
      buzzer: false,
      window: 'OPEN',
      servo_angle: 90,
      air_raw: 680, air_quality: 'NORMAL', fan: false, valve: 'OPEN', valve_latched: false,
      sensor_fault: false,
      rssi: null,
      uptime_sec: null,
      timestamp: now,
      is_simulation: true,
      seq_id: this.seqCounter++,
    };
    this.storage.addTelemetry(this.currentTelemetry);
  }

  public subscribe(listener: (event: { type: string; payload: unknown }) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private broadcast(type: string, payload: unknown): void {
    for (const listener of this.listeners) {
      try {
        listener({ type, payload });
      } catch (err) {
        console.error('[GasCheckEngine] Broadcast listener error:', err);
      }
    }
  }

  private initMqttClient(): void {
    const brokerUrl = process.env.MQTT_BROKER_URL || 'mqtts://wittytawny-b506545c.a01.euc1.aws.hivemq.cloud:8883';
    const username = process.env.MQTT_USERNAME || 'gascheck_n19';
    const password = process.env.MQTT_PASSWORD || undefined;

    try {
      this.mqttClient = mqtt.connect(brokerUrl, {
        username,
        password,
        connectTimeout: 30000, // HiveMQ Cloud qua TLS: mang cham cho DNS+TCP+TLS co the > 5s
        reconnectPeriod: 8000,
        clientId: `gascheck-web-backend-${Math.random().toString(16).slice(2, 8)}`,
      });

      this.mqttClient.on('connect', () => {
        this.mqttBrokerConnected = true;
        this.mqttError = null;
        const topics = [MQTT_TOPICS.telemetry, MQTT_TOPICS.event, MQTT_TOPICS.status];
        this.mqttClient?.subscribe(topics, (err) => {
          if (err) {
            this.mqttError = `Lỗi đăng ký topic: ${err.message}`;
          }
        });
        this.broadcastSnapshot();
      });

      this.mqttClient.on('reconnect', () => {
        this.mqttReconnectCount += 1;
      });

      this.mqttClient.on('offline', () => {
        this.mqttBrokerConnected = false;
        if (this.mode === 'LIVE') {
          this.broadcastSnapshot();
        }
      });

      this.mqttClient.on('error', (err) => {
        this.mqttError = err.message;
        this.mqttBrokerConnected = false;
      });

      this.mqttClient.on('message', (topic, messageBuffer, packet) => {
        const rawString = messageBuffer.toString('utf-8');
        this.mqttLastMessageAt = Date.now();

        if (topic === MQTT_TOPICS.telemetry) {
          if (!packet.retain) this.handleIncomingLiveTelemetry(rawString);
        } else if (topic === MQTT_TOPICS.status) {
          this.handleIncomingLiveStatus(rawString, packet.retain);
        } else if (topic === MQTT_TOPICS.event) {
          this.handleIncomingLiveEvent(rawString, packet.retain);
        }
      });
    } catch (err) {
      this.mqttError = err instanceof Error ? err.message : 'Không thể khởi tạo MQTT client';
    }
  }

  private handleIncomingLiveTelemetry(rawString: string): void {
    const parseRes = parseAndValidateTelemetry(rawString, {
      now: Date.now(),
      previousFiltered: this.liveTelemetry?.gas_filtered ?? null,
      lastSeqId: this.liveTelemetry?.seq_id,
      lastTimestamp: this.liveTelemetry?.timestamp,
      isSimulation: false,
    });

    if (!parseRes.valid || !parseRes.data || parseRes.isDuplicate) {
      return;
    }

    const previousState = this.liveTelemetry?.state ?? 'NORMAL';
    this.liveTelemetry = parseRes.data;
    this.liveEsp32Online = true;
    this.liveLastSeen = Date.now();

    this.ingestValidTelemetry(parseRes.data, previousState);
  }

  private handleIncomingLiveStatus(rawString: string, retained = false): void {
    try {
      const parsed = JSON.parse(rawString);
      if (parsed?.device_id !== (this.liveTelemetry?.device_id ?? 'n19-gascheck-01')) return;
      const online = typeof parsed.online === 'boolean' ? parsed.online : parsed.status === 'online' ? true : parsed.status === 'offline' ? false : null;
      if (online === null) return;
      this.liveEsp32Online = online;
      if (!retained) this.liveLastSeen = Date.now();
      if (typeof parsed.ip === 'string') this.liveIpAddress = parsed.ip;
      if (typeof parsed.firmware_version === 'string') this.liveFirmwareVersion = parsed.firmware_version;
      if (typeof parsed.free_heap === 'number') this.liveFreeHeap = parsed.free_heap;
      this.broadcastSnapshot();
    } catch { /* Ignore malformed status packet. */ }
  }

  private handleIncomingLiveEvent(rawString: string, retained = false): void {
    const pending = this.pendingCommand ?? this.timedOutCommand;
    const late = !this.pendingCommand;
    if (!pending || retained || Date.now() - pending.sentAt > 120_000) return;
    try {
      const payload = JSON.parse(rawString);
      if (payload.device_id !== pending.request.deviceId) return;
      const command = payload.response === 'PONG' ? 'PING_STATUS' : payload.command;
      if (command !== pending.request.command) return;
      if (typeof payload.request_id === 'string' && payload.request_id !== pending.requestId) return;
      if (late && (payload.request_id !== pending.requestId || payload.requested_at !== pending.request.requestedAt)) return;
      if (typeof payload.requested_at === 'number' && payload.requested_at !== pending.request.requestedAt) return;
      if (typeof payload.timestamp === 'number' && payload.timestamp < pending.sentAt) return;
      const accepted = payload.result === 'ACCEPTED' || (command === 'TEST_ALARM' && payload.result === 'EXECUTING') || payload.response === 'PONG';
      if (!accepted && payload.result !== 'REJECTED') return;
      if (this.pendingCommand) clearTimeout(this.pendingCommand.timer);
      this.pendingCommand = null; this.timedOutCommand = null;
      this.lastCommandResult = {
        allowed: accepted, status: accepted ? 'ACK' : 'REJECTED',
        code: accepted ? 'MQTT_DEVICE_ACCEPTED' : 'MQTT_DEVICE_REJECTED',
        reasonVi: (late ? 'Phản hồi đến muộn từ ESP32. ' : '') + (accepted ? 'ESP32 đã phản hồi MQTT xác nhận lệnh. Trạng thái cơ cấu tiếp tục theo telemetry.' : `ESP32 từ chối lệnh: ${typeof payload.message === 'string' ? payload.message : 'Điều kiện thiết bị chưa phù hợp.'}`),
        command, timestamp: Date.now(), deviceId: payload.device_id, source: 'LIVE',
      };
      this.broadcastSnapshot();
    } catch { /* Ignore malformed command response. */ }
  }

  private startSimulationLoop(): void {
    if (this.simulationTickTimer) {
      clearInterval(this.simulationTickTimer);
    }

    this.simulationTickTimer = setInterval(() => {
      if (this.mode !== 'DEMO') {
        this.broadcastSnapshot();
        return;
      }

      this.uptimeCounter += 2;

      // If ESP32 is simulated offline, MQTT disconnected, or STALE_DATA is active, do not emit fresh timestamps
      if (!this.demoEsp32Online || !this.demoMqttConnected || this.demoFreezeTimestamp) {
        this.broadcastSnapshot();
        return;
      }

      const prevState = this.currentTelemetry?.state ?? 'NORMAL';
      const thresholds = this.storage.getThresholds();

      // Add subtle realistic sensor noise (+/- 12 ADC) unless fault
      const jitter = this.demoSensorFault ? 0 : Math.round((Math.random() - 0.5) * 18);
      const rawAdc = this.demoSensorFault
        ? 4095
        : Math.max(80, Math.min(4095, this.demoTargetAdc + jitter));

      const filteredAdc = computeFilteredAdc(rawAdc, this.currentTelemetry?.gas_filtered ?? rawAdc);
      const hw = deriveHardwareStateFromAdc(rawAdc, this.demoSensorFault, prevState, thresholds, this.demoAirAdc, this.demoValveLatched, filteredAdc, this.demoAirPoor);

      const nextTelemetry: TelemetryPayload = {
        device_id: 'n19-gascheck-01',
        gas_raw: rawAdc,
        gas_filtered: filteredAdc,
        state: hw.state,
        led: hw.led,
        buzzer: this.testAlarmActive ? true : hw.buzzer,
        window: hw.window,
      valve: hw.window, valve_latched: hw.valveLatched, fan: hw.fan, air_raw: this.demoAirAdc, air_quality: hw.airPoor ? 'POOR' : 'NORMAL',
        servo_angle: hw.servoAngle,
        sensor_fault: this.demoSensorFault,
        rssi: null,
        uptime_sec: null,
        timestamp: Date.now(),
        is_simulation: true,
        seq_id: this.seqCounter++,
      };

      this.demoAirPoor = hw.airPoor;
    this.demoValveLatched = hw.valveLatched;
      this.ingestValidTelemetry(nextTelemetry, prevState);
    }, 2000);
  }

  private ingestValidTelemetry(telemetry: TelemetryPayload, previousState: GasSystemState): void {
    if (telemetry.is_simulation) this.currentTelemetry = telemetry;
    this.storage.addTelemetry(telemetry);

    if (telemetry.state !== previousState) {
      const noteMap: Record<GasSystemState, string> = {
        NORMAL: 'Tín hiệu cảm biến dưới ngưỡng cảnh báo; trạng thái van theo telemetry, LED xanh.',
        WARNING: `Tín hiệu MQ2 (${telemetry.gas_raw} ADC) vượt ngưỡng WARNING. Kích hoạt LED vàng và còi cảnh báo.`,
        DANGER: `NGUY HIỂM! Giá trị MQ2 đạt ${telemetry.gas_raw} ADC. Bật LED đỏ, hú còi Buzzer liên tục, đóng van gas Servo 0° và bật quạt.`,
        RECOVERY: `Tín hiệu giảm xuống ${telemetry.gas_raw} ADC sau báo động đỏ. Giữ van gas đóng và quạt bật.`,
        FAULT: 'Phát hiện lỗi phần cứng cảm biến MQ2 (Sensor Fault). Kích hoạt chế độ bảo vệ an toàn.',
      };

      this.storage.addStateLog({
        fromState: previousState,
        toState: telemetry.state,
        gasRaw: telemetry.gas_raw,
        timestamp: telemetry.timestamp,
        isSimulation: telemetry.is_simulation,
        note: noteMap[telemetry.state],
      });
    }

    const alertOutcome = processTelemetryForAlerts(telemetry, this.storage.getAlerts(), Date.now());
    this.storage.setAlerts(alertOutcome.alerts);

    if (alertOutcome.newlyCreatedAlert) {
      this.broadcast('alert:created', alertOutcome.newlyCreatedAlert);
    }
    if (alertOutcome.resolvedAlertIds.length > 0) {
      this.broadcast('alert:resolved', { ids: alertOutcome.resolvedAlertIds });
    }

    this.broadcastSnapshot();
  }

  public setMode(nextMode: DataSourceMode): FullSystemSnapshot {
    this.stopScenarioRunner();
    this.mode = nextMode;
    if (nextMode === 'DEMO' && !this.currentTelemetry) {
      this.seedInitialDemoTelemetry();
    }
    this.broadcastSnapshot();
    return this.getSnapshot();
  }

  public applyDemoScenario(scenario: DemoPresetScenario, stopRunner = true): FullSystemSnapshot {
    if (stopRunner) {
      this.stopScenarioRunner();
    }
    this.requireDemo();
    this.demoScenario = scenario;
    const thresholds = this.storage.getThresholds();

    // Reset connection flags by default
    this.demoEsp32Online = true;
    this.demoMqttConnected = true;
    this.demoFreezeTimestamp = false;
    this.demoSensorFault = false;

    const prevState = this.currentTelemetry?.state ?? 'NORMAL';

    this.demoAirAdc = scenario === 'AIR_POOR' ? 2600 : 680;
    switch (scenario) {
      case 'AIR_POOR':
        this.demoTargetAdc = 680;
        break;
      case 'NORMAL':
        this.demoTargetAdc = 680;

        break;
      case 'WARNING':
        this.demoTargetAdc = Math.min(thresholds.danger - 180, thresholds.warning + 360); // ~1860

        break;
      case 'GAS_PERSISTENT':
        this.demoValveLatched = true;
        this.demoTargetAdc = 3300;
        break;
      case 'DANGER':
        this.demoTargetAdc = Math.min(3900, thresholds.danger + 480); // ~2880
        break;
      case 'RECOVERY':
        this.demoTargetAdc = thresholds.warning - 60; // ~1440 (in hysteresis zone)
        if (this.currentTelemetry) {
          this.currentTelemetry.state = 'DANGER';
        }
        break;
      case 'RECOVERY_AFTER_DANGER':
        this.demoTargetAdc = thresholds.warning - 75; // ~1425
        if (this.currentTelemetry) {
          this.currentTelemetry.state = 'DANGER';
        }
        break;
      case 'FAULT':
        this.demoSensorFault = true;
        this.demoTargetAdc = 4095;
        break;
      case 'ESP32_OFFLINE':
        this.demoEsp32Online = false;
        break;
      case 'MQTT_DISCONNECTED':
        this.demoMqttConnected = false;
        break;
      case 'STALE_DATA':
        this.demoFreezeTimestamp = true;
        if (this.currentTelemetry) {
          // Push timestamp back by 25 seconds so it immediately triggers STALE state
          this.currentTelemetry = {
            ...this.currentTelemetry,
            timestamp: Date.now() - (thresholds.staleTimeoutMs + 10000),
          };
        }
        break;
    }

    // Trigger immediate evaluation if online and not stale
    if (this.demoEsp32Online && this.demoMqttConnected && !this.demoFreezeTimestamp) {
      const filtered = computeFilteredAdc(this.demoTargetAdc, this.currentTelemetry?.gas_filtered ?? null);
      const hw = deriveHardwareStateFromAdc(
        this.demoTargetAdc,
        this.demoSensorFault,
        this.currentTelemetry?.state ?? prevState,
        thresholds, this.demoAirAdc, this.demoValveLatched, filtered, this.demoAirPoor
      );
      const immediatePayload: TelemetryPayload = {
        device_id: 'n19-gascheck-01',
        gas_raw: this.demoTargetAdc,
        gas_filtered: filtered,
        state: hw.state,
        led: hw.led,
        buzzer: hw.buzzer,
        window: hw.window,
      valve: hw.window, valve_latched: hw.valveLatched, fan: hw.fan, air_raw: this.demoAirAdc, air_quality: hw.airPoor ? 'POOR' : 'NORMAL',
        servo_angle: hw.servoAngle,
        sensor_fault: this.demoSensorFault,
        rssi: null,
        uptime_sec: null,
        timestamp: Date.now(),
        is_simulation: true,
        seq_id: this.seqCounter++,
      };
      this.demoAirPoor = hw.airPoor;
    this.demoValveLatched = hw.valveLatched;
    this.ingestValidTelemetry(immediatePayload, prevState);
    } else {
      this.broadcastSnapshot();
    }

    return this.getSnapshot();
  }

  public setDemoAirAdc(adc: number): FullSystemSnapshot {
    this.requireDemo();
    this.demoAirAdc = Math.max(0, Math.min(4095, Math.round(adc)));
    return this.setDemoCustomAdc(this.demoTargetAdc);
  }

  public setDemoCustomAdc(adcValue: number): FullSystemSnapshot {
    this.stopScenarioRunner();
    this.requireDemo();
    this.demoEsp32Online = true;
    this.demoMqttConnected = true;
    this.demoFreezeTimestamp = false;
    this.demoSensorFault = false;

    const clamped = Math.max(0, Math.min(4095, Math.round(adcValue)));
    this.demoTargetAdc = clamped;

    const thresholds = this.storage.getThresholds();
    const prevState = this.currentTelemetry?.state ?? 'NORMAL';
    const filtered = computeFilteredAdc(clamped, this.currentTelemetry?.gas_filtered ?? null);
    const hw = deriveHardwareStateFromAdc(clamped, false, prevState, thresholds, this.demoAirAdc, this.demoValveLatched, filtered, this.demoAirPoor);
    this.demoScenario = hw.state;

    const immediatePayload: TelemetryPayload = {
      device_id: 'n19-gascheck-01',
      gas_raw: clamped,
      gas_filtered: filtered,
      state: hw.state,
      led: hw.led,
      buzzer: hw.buzzer,
      window: hw.window,
      valve: hw.window, valve_latched: hw.valveLatched, fan: hw.fan, air_raw: this.demoAirAdc, air_quality: hw.airPoor ? 'POOR' : 'NORMAL',
      servo_angle: hw.servoAngle,
      sensor_fault: false,
      rssi: null,
      uptime_sec: null,
      timestamp: Date.now(),
      is_simulation: true,
      seq_id: this.seqCounter++,
    };

    this.demoAirPoor = hw.airPoor;
    this.demoValveLatched = hw.valveLatched;
    this.ingestValidTelemetry(immediatePayload, prevState);
    return this.getSnapshot();
  }

  public startGasLeakScenarioRunner(): FullSystemSnapshot {
    this.stopScenarioRunner();
    this.requireDemo();

    const steps: Array<{ scenario: DemoPresetScenario; label: string; delayMs: number }> = [
      {
        scenario: 'NORMAL',
        label: 'Bước 1/5: Trạng thái BÌNH THƯỜNG (NORMAL – 680 ADC, LED Xanh)',
        delayMs: 3500,
      },
      {
        scenario: 'WARNING',
        label: 'Bước 2/5: Phát hiện tín hiệu MQ2 tăng (WARNING – 1860 ADC, LED Vàng, Buzzer cảnh báo)',
        delayMs: 4500,
      },
      {
        scenario: 'DANGER',
        label: 'Bước 3/5: BÁO ĐỘNG ĐỎ (DANGER – 2880 ADC, LED Đỏ, Buzzer hú, Đóng van gas Servo 0° và bật quạt)',
        delayMs: 5500,
      },
      {
        scenario: 'RECOVERY',
        label: 'Bước 4/5: Khí gas khuếch tán dần (RECOVERY – 1440 ADC, Van gas vẫn giữ đóng)',
        delayMs: 4500,
      },
      {
        scenario: 'NORMAL',
        label: 'Bước 5/5: Tín hiệu giảm sau sự cố (NORMAL – 680 ADC, Gas giảm; vẫn RECOVERY, van đóng)',
        delayMs: 0,
      },
    ];

    const runStep = (idx: number) => {
      if (idx >= steps.length) {
        this.scenarioRunner = {
          active: false,
          stepIndex: steps.length,
          totalSteps: steps.length,
          stepLabelVi: 'Hoàn tất kịch bản diễn tập rò rỉ khí gas.',
          startedAt: null,
        };
        this.broadcastSnapshot();
        return;
      }

      const current = steps[idx];
      this.scenarioRunner = {
        active: idx < steps.length - 1,
        stepIndex: idx + 1,
        totalSteps: steps.length,
        stepLabelVi: current.label,
        startedAt: this.scenarioRunner.startedAt ?? Date.now(),
      };

      this.applyDemoScenario(current.scenario, false);

      if (current.delayMs > 0) {
        this.scenarioTimer = setTimeout(() => {
          runStep(idx + 1);
        }, current.delayMs);
      }
    };

    this.scenarioRunner.startedAt = Date.now();
    runStep(0);
    return this.getSnapshot();
  }

  public stopScenarioRunner(): void {
    if (this.scenarioTimer) {
      clearTimeout(this.scenarioTimer);
      this.scenarioTimer = null;
    }
    this.scenarioRunner = {
      active: false,
      stepIndex: 0,
      totalSteps: 5,
      stepLabelVi: 'Sẵn sàng chạy kịch bản mô phỏng',
      startedAt: null,
    };
  }

  public acknowledgeAlert(alertId: string, acknowledgedBy = 'Người vận hành'): FullSystemSnapshot {
    const alerts = this.storage.getAlerts();
    const updated = alerts.map((a) => (a.id === alertId && Boolean(a.isSimulation) === (this.mode === 'DEMO') ? acknowledgeAlertEvent(a, acknowledgedBy, Date.now()) : a));
    this.storage.setAlerts(updated);
    this.broadcastSnapshot();
    return this.getSnapshot();
  }

  public markAllAlertsRead(): FullSystemSnapshot {
    const alerts = this.storage.getAlerts().map((a) => Boolean(a.isSimulation) === (this.mode === 'DEMO') ? ({ ...a, read: true }) : a);
    this.storage.setAlerts(alerts);
    this.broadcastSnapshot();
    return this.getSnapshot();
  }

  public executeDeviceCommand(cmdReq: CommandRequest): {
    validation: CommandValidationResult;
    snapshot: FullSystemSnapshot;
  } {
    const activeTelemetry = this.mode === 'DEMO' ? this.currentTelemetry : this.liveTelemetry;
    const thresholds = this.mode === 'LIVE' ? DEFAULT_THRESHOLDS : this.storage.getThresholds();
    const state = this.getSnapshot().effectiveState;
    let validation = validateSafetyCommand(cmdReq, activeTelemetry, thresholds);
    if (state.isStale || (this.mode === 'LIVE' && (!this.mqttClient || !this.mqttBrokerConnected)) || activeTelemetry?.device_id !== cmdReq.deviceId) {
      validation = {allowed:false, status:'REJECTED', code:'DEVICE_UNAVAILABLE', reasonVi:'Không thể gửi lệnh: thiết bị ngoại tuyến, dữ liệu quá hạn hoặc không đúng thiết bị.'};
    }
    if (this.mode === 'LIVE' && this.pendingCommand) validation = {allowed:false,status:'REJECTED',code:'COMMAND_PENDING',reasonVi:'Đang chờ phản hồi lệnh trước. Vui lòng chờ hết thời gian phản hồi.'};
    if (!validation.allowed && this.pendingCommand) return {validation,snapshot:this.getSnapshot()};
    this.timedOutCommand = null;

    this.lastCommandResult = {
      ...validation,
      command: cmdReq.command,
      timestamp: Date.now(),
      source: this.mode, deviceId: cmdReq.deviceId,
    };

    if (validation.allowed) {
      if (this.mode === 'DEMO') {
        this.lastCommandResult = {...this.lastCommandResult!, status:'ACK', code:'DEMO_EXECUTED', reasonVi:'Lệnh đã thực hiện trong mô phỏng DEMO; không gửi tới ESP32.'};
        if (cmdReq.command === 'REQUEST_RESET' && this.currentTelemetry) {
          this.demoSensorFault = false;
          this.demoScenario = 'NORMAL';
          const prev = this.currentTelemetry.state;
          const nextTelemetry: TelemetryPayload = {
            ...this.currentTelemetry,
            state: 'NORMAL',
            led: 'GREEN',
            buzzer: false,
            window: this.demoValveLatched ? 'CLOSED' : 'OPEN',
            valve: this.demoValveLatched ? 'CLOSED' : 'OPEN',
            valve_latched: this.demoValveLatched,
            fan: this.demoAirAdc >= 2000,
            servo_angle: this.demoValveLatched ? 0 : 90,
            sensor_fault: false,
            timestamp: Date.now(),
            seq_id: this.seqCounter++,
          };
          this.ingestValidTelemetry(nextTelemetry, prev);
        } else if (cmdReq.command === 'TEST_ALARM' && this.currentTelemetry) {
          if (this.testAlarmTimer) {
            clearTimeout(this.testAlarmTimer);
          }
          this.testAlarmActive = true;
          this.currentTelemetry = {
            ...this.currentTelemetry,
            buzzer: true,
            timestamp: Date.now(),
            seq_id: this.seqCounter++,
          };
          this.broadcastSnapshot();
          this.testAlarmTimer = setTimeout(() => {
            this.testAlarmActive = false;
            this.testAlarmTimer = null;
            if (this.currentTelemetry && this.mode === 'DEMO') {
              const thresholdsNow = this.storage.getThresholds();
              const hwNow = deriveHardwareStateFromAdc(
                this.currentTelemetry.gas_raw,
                this.demoSensorFault,
                this.currentTelemetry.state,
                thresholdsNow, this.demoAirAdc, this.demoValveLatched
              );
              this.currentTelemetry = {
                ...this.currentTelemetry,
                buzzer: hwNow.buzzer,
                led: hwNow.led,
                timestamp: Date.now(),
                seq_id: this.seqCounter++,
              };
            }
            this.broadcastSnapshot();
          }, 3500);
        }
      } else if (this.mqttClient && this.mqttBrokerConnected) {
        const sentAt = Date.now();
        const requestId = `${sentAt}-${Math.random().toString(16).slice(2)}`;
        this.timedOutCommand = null;
        this.pendingCommand = { request:cmdReq, requestId, sentAt, timer:setTimeout(() => {
          if (this.pendingCommand?.requestId !== requestId) return;
          this.timedOutCommand = this.pendingCommand;
          this.pendingCommand = null;
          this.lastCommandResult = {allowed:false,status:'TIMEOUT',code:'MQTT_RESPONSE_TIMEOUT',reasonVi:'Chưa nhận phản hồi đúng hạn từ ESP32. Lệnh có thể vẫn đang được xử lý; sẽ cập nhật nếu nhận được phản hồi đến muộn.',command:cmdReq.command,timestamp:Date.now(),deviceId:cmdReq.deviceId,source:'LIVE'};
          this.broadcastSnapshot();
        },this.commandTimeoutMs) };
        this.mqttClient.publish(
          MQTT_TOPICS.cmd,
          JSON.stringify({
            cmd: cmdReq.command === 'PING_STATUS' ? 'PING' : cmdReq.command,
            command: cmdReq.command,
            device_id: cmdReq.deviceId,
            requested_at: cmdReq.requestedAt,
            request_id: requestId,
          })
        );
      }
    }

    this.broadcastSnapshot();
    return {
      validation,
      snapshot: this.getSnapshot(),
    };
  }

  public updateThresholds(next: Partial<ThresholdConfig>): {
    ok: boolean;
    error?: string;
    snapshot: FullSystemSnapshot;
  } {
    if (this.mode === 'LIVE') return { ok: false, error: 'Ngưỡng LIVE được cố định trong firmware; chỉ chỉnh ngưỡng khi DEMO.', snapshot: this.getSnapshot() };
    const current = this.storage.getThresholds();
    const warning = next.warning ?? current.warning;
    const danger = next.danger ?? current.danger;
    const hysteresis = next.hysteresis ?? current.hysteresis;
    const staleTimeoutMs = next.staleTimeoutMs ?? current.staleTimeoutMs;

    if (![warning,danger,hysteresis,staleTimeoutMs].every(Number.isFinite) || hysteresis < 0 || hysteresis >= warning || staleTimeoutMs < 1000 || staleTimeoutMs > 600000) {
      return {ok:false,error:'Cấu hình phải là số hợp lệ; hysteresis từ 0 đến dưới WARNING, thời gian quá hạn từ 1000 đến 600000 ms.',snapshot:this.getSnapshot()};
    }
    if (warning < 300 || warning > 3500) {
      return {
        ok: false,
        error: 'Ngưỡng WARNING phải nằm trong khoảng 300 – 3500 ADC.',
        snapshot: this.getSnapshot(),
      };
    }
    if (danger <= warning + 200 || danger > 4050) {
      return {
        ok: false,
        error: 'Ngưỡng DANGER phải lớn hơn ngưỡng WARNING ít nhất 200 ADC và không vượt quá 4050 ADC.',
        snapshot: this.getSnapshot(),
      };
    }

    this.storage.updateThresholds({ warning, danger, hysteresis, staleTimeoutMs });
    this.broadcastSnapshot();
    return {
      ok: true,
      snapshot: this.getSnapshot(),
    };
  }

  public getSnapshot(): FullSystemSnapshot {
    const thresholds = this.mode === 'LIVE' ? {...DEFAULT_THRESHOLDS} : this.storage.getThresholds();
    const isDemo = this.mode === 'DEMO';
    const activeTelemetry = isDemo ? this.currentTelemetry : this.liveTelemetry;
    const esp32Online = isDemo ? this.demoEsp32Online : this.liveEsp32Online;
    const mqttConnected = isDemo ? this.demoMqttConnected : this.mqttBrokerConnected;

    const effectiveState = resolveEffectiveSystemState({
      telemetry: activeTelemetry,
      esp32Online,
      mqttConnected,
      mode: this.mode,
      now: Date.now(),
      staleTimeoutMs: thresholds.staleTimeoutMs,
    });

    const alerts = this.storage.getAlerts(this.mode);
    const unreadAlertCount = alerts.filter((a) => !a.read).length;

    return {
      mode: this.mode,
      demoScenario: this.demoScenario,
      scenarioRunner: this.scenarioRunner,
      testAlarmActive: isDemo && this.testAlarmActive,
      telemetry: activeTelemetry,
      effectiveState,
      esp32Health: {
        online: esp32Online,
        lastSeen: activeTelemetry?.timestamp ?? (isDemo ? null : this.liveLastSeen),
        rssi: activeTelemetry?.rssi ?? null,
        uptimeSec: activeTelemetry?.uptime_sec ?? null,
        firmwareVersion: isDemo ? 'DEMO' : this.liveFirmwareVersion,
        ipAddress: isDemo ? null : this.liveIpAddress,
        freeHeapBytes: isDemo ? null : this.liveFreeHeap,
      },
      mqttStatus: {
        connected: mqttConnected,
        brokerUrl: process.env.MQTT_BROKER_URL || 'mqtts://wittytawny-b506545c.a01.euc1.aws.hivemq.cloud:8883',
        lastMessageAt: isDemo ? activeTelemetry?.timestamp ?? null : this.mqttLastMessageAt,
        reconnectCount: isDemo ? 0 : this.mqttReconnectCount,
        subscribedTopics: [MQTT_TOPICS.telemetry, MQTT_TOPICS.event, MQTT_TOPICS.status],
        error: isDemo ? (this.demoMqttConnected ? null : 'Giả lập ngắt kết nối MQTT Broker (DEMO)') : this.mqttError,
      },
      thresholds,
      alerts,
      unreadAlertCount,
      stateLogs: this.storage.getStateLogs(this.mode),
      lastCommandResult: this.lastCommandResult?.source === this.mode ? this.lastCommandResult : null,
    };
  }

  private broadcastSnapshot(): void {
    const snapshot = this.getSnapshot();
    const eventCode = snapshot.effectiveState.effectiveState === 'OFFLINE' ? 'DEVICE_OFFLINE' : snapshot.effectiveState.effectiveState === 'STALE' ? 'DATA_STALE' : null;
    const isSimulation = this.mode === 'DEMO';
    const deviceId = snapshot.telemetry?.device_id ?? 'n19-gascheck-01';
    const now = Date.now();
    let changed = false;
    const alerts = this.storage.getAlerts().map(a => {
      if (a.isSimulation === isSimulation && a.deviceId === deviceId && ['DEVICE_OFFLINE','DATA_STALE'].includes(a.eventCode) && a.eventCode !== eventCode && a.lifecycle !== 'RESOLVED') {
        changed = true; return {...a,lifecycle:'RESOLVED' as const,resolvedAt:now,updatedAt:now};
      }
      return a;
    });
    if (eventCode && !alerts.some(a => a.isSimulation === isSimulation && a.deviceId === deviceId && a.eventCode === eventCode && a.lifecycle !== 'RESOLVED')) {
      changed = true;
      alerts.unshift({id:`evt-${now}-${Math.random().toString(36).slice(2,7)}`,eventCode,severity:'WARNING',
        title:eventCode === 'DEVICE_OFFLINE' ? 'Mất kết nối thiết bị hoặc MQTT' : 'Dữ liệu cảm biến quá hạn',
        message:snapshot.effectiveState.descriptionVi,gasRawAtTrigger:snapshot.telemetry?.gas_raw ?? 0,
        peakGasRaw:snapshot.telemetry?.gas_raw ?? 0,stateAtTrigger:snapshot.telemetry?.state ?? 'NORMAL',
        timestamp:now,updatedAt:now,acknowledgedAt:null,acknowledgedBy:null,resolvedAt:null,read:false,lifecycle:'NEW',isSimulation,deviceId});
    }
    if (changed) this.storage.setAlerts(alerts);
    this.broadcast('system:snapshot', this.getSnapshot());
  }
}
