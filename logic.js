// Frends Process Rally: drive a kart through Frends Processes, pick the lane whose parameters are right.
// All gameplay here; no module-level mutable state.
const V = 3;
const k = (s, ...n) => n.some(x => s.input.keys[x]);
const TYPE_LABEL = {
  task: 'Task', code: 'Code Task', decision: 'Exclusive Decision', trigger: 'Trigger', scope: 'Scope', dmn: 'DMN Task',
  state: 'Shared State', catch: 'Catch', end: 'Throw', call: 'Call Subprocess', note: 'Statement', start: 'Start', return: 'Return',
};

export function migrate(state) {
  if (!state.game || state.game.v !== V) {
    for (const key of ['quiz', 'balls', 'particles', 'deer', 'herd', 'wolves', 'fortT', 'fortGone', 'entities', 'player']) delete state[key];
    state.game = { v: V, screen: 'title', pz: 0, x: 0, lane: 1, prevEnter: false, best: 0 };
    state.items = []; state.merges = []; state.parts = [];
  }
  state.items ??= []; state.merges ??= []; state.parts ??= [];
  state.score ??= 0; state.time ??= 0;
}

// ---------- track geometry ----------
function curve(c, z) { const r = c.road; return r.curveA * Math.sin(z / r.curveL) + r.curveB * Math.sin(z / (r.curveL * 0.37) + 1.3); }

function sep(state, c, z) {
  const T = c.road.mergeRamp, sm = t => t * t * (3 - 2 * t);
  for (const m of state.merges) {
    if (z >= m.a && z <= m.b) {
      if (z < m.a + T) return sm(1 - (z - m.a) / T);
      if (z > m.b - T) return sm((z - (m.b - T)) / T);
      return 0;
    }
  }
  return 1;
}

function laneX(state, c, lane, z) { return curve(c, z) + lane * c.road.laneOffset * sep(state, c, z); }

// ---------- spawning ----------
function pickQuestion(state, c) {
  const g = state.game, n = g.spawned, Q = c.questions;
  const want = n < c.game.easyCount ? 1 : n < c.game.mediumCount ? 2 : 3;
  const ids = f => Q.map((q, i) => i).filter(i => f(Q[i]) && !g.used.includes(i));
  let pool = ids(q => q.d === want);
  if (!pool.length) pool = ids(q => q.d <= want);
  if (!pool.length) { g.used = []; pool = ids(q => q.d <= want); }
  const i = pool[Math.floor(Math.random() * pool.length)];
  g.used.push(i);
  return i;
}

function spawnJunction(state, c, first) {
  const g = state.game, P = c.processes, R = c.road, items = state.items;
  const prev = first ? null : P[g.procIdx % P.length];
  if (!first) g.procIdx++;
  const proc = P[g.procIdx % P.length];
  const a = g.nextZ;
  let z = a + R.mergeRamp + 150;
  if (prev) {
    const tail = prev.shapes.filter(s => s.type !== 'end' && s.type !== 'decision').slice(-1);
    for (const s of tail) { items.push({ kind: 'deco', z, type: s.type, name: s.name }); z += R.decoGap; }
    items.push({ kind: 'deco', z, type: 'return', name: 'Return' }); z += R.decoGap;
  }
  items.push({ kind: 'start', z, type: 'start', name: proc.name, done: false }); z += R.decoGap;
  for (const s of proc.shapes.filter(s => s.type !== 'end' && s.type !== 'decision').slice(0, 2)) { items.push({ kind: 'deco', z, type: s.type, name: s.name }); z += R.decoGap; }
  const b = z + R.mergeRamp - 150;
  state.merges.push({ a, b });
  items.push({ kind: 'deco', z: b - R.mergeRamp + 40, type: 'decision', name: 'Exclusive Decision' });
  g.nextZ = b + R.gapAfterSplit;
  g.gatesLeft = R.gatesMin + Math.floor(Math.random() * (R.gatesMax - R.gatesMin + 1));
  g.loopLeft = Math.random() < R.loopChance ? Math.min(g.gatesLeft, 2 + Math.floor(Math.random() * 2)) : 0;
  g.loopOpen = false;
}

