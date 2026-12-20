// THE CHECK VERSION LOCK (TOOL-FIX-PLAN phase 2, owner 3 Dec 2026): the check set that decides "finished" has a
// version number. A site stores the version when its build starts; the finish gate refuses to judge that site with
// another version. So the checks can never change in the middle of a site again (Wellness: 13 pages, 221 check runs,
// 0 finished, because the gate changed during the work). A written "frozen gate" rule of 1 Dec was dropped after one
// day; this lock is code.
//
//   node squarespace/check-version.mjs start <clientId> ["note"]          store the current version (build start; never overwrites)
//   node squarespace/check-version.mjs show  <clientId>                   the site's version and the tool's
//   node squarespace/check-version.mjs move  <clientId> <version> "<why>" move a site to another version (owner's word only;
//                                                                         the old version and the reason stay in "history")
//   node squarespace/check-version.mjs fingerprint                        the fingerprint of the check set (for a new version)
//
// THE ONE DEFINITION of the checks: knowledge/CHECKS.md (written for CHECK_VERSION). A new check idea goes to
// knowledge/CHECK-BACKLOG.md, never into the code of a running version. Changing ANY limit or always-fail kind changes
// the fingerprint; test/check-version.test.js then fails until a NEW version number is added below (with its
// fingerprint) and CHECKS.md says what changed. Sites already started keep their version (the gate refuses them until
// the owner moves them).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { DATA } from '../server/util.js';

/** The version of the check set in this tool. */
export const CHECK_VERSION = 14;
/** The versions THIS tool judges, each by its own rules (owner 14 Dec 2026: "yes" to the new button checks for NEW sites;
 *  a site already started keeps its checks). v9 = v8 + the two link items (LINK_RULES), nothing else; so a v8 site is
 *  judged exactly as before (finish-page.mjs linkItems gets the site's version). Any other version: refused. */
