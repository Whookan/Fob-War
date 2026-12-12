import { Sound } from './audio.js';

// ---------------------------------------------------------------------------
// Constantes do mundo (coordenadas virtuais; a tela é escalada para caber)
// ---------------------------------------------------------------------------
const W = 2600;               // largura do mapa (a câmera mostra só uma parte)
const H = 900;
const GRAVITY = 520;          // px/s²
const MAX_SPEED = 1150;       // px/s com força 100%
const WIND_ACC = 140;         // px/s² com vento máximo
const DT = 1 / 240;           // passo da física
const MAX_HP = 100;
const BARREL = 56;
const DRAG_FULL = 260;        // px de arrasto (em coordenadas do mundo) = 100% de força

// Materiais do terreno
const DIRT = 1;      // terra/areia/neve: destrói fácil
const STEEL = 2;     // aço: indestrutível
const ROCK = 3;      // rocha/gelo: resistente
const CONCRETE = 4;  // prédios: resistente

const DIFFICULTIES = [
  { name: 'Fácil', powerErr: 0.07, angleErr: 4 },
  { name: 'Normal', powerErr: 0.035, angleErr: 2 },
  { name: 'Difícil', powerErr: 0.012, angleErr: 0.6 },
];

// ---------------------------------------------------------------------------
// Campanha: 10 fases, 2 por mapa, CPU cada vez mais precisa e resistente.
// err = erro da mira da CPU (força, graus); par = tiros para a 3ª estrela.
// ---------------------------------------------------------------------------
const LEVELS = [
  { name: 'Primeiro contato', map: 'pradaria', err: [0.08, 5], cpuHp: 80, par: 6 },
  { name: 'Fogo cruzado', map: 'pradaria', err: [0.06, 4], cpuHp: 100, par: 6 },
  { name: 'Areia quente', map: 'deserto', err: [0.05, 3.5], cpuHp: 100, par: 6 },
  { name: 'Tempestade de areia', map: 'deserto', err: [0.045, 3], cpuHp: 110, par: 7, wind: 1.3 },
  { name: 'Pico gelado', map: 'neve', err: [0.04, 2.5], cpuHp: 110, par: 7 },
  { name: 'Nevasca', map: 'neve', err: [0.035, 2], cpuHp: 120, par: 7, wind: 1.3 },
  { name: 'Zona urbana', map: 'cidade', err: [0.03, 1.6], cpuHp: 120, par: 7 },
  { name: 'Toque de recolher', map: 'cidade', err: [0.025, 1.2], cpuHp: 130, par: 8 },
  { name: 'Desembarque', map: 'ilhas', err: [0.02, 0.9], cpuHp: 140, par: 8 },
  { name: 'Batalha final', map: 'ilhas', err: [0.012, 0.6], cpuHp: 160, par: 9, cpuAmmo: { heavy: 2, homing: 2 } },
];

const SAVE_KEY = 'fobwar.campaign';
function loadProgress() {
  try {
    const p = JSON.parse(localStorage.getItem(SAVE_KEY));
    if (p && Array.isArray(p.stars)) return { stars: LEVELS.map((_, i) => p.stars[i] | 0) };
  } catch { /* sem progresso salvo */ }
  return { stars: LEVELS.map(() => 0) };
}
function saveProgress(p) {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(p)); } catch { /* sem armazenamento */ }
}
const progress = loadProgress();
// uma fase abre quando a anterior foi vencida (pelo menos 1 estrela)
const isUnlocked = (i) => i === 0 || progress.stars[i - 1] > 0;

// ---------------------------------------------------------------------------
// Armas
// ---------------------------------------------------------------------------
const SHIELD_HP = 50, SHIELD_TURNS = 2, SMOKE_TURNS = 2, SMOKE_REACH = 320;
const BARRAGE_SPREAD = [0, -0.035, 0.035], BARRAGE_GAP = 0.32;
const WEAPONS = [
  { id: 'shell', name: 'Granada', ammo: Infinity, radius: 46, dmg: 1, desc: 'Tiro padrão' },
  { id: 'heavy', name: 'Pesada', ammo: 1, radius: 76, dmg: 1.15, desc: 'Cratera enorme' },
  { id: 'cluster', name: 'Fragmentação', ammo: 2, radius: 30, dmg: 0.32, desc: 'Divide em 5 no ar' },
  { id: 'homing', name: 'Teleguiado', ammo: 1, radius: 40, dmg: 0.9, desc: 'Persegue o alvo' },
  { id: 'bouncer', name: 'Quicante', ammo: 2, radius: 42, dmg: 1, desc: 'Quica 3 vezes' },
  { id: 'barrage', name: 'Morteiros', ammo: 1, radius: 34, dmg: 0.42, desc: '3 tiros em sequência, um pouco espalhados' },
  { id: 'bomber', name: 'Bombardeiro', ammo: 1, radius: 58, dmg: 1.1, desc: 'Toque para chamar o avião e toque de novo para soltar a bomba' },
  { id: 'smoke', name: 'Fumaça', ammo: 1, radius: 0, dmg: 0, desc: 'Cai perto do inimigo e atrapalha a mira dele por 2 turnos' },
  { id: 'shield', name: 'Escudo', ammo: 1, radius: 0, dmg: 0, desc: 'Toque para ativar: absorve até 50 de dano por 2 turnos do inimigo' },
];

// Bombardeiro: o avião cruza a tela nessa altura e velocidade; a bomba sai
// com a velocidade do avião e depois sofre gravidade e vento.
const PLANE_Y = 200;
const PLANE_SPEED = 420;
const BOMB = { id: 'bomb', name: 'Bomba', radius: 58, dmg: 1.1 };

// ---------------------------------------------------------------------------
// Mapas
// ---------------------------------------------------------------------------
const THEMES = {
  pradaria: {
    name: 'Pradaria',
    sky: ['#2b4a78', '#e88f5c', '#f5c27a'],
    hills: ['rgba(80, 70, 110, 0.55)', 'rgba(60, 55, 85, 0.7)'],
    sun: 'rgba(255, 236, 180, 0.9)',
    top: [70, 150, 55], top2: [70, 115, 45], body: [140, 95, 55],
    rock: [120, 110, 100],
    edge: '#7c5530', edgeTop: '#4f9a3c',
    wind: 0.6,
  },
  deserto: {
    name: 'Deserto',
    sky: ['#3d7cc9', '#8cc2e8', '#f6e3b4'],
    hills: ['rgba(214, 160, 110, 0.55)', 'rgba(190, 128, 82, 0.7)'],
    sun: 'rgba(255, 250, 220, 0.95)',
    top: [236, 200, 130], top2: [222, 182, 112], body: [205, 160, 95],
    rock: [178, 98, 62],
    edge: '#c99a5c', edgeTop: '#ecc882',
    wind: 0.9,
  },
  neve: {
    name: 'Neve',
    sky: ['#16243f', '#4f6f9c', '#bcd2e8'],
    hills: ['rgba(190, 210, 235, 0.45)', 'rgba(150, 175, 210, 0.6)'],
    sun: 'rgba(240, 245, 255, 0.85)',
    top: [245, 250, 255], top2: [222, 234, 246], body: [120, 128, 140],
    rock: [150, 205, 235],
    edge: '#78808c', edgeTop: '#f3f8ff',
    wind: 0.7,
    snow: true,
  },
  cidade: {
    name: 'Cidade',
    sky: ['#1d1638', '#6b3d6e', '#e2835e'],
    hills: ['rgba(40, 30, 60, 0.6)', 'rgba(30, 22, 45, 0.75)'],
    sun: 'rgba(255, 200, 150, 0.8)',
    top: [80, 82, 88], top2: [95, 96, 100], body: [110, 92, 75],
    rock: [150, 140, 130],
    edge: '#6e5c4b', edgeTop: '#505258',
    wind: 0.5,
    skyline: true,
  },
  ilhas: {
    name: 'Ilhas',
    sky: ['#1f6fb5', '#79c3ec', '#d8f1fb'],
    hills: ['rgba(90, 150, 170, 0.35)', 'rgba(70, 130, 150, 0.45)'],
    sun: 'rgba(255, 252, 220, 0.95)',
    top: [80, 175, 70], top2: [225, 205, 150], body: [190, 160, 110],
    rock: [105, 100, 98],
    edge: '#b99a68', edgeTop: '#e8d6a0',
    wind: 0.8,
    water: 770,
  },
};
const THEME_KEYS = Object.keys(THEMES);

// ---------------------------------------------------------------------------
// Clima: muda durante a partida (a cada 3 turnos pode mudar)
// ---------------------------------------------------------------------------
const WEATHERS = {
  limpo: { name: 'Céu limpo', desc: 'Condições normais' },
  rajadas: { name: 'Rajadas de vento', desc: 'O vento oscila enquanto o tiro voa' },
  tempestade: { name: 'Tempestade', desc: 'Chuva, raios e vento mais forte' },
  neblina: { name: 'Neblina', desc: 'Não dá para ver longe' },
};
const FOG_CLEAR = 750; // distância da sua base que a neblina deixa ver

// ---------------------------------------------------------------------------
// Canvas e escala
// ---------------------------------------------------------------------------
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const view = { dpr: 1, cw: 0, ch: 0, scale: 1, offX: 0, offY: 0 };
let VW = 1600;                 // largura visível (coordenadas do mundo)
const cam = { x: 0 };

function resize() {
  view.dpr = Math.min(window.devicePixelRatio || 1, 2);
  view.cw = window.innerWidth;
  view.ch = window.innerHeight;
  canvas.width = Math.round(view.cw * view.dpr);
  canvas.height = Math.round(view.ch * view.dpr);
  canvas.style.width = view.cw + 'px';
  canvas.style.height = view.ch + 'px';
  // a altura do mundo sempre cabe na tela; a largura visível depende do aparelho
  view.scale = view.ch / H;
  VW = view.cw / view.scale;
  if (VW < 1100) { // tela muito estreita: reduz para caber pelo menos 1100 de largura
    view.scale = view.cw / 1100;
    VW = 1100;
  }
  view.offX = 0;
  view.offY = (view.ch - H * view.scale) / 2;
}
window.addEventListener('resize', resize);
resize();

const toView = (cx, cy) => ({ x: (cx - view.offX) / view.scale, y: (cy - view.offY) / view.scale });

function clampCam(x) {
  if (VW >= W) return (W - VW) / 2;
  return clamp(x, 0, W - VW);
}

// Para onde a câmera quer olhar agora
function cameraTarget() {
  const b = state.bases[state.turn];
  if (state.phase === 'flying') {
    const s = state.shells[0];
    if (s) return s.x + clamp(s.vx * 0.35, -VW * 0.25, VW * 0.25) - VW / 2;
    if (state.plane) return state.plane.x + state.plane.dir * VW * 0.2 - VW / 2;
  }
  if (state.phase === 'settling' || state.phase === 'over') return cam.x;
  if (!b) return cam.x;
  return b.dir > 0 ? b.x - VW * 0.18 : b.x - VW * 0.82;
}

function updateCamera(dt) {
  const k = state.phase === 'flying' ? 4 : 2.2;
  const t = clampCam(cameraTarget());
  cam.x = clampCam(cam.x + (t - cam.x) * Math.min(1, dt * k));
}

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const pick = (arr) => arr[(Math.random() * arr.length) | 0];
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
let skyline = [];
let decor = [];

function solidAt(x, y) {
  const ix = x | 0, iy = y | 0;
  if (ix < 0 || ix >= W || iy < 0 || iy >= H) return 0;
  return mask[iy * W + ix];
}

function fillEllipse(cx, cy, rx, ry, type, wobbleAmt = 0.12) {
  for (let y = Math.max(0, (cy - ry * 1.2) | 0); y < Math.min(H, cy + ry * 1.2); y++) {
    for (let x = Math.max(0, (cx - rx * 1.2) | 0); x < Math.min(W, cx + rx * 1.2); x++) {
      const dx = (x - cx) / rx, dy = (y - cy) / ry;
      const wobble = 1 + wobbleAmt * Math.sin(Math.atan2(dy, dx) * 5 + cx);
      if (dx * dx + dy * dy < wobble) mask[y * W + x] = type;
    }
  }
}

