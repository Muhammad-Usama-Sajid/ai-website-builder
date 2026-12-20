// The art director: the two steps a human designer does that the tool never did (owner, 2026-11-23:
// "the references were achievable, but after the nth try we are still not close; something is missing").
//   studyReferences(job)  A. ONE call reads the owner's reference pictures properly (full size, nothing
//                            else to do) and writes this site's DESIGN SYSTEM: type scale, spacing rhythm,
//                            corner and photo treatment, buttons, components and section patterns, each
//                            mapped to Squarespace blocks / treatments / the 25% coded parts.
//                            Saved as design-system.json and reused (one call per card, not per redesign).
//   critiquePlan(...)     C. LOOK AND FIX: Claude sees screenshots of its own mockup beside the references,
//                            names the biggest differences and returns the corrected plan (max 2 rounds).
import fs from 'node:fs';
import path from 'node:path';
import { claudeJson } from '../providers/claude.js';
import { jobDir, readArtifact } from '../store.js';
import { config } from '../util.js';
import { planSchema } from './plan-schema.js';
import { treatmentsSchema } from './treatments.js';

const str = { type: 'string' };
const int = { type: 'integer' };
const num = { type: 'number' };
const bool = { type: 'boolean' };
const arr = (items, description) => ({ type: 'array', items, ...(description ? { description } : {}) });
const obj = (properties, description) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false, ...(description ? { description } : {}) });
const d = (schema, description) => ({ ...schema, description });

export const designSystemSchema = obj({
  look: d(str, 'the look in three plain sentences: mood, what makes it premium, what makes it this client'),
  type: obj({
    headingFont: d(str, 'Google font for headings that matches the references (e.g. a heavy condensed sans for a sporty look)'),
    bodyFont: d(str, 'Google font for body text'),
    h1: d(num, 'Squarespace Heading 1 value 2.6 to 8.5 (px at 1440 = (value-1) x 17.3 + 16); measure it from the references'),
    h2: d(num, 'Heading 2 value 2 to 6'),
    h3: d(num, 'Heading 3 value 1.4 to 3.2'),
    weight: d(int, 'heading weight 400 to 900'),
    uppercase: d(bool, 'headings in capitals'),
    notes: d(str, 'letter spacing, line height, how a key word is highlighted'),
  }),
  palette: obj({
    lightest: d(str, '#RRGGBB'), light: d(str, '#RRGGBB'), accent: d(str, '#RRGGBB'), dark: d(str, '#RRGGBB'), darkest: d(str, '#RRGGBB'),
    notes: d(str, "the CLIENT's colours (from the card) used in the references' proportions: where the accent goes, how much dark vs light"),
  }),
  treatments: treatmentsSchema,
  spacing: obj({
    sectionRows: d(int, 'empty grid rows above and below the content of a big section (one row is about 40px at 1440): the references\' rhythm'),
    density: { type: 'string', enum: ['airy', 'balanced', 'dense'] },
    notes: d(str, 'gaps between heading, text and buttons; card padding; how tight the grid feels'),
  }),
  components: arr(obj({
    name: str,
    seenIn: d(str, 'which reference'),
    describe: d(str, 'exactly what it looks like'),
    build: { type: 'string', enum: ['blocks', 'treatment', 'coded-part'], description: 'blocks = Squarespace text/image/button/shape blocks; treatment = a site-wide treatment above; coded-part = one of the page\'s few coded parts' },
    how: d(str, 'how to make it in a Squarespace Fluid Engine grid (block types, layering order, sizes)'),
  }), 'every component that gives the references their quality (8 to 14)'),
  sections: arr(obj({
    name: str,
    seenIn: d(str, 'which reference'),
    layout: d(str, 'the layout in grid terms: column spans of each part, layering, where photos bleed, alignment'),
    use: d(str, "which part of THIS client's content fits it"),
  }), 'section patterns to build the Home page from (7 to 10), in a good order'),
  avoid: arr(str, 'what would make it look generic or unlike the references'),
});

const SYSTEM = 'You are an art director at a studio that builds premium Squarespace sites. You read reference designs precisely, the way a designer measures a Dribbble shot before building it, and you translate them into a concrete design system the build team can follow exactly in Squarespace 7.1 Fluid Engine.';

