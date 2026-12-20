// THE RULE LEDGER (owner's plan step 4, 14 Dec 2026): every rule-carrying line of every RULES file has a mark (RULE /
// HOW <n>, TIP, INFO, OLD, NEW) with its phase and problem; the book's rules carry Phase + Problem. Old tool: no file
// knew which rule a line belonged to, so the same rule lived in several files and old lines were never found.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { unitsOf, unitId, ledgerState, bookRows, bookRules, readLedger, BOOK, PHASES, PROBLEMS } from '../scripts/rule-ledger.mjs';
import { SOURCES } from '../scripts/knowledge.mjs';

const BOOK_MD = '| # | Rule | Date | Done by | Phase | Problem |\n|---|---|---|---|---|---|\n| D1 | Two buttons: a small gap. | 14 Dec | fit | ph 3,4,5 | button |\n| E3 | Lists: one native list. | 14 Dec | css | ph 2,4 | text |\n';

test('units: table rows (no header / divider), numbered points and bullets with their continuation; code skipped; an edited line gets a new id', () => {
  const md = '# T\n| a | b |\n|---|---|\n| x | y |\n1. first\n   more of first\n- bullet\n```\n- not this\n```\ntext\n';
  const u = unitsOf(md);
  assert.deepEqual(u.map((x) => x.text), ['| x | y |', '1. first\n   more of first', '- bullet']);
  assert.notEqual(unitId('- bullet'), unitId('- bullet changed'));
  assert.equal(unitId('-  bullet'), unitId('- bullet'), 'spaces do not change the id');
});

test('the state: an unmarked line, a NEW, an OLD, a mark of a rule the book does not have, a bad phase / problem', () => {
  const files = { 'k/a.md': '- one\n- two\n- three\n- four\n- five\n' };
  const id = (t) => unitId(t);
  const ledger = { 'k/a.md': {
    [id('- one')]: { mark: 'RULE', rule: 'D1', phase: [3], problem: 'button' },
    [id('- two')]: { mark: 'NEW', phase: [2], problem: 'design', newRule: { text: 'x' } },
    [id('- three')]: { mark: 'OLD', phase: [4], problem: 'text', why: 'E3' },
    [id('- four')]: { mark: 'HOW', rule: 'Z9', phase: [12], problem: 'nope' },
  } };
  const st = ledgerState(files, ledger, BOOK_MD)['k/a.md'];
  assert.deepEqual(st.unmarked.map((u) => u.text), ['- five']);
  assert.equal(st.NEW.length, 1); assert.equal(st.OLD.length, 1);
  assert.equal(st.bad.length, 3, st.bad.join(' / '));
});

test('the book rows carry their phase + problem; the vocabularies', () => {
  assert.deepEqual(bookRows(BOOK_MD), [{ n: 'D1', text: 'Two buttons: a small gap.', phase: [3, 4, 5], problem: 'button' }, { n: 'E3', text: 'Lists: one native list.', phase: [2, 4], problem: 'text' }]);
  assert.deepEqual([...bookRules(BOOK_MD)], ['D1', 'E3']);
  assert.equal(Object.keys(PHASES).length, 10); assert.ok(PROBLEMS.includes('spacing'));
});

test('THE REAL BOOK: every rule has a phase and a problem', () => {
  const rows = bookRows(fs.readFileSync(BOOK, 'utf8'));
  assert.ok(rows.length >= 91);
  assert.deepEqual(rows.filter((r) => !r.phase.length || !r.problem).map((r) => r.n), []);
});

test('THE REAL LEDGER: every line of every RULES file is marked, no NEW is left, every mark is valid', () => {
  const files = Object.fromEntries(SOURCES.map((f) => [f, fs.readFileSync(f, 'utf8')]));
  const st = ledgerState(files, readLedger(), fs.readFileSync(BOOK, 'utf8'));
  const un = Object.entries(st).flatMap(([f, r]) => r.unmarked.map((u) => `${f}:${u.line}`));
  assert.deepEqual(un.slice(0, 10), [], `${un.length} unmarked line(s): mark each with node scripts/rule-ledger.mjs mark <file> <line> <MARK> ...`);
  assert.deepEqual(Object.entries(st).flatMap(([f, r]) => r.NEW.map((u) => `${f}:${u.line}`)), [], 'a NEW owner rule goes into the book');
  assert.deepEqual(Object.entries(st).flatMap(([f, r]) => r.bad.map((b) => `${f} ${b}`)), []);
});
