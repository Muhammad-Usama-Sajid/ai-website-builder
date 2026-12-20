import { BANNED_PHRASES, BODY_FONTS, HEADING_FONTS } from './checks.js';
import { pagesSchema, skeleton, slotGuide, tplLinks } from './template.js';

const str = { type: 'string' };
const arr = (items) => ({ type: 'array', items });
const obj = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });

const BRIEF_FIELDS = [
  ['businessName', 'Business name'],
  ['niche', 'Industry / niche'],
  ['location', 'Location / area served'],
  ['goal', 'Main goal of the website'],
  ['services', 'Services'],
  ['audience', 'Customers'],
  ['tone', 'Tone wanted'],
  ['brandColors', 'Brand colours / colour preferences'],
  ['facts', 'True facts that may be stated (experience, qualifications, awards, guarantees)'],
  ['referenceSites', 'Reference sites the client likes'],
  ['notes', 'Raw notes / client message'],
];

/** The client brief exactly as entered. This is the only source of facts. */
export function briefText(brief) {
  return BRIEF_FIELDS.filter(([key]) => String(brief[key] ?? '').trim())
    .map(([key, label]) => `${label}:\n${String(brief[key]).trim()}`)
    .join('\n\n');
}

function intakeBlock(intake) {
  if (!intake) return '';
  return `\n\nTHE BRIEF'S FIELDS (if they disagree with the brief above, the brief wins):\n${JSON.stringify(intake, null, 2)}`;
}

const copyRules = (tpl) => `RULES FOR ALL COPY
1. Facts come only from the client brief. Never invent statistics, client counts, years in business, awards, certifications, guarantees, prices, turnaround times, team member names, testimonials or locations. If a detail would help but is not in the brief, write around it.
2. Be specific to this business and its customers. A sentence that could sit on any competitor's site must be rewritten or cut.
3. Lead with what the customer gets. Say what is done, for whom, and what changes for them.
4. Plain, confident language. No hype, no exclamation marks, no emojis, no rhetorical questions in headings.
5. Never use these phrases or close variants: ${BANNED_PHRASES.join('; ')}.
6. Headings use sentence case and have no full stop at the end.
7. Stay within every character limit. Shorter is fine.
8. Button text names the action ("Book a consultation", "See our services"), never "Click here", "Learn more" or "Submit".
9. Button links must be one of: ${tplLinks(tpl).join(', ')}.
10. No placeholders, square brackets or notes to the reader. Every value must be ready to publish.
11. Image keywords describe a real photograph a stock library would have (subject, setting, light). No text, logos or brand names in images.`;

// ---------------------------------------------------------------- strategy (Claude)

export const strategySchema = obj({
  positioning: str,
  audience: str,
  voice: obj({ adjectives: arr(str), do: arr(str), avoid: arr(str) }),
  pillars: arr(obj({ title: str, detail: str })),
  tagline: str,
  palette: obj({ background: str, surface: str, text: str, muted: str, accent: str, accent_contrast: str, dark: str }),
  palette_rationale: str,
  fonts: obj({ heading: { type: 'string', enum: HEADING_FONTS }, body: { type: 'string', enum: BODY_FONTS } }),
  image_direction: str,
  page_notes: obj({ home: str, about: str, services: str, contact: str }),
});

