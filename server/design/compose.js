// The design step: ONE Claude call writes the whole site's design plan from the client brief and
// the final copy, then free checks, safe fixes and screenshots follow (no more model calls).
//   designPrompt(client, copy)             -> { system, prompt, schema }   client: { brief, strategy, pages, photos }
//   composeDesign(clientId)                -> the plan, saved to data/clients/<id>/design.json
//   startDesign(job)                       -> runs compose -> checks -> autoFix -> screenshots in
//                                             the background and keeps progress on job.design
import fs from 'node:fs';
import path from 'node:path';
import { briefText } from '../prompts.js';
import { claudeJson } from '../providers/claude.js';
import { designPictures } from '../card-brief.js';
import { addLog, getJob, jobDir, readArtifact, saveJob, writeArtifact } from '../store.js';
import { notify } from '../team.js';
import { loadTemplate } from '../template.js';
import { AttentionError, DATA, HttpError, config, readJson } from '../util.js';
import { autoFix, checkPlan, factText } from './checks.js';
import { catalogue } from './components.js';
import { ICON_NAMES } from './icons.js';
import { planSchema } from './plan-schema.js';
import { DESKTOP, charShare, fontPx, rowPitch, spanWidth } from './grid.js';
import { saveSharedButtonCss } from './treatments.js';
import { prepareLogos, readLogos } from './logos.js';
import { mockupSegments, screenshotMockup } from './mockup.js';
import { critiquePlan, designSystemText, studyReferences } from './artdirector.js';
import { fitPlan } from './fit.js';


// NO GRID RULEBOOK, NO COUNTED LAYOUTS (owner, 6 Dec 2026, work order 5 CHANGE: "free design comes back"; "server/design/
// compose.js must NOT send the grid rulebook or the counted gold layouts into any design request").
// The three functions that read the old study were removed; the designs became plain when they started from rules.
// test/design-no-rulebook.test.js.

/** The owner's own corrections (squarespace/build-rules.js, design areas): they outrank everything else. */
// Owner, 2026-11-23: "the design is almost like On the Go Consulting; is a wrong instruction saved?". The
// corrections he made by hand on that landing page were sent to EVERY design as "outranking everything",
// look rules included (pills, icon cards, half-width photos, cream). Now: layout mechanics always; the
// look rules (area Design) only as defaults for a card with no design direction of its own.
export async function ownerCorrections({ look = true } = {}) {
  try {
    const { BUILD_RULES } = await import('../../squarespace/build-rules.js');
    const areas = look ? ['Layout', 'Design', 'Header & footer'] : ['Layout', 'Header & footer'];
    return BUILD_RULES.filter((r) => areas.includes(r.area) && !/Squarespace editor|toolbar|Button pack|Site Styles|Animations|Mobile View|Edit Site|tweaks/i.test(r.rule + r.how)).map((r) => '- ' + r.rule).join(String.fromCharCode(10));
  } catch { return ''; }
}

// ---------------------------------------------------------------- house style evidence


// ---------------------------------------------------------------- the prompt

/** Rough sizes so the plan's rows match the text it holds (same numbers the checks use). */
function sizeGuide(headingFont = '') {
  const col = spanWidth(2, 3) + 11; // one column plus its gap
  const per = (kind, share) => (col / (fontPx(kind) * share)).toFixed(1);
  const hs = charShare({ heading: true, font: headingFont });
  return `At 1440px wide one column is about ${Math.round(col)}px and one row about ${rowPitch(DESKTOP).toFixed(0)}px.
Characters per line per column spanned: body text ~${per('p', 0.52)}, large text ~${per('large', 0.52)}, h1 ~${per('h1', hs)}, h2 ~${per('h2', hs)}, h3 ~${per('h3', hs)}${headingFont ? ` (for ${headingFont})` : ''}; uppercase headings fit about a fifth fewer.
Keep a heading and its paragraph in ONE text block where they belong together; separate blocks leave gaps when the estimate is generous.
Rows per line: h1 ~${(fontPx('h1') * 1.2 / rowPitch()).toFixed(2)}, h2 ~${(fontPx('h2') * 1.2 / rowPitch()).toFixed(2)}, h3 ~${(fontPx('h3') * 1.25 / rowPitch()).toFixed(2)}, body ~${(fontPx('p') * 1.6 / rowPitch()).toFixed(2)}; add about half a row between paragraphs.
Heights in rows (desktop): button 2; line 1; eyebrow 1; icon 2 (circle 3); stats 4; marquee 2; icon-row chips 2, plain 4-5, cards 5-6; compare (rows + 1) x 1.5; feature-cards 3 across in 11 columns about 10; accordion 2 per question.`;
}

