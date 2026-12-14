import * as THREE from 'three';
import { shortestDeltaS } from './trackBuilder.js';

export function stepAIControls(state, trackSpline, allCars, weather, dt = 0.016) {
  const speed = state.speedMps;
  const skill = state.aiSkill || 0.85;

  // Endurance fuel & tire pit management
  const minWear = Math.min(...state.tireWear);
  const fuelPct = state.fuel / Math.max(1, state.fuelCapacity);
  if ((minWear < 22 || fuelPct < 0.14) && state.pitState === 'none') {
    state.pitRequested = true;
    state.pitTargetFuel = state.fuelCapacity;
    state.pitTargetCompound = weather.surface === 'snow' ? 'snow' : weather.surface === 'wet' ? 'wet' : 'medium';
  }
  if (fuelPct < 0.25 && state.engineMap > 1) {
    state.engineMap = 1;
  } else if (fuelPct > 0.55 && state.engineMap !== 2) {
    state.engineMap = 2;
  }

  // Lookahead distance scales with speed
  const lookDist = Math.max(18, Math.min(48, 14 + speed * 0.55));
  const dsLook = lookDist / trackSpline.totalLength;
  const targetFrame = trackSpline.sampleAtS(state.s + dsLook);

  // Target lateral offset: optimal racing line or pit lane when pitting
  let targetLat = trackSpline.getOptimalLateralMeters(state.s + dsLook);
  const pitSide = trackSpline.circuit.pitSide || 1;
  if (state.pitRequested && targetFrame.isPitZone) {
    targetLat = (targetFrame.width * 0.5 + 6.0) * pitSide;
  } else {
    // Overtaking lane avoidance around nearby slower cars ahead
    let avoid = 0;
    for (const other of allCars) {
      if (other.id === state.id) continue;
      const dsAhead = shortestDeltaS(state.s, other.s);
      if (dsAhead > 0.002 && dsAhead < 0.032) {
        const dLat = Math.abs(other.lateral - targetLat);
        if (dLat < 3.4) {
          avoid = other.lateral >= 0 ? -3.6 : 3.6;
          break;
        }
      }
    }
    state.aiAvoidOffset = state.aiAvoidOffset * 0.92 + avoid * 0.08;
    const maxLat = targetFrame.width * 0.42;
    targetLat = Math.max(-maxLat, Math.min(maxLat, targetLat + state.aiAvoidOffset));
  }

  const targetWorld = targetFrame.pos
    .clone()
    .addScaledVector(targetFrame.right, targetLat);

  const toTarget = new THREE.Vector3().subVectors(targetWorld, state.pos);
  const localRight = toTarget.dot(state.right);
  const localFwd = toTarget.dot(state.forward);
  const angleErr = Math.atan2(-localRight, Math.max(2, localFwd)); // + = target is left

  const steer = Math.max(-1, Math.min(1, angleErr * 2.15));

  // Speed planning from upcoming curvature across 3 lookahead horizons
  const k1 = Math.abs(trackSpline.sampleAtS(state.s + 26 / trackSpline.totalLength).curvature);
  const k2 = Math.abs(trackSpline.sampleAtS(state.s + 68 / trackSpline.totalLength).curvature);
  const k3 = Math.abs(trackSpline.sampleAtS(state.s + 115 / trackSpline.totalLength).curvature);
  const maxK = Math.max(k1, k2 * 0.92, k3 * 0.8);

  const weatherScale = weather.surface === 'snow' ? 0.68 : weather.surface === 'wet' ? 0.80 : 1.0;
  const gripSpeedScale = Math.sqrt(Math.max(0.5, state.spec.grip)) * weatherScale * (0.78 + skill * 0.25);

  let targetSpeedMps = 135;
  if (maxK > 0.0012) {
    targetSpeedMps = Math.sqrt((12.8 * gripSpeedScale * gripSpeedScale) / maxK);
  }
  if (state.inPitLane) {
    targetSpeedMps = Math.min(targetSpeedMps, 21.0);
  }

  let throttle = 1.0;
  let brake = 0.0;
  const speedDiff = speed - targetSpeedMps;
  if (speedDiff > 3.5) {
    throttle = 0.0;
    brake = Math.min(1.0, speedDiff / 14.0);
  } else if (speedDiff > -1.0) {
    throttle = Math.max(0.2, 1.0 - (speedDiff + 1.0) / 5.5);
  }

  // Slight throttle lift if cornering hard
  if (Math.abs(steer) > 0.62 && speed > 30) {
    throttle *= 0.72;
  }

  return { throttle, brake, steer, handbrake: false };
}
