// Authoritative 20 TPS game simulation for Nightmare Dorm (熄灯宿舍).
const C = require('../shared/constants');
const M = require('../shared/map');
const AI = require('./ai');

const AI_NAMES = ['卷王阿强', '摸鱼小李', '熬夜老陈', '宿管小林', '咸鱼阿浩', '学霸小周'];

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

class GameEngine {
  constructor(options) {
    this.mode = options.mode || C.MODE.PVE; // 'pve' | 'pvp'
    this.difficulty = options.difficulty || 'normal'; // 'normal' | 'hard'
    this.aiFill = options.aiFill !== false;

    this.mapData = M.buildBaseMap();
    this.phase = C.PHASE.PREP;
    this.now = 0; // seconds since match start
    this.prepRemaining = C.PREP_DURATION;
    this.matchTime = 0; // seconds since lights-out
    this.winner = null; // 'students' | 'hunter'
    this.winReason = '';

    this.events = []; // per-tick FX events sent to clients
    this.projectiles = [];
    this.nextProjId = 1;
    this.nextBuildingId = 1;

    // Initialize 6 rooms
    this.rooms = this.mapData.rooms.map((def) => ({
      id: def.id,
      def,
      ownerId: null,
      ownerName: null,
      bedLevel: 1,
      doorLevel: 1,
      doorHp: C.DOOR_LEVELS[1].maxHp,
      doorMaxHp: C.DOOR_LEVELS[1].maxHp,
      doorLocked: false,
      doorBroken: false,
      buildings: {}, // key "x,y" -> { id, type, level, x, y, cooldown, disabledUntil, angle }
      emergencyRepairUntil: 0,
      emergencyRepairCdUntil: 0,
      talismanCdUntil: 0,
      lastHitTime: -99,
      consecHunterHits: 0,
    }));

    this.students = [];
    this.hunter = null;

    this._initParticipants(options.participants || [], options.hunterPlayerId || null);
  }

  _initParticipants(participants, hunterPlayerId) {
    // Separate human hunter (in PvP) from human students
    let assignedHunter = null;
    const humanStudents = [];

    if (this.mode === C.MODE.PVP) {
      if (hunterPlayerId) {
        assignedHunter = participants.find((p) => p.id === hunterPlayerId) || null;
      }
      if (!assignedHunter && participants.length > 0) {
        assignedHunter = participants[Math.floor(Math.random() * participants.length)];
      }
    }

    for (const p of participants) {
      if (assignedHunter && p.id === assignedHunter.id) continue;
      if (humanStudents.length < C.MAX_STUDENTS) {
        humanStudents.push(p);
      }
    }

    // Create Student entities
    let paletteIdx = 0;
    const spawnRadius = 1.6;
    const totalStudents = this.aiFill
      ? C.MAX_STUDENTS
      : Math.max(1, humanStudents.length);

    for (let i = 0; i < totalStudents; i++) {
      const human = humanStudents[i] || null;
      const angle = (i / totalStudents) * Math.PI * 2;
      const sx = C.STUDENT_SPAWN_CENTER.x + Math.cos(angle) * spawnRadius;
      const sy = C.STUDENT_SPAWN_CENTER.y + Math.sin(angle) * spawnRadius;

      const palette = C.STUDENT_PALETTES[paletteIdx % C.STUDENT_PALETTES.length];
      paletteIdx++;

      this.students.push({
        id: human ? human.id : `ai_student_${i + 1}`,
        name: human ? human.name : `${AI_NAMES[i % AI_NAMES.length]}(AI)`,
        isAI: !human,
        disconnected: false,
        paletteId: palette.id,
        x: sx,
        y: sy,
        vx: 0,
        vy: 0,
        facing: 1,
        alive: true,
        inBed: false,
        roomId: null,
        gold: 30, // Starting pocket money for quick early action
        energy: 0,
        goldFrac: 0,
        energyFrac: 0,
        inputDx: 0,
        inputDy: 0,
        moveTarget: null, // click-to-move target {x, y}
        sosCdUntil: 0,
        stats: { damageDealt: 0, goldEarned: 30 },
        aiTargetRoomId: null,
        aiPath: null,
        aiPathTimer: 0,
        aiThinkTimer: 0,
      });
    }

    // Create Hunter entity
    const hLvl = C.HUNTER_LEVELS[1];
    const hpMult = this.mode === C.MODE.PVE && this.difficulty === 'hard' ? 1.35 : 1.0;
    this.hunter = {
      id: assignedHunter ? assignedHunter.id : 'ai_hunter',
      name: assignedHunter ? `${assignedHunter.name}` : '宿管梦魇(AI)',
      isAI: !assignedHunter,
      disconnected: false,
      active: false, // Becomes active when PREP ends
      alive: true,
      x: C.HUNTER_SPAWN.x,
      y: C.HUNTER_SPAWN.y,
      facing: 1,
      level: 1,
      hp: Math.round(hLvl.maxHp * hpMult),
      maxHp: Math.round(hLvl.maxHp * hpMult),
      xp: 0,
      xpToNext: hLvl.xpToNext,
      hpMult,
      atkCooldown: 0,
      stunUntil: 0,
      rageUntil: 0,
      rageCooldownUntil: 0,
      terrorCooldownUntil: 0,
      inputDx: 0,
      inputDy: 0,
      moveTarget: null,
      lastAttackedRoomId: null,
      lastSwipeTime: -99,
      healingNow: false,
      kills: 0,
      aiState: 'hunt',
      aiTargetRoomId: null,
      aiPath: null,
      aiPathTimer: 0,
      aiSwitchTimer: 0,
    };
  }

