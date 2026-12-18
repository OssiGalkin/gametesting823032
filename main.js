// Stable host: boot, loop, polling, hot-swap. Rarely changes.
const SAVE_KEY = 'hotswap-game-state';
const POLL_MS = 3000;
const SAVE_MS = 3000;

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const toastEl = document.getElementById('toast');

// Persistent plain-data state, never recreated by updates.
const state = loadSaved() || { player: {}, entities: [], score: 0, level: 0, time: 0, input: {}, view: {} };

const game = { version: null, logic: null, config: null, pending: null };

function loadSaved() {
  try { return JSON.parse(localStorage.getItem(SAVE_KEY)); } catch { return null; }
}
function save() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify({ ...state, _version: game.version })); } catch {}
}

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(innerWidth * dpr);
  canvas.height = Math.floor(innerHeight * dpr);
  state.view = { width: innerWidth, height: innerHeight, dpr };
}
addEventListener('resize', resize);
resize();

// Input stored as plain data in state.input.
state.input = { keys: {}, pointer: null, touches: {}, touchMode: false };
addEventListener('keydown', e => { state.input.keys[e.key] = true; });
addEventListener('keyup', e => { state.input.keys[e.key] = false; });
addEventListener('pointerdown', e => {
  state.input.pointer = { x: e.clientX, y: e.clientY, down: true };
  if (e.pointerType !== 'mouse') { state.input.touchMode = true; state.input.touches[e.pointerId] = { x: e.clientX, y: e.clientY }; }
});
addEventListener('pointermove', e => {
  if (state.input.pointer) Object.assign(state.input.pointer, { x: e.clientX, y: e.clientY });
  const t = state.input.touches[e.pointerId]; if (t) { t.x = e.clientX; t.y = e.clientY; }
});
const release = e => { if (state.input.pointer) state.input.pointer.down = false; delete state.input.touches[e.pointerId]; };
addEventListener('pointerup', release);
addEventListener('pointercancel', release);
// never leave keys/touches stuck when the page loses focus
const clearInput = () => { state.input.keys = {}; state.input.touches = {}; };
addEventListener('blur', clearInput);
document.addEventListener('visibilitychange', () => { if (document.hidden) clearInput(); });
addEventListener('contextmenu', e => e.preventDefault());

let toastTimer;
function toast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2500);
}

async function load(version) {
  const [config, logic] = await Promise.all([
    fetch(`config.json?v=${version}`, { cache: 'no-store' }).then(r => { if (!r.ok) throw new Error('config ' + r.status); return r.json(); }),
    import(`./logic.js?v=${version}`),
  ]);
  if (typeof logic.update !== 'function' || typeof logic.render !== 'function') throw new Error('logic.js missing update/render');
  return { version, config, logic };
}

async function checkVersion() {
  try {
    const r = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
    const { version } = await r.json();
    if (version === game.version || game.pending) return;
    const loaded = await load(version);
    game.pending = loaded; // applied between frames
  } catch (err) {
    console.error('[hot-swap] update failed, keeping current version', err);
  }
}

function applyPending() {
  const next = game.pending;
  game.pending = null;
  const from = game.version ?? state._version ?? null;
  try {
    if (typeof next.logic.migrate === 'function') next.logic.migrate(state, from);
  } catch (err) {
    console.error('[hot-swap] migrate failed, keeping current version', err);
    if (game.logic) return;
  }
  const first = game.logic === null;
  game.logic = next.logic;
  game.config = next.config;
  game.version = next.version;
  if (!first) toast(`updated to v${next.version}`);
}

let last = performance.now();
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  if (game.pending) applyPending();
  if (game.logic) {
    try {
      game.logic.update(state, dt, game.config);
      ctx.setTransform(state.view.dpr, 0, 0, state.view.dpr, 0, 0);
      game.logic.render(ctx, state, game.config);
    } catch (err) {
      console.error('[game] frame error', err);
    }
  }
  requestAnimationFrame(frame);
}

checkVersion().finally(() => requestAnimationFrame(frame));
setInterval(checkVersion, POLL_MS);
setInterval(save, SAVE_MS);
addEventListener('beforeunload', save);
