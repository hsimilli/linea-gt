import { TIRE_COMPOUNDS, getCarById } from '../data/cars.js';

export function formatTime(sec) {
  if (sec === null || sec === undefined || !Number.isFinite(sec)) return '--:--.---';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const ms = Math.floor((sec - Math.floor(sec)) * 1000);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

export class HudUI {
  constructor(container, controller, storage, callbacks = {}) {
    this.container = container;
    this.controller = controller;
    this.storage = storage;
    this.callbacks = callbacks;
    this.visible = false;
    this.el = document.createElement('div');
    this.el.className = 'hud-layer hidden';
    this.container.appendChild(this.el);

    this.lastRenderMode = null;
    this.minimapCanvas = null;
    this.cornerLabCanvas = null;
    this._renderSkeleton('single');
  }

  _renderSkeleton(layout) {
    this.lastRenderMode = layout;
    if (layout === 'split') {
      this.el.innerHTML = `
        <div class="split-divider" id="hud-split-divider"></div>
        <div class="split-hud split-hud-p1" id="hud-p1-panel">
          <div class="split-badge">P1 // WASD</div>
          <div class="split-stats">
            <span id="p1-pos">P1</span>
            <span id="p1-lap">LAP 1/3</span>
            <span id="p1-gear" class="accent-gold">G1</span>
            <span id="p1-speed" class="mono-num">0 km/h</span>
          </div>
          <div class="split-sub">
            <span>FUEL <b id="p1-fuel">100%</b></span>
            <span>MAP <b id="p1-map">BAL</b></span>
            <span>CAM [C] <b id="p1-cam">Chase</b></span>
          </div>
        </div>
        <div class="split-hud split-hud-p2" id="hud-p2-panel">
          <div class="split-badge">P2 // ARROWS</div>
          <div class="split-stats">
            <span id="p2-pos">P2</span>
            <span id="p2-lap">LAP 1/3</span>
            <span id="p2-gear" class="accent-gold">G1</span>
            <span id="p2-speed" class="mono-num">0 km/h</span>
          </div>
          <div class="split-sub">
            <span>FUEL <b id="p2-fuel">100%</b></span>
            <span>MAP <b id="p2-map">BAL</b></span>
            <span>CAM [N] <b id="p2-cam">Chase</b></span>
          </div>
        </div>
        <div class="hud-countdown hidden" id="hud-countdown"></div>
        <div class="hud-top-actions">
          <button class="btn-ghost btn-sm" id="hud-btn-pause">Pause [ESC]</button>
        </div>
      `;
    } else {
      this.el.innerHTML = `
        <div class="hud-top-bar">
          <div class="hud-race-info">
            <div class="hud-cell"><span class="hud-lbl">POS</span><span class="hud-val" id="hud-pos">1 / 6</span></div>
            <div class="hud-cell"><span class="hud-lbl">LAP</span><span class="hud-val" id="hud-lap">1 / 3</span></div>
            <div class="hud-cell"><span class="hud-lbl">TIME</span><span class="hud-val mono-num" id="hud-time">00:00.000</span></div>
            <div class="hud-cell hidden" id="hud-delta-wrap"><span class="hud-lbl">DELTA</span><span class="hud-val mono-num" id="hud-delta">+0.000</span></div>
            <div class="hud-cell hidden" id="hud-drift-wrap"><span class="hud-lbl">DRIFT SCORE</span><span class="hud-val mono-num accent-gold" id="hud-drift">0</span></div>
          </div>
          <div class="hud-controls-hint">
            <button class="btn-ghost btn-sm" id="hud-btn-cam">Cam: <span id="hud-cam-name">Chase Far</span> [C]</button>
            <button class="btn-ghost btn-sm" id="hud-btn-pit">Box / Pit [P]</button>
            <button class="btn-ghost btn-sm" id="hud-btn-photo">Photo [F]</button>
            <button class="btn-ghost btn-sm" id="hud-btn-touch">Touch</button>
            <button class="btn-ghost btn-sm" id="hud-btn-pause">Pause [ESC]</button>
          </div>
        </div>

        <div class="hud-minimap-box">
          <canvas id="hud-minimap" width="176" height="176"></canvas>
          <div class="hud-track-name" id="hud-track-name"></div>
        </div>

        <div class="hud-pit-banner hidden" id="hud-pit-banner">PIT REQUESTED — ENTER PIT LANE (80 KM/H LIMITER)</div>
        <div class="hud-countdown hidden" id="hud-countdown"></div>

        <!-- Corner Lab Telemetry Drawer -->
        <div class="corner-lab-panel hidden" id="corner-lab-panel">
          <div class="cl-header">
            <div>
              <span class="cl-title" id="cl-corner-name">CORNER LAB</span>
              <span class="cl-tip" id="cl-tip">Drive through the yellow Entry, cyan Apex, and green Exit gates.</span>
            </div>
            <div class="cl-actions">
              <button class="btn-ghost btn-sm" id="cl-btn-reset">Retry Corner [R]</button>
            </div>
          </div>
          <canvas id="cl-canvas" width="700" height="190"></canvas>
        </div>

        <div class="hud-bottom-left">
          <div class="hud-widget tires-widget">
            <div class="w-title">TIRES <span id="hud-compound" class="comp-tag">M</span></div>
            <div class="tires-grid">
              <div class="tire-box" id="tire-fl"><span>FL</span><b id="tw-fl">100%</b><small id="tt-fl">70°</small></div>
              <div class="tire-box" id="tire-fr"><span>FR</span><b id="tw-fr">100%</b><small id="tt-fr">70°</small></div>
              <div class="tire-box" id="tire-rl"><span>RL</span><b id="tw-rl">100%</b><small id="tt-rl">70°</small></div>
              <div class="tire-box" id="tire-rr"><span>RR</span><b id="tw-rr">100%</b><small id="tt-rr">70°</small></div>
            </div>
          </div>
          <div class="hud-widget fuel-widget">
            <div class="w-title">FUEL & ENGINE MAP</div>
            <div class="fuel-bar-wrap"><div class="fuel-bar-fill" id="hud-fuel-bar"></div></div>
            <div class="fuel-meta"><span id="hud-fuel-l">68.0 L</span><span id="hud-fuel-laps">~12 laps</span></div>
            <div class="map-btns">
              <button class="map-btn" data-map="1">1 ECO</button>
              <button class="map-btn active" data-map="2">2 BAL</button>
              <button class="map-btn" data-map="3">3 PWR</button>
            </div>
          </div>
          <div class="hud-widget dmg-widget">
            <div class="w-title">CHASSIS</div>
            <div class="dmg-bars">
              <div class="dmg-row"><span>FR</span><div class="dmg-bar"><i id="dmg-f"></i></div></div>
              <div class="dmg-row"><span>LR</span><div class="dmg-bar"><i id="dmg-lr"></i></div></div>
              <div class="dmg-row"><span>RR</span><div class="dmg-bar"><i id="dmg-r"></i></div></div>
              <div class="dmg-row"><span>ENG</span><div class="dmg-bar"><i id="dmg-eng"></i></div></div>
            </div>
          </div>
        </div>

        <div class="hud-bottom-right">
          <div class="tachometer-box">
            <svg viewBox="0 0 180 120" class="tacho-svg">
              <path d="M 22 104 A 72 72 0 1 1 158 104" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="10" stroke-linecap="round"/>
              <path id="tacho-arc" d="M 22 104 A 72 72 0 1 1 158 104" fill="none" stroke="#e11d2a" stroke-width="10" stroke-linecap="round" stroke-dasharray="326" stroke-dashoffset="326"/>
            </svg>
            <div class="tacho-readout">
              <div class="tacho-gear" id="hud-gear">1</div>
              <div class="tacho-speed mono-num" id="hud-speed">0</div>
              <div class="tacho-unit">KM/H</div>
            </div>
            <div class="pedal-bars">
              <div class="pedal-col"><i id="hud-brk-bar" class="brk"></i></div>
              <div class="pedal-col"><i id="hud-thr-bar" class="thr"></i></div>
            </div>
          </div>
        </div>

        <!-- Mobile Multi-Touch Controls -->
        <div class="touch-controls hidden" id="hud-touch-controls">
          <div class="touch-steer-pad" id="touch-steer-pad">
            <span class="ts-arrow">◀</span>
            <div class="ts-track"><i id="touch-steer-knob"></i></div>
            <span class="ts-arrow">▶</span>
          </div>
          <div class="touch-pedals">
            <button class="touch-btn touch-drift" id="touch-handbrake">DRIFT</button>
            <div class="touch-pedals-row">
              <button class="touch-btn touch-brake" id="touch-brake">BRAKE</button>
              <button class="touch-btn touch-gas" id="touch-gas">GAS</button>
            </div>
          </div>
        </div>
      `;
    }

    this._wireStaticHandlers();
  }

  _isMobileTouchDefault() {
    if (typeof window === 'undefined') return false;
    const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    const hasTouch = typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0;
    return coarse || (hasTouch && window.innerWidth <= 1024) || window.innerWidth <= 820;
  }

  _syncTouchVisibility() {
    const touchEl = this.el.querySelector('#hud-touch-controls');
    const toggleBtn = this.el.querySelector('#hud-btn-touch');
    if (!touchEl) return;
    if (this.touchEnabled === undefined) {
      this.touchEnabled = this._isMobileTouchDefault();
    }
    touchEl.classList.toggle('hidden', !this.touchEnabled);
    this.el.classList.toggle('touch-active', !!this.touchEnabled);
    if (toggleBtn) toggleBtn.classList.toggle('active', !!this.touchEnabled);
    if (!this.touchEnabled) this.controller.input.resetTouch();
  }

  _wireStaticHandlers() {
    const pauseBtn = this.el.querySelector('#hud-btn-pause');
    if (pauseBtn) pauseBtn.onclick = () => this.controller.togglePause();

    const camBtn = this.el.querySelector('#hud-btn-cam');
    if (camBtn) camBtn.onclick = () => this.controller.cycleCamera(0);

    const pitBtn = this.el.querySelector('#hud-btn-pit');
    if (pitBtn) pitBtn.onclick = () => this.controller.togglePitRequest(0);

    const photoBtn = this.el.querySelector('#hud-btn-photo');
    if (photoBtn) photoBtn.onclick = () => this.controller.enterPhotoMode();

    const touchBtn = this.el.querySelector('#hud-btn-touch');
    if (touchBtn) {
      touchBtn.onclick = () => {
        this.touchEnabled = !this.touchEnabled;
        this._syncTouchVisibility();
      };
    }

    const clReset = this.el.querySelector('#cl-btn-reset');
    if (clReset) clReset.onclick = () => this.controller.resetCarToTrack(0);

    this.el.querySelectorAll('.map-btn').forEach((btn) => {
      btn.onclick = () => this.controller.setEngineMap(0, Number(btn.dataset.map));
    });

    this._wireTouchControls();

    this.minimapCanvas = this.el.querySelector('#hud-minimap');
    this.cornerLabCanvas = this.el.querySelector('#cl-canvas');
  }

  _wireTouchControls() {
    const input = this.controller.input;
    const steerPad = this.el.querySelector('#touch-steer-pad');
    const steerKnob = this.el.querySelector('#touch-steer-knob');
    if (steerPad) {
      let steerPointerId = null;
      const updateSteerFromClientX = (clientX) => {
        const rect = steerPad.getBoundingClientRect();
        const u = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
        let raw = (0.5 - u) * 2.4;
        if (Math.abs(u - 0.5) < 0.06) raw = 0;
        const clamped = Math.max(-1, Math.min(1, raw));
        input.setTouchSteer(clamped);
        if (steerKnob) {
          steerKnob.style.left = `${(0.5 - clamped * 0.42) * 100}%`;
        }
      };
      const releaseSteer = (e) => {
        if (steerPointerId !== null && e.pointerId !== steerPointerId) return;
        steerPointerId = null;
        input.setTouchSteer(0);
        steerPad.classList.remove('active');
        if (steerKnob) steerKnob.style.left = '50%';
      };
      steerPad.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        steerPointerId = e.pointerId;
        try { steerPad.setPointerCapture(e.pointerId); } catch {}
        steerPad.classList.add('active');
        updateSteerFromClientX(e.clientX);
      });
      steerPad.addEventListener('pointermove', (e) => {
        if (e.pointerId !== steerPointerId) return;
        e.preventDefault();
        updateSteerFromClientX(e.clientX);
      });
      steerPad.addEventListener('pointerup', releaseSteer);
      steerPad.addEventListener('pointercancel', releaseSteer);
    }

    const bindHoldBtn = (id, setter) => {
      const btn = this.el.querySelector(id);
      if (!btn) return;
      let activeId = null;
      const release = (e) => {
        if (activeId !== null && e.pointerId !== activeId) return;
        activeId = null;
        btn.classList.remove('active');
        setter(false);
      };
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        activeId = e.pointerId;
        try { btn.setPointerCapture(e.pointerId); } catch {}
        btn.classList.add('active');
        setter(true);
      });
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
    };

    bindHoldBtn('#touch-gas', (on) => input.setTouchThrottle(on ? 1 : 0));
    bindHoldBtn('#touch-brake', (on) => input.setTouchBrake(on ? 1 : 0));
    bindHoldBtn('#touch-handbrake', (on) => input.setTouchHandbrake(on));
  }

  show(mode) {
    this.visible = true;
    const layout = mode === 'split-screen' ? 'split' : 'single';
    if (this.lastRenderMode !== layout) {
      this._renderSkeleton(layout);
    }
    this._syncTouchVisibility();
    this.el.classList.remove('hidden');
  }

  hide() {
    this.visible = false;
    this.controller.input.resetTouch();
    this.el.classList.add('hidden');
  }

  updateCornerLabResult(analysis, manager) {
    const tipEl = this.el.querySelector('#cl-tip');
    if (tipEl && analysis) {
      tipEl.textContent = `Time ${analysis.time.toFixed(2)}s | Apex ${analysis.minSpeedKmh} km/h (${analysis.apexDeltaKmh >= 0 ? '+' : ''}${analysis.apexDeltaKmh}) | ${analysis.tip}`;
    }
    if (manager && this.cornerLabCanvas) {
      manager.renderTelemetryCanvas(this.cornerLabCanvas, this.controller.getPlayerCar(0));
    }
  }

  update(data) {
    if (!this.visible) return;
    const { appState, p1, p2, cars, spline, countdownTimer, simTime, ghostDelta, cornerLab, camName } = data;
    const cfg = this.controller.sessionConfig;

    // Countdown overlay
    const cdEl = this.el.querySelector('#hud-countdown');
    if (cdEl) {
      if (appState === 'countdown') {
        cdEl.classList.remove('hidden');
        cdEl.textContent = countdownTimer > 0.35 ? String(Math.ceil(countdownTimer)) : 'GO!';
      } else {
        cdEl.classList.add('hidden');
      }
    }

    if (this.lastRenderMode === 'split') {
      const div = this.el.querySelector('#hud-split-divider');
      const ori = this.storage.getSettings().splitOrientation;
      if (div) {
        div.className = ori === 'vertical' ? 'split-divider vertical' : 'split-divider horizontal';
      }
      const updateSide = (car, prefix, camTxt) => {
        if (!car) return;
        const setTxt = (id, v) => { const e = this.el.querySelector(`#${prefix}-${id}`); if (e) e.textContent = v; };
        setTxt('pos', `P${car.rank}`);
        setTxt('lap', `LAP ${Math.min(car.lap, cfg.laps || 3)}/${cfg.laps || 3}`);
        setTxt('gear', car.gear === 0 ? 'R' : `G${car.gear}`);
        setTxt('speed', `${Math.round(car.speedKmh)} km/h`);
        setTxt('fuel', `${Math.round((car.fuel / car.fuelCapacity) * 100)}%`);
        setTxt('map', car.engineMap === 1 ? 'ECO' : car.engineMap === 3 ? 'PWR' : 'BAL');
        setTxt('cam', camTxt);
      };
      updateSide(p1, 'p1', camName);
      updateSide(p2, 'p2', ['Chase', 'Close', 'Cockpit', 'Bonnet', 'Bumper'][this.controller.camModes[1]]);
      return;
    }

    if (!p1) return;
    const set = (id, v) => { const e = this.el.querySelector(`#${id}`); if (e) e.textContent = v; };

    set('hud-pos', `${p1.rank} / ${cars.length}`);
    const totalLaps = cfg?.laps || 3;
    set('hud-lap', cfg?.mode === 'time-trial' ? `LAP ${p1.lap}` : `${Math.min(p1.lap, totalLaps)} / ${totalLaps}`);
    set('hud-time', formatTime(cfg?.mode === 'time-trial' ? p1.currentLapTime : simTime));
    set('hud-cam-name', camName);
    set('hud-track-name', this.controller.circuit?.name || '');

    // Ghost Delta
    const deltaWrap = this.el.querySelector('#hud-delta-wrap');
    const deltaEl = this.el.querySelector('#hud-delta');
    if (deltaWrap && deltaEl) {
      if (ghostDelta !== null && ghostDelta !== undefined) {
        deltaWrap.classList.remove('hidden');
        const sign = ghostDelta >= 0 ? '+' : '';
        deltaEl.textContent = `${sign}${ghostDelta.toFixed(3)}s`;
        deltaEl.style.color = ghostDelta <= 0 ? '#22c55e' : '#ef4444';
      } else {
        deltaWrap.classList.add('hidden');
      }
    }

    // Drift Attack Score
    const driftWrap = this.el.querySelector('#hud-drift-wrap');
    if (driftWrap) {
      if (cfg?.mode === 'drift-attack') {
        driftWrap.classList.remove('hidden');
        const liveScore = p1.driftScore + Math.round(p1.driftCurrentPts * p1.driftCombo);
        set('hud-drift', `${liveScore.toLocaleString()} (${p1.driftCombo}x) | ${Math.max(0, Math.ceil(120 - simTime))}s`);
      } else {
        driftWrap.classList.add('hidden');
      }
    }

    // Pit Banner
    const pitBanner = this.el.querySelector('#hud-pit-banner');
    if (pitBanner) {
      if (p1.pitState === 'servicing') {
        pitBanner.classList.remove('hidden');
        pitBanner.textContent = `PIT SERVICE IN PROGRESS — ${p1.pitTimer.toFixed(1)}s`;
      } else if (p1.pitRequested) {
        pitBanner.classList.remove('hidden');
        pitBanner.textContent = p1.inPitLane
          ? 'PIT LANE LIMITER ACTIVE (80 KM/H) — STOP AT AMBER PIT BOX'
          : 'BOX BOX — PIT ENTRY HIGHLIGHTED ON APPROACH';
      } else {
        pitBanner.classList.add('hidden');
      }
    }

    // Corner Lab panel
    const clPanel = this.el.querySelector('#corner-lab-panel');
    if (clPanel) {
      if (cfg?.mode === 'corner-lab' && cornerLab) {
        clPanel.classList.remove('hidden');
        set('cl-corner-name', `CORNER LAB // ${cornerLab.corner.name}`);
        if (this.cornerLabCanvas) cornerLab.renderTelemetryCanvas(this.cornerLabCanvas, p1);
      } else {
        clPanel.classList.add('hidden');
      }
    }

    // Tires
    const comp = TIRE_COMPOUNDS[p1.compound] || TIRE_COMPOUNDS.medium;
    const compEl = this.el.querySelector('#hud-compound');
    if (compEl) {
      compEl.textContent = comp.short;
      compEl.style.background = comp.color;
      compEl.style.color = '#0d0f12';
    }
    ['fl', 'fr', 'rl', 'rr'].forEach((k, idx) => {
      const wear = Math.round(p1.tireWear[idx]);
      const temp = Math.round(p1.tireTemps[idx]);
      set(`tw-${k}`, `${wear}%`);
      set(`tt-${k}`, `${temp}°`);
      const box = this.el.querySelector(`#tire-${k}`);
      if (box) {
        box.style.borderColor = wear < 28 ? '#ef4444' : wear < 55 ? '#f59e0b' : 'rgba(255,255,255,0.14)';
      }
    });

    // Fuel & Engine Map
    const fuelPct = Math.max(0, Math.min(100, (p1.fuel / Math.max(1, p1.fuelCapacity)) * 100));
    const fuelBar = this.el.querySelector('#hud-fuel-bar');
    if (fuelBar) {
      fuelBar.style.width = `${fuelPct}%`;
      fuelBar.style.background = fuelPct < 18 ? '#ef4444' : '#22c55e';
    }
    set('hud-fuel-l', `${p1.fuel.toFixed(1)} L`);
    const estLapSec = 60;
    const lapsLeft = p1.fuelBurnPerSec > 0.001 ? (p1.fuel / (p1.fuelBurnPerSec * estLapSec)) : 99;
    set('hud-fuel-laps', lapsLeft > 40 ? '40+ laps' : `~${lapsLeft.toFixed(1)} laps`);

    this.el.querySelectorAll('.map-btn').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.map) === p1.engineMap);
    });

    // Damage bars
    const setDmgBar = (id, pctHealth) => {
      const bar = this.el.querySelector(`#${id}`);
      if (!bar) return;
      bar.style.width = `${Math.max(0, Math.min(100, pctHealth))}%`;
      bar.style.background = pctHealth < 55 ? '#ef4444' : pctHealth < 82 ? '#f59e0b' : '#22c55e';
    };
    setDmgBar('dmg-f', 100 - (p1.damage?.front || 0));
    setDmgBar('dmg-lr', 100 - (p1.damage?.left || 0));
    setDmgBar('dmg-r', 100 - (p1.damage?.right || 0));
    setDmgBar('dmg-eng', p1.damage?.engineHealth ?? 100);

    // Tachometer & Pedals
    set('hud-gear', p1.gear === 0 ? 'R' : String(p1.gear));
    set('hud-speed', String(Math.round(p1.speedKmh)));
    const arc = this.el.querySelector('#tacho-arc');
    if (arc) {
      const rpmRatio = Math.max(0, Math.min(1, p1.rpm / Math.max(4000, p1.spec.maxRpm)));
      arc.setAttribute('stroke-dashoffset', String(326 - rpmRatio * 326));
      arc.setAttribute('stroke', p1.rpm > p1.spec.redlineRpm ? '#ff2a38' : '#e11d2a');
    }
    const thrBar = this.el.querySelector('#hud-thr-bar');
    const brkBar = this.el.querySelector('#hud-brk-bar');
    if (thrBar) thrBar.style.height = `${Math.round(p1.throttle * 100)}%`;
    if (brkBar) brkBar.style.height = `${Math.round(p1.brake * 100)}%`;

    // Minimap
    this._drawMinimap(spline, cars, p1);
  }

  _drawMinimap(spline, cars, p1) {
    const c = this.minimapCanvas;
    if (!c || !spline) return;
    const ctx = c.getContext('2d');
    const W = c.width;
    const H = c.height;
    ctx.clearRect(0, 0, W, H);

    // Compute bounds
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < spline.sampleCount; i += 4) {
      const p = spline.frames[i].pos;
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }
    const pad = 16;
    const spanX = Math.max(10, maxX - minX);
    const spanZ = Math.max(10, maxZ - minZ);
    const scale = Math.min((W - pad * 2) / spanX, (H - pad * 2) / spanZ);
    const ox = (W - spanX * scale) * 0.5;
    const oz = (H - spanZ * scale) * 0.5;
    const toPt = (p) => [ox + (p.x - minX) * scale, oz + (p.z - minZ) * scale];

    // Track outline
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (let i = 0; i < spline.sampleCount; i += 4) {
      const [px, py] = toPt(spline.frames[i].pos);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();

    // Start line marker
    const [sx, sy] = toPt(spline.frames[0].pos);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(sx - 3, sy - 3, 6, 6);

    // Cars
    for (const car of cars) {
      const [cx, cy] = toPt(car.pos);
      ctx.fillStyle = car.id === p1.id ? '#e11d2a' : car.isPlayer ? '#38bdf8' : '#d4a64a';
      ctx.beginPath();
      ctx.arc(cx, cy, car.id === p1.id ? 4.5 : 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

export class OverlayModalManager {
  constructor(container, controller, storage, callbacks = {}) {
    this.container = container;
    this.controller = controller;
    this.storage = storage;
    this.callbacks = callbacks;

    this.el = document.createElement('div');
    this.el.className = 'modal-backdrop hidden';
    this.container.appendChild(this.el);
  }

  hide() {
    this.el.classList.add('hidden');
    this.el.innerHTML = '';
  }

  showPause() {
    this.el.classList.remove('hidden');
    this.el.innerHTML = `
      <div class="modal-card">
        <div class="modal-eyebrow">RACE CONTROL</div>
        <h2>Session Paused</h2>
        <div class="modal-actions-col">
          <button class="btn-primary" id="pm-resume">Resume Driving</button>
          <button class="btn-secondary" id="pm-photo">Enter Photo Mode [F]</button>
          <button class="btn-secondary" id="pm-replay">Watch Instant Replay</button>
          <button class="btn-secondary" id="pm-restart">Restart Session</button>
          <button class="btn-ghost" id="pm-exit">Return to Hub</button>
        </div>
      </div>
    `;
    this.el.querySelector('#pm-resume').onclick = () => { this.hide(); this.controller.resumeRace(); };
    this.el.querySelector('#pm-photo').onclick = () => { this.hide(); this.controller.enterPhotoMode(); };
    this.el.querySelector('#pm-replay').onclick = () => { this.hide(); this.controller.enterReplay(); };
    this.el.querySelector('#pm-restart').onclick = () => {
      this.hide();
      this.controller.startSession(this.controller.sessionConfig);
    };
    this.el.querySelector('#pm-exit').onclick = () => {
      this.hide();
      if (this.callbacks.onExitToMenu) this.callbacks.onExitToMenu();
    };
  }

  showPitStop(carState) {
    this.el.classList.remove('hidden');
    const curComp = carState.compound || 'medium';
    const curFuelPct = Math.round((carState.fuel / carState.fuelCapacity) * 100);
    const compounds = Object.values(TIRE_COMPOUNDS);

    this.el.innerHTML = `
      <div class="modal-card modal-wide">
        <div class="modal-eyebrow">PIT BOX STRATEGY</div>
        <h2>Pit Crew Ready — Select Service</h2>
        <div class="pit-form">
          <div class="field-group">
            <label>Tire Compound</label>
            <div class="compound-row">
              ${compounds.map((c) => `
                <button class="comp-choice ${c.id === curComp ? 'active' : ''}" data-comp="${c.id}">
                  <span class="dot" style="background:${c.color}"></span>${c.name}
                </button>
              `).join('')}
            </div>
          </div>
          <div class="field-group">
            <label>Target Fuel Load: <b id="pit-fuel-val">100%</b> (${carState.fuelCapacity}L max, current ${curFuelPct}%)</label>
            <input type="range" id="pit-fuel-slider" min="${Math.max(curFuelPct, 10)}" max="100" value="100" />
          </div>
          <label class="check-row">
            <input type="checkbox" id="pit-repair-chk" checked />
            Repair bodywork, suspension & aero damage
          </label>
        </div>
        <div class="modal-actions-row">
          <button class="btn-primary" id="pit-confirm">Execute Pit Stop (3.0s)</button>
        </div>
      </div>
    `;

    let chosenCompound = curComp;
    this.el.querySelectorAll('.comp-choice').forEach((b) => {
      b.onclick = () => {
        chosenCompound = b.dataset.comp;
        this.el.querySelectorAll('.comp-choice').forEach((x) => x.classList.toggle('active', x === b));
      };
    });
    const slider = this.el.querySelector('#pit-fuel-slider');
    const fuelVal = this.el.querySelector('#pit-fuel-val');
    slider.oninput = () => { fuelVal.textContent = `${slider.value}%`; };

    this.el.querySelector('#pit-confirm').onclick = () => {
      const targetLiters = (Number(slider.value) / 100) * carState.fuelCapacity;
      const repair = this.el.querySelector('#pit-repair-chk').checked;
      this.hide();
      this.controller.confirmPitStop(chosenCompound, targetLiters, repair);
    };
  }

  showFinish(result) {
    this.el.classList.remove('hidden');
    let title = 'Session Complete';
    let subtitle = '';
    let rowsHtml = '';

    if (result.mode === 'license') {
      const lr = result.licenseResult;
      const t = result.config.licenseTest;
      title = lr.medal === 'fail' ? 'License Test Failed' : `${t.code} — ${lr.medal.toUpperCase()} MEDAL`;
      subtitle = `${t.title} | Time: ${result.elapsed.toFixed(3)}s ${result.clean ? '' : '(Penalty: Off-track/Contact)'}`;
      rowsHtml = `
        <div class="result-grid">
          <div><span>Gold Target</span><b>${t.goldTime.toFixed(2)}s</b></div>
          <div><span>Silver Target</span><b>${t.silverTime.toFixed(2)}s</b></div>
          <div><span>Bronze Target</span><b>${t.bronzeTime.toFixed(2)}s</b></div>
          <div><span>Credits Awarded</span><b class="accent-gold">+${lr.creditsEarned.toLocaleString()} Cr.</b></div>
        </div>
      `;
    } else if (result.mode === 'drift-attack') {
      title = 'Drift Attack Complete';
      subtitle = `Total Style Score: ${result.driftScore.toLocaleString()} pts`;
      rowsHtml = `<div class="reward-banner">Earned <b class="accent-gold">+${(result.creditsEarned || 0).toLocaleString()} Cr.</b></div>`;
    } else {
      const pos = result.position || 1;
      title = pos === 1 ? 'P1 — Race Victory!' : `Finished P${pos}`;
      subtitle = `Total Time: ${formatTime(result.raceTime)}`;
      const earned = result.careerOutcome?.creditsEarned ?? result.creditsEarned ?? 0;
      const unlocked = result.careerOutcome?.unlockedCar ? getCarById(result.careerOutcome.unlockedCar) : null;
      const sorted = [...result.carStates].sort((a, b) => a.rank - b.rank);
      rowsHtml = `
        <div class="standings-list">
          ${sorted.map((c) => `
            <div class="standing-row ${c.isPlayer ? 'is-player' : ''}">
              <span>P${c.rank}</span>
              <b>${c.name}</b>
              <span>${c.spec.name}</span>
              <span>Pit: ${c.pitStopsCompleted}</span>
            </div>
          `).join('')}
        </div>
        <div class="reward-banner">
          Prize Money: <b class="accent-gold">+${earned.toLocaleString()} Cr.</b>
          ${unlocked ? `<div class="unlock-callout">COLLECTIBLE CAR UNLOCKED: <b>${unlocked.name}</b></div>` : ''}
        </div>
      `;
    }

    this.el.innerHTML = `
      <div class="modal-card modal-wide">
        <div class="modal-eyebrow">${result.mode.toUpperCase()} RESULTS</div>
        <h2>${title}</h2>
        <p class="modal-sub">${subtitle}</p>
        ${rowsHtml}
        <div class="modal-actions-row">
          <button class="btn-primary" id="fin-replay">Watch Cinematic Replay</button>
          <button class="btn-secondary" id="fin-retry">Race Again</button>
          <button class="btn-ghost" id="fin-exit">Return to Hub</button>
        </div>
      </div>
    `;

    this.el.querySelector('#fin-replay').onclick = () => { this.hide(); this.controller.enterReplay(); };
    this.el.querySelector('#fin-retry').onclick = () => { this.hide(); this.controller.startSession(result.config); };
    this.el.querySelector('#fin-exit').onclick = () => {
      this.hide();
      if (this.callbacks.onExitToMenu) this.callbacks.onExitToMenu();
    };
  }
}
