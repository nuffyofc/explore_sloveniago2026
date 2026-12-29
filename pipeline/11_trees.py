"""Every tree, shrub and hedge -> public/data/trees.bin.
Slovenian side: crowns cut out of the 2025 laser scan (11_scan25.py), evergreen or not from near infrared. Italian side: crowns seen in the aerial photo.
OpenStreetMap adds single trees, rows and hedges. File: one count per 256 m square, then three 16 bit words a plant:
x (10 bits, 0.25 m) + height low bits (6) | z (10) + height high bits (2) + species (4) | width or length (8, 0.1 m) + turn or tint (8). Height in steps of 0.15 m."""
import json
import math
import re
import sys
from concurrent.futures import ProcessPoolExecutor
from functools import lru_cache
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
from scipy.spatial import cKDTree
from common import CHUNK, E0, N0, NX, NZ, OUT, RAW, WORK, X_MIN, Z_MIN, world

STREET, PARK, PLANE, CEDAR, SPRUCE, PINE, CYPRESS, POPLAR, BUSH, LAUREL, PALM, HEDGE, MAGNOLIA, ROSE = range(14)
EVER = {CEDAR, SPRUCE, PINE, CYPRESS, LAUREL}
W, H, B, M = NX * CHUNK, NZ * CHUNK, 512, 32
city = json.load(open(OUT / "city.json", encoding="utf-8"))
osm = json.load(open(RAW / "osm.json", encoding="utf-8"))["elements"]
green = json.load(open(RAW / "green.json", encoding="utf-8"))["elements"]


@lru_cache(None)
def masks():
    """1 m pictures: where no trunk may stand, houses, woods, green areas."""
    def pic(): return Image.new("L", (W, H))
    def put(d, p, v): 
        if len(p) > 5: d.polygon([(p[i] / 10 - X_MIN, p[i + 1] / 10 - Z_MIN) for i in range(0, len(p), 2)], fill=v)
    house, no, wood, park = pic(), pic(), pic(), pic()
    dh, dn, dw, dp = (ImageDraw.Draw(q) for q in (house, no, wood, park))
    for b in city["buildings"]:
        put(dh, b["p"], 1)
        for q in b.get("h") or []: put(dh, q, 0)
    for a in city["areas"]:
        if a["k"] in ("water", "pool", "pitch", "track"): put(dn, a["p"], 1)
    n = city["nodes"]
    for w in city["ways"]:
        k = city["kinds"][w["k"]]
        if w.get("b") and w.get("z", 0) != 0 or k == "path" or w.get("r"): continue
        dn.line([(n[i * 2] / 10 - X_MIN, n[i * 2 + 1] / 10 - Z_MIN) for i in w["i"]], fill=1, width=max(1, round(w["w"] / 10 + (1.2 if "d" in w or k == "rail" else -.4))))
    c = city["props"]["cars"]
    for i in range(0, len(c), 3):
        x, z = c[i] / 10 - X_MIN, c[i + 1] / 10 - Z_MIN
        dn.ellipse([x - 1.2, z - 1.2, x + 1.2, z + 1.2], fill=1)
    for e in osm:
        t = e.get("tags") or {}
        green_ = t.get("leisure") in ("park", "garden") or t.get("landuse") == "cemetery"
        if t.get("landuse") == "forest" or t.get("natural") == "wood" or green_:
            for g in [e.get("geometry")] + [m.get("geometry") for m in e.get("members", []) if m.get("role") != "inner"]:
                if g and len(g) > 3:
                    (dp if green_ else dw).polygon([(a - X_MIN, b - Z_MIN) for a, b in (world(q["lon"], q["lat"]) for q in g)], fill=1)
    house = np.asarray(house) > 0
    far = np.asarray(Image.fromarray((ndimage.distance_transform_edt(~house[::4, ::4]) * 4 > 45)).resize((W, H)))
    return house, np.asarray(no) > 0, (np.asarray(wood) > 0) & far, np.asarray(park) > 0


@lru_cache(6)
def tile(e, n):
    f = WORK / f"scan25_{e}_{n}.npz"
    return dict(np.load(f)) if f.exists() else None


