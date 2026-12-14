import { CARS, getCarById } from '../data/cars.js';
import { CIRCUITS, WEATHER_PRESETS, getCircuitById } from '../data/circuits.js';
import { CAREER_SERIES } from '../data/career.js';
import { LICENSE_TIERS } from '../data/licenses.js';

export const GAME_MODES = [
  { id: 'career', name: 'Career Championship', desc: '32 events across 8 series, prize money & collectible cars' },
  { id: 'quick-race', name: 'Quick Race', desc: 'Custom grid across all 8 circuits & weather conditions' },
  { id: 'endurance', name: 'Endurance Series', desc: 'Tire wear, fuel burn, engine maps & strategic pit stops' },
  { id: 'license', name: 'License Center', desc: '32 driving tests from National B to Super License' },
  { id: 'time-trial', name: 'Time Trial & Ghosts', desc: 'Chase personal best & benchmark holographic ghosts' },
  { id: 'corner-lab', name: 'Corner Lab', desc: 'Live telemetry traces, G-G friction circle & coaching' },
  { id: 'split-screen', name: 'Local Split-Screen 2P', desc: '2-player head-to-head on one screen (WASD vs Arrows)' },
  { id: 'drift-attack', name: 'Drift Attack', desc: 'Chain high-speed slip-angle combos for style medals' }
];

export class MenuUI {
  constructor(container, controller, storage, callbacks = {}) {
    this.container = container;
    this.controller = controller;
    this.storage = storage;
    this.callbacks = callbacks;

    this.screen = 'hub'; // 'hub' | 'career' | 'licenses' | 'configure' | 'gallery' | 'settings'
    this.activeSeriesId = CAREER_SERIES[0].id;
    this.activeLicenseTier = 'B';
    this.configMode = 'quick-race';
    this.draftConfig = {
      circuitId: 'ardennes',
      weather: 'rain',
      carId: storage.getSelectedCarId(),
      car2Id: 'kurokaze-rs4',
      laps: 3,
      aiCount: 5,
      aiDifficulty: 0.85,
      cornerId: 'ardennes-t1'
    };

    this.el = document.createElement('div');
    this.el.className = 'menu-overlay';
    this.container.appendChild(this.el);
    this.render();
  }

  show(screen = 'hub') {
    this.screen = screen;
    this.draftConfig.carId = this.storage.getSelectedCarId();
    this.el.classList.remove('hidden');
    this.render();
  }

  hide() {
    this.el.classList.add('hidden');
  }

