// Tonttu pakoon: escape the wolves across a long Christmas village. No module-level mutable state.
const FACE = '#f2c9a0';
const k = (s, ...n) => n.some(x => s.input.keys[x]);
const GAME_V = 2;

function freshGame() { return { v: GAME_V, screen: 'title', camX: 0, prevEnter: false, banner: '', bannerT: 0, best: 0, checkpoint: 0, runT: 0, extra: 0, bestTime: 0 }; }

function layout(w, h) {
  return { left: { x: 70, y: h - 70, r: 42 }, right: { x: 170, y: h - 70, r: 42 }, jump: { x: w - 70, y: h - 80, r: 50 }, throw: { x: w - 175, y: h - 60, r: 40 }, up: { x: w - 250, y: h - 125, r: 26 }, down: { x: w - 250, y: h - 70, r: 26 } };
}

function touchState(state) {
  const t = Object.values(state.input.touches || {}), L = layout(state.view.width, state.view.height);
  const hit = b => t.some(q => Math.hypot(q.x - b.x, q.y - b.y) <= b.r * 1.15);
  return { any: t.length > 0, left: hit(L.left), right: hit(L.right), jump: hit(L.jump), throw: hit(L.throw), up: hit(L.up), down: hit(L.down) };
}

function newPlayer(c, x) {
  return { x, y: 300, w: 26, h: 40, vx: 0, vy: 0, hp: c.player.hp, facing: 1, aim: c.player.startAim, onGround: false, cd: 0, inv: 0 };
}

export function migrate(state, fromVersion, config) {
  state.entities ??= []; state.score ??= 0; state.time ??= 0; state.balls ??= []; state.particles ??= [];
  state.deer ??= []; state.herd ??= 0; state.wolves ??= [];
  if (!state.game || state.game.v !== GAME_V) {
    state.game = freshGame();
    state.entities = []; state.deer = []; state.wolves = []; state.balls = []; state.particles = [];
    state.player = {}; state.fortT = []; state.fortGone = []; state.score = 0; state.herd = 0;
  }
  delete state.quiz;
}

function withForts(state, config) {
  const n = (config.forts || []).length;
  state.fortT ??= []; state.fortGone ??= [];
  while (state.fortT.length < n) { state.fortT.push(0); state.fortGone.push(0); }
  return { ...config, forts: config.forts.map((f, i) => ({ ...f, i })).filter(f => !(state.fortGone[f.i] > 0)) };
}

function platforms(c) {
  return [{ x: 0, y: c.world.ground, w: c.world.width }, ...c.houses.map(h => ({ x: h.x - 10, y: c.world.ground - h.h, w: h.w + 20 })), ...c.ledges];
}

function inDrift(c, b) {
  const cx = b.x + b.w / 2;
  return b.onGround && c.drifts.some(d => cx > d.x && cx < d.x + d.w);
}

function inFort(c, b) {
  const cx = b.x + b.w / 2;
  return (c.forts || []).some(f => cx > f.x && cx < f.x + f.w && b.y + b.h > c.world.ground - f.h);
}

function pushOutOfForts(c, e) {
  for (const f of c.forts || []) {
    if (e.x + e.w > f.x && e.x < f.x + f.w && e.y + e.h > c.world.ground - f.h + 4) {
      e.x = (e.x + e.w / 2 < f.x + f.w / 2) ? f.x - e.w : f.x + f.w;
    }
  }
}

function body(b, dt, c, plats) {
  const prevBottom = b.y + b.h;
  b.vy += c.physics.gravity * dt;
  b.x += b.vx * dt; b.y += b.vy * dt;
  b.x = Math.max(0, Math.min(c.world.width - b.w, b.x));
  b.onGround = false;
  if (b.vy >= 0) {
    for (const p of plats) {
      if (b.x + b.w > p.x && b.x < p.x + p.w && prevBottom <= p.y + 1 && b.y + b.h >= p.y) { b.y = p.y - b.h; b.vy = 0; b.onGround = true; break; }
    }
  }
}

function puff(state, x, y, n, color, speed = 120) {
  for (let i = 0; i < n && state.particles.length < 250; i++) {
    const a = Math.random() * Math.PI * 2, s = Math.random() * speed;
    state.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40, life: 0.4 + Math.random() * 0.4, color });
  }
}

function throwBall(state, from, x, y, angle, power, dir) { state.balls.push({ x, y, vx: Math.cos(angle) * power * dir, vy: -Math.sin(angle) * power, from, life: 6 }); }

function solveAngle(dx, h, v, g) {
  const d = Math.abs(dx), v2 = v * v, disc = v2 * v2 - g * (g * d * d + 2 * h * v2);
  if (disc < 0 || d < 1) return null;
  return Math.atan((v2 - Math.sqrt(disc)) / (g * d));
}