export const JUDGES = [8, 9, 10, 11, 12, 13, 14];
// v10 (owner 14 Dec 2026, knowledge/PLAN.md): design-number compares are NOTES, the priority table, the phone card text
// room, thin lines in phone-space, the work list (squarespace/v10-rules.mjs V10_RULES); v8 / v9 sites judged as before
// v11 (owner 14 Dec 2026: "finish all in one"): the checks that waited for a new version, in ONE version
// (squarespace/v11-rules.mjs V11_RULES); v8 / v9 / v10 sites judged as before
// v12 (owner 17 Dec 2026, orla look review: "these kind of faults never happens again"): line on words, overlaps at
// 1000, drawn size (Scale), button stack / level, bottom room, the ring (squarespace/v12-rules.mjs V12_RULES); v8-v11 as before
// v13 (owner 18 Dec 2026: "the faults of my 26 orla screenshots must never happen on future sites"): cut picture, button
// indent, card words far in, link underline colour, room above, form gap, quote card, the site's usual gap
// (squarespace/v13-rules.mjs V13_RULES); v8-v12 as before (orla stays v12)
// v14 (owner 19 Dec 2026, his Northwind 2 + Brightleaf look: "next time these issues must not come again"): phone gap,
// unequal row, hero place, centred section / words past an edge, button pair, phone cut (squarespace/v14-rules.mjs
// V14_RULES, measured by squarespace/layout-facts.mjs); v8-v13 as before (Northwind 2 and Brightleaf stay v13 until his word). The v14 row = the code with the pending
// design-grid-match.mjs change of another session (19 Dec 19:00 UTC; HEAD + v14 alone gives a10481c01fa7)
/** The rules check version 9 added (owner answer, 14 Dec 2026; CHECKS.md "CHECK VERSION 9"). */
export const LINK_RULES = ['DEAD BUTTON: a button / link with no address, "", "#" or "javascript:" (it goes nowhere)', 'LINK lands nowhere: a link to <page>#<place> where that page has no such place (the visitor lands at the page top)'];
/** The rule check version 8 added (owner answer Q-LAYER-BACKING, 11 Dec 2026; CHECKS.md "CHECK VERSION 8"). */
export const P3_RULES = ["a SHAPE may lie below a photo (LAYER ORDER) when its layer is lower than the photo's on purpose and part of it shows outside the photo (a backing shape, the layered-photo look); text, buttons and other blocks on a photo stay above it"];
/** The rules check version 2 added (work order 3 W2; knowledge/CHECKS.md "CHECK VERSION 2"). */
/** The rules check version 3 changed (work order 3 W3 C / D; knowledge/CHECKS.md "CHECK VERSION 3"). */
/** The rules check version 4 added (W5, 4 Dec 2026: owner answers W5G / W5H and his look review; CHECKS.md section 7). */
/** The rules check version 6 added (Phase 2 of the owner's 5-phase plan, 10 Dec 2026; CHECKS.md "CHECK VERSION 6"). */
export const P2_RULES = ['8 no block outside the grid margins (list, starter, live check; a Scrolling band may run across)', '9 a phone text wrap / size is a native limit; a narrow phone text block and a phone Scale on a text are faults', '10 phone gap / align / space below off 24px or more, phone block-gap / phone-space / button-gap: blocking, never waived', '11 hero space 96 / 64px, layer order, the form button, links lost, the footer vs the approved footer', '12 an italic h3 is no script word; a native circle ring is no border', '16b a design element with a known native way built otherwise = BASIC KNOWLEDGE NOT USED'];
/** The rule check version 7 added (owner answer Q-P2-MARGINS, 10 Dec 2026; CHECKS.md "CHECK VERSION 7"). */
export const P2B_RULES = ['a photo (image block) may touch the page edge ONLY where the approved design shows it (list "bleed", set by the starter from the measured design); text, buttons and other content never; BASIC PHOTO AT THE PAGE EDGE when the page has it and the design does not'];
export const W5_RULES = ['the gate counts parts approved with the design (snapshot), like the save', 'inside ONE card title / text / link may sit in adjacent rows', 'button-gap: one empty row between a text and its button', "one-word-line: no single word alone on a paragraph's last line at 1440 / 1024 / 390", 'phone-space: no phone gap over 1.9x one empty grid row'];
export const W3_RULES = ['a photo filling its card to the card edge is no box-edge fault', 'an owner-approved code part with a real heading tag is no CODE TEXT fault'];
export const W2_RULES = ['hidden padding', 'offset: at most 20px, both devices, with a reason', 'offset not needed (measured)', 'phone copy: not needed / without a reason', 'combined text', 'repeat drift', 'real approvals (snapshot / board comment / before W2)'];
/** version -> fingerprint of its check set (checkSetFingerprint). A new version adds a row; rows are never edited. */
export const VERSIONS = {
  1: '54b91cf1e0a3', // 3 Dec 2026 night, phase 2: owner tolerances (text 2 / gaps 8 / sizes 16 / half a grid row), ALWAYS_FAIL, 3 Dec answers
  2: 'a8843aa2c900', // 3 Dec 2026, work order 3 W2: hidden padding, offset rules + OFFSET NOT NEEDED, phone copy, combined text, repeat drift, real approvals
  3: 'a4b6ceab58c1', // 3 Dec 2026, work order 3 W3: photo filling its card is no box-edge fault; an approved code part with a heading tag is no CODE TEXT fault
  4: 'a452922092d7', // 4 Dec 2026, W5: gate counts the approved-design snapshot (W5G), card gap inside one card (W5H), button-gap, one-word-line, phone-space (owner look review)
  5: '8b8db0b2f3b4', // 8 Dec 2026, item 14: ORIGINAL STRICT (the approved design vs the built page at 1440 + 390) is never waived
  6: 'c428734796c2', // 10 Dec 2026, Phase 2: margins, phone text / layout, hero space, layer order, form button, links, footer, knowledge use
  7: '4521214fd7b5', // 10 Dec 2026, owner answer Q-P2-MARGINS: a photo may touch the page edge only where the approved design shows it
  8: '15bbcafb1743', // 11 Dec 2026, owner answer Q-LAYER-BACKING: a shape set below a photo on purpose, part of it showing, is no LAYER ORDER fault
  9: '30881df27ecd', // 14 Dec 2026, owner answer: DEAD BUTTON and LINK lands nowhere (always fail); judged only on sites started on v9
  10: '81015a1a57a7', // 14 Dec 2026, owner's plan (knowledge/PLAN.md): design-number compares = notes, priority table, phone card text room, thin lines, work list
  11: 'ca56c5a2c40e', // 14 Dec 2026, owner: "finish all in one": every waiting gate check in one version (v11-rules.mjs); 15 Dec: widths 1440, 1000 (line breaks only), 390 (no site on v11 yet)
  12: 'bbe7bf7309a8', // 17 Dec 2026, owner (orla look review): line on words, overlaps at 1000, drawn size (Scale), button stack / level, bottom room, the ring (v12-rules.mjs)
  13: '02dc7bca2e6a', // 18 Dec 2026, owner (the other 8 orla screenshot faults): cut picture, button indent, card words, underline colour, room above, form gap, quote card, site usual gap (v13-rules.mjs)
  14: 'b3ac89f34d61', // 19 Dec 2026, owner (his Northwind 2 + Brightleaf look: "next time these issues must not come again"): phone gap, unequal row, hero place, centred section / words past, button pair, phone indent, phone cut (v14-rules.mjs + layout-facts.mjs)
};

