"""The Mini Skyline model of Gorizia, Sempeter and Vrtojba -> ground heights and building blocks on our grid.
Its place comes from its own bounding box, its height scale from the laser scan where both exist. Usage: 1b_model.py model.glb"""
import json
import struct
import sys
import numpy as np
from scipy import ndimage
from common import E_MIN, N_MAX, NX, NZ, CHUNK, WORK, X_MIN, Z_MIN, world

BBOX = 13.59479043441479, 45.90405193676273, 13.654446636847865, 45.95945412362801   # from miniskylines_sources.json
f = open(sys.argv[1], "rb"); f.read(12)
n, _ = struct.unpack("<I4s", f.read(8)); g = json.loads(f.read(n)); f.read(8); start = f.tell()


def acc(i):
    a = g["accessors"][i]; b = g["bufferViews"][a["bufferView"]]; k = 3 if a["type"] == "VEC3" else 1
    f.seek(start + b.get("byteOffset", 0) + a.get("byteOffset", 0))
    return np.frombuffer(f.read(a["count"] * k * (4 if a["componentType"] != 5123 else 2)), {5126: "<f4", 5125: "<u4", 5123: "<u2"}[a["componentType"]]).reshape(-1, k)


def mesh(name):
    p = next(g["meshes"][q["mesh"]] for q in g["nodes"] if q.get("name") == name)["primitives"][0]
    return acc(p["attributes"]["POSITION"]), acc(p["indices"]).reshape(-1, 3).astype(np.int64)


nw, ne, sw = (np.array(world(*q)) for q in ((BBOX[0], BBOX[3]), (BBOX[2], BBOX[3]), (BBOX[0], BBOX[1])))
HX, HZ = .0599435, .08


def place(v):
    """Model units -> world x, z; height stays in model units."""
    u, w = v[:, 0] / HX / 2 + .5, v[:, 2] / HZ / 2 + .5
    q = nw + u[:, None] * (ne - nw) + w[:, None] * (sw - nw)
    return q[:, 0], q[:, 1], v[:, 1]


CELL = 4
C, R = NX * CHUNK // CELL, NZ * CHUNK // CELL


def top(names):
    """Highest upward surface per 4 m cell, sampled densely over every triangle."""
    out = np.full(C * R, -1, np.float32)
    for name in names:
        v, t = mesh(name)
        x, z, y = place(v)
        up = (x[t[:, 1]] - x[t[:, 0]]) * (z[t[:, 2]] - z[t[:, 0]]) - (z[t[:, 1]] - z[t[:, 0]]) * (x[t[:, 2]] - x[t[:, 0]])
        t = t[np.abs(up) > 1e-3]
        size = np.maximum.reduce([np.hypot(x[t[:, a]] - x[t[:, b]], z[t[:, a]] - z[t[:, b]]) for a, b in ((0, 1), (1, 2), (2, 0))])
        for lo, hi, k in ((0, 4, 2), (4, 16, 6), (16, 60, 20), (60, 260, 80), (260, 9e9, 300)):
            s = t[(size >= lo) & (size < hi)]
            for i in range(k + 1):
                for j in range(k + 1 - i):
                    a, b = i / k, j / k; c = 1 - a - b
                    for p in range(0, len(s), 400000):
                        q = s[p:p + 400000]
                        px, pz, py = (a * w[q[:, 0]] + b * w[q[:, 1]] + c * w[q[:, 2]] for w in (x, z, y))
                        cc, rr = np.floor((px - X_MIN) / CELL).astype(int), np.floor((pz - Z_MIN) / CELL).astype(int)
                        ok = (cc >= 0) & (rr >= 0) & (cc < C) & (rr < R)
                        np.maximum.at(out, rr[ok] * C + cc[ok], py[ok].astype(np.float32))
        print(name, len(t), flush=True)
    return out.reshape(R, C)


land = top([q["name"] for q in g["nodes"] if q.get("name", "").startswith(("Land", "Terrain", "Urban", "Parks", "Water", "Roads", "Railways", "Paths", "Runways", "Raceways"))])
roofs = top(["Buildings"])
# laser scan ground on the same cells
scan = np.full((R, C), np.nan, np.float32)
for p in WORK.glob("lidar_*_*.npz"):
    e, m = map(int, p.stem.split("_")[1:])
    a = np.load(p)["ground"]
    c0, r0 = (e * 1000 - E_MIN), (N_MAX - (m + 1) * 1000)
    rr, cc = np.nonzero(~np.isnan(a[::4, ::4]))
    c, r = (cc * 4 + c0) // CELL, (rr * 4 + r0) // CELL
    ok = (c >= 0) & (r >= 0) & (c < C) & (r < R)
    scan[r[ok], c[ok]] = a[::4, ::4][rr[ok], cc[ok]]
both = ~np.isnan(scan) & (land > 0) & (roofs < 0)
x, y = land[both].astype(float), scan[both].astype(float)
for _ in range(4):
    k, b = np.polyfit(x, y, 1); d = np.abs(k * x + b - y); keep = d < max(1.5, 2.5 * np.median(d)); x, y = x[keep], y[keep]
flat = 6160.45 / .16
print(f"cells in both {both.sum()}, metres per unit up {k:.0f} against {flat:.0f} across (heights drawn x{flat / k:.2f}), sea offset {b:.2f}, middle error {np.median(d):.2f} m, 90% within {np.percentile(d, 90):.2f} m")
# does the place fit? slide the model over the scan and see where it fits best
best = min((float(np.nanmedian(np.abs(np.roll(land, (dz, dx), (0, 1))[200:-200:3, 200:-200:3] * k + b - scan[200:-200:3, 200:-200:3])[(np.roll(land, (dz, dx), (0, 1))[200:-200:3, 200:-200:3] > 0) & (scan[200:-200:3, 200:-200:3] > 75)])), dx * CELL, dz * CELL) for dx in range(-4, 5) for dz in range(-4, 5))
print("best fit when moved by (m)", best)
np.savez_compressed(WORK / "model.npz", land=np.where(land > 0, land * k + b, np.nan).astype(np.float32), roofs=np.where(roofs > 0, roofs * k + b, np.nan).astype(np.float32), scale=[k, b])
v, t = mesh("Buildings")
x, z, y = place(v)
flat_ = np.abs((x[t[:, 1]] - x[t[:, 0]]) * (z[t[:, 2]] - z[t[:, 0]]) - (z[t[:, 1]] - z[t[:, 0]]) * (x[t[:, 2]] - x[t[:, 0]])) > .05
t = t[flat_ & (np.ptp(y[t], axis=1) < 1e-4)]
np.save(WORK / "model_roofs.npy", np.stack([x[t] - X_MIN, z[t] - Z_MIN], -1).astype(np.float32))
print("roof pieces", len(t))
