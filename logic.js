// All gameplay code. Hot-swapped: no module-level mutable state.
export function migrate(state, fromVersion) {
  state.entities ??= [];
  state.score ??= 0;
  state.time ??= 0;
  state.quiz ??= { screen: 'welcome', index: 0, order: [], picked: null, feedback: 0, streak: 0, best: 0, asked: 0, prevDown: false };
}

function shuffled(n) {
  const a = [...Array(n).keys()];
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

function buttons(state, config) {
  const { width, height } = state.view;
  const q = currentQ(state, config);
  if (!q) return [];
  const w = Math.min(520, width - 40), h = 56, gap = 12;
  const top = height * 0.42;
  return q.options.map((label, i) => ({ i, label, x: (width - w) / 2, y: top + i * (h + gap), w, h }));
}

function currentQ(state, config) {
  const qz = state.quiz;
  if (!qz.order.length || qz.order.length !== config.questions.length) return null;
  return config.questions[qz.order[qz.index % qz.order.length]];
}

export function update(state, dt, config) {
  migrate(state);
  state.time += dt;
  const qz = state.quiz;
  const p = state.input.pointer;
  const down = !!(p && p.down);
  const clicked = down && !qz.prevDown;
  qz.prevDown = down;

  if (qz.screen === 'welcome') {
    if (clicked || state.input.keys[' '] || state.input.keys.Enter) {
      qz.screen = 'quiz'; qz.order = shuffled(config.questions.length); qz.index = 0;
      state.score = 0; qz.streak = 0; qz.asked = 0; qz.picked = null;
    }
    return;
  }
  if (!currentQ(state, config)) { qz.order = shuffled(config.questions.length); qz.index = 0; }

  if (qz.picked !== null) {
    qz.feedback -= dt;
    if (qz.feedback <= 0) {
      qz.picked = null; qz.index++;
      if (qz.index >= qz.order.length) { qz.order = shuffled(config.questions.length); qz.index = 0; }
    }
    return;
  }
  if (clicked) {
    const b = buttons(state, config).find(b => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h);
    if (b) {
      qz.picked = b.i; qz.feedback = config.feedbackSeconds; qz.asked++;
      if (b.i === currentQ(state, config).answer) { state.score++; qz.streak++; qz.best = Math.max(qz.best, qz.streak); }
      else qz.streak = 0;
    }
  }
}

function wrap(ctx, text, maxW) {
  const words = text.split(' '), lines = [];
  let line = '';
  for (const w of words) {
    const t = line ? line + ' ' + w : w;
    if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t;
  }
  lines.push(line);
  return lines;
}

export function render(ctx, state, config) {
  const { width, height } = state.view;
  const c = config.colors, qz = state.quiz;
  ctx.fillStyle = c.background;
  ctx.fillRect(0, 0, width, height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (!qz || qz.screen === 'welcome') {
    ctx.fillStyle = c.text;
    ctx.font = `${config.welcome.fontSize}px sans-serif`;
    ctx.fillText(config.welcome.text, width / 2, height / 2 - 20);
    ctx.globalAlpha = 0.6 + 0.4 * Math.sin(state.time * 3);
    ctx.font = '18px sans-serif';
    ctx.fillStyle = c.accent;
    ctx.fillText(config.welcome.subtitle, width / 2, height / 2 + 40);
    ctx.globalAlpha = 1;
    return;
  }
  const q = currentQ(state, config);
  if (!q) return;

  ctx.font = '16px sans-serif';
  ctx.fillStyle = c.accent;
  ctx.fillText(`Score ${state.score}/${qz.asked}   Streak ${qz.streak}   Best ${qz.best}`, width / 2, 30);

  ctx.font = 'bold 26px sans-serif';
  ctx.fillStyle = c.text;
  const lines = wrap(ctx, q.q, Math.min(700, width - 40));
  lines.forEach((l, i) => ctx.fillText(l, width / 2, height * 0.25 + i * 34));

  const p = state.input.pointer;
  ctx.font = '20px sans-serif';
  for (const b of buttons(state, config)) {
    let fill = c.button;
    if (qz.picked !== null) {
      if (b.i === q.answer) fill = c.right;
      else if (b.i === qz.picked) fill = c.wrong;
    } else if (p && p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) fill = c.buttonHover;
    ctx.fillStyle = fill;
    ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 10); ctx.fill();
    ctx.fillStyle = c.text;
    ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2);
  }
}
