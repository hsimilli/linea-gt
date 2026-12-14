import * as THREE from 'three';

export const PHOTO_RESOLUTIONS = {
  '1080p': { label: 'Full HD (1920×1080)', width: 1920, height: 1080 },
  '1440p': { label: '2.5K QHD (2560×1440)', width: 2560, height: 1440 },
  '4k': { label: '4K UHD (3840×2160)', width: 3840, height: 2160 }
};

export const SHUTTER_SPEEDS = [4000, 1000, 500, 250, 125, 60, 30];

export class PhotoModeController {
  constructor() {
    this.active = false;
    this.targetPos = new THREE.Vector3();
    this.targetVel = new THREE.Vector3();

    this.params = {
      orbitYaw: 0.65,
      orbitPitch: 0.16,
      distance: 5.8,
      panX: 0,
      panY: 0.72,
      dutchRoll: 0, // degrees
      focalLengthMm: 50, // 18..200mm
      aperture: 2.8, // f/1.4..f/22
      focusDist: 5.8,
      dofEnabled: true,
      exposureEv: 0.0, // -2.5..+2.5
      shutterDenom: 500, // 1/shutterDenom sec
      gradingId: 0,
      vignette: 0.18,
      grain: 0.02,
      showGrid: true,
      watermark: true
    };
  }

  enter(carState) {
    this.active = true;
    if (carState) {
      this.targetPos.copy(carState.pos);
      this.targetVel.copy(carState.vel);
      this.params.orbitYaw = carState.yaw + 0.55;
      this.params.orbitPitch = 0.14;
      this.params.distance = 5.8;
      this.params.panX = 0;
      this.params.panY = 0.75;
      this.params.dutchRoll = 0;
      this.autoFocus();
    }
  }

  exit() {
    this.active = false;
  }

  autoFocus() {
    this.params.focusDist = +Math.max(1.2, this.params.distance).toFixed(2);
    return this.params.focusDist;
  }

  applyCamera(camera) {
    // Convert 35mm full-frame vertical focal length (24mm sensor height) to FOV
    const fovRad = 2 * Math.atan(24 / (2 * this.params.focalLengthMm));
    camera.fov = THREE.MathUtils.radToDeg(fovRad);

    const cp = Math.cos(this.params.orbitPitch);
    const sp = Math.sin(this.params.orbitPitch);
    const cy = Math.sin(this.params.orbitYaw);
    const cz = Math.cos(this.params.orbitYaw);

    const lookTarget = this.targetPos.clone().add(new THREE.Vector3(this.params.panX, this.params.panY, 0));
    const offset = new THREE.Vector3(cy * cp, sp, cz * cp).multiplyScalar(this.params.distance);

    camera.position.copy(lookTarget).add(offset);
    camera.up.set(0, 1, 0);
    camera.lookAt(lookTarget);

    if (Math.abs(this.params.dutchRoll) > 0.05) {
      camera.rotateZ(THREE.MathUtils.degToRad(this.params.dutchRoll));
    }
    camera.updateProjectionMatrix();
  }

  getPostParams() {
    return {
      dofEnabled: this.params.dofEnabled,
      focusDist: this.params.focusDist,
      aperture: this.params.aperture,
      exposure: Math.pow(2, this.params.exposureEv * 0.5),
      gradingId: this.params.gradingId,
      vignette: this.params.vignette,
      grain: this.params.grain
    };
  }

  async captureImage({
    renderer,
    postProcess,
    scene,
    camera,
    carState,
    resolutionKey = '4k',
    format = 'png',
    metaText = 'LINEA GT // PHOTO MODE',
    advanceMotionStep = null
  }) {
    const res = PHOTO_RESOLUTIONS[resolutionKey] || PHOTO_RESOLUTIONS['4k'];
    const canvas = renderer.domElement;
    const prevW = canvas.width;
    const prevH = canvas.height;
    const prevPR = renderer.getPixelRatio();
    const prevAspect = camera.aspect;

    renderer.setPixelRatio(1);
    renderer.setSize(res.width, res.height, false);
    if (postProcess) postProcess.resize(res.width, res.height);
    camera.aspect = res.width / res.height;

    const outCanvas = document.createElement('canvas');
    outCanvas.width = res.width;
    outCanvas.height = res.height;
    const outCtx = outCanvas.getContext('2d');

    // Genuine shutter-speed panning blur accumulation at slower shutters (<= 1/250s)
    const subSteps = this.params.shutterDenom <= 60 ? 6 : this.params.shutterDenom <= 250 ? 4 : 1;
    const shutterDt = (1 / this.params.shutterDenom) * 0.65;

    const savedPos = this.targetPos.clone();
    const savedYaw = this.params.orbitYaw;

    try {
      for (let s = 0; s < subSteps; s++) {
        const frac = subSteps === 1 ? 0 : (s / (subSteps - 1) - 0.5);
        if (advanceMotionStep && subSteps > 1) {
          advanceMotionStep(frac * shutterDt);
        } else if (subSteps > 1 && carState) {
          // Subtle camera pan sweep around static car or velocity trail
          this.targetPos.copy(savedPos).addScaledVector(this.targetVel, frac * shutterDt);
        }
        this.applyCamera(camera);
        if (postProcess) {
          postProcess.render(scene, camera, 0.016, this.getPostParams());
        } else {
          renderer.render(scene, camera);
        }

        outCtx.globalAlpha = 1 / (s + 1);
        outCtx.drawImage(canvas, 0, 0, res.width, res.height);
      }
      outCtx.globalAlpha = 1.0;
    } finally {
      this.targetPos.copy(savedPos);
      this.params.orbitYaw = savedYaw;
      if (advanceMotionStep && subSteps > 1) advanceMotionStep(0);

      renderer.setPixelRatio(prevPR);
      renderer.setSize(prevW / prevPR, prevH / prevPR, false);
      if (postProcess) postProcess.resize(prevW / prevPR, prevH / prevPR);
      camera.aspect = prevAspect;
      camera.updateProjectionMatrix();
    }

    if (this.params.watermark) {
      const pad = Math.round(res.width * 0.022);
      outCtx.fillStyle = 'rgba(13, 15, 18, 0.72)';
      const boxH = Math.round(res.height * 0.042);
      outCtx.fillRect(pad, res.height - pad - boxH, Math.round(res.width * 0.34), boxH);
      outCtx.fillStyle = '#e11d2a';
      outCtx.fillRect(pad, res.height - pad - boxH, 6, boxH);
      outCtx.fillStyle = '#f8fafc';
      outCtx.font = `bold ${Math.round(boxH * 0.44)}px monospace`;
      outCtx.textBaseline = 'middle';
      outCtx.fillText(
        `${metaText}  |  ${this.params.focalLengthMm}mm f/${this.params.aperture} 1/${this.params.shutterDenom}s`,
        pad + 18,
        res.height - pad - boxH * 0.5
      );
    }

    const mime = format === 'jpeg' ? 'image/jpeg' : 'image/png';
    const dataUrl = outCanvas.toDataURL(mime, 0.94);

    // Compact thumbnail for gallery preview
    const thumbCanvas = document.createElement('canvas');
    thumbCanvas.width = 320;
    thumbCanvas.height = 180;
    thumbCanvas.getContext('2d').drawImage(outCanvas, 0, 0, 320, 180);
    const thumbUrl = thumbCanvas.toDataURL('image/jpeg', 0.75);

    return {
      dataUrl,
      thumbUrl,
      width: res.width,
      height: res.height,
      filename: `linea-gt-${resolutionKey}-${Date.now()}.${format === 'jpeg' ? 'jpg' : 'png'}`
    };
  }
}
