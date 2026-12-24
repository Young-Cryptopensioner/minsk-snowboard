// Процедурные текстуры и материалы: снег, асфальт, фасады. Файлов-картинок в проекте нет.
import * as THREE from 'three';
import { rng } from './track.js';

export const phone = matchMedia('(pointer: coarse)').matches;
const K = phone ? 0.5 : 1; // на телефоне текстуры вдвое меньше

export function canvasTex(w, h, draw, repeat = true, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = phone ? 4 : 8;
  return t;
}
function dataTex(n, m, fill, srgb = false) {
  const d = new Uint8Array(n * m * 4); fill(d);
  const t = new THREE.DataTexture(d, n, m); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = phone ? 4 : 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t;
}
// бесшовный шум
function noise(n, oct, base, seed, sx = 1) {
  const out = new Float32Array(n * n); let amp = 1, f = base;
  for (let o = 0; o < oct; o++, amp *= 0.5, f *= 2) {
    const R = rng(seed + o * 31), fx = Math.max(1, Math.round(f * sx)), g = Float32Array.from({ length: fx * f }, () => R());
    for (let y = 0; y < n; y++) {
      const v = (y / n) * f, y0 = v | 0, ty = v - y0, wy = ty * ty * (3 - 2 * ty), a = y0 * fx, b = ((y0 + 1) % f) * fx;
      for (let x = 0; x < n; x++) { const u = (x / n) * fx, x0 = u | 0, tx = u - x0, wx = tx * tx * (3 - 2 * tx), x1 = (x0 + 1) % fx; out[y * n + x] += amp * ((g[a + x0] * (1 - wx) + g[a + x1] * wx) * (1 - wy) + (g[b + x0] * (1 - wx) + g[b + x1] * wx) * wy); }
    }
  }
  return out;
}
function normalFrom(h, n, m, k) {
  return dataTex(n, m, (d) => {
    for (let y = 0; y < m; y++) for (let x = 0; x < n; x++) {
      const a = h[y * n + ((x + 1) % n)] - h[y * n + ((x + n - 1) % n)], b = h[((y + 1) % m) * n + x] - h[((y + m - 1) % m) * n + x];
      const nx = -a * k, ny = -b * k, l = 1 / Math.hypot(nx, ny, 1), i = (y * n + x) * 4;
      d[i] = (nx * l * 0.5 + 0.5) * 255; d[i + 1] = (ny * l * 0.5 + 0.5) * 255; d[i + 2] = (l * 0.5 + 0.5) * 255; d[i + 3] = 255;
    }
  });
}

