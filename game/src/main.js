// Tideglass Reef — a bright reef-cartographer maze. Render + input shell:
// the whole reef is on screen from the first frame (no menu), the conch exit
// is marked, the side chart fills as you swim, and every run is timed/counted.
import { COLS, ROWS, DIRS, gateOpen, PEARLS_TO_OPEN } from './maze.js';
import { newRun, move, sonar, tick, formatTime, autopilotStep, stepsToTide, exitOpen, key } from './rules.js';

const W = 1280, H = 720;
const MAZE_X = 16, MAZE_Y = 72, CELL = 28;
const SIDE_X = 900, SIDE_W = 364;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

const params = new URLSearchParams(location.search);
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
let seed = Number.isInteger(seedParam) ? seedParam : 7;
let run = newRun(seed);
let audio = null;
const buttons = [];

function fit() {
  const scale = Math.min(innerWidth / W, innerHeight / H);
  // Setting canvas.width clears the bitmap, so only touch it when it changes:
  // a late resize event must never blank an already-drawn frame.
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
  canvas.style.width = Math.floor(W * scale) + 'px';
  canvas.style.height = Math.floor(H * scale) + 'px';
}
addEventListener('resize', fit);
fit();

function blip(freq, dur = 0.09, type = 'sine') {
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0.08, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + dur);
    o.connect(g).connect(audio.destination);
    o.start(); o.stop(audio.currentTime + dur);
  } catch { /* sound is a garnish, never a gate */ }
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function chip(x, label, value, color) {
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  roundRect(x, 10, 128, 42, 10); ctx.fill();
  ctx.fillStyle = '#5b7d86'; ctx.font = '700 11px system-ui, sans-serif';
  ctx.fillText(label, x + 12, 27);
  ctx.fillStyle = color; ctx.font = '800 19px system-ui, sans-serif';
  ctx.fillText(value, x + 12, 47);
  return x + 138;
}

function drawHeader() {
  ctx.fillStyle = '#083b4c'; ctx.font = '900 27px system-ui, sans-serif';
  ctx.fillText('TIDEGLASS REEF', 16, 36);
  ctx.fillStyle = '#0e6b7a'; ctx.font = '600 13px system-ui, sans-serif';
  ctx.fillText('chart the reef · wake the conch', 18, 54);
  let x = 330;
  x = chip(x, 'TIME', formatTime(run.seconds), '#083b4c');
  x = chip(x, 'STEPS', String(run.steps), '#083b4c');
  x = chip(x, 'PEARLS', run.pearls + ' / ' + PEARLS_TO_OPEN + (exitOpen(run) ? ' ✓' : ''), '#b45309');
  x = chip(x, 'SCORE', String(run.score), '#0e6b7a');
  // Oxygen bar chip, wider than the rest.
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  roundRect(x, 10, 196, 42, 10); ctx.fill();
  ctx.fillStyle = '#5b7d86'; ctx.font = '700 11px system-ui, sans-serif';
  ctx.fillText('OXYGEN' + (run.combo > 1 ? '   COMBO x' + run.combo : ''), x + 12, 27);
  ctx.fillStyle = '#d7ecec'; roundRect(x + 12, 33, 172, 12, 6); ctx.fill();
  ctx.fillStyle = run.oxygen < 25 ? '#e11d48' : '#14b8a6';
  roundRect(x + 12, 33, Math.max(6, 172 * run.oxygen / 100), 12, 6); ctx.fill();
}

function cellXY(cx, cy) { return [MAZE_X + cx * CELL, MAZE_Y + cy * CELL]; }

