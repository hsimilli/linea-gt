export class GhostRecorder {
  constructor(sampleInterval = 0.05) {
    this.sampleInterval = sampleInterval;
    this.accum = 0;
    this.frames = [];
  }

  reset() {
    this.accum = 0;
    this.frames = [];
  }

  record(carState, lapTime, dt) {
    this.accum += dt;
    if (this.frames.length === 0 || this.accum >= this.sampleInterval) {
      this.accum = 0;
      this.frames.push({
        t: lapTime,
        s: carState.s,
        x: carState.pos.x,
        y: carState.pos.y,
        z: carState.pos.z,
        yaw: carState.yaw,
        pitch: carState.pitch,
        roll: carState.roll,
        steer: carState.steer
      });
    }
  }
}

export function generateBenchmarkGhost(trackSpline, targetLapSec = 60) {
  const count = Math.max(120, Math.round(targetLapSec / 0.1));
  const frames = [];
  for (let i = 0; i <= count; i++) {
    const frac = i / count;
    const s = frac % 1;
    const f = trackSpline.sampleAtS(s);
    const lat = trackSpline.getOptimalLateralMeters(s);
    const p = f.pos.clone().addScaledVector(f.right, lat);
    const yaw = Math.atan2(-f.tangent.x, -f.tangent.z);
    frames.push({
      t: frac * targetLapSec,
      s,
      x: p.x,
      y: p.y,
      z: p.z,
      yaw,
      pitch: 0,
      roll: Math.max(-0.04, Math.min(0.04, f.curvature * 3.5)),
      steer: Math.max(-0.8, Math.min(0.8, -f.curvature * 40))
    });
  }
  return { lapTime: targetLapSec, frames };
}

export function sampleGhostAtTime(ghost, t) {
  if (!ghost || !ghost.frames || ghost.frames.length === 0) return null;
  const frames = ghost.frames;
  const maxT = frames[frames.length - 1].t || ghost.lapTime;
  const clampedT = maxT > 0 ? (t % maxT) : 0;

  let lo = 0;
  let hi = frames.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (frames[mid].t <= clampedT) lo = mid;
    else hi = mid;
  }
  const a = frames[lo];
  const b = frames[hi];
  const span = Math.max(0.0001, b.t - a.t);
  const u = Math.max(0, Math.min(1, (clampedT - a.t) / span));

  // Shortest-angle yaw interpolation
  let dYaw = b.yaw - a.yaw;
  while (dYaw > Math.PI) dYaw -= Math.PI * 2;
  while (dYaw < -Math.PI) dYaw += Math.PI * 2;

  return {
    t: clampedT,
    s: a.s * (1 - u) + b.s * u,
    x: a.x * (1 - u) + b.x * u,
    y: a.y * (1 - u) + b.y * u,
    z: a.z * (1 - u) + b.z * u,
    yaw: a.yaw + dYaw * u,
    pitch: a.pitch * (1 - u) + b.pitch * u,
    roll: a.roll * (1 - u) + b.roll * u,
    steer: a.steer * (1 - u) + b.steer * u
  };
}

export function computeLiveDelta(ghost, currentS, currentLapTime) {
  if (!ghost || !ghost.frames || ghost.frames.length < 4) return null;
  const frames = ghost.frames;
  let best = frames[0];
  let bestDiff = Infinity;
  for (let i = 0; i < frames.length; i++) {
    let d = Math.abs(frames[i].s - currentS);
    if (d > 0.5) d = 1 - d;
    if (d < bestDiff) {
      bestDiff = d;
      best = frames[i];
    }
  }
  return currentLapTime - best.t;
}
