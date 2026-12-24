// Сноубордист: гладкая фигура в куртке и штанах, повторяет наклон, присед и руки игрока.
// Одежда строится один раз как «надутая» поверхность вокруг скелета и потом гнётся костями.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
const v = (x, y, z) => new THREE.Vector3(x, y, z), lerp = (a, b, k) => a + (b - a) * k;

/* ---------- поза: где находятся суставы ---------- */
function ik(a, b, l1, l2, hint) { // локоть или колено между двумя точками
  const d = b.clone().sub(a), L = Math.min(d.length(), (l1 + l2) * 0.998), n = d.clone().normalize(), x = (L * L + l1 * l1 - l2 * l2) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const p = hint.clone().addScaledVector(n, -hint.dot(n)).normalize(); return a.clone().addScaledVector(n, x).addScaledVector(p, h);
}
function pose(L, C, air, arms, bob = 0) {
  const J = {}, y = 0.9 - C * 0.3 + bob; // доска вдоль Z, нос к −Z, грудь к +X и вперёд
  J.hip = v(-0.1 - C * 0.1, y, 0.02); J.chest = v(J.hip.x + 0.14 + C * 0.17 + L * 0.13, y + 0.45 - C * 0.07, -0.07 - C * 0.07); J.neck = J.chest.clone().add(v(0.03 + L * 0.02 + C * 0.03, 0.15, -0.02));
  J.legs = [-1, 1].map((s) => { const foot = v(0.0, 0.19, s * 0.28), top = J.hip.clone().add(v(0.02, -0.02, s * 0.1)); return [top, ik(top, foot, 0.42, 0.42, v(1, 0.1, s * 0.45)), foot]; });
  J.arms = [-1, 1].map((s) => { const sh = J.chest.clone().add(v(s * 0.13 + 0.02, 0.05, s * 0.13 - 0.02)); const q = arms[s < 0 ? 0 : 1], w = sh.clone().add(q.w); return [sh, ik(sh, w, 0.27, 0.27, q.hint), w]; });
  return J;
}
const IDLE = (s, L, air, C) => v(s * 0.38 + 0.02, -0.26 + air * 0.3 - s * L * 0.24 + C * 0.05, (s < 0 ? -0.2 : 0.08) - 0.03);

/* ---------- гладкая поверхность по расстояниям до костей (surface nets) ---------- */
function net(sdf, lo, hi, h) {
  const n = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / h) + 1), [X, Y, Z] = n, F = new Float32Array(X * Y * Z), id = new Int32Array(X * Y * Z).fill(-1), P = [], I = [];
  for (let k = 0, i = 0; k < Z; k++) for (let j = 0; j < Y; j++) for (let q = 0; q < X; q++, i++) F[i] = sdf(lo[0] + q * h, lo[1] + j * h, lo[2] + k * h);
  const S = [1, X, X * Y];
  for (let k = 0; k < Z - 1; k++) for (let j = 0; j < Y - 1; j++) for (let q = 0; q < X - 1; q++) {
    const o = q + j * X + k * X * Y; let m = 0, sx = 0, sy = 0, sz = 0;
    for (let c = 0; c < 8; c++) for (let a = 0; a < 3; a++) if (!(c & (1 << a))) {
      const A = o + (c & 1) * S[0] + ((c >> 1) & 1) * S[1] + ((c >> 2) & 1) * S[2], f0 = F[A], f1 = F[A + S[a]]; if (f0 < 0 === f1 < 0) continue;
      const t = f0 / (f0 - f1), p = [c & 1, (c >> 1) & 1, (c >> 2) & 1]; p[a] += t; sx += p[0]; sy += p[1]; sz += p[2]; m++;
    }
    if (m) { id[o] = P.length / 3; P.push(lo[0] + (q + sx / m) * h, lo[1] + (j + sy / m) * h, lo[2] + (k + sz / m) * h); }
  }
  for (let k = 1; k < Z - 1; k++) for (let j = 1; j < Y - 1; j++) for (let q = 1; q < X - 1; q++) {
    const o = q + j * X + k * X * Y;
    for (let a = 0; a < 3; a++) { const neg = F[o] < 0; if (neg === F[o + S[a]] < 0) continue; const u = S[(a + 1) % 3], w = S[(a + 2) % 3], A = id[o], B = id[o - u], C = id[o - u - w], D = id[o - w]; if (A < 0 || B < 0 || C < 0 || D < 0) continue; neg ? I.push(A, B, C, A, C, D) : I.push(A, C, B, A, D, C); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return g;
}
const seg = (x, y, z, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy + (z - a.z) * dz) / (dx * dx + dy * dy + dz * dz))); return [Math.hypot(x - a.x - dx * t, y - a.y - dy * t, z - a.z - dz * t), t]; };
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };

