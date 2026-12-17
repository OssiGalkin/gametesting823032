// Tonttujen lumisota. All gameplay here; no module-level mutable state.
const FACE = '#f2c9a0';
const k = (s, ...n) => n.some(x => s.input.keys[x]);

function newPlayer(c) {
  return { x: 100, y: 300, w: 26, h: 40, vx: 0, vy: 0, hp: c.player.hp, facing: 1, aim: c.player.startAim, onGround: false, cd: 0, inv: 0 };
}

export function migrate(state, fromVersion, config) {
  state.entities ??= [];
  state.score ??= 0;
  state.time ??= 0;
  state.balls ??= [];
  state.particles ??= [];
  state.deer ??= [];
  state.herd ??= 0;
  state.game ??= { screen: 'title', level: 1, prevEnter: false, camX: 0, banner: '', bannerT: 0, best: 0, deerT: 6 };
  state.game.deerT ??= 6;
  delete state.quiz;
}

function withForts(state, config) {
  const n = (config.forts || []).length;
  state.fortT ??= []; state.fortGone ??= [];
  while (state.fortT.length < n) { state.fortT.push(0); state.fortGone.push(0); }
  return { ...config, forts: config.forts.map((f, i) => ({ ...f, i })).filter(f => !(state.fortGone[f.i] > 0)) };
}

function platforms(c) {
  const g = c.world.ground;
  return [
    { x: 0, y: g, w: c.world.width },
    ...c.houses.map(h => ({ x: h.x - 10, y: g - h.h, w: h.w + 20 })),
    ...c.ledges,
  ];
}

function inFort(c, b) {
  const cx = b.x + b.w / 2, top = c.world.ground - 0;
  return (c.forts || []).some(f => cx > f.x && cx < f.x + f.w && b.y + b.h > top - f.h);
}

function pushOutOfForts(c, e) {
  for (const f of c.forts || []) {
    if (e.x + e.w > f.x && e.x < f.x + f.w && e.y + e.h > c.world.ground - f.h + 4) {
      e.x = (e.x + e.w / 2 < f.x + f.w / 2) ? f.x - e.w : f.x + f.w;
    }
  }
}

function spawnDeer(state, c) {
  const x = Math.random() < 0.5 ? 30 + Math.random() * 300 : c.world.width - 330 + Math.random() * 300;
  state.deer.push({ x, y: -50, w: 44, h: 34, vx: 0, vy: 0, facing: Math.random() < 0.5 ? -1 : 1, onGround: false, t: 0, dir: 0, scare: 0, red: Math.random() < 0.3 });
}

function body(b, dt, c, plats) {
  const prevBottom = b.y + b.h;
  b.vy += c.physics.gravity * dt;
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  b.x = Math.max(0, Math.min(c.world.width - b.w, b.x));
  b.onGround = false;
  if (b.vy >= 0) {
    for (const p of plats) {
      if (b.x + b.w > p.x && b.x < p.x + p.w && prevBottom <= p.y + 1 && b.y + b.h >= p.y) {
        b.y = p.y - b.h; b.vy = 0; b.onGround = true; break;
      }
    }
  }
}

function puff(state, x, y, n, color, speed = 120) {
  for (let i = 0; i < n && state.particles.length < 250; i++) {
    const a = Math.random() * Math.PI * 2, s = Math.random() * speed;
    state.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40, life: 0.4 + Math.random() * 0.4, color });
  }
}

function throwBall(state, from, x, y, angle, power, dir) {
  state.balls.push({ x, y, vx: Math.cos(angle) * power * dir, vy: -Math.sin(angle) * power, from, life: 6 });
}

function solveAngle(dx, h, v, g) {
  const d = Math.abs(dx), v2 = v * v;
  const disc = v2 * v2 - g * (g * d * d + 2 * h * v2);
  if (disc < 0 || d < 1) return null;
  return Math.atan((v2 - Math.sqrt(disc)) / (g * d));
}

