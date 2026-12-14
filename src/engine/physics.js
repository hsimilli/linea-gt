import * as THREE from 'three';
import { TIRE_COMPOUNDS } from '../data/cars.js';
import { DamageSystem } from './damage.js';

export const ENGINE_MAPS = {
  1: { id: 1, name: 'ECO', powerMult: 0.88, fuelMult: 0.74 },
  2: { id: 2, name: 'BAL', powerMult: 1.0, fuelMult: 1.0 },
  3: { id: 3, name: 'PWR', powerMult: 1.10, fuelMult: 1.32 }
};

export function createCarState({
  id,
  name,
  spec,
  customization = {},
  startPos,
  startTangent,
  startUp,
  startRight,
  startS = 0,
  compound = 'medium',
  enduranceRules = {},
  isPlayer = false,
  playerIndex = 0,
  isAI = false,
  aiSkill = 0.85
}) {
  const yaw = Math.atan2(-startTangent.x, -startTangent.z);
  const state = {
    id,
    name,
    spec,
    customization,
    primaryColor: customization.primaryColor || spec.defaultColor || '#c81d25',
    isPlayer,
    playerIndex,
    isAI,
    aiSkill,

    pos: startPos.clone(),
    vel: new THREE.Vector3(),
    yaw,
    yawRate: 0,
    pitch: 0,
    roll: 0,
    quat: new THREE.Quaternion(),
    forward: startTangent.clone().normalize(),
    right: startRight ? startRight.clone().normalize() : new THREE.Vector3(1, 0, 0),
    up: startUp ? startUp.clone().normalize() : new THREE.Vector3(0, 1, 0),

    gear: 1,
    rpm: spec.idleRpm || 950,
    shiftCooldown: 0,
    speedMps: 0,
    speedKmh: 0,
    throttle: 0,
    brake: 0,
    steer: 0,
    handbrake: false,
    slipRatio: 0,
    slipDeg: 0,
    latG: 0,
    lonG: 0,
    draftBonus: 0,
    wheelSpinAngle: 0,

    // Fuel & Engine mapping
    engineMap: 2,
    fuel: spec.fuelCapacityL || 70,
    fuelCapacity: spec.fuelCapacityL || 70,
    fuelBurnPerSec: 0,
    tireWearMult: enduranceRules.tireWearMult ?? 1.0,
    fuelBurnMult: enduranceRules.fuelBurnMult ?? 1.0,
    damageMode: enduranceRules.damageMode || 'standard',

    // Tires (FL, FR, RL, RR)
    compound,
    tireWear: [100, 100, 100, 100],
    tireTemps: [68, 68, 68, 68],

    // Damage
    damage: { front: 0, rear: 0, left: 0, right: 0, engineHealth: 100, aeroHealth: 100, suspHealth: 100 },
    damageEvents: [],

    // Track progress & Lap timing
    s: startS,
    prevS: startS,
    trackIdx: 0,
    lateral: 0,
    onTrack: true,
    onCurb: false,
    inPitLane: false,
    pitRequested: false,
    pitState: 'none', // 'none' | 'entering' | 'in_box' | 'servicing'
    pitTimer: 0,
    pitStopsCompleted: 0,
    pitTargetCompound: compound,
    pitTargetFuel: spec.fuelCapacityL || 70,
    pitRepairDamage: true,

    lap: 1,
    totalProgress: startS > 0.5 ? startS - 1 : startS, // Negative behind start line at grid launch
    lapStartTime: 0,
    currentLapTime: 0,
    lastLapTime: null,
    bestLapTime: null,
    lapTimes: [],
    offTrackSeconds: 0,
    finished: false,
    finishTime: null,
    rank: 1,

    // Drift mode tracking
    driftScore: 0,
    driftCombo: 1,
    driftCurrentPts: 0,
    driftTimer: 0,

    // AI / Visual helpers
    aiAvoidOffset: 0,
    flameTimer: 0,
    wiperPhase: 0,
    wipersOn: false
  };

  syncQuaternion(state);
  return state;
}

