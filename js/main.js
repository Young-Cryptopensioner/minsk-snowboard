import * as THREE from 'three';
import { Track, ROUTE_INFO, cruise, GRAV, JUMP, KICK } from './track.js';
import { buildWorld, carGeometry, FOG } from './world.js';
import { buildItems } from './items.js';
import { Hud } from './hud.js';
import { Rider } from './rider.js';
import { BodyControl } from './pose.js';
import { Sound } from './audio.js';

const $ = (id) => document.getElementById(id), body = document.body;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem('minsk-' + k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem('minsk-' + k, JSON.stringify(v)); } catch { /* приватный режим */ } } };
const phone = matchMedia('(pointer: coarse)').matches;
const fail = (m) => { body.dataset.state = 'loading'; $('loadText').textContent = m; };

let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' }); }
catch (e) { fail('Браузер не поддерживает 3D-графику (WebGL). Попробуй другой браузер.'); throw e; }
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.98;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
let dpr = Math.min(devicePixelRatio || 1, phone ? 1.4 : 1.75);
const scene = new THREE.Scene(); scene.fog = new THREE.FogExp2(FOG, 0.0021);
scene.add(new THREE.HemisphereLight(0xb9d0f2, 0xcdd3e0, 0.75));
const sun = new THREE.DirectionalLight(0xffe6c4, 3.6); sun.castShadow = true; scene.add(sun, sun.target); // низкое зимнее солнце
{ const c = sun.shadow.camera, q = phone ? 30 : 44; c.left = c.bottom = -q; c.right = c.top = q; c.near = 1; c.far = 260; sun.shadow.mapSize.set(phone ? 1024 : 2048, phone ? 1024 : 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.05; }
const camera = new THREE.PerspectiveCamera(60, 1, 0.2, 1500);
const rider = new Rider(); scene.add(rider.root);
const sound = new Sound(), bodyCtl = new BodyControl($('cam')), motion = bodyCtl.motion;
motion.sens = store.get('sens', 1);

/* след доски и снежная пыль */
const TR = 150, trailG = new THREE.BufferGeometry(), trailP = new Float32Array(TR * 6), trail = [];
trailG.setAttribute('position', new THREE.BufferAttribute(trailP, 3));
{ const ix = []; for (let i = 0; i < TR - 1; i++) { const a = i * 2; ix.push(a, a + 1, a + 3, a, a + 3, a + 2); } trailG.setIndex(ix); }
const trailM = new THREE.Mesh(trailG, new THREE.MeshBasicMaterial({ color: 0x6f86b3, transparent: true, opacity: 0.38, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
trailM.frustumCulled = false; scene.add(trailM);
const PN = phone ? 500 : 1800, pP = new Float32Array(PN * 3).fill(-9999), pV = new Float32Array(PN * 3), pL = new Float32Array(PN), pA = new Float32Array(PN * 2); let pi = 0;
const pG = new THREE.BufferGeometry(); pG.setAttribute('position', new THREE.BufferAttribute(pP, 3)); pG.setAttribute('a', new THREE.BufferAttribute(pA, 2));
const dust = new THREE.Points(pG, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { view: { value: 800 } }, // снежная пыль: облачка растут и тают
  vertexShader: 'attribute vec2 a; uniform float view; varying float o; void main(){ vec4 q=modelViewMatrix*vec4(position,1.); o=a.y; gl_PointSize=a.x*view/max(-q.z,.4); gl_Position=projectionMatrix*q; }',
  fragmentShader: 'varying float o; void main(){ float r=length(gl_PointCoord-.5); vec3 c=mix(vec3(.80,.87,.98),vec3(1.,.99,.96),smoothstep(.75,.15,gl_PointCoord.y)); gl_FragColor=vec4(c,smoothstep(.5,.05,r)*o); }' })); dust.frustumCulled = false; dust.renderOrder = 5; scene.add(dust);
const spray = (x, y, z, n, vx, vy, vz, r) => { for (let i = 0; i < n; i++) { const k = pi++ % PN; pP.set([x + (Math.random() - 0.5) * 0.5, y + 0.1, z + (Math.random() - 0.5) * 0.5], k * 3); pV.set([vx + (Math.random() - 0.5) * r, vy * (0.4 + Math.random()), vz + (Math.random() - 0.5) * r], k * 3); pL[k] = 0.45 + Math.random() * 0.55; pA[k * 2] = Math.random() < 0.35 ? 0.05 + Math.random() * 0.06 : 0.16 + Math.random() * 0.3; } };

let data, track, world, items, level, routeId = store.get('route', 'varoty'), hud;
if (!ROUTE_INFO[routeId]) routeId = 'varoty';
const keys = {}, touch = { lean: 0, on: false }, steer = { x: 0, v: 0 };
let state = 'loading', input = 'keys', time = 0;
const g = {}; // состояние заезда
const setState = (s) => { state = body.dataset.state = s; };
const setInput = (i) => { input = body.dataset.input = i; };
const resetRun = () => { Object.assign(g, { s: 12, d: 0, vs: 0, vd: 0, y: 0, vy: 0, air: false, t: 0, flowers: 0, score: 0, jumps: 0, falls: 0, combo: 0, mult: 1, best: 1, stun: 0, spin: 0, spinV: 0, next: 0, place: 0, pend: null, lost: 0, coast: 0, big: false }); trail.length = 0; steer.x = steer.v = 0; level?.reset(); };

function loadRoute(id) {
  if (track?.id === id) return;
  if (world) { // материалы общие на всю игру, освобождаем только геометрию участка
    scene.remove(world.root, level.root); const g = new Set(); for (const r of [world.root, level.root]) r.traverse((o) => { if (o.geometry) g.add(o.geometry); if (o.isInstancedMesh) o.dispose(); }); const keep = Object.values(carGeometry()); g.forEach((q) => keep.includes(q) || q.dispose()); world.root.userData.env.dispose();
  }
  track = new Track(data, id); world = buildWorld(data, track, renderer); items = track.buildLevel(world.bridges);
  level = buildItems(track, items); scene.add(world.root, level.root); scene.environment = world.root.userData.env; scene.environmentIntensity = 0.62;
  hud = new Hud(data, track, ROUTE_INFO[id].plate); resize(); resetRun();
}
const paintWait = () => new Promise((r) => setTimeout(r, 60));
async function pickRoute(id) {
  routeId = id; store.set('route', id); drawRoutes();
  if (track?.id === id) return;
  setState('loading'); $('loadText').textContent = 'Расчищаем улицы…'; await paintWait(); loadRoute(id); setState('menu');
}

/* ---------- меню ---------- */
function drawRoutes() {
  const box = $('routes');
  if (!box.children.length) for (const [id, inf] of Object.entries(ROUTE_INFO)) {
    const b = document.createElement('button'); b.setAttribute('role', 'radio'); b.dataset.id = id;
    const r = data.routes.find((q) => q.id === id), km = ((r.pts.length * data.step) / 1000).toFixed(1).replace('.', ',');
    b.innerHTML = `<canvas width="208" height="156"></canvas><span><b>${inf.title}</b><small>${inf.sub}</small></span><em>${km} км</em>`; b.onclick = () => pickRoute(id); box.append(b);
    const c = b.firstChild, x = c.getContext('2d'), xs = r.pts.map((p) => p[0]), ys = r.pts.map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), k = Math.min(168 / (x1 - x0), 120 / (y1 - y0));
    const X = (v) => 104 + (v - (x0 + x1) / 2) * k, Y = (v) => 78 - (v - (y0 + y1) / 2) * k;
    x.fillStyle = '#26313b'; x.fillRect(0, 0, 208, 156); x.fillStyle = '#35566f'; for (const w of data.water) { x.beginPath(); for (let i = 0; i < w.length; i += 2) x.lineTo(X(w[i]), Y(w[i + 1])); x.fill(); }
    x.fillStyle = '#4c5964'; for (const q of data.buildings) { x.beginPath(); for (let i = 0; i < q.p.length; i += 2) x.lineTo(X(q.p[i] / 10), Y(q.p[i + 1] / 10)); x.fill(); }
    x.strokeStyle = '#fff'; x.lineWidth = 6; x.lineJoin = x.lineCap = 'round'; x.beginPath(); r.pts.forEach((p) => x.lineTo(X(p[0]), Y(p[1]))); x.stroke();
    for (const [p, col] of [[r.pts[0], '#5fd068'], [r.pts.at(-1), '#f28a1e']]) { x.fillStyle = col; x.beginPath(); x.arc(X(p[0]), Y(p[1]), 9, 0, 7); x.fill(); }
  }
  for (const b of box.children) b.setAttribute('aria-checked', b.dataset.id === routeId);
}

/* ---------- настройка камеры ---------- */
const setup = { step: 0, ready: false };
const STEPS = [
  ['Встань в кадр', 'Поставь устройство прямо и отойди на 1,5–2 метра, чтобы было видно хотя бы по пояс. Замри на секунду.'],
  ['Наклонись влево', 'Всем корпусом, как на доске.'], ['Теперь вправо', 'Чем сильнее наклон, тем круче поворот.'], ['Подпрыгни!', 'Невысоко, лишь бы игра заметила.'],
];
function setStep(i) {
  setup.step = i; setup.hold = 0;
  [...$('checks').children].forEach((l, k) => { l.className = k < i ? 'ok' : k === i ? 'now' : ''; });
  if (i < 4) { $('step').textContent = STEPS[i][0]; $('hint').textContent = STEPS[i][1]; }
}
async function startBody() {
  sound.unlock(); setInput('body'); setState('setup'); setup.ready = false; setStep(0); $('bSkip').disabled = true;
  try {
    await bodyCtl.start((m) => { $('step').textContent = 'Включаю камеру'; $('hint').textContent = m; });
    if (state !== 'setup') return bodyCtl.stop();
    setup.ready = true; $('bSkip').disabled = false; setStep(0);
  } catch (e) {
    console.warn(e);
    if (state !== 'setup') return;
    const n = e.name;
    $('step').textContent = 'Не получилось включить управление телом';
    $('hint').textContent = n === 'NotAllowedError' ? 'Доступ к камере запрещён. Разреши его в настройках сайта (значок слева от адреса) и попробуй снова, или играй кнопками.'
      : n === 'NotFoundError' || e.message === 'nocamera' ? 'Камера не найдена. Проверь, что она подключена, а страница открыта по https. Можно играть кнопками.'
      : n === 'NotReadableError' ? 'Камеру уже использует другая программа. Закрой её и попробуй снова.' : 'Не загрузилось распознавание движений. Проверь интернет и попробуй снова, или играй кнопками.';
  }
}
function setupTick(dt) {
  if (!setup.ready) return;
  bodyCtl.draw($('big')); $('needle').style.transform = `translateX(${motion.lean * $('big').clientWidth * 0.38}px)`;
  const ok = (i) => { sound.beep(false); if (i === 3) { setStep(4); begin(); } else setStep(i + 1); };
  if (!motion.seen) { if (setup.step === 0) $('hint').textContent = STEPS[0][1]; return; }
  if (setup.step === 0) { $('hint').textContent = motion.mode === 'bust' ? 'Вижу плечи. Можно играть и так, но если отойдёшь подальше, будет точнее. Замри на секунду.' : 'Отлично видно. Замри на секунду.'; if (motion.still(performance.now())) { motion.calibrate(); ok(0); } }
  else if (setup.step === 1 || setup.step === 2) { setup.hold = motion.lean * (setup.step === 1 ? -1 : 1) > 0.42 ? setup.hold + dt : 0; if (setup.hold > 0.25) ok(setup.step); }
}

/* ---------- заезд ---------- */
let countT = 0, countN = 0, wake;
function begin() { resetRun(); countT = 0; countN = 4; setState('count'); navigator.wakeLock?.request('screen').then((w) => { wake = w; }, () => {}); }
function quit() { bodyCtl.stop(); wake?.release().catch(() => {}); resetRun(); setState('menu'); }
function pause() { if (state === 'play' || state === 'count') { g.was = state; setState('pause'); $('sensRow').style.display = $('bRecal').style.display = input === 'body' ? '' : 'none'; } }
function cheer(t) { const c = $('cheer'); c.textContent = t; c.classList.remove('on'); void c.offsetWidth; c.classList.add('on'); }
function jump(k = 1) {
  if (state === 'setup' && setup.step === 3) { sound.beep(true); setStep(4); return begin(); }
  if (state !== 'play' || g.stun > 0.5) return;
  if (g.pend) { g.pend = null; cheer('Успел!'); } // прыжок чуть опоздал — прощаем
  if (g.air && g.coast > 0.12) return;
  takeoff(JUMP * k); g.jumps++; sound.jump();
}
function takeoff(v, big = false) { g.vy = v; g.air = true; g.coast = 0; g.big = big; }
bodyCtl.onJump = jump;

function crash(it) {
  g.pend = null; g.falls++; g.combo = 0; g.mult = 1; g.stun = 1.1; g.vs *= 0.3; g.vd = (g.d >= it.d ? 1 : -1) * 4; rider.tumble = 1; sound.crash(); if (phone) navigator.vibrate?.(120);
  const f = track.frame(g.s, g.d); spray(f.x, f.y + 0.4, f.z, 90, f.tx * 5, 5, -f.ty * 5, 7);
  cheer(it.type === 'snowman' ? 'Прости, снеговик!' : it.type === 'car' ? 'Осторожно, машина!' : 'Ух, сугроб!');
}
const bonus = (n, t) => { g.score += n * g.mult; cheer(`${t}  +${n * g.mult}`); };
const HIT = { car: { w: 1.35, l: 2.5, h: 1.05 }, snowman: { w: 0.95, l: 0.8, h: 1.5 }, heap: { w: 1.45, l: 1.2, h: 0.75 }, wall: { l: 0.5, h: 0.3 } };

function control() {
  const lean = input === 'body' ? motion.lean : 0;
  const k = (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0);
  return { lean: clamp(lean + k + touch.lean, -1, 1), soft: k !== 0 || (input === 'keys' && !touch.on), crouch: Math.max(input === 'body' ? motion.crouch : 0, keys.ArrowDown || keys.KeyS ? 1 : 0) };
}
// Плавный наклон: пружина без рывков и перелёта. Одно значение управляет поворотом, героем, камерой и шкалой.
function smoothLean(raw, dt) {
  const w = raw.soft ? 6 : 16, e = Math.exp(-w * dt), d = steer.x - raw.lean, q = (steer.v + w * d) * dt; // кнопки: чем дольше держишь, тем сильнее наклон
  steer.x = clamp(raw.lean + (d + q) * e, -1, 1); steer.v = (steer.v - w * q) * e; return { ...raw, lean: steer.x };
}
function step(dt, c) {
  g.t += dt; g.stun = Math.max(0, g.stun - dt);
  const p = g.s / track.length, target = g.stun > 0.3 ? 12 : cruise(p) + (g.air ? 0 : c.crouch * 10) - Math.abs(c.lean) * 1.6;
  g.vs += clamp(target - g.vs, -16 * dt, (g.vs < 28 ? 15 : 8) * dt);
  const grip = g.air ? 1.6 : 6.5, want = g.stun > 0.6 ? g.vd * 0.9 : c.lean * clamp(g.vs * 0.42, 4, 19);
  g.vd += (want - g.vd) * (1 - Math.exp(-grip * dt));
  const s0 = g.s; g.s += g.vs * dt; g.d += g.vd * dt;
  const lim = track.hw - 0.5;
  if (Math.abs(g.d) > lim) { g.d = Math.sign(g.d) * lim; g.vd *= -0.15; if (!g.air) g.vs -= Math.min(g.vs - 20, 18 * dt) * (g.vs > 20 ? 1 : 0); g.edge = true; } else g.edge = false;
  if (g.air) {
    g.coast += dt; g.vy -= GRAV * dt; g.y += g.vy * dt;
    if (g.big && !g.spinV && g.coast > 0.12 && Math.abs(c.lean) > 0.45) g.spinV = -Math.sign(c.lean) * (Math.PI * 2) / 1.0; // наклон на трамплине — вращение
    if (g.spinV) { g.spin += g.spinV * dt; if (Math.abs(g.spin) >= Math.PI * 2) { g.spin = 0; g.spinV = 0; g.spun = true; } }
    if (g.y <= 0) {
      const hard = g.vy < -5; g.y = 0; g.vy = 0; g.air = false; g.spin = 0; g.spinV = 0; sound.land();
      const f = track.frame(g.s, g.d); spray(f.x, f.y, f.z, hard ? 40 : 18, f.tx * g.vs * 0.6, 2.6, -f.ty * g.vs * 0.6, 5);
      if (g.spun) { bonus(250, 'Оборот 360°'); sound.flower(7); } g.spun = false; g.big = false;
    }
  }
  while (g.next < items.length && items[g.next].s < g.s - 6) g.next++;
  if (g.pend && (g.pend.t -= dt) <= 0) crash(g.pend.it);
  for (let i = g.next; i < items.length && items[i].s < g.s + 5; i++) {
    const it = items[i]; if (it.hit === g.run) continue;
    const ds = g.s - it.s, dd = g.d - it.d;
    if (it.type === 'flower') {
      if (!it.taken && Math.abs(ds) < 1.1 && Math.abs(dd) < 1.35 && Math.abs(g.y + 0.9 - it.h) < 1.35) {
        it.taken = true; g.flowers++; g.combo++; g.mult = Math.min(8, 1 + Math.floor(g.combo / 12)); g.best = Math.max(g.best, g.mult); g.score += 10 * g.mult; sound.flower((g.combo - 1) % 8);
        const f = track.frame(it.s, it.d); spray(f.x, f.y + it.h, f.z, 5, f.tx * g.vs, 1.5, -f.ty * g.vs, 3);
      }
      continue;
    }
    if (it.type === 'ramp') { if (!g.air && s0 <= it.s + 2.4 && g.s > it.s + 2.4 && Math.abs(dd) < 2.4) { takeoff(KICK, true); g.y = 1.5; g.jumps++; sound.jump(); it.hit = g.run; } continue; }
    const H = HIT[it.type]; if (g.stun > 0) continue;
    if (Math.abs(ds) < H.l && (it.type === 'wall' || Math.abs(dd) < H.w)) {
      if (g.y < H.h) { it.hit = g.run; if (it.type === 'wall') { if (!g.pend) g.pend = { it, t: 0.2 }; } else crash(it); }
      else if (!it.over || it.over !== g.run) { it.over = g.run; if (it.type === 'car') { bonus(150, 'Через машину!'); } else if (it.type === 'wall') bonus(50, 'Чисто!'); }
    }
  }
  const pl = world.places[g.place];
  if (pl && g.s > pl.s - Math.max(60, g.vs * 2.6)) { g.place++; if (g.s < pl.s + 30) { const el = $('place'), side = Math.abs(pl.d) < 14 ? '' : pl.d < 0 ? '←\u2002' : ''; el.textContent = side + pl.label + (Math.abs(pl.d) >= 14 && pl.d > 0 ? '\u2002→' : ''); el.classList.add('on'); clearTimeout(g.tm); g.tm = setTimeout(() => el.classList.remove('on'), 2600); } }
  if (g.s >= track.length - 40) finish();
}
function finish() {
  setState('done'); sound.finish(); g.doneT = 0; wake?.release().catch(() => {});
  const total = items.filter((i) => i.type === 'flower').length, fmt = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
  $('dTitle').textContent = g.falls === 0 ? 'Ни одного падения!' : ROUTE_INFO[track.id].title + ': финиш';
  $('dScore').textContent = g.score.toLocaleString('ru-RU'); $('dCombo').textContent = 'x' + g.best; $('dTime').textContent = fmt(g.t).replace('.', ','); $('dFlowers').textContent = `${g.flowers} / ${total}`; $('dJumps').textContent = g.jumps; $('dFalls').textContent = g.falls;
  const best = store.get('best4-' + track.id, null), rec = !best || g.score > best.f || (g.score === best.f && g.t < best.t);
  if (rec) store.set('best4-' + track.id, { f: g.score, t: g.t });
  $('dBest').textContent = rec ? (best ? 'Новый рекорд!' : 'Первый результат на этом маршруте') : `Рекорд: ${best.f.toLocaleString('ru-RU')} ${plural(best.f)} за ${fmt(best.t).replace('.', ',')}`;
  $('dHands').style.display = input === 'body' ? '' : 'none';
}

/* ---------- кадр ---------- */
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
let mapN = 0, shift = 0;
const F = {}, F2 = {}, F3 = {}, camP = new THREE.Vector3(), camL = new THREE.Vector3(), tP = new THREE.Vector3(), tL = new THREE.Vector3(); let camInit = false;
function placeCamera(dt, c) {
  const menu = state === 'menu' || state === 'loading' || state === 'done' || state === 'setup';
  const portrait = camera.aspect < 0.9, back = (portrait ? 6.4 : 4.9) - clamp((g.vs - 14) / 34, 0, 1) * 1.3; // угол обзора растёт, поэтому камера ближе
  if (menu) { // облёт сбоку
    const a = 0.75 + Math.sin(time * 0.13) * 0.5; track.frame(g.s - 5 * Math.cos(a), g.d + 5 * Math.sin(a), F2); track.frame(g.s + (state === 'done' ? 7 : 1.6), g.d, F3);
    tP.set(F2.x, F2.y + 1.7, F2.z); tL.set(F3.x, F3.y + (portrait ? 0.4 : 1.7), F3.z);
  } else {
    track.frame(g.s - back, g.d * (portrait ? 0.97 : 0.86), F2); track.frame(g.s + 10, g.d * (portrait ? 0.9 : 0.62), F3); // на узком экране держим героя в кадре
    tP.set(F2.x, F2.y + (portrait ? 2.3 : 1.7) + g.y * 0.5, F2.z); tL.set(F3.x, F3.y + (portrait ? 1.5 : 1.75) + g.y * 0.35, F3.z);
  }
  const sh = menu && !portrait && (state === 'menu' || state === 'setup') ? Math.min(0.32, ($(state).offsetLeft + $(state).offsetWidth) / innerWidth / 2) : 0; // в меню герой правее панели
  if (Math.abs(sh - shift) > 0.002) { shift = sh; sh ? camera.setViewOffset(innerWidth, innerHeight, -innerWidth * sh, 0, innerWidth, innerHeight) : camera.clearViewOffset(); }
  // сглаживаем только смещение относительно трассы: иначе камера отстаёт на скорости
  const k = camInit ? 1 - Math.exp(-dt * (menu ? 2.5 : 9)) : 1; camInit = true;
  const r = rider.root.position; tP.sub(r); tL.sub(r);
  camP.lerp(tP, k); camL.lerp(tL, k);
  camera.position.copy(camP).add(r); camera.up.set(0, 1, 0); camera.lookAt(camL.x + r.x, camL.y + r.y, camL.z + r.z);
  if (!menu) { camera.rotateZ(-c.lean * 0.27); // крен по силе наклона, до ~15°
    const q = calm ? 0 : clamp((g.vs - 22) / 28, 0, 1) * (g.air ? 0.25 : 1) * 0.0028; camera.rotateX(Math.sin(time * 37) * q + Math.sin(time * 23.3) * q); camera.rotateY(Math.sin(time * 29.7) * q * 0.7); }
  const fov = (portrait ? 74 : 58) + (menu ? 0 : clamp(g.vs - 12, 0, 46) * (portrait ? 0.42 : 0.66));
  if (Math.abs(fov - camera.fov) > 0.05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix(); setView(); }
}
const setView = () => { if (world) world.view.value = dust.material.uniforms.view.value = renderer.domElement.height / (2 * Math.tan((camera.fov * Math.PI) / 360)); };
function resize() { const w = innerWidth, h = innerHeight; renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); camera.aspect = w / h; shift = 0; camera.clearViewOffset(); camera.updateProjectionMatrix(); setView(); }

