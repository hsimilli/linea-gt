import * as THREE from 'three';

export const REPLAY_CAMERAS = [
  { id: 'auto-director', name: 'Auto TV Director' },
  { id: 'tv-trackside', name: 'TV Trackside Telephoto' },
  { id: 'helicopter', name: 'Helicopter Chase' },
  { id: 'chase', name: 'Dynamic Chase' },
  { id: 'bumper', name: 'Low Front Bumper' },
  { id: 'cockpit', name: 'Driver Cockpit' },
  { id: 'free-orbit', name: 'Free Orbit' }
];

export class ReplayManager {
  constructor() {
    this.frames = [];
    this.damageEvents = [];
    this.highlights = [];
    this.sampleAccum = 0;
    this.sampleInterval = 1 / 30;
    this.duration = 0;
  }

  reset() {
    this.frames = [];
    this.damageEvents = [];
    this.highlights = [];
    this.sampleAccum = 0;
    this.duration = 0;
  }

  recordFrame(simTime, carStates, dt) {
    this.sampleAccum += dt;
    if (this.frames.length > 0 && this.sampleAccum < this.sampleInterval) return;
    this.sampleAccum = 0;
    this.duration = simTime;

    const cars = carStates.map((c) => ({
      id: c.id,
      name: c.name,
      isPlayer: c.isPlayer,
      x: c.pos.x,
      y: c.pos.y,
      z: c.pos.z,
      qx: c.quat.x,
      qy: c.quat.y,
      qz: c.quat.z,
      qw: c.quat.w,
      steer: c.steer,
      wheelSpin: c.wheelSpinAngle,
      pitch: c.pitch,
      roll: c.roll,
      rpm: c.rpm,
      gear: c.gear,
      speedKmh: c.speedKmh,
      brake: c.brake,
      throttle: c.throttle,
      wiperPhase: c.wiperPhase,
      slipDeg: c.slipDeg,
      rank: c.rank,
      lap: c.lap,
      s: c.s,
      flame: c.flameTimer > 0
    }));

    this.frames.push({ t: simTime, cars });
  }

  recordDamageEvent(carId, evt) {
    if (evt) {
      this.damageEvents.push({ carId, ...evt });
    }
  }

  analyzeHighlights() {
    const raw = [];
    const frames = this.frames;
    if (frames.length < 15) {
      this.highlights = [];
      return [];
    }

    // Detect player overtakes, big drifts, close battles, impacts, and finish
    const playerIdx = frames[0].cars.findIndex((c) => c.isPlayer);
    const pIdx = playerIdx >= 0 ? playerIdx : 0;
    let prevRank = frames[0].cars[pIdx].rank;
    let lastOvertakeT = -10;
    let lastDriftT = -10;

    for (let i = 1; i < frames.length; i++) {
      const f = frames[i];
      const pCar = f.cars[pIdx];
      if (!pCar) continue;

      if (pCar.rank < prevRank && f.t - lastOvertakeT > 5) {
        lastOvertakeT = f.t;
        raw.push({
          type: 'overtake',
          title: `Overtake for P${pCar.rank}`,
          peakTime: f.t,
          timeStart: Math.max(0, f.t - 3.2),
          timeEnd: Math.min(this.duration, f.t + 3.0),
          focusCarId: pCar.id,
          cameraMode: 'tv-trackside',
          score: 90 + (7 - pCar.rank) * 5
        });
      }
      prevRank = pCar.rank;

      if (Math.abs(pCar.slipDeg) > 16 && pCar.speedKmh > 65 && f.t - lastDriftT > 7) {
        lastDriftT = f.t;
        raw.push({
          type: 'big-drift',
          title: `High-Angle Drift (${Math.round(pCar.speedKmh)} km/h)`,
          peakTime: f.t,
          timeStart: Math.max(0, f.t - 2.5),
          timeEnd: Math.min(this.duration, f.t + 2.8),
          focusCarId: pCar.id,
          cameraMode: 'helicopter',
          score: 75 + Math.min(25, Math.abs(pCar.slipDeg))
        });
      }
    }

    // Impact highlights
    for (const d of this.damageEvents) {
      if (d.severity > 0.25) {
        raw.push({
          type: 'impact',
          title: d.paintTransfer ? 'Wheel-to-Wheel Contact' : 'Heavy Barrier Impact',
          peakTime: d.time,
          timeStart: Math.max(0, d.time - 2.2),
          timeEnd: Math.min(this.duration, d.time + 2.4),
          focusCarId: d.carId,
          cameraMode: 'tv-trackside',
          score: 82 + d.severity * 20
        });
      }
    }

    // Race Finish Highlight
    if (this.duration > 6) {
      raw.push({
        type: 'finish',
        title: 'Checkered Flag Sprint',
        peakTime: Math.max(0, this.duration - 1.5),
        timeStart: Math.max(0, this.duration - 5.5),
        timeEnd: this.duration,
        focusCarId: frames[frames.length - 1].cars[pIdx]?.id,
        cameraMode: 'tv-trackside',
        score: 88
      });
    }

    // Deduplicate overlapping clips keeping highest score
    raw.sort((a, b) => b.score - a.score);
    const chosen = [];
    for (const clip of raw) {
      const overlaps = chosen.some((c) => Math.abs(c.peakTime - clip.peakTime) < 4.5);
      if (!overlaps) chosen.push(clip);
      if (chosen.length >= 8) break;
    }
    chosen.sort((a, b) => a.peakTime - b.peakTime);
    this.highlights = chosen.map((c, idx) => ({ ...c, id: `hl-${idx + 1}` }));
    return this.highlights;
  }