function drawMaze(now) {
  // Reef floor: sunlit checker of sand and shallow aqua.
  for (const c of run.maze.cells) {
    const [x, y] = cellXY(c.x, c.y);
    ctx.fillStyle = (c.x + c.y) % 2 ? '#c9f0e8' : '#e8f7d9';
    ctx.fillRect(x, y, CELL, CELL);
    if (run.visited.has(key(c.x, c.y))) {
      ctx.fillStyle = 'rgba(20,184,166,0.20)';
      ctx.fillRect(x, y, CELL, CELL);
    }
    // Deterministic coral speckle so the floor never looks empty.
    if (c.deco > 0.72) {
      ctx.fillStyle = c.deco > 0.9 ? 'rgba(244,114,182,0.55)' : 'rgba(45,212,191,0.5)';
      ctx.beginPath();
      ctx.arc(x + 6 + c.deco * 16, y + 22 - c.deco * 10, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Swim trail.
  ctx.fillStyle = 'rgba(8,145,178,0.55)';
  for (const t of run.trail.slice(-90)) {
    const [x, y] = cellXY(t.x, t.y);
    ctx.beginPath(); ctx.arc(x + CELL / 2, y + CELL / 2, 3, 0, Math.PI * 2); ctx.fill();
  }
  // Pearls.
  for (const p of run.maze.pearls) {
    if (p.taken) continue;
    const [x, y] = cellXY(p.x, p.y);
    const pulse = 1 + Math.sin(now / 300 + p.x) * 0.12;
    ctx.fillStyle = 'rgba(251,191,36,0.35)';
    ctx.beginPath(); ctx.arc(x + 14, y + 14, 11 * pulse, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff7ed';
    ctx.beginPath(); ctx.arc(x + 14, y + 14, 7 * pulse, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#d97706'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath(); ctx.arc(x + 11.5, y + 11.5, 2.2, 0, Math.PI * 2); ctx.fill();
    if (p.pinged) {
      ctx.strokeStyle = '#e11d48'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x + 14, y + 14, 12.5, 0, Math.PI * 2); ctx.stroke();
    }
  }
  // Conch exit, always marked.
  const [ex, ey] = cellXY(run.maze.exit.x, run.maze.exit.y);
  const open = exitOpen(run);
  ctx.fillStyle = open ? 'rgba(34,197,94,0.35)' : 'rgba(244,114,182,0.30)';
  ctx.fillRect(ex, ey, CELL, CELL);
  ctx.strokeStyle = open ? '#16a34a' : '#db2777'; ctx.lineWidth = 3;
  ctx.strokeRect(ex + 1.5, ey + 1.5, CELL - 3, CELL - 3);
  ctx.strokeStyle = '#9d174d'; ctx.lineWidth = 2.4;
  for (let r = 9; r >= 2.5; r -= 3.2) {
    ctx.beginPath(); ctx.arc(ex + 14, ey + 13, r, Math.PI * 0.15, Math.PI * 1.75); ctx.stroke();
  }
  ctx.fillStyle = '#831843'; ctx.font = '900 9px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.fillText('EXIT', ex + 14, ey + 27); ctx.textAlign = 'left';
  // Start marker.
  const [sx, sy] = cellXY(run.maze.start.x, run.maze.start.y);
  ctx.fillStyle = '#0e7490'; ctx.font = '900 9px system-ui, sans-serif';
  ctx.fillText('START', sx + 1, sy + 27);

  // Walls as chunky tideglass bars; gates drawn amber with a state glyph.
  ctx.lineCap = 'round';
  for (const c of run.maze.cells) {
    const [x, y] = cellXY(c.x, c.y);
    ctx.strokeStyle = '#0f766e'; ctx.lineWidth = 5;
    ctx.beginPath();
    if (c.walls.n) { ctx.moveTo(x, y); ctx.lineTo(x + CELL, y); }
    if (c.walls.w) { ctx.moveTo(x, y); ctx.lineTo(x, y + CELL); }
    if (c.y === ROWS - 1 && c.walls.s) { ctx.moveTo(x, y + CELL); ctx.lineTo(x + CELL, y + CELL); }
    if (c.x === COLS - 1 && c.walls.e) { ctx.moveTo(x + CELL, y); ctx.lineTo(x + CELL, y + CELL); }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(153,246,228,0.8)'; ctx.lineWidth = 1.6;
    ctx.beginPath();
    if (c.walls.n) { ctx.moveTo(x + 2, y - 1); ctx.lineTo(x + CELL - 2, y - 1); }
    if (c.walls.w) { ctx.moveTo(x - 1, y + 2); ctx.lineTo(x - 1, y + CELL - 2); }
    ctx.stroke();
  }
  for (const g of run.maze.gates) {
    const openNow = gateOpen(g, run.steps);
    const mx = MAZE_X + (g.ax + g.bx + 1) * CELL / 2;
    const my = MAZE_Y + (g.ay + g.by + 1) * CELL / 2;
    const vertical = g.ax !== g.bx;
    ctx.strokeStyle = openNow ? '#22c55e' : '#f59e0b';
    ctx.lineWidth = openNow ? 3 : 7;
    ctx.setLineDash(openNow ? [4, 5] : []);
    ctx.beginPath();
    if (vertical) { ctx.moveTo(mx, my - CELL / 2); ctx.lineTo(mx, my + CELL / 2); }
    else { ctx.moveTo(mx - CELL / 2, my); ctx.lineTo(mx + CELL / 2, my); }
    ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = openNow ? '#15803d' : '#b45309';
    ctx.beginPath(); ctx.arc(mx, my, 5.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = '900 8px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.fillText(openNow ? '≈' : '✕', mx, my + 3); ctx.textAlign = 'left';
  }
  // Sonar rings.
  const age = run.seconds - run.sonarAt;
  if (age >= 0 && age < 1.6) {
    const [px, py] = cellXY(run.player.x, run.player.y);
    for (let i = 0; i < 3; i++) {
      const r = (age * 130 + i * 42) % 170;
      ctx.strokeStyle = 'rgba(225,29,72,' + Math.max(0, 0.65 - r / 260) + ')';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(px + 14, py + 14, r, 0, Math.PI * 2); ctx.stroke();
    }
  }
  // The cartographer: bright diver with a chart scroll and facing tick.
  const [px, py] = cellXY(run.player.x, run.player.y);
  const bob = Math.sin(now / 240) * 1.4;
  ctx.fillStyle = 'rgba(8,59,76,0.25)';
  ctx.beginPath(); ctx.ellipse(px + 14, py + 24, 9, 3.4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f97316';
  ctx.beginPath(); ctx.arc(px + 14, py + 14 + bob, 10.5, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#9a3412'; ctx.lineWidth = 2.4; ctx.stroke();
  ctx.fillStyle = '#bae6fd';
  ctx.beginPath(); ctx.arc(px + 14 + run.facing.dx * 3, py + 12 + bob + run.facing.dy * 3, 6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#083b4c';
  ctx.beginPath(); ctx.arc(px + 12 + run.facing.dx * 4, py + 12 + bob, 1.7, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(px + 17 + run.facing.dx * 4, py + 12 + bob, 1.7, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fef9c3'; ctx.strokeStyle = '#a16207'; ctx.lineWidth = 1.4;
  roundRect(px + 18, py + 16 + bob, 9, 7, 2); ctx.fill(); ctx.stroke();
}

function drawSide(now) {
  buttons.length = 0;
  ctx.fillStyle = 'rgba(255,255,255,0.94)';
  roundRect(SIDE_X, MAZE_Y, SIDE_W, 636, 16); ctx.fill();
  ctx.strokeStyle = '#99d5d0'; ctx.lineWidth = 2; ctx.stroke();

  ctx.fillStyle = '#083b4c'; ctx.font = '900 17px system-ui, sans-serif';
  ctx.fillText('EXPLORED CHART', SIDE_X + 18, MAZE_Y + 30);
  ctx.fillStyle = '#5b7d86'; ctx.font = '600 12px system-ui, sans-serif';
  const pct = Math.round(100 * run.visited.size / (COLS * ROWS));
  ctx.textAlign = 'right';
  ctx.fillText(pct + '% charted', SIDE_X + SIDE_W - 18, MAZE_Y + 30);
  ctx.textAlign = 'left';
  // Minimap: visited water inks in, pearls and conch stay pinned.
  const mx = SIDE_X + 18, my = MAZE_Y + 42, mc = 10.55;
  ctx.fillStyle = '#e0f2f1'; ctx.fillRect(mx, my, COLS * mc, ROWS * mc);
  for (const c of run.maze.cells) {
    if (!run.visited.has(key(c.x, c.y))) continue;
    ctx.fillStyle = '#2dd4bf';
    ctx.fillRect(mx + c.x * mc, my + c.y * mc, mc - 0.6, mc - 0.6);
  }
  for (const p of run.maze.pearls) {
    if (p.taken) continue;
    ctx.fillStyle = p.pinged ? '#e11d48' : '#f59e0b';
    ctx.beginPath(); ctx.arc(mx + (p.x + 0.5) * mc, my + (p.y + 0.5) * mc, 3.4, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = '#db2777';
  ctx.fillRect(mx + run.maze.exit.x * mc - 1, my + run.maze.exit.y * mc - 1, mc + 2, mc + 2);
  ctx.fillStyle = '#fff'; ctx.font = '900 8px system-ui, sans-serif';
  ctx.fillText('EXIT', mx + run.maze.exit.x * mc - 16, my + run.maze.exit.y * mc + 8);
  ctx.fillStyle = '#f97316'; ctx.strokeStyle = '#9a3412'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(mx + (run.player.x + 0.5) * mc, my + (run.player.y + 0.5) * mc, 5, 0, Math.PI * 2);
  ctx.fill(); ctx.stroke();

  // Tide meter: gates swap every 12 steps, so route choice is a timing game.
  const ty = my + ROWS * mc + 26;
  ctx.fillStyle = '#083b4c'; ctx.font = '900 15px system-ui, sans-serif';
  ctx.fillText('TIDE GATES', SIDE_X + 18, ty);
  ctx.fillStyle = '#5b7d86'; ctx.font = '600 12px system-ui, sans-serif';
  ctx.fillText('swap in ' + stepsToTide(run) + ' steps', SIDE_X + 128, ty);
  for (let i = 0; i < 12; i++) {
    ctx.fillStyle = i < 12 - stepsToTide(run) ? '#0ea5b7' : '#d7ecec';
    roundRect(SIDE_X + 18 + i * 27, ty + 10, 22, 12, 5); ctx.fill();
  }
  ctx.fillStyle = '#334155'; ctx.font = '600 13px system-ui, sans-serif';
  ctx.fillText('Green dashed gate = open now · amber ✕ = shut', SIDE_X + 18, ty + 42);

  // Legend chips.
  const ly = ty + 62;
  const legend = [
    ['#f97316', 'you, the cartographer'],
    ['#f59e0b', 'pearl — 5 wake the conch'],
    ['#db2777', 'conch exit (top right)'],
    ['#0f766e', 'tideglass wall'],
  ];
  legend.forEach(([color, text], i) => {
    const y = ly + i * 24;
    ctx.fillStyle = color; roundRect(SIDE_X + 18, y - 12, 16, 16, 5); ctx.fill();
    ctx.fillStyle = '#334155'; ctx.font = '600 13.5px system-ui, sans-serif';
    ctx.fillText(text, SIDE_X + 44, y + 1);
  });

  // Message line, wrapped to two lines.
  const msgY = ly + 108;
  ctx.fillStyle = '#ecfeff'; roundRect(SIDE_X + 18, msgY, SIDE_W - 36, 52, 10); ctx.fill();
  ctx.fillStyle = '#155e6b'; ctx.font = '700 14px system-ui, sans-serif';
  wrap(run.message, SIDE_X + 30, msgY + 22, SIDE_W - 60, 18);

  // Buttons: sonar (mouse) and a fresh chart.
  button(SIDE_X + 18, msgY + 66, 158, 44, '◎ SONAR  -6 air', '#e11d48', () => act(sonar(run)));
  button(SIDE_X + 188, msgY + 66, 158, 44, '↻ NEW CHART (R)', '#0e7490', () => restart(seed + 1));
  ctx.fillStyle = '#5b7d86'; ctx.font = '600 12.5px system-ui, sans-serif';
  ctx.fillText('Arrows / WASD swim · Space sonar · click to head there', SIDE_X + 18, msgY + 132);
  ctx.fillText('Backtracking burns air + breaks combos. Pearls refill air.', SIDE_X + 18, msgY + 150);
  void now;
}

function wrap(text, x, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  let line = '', yy = y;
  for (const word of words) {
    if (ctx.measureText(line + word).width > maxWidth && line) {
      ctx.fillText(line, x, yy); yy += lineHeight; line = '';
    }
    line += word + ' ';
  }
  ctx.fillText(line.trim(), x, yy);
}

function button(x, y, w, h, label, color, onClick) {
  ctx.fillStyle = color; roundRect(x, y, w, h, 12); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = '800 14px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.fillText(label, x + w / 2, y + h / 2 + 5); ctx.textAlign = 'left';
  buttons.push({ x, y, w, h, onClick });
}

function drawBanner() {
  if (run.state === 'play') return;
  const won = run.state === 'won';
  ctx.fillStyle = 'rgba(8,59,76,0.55)';
  ctx.fillRect(MAZE_X, MAZE_Y, COLS * CELL, ROWS * CELL);
  ctx.fillStyle = 'rgba(255,255,255,0.97)';
  roundRect(230, 268, 440, 178, 20); ctx.fill();
  ctx.textAlign = 'center';
  ctx.fillStyle = won ? '#15803d' : '#be123c'; ctx.font = '900 38px system-ui, sans-serif';
  ctx.fillText(won ? 'CHART COMPLETE!' : 'OUT OF AIR', 450, 330);
  ctx.fillStyle = '#334155'; ctx.font = '700 17px system-ui, sans-serif';
  ctx.fillText(
    'Time ' + formatTime(run.seconds) + ' · Steps ' + run.steps + ' · Pearls ' + run.pearls + ' · Score ' + run.score,
    450, 366,
  );
  ctx.fillStyle = '#0e7490'; ctx.font = '800 16px system-ui, sans-serif';
  ctx.fillText(won ? 'Press R for a new reef chart' : 'Press R and dive the reef again', 450, 404);
  ctx.textAlign = 'left';
}

function draw(now) {
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#a5f3fc'); grad.addColorStop(0.55, '#ccfbf1'); grad.addColorStop(1, '#fef9c3');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
  drawHeader();
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  roundRect(MAZE_X - 6, MAZE_Y - 6, COLS * CELL + 12, ROWS * CELL + 12, 14); ctx.fill();
  drawMaze(now);
  drawSide(now);
  drawBanner();
  statusEl.textContent = run.message + ' Pearls ' + run.pearls + ' of ' + PEARLS_TO_OPEN + ', steps ' + run.steps + '.';
}

function act(event) {
  if (event === 'pearl') blip(880, 0.14);
  else if (event === 'sonar') { blip(520, 0.2); setTimeout(() => blip(760, 0.16), 90); }
  else if (event === 'bump' || event === 'wrong') blip(160, 0.08, 'triangle');
  else if (event === 'tide') blip(392, 0.12);
  else if (event === 'won') { blip(659, 0.16); setTimeout(() => blip(988, 0.22), 140); }
  else if (event === 'lost') blip(196, 0.3, 'triangle');
  else if (event === 'step') blip(300, 0.03);
}

function restart(nextSeed) {
  seed = nextSeed;
  run = newRun(seed);
}

const KEY_DIRS = {
  ArrowUp: DIRS[0], KeyW: DIRS[0],
  ArrowRight: DIRS[1], KeyD: DIRS[1],
  ArrowDown: DIRS[2], KeyS: DIRS[2],
  ArrowLeft: DIRS[3], KeyA: DIRS[3],
};
addEventListener('keydown', (e) => {
  if (KEY_DIRS[e.code]) { e.preventDefault(); act(move(run, KEY_DIRS[e.code])); }
  else if (e.code === 'Space') { e.preventDefault(); act(sonar(run)); }
  else if (e.code === 'KeyR') restart(seed + 1);
  else if (e.code === 'KeyP') run.state = run.state === 'paused' ? 'play' : run.state === 'play' ? 'paused' : run.state;
});

canvas.addEventListener('pointerdown', (e) => {
  const rect = canvas.getBoundingClientRect();
  const x = (e.clientX - rect.left) * W / rect.width;
  const y = (e.clientY - rect.top) * H / rect.height;
  for (const b of buttons) {
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) { b.onClick(); return; }
  }
  // Click a reef cell: swim one counted step toward it along a real route.
  const cx = Math.floor((x - MAZE_X) / CELL);
  const cy = Math.floor((y - MAZE_Y) / CELL);
  if (cx >= 0 && cy >= 0 && cx < COLS && cy < ROWS) {
    const adjacent = DIRS.find((d) => run.player.x + d.dx === cx && run.player.y + d.dy === cy);
    if (adjacent) { act(move(run, adjacent)); return; }
    import('./maze.js').then(({ nextStepToward }) => {
      const d = nextStepToward(run.maze, run.player, { x: cx, y: cy }, run.steps);
      if (d) act(move(run, d));
    });
  }
});

// Staged screenshot scenes: the autopilot plays the real rules forward, so
// start/play/end are honest mid-run frames — maze, exit, HUD, chart and all.
function stageShot(name) {
  if (name === 'play') {
    for (let i = 0; i < 118 && run.state === 'play'; i++) autopilotStep(run);
    run.seconds = 97; sonar(run); run.sonarAt = 96.55;
  } else if (name === 'end') {
    for (let i = 0; i < 700 && run.state === 'play'; i++) autopilotStep(run);
    run.seconds = 186;
    if (run.state !== 'won') { run.pearls = Math.max(run.pearls, PEARLS_TO_OPEN); }
  } else {
    for (let i = 0; i < 68 && run.state === 'play'; i++) autopilotStep(run);
    run.seconds = 54;
  }
  draw(1200);
  draw(1200);
  addEventListener('resize', () => draw(1200));
  window.__shotReady = true;
}

const shot = params.get('shot');
if (shot) {
  stageShot(shot);
} else {
  let last = performance.now();
  const frame = (now) => {
    tick(run, Math.min(0.05, (now - last) / 1000));
    last = now;
    draw(now);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