export function syncQuaternion(state) {
  // Construct right-handed basis where -Z = forward, +X = right, +Y = up
  const zAxis = state.forward.clone().negate().normalize();
  const xAxis = new THREE.Vector3().crossVectors(state.up, zAxis).normalize();
  const yAxis = new THREE.Vector3().crossVectors(zAxis, xAxis).normalize();
  const mat = new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis);
  state.quat.setFromRotationMatrix(mat);
}

function engineTorqueFactor(rpmNorm) {
  // Smooth realistic NA / turbo torque curve across 0.1..1.05 RPM
  const x = Math.max(0.08, Math.min(1.05, rpmNorm));
  if (x < 0.72) {
    return 0.64 + 0.36 * Math.sin((x / 0.72) * (Math.PI * 0.5));
  }
  return Math.max(0.76, 1.0 - (x - 0.72) * 0.65);
}

export function stepCarPhysics(state, controls, trackSpline, weather, dt, options = {}) {
  const safeDt = Math.min(0.05, Math.max(0.001, dt));
  const simTime = options.simTime || 0;
  const spec = state.spec;
  const mapCfg = ENGINE_MAPS[state.engineMap] || ENGINE_MAPS[2];

  state.throttle = Math.max(0, Math.min(1, controls.throttle || 0));
  state.brake = Math.max(0, Math.min(1, controls.brake || 0));
  state.steer = Math.max(-1, Math.min(1, controls.steer || 0));
  state.handbrake = !!controls.handbrake;

  // Project onto track
  const proj = trackSpline.projectPosition(state.pos, state.trackIdx);
  state.trackIdx = proj.idx;
  state.prevS = state.s;
  state.s = proj.s;
  state.lateral = proj.lateral;
  state.onTrack = proj.onTrack;
  state.onCurb = proj.onCurb;
  state.inPitLane = proj.inPitLane;

  // Track progress wrapping across S/F line (s = 0)
  let ds = state.s - state.prevS;
  if (ds < -0.5) ds += 1;
  if (ds > 0.5) ds -= 1;
  const prevTotal = state.totalProgress;
  state.totalProgress += ds;

  const crossedLineForward = Math.floor(prevTotal) < Math.floor(state.totalProgress) && state.totalProgress >= 1;
  if (crossedLineForward && !state.finished) {
    const lapTime = simTime - state.lapStartTime;
    if (lapTime > 4.0) {
      state.lastLapTime = lapTime;
      state.lapTimes.push(lapTime);
      if (!state.bestLapTime || lapTime < state.bestLapTime) {
        state.bestLapTime = lapTime;
      }
      state.lapStartTime = simTime;
    }
    state.lap += 1;
  }
  state.currentLapTime = Math.max(0, simTime - state.lapStartTime);

  if (!state.onTrack && state.speedKmh > 25) {
    state.offTrackSeconds += safeDt;
  }

  // Align car orientation onto local road normal (handles hills and 28-deg oval banking!)
  const roadUp = proj.frame.up;
  const flatFwd = new THREE.Vector3(-Math.sin(state.yaw), 0, -Math.cos(state.yaw));
  const fwdOnRoad = flatFwd.clone().addScaledVector(roadUp, -flatFwd.dot(roadUp));
  if (fwdOnRoad.lengthSq() > 1e-6) fwdOnRoad.normalize();
  else fwdOnRoad.copy(proj.frame.tangent);
  state.forward.copy(fwdOnRoad);
  state.up.copy(roadUp);
  state.right.crossVectors(state.forward, state.up).normalize();

  // Snap car height gracefully onto road surface
  const roadElevation = proj.frame.pos.y + (state.pos.x - proj.frame.pos.x) * 0;
  const heightDiff = proj.heightAboveRoad;
  state.pos.addScaledVector(roadUp, -heightDiff * Math.min(1, safeDt * 18));

  // Decompose velocity into car frame
  let vFwd = state.vel.dot(state.forward);
  let vLat = state.vel.dot(state.right);
  const absSpeed = Math.hypot(vFwd, vLat);
  state.speedMps = absSpeed;
  state.speedKmh = absSpeed * 3.6;

  // Pit stop servicing pause override
  if (state.pitState === 'servicing') {
    state.vel.set(0, 0, 0);
    state.speedMps = 0;
    state.speedKmh = 0;
    state.rpm = spec.idleRpm || 950;
    syncQuaternion(state);
    return proj;
  }

  // Compute Tire Grip based on Compound, Surface, Wear, Temperature
  const comp = TIRE_COMPOUNDS[state.compound] || TIRE_COMPOUNDS.medium;
  const surf = weather.surface || 'dry';
  let surfaceGrip = surf === 'snow' ? comp.snowGrip : surf === 'wet' ? comp.wetGrip : comp.dryGrip;
  if (!state.onTrack) surfaceGrip *= surf === 'snow' ? 0.65 : 0.68;
  else if (state.onCurb) surfaceGrip *= 0.94;

  const avgWear = (state.tireWear[0] + state.tireWear[1] + state.tireWear[2] + state.tireWear[3]) * 0.25;
  const wearFactor = 0.56 + 0.44 * (avgWear / 100);
  const avgTemp = (state.tireTemps[0] + state.tireTemps[1] + state.tireTemps[2] + state.tireTemps[3]) * 0.25;
  let tempFactor = 1.0;
  if (avgTemp < comp.optTempMin) {
    tempFactor = 0.9 + 0.1 * Math.max(0, (avgTemp - 20) / Math.max(10, comp.optTempMin - 20));
  } else if (avgTemp > comp.optTempMax) {
    tempFactor = Math.max(0.84, 1.0 - (avgTemp - comp.optTempMax) * 0.004);
  }

  const suspMult = 0.72 + 0.28 * ((state.damage?.suspHealth ?? 100) / 100);
  const totalGrip = spec.grip * surfaceGrip * wearFactor * tempFactor * suspMult;

  // Aerodynamics: Downforce & Drag (with Slipstream Drafting)
  const q = 0.5 * 1.225 * absSpeed * absSpeed;
  const aeroHealth = 0.65 + 0.35 * ((state.damage?.aeroHealth ?? 100) / 100);
  const dfFront = q * (spec.downforceF * 0.011) * aeroHealth;
  const dfRear = q * (spec.downforceR * 0.011) * aeroHealth;
  const totalVerticalLoad = spec.mass * 9.81 + dfFront + dfRear;

  const dragMult = Math.max(0.72, 1.0 - state.draftBonus);
  const fDrag = q * spec.dragCoeff * spec.frontalArea * dragMult * Math.sign(vFwd);
  const fRolling = (state.onTrack ? 140 : 480) * Math.sign(vFwd);
  const fGravityFwd = -spec.mass * 9.81 * state.forward.y;

  // Gearbox & Engine RPM
  if (state.shiftCooldown > 0) state.shiftCooldown = Math.max(0, state.shiftCooldown - safeDt);
  const ratios = spec.gearRatios;
  const wheelRad = spec.wheelRadius || 0.34;
  const idleRpm = spec.idleRpm || 950;
  const maxRpm = spec.maxRpm || 8500;
  const redlineRpm = spec.redlineRpm || 8000;

  if (options.autoShift !== false) {
    if (vFwd < 1.2 && state.brake > 0.35 && state.throttle < 0.1) {
      state.gear = 0; // Reverse
    } else if (state.gear === 0 && state.throttle > 0.25 && vFwd > -2.0) {
      state.gear = 1;
    }
  } else {
    if (controls.shiftUp && state.gear < ratios.length) {
      state.gear += 1;
      state.shiftCooldown = spec.shiftTime || 0.14;
      state.flameTimer = 0.12;
    }
    if (controls.shiftDown && state.gear > 0) {
      state.gear -= 1;
      state.shiftCooldown = spec.shiftTime || 0.14;
    }
  }

  const activeRatio = state.gear === 0 ? -3.1 : (ratios[Math.max(0, state.gear - 1)] || ratios[0]);
  const totalRatio = Math.abs(activeRatio) * spec.finalDrive;
  const wheelRps = Math.max(0, Math.abs(vFwd) / (2 * Math.PI * wheelRad));
  const coupledRpm = wheelRps * 60 * totalRatio;
  const targetRpm = Math.max(
    idleRpm + state.throttle * 1900,
    Math.min(maxRpm, coupledRpm * (1 + state.throttle * 0.04))
  );
  state.rpm = state.rpm + (targetRpm - state.rpm) * Math.min(1, safeDt * 18);

  if (options.autoShift !== false && state.gear >= 1 && state.shiftCooldown <= 0) {
    if (state.rpm > redlineRpm && state.gear < ratios.length && state.throttle > 0.2) {
      state.gear += 1;
      state.shiftCooldown = spec.shiftTime || 0.14;
      state.flameTimer = 0.14;
      if (options.onShift) options.onShift(state);
    } else if (state.rpm < maxRpm * 0.44 && state.gear > 1) {
      state.gear -= 1;
      state.shiftCooldown = (spec.shiftTime || 0.14) * 0.8;
    }
  }
  if (state.flameTimer > 0) state.flameTimer = Math.max(0, state.flameTimer - safeDt);

  // Peak torque in N*m from HP & peak RPM
  const peakPowerWatts = spec.peakPowerHp * 745.7;
  const peakTorqueNm = peakPowerWatts / ((maxRpm * 0.78 * 2 * Math.PI) / 60);
  const engineHealth = 0.55 + 0.45 * ((state.damage?.engineHealth ?? 100) / 100);
  const curTorque = peakTorqueNm * engineTorqueFactor(state.rpm / maxRpm) * mapCfg.powerMult * engineHealth;

  let fDrive = 0;
  if (state.gear === 0 && state.brake > 0.05) {
    fDrive = -curTorque * totalRatio * 0.7 / wheelRad * state.brake;
  } else if (state.shiftCooldown <= 0 && state.gear >= 1) {
    fDrive = (curTorque * totalRatio * 0.88 / wheelRad) * state.throttle;
  }

  // Pit lane speed limiter (80 km/h) or empty fuel limp mode (60 km/h)
  if (state.inPitLane && state.speedKmh > 80) {
    fDrive = Math.min(0, fDrive);
    vFwd *= 1 - Math.min(0.5, safeDt * 3.5);
  } else if (state.fuel <= 0 && state.speedKmh > 60) {
    fDrive = Math.min(0, fDrive);
  }

  // Braking & Brake Balance (frontBias 0.35..0.75)
  const biasF = (spec.brakeBalance || 56) / 100;
  const biasR = 1 - biasF;
  const brakeActive = state.gear > 0 ? state.brake : 0;
  const absScale = options.abs !== false ? 1.0 : 0.92;
  const maxLongGrip = totalVerticalLoad * totalGrip * 1.08;
  let fBrake = 0;
  if (brakeActive > 0.01 && Math.abs(vFwd) > 0.4) {
    fBrake = Math.min(maxLongGrip, spec.brakeForce * brakeActive * absScale) * -Math.sign(vFwd);
  } else if (state.handbrake && Math.abs(vFwd) > 0.5) {
    fBrake = spec.brakeForce * 0.45 * -Math.sign(vFwd);
  }

  // Traction Control limiting wheelspin on wet/snow
  if (options.tc !== false && fDrive > maxLongGrip * 1.02) {
    fDrive = maxLongGrip * 1.02;
  }

  // Total Longitudinal Acceleration
  const engineBraking = state.throttle < 0.05 && vFwd > 2 ? -280 : 0;
  const fLong = fDrive + fBrake + engineBraking - fDrag - fRolling + fGravityFwd;
  const aLong = fLong / spec.mass;
  const nextVFwd = vFwd + aLong * safeDt;

  // Lateral Steering & Cornering Dynamics
  const maxSteerRad = 0.44;
  const steerAngle = state.steer * maxSteerRad;
  // Brake balance shifts cornering yaw character (front-heavy = mild understeer, rear-heavy = sharper rotation)
  const brakeYawMod = brakeActive > 0.1
    ? 1.0 + (0.56 - biasF) * 1.25 * brakeActive
    : 1.0;

  const wheelbase = spec.wheelbase || 2.64;
  const targetYawRate = Math.abs(nextVFwd) > 0.8
    ? (nextVFwd / wheelbase) * Math.tan(steerAngle) * brakeYawMod
    : 0;

  // Limit yaw rate by tire lateral capacity so car understeers naturally past adhesion limit
  const maxLatAccel = (totalVerticalLoad / spec.mass) * 9.81 * totalGrip * 1.12;
  const gripYawCap = Math.abs(nextVFwd) > 2.0 ? (maxLatAccel / Math.max(4, Math.abs(nextVFwd))) : 3.5;

  let effectiveYawRate = targetYawRate;
  if (Math.abs(effectiveYawRate) > gripYawCap) {
    effectiveYawRate = Math.sign(effectiveYawRate) * (gripYawCap + (Math.abs(effectiveYawRate) - gripYawCap) * 0.25);
  }
  if (state.handbrake && Math.abs(nextVFwd) > 6) {
    effectiveYawRate *= 1.45;
  }

  state.yawRate = state.yawRate + (effectiveYawRate - state.yawRate) * Math.min(1, safeDt * 12);
  state.yaw += state.yawRate * safeDt;

  // Recompute forward/right after yaw update
  const newFlatFwd = new THREE.Vector3(-Math.sin(state.yaw), 0, -Math.cos(state.yaw));
  const newFwdOnRoad = newFlatFwd.clone().addScaledVector(roadUp, -newFlatFwd.dot(roadUp));
  if (newFwdOnRoad.lengthSq() > 1e-6) newFwdOnRoad.normalize();
  state.forward.copy(newFwdOnRoad);
  state.right.crossVectors(state.forward, state.up).normalize();

  // Lateral tire friction damping (lower during handbrake or low grip = controlled oversteer/drift!)
  const latGripDamping = state.handbrake
    ? 2.2
    : Math.max(3.2, 11.2 * totalGrip * (state.onTrack ? 1.0 : 0.65));

  // Centripetal residual + lateral banking gravity
  const centrifugal = -nextVFwd * state.yawRate * 0.28;
  const bankGravLat = -9.81 * state.right.y;
  let nextVLat = vLat + (centrifugal + bankGravLat) * safeDt;
  nextVLat *= Math.exp(-latGripDamping * safeDt);

  // Reassemble world velocity
  state.vel.copy(state.forward).multiplyScalar(nextVFwd).addScaledVector(state.right, nextVLat);
  state.pos.addScaledVector(state.vel, safeDt);

  // Wall collision check & bounce + damage
  if (proj.hitWall) {
    const pushIn = Math.abs(state.lateral) - proj.wallDist;
    state.pos.addScaledVector(proj.wallNormal, pushIn + 0.05);
    const intoWall = state.vel.dot(proj.wallNormal);
    if (intoWall < 0) {
      const impactSpeed = -intoWall;
      state.vel.addScaledVector(proj.wallNormal, -intoWall * 1.32);
      state.vel.multiplyScalar(0.84);

      if (impactSpeed > 1.8) {
        const localHit = new THREE.Vector3(
          state.lateral > 0 ? 0.9 : -0.9,
          0.45,
          nextVFwd > 15 ? -1.4 : 0
        );
        const localNorm = new THREE.Vector3(state.lateral > 0 ? -1 : 1, 0, 0);
        const evt = DamageSystem.applyImpact(
          state,
          options.carVisual || null,
          localHit,
          localNorm,
          impactSpeed,
          null,
          simTime
        );
        if (evt && options.onImpact) options.onImpact(state, evt);
      }
    }
  }

  // Telemetry values: Slip, G-forces, Pitch, Roll, Wheel Spin
  const slipRad = Math.atan2(nextVLat, Math.abs(nextVFwd) + 1.5);
  state.slipDeg = (slipRad * 180) / Math.PI;
  state.slipRatio = Math.min(1.5, Math.abs(nextVLat) / Math.max(4, absSpeed * 0.45) + (state.handbrake ? 0.45 : 0));

  state.lonG = aLong / 9.81;
  state.latG = (nextVFwd * state.yawRate) / 9.81;

  const targetPitch = Math.max(-0.045, Math.min(0.045, -state.lonG * 0.022));
  const targetRoll = Math.max(-0.065, Math.min(0.065, state.latG * 0.026 * (1.2 - (spec.stiffness || 55) / 160)));
  state.pitch = state.pitch + (targetPitch - state.pitch) * Math.min(1, safeDt * 10);
  state.roll = state.roll + (targetRoll - state.roll) * Math.min(1, safeDt * 10);
  state.wheelSpinAngle = (nextVFwd / wheelRad) * safeDt;

  // Drift Attack scoring
  if (Math.abs(state.slipDeg) > 10 && state.speedKmh > 40 && state.onTrack) {
    const rate = (Math.abs(state.slipDeg) * (state.speedKmh / 60)) * 12;
    state.driftCurrentPts += rate * safeDt;
    state.driftTimer = 1.4;
    state.driftCombo = Math.min(5, 1 + Math.floor(state.driftCurrentPts / 600));
  } else if (state.driftTimer > 0) {
    state.driftTimer -= safeDt;
    if (state.driftTimer <= 0 && state.driftCurrentPts > 0) {
      state.driftScore += Math.round(state.driftCurrentPts * state.driftCombo);
      state.driftCurrentPts = 0;
      state.driftCombo = 1;
    }
  }

  // Update Tire Wear & Temps
  const loadRatio = 1 + Math.abs(state.latG) * 0.35 + Math.abs(state.lonG) * 0.25;
  const wearDelta = comp.wearRate * state.tireWearMult * (0.018 + state.slipRatio * 0.095) * (absSpeed / 50) * safeDt;
  const ambientTemp = surf === 'snow' ? 18 : surf === 'wet' ? 34 : 52;
  const heatRate = (absSpeed * 0.08 + state.slipRatio * 24 + brakeActive * 8) * safeDt;
  const coolRate = (avgTemp - ambientTemp) * 0.035 * safeDt;

  for (let w = 0; w < 4; w++) {
    const axleBias = w < 2 ? (0.95 + biasF * 0.2) : (0.95 + biasR * 0.2);
    state.tireWear[w] = Math.max(0, state.tireWear[w] - wearDelta * axleBias * loadRatio);
    state.tireTemps[w] = Math.max(15, Math.min(138, state.tireTemps[w] + heatRate * axleBias - coolRate));
  }

  // Fuel Burn
  const baseFuelRate = (spec.peakPowerHp / 350) * 0.042;
  const burnPerSec = baseFuelRate * (0.18 + 0.82 * state.throttle) * (0.4 + 0.6 * (state.rpm / maxRpm)) * mapCfg.fuelMult * state.fuelBurnMult;
  state.fuelBurnPerSec = burnPerSec;
  state.fuel = Math.max(0, state.fuel - burnPerSec * safeDt);

  // Wipers phase update
  if (weather.rainIntensity > 0.05 || state.wipersOn) {
    state.wiperPhase = (state.wiperPhase + safeDt * (2.6 + weather.rainIntensity * 2.2)) % (Math.PI * 2);
  }

  syncQuaternion(state);
  return proj;
}

