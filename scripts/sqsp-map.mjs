// THE SQUARESPACE MAP, command line (phase 1B, 3 Dec 2026; work order knowledge/archive/work-orders/squarespace-map-work-order.md).
//   node scripts/sqsp-map.mjs find "<words>"        the matching rows only (builders / reviewers use THIS, not the file)
//   node scripts/sqsp-map.mjs md                    writes knowledge/SQUARESPACE-MAP.md from the JSON (never by hand)
//   node scripts/sqsp-map.mjs check                 the map is valid (states, evidence files on disk, ids)
//   node scripts/sqsp-map.mjs count [raw dir]       completeness: editor items (data/sqsp-map/raw/<date>/) vs map rows
//   node scripts/sqsp-map.mjs apply <results.json>  writes a test run's results (squarespace/map-tests.mjs) into the rows
//   node scripts/sqsp-map.mjs verify                (npm run map:verify) the DRIFT CHECK: the test board again on
//        zz-map-test (practice site); every proven-data row must still save, read back and show live the same way;
//        a failed row goes back to exists-untested. Runs before the first build of every new site.
//   node scripts/sqsp-map.mjs scan <file.json ...>  the unknown-field alarm over saved page documents (read-only)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadMap, mapFaults, findRows, rowText, renderMd, MAP_FILE, MAP_MD, STATES, unknownFields, recordUnknown } from '../squarespace/sqsp-map.mjs';

const TOOL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const save = (map) => { map.updated = new Date().toISOString().slice(0, 10); fs.writeFileSync(MAP_FILE, JSON.stringify(map, null, 1) + '\n'); fs.writeFileSync(MAP_MD, renderMd(map)); };
const norm = (s) => String(s ?? '').toLowerCase().replace(/\s+/g, ' ').trim();