  getStudentById(id) {
    return this.students.find((s) => s.id === id) || null;
  }

  getClosedDoorsSet() {
    const set = new Set();
    for (const r of this.rooms) {
      if (r.doorLocked && !r.doorBroken) {
        set.add(r.id);
      }
    }
    return set;
  }

  pushEvent(ev) {
    this.events.push(ev);
  }

  handleDisconnect(playerId) {
    const s = this.getStudentById(playerId);
    if (s) {
      s.isAI = true;
      s.disconnected = true;
      if (!s.name.endsWith('(托管)')) s.name += '(托管)';
      s.inputDx = 0;
      s.inputDy = 0;
      this.pushEvent({ type: 'toast', text: `${s.name} 已由 AI 自动接管` });
      return;
    }
    if (this.hunter && this.hunter.id === playerId) {
      this.hunter.isAI = true;
      this.hunter.disconnected = true;
      if (!this.hunter.name.endsWith('(托管)')) this.hunter.name += '(托管)';
      this.hunter.inputDx = 0;
      this.hunter.inputDy = 0;
      this.pushEvent({ type: 'toast', text: `猎梦者掉线，已由 AI 接管继续追猎！` });
    }
  }

  // Player controls
  setPlayerInput(playerId, dx, dy) {
    const len = Math.hypot(dx, dy);
    const ndx = len > 0.05 ? dx / len : 0;
    const ndy = len > 0.05 ? dy / len : 0;

    if (this.hunter && this.hunter.id === playerId && !this.hunter.isAI) {
      this.hunter.inputDx = ndx;
      this.hunter.inputDy = ndy;
      if (len > 0.05) this.hunter.moveTarget = null;
      return;
    }
    const s = this.getStudentById(playerId);
    if (s && !s.isAI) {
      s.inputDx = ndx;
      s.inputDy = ndy;
      if (len > 0.05) s.moveTarget = null;
    }
  }

  setMoveTarget(playerId, tx, ty) {
    if (this.hunter && this.hunter.id === playerId && !this.hunter.isAI) {
      if (this.hunter.active && this.hunter.alive) {
        this.hunter.moveTarget = { x: tx, y: ty };
      }
      return;
    }
    const s = this.getStudentById(playerId);
    if (s && !s.isAI && s.alive && !s.inBed) {
      s.moveTarget = { x: tx, y: ty };
    }
  }

