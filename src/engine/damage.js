export class DamageSystem {
  static classifyZone(localX, localZ) {
    if (localZ < -0.95) return 'front';
    if (localZ > 0.95) return 'rear';
    if (localX < 0) return 'left';
    return 'right';
  }

  static applyImpact(carState, carVisual, localPoint, localNormal, impulse, otherCarColor = null, simTime = 0) {
    if (!carState || impulse < 1.2) return null;

    const severity = Math.min(1.0, (impulse - 1.2) / 18.0);
    const zone = DamageSystem.classifyZone(localPoint.x, localPoint.z);

    // Update mechanical health metrics (0..100)
    if (!carState.damage) {
      carState.damage = { front: 0, rear: 0, left: 0, right: 0, engineHealth: 100, aeroHealth: 100, suspHealth: 100 };
    }
    const dmg = carState.damage;
    const modeScale = carState.damageMode === 'cosmetic' ? 0.15 : carState.damageMode === 'standard' ? 0.55 : 1.0;

    dmg[zone] = Math.min(100, (dmg[zone] || 0) + severity * 42);
    if (zone === 'front') {
      dmg.engineHealth = Math.max(35, dmg.engineHealth - severity * 26 * modeScale);
      dmg.aeroHealth = Math.max(40, dmg.aeroHealth - severity * 30 * modeScale);
    } else if (zone === 'rear') {
      dmg.aeroHealth = Math.max(40, dmg.aeroHealth - severity * 28 * modeScale);
    } else {
      dmg.suspHealth = Math.max(45, dmg.suspHealth - severity * 22 * modeScale);
    }

    const event = {
      time: simTime,
      zone,
      severity,
      paintTransfer: otherCarColor || null
    };
    if (carState.damageEvents) {
      carState.damageEvents.push(event);
    }

    // Visual mesh deformation + canvas scratches + paint transfer
    if (carVisual && !carVisual.isGhost) {
      DamageSystem._deformVisual(carVisual, zone, localPoint, localNormal, severity, otherCarColor, dmg.front);
    }
    return event;
  }

  static _deformVisual(carVisual, zone, localPoint, localNormal, severity, otherCarColor, frontDmgPct) {
    const pushDepth = 0.045 + severity * 0.22;
    const radius = 0.65 + severity * 0.75;

    for (const mesh of carVisual.deformableMeshes) {
      const mZone = mesh.userData.zone;
      const matches = (mZone === 'all') || (mZone === zone) || (zone === 'front' && mZone === 'hood') || (zone === 'left' && mZone === 'hood');
      if (!matches) continue;

      const posAttr = mesh.geometry.attributes.position;
      const restPos = mesh.userData.restPos;
      const count = posAttr.count;
      const mp = mesh.position;

      for (let i = 0; i < count; i++) {
        const vx = posAttr.getX(i);
        const vy = posAttr.getY(i);
        const vz = posAttr.getZ(i);

        // Approximate world-in-car coordinates
        const cx = vx + mp.x;
        const cy = vy + mp.y;
        const cz = vz + mp.z;

        const dx = cx - localPoint.x;
        const dy = cy - localPoint.y;
        const dz = cz - localPoint.z;
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);

        if (dist < radius) {
          const falloff = Math.pow(1 - dist / radius, 1.5);
          const crease = Math.sin(i * 1.73) * 0.22 + 0.88;
          const amount = pushDepth * falloff * crease;

          let nx = vx + localNormal.x * amount;
          let ny = vy + localNormal.y * amount * 0.35 + falloff * 0.025;
          let nz = vz + localNormal.z * amount;

          // Clamp max deformation displacement from restPos so panels never turn inside-out or clip cockpit camera
          const rx = restPos[i * 3];
          const ry = restPos[i * 3 + 1];
          const rz = restPos[i * 3 + 2];
          const totalShift = Math.hypot(nx - rx, ny - ry, nz - rz);
          const maxShift = 0.24;
          if (totalShift > maxShift) {
            const k = maxShift / totalShift;
            nx = rx + (nx - rx) * k;
            ny = ry + (ny - ry) * k;
            nz = rz + (nz - rz) * k;
          }
          posAttr.setXYZ(i, nx, ny, nz);
        }
      }
      posAttr.needsUpdate = true;
      mesh.geometry.computeVertexNormals();
    }

    // Paint Scratches & Opponent Paint Transfer onto damageCanvas
    const ctx = carVisual.damageCtx;
    const cx = zone === 'left' ? 110 : zone === 'right' ? 402 : 256;
    const cy = zone === 'front' ? 115 : zone === 'rear' ? 405 : 256;
    const jitter = () => (Math.random() - 0.5) * 90;

    // Metallic primer & dark scrape scratches
    ctx.strokeStyle = 'rgba(205, 212, 222, 0.78)';
    ctx.lineWidth = 2 + severity * 3.5;
    for (let s = 0; s < 7; s++) {
      ctx.beginPath();
      const sx = cx + jitter();
      const sy = cy + jitter();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + (Math.random() - 0.5) * 85, sy + (Math.random() - 0.5) * 55);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(20, 22, 26, 0.72)';
    ctx.lineWidth = 1.5 + severity * 2;
    for (let s = 0; s < 5; s++) {
      ctx.beginPath();
      const sx = cx + jitter();
      const sy = cy + jitter();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + (Math.random() - 0.5) * 75, sy + (Math.random() - 0.5) * 40);
      ctx.stroke();
    }

    // Car-to-Car Paint Transfer Streaks!
    if (otherCarColor) {
      ctx.strokeStyle = otherCarColor;
      ctx.globalAlpha = 0.65 + severity * 0.28;
      ctx.lineWidth = 5 + severity * 9;
      for (let p = 0; p < 5; p++) {
        ctx.beginPath();
        const px = cx + jitter() * 0.7;
        const py = cy + jitter() * 0.7;
        ctx.moveTo(px, py);
        ctx.lineTo(px + (Math.random() - 0.5) * 110, py + (Math.random() - 0.5) * 45);
        ctx.stroke();
      }
      ctx.globalAlpha = 1.0;
    }

    if (carVisual.crackMat && frontDmgPct > 42) {
      carVisual.crackMat.opacity = Math.min(0.65, (frontDmgPct - 42) / 70);
      if (carVisual.crackMesh) carVisual.crackMesh.visible = true;
    }

    carVisual.compositeTexture();
  }

  static repairCar(carState, carVisual) {
    if (carState) {
      carState.damage = {
        front: 0, rear: 0, left: 0, right: 0,
        engineHealth: 100, aeroHealth: 100, suspHealth: 100
      };
    }
    if (carVisual && !carVisual.isGhost) {
      for (const mesh of carVisual.deformableMeshes) {
        const posAttr = mesh.geometry.attributes.position;
        const restPos = mesh.userData.restPos;
        posAttr.array.set(restPos);
        posAttr.needsUpdate = true;
        mesh.geometry.computeVertexNormals();
      }
      carVisual.damageCtx.clearRect(0, 0, 512, 512);
      if (carVisual.crackMat) carVisual.crackMat.opacity = 0;
      if (carVisual.crackMesh) carVisual.crackMesh.visible = false;
      carVisual.compositeTexture();
    }
  }
}
