// Предметы на трассе: васильки, машины, снеговики, снежные валы, трамплины, сугробы.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from './track.js';
import { materials } from './tex.js';
import { paint, mat, carGeometry, CAR_COLORS, rough } from './world.js';

const box = (w, h, d) => new THREE.BoxGeometry(w, h, d), cyl = (a, b, h, n = 12) => new THREE.CylinderGeometry(a, b, h, n), T = (x, y, z, sx = 1, sy = sx, sz = sx) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(sx, sy, sz));
const WOOD = [0x8a6a48, 0x7a5b3d, 0x94744f, 0x6f5338];

function flowerGeo() { // василёк: воронки-лепестки с зубчиками, фиолетовые тычинки
  const g = [];
  for (let i = 0; i < 9; i++) {
    const s = new THREE.Shape(); s.moveTo(-0.025, 0.05); s.lineTo(0.025, 0.05); s.lineTo(0.15, 0.4); s.lineTo(0.09, 0.39); s.lineTo(0.065, 0.5); s.lineTo(0, 0.42); s.lineTo(-0.065, 0.5); s.lineTo(-0.09, 0.39); s.lineTo(-0.15, 0.4); s.closePath();
    g.push(paint(new THREE.ExtrudeGeometry(s, { depth: 0.018, bevelEnabled: false }).rotateY(0.35).rotateX(i % 2 ? 0.55 : 0.2).rotateZ((i / 9) * 6.283), i % 2 ? 0x2f55e8 : 0x3f6cff));
  }
  for (let i = 0; i < 14; i++) { const r = 0.03 + (i % 3) * 0.03; g.push(paint(cyl(0.012, 0.016, 0.2, 5).rotateX(Math.PI / 2 - r * 2), 0x6a35b8, T(Math.cos(i * 2.4) * r, Math.sin(i * 2.4) * r, 0.1))); }
  g.push(paint(new THREE.SphereGeometry(0.075, 10, 8), 0x40207a));
  return mergeGeometries(g);
}
function snowmanGeo() {
  const ball = (r, y, s) => paint(rough(new THREE.SphereGeometry(r, 20, 14), 0.035, s), 0xf6f9ff, T(0, y, 0)), g = [ball(0.62, 0.5, 1), ball(0.46, 1.28, 2), ball(0.33, 1.9, 3)];
  g.push(paint(new THREE.ConeGeometry(0.06, 0.36, 8).rotateX(Math.PI / 2), 0xe0701f, T(0, 1.9, 0.46)));
  for (const x of [-0.12, 0.12]) g.push(paint(new THREE.SphereGeometry(0.042, 8, 6), 0x17181a, T(x, 2, 0.3)));
  for (const y of [1.1, 1.3, 1.5]) g.push(paint(new THREE.SphereGeometry(0.045, 8, 6), 0x17181a, T(0, y, 0.44)));
  for (const s of [-1, 1]) { g.push(paint(cyl(0.018, 0.028, 0.85, 6).rotateZ(-s * 1.1), 0x4a3828, T(s * 0.75, 1.55, 0)), paint(cyl(0.012, 0.016, 0.25, 5).rotateZ(-s * 0.4), 0x4a3828, T(s * 1.06, 1.8, 0))); }
  g.push(paint(new THREE.TorusGeometry(0.31, 0.075, 8, 20).rotateX(Math.PI / 2), 0xa8231d, T(0, 1.64, 0)), paint(box(0.14, 0.5, 0.06), 0xa8231d, T(0.16, 1.4, 0.42)));
  g.push(paint(cyl(0.2, 0.26, 0.3, 14), 0x4b5a63, T(0, 2.28, 0)), paint(cyl(0.18, 0.18, 0.03, 14), 0xffffff, T(0, 2.44, 0)));
  return mergeGeometries(g);
}
function rampGeo() { // снежный кикер в дощатом каркасе: длина 5, высота 1.5·u²
  const wood = [], snow = [], N = 14, W = 2.3, h = (u) => 1.5 * u * u + 0.04;
  const P = [], I = []; for (let i = 0; i <= N; i++) { const u = i / N, z = 2.5 - u * 5; for (let j = 0; j <= 8; j++) { const x = -W + (j / 8) * W * 2; P.push(x, h(u) + (j % 8 ? Math.sin(i * 7.1 + j * 3.3) * 0.018 : 0.03), z); } }
  for (let i = 0; i < N; i++) for (let j = 0; j < 8; j++) { const a = i * 9 + j; I.push(a, a + 1, a + 10, a, a + 10, a + 9); }
  const top = new THREE.BufferGeometry(); top.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); top.setIndex(I); top.computeVertexNormals(); snow.push(paint(top, 0xfbfdff));
  for (const s of [-1, 1]) {
    for (let i = 0; i < 12; i++) { const u = (i + 0.5) / 12, H = h(u) + 0.02; wood.push(paint(box(0.07, H, 5 / 12 - 0.03), WOOD[(i * 5 + (s > 0 ? 1 : 0)) % 4], T(s * (W + 0.03), H / 2, 2.5 - u * 5))); }
    for (let i = 0; i < 6; i++) { const u0 = 0.35 + i * 0.108, u1 = u0 + 0.108, z = 2.5 - ((u0 + u1) / 2) * 5, dy = h(u1) - h(u0), l = Math.hypot(0.54, dy); wood.push(paint(box(0.13, 0.13, l + 0.02).rotateX(Math.atan2(dy, 0.54)), 0x5f4630, T(s * (W + 0.05), (h(u0) + h(u1)) / 2 + 0.03, z))); snow.push(paint(box(0.17, 0.05, l + 0.02).rotateX(Math.atan2(dy, 0.54)), 0xffffff, T(s * (W + 0.05), (h(u0) + h(u1)) / 2 + 0.11, z))); }
    for (const z of [-2.45, -0.9]) { const H = h((2.5 - z) / 5) + 0.12; wood.push(paint(box(0.15, H, 0.15), 0x5f4630, T(s * (W + 0.1), H / 2, z))); }
    snow.push(paint(rough(new THREE.SphereGeometry(1, 14, 8), 0.14, s + 5), 0xf8fbff, T(s * (W + 0.25), 0, 0.6, 0.55, 0.42, 2.4)));
  }
  for (let i = 0; i < 5; i++) wood.push(paint(box(W * 2, 0.26, 0.08), WOOD[i % 4], T(0, 0.16 + i * 0.28, -2.52)));
  // красный кант на вылете
  wood.push(paint(box(W * 2 + 0.2, 0.12, 0.1), 0xb3261e, T(0, 1.5, -2.55)));
  return mergeGeometries([...snow, ...wood]);
}
function wallGeo(hw) { // снежный вал поперёк улицы с полосатой доской
  const g = [], n = Math.ceil(hw * 2 / 1.05), R = rng(6);
  for (let i = 0; i <= n; i++) g.push(paint(rough(new THREE.SphereGeometry(1, 14, 9), 0.13, i), 0xf9fbff, T(-hw + (i * hw * 2) / n, 0.02, (R() - 0.5) * 0.2, 0.95, 0.36 + R() * 0.12, 0.62 + R() * 0.15)));
  const k = Math.round(hw * 2 / 0.7), w = (hw * 2) / k; for (let i = 0; i < k; i++) g.push(paint(box(w, 0.17, 0.05), i % 2 ? 0xf2f2f0 : 0xb8281f, T(-hw + w * (i + 0.5), 0.56, 0)));
  for (let i = 0; i <= 6; i++) g.push(paint(box(0.08, 0.72, 0.08), 0x6f5338, T(-hw + (i * hw * 2) / 6, 0.34, -0.07)));
  g.push(paint(box(hw * 2, 0.045, 0.09), 0xffffff, T(0, 0.665, 0)));
  return mergeGeometries(g);
}
const heapGeo = () => { const g = []; for (const [x, z, r, h] of [[0, 0, 1.25, 0.95], [0.7, 0.4, 0.8, 0.6], [-0.75, 0.25, 0.85, 0.65], [0.1, -0.65, 0.8, 0.5]]) g.push(paint(rough(new THREE.SphereGeometry(1, 18, 12), 0.13, x * 9 + 2), 0xf7faff, T(x, 0, z, r, h, r))); g.push(paint(cyl(0.025, 0.025, 1.3, 7).rotateZ(0.35), 0x8a6a48, T(0.12, 1.3, 0)), paint(box(0.3, 0.05, 0.05), 0x8a6a48, T(-0.1, 1.92, 0))); return mergeGeometries(g); };

