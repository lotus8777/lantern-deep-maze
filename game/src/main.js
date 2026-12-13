// Lantern Deep — 12 lantern-lit mazes with brass keys, iron doors, moon shards,
// sentry patrols, portal pairs, lantern oil, checkpoints, chalk marks and a
// minimap that fills as you walk. Original code, art and sound; zero network,
// every sprite drawn on canvas, every sound synthesised with WebAudio.

const $ = (id) => document.getElementById(id);
const board = $('board'), bctx = board.getContext('2d');
const mini = $('minimap'), mctx = mini.getContext('2d');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');           // deterministic screenshot states
const BASE_SEED = Number(params.get('seed') || 7) >>> 0;

/* ---------------- levels: 12 hand-tuned parameter sets ---------------- */
// cols/rows: maze size · shards: moon shards needed to unlock EXIT
// doors: iron doors (each needs a brass key) · sentries: patrolling guards
// portals: portal pairs · oil: seconds of lantern oil · par: par seconds
const LEVELS = [
  { name: 'First Light',    cols: 15, rows: 11, shards: 2, doors: 0, sentries: 0, portals: 0, oil: 150, par: 45,  braid: 6 },
  { name: 'Brass & Iron',   cols: 17, rows: 11, shards: 2, doors: 1, sentries: 0, portals: 0, oil: 160, par: 60,  braid: 7 },
  { name: 'Moonshard Row',  cols: 17, rows: 13, shards: 3, doors: 1, sentries: 0, portals: 0, oil: 170, par: 75,  braid: 8 },
  { name: 'The Watcher',    cols: 19, rows: 13, shards: 3, doors: 1, sentries: 1, portals: 0, oil: 180, par: 90,  braid: 8 },
  { name: 'Twin Portals',   cols: 19, rows: 13, shards: 3, doors: 1, sentries: 1, portals: 1, oil: 180, par: 95,  braid: 9 },
  { name: 'Oil & Ember',    cols: 21, rows: 13, shards: 4, doors: 1, sentries: 1, portals: 1, oil: 170, par: 110, braid: 9 },
  { name: 'Two Doors Deep', cols: 21, rows: 15, shards: 4, doors: 2, sentries: 1, portals: 1, oil: 200, par: 125, braid: 10 },
  { name: 'Sentry Cross',   cols: 23, rows: 15, shards: 4, doors: 2, sentries: 2, portals: 1, oil: 210, par: 140, braid: 10 },
  { name: 'The Long Dark',  cols: 23, rows: 15, shards: 5, doors: 2, sentries: 2, portals: 2, oil: 200, par: 155, braid: 11 },
  { name: 'Chalk Labyrinth',cols: 25, rows: 15, shards: 5, doors: 2, sentries: 2, portals: 2, oil: 220, par: 170, braid: 12 },
  { name: 'Ember Vault',    cols: 25, rows: 17, shards: 6, doors: 3, sentries: 3, portals: 2, oil: 240, par: 195, braid: 12 },
  { name: 'The Deep Gate',  cols: 27, rows: 17, shards: 6, doors: 3, sentries: 3, portals: 2, oil: 260, par: 220, braid: 13 },
];
const DIFFS = {
  cozy:    { label: 'Cozy',    oilMul: 1.5, sentrySpeed: 1.15, hearts: 5, scoreMul: 1 },
  classic: { label: 'Classic', oilMul: 1.0, sentrySpeed: 1.7,  hearts: 3, scoreMul: 1.5 },
  daring:  { label: 'Daring',  oilMul: 0.72, sentrySpeed: 2.35, hearts: 2, scoreMul: 2.2 },
};

/* ---------------- tiny utilities ---------------- */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const key2 = (x, y) => x + ',' + y;
const fmtTime = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/* ---------------- sound: WebAudio synthesis only ---------------- */
let audioCtx = null, muted = false;
function ensureAudio() {
  if (!audioCtx) { try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch { audioCtx = null; } }
  if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
}
function tone(freq, dur = 0.12, type = 'sine', vol = 0.16, slideTo = null, delay = 0) {
  if (muted || !audioCtx) return;
  const t0 = audioCtx.currentTime + delay;
  const osc = audioCtx.createOscillator(), gain = audioCtx.createGain();
  osc.type = type; osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(audioCtx.destination);
  osc.start(t0); osc.stop(t0 + dur + 0.02);
}
const sfx = {
  step:   () => tone(190 + Math.random() * 40, 0.045, 'triangle', 0.035),
  bump:   () => tone(95, 0.09, 'square', 0.05),
  shard:  () => { tone(1318, 0.14, 'sine', 0.15); tone(1975, 0.2, 'sine', 0.11, null, 0.07); },
  key:    () => { tone(880, 0.1, 'triangle', 0.16); tone(1174, 0.16, 'triangle', 0.16, null, 0.08); },
  door:   () => tone(140, 0.35, 'sawtooth', 0.09, 70),
  portal: () => tone(320, 0.32, 'sine', 0.16, 1280),
  oil:    () => tone(520, 0.18, 'sine', 0.13, 780),
  check:  () => { tone(659, 0.14, 'sine', 0.14); tone(988, 0.22, 'sine', 0.12, null, 0.09); },
  caught: () => tone(392, 0.4, 'sawtooth', 0.12, 130),
  chalk:  () => tone(2400, 0.05, 'square', 0.03),
  click:  () => tone(700, 0.06, 'triangle', 0.1),
  win:    () => [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 0.26, 'triangle', 0.16, null, i * 0.11)),
  lose:   () => [392, 330, 262, 196].forEach((f, i) => tone(f, 0.3, 'triangle', 0.14, null, i * 0.14)),
};

/* ---------------- maze generation ---------------- */
// Cell grid; walls[x][y] = {n,e,s,w} booleans. Recursive backtracker + braid
// (a few walls knocked out so the maze has loops worth chalk-marking).
function genMaze(cols, rows, braid, rng) {
  const walls = Array.from({ length: cols }, () =>
    Array.from({ length: rows }, () => ({ n: true, e: true, s: true, w: true, seen: false })));
  const stack = [[0, 0]]; walls[0][0].seen = true;
  const DIRS = [[0, -1, 'n', 's'], [1, 0, 'e', 'w'], [0, 1, 's', 'n'], [-1, 0, 'w', 'e']];
  while (stack.length) {
    const [x, y] = stack[stack.length - 1];
    const opts = DIRS.filter(([dx, dy]) => {
      const nx = x + dx, ny = y + dy;
      return nx >= 0 && ny >= 0 && nx < cols && ny < rows && !walls[nx][ny].seen;
    });
    if (!opts.length) { stack.pop(); continue; }
    const [dx, dy, here, there] = opts[Math.floor(rng() * opts.length)];
    walls[x][y][here] = false; walls[x + dx][y + dy][there] = false;
    walls[x + dx][y + dy].seen = true;
    stack.push([x + dx, y + dy]);
  }
  for (let i = 0; i < braid; i++) {
    const x = Math.floor(rng() * cols), y = Math.floor(rng() * rows);
    const [dx, dy, here, there] = DIRS[Math.floor(rng() * 4)];
    const nx = x + dx, ny = y + dy;
    if (nx >= 0 && ny >= 0 && nx < cols && ny < rows) { walls[x][y][here] = false; walls[nx][ny][there] = false; }
  }
  return walls;
}
function neighbours(walls, cols, rows, x, y) {
  const w = walls[x][y], out = [];
  if (!w.n && y > 0) out.push([x, y - 1]);
  if (!w.s && y < rows - 1) out.push([x, y + 1]);
  if (!w.w && x > 0) out.push([x - 1, y]);
  if (!w.e && x < cols - 1) out.push([x + 1, y]);
  return out;
}
// BFS distances + parents; `blocked` is a Set of "x,y" cells that cannot be entered.
function bfs(walls, cols, rows, sx, sy, blocked = new Set()) {
  const dist = new Map([[key2(sx, sy), 0]]), parent = new Map();
  const queue = [[sx, sy]];
  while (queue.length) {
    const [x, y] = queue.shift();
    for (const [nx, ny] of neighbours(walls, cols, rows, x, y)) {
      const k = key2(nx, ny);
      if (!dist.has(k) && !blocked.has(k)) {
        dist.set(k, dist.get(key2(x, y)) + 1);
        parent.set(k, [x, y]);
        queue.push([nx, ny]);
      }
    }
  }
  return { dist, parent };
}
function pathTo(parent, sx, sy, tx, ty) {
  const path = [[tx, ty]]; let cur = [tx, ty];
  while (!(cur[0] === sx && cur[1] === sy)) {
    cur = parent.get(key2(cur[0], cur[1]));
    if (!cur) return null;
    path.push(cur);
  }
  return path.reverse();
}

