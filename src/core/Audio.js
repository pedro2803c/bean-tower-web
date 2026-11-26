// Efeitos sonoros sintetizados com WebAudio (sem arquivos externos).
export class Sfx {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.master = null;
    this.noiseBuf = null;
    this.last = new Map();
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.45;
      this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 1.0;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.45;
    return this.muted;
  }

  // Limita repetição do mesmo som em sequência muito rápida.
  gate(name, ms) {
    const now = performance.now();
    if (now - (this.last.get(name) || 0) < ms) return false;
    this.last.set(name, now);
    return true;
  }

  ok() { return this.ctx && !this.muted; }

  tone({ type = 'sine', f0 = 440, f1 = f0, dur = 0.2, vol = 0.3, delay = 0 }) {
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  noise({ dur = 0.3, vol = 0.3, f = 1200, q = 1, type = 'lowpass', fEnd = f, delay = 0 }) {
    const t = this.ctx.currentTime + delay;
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    const flt = this.ctx.createBiquadFilter();
    flt.type = type;
    flt.frequency.setValueAtTime(f, t);
    flt.frequency.exponentialRampToValueAtTime(Math.max(30, fEnd), t + dur);
    flt.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(flt).connect(g).connect(this.master);
    s.start(t, Math.random() * 0.5);
    s.stop(t + dur + 0.02);
  }

  play(name, intensity = 1) {
    if (!this.ok()) return;
    const k = Math.min(1.5, Math.max(0.2, intensity));
    switch (name) {
      case 'thud':
        if (!this.gate('thud', 40)) return;
        this.tone({ type: 'sine', f0: 140, f1: 45, dur: 0.22, vol: 0.35 * k });
        this.noise({ dur: 0.12, vol: 0.15 * k, f: 600, fEnd: 150 });
        break;
      case 'hit':
        if (!this.gate('hit', 35)) return;
        this.tone({ type: 'square', f0: 320, f1: 120, dur: 0.09, vol: 0.12 });
        this.noise({ dur: 0.08, vol: 0.12, f: 2500, fEnd: 800 });
        break;
      case 'squish':
        this.tone({ type: 'sawtooth', f0: 500, f1: 70, dur: 0.25, vol: 0.18 });
        this.noise({ dur: 0.2, vol: 0.2, f: 1800, fEnd: 200 });
        break;
      case 'snip':
        this.noise({ dur: 0.05, vol: 0.35, f: 6000, type: 'highpass' });
        this.noise({ dur: 0.06, vol: 0.3, f: 5000, type: 'highpass', delay: 0.07 });
        break;
      case 'explosion':
        this.noise({ dur: 0.9, vol: 0.6, f: 1500, fEnd: 60 });
        this.tone({ type: 'sine', f0: 90, f1: 30, dur: 0.6, vol: 0.5 });
        break;
      case 'sneeze':
        this.tone({ type: 'triangle', f0: 380, f1: 600, dur: 0.25, vol: 0.18 }); // "aaa..."
        this.noise({ dur: 0.45, vol: 0.45, f: 3500, fEnd: 700, type: 'bandpass', q: 0.6, delay: 0.25 }); // "...TCHIM!"
        break;
      case 'tower':
        if (!this.gate('tower', 120)) return;
        this.tone({ type: 'square', f0: 110, f1: 60, dur: 0.18, vol: 0.18 });
        this.noise({ dur: 0.15, vol: 0.18, f: 900, fEnd: 200 });
        break;
      case 'coin':
        this.tone({ type: 'square', f0: 880, f1: 880, dur: 0.07, vol: 0.08 });
        this.tone({ type: 'square', f0: 1320, f1: 1320, dur: 0.12, vol: 0.08, delay: 0.07 });
        break;
      case 'steal':
        this.tone({ type: 'sawtooth', f0: 900, f1: 200, dur: 0.35, vol: 0.12 });
        break;
      case 'sizzle':
        if (!this.gate('sizzle', 90)) return;
        this.noise({ dur: 0.6, vol: 0.22, f: 4000, fEnd: 1500, type: 'highpass' });
        break;
      case 'trap':
        this.tone({ type: 'square', f0: 200, f1: 400, dur: 0.1, vol: 0.12 });
        break;
      case 'horn':
        this.tone({ type: 'sawtooth', f0: 220, f1: 230, dur: 0.6, vol: 0.14 });
        this.tone({ type: 'sawtooth', f0: 330, f1: 335, dur: 0.6, vol: 0.1, delay: 0.05 });
        break;
      case 'click':
        this.tone({ type: 'sine', f0: 660, f1: 520, dur: 0.06, vol: 0.12 });
        break;
      case 'win':
        [523, 659, 784, 1046].forEach((f, i) => this.tone({ type: 'square', f0: f, f1: f, dur: 0.22, vol: 0.1, delay: i * 0.14 }));
        break;
      case 'lose':
        [392, 330, 262, 196].forEach((f, i) => this.tone({ type: 'sawtooth', f0: f, f1: f * 0.97, dur: 0.3, vol: 0.12, delay: i * 0.22 }));
        break;
      case 'creak':
        this.tone({ type: 'sawtooth', f0: 90, f1: 140, dur: 0.4, vol: 0.08 });
        break;
      case 'rumble':
        this.noise({ dur: 1.4, vol: 0.4, f: 200, fEnd: 60 });
        break;
      case 'deny':
        if (!this.gate('deny', 150)) return;
        this.tone({ type: 'square', f0: 180, f1: 140, dur: 0.12, vol: 0.1 });
        break;
      default:
        break;
    }
  }
}
