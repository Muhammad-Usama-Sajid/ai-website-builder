// READ-ONLY: compare ONE section of the built page with the same section of the approved design, part by part, in
// numbers (owner, 27 Nov 2026: differences were "overlooked" when judged by eye). Both are opened at the same real width
// in a clean browser: the design file (design/free-design-<page>.html) and the website preview of the built page.
// Parts are matched by their words (and the first picture by order). For each part: top, height, left, width in both,
// the difference, and the SPACE to the part above it (design vs built). A space or size more than 8px off is marked.
//   node squarespace/section-compare.mjs <siteUrl> <urlId> <design.html> <design section> <built section> <width>
//   node squarespace/section-compare.mjs <siteUrl> <urlId> <design.html> --pairs 1:1,2:3,... <width>
//        ALL section pairs in ONE run (14 Dec 2026, owner: "make it light and fast without compromising quality"): the
//        design and the built page load ONCE per width, not once per section. quick.mjs ran one process per section
//        and width (18 Chrome starts and 18 page loads for a 9-section page: 15-32 min after every save). Each pair's
//        lines are exactly those of a one-pair run, after a line "=== PAIR <design section> <built section> ===".
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

/** The section pairs of the command line: --pairs "1:1,2:3" or the one pair <design section> <built section> (pure). */
export function pairsOf(args) {
  if (args[0] === '--pairs') return String(args[1] ?? '').split(',').filter(Boolean).map((p) => p.split(':').map(Number));
  return [[Number(args[0]), Number(args[1])]];
}

/** The output of one --pairs run split per pair: "<d>:<b>" -> its lines (pure). Lines before the first marker (the
 *  password note, or the error of a run that failed as a whole) go to every pair; a pair with no output gets them. */
export function splitPairs(out, pairs) {
  const m = new Map(); const head = []; let cur = null;
  for (const l of String(out ?? '').split(String.fromCharCode(10)).filter(Boolean)) {
    const k = /^=== PAIR (\d+) (\d+) ===$/.exec(l);
    if (k) { cur = `${k[1]}:${k[2]}`; m.set(cur, [...head]); continue; }
    if (cur) m.get(cur).push(l); else head.push(l);
  }
  for (const [d, b] of pairs) if (!m.has(`${d}:${b}`)) m.set(`${d}:${b}`, head.length ? head : ['compare failed: no output']);
  return m;
}

/**
 * The words for a section-compare run that failed (quick.mjs "Spacing against the design"). e = the error of
 * execFileSync. 14 Dec 2026 (alexmorgan case-studies s5, 2 runs): the report said only "compare failed:
 * node:internal/modules/run_main:111", the FIRST stderr line, which is where Node prints an uncaught error FROM; the
 * error itself (lines below it) was lost. Now: a run stopped by the time limit says TIMEOUT; else the error line and
 * the line after it (the last lines that say something; Node's own frame, "^" marks, stack lines and the version line
 * are left out), and the exit code. -> one line "compare failed: ..."
 */
