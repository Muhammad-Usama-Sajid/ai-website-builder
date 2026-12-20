// WORK ORDER 3, W3 B-E (3 Dec 2026). Each test fails on the tool before W3:
//   B: the report listed every item alone (zz-phase8-hard: the same +18px card gap 6 times) - now grouped by cause;
//   C: a photo filling its card to the edge was "LOOK box-edge (media) 0px" (zz-proof2 round 1: the card was taken out);
//   D: an owner-approved gradient heading (a code part with a real h2) was a CODE TEXT fault;
//   E: trello-sync wrote a new "WORK on" line while an open line of the same card waited (Lumo's twice, 3 Dec).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { causeGroups, causeLines, causeOf, approvedCodeText } from '../squarespace/finish-page.mjs';
import { mediaFillsCard } from '../squarespace/quick-compare.mjs';
import { approvedCodeBlocks } from '../squarespace/code-rules.mjs';
import { addWorkLine } from '../scripts/trello-work.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('W3 B: the same kind and reason on several cards / widths is ONE cause; the open count does not change', () => {
  const open = [
    'SPACE GAP 1440px s2 "A visit": "The visit is free" -> "We come to the house" design 14px, built 32px (+18px)',
    'SPACE GAP 1440px s2 "A visit": "You see a drawing first" -> "Within a week" design 14px, built 32px (+18px)',
    'SPACE GAP 1440px s2 "A visit": "We fit what we make" -> "The two joiners" design 14px, built 32px (+18px)',
    'SPACE GAP 390px s2 "A visit": "The visit is free" -> "We come to the house" design 15px, built 33px (+18px)',
    'SPACE GAP 1440px s3 "Questions": "QUESTIONS" -> "What people ask" design 20px, built 9px (-11px)',
    'UNDERLINE 1440px s4 "Tell us": 4 text(s) / link(s) are underlined, the design has no underline: "01632", "hello@x"',
    'UNDERLINE 390px s4 "Tell us": 4 text(s) / link(s) are underlined, the design has no underline: "01632", "hello@x"',
    'PARTS TEXT COLOUR (design y=168) "Your first visit": design rgb(214,168,116), built rgb(206,206,197) [at 1440px]',
    'PARTS TEXT COLOUR (design y=538) "Three things": design rgb(176,122,69), built rgb(34,33,31) [at 1440px]',
  ];
  const g = causeGroups(open);
  assert.equal(g.reduce((n, x) => n + x.count, 0), open.length, 'every item in exactly one cause');
  assert.deepEqual(g.map((x) => x.count), [4, 2, 1, 1, 1]);
  assert.deepEqual([g[0].kind, g[0].widths.sort(), g[0].deltas], ['SPACE GAP', [1440, 390], [18]]);
  assert.notEqual(causeOf(open[0]).key, causeOf(open[4]).key, '+18px and -11px are two causes');
  assert.notEqual(causeOf(open[7]).key, causeOf(open[8]).key, 'two different design colours are two causes');
  const lines = causeLines(g);
  assert.match(lines[0], /^- CAUSE 1: SPACE GAP .* - x4 at 1440px, 390px, differences \+18px$/);
  assert.equal(lines.filter((l) => l.startsWith('  - ')).length, open.length, 'every open item is still written');
  const src = fs.readFileSync(path.join(ROOT, 'squarespace', 'finish-page.mjs'), 'utf8');
  assert.match(src, /OPEN item\(s\)\$\{open\.length \? ` in \$\{report\.causes\.length\} cause\(s\)/, 'the report heading counts the causes');
});

test('W3 C: a photo filling its card to the edge (as the design draws it) is no box-edge fault; a photo NEAR an edge still is', () => {
  const card = { L: 100, R: 506, T: 300, B: 556 };
  assert.equal(mediaFillsCard({ L: 100, R: 506, T: 300, B: 400, hasText: false }, card, 20), true, 'top of the card, flush on 3 sides');
  assert.equal(mediaFillsCard({ L: 101, R: 505, T: 301, B: 400, hasText: false }, card, 20), true, 'within 2px');
  assert.equal(mediaFillsCard({ L: 100, R: 498, T: 300, B: 400, hasText: false }, card, 20), false, '8px from the right side: a slip');
  assert.equal(mediaFillsCard({ L: 100, R: 300, T: 330, B: 400, hasText: false }, card, 20), false, 'flush on one side only');
  assert.equal(mediaFillsCard({ L: 100, R: 506, T: 300, B: 400, hasText: true }, card, 20), false, 'a TEXT on the edge stays a fault');
  // the browser runs the same rule: quick.mjs sends its source with measureInPage, every measuring call uses it
  // the measuring code moved unchanged to quick-measure.mjs (W5, 4 Dec 2026); quick.mjs imports measureCall from it
  const q = fs.readFileSync(path.join(ROOT, 'squarespace', 'quick-measure.mjs'), 'utf8').replace(/\r\n/g, '\n');
  assert.match(fs.readFileSync(path.join(ROOT, 'squarespace', 'quick.mjs'), 'utf8'), /import \{ measureCall\b[^}]*\} from '\.\/quick-measure\.mjs';/);
  assert.match(q, /function measureInPage\(\{ watch, cards = \[\] \}, mediaFillsCard = \(\) => false, look = \{\}\)/); // cards: owner W5H; look: owner look review, 4 Dec 2026
  assert.match(q, /if \(mediaFillsCard\(a, s, room\)\) continue;/);
  assert.match(q, /measureCall = \(args\) => `\(\$\{measureInPage\.toString\(\)\}\)\(\$\{JSON\.stringify\(args\)\}, \$\{mediaFillsCard\.toString\(\)\}, \{ aloneOnLastLine: /); // + the look review's rules (4 Dec 2026)
  assert.doesNotMatch(q, /frame\.evaluate\(measureInPage/, 'no call without the rule');
  // the sent source compiles as one expression
  const body = q.slice(q.indexOf('function measureInPage('), q.indexOf('\n}\n', q.indexOf('function measureInPage(')) + 2);
  assert.doesNotThrow(() => new Function(`return (${body})`)); // eslint-disable-line no-new-func
  assert.doesNotThrow(() => new Function(`return (${mediaFillsCard.toString()})`)); // eslint-disable-line no-new-func
});

const L = (x1, x2, y1, y2) => ({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 } });
const page = (html) => ({ regions: [{ sections: [{ id: 's1', fluidEngineContext: { gridContents: [{ content: { value: { id: 'sec_c1', definitionName: 'website.components.code', value: { html } } }, layout: { desktop: L(1, 8, 0, 2), mobile: L(1, 8, 0, 2) } }] } }] }] });
const GH = '<h2 class="gh">Calm care</h2><style>.gh{background:linear-gradient(90deg,#0E2A3B,#4B3157);-webkit-background-clip:text;color:transparent}</style>';
const OK = [{ kind: 'code', match: 'class="gh"', name: 'gradient heading', _approval: { via: 'comment', commentId: 'c1' } }];

test('W3 D: an owner-approved code part with a real heading tag is no CODE TEXT fault; without approval or tag it stays', () => {
  const item = 'CODE TEXT s2 "Calm" [c1]: heading "Calm care" is inside a code block (must be a native block)';
  const approved = approvedCodeBlocks(page(GH), { page: 'home', allowed: OK });
  assert.deepEqual(approved, [{ id: 'sec_c1', heading: true }]);
  const r = approvedCodeText([item, 'SPACE GAP x'], approved);
  assert.deepEqual(r.open, ['SPACE GAP x']);
  assert.match(r.accepted[0], /owner-approved code part with a real heading tag .* counts in the CODE SHARE/);
  // not approved: stays a fault
  assert.deepEqual(approvedCodeBlocks(page(GH), { page: 'home', allowed: [] }), []);
  assert.deepEqual(approvedCodeText([item], []).open, [item]);
  // approved but the words are not in a heading tag: stays, and says so
  const div = GH.replace('<h2 class="gh">Calm care</h2>', '<div class="gh">Calm care</div>');
  const noTag = approvedCodeText([item], approvedCodeBlocks(page(div), { page: 'home', allowed: OK }));
  assert.match(noTag.open[0], /keep its words in a real heading tag/);
  // free words alone approve nothing new (W2 F): a save-mode check gives no approved block
  assert.deepEqual(approvedCodeBlocks(page(GH), { page: 'home', allowed: [{ kind: 'code', match: 'class="gh"', ownerDecision: 'fine', _approval: { via: null } }] }), []);
});

test('W3 E: news of a card goes onto its open, unclaimed line; a new line only when none waits', () => {
  const head = '# Trello inbox\n\n';
  const a = '- [x] 2026-12-01T10:00 WORK on "x" -> our card mxA "A" (u) (times UTC)';
  const b = '- [ ] 2026-12-03T03:24 WORK on "x" (Trello list "In Progress") -> our card mxA "A" (u) (times UTC)';
  const c = '- [ ] 2026-12-03T04:00 WORK on "y" -> our card mxB "B" (u) (times UTC) -- claimed by auto-work 2026-12-03T04:01';
  const text = `${head}${a}\n${b}\n${c}\n`;
  const m = addWorkLine(text, '2026-12-03T08:24 WORK on "x" (Trello list "In Progress") -> our card mxA "A" (u)', 'mxA');
  assert.equal(m.merged, true);
  assert.equal(m.text.split('\n').filter((l) => l.startsWith('- [ ]')).length, 2, 'no new line');
  assert.match(m.text, /03:24 WORK on .* \| MORE NEWS 2026-12-03T08:24 WORK on .* \(times UTC\)\n/);
  // the card's only open line is claimed (being worked): a new line
  const n = addWorkLine(text, '2026-12-03T09:00 WORK on "y" -> our card mxB "B" (u)', 'mxB');
  assert.equal(n.merged, false);
  assert.match(n.text, /\n- \[ \] 2026-12-03T09:00 WORK on "y" -> our card mxB "B" \(u\) \(times UTC\)\n$/);
  // no inbox yet: the head first
  assert.equal(addWorkLine('', 'e -> our card mxC', 'mxC', { head }).text, `${head}- [ ] e -> our card mxC (times UTC)\n`);
  // the sync uses it for WORK lines
  const sync = fs.readFileSync(path.join(ROOT, 'scripts', 'trello-sync.mjs'), 'utf8');
  assert.match(sync, /WORK on .*\{ card: job\.id \}\);/);
  assert.match(sync, /addWorkLine\(fs\.existsSync\(INBOX\)/);
});

test('owner N2 (3 Dec 2026): every desktop-only text without a phone copy is LISTED in the report; a phone-copy twin is not', async () => {
  const { pageStats, statsLines } = await import('../squarespace/code-rules.mjs');
  const t = (id, html, d, m) => ({ content: { value: { id, definitionName: 'website.components.html', value: { engine: 'wysiwyg', html } } }, layout: { desktop: { ...L(1, 8, 0, 2), ...d }, mobile: { ...L(1, 8, 0, 2), ...m } } });
  const doc = { regions: [{ sections: [{ id: 's1', fluidEngineContext: { gridContents: [
    t('d1', '<p>Open Monday to Friday</p>', {}, { visible: false }), // desktop only, no copy
    t('d2', '<h2>Calm care close to home</h2>', {}, { visible: false }), t('p2', '<h3>Calm care close to home</h3>', { visible: false }, {}), // a phone copy pair
    t('x', '<p>Both</p>', {}, {}),
  ] } }] }] };
  const s = pageStats(doc);
  assert.deepEqual(s.desktopOnly.map((x) => x.id), ['d1']);
  const lines = statsLines(s);
  assert.ok(lines.includes('- desktop-only texts (hidden on phone, no phone copy): 1 (owner N2, 3 Dec 2026: only where the APPROVED phone design leaves the text out; say each one to him)'));
  assert.ok(lines.includes('  - d1: "open monday to friday"'));
});

test('owner N5 (3 Dec 2026): the one accordion part shows the answer at full width on every site (his Solopreneur rules)', async () => {
  const { accordionCss, componentPartCheck } = await import('../squarespace/recipes/native-component-css.mjs');
  const font = (size, lh) => ({ family: 'x', size, lineHeight: lh, weight: '400', letterSpacing: 0, transform: 'none', style: 'normal' });
  const acc = (open) => ({ count: 2, line: { top: null, bottom: { width: 1, style: 'solid', color: 'rgb(0, 0, 0)' } }, title: { ...font(20, 28), padding: [20, 0, 20, 0] }, control: null, open });
  const wide = accordionCss(acc({ gap: 0, bottom: 24, width: 1000, ratio: 1, text: font(16, 24) }));
  assert.match(wide, /\.accordion-item__dropdown \{[^}]*width: 100% !important;[^}]*max-width: 95% !important;/);
  assert.match(wide, /\.accordion-item__description \{[^}]*display: block !important;[^}]*max-width: 100% !important;/);
  assert.match(wide, /\.accordion-item__description p \{[^}]*white-space: normal !important;[^}]*overflow-wrap: break-word !important;/);
  assert.equal(componentPartCheck(`/* native component: accordion */\n${wide}`).ok, true);
  // a design whose open text is narrower keeps its own max-width (no 100% over it)
  const narrow = accordionCss(acc({ gap: 0, bottom: 24, width: 620, ratio: 0.6, text: font(16, 24) }));
  assert.match(narrow, /max-width: 620px !important;/);
  assert.doesNotMatch(narrow, /\.accordion-item__description \{[^}]*max-width: 100%/);
  // with no measured open state the answer is still full width
  assert.match(accordionCss(acc(null)), /\.accordion-item__description \{[^}]*width: 100% !important;/);
});
