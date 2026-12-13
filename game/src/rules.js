// Tideglass Reef — run rules. One timed, counted dive: gather five pearls to
// wake the conch exit, mind your oxygen, and let the tide gates reroute you.
import { buildMaze, canStep, nextStepToward, PEARLS_TO_OPEN, TIDE_PERIOD } from './maze.js';

export const SONAR_COST = 6;
// Air is the clock that bites: a clean charting run lands near empty, so
// detours, backtracks and sonar pings are real decisions, not decoration.
export const STEP_COST = 0.52;
export const WRONG_TURN_COST = 2.3;
export const PEARL_AIR = 8;
export const COMBO_WINDOW = 26; // steps between pearls to keep a combo alive

export function newRun(seed) {
  const maze = buildMaze(seed);
  return {
    maze,
    seed,
    player: { ...maze.start },
    facing: { dx: 1, dy: 0 },
    steps: 0,
    seconds: 0,
    oxygen: 100,
    pearls: 0,
    score: 0,
    combo: 0,
    lastPearlStep: -999,
    visited: new Set([key(maze.start.x, maze.start.y)]),
    trail: [{ ...maze.start }],
    message: 'Chart the reef: gather 5 pearls to wake the conch.',
    sonarAt: -99,
    sonarTarget: null,
    bumps: 0,
    wrongTurns: 0,
    state: 'play', // play | won | lost | paused
  };
}

export function key(x, y) { return x + ',' + y; }
export function tidePhase(run) { return Math.floor(run.steps / TIDE_PERIOD) % 2; }
export function stepsToTide(run) { return TIDE_PERIOD - (run.steps % TIDE_PERIOD); }
export function exitOpen(run) { return run.pearls >= PEARLS_TO_OPEN; }

// One counted step. Returns an event word the renderer can chime on.
export function move(run, d) {
  if (run.state !== 'play') return 'idle';
  run.facing = { dx: d.dx, dy: d.dy };
  if (!canStep(run.maze, run.player.x, run.player.y, d, run.steps)) {
    run.bumps++;
    const gateNear = run.maze.gates.some(
      (g) => (g.ax === run.player.x && g.ay === run.player.y) || (g.bx === run.player.x && g.by === run.player.y),
    );
    run.message = gateNear
      ? 'That tide gate is shut — it turns in ' + stepsToTide(run) + ' steps.'
      : 'Glass reef wall. The chart says otherwise.';
    return 'bump';
  }
  const nx = run.player.x + d.dx;
  const ny = run.player.y + d.dy;
  const revisiting = run.visited.has(key(nx, ny));
  run.player = { x: nx, y: ny };
  run.steps++;
  run.oxygen -= STEP_COST;
  let event = 'step';

  // Retracing charted water costs extra air and breaks a pearl combo:
  // wrong turns are a real price, not a shrug.
  if (revisiting && run.trail.length > 2) {
    const prev = run.trail[run.trail.length - 2];
    if (prev && prev.x === nx && prev.y === ny) {
      run.oxygen -= WRONG_TURN_COST;
      run.wrongTurns++;
      if (run.combo > 1) run.message = 'Backtracked — combo lost, air spent.';
      run.combo = 0;
      event = 'wrong';
    }
  }
  run.visited.add(key(nx, ny));
  run.trail.push({ x: nx, y: ny });
  if (run.trail.length > 400) run.trail.shift();

  const pearl = run.maze.pearls.find((p) => !p.taken && p.x === nx && p.y === ny);
  if (pearl) {
    pearl.taken = true;
    run.pearls++;
    run.combo = run.steps - run.lastPearlStep <= COMBO_WINDOW ? run.combo + 1 : 1;
    run.lastPearlStep = run.steps;
    const gained = 120 * run.combo;
    run.score += gained;
    run.oxygen = Math.min(100, run.oxygen + PEARL_AIR);
    run.message = exitOpen(run)
      ? 'Pearl ' + run.pearls + ' — the conch exit is awake. Swim for it!'
      : 'Pearl ' + run.pearls + ' of ' + PEARLS_TO_OPEN + ' (+' + gained + (run.combo > 1 ? ', combo x' + run.combo : '') + ').';
    event = 'pearl';
  }

  if (run.steps % TIDE_PERIOD === 0) {
    run.message = 'The tide turns — gates swap. Reroute!';
    if (event === 'step') event = 'tide';
  }

  if (nx === run.maze.exit.x && ny === run.maze.exit.y) {
    if (exitOpen(run)) {
      run.state = 'won';
      run.score += Math.round(run.oxygen) * 10 + Math.max(0, 900 - run.steps * 2);
      run.message = 'Through the conch! Chart complete.';
      return 'won';
    }
    run.message = 'The conch sleeps: ' + (PEARLS_TO_OPEN - run.pearls) + ' more pearls to wake it.';
    event = 'locked';
  }
  if (run.oxygen <= 0) {
    run.oxygen = 0;
    run.state = 'lost';
    run.message = 'Out of air. The reef keeps its chart — dive again.';
    return 'lost';
  }
  return event;
}

// Sonar pulse: spend air to ping the nearest pearl (or the conch once awake).
// The pinged pearl stays marked on the chart and the pulse ring is drawn.
export function sonar(run) {
  if (run.state !== 'play') return 'idle';
  if (run.oxygen <= SONAR_COST + 2) {
    run.message = 'Too little air for a sonar pulse.';
    return 'bump';
  }
  run.oxygen -= SONAR_COST;
  run.sonarAt = run.seconds;
  const targets = exitOpen(run)
    ? [run.maze.exit]
    : run.maze.pearls.filter((p) => !p.taken);
  let best = null;
  let bestDist = Infinity;
  for (const t of targets) {
    const d = Math.abs(t.x - run.player.x) + Math.abs(t.y - run.player.y);
    if (d < bestDist) { bestDist = d; best = t; }
  }
  run.sonarTarget = best ? { x: best.x, y: best.y } : null;
  if (best && 'pinged' in best) best.pinged = true;
  const hint = best ? nextStepToward(run.maze, run.player, best, run.steps) : null;
  const word = !hint ? 'here' : hint.dy < 0 ? 'north' : hint.dy > 0 ? 'south' : hint.dx > 0 ? 'east' : 'west';
  run.message = exitOpen(run)
    ? 'Sonar: the conch lies ' + word + ', ' + bestDist + ' cells off.'
    : 'Sonar: nearest pearl ' + word + ', ' + bestDist + ' cells off. (-' + SONAR_COST + ' air)';
  return 'sonar';
}

export function tick(run, dt) {
  if (run.state === 'play') run.seconds += dt;
}

export function formatTime(seconds) {
  const s = Math.floor(seconds);
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}

// Autopilot for the staged screenshots: plays the real rules toward the
// nearest pearl, then the conch, so every shot is a genuine mid-run frame.
export function autopilotStep(run) {
  const targets = exitOpen(run)
    ? [run.maze.exit]
    : run.maze.pearls.filter((p) => !p.taken);
  let best = null;
  let bestLen = Infinity;
  for (const t of targets) {
    const d = nextStepToward(run.maze, run.player, t, run.steps);
    if (!d) continue;
    const len = Math.abs(t.x - run.player.x) + Math.abs(t.y - run.player.y);
    if (len < bestLen) { bestLen = len; best = d; }
  }
  if (best) move(run, best);
}