function fillRect(x0, y0, w, h, type) {
  for (let y = Math.max(0, y0 | 0); y < Math.min(H, y0 + h); y++) {
    for (let x = Math.max(0, x0 | 0); x < Math.min(W, x0 + w); x++) mask[y * W + x] = type;
  }
}

// polígono simples (lista de pontos), preenchido por teste de ponto
function fillPoly(pts, type) {
  let minX = W, maxX = 0, minY = H, maxY = 0;
  for (const [x, y] of pts) {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  for (let y = Math.max(0, minY | 0); y < Math.min(H, maxY); y++) {
    for (let x = Math.max(0, minX | 0); x < Math.min(W, maxX); x++) {
      let inside = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i], [xj, yj] = pts[j];
        if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
      }
      if (inside) mask[y * W + x] = type;
    }
  }
}

// Cria a linha do chão, achatando onde ficam as bases
function groundFrom(fn, bases, slope = 80) {
  const heights = new Float32Array(W);
  for (let x = 0; x < W; x++) {
    let y = fn(x);
    for (const b of bases) {
      const dist = Math.abs(x - b.x);
      const flat = b.w / 2 + 30;
      if (dist < flat) y = b.groundY;
      else if (dist < flat + slope) {
        const t = (dist - flat) / slope;
        const k = t * t * (3 - 2 * t);
        y = b.groundY * (1 - k) + y * k;
      }
    }
    heights[x] = y;
    for (let yy = Math.max(0, y | 0); yy < H; yy++) mask[yy * W + x] = DIRT;
  }
  edgeLeft = heights[0];
  edgeRight = heights[W - 1];
  return heights;
}

const GENERATORS = {
  pradaria(bases) {
    const s1 = rand(0, 100), s2 = rand(0, 100);
    const peakX = W / 2 + rand(-90, 90), peakH = rand(260, 400), peakW = rand(150, 230);
    const h = groundFrom((x) => {
      const d = (x - peakX) / peakW;
      const side = (x - peakX) / 700;
      return 720 + Math.sin(x * 0.0045 + s1) * 28 + Math.sin(x * 0.013 + s2) * 12 - peakH * Math.exp(-d * d * 1.6)
        - 90 * Math.exp(-((side - 1) ** 2) * 18) - 70 * Math.exp(-((side + 1) ** 2) * 18) + Math.sin(x * 0.05 + s1) * 4;
    }, bases);
    if (Math.random() < 0.65) {
      const pw = rand(26, 40), ph = rand(70, 150);
      fillRect(peakX - pw / 2, h[peakX | 0] - ph, pw, ph + 30, STEEL);
    }
    const islands = 3 + ((Math.random() * 2) | 0);
    for (let i = 0; i < islands; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const cx = peakX + side * rand(200, 720), cy = rand(230, 450);
      fillEllipse(cx, cy, rand(55, 95), rand(22, 36), DIRT);
      if (Math.random() < 0.35) fillRect(cx - 40, cy - 6, 80, 12, STEEL);
    }
    for (let i = 0; i < 18; i++) {
      const x = rand(60, W - 60);
      if (bases.some((b) => Math.abs(b.x - x) < 110)) continue;
      decor.push({ kind: 'tree', x, y: h[x | 0], s: rand(0.7, 1.2) });
    }
  },

  deserto(bases) {
    const s1 = rand(0, 100), s2 = rand(0, 100);
    const h = groundFrom((x) => 730 + Math.sin(x * 0.006 + s1) * 40 + Math.sin(x * 0.017 + s2) * 14, bases, 110);
    // mesa (planalto de rocha) no centro
    const mx = W / 2 + rand(-80, 80), mw = rand(150, 230), mh = rand(220, 330);
    const top = 730 - mh;
    fillPoly([[mx - mw / 2 - 60, H], [mx - mw / 2, top + 20], [mx - mw / 2 + 20, top], [mx + mw / 2 - 20, top], [mx + mw / 2, top + 20], [mx + mw / 2 + 60, H]], ROCK);
    // areia no topo da mesa
    fillEllipse(mx + rand(-30, 30), top + 4, mw * 0.4, 14, DIRT, 0.05);
    // arco de pedra de um dos lados
    const side = Math.random() < 0.5 ? -1 : 1;
    const ax = mx + side * rand(330, 620), ar = rand(70, 95), ay = h[ax | 0] + 10;
    for (let y = Math.max(0, ay - ar - 30); y < ay; y++) {
      for (let x = ax - ar - 30; x < ax + ar + 30; x++) {
        const d = Math.hypot(x - ax, y - ay);
        if (d > ar && d < ar + 28 && x >= 0 && x < W) mask[(y | 0) * W + (x | 0)] = ROCK;
      }
    }
    // pirâmide de pedra do outro lado (às vezes)
    if (Math.random() < 0.6) {
      const px = mx - side * rand(300, 600), pb = h[px | 0] + 20, ph = rand(110, 170);
      fillPoly([[px - ph, pb], [px, pb - ph], [px + ph, pb]], ROCK);
      if (Math.random() < 0.5) fillRect(px - 8, pb - ph - 4, 16, 18, STEEL);
    }
    for (let i = 0; i < 14; i++) {
      const x = rand(60, W - 60);
      if (bases.some((b) => Math.abs(b.x - x) < 110) || Math.abs(x - mx) < mw) continue;
      decor.push({ kind: 'cactus', x, y: h[x | 0], s: rand(0.7, 1.2) });
    }
  },

  neve(bases) {
    const s1 = rand(0, 100);
    const peakX = W / 2 + rand(-70, 70), peakH = rand(330, 450), peakW = rand(120, 170);
    const h = groundFrom((x) => {
      const d = (x - peakX) / peakW;
      return 715 + Math.sin(x * 0.005 + s1) * 30 - peakH * Math.exp(-d * d * 1.3) * (1 + 0.08 * Math.sin(x * 0.08));
    }, bases);
    // espinhos de gelo
    const spikes = 3 + ((Math.random() * 3) | 0);
    for (let i = 0; i < spikes; i++) {
      const x = peakX + rand(-1, 1) * peakW * 1.3;
      const base = h[clamp(x | 0, 0, W - 1)] + 15;
      const sh = rand(60, 130), sw = rand(16, 28);
      fillPoly([[x - sw, base], [x + rand(-12, 12), base - sh], [x + sw, base]], ROCK);
    }
    // blocos de gelo flutuantes
    for (let i = 0; i < 2; i++) {
      const cx = peakX + (i ? 1 : -1) * rand(240, 620), cy = rand(260, 420);
      fillPoly([[cx - 60, cy], [cx - 40, cy - 26], [cx + 50, cy - 22], [cx + 64, cy + 4], [cx + 20, cy + 30], [cx - 30, cy + 26]], ROCK);
      fillEllipse(cx, cy - 26, 52, 8, DIRT, 0.05);
    }
    for (let i = 0; i < 16; i++) {
      const x = rand(60, W - 60);
      if (bases.some((b) => Math.abs(b.x - x) < 110) || Math.abs(x - peakX) < peakW * 1.4) continue;
      decor.push({ kind: 'pine', x, y: h[x | 0], s: rand(0.7, 1.2) });
    }
  },

  cidade(bases) {
    const s1 = rand(0, 100);
    const h = groundFrom((x) => 712 + Math.sin(x * 0.004 + s1) * 10, bases, 60);
    // prédios de concreto, alinhados à grade das janelas
    let x = 396 + ((Math.random() * 3) | 0) * 22;
    const end = W - 400;
    let tallest = null;
    while (x < end - 60) {
      const bw = 66 + ((Math.random() * 4) | 0) * 22;
      if (x + bw > end) break;
      const center = Math.abs(x + bw / 2 - W / 2) / (W / 2);
      const bh = rand(120, 230) + (1 - center) * rand(80, 200);
      const groundAt = h[(x + bw / 2) | 0];
      fillRect(x, groundAt - bh, bw, bh + 20, CONCRETE);
      if (!tallest || bh > tallest.bh) tallest = { x, bw, bh, groundAt };
      x += bw + 22 * (1 + ((Math.random() * 4) | 0));
    }
    // antena de aço no prédio mais alto
    if (tallest) {
      const top = tallest.groundAt - tallest.bh;
      fillRect(tallest.x + tallest.bw / 2 - 5, top - rand(60, 110), 10, 120, STEEL);
    }
    // passarela de aço flutuante
    if (Math.random() < 0.6) {
      const cx = W / 2 + rand(-200, 200);
      fillRect(cx - 70, rand(220, 320), 140, 12, STEEL);
    }
    for (let i = 0; i < 12; i++) {
      const xx = rand(60, W - 60);
      if (bases.some((b) => Math.abs(b.x - xx) < 110) || solidAt(xx, h[xx | 0] - 6)) continue;
      decor.push({ kind: 'lamp', x: xx, y: h[xx | 0], s: 1 });
    }
  },

  ilhas(bases) {
    const s1 = rand(0, 100);
    const islets = [W / 2 + rand(-650, -500), W / 2 + rand(-300, -180), W / 2 + rand(180, 300), W / 2 + rand(500, 650)];
    groundFrom((x) => {
      let y = 865 + Math.sin(x * 0.01 + s1) * 10;
      for (const ix of islets) {
        const d = (x - ix) / 70;
        y -= 150 * Math.exp(-d * d * 1.5);
      }
      return y;
    }, bases, 140);
    // rochedo no meio do mar
    const sx = W / 2 + rand(-40, 40), stop = rand(330, 450);
    fillPoly([[sx - 70, 880], [sx - 46, stop + 40], [sx - 20, stop], [sx + 26, stop + 10], [sx + 52, stop + 60], [sx + 70, 880]], ROCK);
    if (Math.random() < 0.5) fillRect(sx - 6, stop - 70, 12, 80, STEEL);
    // ilha flutuante
    fillEllipse(W / 2 + rand(-120, 120), rand(200, 280), rand(60, 90), 24, DIRT);
    fillEllipse(W / 2 + (Math.random() < 0.5 ? -1 : 1) * rand(380, 520), rand(300, 380), rand(50, 70), 20, DIRT);
    for (const ix of islets) decor.push({ kind: 'palm', x: ix + rand(-20, 20), y: 0, s: rand(0.8, 1.1), snap: true });
    for (const b of bases) decor.push({ kind: 'palm', x: b.x - b.dir * rand(110, 150), y: 0, s: rand(0.8, 1.1), snap: true });
  },
};

function generateTerrain(bases, themeKey) {
  mask.fill(0);
  decor = [];
  const T = THEMES[themeKey];
  GENERATORS[themeKey](bases);

  // Fundo do mapa: rocha indestrutível
  fillRect(0, H - 14, W, 14, STEEL);

  // decorações que precisam encostar no chão
  for (const d of decor) {
    if (d.snap) {
      let y = 0;
      while (y < H && !solidAt(d.x, y)) y++;
      d.y = y;
    }
  }

  paintTerrain(T);

  farHills = [];
  for (let layer = 0; layer < 2; layer++) {
    const pts = [];
    const base = 560 + layer * 60;
    const o = rand(0, 100);
    const amp = themeKey === 'neve' ? 140 : themeKey === 'deserto' ? 50 : 70;
    for (let x = -400; x <= W + 400; x += 40) {
      pts.push([x, base - amp * (1 - layer * 0.4) * (0.5 + 0.5 * Math.sin(x * 0.006 + o)) - 30 * Math.sin(x * 0.017 + o * 2)]);
    }
    farHills.push(pts);
  }

  skyline = [];
  if (T.skyline) {
    for (let x = -400; x < W + 400;) {
      const w = rand(40, 110);
      skyline.push({ x, w, h: rand(80, 320), lit: Math.random() });
      x += w + rand(4, 20);
    }
  }
}

