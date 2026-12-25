"""Which stop of the open timetable service (api.beta.brezavta.si) belongs to which bus stop in the game: the nearest one within 70 m."""
import json, math, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
from common import OUT

with urllib.request.urlopen("https://api.beta.brezavta.si/stops/", timeout=60) as r:
    known = [q for q in json.load(r) if q["type"] == "BUS"]
ids = []
for s in json.load(open(OUT / "city.json", encoding="utf-8"))["stops"]:
    if not s["n"]:
        continue
    far, best = min((math.hypot((q["lat"] - s["lat"]) * 111200, (q["lon"] - s["lon"]) * 77400), q["gtfs_id"]) for q in known)
    ids.append(best if far < 70 else 0)
(OUT / "bus.json").write_text(json.dumps(ids, separators=(",", ":")), encoding="utf-8")
print(sum(map(bool, ids)), "of", len(ids), "stops have a timetable")

# ---------- the town lines themselves: the shape each bus drives, and where it stops ----------
from collections import defaultdict
from common import NX, NZ, CHUNK, X_MIN, Z_MIN, world

API, DAY = "https://api.beta.brezavta.si", "20261228"  # an ordinary Monday


def get(path):
    with urllib.request.urlopen(API + path, timeout=60) as r:
        return json.load(r)


def arrivals(i):
    for _ in range(3):  # the service sometimes answers with an error for a single stop
        try:
            return get(f"/stops/{i}/arrivals?date={DAY}")
        except OSError:
            time.sleep(1)
    print("no answer for stop", i)
    return []


trips = defaultdict(set)
with ThreadPoolExecutor(3) as pool:
    for found in pool.map(arrivals, sorted({i for i in ids if i})):
        for a in found:
            if a["agency_id"].startswith("MONG"):
                trips[a["pattern_id"]].add(a["trip_id"])
if not trips:
    raise SystemExit("no trips at all, lines.json left as it was")
inside = lambda x, z: X_MIN + 30 < x < X_MIN + NX * CHUNK - 30 and Z_MIN + 30 < z < Z_MIN + NZ * CHUNK - 30
lines = []
for pattern, group in sorted(trips.items()):
    trip = get(f"/trips/{sorted(group)[0]}?date={DAY}")
    pts, best = [], []
    for lon, lat in get(f"/trips/{sorted(group)[0]}/geometry")["coordinates"]:
        x, z = world(lon, lat)
        if inside(x, z):
            if not pts or math.hypot(x - pts[-1][0], z - pts[-1][1]) > 1.5:
                pts.append((x, z))
        else:
            best, pts = max(best, pts, key=len), []
    pts = max(best, pts, key=len)  # the longest stretch inside the map
    if len(pts) < 20:
        continue
    d = [0]
    for a, b in zip(pts, pts[1:]):
        d.append(d[-1] + math.dist(a, b))
    stops, at = [], 0
    for s in trip["stop_times"]:
        x, z = world(s["stop"]["lon"], s["stop"]["lat"])
        near = min(range(at, len(pts)), key=lambda k: math.dist(pts[k], (x, z)))
        if math.dist(pts[near], (x, z)) < 40:
            at = near
            stops.append(round(d[near]))
    lines.append({"n": trip["route_short_name"], "to": trip["trip_headsign"].split(" - ")[-1], "trips": len(group), "p": [round(v * 10) for q in pts for v in q], "s": stops})
    print(lines[-1]["n"], trip["trip_headsign"], len(pts), "points", round(d[-1]), "m", len(stops), "stops", len(group), "trips")
(OUT / "lines.json").write_text(json.dumps(lines, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
