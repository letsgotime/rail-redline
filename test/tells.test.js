import test from 'node:test';
import assert from 'node:assert/strict';
import { findTells, scan, TELLS } from '../src/index.js';

const labels = (t) => findTells(t).map((h) => h.label);

test('finds plain intensifiers and ignores them inside other words', () => {
  assert.deepEqual(labels('This is really very good.'), ['really', 'very']);
  assert.deepEqual(labels('We adjust the justice review.'), []);
});

test('matches inflections of leverage, utilize, delve and unlock', () => {
  assert.deepEqual(labels('We leverage it, they leveraged it, utilizing it, delving in, unlocks more.'), [
    'leverage', 'leverage', 'utilize', 'delve', 'unlock',
  ]);
});

test('matches hyphenated and spaced compound tells', () => {
  assert.deepEqual(labels('A cutting-edge, state of the art, world class tool.'), ['cutting-edge', 'state-of-the-art', 'world-class']);
});

test('matches curly and straight apostrophes in phrases', () => {
  assert.equal(findTells("In today's digital age we work.").length, 1);
  assert.equal(findTells('In today\u2019s world we work.').length, 1);
});

test('counts an overlapping phrase once', () => {
  const hits = findTells('It is tailored to your unique needs.');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].label, 'tailored to your unique needs');
});

test('is case insensitive and keeps the matched text', () => {
  const [h] = findTells('SIMPLY put.');
  assert.equal(h.match, 'SIMPLY');
  assert.equal(h.category, 'intensifier');
});

test('does not fire inside hyphenated words it is not part of', () => {
  assert.deepEqual(labels('A just-in-time order.'), []);
});

test('every tell has a category and a label', () => {
  assert.ok(TELLS.length > 60);
  for (const t of TELLS) {
    assert.ok(t.label && t.category && t.regex instanceof RegExp);
  }
});

test('clean prose has no tells', () => {
  assert.deepEqual(findTells('The shop roasts on Tuesdays and ships in two days.'), []);
});

test('newer machine phrases are caught', () => {
  const s = scan("Moreover, we are thrilled to announce it. Let's dive in. It's not a tool, it's a teammate.");
  assert.equal(s.tellCount, 3);
  assert.equal(s.bragCount, 1);
});

test('YAML front matter is skipped, a leading rule is not', () => {
  assert.equal(scan('---\ntitle: Seamless guide\n---\nPlain words.', { markdown: true }).tellCount, 0);
  assert.equal(scan('---\n\nA seamless guide.\n\n---\n', { markdown: true }).tellCount, 1);
});
