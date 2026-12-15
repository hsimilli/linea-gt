import * as THREE from 'three';

const CACHE = new Map();
const MANAGED_TEXTURES = new Set();
let MAX_ANISOTROPY = 8;
let sharedLoader = null;

function getLoader() {
  if (!sharedLoader && typeof THREE.TextureLoader === 'function') {
    sharedLoader = new THREE.TextureLoader();
  }
  return sharedLoader;
}

function registerTexture(tex, { wrap = true, repeatX = 1, repeatY = 1, srgb = false, markNeedsUpdate = true } = {}) {
  if (!tex) return tex;
  if (wrap) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = MAX_ANISOTROPY;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  if (markNeedsUpdate) {
    tex.needsUpdate = true;
  }
  MANAGED_TEXTURES.add(tex);
  return tex;
}

export function setTextureAnisotropy(maxAniso = 8) {
  const clamped = Math.max(4, Math.min(16, Math.floor(Number(maxAniso) || 8)));
  MAX_ANISOTROPY = clamped;
  for (const tex of MANAGED_TEXTURES) {
    tex.anisotropy = clamped;
    if (tex.image) tex.needsUpdate = true;
  }
}

function makeFallbackCanvasTex(fillHex, srgb = false, repeatX = 1, repeatY = 1) {
  const c = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  if (c) {
    c.width = 4;
    c.height = 4;
    const ctx = c.getContext('2d');
    ctx.fillStyle = fillHex;
    ctx.fillRect(0, 0, 4, 4);
    const tex = new THREE.CanvasTexture(c);
    return registerTexture(tex, { repeatX, repeatY, srgb });
  }
  const tex = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
  return registerTexture(tex, { repeatX, repeatY, srgb });
}

export function loadPBRTextureSet(name, { repeatX = 1, repeatY = 1 } = {}) {
  const key = `pbr:${name}:${repeatX}:${repeatY}`;
  if (CACHE.has(key)) return CACHE.get(key);

  const loader = getLoader();
  const baseUrl = `./assets/textures/${name}`;

  let pending = 0;
  let resolveReady;
  const ready = new Promise((res) => {
    resolveReady = res;
  });

  const onTexDone = () => {
    pending -= 1;
    if (pending <= 0) {
      resObj.isLoaded = true;
      resolveReady(resObj);
    }
  };

  let map;
  let normalMap;
  let roughnessMap;

  if (loader && typeof document !== 'undefined') {
    pending = 3;
    map = loader.load(`${baseUrl}_albedo.png`, onTexDone, undefined, onTexDone);
    normalMap = loader.load(`${baseUrl}_normal.png`, onTexDone, undefined, onTexDone);
    roughnessMap = loader.load(`${baseUrl}_roughness.png`, onTexDone, undefined, onTexDone);
    registerTexture(map, { repeatX, repeatY, srgb: true, markNeedsUpdate: false });
    registerTexture(normalMap, { repeatX, repeatY, srgb: false, markNeedsUpdate: false });
    registerTexture(roughnessMap, { repeatX, repeatY, srgb: false, markNeedsUpdate: false });
  } else {
    map = makeFallbackCanvasTex('#40444c', true, repeatX, repeatY);
    normalMap = makeFallbackCanvasTex('#8080ff', false, repeatX, repeatY);
    roughnessMap = makeFallbackCanvasTex('#b0b0b0', false, repeatX, repeatY);
  }

  const resObj = {
    map,
    normalMap,
    roughnessMap,
    isLoaded: pending === 0,
    ready
  };
  if (pending === 0) resolveReady(resObj);

  CACHE.set(key, resObj);
  return resObj;
}

