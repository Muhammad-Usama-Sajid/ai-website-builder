// Step 0 of every site: Claude reads EVERYTHING on the card (description, comments, documents, archives,
// pictures, links) and returns the real brief, the pages the client needs, design notes and what each
// picture is. The form fields may be placeholders ("My name", "Wedding"); the card's material wins.
import fs from 'node:fs';
import path from 'node:path';
import { gatherCardMaterial, hasCardMaterial } from './card-material.js';
import { jobDir, readArtifact, saveJob, writeArtifact } from './store.js';
import { loadTemplate } from './template.js';

export const BRIEF_KEYS = [
  'businessName', 'niche', 'location', 'goal', 'services', 'audience', 'tone', 'brandColors', 'facts',
  'referenceSites', 'notes', 'phone', 'email', 'address', 'hours', 'testimonials',
];
const MAX_PAGES = 12;
const str = { type: 'string' };
const obj = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });

const schema = obj({
  brief: obj(Object.fromEntries(BRIEF_KEYS.map((k) => [k, str]))),
  pages: {
    type: 'array',
    items: obj({
      title: str,
      path: str,
      kind: { type: 'string', enum: ['home', 'about', 'services', 'info', 'contact'] },
      purpose: str,
    }),
  },
  design_notes: str,
  pictures: { type: 'array', items: obj({ name: str, kind: { type: 'string', enum: ['logo', 'photo', 'design-reference', 'screenshot', 'other'] }, what: str }) },
  summary: str,
  open_questions: { type: 'array', items: str },
});

function cardPrompt(job, material) {
  const form = BRIEF_KEYS.map((k) => `${k}: ${String(job.formBrief?.[k] ?? job.brief?.[k] ?? '').slice(0, 2000) || '(empty)'}`).join('\n');
  return {
    system: 'You are the project manager of a small studio that builds premium Squarespace websites. Before anyone writes or designs, you read every piece of material the studio owner collected for a client and turn it into one exact, complete brief. You never invent facts; you never drop facts the client gave.',
    prompt: `Read ALL the material below (the owner's description and comments, the client's own documents, the pictures, and the linked pages) and return the client's real brief.

THE FORM ON THE CARD (may be placeholders typed in a hurry, e.g. "My name" or a wrong industry: when the material says otherwise, the material wins)
${form}

HOW TO FILL THE BRIEF
- businessName: the client's real business / brand name.
- niche: their real industry, specific (e.g. "youth travel baseball program", not "sports").
- services: every program / service / offer, one per line, with the details given (ages, levels, seasons, prices if stated).
- facts: every true fact that may be published (founders, coaches, credentials, history, numbers, locations, partners), one per line. Copy them exactly; never invent.
- testimonials: real quotes only, with the person's name/role if given, one per line.
- notes: everything else a copywriter must know: the client's own page copy and wording from their brief (keep their exact wording where they supplied copy), requirements, things to avoid, calls to action, forms wanted, integrations, domain.
- tone, audience, goal, location, brandColors (hex values if given, else described from the logos), referenceSites (all reference links), phone, email, address, hours: from the material.
- Contact details: only the ones meant for the public website (the client's business contacts), not private notes.
Each field at most about 7,000 characters; prefer complete lists over prose.

PAGES: list every page the client's website needs, in menu order, as the client's brief describes it (their sitemap if they gave one). First page kind "home" with path "/". The contact / inquiry page has kind "contact". Use "about" for about / story / team pages, "services" for pages that list several programs or services, "info" for any other page (one program, events, FAQ, policies, a cause). Paths are short lowercase slugs like "/teams". At most ${MAX_PAGES} pages; if the client wants more, merge the smallest ones and say so in open_questions. "purpose": one sentence on what that page must contain, from the material.

design_notes: what the owner and the client said about the look (references, colours, style, "premium", animations, logo use), plus what you see in the design-reference pictures: layout, mood, colours, type. Concrete enough for a designer.

pictures: one entry per picture you were shown, with its exact name as given before it, what kind it is, and what it shows.

summary: 5 to 10 lines on who the client is and what this website must achieve.

open_questions: anything missing or contradictory the owner should confirm (do not stop because of them).

THE MATERIAL
${material.text}

${material.unread.length ? `NOT READ (for your information): ${material.unread.join('; ')}` : ''}`,
    schema,
  };
}

