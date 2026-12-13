// Saltbanner Tactics — a complete turn-based tactics game in plain canvas.
// Grid movement with terrain costs, weapon ranges, forecasts, counterattacks,
// class abilities, enemy AI, three campaign missions and a final boss.

import { W, H, TERRAIN, CLASSES, HEROES, MISSIONS, DIFFICULTY } from './data.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const VIEW_W = 1280;
const VIEW_H = 720;
const TILE = 56;
const BX = 276;
const BY = 96;

const params = new URLSearchParams(location.search);
let rngState = (Number(params.get('seed')) || 20261214) >>> 0;
function rng() {
  rngState ^= rngState << 13; rngState >>>= 0;
  rngState ^= rngState >> 17;
  rngState ^= rngState << 5; rngState >>>= 0;
  return rngState / 4294967296;
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const key = (x, y) => x + ',' + y;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- sound: tiny WebAudio synth, no assets ----------
let audio = null;
let muted = false;
function beep(freq, dur = 0.09, type = 'sine', gain = 0.05, slide = 0) {
  if (muted) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const t = audio.currentTime;
    const osc = audio.createOscillator();
    const g = audio.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(audio.destination);
    osc.start(t); osc.stop(t + dur);
  } catch (e) { /* audio is decoration */ }
}
const sfx = {
  select: () => beep(660, 0.06, 'triangle', 0.04),
  move: () => beep(330, 0.08, 'sine', 0.035, 120),
  hit: () => beep(150, 0.14, 'square', 0.05, -70),
  crit: () => { beep(880, 0.12, 'square', 0.05, -300); beep(1320, 0.16, 'triangle', 0.05); },
  miss: () => beep(980, 0.1, 'sine', 0.03, -500),
  heal: () => { beep(523, 0.12, 'sine', 0.045); setTimeout(() => beep(784, 0.16, 'sine', 0.045), 90); },
  death: () => beep(220, 0.35, 'sawtooth', 0.045, -160),
  turn: () => beep(440, 0.1, 'triangle', 0.04, 110),
  win: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => beep(f, 0.22, 'triangle', 0.055), i * 130)),
  lose: () => [392, 330, 262, 196].forEach((f, i) => setTimeout(() => beep(f, 0.26, 'triangle', 0.05), i * 160)),
};

// ---------- game state ----------
const S = {
  mode: 'title', // title | play | enemy | clear | victory | defeat
  difficulty: 'banner',
  mission: 0,
  turn: 1,
  units: [],
  selected: null,
  hover: null,
  cursor: { x: 1, y: 4 },
  phase: 'select', // select | moved | attack | ability
  preMove: null,
  movedTiles: 0,
  log: [],
  floats: [],
  particles: [],
  banner: null,
  showHelp: false,
  busy: false,
  kills: 0,
  turnsTotal: 0,
  startedAt: Date.now(),
  buttons: [],
};

function makeUnit(name, cls, side, x, y) {
  const c = CLASSES[cls];
  const diff = DIFFICULTY[S.difficulty];
  const hpMul = side === 'foe' ? diff.foeHp : 1;
  const maxHp = Math.round(c.hp * hpMul);
  return {
    id: name + '-' + x + '-' + y, name, cls, side, x, y,
    px: x, py: y, maxHp, hp: maxHp,
    atk: c.atk + (side === 'foe' ? diff.foeAtk : 0),
    def: c.def, spd: c.spd, move: c.move, range: c.range.slice(),
    hit: c.hit, crit: c.crit, acted: false, moved: false,
    cooldown: 0, buffAtk: 0, chargeReady: false, flash: 0, dead: false,
  };
}

function startMission(index, keepHeroHp) {
  const m = MISSIONS[index];
  const oldHp = {};
  if (keepHeroHp) for (const u of S.units) if (u.side === 'hero') oldHp[u.name] = u.hp;
  S.mission = index;
  S.turn = 1;
  S.units = [];
  HEROES.forEach((h, i) => {
    const [x, y] = m.heroes[i];
    const u = makeUnit(h.name, h.cls, 'hero', x, y);
    if (keepHeroHp && oldHp[h.name] != null) {
      u.hp = clamp(oldHp[h.name] + DIFFICULTY[S.difficulty].heroHeal + 8, 1, u.maxHp);
    }
    S.units.push(u);
  });
  m.foes.forEach(([cls, x, y], i) => {
    const names = { brute: 'Ash Brute', skirmisher: 'Ash Skirmisher', hexer: 'Drowned Hexer', arbalist: 'Ash Arbalist', warden: 'The Warden' };
    S.units.push(makeUnit(names[cls] + (cls === 'warden' ? '' : ' ' + 'ABCDEFGH'[i]), cls, 'foe', x, y));
  });
  S.selected = null;
  S.phase = 'select';
  S.mode = 'play';
  S.busy = false;
  S.log = [m.intro, 'Objective: ' + m.objective + '.'];
  S.banner = { text: m.name, sub: m.objective, until: Date.now() + 2600 };
  announce(m.name + '. ' + m.objective);
}

function announce(text) { statusEl.textContent = text; }
function log(text) {
  S.log.unshift(text);
  S.log = S.log.slice(0, 7);
}
function mission() { return MISSIONS[S.mission]; }
function terrainAt(x, y) { return TERRAIN[mission().map[y][x]]; }
function unitAt(x, y) { return S.units.find((u) => !u.dead && u.x === x && u.y === y); }
function heroes() { return S.units.filter((u) => u.side === 'hero' && !u.dead); }
function foes() { return S.units.filter((u) => u.side === 'foe' && !u.dead); }

// Breadth-first movement range honouring terrain cost and blocking bodies.
function reachable(unit) {
  const best = new Map([[key(unit.x, unit.y), 0]]);
  const queue = [{ x: unit.x, y: unit.y, cost: 0 }];
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = cur.x + dx, y = cur.y + dy;
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const t = terrainAt(x, y);
      if (t.blocked) continue;
      const occ = unitAt(x, y);
      if (occ && occ.side !== unit.side) continue;
      const cost = cur.cost + t.cost;
      if (cost > unit.move) continue;
      if (best.has(key(x, y)) && best.get(key(x, y)) <= cost) continue;
      best.set(key(x, y), cost);
      queue.push({ x, y, cost });
    }
  }
  // Cannot stop on another unit's tile.
  for (const k of [...best.keys()]) {
    const [x, y] = k.split(',').map(Number);
    const occ = unitAt(x, y);
    if (occ && occ !== unit) best.delete(k);
  }
  return best;
}

function weaponRange(unit, x = unit.x, y = unit.y) {
  const bonus = terrainAt(x, y).rangeBonus && unit.range[1] > 1 ? 1 : 0;
  return [unit.range[0], unit.range[1] + bonus];
}
function inRange(unit, target, x = unit.x, y = unit.y) {
  const [lo, hi] = weaponRange(unit, x, y);
  const d = Math.abs(x - target.x) + Math.abs(y - target.y);
  return d >= lo && d <= hi;
}
function targetsFrom(unit, x = unit.x, y = unit.y) {
  return foes().filter((f) => inRange(unit, f, x, y));
}

// Damage forecast: terrain defence, avoid, speed doubles, crit.
function forecast(att, def, opts = {}) {
  const t = terrainAt(def.x, def.y);
  const charge = att.chargeReady && att.cls === 'lancer' ? 6 : 0;
  let dmg = Math.max(1, att.atk + att.buffAtk + charge - def.def - t.def);
  if (opts.scale) dmg = Math.max(1, Math.round(dmg * opts.scale));
  const hit = clamp(att.hit - t.avoid - Math.max(0, def.spd - att.spd) * 2, 35, 99);
  const strikes = att.spd >= def.spd + 4 ? 2 : 1;
  return { dmg, hit, crit: att.crit, strikes };
}

