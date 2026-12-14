export class InputManager {
  constructor() {
    this.keys = new Set();
    this.edgeTriggers = new Set();
    this.splitScreen = false;
    this.smoothSteer = [0, 0];
    this.listeners = [];
    this.touch = { steer: 0, throttle: 0, brake: 0, handbrake: false };
    this._bindEvents();
  }

  setTouchSteer(v) {
    this.touch.steer = Math.max(-1, Math.min(1, v));
  }

  setTouchThrottle(v) {
    this.touch.throttle = Math.max(0, Math.min(1, v));
  }

  setTouchBrake(v) {
    this.touch.brake = Math.max(0, Math.min(1, v));
  }

  setTouchHandbrake(active) {
    this.touch.handbrake = !!active;
  }

  resetTouch() {
    this.touch.steer = 0;
    this.touch.throttle = 0;
    this.touch.brake = 0;
    this.touch.handbrake = false;
  }

  _bindEvents() {
    if (typeof window === 'undefined') return;
    this._onKeyDown = (e) => {
      if (e.repeat) return;
      // Skip hotkeys when typing in inputs
      const tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (!this.keys.has(e.code)) {
        this.edgeTriggers.add(e.code);
        for (const fn of this.listeners) fn(e.code, e);
      }
      this.keys.add(e.code);

      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
    };
    this._onKeyUp = (e) => {
      this.keys.delete(e.code);
    };
    this._onBlur = () => {
      this.keys.clear();
      this.resetTouch();
    };
    window.addEventListener('keydown', this._onKeyDown, { passive: false });
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
  }

  onKeyPress(fn) {
    this.listeners.push(fn);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== fn);
    };
  }

  consumeEdge(code) {
    if (this.edgeTriggers.has(code)) {
      this.edgeTriggers.delete(code);
      return true;
    }
    return false;
  }

  clearEdges() {
    this.edgeTriggers.clear();
  }

  isDown(code) {
    return this.keys.has(code);
  }

  _readGamepad(index) {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return null;
    const pads = navigator.getGamepads();
    const pad = pads && pads[index];
    if (!pad || !pad.connected) return null;
    const deadzone = (v) => (Math.abs(v) < 0.1 ? 0 : v);
    const steer = -deadzone(pad.axes[0] || 0);
    const throttle = pad.buttons[7] ? pad.buttons[7].value : 0;
    const brake = pad.buttons[6] ? pad.buttons[6].value : 0;
    const handbrake = pad.buttons[0]?.pressed || pad.buttons[1]?.pressed || false;
    return { steer, throttle, brake, handbrake };
  }

  getPlayerControls(playerIndex, dt = 0.016, speedMps = 0) {
    const pad = this._readGamepad(playerIndex);
    let rawThrottle = 0;
    let rawBrake = 0;
    let targetSteer = 0;
    let handbrake = false;

    if (playerIndex === 0) {
      const up = this.isDown('KeyW') || (!this.splitScreen && this.isDown('ArrowUp'));
      const down = this.isDown('KeyS') || (!this.splitScreen && this.isDown('ArrowDown'));
      const left = this.isDown('KeyA') || (!this.splitScreen && this.isDown('ArrowLeft'));
      const right = this.isDown('KeyD') || (!this.splitScreen && this.isDown('ArrowRight'));
      rawThrottle = Math.max(up ? 1 : 0, this.touch.throttle);
      rawBrake = Math.max(down ? 1 : 0, this.touch.brake);
      targetSteer = (left ? 1 : 0) - (right ? 1 : 0);
      if (Math.abs(this.touch.steer) > 0.01) targetSteer = this.touch.steer;
      handbrake = this.isDown('Space') || this.touch.handbrake;
    } else {
      const up = this.isDown('ArrowUp');
      const down = this.isDown('ArrowDown');
      const left = this.isDown('ArrowLeft');
      const right = this.isDown('ArrowRight');
      rawThrottle = up ? 1 : 0;
      rawBrake = down ? 1 : 0;
      targetSteer = (left ? 1 : 0) - (right ? 1 : 0);
      handbrake = this.isDown('ShiftRight') || this.isDown('Enter');
    }

    if (pad) {
      if (Math.abs(pad.steer) > 0.05) targetSteer = pad.steer;
      if (pad.throttle > 0.05) rawThrottle = pad.throttle;
      if (pad.brake > 0.05) rawBrake = pad.brake;
      if (pad.handbrake) handbrake = true;
    }

    // Speed-sensitive steering filter for smooth keyboard driving
    const speedFactor = 1.0 - Math.min(0.45, speedMps / 115);
    const maxAngle = targetSteer * speedFactor;
    const rate = targetSteer === 0 ? 9.5 : 5.6;
    const prev = this.smoothSteer[playerIndex] || 0;
    const delta = maxAngle - prev;
    const step = Math.sign(delta) * Math.min(Math.abs(delta), rate * dt);
    this.smoothSteer[playerIndex] = prev + step;

    return {
      throttle: rawThrottle,
      brake: rawBrake,
      steer: this.smoothSteer[playerIndex],
      handbrake,
      shiftUp: playerIndex === 0 ? this.consumeEdge('KeyQ') : this.consumeEdge('PageUp'),
      shiftDown: playerIndex === 0 ? this.consumeEdge('KeyZ') : this.consumeEdge('PageDown')
    };
  }

  destroy() {
    if (typeof window === 'undefined') return;
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
  }
}