export function strategyPrompt(brief, intake) {
  return {
    system:
      'You are the brand strategist and art director at a small web studio that builds premium Squarespace sites for local and independent businesses. You make decisive, specific choices that a copywriter and a designer can act on without asking questions.',
    prompt: `Create the brand strategy for this client's website.

CLIENT BRIEF
${briefText(brief)}${intakeBlock(intake)}

WHAT TO DECIDE
- positioning: one or two sentences. Who this business is for and why they are the right choice, using only facts from the brief.
- audience: who the site speaks to and what they care about when choosing.
- voice: 3 to 5 adjectives, 3 to 5 "do" guidelines and 3 to 5 "avoid" guidelines, each concrete enough to check a sentence against.
- pillars: exactly 3 messages the site keeps returning to. Each has a short title and a detail line grounded in the brief.
- tagline: a short line for the footer, max 60 characters. No invented claims.
- palette: seven hex colours (#RRGGBB).
    background: main page background, light.
    surface: alternate section background, a quiet tint of the background.
    text: headings and body text on the light backgrounds, contrast at least 7:1 on background.
    muted: secondary text, contrast at least 4.5:1 on background.
    accent: buttons and links. One considered colour that suits the trade and the tone.
    accent_contrast: text on accent buttons, contrast at least 4.5:1 on accent.
    dark: background of dark sections and the footer.
  If the brief gives brand colours, build the palette around them. Otherwise choose colours that fit this trade and tone, and avoid the default tech look (saturated blue or purple on white).
- palette_rationale: one sentence on why these colours fit.
- fonts: one heading font and one body font from the allowed lists, paired to match the voice.
- image_direction: two sentences describing the photography (subjects, light, mood) so every image feels like one set.
- page_notes: for each of home, about, services and contact, one or two sentences on what that page must get across and which facts from the brief belong there.

Do not invent facts about the business.`,
    schema: strategySchema,
  };
}

// ---------------------------------------------------------------- draft (Gemini, or Claude as fallback)

function strategyBlock(strategy) {
  const { palette, palette_rationale: _r, fonts: _f, ...forWriters } = strategy;
  return JSON.stringify(forWriters, null, 2);
}

export function draftPrompt(tpl, brief, intake, strategy, { withSkeleton = true, previousErrors = null } = {}) {
  const locale = intake?.locale ?? 'en-US';
  const fix = previousErrors
    ? `\n\nYOUR PREVIOUS ATTEMPT HAD THESE PROBLEMS. Fix all of them:\n${previousErrors.map((e) => `- ${e.where} ${e.message}`).join('\n')}`
    : '';
  const shape = withSkeleton
    ? `\n\nOUTPUT\nReply with one JSON object and nothing else: no markdown, no code fences, no commentary. Use exactly this structure, filling every value:\n${JSON.stringify(skeleton(tpl))}`
    : '';
  return {
    system:
      'You are a senior website copywriter at a small web studio that builds premium sites for local and independent businesses. You write clear, specific, persuasive copy and you never invent facts.',
    prompt: `Write all the copy for this client's four-page website.

CLIENT BRIEF
${briefText(brief)}${intakeBlock(intake)}

BRAND STRATEGY (follow it)
${strategyBlock(strategy)}

SPELLING: ${locale}

${copyRules(tpl)}

CONTENT TO WRITE
Every page, section and field below must be filled.

${slotGuide(tpl)}${shape}${fix}`,
    schema: obj({ pages: pagesSchema(tpl) }),
  };
}

// ---------------------------------------------------------------- polish (Claude)

const seoSchema = (tpl) => obj(Object.fromEntries(tpl.pages.map((page) => [page.id, obj({ title: str, description: str })])));

// The client's own written copy wins over every writing rule (owner, 2026-11-23).
const clientCopyBlock = (docs) => (docs ? `THE CLIENT'S OWN DOCUMENTS (read them first)
${docs}

THE CLIENT'S WORDS COME FIRST
Where these documents give website copy for a page or section (headlines, taglines, paragraphs, lists, button labels), use it EXACTLY: the same words, the same order, the client's capitals and punctuation (e.g. "EARN EVERYTHING."). Only fit it into the fields: put each heading, line and paragraph in the field that matches it, and split a long passage across neighbouring fields; never paraphrase, shorten into your own words, "improve" or merge it. This outranks the rules above on sentence case, full stops, length and specificity. Write new text ONLY for fields the client's copy does not cover, in the client's voice, and say which fields those are in edit_notes. Notes to the designer in the documents (layout, photos, colours) are not copy.

` : '');

