"""Reference pictures from public pages, for modelling by eye only (never shipped with the app)."""
import hashlib, io, json, re, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urljoin
import requests
from PIL import Image
out = Path("data/ref/inside"); UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"}
def page(a):
    tag, url = a.split("=", 1)
    try: h = requests.get(url, headers=UA, timeout=20)
    except Exception as e: return tag, url, repr(e)[:80]
    if h.status_code != 200: return tag, url, h.status_code
    u = {urljoin(url, m.replace("&amp;", "&")) for m in re.findall(r'(?:src|href|data-src|content|data-lazy-src)="([^"]+?\.(?:jpe?g|png|webp)[^"]*)"', h.text, re.I)} | {urljoin(url, x.strip().split(" ")[0]) for m in re.findall(r'srcset="([^"]+)"', h.text) for x in m.split(",")[-1:]} | {urljoin(url, m) for m in re.findall(r'url\([\'"]?([^\'")]+\.(?:jpe?g|webp))', h.text, re.I)}
    n = 0
    for q in list(u)[:45]:
        try:
            r = requests.get(q, headers=UA, timeout=20); im = Image.open(io.BytesIO(r.content)).convert("RGB")
            if min(im.size) < 230: continue
            im.thumbnail((1400, 1400)); im.save(out / f"{tag}_{hashlib.md5(q.encode()).hexdigest()[:7]}.jpg", quality=88); n += 1
        except Exception: pass
    return tag, url, f"{n} of {len(u)}"
with ThreadPoolExecutor(6) as ex:
    for r in ex.map(page, sys.argv[1:]): print(*r)
for tag in sorted({f.name.split("_")[0] for f in out.glob("[a-z]*_*.jpg")}):
    L = sorted(out.glob(tag + "_*.jpg"))[:20]; W = Image.new("RGB", (5 * 340, ((len(L) + 4) // 5) * 240))
    for i, f in enumerate(L):
        im = Image.open(f); im.thumbnail((336, 236)); W.paste(im, (i % 5 * 340, i // 5 * 240))
    W.save(out / f"sheet-{tag}.jpg"); print(tag, len(L))