function spawnWave(state, c) {
  const lvl = state.game.level, p = state.player;
  const n = Math.min(c.enemy.maxCount, c.enemy.baseCount + lvl);
  for (let i = 0; i < n; i++) {
    let x = 200 + Math.random() * (c.world.width - 400);
    if (Math.abs(x - p.x) < 350) x = (p.x < c.world.width / 2) ? c.world.width - 150 - Math.random() * 300 : 150 + Math.random() * 300;
    state.entities.push({
      x, y: -60 - i * 30, w: 26, h: 40, vx: 0, vy: 0, facing: -1, onGround: false,
      hp: c.enemy.hp + Math.floor(lvl / 3), cd: 1 + Math.random() * 2, t: 0, wander: 0, kind: i % c.palette.enemies.length,
    });
  }
  state.game.banner = `Aalto ${lvl}`; state.game.bannerT = 2;
}

function startGame(state, c) {
  state.player = newPlayer(c);
  state.entities = []; state.balls = []; state.particles = []; state.deer = []; state.herd = 0;
  state.game.deerT = 6;
  for (let i = 0; i < c.deer.startCount; i++) spawnDeer(state, c);
  state.score = 0; state.game.level = 1; state.game.screen = 'play';
  spawnWave(state, c);
}

function hurtPlayer(state, c, dir) {
  const p = state.player;
  if (p.inv > 0) return;
  p.hp--; p.inv = c.player.invuln; p.vx = 160 * dir; p.vy = -220;
  puff(state, p.x + p.w / 2, p.y + 10, 14, '#ffffff');
  if (p.hp <= 0) { state.game.screen = 'over'; state.game.best = Math.max(state.game.best, state.score); }
}