/* ---------- снег ---------- */
function snowHeights(tracks) {
  const n = 1024 * K, h = noise(n, 6, 7, tracks ? 11 : 5), R = rng(17);
  for (let i = 0; i < h.length; i++) h[i] *= 1.15;
  if (tracks) for (let q = 0; q < 26; q++) { // колеи от досок и лыж вдоль улицы
    const x0 = R() * n, w = (2 + R() * 9) * K, dep = 0.1 + R() * 0.3, a = (10 + R() * 34) * K, ph = R() * 6.28, f = 1 + (R() * 2 | 0);
    for (let y = 0; y < n; y++) {
      const c = x0 + Math.sin((y / n) * 6.283 * f + ph) * a;
      for (let k = -Math.ceil(w * 2.2); k <= w * 2.2; k++) { const t = Math.abs(k) / w, i = y * n + ((Math.round(c + k) % n) + n) % n; h[i] += t < 1 ? -dep * (1 - t * t * 0.5) : dep * 0.5 * Math.max(0, 1 - (t - 1) / 1.2); }
    }
  }
  return [h, n];
}
function snowMaterial(tracks, scale) {
  const [h, n] = snowHeights(tracks);
  const normalMap = normalFrom(h, n, n, 5.5 * K);
  const map = dataTex(n / 2, n / 2, (d) => { const m = n / 2; for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) { const v = Math.max(0, Math.min(1, (h[y * 2 * n + x * 2] - 0.55) * 0.9)), i = (y * m + x) * 4; d[i] = 222 + v * 31; d[i + 1] = 229 + v * 25; d[i + 2] = 240 + v * 14; d[i + 3] = 255; } }, true);
  const mat = new THREE.MeshStandardMaterial({ map, normalMap, vertexColors: true, roughness: 0.86, metalness: 0, envMapIntensity: 0.55 });
  mat.normalScale.set(scale, scale);
  mat.onBeforeCompile = (s) => { // второй, крупный рельеф и искры на солнце
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp=(modelMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;\nfloat hs(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}')
      .replace('#include <normal_fragment_maps>', `vec3 mapN=texture2D(normalMap,vNormalMapUv).xyz*2.-1.; vec3 mapB=texture2D(normalMap,vNormalMapUv*.21+.37).xyz*2.-1.;
        mapN.xy=(mapN.xy+mapB.xy*1.3)*normalScale; normal=normalize(tbn*mapN);`)
      .replace('#include <opaque_fragment>', `float dist=length(vViewPosition); vec3 cell=floor(vWp*34.); float gl=step(.9935,hs(cell))*smoothstep(26.,4.,dist);
        gl*=.5+.5*sin(hs(cell+3.)*40.+dot(normalize(vViewPosition),vec3(31.,17.,23.))); outgoingLight+=vec3(1.,.98,.94)*gl*.9*clamp(dot(reflectedLight.directDiffuse,vec3(.4)),0.,1.);
        #include <opaque_fragment>`);
  };
  return mat;
}

/* ---------- фасады: рисуем сразу цвет, рельеф и блеск ---------- */
class Sheet {
  constructor(w, h) { this.k = K; this.w = w; this.h = h; this.c = this.ctx(); this.b = this.ctx(); this.r = this.ctx(); for (const [g, f] of [[this.b, '#808080'], [this.r, '#e6e6e6']]) { g.fillStyle = f; g.fillRect(0, 0, w, h); } }
  ctx() { const c = document.createElement('canvas'); c.width = this.w * K; c.height = this.h * K; const g = c.getContext('2d', { willReadFrequently: true }); g.scale(K, K); return g; }
  // цвет, высота рельефа 0..255, шероховатость 0..255
  rect(x, y, w, h, col, z, rough) { this.path((g) => g.rect(x, y, w, h), col, z, rough); }
  path(p, col, z, rough) { const put = (g, f) => { g.beginPath(); p(g); g.fillStyle = f; g.fill(); }; if (col) put(this.c, col); if (z !== undefined) put(this.b, `rgb(${z},${z},${z})`); if (rough !== undefined) put(this.r, `rgb(${rough},${rough},${rough})`); }
  shade(x, y, w, h, a, down = true) { const g = this.c, q = g.createLinearGradient(0, y, 0, y + h); q.addColorStop(down ? 0 : 1, `rgba(38,34,48,${a})`); q.addColorStop(down ? 1 : 0, 'rgba(38,34,48,0)'); g.fillStyle = q; g.fillRect(x, y, w, h); }
  grime(R, n, a = 0.05) { for (let i = 0; i < n; i++) { const x = R() * this.w, y = R() * this.h, l = 20 + R() * 160; this.c.fillStyle = `rgba(${R() < 0.6 ? '84,74,70' : '255,255,255'},${a * R()})`; this.c.fillRect(x, y, 2 + R() * 16, l); } }
  material(k = 2.2, extra = {}) {
    const W = this.w * K, H = this.h * K, px = this.b.getImageData(0, 0, W, H).data, h = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) h[(H - 1 - y) * W + x] = px[(y * W + x) * 4] / 255;
    const tex = (g, s) => { const t = new THREE.CanvasTexture(g.canvas); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = phone ? 4 : 8; if (s) t.colorSpace = THREE.SRGBColorSpace; return t; };
    return new THREE.MeshStandardMaterial({ map: tex(this.c, true), normalMap: normalFrom(h, W, H, k * 2 * K), roughnessMap: tex(this.r), roughness: 1, metalness: 0, vertexColors: true, envMapIntensity: 0.9, ...extra });
  }
}
function glass(S, R, x, y, w, h, nx, ny, frame = '#efe9de', warm = 0.12) { // окно с переплётом, шторами и отражением неба
  const g = S.c; S.rect(x - 4, y - 4, w + 8, h + 8, '#5b5148', 70, 230); S.rect(x, y, w, h, '#36424f', 40, 26);
  const q = g.createLinearGradient(x, y, x + w * 0.5, y + h); const lit = R() < warm;
  if (lit) { q.addColorStop(0, '#caa468'); q.addColorStop(1, '#8d6a3e'); } else { q.addColorStop(0, '#93a7b8'); q.addColorStop(0.35 + R() * 0.2, '#53626f'); q.addColorStop(0.6, '#2c3640'); q.addColorStop(1, '#3b4752'); }
  g.fillStyle = q; g.fillRect(x, y, w, h);
  if (R() < 0.55) { g.fillStyle = `rgba(226,220,206,${0.25 + R() * 0.35})`; const c = w * (0.14 + R() * 0.16); g.fillRect(x, y, c, h); g.fillRect(x + w - c, y, c, h); }
  S.shade(x, y, w, h * 0.22, 0.6);
  const bar = (a, b, c, d) => S.rect(a, b, c, d, frame, 95, 190);
  for (let i = 0; i <= nx; i++) bar(x + (w * i) / nx - 3, y, 6, h);
  for (const v of ny) bar(x, y + h * v - 3, w, 6);
  bar(x, y - 1, w, 6); bar(x, y + h - 6, w, 6);
}
const snowLine = (S, x, y, w) => { S.rect(x, y - 7, w, 8, '#fdfeff', 205, 225); };

