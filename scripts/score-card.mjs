// SCORE CARD PER SITE (owner's plan step 9, 15 Dec 2026): how hard was a site for the tool, in numbers, so the next
// site can be compared with alexmorgan (the plan's mark: 83 worker sessions, 20 lines ended stopped, 16 questions).
// Read-only: it reads the worker records and writes nothing (except `fault`, which records one owner-found fault).
//   sessions   worker sessions of the card (data/trello-sync/auto-work/usage.csv), their cost, minutes, watchdog stops
//   lines      the card's inbox lines, and how they ended: STOPPED (refused / blocked / held / waits for an OK),
//              LIMIT (AI limit / page limit / time cap)
//   questions  questions to the owner about the site (a "## " heading naming the card or the site in the question files)
//   owner      OWNER COMMENT lines: how often the owner had to write
//   faults     faults the OWNER found (data/clients/<id>/owner-faults.json), each sorted:
//              not-found   no check saw it            -> a check is missing
//              buried      a check saw it, but among too many items / as a note -> sort the check
//              fix-failed  found, but the fix did not hold -> the fix way is wrong
//   node scripts/score-card.mjs [<card>...]                       all cards with worker sessions, or these
//   node scripts/score-card.mjs fault <card> <sort> "<what>" [--check <item>]   record one owner-found fault
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseInbox } from './auto-work.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const USAGE = path.join(ROOT, 'data/trello-sync/auto-work/usage.csv');
const INBOX = path.join(ROOT, 'data/trello-sync/inbox.md');
const QUESTION_FILES = ['knowledge/QUESTIONS-FOR-OWNER.md', 'archive/knowledge-history/QUESTIONS-to-2026-12-09.md'];
export const SORTS = ['not-found', 'buried', 'fix-failed'];
/** The plan's mark (knowledge/PLAN.md "Where we are", 14 Dec 2026). */
export const MARK = { site: 'alexmorgan', sessions: 83, stopped: 20, questions: 16 };

