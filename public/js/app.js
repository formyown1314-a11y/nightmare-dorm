// Main client controller for Nightmare Dorm (熄灯宿舍).
(function () {
  const C = window.ND_CONST;
  const M = window.ND_MAP;
  const AUDIO = window.ND_AUDIO;
  const sprites = window.ND_SPRITES.buildSprites(C);

  // DOM helpers
  const $ = (id) => document.getElementById(id);

  const state = {
    playerId: null,
    myName: localStorage.getItem('nd_nickname') || '',
    homeMode: C.MODE.PVE,
    roomState: null,
    snapshot: null,
    mapData: M.buildBaseMap(),
    selectedTile: null, // { tx, ty }
    resultShown: false,
    keys: new Set(),
    joyVec: { dx: 0, dy: 0 },
    lastSentInput: { dx: 0, dy: 0 },
  };

  // Init Canvas Renderer
  const canvas = $('game-canvas');
  const renderer = new window.ND_RENDERER.DormRenderer(canvas, sprites);

  // Screen switching
  function showScreen(name) {
    ['home', 'lobby', 'game'].forEach((s) => {
      $(`screen-${s}`).classList.toggle('active', s === name);
    });
    if (name === 'game') {
      setTimeout(() => renderer.resize(), 0);
    }
  }

  function showToast(text) {
    const stack = $('toast-stack');
    const el = document.createElement('div');
    el.className = 'toast-msg';
    el.textContent = text;
    stack.appendChild(el);
    while (stack.children.length > 4) {
      stack.removeChild(stack.firstChild);
    }
    setTimeout(() => {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 3200);
  }

  function appendChat(containerId, sender, text) {
    const box = $(containerId);
    if (!box) return;
    const row = document.createElement('div');
    const nameSpan = document.createElement('strong');
    nameSpan.style.color = '#ffd166';
    nameSpan.textContent = `${sender}: `;
    const textSpan = document.createElement('span');
    textSpan.textContent = text;
    row.appendChild(nameSpan);
    row.appendChild(textSpan);
    box.appendChild(row);
    while (box.children.length > 40) box.removeChild(box.firstChild);
    box.scrollTop = box.scrollHeight;
  }

  // Unlock Web Audio on first user interaction
  ['pointerdown', 'keydown'].forEach((ev) => {
    window.addEventListener(ev, () => AUDIO.unlock(), { once: true });
  });

  // Restore saved nickname
  if (state.myName) {
    $('input-nickname').value = state.myName;
  }

  // Check invite URL parameter (?room=XXXX)
  const urlParams = new URLSearchParams(window.location.search);
  const inviteRoomCode = (urlParams.get('room') || '').toUpperCase().trim();
  if (inviteRoomCode) {
    $('input-room-code').value = inviteRoomCode;
  }

  // Network Client
  const net = new window.ND_NET.NetClient({
    onOpen() {
      $('conn-dot').classList.add('ok');
      $('conn-text').textContent = '联机服务器已连接';
      if (state.myName) {
        net.send({ type: 'set_name', name: state.myName });
      }
      // Auto-join if opened via invite link
      if (inviteRoomCode && !state.roomState) {
        net.send({
          type: 'join_room',
          code: inviteRoomCode,
          name: $('input-nickname').value.trim() || state.myName,
        });
      }
    },
    onClose() {
      $('conn-dot').classList.remove('ok');
      $('conn-text').textContent = '连接已断开，正在重连...';
    },
    onMessage(msg) {
      handleServerMessage(msg);
    },
  });
  net.connect();

  function handleServerMessage(msg) {
    switch (msg.type) {
      case 'welcome':
        state.playerId = msg.playerId;
        if (!$('input-nickname').value.trim()) {
          $('input-nickname').value = msg.name;
          state.myName = msg.name;
        }
        renderPublicRooms(msg.rooms || []);
        break;

      case 'room_list':
        renderPublicRooms(msg.rooms || []);
        break;

      case 'error':
        alert(msg.message || '操作失败');
        break;

      case 'room_state':
        state.roomState = msg;
        if (!msg.inGame) {
          showScreen('lobby');
          renderLobby(msg);
        }
        break;

      case 'left_room':
        state.roomState = null;
        state.snapshot = null;
        closeBuildPopover();
        $('modal-result').classList.remove('open');
        showScreen('home');
        renderPublicRooms(msg.rooms || []);
        break;

      case 'chat':
        appendChat('lobby-chat-log', msg.sender, msg.text);
        appendChat('ingame-chat-log', msg.sender, msg.text);
        break;

      case 'match_start':
        state.snapshot = msg.snapshot;
        state.resultShown = false;
        state.selectedTile = null;
        renderer.selectedTile = null;
        renderer.interpStudents.clear();
        renderer.interpHunter = null;
        $('ingame-chat-log').innerHTML = '';
        $('modal-result').classList.remove('open');
        closeBuildPopover();
        showScreen('game');
        updateHud();
        break;

      case 'state':
        state.snapshot = msg.snapshot;
        if (msg.snapshot.events && msg.snapshot.events.length > 0) {
          const myStudent = msg.snapshot.students.find((s) => s.id === state.playerId);
          const myRoomId = myStudent && myStudent.inBed ? myStudent.roomId : null;
          renderer.consumeEvents(msg.snapshot.events, AUDIO, state.playerId, myRoomId);
          for (const ev of msg.snapshot.events) {
            if (ev.type === 'toast') showToast(ev.text);
          }
        }
        updateHud();
        if (state.selectedTile) {
          renderBuildPopover(state.selectedTile.tx, state.selectedTile.ty);
        }
        if (msg.snapshot.phase === C.PHASE.ENDED && !state.resultShown) {
          state.resultShown = true;
          showMatchResult(msg.snapshot);
        }
        break;

      case 'back_to_lobby':
        state.snapshot = null;
        state.resultShown = false;
        closeBuildPopover();
        $('modal-result').classList.remove('open');
        showScreen('lobby');
        break;
    }
  }

  // ================= HOME EVENTS =================
  function getNickname() {
    const val = $('input-nickname').value.trim();
    if (val) {
      state.myName = val;
      localStorage.setItem('nd_nickname', val);
    }
    return state.myName;
  }

  $('home-mode-pve').addEventListener('click', () => {
    state.homeMode = C.MODE.PVE;
    $('home-mode-pve').classList.add('selected');
    $('home-mode-pvp').classList.remove('selected-danger');
  });

  $('home-mode-pvp').addEventListener('click', () => {
    state.homeMode = C.MODE.PVP;
    $('home-mode-pve').classList.remove('selected');
    $('home-mode-pvp').classList.add('selected-danger');
  });

  $('btn-create-room').addEventListener('click', () => {
    net.send({
      type: 'create_room',
      name: getNickname(),
      mode: state.homeMode,
      aiFill: $('chk-aifill').checked,
    });
  });

  $('btn-quick-pve').addEventListener('click', () => {
    net.send({
      type: 'create_room',
      name: getNickname(),
      mode: C.MODE.PVE,
      aiFill: true,
      quickStart: true,
    });
  });

  $('btn-quick-pvp').addEventListener('click', () => {
    net.send({
      type: 'create_room',
      name: getNickname(),
      mode: C.MODE.PVP,
      aiFill: true,
      claimHunter: true,
      quickStart: true,
    });
  });

  $('btn-join-room').addEventListener('click', () => {
    const code = $('input-room-code').value.trim().toUpperCase();
    if (code.length < 4) {
      alert('请输入 4 位房间号');
      return;
    }
    net.send({ type: 'join_room', code, name: getNickname() });
  });

  $('btn-refresh-rooms').addEventListener('click', () => {
    net.send({ type: 'list_rooms' });
  });

  function renderPublicRooms(list) {
    const box = $('public-room-list');
    box.innerHTML = '';
    if (!list.length) {
      box.innerHTML =
        '<div style="color: var(--text-muted); font-size: 12px; padding: 14px 4px; text-align: center;">暂无等待中的房间，快创建一个吧</div>';
      return;
    }
    for (const r of list) {
      const item = document.createElement('div');
      item.className = 'room-list-item';
      const left = document.createElement('div');
      left.innerHTML = `<span class="room-code-tag">${r.code}</span>
        <span class="tag-badge ${r.mode}">${r.mode === 'pvp' ? '猎梦对抗' : '合作PvE'}</span>
        <span style="font-size: 12px; color: var(--text-dim); margin-left: 6px;">${r.hostName} · ${r.playerCount}/${r.maxPlayers}人</span>`;
      const btn = document.createElement('button');
      btn.className = 'px-btn px-btn-sm ' + (r.status === 'lobby' ? 'px-btn-safe' : '');
      btn.textContent = r.status === 'lobby' ? '加入' : '对局中';
      btn.disabled = r.status !== 'lobby';
      btn.addEventListener('click', () => {
        net.send({ type: 'join_room', code: r.code, name: getNickname() });
      });
      item.appendChild(left);
      item.appendChild(btn);
      box.appendChild(item);
    }
  }

  // ================= LOBBY EVENTS =================
  function renderLobby(room) {
    const isHost = room.hostId === state.playerId;
    $('lobby-code').textContent = room.code;
    $('lobby-player-count').textContent = String(room.players.length);

    // Settings buttons
    const pveBtn = $('lobby-set-pve');
    const pvpBtn = $('lobby-set-pvp');
    const normBtn = $('lobby-set-normal');
    const hardBtn = $('lobby-set-hard');
    const aiChk = $('lobby-chk-aifill');

    pveBtn.className = `px-btn px-btn-sm ${room.mode === 'pve' ? 'px-btn-cyan' : ''}`;
    pvpBtn.className = `px-btn px-btn-sm ${room.mode === 'pvp' ? 'px-btn-danger' : ''}`;
    normBtn.className = `px-btn px-btn-sm ${room.difficulty === 'normal' ? 'px-btn-gold' : ''}`;
    hardBtn.className = `px-btn px-btn-sm ${room.difficulty === 'hard' ? 'px-btn-danger' : ''}`;
    aiChk.checked = room.aiFill;

    [pveBtn, pvpBtn, normBtn, hardBtn, aiChk].forEach((el) => {
      el.disabled = !isHost;
    });

    // Claim hunter seat button (PvP only)
    const claimBtn = $('btn-claim-hunter');
    if (room.mode === C.MODE.PVP) {
      claimBtn.style.display = 'inline-flex';
      const iAmHunter = room.hunterPlayerId === state.playerId;
      claimBtn.textContent = iAmHunter ? '取消猎梦者席位' : '抢当猎梦者';
      claimBtn.disabled = !iAmHunter && !!room.hunterPlayerId && !isHost;
    } else {
      claimBtn.style.display = 'none';
    }

    // Player list
    const listEl = $('lobby-player-list');
    listEl.innerHTML = '';
    for (const p of room.players) {
      const slot = document.createElement('div');
      slot.className = `player-slot ${p.isHunterSeat ? 'hunter-seat' : ''}`;
      const badges = [];
      if (p.isHost) badges.push('<span class="tag-badge" style="color:#ffd166;">房主</span>');
      if (p.isHunterSeat) badges.push('<span class="tag-badge pvp">猎梦者</span>');
      else if (room.mode === C.MODE.PVP && !room.hunterPlayerId)
        badges.push('<span class="tag-badge">随机阵营</span>');
      else badges.push('<span class="tag-badge pve">宿友</span>');

      slot.innerHTML = `
        <div style="display:flex;align-items:center;gap:6px;">
          <strong>${p.name}</strong>
          ${p.id === state.playerId ? '<span style="font-size:11px;color:var(--gold);">(我)</span>' : ''}
          ${badges.join('')}
        </div>
        <span style="font-size:12px;color:${p.ready ? 'var(--safe-hi)' : 'var(--text-muted)'};">
          ${p.isHost ? '房主就绪' : p.ready ? '已准备' : '未准备'}
        </span>
      `;
      listEl.appendChild(slot);
    }

    // Host start vs guest ready
    const startBtn = $('btn-start-match');
    const readyBtn = $('btn-ready');
    if (isHost) {
      startBtn.style.display = 'inline-flex';
      readyBtn.style.display = 'none';
    } else {
      startBtn.style.display = 'none';
      readyBtn.style.display = 'inline-flex';
      const me = room.players.find((p) => p.id === state.playerId);
      readyBtn.textContent = me && me.ready ? '取消准备' : '准备';
    }
  }

  $('btn-copy-invite').addEventListener('click', () => {
    if (!state.roomState) return;
    const url = `${location.origin}${location.pathname}?room=${state.roomState.code}`;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(() => {
        $('btn-copy-invite').textContent = '已复制链接！';
        setTimeout(() => ($('btn-copy-invite').textContent = '复制邀请链接'), 1800);
      });
    } else {
      prompt('复制下方链接发给朋友即可直接加入房间:', url);
    }
  });

  $('btn-leave-lobby').addEventListener('click', () => {
    net.send({ type: 'leave_room' });
  });

  $('lobby-set-pve').addEventListener('click', () =>
    net.send({ type: 'update_room_settings', mode: C.MODE.PVE })
  );
  $('lobby-set-pvp').addEventListener('click', () =>
    net.send({ type: 'update_room_settings', mode: C.MODE.PVP })
  );
  $('lobby-set-normal').addEventListener('click', () =>
    net.send({ type: 'update_room_settings', difficulty: 'normal' })
  );
  $('lobby-set-hard').addEventListener('click', () =>
    net.send({ type: 'update_room_settings', difficulty: 'hard' })
  );
  $('lobby-chk-aifill').addEventListener('change', (e) =>
    net.send({ type: 'update_room_settings', aiFill: e.target.checked })
  );
  $('btn-claim-hunter').addEventListener('click', () =>
    net.send({ type: 'toggle_hunter_seat' })
  );
  $('btn-ready').addEventListener('click', () => net.send({ type: 'toggle_ready' }));
  $('btn-start-match').addEventListener('click', () => net.send({ type: 'start_match' }));

  $('lobby-chat-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const inp = $('lobby-chat-input');
    const text = inp.value.trim();
    if (!text) return;
    net.send({ type: 'chat', text });
    inp.value = '';
  });

  // ================= IN-GAME HUD & ACTIONS =================
  function isMeHunter() {
    return state.snapshot && state.snapshot.hunter && state.snapshot.hunter.id === state.playerId;
  }

  function getMyStudent() {
    if (!state.snapshot) return null;
    return state.snapshot.students.find((s) => s.id === state.playerId) || null;
  }

  function getMyRoom() {
    const s = getMyStudent();
    if (!s || !s.inBed || s.roomId === null) return null;
    return state.snapshot.rooms[s.roomId] || null;
  }

  function formatTime(sec) {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function updateHud() {
    const snap = state.snapshot;
    if (!snap) return;

    // Top bar phase & alive count
    const phaseEl = $('hud-phase');
    if (snap.phase === C.PHASE.PREP) {
      phaseEl.textContent = `熄灯倒计时 ${Math.ceil(snap.prepRemaining)}s`;
      phaseEl.classList.remove('danger');
    } else {
      const left = Math.max(0, snap.maxDuration - snap.matchTime);
      phaseEl.textContent = `距天亮 ${formatTime(left)}`;
      phaseEl.classList.add('danger');
    }

    const aliveCount = snap.students.filter((s) => s.alive).length;
    $('hud-alive').textContent = `存活 ${aliveCount}/${snap.students.length}`;

    // Hunter boss bar
    const h = snap.hunter;
    $('hud-hunter-lv').textContent = `猛鬼 Lv.${h.level}`;
    const hpPct = Math.max(0, Math.min(100, (h.hp / h.maxHp) * 100));
    $('hud-hunter-hp-fill').style.width = `${hpPct}%`;
    $('hud-hunter-hp-text').textContent = `${h.hp}/${h.maxHp}`;

    // Bottom bar role-specific UI
    const resStrip = $('hud-res-strip');
    const studentActs = $('hud-student-actions');
    const hunterActs = $('hud-hunter-actions');
    const joyZone = $('joystick-zone');
    const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    syncQuickChatButtons(isMeHunter());

    if (isMeHunter()) {
      studentActs.style.display = 'none';
      hunterActs.style.display = 'flex';
      resStrip.innerHTML = `
        <div class="res-chip role-hunter">猎梦者 Lv.${h.level}</div>
        <div class="res-chip">经验 ${h.xp}/${h.xpToNext}</div>
        <div class="res-chip">淘汰 ${h.kills} 人</div>
      `;

      const rageBtn = $('btn-skill-rage');
      rageBtn.disabled = !h.active || h.rageCd > 0;
      rageBtn.textContent = h.rageCd > 0 ? `狂暴 (${Math.ceil(h.rageCd)}s)` : '狂暴 [Q]';

      const terrorBtn = $('btn-skill-terror');
      terrorBtn.disabled = !h.active || h.terrorCd > 0;
      terrorBtn.textContent = h.terrorCd > 0 ? `震慑 (${Math.ceil(h.terrorCd)}s)` : '震慑禁塔 [E]';

      joyZone.classList.toggle('visible', isTouch && h.active && h.alive);
    } else {
      studentActs.style.display = 'flex';
      hunterActs.style.display = 'none';
      const me = getMyStudent();
      const myRoom = getMyRoom();

      // Restore student resource chips if needed
      if (!$('hud-gold')) {
        resStrip.innerHTML = `
          <div class="res-chip gold">金币 <span id="hud-gold">0</span> <small id="hud-gold-rate" style="color: var(--text-dim); font-weight: 400;">(+0/s)</small></div>
          <div class="res-chip energy">闪电 <span id="hud-energy">0</span></div>
          <span id="hud-room-info" style="font-size: 12px; color: var(--text-dim);"></span>
        `;
      }

      if (me) {
        $('hud-gold').textContent = String(me.gold);
        $('hud-energy').textContent = String(me.energy);
        const rate = myRoom && !myRoom.doorBroken ? C.BED_LEVELS[myRoom.bedLevel].income : 0;
        $('hud-gold-rate').textContent = `(+${rate}/s)`;

        if (!me.alive) {
          $('hud-room-info').textContent = '你已被淘汰（观战中）';
        } else if (!me.inBed) {
          $('hud-room-info').textContent = '快进空宿舍并踩上床铺锁门！';
        } else if (myRoom) {
          $('hud-room-info').textContent = `${myRoom.name} · 床Lv${myRoom.bedLevel} · 门Lv${myRoom.doorLevel} (${myRoom.doorHp}/${myRoom.doorMaxHp})`;
        }

        const inIntactRoom = me.alive && myRoom && !myRoom.doorBroken;
        $('btn-quick-bed').disabled = !inIntactRoom;
        $('btn-quick-door').disabled = !inIntactRoom;

        const repBtn = $('btn-skill-repair');
        repBtn.disabled = !inIntactRoom || myRoom.repairCd > 0;
        repBtn.textContent =
          inIntactRoom && myRoom.repairCd > 0
            ? `修门 (${Math.ceil(myRoom.repairCd)}s)`
            : '紧急修门 [R]';

        const sosBtn = $('btn-skill-sos');
        sosBtn.disabled = !me.alive || me.sosCd > 0;
        sosBtn.textContent = me.sosCd > 0 ? `求救 (${Math.ceil(me.sosCd)}s)` : '求救 [F]';

        joyZone.classList.toggle('visible', isTouch && me.alive && !me.inBed);
      }
    }
  }

  // Quick bottom-bar buttons
  $('btn-quick-bed').addEventListener('click', () => {
    const myRoom = getMyRoom();
    if (!myRoom) return;
    const def = state.mapData.rooms[myRoom.id];
    openTilePopover(def.bedX, def.bedY);
  });

  $('btn-quick-door').addEventListener('click', () => {
    const myRoom = getMyRoom();
    if (!myRoom) return;
    const def = state.mapData.rooms[myRoom.id];
    openTilePopover(def.doorX, def.doorY);
  });

  $('btn-skill-repair').addEventListener('click', () => net.send({ type: 'skill', skill: 'repair' }));
  $('btn-skill-sos').addEventListener('click', () => net.send({ type: 'skill', skill: 'sos' }));
  $('btn-skill-rage').addEventListener('click', () => net.send({ type: 'skill', skill: 'rage' }));
  $('btn-skill-terror').addEventListener('click', () => net.send({ type: 'skill', skill: 'terror' }));

  $('btn-toggle-zoom').addEventListener('click', () => {
    renderer.cam.followMode = !renderer.cam.followMode;
    $('btn-toggle-zoom').textContent = renderer.cam.followMode ? '视角:跟随' : '视角:全局';
  });

  $('btn-toggle-mute').addEventListener('click', () => {
    const muted = AUDIO.toggleMute();
    $('btn-toggle-mute').textContent = muted ? '音效:关' : '音效:开';
  });

  $('btn-exit-game').addEventListener('click', () => {
    if (confirm('确定要离开当前对局吗？')) {
      net.send({ type: 'leave_room' });
    }
  });

  // Quick tactical chat buttons (role-aware)
  const QUICK_CHATS_STUDENT = [
    { label: '救命拍门', text: '救命！猛鬼在拍我门！' },
    { label: '快发育', text: '快升床和炮台发育！' },
    { label: '鬼残血跑了', text: '猛鬼残血去角落回血了！' },
    { label: '稳住能赢', text: '稳住，快赢了！' },
  ];
  const QUICK_CHATS_HUNTER = [
    { label: '开门查寝', text: '开门！查寝时间到了！' },
    { label: '马上破门', text: '别躲了，这扇门马上就碎！' },
    { label: '回血再战', text: '去血阵回口血，马上回来！' },
    { label: '全员淘汰', text: '今晚一个都别想撑到天亮！' },
  ];
  let lastQuickChatRole = null;

  function syncQuickChatButtons(hunterRole) {
    const roleKey = hunterRole ? 'hunter' : 'student';
    if (lastQuickChatRole === roleKey) return;
    lastQuickChatRole = roleKey;
    const list = hunterRole ? QUICK_CHATS_HUNTER : QUICK_CHATS_STUDENT;
    const container = document.querySelector('.quick-chat-btns');
    if (!container) return;
    container.innerHTML = '';
    for (const item of list) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = item.label;
      btn.addEventListener('click', () => net.send({ type: 'chat', text: item.text }));
      container.appendChild(btn);
    }
  }

  // ================= BUILD / UPGRADE POPOVER =================
  let lastPopoverSig = null;

  function openTilePopover(tx, ty) {
    state.selectedTile = { tx, ty };
    renderer.selectedTile = { tx, ty };
    lastPopoverSig = null; // Force fresh render on new selection
    renderBuildPopover(tx, ty);
  }

  function closeBuildPopover() {
    state.selectedTile = null;
    renderer.selectedTile = null;
    lastPopoverSig = null;
    $('build-popover').classList.remove('open');
  }

  $('btn-close-build').addEventListener('click', closeBuildPopover);

  function renderBuildPopover(tx, ty) {
    const me = getMyStudent();
    const myRoom = getMyRoom();
    const pop = $('build-popover');
    if (!me || !me.alive || !myRoom || myRoom.doorBroken) {
      pop.classList.remove('open');
      lastPopoverSig = null;
      return;
    }

    const def = state.mapData.rooms[myRoom.id];
    const titleEl = $('build-title');
    const contentEl = $('build-content');

    // 1. Clicked on Bed
    if (tx === def.bedX && ty === def.bedY) {
      const cur = C.BED_LEVELS[myRoom.bedLevel];
      const next = C.BED_LEVELS[myRoom.bedLevel + 1];
      titleEl.textContent = `床铺 · Lv.${cur.level} ${cur.name}（+${cur.income}金币/秒）`;

      const needDoor = next ? myRoom.doorLevel < next.reqDoor : false;
      const canAfford = next
        ? me.gold >= next.goldCost && me.energy >= next.energyCost && !needDoor
        : false;
      const sig = `bed:${myRoom.bedLevel}:${myRoom.doorLevel}:${canAfford}`;
      if (sig !== lastPopoverSig) {
        lastPopoverSig = sig;
        contentEl.innerHTML = '';
        if (!next) {
          contentEl.innerHTML = '<div style="color:var(--gold-hi);font-size:12px;">已达最高等级！</div>';
        } else {
          contentEl.appendChild(
            makeBuildCard(
              `升级 → Lv.${next.level} ${next.name}`,
              formatCost(next.goldCost, next.energyCost),
              needDoor ? `需大门达到 Lv.${next.reqDoor}` : `产金提升至 +${next.income}/秒`,
              canAfford,
              () => net.send({ type: 'upgrade_bed' })
            )
          );
        }
      }
      pop.classList.add('open');
      return;
    }

    // 2. Clicked on Door
    if (tx === def.doorX && ty === def.doorY) {
      const cur = C.DOOR_LEVELS[myRoom.doorLevel];
      const next = C.DOOR_LEVELS[myRoom.doorLevel + 1];
      titleEl.textContent = `大门 · Lv.${cur.level} ${cur.name}（血量 ${myRoom.doorHp}/${myRoom.doorMaxHp}）`;

      const needBed = next ? myRoom.bedLevel < next.reqBed : false;
      const canAfford = next
        ? me.gold >= next.goldCost && me.energy >= next.energyCost && !needBed
        : false;
      const sig = `door:${myRoom.doorLevel}:${myRoom.bedLevel}:${canAfford}`;
      if (sig !== lastPopoverSig) {
        lastPopoverSig = sig;
        contentEl.innerHTML = '';
        if (!next) {
          contentEl.innerHTML = '<div style="color:var(--gold-hi);font-size:12px;">已达最高等级！</div>';
        } else {
          contentEl.appendChild(
            makeBuildCard(
              `升级 → Lv.${next.level} ${next.name}`,
              formatCost(next.goldCost, next.energyCost),
              needBed ? `需床铺达到 Lv.${next.reqBed}` : `血量提升至 ${next.maxHp} 并回满！`,
              canAfford,
              () => net.send({ type: 'upgrade_door' })
            )
          );
        }
      }
      pop.classList.add('open');
      return;
    }

    // Check inside room floor
    const validFloor = def.buildableTiles.some((t) => t.x === tx && t.y === ty);
    if (!validFloor) {
      pop.classList.remove('open');
      lastPopoverSig = null;
      return;
    }

    const existing = myRoom.buildings.find((b) => b.x === tx && b.y === ty);

    // 3. Clicked on Existing Building
    if (existing) {
      let nextSpec = null;
      if (existing.type === 'turret') nextSpec = C.TURRET_LEVELS[existing.level + 1];
      else if (existing.type === 'console') nextSpec = C.CONSOLE_LEVELS[existing.level + 1];
      const canUpgrade = nextSpec
        ? me.gold >= nextSpec.goldCost && me.energy >= nextSpec.energyCost
        : false;
      const sig = `bld:${tx},${ty}:${existing.type}:${existing.level}:${canUpgrade}`;

      if (existing.type === 'turret') {
        const cur = C.TURRET_LEVELS[existing.level];
        titleEl.textContent = `炮台 · Lv.${cur.level} ${cur.name}（伤害 ${cur.dmg}）`;
      } else if (existing.type === 'console') {
        const cur = C.CONSOLE_LEVELS[existing.level];
        titleEl.textContent = `游戏机 · Lv.${cur.level} ${cur.name}（+${cur.energyRate}闪电/秒）`;
      } else if (C.TECH_BUILDINGS[existing.type]) {
        const spec = C.TECH_BUILDINGS[existing.type];
        titleEl.textContent = `${spec.name} · ${spec.desc}`;
      }

      if (sig !== lastPopoverSig) {
        lastPopoverSig = sig;
        contentEl.innerHTML = '';
        if (existing.type === 'turret' && nextSpec) {
          contentEl.appendChild(
            makeBuildCard(
              `升级 → Lv.${nextSpec.level} ${nextSpec.name}`,
              formatCost(nextSpec.goldCost, nextSpec.energyCost),
              `伤害 ${nextSpec.dmg} · 射程 ${nextSpec.range}`,
              canUpgrade,
              () => net.send({ type: 'upgrade_building', x: tx, y: ty })
            )
          );
        } else if (existing.type === 'console' && nextSpec) {
          contentEl.appendChild(
            makeBuildCard(
              `升级 → Lv.${nextSpec.level} ${nextSpec.name}`,
              formatCost(nextSpec.goldCost, nextSpec.energyCost),
              `闪电产出提升至 +${nextSpec.energyRate}/秒`,
              canUpgrade,
              () => net.send({ type: 'upgrade_building', x: tx, y: ty })
            )
          );
        }

        contentEl.appendChild(
          makeBuildCard('拆除建筑', '返还 50% 资源', '腾出此格子用于建造其他设施', true, () => {
            net.send({ type: 'sell_building', x: tx, y: ty });
            closeBuildPopover();
          })
        );
      }
      pop.classList.add('open');
      return;
    }

    // 4. Clicked on Empty Floor Tile -> Build Menu
    titleEl.textContent = `空地 (${tx}, ${ty}) · 选择建造`;

    const t1 = C.TURRET_LEVELS[1];
    const c1 = C.CONSOLE_LEVELS[1];
    const canTurret = me.gold >= t1.goldCost && me.energy >= t1.energyCost;
    const canConsole = me.gold >= c1.goldCost && me.energy >= c1.energyCost;
    const techKeys = ['repair', 'atm', 'fridge', 'thorns', 'talisman'];
    const techStates = techKeys.map((key) => {
      const spec = C.TECH_BUILDINGS[key];
      const count = myRoom.buildings.filter((b) => b.type === key).length;
      const maxed = count >= spec.maxPerRoom;
      const can = !maxed && me.gold >= spec.goldCost && me.energy >= spec.energyCost;
      return { key, spec, count, maxed, can };
    });

    const sig = `empty:${tx},${ty}:${canTurret}:${canConsole}:` + techStates.map((t) => `${t.count}-${t.can}`).join(',');
    if (sig !== lastPopoverSig) {
      lastPopoverSig = sig;
      contentEl.innerHTML = '';
      contentEl.appendChild(
        makeBuildCard(
          t1.name,
          formatCost(t1.goldCost, t1.energyCost),
          `自动射击猎梦者（伤害 ${t1.dmg}）`,
          canTurret,
          () => net.send({ type: 'build', x: tx, y: ty, kind: 'turret' })
        )
      );
      contentEl.appendChild(
        makeBuildCard(
          c1.name,
          formatCost(c1.goldCost, c1.energyCost),
          `每秒产出 +${c1.energyRate} 闪电（解锁黑科技）`,
          canConsole,
          () => net.send({ type: 'build', x: tx, y: ty, kind: 'console' })
        )
      );
      for (const ts of techStates) {
        contentEl.appendChild(
          makeBuildCard(
            `${ts.spec.name} (${ts.count}/${ts.spec.maxPerRoom})`,
            ts.maxed ? '已达上限' : formatCost(ts.spec.goldCost, ts.spec.energyCost),
            ts.spec.desc,
            ts.can,
            () => net.send({ type: 'build', x: tx, y: ty, kind: ts.key }),
            ts.spec.energyCost > 0
          )
        );
      }
    }

    pop.classList.add('open');
  }

  function formatCost(g, e) {
    const parts = [];
    if (g > 0) parts.push(`${g} 金币`);
    if (e > 0) parts.push(`${e} 闪电`);
    return parts.join(' + ') || '免费';
  }

  function makeBuildCard(name, cost, desc, enabled, onClick, isEnergy = false) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'build-item';
    btn.disabled = !enabled;
    btn.innerHTML = `
      <span class="build-item-name">${name}</span>
      <span class="build-item-cost ${isEnergy ? 'energy' : ''}">${cost}</span>
      <span class="build-item-desc">${desc}</span>
    `;
    btn.addEventListener('click', onClick);
    return btn;
  }

  // ================= MATCH RESULT MODAL =================
  function showMatchResult(snap) {
    const iAmHunter = isMeHunter();
    const myWin = (iAmHunter && snap.winner === 'hunter') || (!iAmHunter && snap.winner === 'students');
    if (myWin) AUDIO.playVictory();
    else AUDIO.playDefeat();

    const titleEl = $('result-title');
    titleEl.textContent = snap.winner === 'students' ? '宿友胜利！' : '猎梦者胜利！';
    titleEl.className = `result-title ${myWin ? 'win' : 'lose'}`;
    $('result-reason').textContent = snap.winReason || '';

    const tbody = $('result-tbody');
    tbody.innerHTML = '';

    // Hunter row
    const h = snap.hunter;
    const hTr = document.createElement('tr');
    hTr.innerHTML = `<td style="color:#ff8787;font-weight:700;">[鬼] ${h.name}</td>
      <td>Lv.${h.level} · 淘汰${h.kills}人</td>
      <td>-</td>
      <td>-</td>`;
    tbody.appendChild(hTr);

    // Students sorted by damage dealt
    const sorted = [...snap.students].sort((a, b) => (b.stats?.damageDealt || 0) - (a.stats?.damageDealt || 0));
    for (const s of sorted) {
      const tr = document.createElement('tr');
      tr.innerHTML = `<td style="${s.id === state.playerId ? 'color:var(--gold-hi);font-weight:700;' : ''}">${s.name}</td>
        <td style="color:${s.alive ? 'var(--safe-hi)' : 'var(--danger-hi)'};">${s.alive ? '存活' : '淘汰'}</td>
        <td>${Math.round(s.stats?.damageDealt || 0)}</td>
        <td>${Math.round(s.stats?.goldEarned || 0)}</td>`;
      tbody.appendChild(tr);
    }

    const isHost = state.roomState && state.roomState.hostId === state.playerId;
    $('btn-rematch').style.display = isHost ? 'inline-flex' : 'none';
    $('modal-result').classList.add('open');
  }

  $('btn-rematch').addEventListener('click', () => {
    net.send({ type: 'rematch' });
  });
  $('btn-result-home').addEventListener('click', () => {
    net.send({ type: 'leave_room' });
  });

  // ================= CANVAS POINTER & KEYBOARD INPUT =================
  canvas.addEventListener('pointermove', (e) => {
    if (!state.snapshot) return;
    renderer.hoverTile = renderer.screenToTile(e.clientX, e.clientY);
  });

  canvas.addEventListener('pointerdown', (e) => {
    if (!state.snapshot || state.snapshot.phase === C.PHASE.ENDED) return;
    const hit = renderer.screenToTile(e.clientX, e.clientY);
    if (hit.tx < 0 || hit.tx >= C.MAP_COLS || hit.ty < 0 || hit.ty >= C.MAP_ROWS) return;

    if (isMeHunter()) {
      net.send({ type: 'move_to', x: hit.wx, y: hit.wy });
      return;
    }

    const me = getMyStudent();
    if (!me || !me.alive) return;

    if (!me.inBed) {
      // If clicked an unclaimed bed while close, try claiming; otherwise walk there!
      const rid = state.mapData.roomMap[hit.ty][hit.tx];
      if (rid >= 0 && state.mapData.grid[hit.ty][hit.tx] === C.TILE.BED) {
        net.send({ type: 'claim_bed', roomId: rid });
      }
      net.send({ type: 'move_to', x: hit.wx, y: hit.wy });
      return;
    }

    // Already in bed: check if clicked inside own room or own door
    const myDef = state.mapData.rooms[me.roomId];
    const inOwnRoom =
      (hit.tx >= myDef.x1 && hit.tx <= myDef.x2 && hit.ty >= myDef.y1 && hit.ty <= myDef.y2) ||
      (hit.tx === myDef.doorX && hit.ty === myDef.doorY);

    if (inOwnRoom) {
      openTilePopover(hit.tx, hit.ty);
    } else {
      closeBuildPopover();
    }
  });

  window.addEventListener('keydown', (e) => {
    // Ignore when typing in inputs
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    if (!state.snapshot) return;

    const k = e.key.toLowerCase();
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
      state.keys.add(k);
      e.preventDefault();
    } else if (k === 'escape') {
      closeBuildPopover();
    } else if (k === 'r' && !isMeHunter()) {
      net.send({ type: 'skill', skill: 'repair' });
    } else if (k === 'f' && !isMeHunter()) {
      net.send({ type: 'skill', skill: 'sos' });
    } else if (k === 'q' && isMeHunter()) {
      net.send({ type: 'skill', skill: 'rage' });
    } else if (k === 'e' && isMeHunter()) {
      net.send({ type: 'skill', skill: 'terror' });
    }
  });

  window.addEventListener('keyup', (e) => {
    state.keys.delete(e.key.toLowerCase());
  });

  window.addEventListener('blur', () => {
    state.keys.clear();
  });

  // Mobile Virtual Joystick
  const joyZone = $('joystick-zone');
  const joyKnob = $('joystick-knob');
  let joyPointerId = null;

  joyZone.addEventListener('pointerdown', (e) => {
    joyPointerId = e.pointerId;
    joyZone.setPointerCapture(e.pointerId);
    updateJoystick(e.clientX, e.clientY);
  });

  joyZone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== joyPointerId) return;
    updateJoystick(e.clientX, e.clientY);
  });

  function resetJoystick() {
    joyPointerId = null;
    state.joyVec = { dx: 0, dy: 0 };
    joyKnob.style.transform = 'translate(0px, 0px)';
  }
  joyZone.addEventListener('pointerup', resetJoystick);
  joyZone.addEventListener('pointercancel', resetJoystick);

  function updateJoystick(cx, cy) {
    const rect = joyZone.getBoundingClientRect();
    const ox = rect.left + rect.width / 2;
    const oy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.36;
    let dx = cx - ox;
    let dy = cy - oy;
    const d = Math.hypot(dx, dy);
    if (d > maxR) {
      dx = (dx / d) * maxR;
      dy = (dy / d) * maxR;
    }
    joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
    state.joyVec = d > 6 ? { dx: dx / maxR, dy: dy / maxR } : { dx: 0, dy: 0 };
  }

  function syncMovementInput() {
    if (!state.snapshot || state.snapshot.phase === C.PHASE.ENDED) return;
    let dx = 0;
    let dy = 0;
    if (state.keys.has('a') || state.keys.has('arrowleft')) dx -= 1;
    if (state.keys.has('d') || state.keys.has('arrowright')) dx += 1;
    if (state.keys.has('w') || state.keys.has('arrowup')) dy -= 1;
    if (state.keys.has('s') || state.keys.has('arrowdown')) dy += 1;

    if (dx === 0 && dy === 0) {
      dx = state.joyVec.dx;
      dy = state.joyVec.dy;
    }

    if (
      Math.abs(dx - state.lastSentInput.dx) > 0.05 ||
      Math.abs(dy - state.lastSentInput.dy) > 0.05
    ) {
      state.lastSentInput = { dx, dy };
      net.send({ type: 'input', dx, dy });
    }
  }

  window.addEventListener('resize', () => renderer.resize());

  // 60fps Render & Input Loop
  let lastFrame = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - lastFrame) / 1000);
    lastFrame = now;

    syncMovementInput();
    if ($('screen-game').classList.contains('active')) {
      renderer.render(state.snapshot, state.playerId, dt, now / 1000);
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
