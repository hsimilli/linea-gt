import * as THREE from 'three';
import {
  getAsphaltPBR,
  getCurbPBR,
  getTerrainPBR,
  getConcreteWallPBR,
  getRockCliffPBR,
  getFoliageCanopyPBR,
  getBuildingFacadePBR,
  getSponsorBoardTex,
  getGrandstandCrowdTex
} from './textures.js';
import {
  createWaterShaderMaterial,
  applyWindFoliageShader,
  createRacingLineEnergyMaterial
} from './shaders.js';
import { loadGLB, extractInstancedParts } from './assetManager.js';

const WORLD_UP = new THREE.Vector3(0, 1, 0);

function wrapS(s) {
  let v = s % 1;
  if (v < 0) v += 1;
  return v;
}

export function shortestDeltaS(a, b) {
  let d = wrapS(b) - wrapS(a);
  if (d > 0.5) d -= 1;
  if (d < -0.5) d += 1;
  return d;
}

export function isSInRange(s, startS, endS) {
  const sn = wrapS(s);
  const a = wrapS(startS);
  const b = wrapS(endS);
  if (a <= b) return sn >= a && sn <= b;
  return sn >= a || sn <= b;
}

export class TrackSpline {
  constructor(circuitDef, sampleCount = 520) {
    this.circuit = circuitDef;
    this.sampleCount = sampleCount;

    const controlPts = circuitDef.points.map((p) => new THREE.Vector3(p.x, p.y, p.z));
    this.curve = new THREE.CatmullRomCurve3(controlPts, true, 'centripetal', 0.5);
    this.totalLength = this.curve.getLength();

    const nCtrl = circuitDef.points.length;
    this.frames = [];
    for (let i = 0; i < sampleCount; i++) {
      const s = i / sampleCount;
      const pos = this.curve.getPointAt(s);
      const tangent = this.curve.getTangentAt(s).normalize();

      const ctrlF = s * nCtrl;
      const c0 = Math.floor(ctrlF) % nCtrl;
      const c1 = (c0 + 1) % nCtrl;
      const t = ctrlF - Math.floor(ctrlF);
      const smoothT = t * t * (3 - 2 * t);
      const p0 = circuitDef.points[c0];
      const p1 = circuitDef.points[c1];
      const width = (p0.width || 15) * (1 - smoothT) + (p1.width || 15) * smoothT;
      const bank = (p0.bank || 0) * (1 - smoothT) + (p1.bank || 0) * smoothT;

      const flatRight = new THREE.Vector3().crossVectors(tangent, WORLD_UP);
      if (flatRight.lengthSq() < 1e-6) flatRight.set(1, 0, 0);
      flatRight.normalize();
      const flatUp = new THREE.Vector3().crossVectors(flatRight, tangent).normalize();

      const cosB = Math.cos(bank);
      const sinB = Math.sin(bank);
      const right = flatRight.clone().multiplyScalar(cosB).addScaledVector(flatUp, -sinB).normalize();
      const up = flatUp.clone().multiplyScalar(cosB).addScaledVector(flatRight, sinB).normalize();

      const isPitZone = isSInRange(s, circuitDef.pitStartS, circuitDef.pitEndS);

      this.frames.push({
        idx: i, s, dist: s * this.totalLength,
        pos, tangent, right, up, width, bank, curvature: 0, isPitZone
      });
    }

    const dsDist = this.totalLength / sampleCount;
    for (let i = 0; i < sampleCount; i++) {
      const prev = this.frames[(i - 2 + sampleCount) % sampleCount];
      const next = this.frames[(i + 2) % sampleCount];
      const dt = new THREE.Vector3().subVectors(next.tangent, prev.tangent);
      const signedBend = dt.dot(this.frames[i].right);
      this.frames[i].curvature = signedBend / (4 * dsDist);
    }

    this._computeOptimalLine();
  }

  _computeOptimalLine() {
    const N = this.sampleCount;
    const raw = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const curK = this.frames[i].curvature;
      const aheadK = this.frames[(i + Math.round(N * 0.025)) % N].curvature;
      const behindK = this.frames[(i - Math.round(N * 0.025) + N) % N].curvature;
      let target = 0;
      if (Math.abs(curK) > 0.0022) target = Math.sign(curK) * Math.min(0.68, Math.abs(curK) * 85);
      else if (Math.abs(aheadK) > 0.003) target = -Math.sign(aheadK) * Math.min(0.55, Math.abs(aheadK) * 65);
      else if (Math.abs(behindK) > 0.003) target = -Math.sign(behindK) * Math.min(0.45, Math.abs(behindK) * 55);
      raw[i] = target;
    }
    let buf = raw;
    for (let pass = 0; pass < 5; pass++) {
      const next = new Float32Array(N);
      for (let i = 0; i < N; i++) {
        next[i] = (
          buf[(i - 2 + N) % N] + buf[(i - 1 + N) % N] * 2 + buf[i] * 3 + buf[(i + 1) % N] * 2 + buf[(i + 2) % N]
        ) / 9;
      }
      buf = next;
    }
    for (let i = 0; i < N; i++) this.frames[i].optimalOffsetRatio = buf[i];
  }

  sampleAtS(s) {
    const sn = wrapS(s);
    const f = sn * this.sampleCount;
    const i0 = Math.floor(f) % this.sampleCount;
    const i1 = (i0 + 1) % this.sampleCount;
    const t = f - Math.floor(f);
    const a = this.frames[i0];
    const b = this.frames[i1];

    return {
      idx: i0,
      s: sn,
      dist: sn * this.totalLength,
      pos: a.pos.clone().lerp(b.pos, t),
      tangent: a.tangent.clone().lerp(b.tangent, t).normalize(),
      right: a.right.clone().lerp(b.right, t).normalize(),
      up: a.up.clone().lerp(b.up, t).normalize(),
      width: a.width * (1 - t) + b.width * t,
      bank: a.bank * (1 - t) + b.bank * t,
      curvature: a.curvature * (1 - t) + b.curvature * t,
      optimalOffsetRatio: a.optimalOffsetRatio * (1 - t) + b.optimalOffsetRatio * t,
      isPitZone: a.isPitZone || b.isPitZone
    };
  }

  getOptimalLateralMeters(s) {
    const frame = this.sampleAtS(s);
    return frame.optimalOffsetRatio * (frame.width * 0.5);
  }

  projectPosition(worldPos, hintIdx = -1) {
    const N = this.sampleCount;
    let bestIdx = 0;
    let bestDistSq = Infinity;

    if (hintIdx >= 0 && hintIdx < N) {
      const windowRadius = 26;
      for (let off = -windowRadius; off <= windowRadius; off++) {
        const idx = (hintIdx + off + N) % N;
        const dSq = worldPos.distanceToSquared(this.frames[idx].pos);
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = idx;
        }
      }
    }

    if (bestDistSq > 950) {
      bestDistSq = Infinity;
      for (let i = 0; i < N; i++) {
        const dSq = worldPos.distanceToSquared(this.frames[i].pos);
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = i;
        }
      }
    }

    const f = this.frames[bestIdx];
    const delta = new THREE.Vector3().subVectors(worldPos, f.pos);
    const along = delta.dot(f.tangent);
    const ds = along / this.totalLength;
    const refined = this.sampleAtS(f.s + ds);

    const refinedDelta = new THREE.Vector3().subVectors(worldPos, refined.pos);
    const lateral = refinedDelta.dot(refined.right);
    const heightAboveRoad = refinedDelta.dot(refined.up);
    const halfW = refined.width * 0.5;
    const absLat = Math.abs(lateral);

    const pitSide = this.circuit.pitSide || 1;
    const pitOffsetMin = halfW + 1.5;
    const pitOffsetMax = halfW + 10.5;
    const inPitLane = refined.isPitZone && (lateral * pitSide > pitOffsetMin) && (lateral * pitSide < pitOffsetMax);

    const onCurb = absLat >= halfW - 1.1 && absLat <= halfW + 1.4;
    const onTrack = absLat <= halfW + 1.1 || inPitLane;
    const wallDist = halfW + (refined.isPitZone && (lateral * pitSide > 0) ? 11.2 : 5.2);
    const hitWall = absLat > wallDist;

    return {
      s: refined.s,
      idx: bestIdx,
      frame: refined,
      lateral,
      heightAboveRoad,
      halfWidth: halfW,
      onTrack,
      onCurb,
      inPitLane,
      hitWall,
      wallDist,
      wallNormal: refined.right.clone().multiplyScalar(lateral > 0 ? -1 : 1)
    };
  }
}

