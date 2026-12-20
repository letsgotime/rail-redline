import test from 'node:test';
import assert from 'node:assert/strict';
import { scan } from '../src/index.js';
import { EM, EN } from './helpers.js';

test('counts em dashes and en dashes separately', () => {
  const r = scan(`One${EM}two${EM}three${EN}four.`);
  assert.equal(r.emDashes, 2);
  assert.equal(r.enDashes, 1);
  assert.equal(r.dashes, 3);
});

test('reports line and column for every dash', () => {
  const r = scan(`First line.\nSecond ${EM} line.`);
  assert.deepEqual(r.dashHits.map((d) => [d.line, d.col]), [[2, 8]]);
});

test('computes words and average sentence length', () => {
  const r = scan('One two three. Four five six seven eight.');
  assert.equal(r.words, 8);
  assert.equal(r.sentences, 2);
  assert.equal(r.avgSentenceLength, 4);
});

test('does not split sentences on abbreviations', () => {
  const r = scan('Use tools, e.g. a linter, to check. Then ship.');
  assert.equal(r.sentences, 2);
});

test('counts tells per label and keeps line and column', () => {
  const r = scan('Really good.\nVery good. Really.');
  assert.equal(r.tells.really, 2);
  assert.equal(r.tells.very, 1);
  assert.deepEqual(r.tellHits.map((h) => [h.line, h.col]), [[1, 1], [2, 1], [2, 12]]);
});

test('markdown mode skips fenced code, inline code and link targets', () => {
  const md = 'Plain prose here.\n\n```\nleverage robust seamless\n```\n\nUse `leverage` and [docs](https://example.com/seamless).';
  assert.equal(scan(md, { markdown: true }).tellCount, 0);
  assert.ok(scan(md).tellCount > 0);
});

test('markdown mode keeps line numbers aligned', () => {
  const md = '```\ncode\n```\n\nThis is truly bad.';
  const r = scan(md, { markdown: true });
  assert.equal(r.tellHits[0].line, 5);
});

test('html mode skips tags, scripts and styles', () => {
  const html = '<style>.robust{}</style><p class="seamless">Plain text.</p><script>var leverage=1</script>';
  assert.equal(scan(html, { html: true }).tellCount, 0);
});

test('brag density is hits per hundred words', () => {
  const r = scan('I built it. ' + 'word '.repeat(37));
  assert.equal(r.bragCount, 1);
  assert.equal(r.bragDensity, 2.5);
});

test('the brag pass can be skipped', () => {
  assert.equal(scan('I built it.', { brags: false }).bragCount, 0);
});

test('empty text scans to zeros', () => {
  const r = scan('');
  assert.equal(r.words, 0);
  assert.equal(r.avgSentenceLength, 0);
  assert.equal(r.bragDensity, 0);
});
