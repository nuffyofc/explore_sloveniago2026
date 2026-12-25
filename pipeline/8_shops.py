"""Every mapped business with a street front: what it is, its name, and where."""
import json
from collections import Counter
from common import OUT, RAW, X_MIN, Z_MIN, NX, NZ, CHUNK, world

KIND = {
    "amenity": {"cafe": "cafe", "ice_cream": "cafe", "bar": "bar", "pub": "bar", "restaurant": "restaurant", "fast_food": "restaurant", "pharmacy": "pharmacy", "bank": "bank", "post_office": "bank"},
    "tourism": {"gallery": "books"},
    "office": {k: "office" for k in ("insurance", "travel_agent", "estate_agent")},
    "shop": {"bakery": "bakery", "pastry": "bakery", "confectionery": "bakery", "clothes": "clothes", "boutique": "clothes", "fashion": "clothes", "fabric": "clothes", "shoes": "shoes", "bag": "shoes", "leather": "shoes", "optician": "optician", "hairdresser": "hair", "beauty": "hair",
             "massage": "hair", "supermarket": "market", "convenience": "market", "greengrocer": "market", "variety_store": "market", "chemist": "pharmacy", "medical_supply": "pharmacy", "cosmetics": "pharmacy", "perfumery": "pharmacy", "herbalist": "pharmacy",
             "books": "books", "stationery": "books", "toys": "books", "gift": "books", "copyshop": "books", "printing": "books", "kiosk": "books", "newsagent": "books", "tobacco": "books", "travel_agency": "office", "computer": "tech", "electronics": "tech", "mobile_phone": "tech", "telecommunication": "tech",
             "bicycle": "bike", "sports": "bike", "outdoor": "bike", "motorcycle": "bike", "motorcycle_repair": "bike", "jewelry": "jewel", "watches": "jewel", "wine": "wine", "alcohol": "wine", "beverages": "wine", "butcher": "butcher", "cheese": "butcher", "deli": "butcher", "seafood": "butcher",
             "hardware": "tools", "doityourself": "tools", "paint": "tools", "electrical": "tools", "car_parts": "tools", "furniture": "office", "florist": "market", "laundry": "office", "dry_cleaning": "office", "pet": "market", "agrarian": "tools", "garden_centre": "tools"},
}
rows = [["restaurant", "Restavracija Eda", -159.0, -24.0], ["cafe", "Bon Vivant", -183.0, 6.0]]  # from edarestavracija.si, missing on the map
for e in json.load(open(RAW / "osm.json", encoding="utf-8"))["elements"]:
    t = e.get("tags", {})
    kind = next((KIND[k][t[k]] for k in ("shop", "amenity", "tourism", "office") if k in t and t[k] in KIND[k]), None)
    if not kind or not t.get("name") or t.get("level", "0") not in ("0", "0;1", "-1;0", "0-1"):
        continue
    if "lat" in e:
        la, lo = e["lat"], e["lon"]
    elif "bounds" in e:
        b = e["bounds"]
        la, lo = (b["minlat"] + b["maxlat"]) / 2, (b["minlon"] + b["maxlon"]) / 2
    else:
        continue
    x, z = world(lo, la)
    if X_MIN < x < X_MIN + NX * CHUNK and Z_MIN < z < Z_MIN + NZ * CHUNK:
        name = t["name"].split(" - ")[0].strip()
        if any(r[1] == name and abs(r[2] - x) + abs(r[3] - z) < 40 for r in rows):    # mapped twice, as a point and as a building
            continue
        rows.append([kind, name, round(x, 1), round(z, 1)])
(OUT / "shops.json").write_text(json.dumps(rows, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print(len(rows), Counter(r[0] for r in rows))
