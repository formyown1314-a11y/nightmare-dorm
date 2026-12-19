// Smart AI controllers for AI Students (and disconnected human takeover) and AI Hunter.
const C = require('../shared/constants');
const M = require('../shared/map');

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

// Compute priority score for building placement inside a room (closer to door is better for turrets)
function pickBestBuildTile(room, preferNearDoor) {
  let best = null;
  let bestScore = preferNearDoor ? Infinity : -Infinity;
  for (const t of room.def.buildableTiles) {
    const key = `${t.x},${t.y}`;
    if (room.buildings[key]) continue;
    const d = dist(t.x, t.y, room.def.doorX, room.def.doorY);
    if (preferNearDoor) {
      if (d < bestScore) {
        bestScore = d;
        best = t;
      }
    } else {
      if (d > bestScore) {
        bestScore = d;
        best = t;
      }
    }
  }
  return best;
}

function updateStudentAI(engine, student, dt) {
  if (!student.alive) return;

  // Phase 1: Claim a bed if not yet in bed
  if (!student.inBed) {
    // Pick target room if none or already taken
    let targetRoom = student.aiTargetRoomId !== null ? engine.rooms[student.aiTargetRoomId] : null;
    if (!targetRoom || (targetRoom.ownerId && targetRoom.ownerId !== student.id)) {
      const freeRooms = engine.rooms.filter((r) => !r.ownerId && !r.doorBroken);
      if (freeRooms.length === 0) return;
      const targetedIds = new Set(
        engine.students
          .filter((s) => s.id !== student.id && s.alive && !s.inBed && s.aiTargetRoomId !== null)
          .map((s) => s.aiTargetRoomId)
      );
      const uncontested = freeRooms.filter((r) => !targetedIds.has(r.id));
      const pool = uncontested.length > 0 ? uncontested : freeRooms;
      // Pick closest available room from pool
      pool.sort((a, b) => {
        const da = dist(student.x, student.y, a.def.bedX + 0.5, a.def.bedY + 0.5);
        const db = dist(student.x, student.y, b.def.bedX + 0.5, b.def.bedY + 0.5);
        return da - db;
      });
      targetRoom = pool[0];
      student.aiTargetRoomId = targetRoom.id;
      student.aiPath = null;
    }

    const goalX = targetRoom.def.bedX + 0.5;
    const goalY = targetRoom.def.bedY + 0.5;
    if (dist(student.x, student.y, goalX, goalY) < 0.75) {
      engine.claimRoomBed(student, targetRoom.id);
      return;
    }

    student.aiPathTimer = (student.aiPathTimer || 0) - dt;
    if (!student.aiPath || student.aiPath.length === 0 || student.aiPathTimer <= 0) {
      student.aiPath = M.findPath(
        engine.mapData,
        student.x,
        student.y,
        targetRoom.def.bedX,
        targetRoom.def.bedY,
        engine.getClosedDoorsSet(),
        'student'
      );
      student.aiPathTimer = 0.6;
    }

    if (student.aiPath && student.aiPath.length > 0) {
      const wp = student.aiPath[0];
      const dx = wp.x - student.x;
      const dy = wp.y - student.y;
      const d = Math.hypot(dx, dy);
      if (d < 0.2) {
        student.aiPath.shift();
      } else {
        engine.moveEntity(student, dx / d, dy / d, dt, 4.3, 'student');
      }
    }
    return;
  }

  // Phase 2: Lying in bed — manage dorm economy & defense
  student.aiThinkTimer = (student.aiThinkTimer || 0) - dt;
  if (student.aiThinkTimer > 0) return;
  student.aiThinkTimer = 0.7 + Math.random() * 0.5;

  const room = engine.rooms[student.roomId];
  if (!room || room.doorBroken) return;

  const underAttack = engine.now - room.lastHitTime < 3.5;
  const doorHpPct = room.doorHp / room.doorMaxHp;

  // Emergency repair if door is hurt
  if (underAttack && doorHpPct < 0.55) {
    engine.triggerEmergencyRepair(student);
  }

  // Count buildings
  const buildings = Object.values(room.buildings);
  const turrets = buildings.filter((b) => b.type === 'turret');
  const consoles = buildings.filter((b) => b.type === 'console');
  const repairs = buildings.filter((b) => b.type === 'repair');
  const atms = buildings.filter((b) => b.type === 'atm');
  const fridges = buildings.filter((b) => b.type === 'fridge');

  // 1. If under attack and door low or no turret, prioritize defense!
  if (underAttack) {
    if (turrets.length < 2) {
      const tile = pickBestBuildTile(room, true);
      if (tile && engine.tryBuild(student, tile.x, tile.y, 'turret')) return;
    }
    if (doorHpPct < 0.75 && engine.tryUpgradeDoor(student)) return;
    // Upgrade lowest turret
    turrets.sort((a, b) => a.level - b.level);
    for (const t of turrets) {
      if (engine.tryUpgradeBuilding(student, t.x, t.y)) return;
    }
    if (repairs.length < 2) {
      const tile = pickBestBuildTile(room, false);
      if (tile && engine.tryBuild(student, tile.x, tile.y, 'repair')) return;
    }
  }

  // 2. Always secure at least 1 turret early
  if (turrets.length === 0 && room.bedLevel >= 2) {
    const tile = pickBestBuildTile(room, true);
    if (tile && engine.tryBuild(student, tile.x, tile.y, 'turret')) return;
  }

  // 3. Economy loop: upgrade Bed, or Door if Bed requires higher Door
  const nextBed = C.BED_LEVELS[room.bedLevel + 1];
  if (nextBed) {
    if (room.doorLevel < nextBed.reqDoor) {
      if (engine.tryUpgradeDoor(student)) return;
    } else if (
      student.gold >= nextBed.goldCost &&
      student.energy >= nextBed.energyCost
    ) {
      if (engine.tryUpgradeBed(student)) return;
    }
  }

  // 4. Mid-game Console for lightning/energy
  if (room.bedLevel >= 4 && consoles.length === 0) {
    const tile = pickBestBuildTile(room, false);
    if (tile && engine.tryBuild(student, tile.x, tile.y, 'console')) return;
  }
  if (room.bedLevel >= 6 && consoles.length < 2) {
    const tile = pickBestBuildTile(room, false);
    if (tile && engine.tryBuild(student, tile.x, tile.y, 'console')) return;
  }

  // 5. Tech buildings once energy starts flowing
  if (student.energy >= 32 && repairs.length < 2) {
    const tile = pickBestBuildTile(room, false);
    if (tile && engine.tryBuild(student, tile.x, tile.y, 'repair')) return;
  }
  if (student.energy >= 48 && atms.length < 1 && turrets.length >= 2) {
    const tile = pickBestBuildTile(room, false);
    if (tile && engine.tryBuild(student, tile.x, tile.y, 'atm')) return;
  }
  if (student.energy >= 64 && fridges.length < 1) {
    const tile = pickBestBuildTile(room, false);
    if (tile && engine.tryBuild(student, tile.x, tile.y, 'fridge')) return;
  }

  // 6. Scale turrets & door & consoles
  const desiredTurrets = Math.min(6, room.bedLevel + 1);
  if (turrets.length < desiredTurrets) {
    const tile = pickBestBuildTile(room, true);
    if (tile && engine.tryBuild(student, tile.x, tile.y, 'turret')) return;
  }

  // Upgrade consoles if affordable
  for (const c of consoles) {
    if (engine.tryUpgradeBuilding(student, c.x, c.y)) return;
  }

  // Upgrade turrets
  turrets.sort((a, b) => a.level - b.level);
  for (const t of turrets) {
    if (engine.tryUpgradeBuilding(student, t.x, t.y)) return;
  }

  // Upgrade door if ahead on gold
  if (room.doorLevel < room.bedLevel + 1) {
    engine.tryUpgradeDoor(student);
  }
}

