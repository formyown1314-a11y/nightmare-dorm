// HTTP static server + WebSocket multiplayer room manager for Nightmare Dorm (熄灯宿舍).
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const C = require('../shared/constants');
const GameEngine = require('./gameEngine');

const PORT = Number(process.env.PORT || 3000);
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const SHARED_DIR = path.join(__dirname, '..', 'shared');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function sanitizeName(raw) {
  const cleaned = String(raw || '')
    .replace(/[<>&"'`]/g, '')
    .trim()
    .slice(0, 12);
  return cleaned || `宿友${Math.floor(100 + Math.random() * 900)}`;
}

// Active rooms map: code -> RoomSession
const rooms = new Map();
// Active clients map: ws -> ClientInfo
const clients = new Map();

function broadcastRoomList() {
  const list = getPublicRoomList();
  const payload = JSON.stringify({ type: 'room_list', rooms: list });
  for (const [ws, info] of clients.entries()) {
    if (!info.roomCode && ws.readyState === 1) {
      ws.send(payload);
    }
  }
}

function getPublicRoomList() {
  const list = [];
  for (const room of rooms.values()) {
    if (room.players.size === 0) continue;
    list.push({
      code: room.code,
      hostName: room.players.get(room.hostId)?.name || '房主',
      mode: room.mode,
      playerCount: room.players.size,
      maxPlayers: room.mode === C.MODE.PVP ? C.MAX_STUDENTS + 1 : C.MAX_STUDENTS,
      status: room.engine ? 'playing' : 'lobby',
    });
  }
  return list;
}

function createRoomSession(hostClient, opts = {}) {
  let code = generateRoomCode();
  while (rooms.has(code)) code = generateRoomCode();

  const room = {
    code,
    hostId: hostClient.id,
    mode: opts.mode === C.MODE.PVP ? C.MODE.PVP : C.MODE.PVE,
    difficulty: opts.difficulty === 'hard' ? 'hard' : 'normal',
    aiFill: opts.aiFill !== false,
    hunterPlayerId: null, // In PvP, player who claimed Hunter seat (null = random)
    players: new Map(), // playerId -> { id, name, ws, ready }
    engine: null,
    tickTimer: null,
    chatLog: [],
  };
  rooms.set(code, room);
  return room;
}

function getRoomLobbyState(room) {
  const players = [];
  for (const p of room.players.values()) {
    players.push({
      id: p.id,
      name: p.name,
      ready: p.ready,
      isHost: p.id === room.hostId,
      isHunterSeat: room.mode === C.MODE.PVP && room.hunterPlayerId === p.id,
    });
  }
  return {
    type: 'room_state',
    code: room.code,
    hostId: room.hostId,
    mode: room.mode,
    difficulty: room.difficulty,
    aiFill: room.aiFill,
    hunterPlayerId: room.hunterPlayerId,
    inGame: !!room.engine,
    players,
  };
}

function broadcastToRoom(room, msgObj) {
  const raw = JSON.stringify(msgObj);
  for (const p of room.players.values()) {
    if (p.ws && p.ws.readyState === 1) {
      p.ws.send(raw);
    }
  }
}

function joinRoom(client, code) {
  const room = rooms.get(String(code || '').toUpperCase().trim());
  if (!room) {
    send(client.ws, { type: 'error', message: '未找到该房间号，请检查后重试' });
    return;
  }
  if (room.engine) {
    send(client.ws, { type: 'error', message: '该房间对局已开始，请等待本局结束或新建房间' });
    return;
  }
  const maxP = room.mode === C.MODE.PVP ? C.MAX_STUDENTS + 1 : C.MAX_STUDENTS;
  if (room.players.size >= maxP) {
    send(client.ws, { type: 'error', message: '该房间已满员' });
    return;
  }

  leaveCurrentRoom(client);
  client.roomCode = room.code;
  room.players.set(client.id, {
    id: client.id,
    name: client.name,
    ws: client.ws,
    ready: client.id === room.hostId,
  });

  broadcastToRoom(room, getRoomLobbyState(room));
  broadcastRoomList();
}

function leaveCurrentRoom(client) {
  if (!client.roomCode) return;
  const room = rooms.get(client.roomCode);
  client.roomCode = null;
  if (!room) return;

  const player = room.players.get(client.id);
  if (!player) return;
  room.players.delete(client.id);

  if (room.hunterPlayerId === client.id) {
    room.hunterPlayerId = null;
  }

  // If match is in progress, AI takes over disconnected player
  if (room.engine) {
    room.engine.handleDisconnect(client.id);
  }

  // If room is now empty, clean up timer & delete room
  if (room.players.size === 0) {
    stopRoomEngine(room);
    rooms.delete(room.code);
    broadcastRoomList();
    return;
  }

  // Transfer host if needed
  if (room.hostId === client.id) {
    const nextHost = room.players.values().next().value;
    room.hostId = nextHost.id;
    nextHost.ready = true;
  }

  broadcastToRoom(room, getRoomLobbyState(room));
  broadcastRoomList();
}

function startRoomMatch(room) {
  if (room.engine) return;
  const participants = Array.from(room.players.values()).map((p) => ({
    id: p.id,
    name: p.name,
  }));

  room.engine = new GameEngine({
    mode: room.mode,
    difficulty: room.difficulty,
    aiFill: room.aiFill,
    participants,
    hunterPlayerId: room.hunterPlayerId,
  });

  broadcastToRoom(room, {
    type: 'match_start',
    mode: room.mode,
    hunterId: room.engine.hunter.id,
    snapshot: room.engine.getSnapshot(),
  });
  broadcastRoomList();

  let lastTime = Date.now();
  room.tickTimer = setInterval(() => {
    if (!room.engine) return;
    const now = Date.now();
    const dt = Math.min(0.1, (now - lastTime) / 1000);
    lastTime = now;

    room.engine.tick(dt);
    const snap = room.engine.getSnapshot();
    broadcastToRoom(room, { type: 'state', snapshot: snap });

    if (room.engine.phase === C.PHASE.ENDED) {
      stopRoomEngine(room);
      broadcastRoomList();
    }
  }, C.TICK_MS);
}

function stopRoomEngine(room) {
  if (room.tickTimer) {
    clearInterval(room.tickTimer);
    room.tickTimer = null;
  }
}

function returnRoomToLobby(room) {
  stopRoomEngine(room);
  room.engine = null;
  for (const p of room.players.values()) {
    p.ready = p.id === room.hostId;
  }
  broadcastToRoom(room, { type: 'back_to_lobby' });
  broadcastToRoom(room, getRoomLobbyState(room));
  broadcastRoomList();
}

function send(ws, obj) {
  if (ws && ws.readyState === 1) {
    ws.send(JSON.stringify(obj));
  }
}

// Static file HTTP server
const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];

  if (urlPath === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, rooms: rooms.size, players: clients.size }));
    return;
  }

  if (urlPath === '/favicon.ico') {
    res.writeHead(204);
    res.end();
    return;
  }

  let filePath = null;
  if (urlPath === '/' || urlPath === '/index.html') {
    filePath = path.join(PUBLIC_DIR, 'index.html');
  } else if (urlPath.startsWith('/shared/')) {
    const safeRel = path.normalize(urlPath.slice('/shared/'.length)).replace(/^(\.\.(\/|\\|$))+/, '');
    filePath = path.join(SHARED_DIR, safeRel);
  } else {
    const safeRel = path.normalize(urlPath.slice(1)).replace(/^(\.\.(\/|\\|$))+/, '');
    filePath = path.join(PUBLIC_DIR, safeRel);
  }

  // Prevent path traversal outside allowed directories
  if (!filePath.startsWith(PUBLIC_DIR) && !filePath.startsWith(SHARED_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(content);
  });
});

