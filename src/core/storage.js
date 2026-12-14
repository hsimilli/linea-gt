import { CARS, UPGRADE_CATALOG, createDefaultCustomization, getCarById } from '../data/cars.js';
import { CAREER_SERIES, CHAMPIONSHIP_POINTS, getSeriesById, getCareerEventById } from '../data/career.js';
import { LICENSE_TIERS, getLicenseTestById } from '../data/licenses.js';

const STORAGE_KEY = 'linea_gt_save_v1';

const DEFAULT_SETTINGS = {
  graphicsQuality: 'high', // 'medium' | 'high' | 'ultra'
  mirrorEnabled: true,
  autoShift: true,
  abs: true,
  tc: true,
  racingLine: true,
  splitOrientation: 'horizontal', // 'horizontal' | 'vertical'
  volumeEngine: 0.72,
  volumeMusic: 0.52,
  units: 'kmh'
};

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k)
  };
}

export class StorageManager {
  constructor(backingStore = null) {
    if (backingStore) {
      this.store = backingStore;
    } else if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      this.store = globalThis.localStorage;
    } else {
      this.store = createMemoryStorage();
    }
    this.state = this.load();
  }

  createDefaultState() {
    const customizations = {};
    for (const car of CARS) {
      customizations[car.id] = createDefaultCustomization(car);
    }
    return {
      version: 1,
      credits: 25000,
      ownedCars: ['aurelia-240'],
      selectedCarId: 'aurelia-240',
      customizations,
      careerResults: {}, // { [eventId]: { bestPos, medal, time } }
      unlockedCollectibles: [],
      seriesClaimed: [],
      licenseResults: {}, // { [testId]: { medal, bestTime } }
      ghosts: {}, // { [`${circuitId}:${carId}`]: { lapTime, frames: [...] } }
      trackRecords: {}, // { [circuitId]: { lapTime, carId, date } }
      photos: [], // up to 12 saved photo metadata + thumbnails
      settings: { ...DEFAULT_SETTINGS }
    };
  }

  load() {
    try {
      const raw = this.store.getItem(STORAGE_KEY);
      if (!raw) return this.createDefaultState();
      const parsed = JSON.parse(raw);
      const base = this.createDefaultState();
      const mergedCustom = { ...base.customizations };
      if (parsed.customizations) {
        for (const car of CARS) {
          if (parsed.customizations[car.id]) {
            mergedCustom[car.id] = {
              ...base.customizations[car.id],
              ...parsed.customizations[car.id],
              upgrades: {
                ...base.customizations[car.id].upgrades,
                ...(parsed.customizations[car.id].upgrades || {})
              },
              tuning: {
                ...base.customizations[car.id].tuning,
                ...(parsed.customizations[car.id].tuning || {})
              }
            };
          }
        }
      }
      return {
        ...base,
        ...parsed,
        customizations: mergedCustom,
        settings: { ...DEFAULT_SETTINGS, ...(parsed.settings || {}) }
      };
    } catch {
      return this.createDefaultState();
    }
  }

  save() {
    try {
      this.store.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      // Ignore quota exceeded silently; keep state in memory
    }
  }

  resetAll() {
    this.state = this.createDefaultState();
    this.save();
  }

  getCredits() {
    return this.state.credits;
  }

  addCredits(amount) {
    this.state.credits = Math.max(0, Math.round(this.state.credits + amount));
    this.save();
    return this.state.credits;
  }

  ownsCar(carId) {
    return this.state.ownedCars.includes(carId);
  }

  unlockCar(carId) {
    if (!this.ownsCar(carId)) {
      this.state.ownedCars.push(carId);
      const car = getCarById(carId);
      if (car.collectible && !this.state.unlockedCollectibles.includes(carId)) {
        this.state.unlockedCollectibles.push(carId);
      }
      this.save();
      return true;
    }
    return false;
  }

  buyCar(carId) {
    const car = getCarById(carId);
    if (!car) return { ok: false, reason: 'Car not found' };
    if (this.ownsCar(carId)) {
      this.state.selectedCarId = carId;
      this.save();
      return { ok: true, alreadyOwned: true };
    }
    if (this.state.credits < car.price) {
      return { ok: false, reason: 'Insufficient credits' };
    }
    this.state.credits -= car.price;
    this.state.ownedCars.push(carId);
    this.state.selectedCarId = carId;
    this.save();
    return { ok: true };
  }

  selectCar(carId) {
    if (this.ownsCar(carId)) {
      this.state.selectedCarId = carId;
      this.save();
      return true;
    }
    return false;
  }

  getSelectedCarId() {
    return this.state.selectedCarId;
  }

  getCustomization(carId) {
    const car = getCarById(carId);
    if (!this.state.customizations[carId]) {
      this.state.customizations[carId] = createDefaultCustomization(car);
    }
    return this.state.customizations[carId];
  }

  updateCustomization(carId, patch) {
    const cur = this.getCustomization(carId);
    this.state.customizations[carId] = {
      ...cur,
      ...patch,
      upgrades: { ...cur.upgrades, ...(patch.upgrades || {}) },
      tuning: { ...cur.tuning, ...(patch.tuning || {}) }
    };
    this.save();
  }

  buyUpgrade(carId, category, targetLevel) {
    if (!this.ownsCar(carId)) return { ok: false, reason: 'Must own car first' };
    const tiers = UPGRADE_CATALOG[category];
    if (!tiers || !tiers[targetLevel]) return { ok: false, reason: 'Invalid upgrade' };
    const cur = this.getCustomization(carId);
    const curLvl = cur.upgrades[category] || 0;
    if (targetLevel <= curLvl) return { ok: false, reason: 'Already installed' };
    const cost = tiers[targetLevel].price;
    if (this.state.credits < cost) return { ok: false, reason: 'Insufficient credits' };
    this.state.credits -= cost;
    cur.upgrades[category] = targetLevel;
    this.save();
    return { ok: true, cost };
  }

  recordCareerResult(eventId, position, raceTime) {
    const ev = getCareerEventById(eventId);
    if (!ev) return { creditsEarned: 0, unlockedCar: null, seriesWon: false };

    const medalRank = { gold: 3, silver: 2, bronze: 1, none: 0 };
    const newMedal = position === 1 ? 'gold' : position === 2 ? 'silver' : position === 3 ? 'bronze' : 'none';
    const prev = this.state.careerResults[eventId];
    const bestPos = prev ? Math.min(prev.bestPos, position) : position;
    const bestMedal = prev && medalRank[prev.medal] > medalRank[newMedal] ? prev.medal : newMedal;
    const bestTime = prev && prev.time ? Math.min(prev.time, raceTime) : raceTime;

    this.state.careerResults[eventId] = { bestPos, medal: bestMedal, time: bestTime };

    let creditsEarned = 0;
    if (position >= 1 && position <= 3) {
      creditsEarned = ev.prizeMoney[position - 1];
    } else {
      creditsEarned = Math.round(ev.prizeMoney[2] * 0.4);
    }

    let unlockedCar = null;
    let seriesWon = false;
    const series = getSeriesById(ev.seriesId);
    if (series) {
      const status = this.getSeriesProgress(series.id);
      if (status.completedCount === series.events.length && status.points >= 28 && !this.state.seriesClaimed.includes(series.id)) {
        this.state.seriesClaimed.push(series.id);
        seriesWon = true;
        creditsEarned += series.championshipBonusCr;
        if (series.collectibleCarId) {
          const wasNew = this.unlockCar(series.collectibleCarId);
          if (wasNew) unlockedCar = series.collectibleCarId;
        }
      }
    }

    this.state.credits += creditsEarned;
    this.save();
    return { creditsEarned, unlockedCar, seriesWon, medal: newMedal };
  }

  getSeriesProgress(seriesId) {
    const series = getSeriesById(seriesId);
    if (!series) return { points: 0, maxPoints: 40, completedCount: 0, goldCount: 0 };
    let points = 0;
    let completedCount = 0;
    let goldCount = 0;
    for (const ev of series.events) {
      const res = this.state.careerResults[ev.id];
      if (res) {
        completedCount += 1;
        if (res.bestPos === 1) goldCount += 1;
        if (res.bestPos >= 1 && res.bestPos <= CHAMPIONSHIP_POINTS.length) {
          points += CHAMPIONSHIP_POINTS[res.bestPos - 1];
        }
      }
    }
    return { points, maxPoints: series.events.length * 10, completedCount, goldCount };
  }

  recordLicenseResult(testId, elapsedSec, cleanRun = true) {
    const test = getLicenseTestById(testId);
    if (!test) return { medal: 'fail', creditsEarned: 0 };
    let medal = 'fail';
    let creditsEarned = 0;
    if (cleanRun) {
      if (elapsedSec <= test.goldTime) {
        medal = 'gold';
        creditsEarned = test.creditsReward[0];
      } else if (elapsedSec <= test.silverTime) {
        medal = 'silver';
        creditsEarned = test.creditsReward[1];
      } else if (elapsedSec <= test.bronzeTime) {
        medal = 'bronze';
        creditsEarned = test.creditsReward[2];
      }
    }

    const medalRank = { gold: 3, silver: 2, bronze: 1, fail: 0 };
    const prev = this.state.licenseResults[testId];
    if (medal !== 'fail') {
      const isBetter = !prev || medalRank[medal] > medalRank[prev.medal] || elapsedSec < prev.bestTime;
      const prevRank = prev ? medalRank[prev.medal] : 0;
      if (medalRank[medal] <= prevRank) {
        creditsEarned = Math.round(creditsEarned * 0.25); // Repeat completion bonus
      }
      if (isBetter) {
        this.state.licenseResults[testId] = {
          medal: prev && medalRank[prev.medal] > medalRank[medal] ? prev.medal : medal,
          bestTime: prev ? Math.min(prev.bestTime, elapsedSec) : elapsedSec
        };
      }
      this.state.credits += creditsEarned;
      this.save();
    }
    return { medal, creditsEarned, isNewBest: !prev || elapsedSec < prev.bestTime };
  }

  hasLicenseTier(tierId) {
    if (!tierId) return true;
    const tier = LICENSE_TIERS.find((t) => t.id === tierId);
    if (!tier) return true;
    return tier.tests.every((t) => {
      const r = this.state.licenseResults[t.id];
      return r && r.medal !== 'fail';
    });
  }

  getLicenseSummary() {
    let gold = 0;
    let silver = 0;
    let bronze = 0;
    for (const r of Object.values(this.state.licenseResults)) {
      if (r.medal === 'gold') gold += 1;
      else if (r.medal === 'silver') silver += 1;
      else if (r.medal === 'bronze') bronze += 1;
    }
    return { gold, silver, bronze, passed: gold + silver + bronze, total: 32 };
  }

  saveGhost(circuitId, carId, lapTime, frames) {
    const key = `${circuitId}:${carId}`;
    const prev = this.state.ghosts[key];
    let isRecord = false;
    if (!prev || lapTime < prev.lapTime) {
      // Compress frames to keep localStorage well within quota
      const compact = frames.map((f) => [
        +f.t.toFixed(2),
        +f.s.toFixed(4),
        +f.x.toFixed(2),
        +f.y.toFixed(2),
        +f.z.toFixed(2),
        +f.yaw.toFixed(3),
        +f.pitch.toFixed(3),
        +f.roll.toFixed(3),
        +f.steer.toFixed(2)
      ]);
      this.state.ghosts[key] = { lapTime, frames: compact };
      isRecord = true;
    }
    const tr = this.state.trackRecords[circuitId];
    if (!tr || lapTime < tr.lapTime) {
      this.state.trackRecords[circuitId] = { lapTime, carId, date: Date.now() };
    }
    this.save();
    return isRecord;
  }

  getGhost(circuitId, carId) {
    const key = `${circuitId}:${carId}`;
    const data = this.state.ghosts[key];
    if (!data) return null;
    return {
      lapTime: data.lapTime,
      frames: data.frames.map((a) => ({
        t: a[0], s: a[1], x: a[2], y: a[3], z: a[4],
        yaw: a[5], pitch: a[6], roll: a[7], steer: a[8]
      }))
    };
  }

  addPhoto(meta) {
    this.state.photos.unshift(meta);
    if (this.state.photos.length > 12) {
      this.state.photos.length = 12;
    }
    this.save();
  }

  getPhotos() {
    return this.state.photos;
  }

  updateSettings(patch) {
    this.state.settings = { ...this.state.settings, ...patch };
    this.save();
  }

  getSettings() {
    return this.state.settings;
  }
}
