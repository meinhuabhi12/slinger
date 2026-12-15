# gameplay 64: pixel half of map-fairness.mjs: enemy body brightness / contrast from side A vs side B.
# python3 -I tools/tests/map-fairness-px.py  (reads release/MAP_FAIRNESS.json and the screenshots it lists)
import json
from PIL import Image, ImageChops
import sys, os
F = os.environ.get('OUT', 'release/MAP_FAIRNESS.json')
d = json.load(open(F))
lum = lambda im: im.convert('L')
rows = {}
for mid, v in d['visual'].items():
    r = {}
    for side, f in v['files'].items():
        if not isinstance(f, dict): continue
        a, b = Image.open(f['foe']).convert('RGB'), Image.open(f['bg']).convert('RGB')
        la, lb = lum(a), lum(b)
        diff = ImageChops.difference(a, b).convert('L').point(lambda p: 255 if p > 12 else 0)
        box = f.get('box') or diff.getbbox()
        if not box: r[side] = None; continue
        pa, pb, pm = la.load(), lb.load(), diff.load()
        fs, bs, n = 0, 0, 0
        for x in range(box[0], box[2]):
            for y in range(box[1], box[3]):
                if pm[x, y]: fs += pa[x, y]; bs += pb[x, y]; n += 1
        r[side] = {'px': n, 'body': round(fs / n, 1), 'behind': round(bs / n, 1), 'contrast': round(abs(fs - bs) / n, 1)}
    if r.get('A') and r.get('B'):
        ca, cb = r['A']['contrast'], r['B']['contrast']
        r['ratio'] = round(min(ca, cb) / max(ca, cb, 0.1), 2)
    rows[mid] = r
    print(mid, json.dumps(r))
d['pixels'] = rows
json.dump(d, open(F, 'w'), indent=1)