export const versionFile = (clientId, data = DATA) => path.join(data, 'clients', clientId, 'check-version.json');

/** The site's stored record { version, startedAt, note, history } or null. */
export function siteVersion(clientId, { data = DATA } = {}) {
  const f = versionFile(clientId, data);
  if (!fs.existsSync(f)) return null;
  try { const r = JSON.parse(fs.readFileSync(f, 'utf8')); return Number.isInteger(r?.version) ? r : null; } catch { return null; }
}

/** At the START of a site's build: store the tool's version. An existing record is never changed (returns it). */
export function startSite(clientId, { data = DATA, note = '', version = CHECK_VERSION, now = new Date() } = {}) {
  const have = siteVersion(clientId, { data });
  if (have) return { ...have, kept: true };
  const rec = { version, startedAt: now.toISOString(), note: note || 'stored at the start of the build', history: [] };
  fs.mkdirSync(path.dirname(versionFile(clientId, data)), { recursive: true });
  fs.writeFileSync(versionFile(clientId, data), `${JSON.stringify(rec, null, 1)}\n`);
  return rec;
}

/** Moves a site to another version (only on the owner's word): the reason is required, the old record kept in history. */
export function moveSite(clientId, version, why, { data = DATA, now = new Date() } = {}) {
  if (!Number.isInteger(version) || !VERSIONS[version]) throw new Error(`no check version ${version} (known: ${Object.keys(VERSIONS).join(', ')})`);
  if (!String(why ?? '').trim()) throw new Error('a reason is required to move a site to another check version');
  const have = siteVersion(clientId, { data });
  const rec = { version, startedAt: now.toISOString(), note: String(why).trim(), history: [...(have?.history ?? []), ...(have ? [{ version: have.version, startedAt: have.startedAt, note: have.note }] : [])] };
  fs.mkdirSync(path.dirname(versionFile(clientId, data)), { recursive: true });
  fs.writeFileSync(versionFile(clientId, data), `${JSON.stringify(rec, null, 1)}\n`);
  return rec;
}

