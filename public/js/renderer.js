// Canvas 2D Dark Pixel-Art Renderer for Nightmare Dorm (熄灯宿舍).
// Handles tilemap caching, entity interpolation, turrets, particles, floating text, and lights-out atmosphere.
(function (root) {
  const C = root.ND_CONST;
  const M = root.ND_MAP;

  class DormRenderer {
    constructor(canvas, sprites) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.sprites = sprites;
      this.mapData = M.buildBaseMap();

      // Bake static map base once for high FPS
      this.staticMapCanvas = this._bakeStaticMap();

      // Camera transform (world px -> screen px)
      this.cam = {
        x: (C.MAP_COLS * C.TILE_SIZE) / 2,
        y: (C.MAP_ROWS * C.TILE_SIZE) / 2,
        scale: 1,
        followMode: false,
      };

      // Visual FX state
      this.particles = [];
      this.floatingTexts = [];
      this.sosRings = [];
      this.shakeTimer = 0;
      this.shakeIntensity = 0;
      this.lightsOutFlash = 0;

      // Interpolated entity positions for silky 60fps from 20 TPS server
      this.interpStudents = new Map();
      this.interpHunter = null;

      // Selection highlight
      this.selectedTile = null;
      this.hoverTile = null;
    }

    _bakeStaticMap() {
      const w = C.MAP_COLS * C.TILE_SIZE;
      const h = C.MAP_ROWS * C.TILE_SIZE;
      const off = document.createElement('canvas');
      off.width = w;
      off.height = h;
      const ctx = off.getContext('2d');
      ctx.imageSmoothingEnabled = false;

      for (let y = 0; y < C.MAP_ROWS; y++) {
        for (let x = 0; x < C.MAP_COLS; x++) {
          const t = this.mapData.grid[y][x];
          const px = x * C.TILE_SIZE;
          const py = y * C.TILE_SIZE;

          if (t === C.TILE.WALL) {
            ctx.drawImage(this.sprites.wall, px, py, C.TILE_SIZE, C.TILE_SIZE);
          } else if (t === C.TILE.ROOM_FLOOR || t === C.TILE.BED) {
            const v = (x + y) % this.sprites.roomFloor.length;
            ctx.drawImage(this.sprites.roomFloor[v], px, py, C.TILE_SIZE, C.TILE_SIZE);
          } else {
            const v = (x * 7 + y * 13) % this.sprites.corridor.length;
            ctx.drawImage(this.sprites.corridor[v], px, py, C.TILE_SIZE, C.TILE_SIZE);
            if (t === C.TILE.HEAL_ALTAR) {
              ctx.drawImage(this.sprites.healAltar, px, py, C.TILE_SIZE, C.TILE_SIZE);
            } else if (t === C.TILE.HUNTER_SPAWN) {
              ctx.drawImage(this.sprites.hunterSpawn, px, py, C.TILE_SIZE, C.TILE_SIZE);
            }
          }
        }
      }

      // Draw crisp room number plaques on the wall opposite the doorway
      ctx.font = 'bold 11px monospace';
      ctx.textAlign = 'center';
      for (const r of this.mapData.rooms) {
        const cx = ((r.x1 + r.x2 + 1) / 2) * C.TILE_SIZE;
        const plaqueWallRow = r.doorY < r.y1 ? r.y2 + 1 : r.y1 - 1;
        const wy = plaqueWallRow * C.TILE_SIZE + 14;
        const labelW = Math.max(54, r.name.length * 10 + 12);
        ctx.fillStyle = '#0c1015';
        ctx.fillRect(cx - labelW / 2, wy - 10, labelW, 14);
        ctx.fillStyle = '#9aa8b5';
        ctx.fillText(r.name, cx, wy + 1);
      }

      return off;
    }

    resize() {
      const rect = this.canvas.parentElement.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      this.canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      this.dpr = dpr;
      this.viewW = rect.width;
      this.viewH = rect.height;
    }

    // Process one-shot server events into particles/floating text/audio
    consumeEvents(events, audio, myPlayerId, myRoomId) {
      if (!events || events.length === 0) return;
      for (const ev of events) {
        switch (ev.type) {
          case 'lights_out':
            this.lightsOutFlash = 1.0;
            this.shakeTimer = 0.4;
            this.shakeIntensity = 6;
            audio.playLightsOut();
            break;
          case 'shoot':
            if (ev.roomId === myRoomId || Math.random() < 0.35) {
              audio.playShoot(ev.level);
            }
            this._spawnParticles(ev.x, ev.y, '#ffd166', 3, 2.5);
            break;
          case 'hit_hunter':
            this._spawnParticles(ev.x, ev.y, ev.color || '#ff5c5c', 5, 3.2);
            this._spawnText(ev.x, ev.y - 0.5, `-${ev.dmg}`, ev.color || '#ffd166', 12);
            break;
          case 'hit_door':
            if (ev.roomId === myRoomId || Math.random() < 0.5) {
              audio.playDoorHit();
            }
            if (ev.roomId === myRoomId) {
              this.shakeTimer = 0.14;
              this.shakeIntensity = 4;
            }
            this._spawnParticles(ev.x, ev.y, '#d97736', 6, 3.0);
            this._spawnText(ev.x, ev.y - 0.4, `-${ev.dmg}`, '#ff5c5c', 13);
            break;
          case 'door_break':
            audio.playDoorBreak();
            this.shakeTimer = 0.35;
            this.shakeIntensity = 7;
            this._spawnParticles(ev.x, ev.y, '#a66b38', 18, 4.5);
            this._spawnText(ev.x, ev.y - 0.5, '破门!', '#ff3b45', 15);
            break;
          case 'build':
            if (ev.roomId === myRoomId) audio.playBuild();
            this._spawnParticles(ev.x, ev.y, '#38d9c0', 8, 2.5);
            this._spawnText(ev.x, ev.y - 0.4, `Lv.${ev.level}`, '#7ef2e2', 12);
            break;
          case 'claim_bed':
            if (ev.studentId === myPlayerId) audio.playClaimBed();
            this._spawnParticles(ev.x, ev.y, '#ffd166', 10, 2.5);
            break;
          case 'repair':
            if (ev.roomId === myRoomId) audio.playRepair();
            this._spawnParticles(ev.x, ev.y, '#52c47b', 12, 2.8);
            this._spawnText(ev.x, ev.y - 0.5, '紧急维修!', '#63e69e', 13);
            break;
          case 'level_up':
            audio.playLevelUp();
            this.shakeTimer = 0.25;
            this.shakeIntensity = 5;
            this._spawnParticles(ev.x, ev.y, '#ff3b45', 16, 4.0);
            this._spawnText(ev.x, ev.y - 0.8, `猛鬼 Lv.${ev.level}!`, '#ff5c5c', 16);
            break;
          case 'rage':
            audio.playRage();
            this._spawnParticles(ev.x, ev.y, '#ff3b45', 14, 4.5);
            this._spawnText(ev.x, ev.y - 0.8, '狂暴!', '#ff5252', 15);
            break;
          case 'terror':
            audio.playTerror();
            this._spawnParticles(ev.x, ev.y, '#7ef2e2', 18, 5.0);
            this._spawnText(ev.x, ev.y - 0.8, '震慑EMP!', '#7ef2e2', 15);
            break;
          case 'talisman_stun':
            audio.playStun();
            this._spawnParticles(ev.x, ev.y, '#ffd166', 14, 3.8);
            this._spawnText(ev.x, ev.y - 0.8, '镇魂定身!', '#ffd166', 15);
            break;
          case 'sos_ping':
            audio.playSos();
            this.sosRings.push({ x: ev.x, y: ev.y, sender: ev.sender, age: 0, maxAge: 3.5 });
            break;
          case 'eliminate':
            audio.playEliminate();
            this.shakeTimer = 0.3;
            this.shakeIntensity = 6;
            this._spawnParticles(ev.x, ev.y, '#d9383a', 20, 4.0);
            this._spawnText(ev.x, ev.y - 0.6, '淘汰!', '#ff3b45', 16);
            break;
        }
      }
    }

    _spawnParticles(tx, ty, color, count, speed) {
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = (0.4 + Math.random() * 0.8) * speed;
        this.particles.push({
          x: tx * C.TILE_SIZE,
          y: ty * C.TILE_SIZE,
          vx: Math.cos(ang) * spd * 18,
          vy: Math.sin(ang) * spd * 18,
          size: 2 + Math.floor(Math.random() * 3),
          color,
          life: 0.25 + Math.random() * 0.3,
          maxLife: 0.55,
        });
      }
    }

    _spawnText(tx, ty, text, color, size = 12) {
      this.floatingTexts.push({
        x: tx * C.TILE_SIZE,
        y: ty * C.TILE_SIZE,
        text,
        color,
        size,
        life: 0.9,
        maxLife: 0.9,
      });
    }

    screenToTile(clientX, clientY) {
      const rect = this.canvas.getBoundingClientRect();
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;

      const worldX = (sx - this.viewW / 2) / this.cam.scale + this.cam.x;
      const worldY = (sy - this.viewH / 2) / this.cam.scale + this.cam.y;
      return {
        tx: Math.floor(worldX / C.TILE_SIZE),
        ty: Math.floor(worldY / C.TILE_SIZE),
        wx: worldX / C.TILE_SIZE,
        wy: worldY / C.TILE_SIZE,
      };
    }

    _updateCamera(snap, myPlayerId, dt) {
      const worldW = C.MAP_COLS * C.TILE_SIZE;
      const worldH = C.MAP_ROWS * C.TILE_SIZE;
      const padW = this.viewW - 16;
      const padH = this.viewH - 16;
      const fitScale = Math.min(padW / worldW, padH / worldH);

      // On compact screens (< 780px) or explicit zoom, follow player smoothly
      const isCompact = this.viewW < 780;
      if (isCompact || this.cam.followMode) {
        const targetScale = Math.max(fitScale, isCompact ? 1.1 : 1.35);
        this.cam.scale += (targetScale - this.cam.scale) * Math.min(1, dt * 8);

        let focusX = worldW / 2;
        let focusY = worldH / 2;
        if (snap) {
          if (snap.hunter && snap.hunter.id === myPlayerId) {
            focusX = snap.hunter.x * C.TILE_SIZE;
            focusY = snap.hunter.y * C.TILE_SIZE;
          } else {
            const me = snap.students.find((s) => s.id === myPlayerId);
            if (me && me.alive) {
              if (me.inBed && me.roomId !== null) {
                const def = this.mapData.rooms[me.roomId];
                focusX = ((def.x1 + def.x2 + 1) / 2) * C.TILE_SIZE;
                focusY = ((def.y1 + def.y2 + 1) / 2) * C.TILE_SIZE;
              } else {
                focusX = me.x * C.TILE_SIZE;
                focusY = me.y * C.TILE_SIZE;
              }
            }
          }
        }
        this.cam.x += (focusX - this.cam.x) * Math.min(1, dt * 7);
        this.cam.y += (focusY - this.cam.y) * Math.min(1, dt * 7);
      } else {
        // Fit whole dorm nicely on desktop so players have tactical overview
        const scale = Math.min(fitScale, 1.35);
        this.cam.scale += (scale - this.cam.scale) * Math.min(1, dt * 10);
        this.cam.x += (worldW / 2 - this.cam.x) * Math.min(1, dt * 10);
        this.cam.y += (worldH / 2 - this.cam.y) * Math.min(1, dt * 10);
      }
    }

    render(snap, myPlayerId, dt, timeSec) {
      if (!this.viewW || !this.viewH) this.resize();
      const ctx = this.ctx;
      ctx.save();
      ctx.scale(this.dpr, this.dpr);
      ctx.imageSmoothingEnabled = false;

      // Clear background
      ctx.fillStyle = '#090c10';
      ctx.fillRect(0, 0, this.viewW, this.viewH);

      if (!snap) {
        ctx.restore();
        return;
      }

      this._updateCamera(snap, myPlayerId, dt);

      // Update FX timers
      if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      if (this.lightsOutFlash > 0) this.lightsOutFlash = Math.max(0, this.lightsOutFlash - dt * 1.4);

      const shakeX = this.shakeTimer > 0 ? (Math.random() - 0.5) * 2 * this.shakeIntensity : 0;
      const shakeY = this.shakeTimer > 0 ? (Math.random() - 0.5) * 2 * this.shakeIntensity : 0;

      // World transform
      ctx.save();
      ctx.translate(this.viewW / 2 + shakeX, this.viewH / 2 + shakeY);
      ctx.scale(this.cam.scale, this.cam.scale);
      ctx.translate(-this.cam.x, -this.cam.y);

      // 1. Static tilemap
      ctx.drawImage(this.staticMapCanvas, 0, 0);

      const meStudent = snap.students.find((s) => s.id === myPlayerId);
      const myRoomId = meStudent && meStudent.inBed ? meStudent.roomId : null;

      // 2. Highlight own room border & unclaimed bed beacons during PREP
      if (snap.phase === C.PHASE.PREP && meStudent && meStudent.alive && !meStudent.inBed) {
        const pulse = 0.45 + 0.4 * Math.sin(timeSec * 6);
        for (const r of snap.rooms) {
          if (r.ownerId) continue;
          const def = this.mapData.rooms[r.id];
          ctx.strokeStyle = `rgba(232, 168, 56, ${pulse})`;
          ctx.lineWidth = 2;
          ctx.strokeRect(
            def.bedX * C.TILE_SIZE + 2,
            def.bedY * C.TILE_SIZE + 2,
            C.TILE_SIZE - 4,
            C.TILE_SIZE - 4
          );
          ctx.fillStyle = `rgba(232, 168, 56, ${pulse * 0.2})`;
          ctx.fillRect(
            def.x1 * C.TILE_SIZE,
            def.y1 * C.TILE_SIZE,
            (def.x2 - def.x1 + 1) * C.TILE_SIZE,
            (def.y2 - def.y1 + 1) * C.TILE_SIZE
          );
        }
      }

      if (myRoomId !== null) {
        const def = this.mapData.rooms[myRoomId];
        ctx.strokeStyle = 'rgba(232, 168, 56, 0.55)';
        ctx.lineWidth = 2;
        ctx.strokeRect(
          def.x1 * C.TILE_SIZE - 1,
          def.y1 * C.TILE_SIZE - 1,
          (def.x2 - def.x1 + 1) * C.TILE_SIZE + 2,
          (def.y2 - def.y1 + 1) * C.TILE_SIZE + 2
        );
      }

      // 3. Draw Rooms (Beds, Doors, Buildings)
      for (const r of snap.rooms) {
        const def = this.mapData.rooms[r.id];

        // Bed sprite
        const bedSprite = this.sprites.beds[r.bedLevel] || this.sprites.beds[1];
        ctx.drawImage(bedSprite, def.bedX * C.TILE_SIZE, def.bedY * C.TILE_SIZE, C.TILE_SIZE, C.TILE_SIZE);

        // If occupied and owner alive, draw sleeping head + Zzz
        if (r.ownerId) {
          const owner = snap.students.find((s) => s.id === r.ownerId);
          if (owner && owner.alive && owner.inBed) {
            const spr = this.sprites.students[owner.paletteId % this.sprites.students.length];
            ctx.drawImage(
              spr.sleepHead,
              def.bedX * C.TILE_SIZE + 2,
              def.bedY * C.TILE_SIZE + 2,
              24,
              12
            );
            // Floating Zzz
            const zOff = (timeSec * 12 + r.id * 7) % 14;
            ctx.fillStyle = 'rgba(255, 229, 143, 0.8)';
            ctx.font = 'bold 9px monospace';
            ctx.textAlign = 'center';
            ctx.fillText('z', def.bedX * C.TILE_SIZE + 24, def.bedY * C.TILE_SIZE + 12 - zOff * 0.5);
          }
          // Bed level tag
          this._drawBadge(ctx, def.bedX * C.TILE_SIZE + 16, def.bedY * C.TILE_SIZE + 30, `Lv${r.bedLevel}`, '#e8a838');
        }

        // Door sprite
        const dx = def.doorX * C.TILE_SIZE;
        const dy = def.doorY * C.TILE_SIZE;
        if (r.doorBroken) {
          // Broken splinters
          ctx.fillStyle = '#3d2817';
          ctx.fillRect(dx + 4, dy + 6, 8, 4);
          ctx.fillRect(dx + 18, dy + 20, 10, 4);
          ctx.fillRect(dx + 10, dy + 14, 6, 3);
        } else if (r.doorLocked) {
          const doorSpr = this.sprites.doors[r.doorLevel] || this.sprites.doors[1];
          ctx.drawImage(doorSpr, dx, dy, C.TILE_SIZE, C.TILE_SIZE);

          // Red flash when under attack
          if (r.underAttack && Math.floor(timeSec * 16) % 2 === 0) {
            ctx.fillStyle = 'rgba(217, 56, 58, 0.45)';
            ctx.fillRect(dx, dy, C.TILE_SIZE, C.TILE_SIZE);
          }
          // Green glow when repairing
          if (r.repairing) {
            ctx.strokeStyle = '#63e69e';
            ctx.lineWidth = 2;
            ctx.strokeRect(dx + 1, dy + 1, C.TILE_SIZE - 2, C.TILE_SIZE - 2);
          }

          // Door HP bar (always visible if damaged or owned by player)
          const hpPct = Math.max(0, Math.min(1, r.doorHp / r.doorMaxHp));
          if (hpPct < 1 || r.id === myRoomId || r.underAttack) {
            this._drawBar(ctx, dx + 2, dy - 6, C.TILE_SIZE - 4, 4, hpPct, hpPct < 0.35 ? '#ff4d4f' : '#52c47b');
          }
          this._drawBadge(ctx, dx + 16, dy + 31, `门${r.doorLevel}`, '#c7d3de');
        } else {
          // Unlocked open doorway indicator
          ctx.fillStyle = 'rgba(232, 168, 56, 0.14)';
          ctx.fillRect(dx + 4, dy + 4, C.TILE_SIZE - 8, C.TILE_SIZE - 8);
        }

        // Buildings inside room
        for (const b of r.buildings) {
          const bx = b.x * C.TILE_SIZE;
          const by = b.y * C.TILE_SIZE;
          if (b.type === 'turret') {
            this._drawTurret(ctx, bx, by, b.level, b.angle, b.disabled, timeSec);
          } else if (b.type === 'console') {
            const spr = this.sprites.consoles[b.level] || this.sprites.consoles[1];
            ctx.drawImage(spr, bx, by, C.TILE_SIZE, C.TILE_SIZE);
            this._drawBadge(ctx, bx + 16, by + 31, `Lv${b.level}`, '#38d9c0');
          } else if (this.sprites.tech[b.type]) {
            ctx.drawImage(this.sprites.tech[b.type], bx, by, C.TILE_SIZE, C.TILE_SIZE);
          }
        }

        // Owner name inside room corner
        if (r.ownerName) {
          const owner = snap.students.find((s) => s.id === r.ownerId);
          ctx.font = 'bold 10px monospace';
          ctx.textAlign = 'left';
          ctx.fillStyle = owner && owner.alive ? (r.id === myRoomId ? '#ffd166' : '#a8b7c4') : '#6e4545';
          ctx.fillText(
            owner && owner.alive ? r.ownerName : `${r.ownerName}(淘汰)`,
            def.x1 * C.TILE_SIZE + 4,
            def.y1 * C.TILE_SIZE + 11
          );
        }
      }

      // 4. Hover & Selected tile highlight (for own room)
      if (myRoomId !== null) {
        const myDef = this.mapData.rooms[myRoomId];
        const drawTileFrame = (tile, color) => {
          if (!tile) return;
          const inRoom =
            (tile.tx >= myDef.x1 && tile.tx <= myDef.x2 && tile.ty >= myDef.y1 && tile.ty <= myDef.y2) ||
            (tile.tx === myDef.doorX && tile.ty === myDef.doorY);
          if (!inRoom) return;
          ctx.strokeStyle = color;
          ctx.lineWidth = 2;
          ctx.strokeRect(
            tile.tx * C.TILE_SIZE + 1,
            tile.ty * C.TILE_SIZE + 1,
            C.TILE_SIZE - 2,
            C.TILE_SIZE - 2
          );
        };
        drawTileFrame(this.hoverTile, 'rgba(255, 209, 102, 0.55)');
        drawTileFrame(this.selectedTile, '#ffd166');
      }

      // 5. Draw Students walking outside bed
      for (const s of snap.students) {
        if (!s.alive || s.inBed) continue;
        let pos = this.interpStudents.get(s.id);
        if (!pos) {
          pos = { x: s.x, y: s.y };
          this.interpStudents.set(s.id, pos);
        } else {
          pos.x += (s.x - pos.x) * Math.min(1, dt * 16);
          pos.y += (s.y - pos.y) * Math.min(1, dt * 16);
        }

        const px = pos.x * C.TILE_SIZE;
        const py = pos.y * C.TILE_SIZE;
        const frameIdx = Math.floor(timeSec * 8) % 2;
        const sprSet = this.sprites.students[s.paletteId % this.sprites.students.length];
        const img = frameIdx === 0 ? sprSet.f0 : sprSet.f1;

        // Ground shadow
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.beginPath();
        ctx.ellipse(px, py + 11, 9, 4, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.save();
        ctx.translate(px, py);
        if (s.facing < 0) ctx.scale(-1, 1);
        ctx.drawImage(img, -14, -18, 28, 28);
        ctx.restore();

        // Nameplate
        ctx.font = 'bold 10px monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = s.id === myPlayerId ? '#ffd166' : '#dce6f0';
        ctx.fillText(s.name, px, py - 20);
      }

      // 6. Draw Nightmare Hunter
      const h = snap.hunter;
      if (h && h.alive && (h.active || snap.phase === C.PHASE.PREP)) {
        if (!this.interpHunter) {
          this.interpHunter = { x: h.x, y: h.y };
        } else {
          this.interpHunter.x += (h.x - this.interpHunter.x) * Math.min(1, dt * 16);
          this.interpHunter.y += (h.y - this.interpHunter.y) * Math.min(1, dt * 16);
        }
        const hx = this.interpHunter.x * C.TILE_SIZE;
        const hy = this.interpHunter.y * C.TILE_SIZE;

        // Ominous dark-crimson aura beneath Hunter
        const auraR = h.raging ? 34 : 24;
        const grad = ctx.createRadialGradient(hx, hy, 4, hx, hy, auraR);
        grad.addColorStop(0, h.raging ? 'rgba(255, 59, 69, 0.55)' : 'rgba(180, 28, 38, 0.35)');
        grad.addColorStop(1, 'rgba(180, 28, 38, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(hx, hy, auraR, 0, Math.PI * 2);
        ctx.fill();

        // Healing glow when standing on altar
        if (h.healingNow) {
          ctx.strokeStyle = '#ff5252';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(hx, hy, 18 + Math.sin(timeSec * 10) * 3, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Hunter pixel boss sprite (bigger than students!)
        const hFrames = h.raging ? this.sprites.hunter.rage : this.sprites.hunter.normal;
        const hImg = hFrames[Math.floor(timeSec * (h.raging ? 12 : 6)) % 2];
        ctx.save();
        ctx.translate(hx, hy);
        if (!h.active) ctx.globalAlpha = 0.45;
        if (h.facing < 0) ctx.scale(-1, 1);
        ctx.drawImage(hImg, -20, -24, 40, 40);
        ctx.restore();

        // Swipe slash FX
        if (h.swiping) {
          ctx.strokeStyle = '#ff5252';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(hx + h.facing * 12, hy - 2, 16, -0.8, 0.8);
          ctx.stroke();
        }

        // Stunned indicator
        if (h.stunned) {
          ctx.fillStyle = '#ffd166';
          ctx.font = 'bold 11px monospace';
          ctx.textAlign = 'center';
          ctx.fillText('★ 晕眩 ★', hx, hy - 38);
        }

        // Hunter HP bar & Level tag
        this._drawBar(ctx, hx - 22, hy - 31, 44, 5, h.hp / h.maxHp, '#e03131');
        ctx.font = 'bold 10px monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ff8787';
        ctx.fillText(`Lv.${h.level} ${h.name}`, hx, hy - 34);
      }

      // 7. Draw Projectiles
      for (const p of snap.projectiles) {
        const px = p.x * C.TILE_SIZE;
        const py = p.y * C.TILE_SIZE;
        const sz = p.level >= 5 ? 7 : 5;
        ctx.fillStyle = p.color;
        ctx.fillRect(px - sz / 2, py - sz / 2, sz, sz);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(px - 1, py - 1, 2, 2);
      }

      // 8. Dark Lights-Out Atmosphere Overlay
      this._drawAtmosphere(ctx, snap, timeSec);

      // 9. SOS Radar Rings
      for (let i = this.sosRings.length - 1; i >= 0; i--) {
        const ring = this.sosRings[i];
        ring.age += dt;
        if (ring.age >= ring.maxAge) {
          this.sosRings.splice(i, 1);
          continue;
        }
        const pct = (ring.age % 1.0);
        const rx = ring.x * C.TILE_SIZE;
        const ry = ring.y * C.TILE_SIZE;
        ctx.strokeStyle = `rgba(255, 92, 92, ${1 - pct})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(rx, ry, 10 + pct * 65, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#ff8787';
        ctx.font = 'bold 11px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`⚠ ${ring.sender} 求救!`, rx, ry - 22);
      }

      // 10. Particles
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const pt = this.particles[i];
        pt.life -= dt;
        if (pt.life <= 0) {
          this.particles.splice(i, 1);
          continue;
        }
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
        ctx.fillStyle = pt.color;
        ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
      }
      ctx.globalAlpha = 1;

      // 11. Floating Combat Text
      for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
        const ft = this.floatingTexts[i];
        ft.life -= dt;
        if (ft.life <= 0) {
          this.floatingTexts.splice(i, 1);
          continue;
        }
        ft.y -= 26 * dt;
        ctx.globalAlpha = Math.min(1, ft.life * 2);
        ctx.font = `bold ${ft.size}px monospace`;
        ctx.textAlign = 'center';
        ctx.fillStyle = '#090c10';
        ctx.fillText(ft.text, ft.x + 1, ft.y + 1);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, ft.x, ft.y);
      }
      ctx.globalAlpha = 1;

      ctx.restore(); // End world transform

      // Lights-out dramatic flash vignette
      if (this.lightsOutFlash > 0) {
        ctx.fillStyle = `rgba(140, 15, 20, ${this.lightsOutFlash * 0.35})`;
        ctx.fillRect(0, 0, this.viewW, this.viewH);
      }

      ctx.restore();
    }

    _drawTurret(ctx, bx, by, level, angle, disabled, timeSec) {
      const cx = bx + 16;
      const cy = by + 16;

      // Steel octagonal pedestal
      ctx.fillStyle = '#182026';
      ctx.fillRect(bx + 4, by + 4, 24, 24);
      ctx.fillStyle = level >= 5 ? '#264a47' : '#3a4652';
      ctx.fillRect(bx + 6, by + 6, 20, 20);
      ctx.fillStyle = '#1f2830';
      ctx.fillRect(bx + 9, by + 9, 14, 14);

      // Rotating barrel
      const barrelColor = [
        null,
        '#9aa8b5',
        '#c7a563',
        '#d97b38',
        '#57b8ad',
        '#38d9c0',
        '#69c0ff',
        '#ffe58f',
      ][level] || '#9aa8b5';

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle || 0);

      // Barrel mount
      ctx.fillStyle = '#13181d';
      ctx.fillRect(-6, -6, 12, 12);
      ctx.fillStyle = barrelColor;
      ctx.fillRect(-4, -4, 8, 8);

      // Double or heavy barrel based on level
      if (level >= 2 && level <= 3) {
        ctx.fillStyle = '#13181d';
        ctx.fillRect(2, -5, 13, 4);
        ctx.fillRect(2, 1, 13, 4);
        ctx.fillStyle = barrelColor;
        ctx.fillRect(3, -4, 11, 2);
        ctx.fillRect(3, 2, 11, 2);
      } else if (level >= 4) {
        ctx.fillStyle = '#13181d';
        ctx.fillRect(2, -6, 15, 12);
        ctx.fillStyle = barrelColor;
        ctx.fillRect(3, -4, 13, 3);
        ctx.fillRect(3, 1, 13, 3);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(13, -3, 2, 6);
      } else {
        ctx.fillStyle = '#13181d';
        ctx.fillRect(2, -3, 12, 6);
        ctx.fillStyle = barrelColor;
        ctx.fillRect(3, -2, 10, 4);
      }
      ctx.restore();

      // EMP Disabled overlay
      if (disabled) {
        ctx.strokeStyle = Math.floor(timeSec * 14) % 2 === 0 ? '#7ef2e2' : '#ff5c5c';
        ctx.lineWidth = 2;
        ctx.strokeRect(bx + 3, by + 3, 26, 26);
      }

      this._drawBadge(ctx, bx + 16, by + 31, `炮${level}`, barrelColor);
    }

    _drawAtmosphere(ctx, snap, timeSec) {
      const worldW = C.MAP_COLS * C.TILE_SIZE;
      const worldH = C.MAP_ROWS * C.TILE_SIZE;

      if (snap.phase === C.PHASE.PREP) {
        // Subtle dim late-evening tint
        ctx.fillStyle = 'rgba(8, 12, 18, 0.16)';
        ctx.fillRect(0, 0, worldW, worldH);
        return;
      }

      // Midnight lights-out ambience (keeps gameplay readable while moody!)
      const flicker = 0.28 + 0.025 * Math.sin(timeSec * 3.1) * Math.sin(timeSec * 17.3);
      ctx.fillStyle = `rgba(5, 8, 13, ${flicker})`;
      ctx.fillRect(0, 0, worldW, worldH);

      // Warm bedside lamp glow inside occupied intact rooms
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const r of snap.rooms) {
        if (!r.ownerId || r.doorBroken) continue;
        const def = this.mapData.rooms[r.id];
        const gx = (def.bedX + 0.5) * C.TILE_SIZE;
        const gy = (def.bedY + 0.5) * C.TILE_SIZE;
        const grad = ctx.createRadialGradient(gx, gy, 8, gx, gy, 105);
        grad.addColorStop(0, 'rgba(232, 168, 56, 0.13)');
        grad.addColorStop(1, 'rgba(232, 168, 56, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(
          def.x1 * C.TILE_SIZE,
          def.y1 * C.TILE_SIZE,
          (def.x2 - def.x1 + 1) * C.TILE_SIZE,
          (def.y2 - def.y1 + 1) * C.TILE_SIZE
        );
      }
      ctx.restore();
    }

    _drawBar(ctx, x, y, w, h, pct, color) {
      const clamped = Math.max(0, Math.min(1, pct));
      ctx.fillStyle = '#090c10';
      ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
      ctx.fillStyle = '#252c35';
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = color;
      ctx.fillRect(x, y, Math.round(w * clamped), h);
    }

    _drawBadge(ctx, cx, y, text, color) {
      ctx.font = 'bold 9px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#07090c';
      ctx.fillText(text, cx + 1, y + 1);
      ctx.fillStyle = color;
      ctx.fillText(text, cx, y);
    }
  }

  root.ND_RENDERER = { DormRenderer };
})(window);
