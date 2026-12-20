// Closes every editor tab (/config) of <site> in the shared browser. A build that is killed by its time limit
// leaves its editor tabs open, and every quick save waits while an editor is open (30 Nov 2026: 7 hours lost).
// node squarespace/close-editor-tabs.mjs <site url> [--cdp http://127.0.0.1:9555]
import { fileURLToPath } from 'node:url';
import path from 'node:path';

/** The ids of the editor tabs of host among the CDP targets (other sites' tabs and non-pages are left alone). */
export const editorTabs = (targets, host) =>
  targets.filter((t) => t.type === 'page' && String(t.url).startsWith(`https://${host}/config`)).map((t) => t.id);

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const site = process.argv[2];
  const a = process.argv;
  const cdp = a.includes('--cdp') ? a[a.indexOf('--cdp') + 1] : (process.env.SQSP_SHARED_CDP ?? 'http://127.0.0.1:9555');
  if (!site) { console.log('node squarespace/close-editor-tabs.mjs <site url>'); process.exit(2); }
  const host = new URL(site).host;
  try {
    const ids = editorTabs(await (await fetch(`${cdp}/json/list`)).json(), host);
    for (const id of ids) await fetch(`${cdp}/json/close/${id}`);
    console.log(`closed ${ids.length} editor tab(s) of ${host}`);
  } catch (e) { console.log(`could not reach the shared browser: ${e.message}`); }
}
