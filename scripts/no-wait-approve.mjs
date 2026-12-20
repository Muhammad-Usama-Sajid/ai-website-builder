// NO WAITING FOR THE OWNER'S DECISION (owner, 29 Nov 2026 night: "if my decision is pending, do not wait; complete the
// work, I check it myself"). Rule: knowledge/archive/owner-rules/feedback-no-wait-for-owner.md.
// When a free design is ready and only the owner's Approve click is missing, the automatic worker presses it on his
// behalf through the board itself (so both boards and the inbox update exactly as for his own click):
//   Home designed, others not yet  -> POST /api/jobs/<id>/start           (queues "DESIGN THE OTHER PAGES")
//   every page designed            -> POST /api/jobs/<id>/design-approve  (queues "BUILD")
// The card says it was approved automatically; he can still ask for design changes on the card at any time.
//   node scripts/no-wait-approve.mjs <clientId> [--dry]
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { designStep } from '../server/latest-method.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Which board action stands in for the owner's click now, or null (pure, for tests). */
export function noWaitAction(job) {
  const step = designStep(job);
  if (step === 'design-rest') return 'start';
  if (step === 'approve') return 'design-approve';
  return null;
}

/** SWITCHED OFF (owner, 30 Nov 2026): "you should wait for my approval; Home design first, then the other pages after
 * I approve, then a build only when I press Approve and build". Moms On Duty was approved and queued for building by
 * this script without him. The old flag --old-auto-approve is REMOVED (work order 3 W3b G1, 3 Dec 2026): this script
 * approves nothing, ever. Only the pure noWaitAction() stays (it names the step a design waits on). */
export const SWITCHED_OFF = 'SWITCHED OFF (owner, 30 Nov 2026): the owner approves every design himself; nothing is approved for him.';

async function main() { console.log(SWITCHED_OFF); process.exitCode = 2; }

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e.message); process.exitCode = 1; });
}
