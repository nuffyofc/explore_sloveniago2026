"""Street map data for the whole grid, added to what is already there (same id = same thing, so nothing doubles)."""
import json
import requests
from pyproj import Transformer
from common import E_MAX, E_MIN, N_MAX, N_MIN, RAW

back = Transformer.from_crs(3794, 4326, always_xy=True)
c = [back.transform(e, n) for e in (E_MIN - 60, E_MAX + 60) for n in (N_MIN - 60, N_MAX + 60)]
w, e, s, n = min(q[0] for q in c), max(q[0] for q in c), min(q[1] for q in c), max(q[1] for q in c)
B = f"{s:.5f},{w:.5f},{n:.5f},{e:.5f}"
PARTS = [f'nwr["building"]({B});', f'way["highway"]({B});way["railway"="rail"]({B});way["barrier"="wall"]({B});',
         f'nwr["natural"="water"]({B});nwr["amenity"]({B});nwr["leisure"]({B});nwr["shop"]({B});nwr["tourism"]({B});nwr["office"]({B});nwr["historic"]({B});node["highway"="bus_stop"]({B});relation["highway"="pedestrian"]({B});nwr["landuse"]({B});nwr["natural"="wood"]({B});',
         f'relation["route"="bus"]({B});']
f = RAW / "osm.json"
old = json.load(open(f, encoding="utf-8"))
have = {(x["type"], x["id"]): x for x in old["elements"]}
print("before", len(have), "area", B, flush=True)
for q in PARTS:
    for host in ("https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter", "https://overpass-api.de/api/interpreter"):
        try:
            r = requests.post(host, data={"data": f"[out:json][timeout:170];({q});out geom;"}, headers={"User-Agent": "city-map-builder/1.0"}, timeout=200)
            r.raise_for_status()
            got = r.json()["elements"]
            break
        except Exception as x:
            print(host, repr(x)[:160], flush=True)
    else:
        raise SystemExit("no answer for: " + q[:80])
    for x in got:
        have.setdefault((x["type"], x["id"]), x)
    print(q[:40], len(got), "total", len(have), flush=True)
old["elements"] = list(have.values())
f.write_text(json.dumps(old, ensure_ascii=False), encoding="utf-8")
