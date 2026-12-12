import { Sound } from './audio.js';

// ---------------------------------------------------------------------------
// Constantes do mundo (coordenadas virtuais; a tela é escalada para caber)
// ---------------------------------------------------------------------------
const W = 1600;
const H = 900;
const GRAVITY = 520;          // px/s²
const MAX_SPEED = 1050;       // px/s com força 100%
const WIND_ACC = 140;         // px/s² com vento máximo
const DT = 1 / 240;           // passo da física
const BLAST_R = 46;           // raio da cratera
const MAX_HP = 100;
const BARREL = 56;
const DRAG_FULL = 260;        // px de arrasto (em coordenadas do mundo) = 100% de força

const DIRT = 1;
const STEEL = 2;

const DIFFICULTIES = [
  { name: 'Fácil', powerErr: 0.07, angleErr: 4 },
  { name: 'Normal', powerErr: 0.035, angleErr: 2 },
  { name: 'Difícil', powerErr: 0.012, angleErr: 0.6 },
];

// ---------------------------------------------------------------------------
// Canvas e escala
// ---------------------------------------------------------------------------
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const view = { dpr: 1, cw: 0, ch: 0, scale: 1, offX: 0, offY: 0 };

function resize() {
  view.dpr = Math.min(window.devicePixelRatio || 1, 2);
  view.cw = window.innerWidth;
  view.ch = window.innerHeight;
  canvas.width = Math.round(view.cw * view.dpr);
  canvas.height = Math.round(view.ch * view.dpr);
  canvas.style.width = view.cw + 'px';
  canvas.style.height = view.ch + 'px';
  view.scale = Math.min(view.cw / W, view.ch / H);
  view.offX = (view.cw - W * view.scale) / 2;
  view.offY = (view.ch - H * view.scale) / 2;
}
window.addEventListener('resize', resize);
resize();

const toWorld = (cx, cy) => ({ x: (cx - view.offX) / view.scale, y: (cy - view.offY) / view.scale });

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const randn = () => {
  let u = 0, v = 0;
  while (!u) u = Math.random();
  while (!v) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
};
const hash = (x, y) => {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};

// ---------------------------------------------------------------------------
// Terreno (máscara por pixel, destrutível)
// ---------------------------------------------------------------------------
const mask = new Uint8Array(W * H);
const terrainCanvas = document.createElement('canvas');
terrainCanvas.width = W;
terrainCanvas.height = H;
const tctx = terrainCanvas.getContext('2d');
let terrainImg = null;
let edgeLeft = H, edgeRight = H;
let farHills = [];

function solidAt(x, y) {
  const ix = x | 0, iy = y | 0;
  if (ix < 0 || ix >= W || iy < 0 || iy >= H) return 0;
  return mask[iy * W + ix];
}

function fillEllipse(cx, cy, rx, ry, type) {
  for (let y = Math.max(0, (cy - ry) | 0); y < Math.min(H, cy + ry); y++) {
    for (let x = Math.max(0, (cx - rx) | 0); x < Math.min(W, cx + rx); x++) {
      const dx = (x - cx) / rx, dy = (y - cy) / ry;
      const wobble = 1 + 0.12 * Math.sin(Math.atan2(dy, dx) * 5 + cx);
      if (dx * dx + dy * dy < wobble) mask[y * W + x] = type;
    }
  }
}

function fillRect(x0, y0, w, h, type) {
  for (let y = Math.max(0, y0 | 0); y < Math.min(H, y0 + h); y++) {
    for (let x = Math.max(0, x0 | 0); x < Math.min(W, x0 + w); x++) mask[y * W + x] = type;
  }
}

