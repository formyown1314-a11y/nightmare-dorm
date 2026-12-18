// High-Definition 64x64 Q-Style Dark Gothic Art Atlas & Dynamic Character Renderer for Nightmare Dorm (熄灯宿舍).
// Zero blocky 16x16 primitives: smooth rounded chibi characters, evolving demon warden boss, textured dorm furniture & towers.
(function (root) {
  function mkCanvas(w, h, fn) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    fn(ctx, w, h);
    return c;
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  const STUDENT_DESIGNS = [
    { name: '阿明', hair: '#1f232b', hairHi: '#3d4554', outfit: '#3f76a8', outfitTrim: '#72a8d8', skin: '#f7d5b5', style: 'hoodie' },
    { name: '小红', hair: '#4d2621', hairHi: '#7d4038', outfit: '#bf4b4b', outfitTrim: '#f2c1b6', skin: '#fce0c5', style: 'twintails' },
    { name: '大壮', hair: '#1d2126', hairHi: '#3a424d', outfit: '#438559', outfitTrim: '#8ad4a0', skin: '#ecc29b', style: 'cap' },
    { name: '小美', hair: '#5e3924', hairHi: '#945f3e', outfit: '#d49a35', outfitTrim: '#ffe3a3', skin: '#fce2c7', style: 'buns' },
    { name: '老王', hair: '#2a2e38', hairHi: '#4c5366', outfit: '#4f7d7a', outfitTrim: '#98ccc8', skin: '#f2cca8', style: 'glasses' },
    { name: '阿杰', hair: '#593622', hairHi: '#8a593b', outfit: '#8c6142', outfitTrim: '#d9b38c', skin: '#f5cfa9', style: 'curly' },
  ];

  // Dynamic expressive Chibi Student renderer (centered at 0,0; approx 34x38 world units)
  function drawChibiStudent(ctx, paletteId, timeSec, facing, isWalking, isScared) {
    const d = STUDENT_DESIGNS[paletteId % STUDENT_DESIGNS.length];
    const bob = isWalking ? Math.abs(Math.sin(timeSec * 13)) * -2.8 : Math.sin(timeSec * 3 + paletteId) * 0.6;
    const legSwing = isWalking ? Math.sin(timeSec * 13) * 3.5 : 0;

    ctx.save();
    // Soft ground shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.beginPath();
    ctx.ellipse(0, 12, 10, 4.2, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(0, bob);
    if (facing < 0) ctx.scale(-1, 1);

    // Legs / slippers
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = '#0d1015';
    ctx.fillStyle = '#252c36';
    roundRect(ctx, -5.5 + legSwing * 0.5, 5, 4.2, 7, 2);
    ctx.fill(); ctx.stroke();
    roundRect(ctx, 1.3 - legSwing * 0.5, 5, 4.2, 7, 2);
    ctx.fill(); ctx.stroke();

    // Cute pajamas / hoodie torso
    ctx.fillStyle = d.outfit;
    roundRect(ctx, -7.5, -4, 15, 11.5, 5);
    ctx.fill(); ctx.stroke();

    // Outfit stripe / collar trim
    ctx.fillStyle = d.outfitTrim;
    roundRect(ctx, -5, -2.5, 10, 3, 1.5);
    ctx.fill();

    // Swinging arms
    ctx.fillStyle = d.outfit;
    ctx.beginPath();
    ctx.ellipse(-8.2, 1.2 - legSwing * 0.35, 2.6, 4, 0.25, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(8.2, 1.2 + legSwing * 0.35, 2.6, 4, -0.25, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();

    // Back hair (for twintails / buns)
    if (d.style === 'twintails') {
      ctx.fillStyle = d.hair;
      ctx.beginPath(); ctx.ellipse(-10.5, -8, 3.8, 6.2, 0.25, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(10.5, -8, 3.8, 6.2, -0.25, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      // Hair ties
      ctx.fillStyle = '#ff7b7b';
      ctx.fillRect(-10, -13, 3, 2.2); ctx.fillRect(7, -13, 3, 2.2);
    } else if (d.style === 'buns') {
      ctx.fillStyle = d.hair;
      ctx.beginPath(); ctx.arc(-8.5, -18, 4.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(8.5, -18, 4.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }

    // Big Chibi Head
    ctx.fillStyle = d.skin;
    ctx.beginPath();
    ctx.arc(0, -11.5, 9.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Soft rosy cheeks
    ctx.fillStyle = 'rgba(235, 115, 115, 0.35)';
    ctx.beginPath(); ctx.ellipse(-5.2, -9.2, 2.1, 1.2, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(5.2, -9.2, 2.1, 1.2, 0, 0, Math.PI * 2); ctx.fill();

    // Expressive eyes
    if (isScared) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(-3.2, -11, 2.4, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(3.6, -11, 2.4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#12151a';
      ctx.beginPath(); ctx.arc(-3.0, -11, 1.1, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(3.8, -11, 1.1, 0, Math.PI * 2); ctx.fill();
      // Blue sweat drop
      ctx.fillStyle = '#69c0ff';
      ctx.beginPath(); ctx.arc(7.5, -14.5, 1.8, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = '#141820';
      ctx.beginPath(); ctx.ellipse(-3.2, -11, 1.7, 2.2, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(3.6, -11, 1.7, 2.2, 0, 0, Math.PI * 2); ctx.fill();
      // Catchlights
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-3.8, -12.3, 1.2, 1.2);
      ctx.fillRect(3.0, -12.3, 1.2, 1.2);
    }

    // Glasses accessory
    if (d.style === 'glasses') {
      ctx.strokeStyle = '#c5d6e3';
      ctx.lineWidth = 1.1;
      ctx.beginPath(); ctx.arc(-3.2, -11, 2.8, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(3.6, -11, 2.8, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-0.4, -11); ctx.lineTo(0.8, -11); ctx.stroke();
      ctx.strokeStyle = '#0d1015';
      ctx.lineWidth = 1.6;
    }

    // Hair bangs / cap
    ctx.fillStyle = d.hair;
    ctx.beginPath();
    ctx.arc(0, -13.2, 9.7, Math.PI * 1.02, Math.PI * 1.98);
    ctx.lineTo(8.5, -13);
    ctx.quadraticCurveTo(4, -16.5, 0, -13.5);
    ctx.quadraticCurveTo(-4, -16.5, -8.5, -13);
    ctx.closePath();
    ctx.fill(); ctx.stroke();

    // Hair highlight shine
    ctx.strokeStyle = d.hairHi;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(0, -14.5, 6.2, Math.PI * 1.18, Math.PI * 1.68);
    ctx.stroke();

    if (d.style === 'cap') {
      ctx.strokeStyle = '#0d1015';
      ctx.lineWidth = 1.5;
      ctx.fillStyle = '#2f6e49';
      ctx.beginPath(); ctx.arc(0, -14.5, 9.5, Math.PI, Math.PI * 2); ctx.fill(); ctx.stroke();
      // Backward brim
      ctx.fillStyle = '#1f4d32';
      roundRect(ctx, -12.5, -16.5, 7, 3, 1.5); ctx.fill(); ctx.stroke();
    } else if (d.style === 'hoodie') {
      // Cute hood collar
      ctx.strokeStyle = '#0d1015';
      ctx.lineWidth = 1.2;
      ctx.fillStyle = d.outfitTrim;
      ctx.fillRect(-3, -2, 1.4, 4);
      ctx.fillRect(1.6, -2, 1.4, 4);
    } else if (d.style === 'curly') {
      ctx.fillStyle = d.hair;
      ctx.strokeStyle = '#0d1015';
      ctx.lineWidth = 1.3;
      ctx.beginPath(); ctx.arc(-6, -19.5, 3.3, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, -21, 3.6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(6, -19.5, 3.3, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }

    ctx.restore();
  }

  // Sleeping Chibi Head tucked snugly onto bed pillow
  function drawSleepingStudent(ctx, paletteId, bx, by, size, timeSec, isScared) {
    const d = STUDENT_DESIGNS[paletteId % STUDENT_DESIGNS.length];
    const cx = bx + size * 0.5;
    const cy = by + size * 0.34;

    ctx.save();
    ctx.strokeStyle = '#0d1015';
    ctx.lineWidth = 1.4;

    // Back hair accents
    if (d.style === 'twintails') {
      ctx.fillStyle = d.hair;
      ctx.beginPath(); ctx.ellipse(cx - 8, cy + 1, 2.8, 4.5, 0.3, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(cx + 8, cy + 1, 2.8, 4.5, -0.3, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    } else if (d.style === 'buns') {
      ctx.fillStyle = d.hair;
      ctx.beginPath(); ctx.arc(cx - 6.8, cy - 5.2, 3, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(cx + 6.8, cy - 5.2, 3, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }

    // Round face resting on pillow
    ctx.fillStyle = d.skin;
    ctx.beginPath();
    ctx.arc(cx, cy, 7.2, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();

    // Rosy cheeks
    ctx.fillStyle = 'rgba(235, 115, 115, 0.38)';
    ctx.beginPath(); ctx.ellipse(cx - 3.8, cy + 1.8, 1.6, 1, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx + 3.8, cy + 1.8, 1.6, 1, 0, 0, Math.PI * 2); ctx.fill();

    // Eyes: terrified wide-open peeking when door under attack, else peaceful sleeping arcs
    if (isScared) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(cx - 2.6, cy + 0.5, 2.0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(cx + 2.6, cy + 0.5, 2.0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#12151a';
      ctx.beginPath(); ctx.arc(cx - 2.6, cy + 0.8, 0.9, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(cx + 2.6, cy + 0.8, 0.9, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.strokeStyle = '#241b17';
      ctx.lineWidth = 1.3;
      ctx.beginPath(); ctx.arc(cx - 2.6, cy + 0.4, 1.8, 0.15, Math.PI - 0.15); ctx.stroke();
      ctx.beginPath(); ctx.arc(cx + 2.6, cy + 0.4, 1.8, 0.15, Math.PI - 0.15); ctx.stroke();
    }

    // Hair crown
    ctx.fillStyle = d.hair;
    ctx.strokeStyle = '#0d1015';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(cx, cy - 1.2, 7.4, Math.PI * 1.02, Math.PI * 1.98);
    ctx.quadraticCurveTo(cx + 3, cy - 4, cx, cy - 1.5);
    ctx.quadraticCurveTo(cx - 3, cy - 4, cx - 7, cy - 1);
    ctx.closePath();
    ctx.fill(); ctx.stroke();

    // Cute nightcap or floating Zzz
    if (!isScared) {
      const zOff = (timeSec * 12 + paletteId * 5) % 14;
      ctx.globalAlpha = Math.max(0.2, 1 - zOff / 14);
      ctx.fillStyle = '#ffe58f';
      ctx.font = 'bold 9px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('Z', cx + 10, cy - 2 - zOff * 0.65);
    } else {
      ctx.fillStyle = '#ff6b6b';
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('!', cx + 9, cy - 5 + Math.sin(timeSec * 20) * 1.5);
    }
    ctx.restore();
  }

  // Iconic Evolving Nightmare Hunter Boss (tall hooded gothic demon with curved horns, flowing cloak & slash claws)
  function drawHunterBoss(ctx, hunter, timeSec) {
    const hover = Math.sin(timeSec * (hunter.raging ? 11 : 5)) * 2.5;
    const scaleBoost = 1 + Math.min(0.28, (hunter.level - 1) * 0.032);
    const isRage = hunter.raging;

    ctx.save();
    ctx.scale(scaleBoost, scaleBoost);

    // Shadow puddle beneath floating demon
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.beginPath();
    ctx.ellipse(0, 17, 15, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(0, hover - 2);
    if (hunter.facing < 0) ctx.scale(-1, 1);

    // Drifting shadow smoke tendrils
    ctx.fillStyle = isRage ? 'rgba(220, 35, 45, 0.35)' : 'rgba(20, 12, 18, 0.65)';
    for (let i = -1; i <= 1; i++) {
      const wv = Math.sin(timeSec * 7 + i * 2) * 3.5;
      ctx.beginPath();
      ctx.ellipse(i * 7 + wv * 0.5, 13 + Math.abs(i), 5, 3.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Tattered billowing cloak body
    const cloakGrad = ctx.createLinearGradient(0, -18, 0, 16);
    if (isRage) {
      cloakGrad.addColorStop(0, '#4a1219');
      cloakGrad.addColorStop(0.55, '#2b0b10');
      cloakGrad.addColorStop(1, '#120508');
    } else {
      cloakGrad.addColorStop(0, '#2a222b');
      cloakGrad.addColorStop(0.55, '#19141b');
      cloakGrad.addColorStop(1, '#0b080d');
    }

    const hemWave = Math.sin(timeSec * 8) * 2.2;
    ctx.fillStyle = cloakGrad;
    ctx.strokeStyle = '#070508';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-10, -14);
    ctx.quadraticCurveTo(-16, 0, -15 + hemWave, 14);
    ctx.lineTo(-8, 11);
    ctx.lineTo(-3 + hemWave * 0.5, 16);
    ctx.lineTo(3, 12);
    ctx.lineTo(9 - hemWave * 0.5, 16);
    ctx.lineTo(15 - hemWave, 12);
    ctx.quadraticCurveTo(15, -2, 10, -14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Inner crimson robe lining
    ctx.fillStyle = isRage ? '#b8252f' : '#5e1620';
    ctx.beginPath();
    ctx.moveTo(-4, -5);
    ctx.lineTo(4, -5);
    ctx.lineTo(6, 12);
    ctx.lineTo(-6, 12);
    ctx.closePath();
    ctx.fill();

    // High-level shoulder pauldrons (Lv.4+)
    if (hunter.level >= 4) {
      ctx.fillStyle = isRage ? '#ff4d4f' : '#7a1c24';
      ctx.beginPath();
      ctx.moveTo(-13, -7); ctx.lineTo(-18, -11); ctx.lineTo(-9, -12); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(13, -7); ctx.lineTo(18, -11); ctx.lineTo(9, -12); ctx.closePath();
      ctx.fill(); ctx.stroke();
    }

    // Hooded Head
    ctx.fillStyle = isRage ? '#3d1016' : '#241d26';
    ctx.beginPath();
    ctx.arc(0, -15, 11.5, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();

    // Pitch-black shadow face inside hood
    ctx.fillStyle = '#070508';
    ctx.beginPath();
    ctx.ellipse(1.2, -14, 7.6, 8.4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Glowing menacing slit eyes
    ctx.save();
    ctx.shadowColor = isRage ? '#ffe066' : '#ff2e3b';
    ctx.shadowBlur = 8;
    ctx.fillStyle = isRage ? '#fff066' : '#ff3b45';
    // Left angled eye
    ctx.beginPath();
    ctx.moveTo(-4.2, -16.2); ctx.lineTo(-0.5, -14.5); ctx.lineTo(-3.6, -13.2); ctx.closePath();
    ctx.fill();
    // Right angled eye
    ctx.beginPath();
    ctx.moveTo(6.4, -16.2); ctx.lineTo(2.4, -14.5); ctx.lineTo(5.6, -13.2); ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Curved crimson demon horns
    const hornGrad = ctx.createLinearGradient(0, -32, 0, -18);
    hornGrad.addColorStop(0, isRage ? '#ffe066' : '#ff4d4f');
    hornGrad.addColorStop(0.55, '#a61b24');
    hornGrad.addColorStop(1, '#2e0d12');
    ctx.fillStyle = hornGrad;
    ctx.strokeStyle = '#090608';
    ctx.lineWidth = 1.6;
    const hornLen = hunter.level >= 5 ? 1.2 : 1.0;

    // Left horn
    ctx.beginPath();
    ctx.moveTo(-7, -21);
    ctx.quadraticCurveTo(-15 * hornLen, -27 * hornLen, -11 * hornLen, -33 * hornLen);
    ctx.quadraticCurveTo(-8 * hornLen, -27 * hornLen, -3.5, -23);
    ctx.closePath();
    ctx.fill(); ctx.stroke();

    // Right horn
    ctx.beginPath();
    ctx.moveTo(7, -21);
    ctx.quadraticCurveTo(15 * hornLen, -27 * hornLen, 11 * hornLen, -33 * hornLen);
    ctx.quadraticCurveTo(8 * hornLen, -27 * hornLen, 3.5, -23);
    ctx.closePath();
    ctx.fill(); ctx.stroke();

    // Abyssal Crown (Lv.7+)
    if (hunter.level >= 7) {
      ctx.fillStyle = '#ffd166';
      ctx.beginPath();
      ctx.moveTo(-5, -26); ctx.lineTo(-3, -32); ctx.lineTo(0, -28); ctx.lineTo(3, -32); ctx.lineTo(5, -26);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
    }

    // Clawed hands (lunging forward on swipe!)
    const lunge = hunter.swiping ? 7 : 0;
    ctx.fillStyle = isRage ? '#c92a2a' : '#4a1f26';
    ctx.beginPath();
    ctx.arc(10 + lunge, -2, 3.8, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    // 3 sharp claws
    ctx.strokeStyle = isRage ? '#fff066' : '#ff6b6b';
    ctx.lineWidth = 1.5;
    for (let c = -1; c <= 1; c++) {
      ctx.beginPath();
      ctx.moveTo(12 + lunge, -2 + c * 2);
      ctx.lineTo(17 + lunge, -1 + c * 3.2);
      ctx.stroke();
    }

    // Dramatic crimson claw slash arc on attack
    if (hunter.swiping) {
      ctx.strokeStyle = isRage ? '#fff066' : '#ff4d4f';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(12, -2, 16, -0.95, 0.95);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(14, -2, 13, -0.7, 0.7);
      ctx.stroke();
    }

    ctx.restore();
  }

  function buildSprites() {
    const S = 64; // High-res 64x64 sprite resolution!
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
      drawChibiStudent,
      drawSleepingStudent,
      drawHunterBoss,
    };

    // 1. Textured Slate Corridor Flagstones (3 variations)
    for (let v = 0; v < 3; v++) {
      atlas.corridor.push(mkCanvas(S, S, (ctx) => {
        ctx.fillStyle = '#151c22';
        ctx.fillRect(0, 0, S, S);
        // Beveled stone slab
        const g = ctx.createLinearGradient(0, 0, S, S);
        g.addColorStop(0, v === 1 ? '#1e2730' : '#1b242c');
        g.addColorStop(1, '#12181e');
        ctx.fillStyle = g;
        roundRect(ctx, 2, 2, S - 4, S - 4, 4);
        ctx.fill();
        // Top-left subtle stone highlight
        ctx.strokeStyle = 'rgba(130, 160, 185, 0.1)';
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(4, S - 6); ctx.lineTo(4, 4); ctx.lineTo(S - 6, 4); ctx.stroke();
        // Hairline crack or weathered spot
        if (v === 1) {
          ctx.strokeStyle = 'rgba(6, 9, 12, 0.6)';
          ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.moveTo(14, 18); ctx.lineTo(24, 28); ctx.lineTo(20, 42); ctx.stroke();
        } else if (v === 2) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.03)';
          ctx.beginPath(); ctx.ellipse(38, 24, 10, 6, 0.4, 0, Math.PI * 2); ctx.fill();
        }
      }));
    }

    // 2. Warm Oak Dormitory Wood Floorboards (2 variations)
    for (let v = 0; v < 2; v++) {
      atlas.roomFloor.push(mkCanvas(S, S, (ctx) => {
        ctx.fillStyle = '#2d2119';
        ctx.fillRect(0, 0, S, S);
        const plankH = 16;
        const shades = ['#3b2b20', '#34251c', '#3e2d22', '#31231a'];
        for (let i = 0; i < 4; i++) {
          const y = i * plankH;
          ctx.fillStyle = shades[(i + v) % shades.length];
          ctx.fillRect(0, y + 1, S, plankH - 2);
          // Wood grain highlight
          ctx.fillStyle = 'rgba(255, 210, 160, 0.045)';
          ctx.fillRect(4, y + 4, S - 8, 3);
          // Plank horizontal seam
          ctx.fillStyle = '#1f1610';
          ctx.fillRect(0, y + plankH - 1, S, 1.5);
          // Vertical joint & tiny nail dots
          const jx = ((i * 23 + v * 17) % 44) + 10;
          ctx.fillRect(jx, y, 1.5, plankH);
          ctx.fillStyle = '#18110c';
          ctx.fillRect(jx - 4, y + 4, 2, 2);
          ctx.fillRect(jx + 4, y + 10, 2, 2);
        }
      }));
    }

    // 3. 3D Weathered Brick & Plaster Wall
    atlas.wall = mkCanvas(S, S, (ctx) => {
      ctx.fillStyle = '#0c1015';
      ctx.fillRect(0, 0, S, S);
      // Wall top cap
      const topG = ctx.createLinearGradient(0, 0, 0, 42);
      topG.addColorStop(0, '#36434f');
      topG.addColorStop(1, '#252f38');
      ctx.fillStyle = topG;
      ctx.fillRect(0, 0, S, 42);
      // Exposed brick texture lines
      ctx.strokeStyle = 'rgba(12, 16, 22, 0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, 14); ctx.lineTo(S, 14);
      ctx.moveTo(0, 28); ctx.lineTo(S, 28);
      ctx.moveTo(22, 0); ctx.lineTo(22, 14);
      ctx.moveTo(48, 0); ctx.lineTo(48, 14);
      ctx.moveTo(10, 14); ctx.lineTo(10, 28);
      ctx.moveTo(36, 14); ctx.lineTo(36, 28);
      ctx.moveTo(26, 28); ctx.lineTo(26, 42);
      ctx.stroke();
      // Top bevel light
      ctx.fillStyle = 'rgba(180, 205, 225, 0.16)';
      ctx.fillRect(0, 0, S, 3);
      // Front vertical wall drop face
      const faceG = ctx.createLinearGradient(0, 42, 0, S);
      faceG.addColorStop(0, '#1c242c');
      faceG.addColorStop(1, '#0e1318');
      ctx.fillStyle = faceG;
      ctx.fillRect(0, 42, S, S - 42);
      ctx.fillStyle = '#090c10';
      ctx.fillRect(0, 42, S, 2);
    });

    // 4. Crimson Ritual Healing Altar
    atlas.healAltar = mkCanvas(S, S, (ctx) => {
      const gr = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
      gr.addColorStop(0, 'rgba(255, 65, 75, 0.48)');
      gr.addColorStop(0.6, 'rgba(165, 22, 32, 0.25)');
      gr.addColorStop(1, 'rgba(165, 22, 32, 0)');
      ctx.fillStyle = gr;
      ctx.beginPath(); ctx.arc(32, 32, 30, 0, Math.PI * 2); ctx.fill();

      ctx.strokeStyle = '#d9383a';
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(32, 32, 23, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = '#ff6b6b';
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(32, 32, 16, 0, Math.PI * 2); ctx.stroke();
      // Ritual diamond star
      ctx.beginPath();
      ctx.moveTo(32, 11); ctx.lineTo(48, 32); ctx.lineTo(32, 53); ctx.lineTo(16, 32); ctx.closePath();
      ctx.stroke();
      // Glowing heart core
      ctx.fillStyle = '#ff5c5c';
      ctx.beginPath(); ctx.arc(32, 32, 5.5, 0, Math.PI * 2); ctx.fill();
    });

    // 5. Haunted Hunter Entrance Grate
    atlas.hunterSpawn = mkCanvas(S, S, (ctx) => {
      ctx.fillStyle = '#120a0d';
      roundRect(ctx, 4, 4, S - 8, S - 8, 6);
      ctx.fill();
      const gr = ctx.createRadialGradient(32, 32, 4, 32, 32, 26);
      gr.addColorStop(0, 'rgba(220, 35, 45, 0.55)');
      gr.addColorStop(1, 'rgba(20, 5, 8, 0)');
      ctx.fillStyle = gr;
      ctx.fillRect(6, 6, S - 12, S - 12);
      ctx.fillStyle = '#261f24';
      for (let x = 12; x <= 48; x += 12) ctx.fillRect(x, 6, 5, S - 12);
      ctx.strokeStyle = '#5c1f27';
      ctx.lineWidth = 3;
      roundRect(ctx, 5, 5, S - 10, S - 10, 5);
      ctx.stroke();
    });

    // 6. 9-Tier Detailed Doors (Wood -> Reinforced -> Iron -> Steel -> Vault -> Rune -> Holy)
    const doorTiers = [
      null,
      { main: '#7a4e2d', hi: '#a36b41', frame: '#4a2e18', metal: '#9aa5ad', glow: null, style: 'wood' },
      { main: '#8a5934', hi: '#b57848', frame: '#4d3019', metal: '#6a7885', glow: null, style: 'braced' },
      { main: '#576570', hi: '#7d8e9c', frame: '#2a323a', metal: '#a7b8c7', glow: null, style: 'iron' },
      { main: '#425566', hi: '#648099', frame: '#1f2933', metal: '#d4a948', glow: null, style: 'steel' },
      { main: '#2f4357', hi: '#4b6b8a', frame: '#17222e', metal: '#e8b343', glow: null, style: 'bulkhead' },
      { main: '#274d4a', hi: '#3f7a75', frame: '#142927', metal: '#56d1c0', glow: '#38d9c0', style: 'alloy' },
      { main: '#8f6924', hi: '#cf9d3c', frame: '#4a330e', metal: '#ffe082', glow: '#ffd166', style: 'vault' },
      { main: '#244861', hi: '#3c7aa6', frame: '#112533', metal: '#7ef2e2', glow: '#5be8ff', style: 'rune' },
      { main: '#b38222', hi: '#ffd257', frame: '#593d0b', metal: '#fff6cc', glow: '#ffe58f', style: 'holy' },
    ];
    for (let lv = 1; lv <= 9; lv++) {
      const p = doorTiers[lv];
      atlas.doors[lv] = mkCanvas(S, S, (ctx) => {
        ctx.fillStyle = p.frame;
        roundRect(ctx, 2, 2, S - 4, S - 4, 6);
        ctx.fill();
        const g = ctx.createLinearGradient(0, 6, 0, S - 6);
        g.addColorStop(0, p.hi);
        g.addColorStop(1, p.main);
        ctx.fillStyle = g;
        roundRect(ctx, 7, 7, S - 14, S - 14, 4);
        ctx.fill();
        ctx.strokeStyle = '#0c1015';
        ctx.lineWidth = 2;
        roundRect(ctx, 7, 7, S - 14, S - 14, 4);
        ctx.stroke();

        // Style details
        if (p.style === 'wood' || p.style === 'braced') {
          ctx.strokeStyle = 'rgba(30, 16, 8, 0.45)';
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(22, 8); ctx.lineTo(22, S - 8); ctx.moveTo(42, 8); ctx.lineTo(42, S - 8); ctx.stroke();
          if (p.style === 'braced') {
            ctx.fillStyle = p.metal;
            ctx.fillRect(8, 16, S - 16, 6);
            ctx.fillRect(8, S - 22, S - 16, 6);
          }
        } else if (p.style === 'iron' || p.style === 'steel' || p.style === 'bulkhead') {
          ctx.fillStyle = 'rgba(0,0,0,0.22)';
          ctx.fillRect(10, 27, S - 20, 10);
          ctx.fillStyle = p.metal;
          for (const rx of [12, 50]) for (const ry of [12, 32, 50]) {
            ctx.beginPath(); ctx.arc(rx, ry, 2.5, 0, Math.PI * 2); ctx.fill();
          }
        } else if (p.style === 'vault') {
          ctx.strokeStyle = p.metal;
          ctx.lineWidth = 3.5;
          ctx.beginPath(); ctx.arc(32, 32, 13, 0, Math.PI * 2); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(32, 19); ctx.lineTo(32, 45); ctx.moveTo(19, 32); ctx.lineTo(45, 32); ctx.stroke();
        } else if (p.glow) {
          ctx.save();
          ctx.shadowColor = p.glow;
          ctx.shadowBlur = 10;
          ctx.strokeStyle = p.metal;
          ctx.lineWidth = 2.8;
          ctx.beginPath();
          ctx.moveTo(32, 14); ctx.lineTo(45, 32); ctx.lineTo(32, 50); ctx.lineTo(19, 32); ctx.closePath();
          ctx.stroke();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath(); ctx.arc(32, 32, 4.5, 0, Math.PI * 2); ctx.fill();
          ctx.restore();
        }
        // Brass/steel handle
        ctx.fillStyle = p.metal;
        roundRect(ctx, S - 18, 28, 7, 9, 2);
        ctx.fill();
      });
    }

    // 7. 9-Tier Cozy Beds (with pillows, quilted blankets & bedside glow)
    const bedTiers = [
      null,
      { frame: '#70492a', blanket: '#4c6d82', stripe: '#6f93ab', sheet: '#d9dfe3' },
      { frame: '#5c6975', blanket: '#3c7a6e', stripe: '#63a698', sheet: '#e3ebed' },
      { frame: '#8a5832', blanket: '#9c4c44', stripe: '#cc746a', sheet: '#f5ece1' },
      { frame: '#94622b', blanket: '#3c6e9c', stripe: '#6ba0d1', sheet: '#f7f2e8' },
      { frame: '#495c6e', blanket: '#b57428', stripe: '#e3a54d', sheet: '#faf6ed' },
      { frame: '#a87c29', blanket: '#2d8278', stripe: '#5be0d0', sheet: '#fff9eb' },
      { frame: '#d9a42e', blanket: '#b82e35', stripe: '#ff7076', sheet: '#fffdf2' },
      { frame: '#2a6a82', blanket: '#249c8e', stripe: '#7ef2e2', sheet: '#e6fcff' },
      { frame: '#edb834', blanket: '#d9483b', stripe: '#ffe58f', sheet: '#ffffff' },
    ];
    for (let lv = 1; lv <= 9; lv++) {
      const p = bedTiers[lv];
      atlas.beds[lv] = mkCanvas(S, S, (ctx) => {
        // Soft drop shadow
        ctx.fillStyle = 'rgba(0,0,0,0.42)';
        roundRect(ctx, 7, 7, S - 10, S - 8, 8);
        ctx.fill();
        // Bed frame
        ctx.fillStyle = p.frame;
        ctx.strokeStyle = '#0e1116';
        ctx.lineWidth = 2.5;
        roundRect(ctx, 5, 4, S - 10, S - 8, 7);
        ctx.fill(); ctx.stroke();
        // Mattress sheet
        ctx.fillStyle = p.sheet;
        roundRect(ctx, 10, 10, S - 20, S - 18, 4);
        ctx.fill();
        // Fluffy rounded pillow
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = 'rgba(30, 40, 50, 0.35)';
        ctx.lineWidth = 1.5;
        roundRect(ctx, 14, 12, S - 28, 14, 6);
        ctx.fill(); ctx.stroke();
        // Cozy quilted blanket
        const bg = ctx.createLinearGradient(0, 26, 0, S - 8);
        bg.addColorStop(0, p.stripe);
        bg.addColorStop(0.22, p.blanket);
        bg.addColorStop(1, p.blanket);
        ctx.fillStyle = bg;
        ctx.strokeStyle = '#0e1116';
        ctx.lineWidth = 2;
        roundRect(ctx, 9, 25, S - 18, S - 33, 5);
        ctx.fill(); ctx.stroke();
        // Folded blanket cuff & stitch lines
        ctx.fillStyle = p.stripe;
        ctx.fillRect(11, 27, S - 22, 6);
        ctx.strokeStyle = 'rgba(0,0,0,0.22)';
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(12, 42); ctx.lineTo(S - 12, 42); ctx.stroke();
        // Little glowing night-lamp gem on headboard for Lv.4+
        if (lv >= 4) {
          ctx.fillStyle = lv >= 8 ? '#7ef2e2' : '#ffd166';
          ctx.beginPath(); ctx.arc(S - 11, 8, 3.5, 0, Math.PI * 2); ctx.fill();
        }
      });
    }

    // 8. 5-Tier Arcade / Console Machines (energy generators)
    const cGlow = [null, '#38d9c0', '#63e69e', '#69c0ff', '#ffd166', '#ff8566'];
    for (let lv = 1; lv <= 5; lv++) {
      atlas.consoles[lv] = mkCanvas(S, S, (ctx) => {
        ctx.fillStyle = 'rgba(0,0,0,0.4)';
        ctx.beginPath(); ctx.ellipse(32, 54, 20, 6, 0, 0, Math.PI * 2); ctx.fill();
        // Cabinet body
        ctx.fillStyle = lv >= 4 ? '#394857' : '#2a343e';
        ctx.strokeStyle = '#0b0f14';
        ctx.lineWidth = 2.5;
        roundRect(ctx, 11, 8, 42, 46, 7);
        ctx.fill(); ctx.stroke();
        // Glowing screen
        ctx.save();
        ctx.shadowColor = cGlow[lv];
        ctx.shadowBlur = 8;
        ctx.fillStyle = '#0d1b20';
        roundRect(ctx, 16, 13, 32, 22, 4);
        ctx.fill();
        ctx.fillStyle = cGlow[lv];
        // Lightning bolt icon inside screen
        ctx.beginPath();
        ctx.moveTo(34, 15); ctx.lineTo(25, 25); ctx.lineTo(31, 25); ctx.lineTo(29, 33); ctx.lineTo(39, 23); ctx.lineTo(33, 23);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        // Arcade joystick & buttons
        ctx.fillStyle = '#ff5c5c';
        ctx.beginPath(); ctx.arc(23, 44, 4, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#ffd166';
        ctx.beginPath(); ctx.arc(36, 44, 3, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#63e69e';
        ctx.beginPath(); ctx.arc(44, 42, 3, 0, Math.PI * 2); ctx.fill();
      });
    }

    // 9. 5 Detailed Tech Buildings
    atlas.tech.repair = mkCanvas(S, S, (ctx) => {
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.beginPath(); ctx.ellipse(32, 54, 22, 6, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#3c4854'; ctx.strokeStyle = '#0b0f14'; ctx.lineWidth = 2.4;
      roundRect(ctx, 8, 14, 48, 36, 6); ctx.fill(); ctx.stroke();
      // Glowing green repair cross
      ctx.fillStyle = '#52c47b';
      roundRect(ctx, 27, 20, 10, 24, 2); ctx.fill();
      roundRect(ctx, 20, 27, 24, 10, 2); ctx.fill();
      // Metallic wrench accent
      ctx.strokeStyle = '#dce6f0'; ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.moveTo(15, 44); ctx.lineTo(25, 34); ctx.stroke();
    });

    atlas.tech.atm = mkCanvas(S, S, (ctx) => {
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.beginPath(); ctx.ellipse(32, 54, 20, 6, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#5e4b22'; ctx.strokeStyle = '#0b0f14'; ctx.lineWidth = 2.4;
      roundRect(ctx, 12, 8, 40, 46, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#1b160d';
      roundRect(ctx, 17, 14, 30, 20, 4); ctx.fill();
      ctx.fillStyle = '#ffd166';
      ctx.font = 'bold 17px monospace'; ctx.textAlign = 'center';
      ctx.fillText('¥', 32, 30);
      // Gold coin tray
      ctx.fillStyle = '#e8a838';
      roundRect(ctx, 20, 40, 24, 7, 3); ctx.fill();
    });

    atlas.tech.fridge = mkCanvas(S, S, (ctx) => {
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.beginPath(); ctx.ellipse(32, 54, 20, 6, 0, 0, Math.PI * 2); ctx.fill();
      const fg = ctx.createLinearGradient(12, 8, 52, 54);
      fg.addColorStop(0, '#c2ecf7'); fg.addColorStop(1, '#5d9eb3');
      ctx.fillStyle = fg; ctx.strokeStyle = '#10222b'; ctx.lineWidth = 2.4;
      roundRect(ctx, 13, 8, 38, 46, 8); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(13, 28); ctx.lineTo(51, 28); ctx.stroke();
      // Snowflake emblem
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(32, 13); ctx.lineTo(32, 24);
      ctx.moveTo(26, 18.5); ctx.lineTo(38, 18.5);
      ctx.moveTo(28, 14.5); ctx.lineTo(36, 22.5);
      ctx.moveTo(36, 14.5); ctx.lineTo(28, 22.5);
      ctx.stroke();
      // Handle
      ctx.fillStyle = '#2d5161';
      roundRect(ctx, 42, 33, 4, 12, 2); ctx.fill();
    });

    atlas.tech.thorns = mkCanvas(S, S, (ctx) => {
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.beginPath(); ctx.ellipse(32, 52, 22, 7, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#33424d'; ctx.strokeStyle = '#0b0f14'; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.arc(32, 32, 19, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      // Electric cyan spikes
      ctx.strokeStyle = '#7ef2e2'; ctx.lineWidth = 2.8;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(32 + Math.cos(a) * 10, 32 + Math.sin(a) * 10);
        ctx.lineTo(32 + Math.cos(a) * 25, 32 + Math.sin(a) * 25);
        ctx.stroke();
      }
      ctx.fillStyle = '#38d9c0';
      ctx.beginPath(); ctx.arc(32, 32, 8, 0, Math.PI * 2); ctx.fill();
    });

    atlas.tech.talisman = mkCanvas(S, S, (ctx) => {
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.beginPath(); ctx.ellipse(32, 54, 20, 6, 0, 0, Math.PI * 2); ctx.fill();
      // Wooden shrine base
      ctx.fillStyle = '#4a261d'; ctx.strokeStyle = '#0e0908'; ctx.lineWidth = 2.2;
      roundRect(ctx, 12, 40, 40, 14, 4); ctx.fill(); ctx.stroke();
      // Glowing golden Daoist paper charm
      ctx.save();
      ctx.shadowColor = '#ffd166'; ctx.shadowBlur = 10;
      ctx.fillStyle = '#f2c34b';
      roundRect(ctx, 20, 8, 24, 38, 3); ctx.fill(); ctx.stroke();
      ctx.restore();
      // Vermilion seal calligraphy strokes
      ctx.strokeStyle = '#c92a2a'; ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(26, 15); ctx.lineTo(38, 15);
      ctx.moveTo(32, 13); ctx.lineTo(32, 39);
      ctx.moveTo(25, 24); ctx.lineTo(39, 24);
      ctx.moveTo(26, 33); ctx.lineTo(38, 33);
      ctx.stroke();
    });

    return atlas;
  }

  root.ND_SPRITES = { buildSprites, STUDENT_DESIGNS };
})(window);