  // Main 20 TPS tick
  tick(dt) {
    this.events = [];
    if (this.phase === C.PHASE.ENDED) return;

    this.now += dt;

    if (this.phase === C.PHASE.PREP) {
      this.prepRemaining -= dt;

      // Fast-forward countdown if all students are already safely in bed
      const allInBed = this.students.every((s) => !s.alive || s.inBed);
      if (allInBed && this.prepRemaining > 3.0) {
        this.prepRemaining = 3.0;
        this.pushEvent({ type: 'toast', text: '全员已躺平！3 秒后熄灯！' });
      }

      if (this.prepRemaining <= 0) {
        this.prepRemaining = 0;
        this.phase = C.PHASE.PLAYING;
        this.hunter.active = true;
        // Grace cooldowns so Hunter doesn't instantly Rage+EMP right out of spawn
        this.hunter.rageCooldownUntil = this.now + 12;
        this.hunter.terrorCooldownUntil = this.now + 20;
        this.pushEvent({ type: 'lights_out' });
        this.pushEvent({ type: 'toast', text: '熄灯了！猎梦者已进入走廊！' });
      }
    } else if (this.phase === C.PHASE.PLAYING) {
      this.matchTime += dt;
      if (this.matchTime >= C.MAX_MATCH_DURATION) {
        this._endMatch('students', '天亮了！宿友成功撑过整夜！');
        return;
      }
    }

    // 1. Update Students (movement, bed claiming, passive income)
    for (const s of this.students) {
      if (!s.alive) continue;

      if (s.isAI) {
        AI.updateStudentAI(this, s, dt);
      } else if (!s.inBed) {
        this._updateHumanMovement(s, dt, 4.4, 'student');
      }

      // Auto-claim bed when stepping on an unclaimed bed tile
      if (!s.inBed) {
        const tx = Math.floor(s.x);
        const ty = Math.floor(s.y);
        if (
          tx >= 0 &&
          tx < C.MAP_COLS &&
          ty >= 0 &&
          ty < C.MAP_ROWS &&
          this.mapData.grid[ty][tx] === C.TILE.BED
        ) {
          const rid = this.mapData.roomMap[ty][tx];
          if (rid >= 0) this.claimRoomBed(s, rid);
        }
      }

      // Passive economy when sleeping in intact dorm
      if (s.inBed && s.roomId !== null) {
        const room = this.rooms[s.roomId];
        if (room && !room.doorBroken) {
          const bedSpec = C.BED_LEVELS[room.bedLevel];
          s.goldFrac += bedSpec.income * dt;
          if (s.goldFrac >= 1) {
            const gain = Math.floor(s.goldFrac);
            s.gold += gain;
            s.stats.goldEarned += gain;
            s.goldFrac -= gain;
          }

          // Console energy generation
          let energyRate = 0;
          for (const b of Object.values(room.buildings)) {
            if (b.type === 'console') {
              energyRate += C.CONSOLE_LEVELS[b.level].energyRate;
            }
          }
          if (energyRate > 0) {
            s.energyFrac += energyRate * dt;
            if (s.energyFrac >= 1) {
              const eGain = Math.floor(s.energyFrac);
              s.energy += eGain;
              s.energyFrac -= eGain;
            }
          }
        }
      }
    }

    // 2. Update Rooms (door passive repair, emergency repair, turrets, talisman)
    for (const room of this.rooms) {
      if (!room.ownerId || room.doorBroken) continue;
      const owner = this.getStudentById(room.ownerId);
      if (!owner || !owner.alive) continue;

      // Repair bench + emergency repair
      let healPerSec = 0;
      let repairBenches = 0;
      for (const b of Object.values(room.buildings)) {
        if (b.type === 'repair') repairBenches++;
      }
      if (repairBenches > 0) {
        healPerSec += room.doorMaxHp * C.TECH_BUILDINGS.repair.healPctPerSec * repairBenches;
      }
      if (this.now < room.emergencyRepairUntil) {
        healPerSec +=
          (room.doorMaxHp * C.SKILLS.EMERGENCY_REPAIR.healPct) /
          C.SKILLS.EMERGENCY_REPAIR.duration;
      }
      if (healPerSec > 0 && room.doorHp < room.doorMaxHp) {
        room.doorHp = Math.min(room.doorMaxHp, room.doorHp + healPerSec * dt);
      }

      // Turret targeting & firing
      if (this.hunter.active && this.hunter.alive) {
        for (const b of Object.values(room.buildings)) {
          if (b.type !== 'turret') continue;
          if (this.now < (b.disabledUntil || 0)) continue;
          b.cooldown = Math.max(0, (b.cooldown || 0) - dt);
          const spec = C.TURRET_LEVELS[b.level];
          const bx = b.x + 0.5;
          const by = b.y + 0.5;
          const d = dist(bx, by, this.hunter.x, this.hunter.y);
          if (d <= spec.range) {
            b.angle = Math.atan2(this.hunter.y - by, this.hunter.x - bx);
            if (b.cooldown <= 0) {
              b.cooldown = 1 / spec.fireRate;
              this.projectiles.push({
                id: this.nextProjId++,
                x: bx,
                y: by,
                roomId: room.id,
                ownerId: owner.id,
                dmg: spec.dmg,
                color: spec.projColor,
                level: b.level,
                speed: 14.5,
              });
              this.pushEvent({
                type: 'shoot',
                x: bx,
                y: by,
                roomId: room.id,
                level: b.level,
              });
            }
          }
        }
      }
    }

    // 3. Update Hunter
    if (this.hunter.active && this.hunter.alive) {
      this.hunter.atkCooldown = Math.max(0, this.hunter.atkCooldown - dt);

      if (this.now >= this.hunter.stunUntil) {
        if (this.hunter.isAI) {
          AI.updateHunterAI(this, this.hunter, dt);
        } else {
          this._updateHumanHunter(dt);
        }
      }

      // Check healing altars
      let onAltar = false;
      for (const a of C.HEAL_ALTARS) {
        if (dist(this.hunter.x, this.hunter.y, a.x + 0.5, a.y + 0.5) < 1.35) {
          onAltar = true;
          break;
        }
      }
      this.hunter.healingNow = onAltar && this.hunter.hp < this.hunter.maxHp;
      if (this.hunter.healingNow) {
        this.hunter.hp = Math.min(this.hunter.maxHp, this.hunter.hp + this.hunter.maxHp * 0.08 * dt);
      }

      // Passive gentle XP drip in PvP/PvE so Hunter never stalls completely
      if (this.phase === C.PHASE.PLAYING) {
        this._grantHunterXp(0.9 * dt);
      }
    }

    // 4. Update Projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      if (!this.hunter.alive) {
        this.projectiles.splice(i, 1);
        continue;
      }
      const dx = this.hunter.x - p.x;
      const dy = this.hunter.y - p.y;
      const d = Math.hypot(dx, dy);
      const step = p.speed * dt;