const sR = new THREE.Vector3(), sU = new THREE.Vector3(), sC = new THREE.Vector3();
function placeSun() { // тени считаем только вокруг игрока; шаг в целый пиксель карты, чтобы не дрожали
  const d = world.sunDir, cam = sun.shadow.camera, px = (cam.right - cam.left) / sun.shadow.mapSize.x; track.frame(g.s + (phone ? 16 : 26), 0, F3); sC.set(F3.x, F3.y, F3.z);
  sR.set(0, 1, 0).cross(d).normalize(); sU.crossVectors(d, sR); const a = sC.dot(sR), b = sC.dot(sU); sC.addScaledVector(sR, Math.round(a / px) * px - a).addScaledVector(sU, Math.round(b / px) * px - b);
  sun.target.position.copy(sC); sun.position.copy(sC).addScaledVector(d, 130);
}
// Снежинки, вытянутые встречным ветром: чем быстрее едем, тем длиннее штрихи
const SN = phone ? 110 : 240, sB = Float32Array.from({ length: SN * 3 }, () => Math.random()), sP = new Float32Array(SN * 6), sA = new Float32Array(SN * 2), sG = new THREE.BufferGeometry();
sG.setAttribute('position', new THREE.BufferAttribute(sP, 3)); sG.setAttribute('a', new THREE.BufferAttribute(sA, 1));
const wind = new THREE.LineSegments(sG, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: 'attribute float a; varying float o; void main(){ o=a; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying float o; void main(){ gl_FragColor=vec4(1.,1.,1.,o); }' }));
wind.frustumCulled = false; wind.renderOrder = 7; scene.add(wind);
function streaks(dt) {
  const k = state === 'play' || state === 'pause' ? clamp((g.vs - 15) / 26, 0, 1) : 0; wind.visible = k > 0.02; if (!wind.visible || state === 'pause') return;
  track.frame(g.s, 0, F3); const fx = F3.tx, fz = -F3.ty, rx = F3.ty, rz = F3.tx, len = g.vs * 0.035, o = camera.position;
  for (let i = 0; i < SN; i++) {
    const j = i * 3; sB[j] -= (g.vs * 1.15 * dt) / 34; if (sB[j] < 0) { sB[j] += 1; sB[j + 1] = Math.random(); sB[j + 2] = Math.random(); }
    const a = sB[j] * 34 + 0.5, side = sB[j + 1] - 0.5, b = side * 20 + Math.sign(side) * 1.6, h = sB[j + 2] * 7 - 1.6, q = i * 6; // по центру пусто, чтобы не мешать смотреть
    sP[q] = o.x + fx * a + rx * b; sP[q + 1] = o.y + h; sP[q + 2] = o.z + fz * a + rz * b; sP[q + 3] = sP[q] + fx * len; sP[q + 4] = sP[q + 1] + 0.02; sP[q + 5] = sP[q + 2] + fz * len;
    const vis = k * Math.min(1, (34 - a) / 12) * 0.75; sA[i * 2] = vis; sA[i * 2 + 1] = 0;
  }
  sG.attributes.position.needsUpdate = sG.attributes.a.needsUpdate = true;
}
function needJump() { // впереди препятствие, которое надо перепрыгнуть
  if (g.air || g.stun > 0) return false;
  for (let i = g.next; i < items.length && items[i].s < g.s + g.vs * 1.15; i++) { const it = items[i], ds = it.s - g.s; if (ds > g.vs * 0.12 && (it.type === 'wall' || ((it.type === 'car' || it.type === 'heap') && Math.abs(it.d - g.d - g.vd * 0.4) < 1.2))) return true; }
  return false;
}
function frame(dt) {
  time += dt;
  let c = control(); if (state === 'pause') c.lean = steer.x; else c = smoothLean(c, dt);
  if (state === 'play') { const n = Math.max(1, Math.ceil(dt / 0.012)); for (let i = 0; i < n && state === 'play'; i++) step(dt / n, c); }
  else if (state === 'count') { countT -= dt; if (countT <= 0) { countN--; countT = 0.8; if (countN <= 0) { $('count').textContent = ''; setState('play'); sound.beep(true); g.run = (g.run || 0) + 1; g.vs = 14; } else { $('count').textContent = countN; sound.beep(false); } } }
  else if (state === 'menu' || state === 'setup' || state === 'done') { // витрина: едет сам
    if (state !== 'setup') c = { lean: Math.sin(time * 0.9) * 0.55, crouch: 0.15 };
    if (state === 'done') { g.vs *= Math.exp(-dt * 1.1); g.doneT += dt; c.lean *= clamp(g.vs / 9, 0, 1); if (input === 'body' && g.doneT > 1.5 && motion.handsUp > 700) { motion.handsUp = 0; begin(); } }
    else { g.vs = 9; if (g.s > track.length - 80) g.s = 12; }
    g.s = Math.min(track.length + 20, g.s + g.vs * dt); g.d += (Math.sin(time * 0.9 - 1.2) * 2.6 - g.d) * Math.min(1, dt * 2); g.y = 0;
    if (state === 'setup') setupTick(dt);
  }
  const frozen = state === 'pause';
  track.frame(g.s, g.d, F); rider.root.position.set(F.x, F.y, F.z); rider.root.rotation.y = F.yaw;
  if (!frozen) {
    rider.tumble = Math.max(0, rider.tumble - dt * 1.1); rider.spin = g.spin;
    let base = 0; for (const it of items) if (it.type === 'ramp' && Math.abs(g.s - it.s) < 2.5 && Math.abs(g.d - it.d) < 2.4 && state === 'play') { const u = (g.s - it.s + 2.5) / 5; base = 1.5 * u * u; }
    rider.update(dt, time, { lean: c.lean, crouch: c.crouch, air: Math.max(g.y, base), arms: input === 'body' && state !== 'menu' && motion.seen ? motion.arms : null, speed: g.vs, pitch: F.pitch, ground: F.pitch });
    // след
    if (g.y < 0.05 && base === 0) {
      const l = trail[0]; if (!l || Math.hypot(l[0] - F.x, l[2] - F.z) > 0.5) { const w = 0.15 + Math.abs(c.lean) * 0.12, cx = Math.cos(F.yaw) * w, cz = -Math.sin(F.yaw) * w; trail.unshift([F.x, F.y + 0.03, F.z, cx, cz, 1]); }
    } else if (trail[0] && trail[0][3]) trail.unshift([F.x, F.y + 0.03, F.z, 0, 0]);
    if (trail.length > TR) trail.length = TR;
    for (let i = 0; i < TR; i++) { const q = trail[Math.min(i, trail.length - 1)] || [0, -999, 0, 0, 0], o = i * 6; trailP[o] = q[0] - q[3]; trailP[o + 1] = q[1]; trailP[o + 2] = q[2] - q[4]; trailP[o + 3] = q[0] + q[3]; trailP[o + 4] = q[1]; trailP[o + 5] = q[2] + q[4]; }
    trailG.attributes.position.needsUpdate = true;
    // брызги снега из-под канта
    if (!g.air && g.vs > 5 && (Math.abs(c.lean) > 0.2 || g.edge)) { const q = Math.sign(c.lean) * -3.4; spray(F.x - F.tx * 0.5, F.y, F.z + F.ty * 0.5, Math.ceil(Math.abs(c.lean) * dt * (phone ? 220 : 520)), F.tx * g.vs * 0.55 + F.ty * q, 2 + Math.abs(c.lean) * 1.6, -F.ty * g.vs * 0.55 + F.tx * q, 1.8); }
    if (!g.air && base === 0 && g.vs > 20 && state === 'play') spray(F.x - F.tx * 0.9, F.y, F.z + F.ty * 0.9, Math.random() < dt * (phone ? 25 : 60) ? 1 : 0, F.tx * g.vs * 0.35, 1.3, -F.ty * g.vs * 0.35, 1.6);
    for (let i = 0; i < PN; i++) if (pL[i] > 0) { pL[i] -= dt; const k = i * 3; pV[k + 1] -= 8 * dt; pP[k] += pV[k] * dt; pP[k + 1] += pV[k + 1] * dt; pP[k + 2] += pV[k + 2] * dt; const big = pA[i * 2] > 0.12; if (big) { pA[i * 2] += dt * 0.9; pV[k + 1] += 5.5 * dt; pV[k] *= 1 - 2.2 * dt; pV[k + 2] *= 1 - 2.2 * dt; } pA[i * 2 + 1] = Math.min(1, pL[i] * 2.2) * (big ? 0.3 : 0.95); if (pL[i] <= 0) pP[k + 1] = -9999; }
    pG.attributes.position.needsUpdate = pG.attributes.a.needsUpdate = true;
  }
  placeCamera(dt, c); world.update(time, camera.position, g.s); level.update(time, g.s); placeSun(); streaks(dt);
  sound.ride(state === 'play' ? g.vs : 0, c.lean, g.air);
  if (state === 'play') {
    hud.stats(g.vs, g.mult, g.score, track.length - 40 - g.s); hud.lean(c.lean); hud.bubble(needJump());
    if (input === 'body') { g.lost = motion.seen ? 0 : g.lost + dt; $('lost').classList.toggle('on', g.lost > 0.8); hud.body(g.lost < 0.5); }
  }
  if (state === 'play' || state === 'count') { if ((mapN = (mapN + 1) % 2) === 0) hud.drawMap(g.s, g.d); if (input === 'body' && bodyCtl.running) bodyCtl.draw($('mini'), true); }
  renderer.render(scene, camera);
}
let last = 0, slow = 0, seen = 0;
function loop(t) {
  requestAnimationFrame(loop);
  const raw = (t - last) / 1000; last = t; if (!track || state === 'loading') return;
  frame(clamp(raw, 0.001, 0.05));
  if (state === 'play' && raw < 0.2) { seen++; slow += raw > 0.024 ? 1 : 0; if (seen > 90) { if (slow > 45) { if (dpr > 0.8) { dpr = Math.max(0.8, dpr * 0.82); resize(); } else if (sun.castShadow && phone) sun.castShadow = false; } seen = slow = 0; } } // не тянет — снижаем чёткость
}

