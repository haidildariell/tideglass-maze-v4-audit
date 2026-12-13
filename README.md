# Tideglass Reef

[![make.fun bounty](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/haidildariell/tideglass-maze-v4-audit/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/haidildariell/tideglass-maze-v4-audit/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)

A bright reef-cartographer maze game for the make.fun Best Maze Game bounty:
https://make.fun/bounty/best-maze-game-20261212-1200

You are the reef cartographer. The whole tideglass maze is on screen from the
first frame — swim it, gather **5 pearls** to wake the marked **conch exit**
(top right), and get out before your oxygen runs dry. Every run is timed and
step-counted, and the explored chart in the side panel inks in as you swim.

## How it plays

- **Tide gates** cut through standing walls and swap open/shut every 12 steps,
  so the best route keeps changing — the tide meter counts down to the turn.
- **Sonar** (Space or the button) spends 6 oxygen to ping the nearest pearl
  (or the conch once it is awake) and pins it on your chart.
- **Wrong turns cost**: backtracking burns extra air and breaks your pearl
  combo. Pearls grabbed in quick succession multiply your score and refill air.
- Keyboard (arrows / WASD), mouse (click a cell to head there, click SONAR),
  R for a fresh chart, P to pause. `?seed=N` charts a specific reef;
  `?shot=start|play|end&seed=N` stages the screenshot scenes.

## Run it

Static files, no build step, no network: serve `game/` with any static
server, or `node serve.ts` then open http://localhost:8080.
`node main.ts` hands the entry in (copies `game/` + `screenshots/` to
`/output` and writes `dossier.json`).

Source layout: `game/src/maze.js` (seeded reef generation, tide gates,
routing), `game/src/rules.js` (oxygen, combo, sonar, win/lose),
`game/src/main.js` (canvas render, HUD, explored chart, input, shot scenes).
