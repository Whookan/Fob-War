// Sons do jogo.
// Se existir um arquivo em www/sounds/<nome>.mp3 (ex.: gerado no ElevenLabs),
// ele é usado. Caso contrário, o som é sintetizado com Web Audio.
const NAMES = ['fire', 'explosion', 'hit', 'win', 'turn'];
const VOLUME = { fire: 0.8, explosion: 0.9, hit: 0.6, win: 0.8, turn: 0.5 };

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

  _turn(t) {
    this._tone(t, 'triangle', 660, 660, 0.08, 0.15);
    this._tone(t + 0.09, 'triangle', 880, 880, 0.1, 0.15);
  },

  _win(t) {
    [523, 659, 784, 1047].forEach((f, i) => this._tone(t + i * 0.14, 'triangle', f, f, 0.3, 0.3));
  },
};
