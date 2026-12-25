"""The land round the city, 36 km across: coarse heights and a small colour picture, so the view ends in hills and not at an edge."""
import io
import math
from concurrent.futures import ThreadPoolExecutor
import numpy as np
import requests
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates
from common import E0, N0, OUT, RAW, to_mercator

HALF = math.pi * 6378137
SPAN, N, PIC = 18000, 181, 1024
PHOTO = "https://gis.level2.si/geoserver/gwc/service/tms/1.0.0/level2%3ADOF025_latest@EPSG%3A3857@jpeg/{}/{}/{}.jpeg"
LAND = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{}/{}/{}.png"
cache = RAW / "horizon"
cache.mkdir(exist_ok=True)


def sample(kind, zoom, n):
    e = np.linspace(E0 - SPAN, E0 + SPAN, n)
    g = np.meshgrid(e, np.linspace(N0 + SPAN, N0 - SPAN, n))
    mx, my = to_mercator(*g)
    size = 2 * HALF / 2**zoom
    px, py = (mx + HALF) / size, (HALF - my) / size
    x0, x1, y0, y1 = int(px.min()), int(px.max()), int(py.min()), int(py.max())
    big = np.zeros(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256, 3), np.float32)

    def one(t):
        x, y = t
        f = cache / f"{kind}_{zoom}_{x}_{y}"
        if not f.exists():
            r = requests.get(LAND.format(zoom, x, y) if kind == "land" else PHOTO.format(zoom, x, 2**zoom - 1 - y), timeout=40)
            if r.status_code != 200 or "image" not in r.headers.get("content-type", ""):
                return
            f.write_bytes(r.content)
        big[(y - y0) * 256:(y - y0 + 1) * 256, (x - x0) * 256:(x - x0 + 1) * 256] = np.asarray(Image.open(io.BytesIO(f.read_bytes())).convert("RGB"))
    with ThreadPoolExecutor(6) as ex:
        list(ex.map(one, [(x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]))
    if kind == "land":
        big = (big[..., 0] * 256 + big[..., 1] + big[..., 2] / 256 - 32768)[..., None]
    at = [(py - y0) * 256 - .5, (px - x0) * 256 - .5]
    return np.stack([map_coordinates(big[..., k], at, order=1, mode="nearest") for k in range(big.shape[2])], -1)


h = sample("land", 11, N)[..., 0]
np.clip(h * 10, 0, 65535).astype("<u2").tofile(OUT / "far.bin")
pic = sample("photo", 13, PIC)
H = np.asarray(Image.fromarray(h).resize((PIC, PIC), Image.BILINEAR))
rng = np.random.default_rng(4)
noise = sum(gaussian_filter(rng.standard_normal((PIC, PIC)), s) * s * w for s, w in [(1.2, .6), (4, .8), (14, .9)])
noise = np.clip(noise * .5 + .5, 0, 1)[..., None]
gy, gx = np.gradient(H, 2 * SPAN / PIC)
steep = np.clip((np.hypot(gx, gy) - .08) / .2, 0, 1)[..., None]
field = np.array([112, 118, 78]) * (1 - noise) + np.array([84, 104, 62]) * noise   # where there is no photo: fields below, woods on the slopes
wood = np.array([44, 62, 36]) * (.8 + .4 * noise)
made = field * (1 - np.maximum(steep, noise > .72)) + wood * np.maximum(steep, noise > .72)
have = gaussian_filter(((pic.sum(-1) > 20) & (pic.min(-1) < 250)).astype(np.float32), 3)[..., None]
have = np.clip((have - .5) * 3, 0, 1)
out = pic * have + made * (1 - have)
Image.fromarray(np.clip(out, 0, 255).astype(np.uint8)).save(OUT / "far.jpg", quality=72)
print("heights", h.min(), h.max(), "photo share", float(have.mean()))