/* ---------------- game state ---------------- */
let difficulty = localStorage.getItem('lantern-deep-diff') || 'classic';
if (!DIFFS[difficulty]) difficulty = 'classic';
let unlocked = SHOT ? 12 : clamp(Number(localStorage.getItem('lantern-deep-unlocked') || 1), 1, 12);
let stars = {};
try { stars = JSON.parse(localStorage.getItem('lantern-deep-stars') || '{}'); } catch { stars = {}; }

let G = null; // current run
function newRun(levelIdx) {
  const L = LEVELS[levelIdx], diff = DIFFS[difficulty];
  for (let attempt = 0; attempt < 60; attempt++) {
    const rng = mulberry32(BASE_SEED * 100003 + levelIdx * 7919 + attempt * 104729);
    const walls = genMaze(L.cols, L.rows, L.braid, rng);
    const start = [0, L.rows - 1];
    const { dist, parent } = bfs(walls, L.cols, L.rows, start[0], start[1]);
    // EXIT = farthest cell from start
    let exit = start, best = -1;
    for (const [k, d] of dist) if (d > best) { best = d; exit = k.split(',').map(Number); }
    const solution = pathTo(parent, start[0], start[1], exit[0], exit[1]);
    const used = new Set([key2(...start), key2(...exit)]);
    const pickFar = (minDist, pool) => {
      const cands = [...dist.entries()]
        .filter(([k, d]) => d >= minDist && !used.has(k) && (!pool || pool.has(k)))
        .sort((a, b) => b[1] - a[1]);
      if (!cands.length) return null;
      const top = cands.slice(0, Math.max(3, cands.length >> 2));
      const k = top[Math.floor(rng() * top.length)][0];
      used.add(k); return k.split(',').map(Number);
    };
    // Iron doors sit on the solution path; their keys must be reachable
    // without passing any door, so the level is always solvable in order.
    const doors = [], keys = [];
    let ok = true;
    for (let i = 0; i < L.doors; i++) {
      const at = solution[Math.floor(solution.length * (0.45 + 0.18 * i))];
      if (!at || used.has(key2(...at))) { ok = false; break; }
      doors.push({ x: at[0], y: at[1], open: false }); used.add(key2(...at));
    }
    if (!ok) continue;
    const doorCells = new Set(doors.map((d) => key2(d.x, d.y)));
    const reachNoDoor = bfs(walls, L.cols, L.rows, start[0], start[1], doorCells).dist;
    for (let i = 0; i < L.doors; i++) {
      const k = pickFar(4, new Set(reachNoDoor.keys()));
      if (!k) { ok = false; break; }
      keys.push({ x: k[0], y: k[1], taken: false });
    }
    if (!ok) continue;
    // one spare key hides deep, so a door never soft-locks a curious player
    if (L.doors > 0) { const k = pickFar(Math.floor(best * 0.5)); if (k) keys.push({ x: k[0], y: k[1], taken: false }); }
    const shards = [];
    for (let i = 0; i < L.shards; i++) {
      const s = pickFar(Math.floor(best * (0.25 + 0.12 * i)));
      if (!s) { ok = false; break; }
      shards.push({ x: s[0], y: s[1], taken: false });
    }
    if (!ok) continue;
    const oils = [];
    for (let i = 0; i < 2 + Math.floor(levelIdx / 4); i++) {
      const o = pickFar(6); if (o) oils.push({ x: o[0], y: o[1], taken: false });
    }
    const portals = [];
    for (let i = 0; i < L.portals; i++) {
      const a = pickFar(Math.floor(best * 0.3)), b = pickFar(Math.floor(best * 0.55));
      if (a && b) portals.push([{ x: a[0], y: a[1] }, { x: b[0], y: b[1] }]);
    }
    const checkpointAt = solution[Math.floor(solution.length * 0.5)];
    const checkpoints = [{ x: checkpointAt[0], y: checkpointAt[1], lit: false }];
    if (levelIdx >= 6) {
      const c2 = solution[Math.floor(solution.length * 0.78)];
      if (c2 && !used.has(key2(...c2))) checkpoints.push({ x: c2[0], y: c2[1], lit: false });
    }
    // Sentries patrol a random-walk loop of corridors, ping-ponging.
    const sentries = [];
    for (let i = 0; i < L.sentries; i++) {
      const home = pickFar(Math.floor(best * 0.35));
      if (!home) break;
      const route = [home]; let cur = home, prev = null;
      for (let s = 0; s < 9; s++) {
        const opts = neighbours(walls, L.cols, L.rows, cur[0], cur[1])
          .filter(([x, y]) => !doorCells.has(key2(x, y)) && !(prev && x === prev[0] && y === prev[1]));
        if (!opts.length) break;
        prev = cur; cur = opts[Math.floor(rng() * opts.length)]; route.push(cur);
      }
      sentries.push({ route, seg: 0, t: rng() * 0.9, dir: 1, x: home[0], y: home[1] });
    }
    G = {
      levelIdx, L, walls, start, exit, solution, doors, keys, shards, oils, portals,
      checkpoints, sentries,
      px: start[0], py: start[1], rx: start[0], ry: start[1], facing: 1,
      respawn: [...start], keyCount: 0, shardCount: 0,
      hearts: diff.hearts, oil: L.oil * diff.oilMul, oilMax: L.oil * diff.oilMul,
      time: 0, steps: 0, catches: 0, score: 0,
      visited: new Set([key2(...start)]), chalk: new Set(),
      queue: [], moving: null, portalCooldown: 0, invuln: 0,
      mode: 'title', started: false, exitWarned: 0,
    };
    markSeen(start[0], start[1]);
    return G;
  }
  throw new Error('could not generate a solvable maze');
}
function markSeen(x, y) {
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const nx = x + dx, ny = y + dy;
    if (nx >= 0 && ny >= 0 && nx < G.L.cols && ny < G.L.rows) G.visited.add(key2(nx, ny));
  }
}

