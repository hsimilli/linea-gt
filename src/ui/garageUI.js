import {
  CARS,
  UPGRADE_CATALOG,
  PAINT_FINISHES,
  LIVERY_PRESETS,
  WHEEL_STYLES,
  PAINT_SWATCHES,
  computeEffectiveCarSpec,
  getCarById
} from '../data/cars.js';

export class GarageUI {
  constructor(container, controller, storage, onBack) {
    this.container = container;
    this.controller = controller;
    this.storage = storage;
    this.onBack = onBack;

    this.activeTab = 'cars'; // 'cars' | 'upgrades' | 'tuning' | 'visuals'
    this.inspectedCarId = storage.getSelectedCarId();

    this.el = document.createElement('div');
    this.el.className = 'garage-overlay hidden';
    this.container.appendChild(this.el);
  }

  show() {
    this.inspectedCarId = this.storage.getSelectedCarId();
    this.controller.enterShowroom(this.inspectedCarId, 'garage');
    this.el.classList.remove('hidden');
    this.render();
  }

  hide() {
    this.el.classList.add('hidden');
  }

  render() {
    const car = getCarById(this.inspectedCarId);
    const owned = this.storage.ownsCar(car.id);
    const selected = this.storage.getSelectedCarId() === car.id;
    const custom = this.storage.getCustomization(car.id);
    const spec = computeEffectiveCarSpec(car, custom);

    this.el.innerHTML = `
      <div class="garage-header">
        <div class="gh-left">
          <button class="btn-ghost" id="gar-back">Back to Hub</button>
          <div>
            <div class="eyebrow">LINEA MOTORSPORT STUDIO</div>
            <h2>${car.name} <span class="class-badge">${car.classTier}</span> ${car.collectible ? '<span class="collectible-tag">COLLECTIBLE</span>' : ''}</h2>
          </div>
        </div>
        <div class="gh-right">
          <div class="credits-pill">CR. ${this.storage.getCredits().toLocaleString()}</div>
        </div>
      </div>

      <div class="garage-sidebar">
        <div class="gar-tabs">
          <button class="tab-btn ${this.activeTab === 'cars' ? 'active' : ''}" data-tab="cars">Dealership</button>
          <button class="tab-btn ${this.activeTab === 'upgrades' ? 'active' : ''}" data-tab="upgrades">Upgrades</button>
          <button class="tab-btn ${this.activeTab === 'tuning' ? 'active' : ''}" data-tab="tuning">Tuning</button>
          <button class="tab-btn ${this.activeTab === 'visuals' ? 'active' : ''}" data-tab="visuals">Paint & Livery</button>
        </div>

        <div class="gar-specs-bar">
          <div><span>POWER</span><b>${spec.peakPowerHp} HP</b></div>
          <div><span>MASS</span><b>${spec.mass} kg</b></div>
          <div><span>TOP SPD</span><b>${spec.estTopSpeedKmh} km/h</b></div>
          <div><span>0-100</span><b>${spec.estZeroToHundred}s</b></div>
          <div><span>PP</span><b class="accent-gold">${spec.pp}</b></div>
        </div>

        <div class="gar-body" id="gar-tab-content"></div>

        <div class="gar-footer">
          ${owned
            ? `<button class="btn-primary" id="gar-select-btn">${selected ? 'Selected Active Car' : 'Set as Active Car'}</button>`
            : `<button class="btn-primary" id="gar-buy-btn" ${this.storage.getCredits() < car.price ? 'disabled' : ''}>Purchase — ${car.price.toLocaleString()} Cr.</button>`
          }
        </div>
      </div>
    `;

    this.el.querySelector('#gar-back').onclick = () => {
      this.hide();
      this.controller.enterShowroom(this.storage.getSelectedCarId(), 'hub');
      if (this.onBack) this.onBack();
    };

    this.el.querySelectorAll('.tab-btn').forEach((b) => {
      b.onclick = () => {
        this.activeTab = b.dataset.tab;
        this.render();
      };
    });

    const selBtn = this.el.querySelector('#gar-select-btn');
    if (selBtn) {
      selBtn.onclick = () => {
        this.storage.selectCar(car.id);
        this.render();
      };
    }

    const buyBtn = this.el.querySelector('#gar-buy-btn');
    if (buyBtn) {
      buyBtn.onclick = () => {
        const res = this.storage.buyCar(car.id);
        if (res.ok) this.render();
      };
    }

    const body = this.el.querySelector('#gar-tab-content');
    if (this.activeTab === 'cars') this._renderCarsTab(body);
    else if (this.activeTab === 'upgrades') this._renderUpgradesTab(body, car, custom, owned);
    else if (this.activeTab === 'tuning') this._renderTuningTab(body, car, custom, owned);
    else if (this.activeTab === 'visuals') this._renderVisualsTab(body, car, custom, owned);
  }

