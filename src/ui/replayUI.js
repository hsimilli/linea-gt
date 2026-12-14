import { REPLAY_CAMERAS } from '../engine/replay.js';
import { REPLAY_SOUNDTRACKS } from '../core/audio.js';
import { formatTime } from './hud.js';

export class ReplayUI {
  constructor(container, controller) {
    this.container = container;
    this.controller = controller;
    this.exporting = false;
    this.cancelExport = false;

    this.el = document.createElement('div');
    this.el.className = 'replay-overlay hidden';
    this.container.appendChild(this.el);
  }

  show() {
    this.el.classList.remove('hidden');
    this.render();
  }

  hide() {
    this.el.classList.add('hidden');
  }

  render() {
    const rep = this.controller.replay;
    const hls = rep.highlights || [];
    const cars = this.controller.carStates;

    this.el.innerHTML = `
      <div class="replay-top">
        <div class="rp-brand">
          <span class="eyebrow">CINEMATIC REPLAY THEATER</span>
          <h3>${this.controller.circuit?.name || 'Replay'}</h3>
        </div>
        <div class="rp-top-actions">
          <button class="btn-secondary btn-sm" id="rp-photo">Photo Mode [F]</button>
          <button class="btn-primary btn-sm" id="rp-export-btn">Export Video (1080p60)</button>
          <button class="btn-ghost btn-sm" id="rp-exit">Exit Replay [ESC]</button>
        </div>
      </div>

      <div class="rp-export-banner hidden" id="rp-export-banner">
        <span id="rp-export-status">Rendering 1080p 60 FPS video...</span>
        <div class="rp-prog-bar"><i id="rp-prog-fill"></i></div>
        <button class="btn-ghost btn-sm" id="rp-export-cancel">Cancel</button>
      </div>

      <div class="replay-dock">
        <div class="rp-highlights-strip">
          <button class="hl-chip ${this.controller.replayHighlightsOnly ? 'active' : ''}" id="rp-hl-reel">
            Auto Highlights Reel (${hls.length})
          </button>
          ${hls.map((h, i) => `
            <button class="hl-chip" data-hl="${i}" title="${h.title}">
              ${h.title} (${h.peakTime.toFixed(1)}s)
            </button>
          `).join('')}
        </div>

        <div class="rp-timeline-row">
          <button class="btn-secondary btn-sm" id="rp-play">${this.controller.replayPlaying ? 'Pause' : 'Play'}</button>
          <span class="mono-num" id="rp-time-cur">00:00.0</span>
          <div class="rp-scrub-wrap">
            <input type="range" id="rp-scrub" min="0" max="${Math.max(0.1, rep.duration)}" step="0.05" value="${this.controller.replayTime}" />
            <div class="rp-hl-markers">
              ${hls.map((h) => `<span style="left:${(h.peakTime / Math.max(0.1, rep.duration)) * 100}%"></span>`).join('')}
            </div>
          </div>
          <span class="mono-num" id="rp-time-dur">${formatTime(rep.duration)}</span>
        </div>

        <div class="rp-controls-row">
          <label>Camera
            <select id="rp-cam">
              ${REPLAY_CAMERAS.map((c) => `<option value="${c.id}" ${c.id === this.controller.replayCamMode ? 'selected' : ''}>${c.name}</option>`).join('')}
            </select>
          </label>
          <label>Focus Car
            <select id="rp-car">
              ${cars.map((c) => `<option value="${c.id}" ${c.id === this.controller.replayFocusCarId ? 'selected' : ''}>${c.name} (${c.spec.name})</option>`).join('')}
            </select>
          </label>
          <label>Speed
            <select id="rp-speed">
              ${[0.25, 0.5, 1, 2, 4].map((s) => `<option value="${s}" ${s === this.controller.replaySpeed ? 'selected' : ''}>${s}x</option>`).join('')}
            </select>
          </label>
          <label>Soundtrack
            <select id="rp-music">
              ${REPLAY_SOUNDTRACKS.map((t) => `<option value="${t.id}" ${t.id === this.controller.replaySoundtrack ? 'selected' : ''}>${t.name}</option>`).join('')}
            </select>
          </label>
          <label>Export Preset
            <select id="rp-preset">
              <option value="1080p60">1080p @ 60 FPS (WebM)</option>
              <option value="720p30">720p @ 30 FPS (Fast WebM)</option>
            </select>
          </label>
        </div>
      </div>
    `;

    this.el.querySelector('#rp-photo').onclick = () => this.controller.enterPhotoMode();
    this.el.querySelector('#rp-exit').onclick = () => this.controller.exitReplay();
    this.el.querySelector('#rp-play').onclick = () => {
      this.controller.replayPlaying = !this.controller.replayPlaying;
      this.el.querySelector('#rp-play').textContent = this.controller.replayPlaying ? 'Pause' : 'Play';
    };

    this.el.querySelector('#rp-hl-reel').onclick = () => {
      this.controller.replayHighlightsOnly = !this.controller.replayHighlightsOnly;
      this.controller.replayHighlightIdx = 0;
      if (this.controller.replayHighlightsOnly && hls.length > 0) {
        this.controller.replayTime = hls[0].timeStart;
      }
      this.render();
    };

    this.el.querySelectorAll('[data-hl]').forEach((b) => {
      b.onclick = () => {
        const idx = Number(b.dataset.hl);
        const clip = hls[idx];
        if (clip) {
          this.controller.replayTime = clip.timeStart;
          this.controller.replayFocusCarId = clip.focusCarId || this.controller.replayFocusCarId;
          this.controller.replayPlaying = true;
        }
      };
    });

    const scrub = this.el.querySelector('#rp-scrub');
    scrub.oninput = () => {
      this.controller.replayTime = Number(scrub.value);
    };

    this.el.querySelector('#rp-cam').onchange = (e) => { this.controller.replayCamMode = e.target.value; };
    this.el.querySelector('#rp-car').onchange = (e) => { this.controller.replayFocusCarId = e.target.value; };
    this.el.querySelector('#rp-speed').onchange = (e) => { this.controller.replaySpeed = Number(e.target.value); };
    this.el.querySelector('#rp-music').onchange = (e) => {
      this.controller.replaySoundtrack = e.target.value;
      this.controller.audio.startSoundtrack(e.target.value);
    };

    this.el.querySelector('#rp-export-btn').onclick = () => this._startVideoExport();
    this.el.querySelector('#rp-export-cancel').onclick = () => { this.cancelExport = true; };
  }

