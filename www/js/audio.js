// Sons do jogo.
// Se existir um arquivo em www/sounds/<nome>.mp3 (ex.: gerado no ElevenLabs),
// ele é usado. Caso contrário, o som é sintetizado com Web Audio.
const NAMES = ['fire', 'explosion', 'hit', 'win', 'turn', 'plane', 'bombfall', 'thunder'];
const VOLUME = { fire: 0.8, explosion: 0.9, hit: 0.6, win: 0.8, turn: 0.5, plane: 0.45, bombfall: 0.6, thunder: 0.8 };

function load(key, fallback) {
  try { const v = localStorage.getItem(key); return v === null ? fallback : v === '1'; } catch { return fallback; }
}
function save(key, v) {
  try { localStorage.setItem(key, v ? '1' : '0'); } catch { /* sem armazenamento */ }
}

export const Sound = {
  ctx: null,
  master: null,
  noise: null,
  buffers: {},
  muted: !load('fobwar.sfx', true),
  musicOn: load('fobwar.music', true),
  music: null,

  init() {
    this.startMusic();
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.7;
    this.master.connect(this.ctx.destination);

    const len = this.ctx.sampleRate * 2;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

    for (const name of NAMES) {
      fetch(`sounds/${name}.mp3`)
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .then((b) => (b ? this.ctx.decodeAudioData(b) : null))
        .then((buf) => { if (buf) this.buffers[name] = buf; })
        .catch(() => {});
    }
  },

  play(name) {
    if (!this.ctx || this.muted) return;
    const buf = this.buffers[name];
    if (buf) {
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const g = this.ctx.createGain();
      g.gain.value = VOLUME[name] ?? 0.8;
      src.connect(g).connect(this.master);
      src.start();
      return;
    }
    const fn = this[`_${name}`];
    if (fn) fn.call(this, this.ctx.currentTime);
  },

  // Som contínuo (ex.: motor do avião). Retorna { stop() }.
  loop(name) {
    if (!this.ctx || this.muted) return { stop() {} };
    const t = this.ctx.currentTime;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(VOLUME[name] ?? 0.5, t + 0.4);
    g.connect(this.master);
    let src;
    const buf = this.buffers[name];
    if (buf) {
      src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.connect(g);
    } else {
      // motor sintetizado: dente de serra grave filtrado
      src = this.ctx.createOscillator();
      src.type = 'sawtooth';
      src.frequency.value = 62;
      const f = this.ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 380;
      g.gain.exponentialRampToValueAtTime(0.18, t + 0.4);
      src.connect(f).connect(g);
    }
    src.start(t);
    return {
      stop: () => {
        const now = this.ctx.currentTime;
        g.gain.cancelScheduledValues(now);
        g.gain.setValueAtTime(g.gain.value, now);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.4);
        src.stop(now + 0.45);
      },
    };
  },

  // Trilha de fundo (www/sounds/music.mp3), em loop
  startMusic() {
    if (!this.musicOn) return;
    if (!this.music) {
      this.music = new Audio('sounds/music.mp3');
      this.music.loop = true;
      this.music.volume = 0.35;
    }
    if (this.music.paused) this.music.play().catch(() => {});
  },

  setMusic(on) {
    this.musicOn = on;
    save('fobwar.music', on);
    if (on) this.startMusic();
    else if (this.music) this.music.pause();
  },

  setSfx(on) {
    this.muted = !on;
    save('fobwar.sfx', on);
  },

  _noiseBurst(t, dur, freqFrom, freqTo, vol) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(freqFrom, t);
    filter.frequency.exponentialRampToValueAtTime(freqTo, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter).connect(g).connect(this.master);
    src.start(t);
    src.stop(t + dur);
  },

  _tone(t, type, f0, f1, dur, vol) {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur);
  },

  _fire(t) {
    this._noiseBurst(t, 0.35, 2500, 200, 0.6);
    this._tone(t, 'sine', 140, 40, 0.3, 0.8);
  },

  _explosion(t) {
    this._noiseBurst(t, 1.3, 1200, 60, 1.0);
    this._tone(t, 'sine', 70, 20, 0.8, 1.0);
  },

  _hit(t) {
    this._tone(t, 'square', 320, 140, 0.35, 0.25);
    this._tone(t + 0.02, 'triangle', 620, 300, 0.4, 0.25);
  },

  _thunder(t) {
    this._noiseBurst(t + 0.15, 2.2, 600, 40, 0.7);
    this._tone(t + 0.15, 'sine', 50, 25, 1.5, 0.5);
  },

  _shield(t) {
    this._tone(t, 'sine', 300, 900, 0.5, 0.25);
    this._tone(t + 0.05, 'triangle', 450, 1350, 0.45, 0.12);
  },

  _shieldhit(t) {
    this._tone(t, 'sine', 1200, 700, 0.25, 0.2);
  },

  _smoke(t) {
    this._noiseBurst(t, 0.9, 1400, 300, 0.35);
  },

  _bombfall(t) {
    this._tone(t, 'sine', 1800, 500, 1.6, 0.12);
  },

  _turn(t) {
    this._tone(t, 'triangle', 660, 660, 0.08, 0.15);
    this._tone(t + 0.09, 'triangle', 880, 880, 0.1, 0.15);
  },

  _win(t) {
    [523, 659, 784, 1047].forEach((f, i) => this._tone(t + i * 0.14, 'triangle', f, f, 0.3, 0.3));
  },
};