/* ---------- ввод ---------- */
addEventListener('resize', resize);
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  if (state === 'play' && ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (e.repeat) return; keys[e.code] = true;
  if (['Space', 'ArrowUp', 'KeyW'].includes(e.code) && state === 'play') jump();
  if (e.code === 'Escape' || e.code === 'KeyP') state === 'pause' ? setState(g.was) : pause();
});
addEventListener('keyup', (e) => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
{ // касания: веди пальцем влево-вправо, резко вверх — прыжок
  const v = $('view'); let p0 = null;
  v.addEventListener('pointerdown', (e) => { p0 = { x: e.clientX, y: e.clientY, id: e.pointerId, j: false }; try { v.setPointerCapture(e.pointerId); } catch { /* не страшно */ } });
  v.addEventListener('pointermove', (e) => { if (!p0 || e.pointerId !== p0.id) return; touch.on = true; touch.lean = clamp((e.clientX - p0.x) / 110, -1, 1); if (!p0.j && p0.y - e.clientY > 45) { p0.j = true; jump(); } if (e.clientY - p0.y > 0) { p0.y = e.clientY; p0.j = false; } });
  const up = () => { p0 = null; touch.lean = 0; touch.on = false; }; v.addEventListener('pointerup', up); v.addEventListener('pointercancel', up);
}
const plural = (n) => (n % 10 === 1 && n % 100 !== 11 ? 'очко' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'очка' : 'очков');
const icon = () => { $('bSound').textContent = sound.on ? '♪' : '✕'; $('bSound').title = sound.on ? 'Звук включён' : 'Звук выключен'; };
icon(); $('bSound').onclick = (e) => { sound.unlock(); sound.toggle(); icon(); e.currentTarget.blur(); };
$('bPause').onclick = pause; $('bResume').onclick = () => setState(g.was); $('bQuit').onclick = $('bMenu').onclick = quit;
$('bRecal').onclick = () => { setState('setup'); setStep(0); };
$('bBody').onclick = startBody;
$('bKeys').onclick = () => { sound.unlock(); setInput('keys'); begin(); $('place').textContent = phone ? 'Веди пальцем, смахни вверх для прыжка' : 'Стрелки: поворот. Пробел: прыжок'; $('place').classList.add('on'); clearTimeout(g.tm); g.tm = setTimeout(() => $('place').classList.remove('on'), 4500); };
$('bSkip').onclick = () => { motion.calibrate(); begin(); }; $('bBack').onclick = quit; $('bAgain').onclick = begin;
$('sens').value = motion.sens; $('sens').oninput = (e) => { motion.sens = +e.target.value; store.set('sens', motion.sens); };

window.game = { g, touch, steer, get state() { return state; }, get track() { return track; }, get items() { return items; }, get world() { return world; }, bodyCtl, motion, renderer, frame, begin, setState, jump, camera, scene, rider }; // для отладки

try {
  data = await (await fetch('data/minsk.json')).json();
  await Promise.race([Promise.all(['700 20px "Roboto Condensed"', '800 20px "Roboto Condensed"'].map((f) => document.fonts.load(f, 'Мінск'))), new Promise((r) => setTimeout(r, 2500))]).catch(() => {});
  await paintWait(); loadRoute(routeId); drawRoutes(); setInput('keys'); setState('menu'); requestAnimationFrame(loop);
} catch (e) { fail('Не удалось загрузить город. Проверь интернет и обнови страницу.'); throw e; }