/** How an inbox line ended (pure; its result text after " -- "). Several may hold. */
export function endsOf(text) {
  const s = String(text ?? ''); const r = s.includes(' -- ') ? s.slice(s.indexOf(' -- ') + 4) : '';
  return {
    stopped: /\b(REFUSED|refused|BLOCKED|blocked|HOLD|held|STOPPED|stopped by|NOTHING BUILT|nothing built|waits? for "?OK)\b/.test(r),
    question: /\b(QUESTION|question|asked (him|the owner|the partner))\b/.test(r),
    limit: /\b(AI limit|page limit|over the page limit|time cap|budget used)\b/i.test(r),
  };
}

const nameOf = (text) => /"([^"]+)" \(card /.exec(text)?.[1] ?? /OWNER COMMENT on "([^"]+)"/.exec(text)?.[1] ?? null;

/** Questions to the owner about this card / site (pure): "## " headings of the question files naming either. */
export function questionsOf(texts, card, name) {
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, (c) => `\\${c}`);
  const re = new RegExp(`\\b(${[card, name].filter(Boolean).map(esc).join('|')})\\b`, 'i');
  return texts.flatMap((t) => String(t).split(/\r?\n/)).filter((l) => /^## /.test(l) && re.test(l)).length;
}

/** Worker sessions from usage.csv text (pure). */
export function sessionsOf(csv, card, { logText = () => '' } = {}) {
  const rows = String(csv).split(/\r?\n/).slice(1).filter(Boolean).map((l) => l.split(','));
  const mine = rows.filter((r) => r[1] === card);
  let cost = 0; let minutes = 0; let failed = 0; let watchdog = 0;
  for (const r of mine) {
    cost += Number(r[4]) || 0; minutes += Number(r[6]) || 0; if (r[3] !== '0') failed++;
    if (/STOPPED BY THE WATCHDOG/.test(logText(r[8]))) watchdog++;
  }
  return { sessions: mine.length, cost: Math.round(cost * 100) / 100, hours: Math.round(minutes / 6) / 10, failed, watchdog };
}

/** The card's inbox lines and how they ended (pure). */
export function linesOf(inboxText, card) {
  const lines = parseInbox(String(inboxText)).filter((l) => l && l.card === card);
  const out = { lines: lines.length, open: 0, stopped: 0, limit: 0, ownerComments: 0, name: null };
  for (const l of lines) {
    out.name ??= nameOf(l.text);
    if (l.open) out.open++;
    if (/^(\d{4}-\d\d-\d\dT\d\d:\d\d )?OWNER COMMENT\b/.test(l.text)) out.ownerComments++;
    const e = endsOf(l.text);
    if (e.stopped) out.stopped++; if (e.limit) out.limit++;
  }
  return out;
}

const faultsFile = (card) => path.join(ROOT, 'data/clients', card, 'owner-faults.json');
export function faultsOf(list) {
  const out = { recorded: Array.isArray(list), total: 0, 'not-found': 0, buried: 0, 'fix-failed': 0 };
  for (const f of list ?? []) { out.total++; if (SORTS.includes(f.sort)) out[f.sort]++; }
  return out;
}

export function scoreOf(card, { csv, inbox, faults, logText, questionTexts = [] } = {}) {
  const l = linesOf(inbox, card);
  return { card, ...l, questions: questionsOf(questionTexts, card, l.name), ...sessionsOf(csv, card, { logText }), faults: faultsOf(faults) };
}

export function table(scores) {
  const head = '| site (card) | sessions | cost $ | hours | watchdog | lines | stopped | questions | at limit | owner comments | owner faults (not found / buried / fix failed) |\n|---|---|---|---|---|---|---|---|---|---|---|';
  const rows = scores.map((s) => `| ${s.name ?? '?'} (${s.card}) | ${s.sessions} | ${s.cost} | ${s.hours} | ${s.watchdog} | ${s.lines} | ${s.stopped} | ${s.questions} | ${s.limit} | ${s.ownerComments} | ${s.faults.recorded ? `${s.faults.total} (${s.faults['not-found']} / ${s.faults.buried} / ${s.faults['fix-failed']})` : 'not recorded'} |`);
  return `${head}\n${rows.join('\n')}\nThe mark to beat (plan): ${MARK.site} ${MARK.sessions} sessions, ${MARK.stopped} stopped, ${MARK.questions} questions.`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
  if (args[0] === 'fault') {
    const [, card, sort, what] = args; const ci = args.indexOf('--check');
    if (!/^[a-z0-9]{12}$/.test(card ?? '') || !SORTS.includes(sort) || !what) { console.log(`usage: score-card.mjs fault <card> <${SORTS.join('|')}> "<what>" [--check <item>]`); process.exit(2); }
    if (!fs.existsSync(path.join(ROOT, 'data/clients', card))) { console.log(`no client folder data/clients/${card}`); process.exit(2); }
    let list = []; try { list = JSON.parse(read(faultsFile(card))) ?? []; } catch { list = []; }
    list.push({ at: new Date().toISOString(), sort, what, ...(ci > 0 ? { check: args[ci + 1] } : {}) });
    fs.writeFileSync(faultsFile(card), JSON.stringify(list, null, 1));
    console.log(`recorded (${list.length} owner fault(s) for ${card})`);
  } else {
    const csv = read(USAGE); const inbox = read(INBOX);
    const cards = args.length ? args : [...new Set(csv.split(/\r?\n/).slice(1).map((l) => l.split(',')[1]).filter((c) => /^[a-z0-9]{12}$/.test(c ?? '')))];
    const scores = cards.map((card) => {
      let faults = null; try { faults = JSON.parse(fs.readFileSync(faultsFile(card), 'utf8')); } catch { faults = null; }
      return scoreOf(card, { csv, inbox, faults, logText: (rel) => read(path.join(ROOT, rel ?? '')), questionTexts: QUESTION_FILES.map((q) => read(path.join(ROOT, q))) });
    }).sort((a, b) => b.sessions - a.sessions);
    console.log(table(scores));
  }
}
