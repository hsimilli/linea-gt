import './styles/main.css';
import { StorageManager } from './core/storage.js';
import { InputManager } from './core/input.js';
import { AudioEngine } from './core/audio.js';
import { RaceController } from './modes/raceController.js';
import { HudUI, OverlayModalManager } from './ui/hud.js';
import { GarageUI } from './ui/garageUI.js';
import { MenuUI } from './ui/menus.js';
import { ReplayUI } from './ui/replayUI.js';
import { PhotoUI } from './ui/photoUI.js';

const canvas = document.getElementById('game-canvas');
const uiRoot = document.getElementById('ui-root');

const storage = new StorageManager();
const input = new InputManager();
const audio = new AudioEngine();

if (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0 && window.innerWidth <= 900 && !localStorage.getItem('linea_gt_save_v1')) {
  storage.updateSettings({ graphicsQuality: 'medium' });
}

const settings = storage.getSettings();
audio.setVolumes(settings.volumeEngine, settings.volumeMusic);

const unlockAudioOnce = () => {
  audio.init();
  window.removeEventListener('pointerdown', unlockAudioOnce);
  window.removeEventListener('touchstart', unlockAudioOnce);
};
window.addEventListener('pointerdown', unlockAudioOnce, { passive: true });
window.addEventListener('touchstart', unlockAudioOnce, { passive: true });

let controller;
let hud;
let modals;
let garage;
let menus;
let replayUI;
let photoUI;

controller = new RaceController(canvas, storage, input, audio, {
  onHudUpdate: (data) => {
    hud.update(data);
  },
  onStateChange: (newState) => {
    if (newState === 'paused') {
      photoUI.hide();
      replayUI.hide();
      modals.showPause();
    } else if (newState === 'racing' || newState === 'countdown') {
      modals.hide();
      photoUI.hide();
      replayUI.hide();
      hud.show(controller.sessionConfig?.mode);
    } else if (newState === 'photo') {
      modals.hide();
      hud.hide();
      replayUI.hide();
      photoUI.show();
    } else if (newState === 'replay') {
      modals.hide();
      hud.hide();
      photoUI.hide();
      replayUI.show();
    } else if (newState === 'finished') {
      replayUI.hide();
      photoUI.hide();
      if (controller._lastFinishResult) {
        modals.showFinish(controller._lastFinishResult);
      } else {
        menus.show('hub');
        controller.enterShowroom();
      }
    }
  },
  onPitModalChange: (open, car) => {
    if (open) modals.showPitStop(car);
    else modals.hide();
  },
  onCornerLabComplete: (analysis, manager) => {
    hud.updateCornerLabResult(analysis, manager);
  },
  onFinish: (result) => {
    controller._lastFinishResult = result;
    hud.hide();
    modals.showFinish(result);
  },
  onReplayTick: (cur, dur) => {
    replayUI.updateTime(cur, dur);
  }
});

const exitToHub = () => {
  hud.hide();
  modals.hide();
  replayUI.hide();
  photoUI.hide();
  garage.hide();
  controller.enterShowroom();
  menus.show('hub');
};

hud = new HudUI(uiRoot, controller, storage, { onExitToMenu: exitToHub });
modals = new OverlayModalManager(uiRoot, controller, storage, { onExitToMenu: exitToHub });
garage = new GarageUI(uiRoot, controller, storage, () => menus.show('hub'));
menus = new MenuUI(uiRoot, controller, storage, {
  onOpenGarage: () => garage.show(),
  onStartSession: (cfg) => {
    controller._lastFinishResult = null;
    modals.hide();
    controller.startSession(cfg);
    hud.show(cfg.mode);
  }
});
replayUI = new ReplayUI(uiRoot, controller);
photoUI = new PhotoUI(uiRoot, controller, storage);

// Showroom drag-to-orbit directly over canvas
let showroomDragging = false;
let lastPointerX = 0;
let lastPointerY = 0;
window.addEventListener('pointerdown', (e) => {
  if (controller.appState === 'showroom' && (e.target === canvas || e.target.classList.contains('menu-overlay') || e.target.classList.contains('garage-overlay'))) {
    showroomDragging = true;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    controller.showroomOrbit.autoSpin = false;
  }
});
window.addEventListener('pointermove', (e) => {
  if (!showroomDragging) return;
  const dx = e.clientX - lastPointerX;
  const dy = e.clientY - lastPointerY;
  lastPointerX = e.clientX;
  lastPointerY = e.clientY;
  controller.showroomOrbit.yaw -= dx * 0.008;
  controller.showroomOrbit.pitch = Math.max(0.05, Math.min(0.85, controller.showroomOrbit.pitch + dy * 0.005));
});
window.addEventListener('pointerup', () => {
  if (showroomDragging) {
    showroomDragging = false;
    controller.showroomOrbit.autoSpin = true;
  }
});

// Boot directly into Live 3D Showroom + Main Hub
controller.enterShowroom();
menus.show('hub');
