// A QUESTION FOR THE OWNER IS A REAL STOP (owner, 8 Dec 2026): the step exits with an error and the next step refuses
// to run until he answers. Before: grid-design said "ask the owner; never simplify", the Stacy build went on around it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { askOwner, openQuestions, assertNoOpenQuestion, AskStop, questionsFile } from '../squarespace/stop-tell.mjs';

const setup = () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'ask-'));
  fs.mkdirSync(path.join(data, 'clients', 'c1'), { recursive: true });
  fs.writeFileSync(path.join(data, 'clients', 'c1', 'job.json'), JSON.stringify({ comments: [] }));
  return data;
};
const comments = (data) => JSON.parse(fs.readFileSync(path.join(data, 'clients', 'c1', 'job.json'), 'utf8')).comments;
const addComment = (data, c) => { const f = path.join(data, 'clients', 'c1', 'job.json'); const j = JSON.parse(fs.readFileSync(f, 'utf8')); j.comments.push(c); fs.writeFileSync(f, JSON.stringify(j)); };

test('askOwner writes the question, tells the card ONCE and returns the stop error', () => {
  const data = setup(); const log = () => {};
  const e = askOwner('c1', 'home', 'the grid page cannot draw a map block', { data, log, now: new Date('2026-12-08T10:00:00Z') });
  assert.ok(e instanceof AskStop); assert.match(e.message, /QUESTION FOR THE OWNER q\w+ \(home\)/);
  askOwner('c1', 'home', 'the grid page cannot draw a map block', { data, log, now: new Date('2026-12-08T10:05:00Z') });
  assert.equal(JSON.parse(fs.readFileSync(questionsFile('c1', data), 'utf8')).length, 1, 'the same question once');
  assert.equal(comments(data).length, 1); assert.match(comments(data)[0].text, /ANSWER q\w+: <your answer>/);
});

test('the next steps refuse until HIS board comment "ANSWER <id>" written after the question', () => {
  const data = setup(); const log = () => {};
  const id = /QUESTION FOR THE OWNER (q\w+)/.exec(askOwner('c1', 'home', 'change the design?', { data, log, now: new Date('2026-12-08T10:00:00Z') }).message)[1];
  assert.throws(() => assertNoOpenQuestion('c1', 'home', { data }), /REFUSED: 1 question/);
  assert.doesNotThrow(() => assertNoOpenQuestion('c1', 'services', { data }), 'another page goes on');
  addComment(data, { id: 'x1', at: '2026-12-08T10:01:00Z', text: `ANSWER ${id}: keep it` });
  assert.throws(() => assertNoOpenQuestion('c1', 'home', { data }), /REFUSED/, 'a tool comment never answers');
  addComment(data, { id: 'x2', at: '2026-12-08T09:00:00Z', from: 'board', text: `ANSWER ${id}: old` });
  assert.throws(() => assertNoOpenQuestion('c1', 'home', { data }), /REFUSED/, 'an answer before the question does not count');
  addComment(data, { id: 'x3', at: '2026-12-08T10:02:00Z', from: 'board', text: `answer ${id}: yes, fix the tool` });
  assert.doesNotThrow(() => assertNoOpenQuestion('c1', 'home', { data }));
  assert.equal(openQuestions('c1', 'home', { data }).length, 0);
  assert.match(JSON.parse(fs.readFileSync(questionsFile('c1', data), 'utf8'))[0].answer, /fix the tool/);
});

test('a site-wide question stops every page of the site', () => {
  const data = setup();
  askOwner('c1', null, 'which colours?', { data, log: () => {} });
  assert.throws(() => assertNoOpenQuestion('c1', 'contact', { data }), /REFUSED/);
});