/** Why the gate may NOT judge this site with this tool (null = it may). */
export function versionRefusal(clientId, { data = DATA, tool = CHECK_VERSION } = {}) {
  const s = siteVersion(clientId, { data });
  if (!s) return `CHECK VERSION: the site ${clientId} has no stored check version (data/clients/${clientId}/check-version.json). It is stored when the build starts: node squarespace/check-version.mjs start ${clientId}`;
  if (s.version !== tool && !(tool === CHECK_VERSION && JUDGES.includes(s.version))) return `CHECK VERSION: the site ${clientId} was started with checks v${s.version}, this tool has v${tool}. The gate refuses to judge it with other checks (owner, 3 Dec 2026). Only the owner may move it: node squarespace/check-version.mjs move ${clientId} ${tool} "<his words>"`;
  return null;
}

/** A finish report counts only when it was made with the site's version (and the tool's). */
export const reportVersionOk = (report, clientId, { data = DATA, tool = CHECK_VERSION } = {}) => !!report && versionRefusal(clientId, { data, tool }) === null && report.checkVersion === siteVersion(clientId, { data })?.version;
/** The version a site is judged with by this tool (its own), or null when the tool may not judge it. */
export const judgeVersion = (clientId, { data = DATA, tool = CHECK_VERSION } = {}) => (versionRefusal(clientId, { data, tool }) === null ? siteVersion(clientId, { data }).version : null);

