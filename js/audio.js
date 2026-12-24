// Все звуки синтезируются, файлов нет.
export class Sound {
  constructor() { this.on = localStorage.getItem('minsk-sound') !== '0'; }
  unlock() {
    if (this.ctx) { this.ctx.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    const c = (this.ctx = new C());
    this.out = c.createGain(); this.out.gain.value = this.on ? 0.8 : 0; this.out.connect(c.destination);
    const b = (this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate)), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const loop = (type, f, q) => { const s = c.createBufferSource(); s.buffer = b; s.loop = true; const l = c.createBiquadFilter(); l.type = type; l.frequency.value = f; l.Q.value = q; const g = c.createGain(); g.gain.value = 0; s.connect(l).connect(g).connect(this.out); s.start(); return { l, g }; };
    this.wind = loop('bandpass', 420, 0.7); this.carve = loop('highpass', 2600, 0.4);
  }
  toggle() { this.on = !this.on; localStorage.setItem('minsk-sound', this.on ? '1' : '0'); if (this.out) this.out.gain.value = this.on ? 0.8 : 0; return this.on; }
  ride(speed, lean, air) {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    this.wind.g.gain.setTargetAtTime(Math.min(0.42, (speed / 50) ** 2 * 0.4), t, 0.2); this.wind.l.frequency.setTargetAtTime(220 + speed * 26, t, 0.2);
    this.carve.g.gain.setTargetAtTime(air || speed < 1 ? 0 : 0.018 + Math.abs(lean) * 0.1, t, 0.06);
  }
  tone(f, dur, vol = 0.12, type = 'sine', to = f, at = 0) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.out); o.start(t); o.stop(t + dur + 0.05);
  }
  puff(vol = 0.35, f = 900, dur = 0.3) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime, s = c.createBufferSource(), l = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; l.type = 'lowpass'; l.frequency.setValueAtTime(f, t); l.frequency.exponentialRampToValueAtTime(120, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(l).connect(g).connect(this.out); s.start(t, Math.random()); s.stop(t + dur);
  }
  flower(n) { const f = 660 * 2 ** ([0, 2, 4, 7, 9, 12, 14, 16][Math.min(7, n)] / 12); this.tone(f, 0.28, 0.1); this.tone(f * 2, 0.35, 0.05, 'sine', f * 2, 0.04); }
  jump() { this.tone(260, 0.25, 0.1, 'triangle', 620); this.puff(0.16, 1800, 0.18); }
  land() { this.puff(0.3, 700, 0.22); }
  crash() { this.puff(0.6, 1100, 0.5); this.tone(170, 0.3, 0.2, 'triangle', 60); }
  beep(hi) { this.tone(hi ? 880 : 440, hi ? 0.5 : 0.18, 0.15, 'triangle'); }
  finish() { [0, 4, 7, 12, 16].forEach((n, i) => this.tone(523 * 2 ** (n / 12), 0.7, 0.11, 'triangle', 523 * 2 ** (n / 12), i * 0.13)); }
}