  render() {
    const activeCar = getCarById(this.storage.getSelectedCarId());
    const licSum = this.storage.getLicenseSummary();

    if (this.screen === 'hub') {
      this.el.innerHTML = `
        <header class="top-nav">
          <div class="brand">
            <div class="brand-mark"></div>
            <div>
              <h1>LINEA GT</h1>
              <span>MOTORSPORT SIMULATOR</span>
            </div>
          </div>
          <nav class="nav-links">
            <button class="nav-btn" id="nav-garage">Garage & Tuning</button>
            <button class="nav-btn" id="nav-gallery">Photo Gallery (${this.storage.getPhotos().length})</button>
            <button class="nav-btn" id="nav-settings">Settings</button>
          </nav>
          <div class="nav-status">
            <div class="status-item"><span>ACTIVE CAR</span><b>${activeCar.name}</b></div>
            <div class="status-item"><span>LICENSES</span><b>${licSum.passed}/32</b></div>
            <div class="credits-pill">CR. ${this.storage.getCredits().toLocaleString()}</div>
          </div>
        </header>

        <main class="hub-layout">
          <section class="hub-modes-panel">
            <div class="section-hdr">
              <span>SELECT DISCIPLINE</span>
              <small>8 GAME MODES</small>
            </div>
            <div class="modes-grid">
              ${GAME_MODES.map((m, idx) => `
                <button class="mode-card" data-mode="${m.id}" id="mode-btn-${m.id}">
                  <div class="mc-idx">0${idx + 1}</div>
                  <div class="mc-body">
                    <h3>${m.name}</h3>
                    <p>${m.desc}</p>
                  </div>
                </button>
              `).join('')}
            </div>
          </section>

          <aside class="hub-quick-bar">
            <div class="qb-info">
              <span>QUICK LAUNCH</span>
              <b>${activeCar.name} • Ardennes Rain GP</b>
            </div>
            <button class="btn-primary" id="hub-quick-drive">Start Wet GT Race</button>
          </aside>
        </main>
      `;

      this.el.querySelector('#nav-garage').onclick = () => {
        this.hide();
        if (this.callbacks.onOpenGarage) this.callbacks.onOpenGarage();
      };
      this.el.querySelector('#nav-gallery').onclick = () => { this.screen = 'gallery'; this.render(); };
      this.el.querySelector('#nav-settings').onclick = () => { this.screen = 'settings'; this.render(); };
      this.el.querySelector('#hub-quick-drive').onclick = () => {
        this._launch({
          mode: 'quick-race',
          circuitId: 'ardennes',
          weather: 'rain',
          carId: this.storage.getSelectedCarId(),
          laps: 3,
          aiCount: 5,
          aiDifficulty: 0.84
        });
      };

      this.el.querySelectorAll('.mode-card').forEach((btn) => {
        btn.onclick = () => {
          const mode = btn.dataset.mode;
          if (mode === 'career') {
            this.screen = 'career';
            this.render();
          } else if (mode === 'license') {
            this.screen = 'licenses';
            this.render();
          } else {
            this.configMode = mode;
            if (mode === 'endurance') {
              this.draftConfig.laps = 6;
              this.draftConfig.weather = 'overcast';
            } else if (mode === 'drift-attack') {
              this.draftConfig.circuitId = 'stelvio';
              this.draftConfig.weather = 'sunset';
            }
            const c = getCircuitById(this.draftConfig.circuitId);
            this.draftConfig.cornerId = c.corners[0].id;
            this.screen = 'configure';
            this.render();
          }
        };
      });
    } else if (this.screen === 'career') {
      this._renderCareer();
    } else if (this.screen === 'licenses') {
      this._renderLicenses();
    } else if (this.screen === 'configure') {
      this._renderConfigure();
    } else if (this.screen === 'gallery') {
      this._renderGallery();
    } else if (this.screen === 'settings') {
      this._renderSettings();
    }
  }

  _renderSubHeader(title, eyebrow) {
    return `
      <header class="top-nav">
        <div class="gh-left">
          <button class="btn-ghost" id="sub-back">Back to Hub</button>
          <div>
            <div class="eyebrow">${eyebrow}</div>
            <h2>${title}</h2>
          </div>
        </div>
        <div class="nav-status">
          <div class="credits-pill">CR. ${this.storage.getCredits().toLocaleString()}</div>
        </div>
      </header>
    `;
  }