  sampleFrame(t) {
    if (this.frames.length === 0) return null;
    const clampedT = Math.max(0, Math.min(this.duration, t));
    let lo = 0;
    let hi = this.frames.length - 1;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (this.frames[mid].t <= clampedT) lo = mid;
      else hi = mid;
    }
    const fa = this.frames[lo];
    const fb = this.frames[hi];
    const span = Math.max(0.0001, fb.t - fa.t);
    const u = Math.max(0, Math.min(1, (clampedT - fa.t) / span));

    const qa = new THREE.Quaternion();
    const qb = new THREE.Quaternion();
    const cars = fa.cars.map((ca, idx) => {
      const cb = fb.cars[idx] || ca;
      qa.set(ca.qx, ca.qy, ca.qz, ca.qw);
      qb.set(cb.qx, cb.qy, cb.qz, cb.qw);
      qa.slerp(qb, u);
      return {
        ...ca,
        x: ca.x * (1 - u) + cb.x * u,
        y: ca.y * (1 - u) + cb.y * u,
        z: ca.z * (1 - u) + cb.z * u,
        quat: qa.clone(),
        steer: ca.steer * (1 - u) + cb.steer * u,
        pitch: ca.pitch * (1 - u) + cb.pitch * u,
        roll: ca.roll * (1 - u) + cb.roll * u,
        rpm: ca.rpm * (1 - u) + cb.rpm * u,
        speedKmh: ca.speedKmh * (1 - u) + cb.speedKmh * u,
        brake: ca.brake * (1 - u) + cb.brake * u,
        throttle: ca.throttle * (1 - u) + cb.throttle * u,
        wiperPhase: ca.wiperPhase * (1 - u) + cb.wiperPhase * u
      };
    });
    return { t: clampedT, cars };
  }

  computeReplayCamera(camera, mode, focusCar, trackSpline, replayTime, orbit = { yaw: 0.6, pitch: 0.25, dist: 7.5 }) {
    if (!focusCar) return;
    const carPos = new THREE.Vector3(focusCar.x, focusCar.y, focusCar.z);
    const quat = focusCar.quat || new THREE.Quaternion();
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(quat).normalize();
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(quat).normalize();
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(quat).normalize();

    let resolvedMode = mode;
    if (mode === 'auto-director') {
      const block = Math.floor(replayTime / 4.5) % 4;
      resolvedMode = ['tv-trackside', 'helicopter', 'chase', 'bumper'][block];
    }

    camera.up.set(0, 1, 0);
    if (resolvedMode === 'tv-trackside' && trackSpline) {
      // Snap TV camera to discrete 0.08 track sectors ahead of the car
      const anchorS = (Math.floor(focusCar.s * 12) + 0.55) / 12;
      const f = trackSpline.sampleAtS(anchorS);
      const side = (Math.floor(focusCar.s * 12) % 2 === 0) ? 1 : -1;
      const camPos = f.pos.clone()
        .addScaledVector(f.right, side * (f.width * 0.5 + 7.5))
        .addScaledVector(f.up, 4.2);
      camera.position.copy(camPos);
      camera.lookAt(carPos.clone().addScaledVector(up, 0.7));
      camera.fov = 38;
    } else if (resolvedMode === 'helicopter') {
      const angle = replayTime * 0.22;
      camera.position.copy(carPos)
        .addScaledVector(fwd, Math.sin(angle) * 16 - 10)
        .addScaledVector(right, Math.cos(angle) * 16)
        .add(new THREE.Vector3(0, 14, 0));
      camera.lookAt(carPos);
      camera.fov = 50;
    } else if (resolvedMode === 'bumper') {
      camera.position.copy(carPos).addScaledVector(fwd, 2.25).addScaledVector(up, 0.55);
      camera.up.copy(up);
      camera.lookAt(carPos.clone().addScaledVector(fwd, 30));
      camera.fov = 68;
    } else if (resolvedMode === 'cockpit') {
      camera.position.copy(carPos).addScaledVector(up, 1.06).addScaledVector(right, -0.28).addScaledVector(fwd, -0.18);
      camera.up.copy(up);
      camera.lookAt(carPos.clone().addScaledVector(fwd, 26).addScaledVector(up, 0.85));
      camera.fov = 64;
    } else if (resolvedMode === 'free-orbit') {
      const ox = Math.sin(orbit.yaw) * Math.cos(orbit.pitch) * orbit.dist;
      const oy = Math.sin(orbit.pitch) * orbit.dist + 1.0;
      const oz = Math.cos(orbit.yaw) * Math.cos(orbit.pitch) * orbit.dist;
      camera.position.copy(carPos).add(new THREE.Vector3(ox, oy, oz));
      camera.lookAt(carPos.clone().add(new THREE.Vector3(0, 0.65, 0)));
      camera.fov = 52;
    } else {
      // Dynamic Chase
      camera.position.copy(carPos).addScaledVector(fwd, -6.2).addScaledVector(up, 2.35);
      camera.lookAt(carPos.clone().addScaledVector(fwd, 8).addScaledVector(up, 0.7));
      camera.fov = 60;
    }
    camera.updateProjectionMatrix();
  }

  async exportVideo({
    renderer,
    renderReplayAtTime,
    audioEngine,
    width = 1920,
    height = 1080,
    fps = 60,
    startTime = 0,
    endTime = null,
    soundtrackId = 'apex-horizon',
    onProgress = null,
    shouldCancel = () => false
  }) {
    if (typeof MediaRecorder === 'undefined') {
      throw new Error('MediaRecorder is unavailable in this browser.');
    }

    const canvas = renderer.domElement;
    const prevW = canvas.width;
    const prevH = canvas.height;
    const prevPR = renderer.getPixelRatio();

    const targetEnd = endTime !== null ? Math.min(this.duration, endTime) : this.duration;
    const clipDuration = Math.max(1.5, Math.min(25, targetEnd - startTime)); // cap fast offline render length cleanly
    const totalFrames = Math.max(10, Math.round(clipDuration * fps));

    renderer.setPixelRatio(1);
    renderer.setSize(width, height, false);

    const stream = canvas.captureStream(fps);
    if (audioEngine) {
      audioEngine.startSoundtrack(soundtrackId);
      const audioStream = audioEngine.getExportAudioStream();
      if (audioStream) {
        audioStream.getAudioTracks().forEach((t) => stream.addTrack(t));
      }
    }

    const mimeCandidates = [
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm;codecs=vp9',
      'video/webm'
    ];
    const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
    const recorder = new MediaRecorder(stream, {
      ...(mimeType ? { mimeType } : {}),
      videoBitsPerSecond: width >= 1920 ? 12_000_000 : 6_000_000
    });

    const chunks = [];
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };

    const donePromise = new Promise((resolve) => {
      recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType || 'video/webm' }));
    });

    recorder.start(250);

    try {
      for (let i = 0; i < totalFrames; i++) {
        if (shouldCancel()) break;
        const simT = startTime + (i / fps);
        renderReplayAtTime(simT, 1 / fps);
        if (onProgress) onProgress((i + 1) / totalFrames, i + 1, totalFrames);
        // Yield briefly to allow MediaRecorder encoder & UI updates without freezing browser
        await new Promise((r) => setTimeout(r, 8));
      }
    } finally {
      if (recorder.state !== 'inactive') recorder.stop();
      if (audioEngine) audioEngine.stopSoundtrack();
      renderer.setPixelRatio(prevPR);
      renderer.setSize(prevW / prevPR, prevH / prevPR, false);
    }

    const blob = await donePromise;
    return blob;
  }
}