export function update(state, dt, config) {
  migrate(state);
  const c = withForts(state, config), g = state.game, p = state.player;
  state.time += dt;
  const enter = k(state, 'Enter');
  const pressed = enter && !g.prevEnter;
  g.prevEnter = enter;

  if (g.screen === 'title' || g.screen === 'over') {
    if (g.screen === 'over') {
      state.player.vx = 0;
      body(state.player, dt, c, platforms(c));
      for (const q of state.particles) { q.life -= dt; q.vy += 500 * dt; q.x += q.vx * dt; q.y += q.vy * dt; }
      state.particles = state.particles.filter(q => q.life > 0);
    }
    if (pressed || (g.screen === 'over' && k(state, ' '))) startGame(state, c);
    return;
  }

  if (g.bannerT > 0) g.bannerT -= dt;
  if (p.hp === undefined) Object.assign(state.player, newPlayer(c));
  const plats = platforms(c);

  // --- player ---
  const dir = (k(state, 'd', 'D', 'ArrowRight') ? 1 : 0) - (k(state, 'a', 'A', 'ArrowLeft') ? 1 : 0);
  p.vx = dir * c.player.speed;
  if (dir) p.facing = dir;
  if (k(state, 'w', 'W', 'ArrowUp')) p.aim += c.player.aimSpeed * dt;
  if (k(state, 's', 'S', 'ArrowDown')) p.aim -= c.player.aimSpeed * dt;
  p.aim = Math.max(c.player.aimMin, Math.min(c.player.aimMax, p.aim));
  if (k(state, ' ') && p.onGround) { p.vy = -c.player.jump; p.onGround = false; }
  p.cd -= dt; p.inv -= dt;
  if (pressed && p.cd <= 0) {
    p.cd = c.player.reload;
    throwBall(state, 'p', p.x + p.w / 2 + p.facing * 10, p.y + 8, p.aim * Math.PI / 180, c.player.throwPower, p.facing);
  }
  body(p, dt, c, plats);
  if (p.y > c.world.height + 200) { p.x = 100; p.y = 100; p.vy = 0; }

  // --- elves ---
  for (const e of state.entities) {
    const dx = p.x - e.x, dist = Math.abs(dx), sgn = Math.sign(dx) || 1;
    e.facing = sgn;
    e.t -= dt;
    if (e.t <= 0) { e.t = 1 + Math.random() * 2; e.wander = [-1, 0, 1][Math.floor(Math.random() * 3)]; }
    let mv = dist > c.enemy.keepFar ? sgn : dist < c.enemy.keepNear ? -sgn : e.wander;
    e.vx = mv * c.enemy.speed;
    if (e.onGround && ((p.y + p.h < e.y - 40 && Math.random() < dt * 1.5) || Math.random() < dt * 0.15)) { e.vy = -c.enemy.jump; }
    e.cd -= dt;
    if (e.cd <= 0 && dist < c.enemy.range) {
      const reload = c.enemy.reload / (1 + state.game.level * 0.08);
      e.cd = reload * (0.7 + Math.random() * 0.6);
      const sx = e.x + e.w / 2 + sgn * 10, sy = e.y + 8;
      const h = -((p.y + p.h / 2) - sy);
      let a = solveAngle(p.x + p.w / 2 - sx, h, c.enemy.power, c.physics.ballGravity);
      if (a === null) a = 0.8;
      a += (Math.random() * 2 - 1) * c.enemy.aimError;
      throwBall(state, 'e', sx, sy, a, c.enemy.power, sgn);
    }
    body(e, dt, c, plats);
    pushOutOfForts(c, e);
    if (e.y > c.world.height + 200) { e.y = -50; e.vy = 0; }
  }

  // --- snow forts: an enemy lingering near one for a few seconds breaks it ---
  const fc = c.fort;
  for (let i = 0; i < config.forts.length; i++) {
    const f = config.forts[i];
    if (state.fortGone[i] > 0) {
      state.fortGone[i] -= dt;
      if (state.fortGone[i] <= 0) { state.fortGone[i] = 0; state.fortT[i] = 0; }
      continue;
    }
    const near = state.entities.some(e => { const cx = e.x + e.w / 2; return cx > f.x - fc.nearRange && cx < f.x + f.w + fc.nearRange && e.y + e.h > c.world.ground - f.h - 60; });
    state.fortT[i] = near ? state.fortT[i] + dt : Math.max(0, state.fortT[i] - dt);
    if (state.fortT[i] >= fc.breakSeconds) {
      state.fortGone[i] = fc.rebuildSeconds; state.fortT[i] = 0;
      for (let j = 0; j < 4; j++) puff(state, f.x + Math.random() * f.w, c.world.ground - 20, 12, '#ffffff', 200);
    }
  }

  // --- reindeer ---
  g.deerT -= dt;
  if (g.deerT <= 0) { g.deerT = c.deer.spawnMin + Math.random() * (c.deer.spawnMax - c.deer.spawnMin); if (state.deer.length < c.deer.max) spawnDeer(state, c); }
  for (const d of state.deer) {
    d.t -= dt; d.scare -= dt;
    if (d.scare > 0) {
      d.vx = d.fleeDir * c.deer.flee;
    } else {
      if (d.t <= 0) { d.t = 1 + Math.random() * 3; d.dir = [-1, 0, 1, 1, -1][Math.floor(Math.random() * 5)]; }
      d.vx = d.dir * c.deer.speed;
      if (d.onGround && Math.random() < dt * 0.25) d.vy = -c.deer.hopV;
    }
    if (d.vx) d.facing = Math.sign(d.vx);
    body(d, dt, c, plats);
    pushOutOfForts(c, d);
    if (d.x <= 0 || d.x >= c.world.width - d.w) { d.dir = -d.dir; d.fleeDir = -(d.fleeDir || 1); }
  }

  // --- snowballs ---
  const alive = [];
  for (const b of state.balls) {
    b.life -= dt; b.vy += c.physics.ballGravity * dt;
    const px = b.x, py = b.y;
    b.x += b.vx * dt; b.y += b.vy * dt;
    let dead = b.life <= 0 || b.x < 0 || b.x > c.world.width;
    if (!dead && b.vy > 0) {
      for (const pl of plats) {
        if (b.x > pl.x && b.x < pl.x + pl.w && py <= pl.y && b.y >= pl.y) { puff(state, b.x, pl.y, 6, '#ffffff', 80); dead = true; break; }
      }
    }
    if (!dead && b.from === 'e') {
      for (const f of c.forts || []) {
        if (b.x > f.x && b.x < f.x + f.w && b.y > c.world.ground - f.h) { puff(state, b.x, b.y, 8, '#ffffff', 90); dead = true; break; }
      }
    }
    const r = 7;
    if (!dead) {
      for (const d of state.deer) {
        if (b.x > d.x - r && b.x < d.x + d.w + r && b.y > d.y - r && b.y < d.y + d.h + r) {
          d.scare = 1.5; d.fleeDir = Math.sign(b.vx) || 1; d.vy = -c.deer.hopV * 1.2;
          if (b.from === 'p') {
            state.herd++; state.score += c.deer.points;
            puff(state, d.x + d.w / 2, d.y + 10, 16, '#ffd54f', 150);
            if (state.deer.length < c.deer.max) spawnDeer(state, c);
          } else puff(state, b.x, b.y, 8, '#ffffff', 90);
          dead = true; break;
        }
      }
    }
    if (!dead && b.from === 'e' && b.x > p.x - r && b.x < p.x + p.w + r && b.y > p.y - r && b.y < p.y + p.h + r) {
      if (p.inv <= 0) hurtPlayer(state, c, Math.sign(b.vx) || 1);
      dead = true;
    }
    if (!dead && b.from === 'p') {
      for (const e of state.entities) {
        if (b.x > e.x - r && b.x < e.x + e.w + r && b.y > e.y - r && b.y < e.y + e.h + r) {
          e.hp--; e.vx = 0; e.vy = -150; puff(state, b.x, b.y, 10, '#ffffff');
          if (e.hp <= 0) { state.score += 50; puff(state, e.x + e.w / 2, e.y + 20, 24, '#ffd54f', 180); } else state.score += 10;
          dead = true; break;
        }
      }
    }
    if (!dead) alive.push(b);
  }
  state.balls = alive;
  state.entities = state.entities.filter(e => e.hp > 0);

  // --- wave cleared ---
  if (state.entities.length === 0 && g.screen === 'play') {
    g.level++; p.hp = Math.min(c.player.hp, p.hp + 1);
    spawnWave(state, c);
  }

  // --- particles ---
  for (const q of state.particles) { q.life -= dt; q.vy += 500 * dt; q.x += q.vx * dt; q.y += q.vy * dt; }
  state.particles = state.particles.filter(q => q.life > 0);

  // --- camera ---
  const viewW = state.view.width * (c.world.height / state.view.height);
  const target = Math.max(0, Math.min(c.world.width - viewW, p.x + p.w / 2 - viewW / 2));
  g.camX += (target - g.camX) * Math.min(1, dt * 6);
}

