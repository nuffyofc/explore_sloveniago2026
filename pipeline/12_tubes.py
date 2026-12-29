"""Tunnels and underpasses: axis, floor heights from the laser scan, how far the open cutting reaches. Writes src/bores.ts."""
import json, math, sys
import numpy as np
from common import RAW, WORK, OUT, ROOT, X_MIN, Z_MIN, world

G = np.load(WORK / "big_ground.npy", mmap_mode="r")
c = json.load(open(OUT / "city.json", encoding="utf8"))
S = c["step"]; cols = c["nx"] * c["chunk"] // S + 1
H = np.fromfile(OUT / "heights.bin", dtype=np.int16).reshape(-1, cols) * .02
els = json.load(open(RAW / "osm.json", encoding="utf8"))["elements"]
W = {e["id"]: e for e in els if e["type"] == "way" and "highway" in e.get("tags", {})}
at = {}
for w in W.values():
    for n in w["nodes"]: at.setdefault(n, []).append(w["id"])
P = {i: [world(q["lon"], q["lat"]) for q in w["geometry"]] for i, w in W.items()}

def grid(x, z):
    fx = (x - c["x0"]) / S; fz = (z - c["z0"]) / S; i = int(fx); j = int(fz); u = fx - i; v = fz - j
    a, b, d, e = H[j, i], H[j, i + 1], H[j + 1, i], H[j + 1, i + 1]
    return float(a + u * (b - a) + v * (d - a) if u + v <= 1 else e + (1 - u) * (d - e) + (1 - v) * (b - e))
def laser(x, z, r=1):
    i = int(z - Z_MIN); j = int(x - X_MIN); q = G[max(0, i - r):i + r + 1, max(0, j - r):j + r + 1]; q = q[np.isfinite(q)]
    return q - 50 if len(q) else None
def low(x, z):
    q = laser(x, z); return None if q is None else float(np.percentile(q, 30))

# way, look, half width, wall height, 1 = round vault, shift to the right, floor cross-section; own floor heights where Italy has no laser scan
SITES = [
    (23657115, "concrete", 4.9, 2.0, 1, 0, "road"), (39921410, "concrete", 6.0, 1.7, 1, 1.7, "walk"), (164483553, "box", 5.6, 5.2, 0, 0, "road"),
    (128552749, "stone", 2.55, 2.7, 1, 0, "cycle"), (878917234, "crib", 5.2, 5.3, 0, 0, "road"),
    (227971232, "box", 2.4, 2.7, 0, 0, "cycle"), (352881555, "box", 2.4, 2.7, 0, 0, "cycle"), (1023912182, "box", 2.4, 2.7, 0, 0, "cycle"),
    (28415938, "stone", 3.3, 4.6, 0, 0, "plain"), (352886407, "box", 2.7, 3.8, 0, 0, "plain"), (878917237, "box", 3.3, 2.5, 0, 0.6, "plain"),
    (855613615, "box", 1.6, 2.5, 0, 0, "foot"), (415333859, "box", 1.6, 2.6, 0, 0, "foot"), (269940504, "box", 1.7, 2.5, 0, 0, "cycle"), (128552873, "box", 2.0, 2.6, 0, 0, "cycle"),
    (161776565, "box", 3.6, 4.4, 0, 0, "plain"), (25977065, "box", 3.6, 4.4, 0, 0, "plain"), (25677823, "box", 3.6, 4.4, 0, 0, "plain"), (25677957, "box", 3.6, 4.4, 0, 0, "plain"),
    (1243523656, "box", 4.4, 3.7, 0, 1.1, "plain", 16.5, 16.9), (1243523654, "box", 3.6, 3.7, 0, 0, "plain", 16.9, 16.5),
    (934972010, "box", 2.2, 3.4, 0, 0, "gravel"), (1274073478, "box", 2.2, 3.4, 0, 0, "gravel"), (524343961, "stone", 1.9, 2.2, 1, 0, "gravel"),
    (1195183308, "box", 2.6, 4.2, 0, 0, "gravel"), (678640460, "box", 2.6, 4.2, 0, 0, "gravel"), (1333729160, "box", 2.4, 3.6, 0, 0, "gravel"),
]
only = set(map(int, sys.argv[1:]))
out, patches = [], {}