function generateTerrain(bases) {
  mask.fill(0);
  const s1 = rand(0, 100), s2 = rand(0, 100);
  const groundY = 720;
  const peakX = W / 2 + rand(-90, 90);
  const peakH = rand(260, 400);
  const peakW = rand(150, 230);
  const heights = new Float32Array(W);

  for (let x = 0; x < W; x++) {
    let y = groundY + Math.sin(x * 0.0045 + s1) * 28 + Math.sin(x * 0.013 + s2) * 12;
    const d = (x - peakX) / peakW;
    y -= peakH * Math.exp(-d * d * 1.6);
    y += Math.sin(x * 0.05 + s1) * 4;
    for (const b of bases) {
      const dist = Math.abs(x - b.x);
      const flat = b.w / 2 + 30;
      if (dist < flat) y = b.groundY;
      else if (dist < flat + 80) {
        const t = (dist - flat) / 80;
        const k = t * t * (3 - 2 * t);
        y = b.groundY * (1 - k) + y * k;
      }
    }
    heights[x] = y;
    for (let yy = Math.max(0, y | 0); yy < H; yy++) mask[yy * W + x] = DIRT;
  }
  edgeLeft = heights[0];
  edgeRight = heights[W - 1];

  // Obstáculo de aço indestrutível no topo da montanha (às vezes)
  if (Math.random() < 0.65) {
    const pw = rand(26, 40), ph = rand(70, 150);
    const top = heights[peakX | 0];
    fillRect(peakX - pw / 2, top - ph, pw, ph + 30, STEEL);
  }

  // Ilhas flutuantes de terra
  const islands = Math.random() < 0.5 ? 2 : 3;
  for (let i = 0; i < islands; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const cx = peakX + side * rand(180, 330);
    const cy = rand(230, 430);
    fillEllipse(cx, cy, rand(55, 95), rand(22, 36), DIRT);
    if (Math.random() < 0.35) fillRect(cx - 40, cy - 6, 80, 12, STEEL);
  }

  // Fundo do mapa: rocha indestrutível
  fillRect(0, H - 14, W, 14, STEEL);

  paintTerrain();

  // Colinas decorativas ao fundo
  farHills = [];
  for (let layer = 0; layer < 2; layer++) {
    const pts = [];
    const base = 560 + layer * 60;
    const o = rand(0, 100);
    for (let x = -200; x <= W + 200; x += 40) {
      pts.push([x, base - 70 * (1 - layer * 0.4) * (0.5 + 0.5 * Math.sin(x * 0.006 + o)) - 30 * Math.sin(x * 0.017 + o * 2)]);
    }
    farHills.push(pts);
  }
}

function pixelColor(type, x, y, depth) {
  const n = hash(x, y);
  if (type === STEEL) {
    const stripe = ((x + y) >> 3) & 1 ? 8 : 0;
    const v = 105 + n * 20 + stripe;
    return [v, v + 6, v + 14];
  }
  if (depth < 7) return [70 + n * 25, 150 + n * 30, 55 + n * 15];
  if (depth < 10) return [70 + n * 20, 115 + n * 20, 45];
  const dark = Math.min(depth / 300, 0.45);
  return [(140 + n * 30) * (1 - dark), (95 + n * 22) * (1 - dark), (55 + n * 15) * (1 - dark)];
}

function paintTerrain() {
  terrainImg = tctx.createImageData(W, H);
  const d = terrainImg.data;
  for (let x = 0; x < W; x++) {
    let depth = 0, prev = 0;
    for (let y = 0; y < H; y++) {
      const i = y * W + x;
      const m = mask[i];
      if (!m) { depth = 0; prev = 0; continue; }
      if (m !== prev) depth = m === DIRT && prev === STEEL ? 12 : 0;
      prev = m;
      depth++;
      const [r, g, b] = pixelColor(m, x, y, depth);
      const p = i * 4;
      d[p] = r; d[p + 1] = g; d[p + 2] = b; d[p + 3] = 255;
    }
  }
  tctx.putImageData(terrainImg, 0, 0);
}

function carve(cx, cy, r) {
  const rim = r + 5;
  const x0 = Math.max(0, (cx - rim) | 0), x1 = Math.min(W - 1, (cx + rim) | 0);
  const y0 = Math.max(0, (cy - rim) | 0), y1 = Math.min(H - 1, (cy + rim) | 0);
  const d = terrainImg.data;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const i = y * W + x;
      if (mask[i] !== DIRT) continue;
      const dist = Math.hypot(x - cx, y - cy);
      const edge = r + hash(x, y) * 4 - 2;
      if (dist < edge) {
        mask[i] = 0;
        d[i * 4 + 3] = 0;
      } else if (dist < rim) {
        const p = i * 4;
        d[p] *= 0.55; d[p + 1] *= 0.5; d[p + 2] *= 0.5;
      }
    }
  }
  tctx.putImageData(terrainImg, 0, 0, x0, y0, x1 - x0 + 1, y1 - y0 + 1);
}

// ---------------------------------------------------------------------------
// Estado do jogo
// ---------------------------------------------------------------------------
const state = {
  mode: 'cpu',          // 'cpu' | 'pvp'
  difficulty: 1,
  phase: 'menu',        // menu | aiming | flying | settling | over
  bases: [],
  turn: 0,
  wind: 0,
  shell: null,
  trail: [],
  particles: [],
  clouds: [],
  shake: 0,
  settleTimer: 0,
  banner: { text: '', t: 0 },
  drag: null,
  ai: null,
  time: 0,
};

