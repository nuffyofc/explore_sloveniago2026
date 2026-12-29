"""data/looks/*.json (what people saw on street photos) -> public/data/looks.json, short rows the app matches by a point inside each footprint.
Prints entries that hit no building or several unrelated ones. Run again after 3_city.py: nothing here depends on building numbers."""
import json
import re
from collections import Counter
from shapely import STRtree
from shapely.geometry import Point, Polygon
from common import ROOT, OUT

LISTS = {"type": "block tower house villa row palazzo old office glass hall school church farm", "roof": "flat gable hip shed", "ground": "shops arcade plain garage glass stone",
         "balcony": "none loggia row single corner", "shutters": "none brown green grey white roller", "win": "square tall strip small"}   # same order as src/looks.ts
LISTS = {k: v.split() for k, v in LISTS.items()}
city = json.load(open(OUT / "city.json", encoding="utf-8"))["buildings"]
ring = lambda p: [(p[i] / 10, p[i + 1] / 10) for i in range(0, len(p), 2)]
shapes = [Polygon(ring(b["p"]), [ring(h) for h in b.get("h", [])]).buffer(0) for b in city]
tree = STRtree(shapes)
rows, bad, taken = {}, [], {}
for f in sorted(q for q in (ROOT / "data" / "looks").glob("*.json") if q.stem != "gorizia_houses"):       # that one only holds cuts for 3_city.py, no colours
    try:
        entries = json.load(open(f, encoding="utf-8"))
    except json.JSONDecodeError as e:
        bad.append(f"{f.stem}: not readable ({e})")
        continue
    for n, e in enumerate(entries):
        name = f"{f.stem}[{n}] at {e.get('at')} {e.get('note', '')[:40]}"
        try:
            x, z = map(float, e["at"])
        except (KeyError, TypeError, ValueError):
            bad.append(f"{name}: no point")
            continue
        p = Point(x, z)
        under = [int(i) for i in tree.query(p, predicate="within")]
        hits = [i for i in under if city[i]["k"] != 6]
        if not hits:
            i = int(tree.nearest(p))
            bad.append(f"{name}: " + ("only a canopy there" if under else f"in no building (nearest {shapes[i].distance(p):.1f} m)"))
            continue
        big = max(hits, key=lambda i: shapes[i].area)
        if any(shapes[i].intersection(shapes[big]).area < .8 * shapes[i].area for i in hits):       # a tower on its own base is one building, two neighbours are not
            bad.append(f"{name}: in {len(hits)} buildings")
        q = shapes[min(hits, key=lambda i: shapes[i].area)].representative_point()
        if shapes[big].exterior.distance(p) < .6:
            x, z = q.x, q.y                                  # a point on the edge would slip out after rounding
        code = []
        for k, l in LISTS.items():
            v = e.get(k)
            if v and v not in l:
                bad.append(f"{name}: {k} = {v}")
            code.append(l.index(v) + 1 if v in l else 0)
        col = lambda k: e[k][1:].lower() if re.fullmatch(r"#[0-9a-fA-F]{6}", e.get(k) or "") else ""
        t, roof, ground, balcony, shutters, win = code
        fl = e.get("floors")
        key = tuple(sorted(hits))
        if key in taken:
            bad.append(f"{name}: same building as {taken[key]}, the later one counts")
        taken[key] = name
        rows[key] = [round(x, 1), round(z, 1), t, col("wall"), col("accent"), roof, col("roofc"), int(fl) if fl else 0, ground, balcony, shutters, win]
json.dump(list(rows.values()), open(OUT / "looks.json", "w"), separators=(",", ":"))
print(f"{len(rows)} buildings, {(OUT / 'looks.json').stat().st_size / 1024:.0f} KB;", dict(Counter(LISTS["type"][r[2] - 1] if r[2] else "?" for r in rows.values())))
print(f"{len(bad)} remarks:", *bad, sep="\n  ")
