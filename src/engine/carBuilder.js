import * as THREE from 'three';
import { PAINT_FINISHES } from '../data/cars.js';
import {
  getCarbonPBR,
  getTireRubberPBR,
  getMetallicFlakeNormalTex,
  getBrakeRotorTex,
  getContactShadowTex
} from './textures.js';
import {
  createGhostHologramMaterial,
  createExhaustFlameMaterial
} from './shaders.js';
import { loadGLB } from './assetManager.js';

function smoothstep(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/**
 * Generates a smoothly curved, beveled 3D automotive body panel mesh from a parametric surface function.
 * Each vertex carries car-space planar UVs so liveries and damage scratches map cleanly without distortion.
 */
function buildSculptedPanel(uSegs, vSegs, pointFn, zone, material, flipWinding = false) {
  const cols = uSegs + 1;
  const rows = vSegs + 1;
  const count = cols * rows;
  const positions = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2);
  const indices = [];

  for (let iv = 0; iv <= vSegs; iv++) {
    const tv = iv / vSegs;
    for (let iu = 0; iu <= uSegs; iu++) {
      const tu = iu / uSegs;
      const p = pointFn(tu, tv);
      const idx = iv * cols + iu;
      positions[idx * 3] = p.x;
      positions[idx * 3 + 1] = p.y;
      positions[idx * 3 + 2] = p.z;

      uvs[idx * 2] = Math.max(0.02, Math.min(0.98, 0.5 + p.x / 2.35));
      uvs[idx * 2 + 1] = Math.max(0.02, Math.min(0.98, 0.5 - p.z / 4.75));
    }
  }

  for (let iv = 0; iv < vSegs; iv++) {
    for (let iu = 0; iu < uSegs; iu++) {
      const a = iv * cols + iu;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      if (flipWinding) {
        indices.push(a, b, c, b, d, c);
      } else {
        indices.push(a, c, b, b, c, d);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const restPos = new Float32Array(positions);
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData = {
    deformable: true,
    zone,
    restPos
  };
  return mesh;
}

function getBodyStyleProfile(style) {
  switch (style) {
    case 'lmp':
      return { width: 1.98, noseY: 0.25, hoodY: 0.44, cowlY: 0.58, beltY: 0.56, roofY: 1.03, roofW: 0.98, cabinZ: -0.04, archFlare: 0.08, wingY: 1.08, wingW: 1.88, midEngine: true, sharkFin: true, canards: true };
    case 'hypercar':
      return { width: 1.98, noseY: 0.26, hoodY: 0.50, cowlY: 0.66, beltY: 0.70, roofY: 1.11, roofW: 1.14, cabinZ: 0.02, archFlare: 0.075, wingY: 1.02, wingW: 1.84, midEngine: true, canards: true };
    case 'supercar':
      return { width: 1.96, noseY: 0.28, hoodY: 0.52, cowlY: 0.68, beltY: 0.72, roofY: 1.14, roofW: 1.18, cabinZ: 0.04, archFlare: 0.06, wingY: 0.96, wingW: 1.66, midEngine: true };
    case 'gt3':
      return { width: 1.96, noseY: 0.27, hoodY: 0.58, cowlY: 0.76, beltY: 0.78, roofY: 1.24, roofW: 1.24, cabinZ: 0.14, archFlare: 0.075, wingY: 1.18, wingW: 1.90, swanWing: true, canards: true };
    case 'rally':
      return { width: 1.92, noseY: 0.34, hoodY: 0.64, cowlY: 0.80, beltY: 0.82, roofY: 1.32, roofW: 1.26, cabinZ: 0.14, archFlare: 0.085, wingY: 1.22, wingW: 1.64, roofScoop: true, rallyPods: true };
    case 'v8gt':
      return { width: 1.88, noseY: 0.32, hoodY: 0.60, cowlY: 0.78, beltY: 0.78, roofY: 1.25, roofW: 1.22, cabinZ: 0.24, archFlare: 0.045, wingY: 0.94, wingW: 1.56 };
    case 'jdm':
      return { width: 1.86, noseY: 0.31, hoodY: 0.60, cowlY: 0.78, beltY: 0.78, roofY: 1.26, roofW: 1.22, cabinZ: 0.16, archFlare: 0.06, wingY: 1.12, wingW: 1.66 };
    case 'coupe':
    default:
      return { width: 1.84, noseY: 0.32, hoodY: 0.59, cowlY: 0.76, beltY: 0.76, roofY: 1.24, roofW: 1.20, cabinZ: 0.16, archFlare: 0.04, wingY: 0.90, wingW: 1.48 };
  }
}

export class CarVisual {
  constructor(carDef, customization = {}, options = {}) {
    this.carDef = carDef;
    this.customization = customization;
    this.isGhost = !!options.isGhost;
    this.mirrorTexture = options.mirrorTexture || null;
    this.windshieldDropTex = options.windshieldDropTex || null;
    this.envMap = options.envMap || null;
    this._disposed = false;
    this.shaderUniforms = { uTime: { value: 0 } };

    this.root = new THREE.Group();
    this.chassisGroup = new THREE.Group();
    this.root.add(this.chassisGroup);

    this.proceduralGroup = new THREE.Group();
    this.glbGroup = new THREE.Group();
    this.cockpitHudGroup = new THREE.Group();
    this.flameGroup = new THREE.Group();
    this.chassisGroup.add(this.proceduralGroup, this.glbGroup, this.cockpitHudGroup, this.flameGroup);

    this.glbLoaded = false;
    this.glbBindings = null;
    this.contactShadowMesh = null;

    this.deformableMeshes = [];
    this.wheels = [];
    this.wheelSpinMeshes = [];
    this.frontWheelSteerGroups = [];
    this.brakeDiscMats = [];
    this.caliperMats = [];
    this.compoundRingMats = [];
    this.wiperArms = [];
    this.tailLightMats = [];
    this.exhaustFlames = [];
    this.mirrorMeshes = [];

    // Per-car livery + damage canvas textures
    this.liveryCanvas = document.createElement('canvas');
    this.liveryCanvas.width = 512;
    this.liveryCanvas.height = 512;
    this.liveryCtx = this.liveryCanvas.getContext('2d');

    this.damageCanvas = document.createElement('canvas');
    this.damageCanvas.width = 512;
    this.damageCanvas.height = 512;
    this.damageCtx = this.damageCanvas.getContext('2d');

    this.bodyCanvas = document.createElement('canvas');
    this.bodyCanvas.width = 512;
    this.bodyCanvas.height = 512;
    this.bodyCtx = this.bodyCanvas.getContext('2d');
    this.bodyTexture = new THREE.CanvasTexture(this.bodyCanvas);
    this.bodyTexture.colorSpace = THREE.SRGBColorSpace;
    this.bodyTexture.anisotropy = 8;

    // Digital OLED dashboard canvas for Cockpit View
    this.dashCanvas = document.createElement('canvas');
    this.dashCanvas.width = 512;
    this.dashCanvas.height = 256;
    this.dashCtx = this.dashCanvas.getContext('2d');
    this.dashTexture = new THREE.CanvasTexture(this.dashCanvas);
    this.dashTexture.colorSpace = THREE.SRGBColorSpace;

    this._buildMaterials();
    this._buildContactShadow();
    this._buildBody();
    this._buildCockpit();
    this._buildWheels();
    this._buildLightsAndExhaust();
    this.applyCustomization(customization);
    this.updateDash(950, 1, 0, 2);
    this._loadCarGLB();
  }

  _loadCarGLB() {
    if (typeof window === 'undefined' || !this.carDef?.id) return;
    const url = `./assets/models/cars/${this.carDef.id}.glb`;
    loadGLB(url, { cloneMaterials: true })
      .then((gltfScene) => {
        if (!gltfScene || this._disposed) return;

        const mountGroup = new THREE.Group();
        mountGroup.add(gltfScene);
        this.proceduralGroup.visible = false;
        this.glbLoaded = true;
        if (this.cockpitHudGroup) this.cockpitHudGroup.visible = false;

        if (this.isGhost) {
          const ghostMat = createGhostHologramMaterial(this.shaderUniforms, '#38bdf8');
          gltfScene.traverse((obj) => {
            if (obj.isMesh) {
              obj.material = ghostMat;
              obj.castShadow = false;
              obj.receiveShadow = false;
            }
          });
          this.glbGroup.add(mountGroup);
          return;
        }

        const isMultiPart = !!(gltfScene.getObjectByName('WheelFrontL') || gltfScene.getObjectByName('BodyHood'));
        if (isMultiPart) {
          this._bindMultiPartGLB(gltfScene, mountGroup);
        } else {
          this._bindSingleMeshGLB(gltfScene, mountGroup);
        }

        this.glbGroup.add(mountGroup);
        this.applyCustomization(this.customization);
      })
      .catch((err) => {
        console.warn(`Fallback to procedural chassis for ${this.carDef?.id}:`, err);
      });
  }

  _bindMultiPartGLB(gltfScene, mountGroup) {
    mountGroup.updateMatrixWorld(true);
    const fullBox = new THREE.Box3().setFromObject(gltfScene);

    const primaryPaintMats = new Set();
    const accentPaintMats = new Set();
    const rimMats = new Set();
    const origNormalMaps = new Map();
    const newCaliperMats = [];
    const newDiscMats = [];
    const newTailLightMats = [];
    const newDeformable = [];

    const classifyPanelZone = (name) => {
      if (name.includes('Hood')) return 'hood';
      if (name.includes('DoorL')) return 'left';
      if (name.includes('DoorR')) return 'right';
      if (name.includes('Rear')) return 'rear';
      return 'front';
    };

    gltfScene.traverse((obj) => {
      if (!obj.isMesh) return;
      const oname = obj.name || '';
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m) continue;
        const mname = (m.name || '').toLowerCase();
        if (mname.startsWith('paint 1')) {
          primaryPaintMats.add(m);
          if (!origNormalMaps.has(m)) origNormalMaps.set(m, m.normalMap || null);
          m.envMapIntensity = 1.22;
        } else if (mname.startsWith('paint 2')) {
          accentPaintMats.add(m);
          m.envMapIntensity = 1.1;
        } else if (mname.startsWith('rim')) {
          rimMats.add(m);
          m.envMapIntensity = 1.15;
        } else if (mname === 'brake') {
          newCaliperMats.push(m);
        } else if (mname === 'disc') {
          m.emissive = new THREE.Color('#ff3d00');
          m.emissiveIntensity = 0.0;
          newDiscMats.push(m);
        } else if (mname.includes('brakelight')) {
          m.color?.set('#990a16');
          m.emissive = new THREE.Color('#ff1424');
          m.emissiveIntensity = 1.9;
          m.toneMapped = false;
          newTailLightMats.push(m);
        } else if (mname.includes('headlight')) {
          m.emissive = new THREE.Color('#eef6ff');
          m.emissiveIntensity = 3.0;
          m.toneMapped = false;
        } else if (mname.includes('glass')) {
          m.envMapIntensity = 1.2;
          obj.userData.skipSSAO = true;
        }
      }

      if (
        oname === 'BodyHood' ||
        oname === 'BodyDoorLColor1' ||
        oname === 'BodyDoorRColor1' ||
        oname === 'BodyRearPanelsColor1' ||
        oname === 'BodyRoofPanel' ||
        oname === 'BodyPanelsColor2'
      ) {
        obj.geometry = obj.geometry.clone();
        obj.userData.clonedGeometry = true;
        obj.userData.deformable = true;
        obj.userData.zone = classifyPanelZone(oname);
        obj.userData.restPos = new Float32Array(obj.geometry.attributes.position.array);
        newDeformable.push(obj);
      }
    });

    // Re-pivot wheels around true tire+rim geometric center in glbGroup space
    const newSteerGroups = [];
    const newSpinGroups = [];
    for (const { name, isFront } of [
      { name: 'WheelFrontL', isFront: true },
      { name: 'WheelFrontR', isFront: true },
      { name: 'WheelRearL', isFront: false },
      { name: 'WheelRearR', isFront: false }
    ]) {
      const wNode = gltfScene.getObjectByName(name);
      if (!wNode) continue;
      const box = new THREE.Box3();
      let hasPts = false;
      wNode.traverse((ch) => {
        if (ch.isMesh && !ch.name.toLowerCase().includes('pad')) {
          box.expandByObject(ch);
          hasPts = true;
        }
      });
      if (!hasPts) box.setFromObject(wNode);
      const cWorld = box.getCenter(new THREE.Vector3());
      const cLocal = mountGroup.worldToLocal(cWorld.clone());

      const steerGroup = new THREE.Group();
      steerGroup.position.copy(cLocal);
      mountGroup.add(steerGroup);

      const spinGroup = new THREE.Group();
      steerGroup.add(spinGroup);

      const directKids = [...wNode.children];
      for (const ch of directKids) {
        if (ch.name.toLowerCase().includes('pad')) {
          steerGroup.attach(ch);
        } else {
          spinGroup.attach(ch);
        }
      }
      if (wNode.isMesh) {
        spinGroup.attach(wNode);
      }

      newSpinGroups.push(spinGroup);
      if (isFront) newSteerGroups.push(steerGroup);
    }

    // Re-pivot steering wheel around column axis
    const swCyl = gltfScene.getObjectByName('InteriorSteeringCylinder');
    const swBase = gltfScene.getObjectByName('InteriorSteeringBase');
    if (swCyl) {
      const swBox = new THREE.Box3().setFromObject(swCyl);
      const swCenterW = swBox.getCenter(new THREE.Vector3());
      const swCenterL = mountGroup.worldToLocal(swCenterW.clone());
      const swPivot = new THREE.Group();
      swPivot.position.copy(swCenterL);
      if (swBase) {
        const bPos = mountGroup.worldToLocal(new THREE.Box3().setFromObject(swBase).getCenter(new THREE.Vector3()));
        const axisLocal = swCenterL.clone().sub(bPos).normalize();
        if (axisLocal.lengthSq() > 0.5) {
          swPivot.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), axisLocal);
        }
      }
      mountGroup.add(swPivot);
      swPivot.attach(swCyl);
      this.steeringWheelGroup = swPivot;
    }

    // Re-pivot windshield wipers cleanly
    const wipers = gltfScene.getObjectByName('BodyWindshieldWipers');
    if (wipers) {
      const wBox = new THREE.Box3().setFromObject(wipers);
      const pWorld = new THREE.Vector3(
        0.5 * (wBox.min.x + wBox.max.x),
        wBox.min.y,
        wBox.max.z
      );
      const wPivot = new THREE.Group();
      wPivot.position.copy(mountGroup.worldToLocal(pWorld));
      mountGroup.add(wPivot);
      wPivot.attach(wipers);
      wPivot.userData.glbWiper = true;
      this.wiperArms = [wPivot];
    }

    // Align exhaust flames just behind rear bumper using pure car-local fullBox
    for (let i = 0; i < this.exhaustFlames.length; i++) {
      const fl = this.exhaustFlames[i];
      const sx = i === 0 ? -0.36 : 0.36;
      fl.position.set(sx, fullBox.min.y + 0.22, fullBox.max.z + 0.06);
    }

    if (newSteerGroups.length > 0) this.frontWheelSteerGroups = newSteerGroups;
    if (newSpinGroups.length > 0) this.wheelSpinMeshes = newSpinGroups;
    if (newCaliperMats.length > 0) this.caliperMats = newCaliperMats;
    if (newDiscMats.length > 0) this.brakeDiscMats = newDiscMats;
    if (newTailLightMats.length > 0) this.tailLightMats = newTailLightMats;
    if (newDeformable.length > 0) this.deformableMeshes = newDeformable;

    this.glbBindings = {
      isMultiPart: true,
      primaryPaintMats: [...primaryPaintMats],
      accentPaintMats: [...accentPaintMats],
      rimMats: [...rimMats],
      origNormalMaps
    };
  }

  _bindSingleMeshGLB(gltfScene, mountGroup) {
    mountGroup.updateMatrixWorld(true);

    const primaryPaintMats = [];
    const origNormalMaps = new Map();
    const newDeformable = [];

    gltfScene.traverse((obj) => {
      if (!obj.isMesh) return;
      const srcMat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      if (srcMat) {
        const phys = new THREE.MeshPhysicalMaterial({
          color: srcMat.color ? srcMat.color.clone() : new THREE.Color('#ffffff'),
          map: srcMat.map || null,
          normalMap: srcMat.normalMap || null,
          roughnessMap: srcMat.roughnessMap || null,
          metalnessMap: srcMat.metalnessMap || null,
          aoMap: srcMat.aoMap || null,
          emissiveMap: srcMat.emissiveMap || null,
          emissive: srcMat.emissive ? srcMat.emissive.clone() : new THREE.Color('#000000'),
          roughness: srcMat.roughness ?? 0.24,
          metalness: srcMat.metalness ?? 0.35,
          clearcoat: 0.92,
          clearcoatRoughness: 0.06,
          envMapIntensity: 1.25
        });
        obj.material = phys;
        primaryPaintMats.push(phys);
        origNormalMaps.set(phys, phys.normalMap || null);
      }

      obj.geometry = obj.geometry.clone();
      obj.userData.clonedGeometry = true;
      obj.userData.deformable = true;
      obj.userData.zone = 'all';
      obj.userData.restPos = new Float32Array(obj.geometry.attributes.position.array);
      newDeformable.push(obj);
    });

    // Attach crisp aligned HDR rear brake strips & exhaust flames flush to rear bumper
    const box = new THREE.Box3().setFromObject(gltfScene);
    const size = box.getSize(new THREE.Vector3());
    const newTailLightMats = [];
    for (const sx of [-1, 1]) {
      const tm = new THREE.MeshStandardMaterial({
        color: '#880814',
        emissive: new THREE.Color('#ff1424'),
        emissiveIntensity: 1.8,
        toneMapped: false
      });
      newTailLightMats.push(tm);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(size.x * 0.22, 0.036, 0.04), tm);
      bar.position.set(sx * size.x * 0.30, box.min.y + size.y * 0.45, box.max.z - 0.03);
      bar.userData.clonedGeometry = true;
      mountGroup.add(bar);
    }

    for (let i = 0; i < this.exhaustFlames.length; i++) {
      const fl = this.exhaustFlames[i];
      const sx = (i === 0 ? -1 : 1) * size.x * 0.19;
      fl.position.set(sx, box.min.y + 0.20, box.max.z + 0.06);
    }

    this.frontWheelSteerGroups = [];
    this.wheelSpinMeshes = [];
    this.wiperArms = [];
    if (newTailLightMats.length > 0) this.tailLightMats = newTailLightMats;
    if (newDeformable.length > 0) this.deformableMeshes = newDeformable;

    this.glbBindings = {
      isMultiPart: false,
      primaryPaintMats,
      accentPaintMats: [],
      rimMats: [],
      origNormalMaps
    };
  }

  _buildMaterials() {
    if (this.isGhost) {
      this.bodyMat = createGhostHologramMaterial(this.shaderUniforms, '#38bdf8');
      this.trimMat = createGhostHologramMaterial(this.shaderUniforms, '#7dd3fc');
      this.carbonMat = this.trimMat;
      this.glassMat = createGhostHologramMaterial(this.shaderUniforms, '#bae6fd');
      this.tireMat = createGhostHologramMaterial(this.shaderUniforms, '#0ea5e9');
      this.rimMat = createGhostHologramMaterial(this.shaderUniforms, '#e0f2fe');
      this.chromeMat = this.rimMat;
      return;
    }

    const carbonPBR = getCarbonPBR();
    const tirePBR = getTireRubberPBR();

    this.bodyMat = new THREE.MeshPhysicalMaterial({
      map: this.bodyTexture,
      roughness: 0.18,
      metalness: 0.68,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      iridescence: 0.0,
      envMap: this.envMap,
      envMapIntensity: 0.82,
      side: THREE.DoubleSide
    });

    this.trimMat = new THREE.MeshStandardMaterial({
      color: '#13161b',
      roughness: 0.55,
      metalness: 0.25
    });

    this.carbonMat = new THREE.MeshPhysicalMaterial({
      map: carbonPBR.map,
      normalMap: carbonPBR.normalMap,
      roughnessMap: carbonPBR.roughnessMap,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughness: 0.34,
      metalness: 0.24,
      clearcoat: 0.9,
      clearcoatRoughness: 0.08,
      envMap: this.envMap,
      envMapIntensity: 0.72
    });

    this.glassMat = new THREE.MeshPhysicalMaterial({
      color: '#152230',
      transparent: true,
      opacity: 0.52,
      roughness: 0.04,
      metalness: 0.15,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      envMap: this.envMap,
      envMapIntensity: 0.95,
      side: THREE.DoubleSide
    });

    this.tireMat = new THREE.MeshStandardMaterial({
      map: tirePBR.map,
      normalMap: tirePBR.normalMap,
      roughnessMap: tirePBR.roughnessMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.92,
      metalness: 0.04
    });

    this.rimMat = new THREE.MeshPhysicalMaterial({
      color: '#343a44',
      roughness: 0.22,
      metalness: 0.88,
      clearcoat: 0.55,
      envMap: this.envMap,
      envMapIntensity: 0.95
    });

    this.chromeMat = new THREE.MeshStandardMaterial({
      color: '#cdd4df',
      roughness: 0.18,
      metalness: 0.92,
      envMap: this.envMap,
      envMapIntensity: 0.95
    });
  }

  _buildContactShadow() {
    if (this.isGhost) return;
    const shadowTex = getContactShadowTex();
    const mat = new THREE.MeshStandardMaterial({
      map: shadowTex,
      color: '#000000',
      roughness: 1.0,
      metalness: 0.0,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1
    });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(2.55, 4.9), mat);
    plane.rotation.x = -Math.PI / 2;
    plane.position.set(0, 0.025, 0);
    plane.userData.skipSSAO = true;
    this.contactShadowMesh = plane;
    this.root.add(plane);
  }

  _buildBody() {
    const p = getBodyStyleProfile(this.carDef.bodyStyle || 'coupe');
    const hw = p.width * 0.5;
    const wb = this.carDef.wheelbase || 2.64;
    const fAxle = -wb * 0.5;
    const rAxle = wb * 0.5;
    const wheelR = (this.carDef.wheelRadius || 0.34) * 1.15;

    const archLift = (z) => {
      const df = Math.abs(z - fAxle);
      if (df < wheelR) return 0.33 + Math.sqrt(Math.max(0, wheelR * wheelR - df * df));
      const dr = Math.abs(z - rAxle);
      if (dr < wheelR) return 0.33 + Math.sqrt(Math.max(0, wheelR * wheelR - dr * dr));
      return 0.19;
    };

    const archFlare = (z) => {
      const fBell = Math.exp(-Math.pow((z - fAxle) / 0.52, 2));
      const rBell = Math.exp(-Math.pow((z - rAxle) / 0.56, 2));
      return Math.max(fBell, rBell * 1.12) * p.archFlare;
    };

    const bodyHalfWAtZ = (z) => {
      const frontTaper = 1 - Math.pow(smoothstep(-1.45, -2.28, z), 1.6) * 0.16;
      const rearTaper = 1 - Math.pow(smoothstep(1.55, 2.24, z), 1.6) * 0.09;
      return hw * frontTaper * rearTaper + archFlare(z);
    };

    // Dark undertray chassis & recessed wheel well liners
    const pan = new THREE.Mesh(new THREE.BoxGeometry(p.width * 0.86, 0.14, 4.1), this.trimMat);
    pan.position.set(0, 0.24, -0.02);
    pan.castShadow = true;
    this.proceduralGroup.add(pan);

    for (const sx of [-1, 1]) {
      for (const az of [fAxle, rAxle]) {
        const liner = new THREE.Mesh(
          new THREE.CylinderGeometry(wheelR * 0.96, wheelR * 0.96, 0.34, 18, 1, false, 0, Math.PI),
          this.trimMat
        );
        liner.rotation.z = Math.PI / 2;
        liner.rotation.x = Math.PI / 2;
        liner.position.set(sx * (hw - 0.18), 0.33, az);
        this.proceduralGroup.add(liner);
      }
    }

    // 1. Sculpted Front Bumper & Curved Nose Cone (zone: 'front')
    const frontBumper = buildSculptedPanel(
      14, 6,
      (tu, tv) => {
        const angle = (tu - 0.5) * Math.PI * 0.92;
        const zBase = -1.78 - Math.cos(angle) * 0.48;
        const x = Math.sin(angle) * bodyHalfWAtZ(zBase);
        const y = (0.19 + tv * (p.noseY + 0.12 - 0.19)) + (1 - tv) * 0.02;
        const z = zBase + tv * 0.16 * Math.cos(angle);
        return { x, y, z };
      },
      'front',
      this.bodyMat
    );
    this.proceduralGroup.add(frontBumper);
    this.deformableMeshes.push(frontBumper);

    // Recessed Front Honeycomb Air Intake + Carbon Splitter
    const grille = new THREE.Mesh(new THREE.BoxGeometry(p.width * 0.62, 0.16, 0.16), this.trimMat);
    grille.position.set(0, 0.27, -2.16);
    const splitter = new THREE.Mesh(
      new THREE.CylinderGeometry(hw * 0.96, hw * 0.98, 0.035, 20, 1, false, -Math.PI * 0.5, Math.PI),
      this.carbonMat
    );
    splitter.scale.set(1, 1, 0.52);
    splitter.position.set(0, 0.175, -1.96);
    splitter.castShadow = true;
    this.proceduralGroup.add(grille, splitter);

    // Front Aero Canards (GT3 / LMP / Hypercar)
    if (p.canards) {
      const canGeo = new THREE.BoxGeometry(0.16, 0.022, 0.24);
      for (const sx of [-1, 1]) {
        const can = new THREE.Mesh(canGeo, this.carbonMat);
        can.position.set(sx * (hw * 0.88), 0.31, -2.02);
        can.rotation.z = sx * 0.18;
        can.rotation.y = sx * -0.25;
        this.proceduralGroup.add(can);
      }
    }

    // 2. Sculpted Curved Hood / Bonnet (zone: 'hood')
    const hoodMesh = buildSculptedPanel(
      14, 10,
      (tu, tv) => {
        const z = -2.12 + tv * (p.cabinZ - 0.72 - (-2.12));
        const maxW = bodyHalfWAtZ(z) * 0.96;
        const s = (tu - 0.5) * 2;
        const x = s * maxW;
        const crown = (1 - s * s) * 0.065;
        const slope = smoothstep(-2.12, p.cabinZ - 0.72, z);
        const yBase = p.noseY + 0.04 + (p.cowlY - p.noseY - 0.04) * Math.pow(slope, 0.82);
        const ventDip = (Math.abs(s) < 0.26 && tv > 0.35 && tv < 0.68) ? -0.018 : 0;
        return { x, y: yBase + crown + ventDip, z };
      },
      'hood',
      this.bodyMat
    );
    this.proceduralGroup.add(hoodMesh);
    this.deformableMeshes.push(hoodMesh);

    // 3. Sculpted Left & Right Body Flanks with Wheel-Arch Cutouts & Side Intakes (zones: 'left', 'right')
    for (const sideSign of [-1, 1]) {
      const flank = buildSculptedPanel(
        22, 7,
        (tu, tv) => {
          const z = -1.92 + tu * 3.96;
          const yLow = archLift(z);
          const yHigh = z < p.cabinZ - 0.6
            ? p.noseY + 0.05 + (p.beltY - p.noseY - 0.05) * smoothstep(-2.0, p.cabinZ - 0.6, z)
            : p.beltY + Math.sin(smoothstep(0.6, 1.9, z) * Math.PI) * 0.045;
          const y = yLow + tv * (yHigh - yLow);
          const tumble = Math.sin(tv * Math.PI) * 0.065 - Math.pow(tv, 2) * 0.075;
          const doorIntake = (p.midEngine && z > 0.18 && z < 0.92 && tv > 0.2 && tv < 0.82) ? -0.06 : 0;
          const x = sideSign * (bodyHalfWAtZ(z) + tumble + doorIntake);
          return { x, y, z };
        },
        sideSign < 0 ? 'left' : 'right',
        this.bodyMat,
        sideSign < 0
      );
      this.proceduralGroup.add(flank);
      this.deformableMeshes.push(flank);

      // Carbon Side-Skirt Aero Blade
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.035, wb - wheelR * 1.9), this.carbonMat);
      skirt.position.set(sideSign * (hw + 0.03), 0.185, 0);
      skirt.castShadow = true;
      this.proceduralGroup.add(skirt);
    }

    // 4. Sculpted Rear Haunches, Kamm-Tail & Engine Deck (zone: 'rear')
    const rearDeck = buildSculptedPanel(
      14, 8,
      (tu, tv) => {
        const zStart = p.cabinZ + 0.82;
        const z = zStart + tv * (2.16 - zStart);
        const s = (tu - 0.5) * 2;
        const maxW = bodyHalfWAtZ(z) * 0.96;
        const x = s * maxW;
        const haunch = Math.exp(-Math.pow((Math.abs(s) - 0.72) / 0.24, 2)) * 0.045;
        const drop = smoothstep(zStart, 2.16, z);
        const y = p.beltY + 0.03 - drop * 0.06 + haunch + (1 - s * s) * 0.025;
        return { x, y, z };
      },
      'rear',
      this.bodyMat
    );
    const rearBumper = buildSculptedPanel(
      14, 6,
      (tu, tv) => {
        const angle = (tu - 0.5) * Math.PI * 0.88;
        const zBase = 1.88 + Math.cos(angle) * 0.34;
        const x = Math.sin(angle) * bodyHalfWAtZ(zBase);
        const y = 0.25 + tv * (p.beltY - 0.04 - 0.25);
        return { x, y, z: zBase - tv * 0.06 };
      },
      'rear',
      this.bodyMat,
      true
    );
    this.proceduralGroup.add(rearDeck, rearBumper);
    this.deformableMeshes.push(rearDeck, rearBumper);

    // Mid-engine transparent glass louvers & metallic intake runners
    if (p.midEngine) {
      const engCover = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 0.92), this.glassMat);
      engCover.rotation.x = -Math.PI / 2 + 0.04;
      engCover.position.set(0, p.beltY + 0.045, p.cabinZ + 1.32);
      engCover.userData.skipSSAO = true;
      this.proceduralGroup.add(engCover);

      const manifoldMat = new THREE.MeshStandardMaterial({ color: '#9aa4b2', metalness: 0.85, roughness: 0.25 });
      for (const sx of [-0.14, 0.14]) {
        const plenum = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.07, 0.65), manifoldMat);
        plenum.position.set(sx, p.beltY - 0.02, p.cabinZ + 1.32);
        this.proceduralGroup.add(plenum);
      }
    }

    // 5-Strake Carbon Rear Diffuser
    const diffBase = new THREE.Mesh(new THREE.BoxGeometry(p.width * 0.78, 0.13, 0.28), this.carbonMat);
    diffBase.position.set(0, 0.22, 2.12);
    this.proceduralGroup.add(diffBase);
    for (let f = -2; f <= 2; f++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.16, 0.34), this.carbonMat);
      fin.position.set(f * 0.28, 0.22, 2.13);
      this.proceduralGroup.add(fin);
    }

    // 5. Smooth Teardrop Cabin Greenhouse (Roof + Curved Glass + Slim Pillars)
    this.roofGroup = new THREE.Group();
    const roofW = p.roofW;
    const cabinH = p.roofY - p.beltY;

    // Crowned Roof Panel
    const roofMesh = buildSculptedPanel(
      10, 6,
      (tu, tv) => {
        const s = (tu - 0.5) * 2;
        const z = (p.cabinZ - 0.28) + tv * 1.04;
        const wAtZ = roofW * 0.5 * (1 - Math.abs(tv - 0.45) * 0.12);
        const x = s * wAtZ;
        const crownY = p.roofY + (1 - s * s) * 0.045 - Math.pow(tv - 0.4, 2) * 0.05;
        return { x, y: crownY, z };
      },
      'hood',
      this.bodyMat
    );
    this.roofGroup.add(roofMesh);

    if (p.roofScoop) {
      const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.11, 0.55), this.carbonMat);
      scoop.position.set(0, p.roofY + 0.06, p.cabinZ + 0.15);
      this.roofGroup.add(scoop);
    }

    if (p.sharkFin) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.24, 1.05), this.carbonMat);
      fin.position.set(0, p.roofY - 0.02, p.cabinZ + 1.05);
      fin.rotation.x = 0.14;
      this.roofGroup.add(fin);
    }

    // Slim Contoured A & C Pillars
    const pillarGeo = new THREE.CylinderGeometry(0.032, 0.042, cabinH * 1.45, 8);
    for (const sx of [-1, 1]) {
      const aPillar = new THREE.Mesh(pillarGeo, this.trimMat);
      aPillar.position.set(sx * (roofW * 0.56), p.beltY + cabinH * 0.52, p.cabinZ - 0.55);
      aPillar.rotation.x = 0.78;
      aPillar.rotation.z = sx * 0.18;
      this.roofGroup.add(aPillar);

      const cPillar = new THREE.Mesh(pillarGeo, this.trimMat);
      cPillar.position.set(sx * (roofW * 0.56), p.beltY + cabinH * 0.48, p.cabinZ + 0.84);
      cPillar.rotation.x = -0.85;
      cPillar.rotation.z = sx * 0.16;
      this.roofGroup.add(cPillar);
    }

    // Side Quarter Glass
    for (const sx of [-1, 1]) {
      const sideGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.95, cabinH * 0.78), this.glassMat);
      sideGlass.position.set(sx * (hw * 0.80), p.beltY + cabinH * 0.46, p.cabinZ + 0.16);
      sideGlass.rotation.y = sx * Math.PI / 2;
      sideGlass.rotation.x = sx * -0.26;
      sideGlass.userData.skipSSAO = true;
      this.roofGroup.add(sideGlass);
    }

    // Curved Wrap-Around Windshield
    const windshieldMat = this.windshieldDropTex
      ? new THREE.MeshPhysicalMaterial({
          color: '#1b2b3a',
          map: this.windshieldDropTex,
          transparent: true,
          opacity: 0.46,
          roughness: 0.04,
          clearcoat: 1.0,
          side: THREE.DoubleSide
        })
      : this.glassMat;
    this.windshieldMesh = buildSculptedPanel(
      10, 4,
      (tu, tv) => {
        const s = (tu - 0.5) * 2;
        const z = (p.cabinZ - 0.82) + tv * 0.58;
        const w = (hw * 0.74) * (1 - tv * 0.18);
        const x = s * w;
        const y = p.cowlY + 0.02 + tv * (p.roofY - p.cowlY - 0.01);
        const curveZ = -Math.cos(s * 0.7) * 0.06 + 0.06;
        return { x, y, z: z + curveZ };
      },
      'hood',
      windshieldMat
    );
    this.windshieldMesh.userData.deformable = false;
    this.windshieldMesh.userData.skipSSAO = true;
    this.roofGroup.add(this.windshieldMesh);

    // Windshield Crack Overlay (heavy front impact)
    this.crackMat = new THREE.MeshStandardMaterial({
      color: '#e2e8f0',
      emissive: '#cbd5e1',
      emissiveIntensity: 0.35,
      roughness: 0.25,
      transparent: true,
      opacity: 0.0,
      wireframe: true
    });
    this.crackMesh = new THREE.Mesh(new THREE.PlaneGeometry(roofW * 0.9, 0.72, 5, 4), this.crackMat);
    this.crackMesh.position.set(0, p.cowlY + cabinH * 0.5, p.cabinZ - 0.54);
    this.crackMesh.rotation.x = 0.82;
    this.crackMesh.userData.skipSSAO = true;
    this.crackMesh.visible = false;
    this.chassisGroup.add(this.crackMesh);

    // Dual Windshield Wipers
    if (!this.isGhost) {
      const wiperGeo = new THREE.BoxGeometry(0.46, 0.022, 0.025);
      for (let w = 0; w < 2; w++) {
        const pivot = new THREE.Group();
        pivot.position.set(w === 0 ? -0.32 : 0.14, p.cowlY + 0.04, p.cabinZ - 0.82);
        pivot.rotation.x = 0.82;
        const blade = new THREE.Mesh(wiperGeo, this.trimMat);
        blade.position.set(0.21, 0, 0.02);
        pivot.add(blade);
        this.roofGroup.add(pivot);
        this.wiperArms.push(pivot);
      }
    }

    // Fastback Rear Glass
    const rearGlass = new THREE.Mesh(new THREE.PlaneGeometry(roofW * 0.92, 0.78), this.glassMat);
    rearGlass.position.set(0, p.beltY + cabinH * 0.54, p.cabinZ + 0.86);
    rearGlass.rotation.x = -0.88;
    rearGlass.userData.skipSSAO = true;
    this.roofGroup.add(rearGlass);

    this.proceduralGroup.add(this.roofGroup);

    // 6. Sculpted Adjustable Carbon Rear Wing (tilts live with tuning.aeroRear!)
    this.rearWingGroup = new THREE.Group();
    this.rearWingGroup.position.set(0, p.wingY, 2.02);
    const pylonH = Math.max(0.14, p.wingY - p.beltY);
    const pylonGeo = new THREE.BoxGeometry(0.04, pylonH, 0.18);
    for (const sx of [-0.52, 0.52]) {
      const pylon = new THREE.Mesh(pylonGeo, this.carbonMat);
      pylon.position.set(sx, -pylonH * 0.5, p.swanWing ? 0.06 : 0);
      if (p.swanWing) pylon.rotation.x = -0.22;
      this.rearWingGroup.add(pylon);
    }

    this.wingBlade = buildSculptedPanel(
      12, 3,
      (tu, tv) => {
        const s = (tu - 0.5) * 2;
        const x = s * p.wingW * 0.5;
        const z = (tv - 0.5) * 0.34;
        const camber = Math.sin(tv * Math.PI) * 0.025 + Math.pow(s, 2) * 0.02;
        return { x, y: camber, z };
      },
      'rear',
      this.carbonMat
    );
    this.wingBlade.userData.deformable = false;

    const epGeo = new THREE.BoxGeometry(0.028, 0.24, 0.42);
    for (const sx of [-1, 1]) {
      const ep = new THREE.Mesh(epGeo, this.bodyMat);
      ep.position.set(sx * p.wingW * 0.5, -0.02, 0);
      this.rearWingGroup.add(ep);
    }
    this.rearWingGroup.add(this.wingBlade);
    this.proceduralGroup.add(this.rearWingGroup);
  }

  _buildCockpit() {
    if (this.isGhost) return;

    const p = getBodyStyleProfile(this.carDef.bodyStyle || 'coupe');

    // Carbon Dashboard Binnacle
    const dash = new THREE.Mesh(new THREE.BoxGeometry(p.roofW * 1.05, 0.26, 0.46), this.carbonMat);
    dash.position.set(0, p.cowlY - 0.04, p.cabinZ - 0.56);
    this.proceduralGroup.add(dash);

    // Digital Telemetry OLED Cluster (kept accessible in cockpitHudGroup)
    const dashScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.30, 0.15),
      new THREE.MeshStandardMaterial({
        map: this.dashTexture,
        emissive: '#ffffff',
        emissiveMap: this.dashTexture,
        emissiveIntensity: 1.15,
        roughness: 0.22,
        metalness: 0.08
      })
    );
    dashScreen.position.set(-0.28, p.cowlY + 0.09, p.cabinZ - 0.32);
    dashScreen.rotation.x = -0.22;
    this.cockpitHudGroup.add(dashScreen);

    // Alcantara Flat-Bottom Motorsport Steering Wheel + Red 12-o'clock Band
    this.steeringWheelGroup = new THREE.Group();
    this.steeringWheelGroup.position.set(-0.28, p.cowlY + 0.06, p.cabinZ - 0.16);
    this.steeringWheelGroup.rotation.x = -0.30;

    const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.017, 10, 28), this.trimMat);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.032, 14), this.carbonMat);
    hub.rotation.x = Math.PI / 2;
    const topMarker = new THREE.Mesh(
      new THREE.BoxGeometry(0.024, 0.038, 0.042),
      new THREE.MeshStandardMaterial({ color: '#e11d2a', roughness: 0.42, metalness: 0.1 })
    );
    topMarker.position.set(0, 0.145, 0);
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.028, 0.016), this.carbonMat);
    this.steeringWheelGroup.add(wheelRim, hub, topMarker, spoke);
    this.proceduralGroup.add(this.steeringWheelGroup);

    // Bucket Racing Seat
    const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.68, 0.1), this.trimMat);
    seatBack.position.set(-0.28, p.cowlY + 0.06, p.cabinZ + 0.36);
    seatBack.rotation.x = 0.18;
    this.proceduralGroup.add(seatBack);

    // Working Center Rearview Mirror + Aerodynamic Wing Mirrors
    const mirrorMat = this.mirrorTexture
      ? new THREE.MeshStandardMaterial({
          map: this.mirrorTexture,
          emissive: '#ffffff',
          emissiveMap: this.mirrorTexture,
          emissiveIntensity: 0.95,
          roughness: 0.04,
          metalness: 0.85
        })
      : new THREE.MeshStandardMaterial({ color: '#94a3b8', metalness: 0.96, roughness: 0.04 });

    const centerHousing = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.072, 0.04), this.trimMat);
    centerHousing.position.set(0, p.roofY - 0.08, p.cabinZ - 0.36);
    const centerGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.23, 0.058), mirrorMat);
    centerGlass.position.set(0, 0, 0.022);
    centerHousing.add(centerGlass);
    this.cockpitHudGroup.add(centerHousing);

    for (const sx of [-1, 1]) {
      const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.028, 0.05), this.carbonMat);
      stalk.position.set(sx * (p.width * 0.48), p.beltY + 0.03, p.cabinZ - 0.46);
      stalk.rotation.z = sx * 0.25;
      this.proceduralGroup.add(stalk);

      const wingH = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.085, 0.11), this.bodyMat);
      wingH.position.set(sx * (p.width * 0.54), p.beltY + 0.06, p.cabinZ - 0.44);
      const wingGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.068), mirrorMat);
      wingGlass.position.set(0, 0, 0.057);
      wingH.add(wingGlass);
      this.proceduralGroup.add(wingH);
    }
  }

  _buildWheels() {
    const r = this.carDef.wheelRadius || 0.34;
    const hw = (this.carDef.trackWidth || 1.72) * 0.52;
    const fz = -(this.carDef.wheelbase || 2.64) * 0.5;
    const rz = (this.carDef.wheelbase || 2.64) * 0.5;

    const coords = [
      { x: -hw, z: fz, front: true },
      { x: hw, z: fz, front: true },
      { x: -hw, z: rz, front: false },
      { x: hw, z: rz, front: false }
    ];

    // Rounded sports-tire cross-section using LatheGeometry
    const wHalf = 0.145;
    const rimR = r * 0.71;
    const tireProfile = [
      new THREE.Vector2(rimR, -wHalf * 0.88),
      new THREE.Vector2(r * 0.90, -wHalf),
      new THREE.Vector2(r * 0.985, -wHalf * 0.82),
      new THREE.Vector2(r, 0),
      new THREE.Vector2(r * 0.985, wHalf * 0.82),
      new THREE.Vector2(r * 0.90, wHalf),
      new THREE.Vector2(rimR, wHalf * 0.88)
    ];
    const tireGeo = new THREE.LatheGeometry(tireProfile, 28);
    tireGeo.rotateZ(Math.PI / 2);

    // Recessed concave barrel rim
    const barrelGeo = new THREE.CylinderGeometry(rimR, rimR, wHalf * 1.65, 24, 1, true);
    barrelGeo.rotateZ(Math.PI / 2);

    const rotorTex = !this.isGhost ? getBrakeRotorTex() : null;
    const discGeo = new THREE.CylinderGeometry(r * 0.62, r * 0.62, 0.042, 22);
    discGeo.rotateZ(Math.PI / 2);

    const ringGeo = new THREE.TorusGeometry(r * 0.84, 0.008, 6, 28);
    ringGeo.rotateY(Math.PI / 2);

    for (const c of coords) {
      const steerGroup = new THREE.Group();
      steerGroup.position.set(c.x, r, c.z);

      const spinGroup = new THREE.Group();
      const tire = new THREE.Mesh(tireGeo, this.tireMat);
      tire.castShadow = true;
      spinGroup.add(tire);

      const barrel = new THREE.Mesh(barrelGeo, this.rimMat);
      spinGroup.add(barrel);

      // Colored tire compound sidewall stripe
      if (!this.isGhost) {
        const ringMat = new THREE.MeshStandardMaterial({
          color: '#f59e0b',
          emissive: new THREE.Color('#f59e0b'),
          emissiveIntensity: 0.22,
          roughness: 0.52,
          metalness: 0.08
        });
        this.compoundRingMats.push(ringMat);
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.position.x = Math.sign(c.x) * (wHalf * 0.93);
        spinGroup.add(ring);
      }

      const discMat = new THREE.MeshStandardMaterial({
        map: rotorTex,
        color: '#98a0ab',
        metalness: 0.85,
        roughness: 0.25,
        emissive: new THREE.Color('#ff3d00'),
        emissiveIntensity: 0.0
      });
      this.brakeDiscMats.push(discMat);
      const disc = new THREE.Mesh(discGeo, discMat);
      spinGroup.add(disc);

      // Spoke holder rebuilt on wheelStyle change
      const spokeHolder = new THREE.Group();
      spokeHolder.userData.sideSign = Math.sign(c.x);
      spokeHolder.userData.radius = r;
      spinGroup.add(spokeHolder);

      steerGroup.add(spinGroup);

      // 6-Piston Monoblock Brake Caliper
      if (!this.isGhost) {
        const calMat = new THREE.MeshStandardMaterial({ color: '#e11d2a', roughness: 0.28, metalness: 0.5 });
        this.caliperMats.push(calMat);
        const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.16, 0.11), calMat);
        caliper.position.set(Math.sign(c.x) * 0.055, 0.04, c.front ? 0.13 : -0.13);
        steerGroup.add(caliper);
      }

      this.proceduralGroup.add(steerGroup);
      this.wheels.push({ steerGroup, spinGroup, spokeHolder, radius: r });
      this.wheelSpinMeshes.push(spinGroup);
      if (c.front) this.frontWheelSteerGroups.push(steerGroup);
    }
  }

  setTireCompoundColor(colorHex) {
    if (!colorHex) return;
    for (const rm of this.compoundRingMats) {
      rm.color.set(colorHex);
      if (rm.emissive) rm.emissive.set(colorHex);
    }
  }

  _rebuildWheelSpokes(styleId) {
    for (const w of this.wheels) {
      const holder = w.spokeHolder;
      while (holder.children.length > 0) {
        const ch = holder.children.pop();
        if (ch.geometry) ch.geometry.dispose();
      }
      const r = holder.userData.radius * 0.71;
      const sx = holder.userData.sideSign;
      const outerX = sx * 0.128;
      const innerX = sx * 0.065;

      const lip = new THREE.Mesh(new THREE.TorusGeometry(r, 0.022, 10, 26), this.chromeMat);
      lip.rotation.y = Math.PI / 2;
      lip.position.x = outerX;
      holder.add(lip);

      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.04, 14), this.chromeMat);
      cap.rotation.z = Math.PI / 2;
      cap.position.x = innerX + sx * 0.045;
      holder.add(cap);

      if (styleId === 'aero-turbofan') {
        const fan = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.94, r * 0.94, 0.025, 22), this.rimMat);
        fan.rotation.z = Math.PI / 2;
        fan.position.x = outerX - sx * 0.01;
        holder.add(fan);
      } else {
        const count = styleId === 'gt3-ten-spoke' ? 10 : styleId === 'mesh-deep' ? 8 : styleId === 'forged-y' ? 5 : 5;
        const spokeGeo = new THREE.BoxGeometry(0.024, r * 0.94, styleId === 'gt3-ten-spoke' ? 0.024 : 0.038);
        for (let i = 0; i < count; i++) {
          const ang = (i / count) * Math.PI * 2;
          if (styleId === 'forged-y') {
            for (const fork of [-0.18, 0.18]) {
              const sp = new THREE.Mesh(spokeGeo, this.rimMat);
              sp.position.set(
                (outerX + innerX) * 0.5,
                Math.sin(ang + fork * 0.5) * r * 0.48,
                Math.cos(ang + fork * 0.5) * r * 0.48
              );
              sp.rotation.x = -ang - fork * 0.5 + Math.PI / 2;
              sp.rotation.z = sx * -0.18;
              holder.add(sp);
            }
          } else {
            const sp = new THREE.Mesh(spokeGeo, this.rimMat);
            sp.position.set(
              (outerX + innerX) * 0.5,
              Math.sin(ang) * r * 0.48,
              Math.cos(ang) * r * 0.48
            );
            sp.rotation.x = -ang + Math.PI / 2;
            sp.rotation.z = sx * -0.16;
            holder.add(sp);
          }
        }
      }
    }
  }

  _buildLightsAndExhaust() {
    if (this.isGhost) return;

    const p = getBodyStyleProfile(this.carDef.bodyStyle || 'coupe');

    // HDR Blooming LED Projector Headlights + DRL Blades
    const headMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      emissive: new THREE.Color('#eef6ff'),
      emissiveIntensity: 3.4,
      toneMapped: false
    });
    for (const sx of [-1, 1]) {
      const drl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.045, 0.08), headMat);
      drl.position.set(sx * (p.width * 0.34), p.noseY + 0.14, -2.14);
      drl.rotation.y = sx * -0.26;
      drl.rotation.z = sx * 0.12;
      this.proceduralGroup.add(drl);
    }

    // Wrap-Around Full-Width OLED Taillight Blades (HDR Emissive)
    for (const sx of [-1, 1]) {
      const tm = new THREE.MeshStandardMaterial({
        color: '#880814',
        emissive: new THREE.Color('#ff1424'),
        emissiveIntensity: 1.9,
        toneMapped: false
      });
      this.tailLightMats.push(tm);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.06, 0.08), tm);
      tl.position.set(sx * (p.width * 0.30), p.beltY - 0.14, 2.18);
      tl.rotation.y = sx * 0.12;
      this.proceduralGroup.add(tl);
    }

    // Center Rain / Brake Strip
    const centerBarMat = new THREE.MeshStandardMaterial({
      color: '#7f1d1d',
      emissive: new THREE.Color('#ff1424'),
      emissiveIntensity: 1.4,
      toneMapped: false
    });
    this.tailLightMats.push(centerBarMat);
    const centerBar = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.028, 0.06), centerBarMat);
    centerBar.position.set(0, p.beltY - 0.14, 2.21);
    this.proceduralGroup.add(centerBar);

    // Quad Titanium Exhaust Pipes + Flame Cones
    const pipeGeo = new THREE.CylinderGeometry(0.048, 0.048, 0.18, 12);
    pipeGeo.rotateX(Math.PI / 2);
    const flameGeo = new THREE.ConeGeometry(0.055, 0.38, 10);
    flameGeo.rotateX(Math.PI / 2);
    const flameMat = createExhaustFlameMaterial(this.shaderUniforms);

    const offsets = p.midEngine ? [-0.14, -0.05, 0.05, 0.14] : [-0.46, -0.35, 0.35, 0.46];
    for (const ox of offsets) {
      const pipe = new THREE.Mesh(pipeGeo, this.chromeMat);
      pipe.position.set(ox, 0.24, 2.22);
      this.proceduralGroup.add(pipe);
    }
    for (const fx of [offsets[0], offsets[3]]) {
      const flame = new THREE.Mesh(flameGeo, flameMat);
      flame.position.set(fx, 0.24, 2.42);
      flame.visible = false;
      flame.userData.skipSSAO = true;
      this.flameGroup.add(flame);
      this.exhaustFlames.push(flame);
    }
  }

  applyCustomization(custom = {}) {
    if (this.isGhost) return;
    this.customization = { ...this.customization, ...custom };
    const finish = PAINT_FINISHES.find((f) => f.id === custom.paintFinish) || PAINT_FINISHES[1];
    const carbonPBR = getCarbonPBR();

    this.bodyMat.roughness = finish.roughness;
    this.bodyMat.metalness = finish.metalness;
    this.bodyMat.clearcoat = finish.clearcoat;
    this.bodyMat.clearcoatRoughness = Math.max(0.03, finish.clearcoatRoughness * 0.7);
    this.bodyMat.iridescence = finish.iridescence || 0;
    if (finish.carbonWeave) {
      this.bodyMat.normalMap = carbonPBR.normalMap;
      this.bodyMat.normalScale.set(0.55, 0.55);
    } else if (finish.flakeStrength) {
      this.bodyMat.normalMap = getMetallicFlakeNormalTex();
      this.bodyMat.normalScale.set(finish.flakeStrength * 0.65, finish.flakeStrength * 0.65);
    } else {
      this.bodyMat.normalMap = null;
      this.bodyMat.normalScale.set(0, 0);
    }
    this.bodyMat.needsUpdate = true;

    this.rimMat.color.set(custom.wheelColor || '#2a2f38');
    for (const cm of this.caliperMats) {
      cm.color.set(custom.caliperColor || '#e11d2a');
    }

    const aeroR = custom.tuning?.aeroRear ?? 55;
    if (this.wingBlade) {
      this.wingBlade.rotation.x = -(0.04 + (aeroR / 100) * 0.22);
    }

    if (this.glbLoaded && this.glbBindings) {
      const b = this.glbBindings;
      const customColor = (custom.primaryColor || this.carDef.defaultColor || '#c81d25').toLowerCase();
      const defaultColor = (this.carDef.defaultColor || '').toLowerCase();
      for (const pm of b.primaryPaintMats) {
        if ('roughness' in pm) pm.roughness = finish.roughness;
        if ('metalness' in pm) pm.metalness = b.isMultiPart ? Math.max(0.15, finish.metalness) : Math.min(0.85, finish.metalness + 0.15);
        if ('clearcoat' in pm) pm.clearcoat = finish.clearcoat;
        if ('clearcoatRoughness' in pm) pm.clearcoatRoughness = Math.max(0.03, finish.clearcoatRoughness * 0.7);
        if ('iridescence' in pm) pm.iridescence = finish.iridescence || 0;
        if (b.isMultiPart) {
          pm.color.set(custom.primaryColor || this.carDef.defaultColor);
          if (finish.carbonWeave) {
            pm.normalMap = carbonPBR.normalMap;
            pm.normalScale?.set(0.55, 0.55);
          } else if (finish.flakeStrength) {
            pm.normalMap = getMetallicFlakeNormalTex();
            pm.normalScale?.set(finish.flakeStrength * 0.65, finish.flakeStrength * 0.65);
          } else {
            pm.normalMap = b.origNormalMaps.get(pm) || null;
          }
        } else {
          if (finish.carbonWeave) {
            pm.color.set('#30353e');
          } else if (customColor && defaultColor && customColor !== defaultColor) {
            pm.color.set('#ffffff').lerp(new THREE.Color(custom.primaryColor), 0.72);
          } else {
            pm.color.set('#ffffff');
          }
        }
        pm.needsUpdate = true;
      }
      for (const am of b.accentPaintMats) {
        am.color?.set(custom.accentColor || this.carDef.accentColor || '#ffffff');
      }
      for (const rm of b.rimMats) {
        rm.color?.set(custom.wheelColor || '#2a2f38');
      }
    }

    this._rebuildWheelSpokes(custom.wheelStyle || 'five-spoke');
    this._redrawLivery(custom, finish);
  }

  _redrawLivery(custom, finish) {
    const ctx = this.liveryCtx;
    const W = 512;
    const H = 512;
    const primary = custom.primaryColor || this.carDef.defaultColor || '#c81d25';
    const accent = custom.accentColor || this.carDef.accentColor || '#ffffff';
    const livery = custom.livery || 'clean';
    const num = String(custom.raceNumber || '07').slice(0, 2);

    if (finish.carbonWeave) {
      const carbonPBR = getCarbonPBR();
      const img = carbonPBR.map?.image;
      if (img && img.complete && img.naturalWidth > 0) {
        const pat = ctx.createPattern(img, 'repeat');
        ctx.fillStyle = pat || '#161920';
        ctx.fillRect(0, 0, W, H);
      } else {
        ctx.fillStyle = '#161920';
        ctx.fillRect(0, 0, W, H);
        carbonPBR.ready?.then(() => {
          if (!this._disposed && this.customization?.paintFinish === 'carbon') {
            this._redrawLivery(this.customization, finish);
          }
        });
      }
    } else {
      ctx.fillStyle = primary;
      ctx.fillRect(0, 0, W, H);
    }

    if (livery === 'twin-stripe') {
      ctx.fillStyle = accent;
      ctx.fillRect(214, 0, 32, H);
      ctx.fillRect(266, 0, 32, H);
    } else if (livery === 'offset-racing') {
      ctx.fillStyle = accent;
      ctx.fillRect(160, 0, 52, H);
      ctx.fillStyle = '#111827';
      ctx.fillRect(216, 0, 12, H);
    } else if (livery === 'aero-slash') {
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.moveTo(0, 360);
      ctx.lineTo(W, 130);
      ctx.lineTo(W, 240);
      ctx.lineTo(0, 470);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#111827';
      ctx.fillRect(0, 42, W, 22);
    } else if (livery === 'apex-camo') {
      ctx.fillStyle = accent;
      for (let i = 0; i < 24; i++) {
        ctx.save();
        ctx.translate((i * 97) % W, (i * 151) % H);
        ctx.rotate((i * 0.6) % Math.PI);
        ctx.globalAlpha = 0.35;
        ctx.fillRect(-45, -16, 90, 32);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    } else if (livery === 'endurance-number') {
      ctx.fillStyle = accent;
      ctx.fillRect(0, 405, W, 38);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(196, 196, 120, 120);
      ctx.strokeStyle = '#111827';
      ctx.lineWidth = 6;
      ctx.strokeRect(196, 196, 120, 120);
      ctx.fillStyle = '#111827';
      ctx.font = 'bold 64px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(num, 256, 258);
    }

    this.compositeTexture();
  }

  compositeTexture() {
    this.bodyCtx.clearRect(0, 0, 512, 512);
    this.bodyCtx.drawImage(this.liveryCanvas, 0, 0);
    this.bodyCtx.drawImage(this.damageCanvas, 0, 0);
    this.bodyTexture.needsUpdate = true;
  }

  updateDash(rpm, gear, speedKmh, engineMap = 2) {
    if (this.isGhost) return;
    const ctx = this.dashCtx;
    ctx.fillStyle = '#07090d';
    ctx.fillRect(0, 0, 512, 256);

    const ratio = Math.min(1, rpm / Math.max(4000, this.carDef.maxRpm));
    const leds = 16;
    for (let i = 0; i < leds; i++) {
      const lit = ratio >= (i + 1) / leds;
      ctx.fillStyle = !lit ? '#19202b' : i > 12 ? '#ef4444' : i > 8 ? '#f59e0b' : '#22c55e';
      ctx.fillRect(24 + i * 29.5, 20, 22, 18);
    }

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 92px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(String(Math.round(speedKmh)).padStart(3, ' '), 30, 162);
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText('KM/H', 34, 206);

    ctx.fillStyle = '#d4a64a';
    ctx.font = 'bold 104px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(gear === 0 ? 'R' : String(gear), 472, 168);

    ctx.fillStyle = engineMap === 3 ? '#ef4444' : engineMap === 1 ? '#22c55e' : '#38bdf8';
    ctx.font = 'bold 26px monospace';
    ctx.fillText(`MAP ${engineMap}`, 472, 214);

    this.dashTexture.needsUpdate = true;
  }

  updateVisualState({
    steer = 0,
    wheelSpinDelta = 0,
    pitch = 0,
    roll = 0,
    brakeIntensity = 0,
    flameVisible = false,
    wiperAngle = 0,
    rpm = 1000,
    gear = 1,
    speedKmh = 0,
    engineMap = 2,
    cockpitView = false
  }) {
    this.chassisGroup.rotation.x = pitch;
    this.chassisGroup.rotation.z = roll;
    if (this.shaderUniforms?.uTime) {
      this.shaderUniforms.uTime.value += 0.016;
    }

    for (const fg of this.frontWheelSteerGroups) {
      fg.rotation.y = steer * 0.48;
    }
    for (const ws of this.wheelSpinMeshes) {
      ws.rotation.x -= wheelSpinDelta;
    }

    if (this.steeringWheelGroup) {
      this.steeringWheelGroup.rotation.z = steer * 1.9;
    }

    for (const bm of this.brakeDiscMats) {
      bm.emissiveIntensity = brakeIntensity * (speedKmh > 65 ? 3.8 : 0.35);
    }
    for (const tm of this.tailLightMats) {
      tm.emissiveIntensity = 1.6 + brakeIntensity * 4.0;
    }
    for (const fl of this.exhaustFlames) {
      fl.visible = flameVisible;
      if (flameVisible) fl.scale.setScalar(0.85 + Math.random() * 0.45);
    }

    for (const arm of this.wiperArms) {
      arm.rotation.z = arm.userData.glbWiper ? wiperAngle * 0.25 : wiperAngle;
    }

    if (this.cockpitHudGroup) {
      this.cockpitHudGroup.visible = !this.glbLoaded || !!cockpitView;
    }

    if (cockpitView) {
      this.updateDash(rpm, gear, speedKmh, engineMap);
    }
  }

  dispose() {
    this._disposed = true;
    this.bodyTexture.dispose();
    this.dashTexture.dispose();
    this.root.traverse((obj) => {
      if (obj.geometry) {
        let inGlb = false;
        let p = obj;
        while (p) {
          if (p === this.glbGroup) {
            inGlb = true;
            break;
          }
          p = p.parent;
        }
        if (!inGlb || obj.userData?.clonedGeometry) {
          obj.geometry.dispose();
        }
      }
      if (obj.material) {
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      }
    });
  }
}
