// THE STANDING END-TO-END REHEARSAL (owner, Phase 5 item 19, 11 Dec 2026; knowledge/ROOT-CAUSES-STACY.md B: "the steps
// after the page build (footer, menu, switch, publish) and the owner-input readers were never tested end to end on a
// real site before a client needed them"). PRACTICE SITE ONLY (the full test's site and page). The whole path, in order,
// stopping at the first step that fails:
//   1. build     the quick full test passed on this tool code (it builds zz-full-test: node scripts/full-test.mjs)
//   2. footer    squarespace/build-footer.mjs <practice>            (dry: reads the site, saves nothing)
//   3. publish   squarespace/switch-pages.js <practice> --dry       (the menu + the switch plan; reads, writes nothing)
//   4. delivery  scripts/deliver-site.mjs <practice> --dry ...      (twice: without a Trello card it must say a real
//                run would REFUSE (D2); with --no-trello it must reach "would move our card to Review")
// The result -> data/rehearsal/last.json + runs.jsonl with the tool code's fingerprint. A REAL switch of a client's pages
// (switch-pages.js without --dry) refuses while the last rehearsal did not pass on the code it runs (rehearsalRefusal).
//   node scripts/rehearsal.mjs           run it (read only on the practice site; a few minutes)
//   node scripts/rehearsal.mjs --status  did the last rehearsal pass on the code as it is now?
// --real (footer --write, a real switch on the practice site) is NOT here: it needs the owner's OK PUBLISH on the
// practice card and is run by hand with the two tools' own commands.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { codeFingerprint, lastPassed } from './full-test.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'data', 'rehearsal');
export const REHEARSAL_LAST = path.join(DIR, 'last.json');
const readJson = (f, d = null) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };

/** Did the last rehearsal pass on this code? (pure with its inputs) -> { ok, why } */
export function rehearsalPassed({ last = readJson(REHEARSAL_LAST), fingerprint = codeFingerprint() } = {}) {
  if (!last) return { ok: false, why: 'the end-to-end rehearsal has never run (node scripts/rehearsal.mjs)' };
  if (!last.ok) return { ok: false, why: `the last rehearsal FAILED (${last.at}: ${String(last.why ?? '').slice(0, 160)})` };
  if (last.fingerprint !== fingerprint) return { ok: false, why: `the tool code changed after the last passed rehearsal (${last.at}); run node scripts/rehearsal.mjs` };
  return { ok: true, why: null };
}

/** The practice site's client (the full test's list): a real switch of THIS client is the rehearsal itself. */
export const practiceClient = () => readJson(path.join(ROOT, 'scripts', 'full-test', 'zz-full-test.json'))?.client ?? null;

/** Why a REAL switch of a client's pages is refused (null = may go on to its other checks). */
export function rehearsalRefusal(clientId, opts = {}) {
  if (clientId && clientId === (opts.practice ?? practiceClient())) return null;
  const r = rehearsalPassed(opts);
  return r.ok ? null : `refused: a client publish needs a passed end-to-end rehearsal on this tool code first (${r.why}); nothing changed`;
}

/** The practice site's inputs for the switch and the delivery (pure): file name -> content. */
export function practiceInputs({ page, title }) {
  return {
    'design.json': { about: 'PRACTICE SITE: the site plan of the end-to-end rehearsal (scripts/rehearsal.mjs); one page, the full test page.', plan: { pages: [{ slug: `/${page}`, title }] } },
    'menu.json': [{ page, title }],
    'photos-skipped.json': { skipped: [] },
  };
}

/** The verdict of one step from its exit and its words (pure). want = regexes that must all show. */
export function stepVerdict({ code, out }, want = [], never = []) {
  if (code !== 0) return { ok: false, why: `exit ${code}: ${String(out).trim().split('\n').slice(-2).join(' | ').slice(0, 300)}` };
  const miss = want.filter((re) => !re.test(out));
  if (miss.length) return { ok: false, why: `missing in its output: ${miss.map(String).join(', ')}` };
  const bad = never.filter((re) => re.test(out));
  if (bad.length) return { ok: false, why: `its output shows: ${bad.map(String).join(', ')}` };
  return { ok: true, why: null };
}