function pixelColor(type, x, y, depth, T) {
  const n = hash(x, y);
  if (type === STEEL) {
    const stripe = ((x + y) >> 3) & 1 ? 8 : 0;
    const v = 105 + n * 20 + stripe;
    return [v, v + 6, v + 14];
  }
  if (type === ROCK) {
    const strata = Math.sin(y * 0.25 + Math.sin(x * 0.03) * 2) * 10;
    const r = T.rock;
    const k = 1 - Math.min(depth / 500, 0.25);
    return [(r[0] + strata + n * 18) * k, (r[1] + strata + n * 16) * k, (r[2] + strata + n * 14) * k];
  }
  if (type === CONCRETE) {
    const wx = x % 22, wy = y % 26;
    if (wx >= 6 && wx < 16 && wy >= 8 && wy < 18 && depth > 12) {
      const lit = hash((x / 22) | 0, (y / 26) | 0) > 0.55;
      return lit ? [255, 214, 120] : [40, 50, 70];
    }
    const v = 120 + n * 18;
    return [v, v - 6, v - 14];
  }
  if (depth < 7) return [T.top[0] + n * 25, T.top[1] + n * 25, T.top[2] + n * 15];
  if (depth < 10) return [T.top2[0] + n * 20, T.top2[1] + n * 20, T.top2[2] + n * 15];
  const dark = Math.min(depth / 300, 0.45);
  const b = T.body;
  return [(b[0] + n * 30) * (1 - dark), (b[1] + n * 22) * (1 - dark), (b[2] + n * 15) * (1 - dark)];
}

function paintTerrain(T) {
  terrainImg = tctx.createImageData(W, H);
  const d = terrainImg.data;
  for (let x = 0; x < W; x++) {
    let depth = 0, prev = 0;
    for (let y = 0; y < H; y++) {
      const i = y * W + x;
      const m = mask[i];
      if (!m) { depth = 0; prev = 0; continue; }
      if (m !== prev) depth = m === DIRT && prev && prev !== DIRT ? 12 : 0;
      prev = m;
      depth++;
      const [r, g, b] = pixelColor(m, x, y, depth, T);
      const p = i * 4;
      d[p] = r; d[p + 1] = g; d[p + 2] = b; d[p + 3] = 255;
    }
  }
  shadeTerrain(d, 0, 0, W - 1, H - 1);
  tctx.putImageData(terrainImg, 0, 0);
}

// Luz vinda do alto à esquerda: realça as bordas viradas para o sol e
// escurece as que ficam de costas, dando volume ao terreno.
function shadeTerrain(d, x0, y0, x1, y1) {
  for (let y = Math.max(3, y0); y <= Math.min(H - 4, y1); y++) {
    for (let x = Math.max(3, x0); x <= Math.min(W - 4, x1); x++) {
      const i = y * W + x;
      if (!mask[i]) continue;
      const p = i * 4;
      let k = 1;
      if (!mask[i - 3 * W - 3]) k = 1.14;
      else if (!mask[i - 2 * W - 2]) k = 1.08;
      if (!mask[i + 3 * W + 3] || !mask[i + 3 * W]) k *= 0.72;
      else if (!mask[i + 5 * W]) k *= 0.85;
      if (k !== 1) {
        d[p] = Math.min(255, d[p] * k); d[p + 1] = Math.min(255, d[p + 1] * k); d[p + 2] = Math.min(255, d[p + 2] * k);
      }
    }
  }
}

function carve(cx, cy, r) {
  const rim = r + 5;
  const hard = r * 0.5;
  const x0 = Math.max(0, (cx - rim) | 0), x1 = Math.min(W - 1, (cx + rim) | 0);
  const y0 = Math.max(0, (cy - rim) | 0), y1 = Math.min(H - 1, (cy + rim) | 0);
  const d = terrainImg.data;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const i = y * W + x;
      const m = mask[i];
      if (!m || m === STEEL) continue;
      const dist = Math.hypot(x - cx, y - cy);
      const limit = (m === DIRT ? r : hard) + hash(x, y) * 4 - 2;
      if (dist < limit) {
        mask[i] = 0;
        d[i * 4 + 3] = 0;
      } else if (dist < (m === DIRT ? rim : hard + 5)) {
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
  mapChoice: 'random',  // 'random' ou uma chave de THEMES
  theme: 'pradaria',
  phase: 'menu',        // menu | aiming | flying | settling | over
  bases: [],
  turn: 0,
  wind: 0,
  shells: [],
  particles: [],
  clouds: [],
  flakes: [],
  shake: 0,
  settleTimer: 0,
  banner: { text: '', t: 0 },
  drag: null,
  ai: null,
  level: null,      // índice da fase da campanha, ou null
  weather: 'limpo',
  weatherBanner: null,
  turnCount: 0,
  rain: [],
  lightning: 0,
  plane: null,
  aiErr: null,
  windMul: 1,
  time: 0,
  smokes: [],
  barrage: null,
};

const T = () => THEMES[state.theme];

function makeBase(side, maxHp = MAX_HP) {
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
    hp: maxHp,
    maxHp,
    shownHp: maxHp,
    shots: 0,
    flash: 0,
    weapon: 0,
    ammo: WEAPONS.map((w) => w.ammo),
    shield: 0,
    shieldTurns: 0,
    shieldFlash: 0,
    smoked: 0,
  };
}

function pivot(b) {
  return { x: b.x, y: b.groundY - b.h - 6 };
}

function isHuman(b) {
  return state.mode === 'pvp' || b.side === 0;
}

function setupMap(level = null) {
  state.theme = level ? level.map : state.mapChoice === 'random' ? pick(THEME_KEYS) : state.mapChoice;
  state.bases = [makeBase(0), makeBase(1, level ? level.cpuHp : MAX_HP)];
  if (level && level.cpuAmmo) {
    for (const [id, n] of Object.entries(level.cpuAmmo)) state.bases[1].ammo[WEAPONS.findIndex((w) => w.id === id)] = n;
  }
  if (state.theme === 'ilhas') state.bases.forEach((b) => { b.groundY = 700 + rand(-15, 10); });
  generateTerrain(state.bases, state.theme);
  state.clouds = Array.from({ length: 11 }, () => ({ x: rand(-200, W + 200), y: rand(40, 260), s: rand(0.6, 1.4) }));
  cam.x = clampCam(W / 2 - VW / 2);
  state.flakes = T().snow ? Array.from({ length: 220 }, () => ({ x: rand(-100, W + 100), y: rand(-50, H), s: rand(0.5, 1.5) })) : [];
}

function newGame(mode, levelIdx = null) {
  state.mode = mode;
  state.level = levelIdx;
  const level = levelIdx === null ? null : LEVELS[levelIdx];
  const d = DIFFICULTIES[state.difficulty];
  state.aiErr = level ? { powerErr: level.err[0], angleErr: level.err[1] } : d;
  state.windMul = level?.wind ?? 1;
  setupMap(level);
  state.turn = mode === 'cpu' ? 0 : Math.random() < 0.5 ? 0 : 1;
  state.wind = rand(-0.6, 0.6) * T().wind * state.windMul;
  state.shells = [];
  state.particles = [];
  state.shake = 0;
  state.plane?.engine?.stop();
  state.plane = null;
  state.barrage = null;
  state.smokes = [];
  cam.x = clampCam(state.bases[1 - state.turn].x - VW / 2); // começa mostrando o inimigo e desliza até você
  state.turnCount = 0;
  state.rain = [];
  state.lightning = 0;
  setWeather(Math.random() < 0.7 ? 'limpo' : pick(['rajadas', 'tempestade', 'neblina']), false);
  hide(menuEl); hide(overEl); hide(levelsEl); show(pauseBtn);
  startTurn(true);
}

function startTurn(first = false) {
  state.phase = 'aiming';
  const b = state.bases[state.turn];
  if (!b.ammo[b.weapon]) b.weapon = 0;
  const label = isHuman(b) && state.mode === 'cpu' ? 'Sua vez!' : `Vez do ${b.name}`;
  const where = state.level !== null ? `Fase ${state.level + 1}: ${LEVELS[state.level].name}` : THEMES[state.theme].name;
  state.banner = { text: first ? `${where} · ${label}` : label, t: first ? 2.2 : 1.6 };
  Sound.play('turn');
  state.ai = null;
  if (!isHuman(b)) {
    const plan = planShot(b, state.bases[1 - b.side]);
    b.weapon = plan.weapon;
    state.ai = { ...plan, t: 0, fromA: b.angle, fromP: b.power };
  }
}

function setWeather(kind, announce = true) {
  state.weather = kind;
  if (announce) state.weatherBanner = { text: `Clima: ${WEATHERS[kind].name}`, sub: WEATHERS[kind].desc, t: 2.6 };
}

function rollWeather() {
  const opts = ['limpo', 'limpo', 'rajadas', 'tempestade', 'neblina'].filter((k) => k !== state.weather);
  setWeather(pick(opts));
}

function nextTurn() {
  const [a, b] = state.bases;
  if (a.hp <= 0 || b.hp <= 0) return gameOver();
  const played = state.bases[state.turn], other = state.bases[1 - state.turn];
  if (played.smoked > 0) played.smoked--;
  if (other.shieldTurns > 0 && --other.shieldTurns === 0) {
    if (other.shield > 0) state.particles.push({ x: other.x, y: other.groundY - other.h - 70, vx: 0, vy: -30, life: 1.3, max: 1.3, text: 'Escudo acabou', kind: 'text', color: '#9fe3ff', size: 24 });
    other.shield = 0;
  }
  state.turn = 1 - state.turn;
  state.turnCount++;
  if (state.turnCount % 3 === 0 && Math.random() < 0.6) rollWeather();
  const maxW = T().wind * state.windMul * (state.weather === 'tempestade' ? 1.6 : 1);
  state.wind = clamp(state.wind + rand(-0.45, 0.45), -maxW, maxW);
  if (Math.random() < 0.15) state.wind = rand(-maxW, maxW);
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
  overStars.textContent = '';
  nextBtn.classList.add('hidden');
  if (state.level !== null) {
    const lv = LEVELS[state.level];
    const won = a.hp > 0 && b.hp <= 0;
    if (won) {
      const hpOk = a.hp >= a.maxHp * 0.5;
      const parOk = a.shots <= lv.par;
      const stars = 1 + (hpOk ? 1 : 0) + (parOk ? 1 : 0);
      const isNew = stars > progress.stars[state.level];
      progress.stars[state.level] = Math.max(progress.stars[state.level], stars);
      saveProgress(progress);
      overStars.textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
      overSub.textContent = [
        `Vitória: ★`,
        `Vida acima de 50%: ${hpOk ? '★' : '☆'}`,
        `Em até ${lv.par} tiros (${a.shots}): ${parOk ? '★' : '☆'}`,
      ].join('   ·   ') + (isNew ? '' : '');
      if (state.level + 1 < LEVELS.length) nextBtn.classList.remove('hidden');
      else overSub.textContent += '   ·   Campanha completa!';
    } else {
      overSub.textContent = 'Tente de novo: mire com calma e observe o vento.';
    }
  }
  Sound.play('win');
  setTimeout(() => { show(overEl); hide(pauseBtn); }, 900);
}

// ---------------------------------------------------------------------------
// Física dos projéteis
// ---------------------------------------------------------------------------
function launch(b, weaponIdx = 0, angle = b.angle, power = b.power) {
  const p = pivot(b);
  const a = (angle * Math.PI) / 180;
  const speed = power * MAX_SPEED;
  return {
    x: p.x + Math.cos(a) * BARREL * b.dir,
    y: p.y - Math.sin(a) * BARREL,
    px: 0, py: 0,
    vx: Math.cos(a) * speed * b.dir,
    vy: -Math.sin(a) * speed,
    t: 0,
    owner: b.side,
    weapon: WEAPONS[weaponIdx],
    bounces: 3,
    split: false,
    trail: [],
  };
}

function baseAt(x, y, ignore = -1) {
  for (const b of state.bases) {
    if (b.side === ignore) continue;
    if (x > b.x - b.w / 2 && x < b.x + b.w / 2 && y > b.groundY - b.h - 14 && y < b.groundY) return b;
  }
  return null;
}

// Avança um passo simples (usado na simulação da IA e na prévia).
// Retorna null (voando), 'hit', 'water' ou 'out'.
function step(s, wind, gravity = true) {
  s.px = s.x; s.py = s.y;
  if (gravity) {
    s.vx += wind * WIND_ACC * DT;
    s.vy += GRAVITY * DT;
  }
  s.x += s.vx * DT;
  s.y += s.vy * DT;
  s.t += DT;
  if (s.x < -400 || s.x > W + 400 || s.y > H + 40) return 'out';
  if (solidAt(s.x, s.y) || baseAt(s.x, s.y, s.t < 0.2 ? s.owner : -1)) return 'hit';
  const water = T().water;
  if (water && s.y > water + 4) return 'water';
  return null;
}

