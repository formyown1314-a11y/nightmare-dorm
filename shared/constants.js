// Shared game configuration, economy curves, building specs, and map geometry.
// Used by both Node.js server (CommonJS) and browser client (via UMD export).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ND_CONST = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  const TILE_SIZE = 32;
  const MAP_COLS = 32;
  const MAP_ROWS = 22;
  const TICK_RATE = 20; // 20 ticks/sec (50ms)
  const TICK_MS = 1000 / TICK_RATE;

  // Tile types
  const TILE = {
    VOID: 0,
    CORRIDOR: 1,
    WALL: 2,
    ROOM_FLOOR: 3,
    DOOR: 4,
    BED: 5,
    HEAL_ALTAR: 6,
    HUNTER_SPAWN: 7,
  };

  // Game phases
  const PHASE = {
    LOBBY: 'lobby',
    PREP: 'prep',       // Lights-out countdown: rush to claim a dorm room
    PLAYING: 'playing', // Hunter active
    ENDED: 'ended',
  };

  // Game modes
  const MODE = {
    PVE: 'pve', // Human students vs AI Hunter
    PVP: 'pvp', // 1 Human Hunter vs Human/AI Students
  };

  const MAX_STUDENTS = 6;
  const PREP_DURATION = 20; // seconds before lights out
  const MAX_MATCH_DURATION = 600; // 10 minutes survival victory

  // Bed upgrade table (generates Gold per second, gated by Door level at higher tiers)
  const BED_LEVELS = [
    null, // 1-indexed
    { level: 1, name: '木板床', goldCost: 0, energyCost: 0, income: 2, reqDoor: 0 },
    { level: 2, name: '双层铁床', goldCost: 25, energyCost: 0, income: 4, reqDoor: 1 },
    { level: 3, name: '弹簧床', goldCost: 60, energyCost: 0, income: 8, reqDoor: 2 },
    { level: 4, name: '实木大床', goldCost: 130, energyCost: 0, income: 16, reqDoor: 3 },
    { level: 5, name: '软垫大床', goldCost: 280, energyCost: 0, income: 32, reqDoor: 4 },
    { level: 6, name: '豪华席梦思', goldCost: 560, energyCost: 0, income: 64, reqDoor: 5 },
    { level: 7, name: '暗金王座床', goldCost: 1100, energyCost: 32, income: 128, reqDoor: 6 },
    { level: 8, name: '幽冥休眠舱', goldCost: 2200, energyCost: 96, income: 256, reqDoor: 7 },
    { level: 9, name: '深渊神眠台', goldCost: 4500, energyCost: 256, income: 512, reqDoor: 8 },
  ];

  // Door upgrade table
  const DOOR_LEVELS = [
    null,
    { level: 1, name: '破旧木门', goldCost: 0, energyCost: 0, maxHp: 160, reqBed: 1 },
    { level: 2, name: '加固木门', goldCost: 18, energyCost: 0, maxHp: 340, reqBed: 1 },
    { level: 3, name: '铁皮门', goldCost: 45, energyCost: 0, maxHp: 700, reqBed: 2 },
    { level: 4, name: '防盗钢门', goldCost: 110, energyCost: 0, maxHp: 1450, reqBed: 3 },
    { level: 5, name: '重装钢门', goldCost: 240, energyCost: 0, maxHp: 2900, reqBed: 4 },
    { level: 6, name: '合金闸门', goldCost: 520, energyCost: 16, maxHp: 5800, reqBed: 5 },
    { level: 7, name: '秘银金库门', goldCost: 1050, energyCost: 64, maxHp: 11600, reqBed: 6 },
    { level: 8, name: '符文护盾门', goldCost: 2200, energyCost: 192, maxHp: 23000, reqBed: 7 },
    { level: 9, name: '圣光壁垒门', goldCost: 4600, energyCost: 480, maxHp: 46000, reqBed: 8 },
  ];

  // Turret upgrade table
  const TURRET_LEVELS = [
    null,
    { level: 1, name: '土制弹弓炮', goldCost: 12, energyCost: 0, dmg: 12, range: 4.8, fireRate: 1.0, projColor: '#ffd166' },
    { level: 2, name: '双管火药炮', goldCost: 28, energyCost: 0, dmg: 26, range: 5.2, fireRate: 1.15, projColor: '#ffb347' },
    { level: 3, name: '重型连发炮', goldCost: 68, energyCost: 0, dmg: 54, range: 5.6, fireRate: 1.3, projColor: '#ff8a47' },
    { level: 4, name: '钢芯穿甲炮', goldCost: 160, energyCost: 0, dmg: 110, range: 6.0, fireRate: 1.45, projColor: '#7ef2e2' },
    { level: 5, name: '电磁脉冲炮', goldCost: 340, energyCost: 24, dmg: 225, range: 6.4, fireRate: 1.6, projColor: '#38d9c0' },
    { level: 6, name: '等离子光炮', goldCost: 760, energyCost: 80, dmg: 460, range: 7.0, fireRate: 1.75, projColor: '#69c0ff' },
    { level: 7, name: '圣焰审判塔', goldCost: 1600, energyCost: 220, dmg: 960, range: 7.6, fireRate: 1.9, projColor: '#ffe58f' },
  ];

  // Console (Game Machine) upgrade table -> generates Lightning/Energy per second
  const CONSOLE_LEVELS = [
    null,
    { level: 1, name: '红白机', goldCost: 150, energyCost: 0, energyRate: 2 },
    { level: 2, name: '街机框体', goldCost: 360, energyCost: 0, energyRate: 5 },
    { level: 3, name: 'CRT主机', goldCost: 700, energyCost: 16, energyRate: 12 },
    { level: 4, name: '黑客终端', goldCost: 1350, energyCost: 48, energyRate: 28 },
    { level: 5, name: '量子反应炉', goldCost: 2700, energyCost: 128, energyRate: 64 },
  ];

  // Special Tech Buildings (single tier or limited per room)
  const TECH_BUILDINGS = {
    repair: {
      type: 'repair',
      name: '维修台',
      desc: '每秒自动修复大门 2.5% 血量（可叠加，最多4台）',
      goldCost: 0,
      energyCost: 32,
      maxPerRoom: 4,
      healPctPerSec: 0.025,
    },
    atm: {
      type: 'atm',
      name: '取款机',
      desc: '本房间炮台每次攻击额外产出金币（最多2台）',
      goldCost: 0,
      energyCost: 48,
      maxPerRoom: 2,
      goldPerHit: 4,
    },
    fridge: {
      type: 'fridge',
      name: '寒冰冰箱',
      desc: '猛鬼攻击本房间门时攻速降低 25%（最多2台）',
      goldCost: 0,
      energyCost: 64,
      maxPerRoom: 2,
      slowPct: 0.25,
    },
    thorns: {
      type: 'thorns',
      name: '电网荆棘',
      desc: '猛鬼每次拍门反弹其 1.5% 最大生命值伤害（最多2台）',
      goldCost: 0,
      energyCost: 80,
      maxPerRoom: 2,
      reflectPct: 0.015,
    },
    talisman: {
      type: 'talisman',
      name: '镇魂符阵',
      desc: '大门血量低于 35% 时眩晕猛鬼 2.5 秒（冷却 25 秒，限1台）',
      goldCost: 0,
      energyCost: 96,
      maxPerRoom: 1,
      stunSec: 2.5,
      cooldownSec: 25,
    },
  };

  // Hunter progression levels (simulation-verified curve: fair Normal & tense Hard)
  const HUNTER_LEVELS = [
    null,
    { level: 1, maxHp: 540, dmg: 17, atkRate: 0.86, speed: 3.5, xpToNext: 150 },
    { level: 2, maxHp: 945, dmg: 31, atkRate: 0.91, speed: 3.64, xpToNext: 230 },
    { level: 3, maxHp: 1650, dmg: 56, atkRate: 0.96, speed: 3.78, xpToNext: 350 },
    { level: 4, maxHp: 2890, dmg: 102, atkRate: 1.01, speed: 3.92, xpToNext: 530 },
    { level: 5, maxHp: 5060, dmg: 186, atkRate: 1.06, speed: 4.06, xpToNext: 800 },
    { level: 6, maxHp: 8850, dmg: 340, atkRate: 1.11, speed: 4.2, xpToNext: 1220 },
    { level: 7, maxHp: 15500, dmg: 615, atkRate: 1.16, speed: 4.34, xpToNext: 1850 },
    { level: 8, maxHp: 27100, dmg: 1120, atkRate: 1.21, speed: 4.48, xpToNext: 2820 },
    { level: 9, maxHp: 47400, dmg: 2040, atkRate: 1.26, speed: 4.62, xpToNext: 4280 },
    { level: 10, maxHp: 83000, dmg: 3710, atkRate: 1.31, speed: 4.76, xpToNext: 999999 },
  ];

  // Skills & cooldowns
  const SKILLS = {
    EMERGENCY_REPAIR: {
      cooldown: 30,
      duration: 3.5,
      healPct: 0.42,
    },
    SOS_PING: {
      cooldown: 8,
      duration: 4.0,
    },
    HUNTER_RAGE: {
      cooldown: 30,
      duration: 4.0,
      atkSpeedMult: 1.55,
      moveSpeedMult: 1.25,
    },
    HUNTER_TERROR: {
      cooldown: 36,
      duration: 2.8,
      radius: 5.5,
    },
  };

  // Student visual palette (6 distinct pixel outfits)
  const STUDENT_PALETTES = [
    { id: 0, name: '阿明', shirt: '#5b8fb9', hair: '#2c221e', skin: '#f2c9a0' },
    { id: 1, name: '小红', shirt: '#c85a53', hair: '#3b241c', skin: '#f5d0ab' },
    { id: 2, name: '大壮', shirt: '#5b9e6d', hair: '#1d1d24', skin: '#e8ba8c' },
    { id: 3, name: '小美', shirt: '#c9933b', hair: '#4a2f22', skin: '#f6d4b2' },
    { id: 4, name: '老王', shirt: '#6a8e8a', hair: '#383842', skin: '#e7bc91' },
    { id: 5, name: '阿杰', shirt: '#9c785c', hair: '#231a15', skin: '#f1c79d' },
  ];

  // 6 Dorm rooms: distinct sizes to make room selection strategic
  // Coordinates are inclusive interior bounds [x1..x2, y1..y2]; walls sit 1 tile outside.
  const ROOM_DEFS = [
    { id: 0, name: '101室', x1: 3, y1: 3, x2: 7, y2: 6, doorX: 5, doorY: 7, bedX: 4, bedY: 4 },       // 5x4 = 20 tiles (19 buildable)
    { id: 1, name: '102室(大房)', x1: 12, y1: 3, x2: 18, y2: 6, doorX: 15, doorY: 7, bedX: 15, bedY: 4 }, // 7x4 = 28 tiles (contested!)
    { id: 2, name: '103室', x1: 23, y1: 3, x2: 28, y2: 6, doorX: 26, doorY: 7, bedX: 27, bedY: 4 },     // 6x4 = 24 tiles
    { id: 3, name: '201室', x1: 3, y1: 15, x2: 8, y2: 18, doorX: 5, doorY: 14, bedX: 4, bedY: 17 },    // 6x4 = 24 tiles
    { id: 4, name: '202室(黄金房)', x1: 13, y1: 15, x2: 18, y2: 18, doorX: 15, doorY: 14, bedX: 15, bedY: 17 }, // 6x4 = 24 tiles
    { id: 5, name: '203室', x1: 23, y1: 15, x2: 28, y2: 18, doorX: 26, doorY: 14, bedX: 27, bedY: 17 }, // 6x4 = 24 tiles
  ];

  // 4 healing altars in outer corridor corners for Hunter retreat
  const HEAL_ALTARS = [
    { x: 1, y: 1 },
    { x: 30, y: 1 },
    { x: 1, y: 20 },
    { x: 30, y: 20 },
  ];

  const HUNTER_SPAWN = { x: 1.5, y: 11.0 };
  const STUDENT_SPAWN_CENTER = { x: 16.0, y: 11.0 };

  return {
    TILE_SIZE,
    MAP_COLS,
    MAP_ROWS,
    TICK_RATE,
    TICK_MS,
    TILE,
    PHASE,
    MODE,
    MAX_STUDENTS,
    PREP_DURATION,
    MAX_MATCH_DURATION,
    BED_LEVELS,
    DOOR_LEVELS,
    TURRET_LEVELS,
    CONSOLE_LEVELS,
    TECH_BUILDINGS,
    HUNTER_LEVELS,
    SKILLS,
    STUDENT_PALETTES,
    ROOM_DEFS,
    HEAL_ALTARS,
    HUNTER_SPAWN,
    STUDENT_SPAWN_CENTER,
  };
});