/** The editor's items from the raw lists of map-probe.mjs list: { addBlock: [...], toolbar: [...], blockDesign: [...], section: [...] }. */
export function editorItems(dir) {
  const read = (f) => { try { return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { return null; } };
  const out = { addBlock: [], toolbar: [], multi: [], blockDesign: [], section: [] };
  out.addBlock = (read('add-block-menu.json')?.items ?? []).map((i) => i.name);
  for (const f of fs.readdirSync(dir).filter((n) => /^block-toolbar-.*\.json$/.test(n))) for (const c of read(f)?.toolbar?.main ?? []) { const n = c.label || c.text; if (n && !out.toolbar.includes(n)) out.toolbar.push(n); }
  for (const c of read('multi-select-toolbar.json')?.toolbar?.main ?? []) { const n = c.label || c.text; if (n && !out.multi.includes(n)) out.multi.push(n); }
  for (const f of fs.readdirSync(dir).filter((n) => /^block-editor-.*\.json$/.test(n))) {
    const e = read(f); for (const [tab, v] of Object.entries(e?.tabs?.perTab ?? {})) for (const c of v.controls ?? []) { const n = c.label || c.text; if (n && SETTING_WORDS.block.includes(norm(n)) && !out.blockDesign.includes(`${tab}: ${n}`)) out.blockDesign.push(`${tab}: ${n}`); }
  }
  for (const s of fs.readdirSync(dir).filter((n) => /^section-settings(-\d+)?\.json$/.test(n)).map(read)) for (const [tab, v] of Object.entries(s?.tabs?.perTab ?? {})) for (const c of v.controls ?? []) { const n = c.label || c.text; if (n && SETTING_WORDS.section.includes(norm(n)) && !out.section.includes(`${tab}: ${n}`)) out.section.push(`${tab}: ${n}`); }
  return out;
}
/** The names that are SETTINGS in the editor's panels (not values, not headings): what the count compares. */
export const SETTING_WORDS = {
  block: ['background', 'stroke', 'blend mode normal', 'blur', 'opacity', 'rotate', 'scale', 'offset', 'skew', 'anchor', 'add a new animation', 'fit', 'fill', 'shape', 'shape style', 'corner', 'uniform corner radii', 'individual corner radii', 'color', 'drop shadow', 'overlay', 'stretch', 'layout', 'aa primary button', 'image effect', 'lightbox', 'image alt text', 'link', 'replace', 'text', 'mobile', 'text highlight', 'scale text'],
  section: ['row count', 'gap', 'fill screen', 'height', 'alignment', 'divider', 'anchor link', 'image', 'video', 'art', 'background width', 'full bleed', 'inset', 'color theme editor', 'overlay opacity', 'image effect'],
};

/** Completeness: every editor item must have a row (by row.editorItem). Returns { lines, missing }. */
export function completeness(map, items) {
  const have = new Set((map.rows ?? []).flatMap((r) => [].concat(r.editorItem ?? [])).map(norm));
  const lines = []; const missing = [];
  for (const [what, list, prefix] of [['Add Block menu items', items.addBlock, 'add-block'], ['block toolbar controls', items.toolbar, 'toolbar'], ['multi-select toolbar controls', items.multi ?? [], 'multi-select'], ['block Design / Animation settings', items.blockDesign, 'block-editor'], ['section settings', items.section, 'section']]) {
    const named = list.filter(Boolean).map((n) => `${prefix}: ${n}`);
    const miss = named.filter((n) => !have.has(norm(n)));
    const rows = (map.rows ?? []).filter((r) => [].concat(r.editorItem ?? []).some((e) => norm(e).startsWith(`${prefix}:`))).length;
    lines.push(`${what}: ${named.length} in the editor, ${named.length - miss.length} with a row (${rows} rows name one)${miss.length ? `; MISSING: ${miss.join(' | ')}` : ''}`);
    missing.push(...miss);
  }
  return { lines, missing };
}

/** Writes test results into the rows (pure on the map object; returns the changed row ids). */
export function applyResults(map, results, { day = new Date().toISOString().slice(0, 10), verify = false } = {}) {
  const byRow = new Map(); for (const r of results.results ?? []) { if (!byRow.has(r.row)) byRow.set(r.row, []); byRow.get(r.row).push(r); }
  const changed = [];
  for (const [rowId, rs] of byRow) {
    const row = (map.rows ?? []).find((x) => x.id === rowId); if (!row) continue;
    const ok = rs.every((r) => r.saved && r.seenLive);
    const files = [...new Set(rs.flatMap((r) => r.evidence ?? []))].filter((p) => fs.existsSync(path.join(TOOL, p)));
    const em = rs.some((r) => r.editorMatchesLive === false) ? false : rs.every((r) => r.editorMatchesLive === true) ? true : null;
    const tests = rs.map((r) => `${r.note ?? r.test}: ${r.saved ? 'saved + read back' : 'NOT read back the same'}, live ${r.seenLive ? 'shows it' : 'does NOT show it'} ${JSON.stringify(r.liveSeen)}, editor ${r.editorMatchesLive === true ? '= live' : r.editorMatchesLive === false ? `DIFFERS ${JSON.stringify(r.editorSeen)}` : 'not judged'}`).join('; ');
    if (verify) {
      if (row.state !== 'proven-data') continue;
      if (!ok) { row.state = 'exists-untested'; row.notes = `${row.notes ? `${row.notes} ` : ''}DRIFT ${day}: map:verify failed (${tests}); back to exists-untested until tested again.`; changed.push(rowId); }
      else { row.verified = day; }
      continue;
    }
    if (ok && files.length >= 2) { row.state = 'proven-data'; row.tested = day; row.evidence = files; row.editorMatchesLive = em; row.test = tests; row.results = results.dir ? `${results.dir}/results.json` : row.results; changed.push(rowId); }
    else { row.lastTest = `${day}: ${tests}`; row.results = results.dir ? `${results.dir}/results.json` : row.results; changed.push(rowId); }
  }
  return changed;
}

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const map = loadMap();
  if (cmd === 'find') {
    const rows = findRows(map, rest.join(' '));
    if (!rows.length) { console.log(`no row matches "${rest.join(' ')}" (node scripts/sqsp-map.mjs find "<fewer words>")`); process.exitCode = 1; return; }
    for (const r of rows.slice(0, 12)) console.log(`${rowText(r)}\n`);
    if (rows.length > 12) console.log(`... ${rows.length - 12} more rows: use more words`);
    return;
  }
  if (cmd === 'md') { fs.writeFileSync(MAP_MD, renderMd(map)); console.log(`written ${path.relative(TOOL, MAP_MD)} (${map.rows.length} rows)`); return; }
  if (cmd === 'check') {
    const f = mapFaults(map);
    const per = Object.fromEntries(STATES.map((s) => [s, map.rows.filter((r) => r.state === s).length]));
    console.log(`${map.rows.length} rows: ${STATES.map((s) => `${s} ${per[s]}`).join(', ')}`);
    if (f.length) { console.log(`MAP FAULTS (${f.length}):\n${f.map((x) => `  ${x}`).join('\n')}`); process.exitCode = 1; } else console.log('map valid');
    if (fs.readFileSync(MAP_MD, 'utf8') !== renderMd(map)) { console.log('knowledge/SQUARESPACE-MAP.md is not the generated one: run node scripts/sqsp-map.mjs md'); process.exitCode = 1; }
    return;
  }
  if (cmd === 'count') {
    const base = path.join(TOOL, 'data', 'sqsp-map', 'raw');
    const dir = rest[0] ? path.resolve(rest[0]) : path.join(base, fs.readdirSync(base).sort().pop());
    const c = completeness(map, editorItems(dir));
    console.log(`editor lists: ${path.relative(TOOL, dir)}`); for (const l of c.lines) console.log(l);
    if (c.missing.length) process.exitCode = 1;
    return;
  }
  if (cmd === 'apply') {
    const res = JSON.parse(fs.readFileSync(path.resolve(rest[0]), 'utf8'));
    const ch = applyResults(map, res); save(map); console.log(`${ch.length} row(s) updated: ${ch.join(', ')}`); return;
  }
  if (cmd === 'verify') {
    const { runBoard } = await import('../squarespace/map-tests.mjs');
    const proven = map.rows.filter((r) => r.state === 'proven-data').map((r) => r.id);
    if (!proven.length) { console.log('no proven-data rows to verify'); return; }
    const res = await runBoard({ only: proven, editor: !rest.includes('--no-editor') });
    const ch = applyResults(map, res, { verify: true }); save(map);
    const fails = ch.length;
    console.log(`map:verify: ${proven.length} proven-data rows tested on zz-map-test: ${proven.length - fails} still the same, ${fails} DRIFTED${fails ? ` (${ch.join(', ')}: back to exists-untested)` : ''}; results ${res.dir}/results.json`);
    if (fails) process.exitCode = 1;
    return;
  }
  if (cmd === 'scan') {
    let n = 0;
    for (const f of rest) { let d; try { d = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { continue; } n += recordUnknown(unknownFields(d, map), { where: path.basename(f) }); }
    console.log(`${n} new unknown field(s) written to knowledge/squarespace-map-unknown.md`); return;
  }
  console.log('Usage: node scripts/sqsp-map.mjs find "<words>" | md | check | count [dir] | apply <results.json> | verify | scan <file.json ...>');
  process.exitCode = 1;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { console.error(`STOPPED: ${e.message}`); process.exitCode = 1; });
