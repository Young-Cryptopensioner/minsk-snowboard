// Заснеженный Минск днём: небо и солнце, улицы, фонари, деревья, машины, памятники.
import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { rng } from './track.js';
import { materials, canvasTex, treeTex, phone } from './tex.js';
import { Batch, buildCity, balconyGeo, grow, inside, obb, polyArea, at } from './city.js';

export const FOG = 0xdde5ec;
const PLACES = [ // подпись, название в OSM (начало) или координаты
  ['Варо́ты Мінска', null, [-685, -1150]], ['Дом правительства', 'Дом Правительства'], ['Площадь Независимости', null, [-1060, -830]], ['Красный костёл', 'Костёл Святого Симеона'], ['Гостиница «Минск»', '=Минск'], ['Главпочтамт', 'Главпочтамт'], ['Здание КГБ', '=КГБ'], ['ГУМ', '=ГУМ'],
  ['Октябрьская площадь', null, [66, 92]], ['Дворец Республики', 'Дворец Республики'], ['Дворец профсоюзов', 'Дворец культуры профсоюзов'], ['Дом офицеров', 'Центральный Дом Офицеров'], ['Купаловский театр', 'Национальный академический театр имени Янки'],
  ['Белорусский цирк', 'Белорусский государственный цирк'], ['Площадь Победы', null, [866, 709]], ['Костёл Святого Роха', 'Костёл Святой Троицы'], ['Дворец искусств', 'Дворец искусств'], ['Филармония', '=Филармония'], ['Площадь Якуба Коласа', null, [1363, 1483]],
  ['Немига, 3', 'Немига-3'], ['Петропавловский собор', 'Собор Святых Апостолов Петра'], ['Кафедральный собор', 'Кафедральный собор Сошествия'], ['Река Свислочь', null, [-405, 497]], ['Река Свислочь', null, [600, 475]], ['Троицкое предместье', null, [-352, 640]],
  ['Музей Янки Купалы', 'Государственный литературный музей Янки'], ['Оперный театр', 'Национальный академический Большой театр'], ['Художественный музей', 'Национальный художественный музей'], ['МИД Беларуси', 'Министерство иностранных дел'], ['Главный корпус БГУ', 'Главный корпус БГУ'],
];
const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpE = new THREE.Euler(), tmpV = new THREE.Vector3(), tmpS = new THREE.Vector3();
export const mat = (x, y, z, yaw = 0, sx = 1, sy = sx, sz = sx, pitch = 0) => tmpM.compose(tmpV.set(x, y, z), tmpQ.setFromEuler(tmpE.set(pitch, yaw, 0, 'YXZ')), tmpS.set(sx, sy, sz));
export function paint(g, color, m) { // деталь одного цвета для склейки
  if (g.index) g = g.toNonIndexed(); if (m) g.applyMatrix4(m); g.deleteAttribute('uv');
  const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d), cyl = (a, b, h, n = 12) => new THREE.CylinderGeometry(a, b, h, n), T = (x, y, z, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(sx, sy, sz));
export const rough = (g, k, seed = 1) => { const p = g.attributes.position, h = (x, y, z) => { const s = Math.sin(x * 12.9 + y * 78.2 + z * 37.7 + seed) * 43758.5; return s - Math.floor(s) - 0.5; }; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), r = 1 + h(Math.round(x * 50), Math.round(y * 50), Math.round(z * 50)) * k; p.setXYZ(i, x * r, y * r, z * r); } g.computeVertexNormals(); return g; };

/* ---------- седан: профиль, вытянутый в ширину ---------- */
function carGeo() {
  const side = (pts, w, bev, seg = 2) => { const s = new THREE.Shape(); pts.forEach(([x, y, cx, cy], i) => (i ? cx !== undefined ? s.quadraticCurveTo(cx, cy, x, y) : s.lineTo(x, y) : s.moveTo(x, y))); const g = new THREE.ExtrudeGeometry(s, { depth: w - 2 * bev, bevelEnabled: true, bevelSize: bev, bevelThickness: bev, bevelOffset: -bev, bevelSegments: seg, curveSegments: phone ? 4 : 6 }).translate(0, 0, -(w - 2 * bev) / 2).rotateY(Math.PI / 2); return toCreasedNormals(g, 0.75); };
  const low = [[-2.12, 0.34], [-1.72, 0.3], [-1.32, 0.74, -1.7, 0.74], [-0.92, 0.3, -0.94, 0.74], [0.94, 0.28], [1.34, 0.74, 0.96, 0.74], [1.74, 0.3, 1.72, 0.74], [2.12, 0.34], [2.2, 0.62, 2.24, 0.45], [2.08, 0.9, 2.2, 0.84], [1.35, 1.0, 1.9, 0.98], [-1.0, 1.0], [-1.95, 0.86, -1.6, 0.97], [-2.2, 0.6, -2.2, 0.76], [-2.12, 0.34, -2.24, 0.42]];
  const flip = (p) => p.map(([x, y, cx, cy]) => (cx === undefined ? [-x, y] : [-x, y, -cx, cy]));
  const body = side(flip(low), 1.78, 0.1), cabP = [[-1.62, 0.96], [1.12, 0.96], [0.3, 1.42, 0.62, 1.36], [-0.72, 1.44, -0.2, 1.48], [-1.62, 0.96, -1.25, 1.36]], cab = side(cabP, 1.5, 0.16);
  const roof = side([[-0.98, 1.36], [0.42, 1.36], [0.28, 1.47, 0.4, 1.45], [-0.76, 1.49, -0.2, 1.53], [-0.98, 1.36, -0.92, 1.47]], 1.4, 0.1), pil = (z0, y0, z1, y1, x, w) => { const l = Math.hypot(z1 - z0, y1 - y0); return new THREE.BoxGeometry(0.05, l, w).rotateX(Math.atan2(z1 - z0, y1 - y0)).translate(x, (y0 + y1) / 2, (z0 + z1) / 2); };
  const pillars = [-1, 1].flatMap((s) => [pil(-1.1, 0.96, -0.36, 1.4, s * 0.7, 0.07), pil(0.18, 0.96, 0.16, 1.42, s * 0.735, 0.08), pil(1.55, 0.96, 0.82, 1.42, s * 0.7, 0.13)]);
  const wheel = (x, z) => [paint(cyl(0.335, 0.335, 0.22, 24).rotateZ(Math.PI / 2), 0x141517, T(x, 0.335, z)), paint(cyl(0.215, 0.215, 0.235, 18).rotateZ(Math.PI / 2), 0x9aa0a5, T(x, 0.335, z)), paint(cyl(0.07, 0.07, 0.245, 8).rotateZ(Math.PI / 2), 0x44494e, T(x, 0.335, z))];
  const slab = (w, h, l, x, y, z, seed, rx = 0) => paint(rough(new RoundedBoxGeometry(w, h, l, phone ? 1 : 2, h * 0.48), 0.035, seed), 0xfbfcff, new THREE.Matrix4().makeRotationX(rx).setPosition(x, y, z));
  const at3 = (w, h, d, c, x, y, z) => paint(box(w, h, d), c, T(x, y, z));
  return { body: mergeGeometries([body, roof, ...pillars].map((g) => paint(g, 0xffffff))), rest: mergeGeometries([paint(cab, 0x141b21), ...[-0.8, 0.8].flatMap((x) => [-1.33, 1.33].flatMap((z) => wheel(x, z))),
    slab(1.36, 0.17, 1.25, 0, 1.54, 0.26, 1), slab(1.5, 0.12, 0.98, 0, 1.0, -1.5, 2, -0.09), slab(1.5, 0.13, 0.5, 0, 1.05, 1.82, 3), slab(1.2, 0.07, 0.42, 0, 1.2, 1.28, 4, -0.62),
    at3(0.42, 0.14, 0.08, 0xf2f6f8, -0.6, 0.71, -2.17), at3(0.42, 0.14, 0.08, 0xf2f6f8, 0.6, 0.71, -2.17), at3(0.7, 0.13, 0.06, 0x1a1c1f, 0, 0.7, -2.19), at3(0.44, 0.15, 0.08, 0xa31515, -0.6, 0.76, 2.17), at3(0.44, 0.15, 0.08, 0xa31515, 0.6, 0.76, 2.17), at3(0.52, 0.12, 0.05, 0xf4f4f4, 0, 0.62, 2.22), at3(0.52, 0.12, 0.05, 0xf4f4f4, 0, 0.47, -2.23), at3(1.72, 0.1, 0.08, 0x202327, 0, 0.36, -2.18), at3(1.72, 0.1, 0.08, 0x202327, 0, 0.36, 2.18),
    ...[-1, 1].flatMap((s) => [at3(0.16, 0.12, 0.09, 0x202327, s * 0.95, 1.02, -0.82), at3(0.02, 0.03, 0.17, 0x777d82, s * 0.895, 0.86, -0.1), at3(0.02, 0.03, 0.17, 0x777d82, s * 0.895, 0.86, 0.85), at3(0.012, 0.62, 0.012, 0x2a2e32, s * 0.892, 0.66, 0.2)])]) };
}
let carCache; export const carGeometry = () => (carCache ??= carGeo());
export const CAR_COLORS = [0xb9b2a4, 0x8d9499, 0x3c4146, 0xe8e8e6, 0x5a6b7d, 0x7c2b26, 0x2f3f58, 0xa9adb0, 0x59605a];

