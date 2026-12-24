"""Собирает data/minsk.json из выгрузок OpenStreetMap (osm/roads.json, osm/city.json, osm/relations.json).
Запуск: python tools/build_map.py   (как получить выгрузки: см. README)"""
import json, math, heapq, collections, sys
sys.stdout.reconfigure(encoding='utf8')
LAT0, LON0 = 53.9023, 27.5619            # центр: Октябрьская площадь
KX = 111320 * math.cos(math.radians(LAT0)); KY = 111257
P = lambda p: ((p['lon'] - LON0) * KX, (p['lat'] - LAT0) * KY)   # x = восток, y = север, метры
STEP = 6; CORRIDOR = 135

roads = [w for w in json.load(open('osm/roads.json', encoding='utf8'))['elements'] if w['type'] == 'way']
city = json.load(open('osm/city.json', encoding='utf8'))['elements']
# контуры составных объектов (река, крупные здания) лежат отдельно
city = [e for e in city if e['type'] != 'relation'] + json.load(open('osm/relations.json', encoding='utf8'))['elements']
extra = json.load(open('osm/parts.json', encoding='utf8'))['elements']   # юг города и 3D-части зданий
ids = {(e['type'], e['id']) for e in city}
city += [e for e in extra if (e['type'], e['id']) not in ids and 'building' in e.get('tags', {})]
parts = [e for e in extra if 'building:part' in e.get('tags', {}) and e['tags']['building:part'] != 'no']
for w in roads: w['xy'] = [P(p) for p in w['geometry']]

ROUTES = [
    {'id': 'varoty', 'streets': ['вуліца Кірава', 'вуліца Леніна', 'праспект Незалежнасці'],
     'via': [(-667, -1122), (-510, -864), (3, -456), (905, 768)], 'pre': [(-718, -1247), (-685, -1150)]},
    {'id': 'prospekt', 'streets': ['праспект Незалежнасці'],
     'via': [(-994, -862), (301, 213), (1053, 927), (1500, 1565)],
     'pre': [(-1215, -1077), (-1107, -957), (-1055, -899)]},
    {'id': 'niamiha', 'streets': ['вуліца Няміга', 'вуліца Максіма Багдановіча', 'вуліца Янкі Купалы'],
     'via': [(-1078, -291), (-426, 458), (-275, 759), (83, 491), (481, -63), (661, -335)]},
]

def graph(names):
    g = collections.defaultdict(list)
    for w in roads:
        if w['tags']['name'] not in names: continue
        pts = w['xy']; k = [(round(x, 1), round(y, 1)) for x, y in pts]
        for a, b in zip(k, k[1:]):
            d = math.dist(a, b)
            g[a].append((b, d)); g[b].append((a, d * (3 if w['tags'].get('oneway') == 'yes' else 1)))
    return g

def dijkstra(g, a, b):
    q = [(0, a, None)]; prev = {}
    while q:
        d, n, p = heapq.heappop(q)
        if n in prev: continue
        prev[n] = p
        if n == b:
            r = []
            while n: r.append(n); n = prev[n]
            return r[::-1]
        for m, w in g[n]:
            if m not in prev: heapq.heappush(q, (d + w, m, n))
    raise SystemExit(f'нет пути {a}->{b}')

def resample(pts, step):
    out = [pts[0]]; need = step
    for a, b in zip(pts, pts[1:]):
        L = math.dist(a, b); t = need
        while t <= L:
            out.append((a[0] + (b[0]-a[0]) * t/L, a[1] + (b[1]-a[1]) * t/L)); t += step
        need = t - L
    return out

def smooth(v, r, n):
    for _ in range(n):
        v = [tuple(sum(c) / len(c) for c in zip(*v[max(0, i-min(r, i, len(v)-1-i)): i+min(r, i, len(v)-1-i)+1])) for i in range(len(v))]
    return v

def tangents(p):
    out = []
    for i in range(len(p)):
        a, b = p[max(0, i-1)], p[min(len(p)-1, i+1)]; L = math.dist(a, b) or 1
        out.append(((b[0]-a[0])/L, (b[1]-a[1])/L))
    return out