def follow(way, end):
    """The road on from one mouth: points a metre apart, straightest way of the same sort."""
    p, n = P[way], W[way]["nodes"]
    if end: p, n = p[::-1], n[::-1]
    line = [p[0]]; ux, uz = p[0][0] - p[1][0], p[0][1] - p[1][1]; cur, node, total = way, n[0], 0; reach = 130 if W[way]["tags"]["highway"] == "primary" else 70
    while total < reach:
        best = None
        for q in at.get(node, []):
            nn = W[q]["nodes"]; k = nn.index(node)
            for d in (-1, 1):
                if 0 <= k + d < len(nn) and True:
                    b = P[q][k + d]; vx, vz = b[0] - P[q][k][0], b[1] - P[q][k][1]; l = math.hypot(vx, vz)
                    if l < .05: continue
                    cos = (ux * vx + uz * vz) / l / (math.hypot(ux, uz) or 1) + (.05 if W[q]["tags"]["highway"] == W[way]["tags"]["highway"] else 0)
                    if cos > .55 and (best is None or cos > best[0]): best = (cos, q, nn[k + d], b, vx, vz, l)
        if not best: break
        _, cur, node, b, ux, uz, l = best; line.append(b); total += l
    if total < 14: l = math.hypot(ux, uz); line.append((line[-1][0] + ux / l * 14, line[-1][1] + uz / l * 14))
    d = [0]
    for a, b in zip(line, line[1:]): d.append(d[-1] + math.dist(a, b))
    r = []
    for t in np.arange(0, min(d[-1], reach) + .01, 1):
        k = max(0, min(len(line) - 2, int(np.searchsorted(d, t, "right")) - 1)); f = (t - d[k]) / (d[k + 1] - d[k] or 1)
        r.append((line[k][0] + f * (line[k + 1][0] - line[k][0]), line[k][1] + f * (line[k + 1][1] - line[k][1])))
    return r
def shift(line, o):
    r = []
    for i, (x, z) in enumerate(line):
        a, b = line[max(0, i - 1)], line[min(len(line) - 1, i + 1)]; l = math.dist(a, b) or 1; r.append((x - (b[1] - a[1]) / l * o, z + (b[0] - a[0]) / l * o))
    return r

