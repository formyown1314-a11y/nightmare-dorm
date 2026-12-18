// Shared tilemap builder, room lookup, collision checks, and grid BFS pathfinding.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./constants'));
  } else {
    root.ND_MAP = factory(root.ND_CONST);
  }
})(typeof self !== 'undefined' ? self : this, function (C) {
  function buildBaseMap() {
    const grid = [];
    const roomMap = []; // -1 if not inside a room (or door), else roomId

    for (let y = 0; y < C.MAP_ROWS; y++) {
      const row = new Uint8Array(C.MAP_COLS);
      const rRow = new Int8Array(C.MAP_COLS);
      rRow.fill(-1);
      for (let x = 0; x < C.MAP_COLS; x++) {
        if (x === 0 || x === C.MAP_COLS - 1 || y === 0 || y === C.MAP_ROWS - 1) {
          row[x] = C.TILE.WALL;
        } else {
          row[x] = C.TILE.CORRIDOR;
        }
      }
      grid.push(row);
      roomMap.push(rRow);
    }

    // Carve rooms + surrounding walls + doors + beds
    const rooms = C.ROOM_DEFS.map((def) => {
      // Walls around room
      for (let y = def.y1 - 1; y <= def.y2 + 1; y++) {
        for (let x = def.x1 - 1; x <= def.x2 + 1; x++) {
          if (y === def.y1 - 1 || y === def.y2 + 1 || x === def.x1 - 1 || x === def.x2 + 1) {
            grid[y][x] = C.TILE.WALL;
          } else {
            grid[y][x] = C.TILE.ROOM_FLOOR;
            roomMap[y][x] = def.id;
          }
        }
      }
      grid[def.doorY][def.doorX] = C.TILE.DOOR;
      roomMap[def.doorY][def.doorX] = def.id;

      grid[def.bedY][def.bedX] = C.TILE.BED;
      roomMap[def.bedY][def.bedX] = def.id;

      // Exterior tile right outside the door (where Hunter stands to attack)
      const outsideY = def.doorY === def.y2 + 1 ? def.doorY + 1 : def.doorY - 1;
      const insideY = def.doorY === def.y2 + 1 ? def.doorY - 1 : def.doorY + 1;

      const buildableTiles = [];
      for (let y = def.y1; y <= def.y2; y++) {
        for (let x = def.x1; x <= def.x2; x++) {
          if (x === def.bedX && y === def.bedY) continue;
          buildableTiles.push({ x, y });
        }
      }

      return {
        ...def,
        outsideX: def.doorX,
        outsideY,
        insideX: def.doorX,
        insideY,
        buildableTiles,
        slotCount: buildableTiles.length,
      };
    });

    // Place healing altars
    for (const altar of C.HEAL_ALTARS) {
      grid[altar.y][altar.x] = C.TILE.HEAL_ALTAR;
    }

    // Mark hunter spawn tile
    const hsx = Math.floor(C.HUNTER_SPAWN.x);
    const hsy = Math.floor(C.HUNTER_SPAWN.y);
    grid[hsy][hsx] = C.TILE.HUNTER_SPAWN;

    return { grid, roomMap, rooms };
  }

  // Check if tile (tx, ty) is walkable for an entity.
  // closedDoorsSet: Set of roomIds whose doors are currently locked & intact.
  // role: 'student' | 'hunter'
  function isTileWalkable(mapData, tx, ty, closedDoorsSet, role, ownerRoomId) {
    if (tx < 0 || tx >= C.MAP_COLS || ty < 0 || ty >= C.MAP_ROWS) return false;
    const t = mapData.grid[ty][tx];
    if (t === C.TILE.WALL || t === C.TILE.VOID) return false;
    if (t === C.TILE.DOOR) {
      const rid = mapData.roomMap[ty][tx];
      if (closedDoorsSet && closedDoorsSet.has(rid)) {
        // Locked door blocks everyone (students sleep inside, hunter must smash it)
        return false;
      }
      return true;
    }
    return true;
  }

  // Smooth circle-vs-tile collision check (radius in tile units)
  function canStandAt(mapData, x, y, radius, closedDoorsSet, role) {
    const minX = Math.floor(x - radius);
    const maxX = Math.floor(x + radius);
    const minY = Math.floor(y - radius);
    const maxY = Math.floor(y + radius);
    for (let ty = minY; ty <= maxY; ty++) {
      for (let tx = minX; tx <= maxX; tx++) {
        if (!isTileWalkable(mapData, tx, ty, closedDoorsSet, role)) {
          return false;
        }
      }
    }
    return true;
  }

  // BFS next-step pathfinder on the 32x22 grid (fast: <= 704 nodes)
  function findPath(mapData, startX, startY, goalX, goalY, closedDoorsSet, role) {
    const sx = Math.floor(startX);
    const sy = Math.floor(startY);
    const gx = Math.floor(goalX);
    const gy = Math.floor(goalY);

    if (sx === gx && sy === gy) return [];
    if (gx < 0 || gx >= C.MAP_COLS || gy < 0 || gy >= C.MAP_ROWS) return null;

    const total = C.MAP_COLS * C.MAP_ROWS;
    const visited = new Uint8Array(total);
    const parent = new Int16Array(total);
    parent.fill(-1);

    const queue = new Int16Array(total);
    let head = 0;
    let tail = 0;
    const startIdx = sy * C.MAP_COLS + sx;
    const goalIdx = gy * C.MAP_COLS + gx;

    visited[startIdx] = 1;
    queue[tail++] = startIdx;

    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];

    let found = false;
    while (head < tail) {
      const cur = queue[head++];
      if (cur === goalIdx) {
        found = true;
        break;
      }
      const cx = cur % C.MAP_COLS;
      const cy = (cur - cx) / C.MAP_COLS;

      for (let i = 0; i < 4; i++) {
        const nx = cx + dirs[i][0];
        const ny = cy + dirs[i][1];
        if (nx < 0 || nx >= C.MAP_COLS || ny < 0 || ny >= C.MAP_ROWS) continue;
        const nIdx = ny * C.MAP_COLS + nx;
        if (visited[nIdx]) continue;
        // Allow stepping onto goal even if goal is a door (for hunter targeting)
        if (nIdx !== goalIdx && !isTileWalkable(mapData, nx, ny, closedDoorsSet, role)) {
          continue;
        }
        visited[nIdx] = 1;
        parent[nIdx] = cur;
        queue[tail++] = nIdx;
      }
    }

    if (!found) return null;
    const path = [];
    let cur = goalIdx;
    while (cur !== startIdx && cur !== -1) {
      const cx = cur % C.MAP_COLS;
      const cy = (cur - cx) / C.MAP_COLS;
      path.push({ x: cx + 0.5, y: cy + 0.5 });
      cur = parent[cur];
    }
    path.reverse();
    return path;
  }

  return {
    buildBaseMap,
    isTileWalkable,
    canStandAt,
    findPath,
  };
});
