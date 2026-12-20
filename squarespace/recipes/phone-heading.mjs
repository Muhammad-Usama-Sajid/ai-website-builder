// RECIPE: A SMALLER HEADING ON PHONES (1 Dec 2026, Lumo's finish gate: after the site styles gave H1 the design's
// desktop size (7.02rem), Squarespace makes it 77-81px on a phone (its own formula: (size - 1) x 1.2vh + 1rem); the
// design's phone H1 is about 58px -> "big-text" + "broken-word" faults on every page). Site styles cannot set a phone
// size alone, and custom CSS is only for buttons and gradients (owner rule), so the owner's way for big phone text
// (feedback-look-checks.md 3) is used: a PHONE-ONLY COPY of the heading with a smaller native tag (h2 by default),
// the copy hidden on desktop, the original hidden on phones. Same place, same layer, same text and colours.
//   node squarespace/recipes/phone-heading.mjs <page doc.json> <page urlId> <out job.json> [--tag h2|h3] [--compare <free-design.html>] [--list] [<block id end> ...]
// No block ids = every text block with an <h1> that is shown on phones and has no phone copy yet.
// The job then goes through quick.mjs (try, then --write); quick.mjs cannot show added blocks in the try: look at the
// pictures after the save.
import fs from 'node:fs';
import path from 'node:path';
import { isMain, parseArgs } from './common.mjs';
import { gridSections } from './image-cards.mjs';

const lines = (l) => (l?.start && l?.end ? [l.start.x + 1, l.end.x + 2, l.start.y + 1, l.end.y + 2] : null);
const shortId = (g) => String(g.content.value.id).split('_').pop();
const textOf = (html) => String(html ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

/** The html with every <h1> made the given tag (attributes, spans and colours kept). */
export function retag(html, tag = 'h2') {
  return String(html).replace(/<h1(\s|>)/g, `<${tag}$1`).replace(/<\/h1>/g, `</${tag}>`);
}

/** True when a block's html already has a phone copy beside it (same text, shown on phones only, smaller tag). */
function hasPhoneCopy(section, g) {
  const t = textOf(g.content.value.value?.html);
  return section.fluidEngineContext.gridContents.some((o) => o !== g && o.layout?.desktop?.visible === false && o.layout?.mobile?.visible !== false
    && !/<h1/.test(o.content.value.value?.html ?? '') && textOf(o.content.value.value?.html) === t);
}

/** The change list: per section, the original hidden on phones + an added phone-only copy with the smaller tag. */
export function phoneHeadingChanges(doc, { ids = [], tag = 'h2' } = {}) {
  const out = []; const found = [];
  gridSections(doc).forEach((s, i) => {
    const blocks = []; const add = [];
    for (const g of s.fluidEngineContext.gridContents) {
      const html = g.content.value.value?.html;
      if (typeof html !== 'string' || !/<h1[\s>]/.test(html)) continue;
      const id = shortId(g);
      if (ids.length && !ids.includes(id)) continue;
      if (!ids.length && (g.layout?.mobile?.visible === false || hasPhoneCopy(s, g))) continue;
      const m = lines(g.layout?.mobile); const d = lines(g.layout?.desktop);
      if (!m || !d) continue;
      blocks.push({ id, mvis: false });
      add.push({ type: 'text', html: retag(html, tag), d, m, mvis: true, dvis: false, z: g.layout.mobile.zIndex ?? 30,
        ...(g.layout.mobile.verticalAlignment ? { va: g.layout.mobile.verticalAlignment } : {}),
        ...(g.layout.desktop.verticalAlignment ? { dva: g.layout.desktop.verticalAlignment } : {}) });
      found.push({ section: i + 1, id, full: g.content.value.id, text: textOf(html).slice(0, 60), m });
    }
    if (blocks.length) out.push({ n: i + 1, id: s.id.slice(0, 12), blocks, add });
  });
  // W2 C (work order 3, owner answer 16, 3 Dec 2026): a phone copy is saved only with its reason (the text STYLE must
  // differ on the phone); the reasons go into the job (code-rules.mjs layoutItem reads reasons.phoneCopies)
  const reasons = { phoneCopies: Object.fromEntries(found.map((f) => [f.full, `phone-heading: Heading 1 is too big on phones (Squarespace's phone size); the phone copy is ${tag}, the text style must differ`])) };
  return { sections: out, found, reasons };
}

if (isMain(import.meta.url)) {
  const { pos, opts, bools } = parseArgs(process.argv.slice(2), { values: ['tag', 'compare'], bools: ['list'] });
  const [docFile, page, outFile, ...ids] = pos;
  if (!outFile) { console.log('node squarespace/recipes/phone-heading.mjs <page doc.json> <page urlId> <out job.json> [--tag h2|h3] [--compare <free-design.html>] [--list] [<block id end> ...]'); process.exit(2); }
  const tag = String(opts.tag ?? 'h2');
  if (!/^h[2-4]$/.test(tag)) { console.log(`--tag must be h2, h3 or h4 (not ${tag})`); process.exit(2); }
  const raw = JSON.parse(fs.readFileSync(docFile, 'utf8'));
  const { sections, found, reasons } = phoneHeadingChanges(raw.doc ?? raw, { ids, tag });
  for (const f of found) console.log(`section ${f.section} block ${f.id} "${f.text}" phone ${JSON.stringify(f.m)} -> phone copy as ${tag}`);
  if (!found.length) { console.log('no H1 shown on phones without a phone copy'); process.exit(0); }
  if (bools.has('list')) process.exit(0);
  const compare = opts.compare ? { design: path.resolve(opts.compare), sections: sections.map((s) => [s.n, s.n]), widths: [1440, 390] } : undefined;
  fs.writeFileSync(outFile, JSON.stringify({ page, ...(compare ? { compare } : {}), changes: { sections }, reasons, widths: [1440, 1024, 390, 375, 360], shots: [1440, 390] }, null, 1));
  console.log(`job written: ${outFile}`);
}