for id, look, hw, h, vault, off, floor, *own in SITES:
    if only and id not in only: continue
    if id not in W: print("no such way", id); continue
    g = W[id]["tags"]; axis = P[id]; sides = []; L = sum(math.dist(a, b) for a, b in zip(axis, axis[1:]))
    top = h + (hw if vault else 0)
    # the hill or embankment above has its true height, also where the 8 m grid has worn it down
    tl = [0]
    for a, b in zip(axis, axis[1:]): tl.append(tl[-1] + math.dist(a, b))
    up = []; need = max(low(*follow(id, e)[min(6, len(follow(id, e)) - 1)]) or -99 for e in (0, 1)) + top + 1.5
    for j in range(H.shape[0]):
        z = c["z0"] + j * S
        if not min(q[1] for q in axis) - 12 < z < max(q[1] for q in axis) + 12: continue
        for i in range(cols):
            x = c["x0"] + i * S
            if not min(q[0] for q in axis) - 12 < x < max(q[0] for q in axis) + 12: continue
            for (a, b, t0) in zip(axis, axis[1:], tl):
                l = math.dist(a, b); ux, uz = (b[0] - a[0]) / l, (b[1] - a[1]) / l; t = (x - a[0]) * ux + (z - a[1]) * uz; o = -(x - a[0]) * uz + (z - a[1]) * ux
                if 0 <= t <= l and abs(o) < hw + 5 and .5 < t + t0 < L - .5:
                    q = laser(x, z, 2); 
                    if q is None: break
                    v = float(np.percentile(q, 75))
                    if v > H[j, i] + .3 and H[j, i] < need: up.append((i, j, v))
                    break
    for i, j, v in up: H[j, i] = v; patches[(i, j)] = round(v, 2)
    ends = []
    for e in (0, 1):
        r = follow(id, e); y = [low(*q) for q in r]; gr = [grid(*q) for q in r]
        for k in range(len(y)):
            if y[k] is None: y[k] = next((y[m] for d in range(1, 40) for m in (k + d, k - d) if 0 <= m < len(y) and y[m] is not None), gr[k])
        # at the mouth itself the scan already sees the top
        if len(y) > 10 and y[0] - min(y[6:10]) > 1.5: y[:8] = [min(v, min(y[6:10])) for v in y[:8]]
        k0 = min(3, len(y) - 1); m = min(y[1:5]) if len(y) > 5 else min(y)
        for k in range(k0): y[k] = min(y[k], y[k0]) if len(y) > 3 else m
        wide = [float(np.median(y[max(0, k - 6):k + 7])) for k in range(len(y))]
        y = [m if v - m > .8 and k > 5 else v for k, (v, m) in enumerate(zip(y, wide))] # another bridge or a parked lorry over the road
        y = [float(np.median(y[max(0, k - 2):k + 3])) for k in range(len(y))]; y = [sum(y[max(0, k - 2):k + 3]) / len(y[max(0, k - 2):k + 3]) for k in range(len(y))]
        if own: y = [own[e] + (gr[min(40, len(gr) - 1)] - own[e]) * min(1, k / 40) for k in range(len(y))]
        last = 6
        for k in range(len(y)):
            if abs(gr[k] - y[k]) > .25 and k - last < 9: last = k
        # it ends where road and drawn ground meet best, and runs into the ground over ten metres
        last = min(range(min(last, len(y) - 11) if len(y) > 20 else min(last, len(y) - 1), min(last + 12, len(y))), key=lambda k: abs(gr[k] - y[k]) + k * .01 + max(0, 8 - k)); ease = min(10, max(3, last - 3)); line = []
        for k in range(last + 1):
            f = max(0, min(1, (k - (last - ease)) / ease)); line.append((*r[k], y[k] + f * (gr[k] - y[k])))
        ends.append(line)
    y0, y1 = ends[0][0][2], ends[1][0][2]
    tube = [(x, z, y0 + (y1 - y0) * t / L) for (x, z), t in zip(axis, tl)]
    def slim(l): # only the points that matter
        keep = [0]
        for k in range(1, len(l) - 1):
            a, b = l[keep[-1]], l[k + 1]; n = k + 1 - keep[-1]
            if any(math.dist(l[m], [a[q] + (b[q] - a[q]) * (m - keep[-1]) / n for q in range(3)]) > .07 for m in range(keep[-1] + 1, k + 1)): keep.append(k)
        return [l[k] for k in keep] + [l[-1]]
    def move(l, o):
        q = shift([(a, b) for a, b, _ in l], o); return [(round(a, 2), round(b, 2), round(m[2], 2)) for (a, b), m in zip(q, l)]
    a, b = move(slim(ends[0])[::-1], off), move(slim(ends[1]), off); t = move(tube, off); a[-1] = t[0]; b[0] = t[-1]
    cover = min(grid(*[axis[k][q] + (axis[k + 1][q] - axis[k][q]) * f for q in (0, 1)]) for k in range(len(axis) - 1) for f in (.5,))
    print(id, g.get("name", ""), f"L {L:.0f} floor {y0:.1f}..{y1:.1f} ceiling +{top:.1f}, ground above {cover - max(y0, y1):.1f}, cuts {len(ends[0])-1} {len(ends[1])-1} m, raised {len(up)}")
    out.append(dict(id=id, look=look, hw=hw, h=h, vault=vault, floor=floor, k=g["highway"], n=g.get("name", ""), one=1 if g.get("oneway") == "yes" else 0, car=1 if g["highway"] in ("primary", "secondary", "residential", "service") and g.get("access") not in ("no", "private") else 0,
        way=[[round(v, 1) for v in q] for q in axis], t=t, a=a, b=b))
if not only:
    f = open(ROOT / "src" / "bores.ts", "w", encoding="utf8", newline="\n")
    f.write("/** Made by pipeline/12_tubes.py: do not edit. Tunnels and underpasses of the map: t = axis of the covered part (x, z, floor), a and b = open cutting before and after it. */\nexport interface Bore { id: number; look: string; hw: number; h: number; vault: number; floor: string; k: string; n: string; one: number; car: number; way: number[][]; t: number[][]; a: number[][]; b: number[][] }\nexport const BORES: Bore[] = [\n")
    for o in out: f.write("  " + json.dumps(o, ensure_ascii=False, separators=(",", ":")) + ",\n")
    f.write("];\n/** Corners of the height grid that the scan shows higher, above a tunnel: column, row, metres. */\nexport const RAISE: number[][] = " + json.dumps([[i, j, v] for (i, j), v in patches.items()], separators=(",", ":")) + ";\n")