// Vento de agora (nas rajadas ele oscila durante o voo)
function windNow() {
  if (state.weather !== 'rajadas') return state.wind;
  return clamp(state.wind + Math.sin(state.time * 1.4) * 0.55 + Math.sin(state.time * 3.1) * 0.15, -1.6, 1.6);
}

// Normal aproximada da superfície (aponta para fora do terreno)
function surfaceNormal(x, y) {
  let nx = 0, ny = 0;
  for (let dy = -6; dy <= 6; dy += 2) {
    for (let dx = -6; dx <= 6; dx += 2) {
      if (solidAt(x + dx, y + dy)) { nx -= dx; ny -= dy; }
    }
  }
  const l = Math.hypot(nx, ny);
  return l ? { x: nx / l, y: ny / l } : { x: 0, y: -1 };
}

function updateShell(s) {
  const w = s.weapon;
  let gravity = true;

  if (w.id === 'homing' && s.t > 0.45 && s.t < 5) {
    gravity = false;
    const target = state.bases[1 - s.owner];
    const tx = target.x, ty = target.groundY - target.h / 2;
    const cur = Math.atan2(s.vy, s.vx);
    const want = Math.atan2(ty - s.y, tx - s.x);
    let diff = want - cur;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const turn = clamp(diff, -2.6 * DT, 2.6 * DT);
    const speed = Math.hypot(s.vx, s.vy);
    const ns = speed + (560 - speed) * Math.min(1, DT * 2);
    s.vx = Math.cos(cur + turn) * ns;
    s.vy = Math.sin(cur + turn) * ns;
    s.vx += state.wind * WIND_ACC * 0.25 * DT;
    if (Math.random() < 0.25) {
      state.particles.push({ x: s.x, y: s.y, vx: -s.vx * 0.1 + rand(-20, 20), vy: -s.vy * 0.1 + rand(-20, 20), life: 0.5, max: 0.5, r: rand(3, 6), kind: 'smoke' });
    }
  }

  if (w.id === 'cluster' && !s.split && s.vy > 0 && s.t > 0.3) {
    s.split = true;
    s.dead = true;
    Sound.play('fire');
    for (let i = 0; i < 5; i++) {
      const c = { ...s, trail: [], weapon: { ...WEAPONS[0], id: 'bomblet', radius: w.radius, dmg: w.dmg }, split: true, dead: false, t: 1 };
      c.vx = s.vx + (i - 2) * 80;
      c.vy = s.vy - 40 + Math.abs(i - 2) * 25;
      state.shells.push(c);
    }
    state.particles.push({ x: s.x, y: s.y, vx: 0, vy: 0, life: 0.25, max: 0.25, r: 26, kind: 'flash' });
    return;
  }

  const r = step(s, windNow(), gravity);
  if (w.id === 'smoke' && r) {
    s.dead = true;
    if (r !== 'out') smokeBurst(r === 'water' ? s.x : s.x, r === 'water' ? T().water : s.y, s.owner);
    return;
  }
  if (r === 'out') { s.dead = true; return; }
  if (r === 'water') { splash(s.x, T().water); s.dead = true; return; }
  if (r === 'hit') {
    const hitBase = baseAt(s.x, s.y, s.t < 0.2 ? s.owner : -1);
    if (w.id === 'bouncer' && !hitBase && s.bounces > 0) {
      const n = surfaceNormal(s.x, s.y);
      s.x = s.px; s.y = s.py;
      const dot = s.vx * n.x + s.vy * n.y;
      s.vx = (s.vx - 2 * dot * n.x) * 0.72;
      s.vy = (s.vy - 2 * dot * n.y) * 0.72;
      s.bounces--;
      Sound.play('hit');
      for (let i = 0; i < 6; i++) state.particles.push({ x: s.x, y: s.y, vx: rand(-80, 80), vy: rand(-160, -40), life: 0.5, max: 0.5, r: 3, kind: 'debris' });
      if (Math.hypot(s.vx, s.vy) > 90) return;
    }
    explode(s.x, s.y, w.radius, w.dmg);
    s.dead = true;
  }
}

function fire(aiPlan = null) {
  const b = state.bases[state.turn];
  const wi = b.weapon;
  if (!b.ammo[wi]) return;
  if (b.ammo[wi] !== Infinity) b.ammo[wi]--;
  if (WEAPONS[wi].id === 'shield') return activateShield(b);
  b.shots++;
  if (WEAPONS[wi].id === 'barrage') {
    state.barrage = { owner: b.side, wi, next: 1, t: BARRAGE_GAP, angle: b.angle, power: b.power };
  }
  if (WEAPONS[wi].id === 'bomber') {
    state.shells = [];
    state.plane = {
      owner: b.side,
      dir: b.dir,
      x: b.dir > 0 ? -120 : W + 120,
      y: PLANE_Y,
      vx: b.dir * PLANE_SPEED,
      dropped: false,
      dropX: aiPlan?.dropX ?? null,
      engine: Sound.loop('plane'),
    };
    state.phase = 'flying';
    return;
  }
  state.shells = [launch(b, wi)];
  state.phase = 'flying';
  muzzle(b);
}

function muzzle(b) {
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

function splash(x, y) {
  Sound.play('hit');
  for (let i = 0; i < 24; i++) {
    state.particles.push({ x: x + rand(-8, 8), y, vx: rand(-90, 90), vy: rand(-380, -120), life: rand(0.6, 1.1), max: 1.1, r: rand(2, 5), kind: 'water' });
  }
}

// Morteiros: dispara os tiros seguintes da sequência
function updateBarrage(dt) {
  const br = state.barrage;
  if (!br) return;
  br.t -= dt;
  if (br.t > 0) return;
  const b = state.bases[br.owner];
  const k = BARRAGE_SPREAD[br.next];
  state.shells.push(launch(b, br.wi, clamp(br.angle + rand(-1.5, 1.5), 1, 89), clamp(br.power + k, 0.05, 1)));
  muzzle(b);
  br.next++;
  br.t = BARRAGE_GAP;
  if (br.next >= BARRAGE_SPREAD.length) state.barrage = null;
}

function activateShield(b) {
  b.shield = SHIELD_HP;
  b.shieldTurns = SHIELD_TURNS;
  b.shieldFlash = 0.6;
  Sound.play('shield');
  state.particles.push({ x: b.x, y: b.groundY - b.h - 80, vx: 0, vy: -30, life: 1.4, max: 1.4, text: 'Escudo ativado!', kind: 'text', color: '#9fe3ff', size: 28 });
  state.phase = 'settling';
  state.settleTimer = 1.1;
}

function smokeBurst(x, y, owner) {
  Sound.play('smoke');
  state.smokes.push({ x, y, t: 0, life: 3.5 });
  for (let i = 0; i < 30; i++) {
    state.particles.push({ x: x + rand(-30, 30), y: y + rand(-20, 10), vx: rand(-60, 60), vy: rand(-90, -10), life: rand(1.5, 3), max: 3, r: rand(18, 34), kind: 'smoke' });
  }
  const target = state.bases[1 - owner];
  if (Math.abs(x - target.x) < SMOKE_REACH) {
    target.smoked = SMOKE_TURNS;
    state.particles.push({ x: target.x, y: target.groundY - target.h - 80, vx: 0, vy: -30, life: 1.6, max: 1.6, text: 'Mira atrapalhada!', kind: 'text', color: '#e6e6e6', size: 28 });
  } else {
    state.particles.push({ x, y: y - 40, vx: 0, vy: -30, life: 1.3, max: 1.3, text: 'Fumaça longe demais', kind: 'text', color: '#e6e6e6', size: 24 });
  }
}

function explode(x, y, radius, dmgScale) {
  carve(x, y, radius);
  state.shake = Math.min(22, 8 + radius * 0.15);
  Sound.play('explosion');
  if (navigator.vibrate) navigator.vibrate(radius > 60 ? 120 : 60);

  for (const b of state.bases) {
    const nx = clamp(x, b.x - b.w / 2, b.x + b.w / 2);
    const ny = clamp(y, b.groundY - b.h - 10, b.groundY);
    const d = Math.hypot(x - nx, y - ny);
    const reach = radius + 24;
    if (d < reach) {
      let dmg = Math.round((12 + 26 * (1 - d / reach)) * dmgScale);
      if (b.shield > 0) {
        const absorbed = Math.min(b.shield, dmg);
        b.shield -= absorbed;
        dmg -= absorbed;
        b.shieldFlash = 0.5;
        Sound.play('shieldhit');
        state.particles.push({ x: b.x + rand(-20, 20), y: b.groundY - b.h - 64, vx: 0, vy: -50, life: 1.3, max: 1.3, text: `Escudo -${absorbed}`, kind: 'text', color: '#9fe3ff', size: 26 });
        if (b.shield <= 0) { b.shieldTurns = 0; }
      }
      if (dmg > 0) {
        b.hp = Math.max(0, b.hp - dmg);
        b.flash = 0.5;
        state.particles.push({ x: b.x + rand(-20, 20), y: b.groundY - b.h - 40, vx: 0, vy: -50, life: 1.3, max: 1.3, text: `-${dmg}`, kind: 'text' });
        Sound.play('hit');
      }
    }
  }

  const k = radius / 46;
  state.particles.push({ x, y, vx: 0, vy: 0, life: 0.35, max: 0.35, r: radius * 1.5, kind: 'flash' });
  state.particles.push({ x, y, vx: 0, vy: 0, life: 0.45, max: 0.45, r: radius * 2.2, kind: 'ring' });
  for (let i = 0; i < 14 * k; i++) {
    const a = rand(0, Math.PI * 2), sp = rand(250, 600) * Math.sqrt(k);
    state.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 80, life: rand(0.25, 0.6), max: 0.6, r: 2, kind: 'spark' });
  }
  for (let i = 0; i < 26 * k; i++) {
    const a = rand(0, Math.PI * 2), sp = rand(80, 420) * Math.sqrt(k);
    state.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 120, life: rand(0.6, 1.4), max: 1.4, r: rand(2, 5), kind: 'debris' });
  }
  for (let i = 0; i < 16 * k; i++) {
    state.particles.push({ x: x + rand(-20, 20) * k, y: y + rand(-20, 20) * k, vx: rand(-40, 40), vy: rand(-90, -20), life: rand(0.8, 1.8), max: 1.8, r: rand(12, 26) * k, kind: 'smoke' });
  }
  for (let i = 0; i < 12 * k; i++) {
    const a = rand(0, Math.PI * 2), sp = rand(60, 220) * k;
    state.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: rand(0.2, 0.5), max: 0.5, r: rand(6, 14) * k, kind: 'fire' });
  }
}

function makeBomb(owner, x, dir) {
  return {
    x, y: PLANE_Y + 14, px: x, py: PLANE_Y + 14,
    vx: dir * PLANE_SPEED, vy: 0,
    t: 1, owner, weapon: BOMB, bounces: 0, split: true, trail: [],
  };
}

