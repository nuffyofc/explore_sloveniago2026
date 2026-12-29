"""Laser scan of March 2025 (CLSS, open data) -> 0.5 m rasters per 1 km tile. Leaves were off, so near infrared tells evergreen from bare crowns."""
import sys
import time
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from common import WORK, E_MIN, E_MAX, N_MIN, N_MAX

URL = "https://open-lidar-data.s3.eu-central-1.amazonaws.com/data/SI/GURS/CLSS_2025/copc/GKOT_{}_{}.copc.laz"
S = 2000


def tile(en):
    e, n = en
    out = WORK / f"scan25_{e}_{n}.npz"
    if out.exists():
        return f"{e}_{n} cached"
    import laspy
    import requests
    url, t = URL.format(e, n), time.time()
    if requests.head(url, timeout=20).status_code != 200:
        return f"{e}_{n} not published"
    for k in range(4):
        try:
            p = laspy.CopcReader.open(url).query(resolution=0.5)
            break
        except Exception as x:
            print(e, n, "again", repr(x)[:100], flush=True)
    cls = np.asarray(p.classification)
    c, r = np.floor((np.asarray(p.x) - e * 1000) * 2).astype(int), np.floor(((n + 1) * 1000 - np.asarray(p.y)) * 2).astype(int)
    z, nir, red = np.asarray(p.z, np.float32), np.asarray(p.nir, np.float32), np.asarray(p.red, np.float32)
    ok = (c >= 0) & (c < S) & (r >= 0) & (r < S)
    i = r * S + c

    def mean(sel, v):
        with np.errstate(invalid="ignore", divide="ignore"):
            return (np.bincount(i[sel], v[sel], S * S) / np.bincount(i[sel], minlength=S * S)).reshape(S, S).astype(np.float32)

    def top(sel):
        a = np.full(S * S, -np.inf, np.float32)
        np.maximum.at(a, i[sel], z[sel])
        a[np.isinf(a)] = np.nan
        return a.reshape(S, S)

    def count(sel):
        return np.minimum(np.bincount(i[sel], minlength=S * S), 255).reshape(S, S).astype(np.uint8)

    veg = ok & (cls >= 3) & (cls <= 5)
    np.savez_compressed(out, ground=mean(ok & (cls == 2), z), roof=top(ok & (cls == 6)), veg=top(veg), n4=count(ok & (cls == 4)), n5=count(ok & (cls == 5)),
                        ndvi=mean(veg, (nir - red) / (nir + red + 1)).astype(np.float16))
    return f"{e}_{n} {len(z)} points {time.time() - t:.0f} s"


if __name__ == "__main__":
    tiles = [(e, n) for e in range(E_MIN // 1000, E_MAX // 1000 + 1) for n in range(N_MIN // 1000, N_MAX // 1000 + 1)]
    tiles.sort(key=lambda q: abs(q[0] - 395) + abs(q[1] - 91))                   # the centre first
    with ProcessPoolExecutor(2) as ex:
        for m in ex.map(tile, tiles):
            print(m, flush=True)