/* ---------------- movement & rules ---------------- */
const doorAt = (x, y) => G.doors.find((d) => d.x === x && d.y === y && !d.open);
function canEnter(x, y) {
  if (x < 0 || y < 0 || x >= G.L.cols || y >= G.L.rows) return false;
  const w = G.walls[G.px][G.py], dx = x - G.px, dy = y - G.py;
  if (dx === 1 && w.e) return false;
  if (dx === -1 && w.w) return false;
  if (dy === 1 && w.s) return false;
  if (dy === -1 && w.n) return false;
  return true;
}
let toastTimer = 0;
function toast(msg) {
  const el = $('toast'); el.textContent = msg; el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2100);
  $('live').textContent = msg;
}
function tryStep(dx, dy) {
  if (!G || G.mode !== 'play' || G.moving) return false;
  const nx = G.px + dx, ny = G.py + dy;
  if (!canEnter(nx, ny)) { sfx.bump(); return false; }
  const door = doorAt(nx, ny);
  if (door) {
    if (G.keyCount <= 0) { toast('🔒 Iron door — find a brass key 🗝'); sfx.bump(); return false; }
    G.keyCount--; door.open = true; G.score += 200;
    toast('🗝 Iron door unlocked!'); sfx.door(); updateHud();
  }
  G.facing = dx !== 0 ? dx : G.facing;
  G.moving = { fx: G.px, fy: G.py, tx: nx, ty: ny, t: 0, dur: reducedMotion ? 0.001 : (hurry ? 0.085 : 0.13) };
  G.px = nx; G.py = ny; G.steps++; G.started = true;
  sfx.step();
  return true;
}
function arrive() {
  const { px: x, py: y } = G;
  markSeen(x, y);
  for (const k of G.keys) if (!k.taken && k.x === x && k.y === y) {
    k.taken = true; G.keyCount++; G.score += 150;
    toast('🗝 Brass key! (' + G.keyCount + ' held)'); sfx.key();
  }
  for (const s of G.shards) if (!s.taken && s.x === x && s.y === y) {
    s.taken = true; G.shardCount++; G.score += 300;
    toast('☾ Moon shard ' + G.shardCount + ' of ' + G.L.shards + (G.shardCount >= G.L.shards ? ' — EXIT unlocked!' : ''));
    sfx.shard();
  }
  for (const o of G.oils) if (!o.taken && o.x === x && o.y === y) {
    o.taken = true; G.oil = Math.min(G.oilMax, G.oil + G.oilMax * 0.45); G.score += 50;
    toast('🛢 Lantern oil refilled'); sfx.oil();
  }
  for (const c of G.checkpoints) if (!c.lit && c.x === x && c.y === y) {
    c.lit = true; G.respawn = [x, y]; G.score += 100;
    toast('🏮 Checkpoint lit — sentries send you here'); sfx.check();
  }
  if (G.portalCooldown <= 0) {
    for (const [a, b] of G.portals) {
      const other = (a.x === x && a.y === y) ? b : (b.x === x && b.y === y) ? a : null;
      if (other) {
        G.px = other.x; G.py = other.y; G.rx = other.x; G.ry = other.y;
        G.portalCooldown = 1.2; G.queue = []; markSeen(other.x, other.y);
        toast('◎ Portal!'); sfx.portal();
        break;
      }
    }
  }
  if (x === G.exit[0] && y === G.exit[1]) {
    if (G.shardCount >= G.L.shards) { completeLevel(); return; }
    if (performance.now() - G.exitWarned > 2500) {
      G.exitWarned = performance.now();
      toast('🔒 EXIT needs ' + (G.L.shards - G.shardCount) + ' more moon shard' + (G.L.shards - G.shardCount > 1 ? 's' : '') + ' ☾');
      sfx.bump();
    }
  }
  updateHud();
}
function caught() {
  G.catches++; G.hearts--; G.time += 8;
  sfx.caught();
  if (G.hearts <= 0) { gameOver('The sentries caught you one time too many.'); return; }
  G.px = G.respawn[0]; G.py = G.respawn[1]; G.rx = G.px; G.ry = G.py;
  G.queue = []; G.moving = null; G.invuln = 2.5;
  toast('👁 Caught! Back to the checkpoint (+8s, ♥ ' + G.hearts + ' left)');
  updateHud();
}
function gameOver(reason) {
  G.mode = 'over'; sfx.lose();
  showOverlay({
    title: 'The lantern goes out',
    sub: reason,
    body: '<div class="center">Level ' + (G.levelIdx + 1) + ' · ' + G.L.name + '<br>Time ' + fmtTime(G.time) +
      ' · Steps ' + G.steps + ' · Shards ' + G.shardCount + '/' + G.L.shards + '</div>',
    actions: [
      { label: '↺ Try this maze again', primary: true, fn: () => startLevel(G.levelIdx) },
      { label: '☰ Level select', fn: showTitle },
    ],
  });
}
function completeLevel() {
  G.mode = 'done';
  const diff = DIFFS[difficulty];
  const timeBonus = Math.max(0, Math.round((G.L.par * 1.6 - G.time) * 8));
  const mapPct = Math.round(100 * G.visited.size / (G.L.cols * G.L.rows));
  const mapBonus = mapPct * 4;
  const clearBonus = 500;
  const total = Math.round((G.score + clearBonus + timeBonus + mapBonus) * diff.scoreMul);
  const starCount = G.time <= G.L.par && G.catches === 0 ? 3 : (G.time <= G.L.par * 1.7 ? 2 : 1);
  const prev = stars[G.levelIdx + 1] || 0;
  if (starCount > prev) stars[G.levelIdx + 1] = starCount;
  unlocked = Math.max(unlocked, Math.min(12, G.levelIdx + 2));
  localStorage.setItem('lantern-deep-unlocked', String(unlocked));
  localStorage.setItem('lantern-deep-stars', JSON.stringify(stars));
  sfx.win();
  const last = G.levelIdx === 11;
  const totalStars = Object.values(stars).reduce((a, b) => a + b, 0);
  showOverlay({
    title: last ? '🏆 The Deep Gate opens!' : '✦ Maze cleared!',
    sub: 'Level ' + (G.levelIdx + 1) + ' · ' + G.L.name + (last
      ? ' — you carried the lantern through all 12 mazes. Total stars: ' + totalStars + '/36.'
      : ' — the lantern burns on.'),
    body: '<div class="stars">' + '★'.repeat(starCount) + '<span class="off">' + '★'.repeat(3 - starCount) + '</span></div>' +
      '<table>' +
      '<tr><td>⏱ Time (par ' + fmtTime(G.L.par) + ')</td><td>' + fmtTime(G.time) + '</td></tr>' +
      '<tr><td>👣 Steps</td><td>' + G.steps + '</td></tr>' +
      '<tr><td>☾ Moon shards · 🗝 doors</td><td>' + G.shardCount + '/' + G.L.shards + ' · ' + G.doors.filter((d) => d.open).length + '/' + G.doors.length + '</td></tr>' +
      '<tr><td>🗺 Map charted</td><td>' + mapPct + '%</td></tr>' +
      '<tr><td>Pickups &amp; doors</td><td>' + G.score + '</td></tr>' +
      '<tr><td>Clear + time + map bonus</td><td>' + (clearBonus + timeBonus + mapBonus) + '</td></tr>' +
      '<tr><td><b>Score (' + diff.label + ' ×' + diff.scoreMul + ')</b></td><td><b>' + total.toLocaleString() + '</b></td></tr>' +
      '</table>',
    actions: last
      ? [{ label: '☰ Level select', primary: true, fn: showTitle },
         { label: '↺ Replay final maze', fn: () => startLevel(11) }]
      : [{ label: '▶ Next maze: ' + LEVELS[G.levelIdx + 1].name, primary: true, fn: () => startLevel(G.levelIdx + 1) },
         { label: '↺ Replay', fn: () => startLevel(G.levelIdx) },
         { label: '☰ Levels', fn: showTitle }],
  });
  $('live').textContent = 'Maze cleared. ' + starCount + ' stars. Score ' + total + '.';
}

/* ---------------- update loop ---------------- */
let hurry = false, heldDir = null, lastTs = 0;
function update(dt) {
  if (!G || G.mode !== 'play') return;
  if (G.started) {
    G.time += dt;
    G.oil -= dt;
    if (G.oil <= 0) { G.oil = 0; gameOver('Your lantern oil ran dry in the dark. Grab oil flasks 🛢 along the way.'); return; }
  }
  G.portalCooldown = Math.max(0, G.portalCooldown - dt);
  G.invuln = Math.max(0, G.invuln - dt);
  // sentries patrol
  const speed = DIFFS[difficulty].sentrySpeed;
  for (const s of G.sentries) {
    if (s.route.length < 2) continue;
    if (!SHOT) s.t += dt * speed; // staged screenshots hold sentries still
    while (s.t >= 1) {
      s.t -= 1; s.seg += s.dir;
      if (s.seg >= s.route.length - 1) { s.seg = s.route.length - 1; s.dir = -1; }
      if (s.seg <= 0) { s.seg = 0; s.dir = 1; }
    }
    const a = s.route[s.seg], b = s.route[s.seg + s.dir] || a;
    s.x = a[0] + (b[0] - a[0]) * s.t;
    s.y = a[1] + (b[1] - a[1]) * s.t;
    if (G.invuln <= 0 && G.started && Math.abs(s.x - G.rx) < 0.45 && Math.abs(s.y - G.ry) < 0.45) {
      caught(); return;
    }
  }
  // player tween, then queued / held steps
  if (G.moving) {
    const m = G.moving; m.t += dt / m.dur;
    const e = m.t >= 1 ? 1 : m.t;
    G.rx = m.fx + (m.tx - m.fx) * e;
    G.ry = m.fy + (m.ty - m.fy) * e;
    if (m.t >= 1) { G.moving = null; G.rx = G.px; G.ry = G.py; arrive(); }
  }
  if (!G.moving && G.mode === 'play') {
    if (G.queue.length) {
      const [nx, ny] = G.queue[0];
      if (Math.abs(nx - G.px) + Math.abs(ny - G.py) === 1) {
        if (tryStep(nx - G.px, ny - G.py)) G.queue.shift(); else G.queue = [];
      } else G.queue.shift();
    } else if (heldDir) tryStep(heldDir[0], heldDir[1]);
  }
  updateHud();
}
function frame(ts) {
  const dt = Math.min(0.05, (ts - lastTs) / 1000 || 0.016);
  lastTs = ts;
  update(dt);
  draw();
  requestAnimationFrame(frame);
}

/* ---------------- rendering ---------------- */
function geom() {
  const pad = 16;
  const cell = Math.min((board.width - pad * 2) / G.L.cols, (board.height - pad * 2) / G.L.rows);
  return {
    cell,
    ox: (board.width - cell * G.L.cols) / 2,
    oy: (board.height - cell * G.L.rows) / 2,
  };
}
const hash2 = (x, y) => { let h = (x * 374761393 + y * 668265263) ^ 0x5bf03635; h = Math.imul(h ^ (h >> 13), 1274126177); return ((h ^ (h >> 16)) >>> 0) / 4294967296; };

