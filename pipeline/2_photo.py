"""Aerial photos -> one 1 m/pixel image on the national grid, worked square by square so it fits in little memory.
Slovenian side: DOF025. Italian side: the national geoportal's orthophoto, toned to match along the border. Tiles are cached."""
import io
import math
import threading
from concurrent.futures import ThreadPoolExecutor
import numpy as np
import requests
from PIL import Image
from pyproj import Transformer
from scipy import ndimage
from common import CHUNK, E_MAX, E_MIN, N_MAX, N_MIN, NX, NZ, RAW, WORK, to_mercator

Z = 17
URL = "https://gis.level2.si/geoserver/gwc/service/tms/1.0.0/level2%3ADOF025_latest@EPSG%3A3857@jpeg/{}/{}/{}.jpeg"
ITALY = "http://wms.pcn.minambiente.it/ogc?map=/ms_ogc/WMS_v1.3/raster/ortofoto_colore_12.map&service=WMS&version=1.1.1&request=GetMap&layers=OI.ORTOIMMAGINI.2012.33&styles=&srs=EPSG:32633&bbox={},{},{},{}&width=512&height=512&format=image/jpeg"
HALF = math.pi * 6378137
SIZE = 2 * HALF / 2**Z
cache = RAW / "photo"
cache.mkdir(exist_ok=True)
utm = Transformer.from_crs(3794, 32633, always_xy=True)
web = requests.Session()


locks = [threading.Lock() for _ in range(64)]


def fetch(f, url):
    with locks[hash(f.name) % 64]:                       # neighbours share tiles: one worker at a time per tile
        return fetch_one(f, url)


def fetch_one(f, url):
    if not f.exists():
        for _ in range(3):
            try:
                r = web.get(url, timeout=40)
                if r.status_code == 200 and "image" in r.headers.get("content-type", ""):
                    part = f.with_suffix(f".{threading.get_ident()}")     # whole files only: two workers may want the same tile
                    part.write_bytes(r.content)
                    part.replace(f)
                    break
                if r.status_code == 404:
                    return None
            except (requests.RequestException, PermissionError):
                pass
        else:
            return None
    return np.asarray(Image.open(io.BytesIO(f.read_bytes())).convert("RGB"))


def patch(x, y, size, get):
    """Colours at pixel positions x, y of a tiled picture."""
    x0, x1, y0, y1 = int(x.min() // size), int(x.max() // size), int(y.min() // size), int(y.max() // size)
    big = np.full(((y1 - y0 + 1) * size, (x1 - x0 + 1) * size, 3), 255, np.uint8)
    for a in range(x0, x1 + 1):
        for b in range(y0, y1 + 1):
            im = get(a, b)
            if im is not None:
                big[(b - y0) * size:(b - y0 + 1) * size, (a - x0) * size:(a - x0 + 1) * size] = im
    return np.stack([ndimage.map_coordinates(big[..., k], [y - y0 * size - .5, x - x0 * size - .5], order=1, mode="nearest") for k in range(3)], -1)


def square(ij):
    i, j = ij
    e, n = np.meshgrid(E_MIN + i * CHUNK + .5 + np.arange(CHUNK), N_MAX - j * CHUNK - .5 - np.arange(CHUNK))
    mx, my = to_mercator(e, n)
    a = patch((mx + HALF) / SIZE * 256, (HALF - my) / SIZE * 256, 256, lambda x, y: fetch(cache / f"{x}_{y}.jpg", URL.format(Z, x, 2**Z - 1 - y)))
    empty = (a > 250).all(-1) | (a < 4).all(-1)
    b = None
    if empty.mean() > .002:
        ux, uy = utm.transform(e, n)
        b = patch(ux, 6e6 - uy, 512, lambda x, y: fetch(cache / f"it_{x}_{y}.jpg", ITALY.format(x * 512, 6000000 - (y + 1) * 512, (x + 1) * 512, 6000000 - y * 512)))
    return i, j, a, b


if __name__ == "__main__":
    H, W = N_MAX - N_MIN, E_MAX - E_MIN
    out = np.lib.format.open_memmap(WORK / "photo.npy", "w+", np.uint8, (H, W, 3))
    ita = np.lib.format.open_memmap(WORK / "photo_it.npy", "w+", np.uint8, (H, W, 3))
    lost = 0
    with ThreadPoolExecutor(6) as ex:
        for k, (i, j, a, b) in enumerate(ex.map(square, [(i, j) for j in range(NZ) for i in range(NX)])):
            s = np.s_[j * CHUNK:(j + 1) * CHUNK, i * CHUNK:(i + 1) * CHUNK]
            out[s] = a
            if b is not None:
                ita[s] = b
                lost += int((b > 252).all(-1).sum())
            if k % 95 == 0:
                print(k, "of", NX * NZ, flush=True)
    # which source to use where: large blank areas only, so white roofs stay
    blank = ndimage.binary_opening((out[::2, ::2] > 250).all(-1) | (out[::2, ::2] < 4).all(-1), iterations=2)
    lab, _ = ndimage.label(blank)
    big = np.bincount(lab.ravel()); big[0] = 0
    blank = ndimage.binary_dilation(big[lab] > 5000, iterations=4)
    seam = ndimage.binary_dilation(blank, iterations=60) & ~ndimage.binary_dilation(blank, iterations=4) & ita[::2, ::2].any(-1)
    gain = []
    for c in range(3):                                   # same average and contrast where both pictures show the same ground
        p, q = out[::2, ::2, c][seam].astype(float), ita[::2, ::2, c][seam].astype(float)
        gain.append((p.std() / max(q.std(), 1), p.mean(), q.mean()))
    print("Italian side", f"{blank.mean():.0%}", "tone", [[round(v, 2) for v in g] for g in gain], "white left", lost, flush=True)
    soft = ndimage.gaussian_filter(blank.astype(np.float32), 5)
    soft = np.clip(np.where(blank, np.maximum(soft, 1), soft * 2), 0, 1)
    for r in range(0, H, 512):
        rows = np.minimum(np.arange(r, min(r + 512, H)) // 2, soft.shape[0] - 1)
        w = soft[rows][:, np.minimum(np.arange(W) // 2, soft.shape[1] - 1)][..., None]
        if w.max() == 0:
            continue
        t = ita[r:r + 512].astype(np.float32)
        ok = t.any(-1, keepdims=True)
        t = np.stack([(t[..., c] - gain[c][2]) * min(1.2, max(.92, gain[c][0])) + gain[c][1] for c in range(3)], -1)
        out[r:r + 512] = np.where(ok, out[r:r + 512] * (1 - w) + np.clip(t, 0, 255) * w, out[r:r + 512])
    out.flush()
    Image.fromarray(np.asarray(out[::6, ::6])).save(WORK / "photo_small.jpg", quality=85)
    print("black", float((out[::4, ::4].sum(-1) == 0).mean()), "white", float((out[::4, ::4] > 250).all(-1).mean()))
