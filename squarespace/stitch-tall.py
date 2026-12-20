# TALL PAGE PICTURE (15 Dec 2026, Northwind Delta Home: the phone drawing is 16707px tall, over Chrome's one-picture limit
# of about 16384px; "page.screenshot: Unable to capture screenshot" stopped the look round and the design redraw).
# squarespace/tall-shot.mjs takes the page in pieces of at most 15000px; this joins them, top to bottom, into ONE jpg.
#   python -I squarespace/stitch-tall.py <out.jpg> <quality> <piece1.png> <piece2.png> ...
import sys

import cv2
import numpy as np


def main():
    out, quality, pieces = sys.argv[1], int(sys.argv[2]), sys.argv[3:]
    imgs = [cv2.imread(p, cv2.IMREAD_COLOR) for p in pieces]
    if not imgs or any(i is None for i in imgs):
        raise SystemExit('stitch-tall: a piece could not be read')
    w = min(i.shape[1] for i in imgs)
    full = np.vstack([i[:, :w] for i in imgs])
    if not cv2.imwrite(out, full, [cv2.IMWRITE_JPEG_QUALITY, quality]):
        raise SystemExit(f'stitch-tall: {out} not written')
    print(f'{out}: {full.shape[1]}x{full.shape[0]} from {len(imgs)} pieces')


if __name__ == '__main__':
    main()