function seededRand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function generateNormalFromHeight(heightCanvas, strength = 2.5) {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const ctx = heightCanvas.getContext('2d');
  const src = ctx.getImageData(0, 0, w, h).data;
  const out = ctx.createImageData(w, h);
  const dst = out.data;

  const sample = (x, y) => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return src[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dy = (bl + 2 * b + br) - (tl + 2 * t + tr);
      let nx = -dx * strength;
      let ny = -dy * strength;
      let nz = 1.0;
      const inv = 1 / Math.hypot(nx, ny, nz);
      nx *= inv;
      ny *= inv;
      nz *= inv;

      const idx = (y * w + x) * 4;
      dst[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }

  const normCanvas = document.createElement('canvas');
  normCanvas.width = w;
  normCanvas.height = h;
  normCanvas.getContext('2d').putImageData(out, 0, 0);
  return registerTexture(new THREE.CanvasTexture(normCanvas), { wrap: true, srgb: false });
}

export function getAsphaltPBR(_baseHex = '#2a2d34') {
  return loadPBRTextureSet('asphalt', { repeatX: 2, repeatY: 1 });
}

export function getCurbPBR(_colorA = '#d9232e', _colorB = '#eceff4') {
  return loadPBRTextureSet('curb', { repeatX: 1, repeatY: 1 });
}

export function getTerrainPBR(biome = 'mountain') {
  const assetName =
    biome === 'desert' ? 'terrain_desert'
      : biome === 'snow' ? 'terrain_snow'
      : (biome === 'city' || biome === 'bay') ? 'concrete_wall'
      : 'terrain_alpine';
  const rep = (biome === 'city' || biome === 'bay') ? 28 : 42;
  return loadPBRTextureSet(assetName, { repeatX: rep, repeatY: rep });
}

export function getCarbonPBR() {
  return loadPBRTextureSet('carbon_fiber', { repeatX: 10, repeatY: 10 });
}

export function getConcreteWallPBR(repeatX = 1, repeatY = 1) {
  return loadPBRTextureSet('concrete_wall', { repeatX, repeatY });
}

export function getTireRubberPBR() {
  return loadPBRTextureSet('tire_rubber', { repeatX: 4, repeatY: 1 });
}

export function getRockCliffPBR() {
  return loadPBRTextureSet('rock_cliff', { repeatX: 2, repeatY: 2 });
}

export function getFoliageCanopyPBR() {
  return loadPBRTextureSet('foliage_canopy', { repeatX: 2, repeatY: 2 });
}

export function getMetallicFlakeNormalTex() {
  if (CACHE.has('flake')) return CACHE.get('flake');
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(128, 128);
  const rand = seededRand(909);
  for (let i = 0; i < img.data.length; i += 4) {
    img.data[i] = Math.floor(118 + rand() * 20);
    img.data[i + 1] = Math.floor(118 + rand() * 20);
    img.data[i + 2] = 252;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = registerTexture(new THREE.CanvasTexture(c), { repeatX: 18, repeatY: 18, srgb: false });
  CACHE.set('flake', tex);
  return tex;
}

export function getBrakeRotorTex() {
  if (CACHE.has('rotor')) return CACHE.get('rotor');
  const W = 256;
  const H = 256;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#8b929c';
  ctx.fillRect(0, 0, W, H);

  for (let r = 20; r < 126; r += 4) {
    ctx.strokeStyle = r % 8 === 0 ? 'rgba(40,44,50,0.35)' : 'rgba(220,226,234,0.28)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(128, 128, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = '#242830';
  for (let a = 0; a < 18; a++) {
    const ang = (a / 18) * Math.PI * 2;
    for (let k = 0; k < 3; k++) {
      const rr = 66 + k * 20;
      const hx = 128 + Math.cos(ang + k * 0.14) * rr;
      const hy = 128 + Math.sin(ang + k * 0.14) * rr;
      ctx.beginPath();
      ctx.arc(hx, hy, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = registerTexture(new THREE.CanvasTexture(c), { wrap: false, srgb: true });
  CACHE.set('rotor', tex);
  return tex;
}

export function getContactShadowTex() {
  if (CACHE.has('contactShadow')) return CACHE.get('contactShadow');
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 512);

  const grad = ctx.createRadialGradient(128, 256, 40, 128, 256, 220);
  grad.addColorStop(0.0, 'rgba(0, 0, 0, 0.88)');
  grad.addColorStop(0.45, 'rgba(0, 0, 0, 0.62)');
  grad.addColorStop(0.78, 'rgba(0, 0, 0, 0.22)');
  grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
  ctx.save();
  ctx.scale(0.62, 1.0);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 412, 512);
  ctx.restore();

  const tex = registerTexture(new THREE.CanvasTexture(c), { wrap: false, srgb: false });
  CACHE.set('contactShadow', tex);
  return tex;
}

export function getBuildingFacadePBR(isNight = false) {
  const key = `bldg:${isNight ? 'night' : 'day'}`;
  if (CACHE.has(key)) return CACHE.get(key);

  const aiFacade = loadPBRTextureSet('building_facade', { repeatX: 1, repeatY: 2 });

  const W = 256;
  const H = 512;
  const rand = seededRand(isNight ? 3141 : 2718);
  const eC = document.createElement('canvas');
  eC.width = W;
  eC.height = H;
  const eCtx = eC.getContext('2d');
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, W, H);

  if (isNight) {
    // Aligned window emission grid matching facade storeys
    const cols = 10;
    const rows = 16;
    const cw = W / cols;
    const rh = H / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (rand() > 0.42) {
          const warm = rand() > 0.38;
          eCtx.fillStyle = warm ? '#ffcf86' : '#9ed0ff';
          eCtx.fillRect(c * cw + 3, r * rh + 4, cw - 6, rh - 8);
        }
      }
    }
  }

  const emissiveMap = registerTexture(new THREE.CanvasTexture(eC), { repeatX: 1, repeatY: 2, srgb: true });
  const res = {
    map: aiFacade.map,
    normalMap: aiFacade.normalMap,
    roughnessMap: aiFacade.roughnessMap,
    emissiveMap
  };
  CACHE.set(key, res);
  return res;
}

export function getSponsorBoardTex() {
  if (CACHE.has('sponsor')) return CACHE.get('sponsor');
  const W = 512;
  const H = 64;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#12151c';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#e11d2a';
  ctx.fillRect(0, 0, 14, H);
  ctx.fillRect(256, 0, 10, H);

  ctx.fillStyle = '#f3f5f8';
  ctx.font = 'bold 28px sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('LINEA GT', 28, 33);

  ctx.fillStyle = '#d4a64a';
  ctx.font = 'bold 22px monospace';
  ctx.fillText('APEX MOTORSPORT', 282, 33);

  const tex = registerTexture(new THREE.CanvasTexture(c), { wrap: true, srgb: true });
  CACHE.set('sponsor', tex);
  return tex;
}

export function getGrandstandCrowdTex() {
  if (CACHE.has('crowd')) return CACHE.get('crowd');
  const W = 256;
  const H = 128;
  const rand = seededRand(5150);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#2d333d';
  ctx.fillRect(0, 0, W, H);

  const colors = ['#e11d2a', '#f8fafc', '#38bdf8', '#d4a64a', '#94a3b8', '#ef4444'];
  for (let row = 8; row < H; row += 12) {
    ctx.fillStyle = '#3f4754';
    ctx.fillRect(0, row, W, 3);
    for (let x = 4; x < W - 4; x += 6) {
      if (rand() > 0.18) {
        ctx.fillStyle = colors[Math.floor(rand() * colors.length)];
        ctx.fillRect(x, row - 6, 4, 6);
      }
    }
  }
  const tex = registerTexture(new THREE.CanvasTexture(c), { wrap: true, srgb: true });
  CACHE.set('crowd', tex);
  return tex;
}
