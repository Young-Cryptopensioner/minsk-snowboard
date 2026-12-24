// Трасса: геометрия маршрута, виртуальный уклон, расстановка препятствий.
// Координаты карты: x — восток, y — север (метры). В three.js: X = x, Z = -y, Y — высота.

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const ROUTE_INFO = {
  varoty: {
    title: 'Ворота Минска',
    plate: 'Минск · Ворота Минска',
    sub: 'Вокзал → улица Ленина → площадь Победы',
    hw: 8.2, seed: 2207,
  },
  prospekt: {
    title: 'Проспект Независимости',
    plate: 'Проспект Независимости',
    sub: 'Красный костёл → ГУМ → площадь Победы → Якуба Коласа',
    hw: 9.5, seed: 1067,
  },
  niamiha: {
    title: 'Немига и Троицкое',
    plate: 'Минск · Немига и Троицкое',
    sub: 'Немига → Свислочь → Троицкое → Цирк',
    hw: 8.2, seed: 1573,
  },
};

// крейсерская скорость, м/с: p — пройденная доля трассы. По ней же расставлены васильки над прыжками
export const cruise = (p) => 37 + 13 * p;
export const GRAV = 14.5, JUMP = 6.3, KICK = 9.2;

const SLOPE = 0.042; // настоящий Минск почти плоский, поэтому наклоняем весь город

export class Track {
  constructor(data, id) {
    const r = data.routes.find((q) => q.id === id);
    this.id = id;
    this.hw = ROUTE_INFO[id].hw;
    this.step = data.step;
    this.pts = r.pts;
    this.n = r.pts.length;
    this.length = (this.n - 1) * this.step;
    this.names = r.names;
    this.gapL = new Set(r.gapL);
    this.gapR = new Set(r.gapR);
    this.clL = r.clL; // метров от оси до ближайшей стены слева и справа
    this.clR = r.clR;
    this.tan = r.pts.map((_, i) => {
      const a = r.pts[Math.max(0, i - 1)], b = r.pts[Math.min(this.n - 1, i + 1)];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    });
    this.h = r.pts.map((_, i) => this.heightAt(i * this.step));
  }

  heightAt(s) {
    return (this.length - s) * SLOPE + 1.5 * Math.sin(s / 62) + 0.7 * Math.sin(s / 27 + 1);
  }

  // точка трассы: s — путь вдоль улицы, d — смещение вправо
  frame(s, d = 0, out = {}) {
    const f = s / this.step;
    const i = Math.max(0, Math.min(this.n - 2, Math.floor(f)));
    const k = f - i; // вне концов трассы — линейное продолжение
    const kt = Math.max(0, Math.min(1, k));
    const p = this.pts[i], q = this.pts[i + 1], a = this.tan[i], b = this.tan[i + 1];
    let tx = a[0] + (b[0] - a[0]) * kt, ty = a[1] + (b[1] - a[1]) * kt;
    const l = Math.hypot(tx, ty) || 1;
    tx /= l; ty /= l;
    out.x = p[0] + (q[0] - p[0]) * k + ty * d;
    out.z = -(p[1] + (q[1] - p[1]) * k - tx * d);
    out.y = this.heightAt(s);
    out.yaw = Math.atan2(-tx, ty);
    out.pitch = Math.atan((this.heightAt(s + 1) - this.heightAt(s - 1)) / 2);
    out.tx = tx; out.ty = ty;
    return out;
  }

  nearest(x, y) {
    let best = 1e18, bi = 0;
    for (let i = 0; i < this.n; i++) {
      const dx = x - this.pts[i][0], dy = y - this.pts[i][1], q = dx * dx + dy * dy;
      if (q < best) { best = q; bi = i; }
    }
    const t = this.tan[bi], dx = x - this.pts[bi][0], dy = y - this.pts[bi][1];
    return { i: bi, s: bi * this.step + dx * t[0] + dy * t[1], dist: Math.sqrt(best), d: dx * t[1] - dy * t[0] };
  }