// ---------- combat ----------
function floatText(x, y, text, color) {
  S.floats.push({ x, y, text, color, born: Date.now() });
}
function burst(x, y, color, n = 14) {
  for (let i = 0; i < n; i++) {
    S.particles.push({
      x: BX + x * TILE + TILE / 2, y: BY + y * TILE + TILE / 2,
      vx: (rng() - 0.5) * 3.4, vy: -rng() * 3 - 0.6,
      life: 1, color, size: 2 + rng() * 3,
    });
  }
}

async function animateMove(unit, tx, ty) {
  const sx = unit.px, sy = unit.py;
  const steps = 14;
  for (let i = 1; i <= steps; i++) {
    unit.px = sx + (tx - sx) * (i / steps);
    unit.py = sy + (ty - sy) * (i / steps) - Math.sin((i / steps) * Math.PI) * 0.12;
    await sleep(16);
  }
  unit.x = tx; unit.y = ty; unit.px = tx; unit.py = ty;
}

async function strike(att, def, opts = {}) {
  const f = forecast(att, def, opts);
  att.flash = 1;
  burst(def.x, def.y, '#ffd98a', 6);
  await sleep(240);
  if (rng() * 100 > f.hit) {
    floatText(def.x, def.y, 'MISS', '#dfe9f2');
    log(att.name + ' misses ' + def.name + '.');
    sfx.miss();
    await sleep(320);
    return;
  }
  const crit = rng() * 100 < f.crit;
  const dmg = crit ? f.dmg * 2 : f.dmg;
  def.hp = Math.max(0, def.hp - dmg);
  def.flash = 1;
  floatText(def.x, def.y, (crit ? 'CRIT ' : '') + '-' + dmg, crit ? '#ffb02e' : '#ff6b5e');
  burst(def.x, def.y, crit ? '#ffb02e' : '#ff8a70', crit ? 24 : 14);
  log(att.name + ' hits ' + def.name + ' for ' + dmg + (crit ? ' (critical!)' : '') + '.');
  if (crit) sfx.crit(); else sfx.hit();
  await sleep(380);
  if (def.hp <= 0 && !def.dead) {
    def.dead = true;
    floatText(def.x, def.y, 'FALLEN', '#ffffff');
    burst(def.x, def.y, CLASSES[def.cls].color, 30);
    log(def.name + ' falls' + (def.side === 'foe' ? ' into the tide.' : '!'));
    if (def.side === 'foe') S.kills++;
    sfx.death();
    await sleep(420);
  }
  // Warden splash when wounded.
  if (att.cls === 'warden' && att.hp <= att.maxHp / 2 && !def.dead) {
    for (const u of S.units) {
      if (!u.dead && u.side !== att.side && u !== def && dist(u, def) === 1) {
        u.hp = Math.max(0, u.hp - 4);
        floatText(u.x, u.y, '-4 chain', '#e4572e');
        if (u.hp <= 0) { u.dead = true; log(u.name + ' is dragged down by the chains!'); }
      }
    }
    log('The Warden’s chains lash the neighbours for 4.');
  }
}

async function doAttack(att, def, opts = {}) {
  const f = forecast(att, def, opts);
  await strike(att, def, opts);
  // Counterattack if the defender survives and can reach back.
  if (!def.dead && !opts.noCounter && inRange(def, att)) {
    log(def.name + ' counters!');
    await strike(def, att);
  }
  // Speed follow-up.
  if (!def.dead && !att.dead && f.strikes > 1) {
    log(att.name + ' strikes again on speed!');
    await strike(att, def, opts);
  }
  att.chargeReady = false;
}

function checkEnd() {
  if (heroes().length === 0) {
    S.mode = 'defeat';
    sfx.lose();
    announce('Defeat. The banner goes under.');
    return true;
  }
  const wardenDown = S.mission === 2 && !foes().some((f) => f.cls === 'warden');
  if (foes().length === 0 || wardenDown) {
    if (S.mission >= MISSIONS.length - 1) {
      S.mode = 'victory';
      sfx.win();
      announce('Victory! The Deep Toll is silent.');
    } else {
      S.mode = 'clear';
      sfx.win();
      announce('Mission clear.');
    }
    return true;
  }
  return false;
}

function finishUnit(unit) {
  unit.acted = true;
  unit.buffAtk = 0;
  S.selected = null;
  S.phase = 'select';
  S.preMove = null;
  if (checkEnd()) return;
  if (heroes().every((u) => u.acted)) {
    setTimeout(enemyPhase, 350);
  }
}

// ---------- abilities ----------
function abilityTargets(unit) {
  if (unit.cooldown > 0) return [];
  switch (unit.cls) {
    case 'captain':
      return heroes().filter((u) => u !== unit && dist(u, unit) === 1);
    case 'archer':
      return foes().filter((f) => { const d = dist(unit, f); return d >= 2 && d <= 4; });
    case 'tidecaller':
      return heroes().filter((u) => u.hp < u.maxHp && dist(u, unit) <= 3);
    case 'scout': {
      const out = [];
      for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) {
        if (dist(unit, { x, y }) <= 3 && dist(unit, { x, y }) > 0 &&
            !terrainAt(x, y).blocked && !unitAt(x, y)) out.push({ x, y, tile: true });
      }
      return out;
    }
    case 'lancer':
      return targetsFrom(unit);
    default:
      return [];
  }
}

async function useAbility(unit, target) {
  unit.cooldown = 3;
  const c = CLASSES[unit.cls];
  log(unit.name + ' uses ' + c.ability + '!');
  if (unit.cls === 'captain') {
    for (const u of heroes()) {
      if (dist(u, unit) <= 1) {
        u.hp = Math.min(u.maxHp, u.hp + 7);
        u.buffAtk = 2;
        floatText(u.x, u.y, '+7 rally', '#8fe388');
        burst(u.x, u.y, '#f2c14e', 10);
      }
    }
    sfx.heal();
    await sleep(500);
  } else if (unit.cls === 'archer') {
    await doAttack(unit, target, { scale: 0.7, noCounter: true });
  } else if (unit.cls === 'tidecaller') {
    target.hp = Math.min(target.maxHp, target.hp + 12);
    floatText(target.x, target.y, '+12 mend', '#8fe388');
    burst(target.x, target.y, '#b79ce0', 18);
    log(unit.name + ' mends ' + target.name + ' for 12.');
    sfx.heal();
    await sleep(500);
  } else if (unit.cls === 'scout') {
    burst(unit.x, unit.y, '#f0e6d2', 16);
    await animateMove(unit, target.x, target.y);
    burst(unit.x, unit.y, '#7fc7d9', 16);
    log(unit.name + ' eelsteps across the field.');
    sfx.move();
  } else if (unit.cls === 'lancer') {
    unit.chargeReady = true;
    await doAttack(unit, target);
  }
  finishUnit(unit);
}

// ---------- enemy AI ----------
async function enemyPhase() {
  if (S.mode !== 'play') return;
  S.mode = 'enemy';
  S.selected = null;
  S.banner = { text: 'Ashen Tide', sub: 'Enemy phase — hold the banner', until: Date.now() + 1400 };
  sfx.turn();
  await sleep(900);
  // Fastest foes act first: the turn-order panel is honest.
  const order = foes().slice().sort((a, b) => b.spd - a.spd);
  for (const foe of order) {
    if (foe.dead || S.mode !== 'enemy') continue;
    await enemyAct(foe);
    if (checkEnd()) return;
    await sleep(220);
  }
  // New player turn: terrain healing, cooldowns tick.
  S.turn++;
  S.turnsTotal++;
  for (const u of heroes()) {
    u.acted = false; u.moved = false; u.buffAtk = 0;
    if (u.cooldown > 0) u.cooldown--;
    const heal = terrainAt(u.x, u.y).heal || 0;
    if (heal && u.hp < u.maxHp) {
      u.hp = Math.min(u.maxHp, u.hp + heal);
      floatText(u.x, u.y, '+' + heal, '#8fe388');
      log(u.name + ' recovers ' + heal + ' on the ' + terrainAt(u.x, u.y).name + '.');
    }
  }
  S.mode = 'play';
  S.banner = { text: 'Turn ' + S.turn, sub: mission().objective, until: Date.now() + 1300 };
  sfx.turn();
  announce('Turn ' + S.turn + '. ' + mission().objective);
}