async function main() {
  if (process.argv.includes('--status')) { const r = rehearsalPassed(); console.log(r.ok ? 'REHEARSAL: passed on this code' : `REHEARSAL: ${r.why}`); process.exitCode = r.ok ? 0 : 1; return; }
  const cfg = readJson(path.join(ROOT, 'config.json'), {});
  const SITE = String(cfg.squarespace?.practiceSite?.url ?? '').replace(/\/$/, '');
  const list = readJson(path.join(ROOT, 'scripts', 'full-test', 'zz-full-test.json'));
  const client = list?.client; const page = list?.page; const title = list?.title ?? page;
  const env = { ...process.env, SQSP_SITE_URL: SITE, MSYS_NO_PATHCONV: '1' };
  const run = (file, args) => { try { return { code: 0, out: execFileSync(process.execPath, [path.join(ROOT, file), ...args], { cwd: ROOT, env, encoding: 'utf8', timeout: 900000, windowsHide: true, maxBuffer: 64 * 1024 * 1024 }) }; } catch (e) { return { code: e.status ?? 1, out: `${e.stdout ?? ''}${e.stderr ?? ''}${e.message ?? ''}` }; } };
  const fingerprint = codeFingerprint();
  const steps = [];
  const say = (s) => console.log(`${new Date().toTimeString().slice(0, 8)} ${s}`);
  const record = (ok, why) => {
    fs.mkdirSync(DIR, { recursive: true });
    const rec = { ok, why, at: new Date().toISOString(), fingerprint, site: SITE, client, page, steps };
    fs.writeFileSync(REHEARSAL_LAST, `${JSON.stringify(rec, null, 1)}\n`);
    fs.appendFileSync(path.join(DIR, 'runs.jsonl'), `${JSON.stringify(rec)}\n`);
    say(ok ? 'REHEARSAL PASSED (build -> footer -> menu + publish -> delivery, practice site)' : `REHEARSAL FAILED: ${why}`);
    if (!ok) process.exitCode = 1;
  };
  if (!SITE || !client || !page) return record(false, 'no practice site in config.json or no client / page in the full test list');
  const go = (name, v) => { steps.push({ step: name, ...v }); say(`${name}: ${v.ok ? 'OK' : `FAILED - ${v.why}`}`); return v.ok; };

  // the practice site's own inputs for the later steps, made once from the full test list (practice data only):
  // the site plan + menu the switch reads (the one page zz-full-test, in the menu), and the photo log delivery reads
  const inputs = practiceInputs({ page, title });
  const C = path.join(ROOT, 'data', 'clients', client);
  for (const [f, v] of Object.entries(inputs)) if (!fs.existsSync(path.join(C, f))) { fs.writeFileSync(path.join(C, f), `${JSON.stringify(v, null, 1)}\n`); say(`practice input made: ${f}`); }
  // 1. build
  const built = lastPassed({ fingerprint });
  if (!go('build (quick full test)', { ok: built.ok, why: built.why })) return record(false, `build: ${built.why}`);
  // 2. footer
  const ft = run('squarespace/build-footer.mjs', [client]);
  // (11 Dec 2026: a plan unlike the approved footer failed the rehearsal; owner 14 Dec 2026: "Remove this rule OK FAULTS
  // footer": the difference is a note now, the rehearsal goes on)
  if (!go('footer (dry)', stepVerdict(ft, [/DRY RUN \(nothing saved\)/]))) return record(false, `footer: ${steps.at(-1).why}`);
  // 3. menu + publish
  const sw = run('squarespace/switch-pages.js', [client, '--dry']);
  if (!go('menu + publish (dry)', stepVerdict(sw, [/^Plan:/m, new RegExp(`/${page}\\b[^\\n]*\\(menu\\)`)], [/Switch stopped/]))) return record(false, `publish: ${steps.at(-1).why}`);
  // 4. delivery: no card = a real run refuses (D2); --no-trello on purpose (the practice site has no partner card)
  const base = [client, '--dry', '--site', SITE, '--pages', `${page}:${title}`, '--no-video'];
  const d1 = run('scripts/deliver-site.mjs', base);
  if (!go('delivery without a Trello card (dry)', stepVerdict(d1, [/a real run would REFUSE here: no Trello card known/]))) return record(false, `delivery: ${steps.at(-1).why}`);
  const d2 = run('scripts/deliver-site.mjs', [...base, '--no-trello']);
  if (!go('delivery (dry)', stepVerdict(d2, [/DRY: would move our card to Review/], [/REFUSE/]))) return record(false, `delivery: ${steps.at(-1).why}`);
  return record(true, null);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