function draw() {
  if (!G) return;
  const { cell, ox, oy } = geom();
  const cx = (x) => ox + (x + 0.5) * cell, cy = (y) => oy + (y + 0.5) * cell;
  const t = performance.now() / 1000;
  // backdrop: deep blue night, never black
  const bg = bctx.createRadialGradient(board.width * 0.42, board.height * 0.45, 120, board.width / 2, board.height / 2, 720);
  bg.addColorStop(0, '#27435f'); bg.addColorStop(1, '#152636');
  bctx.fillStyle = bg; bctx.fillRect(0, 0, board.width, board.height);
  // floor tiles
  for (let x = 0; x < G.L.cols; x++) for (let y = 0; y < G.L.rows; y++) {
    bctx.fillStyle = (x + y) % 2 ? '#223a50' : '#1d3348';
    bctx.fillRect(ox + x * cell, oy + y * cell, cell + 0.5, cell + 0.5);
    if (hash2(x, y) > 0.72) { // stone speckle
      bctx.fillStyle = 'rgba(160,195,225,0.13)';
      bctx.beginPath();
      bctx.arc(ox + (x + 0.25 + hash2(y, x) * 0.5) * cell, oy + (y + 0.3 + hash2(x + 9, y) * 0.4) * cell, cell * 0.045, 0, 7);
      bctx.fill();
    }
  }
  // breadcrumb trail of where you have walked
  bctx.fillStyle = 'rgba(255,205,110,0.5)';
  for (const k of G.visited) {
    const [x, y] = k.split(',').map(Number);
    bctx.beginPath(); bctx.arc(cx(x), cy(y), Math.max(2, cell * 0.07), 0, 7); bctx.fill();
  }
  // chalk marks
  bctx.strokeStyle = 'rgba(255,255,255,0.92)'; bctx.lineWidth = Math.max(2.5, cell * 0.09); bctx.lineCap = 'round';
  for (const k of G.chalk) {
    const [x, y] = k.split(',').map(Number), r = cell * 0.24;
    bctx.beginPath();
    bctx.moveTo(cx(x) - r, cy(y) - r); bctx.lineTo(cx(x) + r, cy(y) + r);
    bctx.moveTo(cx(x) + r, cy(y) - r); bctx.lineTo(cx(x) - r, cy(y) + r);
    bctx.stroke();
  }
  drawExit(cx, cy, cell, t);
  for (const c of G.checkpoints) drawCheckpoint(cx(c.x), cy(c.y), cell, c.lit, t);
  for (const [a, b] of G.portals) { drawPortal(cx(a.x), cy(a.y), cell, t, '#b78bff'); drawPortal(cx(b.x), cy(b.y), cell, -t, '#5fd4ff'); }
  for (const o of G.oils) if (!o.taken) drawOil(cx(o.x), cy(o.y), cell);
  for (const s of G.shards) if (!s.taken) drawShard(cx(s.x), cy(s.y), cell, t);
  for (const k of G.keys) if (!k.taken) drawKey(cx(k.x), cy(k.y), cell, t);
  for (const d of G.doors) if (!d.open) drawDoor(cx(d.x), cy(d.y), cell);
  drawWalls(ox, oy, cell);
  for (const s of G.sentries) drawSentry(cx(s.x), cy(s.y), cell, t);
  drawKeeper(cx(G.rx), cy(G.ry), cell * 1.1, t);
  // lantern glow: warm light around the keeper, whole maze stays readable
  const oilFrac = G.oil / G.oilMax;
  const glowR = cell * (2.6 + 2.2 * oilFrac) * (reducedMotion ? 1 : 1 + Math.sin(t * 7) * 0.02);
  const glow = bctx.createRadialGradient(cx(G.rx), cy(G.ry), cell * 0.2, cx(G.rx), cy(G.ry), glowR);
  glow.addColorStop(0, 'rgba(255,205,110,0.42)');
  glow.addColorStop(0.55, 'rgba(255,170,70,0.16)');
  glow.addColorStop(1, 'rgba(255,150,50,0)');
  bctx.globalCompositeOperation = 'lighter';
  bctx.fillStyle = glow;
  bctx.beginPath(); bctx.arc(cx(G.rx), cy(G.ry), glowR, 0, 7); bctx.fill();
  bctx.globalCompositeOperation = 'source-over';
  drawMinimap();
}
function drawWalls(ox, oy, cell) {
  const thick = Math.max(7, cell * 0.3);
  const segs = [];
  for (let x = 0; x < G.L.cols; x++) for (let y = 0; y < G.L.rows; y++) {
    const w = G.walls[x][y], x0 = ox + x * cell, y0 = oy + y * cell;
    if (w.n) segs.push([x0, y0, x0 + cell, y0]);
    if (w.w) segs.push([x0, y0, x0, y0 + cell]);
    if (x === G.L.cols - 1 && w.e) segs.push([x0 + cell, y0, x0 + cell, y0 + cell]);
    if (y === G.L.rows - 1 && w.s) segs.push([x0, y0 + cell, x0 + cell, y0 + cell]);
  }
  const stroke = (style, width, dy = 0) => {
    bctx.strokeStyle = style; bctx.lineWidth = width; bctx.lineCap = 'round';
    bctx.beginPath();
    for (const [x1, y1, x2, y2] of segs) { bctx.moveTo(x1, y1 + dy); bctx.lineTo(x2, y2 + dy); }
    bctx.stroke();
  };
  stroke('rgba(6,12,20,0.55)', thick + 5, 3);      // drop shadow
  stroke('#6f97ba', thick);                        // stone body
  stroke('#a8c8e4', Math.max(2.5, thick * 0.34), -thick * 0.2); // lit top edge
}
function drawExit(cx, cy, cell, t) {
  const [ex, ey] = G.exit, x = cx(ex), y = cy(ey);
  const unlockedExit = G.shardCount >= G.L.shards;
  const pulse = reducedMotion ? 0 : Math.sin(t * 3.2) * 0.05;
  const w = cell * (0.92 + pulse), h = cell * 1.04;
  // halo
  const halo = bctx.createRadialGradient(x, y, 4, x, y, cell * 1.5);
  halo.addColorStop(0, unlockedExit ? 'rgba(80,255,160,0.5)' : 'rgba(255,196,77,0.38)');
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  bctx.fillStyle = halo; bctx.beginPath(); bctx.arc(x, y, cell * 1.5, 0, 7); bctx.fill();
  // arch door
  bctx.fillStyle = unlockedExit ? '#1d7a46' : '#7a5a1d';
  bctx.strokeStyle = unlockedExit ? '#7dffb0' : '#ffc44d'; bctx.lineWidth = Math.max(3, cell * 0.1);
  bctx.beginPath();
  bctx.moveTo(x - w / 2, y + h / 2);
  bctx.lineTo(x - w / 2, y - h * 0.08);
  bctx.quadraticCurveTo(x, y - h * 0.72, x + w / 2, y - h * 0.08);
  bctx.lineTo(x + w / 2, y + h / 2);
  bctx.closePath(); bctx.fill(); bctx.stroke();
  bctx.strokeStyle = 'rgba(0,0,0,0.35)'; bctx.lineWidth = Math.max(2, cell * 0.05);
  bctx.beginPath(); bctx.moveTo(x, y - h * 0.34); bctx.lineTo(x, y + h / 2); bctx.stroke();
  // EXIT sign — big, high contrast, readable in a thumbnail
  const fs = Math.max(15, cell * 0.52);
  bctx.font = '900 ' + fs + 'px "Segoe UI", system-ui, sans-serif';
  bctx.textAlign = 'center'; bctx.textBaseline = 'middle';
  const label = unlockedExit ? 'EXIT ➜' : 'EXIT 🔒';
  const tw = bctx.measureText(label).width + 16;
  // keep the sign fully on the board: flip below the arch near the top edge
  let ly = y - h * 0.62 - fs * 0.55;
  if (ly - fs * 0.72 < 4) ly = y + h * 0.66 + fs * 0.55;
  const lx = clamp(x, tw / 2 + 5, board.width - tw / 2 - 5);
  bctx.fillStyle = unlockedExit ? '#0d5c30' : '#5c430d';
  bctx.strokeStyle = unlockedExit ? '#7dffb0' : '#ffc44d'; bctx.lineWidth = 2.5;
  bctx.beginPath(); bctx.roundRect(lx - tw / 2, ly - fs * 0.72, tw, fs * 1.44, 8); bctx.fill(); bctx.stroke();
  bctx.fillStyle = '#ffffff';
  bctx.fillText(label, lx, ly + 1);
}
function drawKeeper(x, y, cell, t) {
  const s = cell, bob = reducedMotion || !G.moving ? 0 : Math.sin(t * 18) * s * 0.03;
  const blink = G.invuln > 0 && Math.floor(t * 8) % 2 === 0;
  bctx.save();
  if (blink) bctx.globalAlpha = 0.45;
  // shadow
  bctx.fillStyle = 'rgba(0,0,0,0.4)';
  bctx.beginPath(); bctx.ellipse(x, y + s * 0.42, s * 0.3, s * 0.11, 0, 0, 7); bctx.fill();
  // cloak
  const grad = bctx.createLinearGradient(x, y - s * 0.5, x, y + s * 0.45);
  grad.addColorStop(0, '#e85d3d'); grad.addColorStop(1, '#b23a20');
  bctx.fillStyle = grad; bctx.strokeStyle = '#6e2110'; bctx.lineWidth = Math.max(2, s * 0.05);
  bctx.beginPath();
  bctx.moveTo(x, y - s * 0.52 + bob);
  bctx.quadraticCurveTo(x + s * 0.4, y - s * 0.1 + bob, x + s * 0.34, y + s * 0.44);
  bctx.quadraticCurveTo(x, y + s * 0.32, x - s * 0.34, y + s * 0.44);
  bctx.quadraticCurveTo(x - s * 0.4, y - s * 0.1 + bob, x, y - s * 0.52 + bob);
  bctx.fill(); bctx.stroke();
  // hood + face
  bctx.fillStyle = '#8f2f18';
  bctx.beginPath(); bctx.arc(x, y - s * 0.3 + bob, s * 0.24, 0, 7); bctx.fill();
  bctx.fillStyle = '#ffd9b0';
  bctx.beginPath(); bctx.arc(x, y - s * 0.27 + bob, s * 0.165, 0, 7); bctx.fill();
  bctx.fillStyle = '#33231a';
  bctx.beginPath();
  bctx.arc(x - s * 0.06 + G.facing * s * 0.02, y - s * 0.28 + bob, s * 0.028, 0, 7);
  bctx.arc(x + s * 0.06 + G.facing * s * 0.02, y - s * 0.28 + bob, s * 0.028, 0, 7);
  bctx.fill();
  bctx.strokeStyle = '#a05a3a'; bctx.lineWidth = Math.max(1.5, s * 0.03);
  bctx.beginPath(); bctx.arc(x + G.facing * s * 0.02, y - s * 0.2 + bob, s * 0.055, 0.15 * Math.PI, 0.85 * Math.PI); bctx.stroke();
  // scarf
  bctx.fillStyle = '#ffc44d';
  bctx.beginPath(); bctx.ellipse(x, y - s * 0.1 + bob, s * 0.2, s * 0.075, 0, 0, 7); bctx.fill();
  // arm + lantern (the light source)
  const lx = x + G.facing * s * 0.42, ly = y + s * 0.08 + bob;
  bctx.strokeStyle = '#8f2f18'; bctx.lineWidth = Math.max(3, s * 0.11); bctx.lineCap = 'round';
  bctx.beginPath(); bctx.moveTo(x + G.facing * s * 0.18, y - s * 0.02 + bob); bctx.lineTo(lx, ly - s * 0.16); bctx.stroke();
  bctx.fillStyle = '#3a2a12'; bctx.strokeStyle = '#191007'; bctx.lineWidth = Math.max(1.5, s * 0.035);
  bctx.beginPath(); bctx.roundRect(lx - s * 0.13, ly - s * 0.16, s * 0.26, s * 0.34, s * 0.05); bctx.fill(); bctx.stroke();
  const flame = bctx.createRadialGradient(lx, ly, 1, lx, ly, s * 0.13);
  flame.addColorStop(0, '#fff6d8'); flame.addColorStop(0.6, '#ffc44d'); flame.addColorStop(1, '#ff8a1e');
  bctx.fillStyle = flame;
  bctx.beginPath(); bctx.ellipse(lx, ly, s * 0.085, s * 0.13, 0, 0, 7); bctx.fill();
  bctx.restore();
}
function drawSentry(x, y, cell, t) {
  const s = cell, hover = reducedMotion ? 0 : Math.sin(t * 3.4 + x) * s * 0.04;
  bctx.save();
  bctx.fillStyle = 'rgba(0,0,0,0.45)';
  bctx.beginPath(); bctx.ellipse(x, y + s * 0.4, s * 0.28, s * 0.1, 0, 0, 7); bctx.fill();
  const grad = bctx.createLinearGradient(x, y - s * 0.5, x, y + s * 0.45);
  grad.addColorStop(0, '#3d2b5c'); grad.addColorStop(1, '#1d1433');
  bctx.fillStyle = grad; bctx.strokeStyle = '#0d0820'; bctx.lineWidth = Math.max(2, s * 0.05);
  bctx.beginPath();
  bctx.moveTo(x, y - s * 0.5 + hover);
  bctx.quadraticCurveTo(x + s * 0.38, y - s * 0.05 + hover, x + s * 0.3, y + s * 0.42 + hover);
  bctx.lineTo(x + s * 0.15, y + s * 0.3 + hover); bctx.lineTo(x, y + s * 0.44 + hover);
  bctx.lineTo(x - s * 0.15, y + s * 0.3 + hover); bctx.lineTo(x - s * 0.3, y + s * 0.42 + hover);
  bctx.quadraticCurveTo(x - s * 0.38, y - s * 0.05 + hover, x, y - s * 0.5 + hover);
  bctx.fill(); bctx.stroke();
  // one big watching eye + warning ring
  bctx.strokeStyle = 'rgba(255,84,84,0.75)'; bctx.lineWidth = Math.max(2, s * 0.045);
  bctx.setLineDash([s * 0.12, s * 0.09]);
  bctx.beginPath(); bctx.arc(x, y + hover, s * 0.46, t * 0.8, t * 0.8 + 7); bctx.stroke();
  bctx.setLineDash([]);
  bctx.fillStyle = '#fff';
  bctx.beginPath(); bctx.ellipse(x, y - s * 0.16 + hover, s * 0.17, s * 0.13, 0, 0, 7); bctx.fill();
  bctx.fillStyle = '#e23b3b';
  bctx.beginPath(); bctx.arc(x, y - s * 0.16 + hover, s * 0.075, 0, 7); bctx.fill();
  bctx.fillStyle = '#1a0505';
  bctx.beginPath(); bctx.arc(x, y - s * 0.16 + hover, s * 0.035, 0, 7); bctx.fill();
  bctx.restore();
}
function drawKey(x, y, cell, t) {
  const s = cell, bob = reducedMotion ? 0 : Math.sin(t * 3 + x * 0.1) * s * 0.045;
  bctx.save(); bctx.translate(x, y + bob); bctx.rotate(-0.5);
  bctx.strokeStyle = '#ffc44d'; bctx.fillStyle = '#ffc44d';
  bctx.lineWidth = Math.max(3.5, s * 0.11); bctx.lineCap = 'round';
  bctx.shadowColor = 'rgba(255,196,77,0.9)'; bctx.shadowBlur = s * 0.28;
  bctx.beginPath(); bctx.arc(-s * 0.16, 0, s * 0.15, 0, 7); bctx.stroke();
  bctx.beginPath(); bctx.moveTo(-s * 0.02, 0); bctx.lineTo(s * 0.3, 0); bctx.stroke();
  bctx.beginPath(); bctx.moveTo(s * 0.18, 0); bctx.lineTo(s * 0.18, s * 0.15);
  bctx.moveTo(s * 0.3, 0); bctx.lineTo(s * 0.3, s * 0.19); bctx.stroke();
  bctx.restore();
}
function drawShard(x, y, cell, t) {
  const s = cell, bob = reducedMotion ? 0 : Math.sin(t * 2.6 + y * 0.1) * s * 0.05;
  bctx.save(); bctx.translate(x, y + bob);
  bctx.shadowColor = 'rgba(150,220,255,0.95)'; bctx.shadowBlur = s * 0.4;
  bctx.fillStyle = '#cdefff';
  bctx.beginPath();
  bctx.arc(0, 0, s * 0.27, Math.PI * 0.32, Math.PI * 1.68);
  bctx.quadraticCurveTo(s * 0.3, 0, Math.cos(Math.PI * 0.32) * s * 0.27, Math.sin(Math.PI * 0.32) * s * 0.27);
  bctx.fill();
  bctx.shadowBlur = 0; bctx.fillStyle = '#fff7ae';
  const tw = reducedMotion ? 1 : 0.7 + 0.3 * Math.sin(t * 5 + x);
  bctx.beginPath();
  bctx.moveTo(s * 0.3, -s * 0.3 * tw); bctx.lineTo(s * 0.36, -s * 0.2); bctx.lineTo(s * 0.46 * tw, -s * 0.14);
  bctx.lineTo(s * 0.36, -s * 0.08); bctx.lineTo(s * 0.3, s * 0.02 * tw); bctx.lineTo(s * 0.24, -s * 0.08);
  bctx.lineTo(s * 0.14, -s * 0.14); bctx.lineTo(s * 0.24, -s * 0.2);
  bctx.closePath(); bctx.fill();
  bctx.restore();
}
function drawDoor(x, y, cell) {
  const s = cell, w = s * 0.86, h = s * 0.96;
  bctx.save();
  bctx.fillStyle = '#2c3542'; bctx.strokeStyle = '#ffc44d'; bctx.lineWidth = Math.max(2.5, s * 0.07);
  bctx.beginPath(); bctx.roundRect(x - w / 2, y - h / 2, w, h, s * 0.08); bctx.fill(); bctx.stroke();
  bctx.strokeStyle = '#8fa9c4'; bctx.lineWidth = Math.max(2.5, s * 0.08); bctx.lineCap = 'round';
  for (let i = -1; i <= 1; i++) {
    bctx.beginPath(); bctx.moveTo(x + i * w * 0.28, y - h * 0.4); bctx.lineTo(x + i * w * 0.28, y + h * 0.4); bctx.stroke();
  }
  bctx.beginPath(); bctx.moveTo(x - w * 0.42, y); bctx.lineTo(x + w * 0.42, y); bctx.stroke();
  // padlock
  bctx.fillStyle = '#ffc44d'; bctx.strokeStyle = '#8a5a14'; bctx.lineWidth = Math.max(1.5, s * 0.04);
  bctx.beginPath(); bctx.roundRect(x - s * 0.13, y - s * 0.02, s * 0.26, s * 0.24, s * 0.04); bctx.fill(); bctx.stroke();
  bctx.strokeStyle = '#d9e6f2'; bctx.lineWidth = Math.max(2.5, s * 0.06);
  bctx.beginPath(); bctx.arc(x, y - s * 0.03, s * 0.1, Math.PI, 0); bctx.stroke();
  bctx.fillStyle = '#5c430d';
  bctx.beginPath(); bctx.arc(x, y + s * 0.09, s * 0.045, 0, 7); bctx.fill();
  bctx.restore();
}
function drawPortal(x, y, cell, t, color) {
  const s = cell;
  bctx.save(); bctx.translate(x, y);
  bctx.shadowColor = color; bctx.shadowBlur = s * 0.35;
  for (let i = 0; i < 3; i++) {
    bctx.strokeStyle = color; bctx.globalAlpha = 0.95 - i * 0.28;
    bctx.lineWidth = Math.max(2.5, s * (0.09 - i * 0.02));
    const r = s * (0.38 - i * 0.1), a0 = t * (1.6 + i * 0.7) + i * 2.1;
    bctx.beginPath(); bctx.arc(0, 0, r, a0, a0 + Math.PI * 1.45); bctx.stroke();
  }
  bctx.globalAlpha = 1; bctx.fillStyle = '#ffffff';
  bctx.beginPath(); bctx.arc(0, 0, s * 0.07, 0, 7); bctx.fill();
  bctx.restore();
}
function drawOil(x, y, cell) {
  const s = cell;
  bctx.save(); bctx.translate(x, y);
  bctx.fillStyle = '#274b63'; bctx.strokeStyle = '#9fd8ff'; bctx.lineWidth = Math.max(2, s * 0.05);
  bctx.beginPath(); bctx.roundRect(-s * 0.17, -s * 0.05, s * 0.34, s * 0.4, s * 0.09); bctx.fill(); bctx.stroke();
  bctx.fillStyle = '#ff9d2e';
  bctx.beginPath(); bctx.roundRect(-s * 0.12, s * 0.08, s * 0.24, s * 0.22, s * 0.05); bctx.fill();
  bctx.fillStyle = '#9fd8ff';
  bctx.fillRect(-s * 0.07, -s * 0.2, s * 0.14, s * 0.16);
  bctx.fillStyle = '#ffc44d'; bctx.fillRect(-s * 0.1, -s * 0.27, s * 0.2, s * 0.08);
  bctx.restore();
}
function drawCheckpoint(x, y, cell, lit, t) {
  const s = cell;
  bctx.save(); bctx.translate(x, y);
  if (lit) {
    const halo = bctx.createRadialGradient(0, -s * 0.18, 2, 0, -s * 0.18, s * 0.85);
    halo.addColorStop(0, 'rgba(255,196,77,0.55)'); halo.addColorStop(1, 'rgba(0,0,0,0)');
    bctx.fillStyle = halo; bctx.beginPath(); bctx.arc(0, -s * 0.18, s * 0.85, 0, 7); bctx.fill();
  }
  bctx.fillStyle = '#5b7fa3'; bctx.strokeStyle = '#2c435c'; bctx.lineWidth = Math.max(1.5, s * 0.04);
  bctx.beginPath(); bctx.roundRect(-s * 0.09, -s * 0.02, s * 0.18, s * 0.42, s * 0.03); bctx.fill(); bctx.stroke();
  bctx.beginPath(); bctx.roundRect(-s * 0.2, s * 0.36, s * 0.4, s * 0.1, s * 0.03); bctx.fill(); bctx.stroke();
  bctx.fillStyle = lit ? '#ffd98a' : '#33506e';
  bctx.strokeStyle = lit ? '#ffc44d' : '#5b7fa3';
  bctx.beginPath(); bctx.roundRect(-s * 0.16, -s * 0.34, s * 0.32, s * 0.32, s * 0.05); bctx.fill(); bctx.stroke();
  bctx.fillStyle = '#3d5a78';
  bctx.beginPath();
  bctx.moveTo(-s * 0.24, -s * 0.34); bctx.lineTo(0, -s * 0.52); bctx.lineTo(s * 0.24, -s * 0.34);
  bctx.closePath(); bctx.fill();
  if (lit) {
    bctx.fillStyle = '#ff8a1e';
    const fl = reducedMotion ? 1 : 1 + Math.sin(t * 9 + x) * 0.12;
    bctx.beginPath(); bctx.ellipse(0, -s * 0.18, s * 0.07, s * 0.11 * fl, 0, 0, 7); bctx.fill();
  }
  bctx.restore();
}
function drawMinimap() {
  const W = mini.width, H = mini.height;
  mctx.fillStyle = '#0e1a27'; mctx.fillRect(0, 0, W, H);
  const cell = Math.min((W - 10) / G.L.cols, (H - 10) / G.L.rows);
  const ox = (W - cell * G.L.cols) / 2, oy = (H - cell * G.L.rows) / 2;
  for (const k of G.visited) {
    const [x, y] = k.split(',').map(Number);
    mctx.fillStyle = '#2c4a68';
    mctx.fillRect(ox + x * cell, oy + y * cell, cell + 0.5, cell + 0.5);
    const w = G.walls[x][y];
    mctx.strokeStyle = '#a8c8e4'; mctx.lineWidth = Math.max(1.4, cell * 0.22); mctx.lineCap = 'round';
    mctx.beginPath();
    if (w.n) { mctx.moveTo(ox + x * cell, oy + y * cell); mctx.lineTo(ox + (x + 1) * cell, oy + y * cell); }
    if (w.s) { mctx.moveTo(ox + x * cell, oy + (y + 1) * cell); mctx.lineTo(ox + (x + 1) * cell, oy + (y + 1) * cell); }
    if (w.w) { mctx.moveTo(ox + x * cell, oy + y * cell); mctx.lineTo(ox + x * cell, oy + (y + 1) * cell); }
    if (w.e) { mctx.moveTo(ox + (x + 1) * cell, oy + y * cell); mctx.lineTo(ox + (x + 1) * cell, oy + (y + 1) * cell); }
    mctx.stroke();
  }
  const dot = (x, y, color, r) => {
    mctx.fillStyle = color; mctx.beginPath();
    mctx.arc(ox + (x + 0.5) * cell, oy + (y + 0.5) * cell, r, 0, 7); mctx.fill();
  };
  for (const k of G.keys) if (!k.taken && G.visited.has(key2(k.x, k.y))) dot(k.x, k.y, '#ffc44d', 3.4);
  for (const s of G.shards) if (!s.taken && G.visited.has(key2(s.x, s.y))) dot(s.x, s.y, '#aee6ff', 3.4);
  if (G.visited.has(key2(G.exit[0], G.exit[1]))) dot(G.exit[0], G.exit[1], '#37e07c', 4.6);
  for (const k of G.chalk) { const [x, y] = k.split(',').map(Number); dot(x, y, '#ffffff', 2.4); }
  dot(G.rx, G.ry, '#ff8a3d', 4.8);
  mctx.strokeStyle = '#fff'; mctx.lineWidth = 1.6;
  mctx.beginPath(); mctx.arc(ox + (G.rx + 0.5) * cell, oy + (G.ry + 0.5) * cell, 4.8, 0, 7); mctx.stroke();
}