function fbm2D(x, z) {
  const n1 = Math.sin(x * 0.012) * Math.cos(z * 0.011);
  const n2 = Math.sin(x * 0.029 + 1.7) * Math.sin(z * 0.025 + 0.8) * 0.5;
  const n3 = Math.cos((x + z) * 0.055) * 0.25;
  return (n1 + n2 + n3) / 1.75; // -1..1
}

function createCheckeredTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d');
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 16; x++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? '#f8fafc' : '#111827';
      ctx.fillRect(x * 16, y * 16, 16, 16);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildRibbonGeometry(spline, leftOffsetFn, rightOffsetFn, yOffset = 0, uvXScale = 1, uvYScale = 1, includeRoadUv = false) {
  const N = spline.sampleCount;
  const positions = new Float32Array((N + 1) * 2 * 3);
  const normals = new Float32Array((N + 1) * 2 * 3);
  const uvs = new Float32Array((N + 1) * 2 * 2);
  const roadUvs = includeRoadUv ? new Float32Array((N + 1) * 2 * 2) : null;
  const indices = [];

  for (let i = 0; i <= N; i++) {
    const f = spline.frames[i % N];
    const lo = leftOffsetFn(f);
    const ro = rightOffsetFn(f);

    const pL = f.pos.clone().addScaledVector(f.right, lo).addScaledVector(f.up, yOffset);
    const pR = f.pos.clone().addScaledVector(f.right, ro).addScaledVector(f.up, yOffset);

    const vIdx = i * 2;
    positions[vIdx * 3] = pL.x;
    positions[vIdx * 3 + 1] = pL.y;
    positions[vIdx * 3 + 2] = pL.z;

    positions[(vIdx + 1) * 3] = pR.x;
    positions[(vIdx + 1) * 3 + 1] = pR.y;
    positions[(vIdx + 1) * 3 + 2] = pR.z;

    normals[vIdx * 3] = f.up.x;
    normals[vIdx * 3 + 1] = f.up.y;
    normals[vIdx * 3 + 2] = f.up.z;

    normals[(vIdx + 1) * 3] = f.up.x;
    normals[(vIdx + 1) * 3 + 1] = f.up.y;
    normals[(vIdx + 1) * 3 + 2] = f.up.z;

    const vCoord = (i / N) * uvYScale;
    uvs[vIdx * 2] = 0;
    uvs[vIdx * 2 + 1] = vCoord;
    uvs[(vIdx + 1) * 2] = uvXScale;
    uvs[(vIdx + 1) * 2 + 1] = vCoord;

    if (roadUvs) {
      const sNorm = i / N;
      roadUvs[vIdx * 2] = sNorm;
      roadUvs[vIdx * 2 + 1] = 0;
      roadUvs[(vIdx + 1) * 2] = sNorm;
      roadUvs[(vIdx + 1) * 2 + 1] = 1;
    }

    if (i < N) {
      const a = vIdx;
      const b = vIdx + 1;
      const c = vIdx + 2;
      const d = vIdx + 3;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  if (roadUvs) geo.setAttribute('aRoadUv', new THREE.BufferAttribute(roadUvs, 2));
  geo.setIndex(indices);
  return geo;
}

function buildSculptedTerrain(circuitDef, spline, disposables) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < spline.sampleCount; i += 4) {
    const p = spline.frames[i].pos;
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }

  const margin = 460;
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const spanX = (maxX - minX) + margin * 2;
  const spanZ = (maxZ - minZ) + margin * 2;

  const segs = 92;
  const geo = new THREE.PlaneGeometry(spanX, spanZ, segs, segs);
  geo.rotateX(-Math.PI / 2);
  geo.translate(cx, 0, cz);

  const posAttr = geo.attributes.position;
  const count = posAttr.count;
  const colors = new Float32Array(count * 3);

  // Coarse spline frames for fast terrain vertex distance queries
  const coarse = [];
  for (let i = 0; i < spline.sampleCount; i += 4) {
    coarse.push(spline.frames[i]);
  }

  const biome = circuitDef.biome;
  const cLow = new THREE.Color(
    biome === 'desert' ? '#c89b80' :
    biome === 'snow' ? '#b8cce4' :
    biome === 'coastal' ? '#9eb592' :
    biome === 'city' || biome === 'bay' ? '#8c96a4' :
    '#9eb592'
  );
  const cHigh = new THREE.Color(
    biome === 'desert' ? '#e8c0a0' :
    biome === 'snow' ? '#dde6f0' :
    biome === 'mountain' ? '#cdd8c8' :
    biome === 'coastal' ? '#d8d0b8' :
    '#cdd8c8'
  );
  const tmpC = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);

    let bestDistSq = Infinity;
    let bestFrame = coarse[0];
    for (let k = 0; k < coarse.length; k++) {
      const f = coarse[k];
      const dx = vx - f.pos.x;
      const dz = vz - f.pos.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        bestFrame = f;
      }
    }

    const dist = Math.sqrt(bestDistSq);
    const corridorR = bestFrame.width * 0.5 + 14;
    const roadBaseY = bestFrame.pos.y - 0.16;

    // Blend factor: 0 near road, 1 far from road
    const t = Math.max(0, Math.min(1, (dist - corridorR) / 55));
    const blend = t * t * (3 - 2 * t);

    const fbm = fbm2D(vx, vz);
    let hillY = roadBaseY;

    if (biome === 'mountain') {
      const ridge = Math.pow(Math.abs(fbm), 1.35) * 98 + Math.max(0, dist - 90) * 0.14;
      hillY = roadBaseY + ridge - 4;
    } else if (biome === 'snow') {
      const ridge = Math.pow(Math.abs(fbm), 1.25) * 82 + Math.max(0, dist - 80) * 0.12;
      hillY = roadBaseY + ridge - 3;
    } else if (biome === 'desert') {
      // Flat-topped terraced redrock mesas
      const mesaRaw = (fbm + 1) * 0.5;
      const terrace = mesaRaw > 0.55 ? 36 + Math.floor((mesaRaw - 0.55) * 6) * 8 : mesaRaw * 24;
      hillY = roadBaseY + terrace - 4;
    } else if (biome === 'coastal') {
      // Seaward side drops below water level y=-2.5; landward side rises into coastal cliffs
      const sideDot = (vx - bestFrame.pos.x) * bestFrame.right.x + (vz - bestFrame.pos.z) * bestFrame.right.z;
      hillY = sideDot > 10 ? (-4.5 + fbm * 2.5) : (roadBaseY + Math.max(0, fbm * 28) + Math.max(0, dist - 120) * 0.08);
    } else if (biome === 'rainforest') {
      hillY = roadBaseY + fbm * 26 + 8;
    } else if (biome === 'bay') {
      hillY = -3.8;
    } else if (biome === 'city' || biome === 'oval') {
      hillY = roadBaseY - 0.35 + fbm * 1.6;
    }

    const finalY = roadBaseY * (1 - blend) + hillY * blend;
    posAttr.setY(i, finalY);

    const elevFrac = Math.max(0, Math.min(1, (finalY - 8) / 55));
    tmpC.copy(cLow).lerp(cHigh, elevFrac);
    colors[i * 3] = tmpC.r;
    colors[i * 3 + 1] = tmpC.g;
    colors[i * 3 + 2] = tmpC.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const tPBR = getTerrainPBR(biome);
  const mat = new THREE.MeshStandardMaterial({
    map: tPBR.map,
    normalMap: tPBR.normalMap,
    roughnessMap: tPBR.roughnessMap,
    normalScale: new THREE.Vector2(0.32, 0.32),
    vertexColors: true,
    roughness: 0.96,
    metalness: 0.0,
    envMapIntensity: 0.45
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  disposables.push(geo, mat);
  return { mesh, cx, cz, spanX, spanZ };
}

export function buildCircuitScene(circuitDef, spline, weatherPreset) {
  const root = new THREE.Group();
  root.name = `circuit-${circuitDef.id}`;
  const disposables = [];
  let disposed = false;
  const isDisposed = () => disposed;
  const asphaltPBR = getAsphaltPBR(circuitDef.trackColor);
  const windUniforms = {
    uTime: { value: 0 },
    uWindStrength: { value: (weatherPreset.rainIntensity || 0) > 0.3 ? 1.55 : 0.9 },
    uWindDir: { value: new THREE.Vector2(0.84, 0.54).normalize() }
  };
  const racingLineUniforms = { uTime: { value: 0 } };

  // Snow deformation texture (1024 along s, 128 across track width)
  const snowCanvas = document.createElement('canvas');
  snowCanvas.width = 1024;
  snowCanvas.height = 128;
  const snowCtx = snowCanvas.getContext('2d');
  snowCtx.fillStyle = '#000000';
  snowCtx.fillRect(0, 0, 1024, 128);
  const snowDeformTex = new THREE.CanvasTexture(snowCanvas);
  snowDeformTex.wrapS = THREE.RepeatWrapping;
  snowDeformTex.wrapT = THREE.ClampToEdgeWrapping;
  disposables.push(snowDeformTex);

  const carLightUniforms = Array.from({ length: 6 }, () => new THREE.Vector3(0, -500, 0));
  const carLightColorUniforms = Array.from({ length: 6 }, () => new THREE.Vector3(0, 0, 0));

  const roadUniforms = {
    uWetness: { value: weatherPreset.wetness || 0 },
    uTime: { value: 0 },
    uPuddleStrength: { value: weatherPreset.wetness > 0.25 ? 0.85 : 0.0 },
    uSnowAmount: { value: weatherPreset.snowCover || (circuitDef.biome === 'snow' ? 0.65 : 0.0) },
    uSnowDeformTex: { value: snowDeformTex },
    uSkyHorizon: { value: new THREE.Color(weatherPreset.skyHorizon || '#a0b8d0') },
    uCarLights: { value: carLightUniforms },
    uCarLightColors: { value: carLightColorUniforms }
  };

  const roadGeo = buildRibbonGeometry(
    spline,
    (f) => -f.width * 0.5,
    (f) => f.width * 0.5,
    0,
    2,
    spline.totalLength / 8,
    true
  );
  disposables.push(roadGeo);

  const roadMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#7a808a'),
    map: asphaltPBR.map,
    normalMap: asphaltPBR.normalMap,
    normalScale: new THREE.Vector2(0.26, 0.26),
    roughnessMap: asphaltPBR.roughnessMap,
    roughness: 0.90,
    metalness: 0.04,
    envMapIntensity: 0.42,
    side: THREE.DoubleSide
  });

  roadMat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, roadUniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec2 aRoadUv;
        varying vec2 vRoadUv;
        varying vec3 vTrackWorldPos;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vRoadUv = aRoadUv;
        vTrackWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uWetness;
        uniform float uTime;
        uniform float uPuddleStrength;
        uniform float uSnowAmount;
        uniform sampler2D uSnowDeformTex;
        uniform vec3 uSkyHorizon;
        uniform vec3 uCarLights[6];
        uniform vec3 uCarLightColors[6];
        varying vec2 vRoadUv;
        varying vec3 vTrackWorldPos;

        float roadHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        float roadNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(roadHash(i + vec2(0.0, 0.0)), roadHash(i + vec2(1.0, 0.0)), u.x),
            mix(roadHash(i + vec2(0.0, 1.0)), roadHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        // Painted white FIA track edge sidelines & subtle dual tire racing groove + rubber marbling
        float edgeLine = smoothstep(0.022, 0.013, vRoadUv.y) + smoothstep(0.978, 0.987, vRoadUv.y);
        float groove = exp(-pow((abs(vRoadUv.y - 0.5) - 0.19) * 9.0, 2.0));
        float rubberNoise = roadNoise(vTrackWorldPos.xz * 0.42);
        float rubberMarble = smoothstep(0.16, 0.02, abs(vRoadUv.y - 0.5)) * smoothstep(0.28, 0.78, rubberNoise);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.72, groove * 0.42);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.76, rubberMarble * 0.34);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88, 0.90, 0.94), clamp(edgeLine, 0.0, 0.85));

        float puddleNoise = roadNoise(vTrackWorldPos.xz * 0.085);
        float puddleMask = smoothstep(0.42, 0.74, puddleNoise) * uPuddleStrength * uWetness;
        float wetDarken = mix(1.0, 0.56, clamp(uWetness * 0.85 + puddleMask * 0.4, 0.0, 1.0));
        diffuseColor.rgb *= wetDarken;

        if (uSnowAmount > 0.02) {
          float rut = texture2D(uSnowDeformTex, vRoadUv).r;
          float edgeSnow = smoothstep(0.18, 0.48, abs(vRoadUv.y - 0.5)) * 0.5 + 0.5;
          float snowCov = clamp(uSnowAmount * edgeSnow * (1.0 - rut * 0.88), 0.0, 0.94);
          vec3 snowTint = mix(vec3(0.86, 0.91, 0.98), vec3(0.52, 0.60, 0.70), rut);
          diffuseColor.rgb = mix(diffuseColor.rgb, snowTint, snowCov);
        }`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float wetRough = mix(roughnessFactor, 0.30, uWetness);
        float pNoiseR = roadNoise(vTrackWorldPos.xz * 0.085);
        float pMaskR = smoothstep(0.42, 0.74, pNoiseR) * uPuddleStrength * uWetness;
        roughnessFactor = mix(wetRough, 0.07, pMaskR);
        if (uSnowAmount > 0.05) {
          float rutR = texture2D(uSnowDeformTex, vRoadUv).r;
          roughnessFactor = mix(roughnessFactor, mix(0.75, 0.25, rutR), uSnowAmount * 0.5);
        }`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        if (uWetness > 0.01) {
          float pNoiseN = roadNoise(vTrackWorldPos.xz * 0.085);
          float pMaskN = smoothstep(0.42, 0.74, pNoiseN) * uPuddleStrength * uWetness;
          float flatFactor = clamp(uWetness * 0.58 + pMaskN * 0.40, 0.0, 0.97);
          normal = normalize(mix(normal, nonPerturbedNormal, flatFactor));
        }`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        if (uWetness > 0.05) {
          float pNoiseE = roadNoise(vTrackWorldPos.xz * 0.085);
          float pMaskE = smoothstep(0.42, 0.74, pNoiseE) * uPuddleStrength * uWetness;
          vec3 viewDirW = normalize(cameraPosition - vTrackWorldPos);
          float fresnel = pow(1.0 - clamp(abs(viewDirW.y), 0.0, 1.0), 2.5);
          float shimmer = roadNoise(vTrackWorldPos.xz * 0.55 + vec2(uTime * 0.6, -uTime * 0.4));
          // Animated raindrop ripple rings on wet puddles
          vec2 dropCell = fract(vTrackWorldPos.xz * 0.65) - 0.5;
          float dropT = fract(uTime * 1.8 + roadHash(floor(vTrackWorldPos.xz * 0.65)));
          float ringDist = abs(length(dropCell) - dropT * 0.45);
          float dropRing = smoothstep(0.05, 0.0, ringDist) * (1.0 - dropT) * step(0.35, uWetness);
          totalEmissiveRadiance += uSkyHorizon * (pMaskE * 0.16 * fresnel + pMaskE * (shimmer * 0.03 + dropRing * 0.09));

          for (int li = 0; li < 6; li++) {
            vec3 lPos = uCarLights[li];
            vec3 diffL = vTrackWorldPos - lPos;
            float dist2 = dot(diffL, diffL);
            if (dist2 < 320.0) {
              float falloff = exp(-dist2 * 0.032) * (0.25 + 0.75 * pMaskE) * uWetness;
              totalEmissiveRadiance += uCarLightColors[li] * falloff * (0.35 + 0.48 * fresnel);
            }
          }
        }`
      );
  };
  disposables.push(roadMat);

  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  root.add(roadMesh);

  // Serrated FIA Curbs (Left & Right)
  const curbPBR = getCurbPBR(circuitDef.curbColorA, circuitDef.curbColorB);
  const curbMat = new THREE.MeshStandardMaterial({
    map: curbPBR.map,
    normalMap: curbPBR.normalMap,
    roughnessMap: curbPBR.roughnessMap,
    normalScale: new THREE.Vector2(1.2, 1.2),
    roughness: 0.72
  });
  disposables.push(curbMat);

  const curbLGeo = buildRibbonGeometry(spline, (f) => -f.width * 0.5 - 1.2, (f) => -f.width * 0.5, 0.035, 1, spline.totalLength / 4.0);
  const curbRGeo = buildRibbonGeometry(spline, (f) => f.width * 0.5, (f) => f.width * 0.5 + 1.2, 0.035, 1, spline.totalLength / 4.0);
  disposables.push(curbLGeo, curbRGeo);
  const curbL = new THREE.Mesh(curbLGeo, curbMat);
  const curbR = new THREE.Mesh(curbRGeo, curbMat);
  curbL.receiveShadow = true;
  curbR.receiveShadow = true;
  root.add(curbL, curbR);

  // Track Verge Run-off (Gravel / Turf / Sand / Snow)
  const vergePBR = getTerrainPBR(circuitDef.biome);
  const apronMat = new THREE.MeshStandardMaterial({
    map: vergePBR.map,
    normalMap: vergePBR.normalMap,
    roughnessMap: vergePBR.roughnessMap,
    normalScale: new THREE.Vector2(0.30, 0.30),
    roughness: 0.96,
    metalness: 0.0,
    envMapIntensity: 0.45
  });
  disposables.push(apronMat);

  const apronL = new THREE.Mesh(
    buildRibbonGeometry(spline, (f) => -f.width * 0.5 - 15, (f) => -f.width * 0.5 - 1.2, -0.04, 2, 32),
    apronMat
  );
  const apronR = new THREE.Mesh(
    buildRibbonGeometry(spline, (f) => f.width * 0.5 + 1.2, (f) => f.width * 0.5 + 15, -0.04, 2, 32),
    apronMat
  );
  apronL.receiveShadow = true;
  apronR.receiveShadow = true;
  disposables.push(apronL.geometry, apronR.geometry);
  root.add(apronL, apronR);

  // Continuous Sculpted 3D Landscape Terrain
  const terrain = buildSculptedTerrain(circuitDef, spline, disposables);
  root.add(terrain.mesh);

  // Gerstner Wave Shimmering Ocean / Bay Water Shader for Coastal & Bay biomes
  let waterUniforms = null;
  if (circuitDef.biome === 'coastal' || circuitDef.biome === 'bay') {
    const elev = THREE.MathUtils.degToRad(weatherPreset.sunElev || 38);
    const az = THREE.MathUtils.degToRad(weatherPreset.sunAzimuth || 40);
    const sunDir = new THREE.Vector3(
      Math.cos(elev) * Math.sin(az),
      Math.sin(elev),
      Math.cos(elev) * Math.cos(az)
    ).normalize();
    const { material: waterMat, uniforms } = createWaterShaderMaterial({
      deepColor: circuitDef.biome === 'bay' ? '#061527' : '#063352',
      shallowColor: circuitDef.biome === 'bay' ? '#103454' : '#16789c',
      skyColor: weatherPreset.skyHorizon || '#a8cde8',
      sunDir,
      sunColor: weatherPreset.sunColor || '#fff2dc',
      fogColor: weatherPreset.fogColor || '#98a6b4',
      fogDensity: weatherPreset.fogDensity || 0.00055
    });
    waterUniforms = uniforms;
    const waterGeo = new THREE.PlaneGeometry(3400, 3400, 96, 96);
    const waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.rotation.x = -Math.PI / 2;
    waterMesh.position.set(terrain.cx, -1.8, terrain.cz);
    waterMesh.userData.skipSSAO = true;
    disposables.push(waterGeo, waterMat);
    root.add(waterMesh);
  }

  // Concrete Barriers & FIA Sponsor Hoardings
  const concretePBR = getConcreteWallPBR(1, 1);
  const wallMat = new THREE.MeshStandardMaterial({
    map: concretePBR.map,
    normalMap: concretePBR.normalMap,
    roughnessMap: concretePBR.roughnessMap,
    normalScale: new THREE.Vector2(0.95, 0.95),
    color: circuitDef.biome === 'city' || circuitDef.biome === 'oval' ? '#e2e8f0' : '#cfd6e0',
    roughness: 0.78,
    metalness: 0.16
  });
  const sponsorTex = getSponsorBoardTex();
  const sponsorMat = new THREE.MeshStandardMaterial({
    map: sponsorTex,
    normalMap: concretePBR.normalMap,
    normalScale: new THREE.Vector2(0.3, 0.3),
    roughness: 0.45,
    metalness: 0.15
  });
  disposables.push(wallMat, sponsorMat);

  const buildBarrier = (sideSign) => {
    const N = spline.sampleCount;
    const pos = [];
    const uvs = [];
    const idx = [];
    const h = 1.08;
    for (let i = 0; i <= N; i++) {
      const f = spline.frames[i % N];
      const isPitSide = f.isPitZone && (sideSign * (circuitDef.pitSide || 1) > 0);
      const offset = (f.width * 0.5 + (isPitSide ? 11.4 : 5.3)) * sideSign;
      const base = f.pos.clone().addScaledVector(f.right, offset);
      const top = base.clone().addScaledVector(f.up, h);
      pos.push(base.x, base.y, base.z, top.x, top.y, top.z);
      const u = (i / N) * (spline.totalLength / 18);
      uvs.push(u, 0, u, 1);
      if (i < N) {
        const a = i * 2;
        const b = i * 2 + 1;
        const c = i * 2 + 2;
        const d = i * 2 + 3;
        if (sideSign > 0) idx.push(a, c, b, b, c, d);
        else idx.push(a, b, c, b, d, c);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    disposables.push(g);
    const m = new THREE.Mesh(g, circuitDef.biome === 'city' || circuitDef.biome === 'rainforest' ? sponsorMat : wallMat);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  };
  root.add(buildBarrier(-1), buildBarrier(1));

  // Pit Lane Surface + Pit Box + Illuminated Pit Complex Garages
  const pitSide = circuitDef.pitSide || 1;
  const pitStripCount = 46;
  const pitPos = [];
  const pitUvs = [];
  const pitIdx = [];
  const span = (circuitDef.pitEndS < circuitDef.pitStartS)
    ? (1 - circuitDef.pitStartS + circuitDef.pitEndS)
    : (circuitDef.pitEndS - circuitDef.pitStartS);
  for (let i = 0; i <= pitStripCount; i++) {
    const t = i / pitStripCount;
    const f = spline.sampleAtS(circuitDef.pitStartS + span * t);
    const inOff = (f.width * 0.5 + 1.4) * pitSide;
    const outOff = (f.width * 0.5 + 10.6) * pitSide;
    const p1 = f.pos.clone().addScaledVector(f.right, Math.min(inOff, outOff)).addScaledVector(f.up, 0.04);
    const p2 = f.pos.clone().addScaledVector(f.right, Math.max(inOff, outOff)).addScaledVector(f.up, 0.04);
    pitPos.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
    pitUvs.push(0, t * 8, 1, t * 8);
    if (i < pitStripCount) {
      const a = i * 2;
      pitIdx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const pitGeo = new THREE.BufferGeometry();
  pitGeo.setAttribute('position', new THREE.Float32BufferAttribute(pitPos, 3));
  pitGeo.setAttribute('uv', new THREE.Float32BufferAttribute(pitUvs, 2));
  pitGeo.setIndex(pitIdx);
  pitGeo.computeVertexNormals();
  const pitMat = new THREE.MeshStandardMaterial({
    map: asphaltPBR.map,
    normalMap: asphaltPBR.normalMap,
    roughnessMap: asphaltPBR.roughnessMap,
    color: '#c4cad4',
    roughness: 0.72,
    side: THREE.DoubleSide
  });
  const pitMesh = new THREE.Mesh(pitGeo, pitMat);
  pitMesh.receiveShadow = true;
  disposables.push(pitGeo, pitMat);
  root.add(pitMesh);

  // Pit Box & Architectural Pit Complex
  const pitBoxFrame = spline.sampleAtS(circuitDef.pitStartS + span * 0.55);
  const pitBoxMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(4.4, 9.5),
    new THREE.MeshStandardMaterial({
      color: '#f59e0b',
      emissive: new THREE.Color('#f59e0b'),
      emissiveIntensity: 0.48,
      roughness: 0.55,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide
    })
  );
  pitBoxMesh.position.copy(pitBoxFrame.pos)
    .addScaledVector(pitBoxFrame.right, (pitBoxFrame.width * 0.5 + 6.2) * pitSide)
    .addScaledVector(pitBoxFrame.up, 0.08);
  const pitQuat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), pitBoxFrame.tangent);
  pitBoxMesh.quaternion.copy(pitQuat);
  pitBoxMesh.rotateX(-Math.PI / 2);
  pitBoxMesh.userData.skipSSAO = true;
  disposables.push(pitBoxMesh.geometry, pitBoxMesh.material);
  root.add(pitBoxMesh);

  const pitComplex = new THREE.Group();
  pitComplex.position.copy(pitBoxFrame.pos).addScaledVector(pitBoxFrame.right, (pitBoxFrame.width * 0.5 + 15.2) * pitSide);
  pitComplex.quaternion.copy(pitQuat);
  const garBodyMat = new THREE.MeshStandardMaterial({
    map: concretePBR.map,
    normalMap: concretePBR.normalMap,
    roughnessMap: concretePBR.roughnessMap,
    color: '#8892a0',
    roughness: 0.62,
    metalness: 0.25
  });
  const garBody = new THREE.Mesh(new THREE.BoxGeometry(6.5, 5.2, 46), garBodyMat);
  garBody.position.set(0, 2.2, 0);
  garBody.castShadow = true;
  garBody.receiveShadow = true;
  const garRoof = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.55, 48), wallMat);
  garRoof.position.set(-pitSide * 1.4, 5.0, 0);
  const bayLightMat = new THREE.MeshStandardMaterial({ color: '#fff3d6', emissive: '#ffdf9e', emissiveIntensity: 2.4, toneMapped: false });
  const bayLight = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.2, 40), bayLightMat);
  bayLight.position.set(-pitSide * 3.3, 4.4, 0);
  pitComplex.add(garBody, garRoof, bayLight);
  disposables.push(garBodyMat, garBody.geometry, garRoof.geometry, bayLightMat, bayLight.geometry);
  root.add(pitComplex);

  // Start / Finish Steel Truss Gantry + Glowing HDR Lightboard + 5 Countdown Bulbs
  const startF = spline.sampleAtS(0);
  const startGroup = new THREE.Group();
  startGroup.position.copy(startF.pos);
  startGroup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), startF.tangent);

  const gantryMat = new THREE.MeshStandardMaterial({ color: '#1b2028', metalness: 0.82, roughness: 0.28 });
  const pillarGeo = new THREE.BoxGeometry(0.95, 7.6, 0.95);
  const crossGeo = new THREE.BoxGeometry(startF.width + 4.8, 1.5, 1.2);
  const pL = new THREE.Mesh(pillarGeo, gantryMat);
  pL.position.set(-startF.width * 0.5 - 1.9, 3.8, 0);
  const pR = new THREE.Mesh(pillarGeo, gantryMat);
  pR.position.set(startF.width * 0.5 + 1.9, 3.8, 0);
  const cross = new THREE.Mesh(crossGeo, gantryMat);
  cross.position.set(0, 7.0, 0);
  const signMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(startF.width * 0.72, 1.15),
    new THREE.MeshStandardMaterial({
      map: sponsorTex,
      emissive: new THREE.Color('#ffffff'),
      emissiveMap: sponsorTex,
      emissiveIntensity: 0.35,
      roughness: 0.38,
      metalness: 0.15,
      side: THREE.DoubleSide
    })
  );
  signMesh.position.set(0, 7.75, 0.62);
  pL.castShadow = true;
  pR.castShadow = true;
  cross.castShadow = true;
  startGroup.add(pL, pR, cross, signMesh);

  if (typeof window !== 'undefined') {
    loadGLB('./assets/models/props/start_gantry.glb')
      .then((gantryModel) => {
        if (!gantryModel || isDisposed()) return;
        pL.visible = false;
        pR.visible = false;
        cross.visible = false;
        startGroup.remove(pL, pR, cross);
        gantryModel.scale.set((startF.width + 4.8) / 20.0, 1.0, 1.0);
        startGroup.add(gantryModel);
      })
      .catch(() => {});
  }

  const sfStripTex = createCheckeredTexture();
  const sfStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(startF.width - 0.5, 2.4),
    new THREE.MeshStandardMaterial({
      map: sfStripTex,
      normalMap: asphaltPBR.normalMap,
      roughness: 0.58,
      side: THREE.DoubleSide
    })
  );
  sfStrip.rotation.x = -Math.PI / 2;
  sfStrip.position.set(0, 0.05, 0);
  startGroup.add(sfStrip);

  const countdownLights = [];
  const bulbGeo = new THREE.SphereGeometry(0.24, 14, 14);
  for (let b = 0; b < 5; b++) {
    const bulbMat = new THREE.MeshStandardMaterial({
      color: '#2b090c',
      emissive: new THREE.Color('#2b090c'),
      emissiveIntensity: 0.2,
      roughness: 0.18,
      metalness: 0.2,
      toneMapped: false
    });
    const bulb = new THREE.Mesh(bulbGeo, bulbMat);
    bulb.position.set((b - 2) * 1.15, 6.75, 0.65);
    startGroup.add(bulb);
    countdownLights.push(bulbMat);
    disposables.push(bulbMat);
  }
  disposables.push(gantryMat, pillarGeo, crossGeo, signMesh.geometry, signMesh.material, sfStripTex, sfStrip.geometry, sfStrip.material, bulbGeo);
  root.add(startGroup);

  // Realistic Biome Scenery Props (Blender/CC0 GLB InstancedMeshes + GPU wind sway)
  _populateBiomeScenery(root, circuitDef, spline, weatherPreset, disposables, windUniforms, isDisposed);

  // Animated 3D Optimal Racing Line Energy Flow Ribbon
  const lineGeo = buildRibbonGeometry(
    spline,
    (f) => f.optimalOffsetRatio * (f.width * 0.45) - 0.34,
    (f) => f.optimalOffsetRatio * (f.width * 0.45) + 0.34,
    0.045,
    1,
    spline.totalLength / 6
  );
  const lCount = lineGeo.attributes.position.count;
  const colors = new Float32Array(lCount * 3);
  const tmpC = new THREE.Color();
  for (let i = 0; i <= spline.sampleCount; i++) {
    const fAhead = spline.frames[(i + 12) % spline.sampleCount];
    const fCur = spline.frames[i % spline.sampleCount];
    const k = Math.max(Math.abs(fCur.curvature), Math.abs(fAhead.curvature));
    if (k > 0.011) tmpC.set('#ef4444');
    else if (k > 0.0055) tmpC.set('#f59e0b');
    else tmpC.set('#22c55e');
    const vIdx = i * 2;
    colors[vIdx * 3] = tmpC.r; colors[vIdx * 3 + 1] = tmpC.g; colors[vIdx * 3 + 2] = tmpC.b;
    colors[(vIdx + 1) * 3] = tmpC.r; colors[(vIdx + 1) * 3 + 1] = tmpC.g; colors[(vIdx + 1) * 3 + 2] = tmpC.b;
  }
  lineGeo.setAttribute('aLineColor', new THREE.BufferAttribute(colors, 3));
  const lineMat = createRacingLineEnergyMaterial(racingLineUniforms);
  const racingLineMesh = new THREE.Mesh(lineGeo, lineMat);
  racingLineMesh.userData.skipSSAO = true;
  disposables.push(lineGeo, lineMat);
  root.add(racingLineMesh);

  const overlayGroup = new THREE.Group();
  root.add(overlayGroup);

  const paintSnowRut = (s, lateral, trackWidth, widthM = 0.42) => {
    const u = Math.floor(wrapS(s) * snowCanvas.width) % snowCanvas.width;
    const vNorm = Math.max(0.04, Math.min(0.96, lateral / trackWidth + 0.5));
    const v = Math.floor(vNorm * snowCanvas.height);
    const rx = 5;
    const ry = Math.max(2, Math.round((widthM / trackWidth) * snowCanvas.height));
    snowCtx.fillStyle = 'rgba(255, 255, 255, 0.34)';
    snowCtx.fillRect(Math.max(0, u - rx), Math.max(0, v - ry), rx * 2, ry * 2);
    snowDeformTex.needsUpdate = true;
  };

  const resetSnowRuts = () => {
    snowCtx.fillStyle = '#000000';
    snowCtx.fillRect(0, 0, snowCanvas.width, snowCanvas.height);
    snowDeformTex.needsUpdate = true;
  };

  const setCountdownStage = (litCount, green = false) => {
    for (let i = 0; i < 5; i++) {
      if (green) {
        countdownLights[i].color.set('#22c55e');
        countdownLights[i].emissive.setRGB(0.25, 2.2, 0.55);
        countdownLights[i].emissiveIntensity = 2.6;
      } else if (i < litCount) {
        countdownLights[i].color.set('#ef4444');
        countdownLights[i].emissive.setRGB(2.4, 0.12, 0.16);
        countdownLights[i].emissiveIntensity = 2.8;
      } else {
        countdownLights[i].color.set('#2b090c');
        countdownLights[i].emissive.set('#2b090c');
        countdownLights[i].emissiveIntensity = 0.2;
      }
    }
  };

  const clearOverlayMarkers = () => {
    while (overlayGroup.children.length > 0) {
      const ch = overlayGroup.children.pop();
      if (ch.geometry) ch.geometry.dispose();
      if (ch.material) ch.material.dispose();
    }
  };

  const addGateMarker = (s, colorHex, labelWidthScale = 1.0) => {
    const f = spline.sampleAtS(s);
    const gate = new THREE.Mesh(
      new THREE.BoxGeometry(f.width * labelWidthScale, 0.22, 0.32),
      new THREE.MeshStandardMaterial({
        color: colorHex,
        emissive: new THREE.Color(colorHex),
        emissiveIntensity: 1.4,
        roughness: 0.35,
        transparent: true,
        opacity: 0.85
      })
    );
    gate.position.copy(f.pos).addScaledVector(f.up, 3.8);
    gate.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), f.tangent);
    gate.userData.skipSSAO = true;
    overlayGroup.add(gate);

    const postGeo = new THREE.CylinderGeometry(0.14, 0.14, 3.8, 8);
    const postMat = new THREE.MeshStandardMaterial({
      color: colorHex,
      emissive: new THREE.Color(colorHex),
      emissiveIntensity: 0.85,
      roughness: 0.35
    });
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(postGeo, postMat);
      post.position.copy(f.pos).addScaledVector(f.right, side * f.width * 0.5).addScaledVector(f.up, 1.9);
      post.userData.skipSSAO = true;
      overlayGroup.add(post);
    }
  };

  const addCone = (s, lateralOffset) => {
    const f = spline.sampleAtS(s);
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(0.28, 0.75, 10),
      new THREE.MeshStandardMaterial({ color: '#f97316', roughness: 0.4 })
    );
    cone.position.copy(f.pos).addScaledVector(f.right, lateralOffset).addScaledVector(f.up, 0.38);
    cone.castShadow = true;
    overlayGroup.add(cone);
  };

  const dispose = () => {
    disposed = true;
    clearOverlayMarkers();
    for (const d of disposables) {
      if (d && typeof d.dispose === 'function') d.dispose();
    }
  };

  return {
    root,
    roadUniforms,
    waterUniforms,
    windUniforms,
    racingLineUniforms,
    racingLineMesh,
    paintSnowRut,
    resetSnowRuts,
    setCountdownStage,
    clearOverlayMarkers,
    addGateMarker,
    addCone,
    dispose
  };
}