  // плавная высота земли в любой точке города
  ground(x, y) {
    let sw = 0, sh = 0, best = 1e18;
    for (let i = 0; i < this.n; i++) {
      const dx = x - this.pts[i][0], dy = y - this.pts[i][1], q = dx * dx + dy * dy;
      if (q < best) best = q;
      const v = 1 / (q + 9), w = v * v * v;
      sw += w; sh += w * this.h[i];
    }
    this.lastDist = Math.sqrt(best);
    return sh / sw;
  }

  nameAt(s) {
    let n = this.names[0][1];
    for (const [i, t] of this.names) if (i * this.step <= s) n = t;
    return n;
  }

  // Препятствия и васильки. Всё детерминировано: трасса одинаковая при каждом заезде.
  buildLevel(bridges) {
    const R = rng(ROUTE_INFO[this.id].seed);
    const W = this.hw - 1.6;
    const items = [];
    const add = (type, s, d, o = {}) => items.push({ type, s, d, ...o });
    const flowers = (s, d, n, gap = 3.2, h = () => 0.9, dd = () => 0) => {
      for (let i = 0; i < n; i++) add('flower', s + i * gap, d + dd(i), { h: h(i) });
    };
    const kinds = ['cars', 'snowman', 'wall', 'ramp', 'slalom', 'heaps', 'cars', 'wall'];
    let last = '', s = 95;
    while (s < this.length - 90) {
      const p = s / this.length, v = cruise(p);
      let k = s < 130 ? 'slalom' : kinds[Math.floor(R() * kinds.length)];
      if (k === last) k = kinds[Math.floor(R() * kinds.length)];
      const onBridge = bridges.some((b) => Math.abs(b - s) < 25);
      if (onBridge && (k === 'cars' || k === 'ramp')) k = 'slalom';
      last = k;
      const side = R() < 0.5 ? -1 : 1;
      if (k === 'cars') {
        const n = 1 + Math.floor(R() * 3);
        for (let i = 0; i < n; i++) add('car', s + i * 6.4, side * (W - 0.4), { tint: R() });
        if (p > 0.25 && R() < 0.6) add('car', s + 5, -side * (W - 0.4), { tint: R() });
        // иногда машина брошена почти на середине улицы
        if (p > 0.4 && R() < 0.4) add('car', s + v, side * 2.2, { tint: R(), skew: (R() - 0.5) * 0.9 });
        flowers(s - 2, -side * W * 0.35, 5);
      } else if (k === 'snowman') {
        const c = (R() - 0.5) * W;
        add('snowman', s, c);
        if (p > 0.2) add('snowman', s + v * 0.85, c > 0 ? c - 5.5 : c + 5.5);
        flowers(s - 3, c > 0 ? c - 4 : c + 4, 3);
      } else if (k === 'wall') {
        add('wall', s, 0, { w: this.hw });
        const c = (R() - 0.5) * W * 1.2;
        const T = (2 * JUMP) / GRAV, gap = (v * T * 0.8) / 4; // дуга ровно по траектории прыжка
        flowers(s - gap * 2, c, 5, gap, (i) => { const t = T * (0.1 + 0.2 * i); return 0.9 + JUMP * t - (GRAV / 2) * t * t; });
      } else if (k === 'ramp') {
        const c = (R() - 0.5) * W * 1.1;
        add('ramp', s, c);
        const gap = (v * 1.2) / 7;
        flowers(s + 2.4 + gap * 0.6, c, 7, gap, (i) => { const t = ((i + 0.6) * gap) / v; return 2.4 + KICK * t - (GRAV / 2) * t * t; });
        s += v * 1.2;
      } else if (k === 'slalom') {
        const ph = R() * 6;
        flowers(s - 4, 0, 11, v * 0.22, undefined, (i) => Math.sin(ph + i * 0.36) * W * 0.6);
        s += v * 1.7;
      } else {
        const c = (R() - 0.5) * W;
        add('heap', s, c - 3.4); add('heap', s, c + 3.4);
        flowers(s - 4, c, 4, 2.7);
      }
      s += v * (2.35 - 0.25 * p) + R() * 12;
    }
    return items.sort((a, b) => a.s - b.s);
  }
}