function mkDeer(x) { return { x, y: -50, w: 44, h: 34, vx: 0, vy: 0, facing: Math.random() < 0.5 ? -1 : 1, onGround: false, t: 0, dir: 0, scare: 0, red: Math.random() < 0.3 }; }
function spawnWolf(state, x) { state.wolves.push({ x: Math.max(0, x), y: -60, w: 52, h: 34, vx: 0, vy: 0, facing: 1, onGround: false, flee: 0, bite: 0, burst: 0, burstCd: 3 + Math.random() * 3, lunge: 0 }); }

function banner(state, text) { state.game.banner = text; state.game.bannerT = 2.2; }

function startGame(state, c) {
  const g = state.game;
  state.player = newPlayer(c, c.player.startX);
  state.entities = c.elves.map((o, i) => ({ x: o.x, y: -60, w: 26, h: 40, vx: 0, vy: 0, facing: -1, onGround: false, hp: c.enemy.hp, cd: 1 + Math.random() * 2, t: 0, wander: 0, kind: o.kind ?? i % 3, home: o.x }));
  state.deer = c.deerSpots.map(mkDeer);
  state.wolves = []; state.balls = []; state.particles = []; state.fortT = []; state.fortGone = [];
  state.score = 0; state.herd = 0;
  g.screen = 'play'; g.checkpoint = 0; g.runT = 0; g.extra = 0; g.camX = Math.max(0, c.player.startX - 400);
  spawnWolf(state, c.player.startX - c.wolf.startGap);
  banner(state, 'Juokse! Susi tulee!');
}

function respawn(state, c) {
  const g = state.game, n = state.wolves.length, x = g.checkpoint || c.player.startX;
  state.player = newPlayer(c, x);
  state.balls = []; state.wolves = [];
  for (let i = 0; i < n; i++) spawnWolf(state, x - c.wolf.startGap - i * 250);
  g.screen = 'play'; banner(state, 'Jatketaan tarkistuspisteestä');
}

function hurtPlayer(state, c, dir) {
  const p = state.player;
  if (p.inv > 0) return;
  p.hp--; p.inv = c.player.invuln; p.vx = 180 * dir; p.vy = -240;
  puff(state, p.x + p.w / 2, p.y + 10, 14, '#ffffff');
  if (p.hp <= 0) state.game.screen = 'over';
}