  _renderCarsTab(body) {
    body.innerHTML = `
      <div class="car-list">
        ${CARS.map((c) => {
          const isOwned = this.storage.ownsCar(c.id);
          const isInspected = c.id === this.inspectedCarId;
          return `
            <button class="car-card ${isInspected ? 'active' : ''}" data-car="${c.id}">
              <div class="cc-top">
                <b>${c.name}</b>
                <span class="class-badge">${c.classTier}</span>
              </div>
              <div class="cc-meta">
                <span>${c.drivetrain} • ${c.peakPowerHp} HP • ${c.mass} kg</span>
                <span class="${isOwned ? 'owned-txt' : 'price-txt'}">${isOwned ? 'OWNED' : `${c.price.toLocaleString()} Cr.`}</span>
              </div>
              <div class="cc-hint">${c.unlockHint}</div>
            </button>
          `;
        }).join('')}
      </div>
    `;
    body.querySelectorAll('.car-card').forEach((btn) => {
      btn.onclick = () => {
        this.inspectedCarId = btn.dataset.car;
        this.controller.refreshShowroomCar(this.inspectedCarId);
        this.render();
      };
    });
  }

  _renderUpgradesTab(body, car, custom, owned) {
    const cats = [
      { key: 'engine', label: 'Engine & Powertrain' },
      { key: 'weight', label: 'Chassis Weight Reduction' },
      { key: 'suspension', label: 'Suspension & Aero Kit' },
      { key: 'brakes', label: 'Brake System' },
      { key: 'transmission', label: 'Transmission & Gearbox' }
    ];
    body.innerHTML = `
      ${!owned ? '<div class="notice-bar">Purchase this car to install performance upgrades.</div>' : ''}
      <div class="upgrade-list">
        ${cats.map((cat) => {
          const lvl = custom.upgrades[cat.key] || 0;
          const tiers = UPGRADE_CATALOG[cat.key];
          return `
            <div class="upg-group">
              <div class="upg-title">${cat.label} <span>Stage ${lvl}/3</span></div>
              <div class="upg-tiers">
                ${tiers.map((t) => {
                  const installed = t.level <= lvl;
                  const next = t.level === lvl + 1;
                  return `
                    <button class="upg-btn ${installed ? 'installed' : ''}" data-cat="${cat.key}" data-lvl="${t.level}" ${!owned || installed || !next || this.storage.getCredits() < t.price ? 'disabled' : ''}>
                      <b>${t.name}</b>
                      <span>${installed ? 'Installed' : `${t.price.toLocaleString()} Cr.`}</span>
                    </button>
                  `;
                }).join('')}
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
    body.querySelectorAll('.upg-btn').forEach((btn) => {
      btn.onclick = () => {
        const res = this.storage.buyUpgrade(car.id, btn.dataset.cat, Number(btn.dataset.lvl));
        if (res.ok) this.render();
      };
    });
  }

  _renderTuningTab(body, car, custom, owned) {
    const t = custom.tuning;
    const sliders = [
      { key: 'aeroFront', label: 'Front Aero Downforce', min: 0, max: 100, step: 1, unit: '%' },
      { key: 'aeroRear', label: 'Rear Wing Downforce', min: 0, max: 100, step: 1, unit: '%' },
      { key: 'finalDrive', label: 'Final Drive Ratio (Accel ↔ Top Speed)', min: 0.78, max: 1.25, step: 0.01, unit: 'x' },
      { key: 'gearScale', label: 'Gear Spacing Spread', min: 0.75, max: 1.30, step: 0.01, unit: 'x' },
      { key: 'brakeBalance', label: 'Brake Balance (Rear ↔ Front)', min: 35, max: 75, step: 1, unit: '% F' },
      { key: 'rideHeight', label: 'Ride Height', min: 10, max: 100, step: 1, unit: 'mm+' },
      { key: 'stiffness', label: 'Spring & Damper Stiffness', min: 10, max: 100, step: 1, unit: '%' }
    ];
    body.innerHTML = `
      <div class="tuning-list">
        ${sliders.map((s) => `
          <div class="tune-row">
            <div class="tune-hdr"><span>${s.label}</span><b id="val-${s.key}">${t[s.key]} ${s.unit}</b></div>
            <input type="range" class="tune-slider" data-key="${s.key}" data-unit="${s.unit}" min="${s.min}" max="${s.max}" step="${s.step}" value="${t[s.key]}" />
          </div>
        `).join('')}
        <button class="btn-ghost btn-sm" id="tune-reset">Reset to Baseline Setup</button>
      </div>
    `;
    body.querySelectorAll('.tune-slider').forEach((inp) => {
      inp.oninput = () => {
        const k = inp.dataset.key;
        const val = Number(inp.value);
        this.el.querySelector(`#val-${k}`).textContent = `${val} ${inp.dataset.unit}`;
        this.storage.updateCustomization(car.id, { tuning: { [k]: val } });
        if (this.controller.showroomCarVisual) {
          this.controller.showroomCarVisual.applyCustomization(this.storage.getCustomization(car.id));
        }
        // Update live derived spec bar without losing slider focus
        const spec = computeEffectiveCarSpec(car, this.storage.getCustomization(car.id));
        const bar = this.el.querySelector('.gar-specs-bar');
        if (bar) {
          bar.innerHTML = `
            <div><span>POWER</span><b>${spec.peakPowerHp} HP</b></div>
            <div><span>MASS</span><b>${spec.mass} kg</b></div>
            <div><span>TOP SPD</span><b>${spec.estTopSpeedKmh} km/h</b></div>
            <div><span>0-100</span><b>${spec.estZeroToHundred}s</b></div>
            <div><span>PP</span><b class="accent-gold">${spec.pp}</b></div>
          `;
        }
      };
    });
    body.querySelector('#tune-reset').onclick = () => {
      this.storage.updateCustomization(car.id, {
        tuning: { aeroFront: 50, aeroRear: 55, finalDrive: 1.0, gearScale: 1.0, brakeBalance: 56, rideHeight: 50, stiffness: 55 }
      });
      this.controller.refreshShowroomCar(car.id);
      this.render();
    };
  }

