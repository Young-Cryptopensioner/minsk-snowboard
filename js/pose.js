// Управление телом: камера -> точки тела -> наклон, присед, прыжок.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// Чистая логика без камеры: получает точки, отдаёт движения. Её же гоняют тесты (tests.html).
export class Motion {
  constructor() { this.sens = 1; this.reset(); }
  reset() {
    this.lean = 0; this.crouch = 0; this.neutral = 0; this.base = {}; this.prev = null; this.vel = 0;
    this.lastJump = -1e9; this.armed = true; this.seen = false; this.lastSeen = -1e9; this.handsUp = 0; this.raw = 0; this.arms = null; this.hist = [];
  }
  // p: [[x,y,видимость]...] в долях кадра, ar — ширина/высота кадра, t — мс. Возвращает силу прыжка или 0
  feed(p, ar, t) {
    const ok = p && p[11][2] > 0.5 && p[12][2] > 0.5;
    this.points = p;
    if (!ok) {
      this.seen = t - this.lastSeen < 400;
      if (!this.seen) { this.lean *= 0.8; this.crouch = 0; this.prev = null; this.handsUp = 0; this.hist.length = 0; }
      return 0;
    }
    const gap = t - this.lastSeen; this.lastSeen = t; this.seen = true;
    const X = (i) => p[i][0] * ar, Y = (i) => p[i][1], V = (i) => p[i][2];
    const sx = (X(11) + X(12)) / 2, sy = (Y(11) + Y(12)) / 2;
    const hips = V(23) > 0.5 && V(24) > 0.5 && (Y(23) + Y(24)) / 2 < 1.03;
    const hx = (X(23) + X(24)) / 2, hy = (Y(23) + Y(24)) / 2;
    const mode = hips ? 'body' : 'bust'; // видно по пояс и ниже — или только плечи
    let ang, y, scale;
    if (hips) {
      ang = Math.atan2(hx - sx, Math.max(0.02, hy - sy)); y = (sy + hy) / 2; scale = Math.hypot(hx - sx, hy - sy);
    } else {
      const w = Math.hypot(X(11) - X(12), Y(11) - Y(12));
      ang = Math.atan2(Y(12) - Y(11), Math.max(0.02, Math.abs(X(11) - X(12)))); y = sy; scale = w * 1.35;
    }
    this.mode = mode; this.scale = scale; this.raw = ang;
    this.hist.push([t, ang, y, mode]); while (this.hist.length && t - this.hist[0][0] > 1200) this.hist.shift();

    // наклон: чем сильнее, тем круче; мёртвая зона 1,5°, полный поворот на ~27°
    const full = 0.47 / this.sens, dead = 0.026, a = ang - this.neutral;
    const target = clamp((Math.sign(a) * Math.max(0, Math.abs(a) - dead)) / (full - dead), -1, 1);
    this.lean += (target - this.lean) * 0.55;

    // высота тела относительно обычной стойки, в долях туловища
    if (!this.base[mode] || gap > 1500) { this.base[mode] = { y, scale }; this.prev = null; }
    const b = this.base[mode];
    b.scale += (scale - b.scale) * 0.05;
    const disp = (b.y - y) / b.scale;
    let jump = 0;
    if (this.prev && this.prev.mode === mode) {
      const dt = Math.max(0.008, (t - this.prev.t) / 1000), v = (disp - this.prev.disp) / dt;
      this.vel += (v - this.vel) * 0.7;
      if (disp < 0.1) this.armed = true;
      if (this.armed && disp > 0.13 / this.sens && this.vel > 0.75 && t - this.lastJump > 450) {
        jump = clamp(0.85 + this.vel * 0.09, 0.9, 1.25); this.lastJump = t; this.armed = false;
      }
      // стойка медленно подстраивается, но не во время приседа, наклона и прыжка
      if (Math.abs(this.lean) < 0.35) {
        const tau = Math.abs(disp) < 0.12 ? 2.5 : disp < 0 ? 14 : 3;
        b.y += (y - b.y) * Math.min(1, dt / tau);
      }
    }
    this.prev = { t, disp, mode }; this.disp = disp;
    this.crouch += (clamp((-disp - 0.17) / 0.4, 0, 1) - this.crouch) * 0.5;

    // руки — для аватара; картинка зеркалится, поэтому знак X меняем
    const arm = (s, e, w) => (V(e) > 0.4 ? [-(X(e) - X(s)) / scale, -(Y(e) - Y(s)) / scale, ...(V(w) > 0.4 ? [-(X(w) - X(s)) / scale, -(Y(w) - Y(s)) / scale] : [])] : null);
    this.arms = { r: arm(12, 14, 16), l: arm(11, 13, 15) };
    const up = V(15) > 0.5 && V(16) > 0.5 && Y(15) < Y(0) - 0.02 && Y(16) < Y(0) - 0.02;
    this.handsUp = up ? this.handsUp + Math.min(gap, 200) : 0;
    return jump;
  }
  // человек стоит спокойно последнюю секунду?
  still(t) {
    const h = this.hist; if (h.length < 4 || t - h[0][0] < 850) return false;
    const r = (i) => Math.max(...h.map((q) => q[i])) - Math.min(...h.map((q) => q[i]));
    return r(1) < 0.09 && r(2) < 0.05 && h.every((q) => q[3] === h[0][3]);
  }
  calibrate() {
    const m = (i) => { const a = this.hist.map((q) => q[i]).sort((x, y) => x - y); return a[a.length >> 1]; };
    if (!this.hist.length) return;
    this.neutral = clamp(m(1), -0.35, 0.35); this.base = { [this.mode]: { y: m(2), scale: this.scale } }; this.lean = 0; this.prev = null;
  }
}

