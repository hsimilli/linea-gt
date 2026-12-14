import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

import { CARS, computeEffectiveCarSpec, createDefaultCustomization, PAINT_FINISHES, LIVERY_PRESETS, WHEEL_STYLES } from '../src/data/cars.js';
import { CIRCUITS, WEATHER_PRESETS } from '../src/data/circuits.js';
import { CAREER_SERIES, getAllCareerEvents } from '../src/data/career.js';
import { LICENSE_TIERS, getAllLicenseTests } from '../src/data/licenses.js';
import { StorageManager } from '../src/core/storage.js';
import { TrackSpline } from '../src/engine/trackBuilder.js';
import { createCarState, stepCarPhysics, resolveCarCollisions, performPitStopService } from '../src/engine/physics.js';
import { generateBenchmarkGhost, sampleGhostAtTime, computeLiveDelta } from '../src/engine/ghost.js';
import { ReplayManager } from '../src/engine/replay.js';
import { DamageSystem } from '../src/engine/damage.js';

test('Catalog counts: 8 cars, 8 circuits, 32 career events across 8 series, 32 license tests', () => {
  assert.equal(CARS.length, 8);
  assert.equal(new Set(CARS.map((c) => c.id)).size, 8);

  assert.equal(CIRCUITS.length, 8);
  assert.equal(new Set(CIRCUITS.map((c) => c.id)).size, 8);

  assert.equal(CAREER_SERIES.length, 8);
  const events = getAllCareerEvents();
  assert.equal(events.length, 32);
  for (const s of CAREER_SERIES) {
    assert.equal(s.events.length, 4);
  }

  assert.equal(LICENSE_TIERS.length, 4);
  const tests = getAllLicenseTests();
  assert.equal(tests.length, 32);
  for (const t of tests) {
    assert.ok(t.goldTime < t.silverTime, `${t.id} goldTime < silverTime`);
    assert.ok(t.silverTime < t.bronzeTime, `${t.id} silverTime < bronzeTime`);
  }

  assert.ok(PAINT_FINISHES.length >= 5);
  assert.ok(LIVERY_PRESETS.length >= 5);
  assert.ok(WHEEL_STYLES.length >= 5);
});

test('All 8 circuits form valid continuous closed TrackSplines with valid Corner Lab corners', () => {
  for (const circuit of CIRCUITS) {
    const spline = new TrackSpline(circuit);
    assert.ok(spline.totalLength > 1500, `${circuit.id} length > 1500m`);
    assert.ok(circuit.corners.length >= 2, `${circuit.id} has corners`);

    // Check continuity from frame N-1 to frame 0
    const first = spline.frames[0];
    const last = spline.frames[spline.sampleCount - 1];
    assert.ok(first.pos.distanceTo(last.pos) < 35, `${circuit.id} closed loop gap small`);

    for (const f of spline.frames) {
      assert.ok(Number.isFinite(f.pos.x) && Number.isFinite(f.pos.y) && Number.isFinite(f.pos.z));
      assert.ok(Number.isFinite(f.curvature));
    }

    const proj = spline.projectPosition(first.pos.clone().addScaledVector(first.right, 2.0), 0);
    assert.equal(proj.onTrack, true);
    assert.ok(Math.abs(proj.lateral - 2.0) < 0.5);
  }
});

test('StorageManager handles customization, upgrades, career championship unlocks, and licenses', () => {
  const storage = new StorageManager();
  assert.equal(storage.getCredits(), 25000);
  assert.equal(storage.ownsCar('aurelia-240'), true);

  // Upgrade engine & verify credits deducted and effective spec boosted
  const baseSpec = computeEffectiveCarSpec(CARS[0], storage.getCustomization('aurelia-240'));
  const upg = storage.buyUpgrade('aurelia-240', 'engine', 1);
  assert.equal(upg.ok, true);
  storage.updateCustomization('aurelia-240', {
    paintFinish: 'pearl',
    livery: 'twin-stripe',
    tuning: { aeroRear: 90, finalDrive: 0.85, brakeBalance: 64 }
  });
  const tunedSpec = computeEffectiveCarSpec(CARS[0], storage.getCustomization('aurelia-240'));
  assert.ok(tunedSpec.peakPowerHp > baseSpec.peakPowerHp);
  assert.ok(tunedSpec.downforceR > baseSpec.downforceR);
  assert.ok(tunedSpec.estTopSpeedKmh > baseSpec.estTopSpeedKmh);

  // Series 3 completion unlocks collectible Nordic Apex Rallye
  const s3 = CAREER_SERIES[2];
  let lastOutcome = null;
  for (const ev of s3.events) {
    lastOutcome = storage.recordCareerResult(ev.id, 1, 140);
  }
  assert.equal(lastOutcome.seriesWon, true);
  assert.equal(lastOutcome.unlockedCar, 'nordic-rallye');
  assert.equal(storage.ownsCar('nordic-rallye'), true);

  // License test grading
  const lic = storage.recordLicenseResult('B-1', 10.1, true);
  assert.equal(lic.medal, 'gold');
});