export function buildWorld(data, track, renderer) {
  const M = { ...materials() }, root = new THREE.Group(), chunks = new Map(), CH = 110, ticks = [];
  const group = (c) => { let g = chunks.get(c); if (!g) { chunks.set(c, (g = new THREE.Group())); root.add(g); } return g; };
  const chunkOf = (s) => Math.max(0, Math.min(Math.floor(track.length / CH), Math.floor(s / CH)));
  const B = new Batch(), G = (x, y) => track.ground(x, y), hw = track.hw, R = rng(55), f = {};
  const water = data.water.map((w) => { const q = []; for (let i = 0; i < w.length; i += 2) q.push([w[i], w[i + 1]]); return q; }), isWater = (x, y) => water.some((q) => inside(x, y, q));

  /* ---------- солнце и небо ---------- */
  const m0 = track.pts[0], m1 = track.pts[Math.floor(track.n * 0.55)], fwd = Math.atan2(m1[1] - m0[1], m1[0] - m0[0]) + 0.72; // солнце впереди слева, как на референсе
  const el = 0.47, sunDir = new THREE.Vector3(Math.cos(fwd) * Math.cos(el), Math.sin(el), -Math.sin(fwd) * Math.cos(el));
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { sun: { value: sunDir }, fogc: { value: new THREE.Color(FOG) }, time: { value: 0 } },
    vertexShader: 'varying vec3 v; void main(){ v=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec3 v; uniform vec3 sun,fogc; uniform float time;
      float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);} float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+1.),f.x),f.y);}
      float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*ns(p);p=p*2.03+vec2(17.1,9.2);a*=.5;}return s;}
      void main(){ vec3 d=normalize(v); float h=max(d.y,0.), s=max(dot(d,normalize(sun)),0.);
        vec3 c=mix(vec3(.42,.63,.86),vec3(.10,.28,.60),smoothstep(.05,.8,h)); c=mix(fogc,c,smoothstep(-.02,.2,h));
        vec2 q=d.xz/(h+.16)*1.05+vec2(time*.004,0.); float n=fbm(q+fbm(q*1.7)*.6), cl=smoothstep(.47,.8,n)*smoothstep(.015,.2,h), sh=fbm(q+normalize(sun.xz)*.13);
        vec3 lit=mix(vec3(.70,.74,.80),vec3(1.,.985,.96),clamp((n-sh)*3.2+.62,0.,1.)); c=mix(c,lit,cl*.86);
        c+=vec3(1.,.90,.72)*(pow(s,8.)*.10+pow(s,40.)*.26+pow(s,900.)*4.); c=mix(c,fogc*1.02+vec3(.07,.05,.0)*pow(s,3.),smoothstep(.12,-.02,d.y));
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1100, 32, 20), skyMat); sky.frustumCulled = false; sky.renderOrder = -10; root.add(sky);
  { // отражения неба в окнах и мягкий рассеянный свет
    const es = new THREE.Scene(), dome = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), skyMat.clone()); dome.material.uniforms.sun.value = sunDir; dome.material.toneMapped = false; es.add(dome);
    const gnd = new THREE.Mesh(new THREE.CircleGeometry(49, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xc3ccd8 })); gnd.position.y = -3; es.add(gnd);
    const pm = new THREE.PMREMGenerator(renderer); root.userData.env = pm.fromScene(es, 0.02).texture; pm.dispose();
  }

  /* ---------- мосты и ширина улицы ---------- */
  const bridge = new Set(); track.pts.forEach((p, i) => { if (isWater(p[0], p[1])) for (let k = -1; k <= 1; k++) bridge.add(i + k); });
  const at1 = (a, s) => { const k = Math.max(0, Math.min(a.length - 1.001, s / track.step)), i = Math.floor(k); return a[i] + (a[i + 1] - a[i]) * (k - i); };
  const clear = (s, side) => at1(side < 0 ? track.clL : track.clR, s);
  // есть ли место для боковой проезжей части с машинами
  const laneF = [-1, 1].map((side) => { const v = track.pts.map((_, i) => (clear(i * track.step, side) > hw + 11 && !bridge.has(i) ? 1 : 0)), o = v.map((_, i) => { let m = 1; for (let k = -5; k <= 5; k++) m = Math.min(m, v[Math.max(0, Math.min(v.length - 1, i + k))]); return m; }); return o.map((_, i) => { let t = 0; for (let k = -2; k <= 2; k++) t += o[Math.max(0, Math.min(o.length - 1, i + k))]; return t / 5; }); });
  const lane = (s, side) => at1(laneF[side < 0 ? 0 : 1], s), gapAt = (s, side) => (side < 0 ? track.gapL : track.gapR).has(Math.round(s / track.step)), brAt = (s) => bridge.has(Math.round(s / track.step));
  const L0 = hw + 3.1, L1 = hw + 8.1;

  /* ---------- снег улицы ---------- */
  {
    const step = phone ? 3 : 1.8, noise = (a, b) => { const h = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }, i = Math.floor(a), j = Math.floor(b), u = a - i, v = b - j, w = u * u * (3 - 2 * u), z = v * v * (3 - 2 * v); return (h(i, j) * (1 - w) + h(i + 1, j) * w) * (1 - z) + (h(i, j + 1) * (1 - w) + h(i + 1, j + 1) * w) * z; };
    const half = [0, 1.3, 2.6, 3.9, 5.2, 6.4, hw - 0.6, hw, hw + 0.45, hw + 0.9, hw + 1.35, hw + 1.8, hw + 2.25, hw + 2.7, hw + 3.1, L1 + 0.1, L1 + 0.6, L1 + 1.5, hw + 12.5, hw + 17, hw + 20];
    const cols = [...half.slice(1).map((d) => -d).reverse(), ...half], m = cols.length, rows = Math.ceil((track.length + 150) / step), per = Math.round(CH / step);
    const row = (r) => { const s = -60 + r * step; track.frame(s, 0, f); const br = brAt(s), o = { p: [], u: [], c: [] };
      for (const d of cols) {
        const a = Math.abs(d), side = Math.sign(d) || 1, gap = gapAt(s, side), ln = lane(s, side), t = (a - hw) / 3.1; let h = 0, v = 1;
        if (a <= hw) h = (noise(d * 0.55 + 40, s * 0.3) - 0.5) * 0.12 * Math.min(1, (hw - a) / 2 + 0.2);
        else if (a < L0 && !br) { const b = Math.sin(Math.min(1, Math.max(0, t)) * Math.PI); h = b * (gap ? 0.1 : 0.62 + noise(s * 0.33 + side * 50, a * 0.9) * 0.85) + (noise(s * 1.1, a * 1.7 + side * 9) - 0.5) * 0.3 * b; }
        else if (a >= L0 && a <= L1 + 0.2) h = br ? 0.12 : 0.14 * (1 - ln);
        else if (a <= hw + 17.1) h = br ? 0.12 : 0.2 + (a > L1 + 0.3 && a < L1 + 1 ? 0.28 * ln * (gap ? 0 : 1) * (0.5 + noise(s * 0.5, side * 7)) : 0);
        else h = -2.6;
        if (br && a > hw + 9) h = -1.2;
        // затенение у подножия сугробов
        if (a > hw - 0.6 && a < hw + 0.2) v = 0.93;
        o.p.push(f.x + f.ty * d, f.y + h, f.z + f.tx * d); o.u.push(d / 7.5, s / 7.5); o.c.push(v, v, Math.min(1, v * 1.02));
      } return o; };
    for (let c = 0; c * per < rows; c++) {
      const P = [], U = [], C = [], I = [], n = Math.min(per, rows - c * per); for (let r = 0; r <= n; r++) { const o = row(c * per + r); P.push(...o.p); U.push(...o.u); C.push(...o.c); }
      for (let r = 0; r < n; r++) for (let j = 0; j < m - 1; j++) { const a = r * m + j; I.push(a, a + 1, a + m + 1, a, a + m + 1, a + m); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); g.computeVertexNormals();
      const me = new THREE.Mesh(g, M.track); me.receiveShadow = true; group(chunkOf(-60 + c * per * step + CH / 2)).add(me);
    }
    // боковые проезды: мокрый асфальт со снежной кашей
    const W = new THREE.Color(1, 1, 1);
    for (const side of [-1, 1]) for (let s = 0; s < track.length; s += 4) { if (lane(s, side) < 0.75 || lane(s + 4, side) < 0.75) continue; const a = track.frame(s, side * (L0 + 0.1), {}), b = track.frame(s, side * L1, {}), c = track.frame(s + 4, side * L1, {}), d = track.frame(s + 4, side * (L0 + 0.1), {}), y = 0.035, q = [a, b, c, d].map((p) => [p.x, p.y + y, -p.z]); if (side < 0) q.reverse(); const uv = [[0, s / 10], [1, s / 10], [1, (s + 4) / 10], [0, (s + 4) / 10]]; B.quad(chunkOf(s), 'asphalt', ...q, side < 0 ? uv.reverse() : uv, W); }
  }

  /* ---------- земля вокруг ---------- */
  {
    const cell = phone ? 12 : 9, RR = 230; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const [x, y] of track.pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } x0 -= RR; y0 -= RR; x1 += RR; y1 += RR;
    const nx = Math.ceil((x1 - x0) / cell), ny = Math.ceil((y1 - y0) / cell), close = new Uint8Array((nx + 1) * (ny + 1)), rr = Math.ceil(RR / cell) - 1;
    for (let k = 0; k < track.n; k += 4) { const cx = Math.round((track.pts[k][0] - x0) / cell), cy = Math.round((track.pts[k][1] - y0) / cell); for (let j = -rr; j <= rr; j++) for (let i = -rr; i <= rr; i++) if (i * i + j * j < rr * rr) close[(cy + j) * (nx + 1) + cx + i] = 1; }
    const P = [], C = [], U = [], I = [], id = new Int32Array(close.length).fill(-1), Rn = rng(4), out = hw + 21;
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const k = j * (nx + 1) + i; if (!close[k]) continue; const x = x0 + i * cell, y = y0 + j * cell; let h = G(x, y); const d = track.lastDist, wet = isWater(x, y); h += d < out ? -1.6 * Math.min(1, (out - d) / 4) : (Rn() - 0.5) * 0.35; if (wet) h -= 4.5; id[k] = P.length / 3; P.push(x, h, -y); U.push(x / 9, y / 9); wet ? C.push(0.62, 0.74, 0.86) : C.push(0.97, 0.98, 1); }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = id[j * (nx + 1) + i], b = id[j * (nx + 1) + i + 1], c = id[(j + 1) * (nx + 1) + i], d = id[(j + 1) * (nx + 1) + i + 1]; if (a >= 0 && b >= 0 && c >= 0 && d >= 0) I.push(a, b, d, a, d, c); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); g.computeVertexNormals(); const me = new THREE.Mesh(g, M.snow); me.receiveShadow = true; root.add(me);
  }
  /* ---------- поперечные улицы ---------- */
  for (const st of data.streets) for (let i = 0; i + 3 < st.p.length; i += 2) {
    const ax = st.p[i] / 10, ay = st.p[i + 1] / 10, bx = st.p[i + 2] / 10, by = st.p[i + 3] / 10, L = Math.hypot(bx - ax, by - ay); if (L < 1) continue; const n = Math.ceil(L / 8), tx = (bx - ax) / L, ty = (by - ay) / L, w = Math.min(st.w, 15) / 2, col = new THREE.Color(1, 1, 1); let prev = null;
    for (let k = 0; k <= n; k++) { const x = ax + (tx * L * k) / n, y = ay + (ty * L * k) / n, h = G(x, y) + 0.3, d = track.lastDist, cur = d < hw + 20 || d > 170 ? null : [[x + ty * w, h, y - tx * w], [x - ty * w, h, y + tx * w], ((i * 13) % 7) + (L * k) / n / 10]; if (prev && cur) B.quad(chunkOf(track.nearest(x, y).s), 'asphalt', prev[0], cur[0], cur[1], prev[1], [[0, prev[2]], [0, cur[2]], [1, cur[2]], [1, prev[2]]], col); prev = cur; }
  }

  /* ---------- здания ---------- */
  const gateAx = [0.32, 0.947], gates = [[-714.6, -1137.6], [-654, -1158]], sq = (c, w) => { const [tx, ty] = gateAx, r = w / 2; return [[-1, -1], [1, -1], [1, 1], [-1, 1]].flatMap(([a, b]) => [(c[0] + ty * a * r + tx * b * r) * 10, (c[1] - tx * a * r + ty * b * r) * 10]); };
  const skip = (b) => { const n = b.p.length / 2; let x = 0, y = 0; for (let i = 0; i < b.p.length; i += 2) { x += b.p[i] / 10 / n; y += b.p[i + 1] / 10 / n; } return (n < 6 && gates.some((g) => Math.hypot(g[0] - x, g[1] - y) < 8)) || Math.hypot(x - 866, y - 709) < 12; };
  const extra = gates.flatMap((c) => [{ p: sq(c, 19), h: 33, k: 1, st: 1, c: '#efe2c8', t: 'gate' }, { p: sq(c, 14), h: 42, b: 33, k: 1, st: 1, c: '#efe2c8' }, { p: sq(c, 9.5), h: 46.5, b: 42, k: 1, st: 1, c: '#efe2c8' }]);
  const city = buildCity({ ...data, buildings: [...data.buildings.filter((b) => !skip(b)), ...extra] }, track, B, chunkOf, isWater); if (city.signMat) M.sign = city.signMat;
  const { polys, roadWalls, sweep } = city;
  const blocked = (x, y, r = 1.5) => isWater(x, y) || polys.some((q) => inside(x, y, q) || inside(x + r, y, q) || inside(x - r, y, q) || inside(x, y + r, q) || inside(x, y - r, q));
  const plain = (ch, g, c, m) => B.add(ch, 'plain', g, c, m), CREAM = 0xf6ecd8;

  /* Ворота Минска: пинакли, часы и герб */
  gates.forEach((c, gi) => {
    const n = track.nearest(...c); if (n.dist > 200) return; const ch = -1, y = G(...c), yaw = Math.atan2(gateAx[1], gateAx[0]) - Math.PI / 2, [tx, ty] = gateAx, P = (a, b) => [c[0] + ty * a + tx * b, c[1] - tx * a + ty * b];
    const pin = (a, b, h, s) => { const p = P(a, b); plain(ch, box(s, h * 0.5, s), CREAM, at(p[0], y + h0 + h * 0.25, p[1], yaw)); plain(ch, new THREE.ConeGeometry(s * 0.62, h * 0.6, 4).rotateY(Math.PI / 4), 0xfdfdfb, at(p[0], y + h0 + h * 0.78, p[1], yaw)); }; let h0 = 33.6;
    for (const a of [-8.6, 8.6]) for (const b of [-8.6, 8.6]) pin(a, b, 6, 1.7); h0 = 42.6; for (const a of [-6, 6]) for (const b of [-6, 6]) pin(a, b, 4.6, 1.3); for (const a of [-6, 0, 6]) for (const b of [-6, 0, 6]) if ((a === 0) !== (b === 0)) pin(a, b, 3.2, 0.9); h0 = 47; for (const a of [-4, 4]) for (const b of [-4, 4]) pin(a, b, 3.4, 0.9);
    for (let k = 0; k < 4; k++) { const an = yaw + k * Math.PI / 2, dx = Math.sin(an), dy = -Math.cos(an), p = [c[0] + dx * 7.35, c[1] + dy * 7.35], m = at(p[0], y + 38, p[1], an); // часы слева, герб справа
      const d = cyl(2.7, 2.7, 0.35, 28).rotateX(Math.PI / 2); plain(ch, d, 0xd8c9a8, m); plain(ch, cyl(2.25, 2.25, 0.42, 28).rotateX(Math.PI / 2), gi ? 0xc7b083 : 0x2a2c30, m);
      if (!gi) { for (let i = 0; i < 12; i++) plain(ch, box(0.14, i % 3 ? 0.35 : 0.6, 0.5).translate(0, 1.85, 0).rotateZ((i / 12) * 6.283), 0xf3e6c4, m); plain(ch, box(0.2, 1.3, 0.56).translate(0, 0.6, 0).rotateZ(-2.3), 0xf3e6c4, m); plain(ch, box(0.14, 1.8, 0.58).translate(0, 0.85, 0).rotateZ(-0.6), 0xf3e6c4, m); } else { plain(ch, new THREE.TorusGeometry(1.7, 0.28, 6, 20), 0x8f7a4e, m); plain(ch, cyl(0.95, 0.95, 0.6, 5).rotateX(Math.PI / 2), 0x9c2f26, m); } }
  });
  /* портики с колоннами */
  const column = (ch, x, y, base, h, r) => { plain(ch, cyl(r * 0.84, r, h - 1.3, 14), CREAM, at(x, base + 0.5 + (h - 1.3) / 2, y)); plain(ch, box(r * 2.5, 0.5, r * 2.5), CREAM, at(x, base + 0.25, y)); plain(ch, cyl(r * 1.35, r * 0.86, 0.8, 10), CREAM, at(x, base + h - 0.4, y)); };
  const portico = (w, n, h, ped, t0 = 0.5, width = null) => {
    const W = width || Math.min(w.L * 0.8, n * 3.4), dx = (w.e[0] - w.a[0]) / w.L, dy = (w.e[1] - w.a[1]) / w.L, cx = w.a[0] + dx * w.L * t0, cy = w.a[1] + dy * w.L * t0, P = (u, o) => [cx + dx * u + w.nx * o, cy + dy * u + w.ny * o], base = G(...P(0, 4)), ang = Math.atan2(dy, dx), hh = h, dep = 4.4;
    for (let k = 0; k < 4; k++) { const p = P(0, (dep + 2.4 - k * 0.7) / 2); plain(w.ch, box(W + 3 - k * 0.8, 0.28, dep + 2.4 - k * 0.7), 0xc9c4bc, at(p[0], base + 0.1 + k * 0.26, p[1], ang)); }
    for (let i = 0; i < n; i++) { const p = P(-W / 2 + (W * (i + 0.5)) / n, dep - 0.9); column(w.ch, p[0], p[1], base + 0.9, hh - 0.9, 0.62); }
    const ent = P(0, dep / 2); plain(w.ch, box(W + 0.6, 1.5, dep), CREAM, at(ent[0], base + hh + 0.75, ent[1], ang)); plain(w.ch, box(W + 1.8, 0.4, dep + 1), 0xfffaf0, at(ent[0], base + hh + 1.7, ent[1], ang));
    if (ped) { const s = new THREE.Shape(); s.moveTo(-W / 2 - 0.9, 0); s.lineTo(W / 2 + 0.9, 0); s.lineTo(0, ped); s.closePath(); const g = new THREE.ExtrudeGeometry(s, { depth: dep + 0.6, bevelEnabled: false }).translate(0, 0, -(dep + 0.6) / 2); plain(w.ch, g, 0xf3e6cc, at(ent[0], base + hh + 1.9, ent[1], ang));
      const L = Math.hypot(W / 2 + 0.9, ped), an = Math.atan2(ped, W / 2 + 0.9); for (const sg of [-1, 1]) { const p = P((sg * (W + 1.8)) / 4, dep / 2); B.add(w.ch, 'snow', box(L + 0.7, 0.5, dep + 1.5).rotateZ(-sg * an), 0xffffff, at(p[0], base + hh + 2.1 + ped / 2, p[1], ang)); }
      const o = P(0, dep + 0.36); plain(w.ch, new THREE.TorusGeometry(ped * 0.24, 0.16, 6, 18), 0xdac9a6, at(o[0], base + hh + 1.9 + ped * 0.36, o[1], ang)); for (const u of [-1, 1]) { const p = P(u * W * 0.17, dep + 0.36); plain(w.ch, box(W * 0.15, ped * 0.22, 0.24), 0xdac9a6, at(p[0], base + hh + 1.9 + ped * 0.2, p[1], ang)); } }
  };
  const face = (name, exact) => roadWalls.filter((w) => w.b.n && (exact ? w.b.n === name : w.b.n.startsWith(name)) && w.facing).sort((a, b) => b.L - a.L)[0];
  const kgb = face('КГБ', true);
  if (kgb) { portico(kgb, 6, 13.6, 4.4); const c = [kgb.a[0] - kgb.nx * 6, kgb.a[1] - kgb.ny * 6], y = kgb.top; // башенка-бельведер на углу
    plain(kgb.ch, box(8, 3.4, 8), 0xf0dfba, at(c[0], y + 1.7, c[1], 0.7)); for (let i = 0; i < 10; i++) column(kgb.ch, c[0] + Math.cos(i * 0.628) * 2.9, c[1] + Math.sin(i * 0.628) * 2.9, y + 3.4, 5.4, 0.3); plain(kgb.ch, cyl(1.9, 1.9, 5.4, 14), 0xe9d6ae, at(c[0], y + 6.1, c[1])); plain(kgb.ch, cyl(3.7, 3.5, 0.8, 20), 0xfffaf0, at(c[0], y + 9.2, c[1])); B.add(kgb.ch, 'snow', new THREE.SphereGeometry(3.2, 18, 8, 0, 7, 0, Math.PI / 2), 0xf3f5fa, at(c[0], y + 9.6, c[1], 0, 1, 0.75, 1)); plain(kgb.ch, new THREE.ConeGeometry(0.5, 7, 8), 0x9aa1a5, at(c[0], y + 15.2, c[1])); }
  const post = face('Главпочтамт'); if (post) portico(post, 8, 13.4, 0);
  const club = face('Центральный Дом Офицеров'); if (club) portico(club, 8, 15, 0);
  { // Дворец профсоюзов: храмовый фасад с фронтоном к проспекту
    const c = [97, 117], n = track.nearest(...c), mid = (b) => { const k = b.p.length / 2; let x = 0, y = 0; for (let i = 0; i < b.p.length; i += 2) { x += b.p[i] / 10 / k; y += b.p[i + 1] / 10 / k; } return Math.hypot(x - 97, y - 117); }, big = data.buildings.find((b) => b.k && b.r === 'g' && b.h === 20 && mid(b) < 3); // средний из трёх поперечных объёмов
    if (big && n.dist < 140) { const q = []; for (let i = 0; i < big.p.length; i += 2) q.push([big.p[i] / 10, big.p[i + 1] / 10]); const o = obb(q), vm = (o.v0 + o.v1) / 2, A = track.nearest(...o.at(o.u0, vm)).dist, Z = track.nearest(...o.at(o.u1, vm)).dist, u = A < Z ? o.u0 : o.u1, e1 = o.at(u, A < Z ? o.v1 : o.v0), e2 = o.at(u, A < Z ? o.v0 : o.v1), L = Math.hypot(e2[0] - e1[0], e2[1] - e1[1]); portico({ a: e1, e: e2, L, nx: (e2[1] - e1[1]) / L, ny: -(e2[0] - e1[0]) / L, ch: chunkOf(n.s) }, 10, 15.5, 7, 0.5, 33); }
  }
  { // площадь Победы: обелиск, ступени, Вечный огонь, буквы на полукруглых домах
    const [x, y] = [866, 709], n = track.nearest(x, y);
    if (n.dist < 200) {
      const ch = -1, b = G(x, y) - 0.6, a = 0.72; for (let k = 0; k < 6; k++) plain(ch, cyl(15 - k * 1.5, 15 - k * 1.5, 0.45, 40), k % 2 ? 0xb9b4b2 : 0xd9d7d6, at(x, b + 0.4 + k * 0.42, y));
      plain(ch, box(7.2, 5, 7.2), 0x8d8684, at(x, b + 5.2, y, a)); plain(ch, box(8, 0.7, 8), 0xa39c99, at(x, b + 7.9, y, a)); for (let k = 0; k < 4; k++) plain(ch, box(5.4, 2.9, 0.3).translate(0, 0, 3.7).rotateY(k * Math.PI / 2), 0x6b5a42, at(x, b + 5.2, y, a));
      plain(ch, cyl(1.45 * 1.35, 2.5 * 1.35, 27, 4).rotateY(Math.PI / 4), 0x9f9896, at(x, b + 21.7, y, a)); plain(ch, box(3.2, 0.9, 3.2), 0xb8b1ae, at(x, b + 35.4, y, a)); plain(ch, new THREE.TorusGeometry(1.6, 0.35, 6, 14), 0xc9a54a, at(x, b + 38, y, a + 0.2));
      const star = new THREE.Shape(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.75 : 1.9, t = Math.PI / 2 + (i * Math.PI) / 5; star[i ? 'lineTo' : 'moveTo'](Math.cos(t) * r, Math.sin(t) * r); } plain(ch, new THREE.ExtrudeGeometry(star, { depth: 0.5, bevelEnabled: false }).translate(0, 0, -0.25), 0xb3261e, at(x, b + 38, y, a + 0.2));
      for (let i = 0; i < 8; i++) { const t = i * 0.785 + 0.4; plain(ch, box(1.6, 0.9, 1.1), 0x857e7c, at(x + Math.cos(t) * 18, b + 0.9, y + Math.sin(t) * 18, t)); plain(ch, box(1.5, 0.16, 1), 0xffffff, at(x + Math.cos(t) * 18, b + 1.42, y + Math.sin(t) * 18, t)); }
      const L = (word, ang0) => { // луч от обелиска до фасада
        const hit = (t) => { let best = null; for (const w of roadWalls) { if (w.top - w.y < 7) continue; const dx = Math.cos(t), dy = Math.sin(t), ex = w.e[0] - w.a[0], ey = w.e[1] - w.a[1], den = dx * ey - dy * ex; if (Math.abs(den) < 1e-6) continue; const wx = w.a[0] - x, wy = w.a[1] - y, r = (wx * ey - wy * ex) / den, u = (wx * dy - wy * dx) / den; if (r > 25 && r < 150 && u >= 0 && u <= 1 && (!best || r < best.r)) best = { r, w }; } return best; };
        const N = 90, ok = Array.from({ length: N }, (_, i) => hit(ang0 - 0.75 + (i / N) * 1.5)); let bestRun = null, st = -1; // самый длинный фасад в этом секторе
        for (let i = 0; i <= N; i++) { const c = i < N && ok[i], cut = c && i && ok[i - 1] && Math.abs(ok[i - 1].r - c.r) > 6; if (c && st < 0) st = i; if ((!c || cut) && st >= 0) { if (!bestRun || i - st > bestRun[1] - bestRun[0]) bestRun = [st, i - 1]; st = cut ? i : -1; } }
        if (!bestRun) return; const mid = ang0 - 0.75 + (((bestRun[0] + bestRun[1]) / 2) / N) * 1.5, rr = hit(mid)?.r || 60; let lq = null;
        word.split('').forEach((chh, i) => { if (chh === ' ') return; const t = mid - ((i - (word.length - 1) / 2) * 3.5) / rr, h = hit(t), q = h && Math.abs(h.r - rr) < 14 ? h : lq; if (!q) return; lq = q; const m = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 3.6), letter(chh)); m.position.set(x + Math.cos(t) * (q.r + 0.6), q.w.top + 3.4, -(y + Math.sin(t) * (q.r + 0.6))); m.lookAt(x, m.position.y, -y); group(-1).add(m); }); };
      const cacheL = {}, letter = (c) => (cacheL[c] ??= new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, transparent: true, alphaTest: 0.3, map: canvasTex(64, 80, (g) => { g.fillStyle = '#c4211b'; g.font = '800 74px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(c, 32, 44); }, false) }));
      const t = track.tan[n.i], fw = Math.atan2(t[1], t[0]); L('ПОДВИГ НАРОДА', fw + 0.62); L('БЕССМЕРТЕН', fw - 0.62);
    }
  }
  { // ёлка на Октябрьской
    const n = track.nearest(66, 92); if (n.dist < 90) { for (let k = 0; k < 12; k++) { track.frame(n.s + (k % 2 ? 1 : -1) * k * 5, n.d < 0 ? -hw - 24 : hw + 24, f); if (!blocked(f.x, -f.z, 6)) break; } const ch = chunkOf(n.s), Rx = rng(31); plain(ch, cyl(0.6, 0.8, 3), 0x5b4433, T(f.x, f.y + 1.2, f.z)); for (let k = 0; k < 9; k++) plain(ch, rough(new THREE.ConeGeometry(6.4 - k * 0.66, 4.4, 18, 2), 0.1, k), k % 2 ? 0x1f4a35 : 0x28573f, T(f.x, f.y + 4 + k * 2.1, f.z)); for (let k = 0; k < 150; k++) { const t = Rx(), a = k * 2.4, r = 6.3 * (1 - t) + 0.3; B.add(ch, 'metal', new THREE.SphereGeometry(0.26, 7, 5), [0xc22a22, 0xd9a93a, 0xe9eef2, 0x2f62a8][k % 4], T(f.x + Math.cos(a) * r, f.y + 2.6 + t * 19.5, f.z + Math.sin(a) * r)); } B.add(ch, 'metal', new THREE.OctahedronGeometry(1.1), 0xd9a93a, T(f.x, f.y + 23.6, f.z)); }
  }

  /* ---------- уличная мебель ---------- */
  const inst = {}, put = (kind, ch, m, extra) => ((inst[kind] ??= new Map()).get(ch) || inst[kind].set(ch, []).get(ch)).push([m.clone(), extra]);
  const lampG = (() => { // пятирожковый фонарь на гранитной тумбе
    const g = [], c = 0x8f989d, a = (q, k, m) => g.push(paint(q, k, m)); a(box(0.95, 1.3, 0.95), 0x9b9894, T(0, 0.65, 0)); a(box(1.15, 0.22, 1.15), 0xaaa7a3, T(0, 0.15, 0)); a(box(1.1, 0.16, 1.1), 0xaaa7a3, T(0, 1.36, 0)); a(rough(new THREE.SphereGeometry(0.62, 10, 6, 0, 7, 0, 1.57), 0.12), 0xffffff, T(0, 1.42, 0, 1, 0.38, 1)); a(rough(new THREE.SphereGeometry(1.1, 10, 6, 0, 7, 0, 1.57), 0.2), 0xfafcff, T(0, 0, 0, 1, 0.5, 1));
    a(cyl(0.12, 0.22, 7.4, 10), c, T(0, 5, 0)); for (const y of [1.9, 5.6, 8.1]) a(cyl(0.24, 0.24, 0.18, 10), c, T(0, y, 0)); a(new THREE.ConeGeometry(0.12, 0.9, 8), c, T(0, 9.6, 0)); a(cyl(0.07, 0.12, 0.9, 8), c, T(0, 9, 0));
    for (let i = 0; i < 5; i++) { const an = (i / 5) * 6.283, m = new THREE.Matrix4().makeRotationY(an).premultiply(new THREE.Matrix4().makeTranslation(0, 8.25, 0)); a(new THREE.TorusGeometry(0.52, 0.055, 5, 12, Math.PI).translate(0.58, 0.2, 0), c, m); a(cyl(0.2, 0.09, 0.22, 10).translate(1.1, 0.12, 0), c, m); a(new THREE.SphereGeometry(0.31, 14, 10).translate(1.1, -0.2, 0), 0xf4f1e6, m); a(new THREE.SphereGeometry(0.26, 10, 5, 0, 7, 0, 1.4).scale(1, 0.55, 1).translate(1.1, 0.2, 0), 0xffffff, m); }
    return mergeGeometries(g);
  })();
  const hedgeG = (() => { const g = [], Rh = rng(8); for (let i = 0; i < 5; i++) { const x = -1.6 + i * 0.8; g.push(paint(rough(new THREE.IcosahedronGeometry(0.62, 2), 0.34, i), i % 2 ? 0x5e4c42 : 0x6d594c, T(0, 0.34, x, 1, 0.75, 1)), paint(rough(new THREE.SphereGeometry(0.62, 12, 7, 0, 7, 0, 1.5), 0.13, i + 9), 0xfdfeff, T((Rh() - 0.5) * 0.1, 0.52, x, 1.02, 0.62, 1.02))); } return mergeGeometries(g); })();
  const poleG = mergeGeometries([0xd9541e, 0xf4f4f2, 0xd9541e, 0xf4f4f2, 0xd9541e].map((c, i) => paint(cyl(0.035, 0.035, 0.3, 7), c, T(0, 0.15 + i * 0.3, 0))));
  for (let s = 15; s < track.length - 30; s += 9) for (const side of [-1, 1]) { track.frame(s, side * (hw + 0.35), f); put('pole', chunkOf(s), mat(f.x, f.y, f.z, f.yaw + s, 1, 1, 1, Math.sin(s * 7) * 0.06)); }
  const car = carGeometry();
  const near = data.poi.trees, treeAt = (x, y, h, s) => put('tree' + ((x * 7 | 0) & 1), chunkOf(track.nearest(x, y).s), mat(x, h, -y, R() * 3, s, s * (0.92 + R() * 0.16), s));
  for (const [x, y] of near) { const n = track.nearest(x, y); if (Math.abs(n.d) < hw + 1.4 && n.dist < hw + 1.4) continue; if (n.dist > hw + 2.6 && n.dist < L1 + 0.8 && lane(n.s, n.d) > 0.3) continue; if (!blocked(x, y, 0.8)) treeAt(x, y, (n.dist < hw + 18 ? track.frame(n.s, n.d, f).y : G(x, y)) - 0.1, 0.8 + R() * 0.35); }
  for (let s = -20, k = 0; s < track.length + 40; s += 9, k++) for (const side of [-1, 1]) {
    const ch = chunkOf(s), gap = gapAt(s, side), br = brAt(s), cl = clear(s, side), ln = lane(s, side);
    if (k % 4 === (side > 0 ? 0 : 2) && !gap) { track.frame(s, side * (hw + (cl < hw + 3.2 ? 0.9 : 1.55)), f); if (!blocked(f.x, -f.z, 0.3) || br) put('lamp', ch, mat(f.x, f.y + 0.15, f.z, f.yaw + k)); }
    if (br || gap) continue;
    const dT = ln > 0.5 ? L1 + 1.9 : hw + 4.4;
    if (k % 2 === 1 && cl > dT + 2.2) { track.frame(s + R() * 2, side * dT, f); if (!blocked(f.x, -f.z, 1.3) && !near.some((t) => Math.hypot(t[0] - f.x, t[1] + f.z) < 6)) treeAt(f.x, -f.z, f.y, 0.8 + R() * 0.3); }
    if (k % 7 < 4 && ln > 0.9 && k % 4 !== (side > 0 ? 0 : 2)) { track.frame(s, side * (hw + 2.35), f); put('hedge', ch, mat(f.x, f.y + 0.45, f.z, f.yaw, 1, 1, 1 + R() * 0.3)); }
    if (ln > 0.95 && R() < 0.42) { track.frame(s, side * (L1 - 1.35), f); put('car', ch, mat(f.x, f.y + 0.03, f.z, f.yaw + (side < 0 ? Math.PI : 0) + (R() - 0.5) * 0.04, 1, 1, 1, side < 0 ? -f.pitch : f.pitch), CAR_COLORS[(R() * CAR_COLORS.length) | 0]); }
  }
  const parks = data.parks.map((w) => { const q = []; for (let i = 0; i < w.length; i += 2) q.push([w[i], w[i + 1]]); return q; });
  for (let k = 0; k < (phone ? 2200 : 5200); k++) { const i = (R() * track.n) | 0, a = R() * 6.28, r = hw + 22 + R() * 85, x = track.pts[i][0] + Math.cos(a) * r, y = track.pts[i][1] + Math.sin(a) * r, park = parks.some((q) => inside(x, y, q)); if ((!park && R() > 0.1) || R() > 0.4 || blocked(x, y, 3)) continue; const h = G(x, y); if (track.lastDist > hw + 21) treeAt(x, y, h - 0.2, 0.85 + R() * 0.5); }
  const twig = [11, 29].map((q) => new THREE.MeshStandardMaterial({ map: treeTex(q), alphaTest: 0.42, side: THREE.DoubleSide, roughness: 1, envMapIntensity: 0.9 }));
  const pg = new THREE.PlaneGeometry(8.4, 8.4).translate(0, 4.15, 0), cross = mergeGeometries([pg, pg.clone().rotateY(Math.PI / 3), pg.clone().rotateY((2 * Math.PI) / 3)]); { const n = cross.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, sunDir.x * 0.5, 0.8, sunDir.z * 0.5); }
  const flipFix = (m) => { m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;'); }; return m; }; twig.forEach(flipFix);
  const KIND = { pole: [poleG, M.plain], lamp: [lampG, M.metal], hedge: [hedgeG, M.plain], tree0: [cross, twig[0]], tree1: [cross, twig[1]], car: [car.rest, M.metal], balcony: [balconyGeo(), M.plain] };
  for (const [ch, m] of city.balcony) put('balcony', ch, m);
  for (const kind in inst) for (const [ch, list] of inst[kind]) {
    const mk = (g, m) => { const q = new THREE.InstancedMesh(g, m, list.length); list.forEach(([t], i) => q.setMatrixAt(i, t)); q.castShadow = true; q.receiveShadow = !kind.startsWith('tree'); q.computeBoundingSphere(); group(ch).add(q); return q; };
    mk(...KIND[kind]); if (kind === 'car') { const b = mk(car.body, M.metal), c = new THREE.Color(); list.forEach(([, k], i) => b.setColorAt(i, c.set(k))); }
  }

  /* метро, остановки, скульптуры */
  const mTex = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, map: canvasTex(128, 128, (g) => { g.fillStyle = '#1d4fa0'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#fff'; g.font = '800 100px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('М', 64, 70); }, false) });
  const push = (x, y, min) => { const n = track.nearest(x, y); if (n.dist > 100) return null; const d = n.dist < min ? Math.sign(n.d || 1) * min : n.d; if (n.dist < hw + 22) { track.frame(n.s, d, f); return { x: f.x, y: -f.z, h: f.y + 0.18, yaw: f.yaw, ch: chunkOf(n.s), s: n.s, d }; } return { x, y, h: G(x, y), yaw: track.frame(n.s, 0, f).yaw, ch: chunkOf(n.s), s: n.s, d }; };
  for (const [x, y] of data.poi.metro) { const p = push(x, y, L1 + 2.2); if (!p || blocked(p.x, p.y, 1)) continue; plain(p.ch, cyl(0.07, 0.07, 4.4, 8), 0x6d757b, at(p.x, p.h + 2.2, p.y)); const m = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.15), mTex); m.position.set(p.x, p.h + 4.6, -p.y + 0.08); m.rotation.y = p.yaw; group(p.ch).add(m); plain(p.ch, box(1.2, 0.14, 0.2), 0xffffff, at(p.x, p.h + 5.24, p.y, p.yaw)); for (const k of [-1.6, 1.6]) plain(p.ch, box(0.35, 1.1, 6), 0x9c9793, at(p.x + Math.cos(p.yaw) * (k + 2.4), p.h + 0.5, p.y + Math.sin(p.yaw) * (k + 2.4), p.yaw)); plain(p.ch, box(3.2, 0.1, 5.8), 0x33383c, at(p.x + Math.cos(p.yaw) * 2.4, p.h + 0.06, p.y + Math.sin(p.yaw) * 2.4, p.yaw)); }
  for (const [x, y] of data.poi.bus) { const p = push(x, y, L1 + 1.9); if (!p || p.d === 0 || Math.abs(p.d) > hw + 16 || blocked(p.x, p.y, 1.5)) continue; const A = (g, c, dx, dy, dz) => plain(p.ch, g.translate(dx, dy, dz), c, at(p.x, p.h, p.y, p.yaw)); A(box(1.7, 0.12, 4.4), 0x3d464d, 0, 2.5, 0); A(box(1.75, 0.2, 4.5), 0xffffff, 0, 2.66, 0); for (const z of [-2.1, 2.1]) for (const q of [-0.75, 0.75]) A(box(0.09, 2.5, 0.09), 0x4a545b, q, 1.25, z); B.add(p.ch, 'metal', box(0.05, 1.8, 4.1).translate(p.d > 0 ? 0.75 : -0.75, 1.4, 0), 0x9fb6c2, at(p.x, p.h, p.y, p.yaw)); A(box(0.45, 0.08, 3), 0x7a5a3e, p.d > 0 ? 0.4 : -0.4, 0.55, 0); }
  const figure = (p, s, c) => { const A = (g, k, dx, dy) => plain(p.ch, g.scale(s, s, s).translate(dx * s, dy * s, 0), k, at(p.x, p.h, p.y, p.yaw + 0.4)); A(box(1.5, 1.7, 1.5), 0x8b8582, 0, 0.85); A(box(1.7, 0.16, 1.7), 0xffffff, 0, 1.78); A(cyl(0.34, 0.5, 1.7, 9), c, 0, 2.7); A(new THREE.SphereGeometry(0.42, 9, 7), c, 0, 3.5); A(new THREE.SphereGeometry(0.24, 10, 8), c, 0, 4.12); A(cyl(0.11, 0.13, 1.1, 7).rotateZ(0.35), c, 0.45, 3.05); A(cyl(0.11, 0.13, 1.1, 7).rotateZ(-0.3), c, -0.43, 3.05); A(new THREE.SphereGeometry(0.22, 8, 5, 0, 7, 0, 1.5), 0xffffff, 0, 4.22); };
  let figs = 0; for (const [x, y, type] of data.poi.art) { if (!/statue|sculpture|bust/.test(type) || figs > 40) continue; const p = push(x, y, L1 + 2); if (!p || blocked(p.x, p.y, 1.2)) continue; figs++; figure(p, 0.72, 0x4f5148); }
  { const n = track.nearest(1363, 1483); if (n.dist < 120) figure({ x: 1363, y: 1483, h: G(1363, 1483), yaw: track.frame(n.s, 0, f).yaw + Math.PI, ch: chunkOf(n.s) }, 2.3, 0x43453f); }

  /* перила мостов */
  for (const i of bridge) for (const side of [-1, 1]) { for (let k = 0; k < 3; k++) { track.frame(i * track.step + k * 2, side * (hw + 8.6), f); plain(chunkOf(i * track.step), box(0.34, 1.15, 0.34), 0x4b5257, mat(f.x, f.y + 0.65, f.z, f.yaw)); plain(chunkOf(i * track.step), box(0.12, 0.08, 2.1), 0x4b5257, mat(f.x, f.y + 0.7, f.z, f.yaw)); plain(chunkOf(i * track.step), box(0.3, 0.2, 2.1), 0xffffff, mat(f.x, f.y + 1.28, f.z, f.yaw)); } track.frame(i * track.step, side * (hw + 9.1), f); plain(chunkOf(i * track.step), box(0.9, 3, track.step * 1.06), 0xb5afa8, mat(f.x, f.y - 1.4, f.z, f.yaw)); }

  /* таблички улиц, старт и финиш */
  const signs = {};
  for (let s = 60; s < track.length; s += 380) { const name = track.nameAt(s + 20); signs[name] ??= new THREE.MeshStandardMaterial({ roughness: 0.4, map: canvasTex(1024, 160, (g, w, h) => { g.fillStyle = '#1c4594'; g.fillRect(0, 0, w, h); g.strokeStyle = '#fff'; g.lineWidth = 7; g.strokeRect(11, 11, w - 22, h - 22); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 74px Arial, sans-serif'; g.fillText(name, w / 2, h / 2 + 4, w - 70); }, false) });
    track.frame(s, hw + 1.6, f); const m = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 0.69), signs[name]), ya = f.yaw - 0.22, ch = chunkOf(s); m.position.set(f.x, f.y + 3.5, f.z); m.rotation.y = ya; group(ch).add(m); plain(ch, box(4.5, 0.16, 0.24), 0xffffff, mat(f.x, f.y + 3.92, f.z, ya)); plain(ch, box(4.4, 0.7, 0.05), 0x5b646a, mat(f.x - Math.sin(ya) * 0.05, f.y + 3.5, f.z - Math.cos(ya) * 0.05, ya)); for (const k of [-1.8, 1.8]) plain(ch, cyl(0.05, 0.05, 3.9, 6), 0x7d868c, mat(f.x + Math.cos(ya) * k, f.y + 1.9, f.z - Math.sin(ya) * k - 0.08)); }
  const arch = (s, text) => { track.frame(s, 0, f); const w = hw * 2 + 1, m = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 11), new THREE.MeshStandardMaterial({ roughness: 0.8, side: THREE.DoubleSide, map: canvasTex(1408, 128, (g, W, H) => { g.fillStyle = '#232c36'; g.fillRect(0, 0, W, H); g.fillStyle = '#fff'; g.font = '700 78px "Roboto Condensed", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, W / 2, H / 2 + 5); }, false) })); m.position.set(f.x, f.y + 6.6, f.z); m.rotation.y = f.yaw; m.castShadow = true; group(chunkOf(s)).add(m); for (const k of [-1, 1]) plain(chunkOf(s), box(0.4, 7.6, 0.4), 0x59636b, mat(f.x + Math.cos(f.yaw) * k * w * 0.5, f.y + 3.8, f.z - Math.sin(f.yaw) * k * w * 0.5, f.yaw)); };
  arch(track.length - 40, 'ФІНІШ');

  B.build(M, group, { asphalt: true, sign: true });

  /* ---------- лёгкий снег в воздухе ---------- */
  const view = { value: 800 };
  { const N = phone ? 500 : 1000, P = new Float32Array(N * 3), Rq = rng(3); for (let i = 0; i < N * 3; i++) P[i] = Rq(); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { time: { value: 0 }, cam: { value: new THREE.Vector3() }, view }, vertexShader: `uniform float time,view; uniform vec3 cam; varying float a; void main(){ vec3 B=vec3(46.,24.,46.); vec3 p=position*B; p.y-=time*(1.1+position.x*.9); p.x+=sin(time*.7+position.z*40.)*1.2; p=mod(p-cam+B*.5,B)-B*.5+cam; vec4 q=modelViewMatrix*vec4(p,1.); float z=-q.z; a=smoothstep(.8,3.,z)*smoothstep(24.,10.,z)*.8; gl_PointSize=(.03+position.y*.035)*view/max(z,.5); gl_Position=projectionMatrix*q; }`, fragmentShader: 'varying float a; void main(){ float r=length(gl_PointCoord-.5); gl_FragColor=vec4(1.,1.,1.,smoothstep(.5,.15,r)*a); }' });
    const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = 6; root.add(p); ticks.push((t, cam) => { m.uniforms.time.value = t; m.uniforms.cam.value.copy(cam); sky.position.copy(cam); skyMat.uniforms.time.value = t; }); }

  const places = PLACES.flatMap(([label, name, xy]) => { let p = xy; if (!p) { const k = name.replace('=', ''), ok = (n) => n && (name[0] === '=' ? n === k : n.startsWith(k)), b = data.buildings.find((q) => ok(q.n)), l = data.land.find((q) => ok(q.n)); if (l) p = [l.x, l.y]; else if (b) { let x = 0, y = 0; const n = b.p.length / 2; for (let i = 0; i < b.p.length; i += 2) { x += b.p[i] / 10 / n; y += b.p[i + 1] / 10 / n; } p = [x, y]; } else return []; } const n = track.nearest(...p); return n.dist < 190 && n.s > 5 ? [{ label: label.replace('\u0301', ''), s: n.s, d: n.d }] : []; }).sort((a, b) => a.s - b.s);
  return { root, places, bridges: [...bridge].map((i) => i * track.step), view, sunDir, lane, clear,
    update(t, cam, s) { ticks.forEach((u) => u(t, cam)); for (const [c, g] of chunks) g.visible = c < 0 || (c * CH > s - CH * 1.7 && c * CH < s + (phone ? 420 : 620)); } };
}
