// READ-ONLY. EMPTY GRID ROWS per section and device, from a page data dump (28 Nov 2026, owner: "a few sections have a
// bit too much empty space"). A row is empty on a device when no block visible on that device covers it. Runs of
// empty rows are listed (top = above the first block, inside, bottom = under the last block, up to the section's row
// count) with their size at 1440 / 390.
//   node squarespace/empty-rows.mjs <doc.json | layout-edit page folder> [--min 2]
// With --squeeze <section n> <device d|m> <row> <keep>: prints a layout-changes section that shrinks the empty run that
// starts at <row> to <keep> rows (every block below moves up; the section's row count shrinks).
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
let file = args[0];
if (fs.statSync(file).isDirectory()) file = path.join(file, fs.readdirSync(file).filter((f) => f.startsWith('doc-')).sort().pop());
const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
const secs = (doc.regions ?? []).flatMap((r) => r.sections ?? []).filter((s) => s.fluidEngineContext?.gridContents);
const minRun = Number(args[args.indexOf('--min') + 1] || 2) || 2;
const lines = (l) => [l.start.x + 1, l.end.x + 2, l.start.y + 1, l.end.y + 2];

function runs(s, dev) {
  const key = dev === 'm' ? 'mobile' : 'desktop';
  const gs = s.fluidEngineContext.gridSettings; const rows = gs.breakpointSettings[key].rows;
  const used = new Array(rows + 2).fill(false); // grid rows 1..rows (row r spans lines r..r+1)
  const blocks = [];
  for (const g of s.fluidEngineContext.gridContents) {
    const L = g.layout?.[key]; if (!L?.start || L.visible === false) continue;
    const [, , r1, r2] = lines(L); for (let r = r1; r < r2; r++) used[r] = true;
    blocks.push({ id: String(g.content.value.id).split('_').pop(), r1, r2 });
  }
  const out = []; let r = 1;
  const first = Math.min(...blocks.map((b) => b.r1)); const last = Math.max(...blocks.map((b) => b.r2)) - 1;
  while (r <= rows) {
    if (used[r]) { r++; continue; }
    const a = r; while (r <= rows && !used[r]) r++;
    out.push({ from: a, n: r - a, at: a < first ? 'top' : a > last ? 'bottom' : 'inside', above: blocks.filter((b) => b.r2 === a).map((b) => b.id), below: blocks.filter((b) => b.r1 === r).map((b) => b.id) });
  }
  const size = gs.breakpointSettings[key].rowSize; const gap = gs.rowGap?.value ?? 11;
  const px = (w) => (size.unit === 'vw' ? (size.value * w) / 100 : size.value) + gap;
  return { rows, out, rowPx: dev === 'm' ? px(390) : px(1440), blocks };
}

const sq = args.indexOf('--squeeze');
if (sq >= 0) {
  const [n, dev, row, keep] = args.slice(sq + 1, sq + 5); const s = secs[Number(n) - 1]; const R = runs(s, dev);
  const run = R.out.find((x) => x.from === Number(row)); if (!run) { console.log(`no empty run starts at row ${row}`); process.exit(1); }
  const cut = run.n - Number(keep); if (cut <= 0) { console.log('nothing to cut'); process.exit(1); }
  const key = dev === 'm' ? 'mobile' : 'desktop'; const blocks = [];
  for (const g of s.fluidEngineContext.gridContents) {
    const L = g.layout?.[key]; if (!L?.start) continue; const p = lines(L);
    if (p[2] >= run.from + run.n) blocks.push({ id: String(g.content.value.id).split('_').pop(), [dev]: [p[0], p[1], p[2] - cut, p[3] - cut] });
  }
  console.log(JSON.stringify({ n: Number(n), id: s.id.slice(0, 8), [dev === 'm' ? 'mobileRows' : 'desktopRows']: R.rows - cut, blocks }));
  process.exit(0);
}

console.log(`${path.basename(file)}: empty runs of ${minRun}+ rows (row = grid row; px at 1440 desktop / 390 phone)`);
secs.forEach((s, i) => {
  for (const dev of ['d', 'm']) {
    const R = runs(s, dev); const list = R.out.filter((x) => x.n >= minRun);
    if (!list.length) continue;
    console.log(`s${i + 1} ${s.id.slice(0, 8)} ${dev === 'm' ? 'phone' : 'desktop'} (${R.rows} rows, ${Math.round(R.rowPx)}px each): ` +
      list.map((x) => `${x.at} rows ${x.from}-${x.from + x.n - 1} (${x.n}, ~${Math.round(x.n * R.rowPx)}px${x.at === 'inside' ? ` between ${x.above.join('/')} and ${x.below.join('/')}` : ''})`).join('; '));
  }
});
