// TAB WATCHDOG for the shared browser (25 Nov 2026: a build tab froze inside "Fill Screen off" for 2+ hours; the
// step had no time limit and its page never moved on). Every 5 minutes each tab is asked for a trivial value over
// raw CDP (no Playwright attach, which itself times out under load). A tab that gives NO answer in 3 checks in a
// row (15 minutes) is frozen: it is closed, so the step that owned it fails and retries. Busy tabs (saving) answer
// within seconds and are never closed. Every close is logged.
//   node squarespace/tab-watchdog.mjs [cdp=http://127.0.0.1:9555]     (runs until the browser is gone)
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const CDP = process.argv[2] ?? 'http://127.0.0.1:9555';
const LOG = fileURLToPath(new URL('../data/builder/tab-watchdog.log', import.meta.url));
const say = (m) => fs.appendFileSync(LOG, `${new Date().toTimeString().slice(0, 8)} ${m}\n`);
const miss = new Map();
const answers = (t) => new Promise((resolve) => {
  let ws; const timer = setTimeout(() => { try { ws?.close(); } catch {} resolve(false); }, 10000);
  try { ws = new WebSocket(t.webSocketDebuggerUrl); } catch { clearTimeout(timer); return resolve(true); } // cannot judge: keep
  ws.onopen = () => ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: '1+1', returnByValue: true } }));
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id === 1) { clearTimeout(timer); ws.close(); resolve(true); } };
  ws.onerror = () => { clearTimeout(timer); resolve(true); }; // a refused socket is not a frozen page
});
say(`started on ${CDP}`);
for (;;) {
  let list;
  try { list = (await (await fetch(`${CDP}/json/list`, { signal: AbortSignal.timeout(15000) })).json()).filter((t) => t.type === 'page'); }
  catch { say('browser not reachable: watchdog stops'); break; }
  const seen = new Set();
  for (const t of list) {
    seen.add(t.id);
    if (await answers(t)) { miss.delete(t.id); continue; }
    const n = (miss.get(t.id) ?? 0) + 1; miss.set(t.id, n);
    if (n >= 3) {
      await fetch(`${CDP}/json/close/${t.id}`).catch(() => {});
      say(`closed FROZEN tab ${t.id.slice(0, 8)} (${t.url.slice(0, 80)}): no answer in 3 checks (15 min); its step fails and retries`);
      miss.delete(t.id);
    } else say(`tab ${t.id.slice(0, 8)} (${t.url.slice(0, 60)}) did not answer (${n} of 3)`);
  }
  for (const id of [...miss.keys()]) if (!seen.has(id)) miss.delete(id);
  await new Promise((r) => setTimeout(r, 300000));
}
