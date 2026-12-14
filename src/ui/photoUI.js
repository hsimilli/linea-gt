import { COLOR_GRADING_PROFILES } from '../engine/postProcess.js';
import { PHOTO_RESOLUTIONS, SHUTTER_SPEEDS } from '../engine/photoMode.js';

export class PhotoUI {
  constructor(container, controller, storage) {
    this.container = container;
    this.controller = controller;
    this.storage = storage;

    this.el = document.createElement('div');
    this.el.className = 'photo-overlay hidden';
    this.container.appendChild(this.el);

    this.dragging = false;
    this.lastX = 0;
    this.lastY = 0;
    this._bindOrbitDrag();
  }

  _bindOrbitDrag() {
    this.el.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.photo-sidebar') || e.target.closest('.photo-topbar')) return;
      this.dragging = true;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
    });
    window.addEventListener('pointermove', (e) => {
      if (!this.dragging || !this.controller.photoMode.active) return;
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      const pm = this.controller.photoMode.params;
      pm.orbitYaw -= dx * 0.007;
      pm.orbitPitch = Math.max(-0.25, Math.min(1.15, pm.orbitPitch + dy * 0.006));
    });
    window.addEventListener('pointerup', () => { this.dragging = false; });
    this.el.addEventListener('wheel', (e) => {
      if (!this.controller.photoMode.active) return;
      e.preventDefault();
      const pm = this.controller.photoMode.params;
      pm.distance = Math.max(2.6, Math.min(28, pm.distance + e.deltaY * 0.008));
    }, { passive: false });
  }

  show() {
    this.el.classList.remove('hidden');
    this.render();
  }

  hide() {
    this.el.classList.add('hidden');
  }

  render() {
    const p = this.controller.photoMode.params;
    this.el.innerHTML = `
      <div class="photo-grid ${p.showGrid ? '' : 'hidden'}">
        <i></i><i></i><i></i><i></i>
      </div>

      <div class="photo-topbar">
        <div class="pt-info">
          <span class="eyebrow">PHOTO MODE STUDIO</span>
          <b id="ph-readout">${p.focalLengthMm}mm • f/${p.aperture} • 1/${p.shutterDenom}s • EV ${p.exposureEv >= 0 ? '+' : ''}${p.exposureEv}</b>
        </div>
        <div class="pt-actions">
          <button class="btn-ghost btn-sm" id="ph-zoom-in">Zoom +</button>
          <button class="btn-ghost btn-sm" id="ph-zoom-out">Zoom -</button>
          <button class="btn-secondary btn-sm" id="ph-autofocus">Auto-Focus Subject</button>
          <button class="btn-ghost btn-sm" id="ph-exit">Exit Photo Mode [ESC]</button>
        </div>
      </div>

      <div class="photo-sidebar photo-left">
        <div class="ps-title">LENS & OPTICS</div>
        <div class="tune-row">
          <div class="tune-hdr"><span>Focal Length</span><b id="pv-focal">${p.focalLengthMm}mm</b></div>
          <input type="range" id="pi-focal" min="18" max="200" step="1" value="${p.focalLengthMm}" />
        </div>
        <div class="tune-row">
          <div class="tune-hdr"><span>Aperture (DoF)</span><b id="pv-aperture">f/${p.aperture}</b></div>
          <input type="range" id="pi-aperture" min="1.4" max="22" step="0.2" value="${p.aperture}" />
        </div>
        <div class="tune-row">
          <div class="tune-hdr"><span>Focus Distance</span><b id="pv-focus">${p.focusDist}m</b></div>
          <input type="range" id="pi-focus" min="1.5" max="45" step="0.2" value="${p.focusDist}" />
        </div>
        <div class="tune-row">
          <div class="tune-hdr"><span>Camera Roll (Dutch)</span><b id="pv-roll">${p.dutchRoll}°</b></div>
          <input type="range" id="pi-roll" min="-25" max="25" step="1" value="${p.dutchRoll}" />
        </div>
        <div class="tune-row">
          <div class="tune-hdr"><span>Orbit Distance</span><b id="pv-dist">${p.distance.toFixed(1)}m</b></div>
          <input type="range" id="pi-dist" min="2.8" max="26" step="0.2" value="${p.distance}" />
        </div>
      </div>

      <div class="photo-sidebar photo-right">
        <div class="ps-title">EXPOSURE & EXPORT</div>
        <div class="tune-row">
          <div class="tune-hdr"><span>Exposure Bias</span><b id="pv-ev">${p.exposureEv >= 0 ? '+' : ''}${p.exposureEv} EV</b></div>
          <input type="range" id="pi-ev" min="-2.5" max="2.5" step="0.1" value="${p.exposureEv}" />
        </div>
        <div class="field-group">
          <label>Shutter Speed (Panning Blur)</label>
          <select id="pi-shutter">
            ${SHUTTER_SPEEDS.map((s) => `<option value="${s}" ${s === p.shutterDenom ? 'selected' : ''}>1/${s}s ${s <= 125 ? '(Motion Pan)' : ''}</option>`).join('')}
          </select>
        </div>
        <div class="field-group">
          <label>Color Grading</label>
          <select id="pi-grading">
            ${COLOR_GRADING_PROFILES.map((g) => `<option value="${g.id}" ${g.id === p.gradingId ? 'selected' : ''}>${g.name}</option>`).join('')}
          </select>
        </div>
        <div class="tune-row">
          <div class="tune-hdr"><span>Vignette</span><b id="pv-vig">${Math.round(p.vignette * 100)}%</b></div>
          <input type="range" id="pi-vig" min="0" max="0.6" step="0.02" value="${p.vignette}" />
        </div>
        <label class="check-row"><input type="checkbox" id="pi-dof" ${p.dofEnabled ? 'checked' : ''} /> Enable Depth of Field Bokeh</label>
        <label class="check-row"><input type="checkbox" id="pi-grid" ${p.showGrid ? 'checked' : ''} /> Rule-of-Thirds Grid</label>
        <label class="check-row"><input type="checkbox" id="pi-wm" ${p.watermark ? 'checked' : ''} /> Linea GT Watermark</label>

        <div class="field-group">
          <label>Export Resolution</label>
          <select id="pi-res">
            ${Object.entries(PHOTO_RESOLUTIONS).map(([k, r]) => `<option value="${k}" ${k === '4k' ? 'selected' : ''}>${r.label}</option>`).join('')}
          </select>
        </div>
        <button class="btn-primary" id="ph-capture">Capture & Export Image</button>
        <div class="ph-status" id="ph-status">Drag viewport to orbit • Scroll to zoom</div>
      </div>
    `;

    const refreshReadout = () => {
      const rEl = this.el.querySelector('#ph-readout');
      if (rEl) rEl.textContent = `${p.focalLengthMm}mm • f/${p.aperture} • 1/${p.shutterDenom}s • EV ${p.exposureEv >= 0 ? '+' : ''}${p.exposureEv}`;
    };

    const bindRange = (id, key, fmtId, fmtFn) => {
      const inp = this.el.querySelector(id);
      inp.oninput = () => {
        p[key] = Number(inp.value);
        this.el.querySelector(fmtId).textContent = fmtFn(p[key]);
        refreshReadout();
      };
    };

    bindRange('#pi-focal', 'focalLengthMm', '#pv-focal', (v) => `${v}mm`);
    bindRange('#pi-aperture', 'aperture', '#pv-aperture', (v) => `f/${v}`);
    bindRange('#pi-focus', 'focusDist', '#pv-focus', (v) => `${v}m`);
    bindRange('#pi-roll', 'dutchRoll', '#pv-roll', (v) => `${v}°`);
    bindRange('#pi-dist', 'distance', '#pv-dist', (v) => `${v.toFixed(1)}m`);
    bindRange('#pi-ev', 'exposureEv', '#pv-ev', (v) => `${v >= 0 ? '+' : ''}${v} EV`);
    bindRange('#pi-vig', 'vignette', '#pv-vig', (v) => `${Math.round(v * 100)}%`);

    this.el.querySelector('#pi-shutter').onchange = (e) => { p.shutterDenom = Number(e.target.value); refreshReadout(); };
    this.el.querySelector('#pi-grading').onchange = (e) => { p.gradingId = Number(e.target.value); };
    this.el.querySelector('#pi-dof').onchange = (e) => { p.dofEnabled = e.target.checked; };
    this.el.querySelector('#pi-grid').onchange = (e) => {
      p.showGrid = e.target.checked;
      this.el.querySelector('.photo-grid').classList.toggle('hidden', !p.showGrid);
    };
    this.el.querySelector('#pi-wm').onchange = (e) => { p.watermark = e.target.checked; };

    this.el.querySelector('#ph-zoom-in').onclick = () => {
      p.distance = Math.max(2.6, p.distance - 1.0);
      this.el.querySelector('#pi-dist').value = p.distance;
      this.el.querySelector('#pv-dist').textContent = `${p.distance.toFixed(1)}m`;
    };
    this.el.querySelector('#ph-zoom-out').onclick = () => {
      p.distance = Math.min(26, p.distance + 1.0);
      this.el.querySelector('#pi-dist').value = p.distance;
      this.el.querySelector('#pv-dist').textContent = `${p.distance.toFixed(1)}m`;
    };
    this.el.querySelector('#ph-autofocus').onclick = () => {
      const fd = this.controller.photoMode.autoFocus();
      this.el.querySelector('#pi-focus').value = fd;
      this.el.querySelector('#pv-focus').textContent = `${fd}m`;
    };
    this.el.querySelector('#ph-exit').onclick = () => this.controller.exitPhotoMode();

    this.el.querySelector('#ph-capture').onclick = async () => {
      const resKey = this.el.querySelector('#pi-res').value;
      const status = this.el.querySelector('#ph-status');
      status.textContent = `Rendering ${resKey.toUpperCase()} exposure...`;
      const focusCar = this.controller.getPlayerCar(0) || this.controller.carStates[0];
      const meta = `LINEA GT // ${focusCar?.spec?.name || 'GT'} @ ${this.controller.circuit?.name || ''}`;
      try {
        const result = await this.controller.photoMode.captureImage({
          renderer: this.controller.renderer,
          postProcess: this.controller.postProcess,
          scene: this.controller.scene,
          camera: this.controller.camera,
          carState: focusCar,
          resolutionKey: resKey,
          format: 'png',
          metaText: meta
        });
        this.storage.addPhoto({
          title: `${focusCar?.spec?.name || 'Photo'} — ${this.controller.circuit?.name || ''}`,
          resolution: `${result.width}×${result.height}`,
          specs: `${p.focalLengthMm}mm f/${p.aperture} 1/${p.shutterDenom}s`,
          thumbUrl: result.thumbUrl
        });
        const a = document.createElement('a');
        a.href = result.dataUrl;
        a.download = result.filename;
        a.click();
        status.textContent = `Saved ${result.width}×${result.height} PNG!`;
      } catch (err) {
        status.textContent = `Capture error: ${err.message}`;
      }
    };
  }
}