def crosshit(o, d, a, b):
    """пересечение луча o+t*d с отрезком ab -> t"""
    ex, ey = b[0]-a[0], b[1]-a[1]; den = d[0]*ey - d[1]*ex
    if abs(den) < 1e-9: return None
    wx, wy = a[0]-o[0], a[1]-o[1]
    t = (wx*ey - wy*ex)/den; u = (wx*d[1] - wy*d[0])/den
    return t if 0 <= u <= 1 else None

def relax(p, rmin):
    """сглаживает только слишком крутые повороты, чтобы на них можно было вписаться"""
    for _ in range(400):
        bad = set()
        for i in range(3, len(p)-3):
            a = math.atan2(p[i][1]-p[i-3][1], p[i][0]-p[i-3][0]); b = math.atan2(p[i+3][1]-p[i][1], p[i+3][0]-p[i][0])
            if abs((b-a+math.pi) % (2*math.pi)-math.pi) > 3*STEP/rmin: bad |= set(range(max(1, i-6), min(len(p)-1, i+7)))
        if not bad: break
        p = [tuple((p[i-1][k]+2*p[i][k]+p[i+1][k])/4 for k in (0, 1)) if i in bad else p[i] for i in range(len(p))]
    return resample(p, STEP)

def build_route(r):
    g = graph(r['streets']); nodes = list(g)
    key = [min(nodes, key=lambda n: math.dist(n, v)) for v in r['via']]
    path = [key[0]]
    for a, b in zip(key, key[1:]): path += dijkstra(g, a, b)[1:]
    path = r.get('pre', []) + path   # площадь перед вокзалом: едем между башнями
    p = resample(path, STEP); t = tangents(p)
    # проспекты в OSM нарисованы двумя линиями: сдвигаемся к середине
    segs = [(a, b) for w in roads if w['tags']['name'] in r['streets'] for a, b in zip(w['xy'], w['xy'][1:])]
    off = []
    for o, d in zip(p, t):
        n = (-d[1], d[0]); best = 0
        for a, b in segs:
            L = math.dist(a, b)
            if not L or abs((b[0]-a[0])*d[0] + (b[1]-a[1])*d[1])/L < .93: continue
            h = crosshit(o, n, a, b)
            if h is not None and 4 < h < 26 and (not best or h < best): best = h
        off.append((best/2,))
    off = smooth(off, 6, 3)
    p = [(o[0]-d[1]*k[0], o[1]+d[0]*k[0]) for o, d, k in zip(p, t, off)]
    p = relax(resample(smooth(p, 3, 3), STEP), 34)
    # имя улицы и боковые перекрёстки в каждой точке
    names = []
    t = tangents(p)
    for o, d in zip(p, t):
        best = min(((dseg(o, a, b), w) for w in roads if w['tags']['name'] in r['streets'] for a, b in zip(w['xy'], w['xy'][1:])), key=lambda z: z[0])
        names.append(best[1]['tags']['name'])
    gaps = [set(), set()]
    for w in roads:
        if w['tags']['name'] in r['streets']: continue
        for a, b in zip(w['xy'], w['xy'][1:]):
            for i, (o, d) in enumerate(zip(p, t)):
                if min(math.dist(o, a), math.dist(o, b)) > 90: continue
                for side, s in ((0, 1), (1, -1)):
                    # линия бордюра на расстоянии 12 м, шаг вдоль трассы
                    e = (o[0]-s*d[1]*12, o[1]+s*d[0]*12)
                    h = crosshit(e, d, a, b)
                    if h is not None and 0 <= h < STEP:
                        for k in (-1, 0, 1, 2): gaps[side].add(i+k)
    ns = []; 
    for i, n in enumerate(names):
        if not ns or ns[-1][1] != n: ns.append([i, n])
    ns = [x for j, x in enumerate(ns) if j+1 == len(ns) or ns[j+1][0]-x[0] > 8]
    ns = [x for j, x in enumerate(ns) if j == 0 or ns[j-1][1] != x[1]]
    return {'id': r['id'], 'pts': [[round(x, 1), round(y, 1)] for x, y in p], 'names': ns,
            'gapL': sorted(i for i in gaps[0] if 0 <= i < len(p)), 'gapR': sorted(i for i in gaps[1] if 0 <= i < len(p))}