/* ---------------- HUD & screens ---------------- */
function updateHud() {
  if (!G) return;
  $('st-level').textContent = (G.levelIdx + 1) + '/12';
  $('st-time').textContent = fmtTime(G.time);
  $('st-steps').textContent = G.steps;
  $('st-keys').textContent = G.keyCount;
  $('st-shards').textContent = G.shardCount + '/' + G.L.shards;
  $('st-hearts').textContent = Math.max(0, G.hearts);
  const frac = clamp(G.oil / G.oilMax, 0, 1);
  $('oilfill').style.width = (frac * 100).toFixed(1) + '%';
  $('oilfill').classList.toggle('low', frac < 0.25);
  $('map-pct').textContent = Math.round(100 * G.visited.size / (G.L.cols * G.L.rows)) + '% charted';
  const needKey = G.doors.some((d) => !d.open) && G.keyCount === 0;
  const shardsLeft = G.L.shards - G.shardCount;
  $('objective').innerHTML =
    'Lv ' + (G.levelIdx + 1) + ' ' + G.L.name + ' — ' +
    (shardsLeft > 0
      ? 'gather <span class="hl">☾ ' + shardsLeft + ' shard' + (shardsLeft > 1 ? 's' : '') + '</span>' +
        (needKey ? ' + <span class="hl">🗝 key</span>' : '') + ' → <span class="hl-exit">EXIT ➜</span>'
      : 'all shards gathered — run for the <span class="hl-exit">EXIT ➜</span>!');
}
function showOverlay({ title, sub, body, actions }) {
  $('ov-title').textContent = title;
  $('ov-sub').innerHTML = sub || '';
  const bodyEl = $('ov-body');
  bodyEl.innerHTML = body || '';
  bodyEl.classList.toggle('center', false);
  const act = $('ov-actions'); act.innerHTML = '';
  for (const a of actions || []) {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = a.label;
    b.className = a.primary ? 'big-btn' : 'ghost-btn';
    b.addEventListener('click', () => { ensureAudio(); sfx.click(); a.fn(); });
    act.appendChild(b);
  }
  $('overlay').hidden = false;
  const first = act.querySelector('.big-btn') || act.querySelector('button');
  if (first && !SHOT) first.focus();
}
function hideOverlay() { $('overlay').hidden = true; }
function levelGridHtml() {
  let html = '<div class="ov-label">CHOOSE A MAZE — 12 LANTERN-LIT LABYRINTHS</div><div class="level-grid">';
  for (let i = 0; i < 12; i++) {
    const locked = i + 1 > unlocked;
    const st = stars[i + 1] || 0;
    html += '<button type="button" class="level-btn" data-level="' + i + '"' + (locked ? ' disabled' : '') +
      ' aria-label="Level ' + (i + 1) + ' ' + LEVELS[i].name + (locked ? ' (locked)' : '') + '">' +
      (locked ? '🔒' : i + 1) + '<small>' + (st ? '★'.repeat(st) : LEVELS[i].name.split(' ')[0]) + '</small></button>';
  }
  return html + '</div>';
}
function diffRowHtml() {
  let html = '<div class="ov-label">DIFFICULTY</div><div class="diff-row">';
  for (const [id, d] of Object.entries(DIFFS)) {
    html += '<button type="button" class="diff-btn" data-diff="' + id + '" aria-pressed="' + (difficulty === id) + '">' +
      d.label + ' · ♥' + d.hearts + ' · score ×' + d.scoreMul + '</button>';
  }
  return html + '</div>';
}
function wireTitleButtons() {
  document.querySelectorAll('.level-btn[data-level]').forEach((b) => {
    b.addEventListener('click', () => { ensureAudio(); sfx.click(); startLevel(Number(b.dataset.level)); });
  });
  document.querySelectorAll('.diff-btn[data-diff]').forEach((b) => {
    b.addEventListener('click', () => {
      difficulty = b.dataset.diff;
      localStorage.setItem('lantern-deep-diff', difficulty);
      ensureAudio(); sfx.click(); showTitle();
    });
  });
}
function showTitle() {
  if (!G || G.mode !== 'title') { newRun(clamp(unlocked - 1, 0, 11)); }
  G.mode = 'title';
  showOverlay({
    title: '🏮 Lantern Deep',
    sub: 'Twelve lantern-lit mazes. Gather the <b>☾ moon shards</b>, unlock <b>iron doors</b> with ' +
      '<b>🗝 brass keys</b>, dodge the <b>👁 sentries</b>, ride the <b>◎ portals</b> — and reach the ' +
      '<b style="color:#7dffb0">EXIT</b> before your lantern oil runs dry. The map fills as you walk; ' +
      'drop <b>✕ chalk marks</b> so the dark cannot fool you twice.',
    body: diffRowHtml() + levelGridHtml(),
    actions: [
      { label: '▶ Play level ' + Math.min(unlocked, 12) + ': ' + LEVELS[Math.min(unlocked, 12) - 1].name, primary: true, fn: () => startLevel(Math.min(unlocked, 12) - 1) },
      { label: '? How to play', fn: showHelp },
    ],
  });
  wireTitleButtons();
  updateHud();
}
function showHelp() {
  const back = G.mode === 'play' || G.mode === 'pause' ? resumeGame : showTitle;
  if (G.mode === 'play') G.mode = 'pause';
  showOverlay({
    title: 'How to play',
    sub: 'You are the lantern keeper. Every maze: collect all ☾ moon shards to unlock the EXIT, then step through it.',
    body: '<ul style="margin:0;padding-left:22px">' +
      '<li><b>Move:</b> arrow keys / WASD, the on-screen pad, or <b>click any corridor</b> to auto-walk there. Hold <kbd>Shift</kbd> to hurry.</li>' +
      '<li><b>🗝 Brass keys</b> open <b>iron doors</b> (one key per door). A spare key hides deep in every gated maze.</li>' +
      '<li><b>👁 Sentries</b> patrol fixed routes — caught means back to your last lit <b>🏮 checkpoint</b>, +8 seconds, −1 heart.</li>' +
      '<li><b>◎ Portals</b> come in pairs. <b>🛢 Oil flasks</b> refill your lantern; empty oil ends the run.</li>' +
      '<li><b>✕ Chalk</b> (<kbd>Space</kbd>) marks a junction. Your <b>breadcrumb trail</b> and the <b>minimap</b> fill in everywhere you walk.</li>' +
      '<li><b>Scoring:</b> shards 300, doors 200, keys 150, checkpoints 100, plus clear, par-time and map bonuses. Beat par with no catches for ★★★.</li>' +
      '<li><kbd>P</kbd> pause · <kbd>M</kbd> mute · <kbd>R</kbd> restart · <kbd>H</kbd> help. Fully offline; sound is synthesised, art is drawn in code.</li></ul>',
    actions: [{ label: '▶ Back', primary: true, fn: back }],
  });
}
function pauseGame() {
  if (!G || G.mode !== 'play') return;
  G.mode = 'pause';
  showOverlay({
    title: '⏸ Paused',
    sub: 'Level ' + (G.levelIdx + 1) + ' · ' + G.L.name + ' — ⏱ ' + fmtTime(G.time) + ' · 👣 ' + G.steps + ' steps · ☾ ' + G.shardCount + '/' + G.L.shards,
    body: diffRowHtml(),
    actions: [
      { label: '▶ Resume', primary: true, fn: resumeGame },
      { label: '↺ Restart maze', fn: () => startLevel(G.levelIdx) },
      { label: '☰ Level select', fn: showTitle },
    ],
  });
  wireTitleButtons();
}
function resumeGame() { if (G) { G.mode = 'play'; hideOverlay(); } }
function startLevel(idx) {
  newRun(idx);
  G.mode = 'play';
  hideOverlay();
  updateHud();
  toast('🏮 Level ' + (idx + 1) + ' · ' + G.L.name + ' — gather ☾ ' + G.L.shards + ' shards, reach the EXIT');
  $('live').textContent = 'Level ' + (idx + 1) + ', ' + G.L.name + '. Collect ' + G.L.shards + ' moon shards and reach the exit.';
}