function spawnGate(state, c) {
  const g = state.game, R = c.road;
  const spacing = Math.max(R.gapMin, R.gapStart - g.spawned * R.gapShrink);
  if (g.loopLeft > 0 && !g.loopOpen) { state.items.push({ kind: 'arch', z: g.nextZ - 420, name: 'Foreach' }); g.loopOpen = true; }
  state.items.push({ kind: 'gate', z: g.nextZ, q: pickQuestion(state, c), good: Math.random() < 0.5 ? -1 : 1, done: false, hit: 0 });
  const mid = g.nextZ + spacing / 2, shapes = c.processes[g.procIdx % c.processes.length].shapes.filter(x => x.type !== 'end' && x.type !== 'decision');
  const take = () => { const x = shapes[(g.decoIdx = (g.decoIdx || 0) + 1) % shapes.length] || { type: 'task', name: 'Task' }; return x; };
  if (Math.random() < 0.45) {
    const L = Math.random() < 0.5 ? -1 : 1, t = take();
    state.items.push({ kind: 'link', z: mid, from: L });
    state.items.push({ kind: 'side', z: mid, lane: L, type: 'decision', name: '' });
    state.items.push({ kind: 'side', z: mid, lane: -L, type: t.type, name: t.name });
  } else {
    for (const L of [-1, 1]) { const t = take(); state.items.push({ kind: 'side', z: mid + (L > 0 ? 220 : -220), lane: L, type: t.type, name: t.name }); }
  }
  g.spawned++; g.gatesLeft--;
  if (g.loopOpen) { g.loopLeft--; if (g.loopLeft <= 0) { state.items.push({ kind: 'arch', z: g.nextZ + 420, name: 'end Foreach' }); g.loopOpen = false; } }
  g.nextZ += spacing;
}

function startGame(state, c) {
  const g = state.game;
  Object.assign(g, {
    screen: 'play', pz: 0, x: 0, lane: 1, speed: c.game.startSpeed, score: 0, strikes: 0, answered: 0, spawned: 0, used: [],
    procIdx: Math.floor(Math.random() * c.processes.length), gatesLeft: 0, loopLeft: 0, loopOpen: false,
    nextZ: -c.road.mergeRamp - 200, banner: '', bannerT: 0, fb: null, fbT: 0, mistakes: [], overT: 0, tilt: 0, flash: 0,
  });
  state.items = []; state.merges = []; state.parts = []; state.score = 0;
  spawnJunction(state, c, true);
}

function burst(state, x, y, n, colors, speed) {
  for (let i = 0; i < n && state.parts.length < 300; i++) {
    const a = Math.random() * Math.PI * 2, s = speed * (0.3 + Math.random());
    state.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 120, life: 0.6 + Math.random() * 0.6, color: colors[i % colors.length], r: 3 + Math.random() * 5 });
  }
}

// ---------- update ----------
export function update(state, dt, config) {
  migrate(state);
  const c = config, g = state.game;
  state.time += dt;
  const enter = k(state, 'Enter');
  const pressed = enter && !g.prevEnter;
  g.prevEnter = enter;

  for (const q of state.parts) { q.life -= dt; q.vy += 600 * dt; q.x += q.vx * dt; q.y += q.vy * dt; }
  state.parts = state.parts.filter(q => q.life > 0);

  if (g.screen !== 'play') {
    g.pz += 160 * dt;
    g.x += (curve(c, g.pz) - g.x) * Math.min(1, dt * 4);
    if (pressed) startGame(state, c);
    return;
  }

  // steering: hold left/right to sit on that track
  if (k(state, 'a', 'A', 'ArrowLeft')) g.lane = -1;
  if (k(state, 'd', 'D', 'ArrowRight')) g.lane = 1;
  const mult = k(state, 'w', 'W', 'ArrowUp') ? c.game.boost : k(state, 's', 'S', 'ArrowDown') ? c.game.brake : 1;
  g.pz += g.speed * mult * dt;
  const target = laneX(state, c, g.lane, g.pz), px = g.x;
  g.x += (target - g.x) * Math.min(1, dt * 9);
  g.tilt += (((g.x - px) / Math.max(dt, 1e-3)) * 0.0004 - g.tilt) * Math.min(1, dt * 8);

  while (g.nextZ < g.pz + c.road.far + 600) { if (g.gatesLeft > 0) spawnGate(state, c); else spawnJunction(state, c, false); }

  // pass items
  for (const it of state.items) {
    if (it.done || it.z > g.pz) continue;
    if (it.kind === 'start') { it.done = true; g.banner = it.name; g.bannerT = 3; }
    if (it.kind === 'gate') {
      it.done = true; g.answered++;
      const q = c.questions[it.q];
      if (g.lane === it.good) {
        g.score++; state.score = g.score; it.hit = 1;
        g.fb = { ok: true, text: `+1  ${q.title}` }; g.fbT = 1.4;
        burst(state, 480, 300, 26, ['#66bb6a', '#a5d6a7', '#ffffff'], 260);
      } else {
        g.strikes++; it.hit = -1; g.flash = 0.5;
        g.mistakes.push({ title: q.title, good: q.good.join(' '), why: q.why });
        g.fb = { ok: false, text: q.why }; g.fbT = 4.5;
        burst(state, 480, 330, 60, ['#ff5722', '#ffc107', '#e53935', '#ffffff'], 420);
        if (g.strikes >= c.game.lives) g.overT = 1.4;
      }
      g.speed = Math.min(c.game.maxSpeed, g.speed + c.game.speedUp);
    }
  }
  state.items = state.items.filter(it => it.z > g.pz - 300);
  state.merges = state.merges.filter(m => m.b > g.pz - 600);
  if (g.bannerT > 0) g.bannerT -= dt;
  if (g.fbT > 0) g.fbT -= dt;
  if (g.flash > 0) g.flash -= dt;
  if (g.overT > 0) { g.overT -= dt; if (g.overT <= 0) { g.screen = 'over'; g.best = Math.max(g.best || 0, g.score); } }
}