function makeBase(side) {
  const left = side === 0;
  return {
    side,
    name: left ? 'Azul' : 'Vermelho',
    color: left ? '#3d8bff' : '#ff4d4d',
    dark: left ? '#1f4f9e' : '#9e2323',
    x: left ? 150 : W - 150,
    groundY: 690 + rand(-20, 20),
    w: 118,
    h: 46,
    dir: left ? 1 : -1,
    angle: 45,
    power: 0.6,
    hp: MAX_HP,
    shownHp: MAX_HP,
    flash: 0,
  };
}

function pivot(b) {
  return { x: b.x, y: b.groundY - b.h - 6 };
}

function isHuman(b) {
  return state.mode === 'pvp' || b.side === 0;
}

function newGame(mode) {
  state.mode = mode;
  state.bases = [makeBase(0), makeBase(1)];
  generateTerrain(state.bases);
  state.turn = Math.random() < 0.5 ? 0 : 1;
  if (mode === 'cpu') state.turn = 0;
  state.wind = rand(-0.6, 0.6);
  state.shell = null;
  state.trail = [];
  state.particles = [];
  state.clouds = Array.from({ length: 7 }, () => ({ x: rand(-200, W + 200), y: rand(40, 260), s: rand(0.6, 1.4) }));
  state.shake = 0;
  hide(menuEl); hide(overEl); show(pauseBtn);
  startTurn();
}

function startTurn() {
  state.phase = 'aiming';
  const b = state.bases[state.turn];
  state.banner = { text: isHuman(b) && state.mode === 'cpu' ? 'Sua vez!' : `Vez do ${b.name}`, t: 1.6 };
  Sound.play('turn');
  state.ai = null;
  if (!isHuman(b)) {
    const plan = planShot(b, state.bases[1 - b.side]);
    state.ai = { ...plan, t: 0, fromA: b.angle, fromP: b.power };
  }
}

function nextTurn() {
  const [a, b] = state.bases;
  if (a.hp <= 0 || b.hp <= 0) return gameOver();
  state.turn = 1 - state.turn;
  state.wind = clamp(state.wind + rand(-0.45, 0.45), -1, 1);
  if (Math.random() < 0.15) state.wind = rand(-1, 1);
  startTurn();
}

function gameOver() {
  state.phase = 'over';
  const [a, b] = state.bases;
  let title, sub = '';
  if (a.hp <= 0 && b.hp <= 0) title = 'Empate!';
  else {
    const winner = a.hp > 0 ? a : b;
    if (state.mode === 'cpu') {
      title = winner.side === 0 ? 'Vitória!' : 'Derrota!';
      sub = winner.side === 0 ? 'Você destruiu a base inimiga.' : 'Sua base foi destruída.';
    } else {
      title = `${winner.name} venceu!`;
      sub = 'A base inimiga foi destruída.';
    }
  }
  overTitle.textContent = title;
  overSub.textContent = sub;
  Sound.play('win');
  setTimeout(() => { show(overEl); hide(pauseBtn); }, 900);
}

// ---------------------------------------------------------------------------
// Física do projétil
// ---------------------------------------------------------------------------
function launch(b) {
  const p = pivot(b);
  const a = (b.angle * Math.PI) / 180;
  const speed = b.power * MAX_SPEED;
  return {
    x: p.x + Math.cos(a) * BARREL * b.dir,
    y: p.y - Math.sin(a) * BARREL,
    vx: Math.cos(a) * speed * b.dir,
    vy: -Math.sin(a) * speed,
    t: 0,
    owner: b.side,
  };
}

function baseAt(x, y, ignore = -1) {
  for (const b of state.bases) {
    if (b.side === ignore) continue;
    if (x > b.x - b.w / 2 && x < b.x + b.w / 2 && y > b.groundY - b.h - 14 && y < b.groundY) return b;
  }
  return null;
}

// Avança um passo. Retorna null (voando), 'hit' (bateu em algo) ou 'out' (saiu do mapa).
function step(s, wind) {
  s.vx += wind * WIND_ACC * DT;
  s.vy += GRAVITY * DT;
  s.x += s.vx * DT;
  s.y += s.vy * DT;
  s.t += DT;
  if (s.x < -400 || s.x > W + 400 || s.y > H + 40) return 'out';
  if (solidAt(s.x, s.y) || baseAt(s.x, s.y, s.t < 0.2 ? s.owner : -1)) return 'hit';
  return null;
}

