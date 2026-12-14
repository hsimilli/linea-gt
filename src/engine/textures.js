import * as THREE from 'three';

const CACHE = new Map();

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
  const tex = new THREE.CanvasTexture(normCanvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

export function getAsphaltPBR(baseHex = '#2a2d34') {
  const key = `asphalt:${baseHex}`;
  if (CACHE.has(key)) return CACHE.get(key);

  const W = 512;
  const H = 512;
  const rand = seededRand(4207);

  const mapC = document.createElement('canvas');
  mapC.width = W;
  mapC.height = H;
  const mCtx = mapC.getContext('2d');

  const hC = document.createElement('canvas');
  hC.width = W;
  hC.height = H;
  const hCtx = hC.getContext('2d');

  const rC = document.createElement('canvas');
  rC.width = W;
  rC.height = H;
  const rCtx = rC.getContext('2d');

  mCtx.fillStyle = baseHex;
  mCtx.fillRect(0, 0, W, H);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, W, H);
  rCtx.fillStyle = '#c8c8c8';
  rCtx.fillRect(0, 0, W, H);

  // Fine bitumen + granite mineral aggregate
  for (let i = 0; i < 24000; i++) {
    const x = Math.floor(rand() * W);
    const y = Math.floor(rand() * H);
    const s = rand() > 0.85 ? 2 : 1;
    const v = Math.floor(28 + rand() * 44);
    mCtx.fillStyle = `rgba(${v},${v + 2},${v + 5},0.42)`;
    mCtx.fillRect(x, y, s, s);

    const hv = Math.floor(95 + rand() * 75);
    hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
    hCtx.fillRect(x, y, s, s);
  }

  // Subtle rubberized racing groove & polished smoothness
  const groove = mCtx.createLinearGradient(0, 0, W, 0);
  groove.addColorStop(0.0, 'rgba(245,248,252,0.72)');
  groove.addColorStop(0.018, 'rgba(245,248,252,0.72)');
  groove.addColorStop(0.025, 'rgba(0,0,0,0)');
  groove.addColorStop(0.24, 'rgba(0,0,0,0.28)');
  groove.addColorStop(0.38, 'rgba(0,0,0,0.06)');
  groove.addColorStop(0.62, 'rgba(0,0,0,0.06)');
  groove.addColorStop(0.76, 'rgba(0,0,0,0.28)');
  groove.addColorStop(0.975, 'rgba(0,0,0,0)');
  groove.addColorStop(0.982, 'rgba(245,248,252,0.72)');
  groove.addColorStop(1.0, 'rgba(245,248,252,0.72)');
  mCtx.fillStyle = groove;
  mCtx.fillRect(0, 0, W, H);

  // Lower roughness along polished tire tracks
  const rGrad = rCtx.createLinearGradient(0, 0, W, 0);
  rGrad.addColorStop(0.0, '#d8d8d8');
  rGrad.addColorStop(0.26, '#969696');
  rGrad.addColorStop(0.5, '#c4c4c4');
  rGrad.addColorStop(0.74, '#969696');
  rGrad.addColorStop(1.0, '#d8d8d8');
  rCtx.fillStyle = rGrad;
  rCtx.fillRect(0, 0, W, H);

  // Subtle weathered tar micro-seams
  mCtx.strokeStyle = 'rgba(12,14,18,0.45)';
  mCtx.lineWidth = 1.2;
  for (let c = 0; c < 6; c++) {
    mCtx.beginPath();
    let cx = rand() * W;
    let cy = rand() * H;
    mCtx.moveTo(cx, cy);
    for (let k = 0; k < 5; k++) {
      cx += (rand() - 0.5) * 48;
      cy += 20 + rand() * 35;
      mCtx.lineTo(cx, cy);
    }
    mCtx.stroke();
  }

  const map = new THREE.CanvasTexture(mapC);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const roughnessMap = new THREE.CanvasTexture(rC);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;

  const normalMap = generateNormalFromHeight(hC, 1.8);
  const res = { map, normalMap, roughnessMap };
  CACHE.set(key, res);
  return res;
}