export function update(state, dt, config) {
  migrate(state);
  const c = withForts(state, config), g = state.game;
  state.time += dt;
  const tc = touchState(state);
  const menuNow = k(state, 'Enter') || tc.any;
  const menuPressed = menuNow && !g.prevEnter;
  g.prevEnter = menuNow;

  if (g.screen === 'title' || g.screen === 'win') { if (menuPressed) { startGame(state, c); g.prevThrow = true; } return; }
  if (g.screen === 'over') {
    state.player.vx = 0; body(state.player, dt, c, platforms(c));
    if (menuPressed || k(state, ' ')) { respawn(state, c); g.prevThrow = true; }
    return;
  }
  const throwNow = k(state, 'Enter') || tc.throw;
  const pressed = throwNow && !g.prevThrow;
  g.prevThrow = throwNow;

  const p = state.player;
  if (p.hp === undefined) Object.assign(state.player, newPlayer(c, c.player.startX));
  g.runT += dt;
  if (g.bannerT > 0) g.bannerT -= dt;
  const plats = platforms(c);

  // --- Santa ---
  const dir = (k(state, 'd', 'D', 'ArrowRight') || tc.right ? 1 : 0) - (k(state, 'a', 'A', 'ArrowLeft') || tc.left ? 1 : 0);
  p.vx = dir * c.player.speed * (inDrift(c, p) ? c.drift.slow : 1);
  if (dir) p.facing = dir;
  if (k(state, 'w', 'W', 'ArrowUp') || tc.up) p.aim += c.player.aimSpeed * dt;
  if (k(state, 's', 'S', 'ArrowDown') || tc.down) p.aim -= c.player.aimSpeed * dt;
  p.aim = Math.max(c.player.aimMin, Math.min(c.player.aimMax, p.aim));
  if ((k(state, ' ') || tc.jump) && p.onGround) { p.vy = -c.player.jump; p.onGround = false; }
  p.cd -= dt; p.inv -= dt;
  if (pressed && p.cd <= 0) { p.cd = c.player.reload; throwBall(state, 'p', p.x + p.w / 2 + p.facing * 10, p.y + 8, p.aim * Math.PI / 180, c.player.throwPower, p.facing); }
  if (p.inv > 0 && p.hp > 0) { /* knockback decays via vx overwrite next frame */ }
  body(p, dt, c, plats);
  if (p.y > c.world.height + 200) { p.y = 100; p.vy = 0; }

  // catching your breath in a snow fort slowly restores hearts
  if (p.hp >= c.player.hp) p.regen = 0;
  else if (inFort(c, p)) {
    p.regen = (p.regen || 0) + dt;
    if (p.regen >= c.fort.regenSeconds) { p.regen = 0; p.hp++; puff(state, p.x + p.w / 2, p.y, 8, '#ef5350', 70); }
  }

  // checkpoints, extra wolves, goal
  for (const cp of c.checkpoints) if (p.x > cp && cp > g.checkpoint) { g.checkpoint = cp; p.hp = Math.min(c.player.hp, p.hp + 1); banner(state, 'Tarkistuspiste! +♥'); }
  while (g.extra < c.wolf.extraAt.length && p.x > c.wolf.extraAt[g.extra]) { spawnWolf(state, p.x - 800); g.extra++; banner(state, 'Toinen susi!'); }
  if (p.x + p.w / 2 >= c.goal.x) { g.screen = 'win'; g.bestTime = g.bestTime ? Math.min(g.bestTime, g.runT) : g.runT; return; }

  // --- wolves ---
  for (const w of state.wolves) {
    const dx = (p.x + p.w / 2) - (w.x + w.w / 2), dist = Math.abs(dx), sgn = Math.sign(dx) || 1;
    w.flee -= dt; w.bite -= dt; w.burstCd -= dt; w.burst -= dt; w.lunge -= dt;
    w.facing = w.flee > 0 ? -sgn : sgn;
    if (w.flee > 0) { if (w.onGround) w.vx = -sgn * c.wolf.speed * c.wolf.fleeMult; }
    else if (w.bite > 0) { w.vx = -sgn * c.wolf.speed * 0.4; }
    else {
      let sp = c.wolf.speed;
      if (dist > c.wolf.catchupDist) sp *= 1.5;
      if (w.burst > 0) sp *= c.wolf.burstMult;
      else if (w.burstCd <= 0 && dist < 750) { w.burst = c.wolf.burstTime; w.burstCd = c.wolf.burstEvery * (0.8 + Math.random() * 0.5); }
      if (w.onGround) w.vx = sgn * sp * (inDrift(c, w) ? c.drift.wolfSlow : 1);
      if (w.onGround && dist < c.wolf.lungeRange && dist > 80 && w.lunge <= 0) { w.vy = -c.wolf.lungeUp; w.vx = sgn * c.wolf.lungeSpeed; w.lunge = c.wolf.lungeCd; }
      else if (w.onGround && p.y + p.h < w.y - 20 && dist < 260 && Math.random() < dt * 1.2) w.vy = -c.wolf.jump;
    }
    if (w.onGround && w.bite <= 0) {
      const mdir = w.flee > 0 ? -sgn : sgn;
      for (const f of c.forts) {
        const gap = mdir > 0 ? f.x - (w.x + w.w) : w.x - (f.x + f.w);
        if (gap > -4 && gap < 18 && (mdir > 0 ? w.x < f.x : w.x > f.x)) { w.vy = -c.wolf.fortLeapUp; w.vx = mdir * c.wolf.fortLeapSpeed; break; }
      }
    }
    body(w, dt, c, plats); pushOutOfForts(c, w);
    if (w.y > c.world.height + 200) { w.y = -60; w.vy = 0; }
    if (w.bite <= 0 && w.flee <= 0 && p.x < w.x + w.w && p.x + p.w > w.x && p.y < w.y + w.h && p.y + p.h > w.y) {
      hurtPlayer(state, c, p.x + p.w / 2 > w.x + w.w / 2 ? 1 : -1); w.bite = c.wolf.biteCd;
    }
  }
  if (g.screen === 'over') return;

  // --- elves: stationary curiosities that throw when you pass ---
  for (const e of state.entities) {
    const dx = p.x - e.x, dist = Math.abs(dx), sgn = Math.sign(dx) || 1;
    if (dist > c.enemy.activate) continue;
    e.t -= dt;
    if (e.t <= 0) { e.t = 1 + Math.random() * 2; e.wander = [-1, 0, 1][Math.floor(Math.random() * 3)]; }
    const seen = dist < c.enemy.range;
    if (seen) e.facing = sgn;
    let mv = seen ? 0 : e.wander;
    if (e.x < e.home - c.enemy.patrol) mv = 1; else if (e.x > e.home + c.enemy.patrol) mv = -1;
    if (!seen && mv) e.facing = mv;
    e.vx = mv * c.enemy.speed;
    e.cd -= dt;
    if (seen && e.cd <= 0) {
      e.cd = (c.enemy.reload) * (0.7 + Math.random() * 0.6);
      const sx = e.x + e.w / 2 + sgn * 10, sy = e.y + 8;
      let a = solveAngle(p.x + p.w / 2 - sx, -((p.y + p.h / 2) - sy), c.enemy.power, c.physics.ballGravity);
      if (a === null) a = 0.8;
      a += (Math.random() * 2 - 1) * c.enemy.aimError;
      throwBall(state, 'e', sx, sy, a, c.enemy.power, sgn);
    }
    body(e, dt, c, plats); pushOutOfForts(c, e);
    if (e.y > c.world.height + 200) { e.y = -50; e.vy = 0; }
  }

  // --- snow forts: any enemy lingering near one breaks it ---
  const fc = c.fort, foes = [...state.entities, ...state.wolves];
  for (let i = 0; i < config.forts.length; i++) {
    const f = config.forts[i];
    if (state.fortGone[i] > 0) { state.fortGone[i] -= dt; if (state.fortGone[i] <= 0) { state.fortGone[i] = 0; state.fortT[i] = 0; } continue; }
    const near = foes.some(e => { const cx = e.x + e.w / 2; return cx > f.x - fc.nearRange && cx < f.x + f.w + fc.nearRange && e.y + e.h > c.world.ground - f.h - 60; });
    state.fortT[i] = near ? state.fortT[i] + dt : Math.max(0, state.fortT[i] - dt);
    if (state.fortT[i] >= fc.breakSeconds) {
      state.fortGone[i] = fc.rebuildSeconds; state.fortT[i] = 0;
      for (let j = 0; j < 4; j++) puff(state, f.x + Math.random() * f.w, c.world.ground - 20, 12, '#ffffff', 200);
    }
  }

  // --- reindeer ---
  for (const d of state.deer) {
    if (Math.abs(d.x - p.x) > 1400) continue;
    d.t -= dt; d.scare -= dt;
    if (d.scare > 0) d.vx = d.fleeDir * c.deer.flee;
    else {
      if (d.t <= 0) { d.t = 1 + Math.random() * 3; d.dir = [-1, 0, 1, 1, -1][Math.floor(Math.random() * 5)]; }
      d.vx = d.dir * c.deer.speed;
      if (d.onGround && Math.random() < dt * 0.25) d.vy = -c.deer.hopV;
    }
    if (d.vx) d.facing = Math.sign(d.vx);
    body(d, dt, c, plats); pushOutOfForts(c, d);
    if (d.x <= 0 || d.x >= c.world.width - d.w) { d.dir = -d.dir; d.fleeDir = -(d.fleeDir || 1); }
  }

  // --- snowballs ---
  const alive = [], r = 7;
  for (const b of state.balls) {
    b.life -= dt; b.vy += c.physics.ballGravity * dt;
    const py = b.y; b.x += b.vx * dt; b.y += b.vy * dt;
    let dead = b.life <= 0 || b.x < 0 || b.x > c.world.width;
    if (!dead && b.vy > 0) for (const pl of plats) if (b.x > pl.x && b.x < pl.x + pl.w && py <= pl.y && b.y >= pl.y) { puff(state, b.x, pl.y, 6, '#ffffff', 80); dead = true; break; }
    if (!dead && b.from === 'e') for (const f of c.forts) if (b.x > f.x && b.x < f.x + f.w && b.y > c.world.ground - f.h) { puff(state, b.x, b.y, 8, '#ffffff', 90); dead = true; break; }
    if (!dead) for (const d of state.deer) {
      if (b.x > d.x - r && b.x < d.x + d.w + r && b.y > d.y - r && b.y < d.y + d.h + r) {
        d.scare = 1.5; d.fleeDir = Math.sign(b.vx) || 1; d.vy = -c.deer.hopV * 1.2;
        if (b.from === 'p') {
          state.herd++; state.score += c.deer.points; puff(state, d.x + d.w / 2, d.y + 10, 16, '#ffd54f', 150);
          if (state.deer.length < c.deer.max) { const nd = mkDeer(d.x + (Math.random() < 0.5 ? -250 : 250)); nd.x = Math.max(0, Math.min(c.world.width - 50, nd.x)); state.deer.push(nd); }
        } else puff(state, b.x, b.y, 8, '#ffffff', 90);
        dead = true; break;
      }
    }
    if (!dead && b.from === 'e' && b.x > p.x - r && b.x < p.x + p.w + r && b.y > p.y - r && b.y < p.y + p.h + r) { if (p.inv <= 0) hurtPlayer(state, c, Math.sign(b.vx) || 1); dead = true; }
    if (!dead && b.from === 'p') {
      for (const w of state.wolves) if (b.x > w.x - r && b.x < w.x + w.w + r && b.y > w.y - r && b.y < w.y + w.h + r) {
        w.flee = c.wolf.fleeTime; w.vy = -150; w.burst = 0; w.bite = 0; state.score += 10; puff(state, b.x, b.y, 10, '#ffffff'); dead = true; break;
      }
    }
    if (!dead && b.from === 'p') {
      for (const e of state.entities) if (b.x > e.x - r && b.x < e.x + e.w + r && b.y > e.y - r && b.y < e.y + e.h + r) {
        e.hp--; e.vx = 0; e.vy = -150; puff(state, b.x, b.y, 10, '#ffffff');
        if (e.hp <= 0) { state.score += 50; puff(state, e.x + e.w / 2, e.y + 20, 24, '#ffd54f', 180); } else state.score += 10;
        dead = true; break;
      }
    }
    if (!dead) alive.push(b);
  }
  state.balls = alive;
  state.entities = state.entities.filter(e => e.hp > 0);

  for (const q of state.particles) { q.life -= dt; q.vy += 500 * dt; q.x += q.vx * dt; q.y += q.vy * dt; }
  state.particles = state.particles.filter(q => q.life > 0);

  // camera looks ahead to the right (you run right)
  const viewW = state.view.width * (c.world.height / state.view.height);
  const target = Math.max(0, Math.min(c.world.width - viewW, p.x + p.w / 2 - viewW * 0.4));
  g.camX += (target - g.camX) * Math.min(1, dt * 6);
}