function updateHunterAI(engine, hunter, dt) {
  if (!hunter.alive) return;
  if (engine.now < hunter.stunUntil) return;

  const hpPct = hunter.hp / hunter.maxHp;

  // Check if retreating to heal
  if (hunter.aiState === 'retreat') {
    if (hpPct >= 0.92) {
      hunter.aiState = 'hunt';
      hunter.aiTargetRoomId = null;
      hunter.aiPath = null;
    }
  } else if (hpPct < 0.3) {
    hunter.aiState = 'retreat';
    hunter.aiPath = null;
  }

  // Handle retreat to nearest healing altar
  if (hunter.aiState === 'retreat') {
    let bestAltar = C.HEAL_ALTARS[0];
    let bestDist = Infinity;
    for (const a of C.HEAL_ALTARS) {
      const d = dist(hunter.x, hunter.y, a.x + 0.5, a.y + 0.5);
      if (d < bestDist) {
        bestDist = d;
        bestAltar = a;
      }
    }
    if (bestDist < 0.7) {
      return; // Stand on altar and heal
    }
    moveHunterAlongPath(engine, hunter, bestAltar.x, bestAltar.y, dt);
    return;
  }

  // Priority 1: Chase any exposed alive student (not in bed, or in a room with broken door!)
  let exposedTarget = null;
  let exposedDist = Infinity;
  for (const s of engine.students) {
    if (!s.alive) continue;
    const lockedSafe = s.inBed && s.roomId !== null && !engine.rooms[s.roomId].doorBroken;
    if (!lockedSafe) {
      const d = dist(hunter.x, hunter.y, s.x, s.y);
      if (d < exposedDist) {
        exposedDist = d;
        exposedTarget = s;
      }
    }
  }

  if (exposedTarget) {
    if (exposedDist < 1.05) {
      engine.hunterAttackStudent(exposedTarget);
    } else {
      moveHunterAlongPath(engine, hunter, Math.floor(exposedTarget.x), Math.floor(exposedTarget.y), dt);
    }
    return;
  }

  // Priority 2: Pick a locked occupied dorm room to attack
  hunter.aiSwitchTimer = (hunter.aiSwitchTimer || 0) - dt;
  let targetRoom = hunter.aiTargetRoomId !== null ? engine.rooms[hunter.aiTargetRoomId] : null;
  const targetInvalid =
    !targetRoom ||
    !targetRoom.ownerId ||
    targetRoom.doorBroken ||
    !engine.getStudentById(targetRoom.ownerId)?.alive;

  if (targetInvalid || hunter.aiSwitchTimer <= 0) {
    const candidates = engine.rooms.filter(
      (r) => r.ownerId && !r.doorBroken && engine.getStudentById(r.ownerId)?.alive
    );
    if (candidates.length === 0) return;

    // Score candidates: prefer nearby & slightly weaker doors, avoid sticking to same room when switching
    let chosen = candidates[0];
    let bestScore = -Infinity;
    for (const r of candidates) {
      const d = dist(hunter.x, hunter.y, r.def.outsideX + 0.5, r.def.outsideY + 0.5);
      const samePenalty = r.id === hunter.aiTargetRoomId && candidates.length > 1 ? 18 : 0;
      const doorFactor = (10 - r.doorLevel) * 2.2;
      const score = doorFactor - d * 0.7 - samePenalty + Math.random() * 6;
      if (score > bestScore) {
        bestScore = score;
        chosen = r;
      }
    }
    hunter.aiTargetRoomId = chosen.id;
    hunter.aiSwitchTimer = 14 + Math.random() * 10;
    hunter.aiPath = null;
    targetRoom = chosen;
  }

  const standX = targetRoom.def.outsideX + 0.5;
  const standY = targetRoom.def.outsideY + 0.5;
  const dToDoor = dist(hunter.x, hunter.y, standX, standY);

  if (dToDoor < 0.75) {
    // At the door! Attack it and consider using skills
    engine.hunterAttackDoor(targetRoom);

    // Use Rage when attacking high-level doors
    if (targetRoom.doorLevel >= 2 && engine.now >= hunter.rageCooldownUntil) {
      engine.triggerHunterRage();
    }
    // Use Terrorize when under heavy turret fire
    const turretCount = Object.values(targetRoom.buildings).filter((b) => b.type === 'turret').length;
    if (turretCount >= 2 && hpPct < 0.78 && engine.now >= hunter.terrorCooldownUntil) {
      engine.triggerHunterTerror();
    }
  } else {
    moveHunterAlongPath(engine, hunter, targetRoom.def.outsideX, targetRoom.def.outsideY, dt);
  }
}

function moveHunterAlongPath(engine, hunter, goalTileX, goalTileY, dt) {
  hunter.aiPathTimer = (hunter.aiPathTimer || 0) - dt;
  if (!hunter.aiPath || hunter.aiPath.length === 0 || hunter.aiPathTimer <= 0) {
    hunter.aiPath = M.findPath(
      engine.mapData,
      hunter.x,
      hunter.y,
      goalTileX,
      goalTileY,
      engine.getClosedDoorsSet(),
      'hunter'
    );
    hunter.aiPathTimer = 0.55;
  }

  if (hunter.aiPath && hunter.aiPath.length > 0) {
    const wp = hunter.aiPath[0];
    const dx = wp.x - hunter.x;
    const dy = wp.y - hunter.y;
    const d = Math.hypot(dx, dy);
    if (d < 0.22) {
      hunter.aiPath.shift();
    } else {
      const speed = engine.getHunterSpeed();
      engine.moveEntity(hunter, dx / d, dy / d, dt, speed, 'hunter');
    }
  }
}

module.exports = {
  updateStudentAI,
  updateHunterAI,
};