export function getCurbPBR(colorA = '#d9232e', colorB = '#eceff4') {
  const key = `curb:${colorA}:${colorB}`;
  if (CACHE.has(key)) return CACHE.get(key);

  const W = 128;
  const H = 256;
  const rand = seededRand(881);

  const mC = document.createElement('canvas');
  mC.width = W;
  mC.height = H;
  const mCtx = mC.getContext('2d');

  const hC = document.createElement('canvas');
  hC.width = W;
  hC.height = H;
  const hCtx = hC.getContext('2d');

  mCtx.fillStyle = colorA;
  mCtx.fillRect(0, 0, W, H / 2);
  mCtx.fillStyle = colorB;
  mCtx.fillRect(0, H / 2, W, H / 2);

  // Serrated FIA curb bevel ridges
  for (let y = 0; y < H; y += 16) {
    const g = hCtx.createLinearGradient(0, y, 0, y + 16);
    g.addColorStop(0, '#555555');
    g.addColorStop(0.5, '#e8e8e8');
    g.addColorStop(1, '#555555');
    hCtx.fillStyle = g;
    hCtx.fillRect(0, y, W, 16);
  }
  // Rubber tire scuff marks on curbs
  for (let i = 0; i < 650; i++) {
    mCtx.fillStyle = `rgba(18,20,24,${0.05 + rand() * 0.16})`;
    mCtx.fillRect(rand() * W, rand() * H, 2 + rand() * 6, 1 + rand() * 3);
  }

  const map = new THREE.CanvasTexture(mC);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const normalMap = generateNormalFromHeight(hC, 3.0);
  const res = { map, normalMap };
  CACHE.set(key, res);
  return res;
}

export function getTerrainPBR(biome = 'mountain') {
  const key = `terrain:${biome}`;
  if (CACHE.has(key)) return CACHE.get(key);

  const W = 512;
  const H = 512;
  const rand = seededRand(biome.length * 911 + 37);

  const mC = document.createElement('canvas');
  mC.width = W;
  mC.height = H;
  const mCtx = mC.getContext('2d');

  const hC = document.createElement('canvas');
  hC.width = W;
  hC.height = H;
  const hCtx = hC.getContext('2d');

  const palettes = {
    mountain: ['#35492e', '#495d3d', '#5c6157'],
    coastal: ['#596944', '#8f7d5d', '#a8997a'],
    desert: ['#a84f2b', '#c66739', '#7d341a'],
    snow: ['#dce6f2', '#c8d6e6', '#eef4fc'],
    city: ['#353a42', '#424852', '#2b3038'],
    oval: ['#2f4d28', '#3c6132', '#264020'],
    rainforest: ['#263a21', '#344c2b', '#1d2d19'],
    bay: ['#2c323b', '#3a424d', '#22272e']
  };
  const pal = palettes[biome] || palettes.mountain;
  mCtx.fillStyle = pal[0];
  mCtx.fillRect(0, 0, W, H);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, W, H);

  for (let i = 0; i < 18000; i++) {
    const x = rand() * W;
    const y = rand() * H;
    const r = 1 + rand() * 5;
    mCtx.fillStyle = pal[Math.floor(rand() * pal.length)];
    mCtx.globalAlpha = 0.25 + rand() * 0.35;
    mCtx.fillRect(x, y, r, r);

    const hv = Math.floor(70 + rand() * 115);
    hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
    hCtx.globalAlpha = 0.35;
    hCtx.fillRect(x, y, r, r);
  }
  mCtx.globalAlpha = 1;
  hCtx.globalAlpha = 1;

  // Stratification bands on desert sandstone
  if (biome === 'desert') {
    for (let y = 0; y < H; y += 12) {
      mCtx.fillStyle = y % 24 === 0 ? 'rgba(220,130,75,0.22)' : 'rgba(90,32,16,0.22)';
      mCtx.fillRect(0, y, W, 6);
    }
  }

  const map = new THREE.CanvasTexture(mC);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(36, 36);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const normalMap = generateNormalFromHeight(hC, 2.2);
  normalMap.repeat.set(36, 36);

  const res = { map, normalMap };
  CACHE.set(key, res);
  return res;
}