/** A. The design system from the references (cached in design-system.json unless `force`). */
export async function studyReferences(job, images, { log = () => {}, force = false } = {}) {
  const file = path.join(jobDir(job.id), 'design-system.json');
  const refs = images.filter((i) => /design reference|main picture/i.test(i.name));
  if (!refs.length) return null;
  const key = refs.map((r) => `${r.name}:${r.data.length}`).join('|');
  if (!force) {
    try {
      const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (saved.key === key) return saved.system;
    } catch { /* not studied yet */ }
  }
  const card = readArtifact(job.id, 'card');
  log(`Studying the ${refs.length} reference design(s) into a design system (Claude, 1 call, kept for later redesigns)`);
  const prompt = `The studio owner chose the attached reference designs for this client. Study them closely (the pictures before the logos are the references; the rest are the client's logos).

CLIENT: ${job.brief.businessName}. ${card?.summary ?? ''}
DESIGN DIRECTION FROM THE CARD: ${card?.designNotes ?? '(none)'}

Write this client's design system so the site looks as premium as the references while being clearly THIS client (their colours, their logos, their photos, their words; never the references' sport, colours or brand):
- Measure the type: how big the hero headline is compared with the page width, the heading weight and case, the body size.
- Measure the rhythm: how much empty space a section has, how tight headings sit on text, card padding.
- Name every component and treatment that makes them look premium (photo crops, layered cards over photos, stat blocks, pill buttons with arrows, numbered lists, badges, logo strips, …) and say how each is made in Squarespace: with plain blocks (text, image, button, shape, line; blocks listed later sit on top), a site-wide treatment (the treatments field), or one of the few coded parts (at most a quarter of a page's sections).
- Give the section patterns for the Home page in a good order, each mapped to this client's content.`;
  const { data } = await claudeJson({ system: SYSTEM, prompt, schema: designSystemSchema, model: config.models?.design?.model ?? 'opus', images: images.slice(0, 8) });
  fs.writeFileSync(file, JSON.stringify({ key, studiedAt: new Date().toISOString(), system: data }, null, 2));
  return data;
}

/** The design system as prompt text for the layout call. */
export function designSystemText(sys) {
  if (!sys) return '';
  const t = sys.type;
  return `THE DESIGN SYSTEM FOR THIS SITE (the art director measured the references; follow it exactly)
Look: ${sys.look}
Type: headings ${t.headingFont} weight ${t.weight}${t.uppercase ? ', capitals' : ''}, body ${t.bodyFont}. Use styles.type h1 ${t.h1}, h2 ${t.h2}, h3 ${t.h3}, weight ${t.weight}. ${t.notes}
Palette: lightest ${sys.palette.lightest}, light ${sys.palette.light}, accent ${sys.palette.accent}, dark ${sys.palette.dark}, darkest ${sys.palette.darkest}. ${sys.palette.notes}
Treatments (copy into styles.treatments): ${JSON.stringify(sys.treatments)}
Spacing: ${sys.spacing.sectionRows} empty rows above and below big sections; ${sys.spacing.density}. ${sys.spacing.notes}
Components:
${sys.components.map((c) => `- ${c.name} [${c.build}] (${c.seenIn}): ${c.describe} HOW: ${c.how}`).join('\n')}
Home page sections, in order:
${sys.sections.map((s, i) => `${i + 1}. ${s.name} (${s.seenIn}): ${s.layout} CONTENT: ${s.use}`).join('\n')}
Avoid: ${sys.avoid.join('; ')}

`;
}

/**
 * C. Look and fix: Claude compares screenshots of its own mockup with the references and returns the
 * corrected plan. `shots` are JPEG buffers of the mockup from top to bottom.
 */
export async function critiquePlan(job, plan, shots, images, { request, log = () => {}, round = 1 } = {}) {
  const refs = images.filter((i) => /design reference|main picture/i.test(i.name)).slice(0, 4);
  log(`Comparing the mockup with the references and fixing it (Claude, round ${round})`);
  const schema = obj({ differences: arr(str, 'the biggest visible differences from the references, most important first (6 to 10), each with the fix'), plan: planSchema });
  const prompt = `${request.prompt}

LOOK AND FIX (round ${round})
Your plan for this page is below, and it has been drawn: the attached pictures are first the owner's ${refs.length} reference design(s), then ${shots.length} screenshot(s) of YOUR mockup, top to bottom (desktop, half size).
Compare them like an art director: type scale and weight, empty space and rhythm, alignment to a clear grid, photo crops and treatments, layering, how rich the components are, colour balance, and anything that looks unfinished, cramped, empty or generic. Name the biggest differences, then return the COMPLETE corrected plan (same format) that fixes them. Keep the client's words, facts and photos; keep what already works; stay within the owner's rules above (Squarespace blocks first, at most a quarter of the sections with a coded part).

YOUR CURRENT PLAN
${JSON.stringify(plan)}`;
  const { data, usage } = await claudeJson({
    system: request.system,
    prompt,
    schema,
    model: config.models?.design?.model ?? 'opus',
    images: [...refs, ...shots.map((data, i) => ({ name: `mockup part ${i + 1}`, type: 'image/jpeg', data }))],
    timeoutMs: 1_500_000,
  });
  return { plan: data.plan, differences: data.differences, usage };
}