def dseg(p, a, b):
    ex, ey = b[0]-a[0], b[1]-a[1]; L = ex*ex+ey*ey
    u = 0 if not L else max(0, min(1, ((p[0]-a[0])*ex + (p[1]-a[1])*ey)/L))
    return math.hypot(p[0]-a[0]-u*ex, p[1]-a[1]-u*ey)

def area(q): return sum(a[0]*b[1]-b[0]*a[1] for a, b in zip(q, q[1:]+q[:1]))/2
def inside(p, q):
    c = False
    for a, b in zip(q, q[1:]+q[:1]):
        if (a[1] > p[1]) != (b[1] > p[1]) and p[0] < (b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0]: c = not c
    return c
def simplify(q, eps):
    if len(q) < 3: return q
    i, d = max(((i, dseg(q[i], q[0], q[-1])) for i in range(1, len(q)-1)), key=lambda z: z[1])
    return [q[0], q[-1]] if d < eps else simplify(q[:i+1], eps)[:-1] + simplify(q[i:], eps)
def ring(q, eps=.7):
    if math.dist(q[0], q[-1]) < .05: q = q[:-1]
    if len(q) < 3: return None
    far = max(range(len(q)), key=lambda i: math.dist(q[i], q[0]))
    q = simplify(q[:far+1], eps)[:-1] + simplify(q[far:]+[q[0]], eps)[:-1]
    if len(q) < 3: return None
    return q if area(q) > 0 else q[::-1]
def stitch(ways):
    ways = [list(w) for w in ways]; out = []
    while ways:
        c = ways.pop()
        while math.dist(c[0], c[-1]) > .1:
            for i, w in enumerate(ways):
                if math.dist(w[0], c[-1]) < .1: c += w[1:]; ways.pop(i); break
                if math.dist(w[-1], c[-1]) < .1: c += w[-2::-1]; ways.pop(i); break
            else: break
        out.append(c)
    return out
def outers(e):
    if e['type'] == 'way': return [[P(p) for p in e['geometry']]]
    return stitch([[P(p) for p in m['geometry']] for m in e.get('members', []) if m['type'] == 'way' and m['role'] in ('outer', '') and m.get('geometry')])