export const BAY = 3.5, TILE = 4; // метров на окно, окон в плитке
function facade(style) {
  const S = new Sheet(1024, 1024), R = rng(style.length * 131 + 7), c = 256;
  const base = { stalin: '#f1ece2', old: '#f3eee6', panel: '#e3e2df', glass: '#c9ced4', brick: '#ffffff' }[style];
  S.rect(0, 0, 1024, 1024, base, 128, 232);
  if (style === 'stalin') for (let y = 0; y < 1024; y += 64) { S.rect(0, y, 1024, 3, '#d8d0c3', 100); for (let x = (y / 64) % 2 ? 64 : 0; x < 1024; x += 128) S.rect(x, y, 3, 64, '#dfd8cc', 108); }
  if (style === 'panel') for (let i = 0; i < 4; i++) { S.rect(0, i * c, 1024, 5, '#9a9896', 70); S.rect(i * c, 0, 5, 1024, '#a8a6a3', 78); }
  if (style === 'brick') { for (let y = 0; y < 1024; y += 16) for (let x = (y / 16) % 2 ? -20 : 0; x < 1024; x += 40) { const v = 205 + R() * 50 | 0; S.rect(x + 1.5, y + 1.5, 37, 13, `rgb(${v},${v - 8},${v - 10})`, 130 + R() * 20 | 0); } }
  S.grime(R, 240, style === 'brick' ? 0.1 : 0.055);
  for (let row = 0; row < 4; row++) for (let col = 0; col < 4; col++) {
    const X = col * c, Y = row * c, fl = 3 - row; // fl 0 — нижний этаж плитки
    if (style === 'stalin') {
      const w = 104, h = 160, x = X + (c - w) / 2, y = Y + 58;
      S.rect(x - 20, y - 14, w + 40, h + 22, '#fbf7ee', 172, 220); S.shade(x - 20, y + h + 8, w + 40, 16, 0.3); // наличник
      glass(S, R, x, y, w, h, 2, [0.3]);
      S.rect(x - 28, y + h + 4, w + 56, 12, '#fffaf0', 205); snowLine(S, x - 26, y + h + 4, w + 52);
      if (fl === 0 || fl === 2) { // сандрик: треугольный или прямой
        if (col % 2 === fl / 2) { S.path((g) => { g.moveTo(x - 36, y - 20); g.lineTo(x + w / 2, y - 52); g.lineTo(x + w + 36, y - 20); }, '#fdf8ee', 212); S.path((g) => { g.moveTo(x - 12, y - 25); g.lineTo(x + w / 2, y - 43); g.lineTo(x + w + 12, y - 25); }, '#ddd3c4', 150); } else S.rect(x - 34, y - 34, w + 68, 16, '#fdf8ee', 212);
        S.shade(x - 30, y - 18, w + 60, 16, 0.42); snowLine(S, x - 32, y - 34, col % 2 === fl / 2 ? 0 : w + 64);
        S.rect(x - 28, y - 20, 13, 30, '#efe6d8', 195); S.rect(x + w + 15, y - 20, 13, 30, '#efe6d8', 195);
      } else { S.path((g) => { g.moveTo(x + w / 2 - 13, y - 32); g.lineTo(x + w / 2 + 13, y - 32); g.lineTo(x + w / 2 + 8, y - 2); g.lineTo(x + w / 2 - 8, y - 2); }, '#fff9ee', 215); }
    } else if (style === 'old') {
      const w = 88, h = 146, x = X + (c - w) / 2, y = Y + 62;
      S.rect(x - 16, y - 16, w + 32, h + 24, '#ffffff', 170); glass(S, R, x, y, w, h, 2, [0.32], '#ffffff', 0.18);
      S.rect(x - 24, y + h + 4, w + 48, 10, '#ffffff', 200); snowLine(S, x - 22, y + h + 4, w + 44); S.rect(x - 24, y - 28, w + 48, 12, '#ffffff', 205); S.shade(x - 20, y - 16, w + 40, 12, 0.35);
      if (row % 2 === 0) { S.rect(X, Y + 4, c, 12, '#ffffff', 190); S.shade(X, Y + 16, c, 10, 0.3); }
    } else if (style === 'panel') {
      const w = col % 2 ? 176 : 134, h = 132, x = X + (c - w) / 2, y = Y + 64; glass(S, R, x, y, w, h, col % 2 ? 3 : 2, [], '#f2f2f0', 0.14); S.rect(x - 6, y + h + 2, w + 12, 7, '#cfd2d6', 190); snowLine(S, x - 4, y + h + 2, w + 8);
    } else if (style === 'glass') {
      S.rect(X, Y, c, 40, '#9aa5b0', 150, 120); glass(S, R, X + 6, Y + 44, c - 12, c - 50, 2, [0.68], '#8f9aa6', 0.1);
    } else if (style === 'brick' && col % 2 === 0 && row % 2 === 0) {
      const w = 66, h = 190, x = X + (c - w) / 2, y = Y + 90, arch = (o) => (g) => { g.moveTo(x - o, y + h); g.lineTo(x - o, y + w / 2); g.arc(x + w / 2, y + w / 2, w / 2 + o, Math.PI, 0); g.lineTo(x + w + o, y + h); };
      S.path(arch(18), '#b9a79c', 190); S.path(arch(4), '#6b4a42', 70); S.path(arch(0), '#2f3a46', 40, 30); S.rect(x + w / 2 - 3, y, 6, h, '#8b7f78', 90); snowLine(S, x - 18, y + h + 4, w + 36);
    }
  }
  return S.material(style === 'brick' ? 1.6 : 2.6);
}
export const SHOP_W = 4.6; // ширина арки первого этажа
function ground(modern) {
  const S = new Sheet(1024, 288), R = rng(modern ? 3 : 9), c = 256;
  S.rect(0, 0, 1024, 288, modern ? '#c8c6c2' : '#dfd5c6', 150, 232);
  if (!modern) for (let y = 0; y < 288; y += 36) { S.rect(0, y, 1024, 6, '#b5a996', 66); for (let x = (y / 36) % 2 ? 64 : 0; x < 1024; x += 128) S.rect(x, y, 5, 36, '#bfb3a0', 76); } // руст
  S.grime(R, 90, 0.07);
  for (let i = 0; i < 4; i++) {
    const X = i * c, x = X + 42, w = c - 84, top = modern ? 60 : 104, bot = 250, r = w / 2;
    const shape = (o) => (g) => { if (modern) g.rect(x - o, top - o, w + 2 * o, bot - top + o); else { g.moveTo(x - o, bot); g.lineTo(x - o, top + 8); g.arc(x + r, top + 8, r + o, Math.PI, 0); g.lineTo(x + w + o, bot); } };
    S.path(shape(16), modern ? '#8f9094' : '#efe6d8', 196); S.path(shape(2), '#4b4038', 80);
    S.path(shape(-3), '#3b4650', 40, 26);
    const g = S.c, q = g.createLinearGradient(0, 20, 0, bot); q.addColorStop(0, '#93a4b2'); q.addColorStop(0.45, '#4c5966'); q.addColorStop(1, R() < 0.55 ? '#a88a5c' : '#39444e');
    g.save(); g.beginPath(); shape(-3)(g); g.clip(); g.fillStyle = q; g.fillRect(x, 0, w, bot);
    for (let k = 0; k < 5; k++) { g.fillStyle = ['#c9b48a', '#8a5a4a', '#5d7385', '#d8d2c4', '#7d8a5c'][k] + 'aa'; g.fillRect(x + 12 + k * 32, bot - 34 - R() * 54, 22, 80); } g.restore();
    S.rect(x + r - 4, modern ? top : 28, 8, bot - (modern ? top : 28), '#5a4a3e', 105); S.rect(x, top + 10, w, 8, '#5a4a3e', 105);
    if (i === 2) { S.rect(x + 26, top + 18, w - 52, bot - top - 18, '#5b3d2c', 110, 170); S.rect(x + 40, top + 34, w / 2 - 50, 60, '#46525c', 60, 30); S.rect(x + w / 2 + 10, top + 34, w / 2 - 50, 60, '#46525c', 60, 30); }
    if (!modern) S.path((q2) => { q2.moveTo(x + r - 16, 4); q2.lineTo(x + r + 16, 4); q2.lineTo(x + r + 10, 32); q2.lineTo(x + r - 10, 32); }, '#fbf4e6', 214);
  }
  S.rect(0, 252, 1024, 36, '#8b7f78', 200); S.rect(0, 250, 1024, 5, '#fbfcff', 214); // гранитный цоколь со снегом
  return S.material(2.8);
}
function plaster() { const S = new Sheet(256, 256), R = rng(2); S.rect(0, 0, 256, 256, '#f4f0e8', 128, 225); S.grime(R, 60, 0.06); return S.material(1); }
function asphalt() {
  const n = 512 * K, h = noise(n, 5, 8, 77), v = noise(n, 4, 3, 41);
  const map = dataTex(n, n, (d) => { const R = rng(1); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = y * n + x, u = x / n, rut = Math.min(Math.abs(u - 0.27), Math.abs(u - 0.73)) < 0.12 ? 0 : 0.22, s = Math.max(0, Math.min(1, (v[i] - 0.98 + rut + (Math.abs(u - 0.5) > 0.44 ? 0.5 : 0)) * 3.2)), a = 74 + h[i] * 22 + R() * 10; d[i * 4] = a + (226 - a) * s; d[i * 4 + 1] = a + 2 + (231 - a) * s; d[i * 4 + 2] = a + 8 + (238 - a) * s; d[i * 4 + 3] = 255; } }, true);
  return new THREE.MeshStandardMaterial({ map, normalMap: normalFrom(h, n, n, 3), roughness: 0.62, envMapIntensity: 0.8, vertexColors: true });
}
export const baluster = () => canvasTex(256 * K, 128 * K, (g, w, h) => { // балюстрада на крыше
  g.scale(w / 256, h / 128); g.fillStyle = '#f3ede1'; g.fillRect(0, 0, 256, 20); g.fillRect(0, 108, 256, 20); g.fillRect(0, 0, 40, 128); g.fillStyle = '#ffffff'; g.fillRect(0, 0, 256, 9);
  for (let i = 0; i < 6; i++) { const x = 58 + i * 35; g.fillStyle = '#ece4d6'; g.beginPath(); g.moveTo(x - 6, 18); g.quadraticCurveTo(x - 3, 45, x - 11, 72); g.quadraticCurveTo(x - 13, 92, x - 6, 110); g.lineTo(x + 6, 110); g.quadraticCurveTo(x + 13, 92, x + 11, 72); g.quadraticCurveTo(x + 3, 45, x + 6, 18); g.fill(); g.fillStyle = 'rgba(80,70,80,.3)'; g.fillRect(x + 3, 22, 4, 84); }
});
export const treeTex = (seed) => canvasTex(768, 768, (g) => { // голое дерево: снег лежит только на верхней стороне веток
  const R = rng(seed), snow = [];
  const br = (x, y, a, l, w, d) => {
    const bend = (R() - 0.5) * 0.35, mx = x + Math.cos(a + bend) * l * 0.5, my = y - Math.sin(a + bend) * l * 0.5, x2 = x + Math.cos(a) * l, y2 = y - Math.sin(a) * l; g.lineCap = 'round';
    g.strokeStyle = d < 2 ? '#3d342d' : d < 4 ? '#51453c' : '#6e6056'; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(mx, my, x2, y2); g.stroke();
    if (d && Math.abs(Math.cos(a)) > 0.3) snow.push([x, y, mx, my, x2, y2, w]);
    if (l > 13 && d < 7) { const n = d < 1 ? 4 : R() < 0.35 ? 3 : 2; for (let i = 0; i < n; i++) { const k = i ? R() * 0.45 : 0; br(x2 - Math.cos(a) * l * k, y2 + Math.sin(a) * l * k, a + (i - (n - 1) / 2) * (d ? 0.62 : 0.42) + (R() - 0.5) * 0.45 + (Math.PI / 2 - a) * 0.08, l * (d ? 0.66 + R() * 0.2 : 0.5 + R() * 0.2), Math.max(1.5, w * 0.64), d + 1); } }
  };
  br(384, 766, Math.PI / 2, 215, 24, 0);
  g.strokeStyle = '#fbfdff'; for (const [x, y, mx, my, x2, y2, w] of snow) { g.lineWidth = Math.max(1.5, w * 0.5); g.beginPath(); g.moveTo(x, y - w * 0.42); g.quadraticCurveTo(mx, my - w * 0.42, x2, y2 - w * 0.42); g.stroke(); }
}, false);

let cache;
export function materials() { // создаются один раз на всю игру
  if (cache) return cache;
  const plain = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, envMapIntensity: 0.7 });
  return (cache = {
    track: snowMaterial(true, 0.95), snow: snowMaterial(false, 0.9), asphalt: asphalt(),
    stalin: facade('stalin'), old: facade('old'), panel: facade('panel'), glass: facade('glass'), brick: facade('brick'),
    shop: ground(false), shopM: ground(true), plaster: plaster(), plain,
    metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.25, envMapIntensity: 1 }),
    rail: new THREE.MeshStandardMaterial({ map: baluster(), alphaTest: 0.5, side: THREE.DoubleSide, vertexColors: true, roughness: 0.9 }),
    ice: new THREE.MeshStandardMaterial({ color: 0xb9cfdd, roughness: 0.25, envMapIntensity: 1 }),
  });
}
