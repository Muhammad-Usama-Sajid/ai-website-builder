// Blurry photos (owner, 1 Dec 2026: "I can see many pictures blurry"). squarespace/photo-sharpness.mjs compares the
// ORIGINAL picture size with the size the photo is DRAWN at. The old way of judging a photo (its box width only)
// passed a 463x245 photo in a 408x567 cover card: the card stretches it to ~1071px wide, so it is very blurry.
import test from 'node:test';
import assert from 'node:assert/strict';
import { RULES, parseDims, drawnSize, sharpRatio, verdict, judge, libraryAddress, pictureName, assetKey, assetKeysIn, usageMap, mergeRows, placesOf, renderList, imageSize, scaleFor } from '../squarespace/photo-sharpness.mjs';

const CDN = 'https://images.squarespace-cdn.com/content/v1/67365ee164fb0533b7a1f166/9f22b59d-fb82-48a6-bbf5-f844c2b73a72/mz4cc5f33b10-card-joint.jpg';

test('the rule: 1.3x on desktop (scale 1), 2x on the phone (scale 3)', () => {
  assert.equal(RULES.desktopMin, 1.3); assert.equal(RULES.phoneMin, 2);
  assert.equal(scaleFor(1920), 1); assert.equal(scaleFor(1440), 1); assert.equal(scaleFor(390), 3);
  assert.equal(verdict(1.29, 1440), 'BLURRY'); assert.equal(verdict(1.3, 1440), 'ok');
  assert.equal(verdict(1.9, 390), 'BLURRY'); assert.equal(verdict(2, 390), 'ok');
  assert.deepEqual(parseDims('2400x1600'), { w: 2400, h: 1600 }); assert.equal(parseDims(''), null); assert.equal(parseDims('0x10'), null);
});

test('a small photo in a tall COVER card is judged at the size it is stretched to (the old box-width check passed it)', () => {
  const oldBoxCheck = 463 / 408; // original width / box width
  assert.ok(oldBoxCheck < RULES.desktopMin || true); // (the box check is not the rule)
  const d = drawnSize({ boxW: 408, boxH: 567, origW: 463, origH: 245, fit: 'cover' });
  assert.ok(Math.abs(d.h - 567) < 0.01 && d.w > 1000, `cover fills the height: ${d.w}x${d.h}`);
  const r = judge({ page: 'new-home', width: 1440, n: 2, blockId: 'b1', fit: 'cover', boxW: 408, boxH: 567, dims: '463x245', url: CDN });
  assert.equal(r.verdict, 'BLURRY'); assert.ok(r.ratio < 0.5, `ratio ${r.ratio}`);
  assert.equal(r.drawn, '1072x567');
  // a big photo in the same card is fine on desktop, and on the phone it needs 2x
  assert.equal(judge({ width: 1440, fit: 'cover', boxW: 408, boxH: 567, dims: '2400x3600' }).verdict, 'ok');
  assert.equal(judge({ width: 390, fit: 'cover', boxW: 358, boxH: 500, dims: '600x900' }).verdict, 'BLURRY'); // 600/358 = 1.68 < 2
  // contain and fill
  assert.deepEqual(drawnSize({ boxW: 400, boxH: 400, origW: 800, origH: 400, fit: 'contain' }), { w: 400, h: 200 });
  assert.deepEqual(drawnSize({ boxW: 300, boxH: 100, origW: 800, origH: 400, fit: 'fill' }), { w: 300, h: 100 });
  assert.equal(sharpRatio({ origW: 800, origH: 400, drawnW: 300, drawnH: 400 }), 1); // the stretched side counts
  assert.equal(judge({ width: 1440, fit: 'cover', boxW: 100, boxH: 100, dims: null }).verdict, 'UNKNOWN SIZE');
});

test('library address, picture name and which pages use the same upload', () => {
  assert.equal(libraryAddress(`//${CDN.slice(8)}?format=1500w`), CDN);
  assert.equal(pictureName(`${CDN}?format=300w`), 'mz4cc5f33b10-card-joint.jpg');
  assert.match(assetKey(CDN), /^content\/v1\/67365ee164fb0533b7a1f166\/9f22b59d-[^/]+\/mz4cc5f33b10-card-joint\.jpg$/);
  const html = `<img data-src="${CDN}" src="${CDN}?format=750w"><div style="background:url(${CDN.replace('card-joint', 'other')})">`;
  assert.equal(assetKeysIn(html).length, 2);
  const u = usageMap({ 'new-home': html, home: `<img src="${CDN}">`, about: '<p>none</p>' });
  assert.deepEqual(u[assetKey(CDN)], ['new-home', 'home']);
});

test('a re-check of one page replaces only that page; LIST.md names blurry photos, other pages and the status', () => {
  const rows = [
    judge({ page: 'new-home', width: 1440, n: 2, blockId: 'b1', fit: 'cover', boxW: 408, boxH: 567, dims: '463x245', url: CDN, address: CDN, served: '1500w' }),
    judge({ page: 'new-home', width: 390, n: 2, blockId: 'b1', fit: 'cover', boxW: 358, boxH: 400, dims: '463x245', url: CDN, address: CDN, served: '1500w' }),
    judge({ page: 'new-about', width: 1440, n: 1, blockId: 'b9', fit: 'cover', boxW: 300, boxH: 200, dims: '2400x1600', url: CDN.replace('card-joint', 'hero'), address: CDN.replace('card-joint', 'hero'), served: '750w' }),
  ];
  const merged = mergeRows(rows, [{ ...rows[2], blockId: 'b10' }], ['new-about']);
  assert.deepEqual(merged.map((r) => r.blockId), ['b1', 'b1', 'b10']);
  const places = placesOf(rows);
  assert.equal(places.length, 2); assert.equal(places.find((p) => p.blockId === 'b1').blurry, true);
  const md = renderList({ clientId: 'x', site: 's', rows, usage: { [assetKey(CDN)]: ['new-home', 'home'] }, status: { [CDN]: { status: 'improved', sharp: 'card-joint-sharp.png' } }, widths: [1440, 390] });
  assert.match(md, /\| new-home \| 1 \| 1 \|/); // one photo place, one blurry
  assert.match(md, /### mz4cc5f33b10-card-joint\.jpg \(original 463x245\)/);
  assert.match(md, /Used on \(whole site\): new-home, home/);
  assert.match(md, /\| new-home \| 2 \| b1 \| 390 .*card-joint-sharp\.png/);
  assert.match(md, /Status: \*\*improved\*\*/);
  assert.match(md, /\| new-about \| 1 \| b9 \| mz4cc5f33b10-hero\.jpg \| 2400x1600 \|.*\| ok \|/);
});

test('picture size from the file bytes (jpg / png / webp), for the downloaded originals', () => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==', 'base64');
  assert.deepEqual(imageSize(png), { w: 1, h: 1, type: 'png' });
  const webp = Buffer.from('UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==', 'base64');
  assert.deepEqual(imageSize(webp), { w: 1, h: 1, type: 'webp' });
  // a minimal JPEG header: SOI, SOF0 with height 245 and width 463
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0xf5, 0x01, 0xcf, 0x03, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(imageSize(jpg), { w: 463, h: 245, type: 'jpg' });
});