/* ---------------- input ---------------- */
const DIR_KEYS = {
  ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1],
  ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0],
};
addEventListener('keydown', (e) => {
  ensureAudio();
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') { hurry = true; return; }
  if (DIR_KEYS[e.code]) {
    e.preventDefault();
    if (G && G.mode === 'play') { G.queue = []; heldDir = DIR_KEYS[e.code]; tryStep(heldDir[0], heldDir[1]); }
    return;
  }
  if (e.repeat) return;
  if (e.code === 'Space') { e.preventDefault(); toggleChalk(); }
  else if (e.code === 'KeyP' || e.code === 'Escape') { G && G.mode === 'play' ? pauseGame() : resumeGame(); }
  else if (e.code === 'KeyM') toggleMute();
  else if (e.code === 'KeyR') { if (G && G.mode !== 'title') startLevel(G.levelIdx); }
  else if (e.code === 'KeyH') showHelp();
  else if (e.code === 'Enter' && G && G.mode === 'title') startLevel(Math.min(unlocked, 12) - 1);
});
addEventListener('keyup', (e) => {
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') hurry = false;
  if (DIR_KEYS[e.code] && heldDir && heldDir[0] === DIR_KEYS[e.code][0] && heldDir[1] === DIR_KEYS[e.code][1]) heldDir = null;
});
function toggleChalk() {
  if (!G || G.mode !== 'play') return;
  const k = key2(G.px, G.py);
  if (G.chalk.has(k)) { G.chalk.delete(k); toast('✕ Chalk mark wiped away'); }
  else { G.chalk.add(k); toast('✕ Chalk mark dropped — "I have been here"'); }
  sfx.chalk();
}
function toggleMute() {
  muted = !muted;
  $('btn-mute').innerHTML = (muted ? '🔇 Muted' : '🔊 Sound') + ' <kbd>M</kbd>';
  if (!muted) { ensureAudio(); sfx.click(); }
  toast(muted ? '🔇 Sound off' : '🔊 Sound on');
}
board.addEventListener('pointerdown', (e) => {
  ensureAudio();
  if (!G || G.mode !== 'play') return;
  const rect = board.getBoundingClientRect();
  const { cell, ox, oy } = geom();
  const tx = Math.floor(((e.clientX - rect.left) * board.width / rect.width - ox) / cell);
  const ty = Math.floor(((e.clientY - rect.top) * board.height / rect.height - oy) / cell);
  if (tx < 0 || ty < 0 || tx >= G.L.cols || ty >= G.L.rows) return;
  // pathfind, treating a locked door as passable only while holding a key
  const blocked = new Set(G.doors.filter((d) => !d.open).map((d) => key2(d.x, d.y)));
  if (G.keyCount > 0) blocked.clear();
  const { parent, dist } = bfs(G.walls, G.L.cols, G.L.rows, G.px, G.py, blocked);
  if (!dist.has(key2(tx, ty))) { toast('No open path there — a locked door blocks the way 🔒'); sfx.bump(); return; }
  const path = pathTo(parent, G.px, G.py, tx, ty);
  if (path && path.length > 1) { G.queue = path.slice(1); heldDir = null; }
});
document.querySelectorAll('#pad button[data-dir]').forEach((b) => {
  const [dx, dy] = b.dataset.dir.split(',').map(Number);
  const press = (e) => { e.preventDefault(); ensureAudio(); if (G && G.mode === 'play') { G.queue = []; heldDir = [dx, dy]; tryStep(dx, dy); } };
  b.addEventListener('pointerdown', press);
  b.addEventListener('pointerup', () => { heldDir = null; });
  b.addEventListener('pointerleave', () => { if (heldDir && heldDir[0] === dx && heldDir[1] === dy) heldDir = null; });
});
$('btn-pause').addEventListener('click', () => { ensureAudio(); G && G.mode === 'play' ? pauseGame() : resumeGame(); });
$('btn-mute').addEventListener('click', toggleMute);
$('btn-restart').addEventListener('click', () => { ensureAudio(); if (G) startLevel(G.levelIdx); });
$('btn-chalk').addEventListener('click', () => { ensureAudio(); toggleChalk(); });
$('btn-help').addEventListener('click', () => { ensureAudio(); showHelp(); });
$('btn-menu').addEventListener('click', () => { ensureAudio(); sfx.click(); showTitle(); });

