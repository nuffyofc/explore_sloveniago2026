"""Streets as they lie in reality, from OSM tags, mapped kerbs, islands, crossings and the aerial photo -> public/data/streets.json.
Needs only data/raw + data/work/photo.npy. Also writes data/work/road_mask.npy (1 m cells: true = carriageway) for whoever places things.
Unit in the file: 5 cm, counted from the corner of each 256 m square; rings and lines hold the first point, then steps, written as text (see txt)."""
import gzip
import json
import math
import re
import sys
from collections import Counter, defaultdict
from multiprocessing import Pool
import numpy as np
import requests
from PIL import Image, ImageDraw
from pyproj import Transformer
from scipy import ndimage
from shapely import STRtree, segmentize, set_precision
from shapely.geometry import LineString, MultiLineString, Point, Polygon, box
from shapely.ops import linemerge, substring, unary_union
from common import *

U = 20
W, H = NX * CHUNK, NZ * CHUNK
AREA = box(X_MIN, Z_MIN, X_MIN + W, Z_MIN + H)
BIG = {"motorway", "motorway_link", "trunk", "trunk_link", "primary", "primary_link", "secondary", "secondary_link", "tertiary", "tertiary_link"}
TOWN = BIG | {"residential", "unclassified", "living_street", "busway"}
ROAD = TOWN | {"service"}
WALK = {"footway", "path", "pedestrian", "steps", "cycleway", "track"}
RANK = {k: i for i, l in enumerate((("service",), ("living_street", "residential", "unclassified", "busway"), ("tertiary", "tertiary_link"), ("secondary", "secondary_link"), ("primary", "primary_link", "trunk", "trunk_link", "motorway", "motorway_link"))) for k in l}
LANE = {0: 1.9, 1: 2.75, 2: 3.05, 3: 3.25, 4: 3.4}                 # width of a lane by rank
tags = lambda x: x.get("tags", {})


def num(s):
    m = re.match(r"\s*(\d+(?:[.,]\d+)?)", s or "")
    return float(m[1].replace(",", ".")) if m else None


def fetch():
    """Points and small areas of the street that the first map download left out."""
    f = RAW / "osm_streets.json"
    if not f.exists():
        b = Transformer.from_crs(3794, 4326, always_xy=True)
        c = [b.transform(e, n) for e in (E_MIN, E_MAX) for n in (N_MIN, N_MAX)]
        B = f"{min(q[1] for q in c):.5f},{min(q[0] for q in c):.5f},{max(q[1] for q in c):.5f},{max(q[0] for q in c):.5f}"
        q = "".join(f"{t}({B});" for t in ('node["highway"~"crossing|traffic_signals|stop|give_way|mini_roundabout|turning_circle|motorway_junction"]', 'node["traffic_calming"]', 'node["traffic_sign"]', 'node["barrier"~"bollard|lift_gate|block"]',
                                           'way["barrier"~"kerb|guard_rail|fence|hedge"]', 'way["area:highway"]', 'way["landuse"~"grass|flowerbed"]', 'way["natural"~"grassland|shrubbery"]'))
        r = requests.post("https://overpass-api.de/api/interpreter", data={"data": f"[out:json][timeout:170];({q});out geom;"}, headers={"User-Agent": "city-map-builder/1.0"}, timeout=200)
        r.raise_for_status()
        f.write_text(json.dumps({"elements": r.json()["elements"]}, ensure_ascii=False), encoding="utf-8")
    return json.load(open(f, encoding="utf-8"))["elements"]


def soft(p, closed=False):
    """Mapped corners become bends, as a road builder would lay them."""
    if len(p) < 3: return p
    o = [p[0]]
    for a, b, c in zip(p, p[1:], p[2:]):
        l, r = math.dist(a, b), math.dist(b, c)
        if min(l, r) < .3: o.append(b); continue
        t = abs(math.remainder(math.atan2(c[1] - b[1], c[0] - b[0]) - math.atan2(b[1] - a[1], b[0] - a[0]), math.tau))
        if not .05 < t < 1.1: o.append(b); continue
        T = min(l / 2, r / 2, 2 + 5 * t)
        s, e = [b[i] + (a[i] - b[i]) * T / l for i in (0, 1)], [b[i] + (c[i] - b[i]) * T / r for i in (0, 1)]
        for k in range(1 + max(2, int(t * 5))):
            f = k / max(2, int(t * 5)); o.append(tuple((1 - f) ** 2 * s[i] + 2 * f * (1 - f) * b[i] + f * f * e[i] for i in (0, 1)))
    return o + [p[-1]]


parts = lambda g, t="Polygon": [q for q in getattr(g, "geoms", [g]) if q.geom_type == t and not q.is_empty] if not g.is_empty else []


def surface(g, hw, gorizia, heart):
    """a asphalt, p slabs, g gravel, s setts."""
    s = g.get("surface", "")
    if s in ("asphalt",) or s.startswith("concrete"): return "a"
    if s in ("paving_stones", "paved", "wood", "metal"): return "p"
    if s in ("sett", "cobblestone", "unhewn_cobblestone"): return "s"
    if s: return "g"
    if hw in ("path", "track"): return "g"
    if hw in ("pedestrian", "steps"): return "p"
    return "p" if heart else "a"