/** The client's own page set: each page wanted is a copy of the closest atelier page with its own title and path. */
export function buildJobTemplate(job, pages) {
  const base = loadTemplate('atelier');
  const byKind = { home: 'home', about: 'about', services: 'services', info: 'services', contact: 'contact' };
  const pick = (kind) => base.pages.find((p) => p.id === byKind[kind]) ?? base.pages[1];
  const used = new Set();
  const slug = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  let list = (pages ?? []).filter((p) => p && p.title).slice(0, MAX_PAGES);
  if (!list.some((p) => p.kind === 'home')) list.unshift({ title: 'Home', path: '/', kind: 'home' });
  if (!list.some((p) => p.kind === 'contact')) list.push({ title: 'Contact', path: '/contact', kind: 'contact' });
  list = [...list.filter((p) => p.kind === 'home').slice(0, 1), ...list.filter((p) => p.kind !== 'home')];
  const out = list.map((p) => {
    const tplPage = pick(p.kind);
    let pth = p.kind === 'home' ? '/' : `/${slug(p.path) || slug(p.title) || 'page'}`;
    let id = p.kind === 'home' ? 'home' : (slug(p.path) || slug(p.title) || 'page').replace(/-/g, '_');
    for (let n = 2; used.has(id) || used.has(pth); n++) { id = `${id}_${n}`; pth = `${pth}-${n}`; }
    used.add(id); used.add(pth);
    return { ...JSON.parse(JSON.stringify(tplPage)), id, title: String(p.title).slice(0, 40), path: pth, purpose: p.purpose ?? '' };
  });
  return { ...base, id: `job:${job.id}`, name: `${job.brief.businessName} pages`, pages: out };
}

/**
 * Read the card (once; again after "read the card again"). Updates job.brief, writes card.json and the
 * client's template.json, and points job.template at it. Returns the card digest, or null when the card
 * holds nothing beyond the form.
 */
export async function readCard(job, callClaude, { log = () => {}, model = 'sonnet' } = {}) {
  const saved = readArtifact(job.id, 'card');
  if (saved) return saved;
  if (!hasCardMaterial(job)) return null;
  job.formBrief ??= { ...job.brief }; // what the owner typed in the form, kept once
  const material = await gatherCardMaterial(job);
  log(`Reading the whole card (Claude): ${material.read.length} sources, ${material.images.length} pictures, ${Math.round(material.text.length / 1000)}k characters${material.unread.length ? `; not read: ${material.unread.length}` : ''}`);
  const data = await callClaude({ ...cardPrompt(job, material), images: material.images }, model);
  const brief = { ...job.brief };
  for (const k of BRIEF_KEYS) {
    const v = String(data.brief?.[k] ?? '').trim();
    if (v) brief[k] = v.slice(0, k === 'businessName' ? 120 : 8000);
  }
  job.brief = brief;
  const tpl = buildJobTemplate(job, data.pages);
  fs.writeFileSync(path.join(jobDir(job.id), 'template.json'), JSON.stringify(tpl, null, 2));
  job.template = tpl.id;
  saveJob(job);
  const digest = {
    readAt: new Date().toISOString(),
    read: material.read, unread: material.unread,
    pages: tpl.pages.map((p) => ({ id: p.id, title: p.title, path: p.path, purpose: p.purpose })),
    designNotes: data.design_notes ?? '', pictures: data.pictures ?? [], summary: data.summary ?? '', openQuestions: data.open_questions ?? [],
  };
  writeArtifact(job.id, 'card', digest);
  log(`Card read: ${brief.businessName}, ${tpl.pages.length} pages (${tpl.pages.map((p) => p.title).join(', ')})`);
  return digest;
}

/** Pictures for the design call: the design references and logos the card step found (at most 8). */
export async function designPictures(job) {
  if (!hasCardMaterial(job)) return [];
  const { images } = await gatherCardMaterial(job);
  return images.filter((i) => /design reference|main picture|logo|wordmark|brand/i.test(i.name)).slice(0, 8);
}