export function resolveCarCollisions(states, visualsMap, simTime = 0, onImpact = null) {
  // Update slipstream drafting + pairwise car-to-car collision
  for (const s of states) s.draftBonus = 0;

  const minRadius = 2.05;
  for (let i = 0; i < states.length; i++) {
    const a = states[i];
    for (let j = i + 1; j < states.length; j++) {
      const b = states[j];
      const delta = new THREE.Vector3().subVectors(b.pos, a.pos);
      const dist = delta.length();

      // Slipstream drafting check (4m..36m behind)
      if (dist > 4 && dist < 36) {
        const dirAB = delta.clone().divideScalar(dist);
        const dotA = a.forward.dot(dirAB); // Positive if B is ahead of A
        const dotB = b.forward.dot(dirAB); // Negative if A is ahead of B
        if (dotA > 0.94 && b.speedMps > 20) {
          a.draftBonus = Math.max(a.draftBonus, 0.24 * (1 - (dist - 4) / 32));
        }
        if (dotB < -0.94 && a.speedMps > 20) {
          b.draftBonus = Math.max(b.draftBonus, 0.24 * (1 - (dist - 4) / 32));
        }
      }

      if (dist < minRadius && dist > 1e-4) {
        const normal = delta.divideScalar(dist);
        const overlap = minRadius - dist;
        a.pos.addScaledVector(normal, -overlap * 0.5);
        b.pos.addScaledVector(normal, overlap * 0.5);

        const relVel = new THREE.Vector3().subVectors(a.vel, b.vel);
        const sepVel = relVel.dot(normal);
        if (sepVel > 0) {
          const jImpulse = sepVel * 0.72;
          a.vel.addScaledVector(normal, -jImpulse);
          b.vel.addScaledVector(normal, jImpulse);

          if (sepVel > 1.4) {
            const localA = new THREE.Vector3(normal.dot(a.right), 0.45, -normal.dot(a.forward));
            const localB = new THREE.Vector3(-normal.dot(b.right), 0.45, normal.dot(b.forward));
            const normA = new THREE.Vector3(-normal.dot(a.right), 0, normal.dot(a.forward)).normalize();
            const normB = new THREE.Vector3(normal.dot(b.right), 0, -normal.dot(b.forward)).normalize();

            const evA = DamageSystem.applyImpact(
              a, visualsMap ? visualsMap.get(a.id) : null,
              localA, normA, sepVel, b.primaryColor, simTime
            );
            const evB = DamageSystem.applyImpact(
              b, visualsMap ? visualsMap.get(b.id) : null,
              localB, normB, sepVel, a.primaryColor, simTime
            );
            if (onImpact && (evA || evB)) onImpact(a, b, sepVel);
          }
        }
      }
    }
  }
}

export function performPitStopService(state, carVisual, options = {}) {
  const compound = options.compound || state.pitTargetCompound || state.compound;
  const targetFuel = options.targetFuel ?? state.pitTargetFuel ?? state.fuelCapacity;
  const repair = options.repairDamage ?? state.pitRepairDamage ?? true;

  state.compound = compound;
  state.tireWear = [100, 100, 100, 100];
  state.tireTemps = [76, 76, 76, 76];
  state.fuel = Math.min(state.fuelCapacity, Math.max(state.fuel, targetFuel));
  if (repair) {
    DamageSystem.repairCar(state, carVisual);
  }
  state.pitStopsCompleted += 1;
  state.pitRequested = false;
  state.pitState = 'none';
}