const FOLD = `varying vec3 vR, vI;
  float hh(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
  float nn(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(hh(i),hh(i+vec3(1,0,0)),f.x),mix(hh(i+vec3(0,1,0)),hh(i+vec3(1,1,0)),f.x),f.y),mix(mix(hh(i+vec3(0,0,1)),hh(i+vec3(1,0,1)),f.x),mix(hh(i+vec3(0,1,1)),hh(i+vec3(1,1,1)),f.x),f.y),f.z);}
  float fold(vec3 p){ float a=nn(p*vec3(7.,17.,7.)+nn(p*6.)*2.2), b=nn(p*vec3(15.,38.,15.)+a*2.); return (1.-abs(a*2.-1.))*.013+b*.004; }`;
function cloth(color, roughness) {
  const m = new THREE.MeshStandardMaterial({ roughness, envMapIntensity: 0.75 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aRest; attribute vec3 aInfo; varying vec3 vR; varying vec3 vI;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvR=aRest; vI=aInfo;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + FOLD).replace('#include <color_fragment>', color)
      .replace('#include <normal_fragment_maps>', `float bh=fold(vR); vec2 dH=vec2(dFdx(bh),dFdy(bh)); vec3 sX=dFdx(-vViewPosition), sY=dFdy(-vViewPosition), R1=cross(sY,normal), R2=cross(normal,sX); float dt=dot(sX,R1)*faceDirection; normal=normalize(abs(dt)*normal-sign(dt)*(dH.x*R1+dH.y*R2));`);
  };
  m.customProgramCacheKey = () => color; // куртка и штаны — разные шейдеры
  return m;
}
const JACKET = `{ vec3 c=vec3(.045,.05,.06); float a=vI.x, h=vI.y;
  if(vI.z<0.){ float d=vR.z*.55+vR.x*.25; if(h>.60+d*.35 && h<.93+d*.2) c=vec3(.80,.81,.83); if(h>.50+d*.35 && h<.60+d*.35) c=vec3(.62,.035,.03); if(abs(h-.93-d*.2)<.012) c=vec3(.02); }
  else { if(a>.18&&a<.62) c=vec3(.80,.81,.83); if(a>.62&&a<.74) c=vec3(.62,.035,.03); if(a>1.72) c=vec3(.02); }
  diffuseColor.rgb*=c*(.86+.28*nn(vR*60.)); }`;
const PANTS = `{ vec3 c=vec3(.022,.024,.03); if(abs(vI.x-1.02)<.05) c=vec3(.035,.038,.045); diffuseColor.rgb*=c*(.85+.3*nn(vR*70.)); }`;

export class Rider {
  constructor() {
    this.root = new THREE.Group(); this.body = new THREE.Group(); this.root.add(this.body);
    const S = (c, r = 0.6, e = 0.8, m = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, envMapIntensity: e, metalness: m });
    const add = (g, m, p = this.body) => { const q = new THREE.Mesh(g, m); q.castShadow = q.receiveShadow = true; p.add(q); return q; };
    const black = S(0x15171a, 0.55), dark = S(0x24272c, 0.6);