async function enemyAct(foe) {
  const reach = reachable(foe);
  let best = null;
  // Score every reachable tile by the best attack it enables.
  for (const k of reach.keys()) {
    const [x, y] = k.split(',').map(Number);
    for (const hero of heroes()) {
      if (!inRange(foe, hero, x, y)) continue;
      const f = forecast(foe, hero);
      let score = f.dmg * f.strikes * (f.hit / 100);
      if (f.dmg * f.strikes >= hero.hp) score += 40; // finish the wounded
      score += (hero.maxHp - hero.hp) * 0.25;
      if (hero.cls === 'tidecaller') score += 5; // silence the healer
      score += (terrainAt(x, y).def || 0) * 1.5 + (terrainAt(x, y).avoid || 0) * 0.04;
      if (!best || score > best.score) best = { x, y, hero, score };
    }
  }
  if (best) {
    if (best.x !== foe.x || best.y !== foe.y) {
      await animateMove(foe, best.x, best.y);
      sfx.move();
    }
    await doAttack(foe, best.hero);
    return;
  }
  // No attack available: advance toward the nearest hero, preferring cover.
  let target = null, bestScore = -1e9;
  for (const k of reach.keys()) {
    const [x, y] = k.split(',').map(Number);
    const nearest = Math.min(...heroes().map((h) => Math.abs(h.x - x) + Math.abs(h.y - y)));
    const score = -nearest * 3 + (terrainAt(x, y).def || 0) * 2 + (terrainAt(x, y).avoid || 0) * 0.05;
    if (score > bestScore) { bestScore = score; target = { x, y }; }
  }
  if (target && (target.x !== foe.x || target.y !== foe.y)) {
    await animateMove(foe, target.x, target.y);
    log(foe.name + ' advances through the ' + terrainAt(foe.x, foe.y).name + '.');
    sfx.move();
  }
}

// ---------- rendering ----------
function tileRand(x, y, n) {
  let v = (x * 374761393 + y * 668265263 + n * 2246822519) >>> 0;
  v = (v ^ (v >> 13)) >>> 0;
  return ((v * 1274126177) >>> 0) / 4294967296;
}
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function text(str, x, y, size = 16, color = '#f4ead2', align = 'left', weight = 600) {
  ctx.fillStyle = color;
  ctx.font = weight + ' ' + size + 'px Georgia, "Times New Roman", serif';
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}
function wrap(str, x, y, maxW, size = 14, color = '#e8dcc0', lh = 19) {
  ctx.font = '500 ' + size + 'px Georgia, serif';
  const words = str.split(' ');
  let line = '', yy = y;
  for (const word of words) {
    const trial = line ? line + ' ' + word : word;
    if (ctx.measureText(trial).width > maxW && line) {
      text(line, x, yy, size, color, 'left', 500);
      line = word; yy += lh;
    } else line = trial;
  }
  if (line) text(line, x, yy, size, color, 'left', 500);
  return yy + lh;
}
function button(x, y, w, h, label, action, opts = {}) {
  S.buttons.push({ x, y, w, h, label, action, disabled: !!opts.disabled });
  const hover = S.mouse && S.mouse.x >= x && S.mouse.x <= x + w && S.mouse.y >= y && S.mouse.y <= y + h;
  ctx.fillStyle = opts.disabled ? '#3a3f4a' : hover ? '#8c5a2b' : (opts.color || '#5d4326');
  rr(x, y, w, h, 8); ctx.fill();
  ctx.strokeStyle = opts.disabled ? '#555c6a' : '#e8c47c';
  ctx.lineWidth = 1.5; ctx.stroke();
  text(label, x + w / 2, y + h / 2 + 1, opts.size || 16, opts.disabled ? '#9aa3b2' : '#fff3d6', 'center', 700);
}

