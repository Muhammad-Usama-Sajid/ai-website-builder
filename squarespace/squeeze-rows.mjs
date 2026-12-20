// EMPTY ROWS SQUEEZED (28 Nov 2026, owner: "a few sections have a bit too much empty space"): writes a layout-changes
// file (for quick.mjs run) that shrinks chosen runs of empty grid rows. Each run is named by its section, device and
// first row (as empty-rows.mjs lists them) and the rows to KEEP; every block below moves up and the section's row
// count shrinks. Several runs per section are fine (done from the bottom up).
//   node squarespace/squeeze-rows.mjs <doc.json | layout-edit page folder> <out changes.json> <n>:<d|m>:<row>:<keep> ...
import fs from 'node:fs';
import path from 'node:path';

const [src, out, ...specs] = process.argv.slice(2);
let file = src;
if (fs.statSync(file).isDirectory()) file = path.join(file, fs.readdirSync(file).filter((f) => f.startsWith('doc-')).sort().pop());
const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
const secs = (doc.regions ?? []).flatMap((r) => r.sections ?? []).filter((s) => s.fluidEngineContext?.gridContents);
const lines = (l) => [l.start.x + 1, l.end.x + 2, l.start.y + 1, l.end.y + 2];
const bySec = new Map();
for (const s of specs) { const [n, dev, row, keep] = s.split(':'); const k = `${n}`; if (!bySec.has(k)) bySec.set(k, []); bySec.get(k).push({ dev, row: Number(row), keep: Number(keep) }); }
const sections = [];
for (const [n, list] of bySec) {
  const s = secs[Number(n) - 1]; if (!s) throw new Error(`no grid section ${n}`);
  const out1 = { n: Number(n), id: s.id.slice(0, 8), blocks: [] }; const pos = new Map();
  for (const dev of ['d', 'm']) {
    const key = dev === 'm' ? 'mobile' : 'desktop'; let rows = s.fluidEngineContext.gridSettings.breakpointSettings[key].rows;
    const mine = list.filter((x) => x.dev === dev).sort((a, b) => b.row - a.row); if (!mine.length) continue;
    const blocks = s.fluidEngineContext.gridContents.filter((g) => g.layout?.[key]?.start).map((g) => ({ id: String(g.content.value.id).split('_').pop(), p: lines(g.layout[key]), vis: g.layout[key].visible !== false }));
    for (const r of mine) {
      const used = (row) => blocks.some((b) => b.vis && b.p[2] <= row && b.p[3] > row);
      if (used(r.row)) throw new Error(`section ${n} ${key}: row ${r.row} is not empty`);
      let end = r.row; while (end <= rows && !used(end)) end++;
      const len = end - r.row; const cut = len - r.keep;
      if (cut <= 0) { console.log(`section ${n} ${key} row ${r.row}: run of ${len}, keep ${r.keep}: nothing to cut`); continue; }
      // hidden blocks lying in the cut rows keep their place inside the run (they do not show on this device)
      for (const b of blocks) if (b.p[2] >= end) { b.p = [b.p[0], b.p[1], b.p[2] - cut, b.p[3] - cut]; pos.set(`${b.id}|${dev}`, b.p); }
      rows -= cut; console.log(`section ${n} ${key}: rows ${r.row}-${end - 1} (${len}) -> ${r.keep}; ${rows} rows`);
    }
    out1[dev === 'm' ? 'mobileRows' : 'desktopRows'] = rows;
  }
  const ids = new Set([...pos.keys()].map((k) => k.split('|')[0]));
  for (const id of ids) { const b = { id }; if (pos.has(`${id}|d`)) b.d = pos.get(`${id}|d`); if (pos.has(`${id}|m`)) b.m = pos.get(`${id}|m`); out1.blocks.push(b); }
  sections.push(out1);
}
fs.writeFileSync(out, JSON.stringify({ sections }, null, 1));
console.log(`from ${path.basename(file)}: ${out}`);
