"""Stitch for mockup-compare.mjs: per part, the mockup band scaled to the design width above the design section."""
import json, os, sys
import cv2
import numpy as np

cfg = json.load(open(sys.argv[1]))
out, tag = sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else ''
full = cv2.imread(cfg['full'])
mock = cv2.imread(cfg['mock'])
w = cfg['width']
scale = w / (cfg['x1'] - cfg['x0'])
print(f'mockup scale x{scale:.3f}')
for i, p in enumerate(cfg['parts']):
    m = mock[p['m0']:p['m1'], cfg['x0']:cfg['x1']]
    m = cv2.resize(m, (w, max(1, round(m.shape[0] * scale))), interpolation=cv2.INTER_CUBIC)
    d = full[round(p['y']):round(p['y'] + p['h']), :w]
    label = lambda img, txt: cv2.putText(img, txt, (8, 22), cv2.FONT_HERSHEY_SIMPLEX, .6, (0, 0, 255), 2)
    sep = np.full((14, w, 3), (0, 0, 255), np.uint8)
    m = m.copy(); d = d.copy()
    label(m, f'MOCKUP h={m.shape[0]}'); label(d, f'DESIGN h={d.shape[0]}')
    img = np.vstack([m, sep, d])
    name = os.path.join(out, f'{i + 1:02d}-{p["name"].split()[0]}{tag}.jpg')
    cv2.imwrite(name, img, [cv2.IMWRITE_JPEG_QUALITY, 80])
    print(f'{name}: mockup {m.shape[0]}px | design {d.shape[0]}px ({d.shape[0] - m.shape[0]:+d})')
