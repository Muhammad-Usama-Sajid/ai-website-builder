/**
 * Logins never leave Trello (28 Nov 2026: the Fiverr order form's "Squarespace Login Details" block, password
 * included, was copied into our cards). The block from "Login Details" up to the next question ("Logo ...") is
 * replaced by a note, at most 14 lines; any "password: x" line too. The password stays only on the Trello card.
 * Used by scripts/trello-sync.mjs (descriptions and comments, ours and our own Trello's); tested in test/hide-logins.test.js.
 */
export function hideLogins(text) {
  const lines = String(text ?? '').split('\n');
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    if (/login details/i.test(lines[i])) {
      out.push(lines[i], '[login details: see the Trello card, not copied]');
      let j = i + 1;
      while (j < lines.length && j <= i + 14 && !/^\W*(\d+\.\s*)?logo\b/i.test(lines[j])) j += 1;
      i = j - 1;
      continue;
    }
    // A short "Login for squarespace" / "Credentials" line, then an e-mail line, then the password as a bare word
    // on its own line (30 Nov 2026, Lumo's card: this shape slipped through). The bare word is hidden.
    if (lines[i].length < 60 && /\b(log ?in|sign ?in|credentials?)\b/i.test(lines[i])) {
      out.push(lines[i]);
      let j = i + 1;
      let seen = 0;
      let email = false;
      for (; j < lines.length && seen < 6; j++) {
        const t = lines[j].trim();
        if (!t || t === '‌') { out.push(lines[j]); continue; }
        seen += 1;
        if (!email && /[\w.+-]+@[\w-]+\.[\w.]+/.test(t) && t.length < 120) { email = true; out.push(lines[j]); continue; }
        if (email && /^\S{4,40}$/.test(t) && !/@|^https?:/i.test(t)) { out.push('[password: see the Trello card, not copied]'); j += 1; break; }
        out.push(lines[j].replace(/(pass(word|code)?\s*[:=]\s*)\S+/gi, '$1[hidden]'));
        if (!email) { j += 1; break; }
      }
      i = j - 1;
      continue;
    }
    // "FB : name@mail.com / Secret1" or "IG: 6175550000 / Secret#2" on one line: an e-mail or a long number, a
    // slash, then one word at the end = login / password (30 Nov 2026, stacyghany card: social logins slipped through).
    const pair = lines[i].match(/^(.*(?:@[\w-]+(?:\.[\w-]+)+[^/\s]*(?: "[^"]{0,6}"\))?|\b\d{7,}\b)(?:\s+\/\s*|\s*\/\s+))(\S{4,40})\s*$/);
    if (pair && !/^https?:/i.test(pair[2])) { out.push(`${pair[1]}[password: see the Trello card, not copied]`); continue; }
    out.push(lines[i].replace(/(pass(word|code)?\s*[:=]\s*)\S+/gi, '$1[hidden]'));
  }
  return out.join('\n');
}
