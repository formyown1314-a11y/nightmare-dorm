// Procedural crisp 16x16 dark pixel-art sprite atlas for Nightmare Dorm (熄灯宿舍).
// Zero external image assets required; every sprite is baked to an offscreen canvas.
(function (root) {
  function bakeSprite(rows, palette) {
    const h = rows.length;
    const w = rows[0].length;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    for (let y = 0; y < h; y++) {
      const row = rows[y];
      for (let x = 0; x < w; x++) {
        const ch = row[x];
        const col = palette[ch];
        if (!col) continue;
        ctx.fillStyle = col;
        ctx.fillRect(x, y, 1, 1);
      }
    }
    return c;
  }

  function createTileCanvas(w, h, drawFn) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    drawFn(ctx, w, h);
    return c;
  }

  function buildSprites(C) {
    const atlas = {
      corridor: [],
      roomFloor: [],
      wall: null,
      healAltar: null,
      hunterSpawn: null,
      doors: {},
      beds: {},
      consoles: {},
      tech: {},
      students: [],
      hunter: {},
    };

    // 1. Corridor concrete tiles (3 subtle cracked variations)
    for (let v = 0; v < 3; v++) {
      atlas.corridor.push(
        createTileCanvas(16, 16, (ctx) => {
          ctx.fillStyle = '#182026';
          ctx.fillRect(0, 0, 16, 16);
          // Subtle tile seam
          ctx.fillStyle = '#13191e';
          ctx.fillRect(0, 15, 16, 1);
          ctx.fillRect(15, 0, 1, 16);
          ctx.fillStyle = '#1f2930';
          ctx.fillRect(0, 0, 15, 1);
          // Grit speckles
          ctx.fillStyle = '#222d35';
          ctx.fillRect(3 + v * 3, 4, 1, 1);
          ctx.fillRect(11 - v * 2, 10, 1, 1);
          if (v === 1) {
            ctx.fillStyle = '#11161b';
            ctx.fillRect(5, 6, 2, 1);
            ctx.fillRect(7, 7, 1, 2);
          } else if (v === 2) {
            ctx.fillStyle = '#202b32';
            ctx.fillRect(2, 12, 3, 1);
            ctx.fillRect(10, 3, 2, 1);
          }
        })
      );
    }

    // 2. Dorm wooden floorboards (2 subtle plank variations)
    for (let v = 0; v < 2; v++) {
      atlas.roomFloor.push(
        createTileCanvas(16, 16, (ctx) => {
          ctx.fillStyle = '#2a231d';
          ctx.fillRect(0, 0, 16, 16);
          // Horizontal wood planks
          ctx.fillStyle = '#332a22';
          ctx.fillRect(0, 1, 16, 3);
          ctx.fillRect(0, 9, 16, 3);
          ctx.fillStyle = '#241e19';
          ctx.fillRect(0, 4, 16, 1);
          ctx.fillRect(0, 8, 16, 1);
          ctx.fillRect(0, 12, 16, 1);
          ctx.fillRect(0, 15, 16, 1);
          // Vertical plank joints
          ctx.fillRect(v === 0 ? 6 : 10, 0, 1, 4);
          ctx.fillRect(v === 0 ? 12 : 4, 5, 1, 3);
          ctx.fillRect(v === 0 ? 3 : 9, 9, 1, 3);
          ctx.fillRect(v === 0 ? 11 : 5, 13, 1, 3);
          // Tiny nail/grain highlight
          ctx.fillStyle = '#3d332a';
          ctx.fillRect(2, 2, 2, 1);
          ctx.fillRect(8, 10, 2, 1);
        })
      );
    }

    // 3. Dormitory concrete/brick wall
    atlas.wall = createTileCanvas(16, 16, (ctx) => {
      ctx.fillStyle = '#0e1217';
      ctx.fillRect(0, 0, 16, 16);
      // Top cap
      ctx.fillStyle = '#2b353e';
      ctx.fillRect(0, 0, 16, 10);
      ctx.fillStyle = '#37444f';
      ctx.fillRect(0, 0, 16, 2);
      // Brick joints
      ctx.fillStyle = '#1f272e';
      ctx.fillRect(0, 5, 16, 1);
      ctx.fillRect(7, 2, 1, 3);
      ctx.fillRect(3, 6, 1, 4);
      ctx.fillRect(12, 6, 1, 4);
      // Front face depth
      ctx.fillStyle = '#192027';
      ctx.fillRect(0, 10, 16, 5);
      ctx.fillStyle = '#0c1014';
      ctx.fillRect(0, 15, 16, 1);
    });

    // 4. Healing Altar (Crimson dark ritual tile in 4 corridor corners)
    atlas.healAltar = bakeSprite(
      [
        '................',
        '....rrrrrrrr....',
        '..rr........rr..',
        '.r..rr....rr..r.',
        '.r.r..rrrr..r.r.',
        '.r...rRRRRr...r.',
        '.r..rRRccRRr..r.',
        '.r..rRccccRr..r.',
        '.r..rRccccRr..r.',
        '.r..rRRccRRr..r.',
        '.r...rRRRRr...r.',
        '.r.r..rrrr..r.r.',
        '.r..rr....rr..r.',
        '..rr........rr..',
        '....rrrrrrrr....',
        '................',
      ],
      {
        r: '#6e1920',
        R: '#b8252f',
        c: '#ff5252',
      }
    );

    // 5. Hunter Spawn dark grate
    atlas.hunterSpawn = createTileCanvas(16, 16, (ctx) => {
      ctx.fillStyle = '#120f12';
      ctx.fillRect(0, 0, 16, 16);
      ctx.fillStyle = '#2b191d';
      ctx.fillRect(1, 1, 14, 14);
      ctx.fillStyle = '#0c080a';
      for (let x = 3; x <= 12; x += 3) {
        ctx.fillRect(x, 2, 2, 12);
      }
      ctx.fillStyle = '#8a1c22';
      ctx.fillRect(2, 7, 12, 2);
    });

    // 6. Doors (Lv 1 to Lv 9 distinct material palettes)
    const doorColors = [
      null,
      { main: '#6b472a', hi: '#8c603c', dark: '#3f2816', trim: '#a67b51', knob: '#d4a650' }, // Lv1 Wood
      { main: '#7d5432', hi: '#a07046', dark: '#4a2f1a', trim: '#59636b', knob: '#e0b860' }, // Lv2 Reinforced Wood
      { main: '#586570', hi: '#788896', dark: '#313a42', trim: '#8fa1b0', knob: '#d9c27a' }, // Lv3 Iron
      { main: '#425261', hi: '#64798c', dark: '#222b33', trim: '#9eb3c4', knob: '#ffd166' }, // Lv4 Steel
      { main: '#334659', hi: '#4f6d8a', dark: '#1b2633', trim: '#e0a943', knob: '#ffe082' }, // Lv5 Heavy Steel
      { main: '#2c4a47', hi: '#46736e', dark: '#172927', trim: '#56c2b3', knob: '#7ef2e2' }, // Lv6 Alloy
      { main: '#7a5c24', hi: '#b58b38', dark: '#473311', trim: '#ffd166', knob: '#fff3b0' }, // Lv7 Gold Vault
      { main: '#214559', hi: '#357396', dark: '#102430', trim: '#4dd4e8', knob: '#b8f7ff' }, // Lv8 Rune Shield
      { main: '#8a6820', hi: '#e8b948', dark: '#4a360d', trim: '#fff1b8', knob: '#ffffff' }, // Lv9 Holy Barrier
    ];

    for (let lv = 1; lv <= 9; lv++) {
      const p = doorColors[lv];
      atlas.doors[lv] = bakeSprite(
        [
          'dddddddddddddddd',
          'dttttttttttttttd',
          'dtmmmmmmmmmmmmtd',
          'dtmhhmmmmmmhhmtd',
          'dtmhhmmmmmmhhmtd',
          'dtmmmmmmmmmmmmtd',
          'dtddddddddddddtd',
          'dtmmmmmmmmmmkktd',
          'dtmmmmmmmmmmkktd',
          'dtddddddddddddtd',
          'dtmmmmmmmmmmmmtd',
          'dtmhhmmmmmmhhmtd',
          'dtmhhmmmmmmhhmtd',
          'dtmmmmmmmmmmmmtd',
          'dttttttttttttttd',
          'dddddddddddddddd',
        ],
        { m: p.main, h: p.hi, d: p.dark, t: p.trim, k: p.knob }
      );
    }

    // 7. Beds (Lv 1 to Lv 9)
    const bedColors = [
      null,
      { frame: '#6e4a2e', sheet: '#7f8c8d', blanket: '#4d6575', pillow: '#d5d8dc' },
      { frame: '#55606b', sheet: '#9aa5ad', blanket: '#3d7068', pillow: '#e0e6eb' },
      { frame: '#7d5634', sheet: '#c7b8a1', blanket: '#8a4b44', pillow: '#f0e8dc' },
      { frame: '#8a5a2b', sheet: '#d6ccb8', blanket: '#3a668a', pillow: '#f5efe6' },
      { frame: '#4a5d6e', sheet: '#e2dcd0', blanket: '#a36b2c', pillow: '#faf5eb' },
      { frame: '#946d29', sheet: '#efe6d0', blanket: '#2f7a73', pillow: '#fff9eb' },
      { frame: '#c9972e', sheet: '#faecc8', blanket: '#a82c32', pillow: '#fffdf2' },
      { frame: '#2a5a6e', sheet: '#b6e6eb', blanket: '#248f83', pillow: '#e0fcff' },
      { frame: '#e0af38', sheet: '#fff2cc', blanket: '#d9483b', pillow: '#ffffff' },
    ];

    for (let lv = 1; lv <= 9; lv++) {
      const p = bedColors[lv];
      atlas.beds[lv] = bakeSprite(
        [
          '..ffffffffffff..',
          '.ffssssssssssff.',
          '.ffsppppppppsff.',
          '.ffsppppppppsff.',
          '.ffssssssssssff.',
          '.ffbbbbbbbbbbff.',
          '.ffbBBBBBBBBbff.',
          '.ffbbbbbbbbbbff.',
          '.ffbbbbbbbbbbff.',
          '.ffbBBBBBBBBbff.',
          '.ffbbbbbbbbbbff.',
          '.ffbbbbbbbbbbff.',
          '.ffbbbbbbbbbbff.',
          '.ffffffffffffff.',
          '..ff........ff..',
          '................',
        ],
        {
          f: p.frame,
          s: p.sheet,
          p: p.pillow,
          b: p.blanket,
          B: p.frame,
        }
      );
    }

    // 8. Console / Game Machine (Lv 1 to Lv 5)
    const consoleScreen = [null, '#38d9c0', '#5be88a', '#69c0ff', '#ffd166', '#ff8566'];
    for (let lv = 1; lv <= 5; lv++) {
      atlas.consoles[lv] = bakeSprite(
        [
          '................',
          '...dddddddddd...',
          '..dmmmmmmmmmm...',
          '..dmccccccccmd..',
          '..dmcSSccSScmd..',
          '..dmccccccccmd..',
          '..dmccSSSSccmd..',
          '..dmmmmmmmmmm...',
          '...dddddddddd...',
          '..dmmmmmmmmmm...',
          '..dmrr..ggbbmd..',
          '..dmmmmmmmmmm...',
          '...dd......dd...',
          '...dd......dd...',
          '................',
          '................',
        ],
        {
          d: '#181e24',
          m: lv >= 4 ? '#4a5a68' : '#35404a',
          c: '#0f1c20',
          S: consoleScreen[lv],
          r: '#d9383a',
          g: '#52c47b',
          b: '#ffd166',
        }
      );
    }

    // 9. Tech buildings
    atlas.tech.repair = bakeSprite(
      [
        '................',
        '..dddddddddddd..',
        '.dmmmmmmmmmmmmd.',
        '.dmww....ggggmd.',
        '.dmwww..gGGGGmd.',
        '.dm.www..ggggmd.',
        '.dm..www.....md.',
        '.dm...www..yymd.',
        '.dmmmmmmmmmmmmd.',
        '.dddddddddddddd.',
        '..dd........dd..',
        '..dd........dd..',
        '..dd........dd..',
        '................',
        '................',
        '................',
      ],
      {
        d: '#1b2126',
        m: '#4a545c',
        w: '#b8c4cc',
        g: '#2e7d52',
        G: '#63e69e',
        y: '#e8a838',
      }
    );

    atlas.tech.atm = bakeSprite(
      [
        '................',
        '...dddddddddd...',
        '..dggggggggggd..',
        '..dgYYYYYYYYgd..',
        '..dgYddddddYgd..',
        '..dgYdYYYYdYgd..',
        '..dgYddddddYgd..',
        '..dggggggggggd..',
        '..dgddddddddgd..',
        '..dgdYYYYYYdgd..',
        '..dggggggggggd..',
        '..dggggggggggd..',
        '...dddddddddd...',
        '................',
        '................',
        '................',
      ],
      {
        d: '#1d1a14',
        g: '#6b5728',
        Y: '#ffd166',
      }
    );

    atlas.tech.fridge = bakeSprite(
      [
        '................',
        '...dddddddddd...',
        '..diiiiiiiiii...',
        '..diIIIIIIIIid..',
        '..diIIccccIIid..',
        '..diIccccccIid..',
        '..diiiiiiiiii...',
        '..dddddddddddd..',
        '..diiiiiiiiii...',
        '..diIIIIIIhIid..',
        '..diIIIIIIhIid..',
        '..diIIIIIIIIid..',
        '..diiiiiiiiii...',
        '...dddddddddd...',
        '................',
        '................',
      ],
      {
        d: '#1c2b33',
        i: '#79a8b8',
        I: '#b6e2f0',
        c: '#4fd1e8',
        h: '#35505e',
      }
    );

    atlas.tech.thorns = bakeSprite(
      [
        '................',
        '....cc....cc....',
        '...cCCc..cCCc...',
        '..d.cc.dd.cc.d..',
        '..ddmmmmmmmmdd..',
        '.ccdmCCCCCCmdcc.',
        '.cCdmCddddCmdCc.',
        '..ddmCdCCdCmdd..',
        '..ddmCddddCmdd..',
        '.cCdmCCCCCCmdCc.',
        '.ccdmCCCCCCmdcc.',
        '..ddmmmmmmmmdd..',
        '..d.cc.dd.cc.d..',
        '...cCCc..cCCc...',
        '....cc....cc....',
        '................',
      ],
      {
        d: '#1b2429',
        m: '#495a63',
        c: '#26948a',
        C: '#7ef2e2',
      }
    );

    atlas.tech.talisman = bakeSprite(
      [
        '................',
        '....dddddddd....',
        '...dyyyyyyyyd...',
        '...dyrrrrrryd...',
        '...dyryyyyryd...',
        '...dyryrryryd...',
        '...dyryrryryd...',
        '...dyrrrrrryd...',
        '...dyyyryyyyd...',
        '...dyyrrryyyd...',
        '...dyyyryyyyd...',
        '...dyrrrrrryd...',
        '...dyyyyyyyyd...',
        '....dddddddd....',
        '................',
        '................',
      ],
      {
        d: '#241b12',
        y: '#e8b948',
        r: '#c92a2a',
      }
    );

    // 10. Student sprites (6 palettes x 2 walk frames + sleeping face)
    for (const pal of C.STUDENT_PALETTES) {
      const f0 = bakeSprite(
        [
          '.....hhhhhh.....',
          '....hhhhhhhh....',
          '....hssssssh....',
          '....hsessesh....',
          '....hssssssh....',
          '.....ssssss.....',
          '....cccccccc....',
          '...ccCCCCCCcc...',
          '...scCCCCCCcs...',
          '...ssCCCCCCss...',
          '....cCCCCCCc....',
          '....pppppppp....',
          '....ppp..ppp....',
          '....pp....pp....',
          '....dd....dd....',
          '................',
        ],
        {
          h: pal.hair,
          s: pal.skin,
          e: '#121619',
          c: '#1c2228',
          C: pal.shirt,
          p: '#2a333d',
          d: '#15181c',
        }
      );

      const f1 = bakeSprite(
        [
          '................',
          '.....hhhhhh.....',
          '....hhhhhhhh....',
          '....hssssssh....',
          '....hsessesh....',
          '....hssssssh....',
          '.....ssssss.....',
          '....cccccccc....',
          '...scCCCCCCcs...',
          '...ssCCCCCCss...',
          '....cCCCCCCc....',
          '....pppppppp....',
          '...ppp....ppp...',
          '...pp......pp...',
          '...dd......dd...',
          '................',
        ],
        {
          h: pal.hair,
          s: pal.skin,
          e: '#121619',
          c: '#1c2228',
          C: pal.shirt,
          p: '#2a333d',
          d: '#15181c',
        }
      );

      const sleepHead = bakeSprite(
        [
          '....hhhhhh......',
          '...hhhhhhhh.....',
          '...hssssssh.....',
          '...hs-ss-sh.....',
          '...hssssssh.....',
          '....ssssss......',
        ],
        {
          h: pal.hair,
          s: pal.skin,
          '-': '#2b2420',
        }
      );

      atlas.students.push({ f0, f1, sleepHead });
    }

    // 11. Nightmare Hunter (16x16 menacing dark horned boss, normal + raging)
    const hunterRows0 = [
      '..rr........rr..',
      '..rrr......rrr..',
      '...rrddddddrr...',
      '...dddddddddd...',
      '..dddRRddRRddd..',
      '..dddddddddddd..',
      '..dddRrrrrRddd..',
      '...dddddddddd...',
      '..ddddccccdddd..',
      '.dddddccccddddd.',
      '.ddRddccccddRdd.',
      '.dddddccccddddd.',
      '..dddddddddddd..',
      '..dd.dd..dd.dd..',
      '.dd..dd..dd..dd.',
      '................',
    ];
    const hunterRows1 = [
      '................',
      '..rr........rr..',
      '..rrr......rrr..',
      '...rrddddddrr...',
      '...dddddddddd...',
      '..dddRRddRRddd..',
      '..dddddddddddd..',
      '..dddRrrrrRddd..',
      '...dddddddddd...',
      '.dddddccccddddd.',
      '.ddRddccccddRdd.',
      '..ddddccccdddd..',
      '..dddddddddddd..',
      '...dd.dd.dd.dd..',
      '..dd..dd.dd..dd.',
      '................',
    ];

    atlas.hunter.normal = [
      bakeSprite(hunterRows0, {
        d: '#1a1216',
        c: '#3b151c',
        r: '#a61e28',
        R: '#ff3b45',
      }),
      bakeSprite(hunterRows1, {
        d: '#1a1216',
        c: '#3b151c',
        r: '#a61e28',
        R: '#ff3b45',
      }),
    ];

    atlas.hunter.rage = [
      bakeSprite(hunterRows0, {
        d: '#2e0f14',
        c: '#7a161e',
        r: '#ff4d4f',
        R: '#fff066',
      }),
      bakeSprite(hunterRows1, {
        d: '#2e0f14',
        c: '#7a161e',
        r: '#ff4d4f',
        R: '#fff066',
      }),
    ];

    return atlas;
  }

  root.ND_SPRITES = { buildSprites };
})(window);