      if (d <= step + 0.35) {
        // Hit Hunter!
        this.hunter.hp = Math.max(0, this.hunter.hp - p.dmg);
        const owner = this.getStudentById(p.ownerId);
        if (owner) {
          owner.stats.damageDealt += p.dmg;
          // ATM bonus gold per hit
          const room = this.rooms[p.roomId];
          if (room) {
            let atmCount = 0;
            for (const b of Object.values(room.buildings)) {
              if (b.type === 'atm') atmCount++;
            }
            if (atmCount > 0) {
              const bonus = C.TECH_BUILDINGS.atm.goldPerHit * atmCount;
              owner.gold += bonus;
              owner.stats.goldEarned += bonus;
            }
          }
        }
        this.pushEvent({
          type: 'hit_hunter',
          x: this.hunter.x,
          y: this.hunter.y,
          dmg: p.dmg,
          color: p.color,
        });
        this.projectiles.splice(i, 1);

        if (this.hunter.hp <= 0) {
          this.hunter.alive = false;
          this._endMatch('students', '猎梦者已被宿友合力击杀！');
          return;
        }
      } else {
        p.x += (dx / d) * step;
        p.y += (dy / d) * step;
      }
    }

    // 5. Check if all students eliminated
    const anyAlive = this.students.some((s) => s.alive);
    if (!anyAlive) {
      this._endMatch('hunter', '所有宿友均已被猎梦者淘汰！');
    }
  }

  _updateHumanMovement(entity, dt, speed, role) {
    let dx = entity.inputDx;
    let dy = entity.inputDy;

    if (dx === 0 && dy === 0 && entity.moveTarget) {
      const tx = entity.moveTarget.x;
      const ty = entity.moveTarget.y;
      const mdx = tx - entity.x;
      const mdy = ty - entity.y;
      const d = Math.hypot(mdx, mdy);
      if (d < 0.2) {
        entity.moveTarget = null;
      } else {
        // Use BFS first step if blocked straight ahead
        const path = M.findPath(
          this.mapData,
          entity.x,
          entity.y,
          Math.floor(tx),
          Math.floor(ty),
          this.getClosedDoorsSet(),
          role
        );
        if (path && path.length > 0) {
          const wp = path[0];
          const wdx = wp.x - entity.x;
          const wdy = wp.y - entity.y;
          const wd = Math.hypot(wdx, wdy);
          if (wd > 0.05) {
            dx = wdx / wd;
            dy = wdy / wd;
          }
        } else {
          dx = mdx / d;
          dy = mdy / d;
        }
      }
    }

    if (dx !== 0 || dy !== 0) {
      this.moveEntity(entity, dx, dy, dt, speed, role);
    }
  }

  _updateHumanHunter(dt) {
    const h = this.hunter;
    const speed = this.getHunterSpeed();
    this._updateHumanMovement(h, dt, speed, 'hunter');

    // Auto-attack adjacent exposed student
    for (const s of this.students) {
      if (!s.alive) continue;
      const lockedSafe = s.inBed && s.roomId !== null && !this.rooms[s.roomId].doorBroken;
      if (!lockedSafe && dist(h.x, h.y, s.x, s.y) < 1.15) {
        this.hunterAttackStudent(s);
        return;
      }
    }

    // Auto-attack adjacent locked door
    for (const r of this.rooms) {
      if (!r.ownerId || r.doorBroken || !r.doorLocked) continue;
      if (dist(h.x, h.y, r.def.doorX + 0.5, r.def.doorY + 0.5) < 1.35) {
        this.hunterAttackDoor(r);
        return;
      }
    }
  }

  getHunterSpeed() {
    const lvl = C.HUNTER_LEVELS[this.hunter.level];
    let s = lvl.speed;
    if (this.now < this.hunter.rageUntil) {
      s *= C.SKILLS.HUNTER_RAGE.moveSpeedMult;
    }
    return s;
  }

  moveEntity(entity, dx, dy, dt, speed, role) {
    const radius = role === 'hunter' ? 0.34 : 0.28;
    const closed = this.getClosedDoorsSet();
    if (dx > 0.05) entity.facing = 1;
    else if (dx < -0.05) entity.facing = -1;

    const nx = entity.x + dx * speed * dt;
    if (M.canStandAt(this.mapData, nx, entity.y, radius, closed, role)) {
      entity.x = nx;
    }
    const ny = entity.y + dy * speed * dt;
    if (M.canStandAt(this.mapData, entity.x, ny, radius, closed, role)) {
      entity.y = ny;
    }
  }

  claimRoomBed(student, roomId) {
    if (!student || !student.alive || student.inBed) return false;
    const room = this.rooms[roomId];
    if (!room || room.ownerId || room.doorBroken) return false;

    // Must be inside room or near bed
    const d = dist(student.x, student.y, room.def.bedX + 0.5, room.def.bedY + 0.5);
    if (d > 2.4) return false;

    room.ownerId = student.id;
    room.ownerName = student.name;
    room.doorLocked = true;
    room.doorLevel = 1;
    room.doorMaxHp = C.DOOR_LEVELS[1].maxHp;
    room.doorHp = room.doorMaxHp;
    room.bedLevel = 1;

    student.inBed = true;
    student.roomId = roomId;
    student.x = room.def.bedX + 0.5;
    student.y = room.def.bedY + 0.5;
    student.inputDx = 0;
    student.inputDy = 0;
    student.moveTarget = null;

    // Eject any other non-owner students inside this room OR standing in its doorway before lock
    for (const other of this.students) {
      if (!other.alive || other.id === student.id || other.inBed) continue;
      const inInterior =
        other.x >= room.def.x1 - 0.1 &&
        other.x <= room.def.x2 + 1.1 &&
        other.y >= room.def.y1 - 0.1 &&
        other.y <= room.def.y2 + 1.1;
      const inDoorway =
        other.x >= room.def.doorX - 0.1 &&
        other.x <= room.def.doorX + 1.1 &&
        other.y >= room.def.doorY - 0.1 &&
        other.y <= room.def.doorY + 1.1;
      if (inInterior || inDoorway) {
        other.x = room.def.outsideX + 0.5;
        other.y = room.def.outsideY + 0.5;
        other.aiTargetRoomId = null;
        other.aiPath = null;
        other.moveTarget = null;
      }
    }

    this.pushEvent({
      type: 'claim_bed',
      roomId,
      studentId: student.id,
      x: student.x,
      y: student.y,
    });
    return true;
  }

  // Student build/upgrade actions
  tryUpgradeBed(student) {
    if (!student || !student.alive || !student.inBed) return false;
    const room = this.rooms[student.roomId];
    if (!room || room.doorBroken) return false;
    const next = C.BED_LEVELS[room.bedLevel + 1];
    if (!next) return false;
    if (room.doorLevel < next.reqDoor) return false;
    if (student.gold < next.goldCost || student.energy < next.energyCost) return false;

    student.gold -= next.goldCost;
    student.energy -= next.energyCost;
    room.bedLevel++;
    this.pushEvent({
      type: 'build',
      kind: 'bed',
      roomId: room.id,
      x: room.def.bedX + 0.5,
      y: room.def.bedY + 0.5,
      level: room.bedLevel,
    });
    return true;
  }

  tryUpgradeDoor(student) {
    if (!student || !student.alive || !student.inBed) return false;
    const room = this.rooms[student.roomId];
    if (!room || room.doorBroken) return false;
    const next = C.DOOR_LEVELS[room.doorLevel + 1];
    if (!next) return false;
    if (room.bedLevel < next.reqBed) return false;
    if (student.gold < next.goldCost || student.energy < next.energyCost) return false;

    student.gold -= next.goldCost;
    student.energy -= next.energyCost;
    room.doorLevel++;
    room.doorMaxHp = next.maxHp;
    room.doorHp = next.maxHp; // Upgrading door restores full HP (classic Haunted Dorm mechanic!)
    this.pushEvent({
      type: 'build',
      kind: 'door',
      roomId: room.id,
      x: room.def.doorX + 0.5,
      y: room.def.doorY + 0.5,
      level: room.doorLevel,
    });
    return true;
  }

  tryBuild(student, tx, ty, type) {
    if (!student || !student.alive || !student.inBed) return false;
    const room = this.rooms[student.roomId];
    if (!room || room.doorBroken) return false;

    // Validate tile belongs to room and is buildable & empty
    const valid = room.def.buildableTiles.some((t) => t.x === tx && t.y === ty);
    if (!valid) return false;
    const key = `${tx},${ty}`;
    if (room.buildings[key]) return false;

    let goldCost = 0;
    let energyCost = 0;
    if (type === 'turret') {
      goldCost = C.TURRET_LEVELS[1].goldCost;
      energyCost = C.TURRET_LEVELS[1].energyCost;
    } else if (type === 'console') {
      goldCost = C.CONSOLE_LEVELS[1].goldCost;
      energyCost = C.CONSOLE_LEVELS[1].energyCost;
    } else if (C.TECH_BUILDINGS[type]) {
      const spec = C.TECH_BUILDINGS[type];
      const existingCount = Object.values(room.buildings).filter((b) => b.type === type).length;
      if (existingCount >= spec.maxPerRoom) return false;
      goldCost = spec.goldCost;
      energyCost = spec.energyCost;
    } else {
      return false;
    }

    if (student.gold < goldCost || student.energy < energyCost) return false;
    student.gold -= goldCost;
    student.energy -= energyCost;

    room.buildings[key] = {
      id: this.nextBuildingId++,
      type,
      level: 1,
      x: tx,
      y: ty,
      cooldown: 0,
      disabledUntil: 0,
      angle: 0,
    };

    this.pushEvent({
      type: 'build',
      kind: type,
      roomId: room.id,
      x: tx + 0.5,
      y: ty + 0.5,
      level: 1,
    });
    return true;
  }

  tryUpgradeBuilding(student, tx, ty) {
    if (!student || !student.alive || !student.inBed) return false;
    const room = this.rooms[student.roomId];
    if (!room || room.doorBroken) return false;
    const key = `${tx},${ty}`;
    const b = room.buildings[key];
    if (!b) return false;

    let table = null;
    if (b.type === 'turret') table = C.TURRET_LEVELS;
    else if (b.type === 'console') table = C.CONSOLE_LEVELS;
    else return false;

    const next = table[b.level + 1];
    if (!next) return false;
    if (student.gold < next.goldCost || student.energy < next.energyCost) return false;

    student.gold -= next.goldCost;
    student.energy -= next.energyCost;
    b.level++;
    this.pushEvent({
      type: 'build',
      kind: b.type,
      roomId: room.id,
      x: tx + 0.5,
      y: ty + 0.5,
      level: b.level,
    });
    return true;
  }

  trySellBuilding(student, tx, ty) {
    if (!student || !student.alive || !student.inBed) return false;
    const room = this.rooms[student.roomId];
    if (!room || room.doorBroken) return false;
    const key = `${tx},${ty}`;
    const b = room.buildings[key];
    if (!b) return false;

    let refundGold = 0;
    let refundEnergy = 0;
    if (b.type === 'turret') {
      refundGold = Math.floor(C.TURRET_LEVELS[b.level].goldCost * 0.5);
      refundEnergy = Math.floor(C.TURRET_LEVELS[b.level].energyCost * 0.5);
    } else if (b.type === 'console') {
      refundGold = Math.floor(C.CONSOLE_LEVELS[b.level].goldCost * 0.5);
      refundEnergy = Math.floor(C.CONSOLE_LEVELS[b.level].energyCost * 0.5);
    } else if (C.TECH_BUILDINGS[b.type]) {
      refundGold = Math.floor(C.TECH_BUILDINGS[b.type].goldCost * 0.5);
      refundEnergy = Math.floor(C.TECH_BUILDINGS[b.type].energyCost * 0.5);
    }
    student.gold += refundGold;
    student.energy += refundEnergy;
    delete room.buildings[key];
    this.pushEvent({ type: 'sell', x: tx + 0.5, y: ty + 0.5 });
    return true;
  }

  triggerEmergencyRepair(student) {
    if (!student || !student.alive || !student.inBed) return false;
    const room = this.rooms[student.roomId];
    if (!room || room.doorBroken) return false;
    if (this.now < room.emergencyRepairCdUntil) return false;

    room.emergencyRepairUntil = this.now + C.SKILLS.EMERGENCY_REPAIR.duration;
    room.emergencyRepairCdUntil = this.now + C.SKILLS.EMERGENCY_REPAIR.cooldown;
    this.pushEvent({
      type: 'repair',
      roomId: room.id,
      x: room.def.doorX + 0.5,
      y: room.def.doorY + 0.5,
    });
    return true;
  }

  triggerSosPing(student) {
    if (!student || !student.alive) return false;
    if (this.now < student.sosCdUntil) return false;
    student.sosCdUntil = this.now + C.SKILLS.SOS_PING.cooldown;
    const x = student.inBed && student.roomId !== null
      ? this.rooms[student.roomId].def.doorX + 0.5
      : student.x;
    const y = student.inBed && student.roomId !== null
      ? this.rooms[student.roomId].def.doorY + 0.5
      : student.y;
    this.pushEvent({
      type: 'sos_ping',
      x,
      y,
      sender: student.name,
    });
    return true;
  }

  // Hunter combat & skills
  hunterAttackDoor(room) {
    const h = this.hunter;
    if (!h.alive || h.atkCooldown > 0 || this.now < h.stunUntil) return;

    const lvlSpec = C.HUNTER_LEVELS[h.level];
    let atkRate = lvlSpec.atkRate;
    if (this.now < h.rageUntil) {
      atkRate *= C.SKILLS.HUNTER_RAGE.atkSpeedMult;
    }

    // Fridge slow effect
    let fridgeCount = 0;
    let thornsCount = 0;
    let hasTalisman = false;
    for (const b of Object.values(room.buildings)) {
      if (b.type === 'fridge') fridgeCount++;
      if (b.type === 'thorns') thornsCount++;
      if (b.type === 'talisman') hasTalisman = true;
    }
    if (fridgeCount > 0) {
      atkRate *= Math.max(0.45, 1 - fridgeCount * C.TECH_BUILDINGS.fridge.slowPct);
    }

    h.atkCooldown = 1 / atkRate;
    h.lastSwipeTime = this.now;

    const dmg = Math.round(lvlSpec.dmg * (this.difficulty === 'hard' && this.mode === C.MODE.PVE ? 1.18 : 1));
    room.doorHp = Math.max(0, room.doorHp - dmg);
    room.lastHitTime = this.now;

    // Anti-camping diminishing XP on repeated hits against the same room
    if (h.lastAttackedRoomId === room.id) {
      room.consecHunterHits++;
    } else {
      h.lastAttackedRoomId = room.id;
      room.consecHunterHits = 1;
    }
    const diminish = room.consecHunterHits > 14 ? Math.max(0.45, 1 - (room.consecHunterHits - 14) * 0.04) : 1;
    this._grantHunterXp((13 + room.doorLevel * 2) * diminish);

    this.pushEvent({
      type: 'hit_door',
      roomId: room.id,
      x: room.def.doorX + 0.5,
      y: room.def.doorY + 0.5,
      dmg,
    });

    // Thorns reflect damage
    if (thornsCount > 0) {
      const refDmg = Math.round(h.maxHp * C.TECH_BUILDINGS.thorns.reflectPct * thornsCount);
      h.hp = Math.max(1, h.hp - refDmg);
      this.pushEvent({ type: 'hit_hunter', x: h.x, y: h.y, dmg: refDmg, color: '#38d9c0' });
    }

    // Talisman stun trigger when door HP < 35%
    if (
      hasTalisman &&
      room.doorHp > 0 &&
      room.doorHp / room.doorMaxHp < 0.35 &&
      this.now >= room.talismanCdUntil
    ) {
      room.talismanCdUntil = this.now + C.TECH_BUILDINGS.talisman.cooldownSec;
      h.stunUntil = this.now + C.TECH_BUILDINGS.talisman.stunSec;
      this.pushEvent({
        type: 'talisman_stun',
        roomId: room.id,
        x: h.x,
        y: h.y,
      });
    }

    // Door shattered!
    if (room.doorHp <= 0) {
      room.doorBroken = true;
      room.doorLocked = false;
      this._grantHunterXp(35);
      this.pushEvent({
        type: 'door_break',
        roomId: room.id,
        x: room.def.doorX + 0.5,
        y: room.def.doorY + 0.5,
        roomName: room.def.name,
      });
      this.pushEvent({
        type: 'toast',
        text: `${room.def.name} 的大门已被猎梦者击碎！`,
      });
    }
  }

  hunterAttackStudent(student) {
    const h = this.hunter;
    if (!h.alive || !student.alive || h.atkCooldown > 0 || this.now < h.stunUntil) return;
    h.atkCooldown = 0.7;
    h.lastSwipeTime = this.now;

    student.alive = false;
    h.kills++;
    // Modest heal & XP on elimination so a single kill doesn't auto-win the lobby
    h.hp = Math.min(h.maxHp, h.hp + h.maxHp * 0.12);
    this._grantHunterXp(55);

    if (student.roomId !== null) {
      const r = this.rooms[student.roomId];
      if (r) {
        r.doorBroken = true;
        r.doorLocked = false;
        r.buildings = {}; // Buildings destroyed when owner eliminated
      }
    }

    this.pushEvent({
      type: 'eliminate',
      studentId: student.id,
      name: student.name,
      x: student.x,
      y: student.y,
    });
    this.pushEvent({
      type: 'toast',
      text: `${student.name} 已被猎梦者淘汰！`,
    });
  }

  triggerHunterRage() {
    const h = this.hunter;
    if (!h.active || !h.alive || this.now < h.rageCooldownUntil) return false;
    h.rageUntil = this.now + C.SKILLS.HUNTER_RAGE.duration;
    h.rageCooldownUntil = this.now + C.SKILLS.HUNTER_RAGE.cooldown;
    this.pushEvent({ type: 'rage', x: h.x, y: h.y });
    return true;
  }

  triggerHunterTerror() {
    const h = this.hunter;
    if (!h.active || !h.alive || this.now < h.terrorCooldownUntil) return false;
    h.terrorCooldownUntil = this.now + C.SKILLS.HUNTER_TERROR.cooldown;

    for (const room of this.rooms) {
      for (const b of Object.values(room.buildings)) {
        if (b.type === 'turret') {
          if (dist(h.x, h.y, b.x + 0.5, b.y + 0.5) <= C.SKILLS.HUNTER_TERROR.radius) {
            b.disabledUntil = this.now + C.SKILLS.HUNTER_TERROR.duration;
          }
        }
      }
    }
    this.pushEvent({
      type: 'terror',
      x: h.x,
      y: h.y,
      radius: C.SKILLS.HUNTER_TERROR.radius,
    });
    return true;
  }

  _grantHunterXp(amount) {
    const h = this.hunter;
    if (h.level >= C.HUNTER_LEVELS.length - 1) return;
    h.xp += amount;
    while (h.level < C.HUNTER_LEVELS.length - 1 && h.xp >= h.xpToNext) {
      h.xp -= h.xpToNext;
      h.level++;
      const spec = C.HUNTER_LEVELS[h.level];
      const oldMax = h.maxHp;
      h.maxHp = Math.round(spec.maxHp * h.hpMult);
      // Scale HP proportionally with small bonus heal so chip damage still matters
      h.hp = Math.min(h.maxHp, Math.round((h.hp / oldMax) * h.maxHp + h.maxHp * 0.05));
      h.xpToNext = spec.xpToNext;
      this.pushEvent({
        type: 'level_up',
        level: h.level,
        x: h.x,
        y: h.y,
      });
      this.pushEvent({
        type: 'toast',
        text: `警报！猎梦者升级至 Lv.${h.level}！`,
      });
    }
  }

  _endMatch(winner, reason) {
    this.phase = C.PHASE.ENDED;
    this.winner = winner;
    this.winReason = reason;
    this.pushEvent({ type: 'match_end', winner, reason });
  }

  // Produce compact serializable snapshot for clients
  getSnapshot() {
    return {
      phase: this.phase,
      mode: this.mode,
      now: Number(this.now.toFixed(2)),
      prepRemaining: Number(this.prepRemaining.toFixed(1)),
      matchTime: Math.floor(this.matchTime),
      maxDuration: C.MAX_MATCH_DURATION,
      winner: this.winner,
      winReason: this.winReason,
      students: this.students.map((s) => ({
        id: s.id,
        name: s.name,
        isAI: s.isAI,
        paletteId: s.paletteId,
        x: Number(s.x.toFixed(2)),
        y: Number(s.y.toFixed(2)),
        facing: s.facing,
        alive: s.alive,
        inBed: s.inBed,
        roomId: s.roomId,
        gold: Math.floor(s.gold),
        energy: Math.floor(s.energy),
        sosCd: Math.max(0, Number((s.sosCdUntil - this.now).toFixed(1))),
        stats: s.stats,
      })),
      hunter: {
        id: this.hunter.id,
        name: this.hunter.name,
        isAI: this.hunter.isAI,
        active: this.hunter.active,
        alive: this.hunter.alive,
        x: Number(this.hunter.x.toFixed(2)),
        y: Number(this.hunter.y.toFixed(2)),
        facing: this.hunter.facing,
        level: this.hunter.level,
        hp: Math.ceil(this.hunter.hp),
        maxHp: this.hunter.maxHp,
        xp: Math.floor(this.hunter.xp),
        xpToNext: this.hunter.xpToNext,
        stunned: this.now < this.hunter.stunUntil,
        raging: this.now < this.hunter.rageUntil,
        healingNow: this.hunter.healingNow,
        rageCd: Math.max(0, Number((this.hunter.rageCooldownUntil - this.now).toFixed(1))),
        terrorCd: Math.max(0, Number((this.hunter.terrorCooldownUntil - this.now).toFixed(1))),
        swiping: this.now - this.hunter.lastSwipeTime < 0.25,
        kills: this.hunter.kills,
      },
      rooms: this.rooms.map((r) => ({
        id: r.id,
        name: r.def.name,
        ownerId: r.ownerId,
        ownerName: r.ownerName,
        bedLevel: r.bedLevel,
        doorLevel: r.doorLevel,
        doorHp: Math.ceil(r.doorHp),
        doorMaxHp: r.doorMaxHp,
        doorLocked: r.doorLocked,
        doorBroken: r.doorBroken,
        underAttack: this.now - r.lastHitTime < 1.2,
        repairing: this.now < r.emergencyRepairUntil,
        repairCd: Math.max(0, Number((r.emergencyRepairCdUntil - this.now).toFixed(1))),
        buildings: Object.values(r.buildings).map((b) => ({
          id: b.id,
          type: b.type,
          level: b.level,
          x: b.x,
          y: b.y,
          angle: Number((b.angle || 0).toFixed(2)),
          disabled: this.now < (b.disabledUntil || 0),
        })),
      })),
      projectiles: this.projectiles.map((p) => ({
        id: p.id,
        x: Number(p.x.toFixed(2)),
        y: Number(p.y.toFixed(2)),
        color: p.color,
        level: p.level,
      })),
      events: this.events,
    };
  }
}

module.exports = GameEngine;
