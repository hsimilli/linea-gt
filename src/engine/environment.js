import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { loadHDRI } from './assetManager.js';

const WEATHER_HDRI_MAP = {
  showroom: './assets/hdris/studio_showroom.hdr',
  clear: './assets/hdris/daylight_clear.hdr',
  sunset: './assets/hdris/golden_sunset.hdr',
  night: './assets/hdris/night_city.hdr',
  storm: './assets/hdris/night_city.hdr',
  rain: './assets/hdris/overcast_rain.hdr',
  overcast: './assets/hdris/overcast_rain.hdr',
  heat: './assets/hdris/desert_sun.hdr',
  snow: './assets/hdris/desert_sun.hdr'
};

export class EnvironmentManager {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.weather = null;
    this.time = 0;
    this.frameCounter = 0;
    this._envLoadSeq = 0;
    this._activeHdrUrl = null;

    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.pmrem.compileEquirectangularShader();
    this.envRT = null;

    // Physical Preetham Sky + Volumetric Clouds (Daylight / Sunset / Overcast / Rain / Snow / Heat)
    this.physicalSky = new Sky();
    this._calibratePhysicalSkyShader(this.physicalSky);
    this.physicalSky.scale.setScalar(4500);
    this.physicalSky.userData.skipSSAO = true;
    this.scene.add(this.physicalSky);