function drawElf(ctx, e, col, t, beard, blink) {
  if (blink) return;
  const f = e.facing || 1, moving = Math.abs(e.vx) > 1 && e.onGround, sw = moving ? Math.sin(t * 14) * 4 : 0;
  ctx.save(); ctx.translate(e.x + e.w / 2, e.y + e.h); ctx.scale(f, 1);
  ctx.fillStyle = '#3b2f2f'; ctx.fillRect(-8 + sw, -10, 6, 10); ctx.fillRect(2 - sw, -10, 6, 10);
  ctx.fillStyle = col.coat; ctx.fillRect(-10, -26, 20, 17);
  ctx.fillStyle = '#222'; ctx.fillRect(-10, -17, 20, 3); ctx.fillStyle = '#ffd54f'; ctx.fillRect(-2, -18, 4, 5);
  ctx.fillStyle = FACE; ctx.beginPath(); ctx.arc(0, -31, 7, 0, 7); ctx.fill();
  if (beard) { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(2, -26, 6, 5, 0, 0, 7); ctx.fill(); }
  else { ctx.fillStyle = FACE; ctx.beginPath(); ctx.moveTo(-6, -33); ctx.lineTo(-12, -37); ctx.lineTo(-6, -29); ctx.fill(); }
  ctx.fillStyle = '#000'; ctx.fillRect(3, -33, 2, 2);
  ctx.fillStyle = col.hat; ctx.beginPath(); ctx.moveTo(-8, -36); ctx.lineTo(8, -36); ctx.lineTo(-4 - sw * 0.3, -54); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.fillRect(-9, -38, 18, 4); ctx.beginPath(); ctx.arc(-4 - sw * 0.3, -54, 3.5, 0, 7); ctx.fill();
  ctx.restore();
}