function dropBomb() {
  const pl = state.plane;
  if (!pl || pl.dropped) return;
  pl.dropped = true;
  state.shells.push(makeBomb(pl.owner, pl.x, pl.dir));
  Sound.play('bombfall');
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

// Melhor ponto para soltar a bomba do avião
function planBomber(me, target) {
  const tx = target.x, ty = target.groundY - target.h / 2;
  let best = { dropX: W / 2, score: Infinity };
  for (let x = 0; x <= W; x += 4) {
    const s = makeBomb(me.side, x, me.dir);
    let l = null;
    for (let i = 0; i < 2400 && !l; i++) {
      const r = step(s, state.wind);
      if (r) l = { x: s.x, y: s.y, out: r === 'out' };
    }
    if (!l) continue;
    let score = Math.hypot(l.x - tx, l.y - ty) + (l.out ? 2000 : 0);
    if (Math.abs(l.x - me.x) < 140) score += 3000;
    if (score < best.score) best = { dropX: x, score };
  }
  return best;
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
  const base = state.aiErr || DIFFICULTIES[state.difficulty];
  const fogK = (state.weather === 'neblina' ? 1.7 : state.weather === 'rajadas' ? 1.3 : 1) * (me.smoked > 0 ? 2.6 : 1);
  const diff = { powerErr: base.powerErr * fogK, angleErr: base.angleErr * fogK };

  // Escolha de arma: teleguiado quando não acha um tiro limpo,
  // pesada/fragmentação quando o tiro é bom; às vezes guarda munição.
  const idx = (id) => WEAPONS.findIndex((w) => w.id === id);
  const has = (id) => me.ammo[idx(id)] > 0;
  let weapon = 0;
  if (best.score > 90 && has('homing')) weapon = idx('homing');
  else if (best.score < 60 && has('heavy') && Math.random() < 0.5) weapon = idx('heavy');
  else if (best.score < 80 && has('cluster') && Math.random() < 0.4) weapon = idx('cluster');

  // Bombardeiro: quando o canhão não acha tiro bom, ou de vez em quando
  let dropX = null;
  if (has('bomber') && (weapon === 0 && best.score > 70 || Math.random() < 0.35)) {
    const bp = planBomber(me, target);
    if (bp.score < 60) {
      weapon = idx('bomber');
      dropX = bp.dropX + randn() * diff.angleErr * 9;
    }
  }

  if (weapon === 0 && best.score < 70 && has('barrage') && Math.random() < 0.35) weapon = idx('barrage');
  // Fumaça: atrapalha o jogador quando ainda há partida pela frente
  if (has('smoke') && !target.smoked && state.turnCount >= 2 && best.score < 160 && Math.random() < 0.25) {
    weapon = idx('smoke');
    dropX = null;
  }
  // Escudo: quando a vida está baixa
  if (has('shield') && me.shield <= 0 && me.hp < me.maxHp * 0.55 && Math.random() < 0.6) {
    weapon = idx('shield');
    dropX = null;
  }

  return {
    weapon,
    dropX,
    angle: clamp(best.angle + randn() * diff.angleErr, 5, 88),
    power: clamp(best.power + randn() * diff.powerErr, 0.15, 1),
  };
}

// ---------------------------------------------------------------------------
// Barra de armas (desenhada no canvas, tocável)
// ---------------------------------------------------------------------------
const SLOT_W = 110, SLOT_H = 66, SLOT_GAP = 6;
function slotRects() {
  const total = WEAPONS.length * SLOT_W + (WEAPONS.length - 1) * SLOT_GAP;
  const bottom = Math.min(H, H + view.offY / view.scale) - 12;
  const x0 = VW / 2 - total / 2;
  return WEAPONS.map((_, i) => ({ x: x0 + i * (SLOT_W + SLOT_GAP), y: bottom - SLOT_H, w: SLOT_W, h: SLOT_H }));
}

function slotAt(p) {
  return slotRects().findIndex((r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h);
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
  const pl = state.plane;
  if (pl && !pl.dropped && pl.dropX === null && isHuman(state.bases[pl.owner])) {
    dropBomb();
    return;
  }
  const b = currentHuman();
  if (!b) return;
  const p = toView(e.clientX, e.clientY);
  const slot = slotAt(p);
  if (slot >= 0) {
    if (b.ammo[slot] > 0) { b.weapon = slot; Sound.play('turn'); }
    return;
  }
  if (WEAPONS[b.weapon].id === 'bomber' || WEAPONS[b.weapon].id === 'shield') {
    fire();
    return;
  }
  canvas.setPointerCapture(e.pointerId);
  state.drag = { id: e.pointerId, sx: p.x, sy: p.y, x: p.x, y: p.y, moved: false };
});

canvas.addEventListener('pointermove', (e) => {
  const dr = state.drag;
  if (!dr || dr.id !== e.pointerId) return;
  const b = currentHuman();
  if (!b) return;
  const p = toView(e.clientX, e.clientY);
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

// Teclado (computador):
//   ↑ ↓ ou W S  ângulo      ← → ou A D  força      Shift: ajuste fino
//   Espaço/Enter atira (chama o avião, solta a bomba, ativa o escudo)
//   1-9 escolhem a arma, Q/E trocam, Esc volta ao menu
const keys = new Set();
function cycleWeapon(b, step) {
  for (let i = 1; i <= WEAPONS.length; i++) {
    const n = (b.weapon + step * i + WEAPONS.length * 2) % WEAPONS.length;
    if (b.ammo[n] > 0) { b.weapon = n; Sound.play('turn'); return; }
  }
}
function keyFire() {
  const pl = state.plane;
  if (pl && !pl.dropped && pl.dropX === null && isHuman(state.bases[pl.owner])) return dropBomb();
  const b = currentHuman();
  if (b) fire();
}
window.addEventListener('keydown', (e) => {
  Sound.init();
  const k = e.key.toLowerCase();
  if (k === 'escape') {
    if (!pauseBtn.classList.contains('hidden')) pauseBtn.click();
    return;
  }
  if (k === ' ' || k === 'enter') {
    if (state.phase === 'menu' || state.phase === 'over') return; // deixa os botões do menu funcionarem
    e.preventDefault();
    if (!e.repeat) keyFire();
    return;
  }
  const b = currentHuman();
  if (!b) return;
  const n = parseInt(e.key, 10);
  if (n >= 1 && n <= WEAPONS.length && b.ammo[n - 1] > 0) { b.weapon = n - 1; Sound.play('turn'); }
  if (k === 'q') cycleWeapon(b, -1);
  if (k === 'e') cycleWeapon(b, 1);
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'].includes(k)) {
    e.preventDefault();
    keys.add(k);
  }
  if (e.shiftKey) keys.add('shift');
});
window.addEventListener('keyup', (e) => {
  keys.delete(e.key.toLowerCase());
  if (e.key === 'Shift') keys.delete('shift');
});
window.addEventListener('blur', () => keys.clear());

function updateKeys(dt) {
  const b = currentHuman();
  if (!b || !keys.size) return;
  const fine = keys.has('shift') ? 0.25 : 1;
  const up = keys.has('arrowup') || keys.has('w'), down = keys.has('arrowdown') || keys.has('s');
  const right = keys.has('arrowright') || keys.has('d'), left = keys.has('arrowleft') || keys.has('a');
  if (up) b.angle = clamp(b.angle + 40 * fine * dt, 0, 90);
  if (down) b.angle = clamp(b.angle - 40 * fine * dt, 0, 90);
  if (right) b.power = clamp(b.power + 0.45 * fine * dt, 0.05, 1);
  if (left) b.power = clamp(b.power - 0.45 * fine * dt, 0.05, 1);
}

// ---------------------------------------------------------------------------
// Atualização
// ---------------------------------------------------------------------------
function update(dt) {
  state.time += dt;
  updateKeys(dt);
  updateCamera(dt);
  updateWeather(dt);
  if (state.banner.t > 0) state.banner.t -= dt;
  state.shake = Math.max(0, state.shake - dt * 40);

  for (const c of state.clouds) {
    c.x += (8 + state.wind * 40) * c.s * dt;
    if (c.x > W + 250) c.x = -250;
    if (c.x < -250) c.x = W + 250;
  }
  for (const f of state.flakes) {
    f.x += (state.wind * 90 + Math.sin(state.time * 2 + f.s * 10) * 15) * dt;
    f.y += 45 * f.s * dt;
    if (f.y > H) { f.y = -10; f.x = rand(-100, W + 100); }
    if (f.x > W + 120) f.x = -100;
    if (f.x < -120) f.x = W + 100;
  }

  for (const b of state.bases) {
    b.shownHp += (b.hp - b.shownHp) * Math.min(1, dt * 5);
    if (b.flash > 0) b.flash -= dt;
    if (b.shieldFlash > 0) b.shieldFlash -= dt;
  }

  if (state.phase === 'aiming' && state.ai) {
    const ai = state.ai;
    const b = state.bases[state.turn];
    ai.t += dt;
    const k = clamp((ai.t - 0.7) / 0.9, 0, 1);
    const e = k * k * (3 - 2 * k);
    b.angle = ai.fromA + (ai.angle - ai.fromA) * e;
    b.power = ai.fromP + (ai.power - ai.fromP) * e;
    if (ai.t > 1.9) { state.ai = null; fire(ai); }
  }

  if (state.phase === 'flying') {
    const pl = state.plane;
    if (pl) {
      const prevX = pl.x;
      pl.x += pl.vx * dt;
      // CPU solta a bomba quando passa pelo ponto planejado
      if (!pl.dropped && pl.dropX !== null && (prevX - pl.dropX) * (pl.x - pl.dropX) <= 0) {
        pl.x = pl.dropX;
        dropBomb();
        pl.x = prevX + pl.vx * dt;
      }
      if (pl.x < -200 || pl.x > W + 200) {
        pl.engine?.stop();
        state.plane = null;
        if (!pl.dropped) state.particles.push({ x: cam.x + VW / 2, y: 420, vx: 0, vy: -20, life: 1.6, max: 1.6, text: 'Bomba não lançada!', kind: 'text' });
      }
    }
    updateBarrage(dt);
    let steps = Math.round(dt / DT);
    while (steps-- > 0) {
      for (const s of state.shells.slice()) if (!s.dead) updateShell(s);
    }
    for (const s of state.shells) {
      if (s.dead) continue;
      s.trail.push({ x: s.x, y: s.y });
      if (s.trail.length > 40) s.trail.shift();
    }
    state.shells = state.shells.filter((s) => !s.dead);
    if (!state.shells.length && !state.plane && !state.barrage) {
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
    if (p.kind === 'debris' || p.kind === 'water' || p.kind === 'spark') p.vy += GRAVITY * dt;
    if (p.kind === 'smoke') { p.vx *= 0.98; p.r += dt * 10; }
    if (p.kind === 'fire') { p.vx *= 0.9; p.vy *= 0.9; }
  }
  state.particles = state.particles.filter((p) => p.life > 0);
  for (const sm of state.smokes) { sm.t += dt; sm.x += state.wind * 25 * dt; }
  state.smokes = state.smokes.filter((sm) => sm.t < sm.life);
}

function updateWeather(dt) {
  if (state.weatherBanner && state.banner.t <= 0) state.weatherBanner.t -= dt;
  if (state.weather === 'tempestade') {
    const want = 160;
    while (state.rain.length < want) state.rain.push({ x: rand(0, VW), y: rand(-H, 0), v: rand(900, 1300) });
    for (const r of state.rain) {
      r.y += r.v * dt;
      r.x += windNow() * 260 * dt;
      if (r.y > H) { r.y = rand(-80, 0); r.x = rand(-100, VW + 100); }
    }
    state.lightning -= dt;
    if (state.lightning < -rand(3, 7)) {
      state.lightning = 0.25;
      Sound.play('thunder');
    }
  } else {
    state.rain.length = 0;
    state.lightning = 0;
  }
}

// ---------------------------------------------------------------------------
// Desenho
// ---------------------------------------------------------------------------
function drawSky() {
  const sky = T().sky;
  const g = ctx.createLinearGradient(0, 0, 0, view.ch);
  g.addColorStop(0, sky[0]);
  g.addColorStop(0.55, sky[1]);
  g.addColorStop(1, sky[2]);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, view.cw, view.ch);
}

function drawSun() {
  const sx = VW * 0.78, sy = 230;
  const g = ctx.createRadialGradient(sx, sy, 40, sx, sy, 260);
  g.addColorStop(0, 'rgba(255, 245, 210, 0.55)');
  g.addColorStop(0.35, 'rgba(255, 235, 190, 0.16)');
  g.addColorStop(1, 'rgba(255, 235, 190, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(sx - 260, sy - 260, 520, 520);
  ctx.fillStyle = T().sun;
  ctx.beginPath();
  ctx.arc(sx, sy, 60, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath();
  ctx.arc(sx - 14, sy - 14, 34, 0, Math.PI * 2);
  ctx.fill();
}

function drawBackground() {
  const th = T();
  ctx.save();
  ctx.translate(cam.x * 0.55, 0); // paralaxe: o fundo anda mais devagar
  farHills.forEach((pts, i) => {
    ctx.fillStyle = th.hills[i];
    ctx.beginPath();
    ctx.moveTo(-400, H);
    for (const [x, y] of pts) ctx.lineTo(x, y);
    ctx.lineTo(W + 400, H);
    ctx.closePath();
    ctx.fill();
    // névoa atmosférica: cada camada mais distante fica mais clara embaixo
    const haze = ctx.createLinearGradient(0, 380, 0, H);
    haze.addColorStop(0, 'rgba(255,255,255,0)');
    haze.addColorStop(1, `rgba(255,255,255,${0.14 - i * 0.04})`);
    ctx.fillStyle = haze;
    ctx.fill();
  });

  for (const s of skyline) {
    ctx.fillStyle = 'rgba(25, 18, 40, 0.75)';
    ctx.fillRect(s.x, 700 - s.h, s.w, s.h + 200);
    ctx.fillStyle = 'rgba(255, 210, 130, 0.35)';
    for (let y = 700 - s.h + 10; y < 690; y += 22) {
      for (let x = s.x + 6; x < s.x + s.w - 8; x += 16) {
        if (hash(x | 0, y | 0) < s.lit * 0.6) ctx.fillRect(x, y, 6, 8);
      }
    }
  }
  ctx.restore();

  const dark = state.weather === 'tempestade';
  const puffs = [[0, 0, 60, 18], [30, -12, 36, 18], [-28, -6, 30, 14], [8, -20, 28, 16]];
  for (const [fill, dy] of [[dark ? 'rgba(90,95,110,0.8)' : 'rgba(190,200,220,0.7)', 6], [dark ? 'rgba(150,155,170,0.85)' : 'rgba(255,255,255,0.85)', 0]]) {
    ctx.fillStyle = fill;
    for (const c of state.clouds) {
      ctx.beginPath();
      for (const [ox, oy, rx, ry] of puffs) {
        ctx.moveTo(c.x + (ox + rx) * c.s, c.y + (oy + dy) * c.s);
        ctx.ellipse(c.x + ox * c.s, c.y + (oy + dy) * c.s, rx * c.s, ry * c.s, 0, 0, Math.PI * 2);
      }
      ctx.fill();
    }
  }
}

function drawDecor() {
  for (const d of decor) {
    const { x, y, s } = d;
    if (solidAt(x, y + 3) === 0) continue; // chão destruído embaixo: some
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    if (d.kind === 'tree') {
      ctx.fillStyle = '#5b3b22'; ctx.fillRect(-4, -26, 8, 28);
      ctx.fillStyle = '#2f6e2c';
      ctx.beginPath(); ctx.arc(0, -34, 20, 0, Math.PI * 2); ctx.arc(-12, -26, 13, 0, Math.PI * 2); ctx.arc(12, -26, 13, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#4a9a42';
      ctx.beginPath(); ctx.arc(-3, -38, 16, 0, Math.PI * 2); ctx.arc(-13, -30, 9, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(190, 240, 150, 0.35)';
      ctx.beginPath(); ctx.arc(-8, -44, 7, 0, Math.PI * 2); ctx.fill();
    } else if (d.kind === 'cactus') {
      ctx.fillStyle = '#4c8a46';
      ctx.fillRect(-6, -46, 12, 48);
      ctx.fillRect(-20, -30, 8, 18); ctx.fillRect(-20, -18, 16, 7);
      ctx.fillRect(12, -38, 8, 18); ctx.fillRect(4, -26, 16, 7);
    } else if (d.kind === 'pine') {
      ctx.fillStyle = '#4a3322'; ctx.fillRect(-3, -12, 6, 14);
      ctx.fillStyle = '#2f5d48';
      for (let i = 0; i < 3; i++) {
        ctx.beginPath(); ctx.moveTo(-20 + i * 4, -10 - i * 16); ctx.lineTo(0, -38 - i * 16); ctx.lineTo(20 - i * 4, -10 - i * 16); ctx.fill();
      }
      ctx.fillStyle = '#f3f8ff';
      ctx.beginPath(); ctx.moveTo(-8, -66); ctx.lineTo(0, -70); ctx.lineTo(8, -66); ctx.lineTo(0, -80); ctx.fill();
    } else if (d.kind === 'lamp') {
      ctx.fillStyle = '#2a2a30'; ctx.fillRect(-2, -60, 4, 62); ctx.fillRect(-2, -60, 16, 4);
      ctx.fillStyle = 'rgba(255, 220, 140, 0.9)'; ctx.beginPath(); ctx.arc(12, -54, 4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255, 220, 140, 0.12)'; ctx.beginPath(); ctx.moveTo(8, -54); ctx.lineTo(-10, 0); ctx.lineTo(34, 0); ctx.fill();
    } else if (d.kind === 'palm') {
      ctx.strokeStyle = '#7a5530'; ctx.lineWidth = 7;
      ctx.beginPath(); ctx.moveTo(0, 2); ctx.quadraticCurveTo(10, -30, 4, -62); ctx.stroke();
      ctx.fillStyle = '#3c9a46';
      for (let i = 0; i < 5; i++) {
        const a = -Math.PI + (i / 4) * Math.PI;
        ctx.beginPath();
        ctx.ellipse(4 + Math.cos(a) * 20, -62 + Math.sin(a) * 8 + 6, 24, 6, a * 0.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
}

function drawTerrain() {
  const th = T();
  ctx.drawImage(terrainCanvas, 0, 0);
  // estende o chão para as bordas da tela (telas mais largas que 16:9)
  const extra = 2000;
  {
    ctx.fillStyle = th.edge;
    ctx.fillRect(-extra, edgeLeft, extra, H - edgeLeft + 400);
    ctx.fillRect(W, edgeRight, extra, H - edgeRight + 400);
    ctx.fillStyle = th.edgeTop;
    ctx.fillRect(-extra, edgeLeft, extra, 7);
    ctx.fillRect(W, edgeRight, extra, 7);
  }
  ctx.fillStyle = th.edge;
  ctx.fillRect(-W, H, W * 3, 600);
}

function drawWater() {
  const wy = T().water;
  if (!wy) return;
  const extra = 40 - Math.min(0, cam.x);
  const waveY = (x) => wy + Math.sin(x * 0.03 + state.time * 2) * 4;
  ctx.fillStyle = 'rgba(30, 110, 170, 0.72)';
  ctx.beginPath();
  const x0 = cam.x - extra, x1 = cam.x + VW + extra;
  ctx.moveTo(x0, H + 600);
  for (let x = x0; x <= x1; x += 20) ctx.lineTo(x, waveY(x));
  ctx.lineTo(x1, H + 600);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(220, 245, 255, 0.7)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x0, waveY(x0));
  for (let x = x0; x <= x1; x += 20) ctx.lineTo(x, waveY(x));
  ctx.stroke();
}

// Neblina: cobre tudo que está longe da base de quem está jogando
function drawFog() {
  if (state.weather !== 'neblina') return;
  const b = state.bases[state.turn] || state.bases[0];
  const fog = state.theme === 'deserto' ? '214, 180, 130' : state.theme === 'cidade' ? '120, 110, 140' : '220, 228, 236';
  const x0 = b.x + b.dir * FOG_CLEAR;
  const g = ctx.createLinearGradient(x0 - b.dir * 300, 0, x0 + b.dir * 200, 0);
  g.addColorStop(0, `rgba(${fog}, 0)`);
  g.addColorStop(1, `rgba(${fog}, 0.94)`);
  ctx.fillStyle = g;
  if (b.dir > 0) ctx.fillRect(x0 - 300, -200, W - x0 + 2600, H + 800);
  else ctx.fillRect(-2600, -200, x0 + 300 + 2600, H + 800);
}

function drawStorm() {
  if (state.weather !== 'tempestade') return;
  ctx.fillStyle = 'rgba(20, 25, 40, 0.28)';
  ctx.fillRect(0, -100, VW, H + 200);
  ctx.strokeStyle = 'rgba(190, 210, 255, 0.5)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  const dx = windNow() * 10;
  for (const r of state.rain) { ctx.moveTo(r.x, r.y); ctx.lineTo(r.x + dx, r.y + 22); }
  ctx.stroke();
  if (state.lightning > 0) {
    ctx.fillStyle = `rgba(255, 255, 255, ${state.lightning * 2.4})`;
    ctx.fillRect(0, -100, VW, H + 200);
  }
}

function drawFlakes() {
  if (!state.flakes.length) return;
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  for (const f of state.flakes) {
    ctx.beginPath();
    ctx.arc(f.x, f.y, 1.5 + f.s * 1.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

// Clareia (k > 1) ou escurece (k < 1) uma cor #rrggbb
function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v) => Math.max(0, Math.min(255, Math.round(v * k)));
  return `rgb(${f(n >> 16)}, ${f((n >> 8) & 255)}, ${f(n & 255)})`;
}

function drawBase(b) {
  const p = pivot(b);
  const top = b.groundY - b.h;
  const active = state.turn === b.side && (state.phase === 'aiming' || state.phase === 'flying');

  const fl = b.flash > 0;
  // sombra no chão
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(b.x, b.groundY + 2, b.w * 0.62, 9, 0, 0, Math.PI * 2);
  ctx.fill();

  // cano (atrás do domo)
  const a = (b.angle * Math.PI) / 180;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(b.dir > 0 ? -a : a + Math.PI);
  const bg = ctx.createLinearGradient(0, -8, 0, 8);
  bg.addColorStop(0, '#7b828e');
  bg.addColorStop(0.35, '#4a505a');
  bg.addColorStop(1, '#1e2126');
  ctx.fillStyle = bg;
  ctx.fillRect(0, -6, BARREL, 12);
  ctx.fillStyle = '#2a2e35';
  ctx.fillRect(BARREL * 0.45, -7.5, 6, 15); // anel de reforço
  ctx.fillStyle = '#16181c';
  ctx.fillRect(BARREL - 10, -9, 12, 18); // freio de boca
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  ctx.fillRect(BARREL - 10, -9, 12, 3);
  ctx.restore();

  // torre (domo)
  const dg = ctx.createRadialGradient(p.x - 8, p.y - 8, 3, p.x, p.y + 4, 28);
  dg.addColorStop(0, fl ? '#fff' : shade(b.color, 1.35));
  dg.addColorStop(1, fl ? '#fff' : b.dark);
  ctx.fillStyle = dg;
  ctx.beginPath();
  ctx.arc(p.x, p.y + 4, 25, Math.PI, 0);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // bunker
  const pts = [[b.x - b.w / 2, b.groundY], [b.x - b.w / 2 + 14, top], [b.x + b.w / 2 - 14, top], [b.x + b.w / 2, b.groundY]];
  const bunkerPath = () => { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); };
  const g = ctx.createLinearGradient(0, top, 0, b.groundY);
  g.addColorStop(0, fl ? '#fff' : shade(b.color, 1.25));
  g.addColorStop(0.5, fl ? '#fff' : b.color);
  g.addColorStop(1, fl ? '#fff' : b.dark);
  ctx.fillStyle = g;
  bunkerPath();
  ctx.fill();
  // placas de blindagem
  ctx.save();
  bunkerPath();
  ctx.clip();
  ctx.strokeStyle = 'rgba(0,0,0,0.22)';
  ctx.lineWidth = 1.5;
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath(); ctx.moveTo(b.x + i * 26, top); ctx.lineTo(b.x + i * 26, b.groundY); ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.fillRect(b.x - b.w / 2, top, b.w, 3);
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.fillRect(b.x - b.w / 2, b.groundY - 10, b.w, 10);
  // rebites
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath(); ctx.arc(b.x + i * 26 + 13, top + 7, 1.6, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
  // seteiras
  for (let i = -1; i <= 1; i++) {
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    roundRect(b.x + i * 28 - 9, top + 14, 18, 7, 3);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 2;
  bunkerPath();
  ctx.stroke();

  // sacos de areia nas laterais
  for (const side of [-1, 1]) {
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 3 - r; c++) {
        const sx = b.x + side * (b.w / 2 + 8 + c * 15 + r * 7), sy = b.groundY - 6 - r * 10;
        ctx.fillStyle = '#b89a62';
        ctx.beginPath(); ctx.ellipse(sx, sy, 9, 6, 0, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(70, 50, 20, 0.6)'; ctx.lineWidth = 1.2; ctx.stroke();
      }
    }
  }

  // antena com luz piscando
  const ax = b.x - b.dir * (b.w / 2 - 30);
  ctx.strokeStyle = '#333';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(ax, top); ctx.lineTo(ax, top - 26); ctx.stroke();
  if (Math.sin(state.time * 4 + b.side * 2) > 0.2) {
    ctx.fillStyle = b.side === 0 ? '#7fd1ff' : '#ff8a7a';
    ctx.beginPath(); ctx.arc(ax, top - 27, 3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = b.side === 0 ? 'rgba(127, 209, 255, 0.3)' : 'rgba(255, 138, 122, 0.3)';
    ctx.beginPath(); ctx.arc(ax, top - 27, 8, 0, Math.PI * 2); ctx.fill();
  }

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

  if (b.shield > 0) drawShield(b);
  if (b.smoked > 0) drawSmokeCloud(b.x, top - 20, 1, state.time + b.side * 3);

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
  if (human && (WEAPONS[b.weapon].id === 'bomber' || WEAPONS[b.weapon].id === 'shield')) return; // avião e escudo não usam a mira

  if (human && b.smoked > 0) {
    state.hintText = 'Fumaça! Sem linha de mira neste turno';
    return;
  }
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

}

function drawDragLine() {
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

}

function drawAngleBox() {
  const b = state.bases[state.turn];
  if (state.phase !== 'aiming' || !b) return;
  if (isHuman(b) && (WEAPONS[b.weapon].id === 'bomber' || WEAPONS[b.weapon].id === 'shield')) return;
  // ângulo / força acima da base, para não cobrir a barra de armas
  const bx = b.x - 60, by = b.groundY - b.h - 150;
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
}

function drawWeaponIcon(id, x, y, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  if (id === 'shell') {
    ctx.beginPath(); ctx.arc(0, 0, 9, 0, Math.PI * 2); ctx.fill();
  } else if (id === 'heavy') {
    ctx.beginPath(); ctx.arc(0, 2, 13, 0, Math.PI * 2); ctx.fill();
    ctx.fillRect(-4, -15, 8, 6);
  } else if (id === 'cluster') {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
      ctx.beginPath(); ctx.arc(Math.cos(a) * 10, Math.sin(a) * 10, 4.5, 0, Math.PI * 2); ctx.fill();
    }
  } else if (id === 'homing') {
    ctx.beginPath(); ctx.moveTo(16, 0); ctx.lineTo(4, -6); ctx.lineTo(-12, -6); ctx.lineTo(-16, -11); ctx.lineTo(-16, 11); ctx.lineTo(-12, 6); ctx.lineTo(4, 6); ctx.closePath(); ctx.fill();
  } else if (id === 'bomber') {
    ctx.beginPath(); ctx.ellipse(0, 0, 16, 5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillRect(-4, -12, 7, 24);
    ctx.fillRect(-15, -8, 4, 9);
  } else if (id === 'barrage') {
    for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(-10 + i * 10, 6 - i * 7, 5, 0, Math.PI * 2); ctx.fill(); }
  } else if (id === 'smoke') {
    ctx.beginPath(); ctx.arc(-6, 3, 8, 0, Math.PI * 2); ctx.arc(5, -2, 9, 0, Math.PI * 2); ctx.arc(9, 7, 6, 0, Math.PI * 2); ctx.fill();
  } else if (id === 'shield') {
    ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(11, -8); ctx.quadraticCurveTo(11, 8, 0, 14); ctx.quadraticCurveTo(-11, 8, -11, -8); ctx.closePath(); ctx.fill();
  } else if (id === 'bouncer') {
    ctx.beginPath(); ctx.arc(10, -4, 6, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-18, -10); ctx.quadraticCurveTo(-12, 14, -6, 8); ctx.quadraticCurveTo(0, -8, 6, 2); ctx.stroke();
  }
  ctx.restore();
}

function drawWeaponBar() {
  const b = state.bases[state.turn];
  if (!b || state.phase !== 'aiming') return;
  const human = isHuman(b);
  const rects = slotRects();
  rects.forEach((r, i) => {
    const w = WEAPONS[i];
    const ammo = b.ammo[i];
    const sel = b.weapon === i;
    ctx.globalAlpha = !ammo ? 0.35 : human ? 1 : 0.6;
    ctx.fillStyle = sel ? 'rgba(255, 210, 74, 0.92)' : 'rgba(0, 0, 0, 0.55)';
    roundRect(r.x, r.y, r.w, r.h, 12);
    ctx.fill();
    if (sel) {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 3;
      roundRect(r.x, r.y, r.w, r.h, 12);
      ctx.stroke();
    }
    const ink = sel ? '#1b1b1b' : '#fff';
    drawWeaponIcon(w.id, r.x + r.w / 2, r.y + 22, ink);
    ctx.fillStyle = ink;
    ctx.textAlign = 'center';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillText(w.name, r.x + r.w / 2, r.y + 54, r.w - 8);
    ctx.textAlign = 'right';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.fillText(ammo === Infinity ? '∞' : `x${ammo}`, r.x + r.w - 8, r.y + 17);
    ctx.globalAlpha = 1;
  });
  const cur = WEAPONS[b.weapon];
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.strokeStyle = 'rgba(0,0,0,0.6)';
  ctx.lineWidth = 4;
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.strokeText(cur.desc, VW / 2, rects[0].y - 10);
  ctx.fillText(cur.desc, VW / 2, rects[0].y - 10);
}

function drawPlane() {
  const pl = state.plane;
  const b = state.bases[state.turn];
  if (!pl) {
    // dica quando o bombardeiro está selecionado
    if (state.phase === 'aiming' && b && isHuman(b) && WEAPONS[b.weapon].id === 'bomber') {
      state.hintText = 'Toque na tela para chamar o bombardeiro';
    }
    if (state.phase === 'aiming' && b && isHuman(b) && WEAPONS[b.weapon].id === 'shield') {
      state.hintText = b.shield > 0 ? 'Toque para renovar o escudo' : 'Toque na tela para ativar o escudo';
    }
    return;
  }
  const owner = state.bases[pl.owner];
  ctx.save();
  ctx.translate(pl.x, pl.y);
  ctx.scale(pl.dir, 1);
  // corpo
  ctx.fillStyle = '#5d6670';
  ctx.beginPath(); ctx.ellipse(0, 0, 58, 12, 0, 0, Math.PI * 2); ctx.fill();
  // cabine
  ctx.fillStyle = '#9fd4ff';
  ctx.beginPath(); ctx.ellipse(30, -6, 14, 6, 0, Math.PI, 0); ctx.fill();
  // asa e cauda
  ctx.fillStyle = owner.color;
  ctx.beginPath(); ctx.moveTo(8, 0); ctx.lineTo(-18, 26); ctx.lineTo(-30, 26); ctx.lineTo(-14, 0); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(-44, -4); ctx.lineTo(-62, -28); ctx.lineTo(-54, -28); ctx.lineTo(-36, -6); ctx.closePath(); ctx.fill();
  // bomba presa embaixo
  if (!pl.dropped) {
    ctx.fillStyle = '#222';
    ctx.beginPath(); ctx.ellipse(0, 14, 12, 6, 0, 0, Math.PI * 2); ctx.fill();
  }
  // hélice
  ctx.fillStyle = 'rgba(40,40,40,0.5)';
  const spin = Math.abs(Math.sin(state.time * 60)) * 18 + 4;
  ctx.fillRect(58, -spin, 4, spin * 2);
  ctx.restore();
  if (!pl.dropped && pl.dropX === null && isHuman(owner)) state.hintText = 'Toque para soltar a bomba!';
}

function drawVignette() {
  const top = -view.offY / view.scale, bottom = H + view.offY / view.scale;
  const cy = (top + bottom) / 2, rr = Math.hypot(VW, bottom - top) / 2;
  const g = ctx.createRadialGradient(VW / 2, cy, rr * 0.55, VW / 2, cy, rr);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(0,0,0,0.32)');
  ctx.fillStyle = g;
  ctx.fillRect(0, top, VW, bottom - top);
}

function drawShield(b) {
  const cx = b.x, cy = b.groundY, r = 92;
  const k = b.shield / SHIELD_HP;
  const pulse = 0.5 + 0.5 * Math.sin(state.time * 3);
  const flash = Math.max(0, b.shieldFlash) * 1.4;
  const g = ctx.createRadialGradient(cx, cy, r * 0.55, cx, cy, r);
  g.addColorStop(0, 'rgba(120, 210, 255, 0)');
  g.addColorStop(1, `rgba(140, 220, 255, ${0.18 + 0.12 * k + flash * 0.4})`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, r, Math.PI, 0);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = `rgba(190, 240, 255, ${0.45 + 0.3 * pulse * k + flash})`;
  ctx.lineWidth = 2 + 2 * k;
  ctx.beginPath();
  ctx.arc(cx, cy, r, Math.PI, 0);
  ctx.stroke();
  // hexágonos sutis
  ctx.strokeStyle = `rgba(190, 240, 255, ${0.12 + 0.1 * pulse})`;
  ctx.lineWidth = 1;
  for (let i = 1; i < 6; i++) {
    const a = Math.PI + (i / 6) * Math.PI;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    ctx.stroke();
  }
  ctx.beginPath(); ctx.arc(cx, cy, r * 0.6, Math.PI, 0); ctx.stroke();
}

function drawSmokeCloud(x, y, alpha, seed) {
  for (let i = 0; i < 9; i++) {
    const a = seed * 0.7 + i * 1.9;
    const px = x + Math.sin(a) * 60 + Math.sin(state.time * 0.8 + i) * 10;
    const py = y + Math.cos(a * 1.3) * 22 + Math.cos(state.time * 0.6 + i) * 6;
    const r = 30 + (i % 3) * 12;
    ctx.fillStyle = `rgba(${200 - i * 6}, ${200 - i * 6}, ${205 - i * 6}, ${0.55 * alpha})`;
    ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fill();
  }
}

function drawSmokes() {
  for (const sm of state.smokes) {
    const k = sm.t < 0.4 ? sm.t / 0.4 : 1 - (sm.t - 0.4) / (sm.life - 0.4);
    drawSmokeCloud(sm.x, sm.y - 30, Math.max(0, k), sm.x * 0.01);
  }
}

function drawHints() {
  if (state.hintText) hint(state.hintText);
  state.hintText = null;
}

// Minimapa no topo: mostra o mapa inteiro, as bases, o tiro e a parte visível
function drawMinimap() {
  if (state.weather === 'neblina') return;
  const mw = Math.min(440, VW - 760), mh = 64;
  if (mw < 200) return;
  const mx = VW / 2 - mw / 2, my = 10;
  const k = mw / W;
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  roundRect(mx - 4, my - 4, mw + 8, mh + 8, 8);
  ctx.fill();
  ctx.drawImage(terrainCanvas, mx, my, mw, mh);
  const ky = mh / H;
  for (const b of state.bases) {
    ctx.fillStyle = b.color;
    ctx.fillRect(mx + (b.x - 10 / k * 0) * k - 5, my + (b.groundY - b.h) * ky - 3, 10, 6);
  }
  ctx.fillStyle = '#ffd24a';
  for (const sh of state.shells) ctx.fillRect(mx + sh.x * k - 2, my + clamp(sh.y, 0, H) * ky - 2, 4, 4);
  if (state.plane) ctx.fillRect(mx + state.plane.x * k - 4, my + state.plane.y * ky - 1, 8, 3);
  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.lineWidth = 2;
  ctx.strokeRect(mx + cam.x * k, my, VW * k, mh);
}

function hint(text) {
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.lineWidth = 5;
  ctx.strokeStyle = 'rgba(0,0,0,0.6)';
  ctx.fillStyle = '#ffd24a';
  ctx.strokeText(text, VW / 2, 290);
  ctx.fillText(text, VW / 2, 290);
}

function drawShells() {
  ctx.lineCap = 'round';
  const topY = -view.offY / view.scale;
  for (const s of state.shells) {
    const tr = s.trail;
    const homing = s.weapon.id === 'homing';
    for (let i = 1; i < tr.length; i++) {
      const a = tr[i - 1], c = tr[i];
      ctx.strokeStyle = homing ? `rgba(255, 140, 80, ${(i / tr.length) * 0.8})` : `rgba(255, 220, 150, ${(i / tr.length) * 0.7})`;
      ctx.lineWidth = 2 + (i / tr.length) * 4;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(c.x, c.y);
      ctx.stroke();
    }
    const id = s.weapon.id;
    const r = id === 'heavy' || id === 'bomb' ? 10 : id === 'bomblet' ? 5 : 7;
    const glow = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, r * 3.2);
    glow.addColorStop(0, id === 'smoke' ? 'rgba(230,230,230,0.5)' : 'rgba(255, 210, 120, 0.55)');
    glow.addColorStop(1, 'rgba(255, 210, 120, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(s.x, s.y, r * 3.2, 0, Math.PI * 2); ctx.fill();
    if (homing) {
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(Math.atan2(s.vy, s.vx));
      ctx.fillStyle = '#ddd';
      ctx.beginPath(); ctx.moveTo(12, 0); ctx.lineTo(2, -5); ctx.lineTo(-10, -5); ctx.lineTo(-10, 5); ctx.lineTo(2, 5); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ff5a3c'; ctx.fillRect(-14, -7, 5, 14);
      ctx.restore();
    } else {
      ctx.fillStyle = id === 'bouncer' ? '#2e7d32' : id === 'smoke' ? '#9a9a9a' : '#222';
      ctx.beginPath();
      ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffb347';
      ctx.beginPath();
      ctx.arc(s.x - r * 0.3, s.y - r * 0.3, r * 0.35, 0, Math.PI * 2);
      ctx.fill();
    }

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
    } else if (p.kind === 'water') {
      ctx.fillStyle = `rgba(200, 235, 255, ${k})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
    } else if (p.kind === 'fire') {
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(255, ${120 + k * 120 | 0}, 40, ${k * 0.9})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r * k + 2, 0, Math.PI * 2); ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    } else if (p.kind === 'flash') {
      ctx.globalCompositeOperation = 'lighter';
      const rr = p.r * (1.2 - k * 0.4);
      const fg = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, rr);
      fg.addColorStop(0, `rgba(255, 250, 220, ${k})`);
      fg.addColorStop(0.4, `rgba(255, 190, 90, ${k * 0.7})`);
      fg.addColorStop(1, 'rgba(255, 120, 40, 0)');
      ctx.fillStyle = fg;
      ctx.beginPath(); ctx.arc(p.x, p.y, rr, 0, Math.PI * 2); ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    } else if (p.kind === 'ring') {
      ctx.strokeStyle = `rgba(255, 245, 225, ${k * 0.55})`;
      ctx.lineWidth = 2 + 6 * k;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (1 - k * k), 0, Math.PI * 2); ctx.stroke();
    } else if (p.kind === 'spark') {
      ctx.strokeStyle = `rgba(255, ${200 + k * 55 | 0}, 120, ${k})`;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03); ctx.stroke();
    } else if (p.kind === 'text') {
      ctx.globalAlpha = k;
      ctx.fillStyle = p.color || '#ff503c';
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 4;
      ctx.font = `bold ${p.size || 34}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.strokeText(p.text, p.x, p.y);
      ctx.fillText(p.text, p.x, p.y);
      ctx.globalAlpha = 1;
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
    const x = b.side === 0 ? 24 : VW - 24 - w;
    ctx.fillStyle = 'rgba(10,14,24,0.68)';
    roundRect(x - 6, topY - 6, w + 12, h + 34, 10);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.textAlign = b.side === 0 ? 'left' : 'right';
    const label = state.mode === 'cpu' ? (b.side === 0 ? 'Você (Azul)' : 'CPU (Vermelho)') : b.name;
    ctx.fillText(label, b.side === 0 ? x : x + w, topY + 14);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(x, topY + 22, w, h - 6);
    const frac = clamp(b.shownHp / b.maxHp, 0, 1);
    ctx.fillStyle = b.color;
    if (b.side === 0) ctx.fillRect(x, topY + 22, w * frac, h - 6);
    else ctx.fillRect(x + w * (1 - frac), topY + 22, w * frac, h - 6);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${Math.ceil(b.hp)} / ${b.maxHp}`, x + w / 2, topY + 34);
    // status: escudo e fumaça
    const tags = [];
    if (b.shield > 0) tags.push({ t: `Escudo ${Math.ceil(b.shield)}`, c: '#9fe3ff' });
    if (b.smoked > 0) tags.push({ t: 'Fumaça', c: '#dddddd' });
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.textAlign = b.side === 0 ? 'right' : 'left';
    tags.forEach((tg, i) => {
      ctx.fillStyle = tg.c;
      const tx = b.side === 0 ? x + w : x;
      ctx.fillText(tg.t, b.side === 0 ? tx - i * 92 : tx + i * 80, topY + 14);
    });
  });

  // vento
  const cx = VW / 2, cy = topY + 104;
  ctx.fillStyle = 'rgba(10,14,24,0.68)';
  roundRect(cx - 110, cy - 18, 220, 46, 10);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.textAlign = 'center';
  const wnow = windNow();
  const ws = Math.round(Math.abs(wnow) * 10);
  ctx.fillText(ws === 0 ? 'Sem vento' : `Vento ${ws}`, cx, cy - 2);
  const len = clamp(wnow, -1.2, 1.2) * 90;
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

  if (state.banner.t > 0 && state.phase !== 'over') {
    const k = clamp(state.banner.t / 0.4, 0, 1);
    const b = state.bases[state.turn];
    ctx.globalAlpha = k;
    ctx.font = 'bold 40px system-ui, sans-serif';
    const tw = Math.max(400, ctx.measureText(state.banner.text).width + 60);
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    roundRect(VW / 2 - tw / 2, 300, tw, 70, 14);
    ctx.fill();
    ctx.fillStyle = b ? b.color : '#fff';
    ctx.textAlign = 'center';
    ctx.fillText(state.banner.text, VW / 2, 350);
    ctx.globalAlpha = 1;
  }

  // clima atual
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.fillStyle = '#fff';
  const wl = WEATHERS[state.weather].name;
  ctx.strokeText(wl, cx, cy + 44);
  ctx.fillText(wl, cx, cy + 44);

  const wb = state.weatherBanner;
  if (wb && wb.t > 0 && state.banner.t <= 0) {
    const k = clamp(wb.t / 0.4, 0, 1);
    ctx.globalAlpha = k;
    ctx.font = 'bold 36px system-ui, sans-serif';
    const tw = Math.max(420, ctx.measureText(wb.text).width + 60);
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    roundRect(VW / 2 - tw / 2, 290, tw, 96, 14);
    ctx.fill();
    ctx.fillStyle = '#8fd3ff';
    ctx.fillText(wb.text, VW / 2, 336);
    ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.fillStyle = '#fff';
    ctx.fillText(wb.sub, VW / 2, 368);
    ctx.globalAlpha = 1;
  }

  if (state.phase === 'aiming' && state.ai) {
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('CPU mirando...', VW / 2, cy + 70);
  }
}

function render() {
  ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  drawSky();
  const sx = state.shake ? rand(-state.shake, state.shake) : 0;
  const sy = state.shake ? rand(-state.shake, state.shake) : 0;
  const sc = view.dpr * view.scale;
  const screenT = () => ctx.setTransform(sc, 0, 0, sc, view.dpr * view.offX, view.dpr * view.offY);
  const worldT = () => ctx.setTransform(sc, 0, 0, sc, view.dpr * (view.offX + sx) - sc * cam.x, view.dpr * (view.offY + sy));
  screenT();
  drawSun();
  worldT();
  drawBackground();
  if (state.bases.length) {
    drawTerrain();
    drawDecor();
    state.bases.forEach(drawBase);
    drawWater();
    drawAimInfo();
    drawAngleBox();
    drawPlane();
    drawShells();
    drawParticles();
    drawSmokes();
    drawFlakes();
    drawFog();
    screenT();
    drawStorm();
    drawVignette();
    if (state.phase !== 'menu') {
      drawDragLine();
      drawHud();
      drawMinimap();
      drawWeaponBar();
      drawHints();
    }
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
const mapBtn = document.getElementById('mapBtn');
const levelsEl = document.getElementById('levels');
const levelGrid = document.getElementById('levelGrid');
const overStars = document.getElementById('overStars');
const nextBtn = document.getElementById('nextBtn');
const againBtn = document.getElementById('againBtn');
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
    newGame(btn.dataset.mode, null);
  });
});
diffBtn.addEventListener('click', () => {
  state.difficulty = (state.difficulty + 1) % DIFFICULTIES.length;
  diffBtn.textContent = `Dificuldade: ${DIFFICULTIES[state.difficulty].name}`;
});
const musicBtn = document.getElementById('musicBtn');
const sfxBtn = document.getElementById('sfxBtn');
const syncAudioButtons = () => {
  musicBtn.textContent = `Música: ${Sound.musicOn ? 'ligada' : 'desligada'}`;
  sfxBtn.textContent = `Efeitos: ${Sound.muted ? 'desligados' : 'ligados'}`;
};
musicBtn.addEventListener('click', () => { Sound.setMusic(!Sound.musicOn); syncAudioButtons(); });
sfxBtn.addEventListener('click', () => { Sound.setSfx(Sound.muted); Sound.init(); Sound.play('turn'); syncAudioButtons(); });
syncAudioButtons();

const MAP_OPTIONS = ['random', ...THEME_KEYS];
mapBtn.addEventListener('click', () => {
  const i = (MAP_OPTIONS.indexOf(state.mapChoice) + 1) % MAP_OPTIONS.length;
  state.mapChoice = MAP_OPTIONS[i];
  mapBtn.textContent = `Mapa: ${state.mapChoice === 'random' ? 'Aleatório' : THEMES[state.mapChoice].name}`;
  if (state.mapChoice !== 'random') setupMap(); // mostra o mapa ao fundo do menu
});
againBtn.addEventListener('click', () => newGame(state.mode, state.level));
nextBtn.addEventListener('click', () => newGame('cpu', state.level + 1));
document.getElementById('menuBtn').addEventListener('click', () => {
  hide(overEl);
  state.phase = 'menu';
  if (state.level !== null) openLevels();
  else show(menuEl);
});

// Tela de fases
function openLevels() {
  const total = progress.stars.reduce((a, b) => a + b, 0);
  document.getElementById('starTotal').textContent = `★ ${total} / ${LEVELS.length * 3}`;
  levelGrid.innerHTML = LEVELS.map((lv, i) => {
    const open = isUnlocked(i);
    const st = progress.stars[i];
    return `<button class="level ${open ? '' : 'locked'}" data-level="${i}" ${open ? '' : 'disabled'}>
      <span class="num">${open ? i + 1 : '🔒'}</span>
      <span class="lname">${lv.name}</span>
      <span class="lmap">${THEMES[lv.map].name}</span>
      <span class="lstars">${'★'.repeat(st)}${'☆'.repeat(3 - st)}</span>
    </button>`;
  }).join('');
  hide(menuEl);
  show(levelsEl);
}
levelGrid.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-level]');
  if (!btn || btn.disabled) return;
  Sound.init();
  tryFullscreen();
  newGame('cpu', +btn.dataset.level);
});
document.getElementById('campaignBtn').addEventListener('click', () => { Sound.init(); openLevels(); });
document.getElementById('levelsBack').addEventListener('click', () => { hide(levelsEl); show(menuEl); });
pauseBtn.addEventListener('click', () => {
  state.plane?.engine?.stop();
  state.plane = null;
  state.phase = 'menu';
  state.drag = null;
  hide(pauseBtn);
  if (state.level !== null) openLevels();
  else show(menuEl);
});

// Mapa de fundo no menu
setupMap();
requestAnimationFrame(loop);

// Ganchos para testes automatizados
window.__fobwar = { setWeather, windNow, state, newGame, planShot, planBomber, dropBomb, fire, update, setupMap, WEAPONS, THEMES, LEVELS, progress, openLevels };
