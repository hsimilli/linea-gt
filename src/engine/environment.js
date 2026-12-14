import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export class EnvironmentManager {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.weather = null;
    this.time = 0;
    this.frameCounter = 0;

    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.pmrem.compileEquirectangularShader();
    this.envRT = null;

    // Physical Preetham Sky + Volumetric Clouds (Daylight / Sunset / Overcast / Rain / Snow / Heat)
    this.physicalSky = new Sky();
    this.physicalSky.scale.setScalar(4500);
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
          // Subtle moody night clouds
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
    this.scene.add(this.skyDome);

    // Adaptive Shadow Directional Light + Hemisphere Light
    this.hemiLight = new THREE.HemisphereLight('#9ab4d6', '#2c332d', 0.85);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff4e0', 2.6);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 280;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.02;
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

    // Working Rearview Mirror RenderTarget & Camera (192x96 for crisp performance)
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

    this.particleTex = this._createSoftParticleTexture();

    this._buildRainSystem();
    this._buildSnowSystem();
    this._buildSpraySystem();
  }

  _createSoftParticleTexture() {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d');
    const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.95)');
    grad.addColorStop(0.45, 'rgba(255, 255, 255, 0.45)');
    grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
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

  _buildRainSystem() {
    this.rainCount = 750;
    const positions = new Float32Array(this.rainCount * 2 * 3);
    this.rainOffsets = [];
    for (let i = 0; i < this.rainCount; i++) {
      this.rainOffsets.push({
        x: (Math.random() - 0.5) * 44,
        y: Math.random() * 24,
        z: (Math.random() - 0.5) * 44,
        len: 0.7 + Math.random() * 0.7
      });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.LineBasicMaterial({ color: '#cfe3f7', transparent: true, opacity: 0.46 });
    this.rainLines = new THREE.LineSegments(geo, mat);
    this.rainLines.frustumCulled = false;
    this.rainLines.visible = false;
    this.scene.add(this.rainLines);
  }

  _buildSnowSystem() {
    this.snowCount = 900;
    const positions = new Float32Array(this.snowCount * 3);
    this.snowOffsets = [];
    for (let i = 0; i < this.snowCount; i++) {
      this.snowOffsets.push({
        x: (Math.random() - 0.5) * 52,
        y: Math.random() * 24,
        z: (Math.random() - 0.5) * 52,
        phase: Math.random() * Math.PI * 2
      });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: '#f8fbff',
      map: this.particleTex,
      alphaTest: 0.01,
      size: 0.34,
      transparent: true,
      opacity: 0.88,
      depthWrite: false
    });
    this.snowPoints = new THREE.Points(geo, mat);
    this.snowPoints.frustumCulled = false;
    this.snowPoints.visible = false;
    this.scene.add(this.snowPoints);
  }

  _buildSpraySystem() {
    this.sprayMax = 520;
    this.sprayPool = Array.from({ length: this.sprayMax }, () => ({
      active: false, x: 0, y: -500, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.6
    }));
    this.sprayCursor = 0;
    const pos = new Float32Array(this.sprayMax * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.sprayMat = new THREE.PointsMaterial({
      color: '#dce8f5',
      map: this.particleTex,
      alphaTest: 0.01,
      size: 1.15,
      transparent: true,
      opacity: 0.34,
      depthWrite: false
    });
    this.sprayPoints = new THREE.Points(geo, this.sprayMat);
    this.sprayPoints.frustumCulled = false;
    this.scene.add(this.sprayPoints);
  }

  emitTireSpray(pos, vel, amount = 1, kind = 'water') {
    if (kind === 'smoke') {
      this.sprayMat.color.set('#e5e7eb');
      this.sprayMat.opacity = 0.25;
      this.sprayMat.size = 1.1;
    } else if (kind === 'snow') {
      this.sprayMat.color.set('#f8fbff');
      this.sprayMat.opacity = 0.42;
      this.sprayMat.size = 0.9;
    } else {
      this.sprayMat.color.set('#d2e2f2');
      this.sprayMat.opacity = 0.30;
      this.sprayMat.size = 1.05;
    }

    for (let c = 0; c < amount; c++) {
      const p = this.sprayPool[this.sprayCursor];
      this.sprayCursor = (this.sprayCursor + 1) % this.sprayMax;
      p.active = true;
      p.x = pos.x + (Math.random() - 0.5) * 0.45;
      p.y = pos.y + 0.16;
      p.z = pos.z + (Math.random() - 0.5) * 0.45;
      p.vx = vel.x * 0.28 + (Math.random() - 0.5) * 2.2;
      p.vy = 1.1 + Math.random() * 2.2;
      p.vz = vel.z * 0.28 + (Math.random() - 0.5) * 2.2;
      p.life = 0;
      p.maxLife = 0.36 + Math.random() * 0.32;
    }
  }

  applyShowroomEnvironment() {
    this.physicalSky.visible = false;
    this.skyDome.visible = true;
    this.skyUniforms.uTopColor.value.set('#0b0e14');
    this.skyUniforms.uHorizonColor.value.set('#181f2c');
    this.skyUniforms.uNightStars.value = 0.0;

    this.scene.fog = new THREE.FogExp2('#0e121a', 0.012);
    this.sunLight.intensity = 1.6;
    this.sunLight.color.set('#fff9f0');
    this.sunLight.position.set(8, 14, 9);
    this.sunLight.target.position.set(0, 0, 0);
    this._setShadowExtent(8);
    this.hemiLight.intensity = 0.7;
    this.rainLines.visible = false;
    this.snowPoints.visible = false;
    this.headlightL.intensity = 0;
    this.headlightR.intensity = 0;

    if (this.envRT) {
      this.envRT.dispose();
      this.envRT = null;
    }
    const studioEnv = new RoomEnvironment();
    // Add crisp automotive linear softboxes to RoomEnvironment IBL
    const stripMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(4.5, 4.7, 5.0) });
    const stripGeo = new THREE.BoxGeometry(8, 0.15, 0.55);
    for (const sz of [-2.2, 0, 2.2]) {
      const strip = new THREE.Mesh(stripGeo, stripMat);
      strip.position.set(0, 6.2, sz);
      studioEnv.add(strip);
    }
    this.envRT = this.pmrem.fromScene(studioEnv, 0.03);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.92;
    studioEnv.dispose();
    stripGeo.dispose();
    stripMat.dispose();
  }

  applyWeather(weatherPreset) {
    this.weather = weatherPreset;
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
      u.turbidity.value = weatherPreset.id === 'sunset' ? 9.5 : weatherPreset.id === 'heat' ? 11.0 : weatherPreset.rainIntensity > 0 ? 10 : 3.2;
      u.rayleigh.value = weatherPreset.id === 'sunset' ? 3.2 : weatherPreset.rainIntensity > 0 ? 1.2 : 2.1;
      u.mieCoefficient.value = weatherPreset.id === 'sunset' ? 0.008 : 0.004;
      u.mieDirectionalG.value = 0.82;
      u.cloudCoverage.value = weatherPreset.rainIntensity > 0.3 ? 0.78 : weatherPreset.id === 'overcast' ? 0.70 : weatherPreset.id === 'clear' ? 0.36 : 0.45;
      u.cloudDensity.value = weatherPreset.rainIntensity > 0.3 ? 0.72 : 0.42;
      u.cloudElevation.value = 0.52;
      u.showSunDisc.value = weatherPreset.rainIntensity > 0.3 ? 0.0 : 1.0;
    }

    this.sunLight.color.set(weatherPreset.sunColor);
    this.sunLight.intensity = isNight ? weatherPreset.sunIntensity : Math.min(1.65, weatherPreset.sunIntensity * 0.62);
    this.hemiLight.color.set(weatherPreset.ambientColor);
    this.hemiLight.groundColor.set(weatherPreset.fogColor);
    this.hemiLight.intensity = isNight ? weatherPreset.ambientIntensity * 0.85 : Math.min(0.65, weatherPreset.ambientIntensity * 0.55);

    this.scene.fog = new THREE.FogExp2(weatherPreset.fogColor, weatherPreset.fogDensity || 0.00055);
    this.rainLines.visible = (weatherPreset.rainIntensity || 0) > 0.05;
    this.snowPoints.visible = (weatherPreset.snowIntensity || 0) > 0.05;

    const headOn = isNight || (weatherPreset.rainIntensity || 0) > 0.4;
    this.headlightL.intensity = headOn ? 7.5 : 0.0;
    this.headlightR.intensity = headOn ? 7.5 : 0.0;

    // Bake HDR PMREM Environment from active Sky and calibrate intensity to avoid washing out dark asphalt & paint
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
      skyClone.scale.setScalar(100);
      Object.keys(this.physicalSky.material.uniforms).forEach((k) => {
        skyClone.material.uniforms[k].value = this.physicalSky.material.uniforms[k].value;
      });
      skyClone.material.uniforms.showSunDisc.value = 0;
      bakeScene.add(skyClone);
    }
    this.envRT = this.pmrem.fromScene(bakeScene, 0.04);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = isNight ? 0.55 : 0.22;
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
    }

    // Adaptive shadow frustum centered near player car
    if (focusCarState) {
      const targetPos = focusCarState.pos;
      const extent = focusCarState.speedKmh > 220 ? 58 : focusCarState.speedKmh < 80 ? 32 : 44;
      this._setShadowExtent(extent);
      const snap = (extent * 2) / (quality === 'ultra' ? 2048 : 1024);
      const sx = Math.round(targetPos.x / snap) * snap;
      const sz = Math.round(targetPos.z / snap) * snap;
      this.sunLight.target.position.set(sx, targetPos.y, sz);
      this.sunLight.position.copy(this.sunLight.target.position).addScaledVector(this.sunDirVec, 115);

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

    // Rain particle kinematics
    if (this.rainLines.visible && camera) {
      const posAttr = this.rainLines.geometry.attributes.position;
      const camP = camera.position;
      const speedTilt = focusCarState ? Math.min(2.2, focusCarState.speedMps * 0.04) : 0;
      const fwd = focusCarState ? focusCarState.forward : new THREE.Vector3(0, 0, -1);

      for (let i = 0; i < this.rainCount; i++) {
        const o = this.rainOffsets[i];
        o.y -= (28 + (w.rainIntensity || 0.7) * 18) * dt;
        if (o.y < -2) o.y = 22;
        const rx = camP.x + o.x;
        const ry = camP.y + o.y - 4;
        const rz = camP.z + o.z;
        posAttr.setXYZ(i * 2, rx, ry, rz);
        posAttr.setXYZ(i * 2 + 1, rx - fwd.x * speedTilt * 0.35, ry + o.len, rz - fwd.z * speedTilt * 0.35);
      }
      posAttr.needsUpdate = true;
    }

    // Snowfall particles
    if (this.snowPoints.visible && camera) {
      const posAttr = this.snowPoints.geometry.attributes.position;
      const camP = camera.position;
      for (let i = 0; i < this.snowCount; i++) {
        const o = this.snowOffsets[i];
        o.y -= 3.6 * dt;
        o.x += Math.sin(this.time * 1.5 + o.phase) * 0.8 * dt;
        if (o.y < -2) o.y = 22;
        posAttr.setXYZ(i, camP.x + o.x, camP.y + o.y - 4, camP.z + o.z);
      }
      posAttr.needsUpdate = true;
    }

    // Tire spray / drift smoke / snow ruts
    for (const c of allCars) {
      if (c.speedKmh > 38) {
        if ((w.wetness || 0) > 0.3) {
          if (Math.random() < (w.wetness || 0) * 0.8) {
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
          if (Math.random() < 0.65) {
            const rear = c.pos.clone().addScaledVector(c.forward, -1.4).addScaledVector(c.right, (Math.random() > 0.5 ? 0.78 : -0.78));
            this.emitTireSpray(rear, c.vel, 1, 'snow');
          }
        } else if (Math.abs(c.slipDeg) > 12 || c.handbrake) {
          const rear = c.pos.clone().addScaledVector(c.forward, -1.35).addScaledVector(c.right, (Math.random() > 0.5 ? 0.78 : -0.78));
          this.emitTireSpray(rear, c.vel, 1, 'smoke');
        }
      }
    }

    // Step pooled particles
    const sprayAttr = this.sprayPoints.geometry.attributes.position;
    for (let i = 0; i < this.sprayMax; i++) {
      const p = this.sprayPool[i];
      if (!p.active) {
        sprayAttr.setXYZ(i, 0, -500, 0);
        continue;
      }
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        sprayAttr.setXYZ(i, 0, -500, 0);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vy -= 2.8 * dt;
      sprayAttr.setXYZ(i, p.x, p.y, p.z);
    }
    sprayAttr.needsUpdate = true;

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

    // Animate shimmering coastal/bay water if present
    if (circuitBuilt && circuitBuilt.waterUniforms) {
      circuitBuilt.waterUniforms.uTime.value = this.time;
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
    if (carVisual && carVisual.roofGroup) carVisual.roofGroup.visible = false;

    const prevTarget = this.renderer.getRenderTarget();
    const prevScissor = this.renderer.getScissorTest();
    this.renderer.setScissorTest(false);
    this.renderer.setRenderTarget(this.mirrorTarget);
    this.renderer.clear();
    this.renderer.render(this.scene, cam);
    this.renderer.setRenderTarget(prevTarget);
    this.renderer.setScissorTest(prevScissor);

    if (carVisual && carVisual.roofGroup) carVisual.roofGroup.visible = prevRoofVis;
  }

  dispose() {
    if (this.envRT) this.envRT.dispose();
    this.pmrem.dispose();
    this.cubeRenderTarget.dispose();
    this.mirrorTarget.dispose();
    this.windshieldTex.dispose();
    if (this.particleTex) this.particleTex.dispose();
    this.physicalSky.geometry.dispose();
    this.physicalSky.material.dispose();
    this.skyDome.geometry.dispose();
    this.skyDome.material.dispose();
    this.rainLines.geometry.dispose();
    this.rainLines.material.dispose();
    this.snowPoints.geometry.dispose();
    this.snowPoints.material.dispose();
    this.sprayPoints.geometry.dispose();
    this.sprayMat.dispose();
  }
}