    /* доска */
    this.board = new THREE.Group(); this.body.add(this.board);
    const g = new THREE.BoxGeometry(0.27, 0.022, 1.56, 6, 1, 40), a = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < a.count; i++) { const x = a.getX(i), z = a.getZ(i), t = Math.abs(z) / 0.78, tip = Math.max(0, t - 0.8) / 0.2; uv.setXY(i, x / 0.27 + 0.5, z / 1.56 + 0.5); a.setX(i, x * (0.88 + 0.12 * Math.min(1, t * 1.2)) * Math.sqrt(Math.max(0.03, 1 - tip * tip * 0.97))); a.setY(i, a.getY(i) + tip * tip * 0.1 + 0.012 * Math.max(0, 1 - t * 1.6)); }
    g.computeVertexNormals();
    const c = document.createElement('canvas'); c.width = 128; c.height = 740; const x = c.getContext('2d'); // рисунок: орнамент и косые полосы
    x.fillStyle = '#15171b'; x.fillRect(0, 0, 128, 740); x.save(); x.translate(64, 370); x.rotate(-0.5); for (const [y, w, k] of [[-330, 90, '#b3241c'], [-215, 40, '#f2f2ef'], [-60, 120, '#b3241c'], [90, 26, '#f2f2ef'], [150, 70, '#3b424b'], [280, 110, '#b3241c']]) { x.fillStyle = k; x.fillRect(-300, y, 600, w); } x.restore();
    x.fillStyle = '#f2f2ef'; for (let k = 0; k < 9; k++) for (const s of [0, 1]) { const q = 24 + s * 672, w = 4 + 8 * (4 - Math.abs(k - 4)); x.fillRect(64 - w / 2, q - 16 + k * 5, w, 4); }
    x.save(); x.translate(64, 370); x.rotate(-Math.PI / 2); x.font = '800 74px "Roboto Condensed", Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineWidth = 9; x.strokeStyle = '#15171b'; x.strokeText('МІНСК', 0, 4); x.fillText('МІНСК', 0, 4); x.restore();
    const bt = new THREE.CanvasTexture(c); bt.colorSpace = THREE.SRGBColorSpace; bt.anisotropy = 8;
    add(g, new THREE.MeshStandardMaterial({ map: bt, roughness: 0.32, envMapIntensity: 1 }), this.board).position.y = 0.045;
    for (const s of [-1, 1]) { // крепления и ботинки
      const q = new THREE.Group(); q.position.set(0, 0.06, s * 0.28); q.rotation.y = -s * 0.2; this.board.add(q);
      const p = (w, h, d, r, X, Y, Z, m, rz = 0) => { const e = add(new RoundedBoxGeometry(w, h, d, 3, r), m, q); e.position.set(X, Y, Z); e.rotation.z = rz; return e; };
      p(0.27, 0.025, 0.14, 0.01, 0, 0.01, 0, dark); p(0.3, 0.09, 0.115, 0.04, 0.015, 0.065, 0, black); p(0.17, 0.17, 0.13, 0.055, -0.045, 0.13, 0, black); p(0.035, 0.22, 0.13, 0.015, -0.14, 0.12, 0, dark, 0.12); p(0.06, 0.03, 0.135, 0.012, 0.075, 0.105, 0, S(0xb3241c, 0.5)); p(0.045, 0.035, 0.145, 0.012, -0.01, 0.17, 0, dark, 0.5);
    }

    /* одежда */
    const rest = pose(0, 0.32, 0, [-1, 1].map((s) => ({ w: IDLE(s, 0, 0, 0.32), hint: v(s * 0.3, -0.7, 0.5) }))), up = rest.chest;
    const bones = [], mk = (A, B) => { const b = new THREE.Bone(); b.position.copy(A); b.userData = { A: A.clone(), B: B.clone(), dir: B.clone().sub(A).normalize() }; this.body.add(b); bones.push(b); return b; };
    this.B = { spine: mk(rest.hip, rest.chest), neck: mk(rest.chest, rest.neck), arms: rest.arms.map(([p, e, w]) => [mk(p, e), mk(e, w)]), legs: rest.legs.map(([p, e, w]) => [mk(p, e), mk(e, w)]) };
    const [ls, rs] = rest.arms, torso = rest.chest.clone().add(v(0, 0.03, 0)), hem = rest.hip.clone().add(v(0, -0.06, 0));
    const jacket = net((X, Y, Z) => {
      const [d, t] = seg(X, Y, Z, hem, torso); let f = d - lerp(0.182, 0.172, t); const [d2] = seg(X, Y, Z, ls[0], rs[0]); f = smin(f, d2 - 0.112, 0.12);
      const [d3] = seg(X, Y, Z, up, rest.neck); f = smin(f, d3 - 0.088, 0.09); const [d5] = seg(X, Y, Z, rest.neck.clone().add(v(-0.07, -0.05, 0.05)), rest.neck.clone().add(v(-0.03, -0.05, 0.1))); f = smin(f, d5 - 0.075, 0.06); // капюшон
      for (const [p, e, w] of rest.arms) { const [a1, t1] = seg(X, Y, Z, p, e), [a2, t2] = seg(X, Y, Z, e, w); f = smin(f, smin(a1 - lerp(0.094, 0.075, t1), a2 - lerp(0.075, 0.063, t2), 0.05), 0.055); }
      return f;
    }, [-0.75, 0.42, -0.72], [0.85, 1.66, 0.72], 0.0215);
    const pants = net((X, Y, Z) => { const [d] = seg(X, Y, Z, rest.hip.clone().add(v(0, -0.02, -0.05)), rest.hip.clone().add(v(0, -0.02, 0.05))); let f = d - 0.148; for (const [p, e, w] of rest.legs) { const [a1, t1] = seg(X, Y, Z, p, e), [a2, t2] = seg(X, Y, Z, e, w); f = smin(f, smin(a1 - lerp(0.118, 0.092, t1), a2 - lerp(0.09, 0.098, t2), 0.06), 0.06); } return f; }, [-0.5, 0.05, -0.62], [0.55, 1.08, 0.62], 0.0225);
    const skel = new THREE.Skeleton(bones), all = [this.B.spine, this.B.neck, ...this.B.arms.flat(), ...this.B.legs.flat()];
    const skin = (geo, use, limbs, m) => {
      const P = geo.attributes.position, n = P.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), inf = new Float32Array(n * 3), set = use.map((b) => all.indexOf(b));
      for (let i = 0; i < n; i++) {
        const X = P.getX(i), Y = P.getY(i), Z = P.getZ(i), ds = set.map((k) => [seg(X, Y, Z, all[k].userData.A, all[k].userData.B)[0], k]).sort((p, q) => p[0] - q[0]).slice(0, 4), m0 = ds[0][0]; let sum = 0; const w = ds.map(([d]) => { const q = Math.max(0, 1 - (d - m0) / 0.085); sum += q * q; return q * q; });
        ds.forEach(([, k], j) => { si[i * 4 + j] = k; sw[i * 4 + j] = w[j] / sum; });
        let best = 9, val = -1; for (const [A, B] of limbs) { const [d1, t1] = seg(X, Y, Z, A.userData.A, A.userData.B), [d2, t2] = seg(X, Y, Z, B.userData.A, B.userData.B); if (d1 < best) { best = d1; val = t1; } if (d2 < best) { best = d2; val = 1 + t2; } }
        const [dt, tt] = seg(X, Y, Z, rest.hip, rest.neck); inf[i * 3] = val; inf[i * 3 + 1] = tt; inf[i * 3 + 2] = dt * 0.72 - best;
      }
      geo.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); geo.setAttribute('aRest', new THREE.BufferAttribute(P.array.slice(), 3)); geo.setAttribute('aInfo', new THREE.BufferAttribute(inf, 3));
      const q = new THREE.SkinnedMesh(geo, m); q.castShadow = q.receiveShadow = true; q.frustumCulled = false; this.body.add(q); return q;
    };
    const j = skin(jacket, [this.B.spine, this.B.neck, ...this.B.arms.flat()], this.B.arms, cloth(JACKET, 0.68)), p = skin(pants, [this.B.spine, ...this.B.legs.flat()], this.B.legs, cloth(PANTS, 0.74));
    this.root.updateMatrixWorld(true); skel.calculateInverses(); j.bind(skel, new THREE.Matrix4()); p.bind(skel, new THREE.Matrix4());

    /* перчатки, голова в шлеме и маске */
    this.gloves = [-1, 1].map((s) => { const q = new THREE.Group(); this.body.add(q); const m = S(0x1a1c20, 0.7); add(new THREE.SphereGeometry(0.058, 14, 10).scale(0.8, 1.15, 1), m, q).position.y = 0.05; add(new THREE.CapsuleGeometry(0.02, 0.05, 4, 8).rotateZ(s * 0.7), m, q).position.set(-s * 0.05, 0.05, -0.01); add(new THREE.CylinderGeometry(0.058, 0.064, 0.07, 14), S(0x2b2f35, 0.6), q).position.y = -0.02; for (let i = 0; i < 4; i++) add(new THREE.CapsuleGeometry(0.0165, 0.045, 3, 8), m, q).position.set(0, 0.115, -0.036 + i * 0.024); return q; });
    this.head = new THREE.Group(); this.body.add(this.head); const H = (geo, m, X = 0, Y = 0, Z = 0) => { const q = add(geo, m, this.head); q.position.set(X, Y, Z); return q; };
    H(new THREE.SphereGeometry(0.102, 20, 16).scale(0.92, 1.14, 1), S(0xd9a88a, 0.6), 0, -0.02, -0.012);
    H(new THREE.SphereGeometry(0.142, 32, 22, 0, 7, 0, 1.78).scale(0.93, 1, 1.1), S(0x101214, 0.28, 1.1), 0, 0.03, 0.012); // шлем
    for (const s of [-1, 1]) { H(new THREE.SphereGeometry(0.062, 14, 10).scale(0.42, 1.15, 0.95), S(0x101214, 0.5), s * 0.112, -0.035, 0.015); H(new RoundedBoxGeometry(0.018, 0.02, 0.1, 2, 0.008), S(0x3a3f46, 0.5), s * 0.06, 0.158, 0.02).rotation.x = 0.06; }
    for (let i = -1; i <= 1; i++) H(new RoundedBoxGeometry(0.02, 0.012, 0.085, 2, 0.005), S(0x3a3f46, 0.6), i * 0.04, 0.115, 0.115).rotation.x = -0.85;
    H(new THREE.TorusGeometry(0.147, 0.016, 8, 36).scale(0.93, 1.1, 1.35).rotateX(Math.PI / 2), S(0xb3241c, 0.6), 0, 0.028, 0.012); // ремешок маски
    H(new RoundedBoxGeometry(0.2, 0.095, 0.07, 5, 0.032), S(0x17191c, 0.6), 0, 0.012, -0.112); H(new RoundedBoxGeometry(0.182, 0.078, 0.05, 5, 0.025), S(0xe08a2a, 0.08, 1.8, 0.7), 0, 0.012, -0.127);
    H(new THREE.CylinderGeometry(0.075, 0.09, 0.1, 18), S(0x15171a, 0.9), 0, -0.13, 0); H(new THREE.SphereGeometry(0.09, 16, 10, 0, 7, 1.5, 1.2).scale(0.9, 1, 1), S(0x15171a, 0.9), 0, -0.03, -0.018); // шарф-труба
    this.lean = 0; this.crouch = 0.3; this.spin = 0; this.tumble = 0; this.airK = 0; this.w = [-1, 1].map((s) => IDLE(s, 0, 0, 0.3));
  }

  update(dt, t, o) { // o: lean, crouch, air (высота), arms, speed, pitch
    const k = 1 - Math.exp(-dt * 11), fly = o.air > 0.05 ? 1 : 0; this.lean = lerp(this.lean, o.lean, 1 - Math.exp(-dt * 24)); this.airK = lerp(this.airK, fly, k);
    this.crouch = lerp(this.crouch, Math.max(o.crouch, fly ? 0.62 : 0.36 + Math.abs(o.lean) * 0.4), k);
    const L = this.lean, C = this.crouch, tb = this.tumble, bob = fly ? 0 : (Math.sin(t * 9) * 0.008 + Math.sin(t * 23) * 0.004) * Math.min(1, o.speed / 12);
    this.body.position.y = o.air + Math.abs(L) * 0.03;
    this.body.rotation.set(o.pitch + this.airK * 0.1 - tb * 0.5, -L * 0.5 + this.spin, -L * 0.5 + Math.sin(tb * 14) * tb * 0.5, 'YXZ');
    const ka = 1 - Math.exp(-dt * 16), arms = [-1, 1].map((s, i) => {
      const p = o.arms && (i ? o.arms.r : o.arms.l), w = IDLE(s, L, this.airK, C), hint = v(s * 0.3, -0.7, 0.5);
      if (p) { const fit = (x, y, r) => { const l = Math.hypot(x, y) || 1, m = Math.min(1, r / (l * 0.52)); return [x * 0.52 * m, y * 0.52 * m]; }, wr = p.length > 2, [wx, wy] = fit(wr ? p[2] : p[0] * 1.9, wr ? p[3] : p[1] * 1.9, 0.52); w.set(wx + s * 0.03, wy, s * 0.1 - 0.12); const [ex, ey] = fit(p[0], p[1], 0.27); hint.set(ex - wx * 0.5, ey - wy * 0.5, 0.12); if (hint.lengthSq() < 1e-3) hint.set(s, -1, 0); }
      this.w[i].lerp(w, ka); if (this.w[i].lengthSq() < 0.02) this.w[i].setLength(0.15); return { w: this.w[i], hint };
    });
    const J = pose(L, C, this.airK, arms, bob), put = (b, A, B, tw = 0) => { b.position.copy(A); b.quaternion.setFromUnitVectors(b.userData.dir, B.clone().sub(A).normalize()); if (tw) b.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(b.userData.dir, tw)); };
    put(this.B.spine, J.hip, J.chest, -L * 0.12); put(this.B.neck, J.chest, J.neck);
    this.B.arms.forEach(([p, q], i) => { const [s, e, w] = J.arms[i]; put(p, s, e); put(q, e, w); const gl = this.gloves[i], d = w.clone().sub(e).normalize(); gl.position.copy(w).addScaledVector(d, 0.015); gl.quaternion.setFromUnitVectors(v(0, 1, 0), d); });
    this.B.legs.forEach(([p, q], i) => { const [s, e, w] = J.legs[i]; put(p, s, e); put(q, e, w); });
    this.head.position.copy(J.neck).add(v(0.02 + L * 0.02, 0.17, -0.025)); this.head.rotation.set(0.04 + C * 0.05, -L * 0.3 - this.spin * 0.05, L * 0.22, 'YXZ');
  }
}