function drawElf(ctx, e, col, t, beard, blink) {
  if (blink) return;
  const f = e.facing || 1, moving = Math.abs(e.vx) > 1 && e.onGround;
  const sw = moving ? Math.sin(t * 14) * 4 : 0;
  ctx.save();
  ctx.translate(e.x + e.w / 2, e.y + e.h);
  ctx.scale(f, 1);
  ctx.fillStyle = '#3b2f2f';
  ctx.fillRect(-8 + sw, -10, 6, 10); ctx.fillRect(2 - sw, -10, 6, 10);
  ctx.fillStyle = col.coat; ctx.fillRect(-10, -26, 20, 17);
  ctx.fillStyle = '#222'; ctx.fillRect(-10, -17, 20, 3);
  ctx.fillStyle = '#ffd54f'; ctx.fillRect(-2, -18, 4, 5);
  ctx.fillStyle = FACE; ctx.beginPath(); ctx.arc(0, -31, 7, 0, 7); ctx.fill();
  if (beard) { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(2, -26, 6, 5, 0, 0, 7); ctx.fill(); }
  else { ctx.fillStyle = FACE; ctx.beginPath(); ctx.moveTo(-6, -33); ctx.lineTo(-12, -37); ctx.lineTo(-6, -29); ctx.fill(); }
  ctx.fillStyle = '#000'; ctx.fillRect(3, -33, 2, 2);
  ctx.fillStyle = col.hat; ctx.beginPath(); ctx.moveTo(-8, -36); ctx.lineTo(8, -36); ctx.lineTo(-4 - sw * 0.3, -54); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.fillRect(-9, -38, 18, 4);
  ctx.beginPath(); ctx.arc(-4 - sw * 0.3, -54, 3.5, 0, 7); ctx.fill();
  ctx.restore();
}