function drawWolf(ctx, w, t) {
  const f = w.facing || 1, run = w.onGround ? Math.sin(t * (w.burst > 0 ? 26 : 18)) * 7 : 6;
  ctx.save(); ctx.translate(w.x + w.w / 2, w.y + w.h); ctx.scale(f, 1);
  if (w.flee > 0) ctx.rotate(0);
  ctx.fillStyle = '#4e545c';
  ctx.fillRect(-20 + run, -13, 5, 13); ctx.fillRect(-10 - run, -13, 5, 13); ctx.fillRect(10 + run, -13, 5, 13); ctx.fillRect(19 - run, -13, 5, 13);
  ctx.fillStyle = '#7b838d'; ctx.beginPath(); ctx.ellipse(0, -20, 24, 11, 0, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.moveTo(-22, -24); ctx.quadraticCurveTo(-40, -30 - run * 0.5, -36, -14); ctx.lineTo(-20, -18); ctx.fill();
  ctx.beginPath(); ctx.ellipse(24, -28, 11, 8, -0.15, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.moveTo(32, -30); ctx.lineTo(44, -25); ctx.lineTo(32, -21); ctx.fill();
  ctx.fillStyle = '#4e545c'; ctx.beginPath(); ctx.moveTo(17, -34); ctx.lineTo(20, -46); ctx.lineTo(25, -35); ctx.fill();
  ctx.fillStyle = '#212121'; ctx.beginPath(); ctx.arc(44, -25, 2.3, 0, 7); ctx.fill();
  ctx.fillStyle = '#ffeb3b'; ctx.fillRect(26, -31, 4, 3);
  ctx.fillStyle = '#fff'; ctx.fillRect(34, -22, 2, 3); ctx.fillRect(38, -22, 2, 3);
  ctx.restore();
}

function drawDeer(ctx, d, t) {
  const f = d.facing || 1, moving = Math.abs(d.vx) > 1 && d.onGround, sw = moving ? Math.sin(t * (d.scare > 0 ? 24 : 12)) * 5 : 0;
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
  ctx.fillStyle = pal.snow; for (let x = f.x; x < f.x + f.w - 10; x += 28) ctx.fillRect(x, top - 10, 16, 12);
  if (frac > 0.15) {
    ctx.strokeStyle = '#37507a'; ctx.lineWidth = 2; ctx.beginPath();
    const len = f.h * Math.min(1, frac * 1.2);
    for (const fx of [0.3, 0.65]) { let x = f.x + f.w * fx, y = top; ctx.moveTo(x, y); for (let n = 1; n * 8 <= len; n++) { x += (n % 2 ? 5 : -5); y = top + n * 8; ctx.lineTo(x, y); } }
    ctx.stroke();
  }
}

function drawFortFront(ctx, f, ground, pal) {
  const y = ground - 20;
  ctx.fillStyle = pal.snow; ctx.beginPath(); ctx.roundRect(f.x - 4, y, f.w + 8, 20, [6, 6, 0, 0]); ctx.fill();
  ctx.strokeStyle = '#9fb8d8'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(f.x - 4, y + 10); ctx.lineTo(f.x + f.w + 4, y + 10);
  for (let x = f.x + 12, i = 0; x < f.x + f.w; x += 24, i++) { ctx.moveTo(x, i % 2 ? y + 10 : y); ctx.lineTo(x, i % 2 ? y + 20 : y + 10); }
  ctx.stroke();
}

function drawHouse(ctx, h, ground, pal, t) {
  const y = ground - h.h;
  ctx.fillStyle = h.color; ctx.fillRect(h.x, y, h.w, h.h);
  ctx.fillStyle = '#3e2723'; ctx.fillRect(h.x + h.w / 2 - 14, ground - 44, 28, 44);
  ctx.fillStyle = `rgba(255,213,79,${0.85 + 0.15 * Math.sin(t * 3 + h.x)})`;
  for (let i = 0; i < 2; i++) ctx.fillRect(h.x + 20 + i * (h.w - 70), y + 20, 30, 26);
  ctx.fillStyle = pal.snowShade; ctx.fillRect(h.x - 10, y - 2, h.w + 20, 12);
  ctx.fillStyle = pal.snow; ctx.beginPath(); ctx.roundRect(h.x - 10, y - 8, h.w + 20, 12, 6); ctx.fill();
}

function drawGoal(ctx, x, ground, pal, t) {
  const w = 260, h = 170, y = ground - h;
  ctx.fillStyle = `rgba(255,213,79,${0.18 + 0.08 * Math.sin(t * 2)})`; ctx.beginPath(); ctx.arc(x, ground - 80, 170, 0, 7); ctx.fill();
  ctx.fillStyle = '#b71c1c'; ctx.fillRect(x - w / 2, y, w, h);
  ctx.fillStyle = '#3e2723'; ctx.fillRect(x - 20, ground - 70, 40, 70);
  ctx.fillStyle = '#ffd54f'; ctx.fillRect(x - 100, y + 40, 44, 36); ctx.fillRect(x + 56, y + 40, 44, 36);
  ctx.fillStyle = pal.snowShade; ctx.fillRect(x - w / 2 - 14, y - 2, w + 28, 14);
  ctx.fillStyle = pal.snow; ctx.beginPath(); ctx.roundRect(x - w / 2 - 14, y - 10, w + 28, 14, 7); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = 'bold 24px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('KOTI', x, y + 100);
  ctx.fillStyle = '#4e342e'; ctx.fillRect(x + 90, y - 70, 4, 70); ctx.fillStyle = '#e53935'; ctx.beginPath(); ctx.moveTo(x + 94, y - 70); ctx.lineTo(x + 130, y - 58); ctx.lineTo(x + 94, y - 46); ctx.fill();
}

function drawLamp(ctx, x, ground, lit) {
  ctx.fillStyle = '#37474f'; ctx.fillRect(x - 3, ground - 70, 6, 70);
  ctx.fillStyle = lit ? '#ffeb3b' : '#78909c'; ctx.beginPath(); ctx.arc(x, ground - 76, 9, 0, 7); ctx.fill();
  if (lit) { ctx.fillStyle = 'rgba(255,235,59,.18)'; ctx.beginPath(); ctx.arc(x, ground - 76, 34, 0, 7); ctx.fill(); }
}

export function render(ctx, state, config) {
  migrate(state);
  const c = withForts(state, config), g = state.game, p = state.player, pal = c.palette;
  const { width, height } = state.view;
  const sc = height / c.world.height, viewW = width / sc, ground = c.world.ground, cam = g.camX;
  const lo = cam - 320, hi = cam + viewW + 320, vis = (x, w = 0) => x + w > lo && x < hi;
  ctx.save(); ctx.scale(sc, sc);

  const sky = ctx.createLinearGradient(0, 0, 0, ground);
  sky.addColorStop(0, pal.skyTop); sky.addColorStop(1, pal.skyBottom);
  ctx.fillStyle = sky; ctx.fillRect(0, 0, viewW, c.world.height);
  ctx.fillStyle = '#fffde7'; ctx.beginPath(); ctx.arc(viewW * 0.8, 90, 34, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.8)'; for (let i = 0; i < 40; i++) ctx.fillRect((i * 173.7) % viewW, (i * 61.3) % 260, 2, 2);
  for (const [par, base, amp, col] of [[0.15, 380, 30, '#a9bcd8'], [0.35, 420, 24, '#d7e3f3']]) {
    ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, c.world.height);
    for (let sx = 0; sx <= viewW + 20; sx += 20) ctx.lineTo(sx, base + Math.sin((sx + cam * par) * 0.004) * amp + Math.sin((sx + cam * par) * 0.011) * 8);
    ctx.lineTo(viewW, c.world.height); ctx.fill();
  }

  ctx.translate(-cam, 0);
  for (const x of c.trees) if (vis(x, 0)) drawTree(ctx, x, ground, pal);
  for (const h of c.houses) if (vis(h.x, h.w)) drawHouse(ctx, h, ground, pal, state.time);
  for (const d of c.drifts) if (vis(d.x, d.w)) {
    ctx.fillStyle = pal.snowShade; ctx.beginPath(); ctx.ellipse(d.x + d.w / 2, ground, d.w / 2 + 6, c.drift.height + 4, 0, Math.PI, 0); ctx.fill();
    ctx.fillStyle = pal.snow; ctx.beginPath(); ctx.ellipse(d.x + d.w / 2, ground, d.w / 2, c.drift.height, 0, Math.PI, 0); ctx.fill();
  }
  for (const cp of c.checkpoints) if (vis(cp)) drawLamp(ctx, cp, ground, g.checkpoint >= cp);
  drawGoal(ctx, c.goal.x, ground, pal, state.time);
  for (const f of c.forts) if (vis(f.x, f.w)) drawFortBack(ctx, f, ground, pal, (state.fortT[f.i] || 0) / c.fort.breakSeconds);
  for (const l of c.ledges) if (vis(l.x, l.w)) {
    ctx.fillStyle = '#6d4c41'; ctx.fillRect(l.x, l.y, l.w, 12);
    ctx.fillStyle = pal.snow; ctx.beginPath(); ctx.roundRect(l.x - 3, l.y - 6, l.w + 6, 10, 5); ctx.fill();
  }
  ctx.fillStyle = pal.snow; ctx.fillRect(cam - 10, ground, viewW + 20, c.world.height - ground);
  ctx.fillStyle = pal.snowShade; ctx.fillRect(cam - 10, ground, viewW + 20, 4);

  if (g.screen !== 'title') {
    state.deer.forEach(d => vis(d.x, d.w) && drawDeer(ctx, d, state.time));
    state.entities.forEach(e => vis(e.x, e.w) && drawElf(ctx, e, pal.enemies[e.kind % pal.enemies.length], state.time, false, false));
    state.wolves.forEach(w => vis(w.x, w.w) && drawWolf(ctx, w, state.time));
    if (p.hp !== undefined) drawElf(ctx, p, pal.player, state.time, true, p.inv > 0 && Math.floor(state.time * 20) % 2 === 0);
    for (const f of c.forts) if (vis(f.x, f.w)) drawFortFront(ctx, f, ground, pal);
    if (g.screen === 'play') {
      const a = p.aim * Math.PI / 180;
      let x = p.x + p.w / 2 + p.facing * 10, y = p.y + 8, vx = Math.cos(a) * c.player.throwPower * p.facing, vy = -Math.sin(a) * c.player.throwPower;
      ctx.fillStyle = 'rgba(255,255,255,.55)';
      for (let i = 0; i < 24; i++) { vy += c.physics.ballGravity * 0.04; x += vx * 0.04; y += vy * 0.04; if (i % 2 === 0) ctx.fillRect(x - 1.5, y - 1.5, 3, 3); }
    }
    for (const b of state.balls) {
      ctx.fillStyle = b.from === 'p' ? '#ffffff' : '#e3f2fd'; ctx.beginPath(); ctx.arc(b.x, b.y, 6, 0, 7); ctx.fill();
      ctx.strokeStyle = b.from === 'p' ? '#64b5f6' : '#ef5350'; ctx.lineWidth = 1.5; ctx.stroke();
    }
    for (const q of state.particles) { ctx.globalAlpha = Math.max(0, q.life * 2); ctx.fillStyle = q.color; ctx.fillRect(q.x, q.y, 3, 3); }
    ctx.globalAlpha = 1;
  }
  ctx.translate(cam, 0);

  ctx.fillStyle = 'rgba(255,255,255,.85)';
  for (let i = 0; i < 90; i++) {
    const x = ((i * 97.3 + Math.sin(state.time + i) * 20 + state.time * (8 + (i % 5) * 4)) % viewW + viewW) % viewW, y = (i * 53.1 + state.time * (30 + (i % 7) * 12)) % c.world.height;
    ctx.fillRect(x, y, 2 + (i % 3), 2 + (i % 3));
  }

  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (g.screen === 'title') {
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(0, 150, viewW, 200);
    ctx.fillStyle = c.colors.text; ctx.font = `${c.welcome.fontSize}px sans-serif`;
    ctx.globalAlpha = 0.8 + 0.2 * Math.sin(state.time * 2); ctx.fillText(c.welcome.text, viewW / 2, 230); ctx.globalAlpha = 1;
    ctx.font = '22px sans-serif'; ctx.fillText(state.input.touchMode ? 'Tonttujen lumisota · napauta ruutua aloittaaksesi' : c.welcome.subtitle, viewW / 2, 290);
    ctx.font = '16px sans-serif'; ctx.fillStyle = '#b3d4ff';
    ctx.fillText(state.input.touchMode ? '◀ ▶ juokse · ⤒ hyppää · ❄ heitä · ▲▼ tähtää · juokse kotiin sutta pakoon!' : 'A/D juokse · Space hyppää · W/S tähtää · Enter heitä · juokse kotiin sutta pakoon!', viewW / 2, 325);
  } else {
    ctx.textAlign = 'left'; ctx.font = 'bold 20px sans-serif';
    for (let i = 0; i < c.player.hp; i++) { ctx.fillStyle = i < (p.hp || 0) ? '#ef5350' : 'rgba(255,255,255,.25)'; ctx.fillText('♥', 16 + i * 26, 28); }
    ctx.fillStyle = '#fff';
    ctx.fillText(`Pisteet ${state.score}   🦌 ${state.herd}   ${Math.floor(g.runT / 60)}:${String(Math.floor(g.runT % 60)).padStart(2, '0')}${p.hp !== undefined && inFort(c, p) ? (p.hp < c.player.hp ? `   🛡 Suojassa · ♥ ${Math.max(1, Math.ceil(c.fort.regenSeconds - (p.regen || 0)))}s` : '   🛡 Suojassa') : ''}`, 16, 58);
    // progress bar
    const bw = Math.min(360, viewW - 60), bx = viewW / 2 - bw / 2, by = 38, pos = x => bx + bw * Math.max(0, Math.min(1, x / c.goal.x));
    ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(bx, by - 4, bw, 8);
    ctx.fillStyle = '#ffd54f'; for (const cp of c.checkpoints) ctx.fillRect(pos(cp) - 1, by - 7, 2, 14);
    ctx.textAlign = 'center'; ctx.font = '16px sans-serif';
    ctx.fillStyle = '#fff'; ctx.fillText('🏠', bx + bw + 14, by);
    for (const w of state.wolves) ctx.fillText('🐺', pos(w.x), by + 18);
    ctx.fillText('🎅', pos(p.x || 0), by - 14);
    // wolf warning arrow when one is chasing off-screen to the left
    for (const w of state.wolves) {
      const sx = w.x - cam;
      if (sx < -10 && g.screen === 'play') { ctx.globalAlpha = Math.max(0.3, 1 - (cam - w.x) / 900); ctx.font = 'bold 30px sans-serif'; ctx.fillText('🐺 »', 36, 120); ctx.globalAlpha = 1; }
    }
    if (g.bannerT > 0 && g.screen === 'play') { ctx.globalAlpha = Math.min(1, g.bannerT); ctx.fillStyle = '#fff'; ctx.font = 'bold 40px sans-serif'; ctx.fillText(g.banner, viewW / 2, 150); ctx.globalAlpha = 1; }
    if (g.screen === 'over') {
      ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(0, 150, viewW, 220);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 50px sans-serif'; ctx.fillText('Susi sai sinut kiinni!', viewW / 2, 210);
      ctx.font = '24px sans-serif'; ctx.fillText(state.input.touchMode ? 'Napauta ruutua: jatka tarkistuspisteestä' : 'Paina Enter tai Space: jatka tarkistuspisteestä', viewW / 2, 290);
    }
    if (g.screen === 'win') {
      ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(0, 130, viewW, 260);
      ctx.fillStyle = '#ffd54f'; ctx.font = 'bold 54px sans-serif'; ctx.fillText('Pääsit karkuun!', viewW / 2, 195);
      ctx.fillStyle = '#fff'; ctx.font = '24px sans-serif';
      ctx.fillText(`Aika ${Math.floor(g.runT / 60)}:${String(Math.floor(g.runT % 60)).padStart(2, '0')}   Pisteet ${state.score}   Porot ${state.herd}`, viewW / 2, 255);
      ctx.fillText(state.input.touchMode ? 'Napauta ruutua: juokse uudestaan' : 'Paina Enter: juokse uudestaan', viewW / 2, 315);
    }
  }
  ctx.restore();

  // touch controls (screen space, CSS pixels)
  if (state.input.touchMode) {
    if (width < height) {
      ctx.fillStyle = 'rgba(0,0,0,.7)'; ctx.fillRect(0, height / 2 - 50, width, 100);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 20px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('Käännä puhelin vaakaan', width / 2, height / 2);
    } else if (g.screen === 'play') {
      const L = layout(width, height), T = touchState(state);
      const btn = (b, label, on) => {
        ctx.globalAlpha = on ? 0.7 : 0.38; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 7); ctx.fill();
        ctx.globalAlpha = 0.8; ctx.strokeStyle = '#0b1d3a'; ctx.lineWidth = 2.5; ctx.stroke();
        ctx.globalAlpha = 0.9; ctx.fillStyle = '#0b1d3a'; ctx.font = `bold ${Math.round(b.r * 0.7)}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(label, b.x, b.y + 1);
        ctx.globalAlpha = 1;
      };
      btn(L.left, '◀', T.left); btn(L.right, '▶', T.right); btn(L.jump, '⤒', T.jump); btn(L.throw, '❄', T.throw); btn(L.up, '▲', T.up); btn(L.down, '▼', T.down);
    }
  }
}
