import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { SSAOPass } from 'three/examples/jsm/postprocessing/SSAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

export const COLOR_GRADING_PROFILES = [
  { id: 0, name: 'Natural Motorsport' },
  { id: 1, name: 'Warm Endurance' },
  { id: 2, name: 'Cool Alpine' },
  { id: 3, name: 'Noir Monochrome' },
  { id: 4, name: 'Vintage 35mm' },
  { id: 5, name: 'Golden Sunset' }
];

const CinematicGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    tDepth: { value: null },
    uHasDepth: { value: 0.0 },
    uResolution: { value: new THREE.Vector2(1280, 720) },
    uTime: { value: 0 },
    uSpeedBlur: { value: 0.0 },
    uHeatHaze: { value: 0.0 },
    uDofEnabled: { value: 0.0 },
    uFocusDist: { value: 10.0 },
    uAperture: { value: 4.0 },
    uCameraNear: { value: 0.25 },
    uCameraFar: { value: 2400.0 },
    uGradingId: { value: 0 },
    uVignette: { value: 0.14 },
    uGrain: { value: 0.01 }
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    #include <packing>
    uniform sampler2D tDiffuse;
    uniform sampler2D tDepth;
    uniform float uHasDepth;
    uniform vec2 uResolution;
    uniform float uTime;
    uniform float uSpeedBlur;
    uniform float uHeatHaze;
    uniform float uDofEnabled;
    uniform float uFocusDist;
    uniform float uAperture;
    uniform float uCameraNear;
    uniform float uCameraFar;
    uniform int uGradingId;
    uniform float uVignette;
    uniform float uGrain;
    varying vec2 vUv;

    float linearDepth(vec2 uv) {
      float fragCoordZ = texture2D(tDepth, uv).x;
      float viewZ = perspectiveDepthToViewZ(fragCoordZ, uCameraNear, uCameraFar);
      return -viewZ;
    }

    float rand(vec2 co) {
      return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453);
    }

    void main() {
      vec2 uv = vUv;

      // Desert Heat Mirage Distortion
      if (uHeatHaze > 0.01) {
        float horizonBand = exp(-pow((uv.y - 0.48) * 3.8, 2.0));
        float waveX = sin(uv.y * 95.0 - uTime * 9.5 + uv.x * 20.0);
        float waveY = cos(uv.x * 68.0 + uTime * 7.2);
        uv.x += waveX * 0.0026 * uHeatHaze * horizonBand;
        uv.y += waveY * 0.0016 * uHeatHaze * horizonBand;
      }

      vec3 col = texture2D(tDiffuse, uv).rgb;

      // Subtle peripheral radial speed motion blur above 170 km/h
      if (uSpeedBlur > 0.02) {
        vec2 toEdge = uv - 0.5;
        float edgeDist = length(toEdge);
        float weight = smoothstep(0.22, 0.72, edgeDist) * uSpeedBlur * 0.014;
        if (weight > 0.0005) {
          col = (
            col +
            texture2D(tDiffuse, clamp(uv - toEdge * weight, 0.001, 0.999)).rgb +
            texture2D(tDiffuse, clamp(uv - toEdge * weight * 2.0, 0.001, 0.999)).rgb
          ) / 3.0;
        }
      }

      // Photo Mode Depth of Field (12-tap Vogel Disk Bokeh)
      if (uDofEnabled > 0.5 && uHasDepth > 0.5) {
        float z = linearDepth(uv);
        float coc = clamp(abs(z - uFocusDist) / max(1.5, uFocusDist * 0.45) * (3.2 / max(1.2, uAperture)), 0.0, 1.0);
        if (coc > 0.02) {
          vec3 acc = col;
          float total = 1.0;
          vec2 texel = (1.0 / uResolution) * (coc * 8.5);
          for (int i = 0; i < 12; i++) {
            float fi = float(i);
            float angle = fi * 2.3999632;
            float r = sqrt((fi + 0.5) / 12.0);
            vec2 off = vec2(cos(angle), sin(angle)) * r * texel;
            acc += texture2D(tDiffuse, clamp(uv + off, 0.001, 0.999)).rgb;
            total += 1.0;
          }
          col = acc / total;
        }
      }

      // Color Grading Profiles (applied cleanly after ACES Filmic OutputPass)
      if (uGradingId == 0) {
        // Natural Motorsport: crisp subtle S-curve & balanced saturation
        col = mix(col, col * col * (3.0 - 2.0 * col), 0.14);
      } else if (uGradingId == 1) {
        col *= vec3(1.06, 1.01, 0.93);
      } else if (uGradingId == 2) {
        col *= vec3(0.93, 0.99, 1.08);
      } else if (uGradingId == 3) {
        float luma = dot(col, vec3(0.299, 0.587, 0.114));
        col = vec3(pow(luma, 1.08));
      } else if (uGradingId == 4) {
        float luma = dot(col, vec3(0.299, 0.587, 0.114));
        col = mix(vec3(luma), col, 0.72) * vec3(1.05, 1.02, 0.90) + vec3(0.02, 0.015, 0.01);
      } else if (uGradingId == 5) {
        col *= vec3(1.10, 0.98, 0.85);
      }

      // Vignette
      vec2 centerD = vUv - 0.5;
      float vig = 1.0 - dot(centerD, centerD) * (uVignette * 2.0);
      col *= clamp(vig, 0.35, 1.0);

      // Subtle Film Grain
      if (uGrain > 0.001) {
        col += (rand(vUv * 512.0 + uTime) - 0.5) * uGrain;
      }

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `
};

export class PostProcessPipeline {
  constructor(renderer, width, height) {
    this.renderer = renderer;
    this.width = Math.max(4, Math.round(width));
    this.height = Math.max(4, Math.round(height));
    this.time = 0;

    this.composer = null;
    this.renderPass = null;
    this.ssaoPass = null;
    this.bloomPass = null;
    this.smaaPass = null;
    this.outputPass = null;
    this.gradePass = null;
    this._hiddenDuringSSAO = [];
  }

  _ensureComposer(scene, camera) {
    if (this.composer) return;

    const rt = new THREE.WebGLRenderTarget(this.width, this.height, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.HalfFloatType
    });

    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.setPixelRatio(1);
    this.composer.setSize(this.width, this.height);

    // 1. Base HDR 3D Scene Pass
    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);

    // 2. Half-resolution Screen-Space Ambient Occlusion (fast Contact Shadows & Depth)
    const ssaoW = Math.max(2, Math.floor(this.width * 0.5));
    const ssaoH = Math.max(2, Math.floor(this.height * 0.5));
    this.ssaoPass = new SSAOPass(scene, camera, ssaoW, ssaoH, 12);
    this.ssaoPass.kernelRadius = 4.2;
    this.ssaoPass.minDistance = 0.0006;
    this.ssaoPass.maxDistance = 0.024;
    this.ssaoPass.output = SSAOPass.OUTPUT.Default;

    const origSetSize = this.ssaoPass.setSize.bind(this.ssaoPass);
    this.ssaoPass.setSize = (w, h) => origSetSize(Math.max(2, Math.floor(w * 0.5)), Math.max(2, Math.floor(h * 0.5)));

    const origOverride = this.ssaoPass._overrideVisibility.bind(this.ssaoPass);
    const origRestore = this.ssaoPass._restoreVisibility.bind(this.ssaoPass);
    const pipeline = this;
    this.ssaoPass._overrideVisibility = function () {
      origOverride();
      pipeline._hiddenDuringSSAO.length = 0;
      this.scene.traverse((obj) => {
        if (obj.userData && obj.userData.skipSSAO && obj.visible) {
          pipeline._hiddenDuringSSAO.push(obj);
          obj.visible = false;
        }
      });
    };
    this.ssaoPass._restoreVisibility = function () {
      for (const obj of pipeline._hiddenDuringSSAO) {
        obj.visible = true;
      }
      pipeline._hiddenDuringSSAO.length = 0;
      origRestore();
    };
    this.composer.addPass(this.ssaoPass);

    // 3. HDR UnrealBloomPass for emissive brake lights, headlights, flames, sparks, studio strips
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(this.width, this.height),
      0.24,
      0.30,
      2.35
    );
    this.composer.addPass(this.bloomPass);

    // 4. Crisp Anti-Aliasing via SMAAPass (runs in linear-sRGB prior to OutputPass)
    this.smaaPass = new SMAAPass();
    this.composer.addPass(this.smaaPass);

    // 5. ACES Filmic Tone Mapping + Linear-to-sRGB OutputPass
    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);

    // 6. Color Grading, Photo DoF Bokeh, Heat Mirage, Speed Blur & Film Vignette
    this.gradePass = new ShaderPass(CinematicGradeShader);
    this.gradePass.uniforms.uResolution.value.set(this.width, this.height);
    this.composer.addPass(this.gradePass);
  }

  resize(width, height) {
    const w = Math.max(4, Math.round(width));
    const h = Math.max(4, Math.round(height));
    if (this.width === w && this.height === h) return;
    this.width = w;
    this.height = h;

    if (this.composer) {
      this.composer.setSize(w, h);
      this.bloomPass.resolution.set(w, h);
      this.gradePass.uniforms.uResolution.value.set(w, h);
    }
  }

  render(scene, camera, dt = 0.016, params = {}) {
    this.time += dt;
    this._ensureComposer(scene, camera);

    this.renderPass.scene = scene;
    this.renderPass.camera = camera;

    const quality = params.quality || 'high';
    const wantSSAO = (quality !== 'low' && this.width <= 2048) || !!params.dofEnabled;
    this.ssaoPass.enabled = wantSSAO;
    this.ssaoPass.scene = scene;
    this.ssaoPass.camera = camera;
    if (wantSSAO) {
      const su = this.ssaoPass.ssaoMaterial.uniforms;
      su.cameraNear.value = camera.near;
      su.cameraFar.value = camera.far;
      su.cameraProjectionMatrix.value.copy(camera.projectionMatrix);
      su.cameraInverseProjectionMatrix.value.copy(camera.projectionMatrixInverse);
      this.ssaoPass.depthRenderMaterial.uniforms.cameraNear.value = camera.near;
      this.ssaoPass.depthRenderMaterial.uniforms.cameraFar.value = camera.far;
    }

    this.bloomPass.strength = params.bloomStrength ?? 0.24;
    this.bloomPass.radius = params.bloomRadius ?? 0.30;
    this.bloomPass.threshold = params.bloomThreshold ?? 2.35;

    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = params.exposure ?? 1.05;

    const gu = this.gradePass.uniforms;
    gu.uTime.value = this.time;
    gu.uSpeedBlur.value = params.speedBlur ?? 0.0;
    gu.uHeatHaze.value = params.heatHaze ?? 0.0;
    gu.uDofEnabled.value = params.dofEnabled ? 1.0 : 0.0;
    gu.uFocusDist.value = params.focusDist ?? 10.0;
    gu.uAperture.value = params.aperture ?? 4.0;
    gu.uCameraNear.value = camera.near;
    gu.uCameraFar.value = camera.far;
    gu.uGradingId.value = params.gradingId ?? 0;
    gu.uVignette.value = params.vignette ?? 0.14;
    gu.uGrain.value = params.grain ?? 0.01;
    gu.tDepth.value = this.ssaoPass.normalRenderTarget.depthTexture || null;
    gu.uHasDepth.value = wantSSAO && this.ssaoPass.normalRenderTarget.depthTexture ? 1.0 : 0.0;

    this.renderer.setScissorTest(false);
    this.composer.render(dt);
  }

  dispose() {
    if (this.ssaoPass) this.ssaoPass.dispose();
    if (this.bloomPass) this.bloomPass.dispose();
    if (this.smaaPass) this.smaaPass.dispose();
    if (this.outputPass) this.outputPass.dispose();
    if (this.gradePass) this.gradePass.dispose();
    if (this.composer) this.composer.dispose();
  }
}