test('Physics: acceleration, shifting, engine maps, weather compound grip, pit stops, and paint transfer', () => {
  const circuit = CIRCUITS[4]; // Milano flat urban circuit
  const spline = new TrackSpline(circuit);
  const f0 = spline.sampleAtS(0);
  const spec = computeEffectiveCarSpec(CARS[3], createDefaultCustomization(CARS[3]));

  const makeCar = (id, color, compound = 'medium', map = 2) => {
    const st = createCarState({
      id,
      name: id,
      spec,
      customization: { primaryColor: color },
      startPos: f0.pos.clone(),
      startTangent: f0.tangent,
      startUp: f0.up,
      startRight: f0.right,
      startS: 0,
      compound
    });
    st.engineMap = map;
    return st;
  };

  // Engine Map 3 (Power) accelerates faster & burns more fuel than Map 1 (Eco)
  const carEco = makeCar('eco', '#111111', 'medium', 1);
  const carPwr = makeCar('pwr', '#ff0000', 'medium', 3);
  for (let i = 0; i < 180; i++) {
    stepCarPhysics(carEco, { throttle: 1, brake: 0, steer: 0 }, spline, WEATHER_PRESETS.clear, 1 / 60, { simTime: i / 60 });
    stepCarPhysics(carPwr, { throttle: 1, brake: 0, steer: 0 }, spline, WEATHER_PRESETS.clear, 1 / 60, { simTime: i / 60 });
  }
  assert.ok(carPwr.speedKmh > carEco.speedKmh, 'Power map faster than Eco map');
  assert.ok(carPwr.fuel < carEco.fuel, 'Power map burns more fuel than Eco map');
  assert.ok(carPwr.gear >= 2, 'Automatic transmission upshifts during acceleration');

  // Wet weather lateral cornering: Full Wet holds tighter speed/grip than dry Racing Soft
  const carDryTire = makeCar('dry-s', '#ff0000', 'soft', 2);
  const carWetTire = makeCar('wet-w', '#0000ff', 'wet', 2);
  carDryTire.vel.copy(f0.tangent).multiplyScalar(32);
  carWetTire.vel.copy(f0.tangent).multiplyScalar(32);
  for (let i = 0; i < 30; i++) {
    stepCarPhysics(carDryTire, { throttle: 0.6, brake: 0, steer: 0.55 }, spline, WEATHER_PRESETS.rain, 1 / 60, { simTime: i / 60 });
    stepCarPhysics(carWetTire, { throttle: 0.6, brake: 0, steer: 0.55 }, spline, WEATHER_PRESETS.rain, 1 / 60, { simTime: i / 60 });
  }
  assert.ok(Math.abs(carWetTire.latG) > Math.abs(carDryTire.latG), 'Wet tire maintains stronger cornering G in rain');

  // Car-to-car collision triggers mechanical damage & opponent paint transfer
  const carA = makeCar('car-a', '#e11d2a');
  const carB = makeCar('car-b', '#0ea5e9');
  carA.pos.copy(f0.pos);
  carB.pos.copy(f0.pos).addScaledVector(f0.right, 1.2);
  carA.vel.copy(f0.right).multiplyScalar(8);
  carB.vel.copy(f0.right).multiplyScalar(-8);
  resolveCarCollisions([carA, carB], null, 4.5);
  assert.ok(carA.damageEvents.length >= 1, 'Collision recorded damage event');
  assert.equal(carA.damageEvents[0].paintTransfer, '#0ea5e9', 'Car A received Car B paint transfer color');
  assert.equal(carB.damageEvents[0].paintTransfer, '#e11d2a', 'Car B received Car A paint transfer color');

  // Pit stop service restores full wear, fuel, compound, and repairs damage
  carA.tireWear = [25, 22, 28, 24];
  carA.fuel = 12;
  performPitStopService(carA, null, { compound: 'hard', targetFuel: 70, repairDamage: true });
  assert.equal(carA.compound, 'hard');
  assert.equal(carA.tireWear[0], 100);
  assert.equal(carA.fuel, 70);
  assert.equal(carA.damage.engineHealth, 100);
});

test('Ghost interpolation and Replay Highlight auto-detection', () => {
  const spline = new TrackSpline(CIRCUITS[0]);
  const ghost = generateBenchmarkGhost(spline, 60);
  const sample = sampleGhostAtTime(ghost, 15);
  assert.ok(sample && Number.isFinite(sample.x));
  const delta = computeLiveDelta(ghost, sample.s, 14.5);
  assert.ok(delta < 0, 'Faster run shows negative green delta');

  const replay = new ReplayManager();
  for (let i = 0; i < 80; i++) {
    const t = i * 0.2;
    replay.recordFrame(t, [
      {
        id: 'p1', name: 'Player 1', isPlayer: true,
        pos: new THREE.Vector3(i, 0, 0), quat: new THREE.Quaternion(),
        steer: 0.2, wheelSpinAngle: 0.1, pitch: 0, roll: 0,
        rpm: 6500, gear: 3, speedKmh: 160, brake: 0, throttle: 1,
        wiperPhase: 0, slipDeg: i === 40 ? 24 : 2,
        rank: i >= 12 ? 1 : 2, lap: 1, s: i / 100, flameTimer: 0
      }
    ], 0.2);
  }
  const hls = replay.analyzeHighlights();
  assert.ok(hls.some((h) => h.type === 'overtake'), 'Detects overtake highlight');
  assert.ok(hls.some((h) => h.type === 'big-drift'), 'Detects big-drift highlight');
  assert.ok(hls.some((h) => h.type === 'finish'), 'Detects finish highlight');
});
