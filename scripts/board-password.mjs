// Sets the board password for the phone (Cloudflare tunnel). Only a hash is saved in data/secrets/board-login.json.
//   node scripts/board-password.mjs              -> makes a new easy-to-type password and prints it ONCE
//   node scripts/board-password.mjs "my words"   -> uses your own password (at least 10 characters)
//   add --sign-out-all to also sign out every phone that is signed in now
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashPassword } from '../server/remote-gate.js';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'secrets');
const WORDS = ('river mango tiger lemon cloud stone apple honey north olive candle rocket garden silver pepper ' +
  'mirror pillow forest window ocean planet button orange dragon violet pencil castle rabbit bridge copper ' +
  'meadow summer winter falcon marble jungle anchor basket cotton desert harbor island ladder magnet nectar ' +
  'parrot quartz saddle tunnel velvet walnut yellow zebra breeze cactus dolphin ember glacier hammer').split(' ');

const args = process.argv.slice(2);
const signOut = args.includes('--sign-out-all');
let pw = args.find((a) => !a.startsWith('--'));
if (pw && pw.length < 10) { console.error('Too short: use at least 10 characters.'); process.exit(1); }
const made = !pw;
if (!pw) {
  const pick = () => WORDS[crypto.randomInt(WORDS.length)];
  pw = `${pick()}-${pick()}-${pick()}-${crypto.randomInt(1000, 10000)}`;
}
fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, 'board-login.json'), JSON.stringify(hashPassword(pw), null, 2));
if (signOut) fs.writeFileSync(path.join(DIR, 'board-sessions.json'), '{}');
console.log(made ? `New board password: ${pw}\nIt is shown only now. Only its hash is saved.` : 'Board password saved (only its hash).');
if (signOut) console.log('Every phone is signed out.');