  _renderVisualsTab(body, car, custom) {
    body.innerHTML = `
      <div class="visuals-panel">
        <div class="field-group">
          <label>Paint Finish</label>
          <div class="pill-grid">
            ${PAINT_FINISHES.map((f) => `
              <button class="pill-choice ${custom.paintFinish === f.id ? 'active' : ''}" data-finish="${f.id}">${f.name}</button>
            `).join('')}
          </div>
        </div>
        <div class="field-group">
          <label>Primary Paint Color</label>
          <div class="swatch-row">
            ${PAINT_SWATCHES.map((hex) => `
              <button class="swatch-btn ${custom.primaryColor === hex ? 'active' : ''}" style="background:${hex}" data-color="${hex}"></button>
            `).join('')}
            <input type="color" id="vis-color-picker" value="${custom.primaryColor}" />
          </div>
        </div>
        <div class="field-group">
          <label>Accent / Stripe Color</label>
          <div class="swatch-row">
            ${['#ffffff', '#111827', '#e11d2a', '#d4a64a', '#0ea5e9', '#22c55e'].map((hex) => `
              <button class="swatch-btn ${custom.accentColor === hex ? 'active' : ''}" style="background:${hex}" data-accent="${hex}"></button>
            `).join('')}
          </div>
        </div>
        <div class="field-group">
          <label>Racing Livery & Number (#${custom.raceNumber || '07'})</label>
          <div class="pill-grid">
            ${LIVERY_PRESETS.map((l) => `
              <button class="pill-choice ${custom.livery === l.id ? 'active' : ''}" data-livery="${l.id}">${l.name}</button>
            `).join('')}
          </div>
          <div class="num-row">
            <span>Car Number:</span>
            <input type="text" id="vis-race-num" maxlength="2" value="${custom.raceNumber || '07'}" />
          </div>
        </div>
        <div class="field-group">
          <label>Wheel Style & Rim Color</label>
          <div class="pill-grid">
            ${WHEEL_STYLES.map((w) => `
              <button class="pill-choice ${custom.wheelStyle === w.id ? 'active' : ''}" data-wheel="${w.id}">${w.name}</button>
            `).join('')}
          </div>
          <div class="swatch-row">
            ${['#2a2f38', '#d4d8df', '#111827', '#b48a3e', '#dc2626'].map((hex) => `
              <button class="swatch-btn ${custom.wheelColor === hex ? 'active' : ''}" style="background:${hex}" data-wcolor="${hex}"></button>
            `).join('')}
          </div>
        </div>
      </div>
    `;

    const applyPatch = (patch) => {
      this.storage.updateCustomization(car.id, patch);
      if (this.controller.showroomCarVisual) {
        this.controller.showroomCarVisual.applyCustomization(this.storage.getCustomization(car.id));
      }
      this.render();
    };

    body.querySelectorAll('[data-finish]').forEach((b) => { b.onclick = () => applyPatch({ paintFinish: b.dataset.finish }); });
    body.querySelectorAll('[data-color]').forEach((b) => { b.onclick = () => applyPatch({ primaryColor: b.dataset.color }); });
    body.querySelectorAll('[data-accent]').forEach((b) => { b.onclick = () => applyPatch({ accentColor: b.dataset.accent }); });
    body.querySelectorAll('[data-livery]').forEach((b) => { b.onclick = () => applyPatch({ livery: b.dataset.livery }); });
    body.querySelectorAll('[data-wheel]').forEach((b) => { b.onclick = () => applyPatch({ wheelStyle: b.dataset.wheel }); });
    body.querySelectorAll('[data-wcolor]').forEach((b) => { b.onclick = () => applyPatch({ wheelColor: b.dataset.wcolor }); });

    const picker = body.querySelector('#vis-color-picker');
    if (picker) picker.onchange = () => applyPatch({ primaryColor: picker.value });

    const numInp = body.querySelector('#vis-race-num');
    if (numInp) numInp.onchange = () => applyPatch({ raceNumber: numInp.value || '07' });
  }
}
