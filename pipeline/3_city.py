"""OSM + laser scan + Mini Skyline model + photo -> compact files in public/data. Big rasters stay on disk, so the whole area fits in little memory.
--data       everything but heights.bin and the ground pictures
--buildings  only the houses, put into the city.json that is there (1 to 2 min)
CITY_OUT=dir writes somewhere else, to compare"""
import io
import json
import math
import os
import re
import sys
import time
from collections import Counter, defaultdict
import numpy as np
import requests
from PIL import Image, ImageDraw
from scipy import ndimage
import shapely
from shapely import STRtree
from shapely.geometry import LineString, Point, Polygon, box
from common import *

W, H = E_MAX - E_MIN, N_MAX - N_MIN
SRC, OUT = OUT, Path(os.environ.get("CITY_OUT", OUT))
QUICK, DATA = "--buildings" in sys.argv, "--data" in sys.argv
els = json.load(open(RAW / "osm.json", encoding="utf-8"))["elements"]
tags = lambda x: x.get("tags", {})


def tell(i, n, what, every=10):
    """A line now and then, with the thing at hand, so that silence means it hangs."""
    if time.time() - tell.at > every: tell.at = time.time(); print(f"{what} {i}/{n}", flush=True)
tell.at = time.time()


# ---------- rasters ----------
def mosaic(key):
    f = WORK / f"big_{key}.npy"
    if f.exists() and f.stat().st_mtime > max(q.stat().st_mtime for q in WORK.glob("lidar_*_*.npz")):
        return np.load(f, mmap_mode="r")
    a = np.lib.format.open_memmap(WORK / f"big_{key}.npy", "w+", np.float32, (H, W))
    a[:] = np.nan
    for f in WORK.glob("lidar_*_*.npz"):
        e, n = map(int, f.stem.split("_")[1:])
        c0, r0 = e * 1000 - E_MIN, N_MAX - (n + 1) * 1000
        cs, ce, rs, re_ = max(c0, 0), min(c0 + 1000, W), max(r0, 0), min(r0 + 1000, H)
        if cs < ce and rs < re_:
            a[rs:re_, cs:ce] = np.load(f)[key][rs - r0:re_ - r0, cs - c0:ce - c0]
    return a


def fill(a, passes=(1.5, 4, 12, 40)):
    """Closes holes from the values around them."""
    ok = ~np.isnan(a)
    out = np.where(ok, a, 0).astype(np.float32)
    for s_ in passes:
        w = ndimage.gaussian_filter(ok.astype(np.float32), s_)
        v = ndimage.gaussian_filter(np.where(ok, out, 0), s_) / np.maximum(w, 1e-6)
        new = ~ok & (w > .02)
        out[new] = v[new]
        ok |= new
    return np.where(ok, out, np.nan)