function fire() {
  const b = state.bases[state.turn];
  state.shell = launch(b);
  state.trail = [];
  state.phase = 'flying';
  Sound.play('fire');
  const p = pivot(b);
  const a = (b.angle * Math.PI) / 180;
  for (let i = 0; i < 14; i++) {
    state.particles.push({
      x: p.x + Math.cos(a) * BARREL * b.dir, y: p.y - Math.sin(a) * BARREL,
      vx: Math.cos(a) * b.dir * rand(40, 160) + rand(-30, 30), vy: -Math.sin(a) * rand(40, 160) + rand(-30, 30),
      life: rand(0.4, 0.9), max: 0.9, r: rand(6, 12), kind: 'smoke',
    });
  }
}

function explode(x, y) {
  carve(x, y, BLAST_R);
  state.shake = 14;
  Sound.play('explosion');
  if (navigator.vibrate) navigator.vibrate(60);

  for (const b of state.bases) {
    const nx = clamp(x, b.x - b.w / 2, b.x + b.w / 2);
    const ny = clamp(y, b.groundY - b.h - 10, b.groundY);
    const d = Math.hypot(x - nx, y - ny);
    const reach = BLAST_R + 24;
    if (d < reach) {
      const dmg = Math.round(12 + 26 * (1 - d / reach));
      b.hp = Math.max(0, b.hp - dmg);
      b.flash = 0.5;
      state.particles.push({ x: b.x, y: b.groundY - b.h - 40, vx: 0, vy: -50, life: 1.3, max: 1.3, text: `-${dmg}`, kind: 'text' });
      Sound.play('hit');
    }
  }

  state.particles.push({ x, y, vx: 0, vy: 0, life: 0.35, max: 0.35, r: BLAST_R * 1.5, kind: 'flash' });
  for (let i = 0; i < 26; i++) {
    const a = rand(0, Math.PI * 2), sp = rand(80, 420);
    state.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 120, life: rand(0.6, 1.4), max: 1.4, r: rand(2, 5), kind: 'debris' });
  }
  for (let i = 0; i < 16; i++) {
    state.particles.push({ x: x + rand(-20, 20), y: y + rand(-20, 20), vx: rand(-40, 40), vy: rand(-90, -20), life: rand(0.8, 1.8), max: 1.8, r: rand(12, 26), kind: 'smoke' });
  }
  for (let i = 0; i < 12; i++) {
    const a = rand(0, Math.PI * 2), sp = rand(60, 220);
    state.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: rand(0.2, 0.5), max: 0.5, r: rand(6, 14), kind: 'fire' });
  }
}

// ---------------------------------------------------------------------------
// IA: simula tiros e escolhe o melhor, com um erro conforme a dificuldade
// ---------------------------------------------------------------------------
function simulateLanding(b, angle, power) {
  const saveA = b.angle, saveP = b.power;
  b.angle = angle; b.power = power;
  const s = launch(b);
  b.angle = saveA; b.power = saveP;
  for (let i = 0; i < 2400; i++) {
    const r = step(s, state.wind);
    if (r) return { x: s.x, y: s.y, out: r === 'out' };
  }
  return { x: s.x, y: s.y, out: true };
}

function planShot(me, target) {
  const tx = target.x, ty = target.groundY - target.h / 2;
  let best = { angle: 45, power: 0.7, score: Infinity };
  for (let a = 12; a <= 84; a += 3) {
    for (let p = 0.3; p <= 1.0001; p += 0.015) {
      const l = simulateLanding(me, a, p);
      let score = Math.hypot(l.x - tx, l.y - ty);
      if (l.out) score += 2000;
      if (Math.abs(l.x - me.x) < 140) score += 3000; // não acertar a si mesmo
      if (score < best.score) best = { angle: a, power: p, score };
    }
  }
  const diff = DIFFICULTIES[state.difficulty];
  return {
    angle: clamp(best.angle + randn() * diff.angleErr, 5, 88),
    power: clamp(best.power + randn() * diff.powerErr, 0.15, 1),
  };
}

// ---------------------------------------------------------------------------
// Entrada (toque / mouse): arrastar para trás e soltar
// ---------------------------------------------------------------------------
function currentHuman() {
  const b = state.bases[state.turn];
  return state.phase === 'aiming' && b && isHuman(b) ? b : null;
}

