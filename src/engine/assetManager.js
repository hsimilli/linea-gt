import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';

const glbPromiseCache = new Map();
const hdriPromiseCache = new Map();

let gltfLoaderInstance = null;
let hdrLoaderInstance = null;

function getGLTFLoader() {
  if (!gltfLoaderInstance) {
    gltfLoaderInstance = new GLTFLoader();
  }
  return gltfLoaderInstance;
}

function getHDRLoader() {
  if (!hdrLoaderInstance) {
    hdrLoaderInstance = new HDRLoader();
    hdrLoaderInstance.setDataType(THREE.HalfFloatType);
  }
  return hdrLoaderInstance;
}

function configureTextureAnisotropy(mat, maxAniso = 8) {
  if (!mat) return;
  const maps = [
    mat.map,
    mat.normalMap,
    mat.roughnessMap,
    mat.metalnessMap,
    mat.aoMap,
    mat.emissiveMap,
    mat.clearcoatNormalMap
  ];
  for (const tex of maps) {
    if (tex && tex.isTexture) {
      tex.anisotropy = Math.max(tex.anisotropy || 1, maxAniso);
    }
  }
}

function cloneSceneInstance(sourceScene, cloneMaterials = false) {
  const clone = sourceScene.clone(true);
  clone.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
      if (cloneMaterials && obj.material) {
        if (Array.isArray(obj.material)) {
          obj.material = obj.material.map((m) => {
            const mc = m.clone();
            configureTextureAnisotropy(mc);
            return mc;
          });
        } else {
          obj.material = obj.material.clone();
          configureTextureAnisotropy(obj.material);
        }
      }
    }
  });
  return clone;
}

/**
 * Loads and caches a .glb/.gltf model via GLTFLoader, returning an isolated cloned Object3D scene.
 */
export function loadGLB(url, { cloneMaterials = false } = {}) {
  if (typeof window === 'undefined' || !url) {
    return Promise.resolve(null);
  }
  let p = glbPromiseCache.get(url);
  if (!p) {
    p = getGLTFLoader()
      .loadAsync(url)
      .then((gltf) => {
        if (!gltf || !gltf.scene) return null;
        gltf.scene.traverse((obj) => {
          if (obj.isMesh && obj.material) {
            if (Array.isArray(obj.material)) {
              obj.material.forEach((m) => configureTextureAnisotropy(m));
            } else {
              configureTextureAnisotropy(obj.material);
            }
          }
        });
        return gltf;
      })
      .catch((err) => {
        glbPromiseCache.delete(url);
        throw err;
      });
    glbPromiseCache.set(url, p);
  }
  return p.then((gltf) => (gltf?.scene ? cloneSceneInstance(gltf.scene, cloneMaterials) : null));
}

/**
 * Soft-knee compresses equirectangular HDR radiance strictly below UnrealBloomPass threshold (~1.55 linear),
 * preserving natural sky colors, cloud highlights, and horizon gradients without white washout.
 */
function buildCompressedSkyBackground(rawHdr) {
  const img = rawHdr?.image;
  if (!img || !img.data || !img.width || !img.height) return null;

  const src = img.data;
  const len = src.length;
  const isHalf = rawHdr.type === THREE.HalfFloatType && src instanceof Uint16Array;

  if (isHalf) {
    const out = new Uint16Array(len);
    for (let i = 0; i < len; i += 4) {
      const r = Math.max(0, THREE.DataUtils.fromHalfFloat(src[i]));
      const g = Math.max(0, THREE.DataUtils.fromHalfFloat(src[i + 1]));
      const b = Math.max(0, THREE.DataUtils.fromHalfFloat(src[i + 2]));
      const r2 = r / (1.0 + r / 1.55);
      const g2 = g / (1.0 + g / 1.55);
      const b2 = b / (1.0 + b / 1.55);
      out[i] = THREE.DataUtils.toHalfFloat(r2);
      out[i + 1] = THREE.DataUtils.toHalfFloat(g2);
      out[i + 2] = THREE.DataUtils.toHalfFloat(b2);
      out[i + 3] = src[i + 3];
    }
    const tex = new THREE.DataTexture(out, img.width, img.height, rawHdr.format, THREE.HalfFloatType);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.LinearSRGBColorSpace;
    tex.flipY = rawHdr.flipY;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    return tex;
  }

  const out = new Float32Array(len);
  for (let i = 0; i < len; i += 4) {
    const r = Math.max(0, src[i]);
    const g = Math.max(0, src[i + 1]);
    const b = Math.max(0, src[i + 2]);
    out[i] = r / (1.0 + r / 1.55);
    out[i + 1] = g / (1.0 + g / 1.55);
    out[i + 2] = b / (1.0 + b / 1.55);
    out[i + 3] = src[i + 3] ?? 1.0;
  }
  const tex = new THREE.DataTexture(out, img.width, img.height, rawHdr.format, THREE.FloatType);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.LinearSRGBColorSpace;
  tex.flipY = rawHdr.flipY;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Loads and caches a .hdr equirectangular environment map using Three.js HDRLoader,
 * baking a full HDR PMREM envTexture plus a bloom-safe sky bgTexture.
 */
export function loadHDRI(url, renderer, pmrem) {
  if (typeof window === 'undefined' || !url || !pmrem) {
    return Promise.resolve(null);
  }
  let p = hdriPromiseCache.get(url);
  if (!p) {
    p = getHDRLoader()
      .loadAsync(url)
      .then((rawHdr) => {
        if (!rawHdr) return null;
        rawHdr.mapping = THREE.EquirectangularReflectionMapping;
        const pmremRT = pmrem.fromEquirectangular(rawHdr);
        const bgTexture = buildCompressedSkyBackground(rawHdr);
        rawHdr.dispose();
        return {
          envTexture: pmremRT.texture,
          bgTexture: bgTexture || pmremRT.texture,
          pmremRT
        };
      })
      .catch((err) => {
        hdriPromiseCache.delete(url);
        throw err;
      });
    hdriPromiseCache.set(url, p);
  }
  return p;
}

/**
 * Extracts flattened [{ geometry, material }] parts with baked world transforms,
 * ready for GPU InstancedMesh rendering of multi-material Blender/CC0 props.
 */
export function extractInstancedParts(gltfScene) {
  if (!gltfScene) return [];
  gltfScene.updateMatrixWorld(true);
  const parts = [];
  gltfScene.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    if (Array.isArray(obj.material) && obj.geometry.groups?.length) {
      for (const grp of obj.geometry.groups) {
        const g = obj.geometry.clone();
        g.clearGroups();
        g.setDrawRange(grp.start, grp.count);
        g.applyMatrix4(obj.matrixWorld);
        const mat = obj.material[grp.materialIndex] || obj.material[0];
        if (mat) {
          const mc = mat.clone();
          configureTextureAnisotropy(mc);
          parts.push({ geometry: g, material: mc });
        }
      }
    } else {
      const g = obj.geometry.clone();
      g.applyMatrix4(obj.matrixWorld);
      const srcMat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      if (srcMat) {
        const mc = srcMat.clone();
        configureTextureAnisotropy(mc);
        parts.push({ geometry: g, material: mc });
      }
    }
  });
  return parts;
}
