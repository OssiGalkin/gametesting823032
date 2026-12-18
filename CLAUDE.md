# Hot-swap browser game

Plain HTML + ES modules, no build step, served by GitHub Pages from `main`.

## Architecture
- `index.html`, `main.js`: boot, loop, polling, hot-swap. Stable; rarely changes.
- `state`: one plain-data object living for the whole session. Never recreated by updates. No methods or closures.
- `logic.js`: exports `update(state, dt, config)`, `render(ctx, state, config)`, optional `migrate(state, fromVersion)`. All gameplay here. No module-level mutable state (it's lost on swap).
- `config.json`: tuning values (speeds, spawn rates, colours, level data).
- Input: `state.input` holds `keys`, `pointer`, `touches` (id -> {x,y}, multitouch) and `touchMode`; all plain data, filled by main.js. Touch buttons are laid out, hit-tested and drawn in logic.js (`layout`, `touchState`), so they hot-swap.
- `version.json`: `{ "version": N }`. main.js polls it every 3 s and hot-swaps logic + config when N changes.

## Workflow rules
- After every change: bump `version.json`, commit, and push to `main`, without asking.
- Normal updates touch only `logic.js`, `config.json` and `assets/`. If a change can't be hot-swapped (touches `main.js`/`index.html`, or changes state shape in a way `migrate` can't handle), say so before pushing.
- When state shape changes, handle it in `migrate`.
- Keep changes small and the game always playable.
- Pushes go to `main` (the branch GitHub Pages serves).