canvas.addEventListener('pointerdown', (e) => {
  Sound.init();
  const b = currentHuman();
  if (!b) return;
  canvas.setPointerCapture(e.pointerId);
  const p = toWorld(e.clientX, e.clientY);
  state.drag = { id: e.pointerId, sx: p.x, sy: p.y, x: p.x, y: p.y, startA: b.angle, startP: b.power, moved: false };
});

canvas.addEventListener('pointermove', (e) => {
  const dr = state.drag;
  if (!dr || dr.id !== e.pointerId) return;
  const b = currentHuman();
  if (!b) return;
  const p = toWorld(e.clientX, e.clientY);
  dr.x = p.x; dr.y = p.y;
  const dx = dr.sx - p.x, dy = dr.sy - p.y; // puxar para trás
  const len = Math.hypot(dx, dy);
  if (len < 12) return;
  dr.moved = true;
  let ang = (Math.atan2(-dy, dx * b.dir) * 180) / Math.PI;
  if (ang < 0) ang = ang < -90 ? 180 : 0;
  b.angle = clamp(ang, 0, 90);
  b.power = clamp(len / DRAG_FULL, 0.05, 1);
});

function endDrag(e) {
  const dr = state.drag;
  if (!dr || dr.id !== e.pointerId) return;
  state.drag = null;
  const b = currentHuman();
  if (!b) return;
  if (dr.moved && b.power > 0.08) fire();
}
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', (e) => {
  if (state.drag && state.drag.id === e.pointerId) state.drag = null;
});

// ---------------------------------------------------------------------------
// Atualização
// ---------------------------------------------------------------------------
function update(dt) {
  state.time += dt;
  if (state.banner.t > 0) state.banner.t -= dt;
  state.shake = Math.max(0, state.shake - dt * 40);

  for (const c of state.clouds) {
    c.x += (8 + state.wind * 40) * c.s * dt;
    if (c.x > W + 250) c.x = -250;
    if (c.x < -250) c.x = W + 250;
  }

  for (const b of state.bases) {
    b.shownHp += (b.hp - b.shownHp) * Math.min(1, dt * 5);
    if (b.flash > 0) b.flash -= dt;
  }

  if (state.phase === 'aiming' && state.ai) {
    const ai = state.ai;
    const b = state.bases[state.turn];
    ai.t += dt;
    const k = clamp((ai.t - 0.7) / 0.9, 0, 1);
    const e = k * k * (3 - 2 * k);
    b.angle = ai.fromA + (ai.angle - ai.fromA) * e;
    b.power = ai.fromP + (ai.power - ai.fromP) * e;
    if (ai.t > 1.9) { state.ai = null; fire(); }
  }

  if (state.phase === 'flying' && state.shell) {
    const s = state.shell;
    let steps = Math.round(dt / DT);
    while (steps-- > 0) {
      const r = step(s, state.wind);
      if (r === 'hit') { explode(s.x, s.y); state.shell = null; break; }
      if (r === 'out') { state.shell = null; break; }
    }
    if (state.shell) {
      state.trail.push({ x: s.x, y: s.y });
      if (state.trail.length > 40) state.trail.shift();
    } else {
      state.phase = 'settling';
      state.settleTimer = 1.0;
    }
  }

  if (state.phase === 'settling') {
    state.settleTimer -= dt;
    if (state.settleTimer <= 0) nextTurn();
  }

  for (const p of state.particles) {
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.kind === 'debris') p.vy += GRAVITY * dt;
    if (p.kind === 'smoke') { p.vx *= 0.98; p.r += dt * 10; }
    if (p.kind === 'fire') { p.vx *= 0.9; p.vy *= 0.9; }
  }
  state.particles = state.particles.filter((p) => p.life > 0);
}

