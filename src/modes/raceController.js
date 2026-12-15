import * as THREE from 'three';
import { CARS, TIRE_COMPOUNDS, computeEffectiveCarSpec, getCarById } from '../data/cars.js';
import { getCircuitById, getWeatherById } from '../data/circuits.js';
import { AI_RIVALS } from '../data/career.js';
import { TrackSpline, buildCircuitScene, shortestDeltaS } from '../engine/trackBuilder.js';
import { CarVisual } from '../engine/carBuilder.js';
import { createCarState, stepCarPhysics, resolveCarCollisions, performPitStopService, syncQuaternion } from '../engine/physics.js';
import { stepAIControls } from '../engine/ai.js';
import { GhostRecorder, generateBenchmarkGhost, sampleGhostAtTime, computeLiveDelta } from '../engine/ghost.js';
import { EnvironmentManager } from '../engine/environment.js';
import { PostProcessPipeline } from '../engine/postProcess.js';
import { ReplayManager } from '../engine/replay.js';
import { PhotoModeController } from '../engine/photoMode.js';
import { setTextureAnisotropy, getCarbonPBR, getConcreteWallPBR } from '../engine/textures.js';
import { CornerLabManager } from './cornerLab.js';

export const CAMERA_NAMES = ['Chase Far', 'Chase Close', 'Cockpit', 'Bonnet', 'Bumper'];

