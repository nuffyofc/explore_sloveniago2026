"""OSM + laser scan + Mini Skyline model + photo -> compact files in public/data. Big rasters stay on disk, so the whole area fits in little memory."""
import io
import json
import math
import re
from collections import Counter, defaultdict
import numpy as np
import requests
from PIL import Image, ImageDraw
from scipy import ndimage
from shapely.geometry import Point, Polygon, box
from shapely.ops import unary_union
from common import *

W, H = E_MAX - E_MIN, N_MAX - N_MIN
els = json.load(open(RAW / "osm.json", encoding="utf-8"))["elements"]
tags = lambda x: x.get("tags", {})


# ---------- rasters ----------
def mosaic(key):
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


scan = mosaic("ground")
with np.errstate(invalid="ignore"), __import__("warnings").catch_warnings():
    __import__("warnings").simplefilter("ignore")
    ground = np.concatenate([np.nanmean(np.asarray(scan[r:r + 512]).reshape(-1, 2, W // 2, 2), axis=(1, 3)) for r in range(0, H, 512)])   # 2 m cells
have = ~np.isnan(ground)
model = np.load(WORK / "model.npz")                      # the user's Mini Skyline map, already in metres
m_land = np.kron(fill(model["land"]), np.ones((2, 2), np.float32))
m_roof = model["roofs"] - fill(model["land"])             # height above the ground of the same model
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

STEP = 8
gz, gx = np.mgrid[0:H + 1:STEP, 0:W + 1:STEP]
grid = ndimage.map_coordinates(ground, [gz / 2 - .25, gx / 2 - .25], order=1, mode="nearest")
BASE = 50                                                # fixed for good: the hand-made landmarks count their heights from here
assert -600 < (grid - BASE).min() and (grid - BASE).max() < 650
(OUT / "heights.bin").write_bytes(np.round((grid - BASE) / 0.02).astype("<i2").tobytes())


def gh(x, z):
    """Same triangles as the app: height of the 8 m grid at a world position."""
    fx, fz = (x - X_MIN) / STEP, (z - Z_MIN) / STEP
    i, j = int(min(max(fx, 0), grid.shape[1] - 1.001)), int(min(max(fz, 0), grid.shape[0] - 1.001))
    u, v = fx - i, fz - j
    a, b, c, d = grid[j, i], grid[j, i + 1], grid[j + 1, i], grid[j + 1, i + 1]
    return (a + u * (b - a) + v * (c - a)) if u + v <= 1 else (d + (1 - u) * (c - d) + (1 - v) * (b - d))


roof, tree = mosaic("roof"), mosaic("tree")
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
PLAIN = {"hut", "shed", "garage", "garages", "carport", "service", "ruins", "transformer_tower", "greenhouse"}
WALLS = ["#efe6d6", "#e9dcc3", "#f2eee4", "#e6d3b8", "#ddd6cb", "#f0dfc6", "#d9cdbb", "#e8e4da", "#ecd2b4", "#d8dcd6"]


def kind(g, area, h):
    b = g.get("building", "")
    if g.get("amenity") == "place_of_worship" or b in {"church", "chapel", "cathedral"}: return 5
    if b == "roof" or b == "carport": return 6
    if b in PLAIN or area < 35: return 4
    if b in {"industrial", "warehouse"}: return 3
    if g.get("shop") or b in {"retail", "supermarket"}: return 2 if h < 14 else 1
    if b == "train_station": return 7
    if g.get("historic"): return 0
    if b in {"public", "school", "hospital", "university", "civic", "government", "kindergarten"} or g.get("amenity") or g.get("tourism") in {"museum", "gallery"}: return 7
    if b in {"commercial", "office", "public", "school", "hospital", "university", "hotel", "civic", "government", "train_station", "kindergarten"} or g.get("amenity") or g.get("tourism") or g.get("office"): return 2
    if b == "apartments" or (h > 10.5 and area > 180): return 1
    if b == "yes" and area > 900: return 3
    return 0


def split_levels(p, m, rs, cs, floor):
    """Big buildings often have a tower on a low base. Return [(polygon, top, eave)]."""
    z = np.where(m, roof[rs, cs], np.nan)
    v = z[~np.isnan(z)]
    lo, hi = np.percentile(v, [8, 97])
    if p.area < 300 or hi - lo < 4.5:
        return None
    cut = min(np.linspace(lo + 1.5, hi - 1.5, 24), key=lambda t: (v < t).sum() * np.var(v[v < t]) + (v >= t).sum() * np.var(v[v >= t]) if 9 < (v < t).sum() < len(v) - 9 else 1e18)
    if np.median(v[v >= cut]) - np.median(v[v < cut]) < 3.5:
        return None
    high = ndimage.binary_opening(ndimage.binary_closing(np.nan_to_num(z, nan=-1e9) >= cut), iterations=2)
    lab, k = ndimage.label(high)
    parts = []
    for i in range(1, k + 1):
        rr, cc = np.nonzero(lab == i)
        if len(rr) < 40:
            continue
        cells = unary_union([box(c + cs.start + X_MIN, r + rs.start + Z_MIN, c + 1 + cs.start + X_MIN, r + 1 + rs.start + Z_MIN) for r, c in zip(rr, cc)])
        q = cells.buffer(.6, join_style=2).simplify(1.6).intersection(p)
        rect = q.minimum_rotated_rectangle
        if q.area / max(rect.area, 1) > .82:
            q = rect.intersection(p.buffer(.3))
        for g in getattr(q, "geoms", [q]):
            if g.geom_type == "Polygon" and g.area > 40:
                parts.append((g, float(np.percentile(z[lab == i][~np.isnan(z[lab == i])], 80))))
    if not parts or sum(a.area for a, _ in parts) > .9 * p.area:
        return None
    return [(p, float(np.median(v[v < cut])))] + parts


def model_height(p, floor):
    """Height from the user's map, in 4 m cells, for places no laser scan covers."""
    x0, z0, x1, z1 = p.bounds
    r, c = np.mgrid[int((z0 - Z_MIN) // 4):int((z1 - Z_MIN) // 4) + 1, int((x0 - X_MIN) // 4):int((x1 - X_MIN) // 4) + 1]
    ok = (r >= 0) & (c >= 0) & (r < m_roof.shape[0]) & (c < m_roof.shape[1])
    v = m_roof[r[ok], c[ok]]
    v = v[~np.isnan(v)]
    h = float(np.median(v)) if len(v) else 0
    return min(h, 60) if h > 2.3 else None


k_house = lambda g: g.get("building") in {"yes", "house", "detached", "residential", "semidetached_house", "terrace", "farm", "villa", "bungalow"}
shops = [world(x["lon"], x["lat"]) for x in els if x["type"] == "node" and (tags(x).get("shop") or tags(x).get("amenity") in {"cafe", "bar", "restaurant", "fast_food", "bank", "pharmacy", "pub"})]
buildings, footprints, stats = [], [], Counter()
occupied = np.zeros((H, W), bool)
centre = {}
for x in els:
    g = tags(x)
    if "building" not in g or g.get("location") == "underground":
        continue
    for p in polygons(x):
        cx, cz = p.representative_point().coords[0]
        if not inside(cx, cz) or p.area < 6:
            continue
        p = p.simplify(.15)
        m, rs, cs = mask_of(p)
        m = m[:rs.stop - rs.start, :cs.stop - cs.start]
        occupied[rs, cs] |= m
        corners = [gh(a, b) for a, b in p.exterior.coords]
        floor, low = float(np.median(corners)), min(corners)
        v = roof[rs, cs][m]
        v = v[~np.isnan(v)]
        tag = num(g.get("height")) or (num(g.get("building:levels")) or 0) * 3.1 or None
        col = photo[rs, cs][m]
        rc = "#%02x%02x%02x" % tuple(int(c) for c in np.median(col, axis=0)) if len(col) else ("#a9654c", "#9c5b45", "#b07358")[x["id"] % 3]
        rc = g.get("roof:colour", rc) if re.fullmatch(r"#[0-9a-fA-F]{6}", g.get("roof:colour", "")) else rc
        wc = g.get("building:colour", "")
        wc = wc if re.fullmatch(r"#[0-9a-fA-F]{6}", wc) else WALLS[x["id"] % len(WALLS)]
        eave = ridge = None
        parts = None
        if len(v) > .3 * m.sum() and np.percentile(v, 90) - floor > 1.8:
            stats["scan"] += 1
            parts = split_levels(p, m, rs, cs, floor)
            lo, hi = np.percentile(v, [12, 97])
            if hi - lo > 1.3 and p.area < 1200:
                eave, ridge = lo - .3, hi
            else:
                eave = float(np.percentile(v, 75))
        elif tag:
            stats["tag"] += 1
            eave = floor + tag
        elif (mt := model_height(p, floor)):
            stats["model"] += 1
            eave = floor + mt
            if p.area < 420 and k_house(g):               # houses: the model's height is the ridge
                eave, ridge = floor + mt * .78, floor + mt * 1.08
        else:
            stats["guess"] += 1
            eave = floor + (2.6 if g["building"] in PLAIN or p.area < 35 else 7 if p.area < 350 else 6)
        eave = max(eave, floor + 2.2)
        k = kind(g, p.area, (ridge or eave) - floor)
        near = p.buffer(1.5)
        x0, z0, x1, z1 = near.bounds
        front = k in (2, 1, 0, 7) and (bool(g.get("shop")) or any(x0 < a < x1 and z0 < b < z1 and near.contains(Point(a, b)) for a, b in shops))

        def add(q, bottom, top, peak):
            rect = None
            if peak and k != 6:
                r = q.minimum_rotated_rectangle
                if q.area / r.area > .8 and not q.interiors:
                    c = list(r.exterior.coords)
                    rect = [dm(t) for t in (*c[0], *c[1], *c[2], *c[3])]
                else:
                    top, peak = (top + peak) / 2, None
            o = {"k": k, "b": dm(bottom - BASE), "t": dm(top - BASE), "r": rc, "w": wc,
                 "p": [dm(t) for c in list(q.exterior.coords)[:-1] for t in c]}
            if rect: o["q"], o["y"] = rect, dm(peak - BASE)
            if q.interiors: o["h"] = [[dm(t) for c in list(i.coords)[:-1] for t in c] for i in q.interiors]
            if g.get("name"): o["n"] = g["name"]
            if front and bottom < floor and tags(x).get("building") != "train_station": o["f"] = 1
            buildings.append(o)

        if parts:
            stats["towers"] += 1
            add(p, low - .6, parts[0][1], None)
            for q, t in parts[1:]:
                add(q, parts[0][1] - .5, t, None)
        else:
            add(p, low - .6, eave, ridge)
        footprints.append(p)
# buildings that only the user's map knows
extra = Image.new("1", (W, H)); ed = ImageDraw.Draw(extra)
for t in np.load(WORK / "model_roofs.npy"):
    ed.polygon([tuple(q) for q in t], fill=1)
lab, _ = ndimage.label(ndimage.binary_opening(np.asarray(extra) & ~ndimage.binary_dilation(occupied, iterations=2), iterations=2))
for i, sl in enumerate(ndimage.find_objects(lab)):
    m = lab[sl] == i + 1
    if m.sum() < 45: continue
    rr, cc = np.nonzero(m)
    q = Polygon([tuple(v) for v in np.stack([cc, rr], 1)[__import__("scipy.spatial", fromlist=["ConvexHull"]).ConvexHull(np.stack([cc, rr], 1)).vertices]]).buffer(.5, join_style=2).minimum_rotated_rectangle
    if q.geom_type != "Polygon" or m.sum() / q.area < .68: continue
    dx, dz = sl[1].start + X_MIN + .5, sl[0].start + Z_MIN + .5
    p = Polygon([(a + dx, b + dz) for a, b in q.exterior.coords])
    cx, cz = p.centroid.coords[0]
    floor = float(np.median([gh(a, b) for a, b in p.exterior.coords]))
    top_ = floor + (model_height(p, floor) or 4.5)
    rc = "#%02x%02x%02x" % tuple(int(c) for c in np.median(photo[sl][m], axis=0))
    r_ = [dm(t) for c in list(p.exterior.coords)[:4] for t in c]
    big_ = p.area > 420
    o = {"k": 3 if big_ else 0, "b": dm(floor - .8 - BASE), "t": dm((top_ if big_ else floor + (top_ - floor) * .78) - BASE), "r": rc, "w": WALLS[i % len(WALLS)], "p": r_}
    if not big_: o["q"], o["y"] = r_, dm(top_ - BASE)
    buildings.append(o); footprints.append(p); occupied[sl] |= m; stats["only in model"] += 1
del extra, lab
print("buildings", len(footprints), dict(stats), "pitched", sum("q" in b for b in buildings))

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
AREAS = []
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
                    AREAS.append({"k": k, "p": [dm(t) for c in q.simplify(.3).exterior.coords[:-1] for t in c],
                                  "h": [[dm(t) for c in i.coords[:-1] for t in c] for i in q.interiors]})
print("areas", Counter(a["k"] for a in AREAS))

# ---------- trees ----------
blocked = ndimage.binary_dilation(occupied, iterations=2) | np.asarray(road_mask)
wet = Image.new("1", (W, H)); wd = ImageDraw.Draw(wet)
for a in AREAS:
    if a["k"] in ("water", "pool", "pitch", "track", "parking", "plaza"):
        q = a["p"]; wd.polygon([(q[i] / 10 - X_MIN, q[i + 1] / 10 - Z_MIN) for i in range(0, len(q), 2)], fill=1)
blocked |= np.asarray(wet)
B, found, rnd = 1024, [], np.random.default_rng(5)
for r in range(0, H, B):
    for c in range(0, W, B):
        r0, c0 = max(r - 24, 0), max(c - 24, 0)
        s_ = np.s_[r0:min(r + B + 24, H), c0:min(c + B + 24, W)]
        shape = (s_[0].stop - r0, s_[1].stop - c0)
        gr = np.kron(ground[r0 // 2:(s_[0].stop + 1) // 2, c0 // 2:(s_[1].stop + 1) // 2], np.ones((2, 2), np.float32))[:shape[0], :shape[1]]
        sc = np.kron(scanned[r0 // 2:(s_[0].stop + 1) // 2, c0 // 2:(s_[1].stop + 1) // 2], np.ones((2, 2), bool))[:shape[0], :shape[1]]
        hg = np.nan_to_num(np.asarray(tree[s_]) - gr, nan=0)
        if not sc.all():                                 # no scan: crowns are the dark green spots of the photo
            ph = np.asarray(photo[s_]).astype(np.float32)
            lum, grn = ph.mean(-1), ph[..., 1] - (ph[..., 0] + ph[..., 2]) / 2
            crown = ndimage.gaussian_filter(((grn > 3) & (lum < 92)).astype(np.float32), 1.6)
            wide = ndimage.gaussian_filter(crown, 9)
            hg = np.where(sc, hg, np.where(crown > .5, 4.5 + crown * 4 + wide * 8 + ndimage.gaussian_filter(rnd.normal(size=shape), 2.4) * 14, 0))
        hg[blocked[s_]] = 0
        sm = ndimage.gaussian_filter(np.clip(hg, 0, 32), 1.2)
        rr, cc = np.nonzero((sm == ndimage.maximum_filter(sm, 7)) & (sm > 2.6))
        t = np.clip(ndimage.maximum_filter(hg, 3)[rr, cc], 3.5, 30)
        ok = (rr + r0 >= r) & (rr + r0 < r + B) & (cc + c0 >= c) & (cc + c0 < c + B)
        found.append(np.stack([cc[ok] + c0, rr[ok] + r0, t[ok]], 1))
found = np.concatenate(found)
cc, rr = found[:, 0].astype(int), found[:, 1].astype(int)
arr = np.stack([cc * 5, rr * 5, np.round(found[:, 2] * 10)], 1).astype("<u2")     # 0.2 m steps: the area is too long for 0.1
order = np.lexsort((cc // CHUNK, rr // CHUNK))
(OUT / "trees.bin").write_bytes(arr[order].tobytes())
print("trees", len(arr))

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
for a in AREAS:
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
    rows, y = [], 2.6
    if D < 9: rows = [D / 2]
    else:
        while y < D - 2: rows.append(y); y += 5.1 if len(rows) % 2 == 0 else 11.2
    inner = p.buffer(-.6)
    for q in rows:
        for t in np.arange(1.5, L - 1.2, 2.55):
            x, z = c[0][0] + u[0] * t + v[0] * q, c[0][1] + u[1] * t + v[1] * q
            if not inner.contains(Point(x, z)) or not all(free(x + v[0] * k, z + v[1] * k) for k in (-2, 0, 2)): continue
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
import sys
if "--data" in sys.argv: sys.exit("data only, pictures left as they are")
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
for f in ("heights.bin", "city.json", "trees.bin", "map.jpg"):
    d = (OUT / f).read_bytes()
    print(f, len(d) // 1024, "KB, gz", len(gzip.compress(d)) // 1024, "KB")
print("ground photos", sum(f.stat().st_size for f in (OUT / "g").glob("*.jpg")) // 1024, "KB")
for name, lat, lon in (("Bevkov trg", 45.9561, 13.6472), ("station", 45.9552, 13.6353), ("monastery", 45.9503, 13.6361), ("river Soca", 45.9786, 13.6517)):
    print(name, "ground", round(float(gh(*world(lon, lat))), 1), "m")
