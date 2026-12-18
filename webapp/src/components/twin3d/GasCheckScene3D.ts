import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  EffectiveDisplayState,
  LedColor,
  TelemetryPayload,
  ThresholdConfig,
} from '../../shared/gascheckCore';
import {
  CAMERA_PRESETS,
  CameraPresetId,
  ProjectedLabel,
  TwinComponentId,
} from './types';

export interface TwinSceneStateInput {
  telemetry: TelemetryPayload | null;
  effectiveState: EffectiveDisplayState;
  thresholds: ThresholdConfig;
  esp32Online: boolean;
  mqttConnected: boolean;
  testAlarmActive: boolean;
  darkMode: boolean;
  selectedId: TwinComponentId | null;
  highlightWiring: boolean;
  showParticles: boolean;
  autoRotate: boolean;
}

interface GasParticle {
  mesh: THREE.Sprite;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  baseScale: number;
  origin: 'cylinder' | 'hose';
}

interface AirflowStreak {
  mesh: THREE.Mesh;
  progress: number;
  speed: number;
  offsetX: number;
  offsetY: number;
}

interface SignalPulse {
  mesh: THREE.Mesh;
  curve: THREE.CatmullRomCurve3;
  t: number;
  speed: number;
  kind: 'sensor' | 'air_sensor' | 'servo' | 'fan' | 'buzzer' | 'led' | 'power';
}

export class GasCheckScene3D {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;

  private animationFrameId: number | null = null;
  private resizeObserver: ResizeObserver;
  private clock = new THREE.Clock();
  private disposed = false;

  // Interactive raycasting
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private pointerDownPos = new THREE.Vector2();
  private clickableObjects: THREE.Object3D[] = [];
  private componentGroups = new Map<TwinComponentId, THREE.Group>();
  private labelAnchors = new Map<TwinComponentId, THREE.Object3D>();
  private hoveredId: TwinComponentId | null = null;

  // Callbacks
  private onSelectCallback?: (id: TwinComponentId | null) => void;
  private onHoverCallback?: (id: TwinComponentId | null) => void;
  private onLabelsUpdateCallback?: (labels: ProjectedLabel[]) => void;

  // Camera transition state
  private cameraLerpActive = false;
  private activeCameraPreset: CameraPresetId | null = 'overview';
  private targetCameraPos = new THREE.Vector3(8.0, 6.8, 8.5);
  private targetControlsLookAt = new THREE.Vector3(0, 0.9, 0.1);

  // Scene dynamic elements
  private state: TwinSceneStateInput;
  private ambientLight!: THREE.AmbientLight;
  private hemiLight!: THREE.HemisphereLight;
  private keyLight!: THREE.DirectionalLight;
  private alarmAmbientLight!: THREE.PointLight;
  private ledPointLight!: THREE.PointLight;

  // Animated hardware refs
  private fanRotor = new THREE.Group();
  private servoHornPivot!: THREE.Group;
  private currentValveAngleDeg = 90;

  private gasValveWheel!: THREE.Group;
  private mq2HeaterMat!: THREE.MeshStandardMaterial;
  private mq2DoLedMat!: THREE.MeshStandardMaterial;
  private mq2PwrLedMat!: THREE.MeshStandardMaterial;
  private mq2RadarRing!: THREE.Mesh;

  private esp32PwrLedMat!: THREE.MeshStandardMaterial;
  private esp32WifiLedMat!: THREE.MeshStandardMaterial;
  private oledCanvas!: HTMLCanvasElement;
  private oledCtx!: CanvasRenderingContext2D;
  private oledTexture!: THREE.CanvasTexture;
  private lastOledKey = '';

  private ledGreenMat!: THREE.MeshStandardMaterial;
  private ledYellowMat!: THREE.MeshStandardMaterial;
  private ledRedMat!: THREE.MeshStandardMaterial;
  private ledGreenHalo!: THREE.Mesh;
  private ledYellowHalo!: THREE.Mesh;
  private ledRedHalo!: THREE.Mesh;

  private buzzerBodyGroup!: THREE.Group;
  private buzzerBasePos = new THREE.Vector3();
  private buzzerWaves: THREE.Mesh[] = [];

  private wallMeshes: THREE.Mesh[] = [];
  private wireMeshes: THREE.Mesh[] = [];
  private selectionRing!: THREE.Mesh;

  private gasParticles: GasParticle[] = [];
  private gasParticleGroup!: THREE.Group;
  private airflowStreaks: AirflowStreak[] = [];
  private airflowGroup!: THREE.Group;
  private signalPulses: SignalPulse[] = [];

  private boundPointerMove: (e: PointerEvent) => void;
  private boundPointerDown: (e: PointerEvent) => void;
  private boundPointerUp: (e: PointerEvent) => void;
  private boundPointerLeave: () => void;

  constructor(
    container: HTMLElement,
    initialState: TwinSceneStateInput,
    callbacks: {
      onSelect?: (id: TwinComponentId | null) => void;
      onHover?: (id: TwinComponentId | null) => void;
      onLabelsUpdate?: (labels: ProjectedLabel[]) => void;
    } = {}
  ) {
    this.container = container;
    this.state = { ...initialState };
    this.onSelectCallback = callbacks.onSelect;
    this.onHoverCallback = callbacks.onHover;
    this.onLabelsUpdateCallback = callbacks.onLabelsUpdate;

    // Scene setup
    this.scene = new THREE.Scene();

    const width = Math.max(container.clientWidth, 300);
    const height = Math.max(container.clientHeight, 260);

    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    this.camera.position.set(8.0, 6.8, 8.5).multiplyScalar(Math.max(1, 1.3 / this.camera.aspect));

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    container.appendChild(this.renderer.domElement);

    // OrbitControls
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(0, 0.9, 0.1);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.minDistance = 2.6;
    this.controls.maxDistance = 48;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.04;
    this.controls.autoRotate = initialState.autoRotate;
    this.controls.autoRotateSpeed = 0.65;

    this.controls.addEventListener('start', () => {
      this.cameraLerpActive = false;
      this.activeCameraPreset = null;
    });

    // Build scene components
    this.setupLighting();
    this.buildBaseAndWalls();
    this.buildKitchenStove();
    this.buildGasCylinder();
    this.buildMq2Sensor();
    this.buildValveAndVentilation();
    this.buildControlConsole();
    this.buildWiringAndPulses();
    this.buildGasParticles();
    this.buildAirflowStreaks();
    this.buildSelectionRing();

    this.applyTheme(this.state.darkMode);
    this.updateOledCanvas(true);

    // Event bindings
    this.boundPointerMove = this.handlePointerMove.bind(this);
    this.boundPointerDown = this.handlePointerDown.bind(this);
    this.boundPointerUp = this.handlePointerUp.bind(this);
    this.boundPointerLeave = this.handlePointerLeave.bind(this);

    const dom = this.renderer.domElement;
    dom.addEventListener('pointermove', this.boundPointerMove);
    dom.addEventListener('pointerdown', this.boundPointerDown);
    dom.addEventListener('pointerup', this.boundPointerUp);
    dom.addEventListener('pointerleave', this.boundPointerLeave);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    this.animate();
  }

  public updateState(next: Partial<TwinSceneStateInput>): void {
    const themeChanged = next.darkMode !== undefined && next.darkMode !== this.state.darkMode;
    this.state = { ...this.state, ...next };

    if (themeChanged) {
      this.applyTheme(this.state.darkMode);
    }

    this.controls.autoRotate = this.state.autoRotate;
    this.applyWiringHighlight(this.state.highlightWiring);
    this.updateOledCanvas(false);
  }

  public setCameraPreset(presetId: CameraPresetId): void {
    const preset = CAMERA_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    this.activeCameraPreset = presetId;
    this.targetCameraPos.set(...preset.position);
    if (presetId === 'overview') this.targetCameraPos.multiplyScalar(Math.max(1, 1.3 / this.camera.aspect));
    this.targetControlsLookAt.set(...preset.target);
    this.cameraLerpActive = true;
  }

  public focusComponent(id: TwinComponentId): void {
    const group = this.componentGroups.get(id);
    if (!group) return;
    this.activeCameraPreset = null;
    const box = new THREE.Box3().setFromObject(group);
    const center = new THREE.Vector3();
    box.getCenter(center);

    const offsetMap: Record<TwinComponentId, THREE.Vector3> = {
      gas_cylinder: new THREE.Vector3(2.4, 1.8, 2.7),
      stove: new THREE.Vector3(2.2, 2.0, 2.9),
      mq2_sensor: new THREE.Vector3(1.6, 1.25, 2.1),
      valve_servo: new THREE.Vector3(1.4, 1.0, 2.4),
      mq135_sensor: new THREE.Vector3(1.1, 1.0, 1.7),
      ventilation_fan: new THREE.Vector3(1.6, 0.8, 2.8),
      esp32_board: new THREE.Vector3(0.4, 1.9, 2.5),
      led_triad: new THREE.Vector3(0.5, 1.5, 2.1),
      buzzer: new THREE.Vector3(0.7, 1.5, 2.1),
      terminal_block: new THREE.Vector3(0.7, 1.6, 2.1),
    };

    const offset = offsetMap[id] ?? new THREE.Vector3(2.2, 1.8, 2.5);
    this.targetControlsLookAt.copy(center);
    this.targetCameraPos.copy(center).add(offset);
    this.cameraLerpActive = true;
  }