def terrarium():
    """Coarse world terrain, used only where the laser scan has nothing."""
    z = 14
    n = 2**z
    e = np.arange(E_MIN, E_MAX + 1, 16)
    nn = np.arange(N_MAX, N_MIN - 1, -16)
    mx, my = to_mercator(*np.meshgrid(e, nn))
    half = math.pi * 6378137
    px, py = (mx + half) / (2 * half) * n, (half - my) / (2 * half) * n
    x0, x1, y0, y1 = int(px.min()), int(px.max()), int(py.min()), int(py.max())
    big = np.zeros(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256), np.float32)
    for x in range(x0, x1 + 1):
        for y in range(y0, y1 + 1):
            f = RAW / f"terr_{z}_{x}_{y}.png"
            if not f.exists():
                r = requests.get(f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png", timeout=30)
                r.raise_for_status()
                f.write_bytes(r.content)
            t = np.asarray(Image.open(f).convert("RGB")).astype(np.float32)
            big[(y - y0) * 256:(y - y0 + 1) * 256, (x - x0) * 256:(x - x0 + 1) * 256] = t[..., 0] * 256 + t[..., 1] + t[..., 2] / 256 - 32768
    s = ndimage.map_coordinates(big, [(py - y0) * 256, (px - x0) * 256], order=1, mode="nearest")
    r_, c_ = np.mgrid[0:H // 2, 0:W // 2].astype(np.float32) / 8
    return ndimage.map_coordinates(s, [r_, c_], order=1, mode="nearest").astype(np.float32)


model = np.load(WORK / "model.npz")                      # the user's Mini Skyline map, already in metres
m_roof = model["roofs"] - fill(model["land"])             # height above the ground of the same model
STEP = 8
BASE = 50                                                # fixed for good: the hand-made landmarks count their heights from here
if not (QUICK or DATA):                                  # heights.bin is kept, except in a full run
    scan = mosaic("ground")
    with np.errstate(invalid="ignore"), __import__("warnings").catch_warnings():
        __import__("warnings").simplefilter("ignore")
        ground = np.concatenate([np.nanmean(np.asarray(scan[r:r + 512]).reshape(-1, 2, W // 2, 2), axis=(1, 3)) for r in range(0, H, 512)])   # 2 m cells
    have = ~np.isnan(ground)
    m_land = np.kron(fill(model["land"]), np.ones((2, 2), np.float32))
    coarse = terrarium()
    dist, idx = ndimage.distance_transform_edt(~have, return_indices=True)
    dist = dist.astype(np.float32) * 2
    near = ground[idx[0], idx[1]]
    del idx
    offset = float(np.median((ground - coarse)[have]))
    coarse += offset
    odd = np.abs(ndimage.gaussian_filter(np.nan_to_num(m_land, nan=0), 10) - ndimage.gaussian_filter(np.where(np.isnan(m_land), 0, coarse), 10)) > 11      # flawed patches of the model
    odd = ndimage.gaussian_filter(ndimage.binary_dilation(odd & ~have, iterations=40).astype(np.float32), 14)
    print(f"model set aside on {(odd > .5).mean():.1%}")
    m_land = np.where(np.isnan(m_land), np.nan, m_land * (1 - odd) + coarse * odd)
    in_model = ~np.isnan(m_land)
    edge = np.clip(ndimage.distance_transform_edt(in_model).astype(np.float32) * 2 / 160, 0, 1)      # the model hands over softly at its rim
    print(f"model against scan, middle error {np.nanmedian(np.abs(m_land - ground)):.2f} m; coarse data {np.nanmedian(np.abs(coarse - ground)):.2f} m")
    rest = np.where(in_model, np.nan_to_num(m_land) * edge + coarse * (1 - edge), coarse)
    rest = ndimage.gaussian_filter(rest, 2)
    blend = np.clip((dist - 25) / 60, 0, 1)
    ground = np.where(have, ground, near * (1 - blend) + rest * blend)
    ground = ndimage.gaussian_filter(ground, .8)
    scanned = dist < 25
    print(f"scan covers {have.mean():.0%} (nearby {scanned.mean():.0%}), model {(in_model & ~scanned).mean():.0%}, coarse offset {offset:.2f} m")
    del near, rest, coarse, m_land, blend, edge, odd

    gz, gx = np.mgrid[0:H + 1:STEP, 0:W + 1:STEP]
    grid = ndimage.map_coordinates(ground, [gz / 2 - .25, gx / 2 - .25], order=1, mode="nearest")
    assert -600 < (grid - BASE).min() and (grid - BASE).max() < 650
    (OUT / "heights.bin").write_bytes(np.round((grid - BASE) / 0.02).astype("<i2").tobytes())
grid = np.frombuffer(((SRC if QUICK or DATA else OUT) / "heights.bin").read_bytes(), "<i2").reshape(H // STEP + 1, W // STEP + 1) * .02 + BASE      # exactly what the app stands on


def gh(x, z):
    """Same triangles as the app: height of the 8 m grid at a world position."""
    fx, fz = (x - X_MIN) / STEP, (z - Z_MIN) / STEP
    i, j = int(min(max(fx, 0), grid.shape[1] - 1.001)), int(min(max(fz, 0), grid.shape[0] - 1.001))
    u, v = fx - i, fz - j
    a, b, c, d = grid[j, i], grid[j, i + 1], grid[j + 1, i], grid[j + 1, i + 1]
    return (a + u * (b - a) + v * (c - a)) if u + v <= 1 else (d + (1 - u) * (c - d) + (1 - v) * (b - d))


roof = mosaic("roof")
photo = np.load(WORK / "photo.npy", mmap_mode="r")

# ---------- geometry helpers ----------
dm = lambda v: int(round(v * 10))
inside = lambda x, z: X_MIN < x < X_MIN + W and Z_MIN < z < Z_MIN + H


def ring(geom):
    p = [world(q["lon"], q["lat"]) for q in geom]
    return p[:-1] if len(p) > 1 and p[0] == p[-1] else p


def join(ways):
    """Stitch relation member ways into closed rings."""
    ways, out = [list(w) for w in ways if len(w) > 1], []
    while ways:
        r = ways.pop()
        grew = True
        while r[0] != r[-1] and grew:
            grew = False
            for i, w in enumerate(ways):
                if w[0] == r[-1]: r += w[1:]
                elif w[-1] == r[-1]: r += w[-2::-1]
                elif w[-1] == r[0]: r = w[:-1] + r
                elif w[0] == r[0]: r = w[:0:-1] + r
                else: continue
                ways.pop(i); grew = True
                break
        if r[0] == r[-1] and len(r) > 3:
            out.append(r)
    return out


def polygons(x):
    if x["type"] == "way":
        r = ring(x["geometry"])
        ps = [Polygon(r)] if len(r) > 2 else []
    elif x["type"] == "relation":
        g = lambda role: join([[(q["lon"], q["lat"]) for q in m["geometry"] if q] for m in x["members"] if m["type"] == "way" and m["role"] == role and m.get("geometry")])
        inn = [Polygon([world(*q) for q in r]) for r in g("inner")]
        ps = []
        for r in g("outer"):
            p = Polygon([world(*q) for q in r])
            if p.is_valid:
                ps.append(Polygon(p.exterior, [i.exterior for i in inn if i.is_valid and p.contains(i)]))
    else:
        ps = []
    out = []
    for p in ps:
        p = p if p.is_valid else p.buffer(0)
        out += [q for q in getattr(p, "geoms", [p]) if q.area > 1]
    return out


def mask_of(p, pad=0):
    x0, z0, x1, z1 = p.bounds
    c0, r0 = max(int(x0 - X_MIN) - pad, 0), max(int(z0 - Z_MIN) - pad, 0)
    c1, r1 = min(int(x1 - X_MIN) + 2 + pad, W), min(int(z1 - Z_MIN) + 2 + pad, H)
    im = Image.new("1", (max(c1 - c0, 1), max(r1 - r0, 1)))
    d = ImageDraw.Draw(im)
    f = lambda c: [(a - X_MIN - c0, b - Z_MIN - r0) for a, b in c.coords]
    d.polygon(f(p.exterior), fill=1)
    for i in p.interiors:
        d.polygon(f(i), fill=0)
    return np.asarray(im), slice(r0, r1), slice(c0, c1)


def num(s):
    m = re.match(r"\s*(\d+(?:[.,]\d+)?)", s or "")
    return float(m[1].replace(",", ".")) if m else None


# ---------- buildings ----------
PLAIN = {"hut", "shed", "garage", "garages", "carport", "service", "ruins", "transformer_tower", "greenhouse", "allotment_house", "guardhouse", "bunker"}
WALLS = ["#efe6d6", "#e9dcc3", "#f2eee4", "#e6d3b8", "#ddd6cb", "#f0dfc6", "#d9cdbb", "#e8e4da", "#ecd2b4", "#d8dcd6"]
NONE = -32768


def fresh():
    """The laser scan of March 2025 (11_scan25.py), roofs only: 0.5 m cells, 2 cm steps above BASE. NONE + 1: seen, but open ground."""
    f, log = WORK / "roof25.npy", WORK / "roof25.txt"
    done = log.read_text().split() if f.exists() and log.exists() else []
    src = [t for t in sorted(WORK.glob("scan25_*_*.npz")) if t.stem not in done]
    if not src: return np.load(f, mmap_mode="r")
    a = np.lib.format.open_memmap(f, "r+" if done else "w+", np.int16, (H * 2, W * 2))
    if not done:
        for r in range(0, H * 2, 2048): a[r:r + 2048] = NONE
    for t in src:                                         # new squares only
        e, n = map(int, t.stem.split("_")[1:])
        c0, r0 = (e * 1000 - E_MIN) * 2, (N_MAX - (n + 1) * 1000) * 2
        cs, ce, rs, re_ = max(c0, 0), min(c0 + 2000, W * 2), max(r0, 0), min(r0 + 2000, H * 2)
        if cs < ce and rs < re_:
            q, w = np.load(t), np.s_[rs - r0:re_ - r0, cs - c0:ce - c0]
            z, g_ = q["roof"][w], q["ground"][w]
            a[rs:re_, cs:ce] = np.where(np.isnan(z), np.where(np.isnan(g_), NONE, NONE + 1), np.round((np.nan_to_num(z) - BASE) * 50)).astype(np.int16)
        done.append(t.stem)
    a.flush(); log.write_text(" ".join(done))
    return a


roof25 = fresh()


def points(p, pad=.6):
    """Scan points on a building: x, z, height above BASE, year of the scan, how much of the outline they cover, share seen as open ground."""
    bare = 0
    for q in (p.buffer(-pad), p):
        if q.is_empty: continue
        x0, z0, x1, z1 = q.bounds
        c0, r0 = max(int((x0 - X_MIN) * 2), 0), max(int((z0 - Z_MIN) * 2), 0)
        a = roof25[r0:int((z1 - Z_MIN) * 2) + 1, c0:int((x1 - X_MIN) * 2) + 1]
        if not a.size: continue
        zz, xx = np.mgrid[0:a.shape[0], 0:a.shape[1]]
        xx, zz = (xx + c0 + .5) / 2 + X_MIN, (zz + r0 + .5) / 2 + Z_MIN
        m = shapely.contains_xy(q, xx, zz)
        if m.sum() < 24 and q is not p: continue
        a = np.asarray(a)[m]
        hit = a > NONE + 1
        bare = float((a == NONE + 1).mean()) if len(a) else 0
        if len(a) and hit.mean() > .3: return xx[m][hit], zz[m][hit], a[hit] / 50, 2025, float(hit.mean()), bare
        break
    q = p.buffer(-pad)
    m, rs, cs = mask_of(p if q.area < 25 else max(getattr(q, "geoms", [q]), key=lambda q: q.area))
    m = m[:rs.stop - rs.start, :cs.stop - cs.start]
    z = np.asarray(roof[rs, cs])[m] - BASE
    ok = ~np.isnan(z); rr, cc = np.nonzero(m)
    return cc[ok] + cs.start + X_MIN + .5, rr[ok] + rs.start + Z_MIN + .5, z[ok], 2013, float(ok.mean()) if len(ok) else 0, bare


def frame(c):
    """Corners -> middle, long axis, short axis, length, width."""
    c = np.array(c)[:4]
    if math.dist(c[0], c[1]) < math.dist(c[1], c[2]): c = np.roll(c, -1, 0)
    L, D = max(math.dist(c[0], c[1]), .1), max(math.dist(c[1], c[2]), .1)
    return (c[0] + c[2]) / 2, (c[1] - c[0]) / L, (c[2] - c[1]) / D, L, D


def line(a, z):
    """z = eave + rise * a, not misled by chimneys, aerials and crowns -> eave, rise, mean error."""
    keep = np.ones(len(z), bool)
    for _ in range(4):
        A, B_ = a[keep], z[keep]; va = A.var()
        k = float(((A - A.mean()) * (B_ - B_.mean())).mean() / va) if va > 1e-4 else 0.
        e = float(B_.mean() - k * A.mean())
        d = np.abs(e + k * a - z); keep = d < max(.5, 2.2 * np.median(d))
    return e, k, float(np.minimum(d, 2).mean())


def one_roof(rect, x, z, h):
    """Best simple roof on a rectangle -> error, shape, eave, ridge, corners with the first side along the ridge (shed: the low side)."""
    c, u, v, L, D = frame(rect)
    s, t = (x - c[0]) * u[0] + (z - c[1]) * u[1], (x - c[0]) * v[0] + (z - c[1]) * v[1]
    q = [tuple(c + u * a + v * b) for a, b in ((-L / 2, -D / 2), (L / 2, -D / 2), (L / 2, D / 2), (-L / 2, D / 2))]
    ga, gb, out = 1 - np.abs(t) / (D / 2), 1 - np.abs(s) / (L / 2), []
    for shape, a, k, run in ((1, ga, 0, D / 2), (1, gb, 1, L / 2), (2, np.minimum(ga, (L / 2 - np.abs(s)) / (D / 2)), 0, D / 2), (3, t / D + .5, 0, D), (3, s / L + .5, 3, L)):
        e, r, err = line(a, h)
        if shape == 3 and r < 0: e, r, k = e + r, -r, k + 2
        if r > (.8 if shape < 3 else 1) and .11 < r / run < 1.3: out.append((err + (.06 if shape == 3 else .02 if k == 1 else 0), shape, e, e + r, q[k % 4:] + q[:k % 4]))
    return min(out, key=lambda q: q[0]) if out else None


def boxes(p):
    """An L, T, U or Z outline as up to four overlapping rectangles, the largest first; None if it is not made of right angles."""
    e = max(zip(p.exterior.coords, p.exterior.coords[1:]), key=lambda q: math.dist(*q)); L = math.dist(*e)
    u = np.array([(e[1][0] - e[0][0]) / L, (e[1][1] - e[0][1]) / L]); v = np.array([-u[1], u[0]]); o = np.array(e[0])
    q = np.array([c for r in (p.exterior, *p.interiors) for c in r.coords[:-1]]) - o

    def steps(a):
        a = np.sort(a); g = [[a[0]]]
        for t in a[1:]: g[-1].append(t) if t - g[-1][-1] < .7 else g.append([t])
        return [float(np.mean(t)) for t in g]
    S, T = steps(q @ u), steps(q @ v)
    if not (1 < len(S) < 15 and 1 < len(T) < 15): return None
    G = np.array([[p.contains(Point(*(o + u * (a + b) / 2 + v * (c + d) / 2))) for c, d in zip(T, T[1:])] for a, b in zip(S, S[1:])])
    cell, left, found = np.outer(np.diff(S), np.diff(T)), G.copy(), []
    if abs((cell * G).sum() - p.area) > .1 * p.area: return None
    while len(found) < 4:
        best = (0,)
        for i in range(len(S) - 1):
            for j in range(i + 1, len(S)):
                full, k = G[i:j].all(0), 0
                while k < len(full):
                    if not full[k]: k += 1; continue
                    m = k
                    while m < len(full) and full[m]: m += 1
                    gain = (cell[i:j, k:m] * left[i:j, k:m]).sum()
                    if min(S[j] - S[i], T[m] - T[k]) > 2.4 and gain > best[0]: best = (gain, i, j, k, m)
                    k = m
        if best[0] < max(7, .07 * p.area): break
        _, i, j, k, m = best; rr, cc = np.nonzero(left[i:j, k:m])
        found.append(((S[i], S[j], T[k], T[m]), (S[i + rr.min()], S[i + rr.max() + 1], T[k + cc.min()], T[k + cc.max() + 1])))      # the whole box, and the part of it that is new
        left[i:j, k:m] = False
    return (found, lambda s, t: tuple(o + u * s + v * t)) if found and (cell * left).sum() < .14 * p.area else None


def wings(p, x=None, z=None, h=None):
    """Joined gable roofs with one eave and one slope for an outline of several boxes -> error, eave, slope, [(half width, corners)]."""
    b = boxes(p)
    if not b or len(b[0]) < 2: return None
    found, at = b; R = []
    half = lambda q, al: (q[3] - q[2] if al else q[1] - q[0]) / 2
    for n, (q, w) in enumerate(found):
        s0, s1, t0, t1 = q; al = s1 - s0 >= t1 - t0       # al: ridge along s
        if n:
            if half(q, al) > half(*R[0]) + .3: al = not al
            if half(q, al) > half(*R[0]) + .3: return None
            for (m0, m1, n0, n1), l in R:                 # a wing ends under the ridge it runs into
                ms, mt = (m0 + m1) / 2, (n0 + n1) / 2
                if l and not al and t0 < mt < t1 and s0 > m0 - .5 and s1 < m1 + .5:
                    if w[2] >= n1 - .5: t0 = mt
                    elif w[3] <= n0 + .5: t1 = mt
                if al and not l and s0 < ms < s1 and t0 > n0 - .5 and t1 < n1 + .5:
                    if w[0] >= m1 - .5: s0 = ms
                    elif w[1] <= m0 + .5: s1 = ms
        R.append(((s0, s1, t0, t1), al))
    roofs = []
    for (s0, s1, t0, t1), al in R:
        c = [at(s0, t0), at(s1, t0), at(s1, t1), at(s0, t1)]
        roofs.append(((t1 - t0 if al else s1 - s0) / 2, c if al else c[1:] + c[:1]))
    if x is None: return 0, 0, 0, roofs
    a = np.zeros(len(x))
    for hw, c in roofs:
        c = np.array(c); L = max(math.dist(c[0], c[1]), .1); u, m = (c[1] - c[0]) / L, (c[0] + c[2]) / 2
        a = np.maximum(a, np.where(np.abs((x - m[0]) * u[0] + (z - m[1]) * u[1]) < L / 2 + .2, np.clip(hw - np.abs((z - m[1]) * u[0] - (x - m[0]) * u[1]), 0, None), 0))
    e, k, err = line(a, h)
    return (err, e, k, roofs) if .15 < k < 1.2 else None


def joined(w, e, k):
    """What wings() found -> fields of a roof."""
    return dict(err=w[0], s=1, t=e, y=e + k * w[3][0][0], q=w[3][0][1], u=[(c, e + k * hw, 1) for hw, c in w[3][1:]])


def fit(p, x, z, h):
    """Roof of an outline from its scan points -> err, t (eave), s (shape), y (ridge), q (corners), u (more roofs)."""
    flat = float(np.median(h))
    if len(h) < 8: return dict(err=9., t=flat)
    best, rect = dict(err=float(np.minimum(np.abs(h - flat), 2).mean()), t=flat, s=0), p.minimum_rotated_rectangle
    if rect.geom_type != "Polygon": return best
    full = p.area / max(rect.area, .1)
    if full > .8 and not p.interiors and p.area < 6000:
        r = one_roof(rect.exterior.coords, x, z, h)
        if r and r[0] + .1 < best["err"]: best = dict(err=r[0], s=r[1], t=r[2], y=r[3], q=r[4])
    if full < .95 and p.area > 45 and len(p.exterior.coords) < 40:
        w = wings(p, x, z, h)
        if w and w[0] + (.06 if full > .8 else 0) + (.1 if best["s"] == 0 else 0) < best["err"]: best = joined(w, w[1], w[2])
    return best


def snap(a, p, d=.9):
    """Corners of a part that nearly touch the outline go exactly onto it, so walls line up."""
    out = []
    for c in list(a.exterior.coords)[:-1]:
        near_, q = min(p.exterior.coords, key=lambda k: math.dist(k, c)), Point(c)
        out.append(near_ if math.dist(near_, c) < d * 1.3 else p.exterior.interpolate(p.exterior.project(q)).coords[0] if p.exterior.distance(q) < d else c)
    q = Polygon(out)
    return q if q.is_valid and q.area > .8 * a.area else a


def outline(m, cell, x0, z0):
    """Cells of a mask -> one shape, put together from whole rows."""
    e = np.diff(np.pad(m, ((0, 0), (1, 1))).astype(np.int8), axis=1)
    (r, a), (_, b) = np.nonzero(e == 1), np.nonzero(e == -1)
    return shapely.union_all(shapely.box(x0 + a * cell - .01, z0 + r * cell - .01, x0 + b * cell + .01, z0 + (r + 1) * cell + .01))


def levels(p, x, z, h, big=3.2):
    """A high part on or beside a low one -> [low top, (polygon, x, z, h), ...] or None."""
    if len(h) < 120: return None
    lo, hi = np.percentile(h, [8, 97])
    if hi - lo < big: return None
    score = lambda t: (h < t).sum() * np.var(h[h < t]) + (h >= t).sum() * np.var(h[h >= t]) if 40 < (h < t).sum() < len(h) - 40 else 1e18
    cut = min(np.linspace(lo + .8, hi - .8, 24), key=score)
    if score(cut) >= 1e18 or np.median(h[h >= cut]) - np.median(h[h < cut]) < big * .8: return None
    c, r = np.round((x - x.min()) * 2).astype(int) + 4, np.round((z - z.min()) * 2).astype(int) + 4
    g = np.zeros((r.max() + 5, c.max() + 5), bool); g[r, c] = h >= cut
    lab, k = ndimage.label(ndimage.binary_opening(ndimage.binary_closing(g, iterations=2), iterations=3))
    parts, own = [], lab[r, c]
    for i in range(1, k + 1):
        m = lab == i
        if m.sum() < 120: continue
        q = outline(m, .5, x.min() - 2.25, z.min() - 2.25).buffer(.9, join_style=2).simplify(1.1).intersection(p)
        if q.is_empty: continue
        rect = q.minimum_rotated_rectangle
        if q.area / max(rect.area, 1) > .8: q = rect.intersection(p.buffer(.3)).buffer(0)
        for a in getattr(q, "geoms", [q]):
            if a.geom_type != "Polygon" or a.area < 28: continue
            a = snap(Polygon(a.exterior), p).buffer(0)
            if a.geom_type != "Polygon": continue
            in_ = shapely.contains_xy(a, x, z) & (h > cut - 1.2)
            if in_.sum() > 60: parts.append((a, x[in_], z[in_], h[in_]))
    if not parts or sum(a[0].area for a in parts) > .93 * p.area: return None
    rest = (own == 0) & (h < cut)
    return [float(np.median(h[rest if rest.sum() > 10 else h < cut]))] + parts


def model_height(p):
    """Height from the user's map, in 4 m cells, for places no laser scan covers."""
    x0, z0, x1, z1 = p.bounds
    r, c = np.mgrid[int((z0 - Z_MIN) // 4):int((z1 - Z_MIN) // 4) + 1, int((x0 - X_MIN) // 4):int((x1 - X_MIN) // 4) + 1]
    ok = (r >= 0) & (c >= 0) & (r < m_roof.shape[0]) & (c < m_roof.shape[1])
    v = m_roof[r[ok], c[ok]]; v = v[~np.isnan(v)]
    h = float(np.median(v)) if len(v) else 0
    return min(h, 60) if h > 2.3 else None


def roof_colour(p, tall):
    """Middle colour of the sunny part of a roof on the aerial photo. High roofs lean away from their outline there: look where the picture is most even."""
    q = p.buffer(-1.3 if p.area > 60 else -.6)
    m, rs, cs = mask_of(p if q.is_empty or q.geom_type != "Polygon" else q)
    R = int(min(.2 * tall, 7)) if tall > 9 else 1 if tall > 5 else 0; best = None
    way = range(-R, R + 1, 1 if R < 3 else 2)
    for dz in way:
        for dx in way:
            r, c = rs.start + dz, cs.start + dx
            if r < 0 or c < 0: continue
            a = photo[r:r + m.shape[0], c:c + m.shape[1]]
            if a.shape[:2] != m.shape: continue
            v = np.asarray(a)[m].astype(np.float32)
            if not len(v): continue
            e = float(np.abs(v - np.median(v, 0)).mean()) + .5 * math.hypot(dx, dz)
            if best is None or e < best[0]: best = (e, v)
    if best is None: return None
    v = best[1]; lum = v.mean(1)
    return np.median(v[lum >= np.percentile(lum, 45)], 0)


# What stands round a building tells what a plain "yes" is
ZONE = {"school": 7, "university": 7, "college": 7, "kindergarten": 7, "hospital": 7}
zones = [(p, 7 if tags(x).get("amenity") in ZONE else 3) for x in els if "building" not in tags(x) and (tags(x).get("amenity") in ZONE or tags(x).get("landuse") in {"industrial", "commercial", "retail", "railway"}) for p in polygons(x)]
zone_tree = STRtree([p for p, _ in zones])


def kind(g, p, h, pitched):
    """h: from the ground to the eave."""
    b, area = g.get("building", ""), p.area
    if g.get("amenity") == "place_of_worship" or b in {"church", "chapel", "cathedral"}: return 5
    if b in {"roof", "carport"}: return 6
    if b in PLAIN or area < 35: return 4
    if b in {"industrial", "warehouse"}: return 3
    if g.get("shop") or b in {"retail", "supermarket"}: return 2 if h < 14 else 1
    if b == "train_station": return 7
    if g.get("historic"): return 0
    if b in {"public", "school", "hospital", "university", "civic", "government", "kindergarten"} or g.get("amenity") or g.get("tourism") in {"museum", "gallery"}: return 7
    if b in {"commercial", "office", "hotel"} or g.get("tourism") or g.get("office"): return 2
    if b == "apartments" or b in {"dormitory", "residential"} and area > 250: return 1
    if b == "yes" and area > 160:
        z = {zones[i][1] for i in zone_tree.query(p.representative_point(), predicate="within")}
        if 7 in z: return 7
        if 3 in z and area > 300 and h < 14: return 3
        if area > 900 and h < 8: return 3
    return 1 if h > 8.3 and area > 180 else 0


def storeys(k, h, tag, x, z):
    """Full floors up to the eave."""
    if k not in (0, 1, 2, 7) or h < 2: return None
    if tag and 2.5 < h / tag < 4.8: return int(tag)
    old = math.hypot(x + 1880, (z - 1330) * .8) < 720
    return max(1, round((h - .3) / (3.6 if old or k == 7 else 3.4 if k == 2 else 2.95 if k == 1 else 2.9)))


def packed(o, r, p):
    """Roof fields of the file. Corners that are the outline's own are not stored again: s = shape + 10 * (1 + first corner, + 4 when the outline runs the other way)."""
    o["t"], o["s"] = dm(r["t"]), r.get("s", 0)
    if "q" not in r: return o
    q, c = [tuple(map(float, t)) for t in r["q"]], [tuple(t) for t in list(p.exterior.coords)[:-1]]
    o["y"] = max(dm(r["y"]), o["t"] + 1)
    if len(c) == 4 and not r.get("u") and not p.interiors:
        for k in range(8):
            d = c if k < 4 else c[::-1]
            if all(math.dist(a, b) < .45 for a, b in zip(d[k % 4:] + d[:k % 4], q)): o["s"] += 10 * (k + 1); return o
    o["q"] = [dm(t) for c in q for t in c]
    if r.get("u"): o["u"] = [[dm(t) for c in q for t in c] + [max(dm(y), o["t"] + 1), s] for q, y, s in r["u"]]
    return o


def ruled(p, eave, g, tile, slope=.42):
    """Roof where nothing was measured: shape from the map, else tiled houses get the gable of the region along their long side."""
    shape, rect = g.get("roof:shape", ""), p.minimum_rotated_rectangle
    if shape == "flat" or not shape and not tile: return dict(t=eave, s=0) if shape or p.area > 60 else dict(t=eave)
    c, u, v, L, D = frame(rect.exterior.coords)
    if D > 17 and not shape: return dict(t=eave)
    q = [tuple(c + u * a + v * b) for a, b in ((-L / 2, -D / 2), (L / 2, -D / 2), (L / 2, D / 2), (-L / 2, D / 2))]
    if p.area / rect.area < .9 and p.area > 45 and len(p.exterior.coords) < 40 and (w := wings(p)): return joined(w, eave, slope)
    if p.area / rect.area < .8 or p.interiors: return dict(t=eave)
    if shape == "skillion": return dict(t=eave, y=eave + D * .2, s=3, q=q)
    return dict(t=eave, y=eave + D / 2 * slope, s=2 if "hip" in shape or shape == "pyramidal" or not shape and L / D < 1.15 else 1, q=q)


k_house = lambda g: g.get("building") in {"yes", "house", "detached", "residential", "semidetached_house", "terrace", "farm", "villa", "bungalow"}
shops = [world(x["lon"], x["lat"]) for x in els if x["type"] == "node" and (tags(x).get("shop") or tags(x).get("amenity") in {"cafe", "bar", "restaurant", "fast_food", "bank", "pharmacy", "pub"})]
shop_tree = STRtree([Point(q) for q in shops])
CARS = {"motorway", "trunk", "primary", "primary_link", "secondary", "secondary_link", "tertiary", "tertiary_link", "residential", "unclassified", "living_street"}
inner_ = lambda g: g.get("tunnel") not in (None, "no") or g.get("covered") not in (None, "no") or g.get("indoor") == "yes" or g.get("layer", "0")[:1] == "-"
lanes_ = [x for x in els if x["type"] == "way" and tags(x).get("highway") in CARS | {"pedestrian", "service", "footway"} and len(x["geometry"]) > 1 and not inner_(tags(x))]
lines_ = [LineString([world(q["lon"], q["lat"]) for q in x["geometry"]]) for x in lanes_]
street_tree, street_cost = STRtree(lines_), np.array([0 if tags(x)["highway"] in CARS | {"pedestrian"} else 9 for x in lanes_])
lines_through = [l for l, x in zip(lines_, lanes_) if tags(x)["highway"] in CARS and tags(x).get("bridge") in (None, "no")]
through = STRtree(lines_through)
# Hand-made sights find their plain outline by its middle: those stay whole
marks = [(float(a), float(b), float(r or 4)) for l in re.findall(r"drop\((.*?)\);", (ROOT / "src" / "landmarks.ts").read_text(encoding="utf-8")) for a, b, r in re.findall(r"\[(-?[\d.]+), (-?[\d.]+)(?:, ([\d.]+))?\]", l)]
mark = lambda p: (lambda b: any(math.hypot((b[0] + b[2]) / 2 - a, (b[1] + b[3]) / 2 - c) < r + .3 for a, c, r in marks))(p.bounds)
f = ROOT / "data" / "looks" / "gorizia_houses.json"      # street blocks drawn as one outline -> single houses
blocks = json.loads(f.read_text(encoding="utf-8")) if f.exists() else []
shape_ = [shapely.union_all([Polygon(h_["p"]).buffer(0) for h_ in q["houses"]]) for q in blocks]      # a high part of a block was cut up a second time: the larger one stays
blocks = [q for i, q in enumerate(blocks) if not any(j != i and (shape_[j].area, j) > (shape_[i].area, i) and shape_[j].intersection(shape_[i]).area > .5 * shape_[i].area for j in range(len(blocks)))]
block_tree, block_used = STRtree([Point(q["at"]) for q in blocks]), set()
NOT_THERE = [(-101.7, -97.8)]                            # on the map but not in the street: a hut in the passage beside Fabrika, Bevkov trg
buildings, late, footprints, stats, gone = [], [], [], Counter(), []
occupied = np.zeros((H, W), bool)


def shown(p):
    """Walls that face the street, for shop windows: the wall next to each mapped shop, or the front."""
    c = list(p.exterior.coords); walls_ = [(LineString(q), i) for i, q in enumerate(zip(c, c[1:])) if math.dist(*q) > 2.2]
    if not walls_: return []
    cost = {}
    for w, i in walls_:
        m = w.interpolate(.5, normalized=True); near_ = street_tree.query(m.buffer(45))
        cost[i] = min([m.distance(lines_[k]) + street_cost[k] + (25 if p.intersection(LineString([m, lines_[k].interpolate(lines_[k].project(m))])).length > 1 else 0) for k in near_], default=60)
    at = [Point(shops[i]) for i in shop_tree.query(p.buffer(1.5), predicate="intersects")]
    top_ = min(cost, key=cost.get)
    return sorted({min(walls_, key=lambda q: q[0].distance(a) * 1.3 + cost[q[1]])[1] for a in at} | ({top_} if not at or cost[top_] < 14 else set()))


def raised(r, up, only_up=False):
    """Moves a whole roof up (or down)."""
    if only_up and up <= 0: return 0
    r["t"] += up
    if "y" in r: r["y"] += up
    if r.get("u"): r["u"] = [(q, y + up, s) for q, y, s in r["u"]]
    return up


def house(p, g, seed, eave_=None, whole=False, out=buildings):
    """One outline -> one or more buildings of the file."""
    if any(p.contains(shapely.geometry.Point(q)) for q in NOT_THERE): return
    p = shapely.geometry.polygon.orient(p)
    m, rs, cs = mask_of(p); m = m[:rs.stop - rs.start, :cs.stop - cs.start]
    ring_ = [q for a, b in zip(p.exterior.coords, p.exterior.coords[1:]) for q in ([a] if math.dist(a, b) < 5 else [(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t) for t in np.arange(0, 1, 4 / math.dist(a, b))])]
    around = [gh(a, b) - BASE for a, b in ring_]
    floor, low, high = float(np.median(around)), min(around), max(around)
    x, z, h, year, cover, bare = points(p)
    b = g.get("building", "yes")
    tall_, lev = num(g.get("height")), num(g.get("building:levels"))
    survey = "it:fvg:ctrn:code" in g and tall_        # the Italian regional survey measured the eaves, in whole metres
    if bare > .6 and p.area > 25 and b != "roof" and not whole:
        stats["gone in 2025"] += 1; gone.append((round(p.area), [round(v) for v in p.representative_point().coords[0]], b, g.get("name", ""))); return
    occupied[rs, cs] |= m; footprints.append(p)
    parts, r = None, None
    if cover > .3 and np.percentile(h, 90) - floor > 1.7:
        r = fit(p, x, z, h); stats[f"scan {year}"] += 1
        if r["err"] > .42 and p.area > 90 and not whole and b not in PLAIN and (l := levels(p, x, z, h)):
            fits = [(a, fit(a, *q)) for a, *q in l[1:]]
            n = np.zeros(len(h), bool)
            for a, _ in fits: n |= shapely.contains_xy(a, x, z)
            err = (np.minimum(np.abs(h[~n] - l[0]), 2).sum() + sum(f_["err"] * q[1].size for (_, f_), q in zip(fits, l[1:]))) / len(h)
            if err + .15 < r["err"] and l[0] - floor > 1.6: parts, r = [(a, f_) for a, f_ in fits if f_["t"] - l[0] > 1.2], dict(t=l[0], err=err, s=0)
        if eave_ is None and tall_ and not parts and r["err"] > 1.1 and abs(r["t"] - floor - tall_) > 3.5: r = None; stats["scan not trusted"] += 1
    colour = roof_colour(p, (r["t"] if r else floor + (tall_ or 6)) - floor)
    tile = colour is not None and colour[0] - colour[2] > 24
    if r is None:
        kind_ = b in PLAIN or p.area < 35
        if eave_: e = eave_
        elif survey: e = max(tall_ - .3, 2.1)
        elif lev: e = lev * 3 + .3
        elif tall_: e = tall_ if kind_ or p.area > 450 or not tile else tall_ - math.sqrt(p.area) * .16
        else: e = (model_height(p) or 0) * (.8 if p.area < 420 and k_house(g) else 1) or (2.5 if kind_ else 5.8)
        stats["given" if eave_ else "survey" if survey else "tag" if lev or tall_ else "model" if model_height(p) else "guess"] += 1
        if kind_ and p.area < 60 and b != "transformer_tower": e = min(e, 4.2)
        r = ruled(p, floor + e, g, tile and p.area > 30)
    if eave_ and year == 2013:                        # cut from a block: the roof of the region, at the height the scan saw (yards left out)
        r = ruled(p, floor + eave_, g, True); top_ = h - floor
        if cover > .4 and (top_ := top_[top_ > max(2.5, .45 * np.percentile(top_, 90))]).size > 20: raised(r, max(float(np.median(top_)) - (r.get("y", r["t"]) - r["t"]) / 2, 2.5) + floor - r["t"]); stats["single house by scan"] += 1
    if parts:                                         # ground under a high part does not lift the low roof beside it
        for a, f_ in parts: raised(f_, max([t for q, t in zip(ring_, around) if a.distance(Point(q)) < .5], default=-999) + 1.9 - f_["t"], True)
        high = max([t for q, t in zip(ring_, around) if all(a.distance(Point(q)) >= .5 for a, _ in parts)], default=low)
    stats["lifted out of the slope"] += raised(r, high + 1.9 - r["t"], True) > .6
    if parts: n = len(parts); parts = [(a, f_) for a, f_ in parts if f_["t"] - r["t"] > 1.2]; stats["part swallowed by its base"] += n - len(parts)
    H_ = r["t"] - floor
    if parts: H_ = max(H_, max((f_["t"] - floor) * (a.area > .3 * p.area) for a, f_ in parts))
    k = kind(g, p, H_, "q" in r)
    if k == 6: r, parts = dict(t=r["t"]), None
    fw = []
    if k in (2, 1, 0, 7) and b != "train_station" and (g.get("shop") or len(shop_tree.query(p.buffer(1.5), predicate="intersects"))): fw = shown(p)
    rc = "#%02x%02x%02x" % tuple(int(c) for c in colour) if colour is not None else ("#a9654c", "#9c5b45", "#b07358")[seed % 3]
    rc = g["roof:colour"] if re.fullmatch(r"#[0-9a-fA-F]{6}", g.get("roof:colour", "")) else rc
    wc = g["building:colour"] if re.fullmatch(r"#[0-9a-fA-F]{6}", g.get("building:colour", "")) else WALLS[seed % len(WALLS)] if k == 3 else None

    def add(q, bottom, f_, ground_):
        o = {"k": k, "b": dm(bottom), "t": 0, "r": rc, "p": [dm(t) for c in list(q.exterior.coords)[:-1] for t in c]}
        if wc: o["w"] = wc
        packed(o, f_, q)
        if n := storeys(k, f_["t"] - ground_, lev if ground_ == floor and not parts else None, *q.exterior.coords[0]): o["l"] = n
        if q.interiors: o["h"] = [[dm(t) for c in list(i.coords)[:-1] for t in c] for i in q.interiors]
        if g.get("name"): o["n"] = g["name"]
        if fw and ground_ == floor: o["f"], o["fw"] = 1, fw
        out.append(o)
    add(p, low - .6, r, floor)
    for a, f_ in parts or []: stats["parts"] += 1; add(a, r["t"] - .5, f_, r["t"])


for n_, x in enumerate(els):
    g = tags(x); tell(n_, len(els), f"map things, at building {len(footprints)}, id {x['id']}")
    if "building" not in g or g.get("location") == "underground" or g.get("layer", "0")[:1] == "-" and g["building"] != "roof":
        continue
    for p in polygons(x):
        a = p.representative_point()
        if not inside(a.x, a.y) or p.area < 6 or p.buffer(-.45).is_empty: continue
        p = p.simplify(.15)
        n = [] if mark(p) else [i for i in block_tree.query(p, predicate="contains") if i not in block_used]
        if n:
            block_used.update(n); new = [h_ for i in n for h_ in blocks[i]["houses"]]; stats["single houses"] += len(new)
            for i, h_ in enumerate(new):
                q = Polygon(h_["p"]).buffer(0); house(q if q.geom_type == "Polygon" else max(q.geoms, key=lambda q: q.area), g, x["id"] + i * 7, h_.get("h"), True, late if i else buildings)
        else: house(p, g, x["id"], None, mark(p))
print("blocks without an outline", [blocks[i]["at"] for i in range(len(blocks)) if i not in block_used])
print("open ground in 2025:", len(gone), sorted(gone, key=lambda q: -q[0])[:30])
osm_n = len(footprints)


def loose(mask, cell, dx, dz, least):
    """Blobs of a mask -> tidy outlines, or none for ragged ones."""
    lab, _ = ndimage.label(mask)
    for i, sl in enumerate(ndimage.find_objects(lab)):
        m = lab[sl] == i + 1
        if m.sum() * cell * cell < least: continue
        q = outline(m, cell, sl[1].start * cell + dx, sl[0].start * cell + dz).buffer(cell, join_style=2)
        if q.geom_type != "Polygon": q = max(q.geoms, key=lambda q: q.area)
        rect = q.minimum_rotated_rectangle
        if q.area / rect.area > .74: yield rect
        elif q.area > 60:
            s_ = Polygon(q.exterior).simplify(1.5).buffer(0)
            if s_.geom_type == "Polygon" and 4 * math.pi * s_.area / s_.length**2 > .3: yield s_


# buildings that only the user's map knows (Gorizia), and those that only the new scan knows
extra = Image.new("1", (W, H)); ed = ImageDraw.Draw(extra)
for t in np.load(WORK / "model_roofs.npy"): ed.polygon([tuple(q) for q in t], fill=1)
new = [(p, "model") for p in loose(ndimage.binary_opening(np.asarray(extra) & ~ndimage.binary_dilation(occupied, iterations=2), iterations=2), 1, X_MIN, Z_MIN, 45)]
del extra
for r0 in range(0, H * 2, 2048):                          # in strips, to save memory
    a = np.asarray(roof25[r0:r0 + 2048]) > NONE + 1
    if a.any(): new += [(p, "scan") for p in loose(ndimage.binary_opening(a & ~np.kron(ndimage.binary_dilation(occupied[r0 // 2:r0 // 2 + 1024], iterations=1), np.ones((2, 2), bool))[:a.shape[0], :a.shape[1]], iterations=3), .5, X_MIN, Z_MIN + r0 / 2, 30)]
tree_f = STRtree(footprints)
for i, (p, src) in enumerate(new):
    tell(i, len(new), "extra houses")
    c = p.representative_point()
    if not inside(c.x, c.y) or not inside(*p.bounds[:2]) or not inside(*p.bounds[2:]): continue
    x, z, h, year, cover, bare = points(p)
    if sum(p.intersection(footprints[k]).area for k in tree_f.query(p)) > .15 * p.area: stats["extra on top of a house"] += 1; continue
    if any(p.intersection(lines_through[k]).length > 3 for k in through.query(p)): stats["extra in a street"] += 1; continue
    if src == "model" and year == 2025 or src == "model" and roof25[int((c.y - Z_MIN) * 2), int((c.x - X_MIN) * 2)] == NONE + 1: stats["extra unknown to the scan"] += 1; continue
    n = len(buildings); house(p, {"building": "yes"}, i)
    if len(buildings) > n: stats[f"only in {src}"] += 1
buildings += late
print("buildings", len(footprints), dict(stats), "pitched", sum(b["s"] > 0 for b in buildings), "wings", sum("u" in b for b in buildings), "shop walls", sum(len(b.get("fw", [])) for b in buildings))

# standing in a street: only told, the map may know an arch we do not
in_way = []
for p in footprints:
    n = sum(p.intersection(lines_through[k]).length for k in through.query(p))
    if n > 4: in_way.append((round(n), [round(v) for v in p.representative_point().coords[0]], round(p.area)))
print("houses over a street line:", len(in_way), sorted(in_way, reverse=True)[:40])
if QUICK:
    city = json.loads((SRC / "city.json").read_text(encoding="utf-8"))
    city["buildings"] = buildings
    (OUT / "city.json").write_text(json.dumps(city, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"houses only: city.json {(OUT / 'city.json').stat().st_size // 1024} KB"); sys.exit()

# ---------- streets ----------
ROADS = {"motorway": 10, "trunk": 9, "primary": 8.5, "primary_link": 6, "secondary": 7.5, "secondary_link": 6, "tertiary": 6.5, "tertiary_link": 5.5,
         "residential": 5.5, "unclassified": 5, "living_street": 5, "service": 4, "busway": 5, "pedestrian": 5, "cycleway": 2.4, "footway": 2, "path": 1.4, "steps": 2, "track": 2.8}
KINDS = list(ROADS) + ["rail"]
DRIVE = {"motorway", "trunk", "primary", "primary_link", "secondary", "secondary_link", "tertiary", "tertiary_link", "residential", "unclassified", "living_street", "service"}
nodes, node_xy, ways, names = {}, [], [], {"": 0}
road_mask = Image.new("1", (W, H))
rd = ImageDraw.Draw(road_mask)
for x in els:
    g = tags(x)
    if x["type"] != "way":
        continue
    hw = g.get("highway")
    k = hw if hw in ROADS else "rail" if g.get("railway") == "rail" else None
    if not k or g.get("area") == "yes":
        continue
    pts = [world(q["lon"], q["lat"]) for q in x["geometry"]]
    length = sum(math.dist(a, b) for a, b in zip(pts, pts[1:]))
    if g.get("tunnel") not in (None, "no", "building_passage") and length > 40 or g.get("indoor") == "yes":
        continue
    lanes = num(g.get("lanes"))
    w = num(g.get("width")) or (lanes * 3.2 if lanes and k in DRIVE else ROADS.get(k, 3))
    w = min(max(w, 1.2), 16)
    i = []
    for nid, q in zip(x["nodes"], pts):
        if nid not in nodes:
            nodes[nid] = len(node_xy)
            node_xy.append(q)
        i.append(nodes[nid])
    o = {"k": KINDS.index(k), "w": dm(w), "i": i}
    if g.get("name"): o["n"] = names.setdefault(g["name"], len(names))
    ow = g.get("oneway")
    if ow in ("yes", "1", "true") or g.get("junction") in ("roundabout", "circular"): o["o"] = 1
    elif ow == "-1": o["o"] = -1
    if g.get("bridge") not in (None, "no"): o["b"] = 1
    if k in DRIVE and g.get("access") not in ("no", "private") and g.get("motor_vehicle") not in ("no", "private"): o["d"] = 1
    if g.get("footway") == "crossing": o["z"] = 1
    ways.append(o)
    rd.line([(a - X_MIN, b - Z_MIN) for a, b in pts], fill=1, width=int(w + 2))
print("ways", len(ways), "nodes", len(node_xy), "drivable", sum("d" in w for w in ways))

# largest set of nodes where a taxi can get from anywhere to anywhere
import scipy.sparse as sp
from scipy.sparse.csgraph import connected_components
a, b = [], []
for w in ways:
    if "d" in w:
        for s, t in zip(w["i"], w["i"][1:]):
            if w.get("o", 0) >= 0: a.append(s); b.append(t)
            if w.get("o", 0) <= 0: a.append(t); b.append(s)
_, lab = connected_components(sp.coo_matrix((np.ones(len(a)), (a, b)), (len(node_xy),) * 2), connection="strong")
main = Counter(lab[list(set(a))]).most_common(3)
print("taxi network parts", main)
taxi = lab == main[0][0]

# ---------- painted areas ----------
AREAS, bay_way = [], []
for x in els:
    g = tags(x)
    if x["type"] == "node":
        continue
    k = ("water" if g.get("natural") == "water" else "parking" if g.get("amenity") == "parking" and g.get("parking") not in ("underground", "multi-storey", "rooftop")
         else "plaza" if g.get("highway") in ("pedestrian", "footway") and (g.get("area") == "yes" or x["type"] == "relation") else "pool" if g.get("leisure") == "swimming_pool"
         else "pitch" if g.get("leisure") == "pitch" else "track" if g.get("leisure") == "track" and x["type"] == "way" and x["nodes"][0] == x["nodes"][-1] else None)
    if k:
        for p in polygons(x):
            p = p.intersection(box(X_MIN, Z_MIN, X_MIN + W, Z_MIN + H)) if not p.is_empty else p
            for q in getattr(p, "geoms", [p]):
                if q.geom_type == "Polygon" and q.area > 4:
                    bay_way.append(g.get("orientation", ""))
                    AREAS.append({"k": k, "p": [dm(t) for c in q.simplify(.3).exterior.coords[:-1] for t in c],
                                  "h": [[dm(t) for c in i.coords[:-1] for t in c] for i in q.interiors]})
print("areas", Counter(a["k"] for a in AREAS))

# ---------- street objects ----------
lane = Image.new("1", (W, H)); ld = ImageDraw.Draw(lane)
for w_ in ways:
    if "d" in w_ or KINDS[w_["k"]] in ("footway", "cycleway", "pedestrian", "rail"):
        ld.line([(node_xy[i][0] - X_MIN, node_xy[i][1] - Z_MIN) for i in w_["i"]], fill=1, width=max(1, round(w_["w"] / 10 + (1.6 if "d" in w_ else 0))))
no_go = ndimage.binary_dilation(occupied, iterations=1) | np.asarray(lane)
rng = np.random.default_rng(11)


def free(x, z, m=no_go):
    c, r = int(x - X_MIN), int(z - Z_MIN)
    return 0 <= c < W and 0 <= r < H and not m[r, c]


# parked cars and bays: mapped car parks, bays laid out by rule
bays, cars = [], []
for a, way_ in zip(AREAS, bay_way):
    if a["k"] != "parking": continue
    p = Polygon(list(zip(a["p"][::2], a["p"][1::2]))).buffer(0)
    p = Polygon([(x / 10, z / 10) for x, z in (p.exterior.coords if p.geom_type == "Polygon" else [])]) if p.geom_type == "Polygon" else None
    if p is None or p.area < 40: continue
    c = list(p.minimum_rotated_rectangle.exterior.coords)[:4]
    if math.dist(c[0], c[1]) < math.dist(c[1], c[2]): c = c[1:] + c[:1]
    L, D = math.dist(c[0], c[1]), math.dist(c[1], c[2])
    if D < 2: continue
    u = ((c[1][0] - c[0][0]) / L, (c[1][1] - c[0][1]) / L); v = ((c[2][0] - c[1][0]) / D, (c[2][1] - c[1][1]) / D)
    ang = math.degrees(math.atan2(v[0], -v[1]))
    along_, skew = way_ == "parallel" or not way_ and D < 3.6, way_ == "diagonal"      # cars one behind the other beside the lane, or at 45 degrees
    e_ = u if along_ else ((v[0] + u[0]) * .7071, (v[1] + u[1]) * .7071) if skew else v      # the way a car stands
    if along_ or skew: ang = math.degrees(math.atan2(e_[0], -e_[1]))
    rows, y = [], 2.6
    if D < 9: rows = [D / 2]
    else:
        while y < D - 2: rows.append(y); y += 5.1 if len(rows) % 2 == 0 else 11.2
    inner = p.buffer(-.6 if D > 2.6 else -.2)
    for q in rows:
        for t in np.arange(3.1 if along_ else 1.5, L - (2.6 if along_ else 1.2), 5.8 if along_ else 3.6 if skew else 2.55):
            x, z = c[0][0] + u[0] * t + v[0] * q, c[0][1] + u[1] * t + v[1] * q
            if not inner.contains(Point(x, z)) or not all(free(x + e_[0] * k, z + e_[1] * k) for k in (-2, 0, 2)): continue
            bays.append((x, z, ang))
            if rng.random() < .52: cars.append((x, z, ang + (180 if rng.random() < .5 else 0) + rng.normal() * 1.5))
# lamps by rule along mapped town streets
lamps = []
for w_ in ways:
    k = KINDS[w_["k"]]
    if "b" in w_ or k not in ("primary", "secondary", "tertiary", "residential", "living_street", "pedestrian", "footway", "cycleway"): continue
    gap, off, left = (32, w_["w"] / 20 + 1.4, 16) if "d" in w_ else (26, w_["w"] / 20 + .8, 13)
    side = 1
    for s_, e_ in zip(w_["i"], w_["i"][1:]):
        (ax, az), (bx, bz) = node_xy[s_], node_xy[e_]
        L = math.dist((ax, az), (bx, bz))
        while left < L:
            t = left / L; nx, nz = -(bz - az) / L * side, (bx - ax) / L * side
            x, z = ax + t * (bx - ax) + nx * off, az + t * (bz - az) + nz * off
            c, r = int(x - X_MIN), int(z - Z_MIN)
            town = 40 < c < W - 40 and 40 < r < H - 40 and occupied[r - 40:r + 40, c - 40:c + 40].mean() > .05
            if town and free(x, z) and all(math.dist((x, z), q[:2]) > 17 for q in lamps[-400:]): lamps.append((x, z, math.degrees(math.atan2(-nx, nz)), 0 if "d" in w_ else 1))
            left += gap; side = -side
        left -= L
walk = [(node_xy[i], w_) for w_ in ways if "d" not in w_ and KINDS[w_["k"]] != "rail" for i in w_["i"]]
tree_ = __import__("scipy.spatial", fromlist=["cKDTree"]).cKDTree([q for q, _ in walk])
small = {"bench": [], "waste_basket": [], "bicycle_parking": [], "bicycle_rental": [], "fountain": [], "recycling": []}
for x in els:
    k = tags(x).get("amenity")
    if x["type"] == "node" and k in small:
        a, b = world(x["lon"], x["lat"])
        if not inside(a, b): continue
        d = num(tags(x).get("direction"))
        if d is None:
            qx, qz = walk[tree_.query((a, b))[1]][0]; d = math.degrees(math.atan2(qx - a, -(qz - b)))
        small[k].append((a, b, d))
walls = [{"p": [dm(t) for q in x["geometry"] for t in world(q["lon"], q["lat"])], "h": num(tags(x).get("height")) or 1.2} for x in els if x["type"] == "way" and tags(x).get("barrier") == "wall"]
flat = lambda q: [v for r in q for v in (dm(r[0]), dm(r[1]), round(r[2]) % 360, *r[3:])]
props = {"cars": flat(cars), "bays": flat(bays), "lamps": flat(lamps), **{k: flat(v) for k, v in small.items()}}
print("objects", {k: len(v) // (4 if k == "lamps" else 3) for k, v in props.items()}, "walls", len(walls))

# ---------- bus stops ----------
lines = defaultdict(set)
colours = {"1": "#2b62c4", "2": "#d23b3b", "4": "#2f8f4e", "N.G. - S.G. pok.": "#c99700", "INT": "#6d3fb0"}
for x in els:
    g = tags(x)
    if g.get("route") == "bus" and g.get("ref") and x["type"] == "relation":
        op = "it" if "FVG" in g.get("operator", "") else "si"
        for m in x["members"]:
            if m["type"] == "node":
                lines[m["ref"]].add((op, g["ref"]))
stops = []
for x in els:
    g = tags(x)
    if x["type"] == "node" and g.get("highway") == "bus_stop":
        px, pz = world(x["lon"], x["lat"])
        if inside(px, pz):
            stops.append({"x": dm(px), "z": dm(pz), "n": g.get("name") or g.get("name:sl") or "", "s": int(g.get("shelter") == "yes"),
                          "l": sorted(lines[x["id"]]), "lat": x["lat"], "lon": x["lon"]})
print("stops", len(stops), "with lines", sum(bool(s["l"]) for s in stops), "unnamed", sum(not s["n"] for s in stops))

border = [m["geometry"] for x in els if x["id"] == 1674592 for m in x["members"] if m.get("geometry")]
border = [[dm(t) for q in g if q for t in world(q["lon"], q["lat"])] for g in border]
border = [b for b in border if any(inside(b[i] / 10, b[i + 1] / 10) for i in range(0, len(b), 2))]

city = {"base": BASE, "step": STEP, "chunk": CHUNK, "x0": X_MIN, "z0": Z_MIN, "nx": NX, "nz": NZ, "kinds": KINDS,
        "names": list(names), "nodes": [dm(t) for q in node_xy for t in q], "taxi": [int(i) for i in np.nonzero(taxi)[0]],
        "ways": ways, "buildings": buildings, "areas": AREAS, "stops": stops, "border": border, "colours": colours, "props": props, "walls": walls}
(OUT / "city.json").write_text(json.dumps(city, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

# ---------- ground photo ----------
(OUT / "g").mkdir(exist_ok=True)
# Remove leaning roofs and dark shadows: refill them from the clean ground around
if DATA: sys.exit("data only, pictures left as they are")
M = 128
rn = np.random.default_rng(2)
for j0 in range(0, NZ, 4):
    for i0 in range(0, NX, 4):
        r, c = j0 * CHUNK, i0 * CHUNK
        r0, c0, r1, c1 = max(r - M, 0), max(c - M, 0), min(r + 4 * CHUNK + M, H), min(c + 4 * CHUNK + M, W)
        f = np.asarray(photo[r0:r1, c0:c1]).astype(np.float32)
        lum = f.mean(-1)
        green = f[..., 1] - (f[..., 0] + f[..., 2]) / 2
        bad = ndimage.binary_dilation(occupied[r0:r1, c0:c1], iterations=5) | (ndimage.gaussian_filter(lum, 1) < 78) & (green < 9)
        good = (~bad).astype(np.float32)
        fil, weight = np.zeros_like(f), np.zeros(lum.shape, np.float32)
        for sigma, share in ((5, 1), (18, .05), (42, .001)):
            g_ = ndimage.gaussian_filter(good, sigma) * share
            weight += g_
            for k in range(3):
                fil[..., k] += ndimage.gaussian_filter(f[..., k] * good, sigma) * share
        fil = fil / np.maximum(weight, 1e-9)[..., None] + (ndimage.gaussian_filter(rn.normal(size=lum.shape), .8) * 9)[..., None]
        soft = ndimage.gaussian_filter(bad.astype(np.float32), 1.2)[..., None]
        f = f * (1 - soft) + fil * soft
        im = Image.fromarray((255 * (np.clip(f, 0, 255) / 255) ** .8).astype(np.uint8))          # lift the dark woods a little
        for i in range(i0, min(i0 + 4, NX)):
            for j in range(j0, min(j0 + 4, NZ)):
                x_, y_ = i * CHUNK - c0, j * CHUNK - r0
                im.crop((x_ - 1, y_ - 1, x_ + CHUNK + 1, y_ + CHUNK + 1)).save(OUT / "g" / f"{i}_{j}.jpg", quality=72)
Image.fromarray(np.asarray(photo).reshape(H // 4, 4, W // 4, 4, 3).mean((1, 3), dtype=np.float32).astype(np.uint8)).save(OUT / "map.jpg", quality=74)

import gzip
for f in ("heights.bin", "city.json", "map.jpg"):
    d = (OUT / f).read_bytes()
    print(f, len(d) // 1024, "KB, gz", len(gzip.compress(d)) // 1024, "KB")
print("ground photos", sum(f.stat().st_size for f in (OUT / "g").glob("*.jpg")) // 1024, "KB")
for name, lat, lon in (("Bevkov trg", 45.9561, 13.6472), ("station", 45.9552, 13.6353), ("monastery", 45.9503, 13.6361), ("river Soca", 45.9786, 13.6517)):
    print(name, "ground", round(float(gh(*world(lon, lat))), 1), "m")