// WebSocket server
const wss = new WebSocketServer({ server });

wss.on('connection', (ws) => {
  const client = {
    id: crypto.randomBytes(6).toString('hex'),
    name: `宿友${Math.floor(100 + Math.random() * 900)}`,
    ws,
    roomCode: null,
  };
  clients.set(ws, client);

  send(ws, {
    type: 'welcome',
    playerId: client.id,
    name: client.name,
    rooms: getPublicRoomList(),
  });

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }
    if (!msg || typeof msg.type !== 'string') return;

    switch (msg.type) {
      case 'set_name': {
        client.name = sanitizeName(msg.name);
        if (client.roomCode) {
          const room = rooms.get(client.roomCode);
          if (room && room.players.has(client.id)) {
            room.players.get(client.id).name = client.name;
            broadcastToRoom(room, getRoomLobbyState(room));
          }
        }
        break;
      }

      case 'list_rooms': {
        send(ws, { type: 'room_list', rooms: getPublicRoomList() });
        break;
      }

      case 'create_room': {
        if (msg.name) client.name = sanitizeName(msg.name);
        leaveCurrentRoom(client);
        const room = createRoomSession(client, {
          mode: msg.mode,
          difficulty: msg.difficulty,
          aiFill: msg.aiFill,
        });
        if (room.mode === C.MODE.PVP && msg.claimHunter) {
          room.hunterPlayerId = client.id;
        }
        client.roomCode = room.code;
        room.players.set(client.id, {
          id: client.id,
          name: client.name,
          ws: client.ws,
          ready: true,
        });
        broadcastToRoom(room, getRoomLobbyState(room));
        broadcastRoomList();

        if (msg.quickStart) {
          startRoomMatch(room);
        }
        break;
      }

      case 'join_room': {
        if (msg.name) client.name = sanitizeName(msg.name);
        joinRoom(client, msg.code);
        break;
      }

      case 'leave_room': {
        leaveCurrentRoom(client);
        send(ws, { type: 'left_room', rooms: getPublicRoomList() });
        break;
      }

      case 'update_room_settings': {
        const room = rooms.get(client.roomCode);
        if (!room || room.hostId !== client.id || room.engine) break;
        if (msg.mode === C.MODE.PVE || msg.mode === C.MODE.PVP) {
          room.mode = msg.mode;
          if (room.mode === C.MODE.PVE) room.hunterPlayerId = null;
        }
        if (msg.difficulty === 'normal' || msg.difficulty === 'hard') {
          room.difficulty = msg.difficulty;
        }
        if (typeof msg.aiFill === 'boolean') {
          room.aiFill = msg.aiFill;
        }
        broadcastToRoom(room, getRoomLobbyState(room));
        broadcastRoomList();
        break;
      }

      case 'toggle_hunter_seat': {
        const room = rooms.get(client.roomCode);
        if (!room || room.engine || room.mode !== C.MODE.PVP) break;
        if (room.hunterPlayerId === client.id) {
          room.hunterPlayerId = null;
        } else if (!room.hunterPlayerId || room.hostId === client.id) {
          room.hunterPlayerId = client.id;
        }
        broadcastToRoom(room, getRoomLobbyState(room));
        break;
      }

      case 'toggle_ready': {
        const room = rooms.get(client.roomCode);
        if (!room || room.engine) break;
        const p = room.players.get(client.id);
        if (p && client.id !== room.hostId) {
          p.ready = !p.ready;
          broadcastToRoom(room, getRoomLobbyState(room));
        }
        break;
      }

      case 'start_match': {
        const room = rooms.get(client.roomCode);
        if (!room || room.hostId !== client.id || room.engine) break;
        startRoomMatch(room);
        break;
      }

      case 'rematch': {
        const room = rooms.get(client.roomCode);
        if (!room || room.hostId !== client.id) break;
        returnRoomToLobby(room);
        break;
      }

      case 'chat': {
        const room = rooms.get(client.roomCode);
        if (!room) break;
        const text = String(msg.text || '').replace(/[<>&]/g, '').trim().slice(0, 60);
        if (!text) break;
        broadcastToRoom(room, {
          type: 'chat',
          sender: client.name,
          senderId: client.id,
          text,
        });
        break;
      }

      // === In-game authoritative actions ===
      case 'input': {
        const room = rooms.get(client.roomCode);
        if (!room || !room.engine) break;
        room.engine.setPlayerInput(client.id, Number(msg.dx) || 0, Number(msg.dy) || 0);
        break;
      }

      case 'move_to': {
        const room = rooms.get(client.roomCode);
        if (!room || !room.engine) break;
        room.engine.setMoveTarget(client.id, Number(msg.x) || 0, Number(msg.y) || 0);
        break;
      }

      case 'claim_bed': {
        const room = rooms.get(client.roomCode);
        if (!room || !room.engine) break;
        const s = room.engine.getStudentById(client.id);
        if (s) room.engine.claimRoomBed(s, Number(msg.roomId));
        break;
      }

      case 'upgrade_bed': {
        const room = rooms.get(client.roomCode);
        if (!room || !room.engine) break;
        const s = room.engine.getStudentById(client.id);
        if (s) room.engine.tryUpgradeBed(s);
        break;
      }

      case 'upgrade_door': {
        const room = rooms.get(client.roomCode);
        if (!room || !room.engine) break;
        const s = room.engine.getStudentById(client.id);
        if (s) room.engine.tryUpgradeDoor(s);
        break;
      }

      case 'build': {
        const room = rooms.get(client.roomCode);
        if (!room || !room.engine) break;
        const s = room.engine.getStudentById(client.id);
        if (s) room.engine.tryBuild(s, Number(msg.x), Number(msg.y), String(msg.kind));
        break;
      }

      case 'upgrade_building': {
        const room = rooms.get(client.roomCode);
        if (!room || !room.engine) break;
        const s = room.engine.getStudentById(client.id);
        if (s) room.engine.tryUpgradeBuilding(s, Number(msg.x), Number(msg.y));
        break;
      }

      case 'sell_building': {
        const room = rooms.get(client.roomCode);
        if (!room || !room.engine) break;
        const s = room.engine.getStudentById(client.id);
        if (s) room.engine.trySellBuilding(s, Number(msg.x), Number(msg.y));
        break;
      }

      case 'skill': {
        const room = rooms.get(client.roomCode);
        if (!room || !room.engine) break;
        const eng = room.engine;
        if (msg.skill === 'repair') {
          const s = eng.getStudentById(client.id);
          if (s) eng.triggerEmergencyRepair(s);
        } else if (msg.skill === 'sos') {
          const s = eng.getStudentById(client.id);
          if (s) eng.triggerSosPing(s);
        } else if (msg.skill === 'rage' && eng.hunter.id === client.id && !eng.hunter.isAI) {
          eng.triggerHunterRage();
        } else if (msg.skill === 'terror' && eng.hunter.id === client.id && !eng.hunter.isAI) {
          eng.triggerHunterTerror();
        }
        break;
      }
    }
  });

  ws.on('close', () => {
    leaveCurrentRoom(client);
    clients.delete(ws);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[熄灯宿舍] 联机服务器已启动: http://0.0.0.0:${PORT}`);
});
