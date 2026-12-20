// 14 Dec 2026 (a new site's numbered list): Squarespace's list block writes <li><p>words</p></li>; the site's number
// part draws the number on the p's ::before and the line under each point on the li. The strict compare measured the p
// as a plain text: "LIST ... design sign counter(...), built none" and "line: design bottom, built none" for a list that
// shows both (26 gate items). Now the point is the li, its marker the li's own or else the p's ::before, and a CSS
// counter's own name is not part of the look. Neutral made-up pages (real Chrome).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { measureFile, compareMeasures } from '../scripts/design-grid-match.mjs';

const css = 'body{margin:0;font:18px serif} section{padding:60px 80px} ol{list-style:none;padding:0;margin:0;counter-reset:n} li{border-bottom:1px solid #a68d70;padding:20px 0}';
const design = `<!doctype html><html><head><style>${css} li{counter-increment:n;padding-left:80px} li::before{content:counter(n, decimal-leading-zero);display:inline-block;width:80px;margin-left:-80px;color:#c1081b;font-style:italic}</style></head><body><section><ol><li>Explore remarkable true stories.</li><li>Discover the meaning of timing.</li><li>Become more aware of patterns.</li></ol></section></body></html>`;
const built = `<!doctype html><html><head><style>${css} ol{counter-reset:rte-list} li{counter-increment:rte-list} li>p{margin:0;padding-left:80px} li>p::before{content:counter(rte-list, decimal-leading-zero);display:inline-block;width:80px;margin-left:-80px;color:#c1081b;font-style:italic}</style></head><body><section><ol data-rte-list><li><p>Explore remarkable true stories.</p></li><li><p>Discover the meaning of timing.</p></li><li><p>Become more aware of patterns.</p></li></ol></section></body></html>`;

test('a list whose words sit in <p> inside each point: number and line are found like the design', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'list-p-')); const a = path.join(dir, 'design.html'); const b = path.join(dir, 'built.html');
  fs.writeFileSync(a, design); fs.writeFileSync(b, built);
  const br = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const tab = await (await br.newContext()).newPage();
    const md = await measureFile(tab, a); const mb = await measureFile(tab, b);
    const items = [1440, 390].flatMap((w) => compareMeasures(md[w], mb[w], w, undefined, { other: 'built' }));
    assert.deepEqual(items.filter((x) => / LIST /.test(x)), [], items.join('\n'));
    // and a built list WITHOUT the number part is still a fault
    fs.writeFileSync(b, built.replace(/li>p::before\{[^}]*\}/, ''));
    const mc = await measureFile(tab, b);
    const bad = compareMeasures(md[1440], mc[1440], 1440, undefined, { other: 'built' });
    assert.ok(bad.some((x) => / LIST .*built none/.test(x)), bad.join('\n'));
  } finally { await br.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