/** The only code-block components the prompt offers; the rest stay valid for older plans. */
export const PROMPT_COMPONENTS = ['eyebrow', 'icon', 'icon-row', 'feature-cards', 'marquee', 'compare', 'stats'];

/** The client's attached photos (image files on the card), as { name, stored }. */
export function clientPhotos(job) {
  return (job?.attachments ?? [])
    .filter((a) => a.kind === 'file' && /^image\/(jpeg|png|webp|gif)$/i.test(String(a.type ?? '')) && a.stored)
    .map(({ name, stored }) => ({ name, stored }));
}

/** name -> the photo's file on disk (for the mockup), or null when no attachment has that name. */
export function photoFileFor(job) {
  const photos = clientPhotos(job);
  const logos = readLogos(job.id);
  return (name) => {
    const want = String(name ?? '').trim().toLowerCase();
    const hit = photos.find((p) => p.name.toLowerCase() === want);
    if (hit) return path.join(jobDir(job.id), 'files', hit.stored);
    return logos.find((l) => l.name.toLowerCase() === want)?.file ?? null; // a cleaned logo (transparent PNG)
  };
}

export function designPrompt(client, copy) {
  const { brief, strategy = null, pages = [], photos = [], instructions = [], landing = false, feedback = '', logos = [], ownLook = false } = client;
  const photoNames = [...new Set(photos.map((p) => String(typeof p === 'string' ? p : p?.name ?? '').trim()).filter(Boolean))];
  const sp = strategy?.palette;
  const suggested = ownLook
    ? `Take the colours from the card's design direction EXACTLY (if it says white, the lightest colour is pure white #FFFFFF, not cream; if it says black, the darkest is near-black). ${sp ? `The brand strategy suggested: lightest ${sp.background}, light ${sp.surface}, accent ${sp.accent}, dark ${sp.dark}, darkest ${sp.text}; fonts ${strategy.fonts?.heading} / ${strategy.fonts?.body}. Use them only where they match the card.` : ''}`
    : sp ? `Suggested from the brand strategy: lightest ${sp.background}, light ${sp.surface}, accent ${sp.accent}, dark ${sp.dark}, darkest ${sp.text}. Fonts: ${strategy.fonts?.heading} / ${strategy.fonts?.body}.` : 'No brand strategy yet: choose colours and fonts that fit the trade and tone.';
  const pageList = pages.length ? pages.map((p) => `${p.title} (slug "${p.path}", copy key "${p.id}"${p.purpose ? `; must contain: ${p.purpose}` : ''})`).join(', ') : Object.keys(copy?.pages ?? {}).join(', ');
  return {
    system:
      'You are the senior web designer at a small studio that builds premium Squarespace 7.1 sites in Fluid Engine. You turn finished copy into a build-ready layout plan: exact grid positions, colour themes and Squarespace blocks (code only where the blocks cannot do it). Your plans are built by a script exactly as written, so every position must be deliberate and nothing may be invented.',
    prompt: `Design every page of this client's website as a plan the build script can follow.

CLIENT BRIEF (the only source of facts)
${briefText(brief)}
Contact details: ${[brief.phone, brief.email, brief.address, brief.hours].filter(Boolean).join(' | ') || 'none given'}

FINAL COPY (use it; shorten or split it, never add claims)
${JSON.stringify(copy?.pages ?? {})}

${feedback ? `THE OWNER DID NOT LIKE THE LAST DESIGN. WHAT MUST CHANGE (this outranks everything below; make the change clearly visible):
${feedback}

` : ''}${instructions.length ? `THE STUDIO OWNER'S INSTRUCTIONS FOR THIS CLIENT (from the card; follow them)\n${instructions.map((t) => `- ${t}`).join('\n')}\n\n` : ''}${landing
  ? 'PAGES: a landing page plus its contact / booking page. Page 1: title "Home", slug "/". The copy above was written for several pages: merge the best of ALL of it into this one page (8 to 11 sections). Order: hero, services (what is offered), about / founder, why choose us, how it works, commitments or proof, FAQ, closing call to action. Page 2: title "Contact", slug "/contact": a short heading section, then the form block beside the contact details from the brief, then nothing else (3 sections at most). Every "book", "inquire" or "contact" button links to "/contact"; mailto: only for an email address shown as text.'
  : `PAGES: ${pageList}. One plan page per copy page, same order, with those slugs.`}

BRAND: ${suggested}

${client.corrections ? `LAYOUT CORRECTIONS (the owner fixed built pages by hand: follow these for positions, overlaps and spacing. They do NOT decide this site's look)
${client.corrections}

` : ''}
CLIENT PHOTOS: ${photoNames.length ? photoNames.join(', ') : 'none attached'}

LOGOS (the client's own, cleaned by the tool: transparent PNGs, use the exact name; image source "client", fit "fit"): ${logos.length ? logos.map((l) => `${l.name} = ${l.what || 'logo'} [${l.width}x${l.height}; ${l.on === 'dark' ? 'has white parts: ONLY on dark or black sections' : l.on === 'light' ? 'has black parts: ONLY on white or light sections' : 'reads on any section'}]`).join('; ') : 'none on the card'}
${logos.length ? '- styles.logo: the logo for the site HEADER (it must read on the hero theme). Use the logos where a real brand would: header, footer, the section a sub-brand belongs to (e.g. its own wordmark beside its section), never as decoration everywhere.' : '- styles.logo: "" (no logo on the card).'}

TYPE SCALE (styles.type, Squarespace's own heading sizes, the same on the live site): pick them for THIS site from the card's direction and the reference pictures. A bold athletic or editorial look with huge display headlines: h1 6.5 to 8, h2 3.6 to 4.8, h3 1.8 to 2.4, weight 700 to 900 in a font that has it. A calm professional look: h1 3 to 4, h2 2.4 to 3, h3 1.7 to 2. The rows a heading needs follow from its size: px = (value - 1) x 17.3 + 16 at 1440 wide; a line is about 1.0 to 1.1 x px tall for values over 3.6, one row is about 40px.

TREATMENTS (styles.treatments): choose photo and card corners, soft shadows, and heading accents from the references for the preview. Use the closest native Squarespace Design settings for photos and cards and native text formatting for headings. Use shared CSS for a button arrow. Use native layout and typography for spacing, position, sizes and line height.

GRID (Fluid Engine, desktop)
- col and row are grid LINES [start, end], end exclusive. Columns: lines 1 to 27; content sits on lines 2 to 26 (1-2 and 26-27 are side margins, only for full-bleed images and shapes). Rows start at 1.
- ${sizeGuide(strategy?.fonts?.heading).split('\n').join('\n- ')}
- Text blocks grow downward when their text needs more rows. Plan each text block at the rows it needs, then leave ONE spare row before the next block below it in the same columns. One spare row above a button is enough, never more than 2. A button starts on or below the line where the text above it ends: never overlap.
- An eyebrow is 1 row tall (e.g. r4-5) and the heading starts on the next line (r5).
- Blocks must not overlap by accident. DELIBERATE layering is Squarespace's own strength, use it where the direction calls for depth: a block listed AFTER another sits on top of it (Fluid Engine layers), so a card, stat panel or text block may overlap the edge of a photo, a photo may overlap a coloured panel, a photo may stand on an offset accent shape as a frame. Never put text over the busy part of a photo, and never let two text blocks overlap. Side-by-side blocks otherwise share rows but not columns.
- Spacing: the same number of empty rows above the first block and below the last: 3 in big sections (content starts on row 4, the section ends 3 rows after the last block), 1 in thin strips (row 2, 1 row after).
- Phones stack blocks top to bottom, then left to right, full width (blocks on a shape stay on it). A picture beside text must come first on phones: start it on a higher row than the text, or on the same row on the left.

COLOUR THEMES (per section; Squarespace makes them from the 5-colour palette)
white / white-bold: lightest background (bold = headings in the dark colour). light / light-bold: light background. dark / dark-bold: dark background, light text. black / black-bold: darkest background. bright: accent background. bright-inverse: accent text on lightest.
Alternate light and dark sections for rhythm; most sections light, one or two dark or bright for emphasis.

BLOCKS: use Squarespace's own blocks for everything they can do
- text: html with <h1> (exactly one per page, in the first section), <h2>, <h3>, <p>, <p class="sqsrte-large">, <p class="sqsrte-small">, <strong>, <em>, <a href>, <ul><li>. Centre with style="text-align:center" on the element. Every heading, paragraph and list is a text block.
- button: text max 26 characters naming the action (never "Learn more", "Click here", "Submit"); link = one of the plan's slugs, tel: or mailto:; style primary (filled, the main action), secondary (outline, a second action), tertiary (text link). Side-by-side buttons are 5 to 6 columns wide each.
- image: source "client" with file = the exact name of a CLIENT PHOTO and query "", or source "stock" with a 4 to 8 word query (real subject, setting, light; no text or logos) and file "". alt = what it shows. fit "fill" for photos (cropped to the block), "fit" for images with text or logos (shown whole).
- shape: a coloured panel: style = a Squarespace shape style (rectangle for cards and panels; circle, arched-window, egg etc. only as a deliberate decorative shape), colour = a palette role, radius 0 to 40 px (one radius for the whole site, matching the button shape).
- line: a thin divider in the section's text colour, 1 row tall.
- code: ONLY for what the blocks above cannot make, as these components: { "type": "code", "component": "<name>", "props": {...} }
${catalogue(PROMPT_COMPONENTS)}
  Icon names: ${ICON_NAMES.join(', ')}.
  Do not use the section-title, steps or cta-banner components: build those from text, shapes and buttons. feature-cards only for 2 to 4 short reasons/promises (never for services with bullet lists).
- CODED PARTS, the owner's budget (2026-11-23: "amazing design made in Squarespace; up to 20-25% coded sections, never fully coded"): build with Squarespace's blocks first; then up to ONE QUARTER of a page's sections (rounded down, at least 1) may carry a coded part where code makes the design premium and blocks cannot: an angled or cut-corner photo frame (<img> with clip-path), a stat or score card with real numbers from the copy, a logo strip, a layered photo collage, a scrolling marquee. A coded part is a raw { "component": "html", "html": "..." } block: self-contained HTML with a scoped <style> (class names starting with the section's purpose word), the palette's hex colours and the heading font, images only by the exact client file or logo name in src (e.g. src="WhatsApp Image ….jpeg"), no scripts, readable on phones (it fills its block's width). Headings, paragraphs and buttons around it stay normal blocks so the client can edit them; small components (eyebrow, icon) do not count toward the budget.

CARDS AND PANELS (shapes)
- A card = a shape with a text block (h3 + p) on top of it in the same grid area, optionally an icon component above the text or a button below it. A call-to-action panel = shape + text + button(s). Services, reasons, steps and quotes from the copy are cards.
- The section's blocks are stacked in list order (first = bottom), so list each shape BEFORE the blocks on it. Keep blocks one column in from the shape's sides and one row in from its top and bottom.
- Text on a shape keeps the section's text colours, so pick a shape colour that text reads on: lightest or light shapes in white and light sections, dark or darkest shapes in dark and black sections.
- Cards in a row: same width, same rows, EDGE TO EDGE on shared grid lines (3 cards: c2-10, c10-18, c18-26; 2 cards: c2-14, c14-26; never an empty column between cards). The gutter comes from the section "gap": column 24 to 28 for a row of cards, column 17 and row 17 for a 2 x 2 grid (stacked cards share lines too: r7-12 then r12-17). Sections without cards keep gap 11 / 11.
- Plan each card ONE row taller than its text needs (text starts 1 row below the card top and ends at least 1 row above its bottom). Never more than 2 lines of h3 in a narrow card: widen the card instead.
- A closing call-to-action panel in a dark or black section is an "accent" shape (a dark panel disappears on a dark section).

IMAGES
- Use every CLIENT PHOTO where it fits best; one photo may be used again with a different crop (other block proportions). Only when the client's photos run out use source "stock".
- With few or no client photos, design with more colour panels, shapes and text-led sections rather than many stock photos.

RULES
1. No facts, numbers, names, prices, years, awards, guarantees or reviews that are not in the brief or the copy. Stats only for figures stated there; if there are fewer than 2 such figures, do not use the stats component.
2. Every page: a strong first section, then sections that each do one job, ending with a call to action (the contact page ends with the contact details). Home: 6 to 9 sections; other pages: 3 to 6.
3. Unless the card's direction or the reference pictures show another structure, mix layouts like the owner's best sites: split hero (image on one half starting at or above the text's first row, so phones show it first; text on the other half), centred heading over cards, image beside text, a dark band with stats or icons, a closing panel. Do not repeat the same layout in neighbouring sections.
4. Use only the devices THIS site's direction calls for. An eyebrow label is optional: at most 2 on a page, never above every heading. Each section should look different from the one before, not repeat "label, heading, paragraph, button" beside a photo.
5. headerButton: the site's main action, linking to the contact / booking page (e.g. "Book a consultation" -> "/contact").
7. FAQ: questions and answers always go in ONE accordion block (heading and a button on the left c2-10, the accordion on the right c12-26). Never a long text block of questions.
8. Three or four reasons / promises (title + one sentence each): cards, never h3 + p stacked in one text block. A feature-cards component with 3 columns needs at least 20 grid columns, 2 columns at least 12: never squeeze cards beside a photo.
9. A picture beside text usually takes half the width (c2-14 and text c15-26, or mirrored); full-bleed photos, wide crops and photo bands are fine where the direction asks for them.
10. footer: one section shown on every page: the business name as a heading, one line about the business, contact details from the brief (as text), the main page links as text links, and "© <year> <business name>". Darkest theme ("black") unless the design says otherwise. Content starts on row 2, 1 empty row below.
6. notes: up to 5 short notes for the studio owner (choices to confirm, photos to source).`,
    schema: planSchema,
  };
}

// ---------------------------------------------------------------- running it

const STATUS = { running: 'running', done: 'done', attention: 'attention' };
// The last design request per card (prompt, pictures), for the look-and-fix rounds in runDesign.
const lastCompose = new Map();

/** The owner's own instructions on the card: its description and its comments (oldest first). */
export function cardInstructions(job) {
  const card = readArtifact(job.id, 'card');
  const desc = String(job.description ?? '').trim();
  // A long description was read in full by the card step: its digest goes in, not a cut-off piece of it.
  const fromCard = card ? [
    card.summary && `What this client and site are about: ${card.summary}`,
    card.designNotes && `Design direction (from the owner, the client and the reference pictures): ${card.designNotes}`,
    card.pictures?.length && `What each picture on the card is: ${card.pictures.map((p) => `${p.name} = ${p.kind}: ${p.what}`).join('; ')}`,
    card.pages?.length && `What each page must contain: ${card.pages.map((p) => `${p.title} (${p.path}): ${p.purpose}`).join(' | ')}`,
  ] : [];
  return [...(card && desc.length > 4000 ? [] : [desc]), ...fromCard, ...(job.comments ?? []).map((c) => c.text)]
    .map((t) => String(t || '').replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 40).map((t) => t.slice(0, 6000));
}

/** True when the card (details, description or comments) asks for a single landing page. */
export function wantsLandingPage(job) {
  const text = [...cardInstructions(job), job.brief?.notes, job.brief?.goal].join(' ');
  return /\b(landing[- ]page|one[- ]page(r| site| website)?|single[- ]page)\b/i.test(text) && !/\bnot (a |just )?(landing|one|single)[- ]page/i.test(text);
}

/** One Claude call for the whole site's design plan, saved as design.json. */
// scope: 'all' = every page in one call; 'home' = only the Home page (plus site styles, header, footer), so the
// owner approves the look first; 'rest' = every other page, matching the approved Home page exactly.
export async function composeDesign(clientId, { log = () => {}, feedback = '', scope = 'all' } = {}) {
  const job = getJob(clientId);
  if (!job) throw new HttpError(404, 'Client not found');
  const final = readArtifact(clientId, 'final');
  if (!final?.pages) throw new HttpError(409, 'Write the copy before designing the site');
  const strategy = readArtifact(clientId, 'strategy');
  let pages = [];
  try { pages = loadTemplate(job.template).pages.map(({ id, title, path: p, purpose }) => ({ id, title, path: p, purpose })); } catch { /* the copy's own page keys are used */ }
  // The reference pictures and the client's logos. A card with references or a written design direction
  // has its OWN look: then the owner's past sites (house style, real sections, look rules) are not sent.
  const images = await designPictures(job).catch(() => []);
  const refs = images.filter((i) => /design reference|main picture/i.test(i.name)).length;
  const ownLook = refs > 0 || String(readArtifact(clientId, 'card')?.designNotes ?? '').trim().length > 200;
  const logos = await prepareLogos(job, { log }).catch((err) => { log(`Logos not cleaned (${err.message.split('\n')[0]})`); return []; });

  const instructions = cardInstructions(job);
  const landing = !String(job.template ?? '').startsWith('job:') && wantsLandingPage(job); // the card step already chose the pages
  if (landing) pages = [{ id: 'home', title: 'Home', path: '/' }, { id: 'contact', title: 'Contact', path: '/contact' }];
  const allPages = pages;
  const previous = scope === 'rest' ? readArtifact(clientId, 'design')?.plan : null;
  if (scope === 'rest' && !previous?.pages?.length) throw new HttpError(409, 'Design the Home page first');
  const home = previous?.pages?.[0];
  if (scope === 'home') pages = pages.slice(0, 1);
  if (scope === 'rest') pages = pages.filter((p) => p.path !== home.slug);
  if (!pages.length) throw new HttpError(409, 'There are no other pages to design');
  const copy = scope === 'all' ? final : { ...final, pages: Object.fromEntries(pages.map((p) => [p.id, final.pages[p.id]]).filter(([, v]) => v)) };
  const scopeNote = scope === 'home'
    ? `THIS RUN: design ONLY the Home page. The owner approves its look before the other pages are designed. Still return the site-wide styles, header button and footer. Buttons may link to every page of the site: ${allPages.map((p) => p.path).join(', ')}.

`
    : scope === 'rest'
      ? `THIS RUN: design the pages listed under PAGES (not Home). The owner APPROVED the Home page design below: return its styles, header button and footer UNCHANGED, and use the same section themes, rhythm, spacing, components and button style, so the whole site reads as one design.
APPROVED DESIGN: ${JSON.stringify({ styles: previous.styles, headerButton: previous.headerButton, footer: previous.footer, homePage: home })}

`
      : '';
  const request = designPrompt({ brief: job.brief, strategy, pages, photos: clientPhotos(job).map((p) => p.name), instructions, landing, feedback, logos, ownLook, corrections: await ownerCorrections({ look: !ownLook }) }, copy);
  // The reference pictures decide the look (owner, 2026-11-23: the design ignored his Dribbble references).
  const refNote = refs ? `THE LOOK: ${refs} reference picture(s) the owner chose are attached (plus the client's logos). Design THIS site in their visual language: the same type scale and weight (very large, heavy display headings; one key word highlighted in the accent), the same shapes (rounded or angular photo frames, framed hero, cards that overlap photos), the same components (bold stat blocks, pill buttons with an arrow, numbered lists with arrows, program lists), the same density and rhythm. Re-colour it in this client's palette and fill it with this client's real content and photos; never copy the references' words, sport or brand. The client's own logo shows the brand's character: carry the same attitude through the type, shapes and spacing. A design that looks like a generic template, or like another client's site, fails, even if every rule below is met.

` : '';
  // A. The art director's design system, studied once from the references (cached per card).
  const system = refs ? await studyReferences(job, images, { log }).catch((err) => { log(`Reference study failed (${err.message.split('\n')[0]}); designing from the pictures directly`); return null; }) : null;
  request.prompt = scopeNote + designSystemText(system) + refNote + request.prompt;
  log(`Design brief: ${ownLook ? "this card's own direction and references (the owner's past sites are not used)" : "no direction on the card: the client material and the copy only"}; ${logos.length} logo(s)`);
  log(`Writing the design plan (Claude ${config.models?.design?.model ?? 'sonnet'}, prompt ${Math.round(request.prompt.length / 1000)}k characters, ${images.length} reference pictures${feedback ? ', with your changes' : ''}${scope === 'home' ? ', Home page only' : scope === 'rest' ? `, ${pages.length} pages in the Home page's style` : ''})`);
  const model = config.models?.design?.model ?? config.models?.polish?.model ?? 'sonnet';
  const { data: answer, usage } = await claudeJson({ ...request, model, images });
  lastCompose.set(clientId, { request, images, refs });
  // The other pages join the approved Home page; its styles, header and footer stay exactly as approved.
  const plan = scope === 'rest'
    ? { ...previous, pages: [home, ...(answer.pages ?? []).filter((p) => p.slug !== home.slug)], notes: [...(previous.notes ?? []), ...(answer.notes ?? [])] }
    : answer;
  job.usage.claudeCalls += 1;
  job.usage.claudeOutputTokens += usage.outputTokens;
  saveJob(job);
  writeArtifact(clientId, 'design', { plan, scope, generatedAt: new Date().toISOString(), model, usage, feedback: feedback || null });
  return plan;
}

/** Brief + final copy as one text, for the invented-number check. */
export function clientFacts(job) {
  const final = readArtifact(job.id, 'final');
  return factText(job.brief, final ? { pages: final.pages, seo: final.seo } : null);
}

/** Footer lines for the mockup: only contact details the client gave. */
export const footerLines = (brief) => [brief.address, brief.phone, brief.email, brief.hours].map((v) => String(v ?? '').trim()).filter(Boolean);

/**
 * compose -> checks -> autoFix -> checks again -> screenshots, recorded on job.design. With
 * `reuse`, an existing design.json plan is checked and screenshotted again without a Claude call.
 */
async function runDesign(job, { reuse = false, feedback = '', scope = 'all' } = {}) {
  const log = (message, level) => addLog(job, message, level);
  const design = job.design;
  const step = (stage, message) => { design.stage = stage; saveJob(job); log(message); };
  try {
    let saved = reuse ? readArtifact(job.id, 'design') : null;
    if (!saved?.plan) {
      step('compose', 'Designing the site layout (Claude)');
      await composeDesign(job.id, { log, feedback, scope });
      saved = readArtifact(job.id, 'design');
    }
    const facts = clientFacts(job);
    const photos = [...clientPhotos(job).map((p) => p.name), ...readLogos(job.id).map((l) => l.name)];
    const outDir = path.join(jobDir(job.id), 'design');
    const shoot = (p) => screenshotMockup(p, outDir, { siteName: job.brief.businessName, footerLines: footerLines(job.brief), photoFile: photoFileFor(job) });
    // Check -> safe fixes -> draw -> fit every block to its REAL measured height (owner, 2026-11-23:
    // "spacing is bad") -> draw again.
    const finish = async (orig) => {
      step('checks', 'Checking the design plan');
      const before = checkPlan(orig, { facts, photos });
      const fixed = autoFix(orig);
      let p = fixed.plan;
      const changes = [...fixed.changes];
      step('screenshots', 'Taking mockup screenshots');
      let { shots, problems, measured } = await shoot(p);
      const fitted = fitPlan(p, measured);
      if (fitted.changes.length) {
        step('screenshots', `Fitting ${fitted.changes.length} section(s) to their real content and drawing again`);
        p = fitted.plan;
        changes.push(...fitted.changes);
        ({ shots, problems } = await shoot(p));
      }
      return { plan: p, before, after: checkPlan(p, { facts, photos }), changes, shots, problems };
    };
    let original = saved.original ?? saved.plan;
    let { plan, before, after, changes, shots, problems } = await finish(original);
    // C. Look and fix: Claude sees its own mockup beside the references and corrects the plan
    // (a fresh Home design only; config.design.critiqueRounds, default 1, at most 2).
    const ctx = lastCompose.get(job.id);
    const rounds = Math.min(2, Math.max(0, Number(config.design?.critiqueRounds ?? 1)));
    const critiques = [];
    if (!reuse && ctx?.refs && scope === 'home' && rounds) {
      for (let round = 1; round <= rounds; round++) {
        step('critique', `Looking at the mockup next to the references and fixing it (Claude, round ${round} of ${rounds})`);
        const segs = await mockupSegments(plan, { pageSlug: plan.pages[0].slug, siteName: job.brief.businessName, footerLines: footerLines(job.brief), photoFile: photoFileFor(job) });
        const c = await critiquePlan(job, plan, segs, ctx.images, { request: ctx.request, log, round });
        job.usage.claudeCalls += 1;
        job.usage.claudeOutputTokens += c.usage?.outputTokens ?? 0;
        critiques.push({ round, differences: c.differences, at: new Date().toISOString() });
        log(`Round ${round}: ${c.differences.slice(0, 3).join(' | ')}`);
        original = c.plan;
        ({ plan, before, after, changes, shots, problems } = await finish(original));
      }
    }
    // Prepare shared button styling without replacing an existing stylesheet.
    saveSharedButtonCss(jobDir(job.id), plan.styles);
    writeArtifact(job.id, 'design', {
      ...saved, original, plan, checkedAt: new Date().toISOString(),
      checks: { before, after }, fixes: changes, render: problems, ...(critiques.length ? { critiques } : {}),
    });
    Object.assign(design, {
      status: STATUS.done, stage: null, finishedAt: new Date().toISOString(),
      errors: after.errors.length, warnings: after.warnings.length, fixes: changes.length,
      scope: reuse ? (design.scope ?? 'all') : scope === 'rest' ? 'site' : scope, pagesDone: plan.pages.length, pagesTotal: (() => { try { return loadTemplate(job.template).pages.length; } catch { return plan.pages.length; } })(),
      layoutProblems: problems.filter((p) => p.kind === 'overlap' || p.kind === 'overflow').length,
      shots: shots.map((s) => ({ page: s.page, view: s.view, file: path.basename(s.file) })),
      attention: null,
    });
    saveJob(job);
    const summary = `Design ready: ${after.errors.length} to fix, ${after.warnings.length} to check, ${changes.length} fixed automatically`;
    log(summary);
    notify(after.errors.length ? 'attention' : 'ready', job, summary);
  } catch (err) {
    Object.assign(design, {
      status: STATUS.attention, stage: null, finishedAt: new Date().toISOString(),
      attention: err instanceof AttentionError ? { kind: err.kind, message: err.message, actions: err.actions } : { kind: 'error', message: err.message, actions: ['retry'] },
    });
    saveJob(job);
    log(`Design failed: ${err.message}`, 'error');
    notify('attention', job, `Needs you: ${err.message}`);
  }
}

/** Starts the design step for a card in the background and returns the card straight away. */
export function startDesign(job, { reuse = false, feedback = '', scope = 'home' } = {}) {
  if (!['all', 'home', 'rest'].includes(scope)) throw new HttpError(400, 'Unknown design scope');
  if (job.design?.status === STATUS.running) throw new HttpError(409, 'The design is already being made');
  if (!readArtifact(job.id, 'final')?.pages) throw new HttpError(409, 'Write the copy before designing the site');
  if (reuse && !readArtifact(job.id, 'design')?.plan) throw new HttpError(409, 'There is no design plan to check yet');
  job.design = { status: STATUS.running, stage: 'queued', startedAt: new Date().toISOString(), finishedAt: null, scope: reuse ? job.design?.scope : scope };
  saveJob(job);
  void runDesign(job, { reuse, scope, feedback: String(feedback ?? '').trim().slice(0, 20000) });
  return job;
}
