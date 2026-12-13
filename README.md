# lantern-deep-maze

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/lotus8777/lantern-deep-maze/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/lotus8777/lantern-deep-maze/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

**Lantern Deep** — twelve lantern-lit mazes for the desktop browser. You are the lantern keeper: the whole maze is always on screen, thick stone walls on deep-blue floors, your lantern throwing a warm pool of light around you. Gather every **☾ moon shard** to unlock the big green **EXIT**, spend **🗝 brass keys** on **iron doors**, slip past patrolling **👁 sentries**, ride paired **◎ portals**, keep your **lantern oil** topped up, light **🏮 checkpoints**, drop **✕ chalk marks** at junctions, and watch the **minimap fill in** everywhere you walk — breadcrumb trail and all. Every run is timed and step-counted, scored, and star-rated against par.

## How to play

- **Arrows / WASD** move, **Shift** hurries, **click or tap** any corridor to auto-walk there (on-screen pad works too).
- **Space** drops a chalk mark, **P** pauses, **M** mutes, **R** restarts the maze, **H** shows help.
- 12 mazes with hand-tuned parameters, each adding an idea: keys and doors, shards, sentries, portals, oil pressure, second checkpoints, three-door vaults. Progress and stars persist in `localStorage`.
- 3 difficulties (Cozy / Classic / Daring) trade hearts, oil burn, sentry speed and score multiplier.
- Scoring: shards 300, doors 200, keys 150, checkpoints 100, oil 50, plus clear, par-time and map-completion bonuses. A sentry catch costs +8 seconds, one heart, and a trip back to your checkpoint; empty oil ends the run.
- Sound is synthesised with WebAudio; the game is fully offline — no network, no assets, every sprite drawn in code. Keyboard focus, an aria-live status line, reduced-motion support, and icon-plus-colour coding throughout.

## Run it

```sh
node serve.ts
# then open http://localhost:8080
```

Requires Node 22+. No install, no build step. Deterministic screenshot states live at `?shot=cover|title|deep|win&seed=7` (see `shots.json`); `MAKEFUN_OUTPUT_DIR=out node main.ts` builds the make.fun dossier into `out/`.

## Layout

- `game/` — the static game (`index.html`, `src/main.js`, `src/style.css`)
- `screenshots/` — real 1280×720 captures of the shot states above
- `main.ts` / `serve.ts` — dossier builder and local static server
- `vendor/makefun-game.ts` — make.fun's dossier library, copied unmodified

Built for [make.fun](https://make.fun) — referral code: `gvm444ds`