/** The fingerprint of everything that decides "finished": every limit, tolerance and always-fail / not-waivable kind. */
export async function checkSetFingerprint() {
  const dm = await import('./design-match.mjs');
  const fp = await import('./finish-page.mjs');
  const pc = await import('./parts-check.mjs');
  const cr = await import('./code-rules.mjs');
  const qc = await import('./quick-compare.mjs');
  const set = {
    NATIVE_TOLERANCE: dm.NATIVE_TOLERANCE, DETAIL: dm.DETAIL, BATCH: dm.BATCH, CODE_LIMIT: dm.CODE_LIMIT,
    spaceLimit: [0, 60, 120, 400].map(dm.spaceLimit), gapLimit: [0, 16, 60, 120, 200, 400].map(dm.gapLimit),
    sizeOff: [[14, 16], [14, 16.5], [40, 43]].map(([a, b]) => pc.sizeOff(a, b)), lineOff: [[1.5, 1.42], [1.5, 1.4]].map(([a, b]) => pc.lineOff(a, b)),
    GRID_STEP_KINDS: fp.GRID_STEP_KINDS.source, GRID_STEP_MAX_PX: fp.GRID_STEP_MAX_PX, GRID_STEP_HALF: fp.gridStepLimit({ gridStep: true }), GRID_STEP_ROW: fp.gridStepLimit({ gridStep: true, pictureNoFault: true }),
    SIDE_ROOM_MIN_PX: fp.SIDE_ROOM_MIN_PX, NOT_WAIVABLE: fp.NOT_WAIVABLE.source, ALWAYS_FAIL: fp.ALWAYS_FAIL.source,
    NATIVE_JUDGED_KINDS: fp.NATIVE_JUDGED_KINDS.source, LOOK_WIDTHS: fp.LOOK_WIDTHS,
    // v2 (work order 3 W2, owner D5-D7): offset limit, the report's warning shares, the "offset not needed" proof, the
    // new save / gate rules and real approvals
    ...(CHECK_VERSION >= 2 ? { W2: { OFFSET_MAX_PX: cr.OFFSET_MAX_PX, OFFSET_WARN_SHARE: cr.OFFSET_WARN_SHARE, PHONE_COPY_WARN_SHARE: cr.PHONE_COPY_WARN_SHARE, OFFSET_NOT_NEEDED_PX: dm.OFFSET_NOT_NEEDED_PX, rules: W2_RULES } } : {}),
    // v3 (work order 3 W3 C / D): the two rules' own code (a change of either needs a new version)
    ...(CHECK_VERSION >= 3 ? { W3: { rules: W3_RULES, mediaFillsCard: String(qc.mediaFillsCard).replace(/\s+/g, ' '), approvedCodeText: String(fp.approvedCodeText).replace(/\s+/g, ' ') } } : {}),
    // v4 (W5, 4 Dec 2026): the three look review rules' own code and the gate's approvals (a change needs a new version)
    ...(CHECK_VERSION >= 4 ? { W5: { rules: W5_RULES, aloneOnLastLine: String(qc.aloneOnLastLine).replace(/\s+/g, ' '), buttonTooClose: String(qc.buttonTooClose).replace(/\s+/g, ' '), phoneSpaceFaults: String(qc.phoneSpaceFaults).replace(/\s+/g, ' '), gateAllowed: String(fp.gateAllowed).replace(/\s+/g, ' ') } } : {}),
    // v6 (Phase 2, 10 Dec 2026): the new checks' own code (a change of any needs a new version)
    ...(CHECK_VERSION >= 6 ? { P2: await (async () => {
      const gm = await import('../scripts/design-grid-match.mjs'); const lc = await import('../scripts/layout-check.mjs');
      const lv = await import('./live-check.mjs'); const gd = await import('../scripts/grid-design.mjs'); const lr = await import('./look-rules.mjs');
      const src = (f) => String(f).replace(/\s+/g, ' ');
      return { rules: P2_RULES, HERO_MIN: gm.HERO_MIN, PHONE_CLEARLY_OFF: gd.PHONE_CLEARLY_OFF, EDGE_TO_EDGE_KINDS: lc.EDGE_TO_EDGE_KINDS, EDGE_CELLS: lv.EDGE_CELLS, KNOWLEDGE_RULES: gm.KNOWLEDGE_RULES,
        code: [gm.knowledgeFaults, gm.linkFaults, gm.formButtonFaults, gm.phoneTextFaults, gm.heroSpaceFaults, gm.footerItems, gm.splitNativeLimits, gm.insideMargins, lc.marginFaults, lc.phoneScaleFaults, lc.layerFaults, lv.pageRuleFaults, gd.blockingFault, lr.docLookItems].map(src) };
    })() } : {}),
    // v7 (owner answer Q-P2-MARGINS, 10 Dec 2026): the photo-at-the-edge exception's own code
    ...(CHECK_VERSION >= 7 ? { P2B: await (async () => {
      const gm = await import('../scripts/design-grid-match.mjs');
      return { rules: P2B_RULES, code: [gm.photoBleed, gm.edgePhotoFaults].map((f) => String(f).replace(/\s+/g, ' ')) };
    })() } : {}),
    // v8 (owner answer Q-LAYER-BACKING, 11 Dec 2026): the backing-shape exception's own code
    // v10 (owner's plan, 14 Dec 2026): the notes split, the priority table, the work list and the thin-line measure
    ...(CHECK_VERSION >= 10 ? { V10: await (async () => {
      const v = await import('./v10-rules.mjs'); const qm = await import('./quick-measure.mjs');
      return { rules: v.V10_RULES, noteItem: v.V10_NOTE_ITEM.source, noteKinds: v.V10_NOTE_KINDS, priority: v.PRIORITY_TABLE, code: [v.v10Split, v.priorityOf, v.itemWeight, v.workList, qm.measureInPage].map((x) => String(x).replace(/\s+/g, ' ')) };
    })() } : {}),
    // v11 (owner 14 Dec 2026): the waiting gate checks in one version
    ...(CHECK_VERSION >= 11 ? { V11: await (async () => {
      const v = await import('./v11-rules.mjs'); const vs = await import('./video-spots.mjs');
      const gm = await import('../scripts/design-grid-match.mjs');
      return { rules: v.V11_RULES, label: vs.VIDEO_LABEL.source, only: v.V11_ONLY_ITEM.source, BUTTON_MIN_H: gm.BUTTON_MIN_H, widths: v.V11_WIDTHS, at1000: v.AT_1000.source, breaks: v.LINE_BREAK_KINDS.source, code: [gm.squashedButton, v.v11Filter, v.v11GateItems, v.widthsFor, v.v11LookFilter, v.breakOnlyAt1000, vs.videoSpots, vs.pageSpotItems, vs.spotBlocksInPage, vs.spotText].map((x) => String(x).replace(/\s+/g, ' ')) };
    })() } : {}),
    // v12 (owner 17 Dec 2026): the new look rules' own code (quick-measure.mjs measureInPage is in V10's code already)
    ...(CHECK_VERSION >= 12 ? { V12: await (async () => {
      const v = await import('./v12-rules.mjs'); const v11 = await import('./v11-rules.mjs'); const qc = await import('./quick-compare.mjs');
      return { rules: v.V12_RULES, keep: v.V12_KEEP_AT_1000.source, items: v.V12_ITEMS_AT_1000.source, code: [v.buttonStackTight, v.buttonsNotLevel, v.bottomRoomFaults, v11.breakOnlyAt1000, v11.v11LookFilter, qc.textInRing].map((x) => String(x).replace(/\s+/g, ' ')) };
    })() } : {}),
    // v13 (owner 18 Dec 2026): the new look rules' own code (the in-page part is in measureInPage, V10's code)
    ...(CHECK_VERSION >= 13 ? { V13: await (async () => {
      const v = await import('./v13-rules.mjs');
      return { rules: v.V13_RULES, kinds: v.V13_KINDS.source, code: [v.buttonIndented, v.cardWordsFarIn, v.quoteNotCentred, v.roomAboveFaults, v.cropCutFaults, v.siteGapFaults].map((x) => String(x).replace(/\s+/g, ' ')) };
    })() } : {}),
    // v14 (owner 19 Dec 2026): the layout-facts rules' own code and the in-page facts reader
    ...(CHECK_VERSION >= 14 ? { V14: await (async () => {
      const v = await import('./v14-rules.mjs'); const lf = await import('./layout-facts.mjs');
      return { rules: v.V14_RULES, kinds: v.V14_KINDS.source, at1000: v.V14_AT_1000.source, code: [v.sectionGaps, v.phoneGapFaults, v.unequalRowFaults, v.heroPlaceFaults, v.centredFaults, v.pairGapFaults, v.phoneCutFaults, v.drawnOnly, v.v14Faults, v.v14AtWidth, lf.layoutFactsInPage].map((x) => String(x).replace(/\s+/g, ' ')) };
    })() } : {}),
    ...(CHECK_VERSION >= 8 ? { P3: await (async () => {
      const lc = await import('../scripts/layout-check.mjs');
      return { rules: P3_RULES, code: [lc.backingShape].map((f) => String(f).replace(/\s+/g, ' ')) };
    })() } : {}),
  };
  return crypto.createHash('sha256').update(JSON.stringify(set)).digest('hex').slice(0, 12);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, id, a, b] = process.argv.slice(2);
  if (cmd === 'start' && id) { const r = startSite(id, { note: a ?? '' }); console.log(r.kept ? `kept: ${id} stays on checks v${r.version} (started ${r.startedAt})` : `stored: ${id} uses checks v${r.version}`); }
  else if (cmd === 'show' && id) { const s = siteVersion(id); console.log(`${id}: ${s ? `checks v${s.version} (since ${s.startedAt}: ${s.note})` : 'no stored version'}; this tool: v${CHECK_VERSION}`); }
  else if (cmd === 'move' && id && a) { const r = moveSite(id, Number(a), b); console.log(`moved: ${id} now uses checks v${r.version} (${r.note})`); }
  else if (cmd === 'fingerprint') checkSetFingerprint().then((f) => console.log(`v${CHECK_VERSION}: ${f} (recorded: ${VERSIONS[CHECK_VERSION] ?? 'none'})`)); // no top-level await: finish-page.mjs imports this file
  else { console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(6, 12).join('\n')); process.exit(2); }
}
