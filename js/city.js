// Дома Минска из данных OpenStreetMap (Simple 3D Buildings): объёмы, крыши, цвета, вывески, лепнина.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from './track.js';
import { materials, canvasTex, BAY, TILE, SHOP_W, phone } from './tex.js';

const T3 = THREE, V2 = T3.Vector2;
export const polyArea = (q) => q.reduce((s, a, i) => { const b = q[(i + 1) % q.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;
export const centroid = (q) => [q.reduce((s, p) => s + p[0], 0) / q.length, q.reduce((s, p) => s + p[1], 0) / q.length];
export function inside(x, y, q) { let c = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) { const a = q[i], b = q[j]; if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) c = !c; } return c; }
export function grow(q, o) { // сместить контур наружу (o > 0) или внутрь
  if (!o) return q;
  const n = (u, v) => { const l = Math.hypot(v[0] - u[0], v[1] - u[1]) || 1; return [(v[1] - u[1]) / l, -(v[0] - u[0]) / l]; };
  return q.map((p, i) => { const a = q[(i + q.length - 1) % q.length], b = q[(i + 1) % q.length], n1 = n(a, p), n2 = n(p, b), k = 1 / Math.max(0.35, 1 + n1[0] * n2[0] + n1[1] * n2[1]); return [p[0] + (n1[0] + n2[0]) * o * k, p[1] + (n1[1] + n2[1]) * o * k]; });
}
export function obb(q) { // прямоугольник вдоль самой длинной стены; u — длинная ось
  let best = 0, ax = 1, ay = 0;
  q.forEach((a, i) => { const b = q[(i + 1) % q.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l > best) { best = l; ax = (b[0] - a[0]) / l; ay = (b[1] - a[1]) / l; } });
  let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
  for (const p of q) { const u = p[0] * ax + p[1] * ay, v = -p[0] * ay + p[1] * ax; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
  if (u1 - u0 < v1 - v0) { [ax, ay] = [-ay, ax]; [u0, u1, v0, v1] = [v0, v1, -u1, -u0]; }
  return { at: (u, v) => [u * ax - v * ay, u * ay + v * ax], u0, u1, v0, v1, L: u1 - u0, W: v1 - v0, ang: Math.atan2(ay, ax) };
}

/* ---------- склад геометрии: участок улицы × материал ---------- */
export class Batch {
  constructor() { this.chunks = new Map(); }
  get(chunk, mat) { let c = this.chunks.get(chunk); if (!c) this.chunks.set(chunk, (c = {})); return (c[mat] ??= { p: [], n: [], c: [], u: [], g: [] }); }
  // четырёхугольник: 4 точки [x, высота, y] против часовой стрелки снаружи, 4 пары uv, цвет
  quad(ch, mat, a, b, c, d, uv, col, col2 = col) {
    const s = this.get(ch, mat), ux = b[0] - a[0], uy = b[1] - a[1], uz = -(b[2] - a[2]), vx = d[0] - a[0], vy = d[1] - a[1], vz = -(d[2] - a[2]);
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    for (const [q, i, k] of [[a, 0, col], [b, 1, col], [c, 2, col2], [a, 0, col], [c, 2, col2], [d, 3, col2]]) { s.p.push(q[0], q[1], -q[2]); s.n.push(nx, ny, nz); s.u.push(uv ? uv[i][0] : q[0] * 0.2, uv ? uv[i][1] : q[2] * 0.2); s.c.push(k.r, k.g, k.b); }
  }
  tri(ch, mat, a, b, c, col, cc = col) { this.quad(ch, mat, a, b, c, c, null, col, cc); const s = this.get(ch, mat); for (const k of ['p', 'n', 'c']) s[k].length -= 9; s.u.length -= 6; }
  add(ch, mat, g, color, m) { // готовая геометрия three.js
    g = g.index ? g.toNonIndexed() : g; if (m) g.applyMatrix4(m);
    const s = this.get(ch, mat), P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, C = g.attributes.color, c = color && new T3.Color(color);
    for (let i = 0; i < P.count; i++) { s.p.push(P.getX(i), P.getY(i), P.getZ(i)); s.n.push(N.getX(i), N.getY(i), N.getZ(i)); s.u.push(U ? U.getX(i) : 0, U ? U.getY(i) : 0); c ? s.c.push(c.r, c.g, c.b) : s.c.push(C.getX(i), C.getY(i), C.getZ(i)); }
  }
  build(M, groups, noShadow = {}) {
    for (const [ch, mats] of this.chunks) for (const k in mats) {
      const s = mats[k], g = new T3.BufferGeometry(); if (!s.p.length) continue;
      g.setAttribute('position', new T3.Float32BufferAttribute(s.p, 3)); g.setAttribute('normal', new T3.Float32BufferAttribute(s.n, 3)); g.setAttribute('uv', new T3.Float32BufferAttribute(s.u, 2)); g.setAttribute('color', new T3.Float32BufferAttribute(s.c, 3));
      const m = new T3.Mesh(g, M[k]); m.castShadow = !noShadow[k]; m.receiveShadow = true; groups(ch).add(m);
    }
    this.chunks.clear();
  }
}
const E = new T3.Euler(), Q = new T3.Quaternion();
export const at = (x, h, y, yaw = 0, sx = 1, sy = sx, sz = sx) => new T3.Matrix4().compose(new T3.Vector3(x, h, -y), Q.setFromEuler(E.set(0, yaw, 0)), new T3.Vector3(sx, sy, sz));
const box = (w, h, d) => new T3.BoxGeometry(w, h, d), cyl = (a, b, h, n = 12) => new T3.CylinderGeometry(a, b, h, n);

const NAMES = { 'серый': '#a9a9a6', 'белый': '#f4f2ec', 'жёлтый': '#efd48c', 'красный': '#a84a38' };
const col = (s, d) => { if (!s) return new T3.Color(d); s = String(s).split(';')[0].trim().toLowerCase(); s = NAMES[s] || s; const c = new T3.Color(); c.set('#010203'); const w = console.warn; console.warn = () => {}; try { c.set(s); } catch { /* неизвестный цвет */ } console.warn = w; return c.getHexString() === '010203' ? new T3.Color(d) : c; };
const SNOW = new T3.Color(0xf7f9fd), STONE = new T3.Color(0xf4ecdd);
const mix = (a, b, k) => a.clone().lerp(b, k);

export function buildCity(data, track, B, chunkOf, isWater) {
  const G = (x, y) => track.ground(x, y), polys = [], roadWalls = [], R = rng(2024), balcony = [];
  const LIME = [0xf2dcae, 0xeed09a, 0xf4e4c2, 0xeccfa4, 0xf0dcb6, 0xe6c491], PLASTER = [0xf0cd96, 0xe3a78c, 0xb9cdb4, 0xf3e6c8, 0xaec0d6, 0xe8bcae, 0xd99d86], MODERN = [0xdfe2e6, 0xd2d6db, 0xe6e2da];

  // контур, протянутый по профилю [[вынос, высота], ...]
  const sweep = (ch, mat, q, prof, c, top) => {
    let a = grow(q, prof[0][0]), ya = prof[0][1];
    for (let i = 1; i < prof.length; i++) {
      const b = grow(q, prof[i][0]), yb = prof[i][1], cc = prof[i][2] || c;
      for (let j = 0; j < q.length; j++) { const k = (j + 1) % q.length; B.quad(ch, mat, [a[j][0], ya, a[j][1]], [a[k][0], ya, a[k][1]], [b[k][0], yb, b[k][1]], [b[j][0], yb, b[j][1]], null, prof[i - 1][2] || c, cc); }
      a = b; ya = yb;
    }
    if (top) lid(ch, a, ya, top);
  };
  const lid = (ch, q, y, c) => { for (const [i, j, k] of T3.ShapeUtils.triangulateShape(q.map((p) => new V2(p[0], p[1])), [])) B.tri(ch, 'snow', [q[i][0], y, q[i][1]], [q[j][0], y, q[j][1]], [q[k][0], y, q[k][1]], c); };

  for (const b of data.buildings) {
    const q = []; for (let i = 0; i < b.p.length; i += 2) q.push([b.p[i] / 10, b.p[i + 1] / 10]);
    const c = centroid(q), near = track.nearest(c[0], c[1]), A = polyArea(q), o = obb(q), rect = A / (o.L * o.W || 1), s1 = R(), s2 = R(), s3 = R(), s4 = R();
    const min = b.b || 0, h = b.h, tall = h > 34;
    let dist = near.dist; for (const p of q) dist = Math.min(dist, track.nearest(p[0], p[1]).dist);
    if (dist > (tall ? 330 : 150) || b.n === 'площадь Независимости') continue;
    const ch = tall && dist > 60 ? -1 : chunkOf(near.s);
    const gy = q.map((p) => G(p[0], p[1])), mid = G(c[0], c[1]);
    // части одного здания стоят на общей высоте, иначе разъедутся на склоне
    const base = b.k ? mid : (mid + Math.max(...gy)) / 2, lo = Math.min(...gy) - 1.5;
    if (min < 4) polys.push(q);
    const flat = !b.r || b.r === 's', rhMax = h - min;
    let rh = flat ? 0 : Math.min(b.rh ?? (b.r === 'h' || b.r === 'm' ? Math.min(3.4, o.W * 0.22) : b.r === 'g' ? Math.min(4, o.W * 0.3) : b.r === 'p' ? Math.min(rhMax, o.W * 0.9) : Math.min(rhMax, o.W * 0.5)), rhMax);
    const y0 = min ? base + min : base, y1 = base + h - rh, H = y1 - y0;
    const brick = b.m === 'brick', small = !b.k && A < 750 && h < 14, stal = b.st === 1 || (b.st === undefined && !b.k && !small && !/office|commercial|retail|hotel/.test(b.t || '') && h > 10 && h < 24 && dist < 40);
    const thin = Math.min(o.L, o.W) < 2.6 || A < 9;
    let style = stal ? 'stalin' : 'panel', tint;
    if (brick) { style = 'brick'; tint = col(b.c, 0xa9452f); if (!b.c || b.c === 'red') tint = new T3.Color(0xa9452f); }
    else if (stal) tint = col(b.c, LIME[(s1 * LIME.length) | 0]);
    else if (b.st === 0 || small || /church|cathedral/.test(b.t || '')) { style = 'old'; tint = col(b.c, PLASTER[(s1 * PLASTER.length) | 0]); }
    else if (b.m === 'glass' || h > 40 || (/commercial|retail|office/.test(b.t || '') && s2 < 0.6)) { style = 'glass'; tint = col(b.c, MODERN[(s1 * 3) | 0]); }
    else tint = col(b.c, MODERN[(s1 * 3) | 0]);
    if (!brick && !stal) tint = mix(tint, new T3.Color(0xffffff), 0.1);
    const roofC = col(b.rc, stal ? 0x7f8b92 : small ? 0xa2563f : 0x8d9297);

    /* стены */
    if (H > 0.1) {
      const gf = !b.b && !brick && !thin && H > 8.5 && !(b.k && A < 120) ? 4.7 : 0, modern = !stal;
      const floors = Math.max(1, Math.round((H - gf) / (brick ? 4 : BAY))), uo = ((s2 * TILE) | 0) / TILE;
      let run = 0;
      q.forEach((a, i) => {
        const k = (i + 1) % q.length, e = q[k], L = Math.hypot(e[0] - a[0], e[1] - a[1]); if (L < 0.05) return;
        const la = min ? y0 : gf ? gy[i] - 0.4 : lo, le = min ? y0 : gf ? gy[k] - 0.4 : lo;
        if (thin || H < 2.2) { B.quad(ch, brick ? 'brick' : 'plaster', [a[0], min ? y0 : lo, a[1]], [e[0], min ? y0 : lo, e[1]], [e[0], y1, e[1]], [a[0], y1, a[1]], brick ? [[0.27, 0.02], [0.27 + L / 40, 0.02], [0.27 + L / 40, 0.1], [0.27, 0.1]] : [[0, 0], [L / 6, 0], [L / 6, H / 6], [0, H / 6]], tint); return; }
        const bays = Math.max(1, Math.round(L / BAY)), dead = L < 2.2;
        const u0 = dead ? 0.002 : uo + run / TILE, u1 = dead ? 0.02 : u0 + bays / TILE; run += bays;
        const yb = y0 + gf, mat = dead && !brick ? 'plaster' : style;
        B.quad(ch, mat, [a[0], yb, a[1]], [e[0], yb, e[1]], [e[0], y1, e[1]], [a[0], y1, a[1]], [[u0, 0], [u1, 0], [u1, floors / TILE], [u0, floors / TILE]], tint);
        if (!gf && la < yb) B.quad(ch, brick ? 'brick' : 'plaster', [a[0], la, a[1]], [e[0], le, e[1]], [e[0], yb, e[1]], [a[0], yb, a[1]], [[0.26, 0], [0.26 + L / 99, 0], [0.26 + L / 99, 0.02], [0.26, 0.02]], mix(tint, new T3.Color(0x6b625c), 0.35));
        if (gf) { const n = Math.max(1, Math.round(L / SHOP_W)), g0 = (s3 * 4 | 0) / 4; B.quad(ch, dead ? 'plaster' : modern ? 'shopM' : 'shop', [a[0], la, a[1]], [e[0], le, e[1]], [e[0], yb, e[1]], [a[0], yb, a[1]], [[g0, 0], [dead ? g0 : g0 + n / 4, 0], [dead ? g0 : g0 + n / 4, 1], [g0, 1]], mix(tint, new T3.Color(0xb9a68c), stal ? 0.35 : 0)); }
        // нормаль наружу; запоминаем стены у дороги для вывесок и балконов
        const nx = (e[1] - a[1]) / L, ny = -(e[0] - a[0]) / L, mx = (a[0] + e[0]) / 2, my = (a[1] + e[1]) / 2;
        if (!min && L > 5) { const nr = track.nearest(mx, my), p = track.pts[nr.i], facing = (p[0] - mx) * nx + (p[1] - my) * ny > 0; if (nr.dist < 75) roadWalls.push({ a, e, L, nx, ny, y: yb, top: y1, gf, bays, floors, stal, ch: chunkOf(nr.s), facing, dist: nr.dist, tint, b }); }
      });
      if (stal && gf) sweep(ch, 'plaster', q, [[0, y0 + gf - 0.25], [0.28, y0 + gf - 0.1], [0.28, y0 + gf + 0.18], [0, y0 + gf + 0.3, SNOW]], STONE);
    }

    /* крыша */
    const big = !thin && A > 60;
    const dome = (prof, cc) => { // купол/луковица: кольца к центру
      const n = prof.length; for (let i = 1; i < n; i++) { const [k0, z0] = prof[i - 1], [k1, z1] = prof[i]; q.forEach((a, j) => { const e = q[(j + 1) % q.length], P = (p, k, z) => [c[0] + (p[0] - c[0]) * k, y1 + z * rh, c[1] + (p[1] - c[1]) * k]; B.quad(ch, 'metal', P(a, k0, z0), P(e, k0, z0), P(e, k1, z1), P(a, k1, z1), null, cc(z0), cc(z1)); }); }
    };
    if (b.r === 'd') dome(Array.from({ length: 9 }, (_, i) => { const t = (i / 8) * Math.PI / 2; return [Math.cos(t), Math.sin(t)]; }), (z) => mix(roofC, SNOW, 0.25 + z * 0.6));
    else if (b.r === 'o') dome([[1, 0], [1.22, 0.14], [1.25, 0.26], [1.02, 0.42], [0.6, 0.56], [0.25, 0.7], [0.1, 0.85], [0, 1]], (z) => mix(roofC, SNOW, z < 0.4 ? 0.12 : 0.3));
    else if (b.r === 'p') q.forEach((a, j) => { const e = q[(j + 1) % q.length]; B.tri(ch, rh > 6 && A < 90 ? 'plain' : 'snow', [a[0], y1, a[1]], [e[0], y1, e[1]], [c[0], y1 + rh, c[1]], mix(roofC, SNOW, rh > 6 && A < 300 ? 0.15 : 0.65), mix(roofC, SNOW, 0.4)); });
    else if ((b.r === 'g' || b.r === 'h' || b.r === 'm') && rect > 0.74) {
      const ov = Math.min(0.7, o.W * 0.06), U0 = o.u0 - ov, U1 = o.u1 + ov, V0 = o.v0 - ov, V1 = o.v1 + ov, vm = (o.v0 + o.v1) / 2, ins = b.r === 'g' ? 0 : Math.min(o.L * 0.35, o.W * 0.5);
      const P = (u, v, y) => { const p = o.at(u, v); return [p[0], y, p[1]]; }, e = mix(roofC, SNOW, 0.35), t = y1 + rh, y = y1 - 0.05;
      const a1 = P(U0, V0, y), b1 = P(U1, V0, y), c1 = P(U1, V1, y), d1 = P(U0, V1, y), m = P(U0 + ins, vm, t), n = P(U1 - ins, vm, t);
      B.quad(ch, 'snow', a1, b1, n, m, null, e, SNOW); B.quad(ch, 'snow', c1, d1, m, n, null, e, SNOW);
      const gm = b.r === 'g' ? 'plaster' : 'snow', gc = b.r === 'g' ? tint : e;
      B.tri(ch, brick && b.r === 'g' ? 'plaster' : gm, b1, c1, n, gc, b.r === 'g' ? tint : SNOW); B.tri(ch, brick && b.r === 'g' ? 'plaster' : gm, d1, a1, m, gc, b.r === 'g' ? tint : SNOW);
      if (b.r === 'g' && !thin) for (const [x, y2] of [[a1, d1], [b1, c1]]) { const tp = x === a1 ? m : n; for (const z of [x, y2]) { const dx = tp[0] - z[0], dz = tp[2] - z[2], dy = tp[1] - z[1], L = Math.hypot(dx, dy, dz); const M = new T3.Matrix4().lookAt(new T3.Vector3(z[0], z[1], -z[2]), new T3.Vector3(tp[0], tp[1], -tp[2]), new T3.Vector3(0, 1, 0)).setPosition((z[0] + tp[0]) / 2, (z[1] + tp[1]) / 2 + 0.1, -(z[2] + tp[2]) / 2); B.add(ch, 'plain', box(0.5, 0.45, L), 0xf6f2ea, M); } }
    } else if (big && (b.r === 'h' || b.r === 'm' || b.r === 'g')) { // сложный контур: скаты по периметру
      const w = Math.min(6.5, o.W * 0.3, (A / (o.L + o.W)) * 0.55), qi = grow(q, -w);
      if (polyArea(qi) > A * 0.12) sweep(ch, 'snow', q, [[0.4, y1, mix(roofC, SNOW, 0.3)], [-w, y1 + rh, SNOW]], SNOW, SNOW); else lid(ch, grow(q, 0.4), y1 + 0.5, SNOW);
    } else if (b.r === 's' && b.rh) { // односкатная: понижаем к дальнему краю не считаем, кладём плоско
      lid(ch, grow(q, 0.1), y1, mix(roofC, SNOW, 0.5));
    } else lid(ch, thin ? q : grow(q, stal ? 0.75 : 0.3), y1 + (thin ? 0.02 : stal ? 0.62 : 0.4), SNOW);
    if (!thin && H > 3 && !brick) { // карниз
      if (stal || style === 'old') sweep(ch, 'plaster', q, [[0, y1 - 1.25], [0.12, y1 - 1.2], [0.12, y1 - 0.75], [0.42, y1 - 0.45], [0.5, y1 - 0.05], [0.85, y1 + 0.18], [0.85, y1 + 0.42], [0.6, y1 + 0.62, SNOW]], STONE);
      else sweep(ch, 'plaster', q, [[0, y1 - 0.5], [0.3, y1 - 0.4], [0.3, y1 + 0.4]], tint);
    }
    if (stal && big && dist < 60 && H > 9) { // балюстрада со снегом
      const g1 = grow(q, 0.35), yr = y1 + 0.5;
      g1.forEach((a, j) => { const e = g1[(j + 1) % g1.length], L = Math.hypot(e[0] - a[0], e[1] - a[1]); if (L > 2) B.quad(ch, 'rail', [a[0], yr, a[1]], [e[0], yr, e[1]], [e[0], yr + 1.15, e[1]], [a[0], yr + 1.15, a[1]], [[0, 0], [Math.round(L / 2.5), 0], [Math.round(L / 2.5), 1], [0, 1]], STONE); });
      sweep(ch, 'snow', q, [[0.18, yr + 1.15], [0.52, yr + 1.15], [0.45, yr + 1.32], [0.22, yr + 1.32]], SNOW);
    }
  }

  /* ---------- балконы и водосточные трубы ---------- */
  roadWalls.forEach((w, wi) => {
    if (!w.stal || w.L < 9 || w.dist > 60) return;
    const ang = Math.atan2(w.e[1] - w.a[1], w.e[0] - w.a[0]), P = (t, o) => [w.a[0] + (w.e[0] - w.a[0]) * t + w.nx * o, w.a[1] + (w.e[1] - w.a[1]) * t + w.ny * o], fh = (w.top - w.y) / w.floors;
    if (w.facing && w.L > 14) for (let i = 1; i < w.bays; i += 3) for (let f = 1; f < w.floors; f++) if ((i * 7 + f * 5 + wi) % 4 < 2) { const p = P((i + 0.5) / w.bays, 0); balcony.push([w.ch, at(p[0], w.y + f * fh + 0.55, p[1], ang)]); }
    for (let i = 0; i <= w.bays; i += 5) { const p = P(Math.min(0.995, Math.max(0.005, i / w.bays)), 0.12), hh = w.top - w.y + 4.4; B.add(w.ch, 'metal', cyl(0.09, 0.09, hh, 6), 0xb4b6b6, at(p[0], w.top - hh / 2 - 0.4, p[1])); }
  });

  /* ---------- настоящие вывески ---------- */
  const cells = [], TYPE = { bank: '#0b7a3f', pharmacy: '#0b8a4a', cafe: '#7a2f1d', restaurant: '#7a2f1d', fast_food: '#c62828', books: '#1e4fa3', clothes: '#22252b', supermarket: '#c62828', convenience: '#c62828' }, PAL = ['#b3261e', '#1f3f8f', '#22252b', '#8a2a20', '#0f5f4a'];
  const taken = new Map();
  const wallOf = (x, y, max) => { let best = max, r = null; for (const w of roadWalls) { const dx = w.e[0] - w.a[0], dy = w.e[1] - w.a[1], t = Math.max(0, Math.min(1, ((x - w.a[0]) * dx + (y - w.a[1]) * dy) / (w.L * w.L))), d = Math.hypot(x - w.a[0] - dx * t, y - w.a[1] - dy * t) + (w.facing ? 0 : 9); if (d < best) { best = d; r = { w, t }; } } return r; };
  for (const [x, y, name, kind] of data.poi.shops) {
    if (name.length > 26 || cells.length > 126) continue;
    const r = wallOf(x, y, 22); if (!r || !r.w.gf) continue;
    const list = taken.get(r.w) || []; const pos = r.t * r.w.L; if (pos < 3 || pos > r.w.L - 3 || list.some((p) => Math.abs(p - pos) < 9.5)) continue; list.push(pos); taken.set(r.w, list);
    cells.push({ w: r.w, t: r.t, name, color: TYPE[kind] || PAL[(name.length * 7 + name.charCodeAt(0)) % PAL.length], h: 1.15, y: r.w.y + 0.3, o: 0.42 });
    if (r.w.stal && /cafe|restaurant|clothes|gift|florist|books|shoes|jewelry|bakery/.test(kind)) { // маркиза над витриной, на ней снег
      const w = r.w, k = Math.round((pos / w.L) * Math.max(1, Math.round(w.L / SHOP_W)) - 0.5) + 0.5, sw = w.L / Math.max(1, Math.round(w.L / SHOP_W)), hw2 = sw * 0.43, u = Math.max(hw2, Math.min(w.L - hw2, k * sw)), P = (t, o, y) => [w.a[0] + ((w.e[0] - w.a[0]) * t) / w.L + w.nx * o, y, w.a[1] + ((w.e[1] - w.a[1]) * t) / w.L + w.ny * o], y = w.y - 0.55, c = new T3.Color(/cafe|restaurant/.test(kind) ? 0x1f5b3d : 0x7a2620), c2 = mix(c, SNOW, 0.75);
      const A = P(u - hw2, 0.05, y), D = P(u + hw2, 0.05, y), F = P(u - hw2, 1.25, y - 0.75), H = P(u + hw2, 1.25, y - 0.75), F2 = P(u - hw2, 1.25, y - 1.05), H2 = P(u + hw2, 1.25, y - 1.05);
      B.quad(w.ch, 'plain', F, H, D, A, null, c, c2); B.quad(w.ch, 'plain', H, F, A, D, null, c, c); B.quad(w.ch, 'plain', F2, H2, H, F, null, c); B.tri(w.ch, 'plain', F, A, P(u - hw2, 0.05, y - 0.75), c); B.tri(w.ch, 'plain', P(u + hw2, 0.05, y - 0.75), D, H, c);
    }
  }
  const hotel = roadWalls.filter((w) => w.b.n === 'Минск' && w.facing).sort((a, b) => b.L - a.L)[0]; if (hotel) cells.push({ w: hotel, t: 0.5, name: 'ГАСЦІНІЦА МІНСК', color: '#b3261e', h: 2.4, y: hotel.top + 0.9, o: 0.5 });
  const gum = roadWalls.filter((w) => w.b.n === 'ГУМ' && w.facing).sort((a, b) => b.L - a.L)[0]; if (gum) cells.push({ w: gum, t: 0.5, name: 'ГУМ', color: '#b3261e', h: 2.6, y: gum.top + 0.9, o: 0.5 });
  let signMat = null;
  if (cells.length) {
    const CH = 32, CW = 512, uvs = [];
    const tex = canvasTex(1024, 2048, (g) => { g.textBaseline = 'middle'; cells.forEach((c, i) => { const x = (i % 2) * CW, y = (i >> 1) * CH; g.font = '700 25px "PT Sans Caption", Arial, sans-serif'; const tw = Math.min(CW - 8, g.measureText(c.name).width + 8); g.fillStyle = c.color; g.fillText(c.name, x + 4, y + CH / 2 + 1, CW - 12); uvs.push([x / 1024, 1 - (y + CH) / 2048, (x + tw) / 1024, 1 - y / 2048, tw / CH]); }); }, false);
    signMat = new T3.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.25, side: T3.DoubleSide, vertexColors: true });
    cells.forEach((c, i) => { const [u0, v0, u1, v1, asp] = uvs[i], w = c.w, W = Math.min(c.h * asp, w.L * 0.9) / 2 / w.L, y = c.y, P = (t) => [w.a[0] + (w.e[0] - w.a[0]) * t + w.nx * c.o, w.a[1] + (w.e[1] - w.a[1]) * t + w.ny * c.o], t = Math.max(W + 0.01, Math.min(0.99 - W, c.t)), a = P(t - W), e = P(t + W); B.quad(w.ch, 'sign', [a[0], y, a[1]], [e[0], y, e[1]], [e[0], y + c.h, e[1]], [a[0], y + c.h, a[1]], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], new T3.Color(1, 1, 1)); });
  }
  return { polys, roadWalls, balcony, signMat, sweep, lid };
}