/* ---------------- deterministic screenshot states ---------------- */
// ?shot=cover|title|deep|win&seed=7 — real game states, staged by walking the
// solution path so breadcrumbs, minimap, pickups and HUD all agree.
function stageWalk(frac) {
  const path = G.solution;
  const upto = Math.max(1, Math.floor(path.length * frac));
  G.mode = 'play'; G.started = true;
  for (let i = 1; i <= upto && i < path.length; i++) {
    const [x, y] = path[i];
    G.px = x; G.py = y; G.rx = x; G.ry = y; G.steps++;
    markSeen(x, y);
    for (const k of G.keys) if (!k.taken && k.x === x && k.y === y) { k.taken = true; G.keyCount++; }
    for (const s of G.shards) if (!s.taken && s.x === x && s.y === y) { s.taken = true; G.shardCount++; }
    for (const d of G.doors) if (!d.open && d.x === x && d.y === y && G.keyCount > 0) { d.open = true; G.keyCount--; }
    for (const c of G.checkpoints) if (!c.lit && c.x === x && c.y === y) { c.lit = true; G.respawn = [x, y]; }
    if (i % 7 === 0) G.chalk.add(key2(x, y));
  }
  G.time = G.L.par * frac * 0.92;
  G.oil = G.oilMax * (1 - frac * 0.42);
  G.invuln = 999; // staged sentries must not catch the keeper mid-screenshot
  // park each sentry at the route point farthest from EXIT and keeper,
  // so no staged frame hides the EXIT sign or the hero behind a guard
  for (const s of G.sentries) {
    let bestI = 0, bestD = -1;
    s.route.forEach(([x, y], i) => {
      const d = Math.min(Math.abs(x - G.exit[0]) + Math.abs(y - G.exit[1]),
                         Math.abs(x - G.px) + Math.abs(y - G.py));
      if (d > bestD) { bestD = d; bestI = i; }
    });
    s.seg = Math.min(bestI, s.route.length - 2); s.t = 0.35; s.dir = 1;
    const a = s.route[s.seg], b = s.route[s.seg + 1] || a;
    s.x = a[0] + (b[0] - a[0]) * s.t; s.y = a[1] + (b[1] - a[1]) * s.t;
  }
  hideOverlay(); updateHud();
}
function bootShot() {
  if (SHOT === 'title') { newRun(8); G.mode = 'title'; stageWalk(0.34); G.mode = 'title'; showTitleKeep(); }
  else if (SHOT === 'deep') { newRun(10); stageWalk(0.5); }
  else if (SHOT === 'win') {
    newRun(6); stageWalk(0.97);
    G.shardCount = G.L.shards; G.shards.forEach((s) => { s.taken = true; });
    G.doors.forEach((d) => { d.open = true; });
    G.score = 1750; G.time = G.L.par * 0.86; G.catches = 0;
    completeLevel();
  } else { // cover: a rich mid-maze moment — keeper, sentry, key, shards, EXIT
    newRun(5); stageWalk(0.55);
  }
  updateHud();
  if (SHOT === 'title') {
    $('objective').innerHTML = 'Gather <span class="hl">☾ moon shards</span> + <span class="hl">🗝 brass keys</span> → reach the <span class="hl-exit">EXIT ➜</span>';
    $('st-level').textContent = '1/12'; $('st-time').textContent = '0:00';
    $('st-steps').textContent = '0'; $('st-shards').textContent = '0/2';
  }
}
function showTitleKeep() {
  // title card over the staged maze (showTitle would regenerate the run)
  const keep = G;
  showOverlay({
    title: '🏮 Lantern Deep',
    sub: 'Twelve lantern-lit mazes. Gather the <b>☾ moon shards</b>, unlock <b>iron doors</b> with ' +
      '<b>🗝 brass keys</b>, dodge the <b>👁 sentries</b>, ride the <b>◎ portals</b> — and reach the ' +
      '<b style="color:#7dffb0">EXIT</b> before your lantern oil runs dry. The map fills as you walk; ' +
      'drop <b>✕ chalk marks</b> so the dark cannot fool you twice.',
    body: diffRowHtml() + levelGridHtml(),
    actions: [
      { label: '▶ Play level 1: First Light', primary: true, fn: () => startLevel(0) },
      { label: '? How to play', fn: showHelp },
    ],
  });
  G = keep; G.mode = 'title';
  wireTitleButtons();
}

/* ---------------- boot ---------------- */
if (SHOT) bootShot();
else { newRun(clamp(unlocked - 1, 0, 11)); showTitle(); updateHud(); }
window.__lanternDeep = { get state() { return G; }, startLevel, LEVELS };
requestAnimationFrame(frame);
