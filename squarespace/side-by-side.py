# SIDE BY SIDE (28 Nov 2026): one section of the design (left) next to the same section of the built page (right),
# from space-compare.mjs --shots (design picture + section ranges) and a quick.mjs check --shots picture of the page.
#   python -I squarespace/side-by-side.py <sections.json> <design.png> <built.jpg> <section number> <out.jpg>
import json
import sys

import cv2
import numpy as np


def main():
    sec, dfile, bfile, n, out = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]), sys.argv[5]
    s = json.load(open(sec, encoding='utf-8'))
    d = cv2.imread(dfile)
    b = cv2.imread(bfile)
    (d0, d1), (b0, b1) = s['design'][n - 1], s['built'][n - 1]
    dc = d[max(0, d0):min(d.shape[0], d1)]
    bc = b[max(0, b0):min(b.shape[0], b1)]
    h = max(dc.shape[0], bc.shape[0])
    pad = lambda im: np.vstack([im, np.full((h - im.shape[0], im.shape[1], 3), 255, np.uint8)]) if im.shape[0] < h else im
    gap = np.full((h, 12, 3), (0, 0, 230), np.uint8)
    img = np.hstack([pad(dc), gap, pad(bc)])
    if img.shape[1] > 1800:  # keep it readable
        f = 1800 / img.shape[1]
        img = cv2.resize(img, (1800, int(img.shape[0] * f)), interpolation=cv2.INTER_AREA)
    cv2.imwrite(out, img, [cv2.IMWRITE_JPEG_QUALITY, 80])
    print(out, img.shape[1], 'x', img.shape[0])


if __name__ == '__main__':
    main()