// ---------------------------------------------------------------------------
// Desenho
// ---------------------------------------------------------------------------
function drawSky() {
  const g = ctx.createLinearGradient(0, 0, 0, view.ch);
  g.addColorStop(0, '#2b4a78');
  g.addColorStop(0.55, '#e88f5c');
  g.addColorStop(1, '#f5c27a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, view.cw, view.ch);
}

function drawBackground() {
  ctx.fillStyle = 'rgba(255, 236, 180, 0.9)';
  ctx.beginPath();
  ctx.arc(1240, 230, 60, 0, Math.PI * 2);
  ctx.fill();

  const colors = ['rgba(80, 70, 110, 0.55)', 'rgba(60, 55, 85, 0.7)'];
  farHills.forEach((pts, i) => {
    ctx.fillStyle = colors[i];
    ctx.beginPath();
    ctx.moveTo(-400, H);
    for (const [x, y] of pts) ctx.lineTo(x, y);
    ctx.lineTo(W + 400, H);
    ctx.closePath();
    ctx.fill();
  });

  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  for (const c of state.clouds) {
    ctx.beginPath();
    for (const [ox, oy, rx, ry] of [[0, 0, 60, 18], [30, -12, 36, 18], [-28, -6, 30, 14]]) {
      ctx.moveTo(c.x + (ox + rx) * c.s, c.y + oy * c.s);
      ctx.ellipse(c.x + ox * c.s, c.y + oy * c.s, rx * c.s, ry * c.s, 0, 0, Math.PI * 2);
    }
    ctx.fill();
  }
}

function drawTerrain() {
  ctx.drawImage(terrainCanvas, 0, 0);
  // estende o chão para as bordas da tela (telas mais largas que 16:9)
  const extra = view.offX / view.scale + 2;
  if (extra > 2) {
    ctx.fillStyle = '#7c5530';
    ctx.fillRect(-extra, edgeLeft, extra, H - edgeLeft + 400);
    ctx.fillRect(W, edgeRight, extra, H - edgeRight + 400);
    ctx.fillStyle = '#4f9a3c';
    ctx.fillRect(-extra, edgeLeft, extra, 7);
    ctx.fillRect(W, edgeRight, extra, 7);
  }
  ctx.fillStyle = '#5a3d22';
  ctx.fillRect(-W, H, W * 3, 600);
}

function drawBase(b) {
  const p = pivot(b);
  const top = b.groundY - b.h;
  const active = state.turn === b.side && (state.phase === 'aiming' || state.phase === 'flying');

  // cano
  const a = (b.angle * Math.PI) / 180;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(b.dir > 0 ? -a : a + Math.PI);
  ctx.fillStyle = '#2d3138';
  ctx.fillRect(0, -7, BARREL, 14);
  ctx.fillStyle = '#4a505a';
  ctx.fillRect(0, -7, BARREL, 5);
  ctx.fillStyle = '#1d2025';
  ctx.fillRect(BARREL - 8, -9, 10, 18);
  ctx.restore();

  // domo
  ctx.fillStyle = b.flash > 0 ? '#fff' : b.dark;
  ctx.beginPath();
  ctx.arc(p.x, p.y + 4, 24, Math.PI, 0);
  ctx.fill();

  // bunker
  ctx.fillStyle = b.flash > 0 ? '#ffffff' : b.color;
  ctx.beginPath();
  ctx.moveTo(b.x - b.w / 2, b.groundY);
  ctx.lineTo(b.x - b.w / 2 + 14, top);
  ctx.lineTo(b.x + b.w / 2 - 14, top);
  ctx.lineTo(b.x + b.w / 2, b.groundY);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(b.x - b.w / 2 + 6, b.groundY - 12, b.w - 12, 12);
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  for (let i = -1; i <= 1; i++) ctx.fillRect(b.x + i * 28 - 8, top + 12, 16, 7);

  // bandeira
  const fx = b.x - b.dir * (b.w / 2 - 10);
  ctx.strokeStyle = '#ddd';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(fx, top);
  ctx.lineTo(fx, top - 46);
  ctx.stroke();
  const wave = Math.sin(state.time * 6) * 3;
  ctx.fillStyle = b.color;
  ctx.beginPath();
  ctx.moveTo(fx, top - 46);
  ctx.lineTo(fx + 26 * Math.sign(state.wind || 1), top - 40 + wave);
  ctx.lineTo(fx, top - 32);
  ctx.closePath();
  ctx.fill();

  // dano (fumaça na base quando com pouca vida)
  if (b.hp < 40 && Math.random() < 0.15) {
    state.particles.push({ x: b.x + rand(-30, 30), y: top, vx: rand(-10, 10), vy: rand(-50, -30), life: 1.2, max: 1.2, r: rand(6, 12), kind: 'smoke' });
  }

  if (active) {
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    const by = top - 70 + Math.sin(state.time * 5) * 4;
    ctx.moveTo(b.x - 10, by);
    ctx.lineTo(b.x + 10, by);
    ctx.lineTo(b.x, by + 12);
    ctx.closePath();
    ctx.fill();
  }
}

function drawAimInfo() {
  const b = state.bases[state.turn];
  if (state.phase !== 'aiming' || !b) return;
  const human = isHuman(b);

  // prévia curta da trajetória
  if (human) {
    const s = launch(b);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (let i = 0; i < 70; i++) {
      if (step(s, 0)) break;
      if (i % 7 === 0) {
        ctx.beginPath();
        ctx.arc(s.x, s.y, 3.2 - i * 0.03, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // linha de arrasto
  const dr = state.drag;
  if (dr && dr.moved) {
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    ctx.moveTo(dr.sx, dr.sy);
    ctx.lineTo(dr.x, dr.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath();
    ctx.arc(dr.sx, dr.sy, 10, 0, Math.PI * 2);
    ctx.fill();
  }

  // texto ângulo / força + barra
  const p = pivot(b);
  const bx = b.x - 60, by = b.groundY + 22;
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  roundRect(bx - 8, by - 6, 136, 52, 8);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`Ângulo ${Math.round(b.angle)}°`, bx, by + 14);
  ctx.fillStyle = 'rgba(255,255,255,0.2)';
  ctx.fillRect(bx, by + 24, 120, 12);
  ctx.fillStyle = b.power > 0.85 ? '#ff5a3c' : b.power > 0.55 ? '#ffd24a' : '#7be07b';
  ctx.fillRect(bx, by + 24, 120 * b.power, 12);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.fillText(`Força ${Math.round(b.power * 100)}%`, bx + 4, by + 34);
  void p;
}

function drawShell() {
  if (state.trail.length > 1) {
    ctx.lineCap = 'round';
    for (let i = 1; i < state.trail.length; i++) {
      const a = state.trail[i - 1], c = state.trail[i];
      ctx.strokeStyle = `rgba(255, 220, 150, ${(i / state.trail.length) * 0.7})`;
      ctx.lineWidth = 2 + (i / state.trail.length) * 4;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(c.x, c.y);
      ctx.stroke();
    }
  }
  const s = state.shell;
  if (!s) return;
  ctx.fillStyle = '#222';
  ctx.beginPath();
  ctx.arc(s.x, s.y, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffb347';
  ctx.beginPath();
  ctx.arc(s.x - 2, s.y - 2, 2.5, 0, Math.PI * 2);
  ctx.fill();

  // indicador quando o projétil sai por cima da tela
  const topY = -view.offY / view.scale;
  if (s.y < topY) {
    ctx.fillStyle = '#ffd24a';
    ctx.beginPath();
    ctx.moveTo(s.x, topY + 6);
    ctx.lineTo(s.x - 10, topY + 24);
    ctx.lineTo(s.x + 10, topY + 24);
    ctx.closePath();
    ctx.fill();
  }
}

function drawParticles() {
  for (const p of state.particles) {
    const k = clamp(p.life / p.max, 0, 1);
    if (p.kind === 'smoke') {
      ctx.fillStyle = `rgba(70, 70, 75, ${k * 0.45})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
    } else if (p.kind === 'debris') {
      ctx.fillStyle = `rgba(110, 75, 40, ${k})`;
      ctx.fillRect(p.x, p.y, p.r, p.r);
    } else if (p.kind === 'fire') {
      ctx.fillStyle = `rgba(255, ${120 + k * 120 | 0}, 40, ${k})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r * k + 2, 0, Math.PI * 2); ctx.fill();
    } else if (p.kind === 'flash') {
      ctx.fillStyle = `rgba(255, 240, 200, ${k * 0.8})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (1.2 - k * 0.4), 0, Math.PI * 2); ctx.fill();
    } else if (p.kind === 'text') {
      ctx.fillStyle = `rgba(255, 80, 60, ${k})`;
      ctx.strokeStyle = `rgba(0,0,0,${k})`;
      ctx.lineWidth = 4;
      ctx.font = 'bold 34px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeText(p.text, p.x, p.y);
      ctx.fillText(p.text, p.x, p.y);
    }
  }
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

function drawHud() {
  const topY = Math.max(0, -view.offY / view.scale) + 16;
  state.bases.forEach((b) => {
    const w = 300, h = 22;
    const x = b.side === 0 ? 24 : W - 24 - w;
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    roundRect(x - 6, topY - 6, w + 12, h + 34, 10);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.textAlign = b.side === 0 ? 'left' : 'right';
    const label = state.mode === 'cpu' ? (b.side === 0 ? 'Você (Azul)' : 'CPU (Vermelho)') : b.name;
    ctx.fillText(label, b.side === 0 ? x : x + w, topY + 14);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(x, topY + 22, w, h - 6);
    const frac = clamp(b.shownHp / MAX_HP, 0, 1);
    ctx.fillStyle = b.color;
    if (b.side === 0) ctx.fillRect(x, topY + 22, w * frac, h - 6);
    else ctx.fillRect(x + w * (1 - frac), topY + 22, w * frac, h - 6);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${Math.ceil(b.hp)} / ${MAX_HP}`, x + w / 2, topY + 34);
  });

  // vento
  const cx = W / 2, cy = topY + 104;
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  roundRect(cx - 110, cy - 18, 220, 46, 10);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.textAlign = 'center';
  const ws = Math.round(Math.abs(state.wind) * 10);
  ctx.fillText(ws === 0 ? 'Sem vento' : `Vento ${ws}`, cx, cy - 2);
  const len = state.wind * 90;
  ctx.strokeStyle = '#8fd3ff';
  ctx.fillStyle = '#8fd3ff';
  ctx.lineWidth = 5;
  if (Math.abs(len) > 3) {
    ctx.beginPath();
    ctx.moveTo(cx, cy + 14);
    ctx.lineTo(cx + len, cy + 14);
    ctx.stroke();
    const d = Math.sign(len);
    ctx.beginPath();
    ctx.moveTo(cx + len + d * 10, cy + 14);
    ctx.lineTo(cx + len - d * 2, cy + 6);
    ctx.lineTo(cx + len - d * 2, cy + 22);
    ctx.closePath();
    ctx.fill();
  }

  // faixa de turno
  if (state.banner.t > 0 && state.phase !== 'over') {
    const k = clamp(state.banner.t / 0.4, 0, 1);
    const b = state.bases[state.turn];
    ctx.globalAlpha = k;
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    roundRect(W / 2 - 200, 300, 400, 70, 14);
    ctx.fill();
    ctx.fillStyle = b ? b.color : '#fff';
    ctx.font = 'bold 40px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(state.banner.text, W / 2, 350);
    ctx.globalAlpha = 1;
  }

  if (state.phase === 'aiming' && state.ai) {
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('CPU mirando...', W / 2, cy + 60);
  }
}

function render() {
  ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  drawSky();
  const sx = state.shake ? rand(-state.shake, state.shake) : 0;
  const sy = state.shake ? rand(-state.shake, state.shake) : 0;
  ctx.setTransform(view.dpr * view.scale, 0, 0, view.dpr * view.scale, view.dpr * (view.offX + sx), view.dpr * (view.offY + sy));
  drawBackground();
  if (state.bases.length) {
    drawTerrain();
    state.bases.forEach(drawBase);
    drawAimInfo();
    drawShell();
    drawParticles();
    drawHud();
  }
}

let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (state.phase !== 'menu') update(dt);
  else state.time += dt;
  render();
  requestAnimationFrame(loop);
}

// ---------------------------------------------------------------------------
// Menus
// ---------------------------------------------------------------------------
const menuEl = document.getElementById('menu');
const overEl = document.getElementById('over');
const overTitle = document.getElementById('overTitle');
const overSub = document.getElementById('overSub');
const pauseBtn = document.getElementById('pauseBtn');
const diffBtn = document.getElementById('diffBtn');
function show(el) { el.classList.remove('hidden'); }
function hide(el) { el.classList.add('hidden'); }

function tryFullscreen() {
  const el = document.documentElement;
  if (window.Capacitor || document.fullscreenElement || !el.requestFullscreen) return;
  if (!matchMedia('(pointer: coarse)').matches) return;
  el.requestFullscreen().then(() => screen.orientation?.lock?.('landscape')).catch(() => {});
}

menuEl.querySelectorAll('button[data-mode]').forEach((btn) => {
  btn.addEventListener('click', () => {
    Sound.init();
    tryFullscreen();
    newGame(btn.dataset.mode);
  });
});
diffBtn.addEventListener('click', () => {
  state.difficulty = (state.difficulty + 1) % DIFFICULTIES.length;
  diffBtn.textContent = `Dificuldade: ${DIFFICULTIES[state.difficulty].name}`;
});
document.getElementById('againBtn').addEventListener('click', () => newGame(state.mode));
document.getElementById('menuBtn').addEventListener('click', () => {
  hide(overEl); show(menuEl); state.phase = 'menu';
});
pauseBtn.addEventListener('click', () => {
  state.phase = 'menu';
  state.drag = null;
  hide(pauseBtn); show(menuEl);
});

// Mapa de fundo no menu
state.bases = [makeBase(0), makeBase(1)];
generateTerrain(state.bases);
state.clouds = Array.from({ length: 7 }, () => ({ x: rand(-200, W + 200), y: rand(40, 260), s: rand(0.6, 1.4) }));
requestAnimationFrame(loop);

// Ganchos para testes automatizados
window.__fobwar = { state, newGame, planShot, fire, update };