function drawBackdrop(showSky = false) {
  const g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  g.addColorStop(0, '#17263b');
  g.addColorStop(0.55, '#1d3348');
  g.addColorStop(1, '#101c2a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // Distant drowned towers and a low moon (title/end screens only).
  if (showSky) {
  ctx.fillStyle = '#f6e7bd';
  ctx.beginPath(); ctx.arc(1180, 66, 30, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(23,38,59,0.55)';
  ctx.beginPath(); ctx.arc(1166, 58, 26, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(10,18,30,0.5)';
  for (let i = 0; i < 9; i++) {
    const x = i * 155 + tileRand(i, 3, 1) * 40;
    const h = 46 + tileRand(i, 7, 2) * 70;
    ctx.fillRect(x, 92 - h, 26, h);
    ctx.beginPath();
    ctx.moveTo(x - 4, 92 - h); ctx.lineTo(x + 13, 74 - h); ctx.lineTo(x + 30, 92 - h);
    ctx.closePath(); ctx.fill();
  }
  }
  // Lantern motes drifting up.
  const t = Date.now() / 1000;
  for (let i = 0; i < 36; i++) {
    const x = (tileRand(i, 11, 3) * VIEW_W + Math.sin(t * 0.4 + i) * 14) % VIEW_W;
    const y = VIEW_H - ((tileRand(i, 13, 4) * VIEW_H + t * (9 + i % 7)) % VIEW_H);
    ctx.fillStyle = 'rgba(255,205,110,' + (0.16 + 0.14 * Math.sin(t * 2 + i * 1.7)) + ')';
    ctx.beginPath(); ctx.arc(x, y, 1.8 + (i % 3), 0, Math.PI * 2); ctx.fill();
  }
}

function drawTile(x, y) {
  const ch = mission().map[y][x];
  const t = TERRAIN[ch];
  const px = BX + x * TILE, py = BY + y * TILE;
  ctx.fillStyle = (x + y) % 2 ? t.color : t.dark;
  ctx.fillRect(px, py, TILE, TILE);
  // Speckle texture, stable per tile.
  for (let i = 0; i < 7; i++) {
    ctx.fillStyle = 'rgba(0,0,0,' + (0.05 + tileRand(x, y, i) * 0.08) + ')';
    ctx.fillRect(px + tileRand(x, y, i + 20) * (TILE - 5), py + tileRand(x, y, i + 40) * (TILE - 4), 4, 2.5);
  }
  const cx = px + TILE / 2, cy = py + TILE / 2;
  if (ch === 'f') {
    for (const [ox, oy, s] of [[-13, 8, 1], [9, 10, 0.85], [0, -6, 1.1]]) {
      ctx.fillStyle = '#5a4030';
      ctx.fillRect(cx + ox - 2, cy + oy, 4, 10);
      ctx.fillStyle = '#2f5d3a';
      ctx.beginPath();
      ctx.moveTo(cx + ox, cy + oy - 22 * s);
      ctx.lineTo(cx + ox - 11 * s, cy + oy + 2);
      ctx.lineTo(cx + ox + 11 * s, cy + oy + 2);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#3f7a4c';
      ctx.beginPath();
      ctx.moveTo(cx + ox, cy + oy - 22 * s);
      ctx.lineTo(cx + ox - 6 * s, cy + oy - 4);
      ctx.lineTo(cx + ox + 6 * s, cy + oy - 4);
      ctx.closePath(); ctx.fill();
    }
  } else if (ch === '~') {
    ctx.strokeStyle = 'rgba(170,220,240,0.55)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const yy = py + 13 + i * 15 + Math.sin(Date.now() / 700 + x + i) * 2;
      ctx.beginPath();
      ctx.moveTo(px + 7, yy);
      ctx.quadraticCurveTo(px + 18, yy - 5, px + 28, yy);
      ctx.quadraticCurveTo(px + 38, yy + 5, px + 49, yy);
      ctx.stroke();
    }
  } else if (ch === 'h') {
    ctx.strokeStyle = 'rgba(120,90,40,0.65)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(px + 8, py + 42);
    ctx.quadraticCurveTo(cx, py + 10, px + 48, py + 42);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(px + 18, py + 44);
    ctx.quadraticCurveTo(cx, py + 22, px + 38, py + 44);
    ctx.stroke();
  } else if (ch === 'F') {
    ctx.fillStyle = '#6e5f45';
    ctx.fillRect(px + 8, py + 18, 40, 30);
    ctx.fillStyle = '#8c3b2e';
    ctx.beginPath();
    ctx.moveTo(px + 4, py + 20); ctx.lineTo(cx, py + 4); ctx.lineTo(px + 52, py + 20);
    ctx.closePath(); ctx.fill();
    const glow = 0.65 + 0.35 * Math.sin(Date.now() / 300 + x);
    ctx.fillStyle = 'rgba(255,205,110,' + glow + ')';
    ctx.beginPath(); ctx.arc(cx, py + 33, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3a2c1c';
    ctx.fillRect(cx - 4, py + 38, 8, 10);
  } else if (ch === 'r') {
    ctx.strokeStyle = '#4e463c';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(px + 10, py + 46); ctx.lineTo(px + 30, py + 14); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(px + 30, py + 14); ctx.lineTo(px + 46, py + 34); ctx.stroke();
    ctx.fillStyle = 'rgba(240,230,210,0.8)';
    ctx.beginPath();
    ctx.moveTo(px + 30, py + 16); ctx.lineTo(px + 44, py + 32); ctx.lineTo(px + 30, py + 34);
    ctx.closePath(); ctx.fill();
  } else if (ch === '=') {
    ctx.strokeStyle = 'rgba(70,60,45,0.5)';
    ctx.lineWidth = 2;
    ctx.strokeRect(px + 4.5, py + 4.5, TILE - 9, TILE - 9);
    ctx.beginPath(); ctx.moveTo(px + 4, cy); ctx.lineTo(px + TILE - 4, cy); ctx.stroke();
  } else if (ch === 's') {
    ctx.fillStyle = '#b39b5e';
    ctx.fillRect(cx - 3, py + 12, 6, 26);
    ctx.fillRect(cx - 11, py + 18, 22, 5);
    ctx.fillStyle = 'rgba(255,225,150,0.8)';
    ctx.beginPath(); ctx.arc(cx, py + 11, 5, 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = 'rgba(20,26,36,0.28)';
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
}

function drawUnit(u) {
  const c = CLASSES[u.cls];
  const cx = BX + u.px * TILE + TILE / 2;
  const cy = BY + u.py * TILE + TILE / 2;
  const bob = Math.sin(Date.now() / 420 + u.x * 1.3 + u.y) * 1.6;
  ctx.save();
  if (u.acted && u.side === 'hero') ctx.globalAlpha = 0.55;
  // Shadow and side ring.
  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  ctx.beginPath(); ctx.ellipse(cx, cy + 20, 17, 6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = u.side === 'hero' ? '#ffd98a' : '#ff7a5e';
  ctx.lineWidth = S.selected === u ? 3.5 : 2;
  ctx.beginPath(); ctx.ellipse(cx, cy + 19, 18, 7, 0, 0, Math.PI * 2); ctx.stroke();
  // Cloak body.
  ctx.fillStyle = u.flash > 0 ? '#ffffff' : c.cloak;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 12 + bob);
  ctx.quadraticCurveTo(cx + 15, cy + 2 + bob, cx + 13, cy + 19);
  ctx.lineTo(cx - 13, cy + 19);
  ctx.quadraticCurveTo(cx - 15, cy + 2 + bob, cx, cy - 12 + bob);
  ctx.fill();
  // Sash in class colour.
  ctx.strokeStyle = c.color;
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(cx - 9, cy + 4 + bob); ctx.lineTo(cx + 9, cy + 12 + bob); ctx.stroke();
  // Head and hood/helm.
  ctx.fillStyle = u.flash > 0 ? '#fff' : '#eec39a';
  ctx.beginPath(); ctx.arc(cx, cy - 15 + bob, 8.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = c.color;
  ctx.beginPath(); ctx.arc(cx, cy - 18 + bob, 9, Math.PI, Math.PI * 2); ctx.fill();
  ctx.fillRect(cx - 9, cy - 19 + bob, 18, 3.5);
  // Eyes.
  ctx.fillStyle = '#26303c';
  ctx.fillRect(cx - 4.5, cy - 15 + bob, 2.4, 2.4);
  ctx.fillRect(cx + 2.2, cy - 15 + bob, 2.4, 2.4);
  // Weapon glyph by class family.
  ctx.strokeStyle = '#f4ead2';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  const wx = cx + 13, wy = cy + 2 + bob;
  if (['archer', 'arbalist'].includes(u.cls)) {
    ctx.beginPath(); ctx.arc(wx, wy, 10, -1.2, 1.2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(wx + 3.6, wy - 9.3); ctx.lineTo(wx + 3.6, wy + 9.3); ctx.stroke();
  } else if (['tidecaller', 'hexer'].includes(u.cls)) {
    ctx.beginPath(); ctx.moveTo(wx, wy + 10); ctx.lineTo(wx, wy - 10); ctx.stroke();
    ctx.fillStyle = c.color;
    ctx.beginPath(); ctx.arc(wx, wy - 13, 4.5, 0, Math.PI * 2); ctx.fill();
  } else if (u.cls === 'scout' || u.cls === 'skirmisher') {
    ctx.beginPath(); ctx.moveTo(wx - 4, wy + 8); ctx.lineTo(wx + 5, wy - 8); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(wx + 5, wy + 8); ctx.lineTo(wx - 3, wy - 6); ctx.stroke();
  } else if (u.cls === 'warden' || u.cls === 'brute') {
    ctx.beginPath(); ctx.moveTo(wx, wy - 12); ctx.lineTo(wx, wy + 10); ctx.stroke();
    ctx.fillStyle = '#9aa7b5';
    ctx.fillRect(wx - 6, wy - 16, 12, 7);
  } else {
    ctx.beginPath(); ctx.moveTo(wx - 5, wy + 9); ctx.lineTo(wx + 6, wy - 11); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(wx - 1, wy + 2); ctx.lineTo(wx + 5, wy + 6); ctx.stroke();
  }
  if (u.cls === 'captain') {
    // The salt banner itself.
    ctx.strokeStyle = '#6e4f2a'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(cx - 14, cy + 18); ctx.lineTo(cx - 14, cy - 30 + bob); ctx.stroke();
    ctx.fillStyle = '#8c3b2e';
    const wave = Math.sin(Date.now() / 260) * 2.5;
    ctx.beginPath();
    ctx.moveTo(cx - 14, cy - 30 + bob);
    ctx.quadraticCurveTo(cx + 2, cy - 33 + wave, cx + 12, cy - 27 + bob);
    ctx.quadraticCurveTo(cx + 1, cy - 21 + wave, cx - 14, cy - 18 + bob);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f2c14e';
    ctx.beginPath(); ctx.arc(cx - 4, cy - 24 + bob, 3.4, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
  if (u.flash > 0) u.flash = Math.max(0, u.flash - 0.06);
  // HP bar.
  const bw = 40;
  ctx.fillStyle = 'rgba(10,14,20,0.75)';
  ctx.fillRect(cx - bw / 2 - 1, cy + 24, bw + 2, 7);
  const frac = u.hp / u.maxHp;
  ctx.fillStyle = frac > 0.5 ? '#7ed37e' : frac > 0.25 ? '#f2c14e' : '#ff6b5e';
  ctx.fillRect(cx - bw / 2, cy + 25, bw * frac, 5);
  text(u.hp + '', cx, cy + 27.5, 9, '#10161f', 'center', 800);
}

function panel(x, y, w, h, title) {
  ctx.fillStyle = 'rgba(16,26,40,0.88)';
  rr(x, y, w, h, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(232,196,124,0.55)';
  ctx.lineWidth = 1.5; ctx.stroke();
  if (title) text(title, x + 16, y + 22, 15, '#e8c47c', 'left', 800);
}

function currentInfoUnit() {
  if (S.hover) {
    const u = unitAt(S.hover.x, S.hover.y);
    if (u) return u;
  }
  return S.selected || heroes().find((u) => !u.acted) || heroes()[0] || null;
}

function drawLeftPanel() {
  panel(16, 96, 244, 504, 'BANNER COMPANY');
  const u = currentInfoUnit();
  let y = 140;
  if (u) {
    const c = CLASSES[u.cls];
    text(u.name, 32, y, 21, u.side === 'hero' ? '#fff3d6' : '#ffb59d', 'left', 800);
    y += 26;
    text(c.title + ' · ' + c.weapon, 32, y, (c.title + c.weapon).length > 34 ? 11.5 : 13.5, '#cdbb8d');
    y += 30;
    // HP bar big.
    ctx.fillStyle = '#0d141f'; rr(32, y - 9, 212, 18, 6); ctx.fill();
    const frac = u.hp / u.maxHp;
    ctx.fillStyle = frac > 0.5 ? '#7ed37e' : frac > 0.25 ? '#f2c14e' : '#ff6b5e';
    rr(34, y - 7, 208 * frac, 14, 5); ctx.fill();
    text('HP ' + u.hp + ' / ' + u.maxHp, 139, y + 2, 13, '#10161f', 'center', 800);
    text('HP ' + u.hp + ' / ' + u.maxHp, 138, y + 1, 13, '#ffffff', 'center', 800);
    y += 34;
    const [lo, hi] = weaponRange(u);
    const rows = [
      ['Attack', u.atk + (u.buffAtk ? ' (+' + u.buffAtk + ')' : '')],
      ['Defence', u.def], ['Speed', u.spd], ['Move', u.move],
      ['Range', lo === hi ? lo : lo + '–' + hi],
      ['Hit / Crit', u.hit + '% / ' + u.crit + '%'],
    ];
    rows.forEach(([k, v], i) => {
      const colX = 32 + (i % 2) * 112;
      const rowY = y + Math.floor(i / 2) * 42;
      text(k.toUpperCase(), colX, rowY, 10.5, '#8fa3ba', 'left', 700);
      text(v + '', colX, rowY + 17, 18, '#f4ead2', 'left', 800);
    });
    y += 140;
    if (u.side === 'hero') {
      text('★ ' + c.ability + (u.cooldown ? '  (ready in ' + u.cooldown + ')' : ''), 32, y, 14.5, '#e8c47c', 'left', 800);
      y = wrap(c.abilityText, 32, y + 22, 212, 13, '#e8dcc0', 18) + 6;
    }
    y = wrap(c.blurb, 32, y, 212, 12.5, '#a9b8c9', 17) + 8;
  }
  // Terrain under cursor/hover.
  const cell = S.hover || S.cursor;
  if (cell && cell.x >= 0 && cell.x < W && cell.y >= 0 && cell.y < H) {
    const t = terrainAt(cell.x, cell.y);
    ctx.strokeStyle = 'rgba(232,196,124,0.35)';
    ctx.beginPath(); ctx.moveTo(32, 492); ctx.lineTo(244, 492); ctx.stroke();
    text('TERRAIN · ' + t.name, 32, 516, 14, '#e8c47c', 'left', 800);
    const bits = [];
    if (t.blocked) bits.push('impassable');
    else bits.push('move cost ' + t.cost);
    if (t.def) bits.push('+' + t.def + ' defence');
    if (t.avoid) bits.push('+' + t.avoid + ' avoid');
    if (t.rangeBonus) bits.push('+1 bow range');
    if (t.heal) bits.push('heals ' + t.heal + '/turn');
    wrap(bits.join(' · ') || 'open ground', 32, 540, 212, 13.5, '#e8dcc0', 18);
  }
  // Forecast when aiming at a foe.
  if (S.selected && S.hover && (S.phase === 'attack' || S.phase === 'ability' || S.phase === 'moved')) {
    const foe = unitAt(S.hover.x, S.hover.y);
    if (foe && foe.side === 'foe' && inRange(S.selected, foe)) {
      const f = forecast(S.selected, foe);
      ctx.fillStyle = 'rgba(90,32,24,0.92)';
      rr(28, 556, 220, 34, 8); ctx.fill();
      text('Forecast: ' + f.dmg + '×' + f.strikes + ' dmg · ' + f.hit + '% hit · ' + f.crit + '% crit',
        138, 574, 13, '#ffd9c9', 'center', 700);
    }
  }
}

function drawRightPanel() {
  panel(964, 96, 300, 504, 'TURN ORDER · BY SPEED');
  const order = S.units.filter((u) => !u.dead).slice().sort((a, b) => b.spd - a.spd);
  let y = 142;
  for (const u of order) {
    const c = CLASSES[u.cls];
    ctx.fillStyle = S.selected === u ? 'rgba(242,193,78,0.22)' : 'rgba(255,255,255,0.04)';
    rr(980, y - 13, 268, 26, 6); ctx.fill();
    ctx.fillStyle = c.color;
    ctx.beginPath(); ctx.arc(996, y, 7, 0, Math.PI * 2); ctx.fill();
    text(u.name, 1012, y, 14, u.side === 'hero' ? '#f4ead2' : '#ffb59d', 'left', 700);
    text('SPD ' + u.spd, 1170, y, 12, '#8fa3ba', 'left', 700);
    text(u.hp + '/' + u.maxHp, 1240, y, 12.5, '#e8dcc0', 'right', 700);
    if (u.side === 'hero' && u.acted) text('✓ done', 1128, y, 11.5, '#7ed37e', 'left', 700);
    y += 30;
    if (y > 452) break;
  }
  ctx.strokeStyle = 'rgba(232,196,124,0.35)';
  ctx.beginPath(); ctx.moveTo(980, 466); ctx.lineTo(1248, 466); ctx.stroke();
  text('CHRONICLE', 980, 486, 13, '#e8c47c', 'left', 800);
  let ly = 510;
  for (const line of S.log.slice(0, 4)) {
    ly = wrap('• ' + line, 980, ly, 268, 12.5, '#c9d4e2', 16) + 3;
    if (ly > 592) break;
  }
}

function drawBoard() {
  // Board frame.
  ctx.fillStyle = 'rgba(10,16,26,0.9)';
  rr(BX - 10, BY - 10, W * TILE + 20, H * TILE + 20, 14); ctx.fill();
  ctx.strokeStyle = 'rgba(232,196,124,0.7)';
  ctx.lineWidth = 2; ctx.stroke();
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) drawTile(x, y);

  const sel = S.selected;
  if (sel && S.mode === 'play' && !S.busy) {
    if (S.phase === 'select' && !sel.moved) {
      for (const k of reachable(sel).keys()) {
        const [x, y] = k.split(',').map(Number);
        ctx.fillStyle = 'rgba(90,170,255,0.34)';
        ctx.fillRect(BX + x * TILE + 2, BY + y * TILE + 2, TILE - 4, TILE - 4);
      }
      // Foes attackable after some move get a red corner mark.
      const reach = reachable(sel);
      for (const foe of foes()) {
        let can = false;
        for (const k of reach.keys()) {
          const [x, y] = k.split(',').map(Number);
          if (inRange(sel, foe, x, y)) { can = true; break; }
        }
        if (can) {
          ctx.strokeStyle = '#ff5e4d'; ctx.lineWidth = 3;
          ctx.strokeRect(BX + foe.x * TILE + 3, BY + foe.y * TILE + 3, TILE - 6, TILE - 6);
        }
      }
    }
    if (S.phase === 'attack' || S.phase === 'moved') {
      for (const foe of targetsFrom(sel)) {
        ctx.fillStyle = 'rgba(255,80,60,0.30)';
        ctx.fillRect(BX + foe.x * TILE + 2, BY + foe.y * TILE + 2, TILE - 4, TILE - 4);
        ctx.strokeStyle = '#ff5e4d'; ctx.lineWidth = 3;
        ctx.strokeRect(BX + foe.x * TILE + 3, BY + foe.y * TILE + 3, TILE - 6, TILE - 6);
      }
    }
    if (S.phase === 'ability') {
      for (const t of abilityTargets(sel)) {
        ctx.fillStyle = 'rgba(140,227,136,0.34)';
        ctx.fillRect(BX + t.x * TILE + 2, BY + t.y * TILE + 2, TILE - 4, TILE - 4);
        ctx.strokeStyle = '#8fe388'; ctx.lineWidth = 2.5;
        ctx.strokeRect(BX + t.x * TILE + 3, BY + t.y * TILE + 3, TILE - 6, TILE - 6);
      }
    }
  }
  // Cursor.
  const cur = S.hover || S.cursor;
  if (cur && S.mode === 'play') {
    ctx.strokeStyle = '#fff3d6'; ctx.lineWidth = 2.5;
    const px = BX + cur.x * TILE, py = BY + cur.y * TILE;
    for (const [ox, oy, dx, dy] of [[0, 0, 1, 1], [TILE, 0, -1, 1], [0, TILE, 1, -1], [TILE, TILE, -1, -1]]) {
      ctx.beginPath();
      ctx.moveTo(px + ox + dx * 13, py + oy);
      ctx.lineTo(px + ox, py + oy);
      ctx.lineTo(px + ox, py + oy + dy * 13);
      ctx.stroke();
    }
  }
  const sorted = S.units.filter((u) => !u.dead).slice().sort((a, b) => a.py - b.py);
  for (const u of sorted) drawUnit(u);
  // Particles and floating numbers.
  for (const p of S.particles) {
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  const now = Date.now();
  for (const f of S.floats) {
    const age = (now - f.born) / 1000;
    ctx.globalAlpha = clamp(1.4 - age, 0, 1);
    text(f.text, BX + f.x * TILE + TILE / 2, BY + f.y * TILE - 6 - age * 34, 19, f.color, 'center', 800);
  }
  ctx.globalAlpha = 1;
  S.floats = S.floats.filter((f) => now - f.born < 1400);
  S.particles = S.particles.filter((p) => p.life > 0);
  for (const p of S.particles) { p.x += p.vx; p.y += p.vy; p.vy += 0.09; p.life -= 0.028; }
}

function drawTopBar() {
  ctx.fillStyle = 'rgba(13,22,36,0.92)';
  ctx.fillRect(0, 0, VIEW_W, 80);
  ctx.strokeStyle = 'rgba(232,196,124,0.5)';
  ctx.beginPath(); ctx.moveTo(0, 80); ctx.lineTo(VIEW_W, 80); ctx.stroke();
  text('⚑ SALTBANNER TACTICS', 24, 30, 24, '#fff3d6', 'left', 800);
  text(mission().name + '  ·  Turn ' + S.turn + '  ·  ' + mission().objective, 24, 58, 14.5, '#cdbb8d');
  const phaseLabel = S.mode === 'enemy' ? 'ASHEN TIDE PHASE' :
    S.selected ? S.selected.name + ' — ' + ({ select: 'choose a blue tile to move', moved: 'attack, use an ability, or wait', attack: 'choose a red foe', ability: 'choose a green target' }[S.phase] || '') :
    'Select a hero (click, Tab, or arrows + Enter)';
  text(phaseLabel, 640, 40, 16, S.mode === 'enemy' ? '#ff9d85' : '#a8d8ea', 'center', 700);
  button(964, 16, 132, 48, S.mode === 'enemy' ? 'Enemy…' : 'End Turn (E)', endTurn,
    { disabled: S.mode !== 'play' || S.busy, color: '#7a3b2e' });
  button(1108, 16, 72, 48, 'Help', () => { S.showHelp = !S.showHelp; }, { size: 15 });
  button(1190, 16, 72, 48, muted ? 'Muted' : 'Sound', () => { muted = !muted; }, { size: 15 });
}

function drawActionBar() {
  ctx.fillStyle = 'rgba(13,22,36,0.92)';
  ctx.fillRect(0, 616, VIEW_W, 104);
  ctx.strokeStyle = 'rgba(232,196,124,0.5)';
  ctx.beginPath(); ctx.moveTo(0, 616); ctx.lineTo(VIEW_W, 616); ctx.stroke();
  const sel = S.selected;
  if (sel && S.mode === 'play' && (S.phase === 'moved' || S.phase === 'attack' || S.phase === 'ability')) {
    const c = CLASSES[sel.cls];
    const canAttack = targetsFrom(sel).length > 0;
    const canAbility = abilityTargets(sel).length > 0;
    button(276, 640, 190, 56, '⚔ Attack', () => { S.phase = 'attack'; sfx.select(); },
      { disabled: !canAttack || S.busy, color: S.phase === 'attack' ? '#8c3b2e' : undefined });
    button(482, 640, 250, 56, '★ ' + c.ability, () => { S.phase = 'ability'; sfx.select(); },
      { disabled: !canAbility || S.busy, color: S.phase === 'ability' ? '#3f6b3a' : undefined, size: 15 });
    button(748, 640, 150, 56, 'Wait', () => { log(sel.name + ' holds position.'); finishUnit(sel); },
      { disabled: S.busy });
    button(914, 640, 150, 56, '↩ Undo move', undoMove, { disabled: S.busy || !S.preMove });
    text(canAttack ? 'Red foes are in weapon range — hover for the forecast, click to strike.'
      : 'No foe in weapon range from here. Ability, wait, or undo the move.',
      276, 630, 13.5, '#a9b8c9');
  } else {
    text('Blue tiles are movement (terrain costs apply) · red frames are foes you can reach and strike · ' +
      'forests & forts grant defence · dunes extend bow range · speed +4 strikes twice.',
      640, 648, 15, '#c9d4e2', 'center', 500);
    text('Heroes left to act: ' + heroes().filter((u) => !u.acted).length + ' / ' + heroes().length +
      '   ·   Foes remaining: ' + foes().length +
      '   ·   Par for this mission: ' + mission().par + ' turns',
      640, 678, 15, '#e8c47c', 'center', 700);
  }
}

function drawBanner() {
  if (!S.banner || Date.now() > S.banner.until) return;
  const remain = S.banner.until - Date.now();
  ctx.globalAlpha = clamp(remain / 500, 0, 1);
  ctx.fillStyle = 'rgba(13,22,36,0.88)';
  rr(390, 300, 500, 104, 16); ctx.fill();
  ctx.strokeStyle = '#e8c47c'; ctx.lineWidth = 2; ctx.stroke();
  text(S.banner.text, 640, 338, 34, '#fff3d6', 'center', 800);
  text(S.banner.sub, 640, 376, 16, '#cdbb8d', 'center', 600);
  ctx.globalAlpha = 1;
}

function drawHelp() {
  ctx.fillStyle = 'rgba(8,13,22,0.82)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  panel(290, 70, 700, 580, '');
  text('HOW TO COMMAND THE BANNER', 640, 112, 27, '#fff3d6', 'center', 800);
  const lines = [
    'Goal — clear three missions on the drowned coast. If every hero falls, the banner goes under.',
    'Move — click a hero, then a blue tile. Terrain costs movement: reedwood and dunes cost 2,',
    'black water is impassable, and you cannot pass through a foe.',
    'Attack — after moving, red foes are in weapon range. Hover for the forecast (damage × strikes,',
    'hit %, crit %). Defenders counter if they can reach you; a speed lead of 4 strikes twice.',
    'Abilities — every hero has a signature skill on a 3-turn cooldown: rally, charge, volley,',
    'mend, eelstep. The green tiles are its legal targets.',
    'Terrain — reedwood +1 defence/+18 avoid · dune crest +1 bow range · lantern fort heals 4',
    'and guards hard · wreck reef +2 defence · shrine sand heals 2.',
    'Enemy phase — foes act fastest-first, hunt the wounded and your tidecaller, and take cover.',
    'Keys — arrows move the cursor, Enter selects/confirms, Tab cycles heroes, Esc cancels or',
    'undoes a move, E ends the turn, H help, M mute. Mouse works for everything.',
  ];
  let y = 152;
  for (const line of lines) { text(line, 340, y, 15.5, '#e8dcc0', 'left', 500); y += 27; }
  y += 8;
  text('THE COMPANY', 340, y, 16, '#e8c47c', 'left', 800); y += 28;
  for (const h of HEROES) {
    const c = CLASSES[h.cls];
    text(h.name + ' — ' + c.title + ' · ' + c.ability + ': ' + c.abilityText, 340, y, 13.5, '#c9d4e2', 'left', 500);
    y += 24;
  }
  button(540, 584, 200, 48, 'Close (H)', () => { S.showHelp = false; });
}

function drawTitle() {
  drawBackdrop(true);
  // A painted causeway scene behind the title.
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    ctx.globalAlpha = 0.34;
    drawTile(x, y);
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = 'rgba(10,17,28,0.62)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  text('⚑', 640, 104, 44, '#f2c14e', 'center', 800);
  text('SALTBANNER', 640, 168, 76, '#fff3d6', 'center', 800);
  text('T A C T I C S', 640, 222, 34, '#e8c47c', 'center', 700);
  text('Five heroes. Three causeways. One banner the tide has not taken — yet.',
    640, 262, 18, '#d9e6f2', 'center', 500);
  panel(340, 296, 600, 252, '');
  text('THE CAMPAIGN', 640, 326, 16, '#e8c47c', 'center', 800);
  MISSIONS.forEach((m, i) => {
    text(m.name, 400, 358 + i * 34, 17, '#f4ead2', 'left', 700);
    text(m.objective, 880, 358 + i * 34, 13.5, '#a9b8c9', 'right', 500);
  });
  text('DIFFICULTY', 640, 472, 14, '#e8c47c', 'center', 800);
  Object.entries(DIFFICULTY).forEach(([keyName, d], i) => {
    button(400 + i * 168, 490, 156, 44, d.label, () => { S.difficulty = keyName; sfx.select(); },
      { color: S.difficulty === keyName ? '#8c5a2b' : '#33455c', size: 15 });
  });
  button(490, 566, 300, 62, '▶  Raise the Banner', () => {
    S.kills = 0; S.turnsTotal = 0; S.startedAt = Date.now();
    startMission(0, false);
    sfx.turn();
  }, { size: 20, color: '#7a3b2e' });
  button(816, 566, 150, 62, 'How to Play', () => { S.showHelp = true; }, { size: 16 });
  text('Mouse + keyboard · grid tactics with terrain, ranges, forecasts, abilities and enemy AI',
    640, 662, 14, '#8fa3ba', 'center', 500);
  if (S.showHelp) drawHelp();
}

function drawEnd() {
  drawBackdrop(true);
  drawBoard();
  ctx.fillStyle = 'rgba(8,13,22,0.72)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  panel(340, 170, 600, 380, '');
  if (S.mode === 'clear') {
    text('MISSION CLEAR', 640, 238, 44, '#fff3d6', 'center', 800);
    text(mission().name + ' is held. The lanterns burn again.', 640, 284, 17, '#d9e6f2', 'center', 500);
    text('Cleared in ' + S.turn + ' turns (par ' + mission().par + ') · foes felled: ' + S.kills,
      640, 322, 16, '#e8c47c', 'center', 700);
    text('The company rests: +8 HP before the next causeway.', 640, 352, 15, '#a9b8c9', 'center', 500);
    button(470, 404, 340, 62, '▶  Next Mission', () => startMission(S.mission + 1, true),
      { size: 20, color: '#7a3b2e' });
  } else if (S.mode === 'victory') {
    text('⚑  THE BANNER HOLDS', 640, 232, 42, '#fff3d6', 'center', 800);
    wrap('The Warden sinks beneath its own anchor, and for the first time in a hundred tides ' +
      'the causeway lanterns burn from shore to shore. Mara plants the salt banner in dry ground.',
      420, 286, 440, 16, '#d9e6f2', 24);
    text('Total turns: ' + (S.turnsTotal + S.turn) + ' · foes felled: ' + S.kills +
      ' · difficulty: ' + DIFFICULTY[S.difficulty].label, 640, 386, 16, '#e8c47c', 'center', 700);
    button(470, 424, 340, 62, '▶  Play Again', () => {
      S.kills = 0; S.turnsTotal = 0; startMission(0, false);
    }, { size: 20, color: '#7a3b2e' });
  } else {
    text('THE BANNER GOES UNDER', 640, 238, 40, '#ffb59d', 'center', 800);
    wrap('Black water closes over the causeway. Somewhere below, a bell rings once — ' +
      'and the company, stubborn as salt, starts climbing back toward the light.',
      420, 292, 440, 16, '#d9e6f2', 24);
    text('Fell on ' + mission().name + ', turn ' + S.turn + ' · foes felled: ' + S.kills,
      640, 384, 16, '#e8c47c', 'center', 700);
    button(410, 424, 220, 62, '↻  Retry Mission', () => startMission(S.mission, false), { size: 18 });
    button(650, 424, 220, 62, 'New Campaign', () => {
      S.kills = 0; S.turnsTotal = 0; startMission(0, false);
    }, { size: 18, color: '#7a3b2e' });
  }
}

function render() {
  S.buttons = [];
  if (S.mode === 'title') { drawTitle(); return; }
  if (['clear', 'victory', 'defeat'].includes(S.mode)) { drawEnd(); return; }
  drawBackdrop();
  drawTopBar();
  drawLeftPanel();
  drawBoard();
  drawRightPanel();
  drawActionBar();
  drawBanner();
  if (S.showHelp) drawHelp();
}

// ---------- input ----------
function undoMove() {
  const sel = S.selected;
  if (!sel || !S.preMove || S.busy) return;
  sel.x = S.preMove.x; sel.y = S.preMove.y;
  sel.px = sel.x; sel.py = sel.y;
  sel.moved = false;
  sel.chargeReady = false;
  S.preMove = null;
  S.phase = 'select';
  log(sel.name + ' steps back.');
  sfx.select();
}

function endTurn() {
  if (S.mode !== 'play' || S.busy) return;
  for (const u of heroes()) u.acted = true;
  S.selected = null;
  S.phase = 'select';
  log('The company holds its breath…');
  enemyPhase();
}

async function heroMove(unit, x, y) {
  S.busy = true;
  S.preMove = { x: unit.x, y: unit.y };
  S.movedTiles = reachable(unit).get(key(x, y)) || 0;
  await animateMove(unit, x, y);
  unit.moved = true;
  unit.chargeReady = unit.cls === 'lancer' && S.movedTiles >= 3;
  if (unit.chargeReady) log(unit.name + ' builds a Breakwater Charge (+6 damage)!');
  log(unit.name + ' moves to the ' + terrainAt(x, y).name + '.');
  sfx.move();
  S.phase = 'moved';
  S.busy = false;
}

async function heroAttack(unit, foe) {
  S.busy = true;
  await doAttack(unit, foe);
  S.busy = false;
  finishUnit(unit);
}

function handleTile(x, y) {
  if (S.mode !== 'play' || S.busy || S.showHelp) return;
  S.cursor = { x, y };
  const clicked = unitAt(x, y);
  const sel = S.selected;
  if (sel && S.phase === 'attack') {
    if (clicked && clicked.side === 'foe' && inRange(sel, clicked)) { heroAttack(sel, clicked); return; }
    S.phase = 'moved';
    return;
  }
  if (sel && S.phase === 'ability') {
    const target = abilityTargets(sel).find((t) => t.x === x && t.y === y);
    if (target) {
      S.busy = true;
      useAbility(sel, target.tile ? target : (clicked || target)).then(() => { S.busy = false; });
      return;
    }
    S.phase = 'moved';
    return;
  }
  if (sel && S.phase === 'moved') {
    if (clicked && clicked.side === 'foe' && inRange(sel, clicked)) { heroAttack(sel, clicked); return; }
    return;
  }
  if (sel && S.phase === 'select') {
    if (clicked === sel) {
      // Stay put and act from here.
      S.preMove = { x: sel.x, y: sel.y };
      sel.moved = true;
      S.phase = 'moved';
      sfx.select();
      return;
    }
    if (clicked && clicked.side === 'foe' && inRange(sel, clicked)) {
      S.preMove = { x: sel.x, y: sel.y };
      heroAttack(sel, clicked);
      return;
    }
    if (reachable(sel).has(key(x, y)) && !clicked) { heroMove(sel, x, y); return; }
  }
  if (clicked && clicked.side === 'hero' && !clicked.acted) {
    S.selected = clicked;
    S.phase = 'select';
    S.preMove = null;
    sfx.select();
    announce(clicked.name + ' selected. ' + CLASSES[clicked.cls].title + '.');
    return;
  }
  if (clicked && clicked.side === 'hero' && clicked.acted) {
    log(clicked.name + ' has already acted this turn.');
  }
}

function toView(evt) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (evt.clientX - rect.left) * VIEW_W / rect.width,
    y: (evt.clientY - rect.top) * VIEW_H / rect.height,
  };
}
canvas.addEventListener('pointermove', (evt) => {
  const p = toView(evt);
  S.mouse = p;
  const x = Math.floor((p.x - BX) / TILE);
  const y = Math.floor((p.y - BY) / TILE);
  S.hover = (x >= 0 && x < W && y >= 0 && y < H) ? { x, y } : null;
});
canvas.addEventListener('pointerdown', (evt) => {
  const p = toView(evt);
  for (const b of [...S.buttons].reverse()) {
    if (!b.disabled && p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) {
      b.action();
      return;
    }
  }
  const x = Math.floor((p.x - BX) / TILE);
  const y = Math.floor((p.y - BY) / TILE);
  if (x >= 0 && x < W && y >= 0 && y < H) handleTile(x, y);
});
window.addEventListener('keydown', (evt) => {
  const k = evt.key.toLowerCase();
  if (k === 'h') { S.showHelp = !S.showHelp; return; }
  if (k === 'm') { muted = !muted; return; }
  if (S.mode === 'title' && (k === 'enter' || k === ' ')) {
    S.kills = 0; S.turnsTotal = 0; startMission(0, false); return;
  }
  if (S.mode !== 'play') return;
  if (k === 'e') { endTurn(); return; }
  if (k === 'escape') {
    if (S.showHelp) S.showHelp = false;
    else if (S.phase === 'attack' || S.phase === 'ability') S.phase = 'moved';
    else if (S.phase === 'moved') undoMove();
    else S.selected = null;
    return;
  }
  if (k === 'tab') {
    evt.preventDefault();
    const ready = heroes().filter((u) => !u.acted);
    if (ready.length) {
      const idx = ready.indexOf(S.selected);
      S.selected = ready[(idx + 1) % ready.length];
      S.phase = 'select';
      S.cursor = { x: S.selected.x, y: S.selected.y };
      sfx.select();
    }
    return;
  }
  const dirs = { arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1], arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0] };
  if (dirs[k]) {
    evt.preventDefault();
    S.cursor.x = clamp(S.cursor.x + dirs[k][0], 0, W - 1);
    S.cursor.y = clamp(S.cursor.y + dirs[k][1], 0, H - 1);
    S.hover = null;
    return;
  }
  if (k === 'enter' || k === ' ') {
    evt.preventDefault();
    handleTile(S.cursor.x, S.cursor.y);
  }
});

// ---------- screenshot staging + boot ----------
function stageShot(name) {
  if (name === 'title') {
    startMission(0, false);
    S.mode = 'title';
    S.banner = null;
    return;
  }
  if (name === 'move') {
    startMission(0, false);
    S.banner = null;
    const mara = heroes()[0];
    mara.x = 4; mara.y = 4; mara.px = 4; mara.py = 4;
    heroes()[1].x = 3; heroes()[1].y = 3; heroes()[1].px = 3; heroes()[1].py = 3;
    S.selected = mara;
    S.phase = 'select';
    S.hover = { x: 5, y: 4 };
    S.cursor = { x: 5, y: 4 };
    return;
  }
  if (name === 'battle') {
    startMission(2, false);
    S.banner = null;
    S.turn = 4;
    const mara = heroes()[0];
    mara.x = 8; mara.y = 4; mara.px = 8; mara.py = 4;
    const odo = heroes()[1];
    odo.x = 6; odo.y = 3; odo.px = 6; odo.py = 3;
    const sef = heroes()[2];
    sef.x = 5; sef.y = 2; sef.px = 5; sef.py = 2;
    const brute = foes().find((f) => f.cls === 'brute');
    brute.x = 7; brute.y = 3; brute.px = 7; brute.py = 3;
    const warden = foes().find((f) => f.cls === 'warden');
    warden.hp = 27;
    S.selected = mara;
    S.phase = 'moved';
    S.preMove = { x: 5, y: 4 };
    S.hover = { x: warden.x, y: warden.y };
    S.log = ['Mara Vane hits The Warden for 9 (critical!).',
      'Ilya Moss mends Odo Pell for 12.',
      'The Warden’s chains lash the neighbours for 4.',
      'Objective: Bring down the Warden of the Deep Toll.'];
    return;
  }
  if (name === 'ambush') {
    startMission(1, false);
    S.banner = null;
    S.turn = 3;
    heroes()[4].x = 6; heroes()[4].y = 5; heroes()[4].px = 6; heroes()[4].py = 5;
    S.selected = heroes()[4];
    S.phase = 'select';
    S.hover = { x: 8, y: 4 };
    S.log = ['Nix eelsteps across the field.',
      'Ash Skirmisher A advances through the Reedwood.',
      'Sef Arlen uses Gull Volley!',
      'Objective: Defeat every ambusher — mind the hexers.'];
    return;
  }
  startMission(0, false);
  S.mode = 'title';
  S.banner = null;
}

function fitCanvas() {
  const scale = Math.min(window.innerWidth / VIEW_W, window.innerHeight / VIEW_H);
  canvas.width = VIEW_W;
  canvas.height = VIEW_H;
  canvas.style.width = Math.floor(VIEW_W * scale) + 'px';
  canvas.style.height = Math.floor(VIEW_H * scale) + 'px';
}
window.addEventListener('resize', fitCanvas);
fitCanvas();
stageShot(params.get('shot') || 'title');
function frame() {
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