export function compareFailure(e, { timeoutMs = null } = {}) {
  const timedOut = e?.code === 'ETIMEDOUT' || (e?.signal === 'SIGTERM' && e?.status == null);
  const said = String(e?.stderr ?? '').split(/\r?\n/).map((l) => l.trim())
    .filter((l) => l && !/^node:internal\//.test(l) && !/^\^+$/.test(l) && !/^at\s/.test(l) && !/^triggerUncaughtException\(?$/.test(l) && !/^Node\.js v\d/.test(l) && !/^throw\s/.test(l));
  const errAt = (() => { for (let i = said.length - 1; i >= 0; i--) if (/(^|\b)\w*Error\b|\bTimeout\b|\bfailed\b/i.test(said[i])) return i; return -1; })();
  const tail = errAt >= 0 ? said.slice(errAt, errAt + 2) : said.slice(-2);
  const why = tail.join(' | ').slice(0, 400);
  if (timedOut) return `compare failed: TIMEOUT${timeoutMs ? ` after ${Math.round(timeoutMs / 1000)}s` : ''} (the compare did not finish; run section-compare.mjs by hand)${why ? `; last words: ${why}` : ''}`;
  const code = e?.status != null ? ` (exit ${e.status})` : e?.signal ? ` (stopped by ${e.signal})` : '';
  return `compare failed${code}: ${why || String(e?.message ?? 'no message').split(/\r?\n/)[0].slice(0, 300)}`;
}

/** Runs in a page: the visible parts of the n-th section, relative to its top. */
function parts({ n, built }) {
  const secs = built
    ? [...document.querySelectorAll('section[data-section-id]')].filter((e) => !e.closest('header, footer, #footer-sections') && !e.parentElement.closest('section[data-section-id]'))
    : [...document.querySelectorAll('section')];
  const s = secs[n - 1]; if (!s) return null;
  const top = s.getBoundingClientRect().top;
  const norm = (t) => (t || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const out = [];
  const seen = new Set();
  const textSel = built ? 'h1,h2,h3,h4,p,pre,.sqs-block-button-element,[class^="ut-"] , [class^="ut-"] span' : 'h1,h2,h3,h4,p,.eyebrow,.n,a.btn,.name,.role,dt,dd,li,figcaption,.chip,span:not(:has(*))';
  for (const e of s.querySelectorAll(textSel)) {
    const t = norm(e.innerText); if (!t || t.length < 2 || seen.has(t)) continue;
    const r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2) continue;
    seen.add(t);
    out.push({ kind: 'text', t: t.slice(0, 34), y: r.top - top, h: r.height, x: r.left, w: r.width });
  }
  const imgs = [...s.querySelectorAll('img')].filter((i) => i.getBoundingClientRect().width > 40);
  imgs.forEach((i, k) => { const r = (built ? i.closest('.fluid-image-container') ?? i : i.closest('figure') ?? i).getBoundingClientRect(); out.push({ kind: 'img', t: `picture ${k + 1}`, y: r.top - top, h: r.height, x: r.left, w: r.width }); });
  const lines = built ? [...s.querySelectorAll('hr, .ut-pil, .sqs-block-horizontalrule')] : [...s.querySelectorAll('.sig, .pillar, hr')];
  // SPACE BETWEEN SECTIONS (2 Dec 2026, like design-match.mjs gapBelow): a design gap under the section (page background,
  // e.g. the next section's margin-top) counts as this section's bottom space; in Squarespace it can only be that
  const nx = built ? null : secs.slice(n).find((e) => !s.contains(e)); const gap = nx ? nx.getBoundingClientRect().top - s.getBoundingClientRect().bottom : 0;
  return { h: s.getBoundingClientRect().height + (gap > 1 ? gap : 0), parts: out, lines: lines.map((e) => Math.round(e.getBoundingClientRect().top - top)) };
}

/** The lines of one section's comparison (pure; the same text as before 14 Dec 2026). */
export function compareLines(D, B, width) {
  const out = [];
  const key = (p) => (p.kind === 'img' ? p.t : p.t.slice(0, 18));
  const rows = D.parts.sort((a, c) => a.y - c.y).map((d) => ({ d, b: B.parts.find((x) => key(x) === key(d) || (d.kind === 'text' && x.kind === 'text' && (x.t.startsWith(d.t.slice(0, 14)) || d.t.startsWith(x.t.slice(0, 14))))) }));
  const r0 = (v) => (v == null ? '   -' : String(Math.round(v)).padStart(5));
  const flag = (v) => (v != null && Math.abs(v) > 8 ? ' <<' : '');
  out.push(`section compare at ${width}px: design height ${Math.round(D.h)} | built ${Math.round(B.h)} (${Math.round(B.h - D.h)})${flag(B.h - D.h)}`);
  out.push('part                                  top: design built  diff | height: d   b | left: d    b | width: d    b | space above: d   b  diff');
  let pd = null; let pb = null;
  for (const { d, b: x } of rows) {
    const sd = pd ? d.y - (pd.y + pd.h) : d.y; const sb = x && pb ? x.y - (pb.y + pb.h) : x ? x.y : null;
    out.push(`${d.t.padEnd(36)} ${r0(d.y)} ${r0(x?.y)} ${r0(x ? x.y - d.y : null)}${flag(x ? x.y - d.y : null)} | ${r0(d.h)} ${r0(x?.h)}${flag(x ? x.h - d.h : null)} | ${r0(d.x)} ${r0(x?.x)}${flag(x ? x.x - d.x : null)} | ${r0(d.w)} ${r0(x?.w)} | ${r0(sd)} ${r0(sb)} ${r0(sb != null ? sb - sd : null)}${flag(sb != null ? sb - sd : null)}${x ? '' : '  NOT FOUND in the built section'}`);
    pd = d; if (x) pb = x;
  }
  const extra = B.parts.filter((x) => !rows.some((r) => r.b === x));
  if (extra.length) out.push(`built parts not in the design list: ${extra.map((x) => `"${x.t}" @${Math.round(x.y)}`).join(', ')}`);
  out.push(`lines/rules: design ${JSON.stringify(D.lines)} | built ${JSON.stringify(B.lines)}`);
  return out;
}

if (process.argv[1] && /section-compare\.mjs$/.test(process.argv[1])) {
  const A = process.argv.slice(2);
  const [site, urlId, designFile] = A;
  const many = A[3] === '--pairs';
  const PAIRS = pairsOf(A.slice(3));
  const width = Number(A[5]); // (the width is the 6th word in both forms)
  const phone = width < 600;
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const ctx = await b.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone });
    const scroll = async (t, rest = 800) => t.evaluate(async (ms) => { for (let y = 0; y < document.body.scrollHeight; y += 500) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); } scrollTo(0, 0); await new Promise((r) => setTimeout(r, ms)); }, rest);
    const load = async (url) => { const t = await ctx.newPage(); await t.goto(url, { waitUntil: 'load', timeout: 120000 }); await t.waitForTimeout(1500); await scroll(t); return t; };
    // the design WITH its photos (design-file.mjs) and the built page as a visitor on a password preview (1 Dec 2026,
    // Bloom: empty design frames and "section not found" on the lock screen)
    const dt = await load(pathToFileURL(await (await import('./design-file.mjs')).openableDesign(designFile)).href);
    const builtUrl = `${site.replace(/\/$/, '')}/${urlId}`;
    const bt = await load(`${builtUrl}?nocache=${Date.now()}`);
    if ((await (await import('./finish-page.mjs')).unlock(bt, builtUrl)) !== 'open') await scroll(bt, 0);
    // W4 (3 Dec 2026): a design made from a block list (meta layout-list) has Squarespace's own markup: read it like the page
    const designBuilt = await dt.evaluate(() => !!document.querySelector('meta[name="layout-list"]'));
    // the built page is read in ONE place for every pair: the visitor page, else (a password-protected or private
    // trial site shows a clean browser only its password page, 28 Nov, Bloom) a same-origin frame of the real width in
    // the signed-in shared browser. Read-only.
    let reader = bt; let sb = null; let v = null;
    if (!(await bt.evaluate(() => document.querySelectorAll('section[data-section-id]').length))) {
      const origin = new URL(site).origin;
      sb = await chromium.connectOverCDP(process.env.SQSP_SHARED_CDP ?? 'http://127.0.0.1:9555', { timeout: 120000 });
      v = await sb.contexts()[0].newPage();
      await v.setViewportSize({ width, height: phone ? 844 : 900 });
      await v.goto(`${origin}/robots.txt`, { waitUntil: 'domcontentloaded', timeout: 90000 });
      await v.evaluate(({ src, w, h }) => { document.documentElement.innerHTML = '<head><style>html,body{margin:0;overflow:hidden}</style></head><body></body>'; const f = document.createElement('iframe'); f.id = 'v'; f.src = src; f.style.cssText = `border:0;display:block;width:${w}px;height:${h}px`; document.body.appendChild(f); }, { src: `${origin}/${urlId}?nocache=${Date.now()}`, w: width, h: phone ? 844 : 900 });
      let fr = null; for (let i = 0; i < 120 && !fr; i++) { await v.waitForTimeout(500); fr = v.frames().find((f) => f !== v.mainFrame() && f.url().includes(`/${urlId}`)); }
      if (!fr) { await v.close().catch(() => {}); await sb.close().catch(() => {}); throw new Error('the built page did not load in the signed-in view'); }
      await fr.waitForLoadState('load', { timeout: 90000 }).catch(() => {}); await v.waitForTimeout(1500);
      await scroll(fr);
      reader = fr;
      console.log('(the site is password-protected: the built page was read through the signed-in shared browser)');
    }
    try {
      for (const [ds, bs] of PAIRS) {
        if (many) console.log(`=== PAIR ${ds} ${bs} ===`);
        const D = await dt.evaluate(parts, { n: ds, built: designBuilt });
        const B = await reader.evaluate(parts, { n: bs, built: true });
        if (!D || !B) { if (!many) throw new Error('section not found'); console.log('compare failed: section not found'); continue; }
        for (const l of compareLines(D, B, width)) console.log(l);
      }
    } finally { if (v) await v.close().catch(() => {}); if (sb) await sb.close().catch(() => {}); }
  } finally { await b.close(); }
}