  _renderCareer() {
    const series = CAREER_SERIES.find((s) => s.id === this.activeSeriesId) || CAREER_SERIES[0];
    const progress = this.storage.getSeriesProgress(series.id);
    const rewardCar = series.collectibleCarId ? getCarById(series.collectibleCarId) : null;
    const totalEventsDone = Object.keys(this.storage.state.careerResults).length;

    this.el.innerHTML = `
      ${this._renderSubHeader(`Career Mode (${totalEventsDone}/32 Events)`, 'CHAMPIONSHIP PROGRESSION')}
      <div class="sub-panel">
        <div class="series-tabs">
          ${CAREER_SERIES.map((s) => {
            const prog = this.storage.getSeriesProgress(s.id);
            return `
              <button class="series-tab ${s.id === series.id ? 'active' : ''}" data-series="${s.id}">
                <span>SERIES ${s.number}</span>
                <b>${s.name}</b>
                <small>${prog.points}/${prog.maxPoints} pts</small>
              </button>
            `;
          }).join('')}
        </div>

        <div class="series-detail">
          <div class="sd-banner">
            <div>
              <h3>Series ${series.number}: ${series.name}</h3>
              <p>${series.description}</p>
            </div>
            <div class="sd-stats">
              <div><span>CLASS CAP</span><b>${series.maxClass}</b></div>
              <div><span>PTS</span><b class="accent-gold">${progress.points}/${progress.maxPoints}</b></div>
              <div><span>TITLE BONUS</span><b>+${series.championshipBonusCr.toLocaleString()} Cr.</b></div>
              ${rewardCar ? `<div><span>COLLECTIBLE</span><b class="accent-gold">${rewardCar.name}</b></div>` : ''}
            </div>
          </div>

          <div class="events-grid">
            ${series.events.map((ev) => {
              const cir = getCircuitById(ev.circuitId);
              const res = this.storage.state.careerResults[ev.id];
              return `
                <div class="event-card">
                  <div class="ec-top">
                    <span class="ec-num">EVENT ${ev.index}</span>
                    ${res ? `<span class="medal-tag medal-${res.medal}">P${res.bestPos} ${res.medal.toUpperCase()}</span>` : '<span class="medal-tag">UNPLAYED</span>'}
                  </div>
                  <h4>${ev.name}</h4>
                  <div class="ec-meta">${cir.name} • ${ev.laps} Laps • ${WEATHER_PRESETS[ev.weather]?.name || ev.weather}</div>
                  <div class="ec-prize">1st: <b>${ev.prizeMoney[0].toLocaleString()} Cr.</b> • 2nd: ${ev.prizeMoney[1].toLocaleString()}</div>
                  <button class="btn-primary btn-sm launch-career-ev" data-ev="${ev.id}">Enter Event</button>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      </div>
    `;

    this.el.querySelector('#sub-back').onclick = () => { this.screen = 'hub'; this.render(); };
    this.el.querySelectorAll('.series-tab').forEach((b) => {
      b.onclick = () => { this.activeSeriesId = b.dataset.series; this.render(); };
    });
    this.el.querySelectorAll('.launch-career-ev').forEach((b) => {
      b.onclick = () => {
        const ev = series.events.find((x) => x.id === b.dataset.ev);
        if (!ev) return;
        this._launch({
          mode: 'career',
          eventId: ev.id,
          circuitId: ev.circuitId,
          weather: ev.weather,
          carId: this.storage.getSelectedCarId(),
          laps: ev.laps,
          maxClass: ev.maxClass,
          aiCount: ev.aiCount,
          aiDifficulty: ev.aiDifficulty,
          enduranceRules: ev.enduranceRules
        });
      };
    });
  }

  _renderLicenses() {
    const tier = LICENSE_TIERS.find((t) => t.id === this.activeLicenseTier) || LICENSE_TIERS[0];
    const sum = this.storage.getLicenseSummary();

    this.el.innerHTML = `
      ${this._renderSubHeader(`License Center (${sum.passed}/32 Passed)`, 'DRIVER CERTIFICATION')}
      <div class="sub-panel">
        <div class="tier-tabs">
          ${LICENSE_TIERS.map((t) => `
            <button class="tier-tab ${t.id === tier.id ? 'active' : ''}" data-tier="${t.id}">
              <span>${t.id} LICENSE</span>
              <b>${t.name}</b>
            </button>
          `).join('')}
        </div>

        <div class="tests-grid">
          ${tier.tests.map((test) => {
            const cir = getCircuitById(test.circuitId);
            const car = getCarById(test.carId);
            const res = this.storage.state.licenseResults[test.id];
            return `
              <div class="event-card">
                <div class="ec-top">
                  <span class="ec-num">${test.code} • ${test.type.toUpperCase()}</span>
                  ${res ? `<span class="medal-tag medal-${res.medal}">${res.medal.toUpperCase()} (${res.bestTime.toFixed(2)}s)</span>` : '<span class="medal-tag">NOT ATTEMPTED</span>'}
                </div>
                <h4>${test.title}</h4>
                <p class="ec-desc">${test.description}</p>
                <div class="ec-meta">${cir.name} • ${car.name} • Gold ${test.goldTime.toFixed(1)}s</div>
                <button class="btn-primary btn-sm launch-lic-test" data-test="${test.id}">Start Test</button>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;

    this.el.querySelector('#sub-back').onclick = () => { this.screen = 'hub'; this.render(); };
    this.el.querySelectorAll('.tier-tab').forEach((b) => {
      b.onclick = () => { this.activeLicenseTier = b.dataset.tier; this.render(); };
    });
    this.el.querySelectorAll('.launch-lic-test').forEach((b) => {
      b.onclick = () => {
        const test = tier.tests.find((t) => t.id === b.dataset.test);
        if (!test) return;
        this._launch({
          mode: 'license',
          circuitId: test.circuitId,
          weather: test.weather,
          carId: test.carId,
          licenseTest: test
        });
      };
    });
  }

  _renderConfigure() {
    const modeObj = GAME_MODES.find((m) => m.id === this.configMode) || GAME_MODES[1];
    const circuit = getCircuitById(this.draftConfig.circuitId);
    const ownedCars = CARS.filter((c) => this.storage.ownsCar(c.id));

    this.el.innerHTML = `
      ${this._renderSubHeader(modeObj.name, 'SESSION SETUP')}
      <div class="sub-panel config-grid">
        <div class="config-col">
          <div class="field-group">
            <label>Circuit (8 Environments)</label>
            <div class="circuit-list">
              ${CIRCUITS.map((c) => `
                <button class="circuit-card ${c.id === this.draftConfig.circuitId ? 'active' : ''}" data-cir="${c.id}">
                  <b>${c.name}</b>
                  <span>${c.category} • ${c.region}</span>
                </button>
              `).join('')}
            </div>
          </div>
        </div>

        <div class="config-col">
          <div class="field-group">
            <label>Weather & Time of Day</label>
            <div class="pill-grid">
              ${Object.values(WEATHER_PRESETS).map((w) => `
                <button class="pill-choice ${w.id === this.draftConfig.weather ? 'active' : ''}" data-weather="${w.id}">${w.name}</button>
              `).join('')}
            </div>
          </div>

          <div class="field-group">
            <label>Player 1 Car</label>
            <select id="cfg-car1">
              ${ownedCars.map((c) => `<option value="${c.id}" ${c.id === this.draftConfig.carId ? 'selected' : ''}>${c.name} (${c.classTier} • ${c.peakPowerHp} HP)</option>`).join('')}
            </select>
          </div>

          ${this.configMode === 'split-screen' ? `
            <div class="field-group">
              <label>Player 2 Car (Arrows + R-Shift)</label>
              <select id="cfg-car2">
                ${CARS.map((c) => `<option value="${c.id}" ${c.id === this.draftConfig.car2Id ? 'selected' : ''}>${c.name} (${c.classTier})</option>`).join('')}
              </select>
            </div>
            <div class="field-group">
              <label>Split Orientation</label>
              <div class="pill-grid">
                <button class="pill-choice ${this.storage.getSettings().splitOrientation !== 'vertical' ? 'active' : ''}" data-split="horizontal">Horizontal (Top/Bottom)</button>
                <button class="pill-choice ${this.storage.getSettings().splitOrientation === 'vertical' ? 'active' : ''}" data-split="vertical">Vertical (Left/Right)</button>
              </div>
            </div>
          ` : ''}

          ${this.configMode === 'corner-lab' ? `
            <div class="field-group">
              <label>Target Corner (${circuit.name})</label>
              <select id="cfg-corner">
                ${circuit.corners.map((cn) => `<option value="${cn.id}" ${cn.id === this.draftConfig.cornerId ? 'selected' : ''}>${cn.name} (${cn.difficulty} • Apex ${cn.targetApexKmh} km/h)</option>`).join('')}
              </select>
            </div>
          ` : ''}

          ${['quick-race', 'endurance', 'split-screen'].includes(this.configMode) ? `
            <div class="inline-sliders">
              <div class="field-group">
                <label>Laps: <b id="cfg-laps-val">${this.draftConfig.laps}</b></label>
                <input type="range" id="cfg-laps" min="1" max="15" value="${this.draftConfig.laps}" />
              </div>
              <div class="field-group">
                <label>AI Rivals: <b id="cfg-ai-val">${this.draftConfig.aiCount}</b></label>
                <input type="range" id="cfg-ai" min="0" max="5" value="${this.draftConfig.aiCount}" />
              </div>
            </div>
          ` : ''}

          <div class="config-launch">
            <button class="btn-primary" id="cfg-start">Start Session</button>
          </div>
        </div>
      </div>
    `;

    this.el.querySelector('#sub-back').onclick = () => { this.screen = 'hub'; this.render(); };
    this.el.querySelectorAll('[data-cir]').forEach((b) => {
      b.onclick = () => {
        this.draftConfig.circuitId = b.dataset.cir;
        const c = getCircuitById(this.draftConfig.circuitId);
        this.draftConfig.weather = c.defaultWeather;
        this.draftConfig.cornerId = c.corners[0].id;
        this.render();
      };
    });
    this.el.querySelectorAll('[data-weather]').forEach((b) => {
      b.onclick = () => { this.draftConfig.weather = b.dataset.weather; this.render(); };
    });
    this.el.querySelectorAll('[data-split]').forEach((b) => {
      b.onclick = () => { this.storage.updateSettings({ splitOrientation: b.dataset.split }); this.render(); };
    });

    const c1 = this.el.querySelector('#cfg-car1');
    if (c1) c1.onchange = () => { this.draftConfig.carId = c1.value; this.storage.selectCar(c1.value); };
    const c2 = this.el.querySelector('#cfg-car2');
    if (c2) c2.onchange = () => { this.draftConfig.car2Id = c2.value; };
    const cn = this.el.querySelector('#cfg-corner');
    if (cn) cn.onchange = () => { this.draftConfig.cornerId = cn.value; };
    const lInp = this.el.querySelector('#cfg-laps');
    if (lInp) lInp.oninput = () => { this.draftConfig.laps = Number(lInp.value); this.el.querySelector('#cfg-laps-val').textContent = lInp.value; };
    const aiInp = this.el.querySelector('#cfg-ai');
    if (aiInp) aiInp.oninput = () => { this.draftConfig.aiCount = Number(aiInp.value); this.el.querySelector('#cfg-ai-val').textContent = aiInp.value; };

    this.el.querySelector('#cfg-start').onclick = () => {
      this._launch({
        mode: this.configMode,
        ...this.draftConfig
      });
    };
  }

  _renderGallery() {
    const photos = this.storage.getPhotos();
    this.el.innerHTML = `
      ${this._renderSubHeader('Photo Gallery', 'CAPTURED 4K & HD MOMENTS')}
      <div class="sub-panel">
        ${photos.length === 0
          ? '<div class="empty-state">No photos saved yet. Press <b>F</b> during any race or replay to open Photo Mode and export up to 4K!</div>'
          : `<div class="gallery-grid">
              ${photos.map((p) => `
                <div class="photo-card">
                  <img src="${p.thumbUrl}" alt="${p.title}" />
                  <div class="pc-meta">
                    <b>${p.title}</b>
                    <span>${p.resolution} • ${p.specs}</span>
                  </div>
                </div>
              `).join('')}
            </div>`
        }
      </div>
    `;
    this.el.querySelector('#sub-back').onclick = () => { this.screen = 'hub'; this.render(); };
  }

  _renderSettings() {
    const s = this.storage.getSettings();
    this.el.innerHTML = `
      ${this._renderSubHeader('Simulator Settings', 'GRAPHICS, ASSISTS & AUDIO')}
      <div class="sub-panel settings-list">
        <div class="setting-row">
          <div><b>Graphics & Adaptive Shadows</b><small>Controls shadow resolution and reflections detail</small></div>
          <select id="set-gfx">
            <option value="medium" ${s.graphicsQuality === 'medium' ? 'selected' : ''}>Medium (1024px Shadows)</option>
            <option value="high" ${s.graphicsQuality === 'high' ? 'selected' : ''}>High (1536px Adaptive)</option>
            <option value="ultra" ${s.graphicsQuality === 'ultra' ? 'selected' : ''}>Ultra (2048px Adaptive)</option>
          </select>
        </div>
        <label class="setting-row"><span>Working Rearview Mirrors [V]</span><input type="checkbox" id="set-mirror" ${s.mirrorEnabled ? 'checked' : ''} /></label>
        <label class="setting-row"><span>3D Optimal Racing Line</span><input type="checkbox" id="set-line" ${s.racingLine ? 'checked' : ''} /></label>
        <label class="setting-row"><span>Automatic Shifting (Disable for Q/Z Manual)</span><input type="checkbox" id="set-shift" ${s.autoShift ? 'checked' : ''} /></label>
        <label class="setting-row"><span>ABS Braking Assist</span><input type="checkbox" id="set-abs" ${s.abs ? 'checked' : ''} /></label>
        <label class="setting-row"><span>Traction Control (TC)</span><input type="checkbox" id="set-tc" ${s.tc ? 'checked' : ''} /></label>
        <div class="setting-row">
          <span>Engine & Track SFX Volume</span>
          <input type="range" id="set-eng-vol" min="0" max="1" step="0.05" value="${s.volumeEngine}" />
        </div>
        <div class="setting-row">
          <span>Replay Soundtrack Volume</span>
          <input type="range" id="set-mus-vol" min="0" max="1" step="0.05" value="${s.volumeMusic}" />
        </div>
        <div class="setting-row">
          <span>Career & Garage Save Data</span>
          <button class="btn-ghost btn-sm" id="set-reset">Reset Progress</button>
        </div>
      </div>
    `;
    this.el.querySelector('#sub-back').onclick = () => { this.screen = 'hub'; this.render(); };
    const bindChk = (id, key) => {
      this.el.querySelector(id).onchange = (e) => this.storage.updateSettings({ [key]: e.target.checked });
    };
    this.el.querySelector('#set-gfx').onchange = (e) => this.storage.updateSettings({ graphicsQuality: e.target.value });
    bindChk('#set-mirror', 'mirrorEnabled');
    bindChk('#set-line', 'racingLine');
    bindChk('#set-shift', 'autoShift');
    bindChk('#set-abs', 'abs');
    bindChk('#set-tc', 'tc');
    this.el.querySelector('#set-eng-vol').oninput = (e) => {
      const v = Number(e.target.value);
      this.storage.updateSettings({ volumeEngine: v });
      this.controller.audio.setVolumes(v, this.storage.getSettings().volumeMusic);
    };
    this.el.querySelector('#set-mus-vol').oninput = (e) => {
      const v = Number(e.target.value);
      this.storage.updateSettings({ volumeMusic: v });
      this.controller.audio.setVolumes(this.storage.getSettings().volumeEngine, v);
    };
    this.el.querySelector('#set-reset').onclick = () => {
      this.storage.resetAll();
      this.render();
    };
  }

  _launch(cfg) {
    this.hide();
    if (this.callbacks.onStartSession) this.callbacks.onStartSession(cfg);
  }
}