export function buildItems(track, items) {
  const M = materials(), root = new THREE.Group(), CH = 110, chunks = new Map(), f = {}, car = carGeometry(), R = rng(9);
  const lit = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, emissive: 0x1f48ff, emissiveIntensity: 0.25 });
  const GEO = { flower: [flowerGeo(), lit], snowman: [snowmanGeo(), M.plain], ramp: [rampGeo(), M.plain], wall: [wallGeo(track.hw), M.plain], heap: [heapGeo(), M.plain], car: [car.rest, M.metal] };
  for (const it of items) { const c = Math.floor(it.s / CH); if (!chunks.has(c)) { const g = new THREE.Group(); root.add(g); chunks.set(c, { g, by: {} }); } (chunks.get(c).by[it.type] ??= []).push(it); }
  for (const { g, by } of chunks.values()) for (const type in by) {
    const list = by[type], im = new THREE.InstancedMesh(...GEO[type], list.length); im.castShadow = true; im.receiveShadow = type !== 'flower'; im.frustumCulled = false; g.add(im); by[type].mesh = im;
    if (type === 'flower') continue;
    list.forEach((it, i) => { track.frame(it.s, it.d, f); const yaw = f.yaw + (type === 'snowman' || type === 'heap' ? (R() - 0.5) * 1.2 + Math.PI * (type === 'snowman' ? 0 : R()) : it.skew || 0); im.setMatrixAt(i, mat(f.x, f.y, f.z, yaw, 1, 1, 1, type === 'ramp' || type === 'car' ? f.pitch : 0)); });
    if (type === 'car') { const b = new THREE.InstancedMesh(car.body, M.metal, list.length), c = new THREE.Color(); b.instanceMatrix = im.instanceMatrix; b.castShadow = b.receiveShadow = true; b.frustumCulled = false; list.forEach((it, i) => b.setColorAt(i, c.set(CAR_COLORS[(it.tint * CAR_COLORS.length) | 0]))); g.add(b); }
  }
  return {
    root, geos: Object.values(GEO).map((q) => q[0]), mats: [lit],
    reset() { for (const it of items) { it.taken = false; it.hit = it.over = undefined; } },
    update(t, s) {
      for (const [c, { g, by }] of chunks) {
        g.visible = c * CH > s - CH * 1.4 && c * CH < s + 540; const list = by.flower; if (!g.visible || !list) continue;
        list.forEach((it, i) => { track.frame(it.s, it.d, f); const k = it.taken ? 0 : Math.max(0, Math.min(1, (it.s - s + 2.4) / 1.4)); list.mesh.setMatrixAt(i, mat(f.x, f.y + it.h + Math.sin(t * 2.2 + it.s) * 0.06, f.z, f.yaw + Math.sin(t * 1.6 + it.s * 0.4) * 0.5, Math.max(0.001, k * 0.6))); });
        list.mesh.instanceMatrix.needsUpdate = true;
      }
    },
  };
}