def scan(x0, z0, size):
    """0.5 m window of the scan with its corner at world x0, z0."""
    out = {k: np.full((size * 2, size * 2), np.nan, np.float32) for k in ("ground", "roof", "veg", "ndvi")}
    any_, E, N = False, x0 + E0, N0 - z0
    for e in range(E // 1000, (E + size - 1) // 1000 + 1):
        for n in range((N - size) // 1000, (N - 1) // 1000 + 1):
            t = tile(e, n)
            if t is None: continue
            c0, r0 = (e * 1000 - E) * 2, (N - (n + 1) * 1000) * 2             # where the tile starts in this window
            a, b, c, d = max(r0, 0), min(r0 + 2000, size * 2), max(c0, 0), min(c0 + 2000, size * 2)
            if a >= b or c >= d: continue
            any_ = True
            for k in out: out[k][a:b, c:d] = t[k][a - r0:b - r0, c - c0:d - c0]
    return out if any_ else None


def pick(x, y, h, rmin):
    """Highest first; a lower peak too close to a taken one belongs to its crown."""
    o = np.argsort(-h)
    t = cKDTree(np.stack([x, y], 1))
    dead, keep = np.zeros(len(x), bool), []
    for i in o:
        if dead[i]: continue
        keep.append(i)
        for j in t.query_ball_point((x[i], y[i]), rmin[i]): dead[j] = True
    return np.array(keep, int)


def crowns(hg, res, ever, wood, photo_):
    """Cuts a height picture into crowns: x, z (cells), height, width, evergreen share, cone shape."""
    sm = ndimage.gaussian_filter(hg, .9 / res)
    rr, cc = np.nonzero((sm == ndimage.maximum_filter(sm, int(2 / res) | 1)) & (sm > 1.3))
    if not len(rr): return np.zeros((0, 8))
    top = ndimage.maximum_filter(hg, int(1.5 / res) | 1)[rr, cc]
    w, ev = wood[rr, cc], ndimage.gaussian_filter(ever, 1.5 / res)[rr, cc]
    r = np.where(w, 2.8 + .2 * top, np.where(ev > .5, .9 + .13 * top, 1.2 + .2 * top)) / res
    if photo_: r = 1.9 + .19 * top
    k = pick(cc.astype(float), rr.astype(float), top, r)
    rr, cc, top, w = rr[k], cc[k], top[k], w[k]
    # every green cell goes to the crown whose reach covers it best
    gy, gx = np.nonzero(hg > 1); q = min(7, len(rr))
    dist, who = cKDTree(np.stack([cc, rr], 1)).query(np.stack([gx, gy], 1), q)
    dist, who = dist.reshape(len(gx), q) * res, who.reshape(len(gx), q)
    here = hg[gy, gx][:, None]
    cost = np.where((here > top[who] * .3) & (dist < 2.2 + .42 * top[who]) & (here < top[who] + 1.5), dist / (1 + .16 * top[who]), 99)
    b = cost.argmin(1); lab = np.zeros(hg.shape, np.int32)
    lab[gy, gx] = np.where(cost[np.arange(len(b)), b] < 99, who[np.arange(len(b)), b] + 1, 0)
    n, idx = len(rr) + 1, lab.ravel()
    g = np.nonzero(idx)[0]; l = idx[g]; yy, xx = np.divmod(g, hg.shape[1])
    cnt = np.bincount(l, minlength=n).astype(float); c1 = np.maximum(cnt, 1)
    mx, mz = np.bincount(l, xx, n) / c1, np.bincount(l, yy, n) / c1
    mean, e = np.bincount(l, hg.ravel()[g], n) / c1, np.bincount(l, ever.ravel()[g], n) / c1
    area = cnt * res * res; width = 2 * np.sqrt(area / math.pi)
    s = slice(1, None)
    apart = np.hypot(mx[s] - cc, mz[s] - rr) * res
    x, z = np.where(apart < 3.5, mx[s] * .8 + cc * .2, cc), np.where(apart < 3.5, mz[s] * .8 + rr * .2, rr)
    return np.stack([x, z, top, width[s], e[s], mean[s] / np.maximum(top, .1), area[s], w], 1)


def hedges(hg, solid, res, free):
    """Low, dense, long green things become straight pieces; the other low ones shrubs."""
    low = (hg > .55) & (hg < 3) & free
    low &= ndimage.uniform_filter(low.astype(np.float32), 5) > .45
    tall = ndimage.binary_dilation(hg > 3.4, iterations=2)
    low &= ~tall
    lab, n = ndimage.label(low, np.ones((3, 3)))
    out = []
    for i, s in enumerate(ndimage.find_objects(lab), 1):
        yy, xx = np.nonzero(lab[s] == i)
        a = len(yy) * res * res
        if a < 1.2: continue
        hh = hg[s][yy, xx]; h = float(np.percentile(hh, 80))
        p = np.stack([xx + s[1].start, yy + s[0].start], 1).astype(float) * res
        ev = float(solid[s][yy, xx].mean())
        stack = [p]
        while stack:
            q = stack.pop()
            if len(q) * res * res < .8: continue
            c = q.mean(0); u, sv, vt = np.linalg.svd(q - c, full_matrices=False)
            t, o = (q - c) @ vt[0], (q - c) @ vt[1]
            L, T = float(np.ptp(t)) + res, float(np.sqrt(np.mean(o * o)) * 3.4)
            fill = len(q) * res * res / max(L * T, .1)
            if L > 25 or (L > 4 and fill < .62): m = np.median(t) if t.min() < np.median(t) else 0; stack += [q[t < m], q[t >= m]]; continue  # ties: split in the middle
            if L > 2.6 * T and T < 1.9 and L > 2.4: out.append((c[0], c[1], h, L, math.atan2(vt[0][1], vt[0][0]) % math.pi, ev, 1))
            elif L > 6 and T > 2: stack += [q[t < 0], q[t >= 0]]
            else: out.append((c[0], c[1], h, min(6, max(1, math.sqrt(L * T))), 0, ev, 0))
    return out


def block(ij):
    i, j = ij
    x0, z0, S = X_MIN + i * B - M, Z_MIN + j * B - M, B + 2 * M
    house, no, wood, park = masks()
    pad = lambda a, v=0: np.pad(a[max(j * B - M, 0):(j + 1) * B + M, max(i * B - M, 0):(i + 1) * B + M],
                                ((M if j == 0 else 0, max(0, (j + 1) * B + M - H)), (M if i == 0 else 0, max(0, (i + 1) * B + M - W))), constant_values=v)
    hs, nt, wd = pad(house), pad(no, 1), pad(wood)
    photo = np.load(WORK / "photo.npy", mmap_mode="r")
    ph = np.stack([pad(photo[..., k], 200) for k in range(3)], -1).astype(np.float32)
    s, out = scan(x0, z0, S), []
    up = lambda a: np.repeat(np.repeat(a, 2, 0), 2, 1)
    have = np.zeros((S, S), bool)
    if s is not None:
        g = s["ground"]; m = np.isnan(g)
        if m.mean() < .999:
            d, ix = ndimage.distance_transform_edt(m, return_indices=True)
            seen = ~np.isnan(s["veg"]) | ~np.isnan(s["roof"]) | ~m
            have = ndimage.uniform_filter(seen[::2, ::2].astype(np.float32), 25) > .25
            g = ndimage.gaussian_filter(g[ix[0], ix[1]], 1.5)
            hg = np.nan_to_num(s["veg"] - g)
            roof = ~np.isnan(s["roof"]); solid = up(hs) | ndimage.binary_closing(roof, iterations=1)
            hg[solid & (hg < np.nan_to_num(s["roof"] - g) + 1.5)] = 0
            # walls, wires, cranes: thin things without neighbours
            hg[(ndimage.uniform_filter((hg > 1).astype(np.float32), 5) < .3)] = 0
            hg = np.where(hg == 0, ndimage.grey_closing(hg, 3), hg) * (~solid | (hg > 0))
            hg = np.clip(hg, 0, 38); hg *= up(have)
            nd = np.nan_to_num(s["ndvi"]); w8 = (hg > .4).astype(np.float32)
            nd = ndimage.gaussian_filter(nd * w8, 1.5) / (ndimage.gaussian_filter(w8, 1.5) + .01)
            ever = np.clip((nd + .06) / .12, 0, 1).astype(np.float32)
            t = crowns(hg * (hg > 2.2), .5, ever, up(wd), None)
            t[:, :2] = t[:, :2] * .5
            for q in t:
                if q[2] > 2.6 and q[6] > 1.5: out.append((q[0], q[1], q[2], q[3] + .5, q[4], q[5], q[7], 0, 0))
            for c in hedges(hg * ~up(wd), ever, .5, ~solid):
                out.append((c[0], c[1], c[2], c[3], c[5], c[4], 0, 0, 2 if c[6] else 1))
    rest = ~have & ~ndimage.binary_dilation(hs, iterations=1)
    if rest.any():                                       # no scan: dark green spots of the photo
        lum, grn = ph.mean(-1), ph[..., 1] - (ph[..., 0] + ph[..., 2]) / 2
        gl = ndimage.gaussian_filter(lum, .8)
        gs = ndimage.gaussian_filter(grn, 1.5)
        can = ndimage.gaussian_filter(((gs > 1.4 + .02 * gl) & (gl < 100) | pad(park) & (gl < 84)).astype(np.float32), 1.1) * rest
        big = ndimage.binary_opening(can > .5, iterations=1)
        d = ndimage.distance_transform_edt(big)
        hgt = np.where(big, np.clip(3 + 2.1 * np.minimum(d, 5) + (gl - ndimage.gaussian_filter(gl, 4)) * .12, 2.6, 17), 0)
        ever = np.clip((74 - ndimage.gaussian_filter(lum, 1.5)) / 12, 0, 1).astype(np.float32)
        for q in crowns(hgt.astype(np.float32), 1., ever, wd, True):
            if q[6] > 5: out.append((q[0], q[1], np.clip(3.5 + q[3] * 1.05, 4, 19), q[3] * 1.12 + .6, q[4], q[5], q[7], 1, 0))
    if not out: return np.zeros((0, 8))
    a = np.array(out)
    # keep trunks off roads, cars and houses: move them to the nearest free spot, or drop them
    bad = nt | ndimage.binary_dilation(hs, iterations=1)
    d, ix = ndimage.distance_transform_edt(bad, return_indices=True)
    dh = ndimage.distance_transform_edt(~hs)
    c, r = np.clip(a[:, 0].astype(int), 0, S - 1), np.clip(a[:, 1].astype(int), 0, S - 1)
    tree, inside = a[:, 8] == 0, bad[r, c]
    a[inside, 0], a[inside, 1] = ix[1][r, c][inside] + .5, ix[0][r, c][inside] + .5
    move = d[r, c]
    ok = (~inside) | (move < np.where(tree, 3.2, .1)) & tree | (a[:, 8] == 2) & (move < 1.2)
    a = a[ok]; c, r = np.clip(a[:, 0].astype(int), 0, S - 1), np.clip(a[:, 1].astype(int), 0, S - 1)
    t = a[:, 8] == 0
    a[t, 3] = np.minimum(a[t, 3], np.maximum(1.6, dh[r, c][t] * 2 + 1.4))      # crowns stop at the facade
    near = ndimage.distance_transform_edt(~nt)[r, c]
    own = (a[:, 0] >= M) & (a[:, 0] < M + B) & (a[:, 1] >= M) & (a[:, 1] < M + B)
    a, near = a[own], near[own]
    a[:, 0] += x0; a[:, 1] += z0
    return np.concatenate([a, near[:, None]], 1)


def species(a):
    """x z h w ever cone wood photo kind near -> species"""
    x, z, h, w, ev, cone, wood, ph, kind, near = a.T
    slim, r = h / w, np.abs(np.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1
    s = np.where(near < 4, STREET, PARK)
    s = np.where((w > 11) & (h > 13) & (r < .5), PLANE, s)
    s = np.where((slim > 2.7) & (h > 11), POPLAR, s)
    e = ev > .5
    s = np.where(e, np.where(slim > 2.5, CYPRESS, np.where((cone < .62) | (h < 11), np.where((h > 9) & (w > 6.5), CEDAR, SPRUCE), np.where(r < .55, CEDAR, PINE))), s)
    s = np.where(e & (h < 6) & (slim < 2), LAUREL, s)
    s = np.where(ph > 0, np.where(e, np.where(w > 6.5, np.where(r < .5, CEDAR, PINE), np.where(r < .5, CYPRESS, SPRUCE)), s), s)
    s = np.where(wood > 0, np.where(e, np.where(r < .5, PINE, SPRUCE), PARK), s)
    s = np.where((kind == 0) & (h < 4) & ~e, BUSH, s)
    s = np.where(kind == 1, np.where(e, LAUREL, np.where((h < 1.9) & (near < 14) & (r < .22), ROSE, BUSH)), s)
    return np.where(kind == 2, HEDGE, s).astype(int)


def main():
    jobs = [(i, j) for i in range(math.ceil(W / B)) for j in range(math.ceil(H / B))]
    if sys.argv[3:] == ["raw"]: a = np.load(WORK / "trees_raw.npz")["a"]          # keep the crowns of the last run
    else:
        with ProcessPoolExecutor(int(sys.argv[1]) if len(sys.argv) > 1 else 2) as ex:
            got = []
            for n, q in enumerate(ex.map(block, jobs, chunksize=2), 1):                 # a line every few seconds: silence means it hangs, right after the last block told
                got.append(q)
                if n % 6 == 0 or n == len(jobs): print(f"block {n}/{len(jobs)} {jobs[n - 1]}", flush=True)
            a = np.concatenate([q for q in got if len(q)])
    sp = species(a)
    x, z, h, w = a[:, 0].copy(), a[:, 1].copy(), a[:, 2].copy(), a[:, 3].copy()
    wild, kind = a[:, 6] > 0, a[:, 8]
    np.savez(WORK / "trees_raw.npz", a=a, sp=sp)
    rnd = np.random.default_rng(3)
    turn = np.where(kind == 2, np.round(a[:, 5] / math.pi * 256) % 256, rnd.integers(0, 256, len(a))).astype(int)
    # ---- single trees, rows and hedges of the map
    T, plus = cKDTree(np.stack([x, z], 1)), []
    latin = [("platan", PLANE), ("cedrus", CEDAR), ("pinus", PINE), ("cupress", CYPRESS), ("populus", POPLAR), ("arecac", PALM), ("trachy", PALM), ("magnolia", MAGNOLIA), ("taxus", LAUREL), ("picea", SPRUCE), ("abies", SPRUCE), ("metaseq", SPRUCE)]
    named = 0
    for e in green:
        t = e.get("tags") or {}
        txt = " ".join(str(t.get(k, "")) for k in ("species", "genus", "taxon", "species:en", "name")).lower()
        kind_ = next((v for k, v in latin if k in txt), None)
        num = re.match(r"[\d.]+", t.get("height", ""))
        if e["type"] == "node" and t.get("natural") in ("tree", "shrub"):
            px, pz = world(e["lon"], e["lat"]); d, k = T.query((px, pz))
            if d < 3.5:
                if kind_ is not None: sp[k] = kind_; named += 1
                elif t.get("leaf_type") == "needleleaved" and sp[k] in (STREET, PARK, PLANE): sp[k] = CEDAR
            elif t["natural"] == "tree":
                hh = float(num[0]) if num else 7; plus.append((px, pz, hh, hh * .62, kind_ if kind_ is not None else SPRUCE if t.get("leaf_type") == "needleleaved" else STREET, 0))
            else: plus.append((px, pz, 1.3, 1.5, BUSH, 0))
        elif e["type"] == "way" and (t.get("natural") == "tree_row" or t.get("barrier") == "hedge"):
            p = [world(q["lon"], q["lat"]) for q in e["geometry"]]
            for (ax, az), (bx, bz) in zip(p, p[1:]):
                L = math.hypot(bx - ax, bz - az)
                if L < .5: continue
                if t.get("barrier") == "hedge":
                    n = math.ceil(L / 20)
                    for q in range(n):
                        f = (q + .5) / n; mx, mz = ax + (bx - ax) * f, az + (bz - az) * f
                        if T.query((mx, mz))[0] > 2.5: plus.append((mx, mz, min(float(num[0]), 2.6) if num else 1.4, L / n, HEDGE, round(math.atan2(bz - az, bx - ax) % math.pi / math.pi * 256) % 256))
                else:
                    n = max(1, round(L / 7.5))
                    for q in range(n):
                        mx, mz = ax + (bx - ax) * (q + .5) / n, az + (bz - az) * (q + .5) / n
                        if T.query((mx, mz))[0] > 5: plus.append((mx, mz, 9, 5.5, kind_ if kind_ is not None else STREET, 0))
    house, no, wood_, _ = masks()
    P = np.array([q for q in plus if 0 <= q[0] - X_MIN < W and 0 <= q[1] - Z_MIN < H and not house[int(q[1] - Z_MIN), int(q[0] - X_MIN)] and (q[4] == HEDGE or not no[int(q[1] - Z_MIN), int(q[0] - X_MIN)])])
    print("from the map", len(P), "named", named)
    x, z, h, w = (np.concatenate([v, P[:, k]]) for k, v in enumerate((x, z, h, w)))
    sp, turn, wild = np.concatenate([sp, P[:, 4].astype(int)]), np.concatenate([turn, P[:, 5].astype(int)]), np.concatenate([wild, np.zeros(len(P), bool)])
    # ---- leaves add to bare branches; woods close their canopy
    leafy = ~np.isin(sp, list(EVER) + [HEDGE])
    w = np.where(leafy, w * 1.08 + .3, w)
    w = np.where(wild, np.clip(w * 1.18, 6, 16), w)
    # what is green down to the ground must not reach into a road or over a spot where a street photo was taken
    low = np.isin(sp, [CEDAR, SPRUCE, CYPRESS, BUSH, LAUREL, ROSE])
    free = ndimage.distance_transform_edt(~no)[np.clip((z - Z_MIN).astype(int), 0, H - 1), np.clip((x - X_MIN).astype(int), 0, W - 1)]
    spots = RAW.parent / "street" / "panoramax.json"
    seen = cKDTree([(q["x"], q["z"]) for q in json.load(open(spots, encoding="utf-8"))]).query(np.stack([x, z], 1))[0] if spots.exists() else np.full(len(x), 99.)
    room = 2 * np.minimum(free + .2, seen - .4)
    choked = low & (room < np.minimum(w * .4, 1.6)) | (sp == HEDGE) & (seen < .8)
    w = np.where(low, np.minimum(w, np.maximum(room, .8)), w)
    f = WORK / "road_mask.npy"                          # the carriageway as 9_streets.py draws it: nothing on it, no hedge on its kerb
    if f.exists():
        edge = ndimage.distance_transform_edt(~np.load(f))[np.clip((z - Z_MIN).astype(int), 0, H - 1), np.clip((x - X_MIN).astype(int), 0, W - 1)]
        close = edge < np.select([sp == HEDGE, np.isin(sp, [LAUREL, BUSH])], [1.1, .3], 0)      # trees stay: many stand in car parks
        print("on the road or its kerb", int((close & ~choked).sum())); choked |= close
    print("held back", int((low & ~choked & (room < w + .01)).sum()), "left out", int(choked.sum()))
    far = (sp == BUSH) & wild | choked
    far |= house[np.clip((np.round((z - Z_MIN) * 4) / 4).astype(int), 0, H - 1), np.clip((np.round((x - X_MIN) * 4) / 4).astype(int), 0, W - 1)]      # the file holds quarter metres
    ok = (x > X_MIN) & (x < X_MIN + W - .3) & (z > Z_MIN) & (z < Z_MIN + H - .3) & ~far
    x, z, h, w, sp, turn = (v[ok] for v in (x, z, h, w, sp, turn))
    i, j = ((x - X_MIN) // CHUNK).astype(int), ((z - Z_MIN) // CHUNK).astype(int)
    k = j * NX + i; o = np.lexsort((-h, k)); x, z, h, w, sp, turn, i, j, k = (v[o] for v in (x, z, h, w, sp, turn, i, j, k))
    qx = np.minimum(np.round((x - X_MIN - i * CHUNK) * 4), 1023).astype(int); qz = np.minimum(np.round((z - Z_MIN - j * CHUNK) * 4), 1023).astype(int)
    qh, qw = np.clip(np.round(h / .15), 3, 255).astype(int), np.clip(np.round(w * 10), 6, 255).astype(int)
    rec = np.stack([qx | (qh & 63) << 10, qz | (qh >> 6) << 10 | sp << 12, qw | turn << 8], 1).astype("<u2")
    cnt = np.bincount(k, minlength=NX * NZ).astype("<u2")
    Path(sys.argv[2] if len(sys.argv) > 2 else OUT / "trees.bin").write_bytes(cnt.tobytes() + rec.tobytes())
    names = "street park plane cedar spruce pine cypress poplar bush laurel palm hedge magnolia rose".split()
    print(len(rec), "plants", round((len(rec) * 6 + cnt.nbytes) / 1024), "KB", {n: int((sp == q).sum()) for q, n in enumerate(names)}, "wild", int(wild.sum()))


if __name__ == "__main__":
    main()
