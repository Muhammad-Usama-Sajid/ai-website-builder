// WHICH FACES COUNT (quick.mjs face-cut fault and the "faces" focal fix; faces.py / YuNet finds them, 28 Nov 2026).
// A MAIN face: score >= MAIN_FACE_SCORE, at least half the height of the picture's biggest face, drawn at least 20px tall.
// 14 Dec 2026 (orla In Sync): YuNet found a "face" in a photo of a LETTER on a table (author-letter.jpg: a coin at the
// top-left corner, score 0.779 on the 1000px CDN copy, 0.35% of the picture; 0.608 on the 1400px original), so the
// focal point was moved off the letter to clear a false face-cut. Guard: a LONE face (the picture's only face over the
// score) that is SMALL (under LONE_FACE_SMALL of the picture's area) and NOT SURE (score under LONE_FACE_SURE) is no
// main face. Checked on the 604 pictures of data/faces/cache.json (14 Dec 2026): it drops only author-letter.jpg and a
// 15px drawn face on a book cover; every real small lone face there scores 0.85 or more, and the low-score lone faces
// that are real (close-ups) are 7-46% of their picture.
export const MAIN_FACE_SCORE = 0.75;
export const LONE_FACE_SURE = 0.8;
export const LONE_FACE_SMALL = 0.01;

/** The main faces of a picture (pure): f = faces.py's { w, h, faces: [[x, y, w, h, score]] } (fractions), dh = the
 *  picture's drawn height in px. */
export function mainFaces(f, dh) {
  let all = (f?.faces ?? []).filter((x) => x[4] >= MAIN_FACE_SCORE);
  if (all.length === 1 && all[0][4] < LONE_FACE_SURE && all[0][2] * all[0][3] < LONE_FACE_SMALL) all = [];
  const big = Math.max(0, ...all.map((x) => x[3]));
  return all.filter((x) => x[3] >= 0.5 * big && x[3] * dh >= 20);
}