export const balconyGeo = () => { // кованый балкон на консолях, под снегом
  const g = [], add = (q, c, x, y, z) => { q = q.toNonIndexed().translate(x, y, z); const n = q.attributes.position.count, k = new T3.Color(c), a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([k.r, k.g, k.b], i * 3); q.setAttribute('color', new T3.BufferAttribute(a, 3)); g.push(q); };
  add(box(2.7, 0.18, 1), 0xf1e8d8, 0, 0, 0.5); add(box(2.6, 0.12, 0.92), 0xffffff, 0, 0.14, 0.48); add(box(2.7, 0.07, 0.07), 0x3a3d40, 0, 1.05, 0.97); add(box(2.7, 0.07, 0.12), 0xffffff, 0, 1.1, 0.97);
  for (const x of [-1, 1]) { add(box(0.22, 0.45, 0.7), 0xe6dccb, x, -0.3, 0.35); add(box(0.07, 0.07, 0.95), 0x3a3d40, x * 1.32, 1.05, 0.5); }
  for (let i = 0; i < (phone ? 9 : 15); i++) add(box(0.035, 0.95, 0.035), 0x3a3d40, -1.3 + (i * 2.6) / (phone ? 8 : 14), 0.55, 0.97);
  for (const x of [-1.32, 1.32]) for (const z of [0.3, 0.6]) add(box(0.035, 0.95, 0.035), 0x3a3d40, x, 0.55, z);
  return mergeGeometries(g);
};
