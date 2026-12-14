import * as THREE from 'three';

export const COLOR_GRADING_PROFILES = [
  { id: 0, name: 'Natural Motorsport' },
  { id: 1, name: 'Warm Endurance' },
  { id: 2, name: 'Cool Alpine' },
  { id: 3, name: 'Noir Monochrome' },
  { id: 4, name: 'Vintage 35mm' },
  { id: 5, name: 'Golden Sunset' }
];

export class PostProcessPipeline {
  constructor(renderer, width, height) {
    this.renderer = renderer;
    this.width = Math.max(4, width);
    this.height = Math.max(4, height);
    this.halfW = Math.max(2, Math.floor(this.width * 0.5));
    this.halfH = Math.max(2, Math.floor(this.height * 0.5));
    this.time = 0;

    const isWebGL2 = renderer.capabilities && renderer.capabilities.isWebGL2;
    this.supportsDepth = !!isWebGL2;

    const rtOpts = {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.HalfFloatType
    };

    this.renderTarget = new THREE.WebGLRenderTarget(this.width, this.height, rtOpts);
    if (this.supportsDepth) {
      const depthTex = new THREE.DepthTexture(this.width, this.height);
      depthTex.type = THREE.UnsignedIntType;
      this.renderTarget.depthTexture = depthTex;
    }

    // Half-res bloom pipeline targets
    this.bloomBrightTarget = new THREE.WebGLRenderTarget(this.halfW, this.halfH, rtOpts);
    this.bloomBlurTargetH = new THREE.WebGLRenderTarget(this.halfW, this.halfH, rtOpts);
    this.bloomBlurTargetV = new THREE.WebGLRenderTarget(this.halfW, this.halfH, rtOpts);

    this.quadGeo = new THREE.PlaneGeometry(2, 2);
    this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    // Pass 1: HDR Bright Extract (only true HDR emissives > 1.85 bloom; sunlit surfaces stay crisp)
    this.brightScene = new THREE.Scene();
    this.brightMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: this.renderTarget.texture },
        uThreshold: { value: 2.2 }
      },
      depthTest: false,
      depthWrite: false,
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: `
        uniform sampler2D tDiffuse;
        uniform float uThreshold;
        varying vec2 vUv;
        void main() {
          vec3 c = texture2D(tDiffuse, vUv).rgb;
          float lum = max(c.r, max(c.g, c.b));
          float contrib = smoothstep(uThreshold, uThreshold + 0.8, lum);
          gl_FragColor = vec4(c * contrib, 1.0);
        }
      `
    });
    this.brightScene.add(new THREE.Mesh(this.quadGeo, this.brightMat));

    // Pass 2 & 3: Separable 9-Tap Gaussian Blur
    this.blurScene = new THREE.Scene();
    this.blurMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        uDir: { value: new THREE.Vector2(1 / this.halfW, 0) }
      },
      depthTest: false,
      depthWrite: false,
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: `
        uniform sampler2D tDiffuse;
        uniform vec2 uDir;
        varying vec2 vUv;
        void main() {
          vec3 sum = texture2D(tDiffuse, vUv).rgb * 0.227027;
          sum += texture2D(tDiffuse, vUv + uDir * 1.384615).rgb * 0.316216;
          sum += texture2D(tDiffuse, vUv - uDir * 1.384615).rgb * 0.316216;
          sum += texture2D(tDiffuse, vUv + uDir * 3.230769).rgb * 0.070270;
          sum += texture2D(tDiffuse, vUv - uDir * 3.230769).rgb * 0.070270;
          gl_FragColor = vec4(sum, 1.0);
        }
      `
    });
    this.blurScene.add(new THREE.Mesh(this.quadGeo, this.blurMat));

    // Pass 4: Final Composite (Bloom + DoF + Heat Mirage + Speed Blur + ACES + Grading)
    this.uniforms = {
      tDiffuse: { value: this.renderTarget.texture },
      tBloom: { value: this.bloomBlurTargetV.texture },
      tDepth: { value: this.renderTarget.depthTexture || null },
      uHasDepth: { value: this.supportsDepth ? 1.0 : 0.0 },
      uResolution: { value: new THREE.Vector2(this.width, this.height) },
      uTime: { value: 0 },
      uBloomStrength: { value: 0.42 },
      uSpeedBlur: { value: 0.0 },
      uHeatHaze: { value: 0 },
      uDofEnabled: { value: 0 },
      uFocusDist: { value: 10.0 },
      uAperture: { value: 4.0 },
      uCameraNear: { value: 0.25 },
      uCameraFar: { value: 2600.0 },
      uExposure: { value: 1.08 },
      uGradingId: { value: 0 },
      uVignette: { value: 0.16 },
      uGrain: { value: 0.015 }
    };

    this.quadScene = new THREE.Scene();
    this.quadMat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      depthTest: false,
      depthWrite: false,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: `
        #include <packing>
        uniform sampler2D tDiffuse;
        uniform sampler2D tBloom;
        uniform sampler2D tDepth;
        uniform float uHasDepth;
        uniform vec2 uResolution;
        uniform float uTime;
        uniform float uBloomStrength;
        uniform float uSpeedBlur;
        uniform float uHeatHaze;
        uniform float uDofEnabled;
        uniform float uFocusDist;
        uniform float uAperture;
        uniform float uCameraNear;
        uniform float uCameraFar;
        uniform float uExposure;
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
            uv.x += waveX * 0.0028 * uHeatHaze * horizonBand;
            uv.y += waveY * 0.0018 * uHeatHaze * horizonBand;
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
              vec2 texel = (1.0 / uResolution) * (coc * 9.5);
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

          // Selective HDR Bloom composite
          vec3 bloom = texture2D(tBloom, uv).rgb;
          col += bloom * uBloomStrength;

          // Exposure & Filmic ACES Curve + sRGB Gamma
          col *= uExposure;
          col = (col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14);
          col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));

          // Color Grading Profiles
          if (uGradingId == 1) {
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
          float vig = 1.0 - dot(centerD, centerD) * (uVignette * 2.1);
          col *= clamp(vig, 0.35, 1.0);

          // Subtle Film Grain
          if (uGrain > 0.001) {
            col += (rand(vUv * 512.0 + uTime) - 0.5) * uGrain;
          }

          gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
        }
      `
    });
    this.quadScene.add(new THREE.Mesh(this.quadGeo, this.quadMat));
  }

  resize(width, height) {
    const w = Math.max(4, Math.round(width));
    const h = Math.max(4, Math.round(height));
    if (this.width === w && this.height === h) return;
    this.width = w;
    this.height = h;
    this.halfW = Math.max(2, Math.floor(w * 0.5));
    this.halfH = Math.max(2, Math.floor(h * 0.5));

    this.renderTarget.setSize(w, h);
    this.bloomBrightTarget.setSize(this.halfW, this.halfH);
    this.bloomBlurTargetH.setSize(this.halfW, this.halfH);
    this.bloomBlurTargetV.setSize(this.halfW, this.halfH);
    this.uniforms.uResolution.value.set(w, h);
  }

  render(scene, camera, dt = 0.016, params = {}) {
    this.time += dt;
    this.uniforms.uTime.value = this.time;
    this.uniforms.uBloomStrength.value = params.bloomStrength ?? 0.42;
    this.uniforms.uSpeedBlur.value = params.speedBlur ?? 0.0;
    this.uniforms.uHeatHaze.value = params.heatHaze ?? 0;
    this.uniforms.uDofEnabled.value = params.dofEnabled ? 1.0 : 0.0;
    this.uniforms.uFocusDist.value = params.focusDist ?? 10.0;
    this.uniforms.uAperture.value = params.aperture ?? 4.0;
    this.uniforms.uCameraNear.value = camera.near;
    this.uniforms.uCameraFar.value = camera.far;
    this.uniforms.uExposure.value = params.exposure ?? 1.08;
    this.uniforms.uGradingId.value = params.gradingId ?? 0;
    this.uniforms.uVignette.value = params.vignette ?? 0.14;
    this.uniforms.uGrain.value = params.grain ?? 0.015;

    this.renderer.setScissorTest(false);

    // 1. Render Scene to HalfFloat HDR Target
    this.renderer.setRenderTarget(this.renderTarget);
    this.renderer.clear();
    this.renderer.render(scene, camera);

    // 2. Extract HDR Bright Pixels to Half-Res
    this.renderer.setRenderTarget(this.bloomBrightTarget);
    this.renderer.render(this.brightScene, this.quadCam);

    // 3. Horizontal Blur
    this.blurMat.uniforms.tDiffuse.value = this.bloomBrightTarget.texture;
    this.blurMat.uniforms.uDir.value.set(1.5 / this.halfW, 0);
    this.renderer.setRenderTarget(this.bloomBlurTargetH);
    this.renderer.render(this.blurScene, this.quadCam);

    // 4. Vertical Blur
    this.blurMat.uniforms.tDiffuse.value = this.bloomBlurTargetH.texture;
    this.blurMat.uniforms.uDir.value.set(0, 1.5 / this.halfH);
    this.renderer.setRenderTarget(this.bloomBlurTargetV);
    this.renderer.render(this.blurScene, this.quadCam);

    // 5. Final Composite to Screen
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.quadScene, this.quadCam);
  }

  dispose() {
    this.renderTarget.dispose();
    this.bloomBrightTarget.dispose();
    this.bloomBlurTargetH.dispose();
    this.bloomBlurTargetV.dispose();
    this.quadGeo.dispose();
    this.brightMat.dispose();
    this.blurMat.dispose();
    this.quadMat.dispose();
  }
}
