// Tideglass Reef — maze generation. One bright reef chart, seeded so a seed
// always charts the same reef: recursive-backtracker corridors, a handful of
// tide gates cut through standing walls, and pearls scattered far from home.
export const COLS = 31;
export const ROWS = 21;
export const PEARLS_TOTAL = 8;
export const PEARLS_TO_OPEN = 5;
export const TIDE_PERIOD = 12; // steps between tide turns

// Small deterministic PRNG (mulberry32): same seed, same reef, every run.
export function makeRng(seed) {
  let a = seed >>> 0 || 1;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DIRS = [
  { dx: 0, dy: -1, wall: 'n', opp: 's' },
  { dx: 1, dy: 0, wall: 'e', opp: 'w' },
  { dx: 0, dy: 1, wall: 's', opp: 'n' },
  { dx: -1, dy: 0, wall: 'w', opp: 'e' },
];
export { DIRS };

function blankCell(x, y) {
  return { x, y, walls: { n: true, e: true, s: true, w: true }, seen: false, deco: 0 };
}

// Carve a perfect maze, then braid a few loops so wrong turns are a choice,
// not a death sentence, and cut tide gates through some remaining walls.
export function buildMaze(seed) {
  const rng = makeRng(seed);
  const cells = [];
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) cells.push(blankCell(x, y));
  const at = (x, y) => cells[y * COLS + x];

  const stack = [at(0, ROWS - 1)];
  stack[0].seen = true;
  while (stack.length) {
    const cur = stack[stack.length - 1];
    const options = DIRS.filter((d) => {
      const nx = cur.x + d.dx, ny = cur.y + d.dy;
      return nx >= 0 && ny >= 0 && nx < COLS && ny < ROWS && !at(nx, ny).seen;
    });
    if (!options.length) { stack.pop(); continue; }
    const d = options[Math.floor(rng() * options.length)];
    const nxt = at(cur.x + d.dx, cur.y + d.dy);
    cur.walls[d.wall] = false;
    nxt.walls[d.opp] = false;
    nxt.seen = true;
    stack.push(nxt);
  }
  for (const c of cells) { c.seen = false; c.deco = rng(); }

  // Braid: knock out ~7% of inner walls to make loops worth exploring.
  for (const c of cells) {
    for (const d of DIRS) {
      const nx = c.x + d.dx, ny = c.y + d.dy;
      if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) continue;
      if (c.walls[d.wall] && rng() < 0.07) {
        c.walls[d.wall] = false;
        at(nx, ny).walls[d.opp] = false;
      }
    }
  }

  // Tide gates: standing inner walls that open and close with the tide.
  // Half are open on even tides, half on odd, so the best route keeps moving.
  const gates = [];
  const gateKeys = new Set();
  let guard = 0;
  while (gates.length < 12 && guard++ < 4000) {
    const c = cells[Math.floor(rng() * cells.length)];
    const d = DIRS[Math.floor(rng() * DIRS.length)];
    const nx = c.x + d.dx, ny = c.y + d.dy;
    if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) continue;
    if (!c.walls[d.wall]) continue;
    const key = [c.x, c.y, nx, ny].sort().join(':') + ':' + Math.min(c.x + nx, c.y + ny);
    const pairKey = `${Math.min(c.x, nx)},${Math.min(c.y, ny)}-${Math.max(c.x, nx)},${Math.max(c.y, ny)}`;
    if (gateKeys.has(pairKey)) continue;
    gateKeys.add(pairKey);
    gates.push({ ax: c.x, ay: c.y, bx: nx, by: ny, phase: gates.length % 2 });
    void key;
  }

  const start = { x: 0, y: ROWS - 1 };
  const exit = { x: COLS - 1, y: 0 };

  // Pearls sit in far corners of the chart, spread apart from each other.
  const dist = distances(cells, gates, 0, start);
  const far = cells
    .filter((c) => dist[c.y * COLS + c.x] > 26 && !(c.x === exit.x && c.y === exit.y))
    .sort((a, b) => dist[b.y * COLS + b.x] - dist[a.y * COLS + a.x]);
  const pearls = [];
  for (const c of far) {
    if (pearls.length >= PEARLS_TOTAL) break;
    if (pearls.every((p) => Math.abs(p.x - c.x) + Math.abs(p.y - c.y) >= 7)) {
      pearls.push({ x: c.x, y: c.y, taken: false, pinged: false });
    }
  }
  let fill = 0;
  while (pearls.length < PEARLS_TOTAL && fill < far.length) {
    const c = far[fill++];
    if (!pearls.some((p) => p.x === c.x && p.y === c.y)) pearls.push({ x: c.x, y: c.y, taken: false, pinged: false });
  }

  return { cells, gates, pearls, start, exit, seed };
}

export function gateAt(gates, ax, ay, bx, by) {
  return gates.find(
    (g) => (g.ax === ax && g.ay === ay && g.bx === bx && g.by === by) ||
           (g.ax === bx && g.ay === by && g.bx === ax && g.by === ay),
  ) || null;
}

// A gate is passable when the tide phase matches its own phase.
export function gateOpen(gate, steps) {
  return Math.floor(steps / TIDE_PERIOD) % 2 === gate.phase;
}

// Can the cartographer step from (x,y) along dir at this step count?
export function canStep(maze, x, y, d, steps) {
  const nx = x + d.dx, ny = y + d.dy;
  if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) return false;
  const cell = maze.cells[y * COLS + x];
  if (!cell.walls[d.wall]) return true;
  const gate = gateAt(maze.gates, x, y, nx, ny);
  return gate !== null && gateOpen(gate, steps);
}

// BFS distances over currently-passable edges (gates read at `steps`).
export function distances(cells, gates, steps, from) {
  const maze = { cells, gates };
  const dist = new Array(COLS * ROWS).fill(-1);
  const queue = [from];
  dist[from.y * COLS + from.x] = 0;
  while (queue.length) {
    const cur = queue.shift();
    for (const d of DIRS) {
      if (!canStep(maze, cur.x, cur.y, d, steps)) continue;
      const nx = cur.x + d.dx, ny = cur.y + d.dy;
      if (dist[ny * COLS + nx] !== -1) continue;
      dist[ny * COLS + nx] = dist[cur.y * COLS + cur.x] + 1;
      queue.push({ x: nx, y: ny });
    }
  }
  return dist;
}

// Next step on a shortest route to `to`, or null when already there / cut off.
export function nextStepToward(maze, from, to, steps) {
  if (from.x === to.x && from.y === to.y) return null;
  const dist = distances(maze.cells, maze.gates, steps, to);
  let best = null;
  let bestDist = Infinity;
  for (const d of DIRS) {
    if (!canStep(maze, from.x, from.y, d, steps)) continue;
    const v = dist[(from.y + d.dy) * COLS + (from.x + d.dx)];
    if (v !== -1 && v < bestDist) { bestDist = v; best = d; }
  }
  return best;
}