function mountInstancedGLBProp(
  root,
  url,
  matrices,
  {
    colors = null,
    windUniforms = null,
    rootAnchoredWind = false,
    disposables,
    isDisposed,
    fallbackObjects = [],
    receiveShadow = true,
    castShadow = true,
    skipSSAO = false,
    envMapIntensity = 1.0,
    colorTint = null
  }
) {
  if (!matrices || matrices.length === 0 || typeof window === 'undefined') return;
  loadGLB(url)
    .then((gltfScene) => {
      if (!gltfScene || (isDisposed && isDisposed())) return;
      const parts = extractInstancedParts(gltfScene);
      if (!parts.length) return;

      for (const fb of fallbackObjects) {
        if (fb) {
          fb.visible = false;
          if (fb.parent) fb.parent.remove(fb);
        }
      }

      for (const part of parts) {
        let mat = part.material;
        if ('envMapIntensity' in mat) mat.envMapIntensity = envMapIntensity;
        if (colorTint && mat.color) mat.color.multiply(new THREE.Color(colorTint));
        if (windUniforms) {
          mat = applyWindFoliageShader(mat, windUniforms, rootAnchoredWind);
        }
        const inst = new THREE.InstancedMesh(part.geometry, mat, matrices.length);
        inst.castShadow = castShadow;
        inst.receiveShadow = receiveShadow;
        if (skipSSAO) inst.userData.skipSSAO = true;
        for (let i = 0; i < matrices.length; i++) {
          inst.setMatrixAt(i, matrices[i]);
          if (colors && colors[i]) inst.setColorAt(i, colors[i]);
        }
        inst.instanceMatrix.needsUpdate = true;
        if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
        disposables.push(part.geometry, mat);
        root.add(inst);
      }
    })
    .catch(() => {});
}