export function polishPrompt(tpl, brief, intake, strategy, draft, feedback, clientDocs = '') {
  const locale = intake?.locale ?? 'en-US';
  const note = String(feedback ?? '').trim();
  return {
    system:
      'You are the editor-in-chief at a small web studio that builds premium sites for local and independent businesses. A draft reaches you before it goes to a paying client. You rewrite whatever is weak and you remove anything the client did not tell us.',
    prompt: `Edit this website copy draft into the final version that goes to the client.

CLIENT BRIEF (the only source of facts)
${briefText(brief)}${intakeBlock(intake)}

BRAND STRATEGY
${strategyBlock(strategy)}

SPELLING: ${locale}

${copyRules(tpl)}

FIELD LIMITS
${slotGuide(tpl)}

${clientCopyBlock(clientDocs)}DRAFT
${JSON.stringify(draft)}
${note ? `\nFEEDBACK FROM THE STUDIO OWNER ON THE PREVIOUS VERSION (apply it):\n${note}\n` : ''}
HOW TO EDIT
1. Check every claim against the brief. Remove or rewrite anything the brief does not support: numbers, years, awards, guarantees, prices, timings, names.
2. Rewrite generic lines so they could only be about this business. Replace vague benefit words with what actually happens.
3. Make the voice consistent with the strategy across all four pages. The home hero heading is the most important line on the site; make it the strongest.
4. Vary sentence openings and rhythm. Avoid three-part lists used as filler and repeated sentence patterns across sections.
5. Do not repeat the same phrase or the same call to action wording in neighbouring sections.
6. Keep every field within its limit and keep the list counts valid.
7. Keep what is already good. Do not change lines only to change them.

Return the complete final copy for every field, plus:
- "seo": for each page, the search-result title (30 to 60 characters, includes the business name) and description (110 to 155 characters, one or two plain sentences on what the page offers). The same fact rules apply: nothing that is not in the brief.
- "edit_notes": up to five short notes on the most important changes you made or any fact you would ask the client to confirm.`,
    schema: obj({ pages: pagesSchema(tpl), seo: seoSchema(tpl), edit_notes: arr(str) }),
  };
}

// ---------------------------------------------------------------- write (Claude, no draft)

/**
 * Final copy in one pass, straight from the strategy. Used when no draft model
 * is set up, so a site still costs two Claude calls.
 */
export function writePrompt(tpl, brief, intake, strategy, feedback, clientDocs = '') {
  const locale = intake?.locale ?? 'en-US';
  const note = String(feedback ?? '').trim();
  return {
    system:
      'You are the lead copywriter and editor at a small web studio that builds premium sites for local and independent businesses. What you write goes to a paying client without another editor seeing it, so you hold yourself to a finished standard and you never state anything the client did not tell us.',
    prompt: `Write the final copy for this client's four-page website.

CLIENT BRIEF (the only source of facts)
${briefText(brief)}${intakeBlock(intake)}

BRAND STRATEGY (follow it)
${strategyBlock(strategy)}

SPELLING: ${locale}

${copyRules(tpl)}

CONTENT TO WRITE
Every page, section and field below must be filled.

${slotGuide(tpl)}
${note ? `\nINSTRUCTIONS FROM THE STUDIO OWNER (apply them):\n${note}\n` : ''}
${clientCopyBlock(clientDocs)}
HOW TO WORK
1. Plan the whole site first: what each page must do, and which facts from the brief belong on which page. A fact should land where it helps most, not be repeated on every page.
2. Write the home hero heading first and make it the strongest line on the site.
3. After writing, edit your own work as a strict editor would before returning it:
   - Check every claim against the brief. Remove anything it does not support: numbers, years, awards, guarantees, prices, timings, names.
   - Rewrite any line that could sit on a competitor's site.
   - Vary sentence openings and rhythm. No three-part lists used as filler, no repeated sentence patterns across sections.
   - No phrase or call-to-action wording repeated in neighbouring sections.
   - Every field within its limit, every list count valid.

Return the complete final copy for every field, plus:
- "seo": for each page, the search-result title (30 to 60 characters, includes the business name) and description (110 to 155 characters, one or two plain sentences on what the page offers). The same fact rules apply: nothing that is not in the brief.
- "edit_notes": up to five short notes for the studio owner: any fact you would ask the client to confirm, and anything you chose to leave out because the brief did not support it.`,
    schema: obj({ pages: pagesSchema(tpl), seo: seoSchema(tpl), edit_notes: arr(str) }),
  };
}