  private setupLighting(): void {
    this.ambientLight = new THREE.AmbientLight(0xffffff, 0.55);
    this.scene.add(this.ambientLight);

    this.hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0x334155, 0.65);
    this.hemiLight.position.set(0, 10, 0);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfffbeb, 1.35);
    this.keyLight.position.set(7.5, 11.5, 6.5);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.width = 2048;
    this.keyLight.shadow.mapSize.height = 2048;
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 28;
    const d = 6.5;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0005;
    this.scene.add(this.keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.45);
    rimLight.position.set(-6.5, 5.5, -5.5);
    this.scene.add(rimLight);

    // Dynamic room danger pulse light
    this.alarmAmbientLight = new THREE.PointLight(0xef4444, 0, 8.5, 1.6);
    this.alarmAmbientLight.position.set(-0.5, 2.3, -0.4);
    this.scene.add(this.alarmAmbientLight);

    // Dynamic LED triad spill light
    this.ledPointLight = new THREE.PointLight(0x10b981, 0.9, 3.6, 1.8);
    this.ledPointLight.position.set(1.25, 0.72, 1.68);
    this.scene.add(this.ledPointLight);
  }

  private applyTheme(darkMode: boolean): void {
    if (darkMode) {
      this.scene.background = new THREE.Color(0x0b1220);
      this.scene.fog = new THREE.Fog(0x0b1220, 15, 34);
      this.ambientLight.intensity = 0.48;
      this.hemiLight.intensity = 0.55;
      this.keyLight.intensity = 1.25;
    } else {
      this.scene.background = new THREE.Color(0xeef4fa);
      this.scene.fog = new THREE.Fog(0xeef4fa, 17, 38);
      this.ambientLight.intensity = 0.68;
      this.hemiLight.intensity = 0.75;
      this.keyLight.intensity = 1.38;
    }
  }

  private createTileTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(0, 0, 512, 512);

    const cells = 8;
    const step = 512 / cells;
    for (let i = 0; i < cells; i++) {
      for (let j = 0; j < cells; j++) {
        ctx.fillStyle = (i + j) % 2 === 0 ? '#f1f5f9' : '#e8eef5';
        ctx.fillRect(i * step + 2, j * step + 2, step - 4, step - 4);
      }
    }
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 3;
    for (let i = 0; i <= cells; i++) {
      ctx.beginPath();
      ctx.moveTo(i * step, 0);
      ctx.lineTo(i * step, 512);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i * step);
      ctx.lineTo(512, i * step);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2.2, 1.4);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createPlaqueTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 1024, 128);
    ctx.strokeStyle = '#06b6d4';
    ctx.lineWidth = 4;
    ctx.strokeRect(8, 8, 1008, 112);

    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 34px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('GASCHECK V2 · IOT GAS SAFETY 3D DIGITAL TWIN · NODE N19', 512, 66);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createSafetyPosterTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 320;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 512, 320);

    ctx.fillStyle = '#0284c7';
    ctx.fillRect(0, 0, 512, 74);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 28px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('GASCHECK V2 · AN TOÀN KHÍ GAS', 256, 46);

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('1. MQ2 GPIO34: Giám sát liên tục 0-4095 ADC', 26, 122);
    ctx.fillText('2. WARNING ≥ 1500: LED Vàng + Buzzer ngắt quãng', 26, 166);
    ctx.fillText('3. DANGER ≥ 2500: LED Đỏ + Còi hú + Đóng van 0° + Quạt', 26, 210);
    ctx.fillStyle = '#dc2626';
    ctx.fillText('4. Khóa an toàn: Không tự mở van sau sự cố', 26, 256);

    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, 506, 314);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createGasSpriteTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 60);
    grad.addColorStop(0, 'rgba(255,255,255,0.95)');
    grad.addColorStop(0.38, 'rgba(255,255,255,0.48)');
    grad.addColorStop(0.75, 'rgba(255,255,255,0.12)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createMeshHeadTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    for (let i = 0; i < 256; i += 8) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 256);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(256, i);
      ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 2);
    return tex;
  }

  private registerInteractiveGroup(
    id: TwinComponentId,
    group: THREE.Group,
    labelOffset: THREE.Vector3
  ): void {
    group.userData.componentId = id;
    group.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        child.userData.componentId = id;
        this.clickableObjects.push(child);
      }
    });
    this.componentGroups.set(id, group);

    const anchor = new THREE.Object3D();
    anchor.position.copy(labelOffset);
    group.add(anchor);
    this.labelAnchors.set(id, anchor);
    this.scene.add(group);
  }

  private buildBaseAndWalls(): void {
    // Ground subtle shadow receiver
    const shadowFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(34, 34),
      new THREE.ShadowMaterial({ opacity: 0.16 })
    );
    shadowFloor.rotation.x = -Math.PI / 2;
    shadowFloor.position.y = -0.32;
    shadowFloor.receiveShadow = true;
    this.scene.add(shadowFloor);

    // Diorama Plinth Base
    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(7.6, 0.3, 5.7),
      new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        roughness: 0.45,
        metalness: 0.25,
      })
    );
    plinth.position.set(0, -0.15, 0);
    plinth.receiveShadow = true;
    plinth.castShadow = true;
    this.scene.add(plinth);

    // Cyan accent trim line around plinth
    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(7.64, 0.04, 5.74),
      new THREE.MeshStandardMaterial({
        color: 0x06b6d4,
        emissive: 0x0891b2,
        emissiveIntensity: 0.35,
        roughness: 0.3,
      })
    );
    trim.position.set(0, -0.02, 0);
    this.scene.add(trim);

    // Engraved Front Plaque
    const plaque = new THREE.Mesh(
      new THREE.PlaneGeometry(4.4, 0.24),
      new THREE.MeshBasicMaterial({ map: this.createPlaqueTexture() })
    );
    plaque.position.set(0, -0.16, 2.86);
    this.scene.add(plaque);

    // Kitchen Ceramic Tile Floor (back zone)
    const kitchenFloor = new THREE.Mesh(
      new THREE.BoxGeometry(7.1, 0.03, 3.65),
      new THREE.MeshStandardMaterial({
        map: this.createTileTexture(),
        roughness: 0.65,
        metalness: 0.05,
      })
    );
    kitchenFloor.position.set(0, 0.015, -0.8);
    kitchenFloor.receiveShadow = true;
    this.scene.add(kitchenFloor);

    // Front Electronics Bench Mat (control panel zone)
    const benchMat = new THREE.Mesh(
      new THREE.BoxGeometry(7.1, 0.05, 1.65),
      new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        roughness: 0.72,
        metalness: 0.15,
      })
    );
    benchMat.position.set(0, 0.025, 1.82);
    benchMat.receiveShadow = true;
    this.scene.add(benchMat);

    // Subtle divider rail between kitchen and control console
    const divider = new THREE.Mesh(
      new THREE.BoxGeometry(7.12, 0.09, 0.08),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4, metalness: 0.5 })
    );
    divider.position.set(0, 0.055, 1.0);
    this.scene.add(divider);

    // Cutaway Kitchen Walls (with ventilation opening on back wall)
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.82,
      metalness: 0.02,
      transparent: true,
      opacity: 1,
    });

    const addWallSeg = (w: number, h: number, d: number, x: number, y: number, z: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
      m.position.set(x, y, z);
      m.castShadow = true;
      m.receiveShadow = true;
      this.scene.add(m);
      this.wallMeshes.push(m);
    };

    // Back wall z = -2.55, total x: -3.55..3.55, ventilation opening x: 0.05..2.25, y: 1.25..2.65
    addWallSeg(3.6, 3.15, 0.18, -1.75, 1.575, -2.55); // Left of ventilation opening
    addWallSeg(1.3, 3.15, 0.18, 2.9, 1.575, -2.55);   // Right of ventilation opening
    addWallSeg(2.2, 1.25, 0.18, 1.15, 0.625, -2.55);  // Below ventilation opening
    addWallSeg(2.2, 0.5, 0.18, 1.15, 2.9, -2.55);     // Above ventilation opening

    // Left wall x = -3.55, z: -2.64..1.02
    addWallSeg(0.18, 3.15, 3.66, -3.55, 1.575, -0.81);

    // Subtle backsplash accent strip on back wall behind counter
    const backsplash = new THREE.Mesh(
      new THREE.BoxGeometry(3.35, 0.78, 0.04),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.35, metalness: 0.1 })
    );
    backsplash.position.set(-1.75, 1.58, -2.44);
    this.scene.add(backsplash);

    // Safety Poster on Left Wall
    const poster = new THREE.Mesh(
      new THREE.PlaneGeometry(1.55, 0.96),
      new THREE.MeshStandardMaterial({ map: this.createSafetyPosterTexture(), roughness: 0.5 })
    );
    poster.rotation.y = Math.PI / 2;
    poster.position.set(-3.44, 2.15, -0.55);
    this.scene.add(poster);
  }

  private buildKitchenStove(): void {
    const group = new THREE.Group();
    group.position.set(-1.62, 0, -1.72);

    // Counter Cabinet
    const cabinet = new THREE.Mesh(
      new THREE.BoxGeometry(2.55, 1.08, 1.18),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6, metalness: 0.12 })
    );
    cabinet.position.set(0, 0.54, 0);
    cabinet.castShadow = true;
    cabinet.receiveShadow = true;
    group.add(cabinet);

    // Cabinet Doors + Handles
    const doorMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.5 });
    const handleMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.8, roughness: 0.25 });
    [-0.62, 0.62].forEach((dx) => {
      const door = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.92, 0.04), doorMat);
      door.position.set(dx, 0.54, 0.6);
      group.add(door);
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.24, 0.05), handleMat);
      handle.position.set(dx > 0 ? dx - 0.44 : dx + 0.44, 0.62, 0.64);
      group.add(handle);
    });

    // Quartz Countertop Slab
    const countertop = new THREE.Mesh(
      new THREE.BoxGeometry(2.68, 0.09, 1.28),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.28, metalness: 0.08 })
    );
    countertop.position.set(0, 1.125, 0.02);
    countertop.castShadow = true;
    countertop.receiveShadow = true;
    group.add(countertop);

    // Dual-Burner Stainless Gas Stove Body
    const stoveBody = new THREE.Mesh(
      new THREE.BoxGeometry(1.75, 0.13, 0.88),
      new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.26, metalness: 0.72 })
    );
    stoveBody.position.set(0.05, 1.235, 0.02);
    stoveBody.castShadow = true;
    group.add(stoveBody);

    // Black Glass Stove Top Plate
    const stoveTop = new THREE.Mesh(
      new THREE.BoxGeometry(1.66, 0.02, 0.8),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.12, metalness: 0.45 })
    );
    stoveTop.position.set(0.05, 1.31, 0.02);
    group.add(stoveTop);

    // Two Burners + Pan Grates + Control Knobs
    const burnerMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55, metalness: 0.6 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.35, metalness: 0.75 });
    [-0.4, 0.48].forEach((bx) => {
      const outerRing = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.022, 10, 24), burnerMat);
      outerRing.rotation.x = Math.PI / 2;
      outerRing.position.set(bx, 1.345, 0.02);
      group.add(outerRing);

      const core = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.04, 20), brassMat);
      core.position.set(bx, 1.335, 0.02);
      group.add(core);

      // Cross grate bars
      const bar1 = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.02, 0.025), burnerMat);
      bar1.position.set(bx, 1.355, 0.02);
      group.add(bar1);
      const bar2 = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.02, 0.46), burnerMat);
      bar2.position.set(bx, 1.355, 0.02);
      group.add(bar2);

      // Front stove control knob
      const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.05, 16), burnerMat);
      knob.rotation.x = Math.PI / 2;
      knob.position.set(bx, 1.24, 0.48);
      group.add(knob);
    });

    // Small Stainless Pot on Left Burner
    const pot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.22, 0.28, 24),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.22, metalness: 0.82 })
    );
    pot.position.set(-0.4, 1.5, 0.02);
    pot.castShadow = true;
    group.add(pot);

    const potLid = new THREE.Mesh(
      new THREE.CylinderGeometry(0.245, 0.245, 0.03, 24),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.2, metalness: 0.8 })
    );
    potLid.position.set(-0.4, 1.65, 0.02);
    group.add(potLid);

    const lidKnob = new THREE.Mesh(new THREE.SphereGeometry(0.045, 14, 14), burnerMat);
    lidKnob.position.set(-0.4, 1.7, 0.02);
    group.add(lidKnob);

    this.registerInteractiveGroup('stove', group, new THREE.Vector3(0.05, 1.9, 0.1));
  }

  private buildGasCylinder(): void {
    const group = new THREE.Group();
    group.position.set(-2.62, 0, 0.18);

    const cylMat = new THREE.MeshStandardMaterial({
      color: 0x0284c7, // Classic blue-cyan LPG cylinder
      roughness: 0.34,
      metalness: 0.45,
    });
    const darkMetal = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.45,
      metalness: 0.65,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xd97706,
      roughness: 0.3,
      metalness: 0.85,
    });

    // Foot Ring
    const footRing = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.38, 0.1, 28), darkMetal);
    footRing.position.y = 0.06;
    footRing.castShadow = true;
    group.add(footRing);

    // Main Cylinder Tank Body
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.41, 0.41, 0.84, 32), cylMat);
    body.position.y = 0.52;
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    // Shoulder Dome
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.41, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2),
      cylMat
    );
    dome.scale.set(1, 0.56, 1);
    dome.position.y = 0.94;
    dome.castShadow = true;
    group.add(dome);

    // Warning stripe band around tank
    const stripe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.416, 0.416, 0.11, 32),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.45 })
    );
    stripe.position.y = 0.72;
    group.add(stripe);

    // Top Protective Collar Shroud
    const collar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.26, 0.22, 24, 1, true),
      cylMat
    );
    collar.position.y = 1.22;
    group.add(collar);

    // Brass Valve Neck
    const valveStem = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, 0.18, 16), brassMat);
    valveStem.position.y = 1.24;
    group.add(valveStem);

    // Rotating Red Handwheel
    this.gasValveWheel = new THREE.Group();
    this.gasValveWheel.position.set(0, 1.35, 0);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35, metalness: 0.3 });
    const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.022, 10, 20), wheelMat);
    wheelRim.rotation.x = Math.PI / 2;
    this.gasValveWheel.add(wheelRim);
    const spoke1 = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.022, 0.028), wheelMat);
    const spoke2 = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.022, 0.22), wheelMat);
    this.gasValveWheel.add(spoke1, spoke2);
    group.add(this.gasValveWheel);

    // Pressure Regulator Side Attachment
    const regulator = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.07, 18), darkMetal);
    regulator.position.set(0.18, 1.24, -0.05);
    group.add(regulator);

    // Flexible Orange LPG Gas Hose from cylinder regulator to stove back
    const hoseCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.60, 1.24, -0.08),
      new THREE.Vector3(0.72, 1.20, -0.45),
      new THREE.Vector3(0.42, 1.20, -0.92),
      new THREE.Vector3(0.225, 1.235, -1.46),
    ]);
    const hoseMesh = new THREE.Mesh(
      new THREE.TubeGeometry(hoseCurve, 32, 0.032, 10, false),
      new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.55, metalness: 0.05 })
    );
    hoseMesh.castShadow = true;
    group.add(hoseMesh);

    const stoveFitting = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.14, 14), brassMat);
    stoveFitting.rotation.z = Math.PI / 2;
    stoveFitting.position.set(0.225, 1.235, -1.46);
    group.add(stoveFitting);

    this.registerInteractiveGroup('gas_cylinder', group, new THREE.Vector3(0, 1.65, 0));
  }

  private buildMq2Sensor(): void {
    const group = new THREE.Group();
    group.position.set(-0.72, 0, -0.42);

    // Fixed Mounting Pedestal (matches KienTrucVatLy_GasCheck_V2.md: đặt trên đế cố định dễ nhìn)
    const baseFoot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.28, 0.08, 24),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.4 })
    );
    baseFoot.position.y = 0.04;
    baseFoot.castShadow = true;
    group.add(baseFoot);

    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.055, 1.02, 16),
      new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.4, metalness: 0.65 })
    );
    pole.position.y = 0.56;
    pole.castShadow = true;
    group.add(pole);

    // Sensor Mount Head (angled slightly toward viewer)
    const headHolder = new THREE.Group();
    headHolder.position.set(0, 1.1, 0);
    headHolder.rotation.y = 0.35;
    group.add(headHolder);

    // Blue MQ-2 PCB Board
    const pcb = new THREE.Mesh(
      new THREE.BoxGeometry(0.52, 0.36, 0.05),
      new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.4, metalness: 0.15 })
    );
    pcb.castShadow = true;
    headHolder.add(pcb);

    // Sensor Base Bakelite Socket
    const socket = new THREE.Mesh(
      new THREE.CylinderGeometry(0.155, 0.16, 0.06, 24),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 })
    );
    socket.rotation.x = Math.PI / 2;
    socket.position.set(-0.04, 0.02, 0.05);
    headHolder.add(socket);

    // Metallic Mesh Sensor Cylinder
    const meshHead = new THREE.Mesh(
      new THREE.CylinderGeometry(0.135, 0.145, 0.24, 28),
      new THREE.MeshStandardMaterial({
        map: this.createMeshHeadTexture(),
        color: 0xe2e8f0,
        roughness: 0.28,
        metalness: 0.85,
      })
    );
    meshHead.rotation.x = Math.PI / 2;
    meshHead.position.set(-0.04, 0.02, 0.19);
    meshHead.castShadow = true;
    headHolder.add(meshHead);

    // Inner Glowing Heater Core (SnO2 sensing element)
    this.mq2HeaterMat = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0xea580c,
      emissiveIntensity: 0.9,
      roughness: 0.3,
    });
    const heaterCap = new THREE.Mesh(new THREE.CircleGeometry(0.085, 20), this.mq2HeaterMat);
    heaterCap.position.set(-0.04, 0.02, 0.312);
    headHolder.add(heaterCap);

    // Mini Blue Trimmer Potentiometer
    const trimPot = new THREE.Mesh(
      new THREE.BoxGeometry(0.09, 0.09, 0.07),
      new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.4 })
    );
    trimPot.position.set(0.16, -0.07, 0.055);
    headHolder.add(trimPot);

    // PWR LED (green) and DO LED (red when triggered)
    this.mq2PwrLedMat = new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      emissive: 0x22c55e,
      emissiveIntensity: 1.5,
    });
    const pwrLed = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.025, 0.02), this.mq2PwrLedMat);
    pwrLed.position.set(0.16, 0.1, 0.035);
    headHolder.add(pwrLed);

    this.mq2DoLedMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xef4444,
      emissiveIntensity: 0,
    });
    const doLed = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.025, 0.02), this.mq2DoLedMat);
    doLed.position.set(0.16, 0.04, 0.035);
    headHolder.add(doLed);

    // 4 Pin Header Stubs at bottom of PCB
    const pinMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.9, roughness: 0.2 });
    [-0.12, -0.04, 0.04, 0.12].forEach((px) => {
      const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.1, 8), pinMat);
      pin.position.set(px, -0.22, 0);
      headHolder.add(pin);
    });

    // Pulsing Detection Halo Ring around MQ2 head
    this.mq2RadarRing = new THREE.Mesh(
      new THREE.RingGeometry(0.24, 0.28, 32),
      new THREE.MeshBasicMaterial({
        color: 0x10b981,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.35,
      })
    );
    this.mq2RadarRing.position.set(-0.04, 0.02, 0.22);
    headHolder.add(this.mq2RadarRing);

    this.registerInteractiveGroup('mq2_sensor', group, new THREE.Vector3(0, 1.56, 0.1));
  }

  private buildValveAndVentilation(): void {
    // Inline valve is attached to the cylinder regulator and orange stove hose.
    const valve = new THREE.Group();
    valve.position.set(-2.26, 1.24, 0.10);
    const brass = new THREE.MeshStandardMaterial({ color: 0xd99b29, metalness: 0.65, roughness: 0.35 });
    const steel = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.75, roughness: 0.3 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.48, 20), brass);
    body.rotation.z = Math.PI / 2;
    valve.add(body);
    for (const x of [-0.20, 0.20]) {
      const coupling = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.09, 6), brass);
      coupling.rotation.z = Math.PI / 2;
      coupling.position.x = x;
      valve.add(coupling);
    }
    const spindle = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.28, 14), brass);
    spindle.position.y = 0.14;
    valve.add(spindle);
    // Mounting bracket carries the servo above the spindle; its shaft is coupled to the valve.
    for (const x of [-0.18, 0.18]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.36, 0.05), steel);
      post.position.set(x, 0.20, -0.10);
      valve.add(post);
    }
    const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.035, 0.28), steel);
    bracket.position.y = 0.37;
    valve.add(bracket);
    const servoCase = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.28, 0.23), new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.3, metalness: 0.15 }));
    servoCase.position.y = 0.51;
    valve.add(servoCase);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.14, 14), steel);
    shaft.position.y = 0.30;
    valve.add(shaft);
    this.servoHornPivot = new THREE.Group();
    this.servoHornPivot.position.y = 0.22;
    const lever = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.045, 0.07), new THREE.MeshStandardMaterial({ color: 0xdc2626 }));
    this.servoHornPivot.add(lever);
    valve.add(this.servoHornPivot);
    this.registerInteractiveGroup('valve_servo', valve, new THREE.Vector3(0, 0.85, 0));

    // Wall mounted ventilation fan, with an open frame and a distinct rotor.
    const fan = new THREE.Group();
    fan.position.set(1.15, 1.95, -2.40);
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.6, roughness: 0.3 });
    for (const x of [-0.48, 0.48]) {
      const side = new THREE.Mesh(new THREE.BoxGeometry(0.10, 1.06, 0.16), frameMat);
      side.position.x = x;
      fan.add(side);
    }
    for (const y of [-0.48, 0.48]) {
      const side = new THREE.Mesh(new THREE.BoxGeometry(0.90, 0.10, 0.16), frameMat);
      side.position.y = y;
      fan.add(side);
    }
    const guard = new THREE.Mesh(new THREE.TorusGeometry(0.40, 0.025, 10, 36), frameMat);
    guard.position.z = 0.08;
    fan.add(guard);
    this.fanRotor.position.set(0, 0, 0.02);
    for (let i = 0; i < 4; i++) {
      const arm = new THREE.Group();
      arm.rotation.z = i * Math.PI / 2;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.15, 0.055), new THREE.MeshStandardMaterial({ color: 0x38bdf8, metalness: 0.35, roughness: 0.3 }));
      blade.position.x = 0.21;
      blade.rotation.z = 0.2;
      arm.add(blade);
      this.fanRotor.add(arm);
    }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.12, 20), frameMat);
    hub.rotation.x = Math.PI / 2;
    this.fanRotor.add(hub);
    fan.add(this.fanRotor);
    this.registerInteractiveGroup('ventilation_fan', fan, new THREE.Vector3(0, 0.72, 0));

    // MQ135 board: visible metal sensing can, grille, trim potentiometer and pins.
    const sensor = new THREE.Group();
    sensor.position.set(-0.60, 0.05, 0.65);
    const pcb = new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.06, 0.44), new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.6 }));
    pcb.position.y = 0.09;
    sensor.add(pcb);
    const can = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.23, 28), steel);
    can.position.set(-0.10, 0.235, 0);
    sensor.add(can);
    const grille = new THREE.Mesh(new THREE.CylinderGeometry(0.133, 0.133, 0.012, 24), new THREE.MeshStandardMaterial({ color: 0x475569, wireframe: true }));
    grille.position.set(-0.10, 0.357, 0);
    sensor.add(grille);
    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.10, 0.14), new THREE.MeshStandardMaterial({ color: 0x2563eb }));
    trim.position.set(0.18, 0.16, -0.07);
    sensor.add(trim);
    const screw = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.027, 0.015, 12), brass);
    screw.position.set(0.18, 0.217, -0.07);
    sensor.add(screw);
    for (let i = 0; i < 4; i++) {
      const pin = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.035, 0.16), brass);
      pin.position.set(-0.12 + i * 0.08, 0.10, 0.29);
      sensor.add(pin);
    }
    const labelCanvas = document.createElement('canvas');
    labelCanvas.width = 512; labelCanvas.height = 96;
    const ctx = labelCanvas.getContext('2d')!;
    ctx.fillStyle = '#0f172a'; ctx.fillRect(0, 0, 512, 96);
    ctx.fillStyle = '#38bdf8'; ctx.font = 'bold 30px sans-serif';
    ctx.fillText('MQ135 · GPIO35 · ADC', 16, 58);
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(labelCanvas) }));
    label.position.set(0, 0.62, 0); label.scale.set(1.06, 0.20, 1);
    sensor.add(label);
    this.registerInteractiveGroup('mq135_sensor', sensor, new THREE.Vector3(0, 0.90, 0));
  }

  private buildControlConsole(): void {
    // 1. Screw Terminal Block (Power Distribution)
    const termGroup = new THREE.Group();
    termGroup.position.set(-2.48, 0.05, 1.78);

    const termBlock = new THREE.Mesh(
      new THREE.BoxGeometry(0.76, 0.26, 0.44),
      new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.45 })
    );
    termBlock.position.y = 0.13;
    termBlock.castShadow = true;
    termGroup.add(termBlock);

    const screwMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.85, roughness: 0.25 });
    [-0.25, -0.08, 0.08, 0.25].forEach((sx) => {
      const screw = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.05, 14), screwMat);
      screw.position.set(sx, 0.27, 0);
      termGroup.add(screw);
    });

    this.registerInteractiveGroup('terminal_block', termGroup, new THREE.Vector3(0, 0.6, 0));

    // 2. ESP32 DevKit + Mini OLED Status Screen + Tactile Buttons
    const espGroup = new THREE.Group();
    espGroup.position.set(-0.55, 0.05, 1.82);

    // ESP32 Matte Black PCB
    const espPcb = new THREE.Mesh(
      new THREE.BoxGeometry(1.52, 0.07, 0.86),
      new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.5, metalness: 0.2 })
    );
    espPcb.position.y = 0.06;
    espPcb.castShadow = true;
    espGroup.add(espPcb);

    // Metallic ESP-WROOM-32 RF Shield Can
    const rfShield = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.09, 0.56),
      new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.24, metalness: 0.85 })
    );
    rfShield.position.set(-0.28, 0.135, 0);
    rfShield.castShadow = true;
    espGroup.add(rfShield);

    // PCB Wi-Fi Antenna Area (Gold traces)
    const antTrace = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.012, 0.48),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.3, metalness: 0.85 })
    );
    antTrace.position.set(-0.64, 0.1, 0);
    espGroup.add(antTrace);

    // Micro-USB Connector
    const usbPort = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.08, 0.24),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.9, roughness: 0.2 })
    );
    usbPort.position.set(0.71, 0.12, 0);
    espGroup.add(usbPort);

    // Dual Gold Header Pin Rails
    const pinRailMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.85, roughness: 0.25 });
    [-0.36, 0.36].forEach((pz) => {
      for (let i = 0; i < 12; i++) {
        const pin = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.1, 0.03), pinRailMat);
        pin.position.set(-0.52 + i * 0.1, 0.13, pz);
        espGroup.add(pin);
      }
    });

    // ESP32 Onboard PWR LED (Red) + Wi-Fi/MQTT TX LED (Blue)
    this.esp32PwrLedMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xef4444,
      emissiveIntensity: 1.5,
    });
    const espPwr = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, 0.03), this.esp32PwrLedMat);
    espPwr.position.set(0.42, 0.11, -0.14);
    espGroup.add(espPwr);

    this.esp32WifiLedMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.8,
    });
    const espWifi = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, 0.03), this.esp32WifiLedMat);
    espWifi.position.set(0.42, 0.11, 0.14);
    espGroup.add(espWifi);

    // Physical TEST & RESET Mini Tactile Buttons next to USB
    const testBtn = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.065, 0.08, 16),
      new THREE.MeshStandardMaterial({ color: 0x06b6d4, roughness: 0.35 })
    );
    testBtn.position.set(0.24, 0.13, 0.2);
    espGroup.add(testBtn);

    const resetBtn = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.065, 0.08, 16),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.35 })
    );
    resetBtn.position.set(0.24, 0.13, -0.2);
    espGroup.add(resetBtn);

    // Mini Angled OLED Status Display right behind ESP32
    this.oledCanvas = document.createElement('canvas');
    this.oledCanvas.width = 512;
    this.oledCanvas.height = 256;
    this.oledCtx = this.oledCanvas.getContext('2d')!;
    this.oledTexture = new THREE.CanvasTexture(this.oledCanvas);
    this.oledTexture.colorSpace = THREE.SRGBColorSpace;

    const oledHousing = new THREE.Group();
    oledHousing.position.set(0, 0.44, -0.52);
    oledHousing.rotation.x = -0.35;
    espGroup.add(oledHousing);

    const oledFrame = new THREE.Mesh(
      new THREE.BoxGeometry(1.16, 0.62, 0.07),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3, metalness: 0.4 })
    );
    oledFrame.castShadow = true;
    oledHousing.add(oledFrame);

    const oledScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(1.06, 0.52),
      new THREE.MeshBasicMaterial({ map: this.oledTexture })
    );
    oledScreen.position.z = 0.038;
    oledHousing.add(oledScreen);

    this.registerInteractiveGroup('esp32_board', espGroup, new THREE.Vector3(0, 0.92, -0.15));

    // 3. LED Triad Pod (Green GPIO25, Yellow GPIO26, Red GPIO27 + 220Ω Resistors)
    const ledGroup = new THREE.Group();
    ledGroup.position.set(1.25, 0.05, 1.76);

    const ledPodBase = new THREE.Mesh(
      new THREE.BoxGeometry(1.24, 0.14, 0.72),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.3 })
    );
    ledPodBase.position.y = 0.07;
    ledPodBase.castShadow = true;
    ledGroup.add(ledPodBase);

    const makeLedAssembly = (xPos: number, baseColor: number) => {
      const mat = new THREE.MeshStandardMaterial({
        color: baseColor,
        emissive: baseColor,
        emissiveIntensity: 0.06,
        roughness: 0.18,
        metalness: 0.05,
        transparent: true,
        opacity: 0.92,
      });

      // LED Base collar
      const collar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.115, 0.12, 0.06, 20),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5 })
      );
      collar.position.set(xPos, 0.17, -0.06);
      ledGroup.add(collar);

      // LED Cylinder + Dome
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.14, 20), mat);
      cyl.position.set(xPos, 0.26, -0.06);
      ledGroup.add(cyl);

      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.095, 20, 14), mat);
      dome.position.set(xPos, 0.33, -0.06);
      ledGroup.add(dome);

      // Glow Halo Sphere
      const halo = new THREE.Mesh(
        new THREE.SphereGeometry(0.2, 16, 16),
        new THREE.MeshBasicMaterial({
          color: baseColor,
          transparent: true,
          opacity: 0,
          depthWrite: false,
        })
      );
      halo.position.set(xPos, 0.31, -0.06);
      ledGroup.add(halo);

      // Axial 220Ω Resistor right in front of each LED
      const resBody = new THREE.Mesh(
        new THREE.CylinderGeometry(0.032, 0.032, 0.18, 12),
        new THREE.MeshStandardMaterial({ color: 0xe5c39c, roughness: 0.55 })
      );
      resBody.rotation.z = Math.PI / 2;
      resBody.position.set(xPos, 0.17, 0.19);
      ledGroup.add(resBody);

      // Red-Red-Brown resistor color bands
      [-0.045, 0, 0.045].forEach((bx, idx) => {
        const band = new THREE.Mesh(
          new THREE.CylinderGeometry(0.034, 0.034, 0.018, 12),
          new THREE.MeshStandardMaterial({ color: idx < 2 ? 0xdc2626 : 0x78350f })
        );
        band.rotation.z = Math.PI / 2;
        band.position.set(xPos + bx, 0.17, 0.19);
        ledGroup.add(band);
      });

      return { mat, halo };
    };

    const gLed = makeLedAssembly(-0.36, 0x10b981);
    this.ledGreenMat = gLed.mat;
    this.ledGreenHalo = gLed.halo;

    const yLed = makeLedAssembly(0, 0xf59e0b);
    this.ledYellowMat = yLed.mat;
    this.ledYellowHalo = yLed.halo;

    const rLed = makeLedAssembly(0.36, 0xef4444);
    this.ledRedMat = rLed.mat;
    this.ledRedHalo = rLed.halo;

    this.registerInteractiveGroup('led_triad', ledGroup, new THREE.Vector3(0, 0.72, 0));

    // 4. Active Buzzer (GPIO23)
    const buzzerGroup = new THREE.Group();
    buzzerGroup.position.set(2.58, 0.05, 1.78);

    const buzPcb = new THREE.Mesh(
      new THREE.BoxGeometry(0.76, 0.08, 0.68),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45 })
    );
    buzPcb.position.y = 0.04;
    buzPcb.castShadow = true;
    buzzerGroup.add(buzPcb);

    this.buzzerBodyGroup = new THREE.Group();
    this.buzzerBodyGroup.position.set(0, 0.24, 0);
    this.buzzerBasePos.copy(this.buzzerBodyGroup.position);
    buzzerGroup.add(this.buzzerBodyGroup);

    const buzCyl = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.25, 0.34, 28),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.32, metalness: 0.25 })
    );
    buzCyl.castShadow = true;
    this.buzzerBodyGroup.add(buzCyl);

    // Top Acoustic Aperture
    const buzHole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.075, 0.075, 0.02, 20),
      new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.85, roughness: 0.2 })
    );
    buzHole.position.y = 0.17;
    this.buzzerBodyGroup.add(buzHole);

    // Expanding 3D Acoustic Shockwave Rings
    for (let i = 0; i < 3; i++) {
      const wave = new THREE.Mesh(
        new THREE.TorusGeometry(0.24, 0.018, 10, 32),
        new THREE.MeshBasicMaterial({
          color: 0xef4444,
          transparent: true,
          opacity: 0,
          depthWrite: false,
        })
      );
      wave.rotation.x = Math.PI / 2;
      wave.position.set(0, 0.44, 0);
      buzzerGroup.add(wave);
      this.buzzerWaves.push(wave);
    }

    this.registerInteractiveGroup('buzzer', buzzerGroup, new THREE.Vector3(0, 0.72, 0));
  }

  private buildWiringAndPulses(): void {
    const addWire = (
      points: Array<[number, number, number]>,
      colorHex: number,
      kind: SignalPulse['kind'],
      radius = 0.017
    ) => {
      const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
      const mat = new THREE.MeshStandardMaterial({
        color: colorHex,
        emissive: colorHex,
        emissiveIntensity: 0.08,
        roughness: 0.45,
        metalness: 0.1,
      });
      const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 36, radius, 8, false), mat);
      mesh.castShadow = true;
      this.scene.add(mesh);
      this.wireMeshes.push(mesh);

      // Signal pulse orb traveling on wire
      const orb = new THREE.Mesh(
        new THREE.SphereGeometry(0.042, 12, 12),
        new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.9 })
      );
      orb.visible = false;
      this.scene.add(orb);
      this.signalPulses.push({
        mesh: orb,
        curve,
        t: Math.random(),
        speed: kind === 'sensor' ? 0.45 : 0.65,
        kind,
      });
    };

    // Power Bus: Terminal Block -> ESP32 (+5V Red, GND Black)
    addWire(
      [
        [-2.12, 0.16, 1.72],
        [-1.68, 0.09, 1.65],
        [-1.25, 0.12, 1.68],
      ],
      0xef4444,
      'power'
    );
    addWire(
      [
        [-2.12, 0.16, 1.84],
        [-1.68, 0.09, 1.9],
        [-1.25, 0.12, 1.86],
      ],
      0x334155,
      'power'
    );

    // Power Bus: Terminal Block -> MQ2 Sensor (+5V)
    addWire(
      [
        [-2.48, 0.16, 1.56],
        [-2.1, 0.08, 0.72],
        [-1.25, 0.08, -0.15],
        [-0.78, 0.2, -0.38],
      ],
      0xef4444,
      'power',
      0.014
    );

    // Signal Wire: MQ2 AO -> ESP32 GPIO34 (Yellow)
    addWire(
      [
        [-0.68, 0.88, -0.4],
        [-0.62, 0.1, 0.15],
        [-0.65, 0.09, 0.96],
        [-0.62, 0.14, 1.46],
      ],
      0xfacc15,
      'sensor'
    );

    // PWM Wire: ESP32 GPIO18 -> SG90 Servo (Orange)
    addWire(
      [
        [-0.25, 0.14, 1.46],
        [-0.1, 0.09, 0.7],
        [-1.50, 0.09, 0.65],
        [-2.10, 0.72, 0.25],
        [-2.26, 1.75, 0.10],
      ],
      0xf97316,
      'servo'
    );

    // MQ135 ADC proxy -> ESP32 GPIO35; fan GPIO19 output -> wall fan.
    addWire([[-0.60, 0.15, 0.94], [-0.83, 0.09, 1.18], [-0.72, 0.14, 1.46]], 0x2dd4bf, 'air_sensor', 0.014);
    addWire([[0.02, 0.14, 1.46], [0.40, 0.09, 0.50], [1.72, 0.10, -2.25], [1.68, 1.95, -2.40]], 0x38bdf8, 'fan', 0.014);
    addWire([[-2.48, 0.16, 1.56], [-2.95, 0.12, 0.80], [-2.80, 1.45, 0.12], [-2.43, 1.75, 0.10]], 0xef4444, 'power', 0.014);

    // Signal Wires: ESP32 GPIO25/26/27 -> LED Triad (Green, Amber, Red)
    addWire(
      [
        [0.18, 0.14, 1.62],
        [0.52, 0.09, 1.52],
        [0.88, 0.15, 1.68],
      ],
      0x10b981,
      'led',
      0.014
    );
    addWire(
      [
        [0.18, 0.14, 1.72],
        [0.65, 0.09, 1.72],
        [1.22, 0.15, 1.68],
      ],
      0xf59e0b,
      'led',
      0.014
    );
    addWire(
      [
        [0.18, 0.14, 1.82],
        [0.72, 0.09, 1.94],
        [1.6, 0.15, 1.68],
      ],
      0xef4444,
      'led',
      0.014
    );

    // Signal Wire: ESP32 GPIO23 -> Buzzer (Purple)
    addWire(
      [
        [0.18, 0.14, 2.02],
        [1.25, 0.09, 2.24],
        [2.26, 0.12, 1.9],
      ],
      0xa855f7,
      'buzzer'
    );
  }

  private applyWiringHighlight(highlight: boolean): void {
    for (const wall of this.wallMeshes) {
      const mat = wall.material as THREE.MeshStandardMaterial;
      mat.opacity = highlight ? 0.28 : 1.0;
    }
    for (const wire of this.wireMeshes) {
      const mat = wire.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = highlight ? 0.9 : 0.1;
    }
  }

  private buildGasParticles(): void {
    this.gasParticleGroup = new THREE.Group();
    this.scene.add(this.gasParticleGroup);

    const spriteTex = this.createGasSpriteTexture();
    const count = 90;
    for (let i = 0; i < count; i++) {
      const mat = new THREE.SpriteMaterial({
        map: spriteTex,
        color: 0xf59e0b,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      const origin: 'cylinder' | 'hose' = i % 3 === 0 ? 'hose' : 'cylinder';
      const p: GasParticle = {
        mesh: sprite,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        life: Math.random() * 3.5,
        maxLife: 2.2 + Math.random() * 2.2,
        baseScale: 0.32 + Math.random() * 0.45,
        origin,
      };
      this.resetGasParticle(p);
      this.gasParticleGroup.add(sprite);
      this.gasParticles.push(p);
    }
  }

  private resetGasParticle(p: GasParticle): void {
    if (p.origin === 'cylinder') {
      p.pos.set(
        -2.55 + (Math.random() - 0.5) * 0.25,
        1.22 + (Math.random() - 0.5) * 0.14,
        0.15 + (Math.random() - 0.5) * 0.25
      );
    } else {
      p.pos.set(
        -2.05 + (Math.random() - 0.5) * 0.3,
        1.02 + (Math.random() - 0.5) * 0.16,
        -0.75 + (Math.random() - 0.5) * 0.35
      );
    }
    p.vel.set(
      0.32 + Math.random() * 0.38,
      0.06 + (Math.random() - 0.45) * 0.22,
      -0.18 + (Math.random() - 0.5) * 0.26
    );
    p.life = 0;
  }

  private buildAirflowStreaks(): void {
    this.airflowGroup = new THREE.Group();
    this.scene.add(this.airflowGroup);

    const streakGeo = new THREE.CylinderGeometry(0.015, 0.006, 0.65, 8);
    streakGeo.rotateX(Math.PI / 2);

    for (let i = 0; i < 16; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(streakGeo, mat);
      this.airflowGroup.add(mesh);
      this.airflowStreaks.push({
        mesh,
        progress: Math.random(),
        speed: 0.55 + Math.random() * 0.45,
        offsetX: (Math.random() - 0.5) * 1.45,
        offsetY: (Math.random() - 0.5) * 0.85,
      });
    }
  }

  private buildSelectionRing(): void {
    this.selectionRing = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 0.54, 40),
      new THREE.MeshBasicMaterial({
        color: 0x06b6d4,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
      })
    );
    this.selectionRing.rotation.x = -Math.PI / 2;
    this.selectionRing.visible = false;
    this.scene.add(this.selectionRing);
  }

  private updateOledCanvas(force: boolean): void {
    const t = this.state.telemetry;
    const eff = this.state.effectiveState;
    const online = Boolean(t && this.state.esp32Online && eff !== 'OFFLINE' && eff !== 'STALE');
    const adc = t?.gas_raw ?? 0;
    const valveState = t?.valve ?? t?.window;
    const angle = t?.servo_angle ?? (valveState === 'OPEN' ? 90 : valveState === 'CLOSED' ? 0 : null);
    const key = `${eff}|${adc}|${angle}|${this.state.esp32Online}|${this.state.mqttConnected}|${this.state.testAlarmActive}|${t?.air_raw}|${t?.fan}`;
    if (!force && key === this.lastOledKey) return;
    this.lastOledKey = key;

    const ctx = this.oledCtx;
    ctx.fillStyle = '#020617';
    ctx.fillRect(0, 0, 512, 256);

    const accent =
      eff === 'DANGER' || eff === 'FAULT'
        ? '#ef4444'
        : eff === 'WARNING' || eff === 'RECOVERY'
          ? '#f59e0b'
          : eff === 'OFFLINE' || eff === 'STALE'
            ? '#94a3b8'
            : '#10b981';

    ctx.strokeStyle = accent;
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, 496, 240);

    // Header bar
    ctx.fillStyle = accent;
    ctx.fillRect(10, 10, 492, 52);
    ctx.fillStyle = '#020617';
    ctx.font = 'bold 28px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`GASCHECK V2 · ${this.state.testAlarmActive ? 'TEST' : eff}`, 24, 45);

    if (!online) {
      ctx.fillStyle = '#94a3b8';
      ctx.font = 'bold 42px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(eff === 'STALE' ? 'TELEMETRY STALE' : 'ESP32 OFFLINE', 256, 152);
      ctx.font = '22px "JetBrains Mono", monospace';
      ctx.fillText('NO TELEMETRY SIGNAL', 256, 200);
    } else {
      ctx.fillStyle = '#e2e8f0';
      ctx.font = 'bold 54px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`${adc} ADC`, 26, 134);

      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 20px "JetBrains Mono", monospace';
      ctx.fillText(`VALVE: ${valveState ?? 'UNKNOWN'} (${angle ?? '--'}°)`, 26, 181);
      ctx.font = 'bold 17px "JetBrains Mono", monospace';
      ctx.fillText(`MQ135: ${t?.air_raw ?? '--'} ADC ${t?.air_quality ?? 'UNKNOWN'}`, 26, 211);

      ctx.fillStyle = t?.buzzer ? '#f87171' : '#94a3b8';
      ctx.fillText(
        `FAN: ${typeof t?.fan === 'boolean' ? t.fan ? 'ON' : 'OFF' : '?'}  BUZ: ${eff === 'DANGER' ? '2BEEP' : eff === 'RECOVERY' ? 'REMIND' : t?.buzzer ? 'ON' : 'OFF'} MQTT: ${this.state.mqttConnected ? 'OK' : 'ERR'}`,
        26,
        237
      );
    }

    this.oledTexture.needsUpdate = true;
  }

  private updateDynamicVisuals(dt: number, elapsed: number): void {
    const t = this.state.telemetry;
    const eff = this.state.effectiveState;
    const online = Boolean(t && this.state.esp32Online && eff !== 'OFFLINE' && eff !== 'STALE');
    const adc = online && t ? t.gas_raw : 0;
    const thresholds = this.state.thresholds;

    // 1. Servo shaft and inline valve use the reported angle; no telemetry is synthesized.
    const targetAngleDeg = !online
      ? this.currentValveAngleDeg
      : t?.servo_angle !== null && t?.servo_angle !== undefined
        ? t.servo_angle
        : (t?.valve ?? t?.window) === 'OPEN'
          ? 90
          : (t?.valve ?? t?.window) === 'CLOSED'
            ? 0
            : this.currentValveAngleDeg;

    this.currentValveAngleDeg += (targetAngleDeg - this.currentValveAngleDeg) * Math.min(1, dt * 4.5);
    const angleRatio = THREE.MathUtils.clamp(this.currentValveAngleDeg / 90, 0, 1);

    if (online && t?.fan === true) this.fanRotor.rotation.z += dt * 12;
    // At reported 90° OPEN, the lever aligns with the hose; 0° CLOSED is transverse.
    this.servoHornPivot.rotation.y = (1 - angleRatio) * (Math.PI / 2);

    // 3. MQ2 Sensor Heater Glow & Detection Radar Ring
    this.mq2PwrLedMat.emissiveIntensity = online ? 1.8 : 0.05;
    this.mq2HeaterMat.emissiveIntensity = online
      ? eff === 'FAULT'
        ? (Math.sin(elapsed * 14) > 0 ? 1.8 : 0.05)
        : 0.75 + Math.sin(elapsed * 3) * 0.15 + (adc / 4095) * 0.9
      : 0.04;
    this.mq2DoLedMat.emissiveIntensity = online && adc >= thresholds.warning ? 2.2 : 0.04;

    const radarMat = this.mq2RadarRing.material as THREE.MeshBasicMaterial;
    if (!online) {
      radarMat.opacity = 0;
    } else {
      const pulse = (elapsed * (eff === 'DANGER' ? 2.4 : 1.1)) % 1;
      const s = 0.75 + pulse * 1.15;
      this.mq2RadarRing.scale.set(s, s, 1);
      radarMat.opacity = (1 - pulse) * (eff === 'DANGER' ? 0.75 : eff === 'WARNING' ? 0.55 : 0.22);
      radarMat.color.setHex(
        eff === 'DANGER' || eff === 'FAULT'
          ? 0xef4444
          : eff === 'WARNING' || eff === 'RECOVERY'
            ? 0xf59e0b
            : 0x10b981
      );
    }

    // 4. ESP32 Onboard LEDs
    this.esp32PwrLedMat.emissiveIntensity = online ? 1.7 : 0.03;
    this.esp32WifiLedMat.emissiveIntensity =
      online && this.state.mqttConnected ? (Math.sin(elapsed * 6.5) > 0.25 ? 2.2 : 0.35) : 0.03;

    // 5. LED Triad (Green GPIO25 / Yellow GPIO26 / Red GPIO27)
    let gOn = false;
    let yOn = false;
    let rOn = false;

    if (online) {
      if (this.state.testAlarmActive) {
        const phase = Math.floor(elapsed * 6) % 3;
        gOn = phase === 0;
        yOn = phase === 1;
        rOn = phase === 2;
      } else {
        const led: LedColor = t?.led ?? 'OFF';
        const slowBlink = Math.sin(elapsed * 5.2) > 0;
        const fastBlink = Math.sin(elapsed * 12) > 0;
        gOn = led === 'GREEN';
        yOn =
          led === 'YELLOW_BLINK' || (eff === 'RECOVERY' && led === 'YELLOW')
            ? slowBlink
            : led === 'YELLOW';
        rOn =
          led === 'RED_BLINK' || (eff === 'FAULT' && led === 'RED')
            ? fastBlink
            : led === 'RED';
      }
    }

    this.ledGreenMat.emissiveIntensity = gOn ? 2.6 : 0.05;
    this.ledYellowMat.emissiveIntensity = yOn ? 2.8 : 0.05;
    this.ledRedMat.emissiveIntensity = rOn ? 3.2 : 0.05;

    (this.ledGreenHalo.material as THREE.MeshBasicMaterial).opacity = gOn ? 0.28 : 0;
    (this.ledYellowHalo.material as THREE.MeshBasicMaterial).opacity = yOn ? 0.32 : 0;
    (this.ledRedHalo.material as THREE.MeshBasicMaterial).opacity = rOn ? 0.38 : 0;

    if (rOn) {
      this.ledPointLight.color.setHex(0xef4444);
      this.ledPointLight.intensity = 2.0;
    } else if (yOn) {
      this.ledPointLight.color.setHex(0xf59e0b);
      this.ledPointLight.intensity = 1.6;
    } else if (gOn) {
      this.ledPointLight.color.setHex(0x10b981);
      this.ledPointLight.intensity = 1.1;
    } else {
      this.ledPointLight.intensity = 0;
    }

    // Room emergency red pulse during DANGER
    if (online && eff === 'DANGER') {
      this.alarmAmbientLight.intensity = 1.1 + Math.sin(elapsed * 7.5) * 0.75;
    } else if (online && eff === 'FAULT') {
      this.alarmAmbientLight.intensity = Math.sin(elapsed * 11) > 0 ? 1.1 : 0.1;
    } else {
      this.alarmAmbientLight.intensity = 0;
    }

    // 6. Active Buzzer Vibration + Expanding Acoustic Shockwave Rings
    const buzzerOn = online && (Boolean(t?.buzzer) || this.state.testAlarmActive);
    const buzzerPulseGate =
      eff === 'DANGER' || this.state.testAlarmActive
        ? true
        : Math.sin(elapsed * 7.5) > 0; // Intermittent beep in WARNING / FAULT

    if (buzzerOn && buzzerPulseGate) {
      this.buzzerBodyGroup.position.x = this.buzzerBasePos.x + Math.sin(elapsed * 65) * 0.012;
      this.buzzerBodyGroup.position.z = this.buzzerBasePos.z + Math.cos(elapsed * 58) * 0.012;
    } else {
      this.buzzerBodyGroup.position.copy(this.buzzerBasePos);
    }

    this.buzzerWaves.forEach((wave, idx) => {
      const mat = wave.material as THREE.MeshBasicMaterial;
      if (!buzzerOn) {
        mat.opacity = 0;
        return;
      }
      const p = (elapsed * 1.65 + idx / 3) % 1;
      const scale = 0.9 + p * 3.1;
      wave.scale.set(scale, scale, 1);
      wave.position.y = 0.42 + p * 0.65;
      mat.color.setHex(eff === 'WARNING' ? 0xf59e0b : 0xef4444);
      mat.opacity = buzzerPulseGate ? (1 - p) * 0.65 : (1 - p) * 0.18;
    });

    // 7. Dynamic Gas Cloud Particle System
    const gasIntensity =
      !this.state.showParticles || !online || eff === 'FAULT'
        ? 0
        : THREE.MathUtils.clamp((adc - 1050) / 1850, 0, 1);

    const fanOnFactor = online && t?.fan ? 1 : 0;
    const gasColor = new THREE.Color(eff === 'DANGER' ? 0xef4444 : 0xf59e0b).lerp(
      new THREE.Color(0x84cc16),
      eff === 'DANGER' ? 0.25 : 0.4
    );

    for (const p of this.gasParticles) {
      const mat = p.mesh.material as THREE.SpriteMaterial;
      if (gasIntensity <= 0.02) {
        mat.opacity = 0;
        continue;
      }
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.resetGasParticle(p);
      }

      // Fan airflow is a visual effect only; it never changes sensor telemetry.
      if (fanOnFactor > 0.25) {
        p.pos.x += (p.vel.x + 0.68 * fanOnFactor) * dt;
        p.pos.y += (p.vel.y + 0.36 * fanOnFactor) * dt;
        p.pos.z += (p.vel.z - 0.95 * fanOnFactor) * dt;
      } else {
        p.pos.x += p.vel.x * dt;
        p.pos.y += (p.vel.y - 0.04) * dt; // LPG tends to settle slightly lower
        p.pos.z += p.vel.z * dt;
      }

      // Keep inside floor
      if (p.pos.y < 0.25) p.pos.y = 0.25;

      const lifeRatio = p.life / p.maxLife;
      const fade = Math.sin(lifeRatio * Math.PI);
      const scale = p.baseScale * (0.65 + lifeRatio * 1.45) * (0.7 + gasIntensity * 0.6);
      p.mesh.position.copy(p.pos);
      p.mesh.scale.set(scale, scale, 1);
      mat.color.copy(gasColor);
      mat.opacity = fade * gasIntensity * 0.42;
    }

    // 8. Ventilation airflow exists only while telemetry reports fan ON.
    const showAirflow = this.state.showParticles && fanOnFactor > 0.2;
    for (const s of this.airflowStreaks) {
      const mat = s.mesh.material as THREE.MeshBasicMaterial;
      if (!showAirflow) {
        mat.opacity = 0;
        continue;
      }
      s.progress = (s.progress + dt * s.speed) % 1;
      const zPos = -1.15 - s.progress * 2.45;
      s.mesh.position.set(1.15 + s.offsetX, 1.9 + s.offsetY, zPos);
      mat.opacity = Math.sin(s.progress * Math.PI) * 0.55 * fanOnFactor;
    }

    // 9. Animated Signal Pulses along Wires
    for (const pulse of this.signalPulses) {
      let active = false;
      if (online) {
        if (pulse.kind === 'sensor') active = true;
        if (pulse.kind === 'power') active = this.state.highlightWiring;
        if (pulse.kind === 'servo') active = Math.abs(targetAngleDeg - this.currentValveAngleDeg) > 0.5 || this.state.highlightWiring;
        if (pulse.kind === 'air_sensor') active = t?.air_raw !== undefined;
        if (pulse.kind === 'fan') active = t?.fan === true || this.state.highlightWiring;
        if (pulse.kind === 'buzzer') active = buzzerOn || this.state.highlightWiring;
        if (pulse.kind === 'led') active = gOn || yOn || rOn || this.state.highlightWiring;
      }
      pulse.mesh.visible = active;
      if (active) {
        const speedBoost = pulse.kind === 'sensor' ? 1 + (adc / 4095) * 1.4 : 1;
        pulse.t = (pulse.t + dt * pulse.speed * speedBoost) % 1;
        pulse.curve.getPointAt(pulse.t, pulse.mesh.position);
      }
    }

    // 10. Highlight Selection Ring beneath selected or hovered component
    const focusId = this.state.selectedId ?? this.hoveredId;
    if (focusId && this.componentGroups.has(focusId)) {
      const grp = this.componentGroups.get(focusId)!;
      const box = new THREE.Box3().setFromObject(grp);
      const center = new THREE.Vector3();
      const size = new THREE.Vector3();
      box.getCenter(center);
      box.getSize(size);
      const r = Math.max(0.45, Math.min(1.15, Math.max(size.x, size.z) * 0.55));
      this.selectionRing.visible = true;
      this.selectionRing.position.set(center.x, 0.075, center.z);
      const pulseScale = r * (1 + Math.sin(elapsed * 4.5) * 0.05);
      this.selectionRing.scale.set(pulseScale, pulseScale, 1);
      (this.selectionRing.material as THREE.MeshBasicMaterial).color.setHex(
        this.state.selectedId ? 0x06b6d4 : 0x38bdf8
      );
    } else {
      this.selectionRing.visible = false;
    }
  }

  private emitProjectedLabels(): void {
    if (!this.onLabelsUpdateCallback) return;
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (width <= 0 || height <= 0) return;

    const labels: ProjectedLabel[] = [];
    const worldPos = new THREE.Vector3();

    this.labelAnchors.forEach((anchor, id) => {
      anchor.getWorldPosition(worldPos);
      worldPos.project(this.camera);
      const visible = worldPos.z > -1 && worldPos.z < 1;
      labels.push({
        id,
        x: (worldPos.x * 0.5 + 0.5) * width,
        y: (-worldPos.y * 0.5 + 0.5) * height,
        visible,
      });
    });

    this.onLabelsUpdateCallback(labels);
  }

  private animate(): void {
    if (this.disposed) return;
    this.animationFrameId = requestAnimationFrame(() => this.animate());

    const dt = Math.min(this.clock.getDelta(), 0.05);
    const elapsed = this.clock.elapsedTime;

    if (this.cameraLerpActive) {
      this.camera.position.lerp(this.targetCameraPos, Math.min(1, dt * 5.2));
      this.controls.target.lerp(this.targetControlsLookAt, Math.min(1, dt * 5.2));
      if (
        this.camera.position.distanceTo(this.targetCameraPos) < 0.03 &&
        this.controls.target.distanceTo(this.targetControlsLookAt) < 0.03
      ) {
        this.cameraLerpActive = false;
      }
    }

    this.controls.update();
    this.updateDynamicVisuals(dt, elapsed);
    this.renderer.render(this.scene, this.camera);
    this.emitProjectedLabels();
  }

  private raycastComponent(clientX: number, clientY: number): TwinComponentId | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.clickableObjects, false);
    if (hits.length > 0) {
      const cid = hits[0].object.userData.componentId as TwinComponentId | undefined;
      return cid ?? null;
    }
    return null;
  }

  private handlePointerMove(e: PointerEvent): void {
    const hit = this.raycastComponent(e.clientX, e.clientY);
    if (hit !== this.hoveredId) {
      this.hoveredId = hit;
      this.renderer.domElement.style.cursor = hit ? 'pointer' : 'grab';
      this.onHoverCallback?.(hit);
    }
  }

  private handlePointerDown(e: PointerEvent): void {
    this.pointerDownPos.set(e.clientX, e.clientY);
  }

  private handlePointerUp(e: PointerEvent): void {
    const dx = e.clientX - this.pointerDownPos.x;
    const dy = e.clientY - this.pointerDownPos.y;
    // Only trigger click if pointer did not drag-orbit
    if (Math.hypot(dx, dy) > 6) return;
    const hit = this.raycastComponent(e.clientX, e.clientY);
    this.onSelectCallback?.(hit);
  }

  private handlePointerLeave(): void {
    if (this.hoveredId !== null) {
      this.hoveredId = null;
      this.renderer.domElement.style.cursor = 'grab';
      this.onHoverCallback?.(null);
    }
  }

  private handleResize(): void {
    if (this.disposed) return;
    const width = Math.max(this.container.clientWidth, 240);
    const height = Math.max(this.container.clientHeight, 220);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    if (this.activeCameraPreset === 'overview') {
      const overview = CAMERA_PRESETS.find((preset) => preset.id === 'overview')!;
      this.camera.position.set(...overview.position).multiplyScalar(Math.max(1, 1.3 / this.camera.aspect));
      this.targetCameraPos.copy(this.camera.position);
      this.controls.target.set(...overview.target);
      this.targetControlsLookAt.copy(this.controls.target);
      this.cameraLerpActive = false;
    }
    this.renderer.setSize(width, height);
  }

  public dispose(): void {
    this.disposed = true;
    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId);
    }
    this.resizeObserver.disconnect();
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointermove', this.boundPointerMove);
    dom.removeEventListener('pointerdown', this.boundPointerDown);
    dom.removeEventListener('pointerup', this.boundPointerUp);
    dom.removeEventListener('pointerleave', this.boundPointerLeave);

    this.controls.dispose();
    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => m.dispose());
        } else {
          mesh.material?.dispose();
        }
      }
    });
    this.renderer.dispose();
    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}
