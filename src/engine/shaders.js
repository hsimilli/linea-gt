import * as THREE from 'three';

/**
 * Animated Gerstner multi-wave ocean / bay shader with analytic surface normals,
 * Schlick Fresnel sky reflections, sun specular glints, seafoam crests, and FogExp2 fade.
 */
export function createWaterShaderMaterial(options = {}) {
  const uniforms = {
    uTime: { value: 0 },
    uWaterDeep: { value: new THREE.Color(options.deepColor || '#072a45') },
    uWaterShallow: { value: new THREE.Color(options.shallowColor || '#157599') },
    uSkyColor: { value: new THREE.Color(options.skyColor || '#a8cde8') },
    uSunDir: { value: (options.sunDir || new THREE.Vector3(0.4, 0.55, 0.7)).clone().normalize() },
    uSunColor: { value: new THREE.Color(options.sunColor || '#fff2dc') },
    uFogColor: { value: new THREE.Color(options.fogColor || '#98a6b4') },
    uFogDensity: { value: options.fogDensity ?? 0.00055 }
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      uniform float uTime;
      varying vec3 vWPos;
      varying vec3 vNormalW;
      varying float vWaveCrest;

      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vec2 p = wp.xz;

        // 3 Gerstner-inspired swell harmonics
        float a1 = 0.34; vec2 k1 = vec2(0.065, 0.042); float ph1 = dot(k1, p) + uTime * 1.45;
        float a2 = 0.22; vec2 k2 = vec2(-0.048, 0.088); float ph2 = dot(k2, p) + uTime * 1.95;
        float a3 = 0.14; vec2 k3 = vec2(0.125, -0.092); float ph3 = dot(k3, p) + uTime * 2.55;

        float dispY = a1 * sin(ph1) + a2 * sin(ph2) + a3 * sin(ph3);
        vec2 dispXZ = -k1 * a1 * 1.2 * cos(ph1) - k2 * a2 * 1.1 * cos(ph2) - k3 * a3 * 0.9 * cos(ph3);

        wp.y += dispY;
        wp.xz += dispXZ;

        float dHx = a1 * k1.x * cos(ph1) + a2 * k2.x * cos(ph2) + a3 * k3.x * cos(ph3);
        float dHz = a1 * k1.y * cos(ph1) + a2 * k2.y * cos(ph2) + a3 * k3.y * cos(ph3);

        vWPos = wp.xyz;
        vNormalW = normalize(vec3(-dHx, 1.0, -dHz));
        vWaveCrest = smoothstep(0.22, 0.65, dispY);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uWaterDeep;
      uniform vec3 uWaterShallow;
      uniform vec3 uSkyColor;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      varying vec3 vWPos;
      varying vec3 vNormalW;
      varying float vWaveCrest;

      void main() {
        // High-frequency capillary wave normal detail
        float r1 = sin(vWPos.x * 0.42 + uTime * 2.6) * cos(vWPos.z * 0.39 - uTime * 2.1);
        float r2 = cos((vWPos.x - vWPos.z) * 0.55 + uTime * 3.1);
        vec3 N = normalize(vNormalW + vec3(r1 * 0.08, 0.0, r2 * 0.08));
        vec3 V = normalize(cameraPosition - vWPos);
        vec3 L = normalize(uSunDir);

        float fresnel = 0.02 + 0.98 * pow(1.0 - max(0.0, dot(N, V)), 4.2);
        vec3 baseCol = mix(uWaterDeep, uWaterShallow, 0.35 + vWaveCrest * 0.55);
        vec3 col = mix(baseCol, uSkyColor, fresnel * 0.72);

        // Specular sun glitter across wave facets
        vec3 H = normalize(L + V);
        float specSharp = pow(max(0.0, dot(N, H)), 190.0);
        float specBroad = pow(max(0.0, dot(N, H)), 24.0);
        col += uSunColor * (specSharp * 2.4 + specBroad * 0.16);

        // Animated seafoam highlights on high swells
        float foamPattern = sin(vWPos.x * 0.8 + r1 * 2.5) * cos(vWPos.z * 0.75 + uTime);
        float foam = vWaveCrest * smoothstep(0.15, 0.85, foamPattern);
        col = mix(col, vec3(0.92, 0.96, 1.0), foam * 0.28);

        // Exponential horizon fog blend
        float dist = length(cameraPosition - vWPos);
        float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
        col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

        gl_FragColor = vec4(col, 1.0);
      }
    `
  });

  return { material, uniforms };
}

/**
 * Injects wind-swept vertex sway onto instanced tree foliage MeshStandardMaterials.
 */
export function applyWindFoliageShader(material, windUniforms, rootAnchored = false) {
  material.customProgramCacheKey = () => (rootAnchored ? 'linea-wind-foliage-root-v1' : 'linea-wind-foliage-v1');
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, windUniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uWindStrength;
        uniform vec2 uWindDir;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 wRoot = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        #else
          vec3 wRoot = vec3(0.0);
        #endif
        float canopyH = ${rootAnchored
          ? 'smoothstep(1.8, 9.5, position.y) * 1.35'
          : 'clamp((position.y + 1.8) * 0.30, 0.0, 1.35)'};
        float gust = sin(uTime * 1.9 + wRoot.x * 0.14 + wRoot.z * 0.11)
                   + 0.45 * cos(uTime * 3.1 + wRoot.x * 0.35 - wRoot.z * 0.27);
        float flutter = sin(uTime * 5.2 + position.x * 3.2 + position.z * 2.6) * 0.05;
        transformed.x += (uWindDir.x * gust * 0.16 + flutter) * canopyH * uWindStrength;
        transformed.z += (uWindDir.y * gust * 0.16 - flutter) * canopyH * uWindStrength;`
      );
  };
  return material;
}