function _populateBiomeScenery(root, circuitDef, spline, weatherPreset, disposables, windUniforms, isDisposed) {
  const N = spline.sampleCount;
  const dummy = new THREE.Object3D();
  const biome = circuitDef.biome;
  const isNight = !!weatherPreset.isNight || biome === 'bay';
  const concretePBR = getConcreteWallPBR(1, 1);

  // Wind-Swept PBR Trees (instanced GLB replacement for conifers/cypress/snow-spruce)
  if (['mountain', 'coastal', 'snow', 'rainforest', 'oval'].includes(biome)) {
    const treeCount = 88;
    const trunkGeo = new THREE.CylinderGeometry(0.24, 0.42, 4.4, 8);
    const trunkMat = new THREE.MeshStandardMaterial({
      map: concretePBR.map,
      normalMap: concretePBR.normalMap,
      normalScale: new THREE.Vector2(1.4, 1.4),
      color: '#5c402c',
      roughness: 0.94
    });
    const tierGeo = biome === 'coastal'
      ? new THREE.IcosahedronGeometry(1.65, 2)
      : new THREE.IcosahedronGeometry(2.55, 2);
    const foliagePBR = getFoliageCanopyPBR();
    const tierMat = applyWindFoliageShader(
      new THREE.MeshStandardMaterial({
        map: foliagePBR.map,
        normalMap: foliagePBR.normalMap,
        roughnessMap: foliagePBR.roughnessMap,
        normalScale: new THREE.Vector2(1.1, 1.1),
        roughness: 0.85,
        metalness: 0.02
      }),
      windUniforms
    );

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
    const canopies = new THREE.InstancedMesh(tierGeo, tierMat, treeCount * 3);
    trunks.castShadow = false;
    canopies.castShadow = false;
    canopies.receiveShadow = true;

    const treePal = biome === 'snow'
      ? ['#d4e3f2', '#bfd4e8', '#eff6ff']
      : biome === 'coastal'
      ? ['#c4dec2', '#d7ead1', '#e5f2dc']
      : ['#c9dec5', '#daecd6', '#ecf5ea'];
    const cTmp = new THREE.Color();
    const glbTreeMatrices = [];
    const glbTreeColors = [];

    let cIdx = 0;
    for (let i = 0; i < treeCount; i++) {
      const f = spline.frames[(i * 15 + 3) % N];
      const side = (i % 2 === 0 ? 1 : -1);
      const distOut = f.width * 0.5 + 16 + ((i * 29) % 44);
      const hide = (f.isPitZone && side === (circuitDef.pitSide || 1)) || (biome === 'coastal' && side === 1);

      if (hide) {
        dummy.position.set(0, -500, 0);
        dummy.scale.set(0.01, 0.01, 0.01);
        dummy.updateMatrix();
        trunks.setMatrixAt(i, dummy.matrix);
        for (let t = 0; t < 3; t++) {
          canopies.setMatrixAt(cIdx, dummy.matrix);
          canopies.setColorAt(cIdx++, cTmp.set(treePal[0]));
        }
        continue;
      }

      const scale = 0.90 + ((i * 13) % 10) * 0.09;
      const basePos = f.pos.clone().addScaledVector(f.right, side * distOut);
      dummy.position.copy(basePos).addScaledVector(WORLD_UP, -0.35);
      dummy.scale.set(scale, scale, scale);
      dummy.rotation.set(0, i * 0.8, 0);
      dummy.updateMatrix();
      glbTreeMatrices.push(dummy.matrix.clone());
      glbTreeColors.push(new THREE.Color().setHSL(0.28, 0.04, 0.90 + (i % 4) * 0.04));

      dummy.position.copy(basePos).addScaledVector(WORLD_UP, 2.0 * scale);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);

      for (let t = 0; t < 3; t++) {
        const tierScale = scale * (1.1 - t * 0.25);
        dummy.position.copy(basePos).addScaledVector(WORLD_UP, (4.2 + t * 2.1) * scale);
        dummy.scale.set(
          biome === 'coastal' ? tierScale * 0.65 : tierScale * 1.15,
          biome === 'coastal' ? tierScale * 1.6 : tierScale * 0.9,
          biome === 'coastal' ? tierScale * 0.65 : tierScale * 1.15
        );
        dummy.rotation.set(t * 0.4, i * 0.9 + t, 0);
        dummy.updateMatrix();
        canopies.setMatrixAt(cIdx, dummy.matrix);
        cTmp.set(treePal[(i + t) % treePal.length]);
        canopies.setColorAt(cIdx++, cTmp);
      }
    }
    trunks.instanceMatrix.needsUpdate = true;
    canopies.instanceMatrix.needsUpdate = true;
    if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true;
    disposables.push(trunkGeo, trunkMat, tierGeo, tierMat);
    root.add(trunks, canopies);

    const treeUrl = biome === 'snow'
      ? './assets/models/props/tree_snow_spruce.glb'
      : biome === 'coastal'
        ? './assets/models/props/tree_cypress.glb'
        : './assets/models/props/tree_fir.glb';
    mountInstancedGLBProp(root, treeUrl, glbTreeMatrices, {
      colors: glbTreeColors,
      windUniforms,
      rootAnchoredWind: true,
      disposables,
      isDisposed,
      fallbackObjects: [trunks, canopies],
      castShadow: false,
      receiveShadow: true,
      skipSSAO: true,
      envMapIntensity: 0.72
    });
  }

  // Stratified Sandstone Spires / Alpine Granite Cliffs (instanced GLB)
  if (['mountain', 'desert', 'snow'].includes(biome)) {
    const rockCount = 24;
    const rockGeo = biome === 'desert'
      ? new THREE.CylinderGeometry(8, 16, 38, 14, 3)
      : new THREE.IcosahedronGeometry(11, 2);
    const rockPBR = getRockCliffPBR();
    const rockMat = new THREE.MeshStandardMaterial({
      map: rockPBR.map,
      normalMap: rockPBR.normalMap,
      roughnessMap: rockPBR.roughnessMap,
      normalScale: new THREE.Vector2(1.4, 1.4),
      color: biome === 'desert' ? '#eb9b72' : biome === 'snow' ? '#d8e6f4' : '#d2d8e0',
      roughness: 0.92,
      metalness: 0.04
    });
    const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
    rocks.castShadow = false;
    rocks.receiveShadow = true;
    const glbRockMatrices = [];
    for (let i = 0; i < rockCount; i++) {
      const f = spline.frames[(i * 23 + 5) % N];
      const side = (i % 2 === 0 ? -1 : 1);
      const distOut = f.width * 0.5 + 38 + ((i * 17) % 52);
      const basePos = f.pos.clone().addScaledVector(f.right, side * distOut);
      const sx = 0.9 + ((i * 7) % 8) * 0.16;
      const sy = 0.85 + ((i * 11) % 9) * 0.15;

      dummy.position.copy(basePos).addScaledVector(WORLD_UP, -1.5);
      dummy.scale.set(sx, sy, sx);
      dummy.rotation.set(0.03, i * 0.9, 0.02);
      dummy.updateMatrix();
      glbRockMatrices.push(dummy.matrix.clone());

      dummy.position.copy(basePos).addScaledVector(WORLD_UP, biome === 'desert' ? 14 : 4);
      dummy.updateMatrix();
      rocks.setMatrixAt(i, dummy.matrix);
    }
    rocks.instanceMatrix.needsUpdate = true;
    disposables.push(rockGeo, rockMat);
    root.add(rocks);

    const rockUrl = biome === 'desert'
      ? './assets/models/props/rock_desert_spire.glb'
      : './assets/models/props/rock_granite.glb';
    mountInstancedGLBProp(root, rockUrl, glbRockMatrices, {
      disposables,
      isDisposed,
      fallbackObjects: [rocks],
      castShadow: false,
      receiveShadow: true,
      skipSSAO: true,
      envMapIntensity: 0.75
    });
  }

  // Alpine Timber Chalets along Stelvio & Glacier slopes
  if (biome === 'mountain' || biome === 'snow') {
    const chaletMatrices = [];
    const chaletCount = 12;
    for (let i = 0; i < chaletCount; i++) {
      const f = spline.frames[(i * 41 + 11) % N];
      if (f.isPitZone) continue;
      const side = i % 2 === 0 ? -1 : 1;
      const base = f.pos.clone().addScaledVector(f.right, side * (f.width * 0.5 + 26));
      const rotY = Math.atan2(f.tangent.x, f.tangent.z) + (side > 0 ? Math.PI : 0);
      dummy.position.copy(base).addScaledVector(WORLD_UP, -0.45);
      dummy.scale.set(1.0, 1.0, 1.0);
      dummy.rotation.set(0, rotY, 0);
      dummy.updateMatrix();
      chaletMatrices.push(dummy.matrix.clone());
    }
    mountInstancedGLBProp(root, './assets/models/props/chalet_alpine.glb', chaletMatrices, {
      disposables,
      isDisposed,
      castShadow: true,
      receiveShadow: true,
      skipSSAO: true,
      envMapIntensity: 0.85
    });
  }

  // Glass Curtain-Wall Skyscrapers (City & Tokyo Bay — instanced GLB)
  if (['city', 'bay'].includes(biome)) {
    const bCount = 42;
    const bGeo = new THREE.BoxGeometry(16, 1, 16);
    const facPBR = getBuildingFacadePBR(isNight);
    const bMat = new THREE.MeshStandardMaterial({
      map: facPBR.map,
      normalMap: facPBR.normalMap,
      roughnessMap: facPBR.roughnessMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.26,
      metalness: 0.62,
      emissive: isNight ? new THREE.Color('#ffffff') : new THREE.Color('#000000'),
      emissiveMap: isNight ? facPBR.emissiveMap : null,
      emissiveIntensity: isNight ? 1.45 : 0
    });
    const buildings = new THREE.InstancedMesh(bGeo, bMat, bCount);
    buildings.castShadow = false;
    buildings.receiveShadow = true;
    const skyMatrices = [];
    for (let i = 0; i < bCount; i++) {
      const f = spline.frames[(i * 17 + 2) % N];
      const side = (i % 2 === 0 ? 1 : -1);
      const distOut = f.width * 0.5 + 26 + ((i * 19) % 36);
      const h = 26 + ((i * 37) % 72);
      if (f.isPitZone && side === (circuitDef.pitSide || 1)) {
        dummy.position.set(0, -500, 0);
        dummy.scale.set(0.01, 0.01, 0.01);
        dummy.updateMatrix();
      } else {
        const basePos = f.pos.clone().addScaledVector(f.right, side * distOut);
        const rotY = Math.atan2(f.tangent.x, f.tangent.z);
        dummy.position.copy(basePos).addScaledVector(WORLD_UP, -2.0);
        const hScale = h / 44.0;
        const wScale = 0.95 + (i % 3) * 0.28;
        dummy.scale.set(wScale, hScale, wScale);
        dummy.rotation.set(0, rotY, 0);
        dummy.updateMatrix();
        skyMatrices.push(dummy.matrix.clone());

        dummy.position.copy(basePos).addScaledVector(WORLD_UP, h * 0.5 - 3);
        dummy.scale.set(0.8 + (i % 3) * 0.35, h, 0.8 + ((i + 1) % 3) * 0.35);
        dummy.updateMatrix();
      }
      buildings.setMatrixAt(i, dummy.matrix);
    }
    buildings.instanceMatrix.needsUpdate = true;
    disposables.push(bGeo, bMat);
    root.add(buildings);

    mountInstancedGLBProp(root, './assets/models/props/skyscraper_glass.glb', skyMatrices, {
      disposables,
      isDisposed,
      fallbackObjects: [buildings],
      castShadow: false,
      receiveShadow: true,
      skipSSAO: true,
      envMapIntensity: 1.35
    });
  }

  // Blender-Sculpted Architectural Tiered Grandstands (Oval, Rainforest, City)
  if (['oval', 'rainforest', 'city'].includes(biome)) {
    const standCount = biome === 'oval' ? 12 : 6;
    const crowdTex = getGrandstandCrowdTex();
    const deckGeo = new THREE.BoxGeometry(10, 12, 28);
    const deckMat = new THREE.MeshStandardMaterial({ map: crowdTex, roughness: 0.78 });
    const canopyGeo = new THREE.BoxGeometry(12, 0.65, 29);
    const canopyMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.6, roughness: 0.3 });

    const decks = new THREE.InstancedMesh(deckGeo, deckMat, standCount);
    const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, standCount);
    decks.castShadow = true;
    decks.receiveShadow = true;
    canopies.castShadow = true;
    const standMatrices = [];

    for (let i = 0; i < standCount; i++) {
      const f = spline.frames[Math.floor((i / standCount) * N)];
      const side = -1;
      if (f.isPitZone && side === (circuitDef.pitSide || 1)) {
        dummy.position.set(0, -500, 0);
        dummy.scale.set(0.01, 0.01, 0.01);
        dummy.updateMatrix();
        decks.setMatrixAt(i, dummy.matrix);
        canopies.setMatrixAt(i, dummy.matrix);
        continue;
      }
      const basePos = f.pos.clone().addScaledVector(f.right, side * (f.width * 0.5 + 19));
      const rotY = Math.atan2(f.tangent.x, f.tangent.z);

      dummy.position.copy(basePos).addScaledVector(WORLD_UP, -0.2);
      dummy.scale.set(1, 1, 1);
      dummy.rotation.set(0, rotY, 0);
      dummy.updateMatrix();
      standMatrices.push(dummy.matrix.clone());

      dummy.position.copy(basePos).addScaledVector(WORLD_UP, 1.5);
      dummy.rotation.set(0, rotY, side * -0.18);
      dummy.updateMatrix();
      decks.setMatrixAt(i, dummy.matrix);

      dummy.position.copy(basePos).addScaledVector(WORLD_UP, 9.6).addScaledVector(f.right, -side * 1.2);
      dummy.rotation.set(0, rotY, side * 0.1);
      dummy.updateMatrix();
      canopies.setMatrixAt(i, dummy.matrix);
    }
    decks.instanceMatrix.needsUpdate = true;
    canopies.instanceMatrix.needsUpdate = true;
    disposables.push(deckGeo, deckMat, canopyGeo, canopyMat);
    root.add(decks, canopies);

    mountInstancedGLBProp(root, './assets/models/props/grandstand.glb', standMatrices, {
      disposables,
      isDisposed,
      fallbackObjects: [decks, canopies],
      castShadow: true,
      receiveShadow: true,
      skipSSAO: true,
      envMapIntensity: 0.95
    });
  }

  // Trackside LED Street Lamps & Floodlights (Night, Bay, City, Oval)
  if (isNight || biome === 'bay' || biome === 'city' || biome === 'oval') {
    const lampCount = 38;
    const poleGeo = new THREE.CylinderGeometry(0.14, 0.18, 9.0, 6);
    const poleMat = new THREE.MeshStandardMaterial({ color: '#64748b', metalness: 0.75 });
    const bulbGeo = new THREE.BoxGeometry(1.5, 0.34, 0.55);
    const bulbMat = new THREE.MeshStandardMaterial({
      color: '#fff8e8',
      emissive: new THREE.Color('#ffdfb0'),
      emissiveIntensity: 3.6,
      roughness: 0.2,
      toneMapped: false
    });
    const poles = new THREE.InstancedMesh(poleGeo, poleMat, lampCount);
    const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, lampCount);
    const lampMatrices = [];
    for (let i = 0; i < lampCount; i++) {
      const f = spline.frames[Math.floor((i / lampCount) * N)];
      const side = i % 2 === 0 ? 1 : -1;
      const base = f.pos.clone().addScaledVector(f.right, side * (f.width * 0.5 + 6.5));
      const inwardDir = f.right.clone().multiplyScalar(-side).normalize();
      const lampRotY = Math.atan2(inwardDir.x, inwardDir.z);

      dummy.position.copy(base).addScaledVector(inwardDir, 1.78).addScaledVector(WORLD_UP, -0.05);
      dummy.scale.set(1, 1, 1);
      dummy.rotation.set(0, lampRotY, 0);
      dummy.updateMatrix();
      lampMatrices.push(dummy.matrix.clone());

      dummy.position.copy(base).addScaledVector(WORLD_UP, 4.5);
      dummy.rotation.set(0, Math.atan2(f.tangent.x, f.tangent.z), 0);
      dummy.updateMatrix();
      poles.setMatrixAt(i, dummy.matrix);

      dummy.position.copy(base).addScaledVector(f.right, -side * 1.1).addScaledVector(WORLD_UP, 8.9);
      dummy.updateMatrix();
      bulbs.setMatrixAt(i, dummy.matrix);
    }
    poles.instanceMatrix.needsUpdate = true;
    bulbs.instanceMatrix.needsUpdate = true;
    disposables.push(poleGeo, poleMat, bulbGeo, bulbMat);
    root.add(poles, bulbs);

    mountInstancedGLBProp(root, './assets/models/props/street_lamp.glb', lampMatrices, {
      disposables,
      isDisposed,
      fallbackObjects: [poles, bulbs],
      castShadow: false,
      receiveShadow: true,
      skipSSAO: true,
      envMapIntensity: 1.05
    });
  }

  // Coastal villas along Costa Azzurra (instanced GLB)
  if (biome === 'coastal') {
    const villaCount = 14;
    const vGeo = new THREE.BoxGeometry(11, 6.5, 14);
    const vMat = new THREE.MeshStandardMaterial({
      map: concretePBR.map,
      normalMap: concretePBR.normalMap,
      roughnessMap: concretePBR.roughnessMap,
      color: '#f3e7d3',
      roughness: 0.82
    });
    const roofGeo = new THREE.ConeGeometry(9.5, 3.0, 4);
    const roofMat = new THREE.MeshStandardMaterial({ color: '#b45332', roughness: 0.8 });
    const villas = new THREE.InstancedMesh(vGeo, vMat, villaCount);
    const roofs = new THREE.InstancedMesh(roofGeo, roofMat, villaCount);
    const villaMatrices = [];
    for (let i = 0; i < villaCount; i++) {
      const f = spline.frames[(i * 35 + 8) % N];
      const base = f.pos.clone().addScaledVector(f.right, -(f.width * 0.5 + 24));
      const rotY = Math.atan2(f.tangent.x, f.tangent.z);

      dummy.position.copy(base).addScaledVector(WORLD_UP, -0.5);
      dummy.scale.set(1, 1, 1);
      dummy.rotation.set(0, rotY, 0);
      dummy.updateMatrix();
      villaMatrices.push(dummy.matrix.clone());

      dummy.position.copy(base).addScaledVector(WORLD_UP, 2.5);
      dummy.updateMatrix();
      villas.setMatrixAt(i, dummy.matrix);

      dummy.position.copy(base).addScaledVector(WORLD_UP, 7.2);
      dummy.rotation.set(0, rotY + Math.PI * 0.25, 0);
      dummy.updateMatrix();
      roofs.setMatrixAt(i, dummy.matrix);
    }
    villas.instanceMatrix.needsUpdate = true;
    roofs.instanceMatrix.needsUpdate = true;
    disposables.push(vGeo, vMat, roofGeo, roofMat);
    root.add(villas, roofs);

    mountInstancedGLBProp(root, './assets/models/props/villa_mediterranean.glb', villaMatrices, {
      disposables,
      isDisposed,
      fallbackObjects: [villas, roofs],
      castShadow: true,
      receiveShadow: true,
      skipSSAO: true,
      envMapIntensity: 0.52,
      colorTint: '#d4ccbe'
    });
  }

  // Blender-Sculpted FIA Safety Tire Barriers at Outer High-Curvature Corners
  const cornerFrames = [];
  const step = Math.max(4, Math.floor(N / 64));
  for (let i = 0; i < N; i += step) {
    const f = spline.frames[i];
    if (Math.abs(f.curvature) > 0.012 && !f.isPitZone) {
      cornerFrames.push(f);
    }
  }
  const barrierPool = cornerFrames.length >= 8
    ? cornerFrames.slice(0, 14)
    : Array.from({ length: 14 }, (_, k) => spline.frames[Math.floor((k / 14) * N)]).filter((f) => !f.isPitZone);

  const barrierMatrices = [];
  for (const f of barrierPool) {
    const side = f.curvature > 0 ? 1 : -1;
    const base = f.pos.clone().addScaledVector(f.right, side * (f.width * 0.5 + 4.0));
    const rotY = Math.atan2(f.tangent.x, f.tangent.z) + (side < 0 ? Math.PI : 0);
    dummy.position.copy(base).addScaledVector(WORLD_UP, -0.02);
    dummy.scale.set(1, 1, 1);
    dummy.rotation.set(0, rotY, 0);
    dummy.updateMatrix();
    barrierMatrices.push(dummy.matrix.clone());
  }
  mountInstancedGLBProp(root, './assets/models/props/tire_barrier.glb', barrierMatrices, {
    disposables,
    isDisposed,
    castShadow: true,
    receiveShadow: true,
    envMapIntensity: 0.75
  });
}
