import { isSInRange, shortestDeltaS } from '../engine/trackBuilder.js';

export class CornerLabManager {
  constructor(circuit, trackSpline, cornerDef) {
    this.circuit = circuit;
    this.spline = trackSpline;
    this.corner = cornerDef || circuit.corners[0];

    this.leadInMeters = 135;
    this.leadInS = this.leadInMeters / trackSpline.totalLength;
    this.startS = (this.corner.entryS - this.leadInS + 1) % 1;
    this.endS = this.corner.exitS;

    this.sectorLengthM = Math.max(
      140,
      shortestDeltaS(this.startS, this.endS) * trackSpline.totalLength
    );

    this.currentSamples = [];
    this.bestSamples = null;
    this.bestTime = null;
    this.attemptTime = 0;
    this.attemptStarted = false;
    this.lastResult = null;
    this.sampleAccum = 0;

    this.referenceSamples = this._buildReferenceTrace();
  }

  _buildReferenceTrace() {
    const steps = 48;
    const refs = [];
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const distM = u * this.sectorLengthM;
      const s = (this.startS + distM / this.spline.totalLength) % 1;
      const apexFrac = shortestDeltaS(this.startS, this.corner.apexS) * this.spline.totalLength / this.sectorLengthM;
      const entryFrac = shortestDeltaS(this.startS, this.corner.entryS) * this.spline.totalLength / this.sectorLengthM;

      let speedKmh;
      let throttle = 1.0;
      let brake = 0.0;
      if (u < entryFrac) {
        speedKmh = this.corner.idealEntryKmh;
        throttle = 0.95;
      } else if (u <= apexFrac) {
        const bT = (u - entryFrac) / Math.max(0.05, apexFrac - entryFrac);
        const smooth = bT * bT * (3 - 2 * bT);
        speedKmh = this.corner.idealEntryKmh * (1 - smooth) + this.corner.targetApexKmh * smooth;
        brake = Math.sin(bT * Math.PI) * 0.95;
        throttle = 0.0;
      } else {
        const eT = (u - apexFrac) / Math.max(0.05, 1 - apexFrac);
        const smooth = eT * eT * (3 - 2 * eT);
        speedKmh = this.corner.targetApexKmh * (1 - smooth) + this.corner.idealExitKmh * smooth;
        throttle = Math.min(1.0, 0.35 + eT * 0.75);
      }

      const f = this.spline.sampleAtS(s);
      refs.push({
        distM,
        s,
        speedKmh,
        throttle,
        brake,
        steerDeg: Math.max(-32, Math.min(32, -f.curvature * 2400)),
        latG: (speedKmh / 3.6) * (speedKmh / 3.6) * f.curvature / 9.81
      });
    }
    return refs;
  }

  getSpawnState() {
    const f = this.spline.sampleAtS(this.startS);
    const lat = this.spline.getOptimalLateralMeters(this.startS);
    const pos = f.pos.clone().addScaledVector(f.right, lat);
    return {
      pos,
      tangent: f.tangent,
      up: f.up,
      right: f.right,
      s: this.startS,
      rollingSpeedMps: (this.corner.idealEntryKmh || 150) / 3.6
    };
  }

  resetAttempt() {
    this.currentSamples = [];
    this.attemptTime = 0;
    this.attemptStarted = true;
    this.sampleAccum = 0;
  }

  step(carState, dt) {
    if (!this.attemptStarted) return null;
    this.attemptTime += dt;
    this.sampleAccum += dt;

    const distM = Math.max(0, shortestDeltaS(this.startS, carState.s) * this.spline.totalLength);
    if (this.sampleAccum >= 0.04 || this.currentSamples.length === 0) {
      this.sampleAccum = 0;
      const optLat = this.spline.getOptimalLateralMeters(carState.s);
      this.currentSamples.push({
        t: this.attemptTime,
        distM,
        s: carState.s,
        speedKmh: carState.speedKmh,
        throttle: carState.throttle,
        brake: carState.brake,
        steerDeg: carState.steer * 35,
        latG: carState.latG,
        lonG: carState.lonG,
        slipDeg: carState.slipDeg,
        latErrM: Math.abs(carState.lateral - optLat),
        tireTemps: [...carState.tireTemps]
      });
    }

    // Check if car passed end gate
    const pastEnd = shortestDeltaS(this.endS, carState.s) >= 0 && shortestDeltaS(this.endS, carState.s) < 0.06;
    if (pastEnd && distM > this.sectorLengthM * 0.72) {
      const analysis = this.analyzeAttempt();
      this.lastResult = analysis;
      if (!this.bestTime || this.attemptTime < this.bestTime) {
        this.bestTime = this.attemptTime;
        this.bestSamples = [...this.currentSamples];
      }
      this.attemptStarted = false;
      return analysis;
    }
    return null;
  }

  analyzeAttempt() {
    const samples = this.currentSamples;
    if (samples.length < 3) return null;

    let minSpeed = Infinity;
    let apexErrM = Infinity;
    let maxLatG = 0;
    let firstBrakeDist = null;

    for (const s of samples) {
      if (s.speedKmh < minSpeed) minSpeed = s.speedKmh;
      if (Math.abs(shortestDeltaS(s.s, this.corner.apexS)) < 0.025) {
        apexErrM = Math.min(apexErrM, s.latErrM);
      }
      maxLatG = Math.max(maxLatG, Math.abs(s.latG));
      if (firstBrakeDist === null && s.brake > 0.2) firstBrakeDist = s.distM;
    }
    if (!Number.isFinite(apexErrM)) apexErrM = samples[Math.floor(samples.length * 0.5)].latErrM;

    const exitSpeedKmh = samples[samples.length - 1].speedKmh;
    const apexDeltaKmh = minSpeed - this.corner.targetApexKmh;
    const exitDeltaKmh = exitSpeedKmh - this.corner.idealExitKmh;

    let tip = 'Balanced corner execution — hold throttle progression out of the apex.';
    if (apexErrM > 2.2) tip = 'Missed inner apex by ' + apexErrM.toFixed(1) + 'm — turn in slightly earlier and hug the curb.';
    else if (apexDeltaKmh < -14) tip = 'Over-slowed at apex (' + Math.round(apexDeltaKmh) + ' km/h vs ideal) — trail off brakes earlier.';
    else if (exitDeltaKmh < -12) tip = 'Delayed exit throttle — unwind steering smoothly past the apex.';
    else if (apexDeltaKmh > 12 && exitDeltaKmh < 0) tip = 'Too hot on entry causing exit washout — brake 12m earlier.';

    return {
      time: this.attemptTime,
      minSpeedKmh: Math.round(minSpeed),
      exitSpeedKmh: Math.round(exitSpeedKmh),
      apexDeltaKmh: Math.round(apexDeltaKmh),
      exitDeltaKmh: Math.round(exitDeltaKmh),
      apexErrM: +apexErrM.toFixed(2),
      maxLatG: +maxLatG.toFixed(2),
      firstBrakeDist: firstBrakeDist !== null ? Math.round(firstBrakeDist) : null,
      tip
    };
  }

  renderTelemetryCanvas(canvas, liveCarState = null) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    ctx.fillStyle = '#0c0f14';
    ctx.fillRect(0, 0, W, H);

    const chartW = Math.floor(W * 0.67);
    const ggX = chartW + Math.floor((W - chartW) * 0.5);
    const ggY = Math.floor(H * 0.52);
    const ggR = Math.min(58, Math.floor((W - chartW) * 0.32));

    // Speed Chart (top) + Throttle/Brake/Steer (bottom)
    const padL = 42;
    const padR = 14;
    const plotW = chartW - padL - padR;

    const speedTop = 18;
    const speedH = Math.floor(H * 0.48);
    const inputTop = speedTop + speedH + 18;
    const inputH = H - inputTop - 16;

    // Gridlines
    ctx.strokeStyle = 'rgba(148,163,184,0.16)';
    ctx.lineWidth = 1;
    for (let g = 0; g <= 4; g++) {
      const y = speedTop + (speedH * g) / 4;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(padL + plotW, y);
      ctx.stroke();
    }
    ctx.strokeRect(padL, speedTop, plotW, speedH);
    ctx.strokeRect(padL, inputTop, plotW, inputH);

    // Axis labels
    ctx.fillStyle = '#94a3b8';
    ctx.font = '11px monospace';
    ctx.textAlign = 'left';
    ctx.fillText('SPEED (KM/H) — IDEAL vs YOU', padL, 12);
    ctx.fillText('THROTTLE (GREEN) / BRAKE (RED) / STEER (CYAN)', padL, inputTop - 5);

    const maxSpd = Math.max(240, this.corner.idealEntryKmh + 40);
    const drawTrace = (list, yFn, color, lineW = 2, dashed = false) => {
      if (!list || list.length < 2) return;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = lineW;
      if (dashed) ctx.setLineDash([5, 4]);
      ctx.beginPath();
      list.forEach((pt, idx) => {
        const x = padL + Math.min(1, pt.distM / this.sectorLengthM) * plotW;
        const y = yFn(pt);
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.restore();
    };

    // Reference Ideal Speed
    drawTrace(
      this.referenceSamples,
      (p) => speedTop + speedH - (p.speedKmh / maxSpd) * speedH,
      'rgba(212,166,74,0.72)',
      2,
      true
    );
    // Personal Best Speed
    if (this.bestSamples) {
      drawTrace(
        this.bestSamples,
        (p) => speedTop + speedH - (p.speedKmh / maxSpd) * speedH,
        'rgba(56,189,248,0.55)',
        1.5,
        false
      );
    }
    // Current Live Speed
    drawTrace(
      this.currentSamples,
      (p) => speedTop + speedH - (p.speedKmh / maxSpd) * speedH,
      '#f8fafc',
      2.4,
      false
    );

    // Current Throttle, Brake, Steer
    drawTrace(this.currentSamples, (p) => inputTop + inputH - p.throttle * inputH, '#22c55e', 2);
    drawTrace(this.currentSamples, (p) => inputTop + inputH - p.brake * inputH, '#ef4444', 2);
    drawTrace(this.currentSamples, (p) => inputTop + inputH * 0.5 - (p.steerDeg / 35) * (inputH * 0.45), '#38bdf8', 1.5);

    // G-G Friction Circle
    ctx.strokeStyle = 'rgba(148,163,184,0.28)';
    ctx.beginPath();
    ctx.arc(ggX, ggY, ggR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(ggX, ggY, ggR * 0.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(ggX - ggR, ggY);
    ctx.lineTo(ggX + ggR, ggY);
    ctx.moveTo(ggX, ggY - ggR);
    ctx.lineTo(ggX, ggY + ggR);
    ctx.stroke();

    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'center';
    ctx.fillText('G-G FRICTION CIRCLE (2.0G)', ggX, ggY - ggR - 10);

    // Plot recent G-G trail
    const trail = this.currentSamples.slice(-24);
    trail.forEach((p, idx) => {
      const gx = ggX + Math.max(-1, Math.min(1, p.latG / 2.0)) * ggR;
      const gy = ggY - Math.max(-1, Math.min(1, p.lonG / 2.0)) * ggR;
      ctx.fillStyle = `rgba(225,29,42,${0.15 + (idx / 24) * 0.7})`;
      ctx.beginPath();
      ctx.arc(gx, gy, 3, 0, Math.PI * 2);
      ctx.fill();
    });

    if (liveCarState) {
      const gx = ggX + Math.max(-1, Math.min(1, liveCarState.latG / 2.0)) * ggR;
      const gy = ggY - Math.max(-1, Math.min(1, liveCarState.lonG / 2.0)) * ggR;
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(gx, gy, 5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#e2e8f0';
      ctx.font = '11px monospace';
      ctx.fillText(
        `LAT ${liveCarState.latG.toFixed(2)}G | LON ${liveCarState.lonG.toFixed(2)}G`,
        ggX,
        ggY + ggR + 18
      );
      ctx.fillText(
        `SLIP ${liveCarState.slipDeg.toFixed(1)}°`,
        ggX,
        ggY + ggR + 34
      );
    }
  }
}
