// Интерфейс во время заезда: карта, скелет игрока, шкала наклона, подсказка «Прыгай!».
const $ = (id) => document.getElementById(id);
const K = 0.6; // пикселей на метр в заготовке карты

export class Hud {
  constructor(data, track, title) {
    this.track = track; $('mapTitle').textContent = title; this.last = {};
    const xs = track.pts.map((p) => p[0]), ys = track.pts.map((p) => p[1]), pad = 260; this.x0 = Math.min(...xs) - pad; this.y1 = Math.max(...ys) + pad;
    const c = (this.map = document.createElement('canvas')); c.width = (Math.max(...xs) + pad - this.x0) * K; c.height = (this.y1 - Math.min(...ys) + pad) * K; const g = c.getContext('2d'), X = (v) => (v - this.x0) * K, Y = (v) => (this.y1 - v) * K;
    const poly = (q, k) => { g.beginPath(); for (let i = 0; i < q.length; i += 2) g.lineTo(X(q[i] / k), Y(q[i + 1] / k)); };
    g.fillStyle = '#2c3944'; for (const w of data.parks) { poly(w, 1); g.fill(); } g.fillStyle = '#35566f'; for (const w of data.water) { poly(w, 1); g.fill(); }
    g.strokeStyle = '#56636f'; g.lineJoin = g.lineCap = 'round'; for (const s of data.streets) { poly(s.p, 10); g.lineWidth = Math.max(2, s.w * K * 0.8); g.stroke(); }
    g.fillStyle = '#47535e'; for (const b of data.buildings) { poly(b.p, 10); g.fill(); }
    g.strokeStyle = 'rgba(15,20,26,.7)'; g.lineWidth = 11; g.beginPath(); track.pts.forEach((p) => g.lineTo(X(p[0]), Y(p[1]))); g.stroke(); g.strokeStyle = '#fff'; g.lineWidth = 6; g.stroke();
    const e = track.pts.at(-1); g.fillStyle = '#f28a1e'; g.beginPath(); g.arc(X(e[0]), Y(e[1]), 9, 0, 7); g.fill(); this.f = {};
  }
  set(id, v) { if (this.last[id] !== v) { this.last[id] = v; $(id).textContent = v; } }
  stats(speed, mult, score, left) {
    this.set('speed', Math.round(speed * 3.6)); this.set('combo', 'x' + mult); this.set('score', score.toLocaleString('ru-RU')); this.set('left', left > 995 ? (left / 1000).toFixed(1).replace('.', ',') + ' км' : Math.max(0, Math.round(left / 10) * 10) + ' м');
    if (this.last.m !== mult) { if (mult > (this.last.m || 1)) { const c = $('combo'); c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop'); } this.last.m = mult; }
  }
  drawMap(s, d) { // карта повёрнута по ходу движения
    const c = $('map'), g = c.getContext('2d'), W = c.width, H = c.height, z = 1.25; this.track.frame(s, d, this.f);
    g.fillStyle = '#26313b'; g.fillRect(0, 0, W, H); g.save(); g.translate(W / 2, H * 0.68); g.scale(z, z); g.rotate(this.f.yaw); g.translate(-(this.f.x - this.x0) * K, -(this.y1 + this.f.z) * K); g.drawImage(this.map, 0, 0); g.restore();
    g.save(); g.translate(W / 2, H * 0.68); g.fillStyle = 'rgba(242,138,30,.25)'; g.beginPath(); g.arc(0, 0, 30, 0, 7); g.fill(); g.fillStyle = '#f28a1e'; g.strokeStyle = '#fff'; g.lineWidth = 4; g.lineJoin = 'round'; g.beginPath(); g.moveTo(0, -20); g.lineTo(14, 14); g.lineTo(0, 6); g.lineTo(-14, 14); g.closePath(); g.fill(); g.stroke(); g.restore();
  }
  lean(v) { $('mark').style.transform = `translateX(${v * 50}cqw)`; const l = Math.max(0, -v), r = Math.max(0, v); for (const [id, k] of [['lnL', l], ['arL', l], ['lnR', r], ['arR', r]]) $(id).style.setProperty('--k', k.toFixed(2)); }
  bubble(on) { if (this.last.b !== on) { this.last.b = on; $('bubble').classList.toggle('on', on); } }
  body(seen) { if (this.last.seen !== seen) { this.last.seen = seen; $('track').classList.toggle('off', !seen); $('trackT').textContent = seen ? 'активна' : 'тебя не видно'; } }
}
