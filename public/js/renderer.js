// High-Definition 2D Dark Gothic Chibi Renderer for Nightmare Dorm (熄灯宿舍).
// Features 2.5D wall drop shadows, cozy dorm rugs, animated chibi students & evolving Hunter boss,
// turret recoil & projectile trails, door damage cracks, and atmospheric corridor sconces.
(function (root) {
  const C = root.ND_CONST;
  const M = root.ND_MAP;

  class DormRenderer {
    constructor(canvas, sprites) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.sprites = sprites;
      this.mapData = M.buildBaseMap();

      // Bake static map base at 2x resolution for crisp rendering on retina displays
      this.staticScale = 2;
      this.staticMapCanvas = this._bakeStaticMap();

      this.cam = {
        x: (C.MAP_COLS * C.TILE_SIZE) / 2,
        y: (C.MAP_ROWS * C.TILE_SIZE) / 2,
        scale: 1,
        followMode: false,
      };

      this.particles = [];
      this.floatingTexts = [];
      this.sosRings = [];
      this.muzzleFlashes = []; // { x, y, angle, color, life }
      this.turretRecoil = new Map(); // "x,y" -> recoilAmt (0..1)
      this.projTrails = new Map(); // projId -> [{x, y}]
      this.shakeTimer = 0;
      this.shakeIntensity = 0;
      this.lightsOutFlash = 0;

      this.interpStudents = new Map();
      this.interpHunter = null;

      this.selectedTile = null;
      this.hoverTile = null;
    }

    _bakeStaticMap() {
      const S = this.staticScale;
      const T = C.TILE_SIZE * S;
      const w = C.MAP_COLS * T;
      const h = C.MAP_ROWS * T;
      const off = document.createElement('canvas');
      off.width = w;
      off.height = h;
      const ctx = off.getContext('2d');
      ctx.imageSmoothingEnabled = true;

      for (let y = 0; y < C.MAP_ROWS; y++) {
        for (let x = 0; x < C.MAP_COLS; x++) {
          const t = this.mapData.grid[y][x];
          const px = x * T;
          const py = y * T;

          if (t === C.TILE.WALL) {
            ctx.drawImage(this.sprites.wall, px, py, T, T);
          } else if (t === C.TILE.ROOM_FLOOR || t === C.TILE.BED) {
            const v = (x + y) % this.sprites.roomFloor.length;
            ctx.drawImage(this.sprites.roomFloor[v], px, py, T, T);
          } else {
            const v = (x * 7 + y * 13) % this.sprites.corridor.length;
            ctx.drawImage(this.sprites.corridor[v], px, py, T, T);
            if (t === C.TILE.HEAL_ALTAR) {
              ctx.drawImage(this.sprites.healAltar, px, py, T, T);
            } else if (t === C.TILE.HUNTER_SPAWN) {
              ctx.drawImage(this.sprites.hunterSpawn, px, py, T, T);
            }
          }
        }
      }

      // 2.5D ambient occlusion shadows cast south of every wall onto non-wall tiles
      for (let y = 1; y < C.MAP_ROWS; y++) {
        for (let x = 0; x < C.MAP_COLS; x++) {
          if (this.mapData.grid[y][x] !== C.TILE.WALL && this.mapData.grid[y - 1][x] === C.TILE.WALL) {
            const grad = ctx.createLinearGradient(0, y * T, 0, y * T + 18);
            grad.addColorStop(0, 'rgba(0, 0, 0, 0.45)');
            grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
            ctx.fillStyle = grad;
            ctx.fillRect(x * T, y * T, T, 18);
          }
        }
      }

      // Cozy woven bedside rugs inside every dorm room + crisp room plaques on opposite wall
      const rugColors = ['#5c2c2c', '#2d4a57', '#4a3d29', '#3d2c4a', '#5c4324', '#2b4a3d'];
      for (const r of this.mapData.rooms) {
        const rugX = (r.bedX - 0.15) * T;
        const rugY = (r.bedY + 0.15) * T;
        ctx.fillStyle = rugColors[r.id % rugColors.length];
        ctx.globalAlpha = 0.55;
        ctx.fillRect(rugX, rugY, T * 1.3, T * 1.15);
        ctx.strokeStyle = 'rgba(255, 224, 150, 0.32)';
        ctx.lineWidth = 2;
        ctx.strokeRect(rugX + 4, rugY + 4, T * 1.3 - 8, T * 1.15 - 8);
        ctx.globalAlpha = 1;

        // Room plaque on the wall opposite the doorway
        ctx.font = `bold ${11 * S}px monospace`;
        ctx.textAlign = 'center';
        const cx = ((r.x1 + r.x2 + 1) / 2) * T;
        const plaqueWallRow = r.doorY < r.y1 ? r.y2 + 1 : r.y1 - 1;
        const wy = plaqueWallRow * T + 14 * S;
        const labelW = Math.max(58, r.name.length * 10 + 14) * S;
        ctx.fillStyle = '#0c1015';
        ctx.fillRect(cx - labelW / 2, wy - 10 * S, labelW, 15 * S);
        ctx.strokeStyle = '#364452';
        ctx.lineWidth = 2;
        ctx.strokeRect(cx - labelW / 2, wy - 10 * S, labelW, 15 * S);
        ctx.fillStyle = '#c2d0dc';
        ctx.fillText(r.name, cx, wy + 2 * S);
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
          case 'shoot': {
            if (ev.roomId === myRoomId || Math.random() < 0.35) {
              audio.playShoot(ev.level);
            }
            const tx = Math.floor(ev.x);
            const ty = Math.floor(ev.y);
            this.turretRecoil.set(`${tx},${ty}`, 1.0);
            this.muzzleFlashes.push({ x: ev.x, y: ev.y, level: ev.level, life: 0.1 });
            this._spawnParticles(ev.x, ev.y, '#ffd166', 4, 2.4);
            break;
          }
          case 'hit_hunter':
            this._spawnParticles(ev.x, ev.y, ev.color || '#ff5c5c', 6, 3.4);
            this._spawnText(ev.x, ev.y - 0.65, `-${ev.dmg}`, ev.color || '#ffd166', 12);
            break;
          case 'hit_door':
            if (ev.roomId === myRoomId || Math.random() < 0.5) {
              audio.playDoorHit();
            }
            if (ev.roomId === myRoomId) {
              this.shakeTimer = 0.14;
              this.shakeIntensity = 4;
            }
            this._spawnParticles(ev.x, ev.y, '#ffb347', 7, 3.2);
            this._spawnText(ev.x, ev.y - 0.5, `-${ev.dmg}`, '#ff5c5c', 13);
            break;
          case 'door_break':
            audio.playDoorBreak();
            this.shakeTimer = 0.35;
            this.shakeIntensity = 7;
            this._spawnParticles(ev.x, ev.y, '#a66b38', 22, 4.8);
            this._spawnText(ev.x, ev.y - 0.5, '破门!', '#ff3b45', 16);
            break;
          case 'build':
            if (ev.roomId === myRoomId) audio.playBuild();
            this._spawnParticles(ev.x, ev.y, '#38d9c0', 10, 2.8);
            this._spawnText(ev.x, ev.y - 0.45, `Lv.${ev.level}`, '#7ef2e2', 12);
            break;
          case 'claim_bed':
            if (ev.studentId === myPlayerId) audio.playClaimBed();
            this._spawnParticles(ev.x, ev.y, '#ffd166', 12, 2.6);
            break;
          case 'repair':
            if (ev.roomId === myRoomId) audio.playRepair();
            this._spawnParticles(ev.x, ev.y, '#63e69e', 14, 2.8);
            this._spawnText(ev.x, ev.y - 0.5, '紧急维修!', '#63e69e', 13);
            break;
          case 'level_up':
            audio.playLevelUp();
            this.shakeTimer = 0.28;
            this.shakeIntensity = 5;
            this._spawnParticles(ev.x, ev.y, '#ff3b45', 20, 4.4);
            this._spawnText(ev.x, ev.y - 0.9, `猛鬼 Lv.${ev.level}!`, '#ff5c5c', 16);
            break;
          case 'rage':
            audio.playRage();
            this._spawnParticles(ev.x, ev.y, '#ff3b45', 16, 4.5);
            this._spawnText(ev.x, ev.y - 0.9, '狂暴!', '#ff5252', 15);
            break;
          case 'terror':
            audio.playTerror();
            this._spawnParticles(ev.x, ev.y, '#7ef2e2', 20, 5.0);
            this._spawnText(ev.x, ev.y - 0.9, '震慑EMP!', '#7ef2e2', 15);
            break;
          case 'talisman_stun':
            audio.playStun();
            this._spawnParticles(ev.x, ev.y, '#ffd166', 16, 3.8);
            this._spawnText(ev.x, ev.y - 0.9, '镇魂定身!', '#ffd166', 15);
            break;
          case 'sos_ping':
            audio.playSos();
            this.sosRings.push({ x: ev.x, y: ev.y, sender: ev.sender, age: 0, maxAge: 3.5 });
            break;
          case 'eliminate':
            audio.playEliminate();
            this.shakeTimer = 0.32;
            this.shakeIntensity = 6;
            this._spawnParticles(ev.x, ev.y, '#d9383a', 24, 4.2);
            this._spawnText(ev.x, ev.y - 0.7, '淘汰!', '#ff3b45', 16);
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
          size: 2.2 + Math.random() * 2.5,
          color,
          life: 0.28 + Math.random() * 0.3,
          maxLife: 0.58,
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

      const isCompact = this.viewW < 780;
      if (isCompact || this.cam.followMode) {
        const targetScale = Math.max(fitScale, isCompact ? 1.15 : 1.38);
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
        const scale = Math.min(fitScale, 1.38);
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
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      ctx.fillStyle = '#080b0f';
      ctx.fillRect(0, 0, this.viewW, this.viewH);

      if (!snap) {
        ctx.restore();
        return;
      }

      this._updateCamera(snap, myPlayerId, dt);

      if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      if (this.lightsOutFlash > 0) this.lightsOutFlash = Math.max(0, this.lightsOutFlash - dt * 1.4);

      // Decay turret recoil
      for (const [key, val] of this.turretRecoil.entries()) {
        const next = val - dt * 6;
        if (next <= 0) this.turretRecoil.delete(key);
        else this.turretRecoil.set(key, next);
      }

      const shakeX = this.shakeTimer > 0 ? (Math.random() - 0.5) * 2 * this.shakeIntensity : 0;
      const shakeY = this.shakeTimer > 0 ? (Math.random() - 0.5) * 2 * this.shakeIntensity : 0;

      ctx.save();
      ctx.translate(this.viewW / 2 + shakeX, this.viewH / 2 + shakeY);
      ctx.scale(this.cam.scale, this.cam.scale);
      ctx.translate(-this.cam.x, -this.cam.y);

      // 1. High-res Static Tilemap
      ctx.drawImage(
        this.staticMapCanvas,
        0,
        0,
        C.MAP_COLS * C.TILE_SIZE,
        C.MAP_ROWS * C.TILE_SIZE
      );

      // Animated pulse rings on the 4 corner healing altars
      for (const a of C.HEAL_ALTARS) {
        const ax = (a.x + 0.5) * C.TILE_SIZE;
        const ay = (a.y + 0.5) * C.TILE_SIZE;
        const pulse = 10 + Math.sin(timeSec * 3.5) * 2.5;
        ctx.strokeStyle = 'rgba(255, 82, 82, 0.35)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(ax, ay, pulse, 0, Math.PI * 2);
        ctx.stroke();
      }

      const meStudent = snap.students.find((s) => s.id === myPlayerId);
      const myRoomId = meStudent && meStudent.inBed ? meStudent.roomId : null;

      // 2. Unclaimed room beacons during PREP
      if (snap.phase === C.PHASE.PREP && meStudent && meStudent.alive && !meStudent.inBed) {
        const pulse = 0.4 + 0.38 * Math.sin(timeSec * 6);
        for (const r of snap.rooms) {
          if (r.ownerId) continue;
          const def = this.mapData.rooms[r.id];
          ctx.strokeStyle = `rgba(255, 209, 102, ${pulse})`;
          ctx.lineWidth = 2;
          ctx.strokeRect(
            def.bedX * C.TILE_SIZE + 2,
            def.bedY * C.TILE_SIZE + 2,
            C.TILE_SIZE - 4,
            C.TILE_SIZE - 4
          );
          ctx.fillStyle = `rgba(232, 168, 56, ${pulse * 0.14})`;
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
        ctx.strokeStyle = 'rgba(232, 168, 56, 0.6)';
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

        // Chibi sleeping student tucked onto pillow
        if (r.ownerId) {
          const owner = snap.students.find((s) => s.id === r.ownerId);
          if (owner && owner.alive && owner.inBed) {
            this.sprites.drawSleepingStudent(
              ctx,
              owner.paletteId,
              def.bedX * C.TILE_SIZE,
              def.bedY * C.TILE_SIZE,
              C.TILE_SIZE,
              timeSec,
              r.underAttack
            );
          }
          this._drawBadge(ctx, def.bedX * C.TILE_SIZE + 16, def.bedY * C.TILE_SIZE + 31, `Lv${r.bedLevel}`, '#ffd166');
        }

        // Door sprite
        const dx = def.doorX * C.TILE_SIZE;
        const dy = def.doorY * C.TILE_SIZE;
        if (r.doorBroken) {
          // Splintered debris
          ctx.fillStyle = '#3d2817';
          ctx.fillRect(dx + 4, dy + 6, 9, 4);
          ctx.fillRect(dx + 17, dy + 20, 10, 4);
          ctx.fillRect(dx + 9, dy + 15, 7, 3);
        } else if (r.doorLocked) {
          const doorSpr = this.sprites.doors[r.doorLevel] || this.sprites.doors[1];
          ctx.drawImage(doorSpr, dx, dy, C.TILE_SIZE, C.TILE_SIZE);

          const hpPct = Math.max(0, Math.min(1, r.doorHp / r.doorMaxHp));
          // Dynamic damage cracks on hurt doors
          if (hpPct < 0.7) {
            ctx.strokeStyle = 'rgba(10, 12, 16, 0.85)';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(dx + 8, dy + 10); ctx.lineTo(dx + 15, dy + 16); ctx.lineTo(dx + 12, dy + 23);
            if (hpPct < 0.35) {
              ctx.moveTo(dx + 24, dy + 8); ctx.lineTo(dx + 17, dy + 16); ctx.lineTo(dx + 23, dy + 25);
            }
            ctx.stroke();
          }

          if (r.underAttack && Math.floor(timeSec * 16) % 2 === 0) {
            ctx.fillStyle = 'rgba(220, 50, 55, 0.42)';
            ctx.fillRect(dx + 2, dy + 2, C.TILE_SIZE - 4, C.TILE_SIZE - 4);
          }
          if (r.repairing) {
            ctx.strokeStyle = '#63e69e';
            ctx.lineWidth = 2;
            ctx.strokeRect(dx + 1, dy + 1, C.TILE_SIZE - 2, C.TILE_SIZE - 2);
          }

          if (hpPct < 1 || r.id === myRoomId || r.underAttack) {
            this._drawBar(ctx, dx + 2, dy - 6, C.TILE_SIZE - 4, 4, hpPct, hpPct < 0.35 ? '#ff4d4f' : '#52c47b');
          }
          this._drawBadge(ctx, dx + 16, dy + 31, `门${r.doorLevel}`, '#d6e2ed');
        } else {
          ctx.fillStyle = 'rgba(232, 168, 56, 0.14)';
          ctx.fillRect(dx + 4, dy + 4, C.TILE_SIZE - 8, C.TILE_SIZE - 8);
        }

        // Buildings inside room
        for (const b of r.buildings) {
          const bx = b.x * C.TILE_SIZE;
          const by = b.y * C.TILE_SIZE;
          if (b.type === 'turret') {
            const recoil = this.turretRecoil.get(`${b.x},${b.y}`) || 0;
            this._drawTurret(ctx, bx, by, b.level, b.angle, b.disabled, recoil, timeSec);
          } else if (b.type === 'console') {
            const spr = this.sprites.consoles[b.level] || this.sprites.consoles[1];
            ctx.drawImage(spr, bx, by, C.TILE_SIZE, C.TILE_SIZE);
            this._drawBadge(ctx, bx + 16, by + 31, `Lv${b.level}`, '#7ef2e2');
          } else if (this.sprites.tech[b.type]) {
            ctx.drawImage(this.sprites.tech[b.type], bx, by, C.TILE_SIZE, C.TILE_SIZE);
            // Ambient animated accents on tech buildings
            if (b.type === 'talisman') {
              const glow = 0.2 + 0.2 * Math.sin(timeSec * 5 + b.x);
              ctx.fillStyle = `rgba(255, 209, 102, ${glow})`;
              ctx.beginPath(); ctx.arc(bx + 16, by + 14, 11, 0, Math.PI * 2); ctx.fill();
            } else if (b.type === 'fridge') {
              ctx.fillStyle = 'rgba(182, 234, 248, 0.45)';
              const fy = by + 18 - ((timeSec * 14 + b.x * 5) % 12);
              ctx.beginPath(); ctx.arc(bx + 16 + Math.sin(timeSec * 4) * 4, fy, 2, 0, Math.PI * 2); ctx.fill();
            }
          }
        }

        // Owner label
        if (r.ownerName) {
          const owner = snap.students.find((s) => s.id === r.ownerId);
          ctx.font = 'bold 10px monospace';
          ctx.textAlign = 'left';
          ctx.fillStyle = owner && owner.alive ? (r.id === myRoomId ? '#ffd166' : '#b8c7d4') : '#754b4b';
          ctx.fillText(
            owner && owner.alive ? r.ownerName : `${r.ownerName}(淘汰)`,
            def.x1 * C.TILE_SIZE + 4,
            def.y1 * C.TILE_SIZE + 11
          );
        }
      }

      // 4. Hover & Selected tile frame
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

      // 5. Draw Walking Chibi Students
      for (const s of snap.students) {
        if (!s.alive || s.inBed) continue;
        let pos = this.interpStudents.get(s.id);
        let isWalking = false;
        if (!pos) {
          pos = { x: s.x, y: s.y };
          this.interpStudents.set(s.id, pos);
        } else {
          const moveD = Math.hypot(s.x - pos.x, s.y - pos.y);
          isWalking = moveD > 0.015;
          pos.x += (s.x - pos.x) * Math.min(1, dt * 16);
          pos.y += (s.y - pos.y) * Math.min(1, dt * 16);
        }

        const px = pos.x * C.TILE_SIZE;
        const py = pos.y * C.TILE_SIZE;
        const hunterNear = snap.hunter && snap.hunter.active && Math.hypot(snap.hunter.x - s.x, snap.hunter.y - s.y) < 6;

        ctx.save();
        ctx.translate(px, py);
        this.sprites.drawChibiStudent(ctx, s.paletteId, timeSec, s.facing, isWalking, hunterNear);
        ctx.restore();

        // Nameplate
        ctx.font = 'bold 10px monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#07090d';
        ctx.fillText(s.name, px + 1, py - 24);
        ctx.fillStyle = s.id === myPlayerId ? '#ffd166' : '#e0eaf5';
        ctx.fillText(s.name, px, py - 25);
      }

      // 6. Draw Evolving Nightmare Hunter Boss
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

        // Ominous pulsing crimson aura
        const auraR = h.raging ? 44 : 30;
        const grad = ctx.createRadialGradient(hx, hy, 5, hx, hy, auraR);
        grad.addColorStop(0, h.raging ? 'rgba(255, 59, 69, 0.58)' : 'rgba(185, 24, 38, 0.38)');
        grad.addColorStop(1, 'rgba(185, 24, 38, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(hx, hy, auraR, 0, Math.PI * 2);
        ctx.fill();

        if (h.healingNow) {
          ctx.strokeStyle = '#ff5252';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(hx, hy, 22 + Math.sin(timeSec * 10) * 3, 0, Math.PI * 2);
          ctx.stroke();
        }

        ctx.save();
        ctx.translate(hx, hy);
        if (!h.active) ctx.globalAlpha = 0.5;
        this.sprites.drawHunterBoss(ctx, h, timeSec);
        ctx.restore();

        if (h.stunned) {
          ctx.fillStyle = '#ffd166';
          ctx.font = 'bold 11px monospace';
          ctx.textAlign = 'center';
          ctx.fillText('★ 镇魂定身 ★', hx, hy - 44);
        }

        this._drawBar(ctx, hx - 24, hy - 37, 48, 5, h.hp / h.maxHp, '#e03131');
        ctx.font = 'bold 10px monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#07090d';
        ctx.fillText(`Lv.${h.level} ${h.name}`, hx + 1, hy - 40);
        ctx.fillStyle = '#ff8787';
        ctx.fillText(`Lv.${h.level} ${h.name}`, hx, hy - 41);
      }

      // 7. Draw Projectiles with glowing tapered energy trails
      const liveProjIds = new Set();
      for (const p of snap.projectiles) {
        liveProjIds.add(p.id);
        const px = p.x * C.TILE_SIZE;
        const py = p.y * C.TILE_SIZE;
        let trail = this.projTrails.get(p.id);
        if (!trail) {
          trail = [];
          this.projTrails.set(p.id, trail);
        }
        trail.push({ x: px, y: py });
        if (trail.length > 5) trail.shift();

        // Trail
        if (trail.length >= 2) {
          ctx.strokeStyle = p.color;
          ctx.lineCap = 'round';
          ctx.lineWidth = p.level >= 5 ? 4.5 : 3;
          ctx.globalAlpha = 0.55;
          ctx.beginPath();
          ctx.moveTo(trail[0].x, trail[0].y);
          for (let i = 1; i < trail.length; i++) ctx.lineTo(trail[i].x, trail[i].y);
          ctx.stroke();
          ctx.globalAlpha = 1;
        }

        // Glowing bolt core
        const r = p.level >= 5 ? 4.2 : 3.2;
        ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(px, py, r * 0.5, 0, Math.PI * 2); ctx.fill();
      }
      for (const id of this.projTrails.keys()) {
        if (!liveProjIds.has(id)) this.projTrails.delete(id);
      }

      // Muzzle flashes
      for (let i = this.muzzleFlashes.length - 1; i >= 0; i--) {
        const mf = this.muzzleFlashes[i];
        mf.life -= dt;
        if (mf.life <= 0) {
          this.muzzleFlashes.splice(i, 1);
          continue;
        }
        const fx = mf.x * C.TILE_SIZE;
        const fy = mf.y * C.TILE_SIZE;
        ctx.fillStyle = `rgba(255, 232, 145, ${mf.life * 8})`;
        ctx.beginPath();
        ctx.arc(fx, fy, 8 + mf.level, 0, Math.PI * 2);
        ctx.fill();
      }

      // 8. Dark Lights-Out Atmosphere + Corridor Sconces + Warm Dorm Lamps
      this._drawAtmosphere(ctx, snap, timeSec);

      // 9. SOS Radar Rings
      for (let i = this.sosRings.length - 1; i >= 0; i--) {
        const ring = this.sosRings[i];
        ring.age += dt;
        if (ring.age >= ring.maxAge) {
          this.sosRings.splice(i, 1);
          continue;
        }
        const pct = ring.age % 1.0;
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
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size * 0.55, 0, Math.PI * 2);
        ctx.fill();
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

      ctx.restore();

      if (this.lightsOutFlash > 0) {
        ctx.fillStyle = `rgba(140, 15, 20, ${this.lightsOutFlash * 0.35})`;
        ctx.fillRect(0, 0, this.viewW, this.viewH);
      }

      ctx.restore();
    }

    _drawTurret(ctx, bx, by, level, angle, disabled, recoil, timeSec) {
      const cx = bx + 16;
      const cy = by + 16;
      const tierColor = [
        null,
        '#b89c6a',
        '#d49844',
        '#e87338',
        '#56c7b8',
        '#38d9c0',
        '#69c0ff',
        '#ffe58f',
      ][level] || '#b89c6a';

      // Ground shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.beginPath(); ctx.ellipse(cx, cy + 9, 12, 5, 0, 0, Math.PI * 2); ctx.fill();

      // Circular tripod base
      ctx.fillStyle = level >= 5 ? '#1f4240' : '#2f3a45';
      ctx.strokeStyle = '#0b0f14';
      ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.arc(cx, cy, 11.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

      // Inner turret ring
      ctx.fillStyle = '#1b232b';
      ctx.beginPath(); ctx.arc(cx, cy, 7.5, 0, Math.PI * 2); ctx.fill();

      // Rotating barrel assembly with recoil kickback!
      const kick = recoil * 3.5;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle || 0);
      ctx.translate(-kick, 0);

      ctx.strokeStyle = '#0b0f14';
      ctx.lineWidth = 1.6;
      if (level >= 2 && level <= 3) {
        // Twin barrels
        ctx.fillStyle = tierColor;
        ctx.fillRect(2, -5.5, 13, 3.8); ctx.strokeRect(2, -5.5, 13, 3.8);
        ctx.fillRect(2, 1.7, 13, 3.8); ctx.strokeRect(2, 1.7, 13, 3.8);
      } else if (level >= 4) {
        // Heavy railgun / plasma cannon
        ctx.fillStyle = '#202b36';
        ctx.fillRect(1, -6, 15, 12); ctx.strokeRect(1, -6, 15, 12);
        ctx.fillStyle = tierColor;
        ctx.fillRect(3, -3.8, 13, 2.5);
        ctx.fillRect(3, 1.3, 13, 2.5);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(13, -3.5, 2.5, 7);
      } else {
        // Classic rounded cannon
        ctx.fillStyle = tierColor;
        ctx.fillRect(2, -3.2, 12, 6.4); ctx.strokeRect(2, -3.2, 12, 6.4);
      }

      // Turret dome head + glowing energy core
      ctx.fillStyle = tierColor;
      ctx.beginPath(); ctx.arc(0, 0, 6.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = level >= 4 ? '#ffffff' : '#252d36';
      ctx.beginPath(); ctx.arc(0, 0, 2.4, 0, Math.PI * 2); ctx.fill();
      ctx.restore();

      if (disabled) {
        ctx.strokeStyle = Math.floor(timeSec * 14) % 2 === 0 ? '#7ef2e2' : '#ff5c5c';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(cx, cy, 13, 0, Math.PI * 2); ctx.stroke();
      }

      this._drawBadge(ctx, cx, by + 31, `炮${level}`, tierColor);
    }

    _drawAtmosphere(ctx, snap, timeSec) {
      const worldW = C.MAP_COLS * C.TILE_SIZE;
      const worldH = C.MAP_ROWS * C.TILE_SIZE;

      if (snap.phase === C.PHASE.PREP) {
        ctx.fillStyle = 'rgba(8, 12, 18, 0.14)';
        ctx.fillRect(0, 0, worldW, worldH);
        return;
      }

      // Midnight lights-out ambience
      const flicker = 0.27 + 0.025 * Math.sin(timeSec * 3.1) * Math.sin(timeSec * 17.3);
      ctx.fillStyle = `rgba(4, 7, 12, ${flicker})`;
      ctx.fillRect(0, 0, worldW, worldH);

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      // Cold flickering corridor lantern pools
      const sconces = [
        { x: 10, y: 10.5 },
        { x: 21, y: 10.5 },
      ];
      const lanternPulse = 0.08 + 0.025 * Math.sin(timeSec * 7.5);
      for (const sc of sconces) {
        const sx = sc.x * C.TILE_SIZE;
        const sy = sc.y * C.TILE_SIZE;
        const lg = ctx.createRadialGradient(sx, sy, 4, sx, sy, 95);
        lg.addColorStop(0, `rgba(120, 200, 220, ${lanternPulse})`);
        lg.addColorStop(1, 'rgba(120, 200, 220, 0)');
        ctx.fillStyle = lg;
        ctx.beginPath(); ctx.arc(sx, sy, 95, 0, Math.PI * 2); ctx.fill();
      }

      // Warm cozy bedside lamp light inside occupied intact rooms
      for (const r of snap.rooms) {
        if (!r.ownerId || r.doorBroken) continue;
        const def = this.mapData.rooms[r.id];
        const gx = (def.bedX + 0.5) * C.TILE_SIZE;
        const gy = (def.bedY + 0.5) * C.TILE_SIZE;
        const grad = ctx.createRadialGradient(gx, gy, 8, gx, gy, 118);
        grad.addColorStop(0, 'rgba(245, 185, 72, 0.18)');
        grad.addColorStop(1, 'rgba(245, 185, 72, 0)');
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