R = [build_route(r) for r in ROUTES]
allp = [q for r in R for q in r['pts']]
def near(q): return min(math.dist(c, a) for c in (q[::max(1, len(q)//8)]) for a in allp[::2])

def num(v):
    try: return float(str(v).replace(',', '.').split()[0])
    except Exception: return None
B, LAND, stats = [], [], collections.Counter()
FAR = ('дом правительства', 'театр оперы', 'ратуша', 'девы марии')   # видны издалека, берём даже вне коридора
SHAPES = {'hipped': 'h', 'gabled': 'g', 'pyramidal': 'p', 'cone': 'p', 'dome': 'd', 'onion': 'o', 'round': 'g', 'half-hipped': 'h', 'mansard': 'm', 'gambrel': 'm', 'quadruple_saltbox': 'h', 'skillion': 's', 'many': 'h'}
def heights(t, base):
    lv, ml = num(t.get('building:levels')), num(t.get('building:min_level'))
    rl = num(t.get('roof:levels')) or 0
    rh = num(t.get('roof:height'))
    if rh is None: rh = 0 if t.get('roof:shape') in (None, 'flat') else (rl*2.7 or None)
    h = num(t.get('height')) or (lv*3.5 + 1.2 + (rh or 0) if lv else None)
    lo = num(t.get('min_height')) or (ml*3.5 if ml else 0)
    return h or base, lo, rh
def volume(q, t, inh=None, part=False):
    inh = inh or {}
    A = area(q); g = lambda k: t.get(k) or inh.get(k)
    dflt = 6 if A < 200 else 10 if A < 500 else 17
    h, lo, rh = heights(t, heights(inh, dflt)[0] if part else dflt)
    if h - lo < .15: return None
    b = {'p': [round(v*10) for xy in q for v in xy], 'h': round(h, 1)}
    if lo: b['b'] = round(lo, 1)
    sh = SHAPES.get(t.get('roof:shape'))
    if sh: b['r'] = sh
    if rh and sh: b['rh'] = round(rh, 1)
    for k, o in (('building:colour', 'c'), ('roof:colour', 'rc'), ('building:material', 'm')):
        if g(k): b[o] = g(k)
    if not part or t.get('building:part') not in ('yes', None): b['t'] = t.get('building') or t.get('building:part')
    if part: b['k'] = 1
    d = num((g('start_date') or '').replace('C', '').split('-')[0].split('..')[0].strip('~ ')) if g('start_date') else None
    if g('building:architecture') == 'stalinist_neoclassicism' or (d and 1933 <= d <= 1961): b['st'] = 1
    elif d and d < 1933: b['st'] = 0
    elif d: b['st'] = 2
    n = t.get('name:ru') or t.get('name')
    if n and n not in ('Стена',): b['n'] = n
    return b

PT = []
for e in parts:
    for o in outers(e):
        q = ring(o, .15)
        if q and area(q) > .6: PT.append((q, e['tags'], (sum(v[0] for v in q)/len(q), sum(v[1] for v in q)/len(q))))
used, seen = set(), set()
for e in city:
    t = e.get('tags', {})
    if 'building' not in t or t['building'] in ('roof', 'construction', 'no'): continue
    for o in outers(e):
        q = ring(o, .45)
        if not q or area(q) < 25: continue
        d = near(q); top = heights(t, 0)[0] or 0
        far = top > 38 or any(w in (t.get('name:ru') or '').lower() for w in FAR)
        if d > (330 if far else CORRIDOR): continue
        k = tuple(round(v) for v in q[0]) + (round(area(q)),)
        if k in seen: continue
        seen.add(k)
        x0, x1, y0, y1 = min(v[0] for v in q), max(v[0] for v in q), min(v[1] for v in q), max(v[1] for v in q)
        mine = [i for i, (pq, pt, c) in enumerate(PT) if i not in used and x0-1 < c[0] < x1+1 and y0-1 < c[1] < y1+1 and (inside(c, q) or min(dseg(c, a, b) for a, b in zip(q, q[1:]+q[:1])) < 1)]
        ground = sum(area(PT[i][0]) for i in mine if (heights(PT[i][1], 5)[1] < 1.5))
        if any(inside(a, q) for a in allp) and not mine: stats['на дороге'] += 1; continue
        for i in mine:
            used.add(i); v = volume(PT[i][0], PT[i][1], t, True)
            if v and not any(inside(a, PT[i][0]) for a in allp): B.append(v); stats['части'] += 1
        if ground < area(q)*.55:
            v = volume(q, t)
            if v: B.append(v); stats['целиком'] += 1
        elif t.get('name:ru') or t.get('name'): stats['детальные'] += 1; LAND.append({'n': t.get('name:ru') or t['name'], 'x': round(sum(v[0] for v in q)/len(q)), 'y': round(sum(v[1] for v in q)/len(q))})
for i, (q, t, c) in enumerate(PT):
    if i not in used and near(q) < CORRIDOR and not any(inside(a, q) for a in allp):
        v = volume(q, t, None, True)
        if v: B.append(v); stats['части без здания'] += 1

# просвет от оси улицы до ближайшей стены, влево и вправо
walls = [(a, b) for v in B if v.get('b', 0) < 4 for q in [list(zip([x/10 for x in v['p'][::2]], [x/10 for x in v['p'][1::2]]))] for a, b in zip(q, q[1:]+q[:1])]
def clearance(p):
    cl = [[], []]
    for i, o in enumerate(p):
        near_w = [w for w in walls if abs(w[0][0]-o[0]) + abs(w[0][1]-o[1]) < 160]
        a, b = p[max(0, i-1)], p[min(len(p)-1, i+1)]; L = math.dist(a, b); d = ((b[0]-a[0])/L, (b[1]-a[1])/L)
        for s_, n in ((0, (-d[1], d[0])), (1, (d[1], -d[0]))):
            hs = [h for w in near_w for h in [crosshit(o, n, *w)] if h is not None and h > 0]
            cl[s_].append(min(hs + [45]))
    return [[min(c[max(0, i-2):i+3]) for i in range(len(c))] for c in cl]
for r in R:
    for _ in range(3):   # отодвинуть трассу от слишком близких стен к середине улицы
        p = r['pts']; L_, R_ = clearance(p); t = tangents(p)
        sh = [((max(-6, min(6, (min(r_, 19)-min(l_, 19))/2)),) if min(l_, r_) < 15 else (0,)) for l_, r_ in zip(L_, R_)]
        sh = smooth(sh, 5, 2)
        r['pts'] = [[round(o[0]+d[1]*k[0], 1), round(o[1]-d[0]*k[0], 1)] for o, d, k in zip(p, t, sh)]
    cl = clearance(r['pts'])
    r['clL'], r['clR'] = ([round(v, 1) for v in c] for c in cl)
W = []
for e in city:
    t = e.get('tags', {})
    if t.get('natural') == 'water':
        for o in outers(e):
            q = ring(o, 1.5)
            if q and area(q) > 150 and (near(q) < 260 or any(inside(a, q) for a in allp)): W.append([round(v) for xy in q for v in xy])
S = []
for w in roads:
    if near(w['xy']) < CORRIDOR:
        S.append({'p': [round(v*10) for xy in simplify(w['xy'], .5) for v in xy], 'w': 3.4*(num(w['tags'].get('lanes')) or 2)+1, 'n': w['tags']['name']})
poi = json.load(open('osm/poi.json', encoding='utf8'))['elements']
def ctr(e):
    g = [P(e)] if e['type'] == 'node' else [P(p) for p in e.get('geometry', [])] or [P({'lat': (e['bounds']['minlat']+e['bounds']['maxlat'])/2, 'lon': (e['bounds']['minlon']+e['bounds']['maxlon'])/2})]
    return (sum(a[0] for a in g)/len(g), sum(a[1] for a in g)/len(g))
POI = {'shops': [], 'metro': [], 'bus': [], 'trees': [], 'art': [], 'fountain': []}
for e in poi:
    t = e['tags']; c = ctr(e); d = near([c]); xy = [round(c[0], 1), round(c[1], 1)]
    if d > 110: continue
    if 'shop' in t or (t.get('amenity') and t['amenity'] != 'fountain'):
        if d < 60: POI['shops'].append(xy + [t.get('name:be') or t.get('brand') or t['name'], t.get('shop') or t['amenity']])
    elif t.get('railway') == 'subway_entrance': POI['metro'].append(xy)
    elif t.get('highway') == 'bus_stop': POI['bus'].append(xy)
    elif t.get('natural') == 'tree': POI['trees'].append(xy)
    elif t.get('natural') == 'tree_row': POI['trees'] += [[round(a, 1), round(b, 1)] for a, b in resample([P(p) for p in e['geometry']], 8) if near([(a, b)]) < 110]
    elif t.get('tourism') == 'artwork': POI['art'].append(xy + [t.get('artwork_type', ''), t.get('name:ru') or t.get('name', '')])
    elif t.get('amenity') == 'fountain': POI['fountain'].append(xy)
PARK = []
for e in city:
    if e.get('tags', {}).get('leisure') == 'park':
        for o in outers(e):
            q = ring(o, 2)
            if q and near(q) < 150: PARK.append([round(v) for xy in q for v in xy])
json.dump({'src': '© OpenStreetMap contributors, ODbL', 'step': STEP, 'routes': R, 'buildings': B, 'water': W, 'streets': S, 'parks': PARK, 'land': LAND, 'poi': POI},
          open('data/minsk.json', 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
if '-v' in sys.argv:
    for r in R: print(r['id'], 'мин. просвет', min(r['clL']), min(r['clR']), len(r['pts'])*STEP, 'м', r['names'], len(r['gapL']), len(r['gapR']))
    print('вода под трассой:', [i*STEP for r in R for i, a in enumerate(r['pts']) if any(inside(a, list(zip(w[::2], w[1::2]))) for w in W)]); print(len(B), 'домов', dict(stats), len(W), 'вода', len(S), 'улиц', len(PARK), 'парков'); print({k: len(v) for k, v in POI.items()}); print([l['n'] for l in LAND])
    for b in B:
        if 'n' in b: print(b['n'][:60], b.get('t'), b['h'], round(b['p'][0]/10), round(b['p'][1]/10))