/**
 * Glowing Fresnel hologram + animated scanline shader for Benchmark / Personal Best ghost cars.
 */
export function createGhostHologramMaterial(uniforms, colorHex = '#38bdf8') {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: uniforms.uTime,
      uColor: { value: new THREE.Color(colorHex) }
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
    vertexShader: `
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize((modelMatrix * vec4(normal, 0.0)).xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColor;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      void main() {
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 N = normalize(vWorldNormal);
        float fresnel = pow(1.0 - clamp(abs(dot(N, V)), 0.0, 1.0), 1.85);
        float scan = 0.72 + 0.28 * sin(vWorldPos.y * 46.0 - uTime * 9.0);
        float pulse = 0.85 + 0.15 * sin(uTime * 3.2);
        vec3 col = uColor * (0.35 + fresnel * 1.95) * scan * pulse;
        float alpha = clamp((0.12 + fresnel * 0.52) * scan, 0.0, 0.72);
        gl_FragColor = vec4(col, alpha);
      }
    `
  });
}

/**
 * Animated energy-chevron flow shader for the 3D Optimal Racing Line ribbon.
 */
export function createRacingLineEnergyMaterial(uniforms) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: uniforms.uTime
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
    vertexShader: `
      attribute vec3 aLineColor;
      varying vec2 vUv;
      varying vec3 vLineColor;
      void main() {
        vUv = uv;
        vLineColor = aLineColor;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vLineColor;
      void main() {
        float across = abs(vUv.x - 0.5) * 2.0; // 0 center .. 1 edge
        float edgeMask = 1.0 - smoothstep(0.65, 1.0, across);
        float chevronWave = fract(vUv.y * 0.28 - uTime * 1.65 - across * 0.22);
        float chevron = smoothstep(0.55, 0.92, chevronWave) * (1.0 - smoothstep(0.92, 1.0, chevronWave));
        float glow = 0.55 + chevron * 1.35;
        float alpha = clamp(edgeMask * (0.28 + chevron * 0.42), 0.0, 0.78);
        gl_FragColor = vec4(vLineColor * glow, alpha);
      }
    `
  });
}

/**
 * Animated HDR plasma flame shader for titanium exhaust downshift backfire cones.
 */
export function createExhaustFlameMaterial(uniforms) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: uniforms.uTime
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
    vertexShader: `
      varying vec2 vUv;
      varying float vLocalZ;
      void main() {
        vUv = uv;
        vLocalZ = position.z;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv;
      varying float vLocalZ;
      void main() {
        float tip = clamp((vLocalZ + 0.19) / 0.38, 0.0, 1.0);
        float turb = 0.72 + 0.28 * sin(uTime * 48.0 + tip * 18.0 + vUv.x * 12.0);
        vec3 coreBlue = vec3(0.45, 0.95, 3.6);
        vec3 outerOrange = vec3(3.8, 1.45, 0.22);
        vec3 col = mix(coreBlue, outerOrange, smoothstep(0.08, 0.58, tip)) * turb;
        float alpha = (1.0 - smoothstep(0.62, 1.0, tip)) * smoothstep(0.0, 0.12, tip);
        gl_FragColor = vec4(col, alpha * 0.92);
      }
    `
  });
}
