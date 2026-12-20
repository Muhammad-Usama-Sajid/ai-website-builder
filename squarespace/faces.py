# FACES IN PICTURES (28 Nov 2026, owner: "some photos crop the faces; put the focal point on the face").
# Finds the faces in picture files with the YuNet face detector (OpenCV Zoo, MIT licence; the model is
# data/models/face_detection_yunet_2023mar.onnx, SHA-256 8f2383e4...52fa4). Offline; no network.
#   python -I squarespace/faces.py <list.json>
# list.json: [{"key": "...", "file": "C:/.../picture.jpg"}, ...]. Prints one JSON object {key: {"w":, "h":, "faces":
# [[x, y, w, h, score], ...]}} with x, y, w, h as fractions (0-1) of the picture's width and height.
import json
import os
import sys

import cv2

HERE = os.path.dirname(os.path.abspath(__file__))
MODEL = os.path.join(HERE, '..', 'data', 'models', 'face_detection_yunet_2023mar.onnx')


def faces_of(path, det):
    img = cv2.imread(path, cv2.IMREAD_COLOR)
    if img is None:
        return None
    h, w = img.shape[:2]
    s = min(1.0, 1280.0 / max(w, h))  # big pictures are searched at 1280px (faster, same faces)
    if s < 1.0:
        img = cv2.resize(img, (int(w * s), int(h * s)), interpolation=cv2.INTER_AREA)
    ih, iw = img.shape[:2]
    det.setInputSize((iw, ih))
    _, found = det.detect(img)
    out = []
    for f in (found if found is not None else []):
        x, y, fw, fh, score = float(f[0]), float(f[1]), float(f[2]), float(f[3]), float(f[14])
        out.append([round(x / iw, 4), round(y / ih, 4), round(fw / iw, 4), round(fh / ih, 4), round(score, 3)])
    return {'w': w, 'h': h, 'faces': out}


def draw(items):
    """Review pictures: the faces (green = main, grey = others) and each width's visible crop (orange, labelled)."""
    for it in items:
        img = cv2.imread(it['file'], cv2.IMREAD_COLOR)
        if img is None:
            continue
        h, w = img.shape[:2]
        for x, y, fw, fh, main in it['faces']:
            col = (60, 200, 60) if main else (150, 150, 150)
            cv2.rectangle(img, (int(x * w), int(y * h)), (int((x + fw) * w), int((y + fh) * h)), col, 2)
        for k, (u0, v0, u1, v1, label) in enumerate(it['rects']):
            col = (0, 140, 255) if label.startswith('now') else (255, 90, 0)
            p0 = (int(max(0, u0) * w) + k, int(max(0, v0) * h) + k)
            p1 = (int(min(1, u1) * w) - 1 - k, int(min(1, v1) * h) - 1 - k)
            cv2.rectangle(img, p0, p1, col, 2)
            cv2.putText(img, label, (p0[0] + 4, p0[1] + 18 + 18 * (k % 6)), cv2.FONT_HERSHEY_SIMPLEX, 0.5, col, 1)
        cv2.imwrite(it['out'], img, [cv2.IMWRITE_JPEG_QUALITY, 80])


def main():
    if sys.argv[1] == '--draw':
        draw(json.load(open(sys.argv[2], encoding='utf-8')))
        return
    items = json.load(open(sys.argv[1], encoding='utf-8'))
    det = cv2.FaceDetectorYN.create(MODEL, '', (320, 320), 0.6, 0.3, 5000)
    res = {}
    for it in items:
        res[it['key']] = faces_of(it['file'], det)
    sys.stdout.write(json.dumps(res))


if __name__ == '__main__':
    main()