export class RaceController {
  constructor(canvas, storage, input, audio, callbacks = {}) {
    this.canvas = canvas;
    this.storage = storage;
    this.input = input;
    this.audio = audio;
    this.callbacks = callbacks;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance'
    });
    this.renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio || 1));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    setTextureAnisotropy(this.renderer.capabilities.getMaxAnisotropy());

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.25, 2400);
    this.cameraP2 = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.25, 2400);

    this.env = new EnvironmentManager(this.scene, this.renderer);
    this.postProcess = new PostProcessPipeline(this.renderer, window.innerWidth, window.innerHeight);
    this.replay = new ReplayManager();
    this.photoMode = new PhotoModeController();

    this.appState = 'showroom'; // 'showroom' | 'countdown' | 'racing' | 'paused' | 'pit_menu' | 'finished' | 'replay' | 'photo'
    this.prevStateBeforePhoto = 'paused';
    this.sessionConfig = null;
    this.circuit = null;
    this.weather = null;
    this.spline = null;
    this.circuitBuilt = null;

    this.carStates = [];
    this.carVisuals = new Map();
    this.ghostVisuals = [];
    this.activeGhosts = [];
    this.ghostRecorder = new GhostRecorder();
    this.cornerLab = null;

    this.camModes = [0, 0];
    this.camSmoothPos = [new THREE.Vector3(), new THREE.Vector3()];
    this.camSmoothLook = [new THREE.Vector3(), new THREE.Vector3()];

    this.simTime = 0;
    this.countdownTimer = 0;
    this.lastBeepSecond = -1;
    this.dynamicWeatherElapsed = 0;

    // Replay playback state
    this.replayTime = 0;
    this.replayPlaying = true;
    this.replaySpeed = 1.0;
    this.replayCamMode = 'auto-director';
    this.replayFocusCarId = null;
    this.replayHighlightsOnly = false;
    this.replayHighlightIdx = 0;
    this.replaySoundtrack = 'apex-horizon';
    this.replayOrbit = { yaw: 0.7, pitch: 0.22, dist: 7.4 };

    // Showroom turntable state
    this.showroomGroup = null;
    this.showroomCarVisual = null;
    this.showroomOrbit = { yaw: 0.68, pitch: 0.22, dist: 5.4, autoSpin: true };

    this._lastTs = performance.now();
    this._bindResize();
    this._bindGlobalHotkeys();
    this._loop = this._loop.bind(this);
    requestAnimationFrame(this._loop);
  }

  _bindResize() {
    this._onResize = () => {
      if (this.appState === 'photo' && this._exporting) return;
      const w = window.innerWidth;
      const h = window.innerHeight;
      this.renderer.setSize(w, h, false);
      this.postProcess.resize(w, h);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    };
    window.addEventListener('resize', this._onResize);
  }

  _bindGlobalHotkeys() {
    this.input.onKeyPress((code) => {
      if (this.appState === 'racing' || this.appState === 'countdown') {
        if (code === 'Escape') this.togglePause();
        else if (code === 'KeyF') this.enterPhotoMode();
        else if (code === 'KeyC') this.cycleCamera(0);
        else if (code === 'KeyN' && this.sessionConfig?.mode === 'split-screen') this.cycleCamera(1);
        else if (code === 'KeyE') this.cycleEngineMap(0);
        else if (code === 'KeyM' && this.sessionConfig?.mode === 'split-screen') this.cycleEngineMap(1);
        else if (code === 'Digit1') this.setEngineMap(0, 1);
        else if (code === 'Digit2') this.setEngineMap(0, 2);
        else if (code === 'Digit3') this.setEngineMap(0, 3);
        else if (code === 'KeyP') this.togglePitRequest(0);
        else if (code === 'KeyB' && this.sessionConfig?.mode === 'split-screen') this.togglePitRequest(1);
        else if (code === 'KeyI') this.toggleWipers(0);
        else if (code === 'KeyR') this.resetCarToTrack(0);
        else if (code === 'KeyV') {
          const cur = this.storage.getSettings().mirrorEnabled;
          this.storage.updateSettings({ mirrorEnabled: !cur });
        } else if (code === 'KeyH') {
          this.toggleGhosts();
        }
      } else if (this.appState === 'paused') {
        if (code === 'Escape') this.resumeRace();
        else if (code === 'KeyF') this.enterPhotoMode();
      } else if (this.appState === 'photo') {
        if (code === 'Escape' || code === 'KeyF') this.exitPhotoMode();
      } else if (this.appState === 'replay') {
        if (code === 'Space') this.replayPlaying = !this.replayPlaying;
        else if (code === 'KeyF') this.enterPhotoMode();
        else if (code === 'Escape') this.exitReplay();
      }
    });
  }

  setShowroomFocus(mode = 'hub') {
    this.showroomFocus = mode;
  }

  enterShowroom(carId = null, focusMode = 'hub') {
    this._clearRaceScene();
    this.appState = 'showroom';
    this.showroomFocus = focusMode;
    this.input.splitScreen = false;
    this.audio.stopSoundtrack();
    this.audio.updateDriving(0, 8000, 0, 0, 0, 0, false, false);

    this.env.applyShowroomEnvironment();

    if (!this.showroomGroup) {
      this.showroomGroup = new THREE.Group();
      const carbonPBR = getCarbonPBR();
      const floorPBR = getConcreteWallPBR(14, 14);
      const wallPBR = getConcreteWallPBR(6, 2);

      // Woven carbon-trimmed motorsport turntable stage
      const stage = new THREE.Mesh(
        new THREE.CylinderGeometry(4.2, 4.45, 0.22, 64),
        new THREE.MeshStandardMaterial({
          map: carbonPBR.map,
          normalMap: carbonPBR.normalMap,
          roughnessMap: carbonPBR.roughnessMap,
          normalScale: new THREE.Vector2(0.28, 0.28),
          color: '#262c36',
          roughness: 0.34,
          metalness: 0.48
        })
      );
      stage.position.y = -0.11;
      stage.receiveShadow = true;

      const trimRing = new THREE.Mesh(
        new THREE.RingGeometry(4.15, 4.24, 64),
        new THREE.MeshStandardMaterial({
          color: '#ff2b3a',
          emissive: new THREE.Color('#ff1f33'),
          emissiveIntensity: 3.4,
          roughness: 0.2,
          side: THREE.DoubleSide,
          toneMapped: false
        })
      );
      trimRing.rotation.x = -Math.PI / 2;
      trimRing.position.y = 0.005;
      trimRing.userData.skipSSAO = true;

      // Matte-satin concrete showroom floor
      const floor = new THREE.Mesh(
        new THREE.PlaneGeometry(80, 80),
        new THREE.MeshStandardMaterial({
          map: floorPBR.map,
          normalMap: floorPBR.normalMap,
          roughnessMap: floorPBR.roughnessMap,
          normalScale: new THREE.Vector2(0.16, 0.16),
          color: '#1b2029',
          roughness: 0.44,
          metalness: 0.18
        })
      );
      floor.rotation.x = -Math.PI / 2;
      floor.position.y = -0.22;
      floor.receiveShadow = true;

      // Architectural studio backdrop cyclorama cylinder
      const wall = new THREE.Mesh(
        new THREE.CylinderGeometry(28, 28, 16, 48, 1, true),
        new THREE.MeshStandardMaterial({
          map: wallPBR.map,
          normalMap: wallPBR.normalMap,
          roughnessMap: wallPBR.roughnessMap,
          normalScale: new THREE.Vector2(0.18, 0.18),
          color: '#10141c',
          roughness: 0.78,
          metalness: 0.08,
          side: THREE.BackSide
        })
      );
      wall.position.y = 7.5;

      // Overhead Linear LED Softbox Light Strips (create crisp automotive clearcoat specular ribbons + HDR bloom!)
      const softboxMat = new THREE.MeshStandardMaterial({
        color: '#ffffff',
        emissive: new THREE.Color('#eef6ff'),
        emissiveIntensity: 3.6,
        roughness: 0.1,
        toneMapped: false
      });
      const softboxGeo = new THREE.BoxGeometry(8.5, 0.08, 0.34);
      for (const zPos of [-2.4, -1.2, 0, 1.2, 2.4]) {
        const bar = new THREE.Mesh(softboxGeo, softboxMat);
        bar.position.set(0, 4.8, zPos);
        this.showroomGroup.add(bar);
      }

      // Studio Accent Rim & Key Lights
      const keySpot = new THREE.SpotLight('#fff6eb', 40, 32, 0.72, 0.55, 1.0);
      keySpot.position.set(5.5, 7.5, 5.5);
      keySpot.castShadow = true;
      const coolFill = new THREE.PointLight('#4da6ff', 15, 24);
      coolFill.position.set(-5.5, 2.6, -4.5);
      const warmRim = new THREE.PointLight('#ff8a3d', 12, 24);
      warmRim.position.set(5.0, 2.4, -5.0);

      this.showroomGroup.add(stage, trimRing, floor, wall, keySpot, coolFill, warmRim);
    }

    if (!this.showroomGroup.parent) {
      this.scene.add(this.showroomGroup);
    }

    const activeId = carId || this.storage.getSelectedCarId();
    this.refreshShowroomCar(activeId);
  }

  refreshShowroomCar(carId) {
    if (this.showroomCarVisual) {
      this.scene.remove(this.showroomCarVisual.root);
      this.showroomCarVisual.dispose();
      this.showroomCarVisual = null;
    }
    const car = getCarById(carId);
    const custom = this.storage.getCustomization(car.id);
    this.showroomCarVisual = new CarVisual(car, custom, {
      envMap: this.env.cubeRenderTarget.texture
    });
    this.showroomCarVisual.root.position.set(0, 0, 0);
    this.scene.add(this.showroomCarVisual.root);

    // Update CubeCamera reflection inside studio showroom
    this.showroomCarVisual.root.visible = false;
    this.env.cubeCamera.position.set(0, 1.0, 0);
    this.env.cubeCamera.update(this.renderer, this.scene);
    this.showroomCarVisual.root.visible = true;
  }

  _clearRaceScene() {
    if (this.showroomGroup && this.showroomGroup.parent) {
      this.scene.remove(this.showroomGroup);
    }
    if (this.showroomCarVisual) {
      this.scene.remove(this.showroomCarVisual.root);
      this.showroomCarVisual.dispose();
      this.showroomCarVisual = null;
    }
    for (const v of this.carVisuals.values()) {
      this.scene.remove(v.root);
      v.dispose();
    }
    this.carVisuals.clear();
    for (const gv of this.ghostVisuals) {
      this.scene.remove(gv.visual.root);
      gv.visual.dispose();
    }
    this.ghostVisuals = [];
    if (this.circuitBuilt) {
      this.scene.remove(this.circuitBuilt.root);
      this.circuitBuilt.dispose();
      this.circuitBuilt = null;
    }
    this.carStates = [];
    this.cornerLab = null;
  }

  startSession(config) {
    this.audio.init();
    this.audio.stopSoundtrack();
    this._clearRaceScene();

    this.sessionConfig = config;
    const settings = this.storage.getSettings();
    this.env.setShadowQuality(settings.graphicsQuality);

    this.circuit = getCircuitById(config.circuitId);
    this.weather = getWeatherById(config.weather || this.circuit.defaultWeather);
    this.spline = new TrackSpline(this.circuit);
    this.circuitBuilt = buildCircuitScene(this.circuit, this.spline, this.weather);
    this.circuitBuilt.racingLineMesh.visible = settings.racingLine !== false;
    this.scene.add(this.circuitBuilt.root);
    this.env.applyWeather(this.weather);

    this.replay.reset();
    this.ghostRecorder.reset();
    this.simTime = 0;
    this.dynamicWeatherElapsed = 0;
    this.camModes = [0, 0];
    this.input.splitScreen = config.mode === 'split-screen';

    // Default tire compound matched to weather
    const defaultCompound = config.compound ||
      (this.weather.surface === 'snow' ? 'snow' : this.weather.surface === 'wet' ? 'wet' : 'medium');

    const enduranceRules = config.enduranceRules || (
      config.mode === 'endurance'
        ? { tireWearMult: 3.5, fuelBurnMult: 3.6, damageMode: 'full', pitMandatory: true }
        : { tireWearMult: 1.0, fuelBurnMult: 1.0, damageMode: 'standard' }
    );

    // Spawn Player 1 (and Player 2 in split-screen, or Corner Lab / License rolling start)
    const p1CarId = config.carId || this.storage.getSelectedCarId();
    const p1Def = getCarById(p1CarId);
    const p1Custom = this.storage.getCustomization(p1CarId);
    const p1Spec = computeEffectiveCarSpec(p1Def, p1Custom);

    if (config.mode === 'corner-lab') {
      const cornerDef = this.circuit.corners.find((c) => c.id === config.cornerId) || this.circuit.corners[0];
      this.cornerLab = new CornerLabManager(this.circuit, this.spline, cornerDef);
      this._setupCornerLabMarkers();
      const sp = this.cornerLab.getSpawnState();
      const p1 = createCarState({
        id: 'p1', name: 'Player 1', spec: p1Spec, customization: p1Custom,
        startPos: sp.pos, startTangent: sp.tangent, startUp: sp.up, startRight: sp.right,
        startS: sp.s, compound: defaultCompound, enduranceRules, isPlayer: true, playerIndex: 0
      });
      p1.vel.copy(sp.tangent).multiplyScalar(sp.rollingSpeedMps);
      this.carStates.push(p1);
      this.cornerLab.resetAttempt();
      this.appState = 'racing';
    } else if (config.mode === 'license') {
      const test = config.licenseTest;
      this._setupLicenseMarkers(test);
      const spFrame = this.spline.sampleAtS(test.startS);
      const spLat = this.spline.getOptimalLateralMeters(test.startS);
      const spPos = spFrame.pos.clone().addScaledVector(spFrame.right, spLat);
      const p1 = createCarState({
        id: 'p1', name: 'Candidate', spec: p1Spec, customization: p1Custom,
        startPos: spPos, startTangent: spFrame.tangent, startUp: spFrame.up, startRight: spFrame.right,
        startS: test.startS, compound: defaultCompound, enduranceRules, isPlayer: true, playerIndex: 0
      });
      if (test.rollingSpeedKmh > 0) {
        p1.vel.copy(spFrame.tangent).multiplyScalar(test.rollingSpeedKmh / 3.6);
      }
      if (test.type === 'fuel-eco') {
        p1.fuel = Math.min(p1.fuelCapacity, 9.5);
        p1.fuelBurnMult = 3.0;
        p1.engineMap = 1;
      }
      this.carStates.push(p1);

      // Optional traffic targets for Overtake license tests
      if (test.aiTargets) {
        for (let k = 0; k < test.aiTargets; k++) {
          const sOff = (test.startS + 0.04 + k * 0.045) % 1;
          const af = this.spline.sampleAtS(sOff);
          const rival = AI_RIVALS[k % AI_RIVALS.length];
          const aiDef = getCarById('aurelia-240');
          const aiSpec = computeEffectiveCarSpec(aiDef, {});
          const aiState = createCarState({
            id: `ai-${k}`, name: rival.name, spec: aiSpec,
            customization: { primaryColor: rival.color, accentColor: rival.accent, livery: 'twin-stripe' },
            startPos: af.pos.clone().addScaledVector(af.right, (k % 2 === 0 ? -2.2 : 2.2)),
            startTangent: af.tangent, startUp: af.up, startRight: af.right,
            startS: sOff, compound: defaultCompound, isAI: true, aiSkill: 0.62
          });
          aiState.vel.copy(af.tangent).multiplyScalar((test.rollingSpeedKmh || 140) / 4.2);
          this.carStates.push(aiState);
        }
      }
      this.appState = 'racing';
    } else {
      // Grid Spawn for Career, Quick Race, Endurance, Split-Screen, Time Trial, Drift Attack
      const aiCount = (config.mode === 'time-trial' || config.mode === 'drift-attack')
        ? 0
        : (config.aiCount ?? 5);
      const isSplit = config.mode === 'split-screen';
      const totalGrid = 1 + (isSplit ? 1 : 0) + aiCount;

      const spawnAtGridSlot = (slotIdx, cfg) => {
        const backMeters = 14 + slotIdx * 8.5;
        const sSlot = (1 - backMeters / this.spline.totalLength + 1) % 1;
        const f = this.spline.sampleAtS(sSlot);
        const lat = (slotIdx % 2 === 0 ? -2.6 : 2.6);
        const pos = f.pos.clone().addScaledVector(f.right, lat);
        return createCarState({
          ...cfg,
          startPos: pos,
          startTangent: f.tangent,
          startUp: f.up,
          startRight: f.right,
          startS: sSlot
        });
      };

      // AI rivals ahead on grid
      const tierCarPool = CARS.filter((c) => {
        if (!config.maxClass) return true;
        const order = ['C', 'B', 'A', 'S', 'S+', 'X'];
        return order.indexOf(c.classTier) <= order.indexOf(config.maxClass);
      });
      for (let i = 0; i < aiCount; i++) {
        const rival = AI_RIVALS[i % AI_RIVALS.length];
        const aiCarDef = tierCarPool[(i + 1) % tierCarPool.length] || p1Def;
        const aiCustom = {
          primaryColor: rival.color,
          accentColor: rival.accent,
          livery: i % 2 === 0 ? 'endurance-number' : 'twin-stripe',
          raceNumber: rival.number,
          paintFinish: 'metallic'
        };
        const aiSpec = computeEffectiveCarSpec(aiCarDef, aiCustom);
        const st = spawnAtGridSlot(i, {
          id: `ai-${i}`,
          name: rival.name,
          spec: aiSpec,
          customization: aiCustom,
          compound: defaultCompound,
          enduranceRules,
          isAI: true,
          aiSkill: (config.aiDifficulty || 0.84) * (0.94 + (i % 3) * 0.04)
        });
        this.carStates.push(st);
      }

      if (isSplit) {
        const p2CarDef = getCarById(config.car2Id || 'kurokaze-rs4');
        const p2Custom = this.storage.getCustomization(p2CarDef.id);
        const p2Spec = computeEffectiveCarSpec(p2CarDef, p2Custom);
        const p2 = spawnAtGridSlot(totalGrid - 2, {
          id: 'p2', name: 'Player 2', spec: p2Spec, customization: p2Custom,
          compound: defaultCompound, enduranceRules, isPlayer: true, playerIndex: 1
        });
        this.carStates.push(p2);
      }

      const p1 = spawnAtGridSlot(totalGrid - 1, {
        id: 'p1', name: 'Player 1', spec: p1Spec, customization: p1Custom,
        compound: defaultCompound, enduranceRules, isPlayer: true, playerIndex: 0
      });
      this.carStates.push(p1);

      if (config.mode === 'time-trial' || config.mode === 'drift-attack') {
        this.appState = 'racing';
      } else {
        this.appState = 'countdown';
        this.countdownTimer = 3.4;
        this.lastBeepSecond = 4;
      }
    }

    // Build 3D CarVisuals
    for (const st of this.carStates) {
      const vis = new CarVisual(st.spec, st.customization, {
        envMap: this.env.cubeRenderTarget.texture,
        mirrorTexture: st.playerIndex === 0 ? this.env.mirrorTarget.texture : null,
        windshieldDropTex: st.playerIndex === 0 ? this.env.windshieldTex : null
      });
      vis.setTireCompoundColor(TIRE_COMPOUNDS[st.compound]?.color);
      vis.root.position.copy(st.pos);
      vis.root.quaternion.copy(st.quat);
      this.scene.add(vis.root);
      this.carVisuals.set(st.id, vis);
    }

    // Ghosts for Time Trial & License Tests
    if (config.mode === 'time-trial' || config.mode === 'license') {
      this._setupGhosts(p1CarId, p1Def, config);
    }

    // Snap cameras cleanly behind player cars
    const p1State = this.getPlayerCar(0);
    if (p1State) {
      this.camSmoothPos[0].copy(p1State.pos).addScaledVector(p1State.forward, -6).addScaledVector(p1State.up, 2.5);
      this.camSmoothLook[0].copy(p1State.pos).addScaledVector(p1State.forward, 8);
      this.env.updateReflections(p1State, this.carVisuals.get(p1State.id), true);
    }
    const p2State = this.getPlayerCar(1);
    if (p2State) {
      this.camSmoothPos[1].copy(p2State.pos).addScaledVector(p2State.forward, -6).addScaledVector(p2State.up, 2.5);
      this.camSmoothLook[1].copy(p2State.pos).addScaledVector(p2State.forward, 8);
    }
  }

  _setupCornerLabMarkers() {
    if (!this.circuitBuilt || !this.cornerLab) return;
    const c = this.cornerLab.corner;
    this.circuitBuilt.clearOverlayMarkers();
    this.circuitBuilt.addGateMarker(c.entryS, '#f59e0b');
    this.circuitBuilt.addGateMarker(c.apexS, '#38bdf8');
    this.circuitBuilt.addGateMarker(c.exitS, '#22c55e');
    const apexLat = this.spline.getOptimalLateralMeters(c.apexS);
    this.circuitBuilt.addCone(c.apexS, apexLat);
  }

  _setupLicenseMarkers(test) {
    if (!this.circuitBuilt || !test) return;
    this.circuitBuilt.clearOverlayMarkers();
    this.circuitBuilt.addGateMarker(test.endS, '#22c55e');
    if (test.type === 'slalom') {
      const span = shortestDeltaS(test.startS, test.endS);
      for (let i = 1; i <= 5; i++) {
        this.circuitBuilt.addCone((test.startS + span * (i / 6)) % 1, (i % 2 === 0 ? 1 : -1) * 1.4);
      }
    }
  }

  _setupGhosts(carId, carDef, config) {
    this.activeGhosts = [];
    const pb = this.storage.getGhost(this.circuit.id, carId);
    const targetSec = config.mode === 'license'
      ? config.licenseTest.goldTime
      : Math.max(36, (this.spline.totalLength / 62) * (1.25 - carDef.baseGrip * 0.18));
    const bench = generateBenchmarkGhost(this.spline, targetSec);

    const list = pb ? [pb, bench] : [bench];
    list.forEach((gData, idx) => {
      const gVis = new CarVisual(carDef, {}, { isGhost: true });
      gVis.bodyMat.color.set(idx === 0 && pb ? '#22c55e' : '#38bdf8');
      this.scene.add(gVis.root);
      this.ghostVisuals.push({ data: gData, visual: gVis, isPersonal: idx === 0 && !!pb });
      this.activeGhosts.push(gData);
    });
  }

  toggleGhosts() {
    for (const gv of this.ghostVisuals) {
      gv.visual.root.visible = !gv.visual.root.visible;
    }
  }

  getPlayerCar(playerIndex = 0) {
    return this.carStates.find((c) => c.isPlayer && c.playerIndex === playerIndex) || null;
  }

  cycleCamera(playerIndex = 0) {
    this.camModes[playerIndex] = (this.camModes[playerIndex] + 1) % CAMERA_NAMES.length;
  }

  cycleEngineMap(playerIndex = 0) {
    const car = this.getPlayerCar(playerIndex);
    if (car) car.engineMap = (car.engineMap % 3) + 1;
  }

  setEngineMap(playerIndex, mapId) {
    const car = this.getPlayerCar(playerIndex);
    if (car) car.engineMap = Math.max(1, Math.min(3, mapId));
  }

  toggleWipers(playerIndex = 0) {
    const car = this.getPlayerCar(playerIndex);
    if (car) car.wipersOn = !car.wipersOn;
  }

  togglePitRequest(playerIndex = 0) {
    const car = this.getPlayerCar(playerIndex);
    if (!car) return;
    car.pitRequested = !car.pitRequested;
    this.audio.playPitCue();
  }

  confirmPitStop(compound, targetFuel, repairDamage) {
    const p1 = this.getPlayerCar(0);
    if (!p1) return;
    p1.pitTargetCompound = compound;
    p1.pitTargetFuel = targetFuel;
    p1.pitRepairDamage = repairDamage;
    p1.pitState = 'servicing';
    p1.pitTimer = 3.0;
    this.appState = 'racing';
    this.audio.playPitCue();
    if (this.callbacks.onPitModalChange) this.callbacks.onPitModalChange(false, p1);
  }

  resetCarToTrack(playerIndex = 0) {
    const car = this.getPlayerCar(playerIndex);
    if (!car || !this.spline) return;
    if (this.sessionConfig?.mode === 'corner-lab' && this.cornerLab) {
      const sp = this.cornerLab.getSpawnState();
      car.pos.copy(sp.pos);
      car.vel.copy(sp.tangent).multiplyScalar(sp.rollingSpeedMps);
      car.yaw = Math.atan2(-sp.tangent.x, -sp.tangent.z);
      car.s = sp.s;
      car.prevS = sp.s;
      syncQuaternion(car);
      this.cornerLab.resetAttempt();
      return;
    }
    const f = this.spline.sampleAtS(car.s);
    car.pos.copy(f.pos);
    car.vel.set(0, 0, 0);
    car.yaw = Math.atan2(-f.tangent.x, -f.tangent.z);
    syncQuaternion(car);
  }

  togglePause() {
    if (this.appState === 'racing' || this.appState === 'countdown') {
      this._stateBeforePause = this.appState;
      this.appState = 'paused';
      this.input.resetTouch();
      this.audio.updateDriving(0, 8000, 0, 0, 0, 0, false, false);
      if (this.callbacks.onStateChange) this.callbacks.onStateChange('paused');
    } else if (this.appState === 'paused') {
      this.resumeRace();
    }
  }

  resumeRace() {
    this.appState = this._stateBeforePause || 'racing';
    if (this.callbacks.onStateChange) this.callbacks.onStateChange(this.appState);
  }

  enterPhotoMode() {
    if (!['racing', 'paused', 'replay', 'countdown'].includes(this.appState)) return;
    this.prevStateBeforePhoto = this.appState;
    this.appState = 'photo';
    this.input.resetTouch();
    this.audio.updateDriving(0, 8000, 0, 0, 0, 0, false, false);
    const focusCar = this.replayFocusCarId
      ? this.carStates.find((c) => c.id === this.replayFocusCarId)
      : this.getPlayerCar(0);
    this.photoMode.enter(focusCar || this.carStates[0]);
    if (this.callbacks.onStateChange) this.callbacks.onStateChange('photo');
  }

  exitPhotoMode() {
    this.photoMode.exit();
    this.appState = this.prevStateBeforePhoto || 'racing';
    if (this.callbacks.onStateChange) this.callbacks.onStateChange(this.appState);
  }

  enterReplay() {
    if (this.replay.frames.length < 5) return;
    this.replay.analyzeHighlights();
    this.appState = 'replay';
    this.input.splitScreen = false;
    this.input.resetTouch();
    this.replayTime = 0;
    this.replayPlaying = true;
    this.replayHighlightsOnly = false;
    this.replayHighlightIdx = 0;
    this.replayFocusCarId = this.carStates.find((c) => c.isPlayer)?.id || this.carStates[0]?.id;
    this.audio.startSoundtrack(this.replaySoundtrack);
    if (this.callbacks.onStateChange) this.callbacks.onStateChange('replay');
  }

  exitReplay() {
    this.audio.stopSoundtrack();
    this.appState = 'finished';
    if (this.callbacks.onStateChange) this.callbacks.onStateChange('finished');
  }

  _loop(ts) {
    requestAnimationFrame(this._loop);
    const dt = Math.min(0.05, Math.max(0.001, (ts - this._lastTs) / 1000));
    this._lastTs = ts;

    if (this.appState === 'showroom') {
      this._stepShowroom(dt);
    } else if (this.appState === 'countdown') {
      this._stepCountdown(dt);
      this._renderRace(dt);
    } else if (this.appState === 'racing') {
      this._stepRacing(dt);
      this._renderRace(dt);
    } else if (this.appState === 'paused' || this.appState === 'pit_menu' || this.appState === 'finished') {
      this._renderRace(dt);
    } else if (this.appState === 'replay') {
      this._stepReplay(dt);
    } else if (this.appState === 'photo') {
      this._renderPhotoMode(dt);
    }
  }

  _stepShowroom(dt) {
    if (this.showroomOrbit.autoSpin) {
      this.showroomOrbit.yaw += dt * 0.24;
    }
    const { yaw, pitch, dist } = this.showroomOrbit;
    const cp = Math.cos(pitch);
    this.camera.fov = 40;
    this.camera.updateProjectionMatrix();

    // Offset look target horizontally so car sits prominently beside Hub (left UI) or Garage (right UI)
    const offsetX = this.showroomFocus === 'garage' ? 1.1 : -1.15;
    const camDist = dist * 0.94;
    this.camera.position.set(
      Math.sin(yaw) * cp * camDist + offsetX * 0.4,
      Math.sin(pitch) * camDist + 0.72,
      Math.cos(yaw) * cp * camDist
    );
    this.camera.lookAt(offsetX, 0.56, 0);

    const settings = this.storage.getSettings();
    this.env.time += dt;
    this.env.atmoUniforms.uTime.value = this.env.time;
    this.env.atmoUniforms.uCameraPos.value.copy(this.camera.position);

    this.postProcess.render(this.scene, this.camera, dt, {
      exposure: 1.04,
      bloomStrength: 0.24,
      bloomThreshold: 2.15,
      gradingId: 0,
      grain: 0.008,
      quality: settings.graphicsQuality || 'high'
    });
  }

  _stepCountdown(dt) {
    this.countdownTimer -= dt;
    const sec = Math.ceil(this.countdownTimer);
    if (sec !== this.lastBeepSecond && sec >= 0 && sec <= 3) {
      this.lastBeepSecond = sec;
      this.audio.playCountdown(sec === 0);
    }
    if (this.circuitBuilt) {
      if (this.countdownTimer > 2.4) this.circuitBuilt.setCountdownStage(1, false);
      else if (this.countdownTimer > 1.6) this.circuitBuilt.setCountdownStage(3, false);
      else if (this.countdownTimer > 0.3) this.circuitBuilt.setCountdownStage(5, false);
      else this.circuitBuilt.setCountdownStage(5, true);
    }
    if (this.countdownTimer <= 0) {
      this.appState = 'racing';
      for (const c of this.carStates) c.lapStartTime = 0;
    }
    // Rev engine slightly if player holds throttle during lights
    const p1 = this.getPlayerCar(0);
    if (p1) {
      const ctrl = this.input.getPlayerControls(0, dt, 0);
      p1.rpm = p1.spec.idleRpm + ctrl.throttle * (p1.spec.redlineRpm * 0.68);
      this.audio.updateDriving(p1.rpm, p1.spec.maxRpm, ctrl.throttle, 0, 0, this.weather.rainIntensity, p1.spec.turbo, true);
    }
  }

  _stepRacing(dt) {
    this.simTime += dt;
    const settings = this.storage.getSettings();

    // Dynamic Endurance Weather Progression (transition overcast -> rain halfway in endurance!)
    if (this.sessionConfig?.mode === 'endurance') {
      this.dynamicWeatherElapsed += dt;
      if (this.dynamicWeatherElapsed > 45 && this.weather.id === 'overcast') {
        this.weather = getWeatherById('rain');
        this.env.applyWeather(this.weather);
      }
    }

    for (const car of this.carStates) {
      let ctrl;
      if (car.isPlayer) {
        ctrl = this.input.getPlayerControls(car.playerIndex, dt, car.speedMps);
      } else {
        ctrl = stepAIControls(car, this.spline, this.carStates, this.weather, dt);
      }

      // Pit stop arrival & service timer
      if (car.pitState === 'servicing') {
        car.pitTimer -= dt;
        if (car.pitTimer <= 0) {
          const vis = this.carVisuals.get(car.id);
          performPitStopService(car, vis);
          vis?.setTireCompoundColor(TIRE_COMPOUNDS[car.compound]?.color);
        }
      } else if (car.pitRequested && car.inPitLane && car.speedKmh < 82) {
        const span = this.circuit.pitEndS < this.circuit.pitStartS
          ? 1 - this.circuit.pitStartS + this.circuit.pitEndS
          : this.circuit.pitEndS - this.circuit.pitStartS;
        const boxS = (this.circuit.pitStartS + span * 0.55) % 1;
        if (Math.abs(shortestDeltaS(car.s, boxS)) < 0.015) {
          if (car.isPlayer && car.playerIndex === 0) {
            this.appState = 'pit_menu';
            car.vel.set(0, 0, 0);
            if (this.callbacks.onPitModalChange) this.callbacks.onPitModalChange(true, car);
            return;
          } else {
            car.pitState = 'servicing';
            car.pitTimer = 3.0;
          }
        }
      }

      const vis = this.carVisuals.get(car.id);
      stepCarPhysics(car, ctrl, this.spline, this.weather, dt, {
        simTime: this.simTime,
        autoShift: settings.autoShift,
        abs: settings.abs,
        tc: settings.tc,
        carVisual: vis,
        onShift: (c) => { if (c.isPlayer && c.playerIndex === 0) this.audio.playShiftPop(); },
        onImpact: (c, evt) => {
          this.replay.recordDamageEvent(c.id, evt);
          this.env.emitSparks(c.pos, c.vel, 12);
          if (c.isPlayer) this.audio.playImpact(evt.severity);
        }
      });

      if (vis) {
        vis.root.position.copy(car.pos);
        vis.root.quaternion.copy(car.quat);
        vis.updateVisualState({
          steer: car.steer,
          wheelSpinDelta: car.wheelSpinAngle,
          pitch: car.pitch,
          roll: car.roll,
          brakeIntensity: car.brake,
          flameVisible: car.flameTimer > 0,
          wiperAngle: (Math.sin(car.wiperPhase) + 1) * 0.5 * 1.45 - 0.1,
          rpm: car.rpm,
          gear: car.gear,
          speedKmh: car.speedKmh,
          engineMap: car.engineMap,
          cockpitView: car.isPlayer && this.camModes[car.playerIndex] === 2
        });
      }
    }

    resolveCarCollisions(this.carStates, this.carVisuals, this.simTime, (a, b, sep) => {
      const mid = a.pos.clone().lerp(b.pos, 0.5);
      this.env.emitSparks(mid, a.vel, 16);
      if (a.isPlayer || b.isPlayer) this.audio.playImpact(Math.min(1, sep / 14));
    });

    // Update Race Rankings
    const sorted = [...this.carStates].sort((a, b) => b.totalProgress - a.totalProgress);
    sorted.forEach((c, idx) => { c.rank = idx + 1; });

    // Record Replay Frame
    this.replay.recordFrame(this.simTime, this.carStates, dt);

    // Update Ghosts
    const p1 = this.getPlayerCar(0);
    if (p1 && this.ghostVisuals.length > 0) {
      this.ghostRecorder.record(p1, p1.currentLapTime, dt);
      for (const gv of this.ghostVisuals) {
        if (gv.visual.shaderUniforms?.uTime) {
          gv.visual.shaderUniforms.uTime.value = this.simTime;
        }
        const sample = sampleGhostAtTime(gv.data, p1.currentLapTime);
        if (sample) {
          gv.visual.root.position.set(sample.x, sample.y, sample.z);
          gv.visual.root.rotation.set(sample.pitch, sample.yaw, sample.roll);
        }
      }
      if (p1.lastLapTime && p1.lapTimes.length > 0 && p1.lapTimes.length !== this._lastSavedLapCount) {
        this._lastSavedLapCount = p1.lapTimes.length;
        if (p1.offTrackSeconds < 2.0) {
          this.storage.saveGhost(this.circuit.id, p1.spec.id, p1.lastLapTime, this.ghostRecorder.frames);
        }
        this.ghostRecorder.reset();
      }
    }

    // Mode-specific checks
    if (p1) {
      // Corner Lab check
      if (this.sessionConfig.mode === 'corner-lab' && this.cornerLab) {
        const analysis = this.cornerLab.step(p1, dt);
        if (analysis) {
          if (this.callbacks.onCornerLabComplete) {
            this.callbacks.onCornerLabComplete(analysis, this.cornerLab);
          }
          // Reset smoothly back to rolling entry for seamless repetition!
          const sp = this.cornerLab.getSpawnState();
          p1.pos.copy(sp.pos);
          p1.vel.copy(sp.tangent).multiplyScalar(sp.rollingSpeedMps);
          p1.yaw = Math.atan2(-sp.tangent.x, -sp.tangent.z);
          p1.s = sp.s;
          p1.prevS = sp.s;
          syncQuaternion(p1);
          this.cornerLab.resetAttempt();
        }
      }

      // License Test completion check
      if (this.sessionConfig.mode === 'license') {
        const test = this.sessionConfig.licenseTest;
        const passedEnd = test.type === 'full-lap'
          ? p1.lap >= 2
          : (this.simTime > 2.5 && shortestDeltaS(test.endS, p1.s) >= 0 && shortestDeltaS(test.endS, p1.s) < 0.08);
        const brakingStopped = test.type !== 'braking' || p1.speedKmh < 8;
        if (passedEnd && brakingStopped) {
          const clean = p1.offTrackSeconds <= (test.maxOffTrackSec || 1.2) && p1.damage.front < 18;
          let overtakeOk = true;
          if (test.type === 'overtake') {
            overtakeOk = p1.rank === 1;
          }
          this._finishSession({ licenseResult: this.storage.recordLicenseResult(test.id, this.simTime, clean && overtakeOk), elapsed: this.simTime, clean: clean && overtakeOk });
          return;
        }
      }

      // Race Finish Check (Career, Quick Race, Endurance, Split-Screen)
      const targetLaps = this.sessionConfig.laps || 3;
      if (['career', 'quick-race', 'endurance', 'split-screen'].includes(this.sessionConfig.mode)) {
        if (p1.lap > targetLaps && !p1.finished) {
          p1.finished = true;
          p1.finishTime = this.simTime;
          this.audio.playCountdown(true);
          this._finishSession({ position: p1.rank, raceTime: this.simTime });
          return;
        }
      }

      // Drift Attack 2-minute session finish
      if (this.sessionConfig.mode === 'drift-attack' && this.simTime >= 120) {
        const totalDrift = p1.driftScore + Math.round(p1.driftCurrentPts * p1.driftCombo);
        this._finishSession({ driftScore: totalDrift });
        return;
      }

      this.audio.updateDriving(
        p1.rpm, p1.spec.maxRpm, p1.throttle, p1.slipRatio, p1.speedKmh,
        this.weather.rainIntensity || 0, p1.spec.turbo, true
      );
    }
  }

  _finishSession(resultData) {
    this.appState = 'finished';
    this.audio.updateDriving(0, 8000, 0, 0, 0, 0, false, false);
    this.replay.analyzeHighlights();

    let careerOutcome = null;
    if (this.sessionConfig.mode === 'career' && this.sessionConfig.eventId) {
      careerOutcome = this.storage.recordCareerResult(
        this.sessionConfig.eventId,
        resultData.position,
        resultData.raceTime
      );
    } else if (['quick-race', 'endurance', 'split-screen'].includes(this.sessionConfig.mode)) {
      const bonus = resultData.position === 1 ? 5000 : resultData.position === 2 ? 3000 : 1800;
      this.storage.addCredits(bonus);
      resultData.creditsEarned = bonus;
    } else if (this.sessionConfig.mode === 'drift-attack') {
      const s = resultData.driftScore;
      const credits = s >= 25000 ? 8000 : s >= 14000 ? 4500 : s >= 6000 ? 2200 : 800;
      this.storage.addCredits(credits);
      resultData.creditsEarned = credits;
    }

    if (this.callbacks.onFinish) {
      this.callbacks.onFinish({
        mode: this.sessionConfig.mode,
        config: this.sessionConfig,
        carStates: this.carStates,
        careerOutcome,
        ...resultData
      });
    }
  }

  _updateFollowCamera(cam, playerIdx, carState, dt) {
    const mode = this.camModes[playerIdx] || 0;
    const vis = this.carVisuals.get(carState.id);
    if (vis && vis.roofGroup) {
      // Keep cabin interior clean without obstructing view in Cockpit
      vis.roofGroup.visible = true;
    }

    if (mode === 2) {
      // Cockpit View
      const eye = carState.pos.clone()
        .addScaledVector(carState.up, 1.07)
        .addScaledVector(carState.right, -0.28)
        .addScaledVector(carState.forward, -0.14);
      const look = eye.clone().addScaledVector(carState.forward, 25).addScaledVector(carState.up, -0.4);
      cam.position.copy(eye);
      cam.up.copy(carState.up);
      cam.lookAt(look);
      cam.fov = 68;
    } else if (mode === 3) {
      // Bonnet View
      const pos = carState.pos.clone().addScaledVector(carState.up, 0.96).addScaledVector(carState.forward, 0.9);
      cam.position.copy(pos);
      cam.up.copy(carState.up);
      cam.lookAt(pos.clone().addScaledVector(carState.forward, 26));
      cam.fov = 66;
    } else if (mode === 4) {
      // Bumper View
      const pos = carState.pos.clone().addScaledVector(carState.up, 0.56).addScaledVector(carState.forward, 2.22);
      cam.position.copy(pos);
      cam.up.copy(carState.up);
      cam.lookAt(pos.clone().addScaledVector(carState.forward, 28));
      cam.fov = 72;
    } else {
      // Chase Far (0) or Chase Close (1)
      const dist = mode === 0 ? 6.2 : 4.6;
      const height = mode === 0 ? 2.25 : 1.75;
      const targetCamPos = carState.pos.clone()
        .addScaledVector(carState.forward, -dist)
        .addScaledVector(carState.up, height);
      const targetLook = carState.pos.clone()
        .addScaledVector(carState.forward, 7.5)
        .addScaledVector(carState.up, 0.85);
      const blend = Math.min(1, dt * 11);
      this.camSmoothPos[playerIdx].lerp(targetCamPos, blend);
      this.camSmoothLook[playerIdx].lerp(targetLook, blend);
      cam.position.copy(this.camSmoothPos[playerIdx]);
      cam.up.set(0, 1, 0);
      cam.lookAt(this.camSmoothLook[playerIdx]);
      cam.fov = 60 + Math.min(14, carState.speedKmh / 24);
    }
    cam.updateProjectionMatrix();
  }

  _renderRace(dt) {
    const settings = this.storage.getSettings();
    const p1 = this.getPlayerCar(0) || this.carStates[0];
    if (!p1) return;

    const quality = settings.graphicsQuality || 'high';
    this.env.update(dt, this.camera, p1, this.carStates, this.circuitBuilt, this.spline, quality);
    this.env.updateReflections(p1, this.carVisuals.get(p1.id), false);

    const needMirror = settings.mirrorEnabled && this.camModes[0] === 2;
    this.env.updateMirror(p1, this.carVisuals.get(p1.id), needMirror);

    const w = window.innerWidth;
    const h = window.innerHeight;

    if (this.sessionConfig?.mode === 'split-screen') {
      const p2 = this.getPlayerCar(1);
      const horizontal = settings.splitOrientation !== 'vertical';

      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.15;
      this.renderer.setRenderTarget(null);
      this.renderer.setScissorTest(true);

      // Player 1 Viewport
      if (horizontal) {
        this.camera.aspect = w / (h * 0.5);
        this.renderer.setViewport(0, Math.floor(h * 0.5), w, Math.ceil(h * 0.5));
        this.renderer.setScissor(0, Math.floor(h * 0.5), w, Math.ceil(h * 0.5));
      } else {
        this.camera.aspect = (w * 0.5) / h;
        this.renderer.setViewport(0, 0, Math.floor(w * 0.5), h);
        this.renderer.setScissor(0, 0, Math.floor(w * 0.5), h);
      }
      this._updateFollowCamera(this.camera, 0, p1, dt);
      this.renderer.render(this.scene, this.camera);

      // Player 2 Viewport
      if (p2) {
        if (horizontal) {
          this.cameraP2.aspect = w / (h * 0.5);
          this.renderer.setViewport(0, 0, w, Math.floor(h * 0.5));
          this.renderer.setScissor(0, 0, w, Math.floor(h * 0.5));
        } else {
          this.cameraP2.aspect = (w * 0.5) / h;
          this.renderer.setViewport(Math.floor(w * 0.5), 0, Math.ceil(w * 0.5), h);
          this.renderer.setScissor(Math.floor(w * 0.5), 0, Math.ceil(w * 0.5), h);
        }
        this._updateFollowCamera(this.cameraP2, 1, p2, dt);
        this.renderer.render(this.scene, this.cameraP2);
      }
      this.renderer.setScissorTest(false);
      this.renderer.setViewport(0, 0, w, h);
    } else {
      this.camera.aspect = w / h;
      this._updateFollowCamera(this.camera, 0, p1, dt);
      const speedBlur = Math.max(0, Math.min(1, (p1.speedKmh - 170) / 210));
      const outdoorExp = this.weather.isNight ? 1.10 : (this.weather.rainIntensity > 0.2 || this.weather.id === 'overcast') ? 0.96 : 0.94;
      this.postProcess.render(this.scene, this.camera, dt, {
        heatHaze: this.weather.heatHaze || 0,
        bloomStrength: this.weather.isNight ? 0.42 : 0.22,
        bloomThreshold: this.weather.isNight ? 1.55 : 1.75,
        speedBlur,
        exposure: outdoorExp,
        gradingId: 0,
        vignette: 0.14,
        grain: 0.008,
        quality
      });
    }

    if (this.callbacks.onHudUpdate) {
      const ghostDelta = this.activeGhosts.length > 0
        ? computeLiveDelta(this.activeGhosts[0], p1.s, p1.currentLapTime)
        : null;
      this.callbacks.onHudUpdate({
        appState: this.appState,
        p1,
        p2: this.getPlayerCar(1),
        cars: this.carStates,
        spline: this.spline,
        weather: this.weather,
        countdownTimer: this.countdownTimer,
        simTime: this.simTime,
        ghostDelta,
        cornerLab: this.cornerLab,
        mirrorCanvasTex: this.env.mirrorTarget,
        camName: CAMERA_NAMES[this.camModes[0]]
      });
    }
  }

  _stepReplay(dt) {
    if (this.replayPlaying) {
      if (this.replayHighlightsOnly && this.replay.highlights.length > 0) {
        const clip = this.replay.highlights[this.replayHighlightIdx % this.replay.highlights.length];
        if (this.replayTime < clip.timeStart || this.replayTime > clip.timeEnd) {
          this.replayTime = clip.timeStart;
        }
        this.replayTime += dt * this.replaySpeed;
        if (this.replayTime >= clip.timeEnd) {
          this.replayHighlightIdx = (this.replayHighlightIdx + 1) % this.replay.highlights.length;
          this.replayTime = this.replay.highlights[this.replayHighlightIdx].timeStart;
        }
      } else {
        this.replayTime += dt * this.replaySpeed;
        if (this.replayTime > this.replay.duration) {
          this.replayTime = 0;
        }
      }
    }
    this.renderReplayAtTime(this.replayTime, dt);
    if (this.callbacks.onReplayTick) {
      this.callbacks.onReplayTick(this.replayTime, this.replay.duration);
    }
  }

  renderReplayAtTime(t, dt = 1 / 60) {
    const frame = this.replay.sampleFrame(t);
    if (!frame) return;

    let focusCar = frame.cars[0];
    for (const fc of frame.cars) {
      if (fc.id === this.replayFocusCarId) focusCar = fc;
      const vis = this.carVisuals.get(fc.id);
      if (vis) {
        vis.root.position.set(fc.x, fc.y, fc.z);
        vis.root.quaternion.copy(fc.quat);
        vis.updateVisualState({
          steer: fc.steer,
          wheelSpinDelta: fc.wheelSpin,
          pitch: fc.pitch,
          roll: fc.roll,
          brakeIntensity: fc.brake,
          flameVisible: fc.flame,
          wiperAngle: (Math.sin(fc.wiperPhase) + 1) * 0.5 * 1.45 - 0.1,
          rpm: fc.rpm,
          gear: fc.gear,
          speedKmh: fc.speedKmh,
          cockpitView: this.replayCamMode === 'cockpit'
        });
      }
    }

    let camMode = this.replayCamMode;
    if (this.replayHighlightsOnly && camMode === 'auto-director' && this.replay.highlights.length > 0) {
      const clip = this.replay.highlights[this.replayHighlightIdx % this.replay.highlights.length];
      if (clip) camMode = clip.cameraMode;
    }

    this.replay.computeReplayCamera(this.camera, camMode, focusCar, this.spline, t, this.replayOrbit);
    if (this.circuitBuilt) {
      this.circuitBuilt.roadUniforms.uTime.value = t;
      if (this.circuitBuilt.waterUniforms) this.circuitBuilt.waterUniforms.uTime.value = t;
      if (this.circuitBuilt.windUniforms) this.circuitBuilt.windUniforms.uTime.value = t;
      if (this.circuitBuilt.racingLineUniforms) this.circuitBuilt.racingLineUniforms.uTime.value = t;
    }
    this.env.skyDome.position.copy(this.camera.position);
    this.env.physicalSky.position.copy(this.camera.position);

    const w = this.renderer.domElement.width / this.renderer.getPixelRatio();
    const h = this.renderer.domElement.height / this.renderer.getPixelRatio();
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.postProcess.resize(w, h);
    const isNight = !!this.weather?.isNight;
    const replayExp = isNight ? 1.10 : 0.94;
    const settings = this.storage.getSettings();
    this.postProcess.render(this.scene, this.camera, dt, {
      heatHaze: this.weather?.heatHaze || 0,
      bloomStrength: isNight ? 0.36 : 0.22,
      bloomThreshold: isNight ? 1.55 : 1.75,
      exposure: replayExp,
      gradingId: 1,
      vignette: 0.16,
      grain: 0.012,
      quality: settings.graphicsQuality || 'high'
    });
  }

  _renderPhotoMode(dt) {
    this.photoMode.applyCamera(this.camera);
    this.env.skyDome.position.copy(this.camera.position);
    this.env.physicalSky.position.copy(this.camera.position);
    const settings = this.storage.getSettings();
    const params = {
      ...this.photoMode.getPostParams(),
      bloomStrength: 0.32,
      heatHaze: this.weather?.heatHaze || 0,
      quality: settings.graphicsQuality || 'high'
    };
    this.postProcess.render(this.scene, this.camera, dt, params);
  }
}
