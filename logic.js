// All gameplay code. Hot-swapped: no module-level mutable state.
export function migrate(state, fromVersion) {
  state.entities ??= [];
  state.score ??= 0;
  state.time ??= 0;
  for (const key of ['quiz', 'balls', 'particles', 'deer', 'herd', 'wolves', 'game', 'fortT', 'fortGone']) delete state[key];
  state.player = {}; state.entities = []; state.score = 0;
}

export function update(state, dt, config) {
  state.time += dt;
}

export function render(ctx, state, config) {
  const { width, height } = state.view;
  ctx.fillStyle = config.colors.background;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = config.colors.text;
  ctx.font = `${config.welcome.fontSize}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.globalAlpha = 0.75 + 0.25 * Math.sin(state.time * 2);
  ctx.fillText(config.welcome.text, width / 2, height / 2);
  ctx.globalAlpha = 1;
}