    // Night / Starry / Studio Dome (used when isNight or Showroom)
    this.skyUniforms = {
      uTopColor: { value: new THREE.Color('#070b14') },
      uHorizonColor: { value: new THREE.Color('#1a2738') },
      uSunDir: { value: new THREE.Vector3(0.4, 0.5, -0.7).normalize() },
      uSunColor: { value: new THREE.Color('#a2bfe6') },
      uNightStars: { value: 1.0 },
      uTime: { value: 0.0 }
    };
    const skyGeo = new THREE.SphereGeometry(1900, 28, 18);
    const skyMat = new THREE.ShaderMaterial({
      uniforms: this.skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uNightStars;
        uniform float uTime;
        varying vec3 vDir;
        float hash(vec3 p) {
          p = fract(p * 0.3183099 + 0.1);
          p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }
        float noise2(vec2 p) {
          vec2 i = floor(p); vec2 f = fract(p);
          vec2 u = f*f*(3.0-2.0*f);
          return mix(mix(hash(vec3(i,0.0)), hash(vec3(i+vec2(1,0),0.0)), u.x),
                     mix(hash(vec3(i+vec2(0,1),0.0)), hash(vec3(i+vec2(1,1),0.0)), u.x), u.y);
        }
        void main() {
          vec3 d = normalize(vDir);
          float h = clamp(d.y * 1.15, 0.0, 1.0);
          vec3 col = mix(uHorizonColor, uTopColor, pow(h, 0.58));
          float sunDot = max(0.0, dot(d, normalize(uSunDir)));
          col += uSunColor * pow(sunDot, 220.0) * 1.4;
          col += uSunColor * pow(sunDot, 16.0) * 0.25;
          if (uNightStars > 0.1 && d.y > 0.06) {
            float s = hash(floor(d * 260.0));
            if (s > 0.9968) col += vec3(0.85, 0.92, 1.0) * uNightStars;
          }
          if (d.y > 0.05) {
            vec2 cuv = d.xz / (d.y + 0.25) * 1.4 + vec2(uTime * 0.008, 0.0);
            float n = noise2(cuv) * 0.6 + noise2(cuv * 2.3) * 0.4;
            col = mix(col, uHorizonColor * 1.15, smoothstep(0.55, 0.85, n) * 0.32 * smoothstep(0.05, 0.25, d.y));
          }
          gl_FragColor = vec4(col, 1.0);
        }
      `
    });
    this.skyDome = new THREE.Mesh(skyGeo, skyMat);
    this.skyDome.visible = false;
    this.skyDome.userData.skipSSAO = true;
    this.scene.add(this.skyDome);

    // Adaptive Shadow Directional Light + Hemisphere Fill Light
    this.hemiLight = new THREE.HemisphereLight('#9ab4d6', '#2c332d', 0.85);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff4e0', 2.4);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 280;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.02;
    this.sunLight.shadow.radius = 2.4;
    this._setShadowExtent(42);
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Player Car Headlight SpotLights
    this.headlightL = new THREE.SpotLight('#e8f2ff', 0, 120, 0.56, 0.45, 1.1);
    this.headlightR = new THREE.SpotLight('#e8f2ff', 0, 120, 0.56, 0.45, 1.1);
    this.scene.add(this.headlightL, this.headlightL.target, this.headlightR, this.headlightR.target);

    // Dynamic Reflection CubeCamera
    this.cubeRenderTarget = new THREE.WebGLCubeRenderTarget(128, {
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      type: THREE.HalfFloatType
    });
    this.cubeCamera = new THREE.CubeCamera(0.5, 500, this.cubeRenderTarget);
    this.scene.add(this.cubeCamera);

    // Working Rearview Mirror RenderTarget & Camera
    this.mirrorTarget = new THREE.WebGLRenderTarget(192, 96);
    this.mirrorTarget.texture.wrapS = THREE.RepeatWrapping;
    this.mirrorTarget.texture.repeat.x = -1;
    this.mirrorTarget.texture.offset.x = 1;
    this.mirrorCamera = new THREE.PerspectiveCamera(58, 2.0, 0.4, 340);

    // Windshield Raindrops Canvas (cleared physically by dual wiper arcs)
    this.windshieldCanvas = document.createElement('canvas');
    this.windshieldCanvas.width = 256;
    this.windshieldCanvas.height = 128;
    this.windshieldCtx = this.windshieldCanvas.getContext('2d');
    this.windshieldTex = new THREE.CanvasTexture(this.windshieldCanvas);
    this.windshieldDrops = [];

    // GPU-driven Atmospheric, Rain, Snow, Tire Spray, and Collision Spark particle systems
    this._buildAtmosphereGpuParticles();
    this._buildRainSystem();
    this._buildSnowSystem();
    this._buildSpraySystem();
    this._buildSparkSystem();
  }

  _calibratePhysicalSkyShader(skyObj) {
    if (!skyObj?.material?.fragmentShader) return;
    skyObj.material.fragmentShader = skyObj.material.fragmentShader.replace(
      /gl_FragColor\s*=\s*vec4\(\s*texColor\s*,\s*1\.0\s*\);/,
      `vec3 linSky = max(texColor, vec3(0.0)) * 0.18;
      vec3 compressedSky = linSky / (1.0 + linSky * 0.65);
      gl_FragColor = vec4( compressedSky, 1.0 );`
    );
    skyObj.material.needsUpdate = true;
  }

  _setShadowExtent(halfSize) {
    const cam = this.sunLight.shadow.camera;
    if (cam.right !== halfSize) {
      cam.left = -halfSize;
      cam.right = halfSize;
      cam.top = halfSize;
      cam.bottom = -halfSize;
      cam.updateProjectionMatrix();
    }
  }

  setShadowQuality(quality) {
    const size = quality === 'ultra' ? 2048 : quality === 'high' ? 1536 : 1024;
    if (this.sunLight.shadow.mapSize.x !== size) {
      this.sunLight.shadow.mapSize.set(size, size);
      if (this.sunLight.shadow.map) {
        this.sunLight.shadow.map.dispose();
        this.sunLight.shadow.map = null;
      }
    }
  }

  _buildAtmosphereGpuParticles() {
    this.atmoCount = 1200;
    const dummyPos = new Float32Array(this.atmoCount * 3);
    const offsets = new Float32Array(this.atmoCount * 3);
    const seeds = new Float32Array(this.atmoCount);
    const scales = new Float32Array(this.atmoCount);

    for (let i = 0; i < this.atmoCount; i++) {
      offsets[i * 3] = (Math.random() - 0.5) * 48;
      offsets[i * 3 + 1] = Math.random() * 18;
      offsets[i * 3 + 2] = (Math.random() - 0.5) * 48;
      seeds[i] = Math.random();
      scales[i] = 0.7 + Math.random() * 1.4;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(dummyPos, 3));
    geo.setAttribute('aOffset', new THREE.BufferAttribute(offsets, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    geo.setAttribute('aScale', new THREE.BufferAttribute(scales, 1));

    this.atmoUniforms = {
      uTime: { value: 0 },
      uCameraPos: { value: new THREE.Vector3() },
      uColor: { value: new THREE.Color('#ffdca8') },
      uOpacity: { value: 0.35 }
    };

    const mat = new THREE.ShaderMaterial({
      uniforms: this.atmoUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: true,
      vertexShader: `
        attribute vec3 aOffset;
        attribute float aSeed;
        attribute float aScale;
        uniform float uTime;
        uniform vec3 uCameraPos;
        varying float vAlpha;
        void main() {
          vec3 box = vec3(48.0, 18.0, 48.0);
          vec3 drift = vec3(
            uTime * (0.45 + aSeed * 0.5) + sin(uTime * 0.8 + aSeed * 12.0) * 0.8,
            sin(uTime * 0.65 + aSeed * 19.0) * 0.7,
            cos(uTime * 0.7 + aSeed * 15.0) * 0.6
          );
          vec3 worldPos = mod(aOffset + drift - uCameraPos + 0.5 * box, box) - 0.5 * box + uCameraPos;
          worldPos.y = max(0.25, worldPos.y);
          vec4 mvPosition = modelViewMatrix * vec4(worldPos, 1.0);
          float dist = length(mvPosition.xyz);
          gl_PointSize = clamp(aScale * 26.0 / max(1.2, -mvPosition.z), 1.2, 6.5);
          float fadeDist = smoothstep(2.0, 5.5, dist) * (1.0 - smoothstep(15.0, 24.0, dist));
          float shimmer = 0.5 + 0.5 * sin(uTime * 2.2 + aSeed * 25.0);
          vAlpha = fadeDist * shimmer;
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uOpacity;
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          if (d > 0.5) discard;
          float soft = pow(1.0 - d * 2.0, 2.0);
          gl_FragColor = vec4(uColor * 0.75, soft * vAlpha * uOpacity);
        }
      `
    });

    this.atmoPoints = new THREE.Points(geo, mat);
    this.atmoPoints.frustumCulled = false;
    this.atmoPoints.userData.skipSSAO = true;
    this.scene.add(this.atmoPoints);
  }

  _buildRainSystem() {
    this.rainCount = 1200;
    const vertCount = this.rainCount * 2;
    const dummyPos = new Float32Array(vertCount * 3);
    const seeds = new Float32Array(vertCount * 3);
    const endFlags = new Float32Array(vertCount);
    const lens = new Float32Array(vertCount);

    for (let i = 0; i < this.rainCount; i++) {
      const sx = (Math.random() - 0.5) * 46;
      const sy = Math.random() * 26;
      const sz = (Math.random() - 0.5) * 46;
      const l = 0.75 + Math.random() * 0.85;
      for (let k = 0; k < 2; k++) {
        const vi = i * 2 + k;
        seeds[vi * 3] = sx;
        seeds[vi * 3 + 1] = sy;
        seeds[vi * 3 + 2] = sz;
        endFlags[vi] = k;
        lens[vi] = l;
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(dummyPos, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3));
    geo.setAttribute('aEndFlag', new THREE.BufferAttribute(endFlags, 1));
    geo.setAttribute('aLen', new THREE.BufferAttribute(lens, 1));

    this.rainUniforms = {
      uTime: { value: 0 },
      uCameraPos: { value: new THREE.Vector3() },
      uForward: { value: new THREE.Vector3(0, 0, -1) },
      uSpeedTilt: { value: 0 },
      uFallSpeed: { value: 38.0 }
    };

    const mat = new THREE.ShaderMaterial({
      uniforms: this.rainUniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: `
        attribute vec3 aSeed;
        attribute float aEndFlag;
        attribute float aLen;
        uniform float uTime;
        uniform vec3 uCameraPos;
        uniform vec3 uForward;
        uniform float uSpeedTilt;
        uniform float uFallSpeed;
        varying float vTip;
        void main() {
          vec3 box = vec3(46.0, 26.0, 46.0);
          vec3 fall = vec3(0.0, -uTime * uFallSpeed, 0.0);
          vec3 worldPos = mod(aSeed + fall - uCameraPos + 0.5 * box, box) - 0.5 * box + uCameraPos;
          worldPos += aEndFlag * vec3(-uForward.x * uSpeedTilt * 0.42 + 0.14, aLen, -uForward.z * uSpeedTilt * 0.42);
          vTip = aEndFlag;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(worldPos, 1.0);
        }
      `,
      fragmentShader: `
        varying float vTip;
        void main() {
          float a = mix(0.42, 0.14, vTip);
          gl_FragColor = vec4(0.82, 0.90, 0.98, a);
        }
      `
    });

    this.rainLines = new THREE.LineSegments(geo, mat);
    this.rainLines.frustumCulled = false;
    this.rainLines.visible = false;
    this.rainLines.userData.skipSSAO = true;
    this.scene.add(this.rainLines);
  }

  _buildSnowSystem() {
    this.snowCount = 1400;
    const dummyPos = new Float32Array(this.snowCount * 3);
    const seeds = new Float32Array(this.snowCount * 3);
    const phases = new Float32Array(this.snowCount);
    const sizes = new Float32Array(this.snowCount);

    for (let i = 0; i < this.snowCount; i++) {
      seeds[i * 3] = (Math.random() - 0.5) * 54;
      seeds[i * 3 + 1] = Math.random() * 26;
      seeds[i * 3 + 2] = (Math.random() - 0.5) * 54;
      phases[i] = Math.random() * Math.PI * 2;
      sizes[i] = 0.7 + Math.random() * 1.1;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(dummyPos, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));

    this.snowUniforms = {
      uTime: { value: 0 },
      uCameraPos: { value: new THREE.Vector3() }
    };

    const mat = new THREE.ShaderMaterial({
      uniforms: this.snowUniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: `
        attribute vec3 aSeed;
        attribute float aPhase;
        attribute float aSize;
        uniform float uTime;
        uniform vec3 uCameraPos;
        varying float vAlpha;
        void main() {
          vec3 box = vec3(54.0, 26.0, 54.0);
          vec3 drift = vec3(
            sin(uTime * 1.3 + aPhase) * 1.4,
            -uTime * 3.8,
            cos(uTime * 1.1 + aPhase * 1.3) * 1.1
          );
          vec3 worldPos = mod(aSeed + drift - uCameraPos + 0.5 * box, box) - 0.5 * box + uCameraPos;
          vec4 mvPosition = modelViewMatrix * vec4(worldPos, 1.0);
          gl_PointSize = clamp(aSize * 95.0 / max(1.0, -mvPosition.z), 2.0, 18.0);
          float dist = length(mvPosition.xyz);
          vAlpha = smoothstep(0.8, 3.0, dist) * (1.0 - smoothstep(18.0, 27.0, dist));
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          if (d > 0.5) discard;
          float soft = pow(1.0 - d * 2.0, 1.6);
          gl_FragColor = vec4(0.95, 0.98, 1.0, soft * vAlpha * 0.85);
        }
      `
    });

    this.snowPoints = new THREE.Points(geo, mat);
    this.snowPoints.frustumCulled = false;
    this.snowPoints.visible = false;
    this.snowPoints.userData.skipSSAO = true;
    this.scene.add(this.snowPoints);
  }

  _buildSpraySystem() {
    this.sprayMax = 560;
    this.sprayCursor = 0;

    const pos = new Float32Array(this.sprayMax * 3);
    const vel = new Float32Array(this.sprayMax * 3);
    const meta = new Float32Array(this.sprayMax * 4); // x=bornTime, y=maxLife, z=size, w=kind(0=water,1=snow,2=smoke)
    for (let i = 0; i < this.sprayMax; i++) {
      pos[i * 3 + 1] = -500;
      meta[i * 4] = -100;
      meta[i * 4 + 1] = 0.01;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aVel', new THREE.BufferAttribute(vel, 3));
    geo.setAttribute('aMeta', new THREE.BufferAttribute(meta, 4));

    this.sprayUniforms = { uTime: { value: 0 } };
    this.sprayMat = new THREE.ShaderMaterial({
      uniforms: this.sprayUniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: `
        attribute vec3 aVel;
        attribute vec4 aMeta;
        uniform float uTime;
        varying float vLifeFrac;
        varying float vKind;
        void main() {
          float age = uTime - aMeta.x;
          float maxLife = max(0.01, aMeta.y);
          if (age < 0.0 || age >= maxLife) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            gl_PointSize = 0.0;
            vLifeFrac = 1.0;
            vKind = 0.0;
            return;
          }
          vLifeFrac = age / maxLife;
          vKind = aMeta.w;
          vec3 worldPos = position + aVel * age + vec3(0.0, -1.45 * age * age, 0.0);
          vec4 mvPosition = modelViewMatrix * vec4(worldPos, 1.0);
          float expand = 0.75 + vLifeFrac * 1.65;
          gl_PointSize = clamp(aMeta.z * expand * 280.0 / max(1.0, -mvPosition.z), 2.0, 64.0);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        varying float vLifeFrac;
        varying float vKind;
        void main() {
          if (vLifeFrac >= 1.0) discard;
          float d = length(gl_PointCoord - vec2(0.5));
          if (d > 0.5) discard;
          float puff = pow(1.0 - d * 2.0, 1.8);
          float env = sin(vLifeFrac * 3.14159265);
          vec3 col = vKind > 1.5
            ? vec3(0.88, 0.90, 0.93)
            : vKind > 0.5
            ? vec3(0.95, 0.98, 1.0)
            : vec3(0.82, 0.89, 0.96);
          float baseOp = vKind > 1.5 ? 0.28 : vKind > 0.5 ? 0.44 : 0.34;
          gl_FragColor = vec4(col, puff * env * baseOp);
        }
      `
    });

    this.sprayPoints = new THREE.Points(geo, this.sprayMat);
    this.sprayPoints.frustumCulled = false;
    this.sprayPoints.userData.skipSSAO = true;
    this.scene.add(this.sprayPoints);
  }

  _buildSparkSystem() {
    this.sparkMax = 240;
    this.sparkCursor = 0;

    const pos = new Float32Array(this.sparkMax * 3);
    const vel = new Float32Array(this.sparkMax * 3);
    const meta = new Float32Array(this.sparkMax * 2); // x=bornTime, y=maxLife
    for (let i = 0; i < this.sparkMax; i++) {
      pos[i * 3 + 1] = -500;
      meta[i * 2] = -100;
      meta[i * 2 + 1] = 0.01;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aVel', new THREE.BufferAttribute(vel, 3));
    geo.setAttribute('aMeta', new THREE.BufferAttribute(meta, 2));

    this.sparkUniforms = { uTime: { value: 0 } };
    this.sparkMat = new THREE.ShaderMaterial({
      uniforms: this.sparkUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      vertexShader: `
        attribute vec3 aVel;
        attribute vec2 aMeta;
        uniform float uTime;
        varying float vLifeFrac;
        void main() {
          float age = uTime - aMeta.x;
          float maxLife = max(0.01, aMeta.y);
          if (age < 0.0 || age >= maxLife) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            gl_PointSize = 0.0;
            vLifeFrac = 1.0;
            return;
          }
          vLifeFrac = age / maxLife;
          vec3 worldPos = position + aVel * age + vec3(0.0, -4.9 * age * age, 0.0);
          vec4 mvPosition = modelViewMatrix * vec4(worldPos, 1.0);
          gl_PointSize = clamp((1.0 - vLifeFrac * 0.6) * 90.0 / max(1.0, -mvPosition.z), 2.0, 16.0);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        varying float vLifeFrac;
        void main() {
          if (vLifeFrac >= 1.0) discard;
          float d = length(gl_PointCoord - vec2(0.5));
          if (d > 0.5) discard;
          float core = pow(1.0 - d * 2.0, 1.8);
          vec3 hdr = mix(vec3(4.5, 2.6, 0.5), vec3(3.2, 0.55, 0.08), vLifeFrac);
          gl_FragColor = vec4(hdr * core, core * (1.0 - vLifeFrac));
        }
      `
    });

    this.sparkPoints = new THREE.Points(geo, this.sparkMat);
    this.sparkPoints.frustumCulled = false;
    this.sparkPoints.userData.skipSSAO = true;
    this.scene.add(this.sparkPoints);
  }

  emitTireSpray(pos, vel, amount = 1, kind = 'water') {
    const kCode = kind === 'smoke' ? 2.0 : kind === 'snow' ? 1.0 : 0.0;
    const baseSize = kind === 'smoke' ? 1.25 : kind === 'snow' ? 0.92 : 1.08;
    const posAttr = this.sprayPoints.geometry.attributes.position;
    const velAttr = this.sprayPoints.geometry.attributes.aVel;
    const metaAttr = this.sprayPoints.geometry.attributes.aMeta;

    for (let c = 0; c < amount; c++) {
      const idx = this.sprayCursor;
      this.sprayCursor = (this.sprayCursor + 1) % this.sprayMax;
      posAttr.setXYZ(idx, pos.x + (Math.random() - 0.5) * 0.45, pos.y + 0.16, pos.z + (Math.random() - 0.5) * 0.45);
      velAttr.setXYZ(idx, vel.x * 0.28 + (Math.random() - 0.5) * 2.2, 1.2 + Math.random() * 2.1, vel.z * 0.28 + (Math.random() - 0.5) * 2.2);
      metaAttr.setXYZW(idx, this.time, 0.38 + Math.random() * 0.34, baseSize * (0.85 + Math.random() * 0.35), kCode);
    }
    posAttr.needsUpdate = true;
    velAttr.needsUpdate = true;
    metaAttr.needsUpdate = true;
  }

  emitSparks(pos, vel, amount = 14) {
    if (!pos) return;
    const posAttr = this.sparkPoints.geometry.attributes.position;
    const velAttr = this.sparkPoints.geometry.attributes.aVel;
    const metaAttr = this.sparkPoints.geometry.attributes.aMeta;
    const vx = vel ? vel.x * 0.45 : 0;
    const vz = vel ? vel.z * 0.45 : 0;

    for (let c = 0; c < amount; c++) {
      const idx = this.sparkCursor;
      this.sparkCursor = (this.sparkCursor + 1) % this.sparkMax;
      posAttr.setXYZ(idx, pos.x + (Math.random() - 0.5) * 0.6, pos.y + 0.32 + Math.random() * 0.25, pos.z + (Math.random() - 0.5) * 0.6);
      velAttr.setXYZ(idx, vx + (Math.random() - 0.5) * 11, 2.2 + Math.random() * 5.8, vz + (Math.random() - 0.5) * 11);
      metaAttr.setXY(idx, this.time, 0.35 + Math.random() * 0.35);
    }
    posAttr.needsUpdate = true;
    velAttr.needsUpdate = true;
    metaAttr.needsUpdate = true;
  }

  applyShowroomEnvironment() {
    this.physicalSky.visible = false;
    this.skyDome.visible = true;
    this.skyUniforms.uTopColor.value.set('#0b0e14');
    this.skyUniforms.uHorizonColor.value.set('#181f2c');
    this.skyUniforms.uNightStars.value = 0.0;
    this.scene.background = null;

    this.scene.fog = new THREE.FogExp2('#0e121a', 0.011);
    this.sunLight.intensity = 1.05;
    this.sunLight.color.set('#fff9f0');
    this.sunLight.position.set(8, 14, 9);
    this.sunLight.target.position.set(0, 0, 0);
    this._setShadowExtent(8);
    this.hemiLight.intensity = 0.52;
    this.rainLines.visible = false;
    this.snowPoints.visible = false;
    this.atmoUniforms.uColor.value.set('#8ab4f8');
    this.atmoUniforms.uOpacity.value = 0.12;
    this.headlightL.intensity = 0;
    this.headlightR.intensity = 0;

    if (this.envRT) {
      this.envRT.dispose();
      this.envRT = null;
    }
    const studioEnv = new RoomEnvironment();
    const stripMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      emissive: new THREE.Color('#f4f8ff'),
      emissiveIntensity: 3.2,
      roughness: 0.1
    });
    const stripGeo = new THREE.BoxGeometry(8, 0.15, 0.55);
    for (const sz of [-2.2, 0, 2.2]) {
      const strip = new THREE.Mesh(stripGeo, stripMat);
      strip.position.set(0, 6.2, sz);
      studioEnv.add(strip);
    }
    this.envRT = this.pmrem.fromScene(studioEnv, 0.03);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.65;
    studioEnv.dispose();
    stripGeo.dispose();
    stripMat.dispose();

    const seq = ++this._envLoadSeq;
    const hdrUrl = WEATHER_HDRI_MAP.showroom;
    loadHDRI(hdrUrl, this.renderer, this.pmrem)
      .then((hdr) => {
        if (!hdr || seq !== this._envLoadSeq) return;
        this.scene.environment = hdr.envTexture;
        this.scene.environmentIntensity = 0.62;
        this._activeHdrUrl = hdrUrl;
      })
      .catch(() => {});
  }

  applyWeather(weatherPreset) {
    this.weather = weatherPreset;
    this.scene.background = null;
    const elev = THREE.MathUtils.degToRad(weatherPreset.sunElev || 38);
    const az = THREE.MathUtils.degToRad(weatherPreset.sunAzimuth || 40);
    this.sunDirVec = new THREE.Vector3(
      Math.cos(elev) * Math.sin(az),
      Math.sin(elev),
      Math.cos(elev) * Math.cos(az)
    ).normalize();

    const isNight = !!weatherPreset.isNight;
    if (isNight) {
      this.physicalSky.visible = false;
      this.skyDome.visible = true;
      this.skyUniforms.uTopColor.value.set(weatherPreset.skyTop);
      this.skyUniforms.uHorizonColor.value.set(weatherPreset.skyHorizon);
      this.skyUniforms.uSunColor.value.set(weatherPreset.sunColor);
      this.skyUniforms.uSunDir.value.copy(this.sunDirVec);
      this.skyUniforms.uNightStars.value = !weatherPreset.rainIntensity ? 1.0 : 0.0;
    } else {
      this.skyDome.visible = false;
      this.physicalSky.visible = true;
      const u = this.physicalSky.material.uniforms;
      u.sunPosition.value.copy(this.sunDirVec).multiplyScalar(4000);
      u.turbidity.value = weatherPreset.id === 'sunset' ? 7.0 : weatherPreset.id === 'heat' ? 8.5 : weatherPreset.rainIntensity > 0 ? 8.0 : 2.4;
      u.rayleigh.value = weatherPreset.id === 'sunset' ? 2.8 : weatherPreset.rainIntensity > 0 ? 1.0 : 1.8;
      u.mieCoefficient.value = weatherPreset.id === 'sunset' ? 0.005 : 0.003;
      u.mieDirectionalG.value = 0.82;
      u.cloudCoverage.value = weatherPreset.rainIntensity > 0.3 ? 0.80 : weatherPreset.id === 'overcast' ? 0.72 : weatherPreset.id === 'clear' ? 0.36 : 0.44;
      u.cloudDensity.value = weatherPreset.rainIntensity > 0.3 ? 0.72 : 0.45;
      u.cloudElevation.value = 0.52;
      u.showSunDisc.value = 0.0;
    }

    this.sunLight.color.set(weatherPreset.sunColor);
    this.sunLight.intensity = isNight ? weatherPreset.sunIntensity * 1.15 : Math.min(2.05, weatherPreset.sunIntensity * 0.78);
    this.hemiLight.color.set(weatherPreset.ambientColor);
    this.hemiLight.groundColor.set(weatherPreset.fogColor);
    this.hemiLight.intensity = isNight ? weatherPreset.ambientIntensity * 0.92 : Math.min(0.75, weatherPreset.ambientIntensity * 0.60);

    this.scene.fog = new THREE.FogExp2(weatherPreset.fogColor, weatherPreset.fogDensity || 0.00055);
    this.rainLines.visible = (weatherPreset.rainIntensity || 0) > 0.05;
    this.rainUniforms.uFallSpeed.value = 30 + (weatherPreset.rainIntensity || 0.7) * 18;
    this.snowPoints.visible = (weatherPreset.snowIntensity || 0) > 0.05;

    // Atmosphere GPU particle tint & opacity per weather
    if (weatherPreset.id === 'heat') {
      this.atmoUniforms.uColor.value.set('#ffcf96');
      this.atmoUniforms.uOpacity.value = 0.28;
    } else if (weatherPreset.id === 'sunset') {
      this.atmoUniforms.uColor.value.set('#ffc878');
      this.atmoUniforms.uOpacity.value = 0.28;
    } else if ((weatherPreset.snowIntensity || 0) > 0.1) {
      this.atmoUniforms.uColor.value.set('#dceeff');
      this.atmoUniforms.uOpacity.value = 0.20;
    } else if ((weatherPreset.rainIntensity || 0) > 0.1) {
      this.atmoUniforms.uColor.value.set('#9ec5e6');
      this.atmoUniforms.uOpacity.value = 0.16;
    } else {
      this.atmoUniforms.uColor.value.set('#f5e8c8');
      this.atmoUniforms.uOpacity.value = isNight ? 0.18 : 0.22;
    }

    const headOn = isNight || (weatherPreset.rainIntensity || 0) > 0.4;
    this.headlightL.intensity = headOn ? 8.2 : 0.0;
    this.headlightR.intensity = headOn ? 8.2 : 0.0;

    // Sync PMREM fallback while photographic Poly Haven .hdr loads
    if (this.envRT) {
      this.envRT.dispose();
      this.envRT = null;
    }
    const bakeScene = new THREE.Scene();
    if (isNight) {
      const domeClone = new THREE.Mesh(this.skyDome.geometry, this.skyDome.material);
      bakeScene.add(domeClone);
    } else {
      const skyClone = new Sky();
      this._calibratePhysicalSkyShader(skyClone);
      skyClone.scale.setScalar(100);
      Object.keys(this.physicalSky.material.uniforms).forEach((k) => {
        skyClone.material.uniforms[k].value = this.physicalSky.material.uniforms[k].value;
      });
      skyClone.material.uniforms.showSunDisc.value = 0;
      bakeScene.add(skyClone);
    }
    this.envRT = this.pmrem.fromScene(bakeScene, 0.04);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = isNight ? 0.62 : 0.65;

    const seq = ++this._envLoadSeq;
    const hdrUrl = WEATHER_HDRI_MAP[weatherPreset.id] || WEATHER_HDRI_MAP.clear;
    loadHDRI(hdrUrl, this.renderer, this.pmrem)
      .then((hdr) => {
        if (!hdr || seq !== this._envLoadSeq) return;
        this.scene.environment = hdr.envTexture;
        this.scene.environmentIntensity = isNight
          ? 0.65
          : (weatherPreset.rainIntensity > 0.2 || weatherPreset.id === 'overcast')
            ? 0.78
            : 0.90;
        this.scene.background = hdr.bgTexture;
        this.scene.backgroundBlurriness = 0.0;
        this.scene.backgroundIntensity = isNight
          ? 0.52
          : (weatherPreset.rainIntensity > 0.2 || weatherPreset.id === 'overcast')
            ? 0.78
            : 0.94;
        this.physicalSky.visible = false;
        this.skyDome.visible = false;
        this._activeHdrUrl = hdrUrl;
      })
      .catch(() => {});
  }

  update(dt, camera, focusCarState, allCars, circuitBuilt, trackSpline, quality = 'high') {
    this.time += dt;
    this.frameCounter += 1;
    const w = this.weather || {};

    this.skyUniforms.uTime.value = this.time;
    if (this.physicalSky.visible) {
      this.physicalSky.material.uniforms.time.value = this.time * 0.25;
    }

    if (camera) {
      this.skyDome.position.copy(camera.position);
      this.physicalSky.position.copy(camera.position);
      this.atmoUniforms.uCameraPos.value.copy(camera.position);
      this.rainUniforms.uCameraPos.value.copy(camera.position);
      this.snowUniforms.uCameraPos.value.copy(camera.position);
    }
    this.atmoUniforms.uTime.value = this.time;
    this.rainUniforms.uTime.value = this.time;
    this.snowUniforms.uTime.value = this.time;
    this.sprayUniforms.uTime.value = this.time;
    this.sparkUniforms.uTime.value = this.time;

    if (focusCarState) {
      const targetPos = focusCarState.pos;
      const extent = focusCarState.speedKmh > 220 ? 58 : focusCarState.speedKmh < 80 ? 32 : 44;
      this._setShadowExtent(extent);
      const snap = (extent * 2) / (quality === 'ultra' ? 2048 : 1024);
      const sx = Math.round(targetPos.x / snap) * snap;
      const sz = Math.round(targetPos.z / snap) * snap;
      this.sunLight.target.position.set(sx, targetPos.y, sz);
      this.sunLight.position.copy(this.sunLight.target.position).addScaledVector(this.sunDirVec, 115);

      this.rainUniforms.uSpeedTilt.value = Math.min(2.2, focusCarState.speedMps * 0.04);
      this.rainUniforms.uForward.value.copy(focusCarState.forward);

      if (this.headlightL.intensity > 0) {
        const fwd = focusCarState.forward;
        const right = focusCarState.right;
        const up = focusCarState.up;
        this.headlightL.position.copy(targetPos).addScaledVector(fwd, 2.0).addScaledVector(right, -0.65).addScaledVector(up, 0.58);
        this.headlightL.target.position.copy(targetPos).addScaledVector(fwd, 36).addScaledVector(right, -1.2).addScaledVector(up, -0.4);
        this.headlightR.position.copy(targetPos).addScaledVector(fwd, 2.0).addScaledVector(right, 0.65).addScaledVector(up, 0.58);
        this.headlightR.target.position.copy(targetPos).addScaledVector(fwd, 36).addScaledVector(right, 1.2).addScaledVector(up, -0.4);
      }
    }

    if (w.lightning) {
      const flash = Math.sin(this.time * 0.9) > 0.985 && Math.sin(this.time * 37.0) > 0.2;
      this.sunLight.intensity = flash ? 7.5 : w.sunIntensity;
    }

    // Emit GPU-driven tire spray, drift smoke & snow ruts
    for (const c of allCars) {
      if (c.speedKmh > 38) {
        if ((w.wetness || 0) > 0.3) {
          if (Math.random() < (w.wetness || 0) * 0.85) {
            const rearL = c.pos.clone().addScaledVector(c.forward, -1.35).addScaledVector(c.right, -0.78);
            const rearR = c.pos.clone().addScaledVector(c.forward, -1.35).addScaledVector(c.right, 0.78);
            this.emitTireSpray(rearL, c.vel, 1, 'water');
            this.emitTireSpray(rearR, c.vel, 1, 'water');
          }
        } else if (w.surface === 'snow' || (trackSpline && trackSpline.circuit.biome === 'snow')) {
          if (circuitBuilt && c.onTrack) {
            circuitBuilt.paintSnowRut(c.s, c.lateral - 0.78, 16, 0.42);
            circuitBuilt.paintSnowRut(c.s, c.lateral + 0.78, 16, 0.42);
          }
          if (Math.random() < 0.7) {
            const rear = c.pos.clone().addScaledVector(c.forward, -1.4).addScaledVector(c.right, (Math.random() > 0.5 ? 0.78 : -0.78));
            this.emitTireSpray(rear, c.vel, 1, 'snow');
          }
        } else if (Math.abs(c.slipDeg) > 12 || c.handbrake) {
          const rear = c.pos.clone().addScaledVector(c.forward, -1.35).addScaledVector(c.right, (Math.random() > 0.5 ? 0.78 : -0.78));
          this.emitTireSpray(rear, c.vel, 1, 'smoke');
        }
      }
    }

    this._updateWindshieldDrops(dt, w.rainIntensity || 0, focusCarState ? focusCarState.wiperPhase : 0);

    if (circuitBuilt && circuitBuilt.roadUniforms) {
      const ru = circuitBuilt.roadUniforms;
      ru.uTime.value = this.time;
      ru.uWetness.value = w.wetness || 0;
      ru.uPuddleStrength.value = (w.wetness || 0) > 0.25 ? 0.9 : 0.0;
      ru.uSkyHorizon.value.set(w.skyHorizon || '#98a6b4');

      const lights = ru.uCarLights.value;
      const colors = ru.uCarLightColors.value;
      let li = 0;
      for (let i = 0; i < allCars.length && li < 6; i++) {
        const c = allCars[i];
        lights[li].copy(c.pos).addScaledVector(c.forward, 5.2);
        colors[li].set(w.isNight ? 1.5 : 0.65, w.isNight ? 1.55 : 0.7, w.isNight ? 1.7 : 0.78);
        li++;
        if (li < 6) {
          lights[li].copy(c.pos).addScaledVector(c.forward, -2.8);
          const b = 0.55 + (c.brake > 0.1 ? 1.3 : 0);
          colors[li].set(b * 1.4, 0.06, 0.06);
          li++;
        }
      }
      while (li < 6) {
        lights[li].set(0, -500, 0);
        colors[li].set(0, 0, 0);
        li++;
      }
    }

    if (circuitBuilt && circuitBuilt.waterUniforms) {
      circuitBuilt.waterUniforms.uTime.value = this.time;
    }
    if (circuitBuilt && circuitBuilt.windUniforms) {
      circuitBuilt.windUniforms.uTime.value = this.time;
      circuitBuilt.windUniforms.uWindStrength.value = (w.rainIntensity || 0) > 0.3 ? 1.65 : 0.95;
    }
    if (circuitBuilt && circuitBuilt.racingLineUniforms) {
      circuitBuilt.racingLineUniforms.uTime.value = this.time;
    }
  }

  _updateWindshieldDrops(dt, rainIntensity, wiperPhase) {
    const ctx = this.windshieldCtx;
    const W = 256;
    const H = 128;

    if (rainIntensity < 0.05) {
      if (this.windshieldDrops.length > 0) {
        this.windshieldDrops.length = 0;
        ctx.clearRect(0, 0, W, H);
        this.windshieldTex.needsUpdate = true;
      }
      return;
    }

    const spawnCount = Math.floor(rainIntensity * 4.5);
    for (let i = 0; i < spawnCount && this.windshieldDrops.length < 180; i++) {
      this.windshieldDrops.push({
        x: Math.random() * W,
        y: Math.random() * H,
        r: 1.4 + Math.random() * 2.8,
        vy: 8 + Math.random() * 14
      });
    }

    const sweepFrac = (Math.sin(wiperPhase) + 1) * 0.5;
    const armAngle = -0.1 + sweepFrac * 1.55;

    ctx.clearRect(0, 0, W, H);
    const survivors = [];
    for (const d of this.windshieldDrops) {
      d.y += d.vy * dt;
      if (d.y > H + 4) continue;

      let wiped = false;
      for (const px of [W * 0.30, W * 0.72]) {
        const py = H * 0.96;
        const dx = d.x - px;
        const dy = py - d.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 98) {
          const dropAngle = Math.atan2(dy, dx);
          if (Math.abs(dropAngle - (Math.PI - armAngle)) < 0.24) {
            wiped = true;
            break;
          }
        }
      }
      if (!wiped) {
        survivors.push(d);
        ctx.fillStyle = 'rgba(218, 238, 255, 0.78)';
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    this.windshieldDrops = survivors;
    this.windshieldTex.needsUpdate = true;
  }

  updateReflections(focusCarState, carVisual, force = false) {
    if (!focusCarState || !carVisual) return;
    if (!force && this.frameCounter % 16 !== 0) return;

    carVisual.root.visible = false;
    this.cubeCamera.position.copy(focusCarState.pos).addScaledVector(focusCarState.up, 0.95);
    this.cubeCamera.update(this.renderer, this.scene);
    carVisual.root.visible = true;
  }

  updateMirror(focusCarState, carVisual, active = true) {
    if (!active || !focusCarState) return;
    if (this.frameCounter % 4 !== 0) return;

    const cam = this.mirrorCamera;
    cam.position.copy(focusCarState.pos)
      .addScaledVector(focusCarState.up, 1.15)
      .addScaledVector(focusCarState.forward, -0.35);
    const lookTarget = cam.position.clone()
      .addScaledVector(focusCarState.forward, -40)
      .addScaledVector(focusCarState.up, 0.6);
    cam.up.copy(focusCarState.up);
    cam.lookAt(lookTarget);

    const prevRoofVis = carVisual && carVisual.roofGroup ? carVisual.roofGroup.visible : true;
    const prevGlbVis = carVisual && carVisual.glbGroup ? carVisual.glbGroup.visible : true;
    if (carVisual && carVisual.roofGroup) carVisual.roofGroup.visible = false;
    if (carVisual && carVisual.glbGroup) carVisual.glbGroup.visible = false;

    const prevTarget = this.renderer.getRenderTarget();
    const prevScissor = this.renderer.getScissorTest();
    this.renderer.setScissorTest(false);
    this.renderer.setRenderTarget(this.mirrorTarget);
    this.renderer.clear();
    this.renderer.render(this.scene, cam);
    this.renderer.setRenderTarget(prevTarget);
    this.renderer.setScissorTest(prevScissor);

    if (carVisual && carVisual.roofGroup) carVisual.roofGroup.visible = prevRoofVis;
    if (carVisual && carVisual.glbGroup) carVisual.glbGroup.visible = prevGlbVis;
  }

  dispose() {
    if (this.envRT) this.envRT.dispose();
    this.pmrem.dispose();
    this.cubeRenderTarget.dispose();
    this.mirrorTarget.dispose();
    this.windshieldTex.dispose();
    this.physicalSky.geometry.dispose();
    this.physicalSky.material.dispose();
    this.skyDome.geometry.dispose();
    this.skyDome.material.dispose();
    this.atmoPoints.geometry.dispose();
    this.atmoPoints.material.dispose();
    this.rainLines.geometry.dispose();
    this.rainLines.material.dispose();
    this.snowPoints.geometry.dispose();
    this.snowPoints.material.dispose();
    this.sprayPoints.geometry.dispose();
    this.sprayMat.dispose();
    this.sparkPoints.geometry.dispose();
    this.sparkMat.dispose();
  }
}