// ---------- render ----------
function wrap(ctx, text, maxW) {
  const out = [];
  for (const para of String(text).split('\n')) {
    let line = '';
    for (const w of para.split(' ')) { const t = line ? line + ' ' + w : w; if (ctx.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t; }
    out.push(line);
  }
  return out;
}

function shapeOutline(type) {
  // ground-plane outline in (dx, dz) units around a centre
  if (type === 'decision') return [[0, -190], [100, 0], [0, 190], [-100, 0]];
  if (['trigger', 'start', 'catch', 'end', 'return'].includes(type)) {
    const pts = []; for (let i = 0; i < 20; i++) { const a = i / 20 * Math.PI * 2; pts.push([Math.cos(a) * 90, Math.sin(a) * 165]); } return pts;
  }
  return [[-92, -170], [92, -170], [92, 170], [-92, 170]];
}

export function render(ctx, state, config) {
  migrate(state);
  const c = config, g = state.game, R = c.road, pal = c.palette;
  const { width, height } = state.view;
  const sc = height / 540, W = width / sc, H = 540, cx = W / 2, hor = R.horizon;
  const camX = g.x || 0, pz = g.pz || 0;
  const P = (xw, zr) => { const s = R.focal / (Math.max(zr, -60) + R.near); return [cx + (xw - camX) * s, hor + R.camH * s, s]; };
  ctx.save(); ctx.scale(sc, sc);

  // sky + ground
  const sky = ctx.createLinearGradient(0, 0, 0, hor);
  sky.addColorStop(0, pal.skyTop); sky.addColorStop(1, pal.skyBottom);
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, hor + 1);
  ctx.fillStyle = pal.ground; ctx.fillRect(0, hor, W, H - hor);
  // BPMN-canvas dots on the ground
  ctx.fillStyle = 'rgba(255,255,255,.10)';
  for (let zw = Math.ceil(pz / 380) * 380; zw < pz + R.far; zw += 380) {
    const zr = zw - pz;
    for (let i = -10; i <= 10; i++) { const [x, y, s] = P(curve(c, zw) + i * 210, zr); if (x > -5 && x < W + 5) ctx.fillRect(x - s, y - s * 0.5, s * 2.2, s * 1.1); }
  }

  // road: two tracks drawn far -> near
  const zs = [-60]; for (let z = 0; z < R.far; z += 28 + z * 0.035) zs.push(z); zs.push(R.far);
  const quad = (xf, xn, zf, zn, hw, col) => {
    const a = P(xf - hw, zf), b = P(xf + hw, zf), d = P(xn + hw, zn), e = P(xn - hw, zn);
    ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(d[0], d[1]); ctx.lineTo(e[0], e[1]); ctx.closePath(); ctx.fill();
  };
  // tracks are BPMN sequence flows: thin lines on the canvas
  for (let i = zs.length - 1; i > 0; i--) {
    const zf = zs[i], zn = zs[i - 1], wf = pz + zf, wn = pz + zn;
    for (const L of [-1, 1]) quad(laneX(state, c, L, wf), laneX(state, c, L, wn), zf, zn, R.flowHalf, pal.flow);
  }
  // horizontal sequence flows joining the tracks (from a decision to the other track)
  const arrow = (x, zr, dirX, dirZ) => {
    const a = P(x + dirX * 30, zr + dirZ * 30), b = P(x - dirX * 30 - dirZ * 22, zr - dirZ * 30 + dirX * 22), d = P(x - dirX * 30 + dirZ * 22, zr - dirZ * 30 - dirX * 22);
    ctx.fillStyle = pal.flow; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(d[0], d[1]); ctx.closePath(); ctx.fill();
  };
  for (const it of state.items) {
    if (it.kind !== 'link') continue;
    const zr = it.z - pz; if (zr < -100 || zr > R.far) continue;
    const xa = laneX(state, c, it.from, it.z), xb = laneX(state, c, -it.from, it.z);
    if (Math.abs(xa - xb) < 60) continue;
    const p = [P(xa, zr - R.flowHalf), P(xb, zr - R.flowHalf), P(xb, zr + R.flowHalf), P(xa, zr + R.flowHalf)];
    ctx.fillStyle = pal.flow; ctx.beginPath(); p.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); ctx.closePath(); ctx.fill();
    arrow(xb - Math.sign(xb - xa) * 125, zr, Math.sign(xb - xa), 0);
  }
  // arrowheads where a flow enters a shape
  for (const it of state.items) {
    const zr = it.z - pz; if (zr < -60 || zr > R.far * 0.7) continue;
    const half = it.kind === 'gate' ? (c.questions[it.q].shape === 'decision' ? 190 : 170) : it.type === 'decision' ? 190 : 170;
    if (it.kind === 'gate') for (const L of [-1, 1]) arrow(laneX(state, c, L, it.z - half - 32), zr - half - 32, 0, 1);
    else if (it.kind === 'side') arrow(laneX(state, c, it.lane, it.z - half - 32), zr - half - 32, 0, 1);
    else if (it.kind === 'deco' || it.kind === 'start') arrow(curve(c, it.z - half - 32), zr - half - 32, 0, 1);
  }
  // haze near the horizon
  const haze = ctx.createLinearGradient(0, hor, 0, hor + 40);
  haze.addColorStop(0, pal.skyBottom); haze.addColorStop(1, 'rgba(63,66,71,0)');
  ctx.fillStyle = haze; ctx.fillRect(0, hor, W, 40);

  // shapes on the road, far -> near
  // BPMN shapes standing on the flow line, styled like the Frends Process Editor
  const drawShape = (type, xw, zw, fill, label) => {
    const zr = zw - pz; if (zr < 30 || zr > R.far) return;
    const [gx, gy, s] = P(xw, zr);
    const border = fill === pal.good ? pal.good : fill === pal.bad ? pal.bad : null;
    const tint = border ? (border === pal.good ? 'rgba(46,158,79,.55)' : 'rgba(229,57,53,.55)') : pal.shape;
    const lw = Math.max(1, 5 * s), txt = (t, x, y, size, maxW, bold) => {
      if (s < 0.1 || !t) return;
      ctx.fillStyle = pal.text; ctx.font = `${bold ? 'bold ' : ''}${Math.max(7, size * s)}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const ls = wrap(ctx, t, maxW * s).slice(0, 3), lh = Math.max(7, size * s) * 1.15;
      ls.forEach((l, i) => ctx.fillText(l, x, y + (i - (ls.length - 1) / 2) * lh));
    };
    const circle = (cx0, cy0, r, w, col, fillCol) => { ctx.beginPath(); ctx.arc(cx0, cy0, r, 0, 7); if (fillCol) { ctx.fillStyle = fillCol; ctx.fill(); } ctx.lineWidth = w; ctx.strokeStyle = col; ctx.stroke(); };
    const rrect = (x, y, w, h, r, col, w2, fillCol, dash) => {
      ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fillStyle = fillCol; ctx.fill();
      if (dash) ctx.setLineDash(dash); ctx.lineWidth = w2; ctx.strokeStyle = col; ctx.stroke(); ctx.setLineDash([]);
    };
    if (['task', 'dmn', 'state', 'call'].includes(type)) {
      const w = 210 * s, h = 140 * s, x = gx - w / 2, y = gy - h;
      rrect(x, y, w, h, 16 * s, border || pal.task, lw, tint);
      if (type === 'dmn') { ctx.strokeStyle = pal.text; ctx.lineWidth = Math.max(1, 2 * s); ctx.strokeRect(x + 12 * s, y + 12 * s, 34 * s, 24 * s); ctx.beginPath(); ctx.moveTo(x + 12 * s, y + 22 * s); ctx.lineTo(x + 46 * s, y + 22 * s); ctx.moveTo(x + 26 * s, y + 22 * s); ctx.lineTo(x + 26 * s, y + 36 * s); ctx.stroke(); }
      if (type === 'state') { ctx.strokeStyle = pal.text; ctx.lineWidth = Math.max(1, 2 * s); ctx.beginPath(); ctx.ellipse(x + 28 * s, y + 18 * s, 14 * s, 6 * s, 0, 0, 7); ctx.moveTo(x + 14 * s, y + 18 * s); ctx.lineTo(x + 14 * s, y + 40 * s); ctx.ellipse(x + 28 * s, y + 40 * s, 14 * s, 6 * s, 0, 0, Math.PI); ctx.lineTo(x + 42 * s, y + 18 * s); ctx.stroke(); }
      if (type === 'call') { ctx.strokeStyle = pal.text; ctx.lineWidth = Math.max(1, 2 * s); ctx.strokeRect(gx - 12 * s, gy - 30 * s, 24 * s, 24 * s); ctx.beginPath(); ctx.moveTo(gx, gy - 26 * s); ctx.lineTo(gx, gy - 10 * s); ctx.moveTo(gx - 8 * s, gy - 18 * s); ctx.lineTo(gx + 8 * s, gy - 18 * s); ctx.stroke(); }
      txt(label, gx, y + h / 2, 24, 180, false);
    } else if (type === 'code') {
      const w = 80 * s, x = gx - w / 2, y = gy - w - 50 * s;
      rrect(x, y, w, w, 14 * s, border || pal.stroke, lw, tint);
      // red script icon at the bottom-right corner
      const ix = x + w - 18 * s, iy = y + w - 26 * s;
      ctx.fillStyle = '#fff'; ctx.fillRect(ix, iy, 26 * s, 30 * s);
      ctx.strokeStyle = '#c62828'; ctx.lineWidth = Math.max(1, 3 * s); ctx.strokeRect(ix, iy, 26 * s, 30 * s);
      ctx.beginPath(); for (let i = 0; i < 3; i++) { ctx.moveTo(ix + 5 * s, iy + (8 + i * 8) * s); ctx.lineTo(ix + 21 * s, iy + (8 + i * 8) * s); } ctx.stroke();
      txt(label, gx, gy - 22 * s, 22, 220, false);
    } else if (type === 'decision') {
      const r = 70 * s, cy0 = gy - r - 40 * s;
      ctx.beginPath(); ctx.moveTo(gx, cy0 - r); ctx.lineTo(gx + r, cy0); ctx.lineTo(gx, cy0 + r); ctx.lineTo(gx - r, cy0); ctx.closePath();
      ctx.fillStyle = tint; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = border || pal.stroke; ctx.stroke();
      ctx.lineWidth = Math.max(1, 9 * s); ctx.strokeStyle = pal.stroke; ctx.beginPath();
      ctx.moveTo(gx - 24 * s, cy0 - 24 * s); ctx.lineTo(gx + 24 * s, cy0 + 24 * s); ctx.moveTo(gx + 24 * s, cy0 - 24 * s); ctx.lineTo(gx - 24 * s, cy0 + 24 * s); ctx.stroke();
      txt(label, gx, cy0 - r - 22 * s, 22, 260, false);
    } else if (['trigger', 'start', 'catch'].includes(type)) {
      const r = 46 * s, cy0 = gy - r - 50 * s;
      circle(gx, cy0, r, Math.max(1, 6 * s), border || pal.stroke, tint);
      if (type === 'catch') circle(gx, cy0, r * 0.8, Math.max(1, 3 * s), border || pal.stroke, null);
      ctx.strokeStyle = pal.stroke; ctx.lineWidth = Math.max(1, 6 * s); ctx.beginPath();
      ctx.moveTo(gx + 8 * s, cy0 - 26 * s); ctx.lineTo(gx - 10 * s, cy0 + 2 * s); ctx.lineTo(gx + 10 * s, cy0 - 2 * s); ctx.lineTo(gx - 8 * s, cy0 + 26 * s); ctx.stroke();
      txt(label, gx, gy - 24 * s, 22, 260, false);
    } else if (type === 'end') {  // Throw: double ring with a filled triangle
      const r = 46 * s, cy0 = gy - r - 50 * s;
      circle(gx, cy0, r, Math.max(1, 3 * s), border || pal.stroke, tint);
      circle(gx, cy0, r * 0.82, Math.max(1, 3 * s), border || pal.stroke, null);
      ctx.fillStyle = pal.stroke; ctx.beginPath(); ctx.moveTo(gx, cy0 - 24 * s); ctx.lineTo(gx + 22 * s, cy0 + 16 * s); ctx.lineTo(gx - 22 * s, cy0 + 16 * s); ctx.closePath(); ctx.fill();
      txt(label, gx, gy - 24 * s, 22, 260, false);
    } else if (type === 'return') {
      const r = 46 * s, cy0 = gy - r - 50 * s;
      circle(gx, cy0, r, Math.max(1, 11 * s), border || pal.stroke, tint);
      txt(label, gx, gy - 24 * s, 22, 260, false);
    } else if (type === 'scope') {
      const w = 260 * s, h = 150 * s, x = gx - w / 2, y = gy - h;
      rrect(x, y, w, h, 14 * s, border || pal.text, Math.max(1, 3 * s), tint, [14 * s, 9 * s]);
      txt(label, gx, y + h / 2, 24, 230, false);
    } else {  // note / statement: text annotation bracket
      const h = 130 * s, x = gx - 110 * s, y = gy - h;
      ctx.fillStyle = tint; ctx.fillRect(x, y, 220 * s, h);
      ctx.strokeStyle = border || pal.text; ctx.lineWidth = Math.max(1, 4 * s); ctx.beginPath();
      ctx.moveTo(x + 34 * s, y); ctx.lineTo(x, y); ctx.lineTo(x, y + h); ctx.lineTo(x + 34 * s, y + h); ctx.stroke();
      txt(label, gx + 10 * s, y + h / 2, 24, 190, false);
    }
  };
  const visible = state.items.filter(it => it.z - pz > -120 && it.z - pz < R.far).sort((a, b) => b.z - a.z);
  for (const it of visible) {
    if (it.kind === 'gate') {
      const q = c.questions[it.q];
      for (const L of [-1, 1]) {
        let fill = pal.shape;
        if (it.done) fill = L === it.good ? pal.good : pal.bad;
        drawShape(q.shape, laneX(state, c, L, it.z), it.z, fill, ['task', 'dmn', 'state', 'call', 'scope', 'note'].includes(q.shape) ? (L < 0 ? '◀ ' : '') + (TYPE_LABEL[q.shape] || 'Task') + (L > 0 ? ' ▶' : '') : '');
      }
    } else if (it.kind === 'side') {
      drawShape(it.type, laneX(state, c, it.lane, it.z), it.z, pal.shape, it.name);
    } else if (it.kind === 'link') {
      continue;
    } else if (it.kind === 'arch') {
      const zr = it.z - pz, x0 = curve(c, it.z);
      const [lx, ly, s] = P(x0 - 240, zr), [rx] = P(x0 + 240, zr), top = R.horizon + (R.camH - 300) * s;
      ctx.fillStyle = '#7e57c2'; ctx.fillRect(lx - 9 * s, top, 18 * s, ly - top); ctx.fillRect(rx - 9 * s, top, 18 * s, ly - top);
      ctx.fillRect(lx - 9 * s, top - 34 * s, rx - lx + 18 * s, 38 * s);
      ctx.fillStyle = '#fff'; ctx.font = `bold ${Math.max(7, 24 * s)}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(it.name, (lx + rx) / 2, top - 15 * s);
    } else {
      drawShape(it.type, curve(c, it.z), it.z, pal.shape, it.type === 'start' ? it.name : it.type === 'return' ? '' : it.name);
    }
  }

  // kart (driver's view)
  ctx.save(); ctx.translate(cx, H + 10); ctx.rotate(-(g.tilt || 0));
  ctx.fillStyle = '#20232a'; ctx.beginPath(); ctx.ellipse(-205, -40, 42, 60, 0, 0, 7); ctx.ellipse(205, -40, 42, 60, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#d32f2f'; ctx.beginPath(); ctx.moveTo(-190, 0); ctx.lineTo(-120, -92); ctx.lineTo(120, -92); ctx.lineTo(190, 0); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ff6659'; ctx.fillRect(-120, -92, 240, 10);
  ctx.fillStyle = '#ffffff'; ctx.font = 'bold 18px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = 'bold 15px sans-serif'; ctx.fillText('FRENDS', 0, -77);
  ctx.strokeStyle = '#111'; ctx.lineWidth = 14; ctx.beginPath(); ctx.arc(0, 30, 95, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
  ctx.restore();

  for (const q of state.parts) { ctx.globalAlpha = Math.max(0, Math.min(1, q.life * 1.6)); ctx.fillStyle = q.color; ctx.beginPath(); ctx.arc(q.x, q.y, q.r, 0, 7); ctx.fill(); }
  ctx.globalAlpha = 1;
  if (g.flash > 0) { ctx.fillStyle = `rgba(229,57,53,${g.flash * 0.6})`; ctx.fillRect(0, 0, W, H); }

  ctx.textBaseline = 'middle';
  if (g.screen === 'title') {
    ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(0, 140, W, 220);
    ctx.fillStyle = c.colors.text; ctx.textAlign = 'center'; ctx.font = `${c.welcome.fontSize}px sans-serif`;
    ctx.globalAlpha = 0.8 + 0.2 * Math.sin(state.time * 2); ctx.fillText(c.welcome.text, cx, 205); ctx.globalAlpha = 1;
    ctx.font = '24px sans-serif'; ctx.fillText(c.welcome.subtitle, cx, 268);
    ctx.font = '16px sans-serif'; ctx.fillStyle = '#b3c7ff';
    ctx.fillText('← / → choose a track · ↑ faster · ↓ slower · drive over the shape whose parameters are right', cx, 305);
    ctx.fillText(`Three wrong and the Process fails.${g.best ? `   Best: ${g.best}` : ''}`, cx, 330);
  } else {
    // HUD
    ctx.textAlign = 'left'; ctx.fillStyle = '#f2f2f2'; ctx.font = 'bold 22px sans-serif'; ctx.fillText(`Points ${g.score}`, 16, 26);
    for (let i = 0; i < c.game.lives; i++) { ctx.fillStyle = i < g.strikes ? pal.bad : 'rgba(255,255,255,.22)'; ctx.font = 'bold 22px sans-serif'; ctx.fillText('✖', 140 + i * 26, 26); }
    ctx.textAlign = 'right'; ctx.fillStyle = '#c9ced6'; ctx.font = '15px sans-serif';
    ctx.fillText(`${Math.round(g.speed / 10)} km/h`, W - 16, 26);
    if (g.bannerT > 0) {
      ctx.globalAlpha = Math.min(1, g.bannerT); ctx.textAlign = 'center'; ctx.fillStyle = '#9be7b0'; ctx.font = 'bold 20px sans-serif';
      ctx.fillText(`▶ Process: ${g.banner}`, cx, 60); ctx.globalAlpha = 1;
    }

    // question cards for the next gate
    const next = state.items.filter(it => it.kind === 'gate' && !it.done && it.z > pz).sort((a, b) => a.z - b.z)[0];
    if (next && next.z - pz < R.cardRange && g.screen === 'play') {
      const q = c.questions[next.q], frac = Math.max(0, Math.min(1, (next.z - pz) / R.cardRange));
      ctx.textAlign = 'center'; ctx.font = 'bold 21px sans-serif';
      const tl = wrap(ctx, q.title, Math.min(560, W - 40));
      const th = 30 + tl.length * 24;
      ctx.fillStyle = pal.card; ctx.beginPath(); ctx.roundRect(cx - 300, 78, 600, th, 10); ctx.fill();
      ctx.fillStyle = pal.accent; ctx.font = 'bold 12px sans-serif'; ctx.fillText((TYPE_LABEL[q.shape] || 'Task').toUpperCase(), cx, 92);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 21px sans-serif'; tl.forEach((l, i) => ctx.fillText(l, cx, 112 + i * 24));
      ctx.fillStyle = 'rgba(255,255,255,.15)'; ctx.fillRect(cx - 280, 78 + th - 8, 560, 4);
      ctx.fillStyle = frac < 0.3 ? '#ffb74d' : pal.accent; ctx.fillRect(cx - 280, 78 + th - 8, 560 * frac, 4);
      const cardW = Math.min(250, W * 0.26), cardY = 190;
      for (const L of [-1, 1]) {
        const lines = L === next.good ? q.good : q.bad, x0 = L < 0 ? 14 : W - 14 - cardW, active = g.lane === L;
        ctx.font = '18px sans-serif';
        const body = lines.flatMap(l => wrap(ctx, l, cardW - 24));
        const h = 44 + body.length * 23;
        ctx.fillStyle = pal.card; ctx.beginPath(); ctx.roundRect(x0, cardY, cardW, h, 10); ctx.fill();
        ctx.strokeStyle = active ? '#ffeb3b' : 'rgba(122,162,255,.5)'; ctx.lineWidth = active ? 3 : 1.5; ctx.stroke();
        ctx.textAlign = 'left'; ctx.fillStyle = active ? '#ffeb3b' : pal.accent; ctx.font = 'bold 13px sans-serif';
        ctx.fillText(L < 0 ? '◀ LEFT TRACK' : 'RIGHT TRACK ▶', x0 + 12, cardY + 18);
        ctx.fillStyle = '#fff'; ctx.font = '18px sans-serif';
        body.forEach((l, i) => ctx.fillText(l, x0 + 12, cardY + 44 + i * 23));
      }
    }

    // feedback
    if (g.fbT > 0 && g.fb) {
      ctx.globalAlpha = Math.min(1, g.fbT * 2);
      ctx.font = 'bold 17px sans-serif';
      const lines = wrap(ctx, (g.fb.ok ? '✔ ' : '✖ Wrong: ') + g.fb.text, Math.min(620, W - 60)), bh = 20 + lines.length * 22;
      ctx.fillStyle = g.fb.ok ? 'rgba(46,158,79,.92)' : 'rgba(183,28,28,.94)'; ctx.beginPath(); ctx.roundRect(cx - 320, 360, 640, bh, 10); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; lines.forEach((l, i) => ctx.fillText(l, cx, 381 + i * 22));
      if (!g.fb.ok) { const r = 40 + (4.5 - g.fbT) * 30; ctx.font = `bold ${Math.min(140, r)}px sans-serif`; ctx.globalAlpha = Math.max(0, g.fbT - 3.2); ctx.fillStyle = pal.bad; ctx.fillText('✖', cx, 300); }
      else { ctx.font = 'bold 64px sans-serif'; ctx.fillStyle = '#66bb6a'; ctx.fillText('✔', cx, 300 - (1.4 - g.fbT) * 60); }
      ctx.globalAlpha = 1;
    }

    if (g.screen === 'over') {
      ctx.fillStyle = 'rgba(5,10,30,.9)'; ctx.fillRect(0, 0, W, H);
      ctx.textAlign = 'center'; ctx.fillStyle = pal.bad; ctx.font = 'bold 44px sans-serif'; ctx.fillText('Process failed', cx, 70);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 30px sans-serif'; ctx.fillText(`Points: ${g.score}`, cx, 125);
      ctx.font = '17px sans-serif'; ctx.fillStyle = '#b3c7ff'; ctx.fillText(`Answered ${g.answered} · best ${g.best}`, cx, 158);
      ctx.textAlign = 'left'; let y = 200;
      for (const m of g.mistakes.slice(-3)) {
        ctx.fillStyle = '#ffcdd2'; ctx.font = 'bold 16px sans-serif'; ctx.fillText('✖ ' + m.title, cx - 330, y); y += 22;
        ctx.fillStyle = '#c8f7d4'; ctx.font = '15px sans-serif'; ctx.fillText('Right: ' + m.good, cx - 310, y); y += 20;
        ctx.fillStyle = '#ddd'; for (const l of wrap(ctx, m.why, 640)) { ctx.fillText(l, cx - 310, y); y += 19; }
        y += 12;
      }
      ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.font = 'bold 20px sans-serif'; ctx.fillText('Press Enter to drive again', cx, H - 30);
    }
  }
  ctx.restore();
}