export function getCarbonPBR() {
  if (CACHE.has('carbon')) return CACHE.get('carbon');

  const W = 64;
  const H = 64;
  const mC = document.createElement('canvas');
  mC.width = W;
  mC.height = H;
  const mCtx = mC.getContext('2d');

  const hC = document.createElement('canvas');
  hC.width = W;
  hC.height = H;
  const hCtx = hC.getContext('2d');

  mCtx.fillStyle = '#14171c';
  mCtx.fillRect(0, 0, W, H);
  hCtx.fillStyle = '#505050';
  hCtx.fillRect(0, 0, W, H);

  for (let y = 0; y < H; y += 8) {
    for (let x = 0; x < W; x += 8) {
      const diag = ((x + y) / 8) % 2 === 0;
      mCtx.fillStyle = diag ? '#262b33' : '#171b21';
      mCtx.fillRect(x, y, 7, 4);
      hCtx.fillStyle = diag ? '#d0d0d0' : '#707070';
      hCtx.fillRect(x, y, 7, 4);
    }
  }

  const map = new THREE.CanvasTexture(mC);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(14, 14);
  map.colorSpace = THREE.SRGBColorSpace;

  const normalMap = generateNormalFromHeight(hC, 1.5);
  normalMap.repeat.set(14, 14);

  const res = { map, normalMap };
  CACHE.set('carbon', res);
  return res;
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
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(18, 18);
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

  // Concentric brushed machining grooves
  for (let r = 20; r < 126; r += 4) {
    ctx.strokeStyle = r % 8 === 0 ? 'rgba(40,44,50,0.35)' : 'rgba(220,226,234,0.28)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(128, 128, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Cross-drilled ventilation holes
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
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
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

  // Rounded-rect soft ambient occlusion underneath chassis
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

  const tex = new THREE.CanvasTexture(c);
  CACHE.set('contactShadow', tex);
  return tex;
}

export function getBuildingFacadePBR(isNight = false) {
  const key = `bldg:${isNight ? 'night' : 'day'}`;
  if (CACHE.has(key)) return CACHE.get(key);

  const W = 256;
  const H = 512;
  const rand = seededRand(isNight ? 3141 : 2718);

  const mC = document.createElement('canvas');
  mC.width = W;
  mC.height = H;
  const mCtx = mC.getContext('2d');

  const eC = document.createElement('canvas');
  eC.width = W;
  eC.height = H;
  const eCtx = eC.getContext('2d');

  mCtx.fillStyle = isNight ? '#151b26' : '#2f3a48';
  mCtx.fillRect(0, 0, W, H);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, W, H);

  for (let y = 12; y < H - 12; y += 20) {
    for (let x = 12; x < W - 12; x += 24) {
      const lit = rand() > (isNight ? 0.36 : 0.72);
      const warm = rand() > 0.4;
      mCtx.fillStyle = lit
        ? (isNight ? (warm ? '#ffd59a' : '#b7dcff') : '#7ca4cc')
        : (isNight ? '#1d2638' : '#242e3b');
      mCtx.fillRect(x, y, 16, 12);

      if (lit && isNight) {
        eCtx.fillStyle = warm ? '#ffcf86' : '#9ed0ff';
        eCtx.fillRect(x, y, 16, 12);
      }
    }
    // Floor spandrel beam
    mCtx.fillStyle = '#1b2029';
    mCtx.fillRect(0, y + 14, W, 4);
  }

  const map = new THREE.CanvasTexture(mC);
  map.colorSpace = THREE.SRGBColorSpace;
  const emissiveMap = new THREE.CanvasTexture(eC);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;

  const res = { map, emissiveMap };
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

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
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
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  CACHE.set('crowd', tex);
  return tex;
}