export class BodyControl {
  constructor(video) { this.video = video; this.motion = new Motion(); this.onJump = () => {}; this.running = false; this.fps = 0; this.gen = 0; }

  async start(status = () => {}) {
    if (this.running) return;
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('nocamera');
    status('Разреши доступ к камере');
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } } });
    try {
      this.video.srcObject = this.stream; await this.video.play();
      status('Загружаю распознавание движений (около 15 МБ, только в первый раз)');
      this.send ||= await this.backend();
      this.running = true; this.motion.reset(); this.busy = false; this.loop(++this.gen);
    } catch (e) { this.stop(); throw e; }
  }

  stop() {
    this.running = false; this.gen++;
    this.stream?.getTracks().forEach((t) => t.stop()); this.video.srcObject = null; this.motion.reset();
  }

  async backend() {
    try { return await this.workerBackend(); } catch (e) { console.warn('Воркер недоступен, считаю в основном потоке:', e.message); }
    const det = await createMain(); this.kind = `main/${det.delegate}`;
    return async (t) => this.result(det.detect(this.video, t), t);
  }

  workerBackend() {
    return new Promise((res, rej) => {
      const w = new Worker(new URL('./pose-worker.js', import.meta.url), { type: 'module' });
      let ready = false;
      const fail = (m) => {
        clearTimeout(timer); w.terminate();
        if (!ready) return rej(new Error(m));
        // сломался на ходу — тихо переходим в основной поток
        this.send = async () => { this.busy = false; };
        createMain().then((det) => { this.kind = `main/${det.delegate}`; this.busy = false; this.send = async (t) => this.result(det.detect(this.video, t), t); });
      };
      const timer = setTimeout(() => fail('таймаут'), 60000);
      w.onerror = (e) => fail(e.message || 'worker error');
      w.onmessage = ({ data }) => {
        if (data.fail) return fail(data.fail);
        if (data.ready) { ready = true; clearTimeout(timer); this.kind = `worker/${data.ready}`; return res(async (t) => { const img = await createImageBitmap(this.video); w.postMessage({ img, t }, [img]); }); }
        this.result(data.pose, data.t);
      };
    });
  }

  loop(gen) {
    const tick = () => {
      if (!this.running || gen !== this.gen) return;
      const now = performance.now();
      if ((!this.busy || now - this.sent > 3000) && this.video.readyState >= 2 && this.video.currentTime !== this.lastFrame) {
        this.busy = true; this.sent = now; this.lastFrame = this.video.currentTime;
        this.send(now).catch((e) => { console.warn(e); this.busy = false; });
      }
      requestAnimationFrame(tick);
    };
    tick();
  }

  result(pose, t) {
    this.busy = false; if (!this.running) return;
    const now = performance.now(); if (this.lastRes) this.fps += (1000 / Math.max(1, now - this.lastRes) - this.fps) * 0.1; this.lastRes = now;
    this.latency = now - t;
    const j = this.motion.feed(pose, this.video.videoWidth / Math.max(1, this.video.videoHeight), t);
    if (j) this.onJump(j);
  }

  draw(cv, bare = false) { // зеркальное превью со скелетом; bare — только скелет, без видео
    const g = cv.getContext('2d'), v = this.video, W = cv.width, H = cv.height;
    if (!v.videoWidth) return;
    const k = Math.max(W / v.videoWidth, H / v.videoHeight), w = v.videoWidth * k, h = v.videoHeight * k, ox = (W - w) / 2, oy = (H - h) / 2;
    g.save(); if (bare) g.clearRect(0, 0, W, H); g.translate(W, 0); g.scale(-1, 1); if (!bare) g.drawImage(v, ox, oy, w, h);
    const p = this.motion.points;
    if (p && this.motion.seen) {
      const P = (i) => [ox + p[i][0] * w, oy + p[i][1] * h];
      g.lineWidth = Math.max(3, W / (bare ? 45 : 90)); g.lineCap = 'round'; g.strokeStyle = '#ffffff'; g.fillStyle = '#5fd068';
      if (bare && p[0][2] > 0.4) { g.beginPath(); g.arc(...P(0), Math.hypot(P(11)[0] - P(12)[0], P(11)[1] - P(12)[1]) * 0.3, 0, 7); g.stroke(); }
      for (const [a, b] of [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28]]) if (p[a][2] > 0.4 && p[b][2] > 0.4) { g.beginPath(); g.moveTo(...P(a)); g.lineTo(...P(b)); g.stroke(); }
      for (const i of [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26]) if (p[i][2] > 0.4) { g.beginPath(); g.arc(...P(i), W / 75, 0, 7); g.fill(); }
    }
    g.restore();
  }
}
const createMain = () => import('./pose-detect.js').then((m) => m.createDetector(false));
