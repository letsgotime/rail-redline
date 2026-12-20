import test from 'node:test';
import assert from 'node:assert/strict';
import { findBrags, BRAG_CATEGORIES } from '../src/index.js';

const cats = (t) => findBrags(t).map((h) => h.category);

test('there are nine brag categories', () => {
  assert.equal(BRAG_CATEGORIES.length, 9);
});

test('catches a kicker: a short verdict line after a finished paragraph', () => {
  const k = 'We wipe the counters every morning and log the stock by hand. That\u2019s the whole reason.';
  assert.ok(cats(k).includes('kicker'));
});

test('a closing sentence that is as long as the rest is not a kicker', () => {
  assert.ok(!cats('The shop opens early. It\u2019s on the corner of the street where the old mill used to stand.').includes('kicker'));
});

test('catches volunteered virtue', () => {
  assert.ok(cats('I never once complained.').includes('virtue'));
  assert.ok(cats("I'm passionate about shipping.").includes('virtue'));
});

test('catches the contrast flex', () => {
  assert.ok(cats('Nobody else does this.').includes('contrast'));
  assert.ok(cats('Not a hobby, not a side project.').includes('contrast'));
});

test('catches a weight number fragment but not a number in a real sentence', () => {
  assert.ok(cats('Forty-two clients.').includes('weight'));
  assert.ok(!cats('The shop serves 42 clients at a time.').includes('weight'));
});

test('catches the first person carrying credit, not the first person doing chores', () => {
  assert.ok(cats('I built the platform and grew it to a team.').includes('credit'));
  assert.ok(!cats('I wipe the counters every morning.').includes('credit'));
});

test('catches staff notes that escaped onto a public page', () => {
  assert.ok(cats('Placement is a best guess, see the internal note.').includes('staff'));
});

test('catches an embedded plug', () => {
  assert.ok(cats('All of it is in the Playbook.').includes('plug'));
});

test('returns one hit per category and offset', () => {
  const hits = findBrags('I built it. I built it.');
  assert.equal(hits.length, 2);
  assert.notEqual(hits[0].index, hits[1].index);
});