  updateTime(cur, dur) {
    const tEl = this.el.querySelector('#rp-time-cur');
    const scEl = this.el.querySelector('#rp-scrub');
    if (tEl) tEl.textContent = formatTime(cur);
    if (scEl && document.activeElement !== scEl) {
      scEl.max = String(Math.max(0.1, dur));
      scEl.value = String(cur);
    }
  }

  async _startVideoExport() {
    if (this.exporting) return;
    this.exporting = true;
    this.cancelExport = false;

    const preset = this.el.querySelector('#rp-preset').value;
    const width = preset === '1080p60' ? 1920 : 1280;
    const height = preset === '1080p60' ? 1080 : 720;
    const fps = preset === '1080p60' ? 60 : 30;

    const banner = this.el.querySelector('#rp-export-banner');
    const status = this.el.querySelector('#rp-export-status');
    const fill = this.el.querySelector('#rp-prog-fill');
    banner.classList.remove('hidden');

    const prevPlaying = this.controller.replayPlaying;
    this.controller.replayPlaying = false;

    try {
      const blob = await this.controller.replay.exportVideo({
        renderer: this.controller.renderer,
        renderReplayAtTime: (t, dt) => this.controller.renderReplayAtTime(t, dt),
        audioEngine: this.controller.audio,
        width,
        height,
        fps,
        startTime: 0,
        endTime: this.controller.replay.duration,
        soundtrackId: this.controller.replaySoundtrack,
        onProgress: (pct, f, total) => {
          fill.style.width = `${Math.round(pct * 100)}%`;
          status.textContent = `Exporting ${width}×${height} @ ${fps} FPS — Frame ${f}/${total} (${Math.round(pct * 100)}%)`;
        },
        shouldCancel: () => this.cancelExport
      });

      if (!this.cancelExport && blob && blob.size > 0) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `linea-gt-replay-${preset}-${Date.now()}.webm`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        status.textContent = 'Video exported successfully!';
      }
    } catch (err) {
      status.textContent = `Export failed: ${err.message}`;
    } finally {
      this.exporting = false;
      this.controller.replayPlaying = prevPlaying;
      setTimeout(() => banner.classList.add('hidden'), 2400);
    }
  }
}