def load():
    els = json.load(open(RAW / "osm.json", encoding="utf-8"))["elements"]
    more = fetch()
    P = lambda x: [world(q["lon"], q["lat"]) for q in x["geometry"] if q]
    # ---------- where is town, where is Italy ----------
    im = Image.new("1", (W, H)); d = ImageDraw.Draw(im)
    for x in els:
        if x["type"] == "way" and "building" in tags(x) and len(x["geometry"]) > 3: d.polygon([(a - X_MIN, b - Z_MIN) for a, b in P(x)], fill=1)
    built = np.asarray(im)
    town = ndimage.uniform_filter(built[::4, ::4].astype(np.float32), 21)             # share of houses within 40 m
    at = lambda a, x, z, s=1: a[min(max(int((z - Z_MIN) / s), 0), a.shape[0] - 1), min(max(int((x - X_MIN) / s), 0), a.shape[1] - 1)]
    border = [P(m) for x in els if x["id"] == 1674592 for m in x["members"] if m.get("geometry")]
    edge = []
    for k in range(H // 128 + 1):
        z = Z_MIN + k * 128
        c = [a[0] + (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) for l in border for a, b in zip(l, l[1:]) if (a[1] <= z) != (b[1] <= z)]
        edge.append(min(c) if c else None)
    for r in (range(1, len(edge)), range(len(edge) - 2, -1, -1)):
        for k in r:
            if edge[k] is None: edge[k] = edge[k - 1 if r.step > 0 else k + 1]
    italy = lambda x, z: x < np.interp(z, [Z_MIN + k * 128 for k in range(len(edge))], edge)
    heart = lambda x, z: italy(x, z) and math.hypot(x + 1880, (z - 1330) * .8) < 700
    # ---------- paved or green, from the photo ----------
    ph = np.load(WORK / "photo.npy", mmap_mode="r")

    def green(x, z):
        """-1 shade or crown (cannot tell), 0 paved, 1 green."""
        c, r = int(x - X_MIN), int(z - Z_MIN)
        if not (0 <= c < W and 0 <= r < H): return -1
        a, b, e = (int(v) for v in ph[r, c]); l = (a + b + e) / 3
        return -1 if l < 72 else int(b - max(a, e) > 5 or b - (a + e) / 2 > 9)

    # ---------- ways ----------
    f = ROOT / "src" / "bores.ts"; tubes = {int(v) for v in re.findall(r'"id":(\d+)', f.read_text(encoding="utf-8"))} if f.exists() else set()      # drawn by src/underpass.ts
    ways, walks = [], []
    for x in els:
        g, hw = tags(x), tags(x).get("highway")
        if x["type"] != "way" or hw not in ROAD | WALK or g.get("area") == "yes": continue
        p = P(x)
        if len(p) < 2: continue
        L = sum(map(math.dist, p, p[1:]))
        if g.get("tunnel") not in (None, "no", "building_passage") and L > 40 or g.get("indoor") == "yes": continue
        if not any(X_MIN - 20 < a < X_MIN + W + 20 and Z_MIN - 20 < b < Z_MIN + H + 20 for a, b in p): continue
        bridge = g.get("bridge") not in (None, "no") or x["id"] in tubes
        mx, mz = p[len(p) // 2]
        o = {"id": x["id"], "n": x["nodes"], "p": p, "g": g, "hw": hw, "b": bridge, "it": bool(italy(mx, mz)), "town": max(at(town, a, b, 4) for a, b in (p[0], (mx, mz), p[-1])) > .045, "heart": bool(heart(mx, mz)), "dense": bool(at(town, mx, mz, 4) > .16), "L": L}
        if hw in ROAD:
            r = RANK[hw]; lanes, w = num(g.get("lanes")), num(g.get("width"))
            one = g.get("oneway") in ("yes", "-1") or g.get("junction") in ("roundabout", "circular")
            ow = min(max(w or (lanes * 3.2 if lanes and hw != "busway" else {"service": 4, "residential": 5.5, "living_street": 5, "unclassified": 5, "primary": 8.5, "secondary": 7.5, "tertiary": 6.5}.get(hw, 6)), 1.2), 16)    # what the traffic believes
            if w: v = w
            elif lanes: v = lanes * LANE[r] + (1. if one and lanes == 1 else 0)
            elif one: v = {0: 3.6, 1: 4.}.get(r, 4.6)
            else: v = {"service": 5.4 if g.get("service") == "parking_aisle" else 3.4 if g.get("service") == "driveway" else 4.2, "residential": 5.2 if o["town"] else 4.6, "living_street": 5., "unclassified": 4.8 if o["town"] else 4.4, "busway": 5.}.get(hw, {2: 6.2, 3: 6.8, 4: 7.4}.get(r, 5.5))
            o.update(r=r, one=one, half=max(v / 2, (0 if one else min(1.75, max(.9, ow / 4))) + 1.05, 1.5), lanes=int(lanes or (1 if one else 2)))
            if g.get("name") == "Kidričeva ulica" and -62 < mz < 90: o["half"], o["hatch"] = 5.1, True
            ways.append(o)
        else: walks.append(o)
    return dict(els=els, more=more, ways=ways, walks=walks, green=green, built=built, town=lambda x, z: at(town, x, z, 4) > .045, italy=italy, heart=heart, P=P)


def rings_of(ways):
    """Roundabouts as true circles: centre, middle radius, drawn radius of apron and planting, outer radius."""
    groups = []
    for w in ways:
        if w["g"].get("junction") not in ("roundabout", "circular"): continue
        s, l = set(w["n"]), [w]
        for q in [q for q in groups if q[0] & s]: s |= q[0]; l += q[1]; groups.remove(q)
        groups.append((s, l))
    out = []
    for s, l in groups:
        p = np.array([q for w in l for q in w["p"]])
        A = np.c_[2 * p, np.ones(len(p))]; cx, cz, k = np.linalg.lstsq(A, (p**2).sum(1), rcond=None)[0]
        r = math.sqrt(max(k + cx * cx + cz * cz, .1)); err = np.abs(np.hypot(p[:, 0] - cx, p[:, 1] - cz) - r).max()
        loop = linemerge([LineString(w["p"]) for w in l]) if len(l) > 1 else LineString(l[0]["p"])
        two = max(w["lanes"] for w in l) > 1
        out.append({"x": float(cx), "z": float(cz), "r": r, "round": bool(err < max(.7, r * .07)), "loop": loop, "ways": l, "nodes": s, "half": 4.4 if two else 3.3 if r > 9 else 3.1, "two": two, "service": l[0]["hw"] == "service", "it": l[0]["it"]})
    return out


PAINTED = [(-52, -11), (-1716, 494), (-2729, 1456), (-1227, 1604), (-3152, 2352), (-3390, 2463), (-792, 2532), (-728, 3842)]      # white bars around the island instead of a stone apron


def build():
    D = load()
    ways, walks, green = D["ways"], D["walks"], D["green"]
    print("roads", len(ways), "walks", len(walks), flush=True)
    rings = rings_of(ways)
    inring = {w["id"]: q for q in rings for w in q["ways"]}
    grass = [Polygon(D["P"](x)).buffer(0) for x in D["more"] if x["type"] == "way" and tags(x).get("landuse") in ("grass", "flowerbed") and len(x["geometry"]) > 3]
    gt = STRtree(grass)
    # ---------- sidewalks tell how far the kerb can be ----------
    side = [w for w in walks if w["g"].get("footway") == "sidewalk" or w["g"].get("cycleway") == "sidewalk" or w["g"].get("path") == "sidewalk"]
    foot = [w for w in walks if w["hw"] in ("footway", "cycleway", "path", "pedestrian") and w["g"].get("footway") not in ("crossing", "access_aisle", "traffic_island") and w["g"].get("cycleway") not in ("crossing", "traffic_island")]
    fl = [LineString(w["p"]) for w in foot]; ft = STRtree(fl)
    for w in walks:
        t = num(w["g"].get("width"))
        w["w"] = max(1., t) if t else {"cycleway": 3.2 if w["g"].get("foot") in ("designated", "yes") else 2.4, "path": 1.4, "steps": 2., "track": 2.7, "pedestrian": 4.5}.get(w["hw"], 2.3 if w in side[:0] or w["g"].get("footway") == "sidewalk" else 1.9)
        w["s"] = surface(w["g"], w["hw"], w["it"], w["heart"])
    for w in ways:
        w["line"] = LineString(soft(w["p"])); w["near"] = [None, None]
        if w["hw"] not in TOWN or w["L"] < 8 or w["id"] in inring: continue
        for s in (0, 1):                                 # distance of a path that runs alongside, left and right
            ds = []
            for t in np.linspace(.1, .9, max(3, int(w["L"] / 12))):
                q, e = w["line"].interpolate(t, normalized=True), w["line"].interpolate(min(1, t + .01), normalized=True); l = math.dist(q.coords[0], e.coords[0]) or 1
                nx, nz = -(e.y - q.y) / l * (1 if s else -1), (e.x - q.x) / l * (1 if s else -1)
                ray = LineString([(q.x + nx * 1.5, q.y + nz * 1.5), (q.x + nx * 13, q.y + nz * 13)]); best = None
                for i in ft.query(ray, "intersects"):
                    f = fl[i]; h = f.intersection(ray)
                    if h.is_empty: continue
                    h = h.representative_point(); a = f.project(h); u, v = f.interpolate(max(0, a - .5)), f.interpolate(a + .5); m = math.dist(u.coords[0], v.coords[0]) or 1
                    if abs((v.x - u.x) * nx + (v.y - u.y) * nz) / m > .4: continue
                    c = math.dist(h.coords[0], q.coords[0]) - foot[i]["w"] / 2
                    if best is None or c < best: best = c
                ds.append(best)
            ok = [v for v in ds if v is not None]
            if len(ok) > .4 * len(ds): w["near"][s] = float(np.percentile(ok, 25))
        lim = [v for v in w["near"] if v is not None]
        if lim and min(lim) < w["half"]: w["half"] = max(min(lim), 1.05 + (0 if w["one"] else 1.35), w["half"] - 1.)
    # ---------- which streets have a sidewalk that is not drawn on its own ----------
    st = Counter()
    for w in ways:
        g = w["g"]; w["walk"] = [0., 0.]                  # left, right in the direction of the way
        if w["hw"] not in TOWN or w["b"] or w["id"] in inring: continue
        tag = g.get("sidewalk"); both = g.get("sidewalk:both")
        for s, nm in ((0, "left"), (1, "right")):
            v = g.get(f"sidewalk:{nm}") or both or (("yes" if tag in ("both", nm) else "separate" if tag == "separate" else "no") if tag else None)
            if w["near"][s] is not None: v = "separate"
            if v is None and w["town"] and "link" not in w["hw"] and w["L"] > 15 and (w["r"] > 1 or w["it"] and w["dense"]):                                             # ask the photo, and in Gorizia the custom
                seen = []
                for t in np.arange(4, w["L"] - 3, 3.):
                    q, e = w["line"].interpolate(t), w["line"].interpolate(t + .5); l = math.dist(q.coords[0], e.coords[0]) or 1
                    nx, nz = -(e.y - q.y) / l * (1 if s else -1), (e.x - q.x) / l * (1 if s else -1)
                    k = [green(q.x + nx * o, q.y + nz * o) for o in (w["half"] + .5, w["half"] + 1.3)]
                    if -1 not in k: seen.append(max(k) == 0)
                share = np.mean(seen) if len(seen) >= 4 else None
                v = "yes" if (share is not None and share > (.45 if w["it"] else .72 if w["r"] > 1 else .82)) or (share is None and w["it"] and w["r"] > 1) else "no"
                st["asked " + v] += 1
            if v == "yes": w["walk"][s] = 1.5 if w["it"] or w["r"] < 2 else 1.9
    print(dict(st), flush=True)
    # ---------- junction corners ----------
    arms = defaultdict(list)
    for w in ways:
        if w["b"]: continue
        for i, n in enumerate(w["n"]):
            if i > 0: arms[n].append((w, i, -1))
            if i < len(w["n"]) - 1: arms[n].append((w, i, 1))
    roads, corners, joints = [], [], {}
    for w in ways:
        if w["b"] or (w["id"] in inring and inring[w["id"]]["round"]): continue
        if w["id"] in inring: w["half"] = inring[w["id"]]["half"]
        roads.append((w["line"].buffer(w["half"], cap_style="flat", join_style="round", quad_segs=6), w))
    disc = [(Point(q["x"], q["z"]).buffer(q["r"] + q["half"], quad_segs=24), q) for q in rings if q["round"]]
    for n, l in arms.items():
        at = l[0][0]["p"][l[0][1]]
        if len(l) < 2: continue
        if len({w["id"] for w, _, _ in l}) > 1: corners.append((Point(at).buffer(sorted(w["half"] for w, _, _ in l)[-2], quad_segs=6), None))
        if len(l) < 3: continue
        joints[n] = (at, l)
        a = []
        for w, i, s in l:
            p = w["p"][i::s] if s > 0 else w["p"][i::-1]; out, left = [p[0]], 22.
            for u, v in zip(p, p[1:]):
                d = math.dist(u, v)
                if d >= left: out.append((u[0] + (v[0] - u[0]) * left / d, u[1] + (v[1] - u[1]) * left / d)); break
                out.append(v); left -= d
            q = LineString(out).interpolate(5); a.append((math.atan2(q.y - at[1], q.x - at[0]), LineString(out), w))
        a.sort(key=lambda q: q[0])
        for (t0, l0, w0), (t1, l1, w1) in zip(a, a[1:] + a[:1]):
            gap = (t1 - t0) % math.tau
            if gap > 2.75 or gap < .05: continue
            lo = min(w0["r"], w1["r"]); R = (2.4, 4.5, 6., 7.5, 8.5)[lo] * (1 if w0["town"] else 1.3)
            if gap < .75: R = min(R, .6)                 # the nose of an island stays sharp
            two = unary_union([l0.buffer(w0["half"], cap_style="flat"), l1.buffer(w1["half"], cap_style="flat")])
            f = two.buffer(R, quad_segs=8).buffer(-R, quad_segs=8).difference(two)
            f = unary_union([q for q in parts(f) if q.distance(Point(at)) < 14 and q.area > .05])
            if not f.is_empty: corners.append((f.buffer(.03), None))
    # ---------- parking strips and car parks belong to the asphalt ----------
    park = []
    for x in D["els"]:
        g = tags(x)
        if x["type"] == "way" and g.get("amenity") == "parking" and g.get("parking") not in ("underground", "multi-storey", "rooftop") and len(x["geometry"]) > 3:
            q = Polygon(D["P"](x)).buffer(0)
            if q.area > 8 and q.intersects(AREA): park.append((q, g.get("parking") in ("lane", "street_side", "on_kerb", "half_on_kerb") or q.area / (q.length / 2) < 3.4))
    # ---------- islands ----------
    islands = []                                         # (polygon, kind): g planted, p paved, a apron of setts, w painted bars
    centre = []
    for q in rings:
        if q["service"] and q["r"] < 4: continue
        g0 = Point(q["x"], q["z"]) if q["round"] else Polygon(q["loop"].coords) if q["loop"].geom_type == "LineString" and len(q["loop"].coords) > 3 else None
        if g0 is None: continue
        inner = lambda r: g0.buffer(q["r"] - r, quad_segs=20) if q["round"] else g0.buffer(-r)
        ap = q["half"] - (.4 if q["r"] > 9 else 0); A = inner(ap)
        if q["r"] - ap < 1: continue
        paint = any(math.dist((q["x"], q["z"]), v) < 14 for v in PAINTED)
        if paint: ap = 1.9; A = inner(ap)
        B = inner(ap + (2.9 if paint else 2.)) if q["r"] > 9 or paint else None
        q["core"] = B if paint else A
        islands.append((A, "w" if paint else "a" if B is not None else "s"))
        if B is not None: islands.append((B, "g"))
        if q["round"]: centre.append((q["x"], q["z"], q["r"] - ap - (2.9 if paint else 2. if B is not None else 0), "g" if B is not None else "s", q["r"] - ap))
    for x in D["more"]:
        g = tags(x)
        if x["type"] == "way" and g.get("area:highway") == "traffic_island" and len(x["geometry"]) > 3:
            q = Polygon(D["P"](x)).buffer(0)
            if q.area > 1.2: islands.append((q, "g" if q.area > 9 or g.get("landuse") == "grass" else "p"))
    # ---------- crossings ----------
    RT = STRtree([q for q, _ in roads] + [q for q, _ in disc])
    zebra, lines, signs = [], [], []
    more_n = {x["id"]: x for x in D["more"] if x["type"] == "node"}
    onroad = defaultdict(list)
    for w in ways:
        if not w["b"]:
            for i, n in enumerate(w["n"]): onroad[n].append((w, i))
    way_mark = {}
    for w in walks:
        if w["g"].get("footway") == "crossing" or w["g"].get("cycleway") == "crossing" or w["g"].get("path") == "crossing":
            for n in w["n"]: way_mark.setdefault(n, w)
    done = []
    for n in set(way_mark) | {k for k, x in more_n.items() if tags(x).get("highway") == "crossing"}:
        if n not in onroad: continue
        g = {**tags(way_mark.get(n, {"tags": {}}) if False else {"tags": way_mark[n]["g"]} if n in way_mark else {}), **tags(more_n.get(n, {}))}
        w, i = max(onroad[n], key=lambda q: q[0]["r"]); x, z = w["p"][i]
        m = g.get("crossing:markings", ""); c = g.get("crossing", "")
        kind = "z" if "zebra" in m or m in ("yes", "ladder", "piano") or (not m and c in ("marked", "zebra", "uncontrolled")) or (not m and c == "traffic_signals") else "d" if m in ("dots", "dashes") else None
        if m == "no" or c == "unmarked" or c == "no": kind = None
        a, b = w["p"][max(0, i - 1)], w["p"][min(len(w["p"]) - 1, i + 1)]; l = math.dist(a, b) or 1; dx, dz = (b[0] - a[0]) / l, (b[1] - a[1]) / l
        nx, nz = -dz, dx
        if n in way_mark:                                # mapped crossings may stand a little askew
            p = way_mark[n]["p"]; k = way_mark[n]["n"].index(n); a, b = p[max(0, k - 1)], p[min(len(p) - 1, k + 1)]; l = math.dist(a, b) or 1; e = ((b[0] - a[0]) / l, (b[1] - a[1]) / l); s = e[0] * nx + e[1] * nz
            if abs(s) > .8: nx, nz = e[0] * math.copysign(1, s), e[1] * math.copysign(1, s)
        ends = [w["half"] + 5.5] * 2
        width = 4. if w["r"] > 2 else 3.2 if w["r"] > 0 else 2.6
        if any(math.dist((x, z), q[:2]) < 2.5 for q in done): continue
        cyc = way_mark.get(n, {"hw": ""})["hw"] == "cycleway"
        done.append((x, z)); zebra.append({"x": x, "z": z, "a": (x - nx * ends[0], z - nz * ends[0]), "b": (x + nx * ends[1], z + nz * ends[1]), "w": width, "k": kind, "cyc": cyc, "r": w["r"], "way": w, "d": (dx, dz), "isl": g.get("crossing:island") == "yes", "town": w["town"]})
    for q in rings:                                      # tongues between way in and way out, where the map has a single line
        for n in q["nodes"]:
            for w, i in onroad.get(n, []):
                if w["id"] in inring or w["one"] or w["r"] < 2 or i not in (0, len(w["n"]) - 1) or w["L"] < 24: continue
                l = w["line"] if i == 0 else LineString(list(w["line"].coords)[::-1])
                e = q["half"] + 2.2; T = substring(l, e, e + 9)
                if T.length < 7: continue
                p = [T.interpolate(t) for t in (0, 3, 6, 9) if t <= T.length]; hw = (.7, .62, .45, .15); L_, R_ = [], []
                for k, c in enumerate(p):
                    c2 = T.interpolate(min(T.length, k * 3 + .5)); c1 = T.interpolate(max(0, k * 3 - .5)); d = math.dist(c1.coords[0], c2.coords[0]) or 1; nx, nz = -(c2.y - c1.y) / d, (c2.x - c1.x) / d
                    L_.append((c.x + nx * hw[k], c.y + nz * hw[k])); R_.append((c.x - nx * hw[k], c.y - nz * hw[k]))
                islands.append((Polygon(L_ + R_[::-1]).buffer(.12), "p"))
    for c in zebra:                                      # refuges in the middle of a crossing
        if c["isl"] and not c["way"]["one"] and not any(q.distance(Point(c["x"], c["z"])) < 3 for q, _ in islands):
            for s in (-1, 1):
                k = c["w"] / 2 + .15; dx, dz = c["d"]; hw = .55
                a = (c["x"] + dx * s * k, c["z"] + dz * s * k); b = (c["x"] + dx * s * (k + 2.2), c["z"] + dz * s * (k + 2.2))
                islands.append((LineString([a, b]).buffer(hw, quad_segs=4), "p"))
    # ---------- lines ----------
    zs = [LineString([c["a"], c["b"]]).buffer(c["w"] / 2 + .8, cap_style="flat") for c in zebra if c["k"]]
    stopat = []
    main = [w for w in ways if (w["r"] > 1 or w.get("hatch")) and not w["b"] and w["id"] not in inring]
    mids = [w for w in main if not w["one"] and not w.get("hatch") and w["half"] >= 2.75 and w["g"].get("lane_markings") != "no"]
    for n, (at, l) in joints.items():
        if len({w["id"] for w, _, _ in l if w["hw"] != "service"}) > 1 and sum(w["hw"] != "service" for w, _, _ in l) > 2:
            low = max((w["half"] for w, _, _ in l if w["hw"] != "service"), default=3); stopat.append(Point(at).buffer(low + 1.6, quad_segs=4))
    clear = unary_union(stopat + zs + [q for q, _ in disc])
    solid = unary_union([q.buffer(13) for q in zs]) if zs else Polygon()
    for l in parts(linemerge([w["line"] for w in mids]), "LineString"):
        g = l.difference(clear)
        for q in parts(g, "LineString"):
            for s in parts(q.intersection(solid), "LineString"):
                if s.length > 1.5: lines.append(("solid", s))
            for s in parts(q.difference(solid), "LineString"):
                if s.length > 4: lines.append(("dash", s))
    big = STRtree([q for q, w in roads]); bw = [w for _, w in roads]
    pk = unary_union([q for q, lane in park if lane]) if park else Polygon()
    for w in main:                                       # edge lines out of town, lane lines on wide one-way roads, the line along a parking strip
        s = [w["line"].offset_curve(k * (w["half"] - .22)) for k in (-1, 1)]
        for q in s:
            if q.is_empty or w["L"] < 12: continue
            if not w["town"] and w["r"] > 2 or w["r"] > 3 and w["one"]:
                for v in parts(q.difference(unary_union([k for k in stopat + zs if k.intersects(q)])), "LineString"):
                    if v.length > 3: lines.append(("edge", v))
            for v in parts(w["line"].offset_curve(math.copysign(w["half"] - .06, 1) * (1 if q is s[1] else -1)).intersection(pk), "LineString"):
                if v.length > 3: lines.append(("edge", v))
        if w["one"] and w["lanes"] > 1:
            for v in parts(w["line"].difference(clear), "LineString"):
                if v.length > 4: lines.append(("dash", v))
    for w in ways:                                       # the painted middle of the Magistrala
        if w.get("hatch"):
            for v in parts(w["line"].difference(clear), "LineString"):
                if v.length > 8: lines.append(("hatch", v))
    # cycle lanes on the road
    for w in ways:
        g = w["g"]
        for s, nm in ((-1, "left"), (1, "right")):
            if (g.get(f"cycleway:{nm}") or g.get("cycleway:both") or g.get("cycleway")) in ("lane",) and not w["b"]:
                o = w["line"].offset_curve(s * (w["half"] - 1.35)); [lines.append(("bike", v)) for v in parts(o.difference(clear), "LineString") if v.length > 5]
                q = w["line"].interpolate(min(9, w["L"] / 2)); e = w["line"].interpolate(min(9, w["L"] / 2) + .5); l = math.dist(q.coords[0], e.coords[0]) or 1; ux, uz = (e.x - q.x) / l, (e.y - q.y) / l; o = w["half"] - .68
                signs.append(("m_bike", q.x - uz * o * s, q.y + ux * o * s, math.degrees(math.atan2(ux * s, -uz * s))))
    for w in ways:                                       # bicycles painted on a lane that everybody shares, every 60 m
        g = w["g"]
        for s, nm in ((-1, "left"), (1, "right")):
            if (g.get(f"cycleway:{nm}") or g.get("cycleway:both") or g.get("cycleway")) != "shared_lane" or w["b"] or w["L"] < 14: continue
            for t in np.arange(min(14, w["L"] / 2), w["L"], 60):
                q, e = w["line"].interpolate(t), w["line"].interpolate(t + .5); l = math.dist(q.coords[0], e.coords[0]) or 1; ux, uz = (e.x - q.x) / l, (e.y - q.y) / l; o = w["half"] / 2
                if not q.within(clear): signs.append(("m_bike", q.x - uz * o * s, q.y + ux * o * s, math.degrees(math.atan2(ux * s, -uz * s))))
    for w in walks:                                      # shared path with a line between feet and wheels
        if w["hw"] == "cycleway" and w["g"].get("segregated") == "yes" and w["g"].get("cycleway") != "crossing" and w["L"] > 12:
            lines.append(("split", LineString(soft(w["p"]))))
    # ---------- stop and give way ----------
    yields = []

    def halt(x, z, ux, uz, w, kind):
        """A line across the lane that arrives, travelling along (ux, uz)."""
        h = w["half"] - .15; a, b = (-h, h) if w["one"] else (.12, h)
        nx, nz = -uz, ux; yields.append((x, z)); lines.append(("stop" if kind == "stop" else "give", LineString([(x + nx * a, z + nz * a), (x + nx * b, z + nz * b)])))
        o = w["half"] + .6; signs.append((kind, x + nx * o - ux * .4, z + nz * o - uz * .4, math.degrees(math.atan2(ux, -uz))))

    for n, x in more_n.items():
        k = tags(x).get("highway")
        if k in ("stop", "give_way") and n in onroad:
            w, i = onroad[n][0]
            if len(onroad[n]) > 1 and i not in (0, len(w["n"]) - 1): continue
            d = tags(x).get("direction", "forward" if i > len(w["n"]) / 2 else "backward"); s = -1 if d == "backward" else 1
            p = w["p"]; a, b = p[max(0, i - 1)], p[min(len(p) - 1, i + 1)]; l = math.dist(a, b) or 1; ux, uz = (b[0] - a[0]) / l * s, (b[1] - a[1]) / l * s
            halt(*p[i], ux, uz, w, "stop" if k == "stop" else "give")
    for q in rings:                                      # way into a roundabout: broken line on the rim, two signs
        if q["service"]: continue
        for n in q["nodes"]:
            for w, i in onroad.get(n, []):
                if w["id"] in inring or i not in (0, len(w["n"]) - 1) or w["hw"] == "service": continue
                ow = w["g"].get("oneway")
                if ow == "yes" and i == 0 or ow == "-1" and i: continue
                l = w["line"] if i == 0 else LineString(list(w["line"].coords)[::-1]); e = q["half"] + .35
                a, b = l.interpolate(e), l.interpolate(e + 1.); m = math.dist(a.coords[0], b.coords[0]) or 1
                if any(math.dist(v, a.coords[0]) < 9 for v in yields):
                    signs.append(("round", a.x, a.y, 0)) if False else None
                    c = min(yields, key=lambda v: math.dist(v, a.coords[0])); k = next((s for s in signs if s[0] == "give" and math.dist(s[1:3], c) < w["half"] + 2), None)
                    if k: signs.append(("round", *k[1:]))
                    continue
                halt(a.x, a.y, (a.x - b.x) / m, (a.y - b.y) / m, w, "give"); signs.append(("round", *signs[-1][1:]))
    for n, (at, l) in joints.items():                    # small street meets main street, not mapped: the broken line is there nearly always
        top = max(w["r"] for w, _, _ in l)
        if top < 2 or any(w["id"] in inring for w, _, _ in l): continue
        for w, i, s in l:
            if w["r"] >= top or w["r"] < 1 or not w["town"] or w["g"].get("lane_markings") == "no" and w["r"] < 1: continue
            ow = w["g"].get("oneway")
            if ow == "yes" and s > 0 or ow == "-1" and s < 0: continue
            p = w["p"][i:] if s > 0 else w["p"][i::-1]; e = max(v["half"] for v, _, _ in l if v["r"] == top) + 1.
            t = LineString(p)
            if t.length < e + 6: continue
            a, b = t.interpolate(e), t.interpolate(e + 1); m = math.dist(a.coords[0], b.coords[0]) or 1
            if any(math.dist(v, a.coords[0]) < 12 for v in yields) or any(v[0] == "stop" and False for v in lines): continue
            halt(a.x, a.y, (a.x - b.x) / m, (a.y - b.y) / m, w, "give")
    # ---------- arrows before junctions, where the map knows the lanes ----------
    for w in ways:
        for key, s in (("turn:lanes", 1), ("turn:lanes:forward", 1), ("turn:lanes:backward", -1)):
            t = w["g"].get(key)
            if not t or w["b"] or w["L"] < 12: continue
            l = w["line"] if s > 0 else LineString(list(w["line"].coords)[::-1]); ls = t.split("|"); a, b = l.interpolate(l.length - 9), l.interpolate(l.length - 8); ux, uz = b.x - a.x, b.y - a.y
            span = w["half"] * (2 if w["one"] else 1); off = -w["half"] if w["one"] else 0
            for k, v in enumerate(ls):
                o = off + span * (k + .5) / len(ls); nm = "m_" + "".join(c for c, q in (("l", "left"), ("s", "through"), ("r", "right")) if q in v)
                if nm != "m_": signs.append((nm, a.x - uz * o, a.y + ux * o, math.degrees(math.atan2(ux, -uz))))
    # ---------- bus stops: yellow box at the kerb ----------
    rt = STRtree([w["line"] for w in ways if w["r"] > 0 and not w["b"]]); rw = [w for w in ways if w["r"] > 0 and not w["b"]]
    for x in D["els"]:
        if x["type"] == "node" and tags(x).get("highway") == "bus_stop":
            p = Point(world(x["lon"], x["lat"])); j = rt.nearest(p); w = rw[j]; l = w["line"]
            if l.distance(p) > 12 or not AREA.contains(p) or w["r"] < 1: continue
            t = l.project(p); a, b = l.interpolate(max(0, t - .5)), l.interpolate(min(l.length, t + .5)); m = math.dist(a.coords[0], b.coords[0]) or 1; ux, uz = (b.x - a.x) / m, (b.y - a.y) / m
            s = 1 if (p.x - a.x) * -uz + (p.y - a.y) * ux > 0 else -1
            if t < 7 or l.length - t < 7: continue
            z = [l.interpolate(t + k * 1.5) for k in range(-4, 5)]; o = w["half"] - 1.25
            lines.append(("bus", LineString([(q.x - uz * s * (o + (.95 if k % 2 else -.95)), q.y + ux * s * (o + (.95 if k % 2 else -.95))) for k, q in enumerate(z)])))
            for side_ in (-1.15, 1.1): lines.append(("busline", LineString([(q.x - uz * s * (o + side_), q.y + ux * s * (o + side_)) for q in (z[0], z[-1])])))
    for n, x in more_n.items():
        k = tags(x); p = world(x["lon"], x["lat"])
        if not AREA.contains(Point(p)): continue
        if k.get("barrier") in ("bollard", "block"): signs.append(("bollard", *p, 0))
        if k.get("highway") == "traffic_signals" and n in onroad:
            w, i = max(onroad[n], key=lambda q: q[0]["r"]); a, b = w["p"][max(0, i - 1)], w["p"][min(len(w["p"]) - 1, i + 1)]; l = math.dist(a, b) or 1; ux, uz = (b[0] - a[0]) / l, (b[1] - a[1]) / l; d = k.get("traffic_signals:direction") or k.get("direction")
            for s in ((1,) if d == "forward" or w["one"] else (-1,) if d == "backward" else (1, -1)):
                o = w["half"] + .5; signs.append(("light", p[0] - uz * s * o, p[1] + ux * s * o, math.degrees(math.atan2(ux * s, -uz * s))))
    print("rings", len(rings), "islands", len(islands), "crossings", Counter(c["k"] for c in zebra), "lines", Counter(k for k, _ in lines), "signs", Counter(s[0] for s in signs), flush=True)
    # ---------- sidewalks as areas, other paths as strokes ----------
    pave, strokes = [], []
    for w in walks:
        if w["b"] or w["g"].get("footway") in ("crossing", "access_aisle") or w["g"].get("cycleway") == "crossing": continue
        l = LineString(soft(w["p"]))
        if w["g"].get("footway") == "sidewalk" or w["g"].get("cycleway") == "sidewalk": pave.append((l, w["w"], w["s"]))
        else: strokes.append((l, w["w"], "t" if w["hw"] == "steps" else w["s"]))
    for w in ways:
        for s in (0, 1):
            if w["walk"][s]:
                k = w["half"] + w["walk"][s] / 2; o = w["line"].offset_curve(k if s else -k)
                if not o.is_empty: pave.append((o, w["walk"][s] + .1, "p" if w["heart"] else "a"))
    kerbed = [w["line"].buffer(w["half"] + 1.2) for w in ways if w["town"] and w["r"] > 1 and not w["b"]] + [q["core"].buffer(q["half"] * 2 + 2) for q in rings if "core" in q]
    # plazas keep their stone where only a service road crosses them
    plaza = [Polygon(D["P"](x)).buffer(0) for x in D["els"] if x["type"] == "way" and tags(x).get("highway") in ("pedestrian", "footway") and tags(x).get("area") == "yes" and len(x["geometry"]) > 3]
    return dict(roads=[(q, w["r"], w["hw"] in TOWN) for q, w in roads], corners=[q for q, _ in corners], disc=[q for q, _ in disc], core=[q["core"] for q in rings if "core" in q], park=park, islands=islands, pave=pave, strokes=strokes, kerbed=kerbed, lines=lines,
                zebra=[(c["a"], c["b"], c["w"], c["k"], c["cyc"], (c["x"], c["z"]), c["d"], c["r"], (1, -1) if not c["way"]["one"] else ((-1,) if c["way"]["g"].get("oneway") == "-1" else (1,))) for c in zebra], signs=signs, centre=centre, plaza=plaza, green=green, built=D["built"],
                centres=[w["line"] for w in ways if w["r"] > 0], heart=D["heart"])


G = None


def near(key, b, geom=lambda q: q[0]):
    t = G["_t"].get(key)
    if t is None: t = G["_t"][key] = STRtree([geom(q) for q in G[key]])
    return [G[key][i] for i in t.query(b, "intersects")]


AB = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"


def txt(v):
    """Whole numbers as text: sign in the lowest bit, five bits a character, 32 = more follows."""
    o = []
    for n in v:
        n = n * 2 if n >= 0 else -n * 2 - 1
        while n > 31: o.append(AB[32 | n & 31]); n >>= 5
        o.append(AB[n])
    return "".join(o)


def enc(c, x0, z0, u=U):
    p = [(round((a - x0) * u), round((b - z0) * u)) for a, b in c]; o = [p[0]]
    for q in p[1:]:
        if q != o[-1]: o.append(q)
    return txt([*o[0], *(v for a, b in zip(o, o[1:]) for v in (b[0] - a[0], b[1] - a[1]))])


def square(k):
    """One 256 m square. The ground around it is worked too, so that edges match."""
    i, j = k % NX, k // NX; x0, z0 = X_MIN + i * CHUNK, Z_MIN + j * CHUNK
    b, cut = box(x0 - 14, z0 - 14, x0 + CHUNK + 14, z0 + CHUNK + 14), box(x0 - 1.5, z0 - 1.5, x0 + CHUNK + 1.5, z0 + CHUNK + 1.5)
    I = lambda q: q
    rd = near("roads", b); plz = unary_union(near("plaza", b, I))
    small = unary_union([q[0] for q in rd if q[1] == 0])
    if not plz.is_empty: small = small.difference(plz)
    R0 = unary_union([small] + [q[0] for q in rd if q[1]] + near("corners", b, I) + near("disc", b, I)).intersection(b)
    core = unary_union(near("core", b, I)); mapped = [q for q in near("islands", b)]
    R0 = R0.buffer(.25, quad_segs=3).buffer(-.25, quad_segs=3)
    parks = near("park", b); lane = unary_union([q for q, l in parks if l] or [Polygon()]); lots = unary_union([q for q, l in parks if not l] or [Polygon()])
    if not lane.is_empty: R0 = unary_union([R0, unary_union([R0, lane]).buffer(2.2, quad_segs=3).buffer(-2.2, quad_segs=3).intersection(lane.buffer(4.3, cap_style="flat", join_style="mitre"))])
    R0 = unary_union([R0, lane, lots.buffer(.6)]).buffer(.45, join_style="mitre").buffer(-.45, join_style="mitre").difference(core)      # strips a hand's breadth off the road join it
    # what the road encloses and nobody uses is a traffic island
    isl, filled = [], []
    houses = G["built"]
    for p in parts(R0):
        for r in p.interiors:
            q = Polygon(r); t = 2 * q.area / q.length
            if q.intersects(core): continue
            if q.area < 1.6 or t < .35: filled.append(q); continue
            c = q.representative_point(); hit = houses[min(max(int(c.y - Z_MIN), 0), H - 1), min(max(int(c.x - X_MIN), 0), W - 1)]
            if q.area < 2600 and t < 5 and not hit and not any(f[0].intersection(q).length > 9 for f in near("strokes", q)) and b.contains(q): isl.append((q, "g" if t > .75 else "p"))
    R0 = unary_union([R0, *filled])
    solid = [(q.intersection(b), s) for q, s in mapped if s in "gp" and not q.intersects(core)]
    zl, cross = [], []
    stuff = unary_union([R0] + [q for q, _ in isl])      # from kerb to kerb, islands included
    for a, e, w, kd, cyc, m, d, rk, ds in near("zebra", b, lambda c: LineString([c[0], c[1]])):
        l = min(parts(LineString([a, e]).intersection(stuff), "LineString"), key=lambda q: q.distance(Point(m)), default=None)
        if l is None or l.length < 2: continue
        cross.append(l.buffer(w / 2, cap_style="flat"))
        if not kd: continue
        if x0 - 8 < m[0] < x0 + CHUNK + 8 and z0 - 8 < m[1] < z0 + CHUNK + 8: zl.append([enc((l.coords[0], l.coords[-1]), x0, z0), round(w * 10), 1 if kd == "z" else 0, int(cyc)])
        if kd == "z" and rk > 1 and x0 <= m[0] < x0 + CHUNK and z0 <= m[1] < z0 + CHUNK:          # blue square sign on the right, for each direction
            for s in ds:
                nx, nz = -d[1] * s, d[0] * s; o = max((q[0] - m[0]) * nx + (q[1] - m[1]) * nz for q in l.coords) + .6
                G["signs"].append(("cross", m[0] + nx * o - d[0] * s * (w / 2 + .3), m[1] + nz * o - d[1] * s * (w / 2 + .3), math.degrees(math.atan2(d[0] * s, -d[1] * s))))
    cross_u = unary_union(cross) if cross else Polygon()
    R = R0.difference(unary_union([q.difference(cross_u) for q, _ in solid] or [Polygon()]))
    if not cross_u.is_empty: R = unary_union([R, cross_u.intersection(unary_union([q for q, _ in isl + solid] or [Polygon()]))])
    # sidewalks, joined to the kerb where hardly a hand's breadth is left
    out = {}
    pv = near("pave", b); W_ = {s: unary_union([q.buffer(w / 2, quad_segs=3) for q, w, t in pv if t == s]).intersection(b) for s in {t for _, _, t in pv}}
    allw = unary_union(list(W_.values())) if W_ else Polygon()
    strip = Polygon()
    if not allw.is_empty:
        gap = unary_union([allw, R]).buffer(1.9, quad_segs=3).buffer(-1.9, quad_segs=3).difference(unary_union([allw, R])).intersection(allw.buffer(2.6))
        add, green = [], []
        for q in parts(gap):
            if q.distance(allw) > .05 or q.distance(R) > .05: continue
            t = 2 * q.area / q.length
            if q.area < 2.5 or t < .45: add.append(q); continue
            pts = [q.representative_point()] + [q.exterior.interpolate(f, normalized=True) for f in np.linspace(0, .95, 16)]
            v = [G["green"](a.x, a.y) for a in pts]; v = [k for k in v if k >= 0]
            (green if v and np.mean(v) > .4 else add).append(q)
        strip = unary_union(green) if green else strip
        main = max(W_, key=lambda s: W_[s].area)
        if add:
            g = unary_union([q.buffer(.25, join_style="mitre") for q in add]).difference(R.buffer(-.5)).intersection(cut).simplify(.2); W_[main] = unary_union([W_[main], g])
            l = [[enc(r.coords[:-1], x0, z0) for r in (q.exterior, *q.interiors)] for q in parts(g) if q.area > .9]
            if l: out["w"] = {main: l}
        allw = unary_union(list(W_.values()))
    # the edge of the asphalt, and what stands along it: 1 raised kerb, 2 kerb level with the road, 0 none
    zone = unary_union([q.intersection(b) for q in near("kerbed", b, I)] + [allw.buffer(.5), lane.buffer(.6), core.buffer(.5)] + [q.buffer(.5) for q, _ in isl + solid])
    low = unary_union([cross_u.buffer(.5), *[q[0].buffer(.35) for q in rd if q[1] == 0]])
    big = unary_union([q[0] for q in rd if q[1]])
    lowz = unary_union([cross_u.buffer(.6), unary_union([q[0].buffer(.35) for q in rd if q[1] == 0]).difference(big.buffer(-.5)), lots.buffer(1).intersection(small.buffer(3))])
    from shapely import prepare, prepared
    zp, lp = prepared.prep(zone), prepared.prep(lowz)
    x1, z1 = x0 + CHUNK + 1.5, z0 + CHUNK + 1.5
    out_r = []
    for q in parts(R.intersection(cut)):
        if q.area < 1: continue
        rs = []
        for r in (q.exterior, *q.interiors):
            c = list(segmentize(r.simplify(.04), 2.5).coords); c = c[::-1] if (r is q.exterior) != r.is_ccw else c          # land always on the right hand
            st = []
            for u, v in zip(c, c[1:]):
                m = Point((u[0] + v[0]) / 2, (u[1] + v[1]) / 2)
                rim = min(abs(m.x - x0 + 1.5), abs(m.x - x1), abs(m.y - z0 + 1.5), abs(m.y - z1)) < .02
                st.append(3 if rim else (2 if lp.contains(m) else 1) if zp.contains(m) else 0)
            f = next((t for t in range(1, len(st)) if st[t] != st[t - 1]), 0); c = c[f:-1] + c[:f + 1]; st = st[f:] + st[:f]
            pts, runs, t = [], [], 0
            while t < len(st):
                e = t
                while e < len(st) and st[e] == st[t]: e += 1
                s = LineString(c[t:e + 1]).simplify(.1 if st[t] == 1 else .2) if e - t > 1 else LineString(c[t:e + 1])
                p = enc(s.coords, x0, z0)
                if len(p) > 2 or not pts:
                    pts.append(list(s.coords)); runs.append(st[t])
                t = e
            # one list of points, one of runs (state, number of edges)
            flat, code = [], []
            for p, s in zip(pts, runs):
                qn = [(round((a - x0) * U), round((bb - z0) * U)) for a, bb in p]; k0 = len(flat)
                for v in qn:
                    if not flat or flat[-1] != v: flat.append(v)
                n = len(flat) - max(k0, 1)
                if n > 0: code += [s, n]
            if len(flat) > 1 and flat[0] == flat[-1]: flat.pop()
            if len(flat) < 3: continue
            rs += [txt([*flat[0], *(v for a, bb in zip(flat, flat[1:]) for v in (bb[0] - a[0], bb[1] - a[1]))]), txt(code)]
        if rs: out_r.append(rs)
    if out_r: out["r"] = out_r
    il = []
    for q, s in mapped + isl:
        if s in "gp" and not q.intersects(core): q = q.difference(cross_u)
        for g in parts(q.intersection(cut).simplify(.06)):
            if g.area > .4: il.append([s, enc(g.exterior.coords[:-1], x0, z0)])
    for g in parts(strip.intersection(cut).simplify(.08)):
        if g.area > 2 and not g.interiors: il.append(["b", enc(g.exterior.coords[:-1], x0, z0)])
    if il: out["i"] = il
    pl = []
    for l, w, s in near("strokes", b) + pv:
        if not plz.is_empty: l = l.difference(plz)
        for q in parts(l.intersection(cut.buffer(3)), "LineString"): pl.append([s, round(w * 10), enc(q.simplify(.22).coords, x0, z0, 10)])
    if pl: out["p"] = pl
    m = defaultdict(list)
    for s, l in near("lines", cut, lambda q: q[1]):
        for q in parts(l.intersection(cut), "LineString") if s in ("dash", "solid", "edge", "split", "bike", "hatch") else [l]:
            if q.length > .4: m[s].append(enc(q.simplify(.08).coords, x0, z0))
    if m: out["m"] = m
    if zl: out["z"] = zl
    inside = lambda x, z: x0 <= x < x0 + CHUNK and z0 <= z < z0 + CHUNK
    s = [[q[0], round((q[1] - x0) * U), round((q[2] - z0) * U), round(q[3]) % 360] for q in G["signs"] if inside(q[1], q[2])]
    if s: out["s"] = s
    s = [[round((x - x0) * U), round((z - z0) * U), round(r * U), k, round(a * U)] for x, z, r, k, a in G["centre"] if inside(x, z)]
    if s: out["c"] = s
    im = Image.new("1", (CHUNK, CHUNK)); d = ImageDraw.Draw(im)
    for q in parts(R.intersection(box(x0, z0, x0 + CHUNK, z0 + CHUNK))):
        d.polygon([(a - x0, bb - z0) for a, bb in q.exterior.coords], fill=1)
        for r in q.interiors: d.polygon([(a - x0, bb - z0) for a, bb in r.coords], fill=0)
    return k, out, np.packbits(np.asarray(im))


def start():
    global G
    import pickle
    G = pickle.load(open(WORK / "streets.pkl", "rb")); G["_t"] = {}
    ph = np.load(WORK / "photo.npy", mmap_mode="r")

    def green(x, z):
        c, r = int(x - X_MIN), int(z - Z_MIN)
        if not (0 <= c < W and 0 <= r < H): return -1
        a, b, e = (int(v) for v in ph[r, c]); l = (a + b + e) / 3
        return -1 if l < 72 else int(b - max(a, e) > 5 or b - (a + e) / 2 > 9)
    G["green"] = green


if __name__ == "__main__":
    import pickle, time
    t0 = time.time()
    if "--squares" not in sys.argv:
        g = build(); g.pop("green"); g.pop("heart")
        pickle.dump(g, open(WORK / "streets.pkl", "wb")); print("read in", round(time.time() - t0), "s", flush=True)
    todo = range(NX * NZ)
    mask = np.zeros((H, W), bool); res = {}
    with Pool(2, start) as p:
        for n, (k, o, m) in enumerate(p.imap_unordered(square, todo, 8), 1):
            if n % 40 == 0: print(f"square {n}/{len(todo)}", flush=True)               # silence means it hangs
            if o: res[k] = o
            i, j = k % NX, k // NX; mask[j * CHUNK:(j + 1) * CHUNK, i * CHUNK:(i + 1) * CHUNK] = np.unpackbits(m).reshape(CHUNK, CHUNK)
    np.save(WORK / "road_mask.npy", mask)
    s = json.dumps({"u": U, "q": {k: res[k] for k in sorted(res)}}, separators=(",", ":"))
    (OUT / "streets.json").write_text(s, encoding="utf-8")
    size = Counter()
    for o in res.values():
        for k, v in o.items(): size[k] += len(json.dumps(v, separators=(",", ":")))
    print("streets.json", len(s) // 1024, "KB, gz", len(gzip.compress(s.encode())) // 1024, "KB", {k: v // 1024 for k, v in size.items()}, "in", round(time.time() - t0), "s")
