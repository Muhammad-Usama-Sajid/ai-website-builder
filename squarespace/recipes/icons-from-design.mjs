// RECIPE: THE DESIGN'S OWN ICONS (30 Nov 2026, Harbor Health: the conversion drew generic icons - a leaf, a target, a
// heart - where the approved design has a sprout, a joint, a DNA strand; fixed by hand on three sections, so now a recipe).
// For one section: the design section's icons (SVGs that are not arrows inside a text link/button), in reading order,
// go into the built section's icon code blocks (code blocks holding one <svg>), in reading order (row, then column).
// Only when both counts are equal (otherwise nothing is guessed: "counts differ" is reported).
//   used by squarespace/section-finish.mjs plan; pure functions below are tested (test/icons-from-design.test.js).

/** The icons of the n-th <section> of a design html (arrows inside links/buttons with words are left out). */
export function designIcons(html, n) {
  const sec = [...String(html).matchAll(/<section[\s\S]*?<\/section>/g)].map((m) => m[0])[n - 1] ?? '';
  const out = [];
  const re = /<svg[\s\S]*?<\/svg>/g; let m;
  while ((m = re.exec(sec))) {
    const before = sec.slice(Math.max(0, m.index - 400), m.index);
    const openA = before.lastIndexOf('<a '); const closeA = before.lastIndexOf('</a>');
    const inLink = openA > closeA && /<a [^>]*>[^<]*\w[^<]*$/.test(before.slice(openA)); // words before the svg inside a link
    if (inLink) continue;
    out.push(m[0]);
  }
  // an ARROW repeats identically on every row (3+ times); real icons differ per row (a badge may repeat twice)
  // (30 Nov: whole-row links made "inside a link" useless - the rows' icons were dropped and the arrows kept)
  const count = (s) => out.filter((x) => x === s).length;
  return out.filter((s) => count(s) < 3);
}

/** Changes [{ id, html }] putting the design icons into the built icon blocks; { changes, note }. */
export function iconChanges(designList, builtBlocks) {
  // builtBlocks: [{ id, html, r1, c1 }] code blocks of the section
  const icons = builtBlocks.filter((b) => (String(b.html).match(/<svg/g) ?? []).length === 1 && !/<a /.test(b.html))
    .sort((a, b) => a.r1 - b.r1 || a.c1 - b.c1);
  if (!icons.length || icons.length !== designList.length) return { changes: [], note: `icons: design ${designList.length}, built ${icons.length}${icons.length && icons.length !== designList.length ? ' (counts differ: not changed)' : ''}` };
  const changes = [];
  icons.forEach((b, i) => {
    const size = /width="(\d+)"/.exec(b.html)?.[1] ?? '22';
    // 1 Dec 2026 (Wellness Home: the telehealth camera lost its body): width / height are taken off the <svg> tag ONLY;
    // a <rect width height> inside keeps them (before, every width/height was removed and the rect vanished)
    const svg = designList[i].replace(/<svg[^>]*>/, (tag) => tag.replace(/\s(width|height)="[^"]*"/g, '').replace(/<svg/, `<svg width="${size}" height="${size}"`));
    const html = b.html.replace(/<svg[\s\S]*?<\/svg>/, svg);
    if (html !== b.html) changes.push({ id: b.id, html });
  });
  return { changes, note: `icons: ${changes.length} of ${icons.length} replaced by the design's` };
}