function drawDeer(ctx, d, t) {
  const f = d.facing || 1, moving = Math.abs(d.vx) > 1 && d.onGround;
  const sw = moving ? Math.sin(t * (d.scare > 0 ? 24 : 12)) * 5 : 0;
  ctx.save(); ctx.translate(d.x + d.w / 2, d.y + d.h); ctx.scale(f, 1);
  ctx.fillStyle = '#5d3a1a';
  ctx.fillRect(-14 + sw, -14, 4, 14); ctx.fillRect(-7 - sw, -14, 4, 14); ctx.fillRect(7 + sw, -14, 4, 14); ctx.fillRect(13 - sw, -14, 4, 14);
  ctx.fillStyle = '#8d5a2b'; ctx.beginPath(); ctx.ellipse(0, -20, 18, 9, 0, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.moveTo(10, -24); ctx.lineTo(16, -34); ctx.lineTo(20, -30); ctx.lineTo(14, -18); ctx.fill();
  ctx.beginPath(); ctx.ellipse(19, -33, 7, 5, -0.2, 0, 7); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-18, -23, 3.5, 0, 7); ctx.fill();
  ctx.fillStyle = d.red ? '#ff1744' : '#3e2723'; ctx.beginPath(); ctx.arc(25, -33, 2.6, 0, 7); ctx.fill();
  ctx.fillStyle = '#000'; ctx.fillRect(18, -36, 2, 2);
  ctx.strokeStyle = '#d7ccc8'; ctx.lineWidth = 2; ctx.beginPath();
  ctx.moveTo(15, -37); ctx.lineTo(13, -47); ctx.moveTo(13, -43); ctx.lineTo(8, -46); ctx.moveTo(13, -47); ctx.lineTo(17, -52);
  ctx.moveTo(19, -37); ctx.lineTo(20, -47); ctx.moveTo(20, -43); ctx.lineTo(25, -45); ctx.stroke();
  ctx.restore();
  if (d.scare > 0) { ctx.fillStyle = '#fff'; ctx.font = 'bold 18px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('!', d.x + d.w / 2, d.y - 20); }
}

function drawTree(ctx, x, ground, pal) {
  ctx.fillStyle = '#4e342e'; ctx.fillRect(x - 5, ground - 18, 10, 18);
  for (let i = 0; i < 3; i++) {
    const w = 46 - i * 10, y = ground - 18 - i * 26;
    ctx.fillStyle = '#1b5e20'; ctx.beginPath(); ctx.moveTo(x - w, y); ctx.lineTo(x + w, y); ctx.lineTo(x, y - 40); ctx.fill();
    ctx.fillStyle = pal.snow; ctx.beginPath(); ctx.moveTo(x - w * 0.55, y - 18); ctx.lineTo(x + w * 0.55, y - 18); ctx.lineTo(x, y - 40); ctx.fill();
  }
}

function drawFortBack(ctx, f, ground, pal, frac) {
  const top = ground - f.h;
  ctx.fillStyle = '#8aa3c7'; ctx.fillRect(f.x, top, f.w, f.h);
  ctx.fillStyle = pal.snow;
  for (let x = f.x; x < f.x + f.w - 10; x += 28) ctx.fillRect(x, top - 10, 16, 12);
  if (frac > 0.15) {
    ctx.strokeStyle = '#37507a'; ctx.lineWidth = 2; ctx.beginPath();
    const len = f.h * Math.min(1, frac * 1.2);
    for (const fx of [0.3, 0.65]) { let x = f.x + f.w * fx, y = top; ctx.moveTo(x, y); for (let k = 1; k * 8 <= len; k++) { x += (k % 2 ? 5 : -5); y = top + k * 8; ctx.lineTo(x, y); } }
    ctx.stroke();
  }
}

function drawFortFront(ctx, f, ground, pal) {
  const y = ground - 20;
  ctx.fillStyle = pal.snow; ctx.beginPath(); ctx.roundRect(f.x - 4, y, f.w + 8, 20, [6, 6, 0, 0]); ctx.fill();
  ctx.strokeStyle = '#9fb8d8'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(f.x - 4, y + 10); ctx.lineTo(f.x + f.w + 4, y + 10);
  for (let x = f.x + 12, i = 0; x < f.x + f.w; x += 24, i++) { ctx.moveTo(x, i % 2 ? y + 10 : y); ctx.lineTo(x, i % 2 ? y + 20 : y + 10); }
  ctx.stroke();
}

function drawHouse(ctx, h, ground, pal, t) {
  const y = ground - h.h;
  ctx.fillStyle = h.color; ctx.fillRect(h.x, y, h.w, h.h);
  ctx.fillStyle = '#3e2723'; ctx.fillRect(h.x + h.w / 2 - 14, ground - 44, 28, 44);
  const glow = 0.85 + 0.15 * Math.sin(t * 3 + h.x);
  ctx.fillStyle = `rgba(255,213,79,${glow})`;
  for (let i = 0; i < 2; i++) ctx.fillRect(h.x + 20 + i * (h.w - 70), y + 20, 30, 26);
  ctx.fillStyle = pal.snowShade; ctx.fillRect(h.x - 10, y - 2, h.w + 20, 12);
  ctx.fillStyle = pal.snow; ctx.beginPath(); ctx.roundRect(h.x - 10, y - 8, h.w + 20, 12, 6); ctx.fill();
}

export function render(ctx, state, config) {
  migrate(state);
  const c = config, g = state.game, p = state.player, pal = c.palette;
  const { width, height } = state.view;
  const sc = height / c.world.height, viewW = width / sc, ground = c.world.ground, cam = g.camX;
  ctx.save();
  ctx.scale(sc, sc);

  // sky
  const sky = ctx.createLinearGradient(0, 0, 0, ground);
  sky.addColorStop(0, pal.skyTop); sky.addColorStop(1, pal.skyBottom);
  ctx.fillStyle = sky; ctx.fillRect(0, 0, viewW, c.world.height);
  ctx.fillStyle = '#fffde7'; ctx.beginPath(); ctx.arc(viewW * 0.8, 90, 34, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.8)';
  for (let i = 0; i < 40; i++) ctx.fillRect((i * 173.7) % viewW, (i * 61.3) % 260, 2, 2);
  for (const [par, base, amp, col] of [[0.15, 380, 30, '#a9bcd8'], [0.35, 420, 24, '#d7e3f3']]) {
    ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, c.world.height);
    for (let sx = 0; sx <= viewW + 20; sx += 20) ctx.lineTo(sx, base + Math.sin((sx + cam * par) * 0.004) * amp + Math.sin((sx + cam * par) * 0.011) * 8);
    ctx.lineTo(viewW, c.world.height); ctx.fill();
  }

  ctx.translate(-cam, 0);
  for (const x of c.trees) drawTree(ctx, x, ground, pal);
  for (const h of c.houses) drawHouse(ctx, h, ground, pal, state.time);
  for (const f of c.forts || []) drawFortBack(ctx, f, ground, pal, (state.fortT[f.i] || 0) / c.fort.breakSeconds);
  for (const l of c.ledges) {
    ctx.fillStyle = '#6d4c41'; ctx.fillRect(l.x, l.y, l.w, 12);
    ctx.fillStyle = pal.snow; ctx.beginPath(); ctx.roundRect(l.x - 3, l.y - 6, l.w + 6, 10, 5); ctx.fill();
  }
  ctx.fillStyle = pal.snow; ctx.fillRect(0, ground, c.world.width, c.world.height - ground);
  ctx.fillStyle = pal.snowShade; ctx.fillRect(0, ground, c.world.width, 4);

  if (g.screen !== 'title') {
    state.deer.forEach(d => drawDeer(ctx, d, state.time));
    state.entities.forEach(e => drawElf(ctx, e, pal.enemies[e.kind % pal.enemies.length], state.time, false, false));
    drawElf(ctx, p, pal.player, state.time, true, p.inv > 0 && Math.floor(state.time * 20) % 2 === 0);
    for (const f of c.forts || []) drawFortFront(ctx, f, ground, pal);
    // aim guide
    if (g.screen === 'play') {
      const a = p.aim * Math.PI / 180;
      let x = p.x + p.w / 2 + p.facing * 10, y = p.y + 8, vx = Math.cos(a) * c.player.throwPower * p.facing, vy = -Math.sin(a) * c.player.throwPower;
      ctx.fillStyle = 'rgba(255,255,255,.55)';
      for (let i = 0; i < 24; i++) {
        vy += c.physics.ballGravity * 0.04; x += vx * 0.04; y += vy * 0.04;
        if (i % 2 === 0) ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
      }
    }
    for (const b of state.balls) {
      ctx.fillStyle = b.from === 'p' ? '#ffffff' : '#e3f2fd';
      ctx.beginPath(); ctx.arc(b.x, b.y, 6, 0, 7); ctx.fill();
      ctx.strokeStyle = b.from === 'p' ? '#64b5f6' : '#ef5350'; ctx.lineWidth = 1.5; ctx.stroke();
    }
    for (const q of state.particles) { ctx.globalAlpha = Math.max(0, q.life * 2); ctx.fillStyle = q.color; ctx.fillRect(q.x, q.y, 3, 3); }
    ctx.globalAlpha = 1;
  }
  ctx.translate(cam, 0);

  // falling snow (screen space)
  ctx.fillStyle = 'rgba(255,255,255,.85)';
  for (let i = 0; i < 90; i++) {
    const x = ((i * 97.3 + Math.sin(state.time + i) * 20 + state.time * (8 + (i % 5) * 4)) % viewW + viewW) % viewW;
    const y = (i * 53.1 + state.time * (30 + (i % 7) * 12)) % c.world.height;
    ctx.fillRect(x, y, 2 + (i % 3), 2 + (i % 3));
  }

  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (g.screen === 'title') {
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(0, 150, viewW, 200);
    ctx.fillStyle = c.colors.text; ctx.font = `${c.welcome.fontSize}px sans-serif`;
    ctx.globalAlpha = 0.8 + 0.2 * Math.sin(state.time * 2);
    ctx.fillText(c.welcome.text, viewW / 2, 230); ctx.globalAlpha = 1;
    ctx.font = '22px sans-serif'; ctx.fillText(c.welcome.subtitle, viewW / 2, 290);
    ctx.font = '16px sans-serif'; ctx.fillStyle = '#b3d4ff';
    ctx.fillText('A/D liiku · Space hyppää · W/S tähtää · Enter heitä · piiloudu lumilinnaan', viewW / 2, 325);
  } else {
    ctx.textAlign = 'left'; ctx.font = 'bold 20px sans-serif';
    for (let i = 0; i < c.player.hp; i++) { ctx.fillStyle = i < p.hp ? '#ef5350' : 'rgba(255,255,255,.25)'; ctx.fillText('♥', 16 + i * 26, 28); }
    ctx.fillStyle = '#fff'; ctx.fillText(`Pisteet ${state.score}   Aalto ${g.level}   Vihollisia ${state.entities.length}   🦌 ${state.herd}${inFort(c, p) ? '   🛡 Suojassa' : ''}`, 16, 58);
    ctx.textAlign = 'center';
    if (g.bannerT > 0 && g.screen === 'play') { ctx.globalAlpha = Math.min(1, g.bannerT); ctx.font = 'bold 44px sans-serif'; ctx.fillText(g.banner, viewW / 2, 150); ctx.globalAlpha = 1; }
    if (g.screen === 'over') {
      ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(0, 150, viewW, 220);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 54px sans-serif'; ctx.fillText('Peli ohi', viewW / 2, 215);
      ctx.font = '24px sans-serif'; ctx.fillText(`Pisteet ${state.score}   Paras ${g.best}`, viewW / 2, 270);
      ctx.fillText('Paina Enter tai Space: uusi peli', viewW / 2, 315);
    }
  }
  ctx.restore();
}
