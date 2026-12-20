import test from 'node:test';
import assert from 'node:assert/strict';
import { ground, score } from '../src/index.js';
import { mockFetch, overviewResponse, relatedResponse, jsonResponse } from './helpers.js';

const NOW = new Date('2026-12-20T12:00:00Z');
const creds = { login: 'test-login', password: 'test-password' };

test('score is volume over max(10, difficulty), with a floor of 10', () => {
  assert.equal(score(1000, 50), 20);
  assert.equal(score(1000, 2), 100);
  assert.equal(score(1000, null), 100);
  assert.equal(score(0, 40), 0);
});

test('picks the highest score, not the highest volume, and names variants', async () => {
  const f = mockFetch([
    overviewResponse([
      ['huge generic phrase', 5000, 90],
      ['mid phrase', 2000, 20],
      ['small phrase', 300, null],
    ]),
    relatedResponse([['mid phrase pricing', 800], ['how to pick a mid phrase', 120]]),
  ]);
  const g = await ground({ keywords: ['huge generic phrase', 'mid phrase', 'small phrase'], sourceText: 'We sell a thing.', fetchImpl: f, now: NOW, ...creds });
  assert.equal(g.ok, true);
  assert.equal(g.target.keyword, 'mid phrase');
  assert.deepEqual(g.variants.map((v) => v.keyword), ['huge generic phrase', 'small phrase']);
  assert.equal(g.gap.keyword, 'mid phrase pricing');
  assert.equal(g.question.keyword, 'how to pick a mid phrase');
});

test('every figure carries market, language and pull date', async () => {
  const f = mockFetch([overviewResponse([['one phrase', 500, 10]]), relatedResponse([])]);
  const g = await ground({ keywords: ['one phrase'], fetchImpl: f, now: NOW, ...creds });
  assert.equal(g.market, 'United States');
  assert.equal(g.language, 'en');
  assert.equal(g.pulled, '2026-12-20');
});

test('makes one overview batch, then one related call on the winner, and sends basic auth', async () => {
  const f = mockFetch([overviewResponse([['a b', 400, 20], ['c d', 100, 20]]), relatedResponse([])]);
  await ground({ keywords: ['a b', 'c d'], fetchImpl: f, now: NOW, ...creds });
  assert.equal(f.calls.length, 2);
  assert.match(f.calls[0].url, /keyword_overview\/live$/);
  assert.deepEqual(f.calls[0].body[0].keywords, ['a b', 'c d']);
  assert.equal(f.calls[0].body[0].location_name, 'United States');
  assert.match(f.calls[1].url, /related_keywords\/live$/);
  assert.equal(f.calls[1].body[0].keyword, 'a b');
  assert.equal(f.calls[0].init.headers.authorization, 'Basic ' + Buffer.from('test-login:test-password').toString('base64'));
});

test('phrases the API omits are listed as NO DATA', async () => {
  const f = mockFetch([overviewResponse([['has data', 300, 15]]), relatedResponse([])]);
  const g = await ground({ keywords: ['has data', 'nobody types this'], fetchImpl: f, now: NOW, ...creds });
  assert.deepEqual(g.noData, ['nobody types this']);
  assert.equal(g.requested, 2);
  assert.equal(g.returned, 1);
});

test('excluded phrases are listed and never chosen', async () => {
  const f = mockFetch([overviewResponse([['rental phrase', 9000, 10], ['real phrase', 500, 10]]), relatedResponse([])]);
  const g = await ground({ keywords: ['rental phrase', 'real phrase'], exclude: ['rental phrase'], fetchImpl: f, now: NOW, ...creds });
  assert.equal(g.target.keyword, 'real phrase');
  assert.deepEqual(g.excluded.map((e) => e.keyword), ['rental phrase']);
});

test('the gap skips related phrases the source already mentions', async () => {
  const f = mockFetch([
    overviewResponse([['car shipping', 900, 20]]),
    relatedResponse([['car shipping rates', 700], ['enclosed car transport', 400]]),
  ]);
  const g = await ground({ keywords: ['car shipping'], sourceText: 'We offer car shipping rates and more.', fetchImpl: f, now: NOW, ...creds });
  assert.equal(g.gap.keyword, 'enclosed car transport');
});

test('an auth failure comes back as ok:false with the status, never a throw', async () => {
  const f = mockFetch(() => jsonResponse({ status_code: 40100, status_message: 'Authentication failed.' }, 401));
  const g = await ground({ keywords: ['x y'], fetchImpl: f, now: NOW, ...creds });
  assert.equal(g.ok, false);
  assert.match(g.error, /401/);
  assert.equal(g.pulled, '2026-12-20');
});

test('a task-level error code is reported with its message', async () => {
  const f = mockFetch([overviewResponse([['x y', 10, 1]], { code: 40501 })]);
  const g = await ground({ keywords: ['x y'], fetchImpl: f, now: NOW, ...creds });
  assert.equal(g.ok, false);
  assert.match(g.error, /40501/);
});

test('an empty answer for every phrase is an error, not a guess', async () => {
  const f = mockFetch([overviewResponse([])]);
  const g = await ground({ keywords: ['x y'], fetchImpl: f, now: NOW, ...creds });
  assert.equal(g.ok, false);
  assert.match(g.error, /no data/);
});

test('a network failure is caught and reported', async () => {
  const f = mockFetch(() => {
    throw new Error('socket hang up');
  });
  const g = await ground({ keywords: ['x y'], fetchImpl: f, now: NOW, ...creds });
  assert.equal(g.ok, false);
  assert.match(g.error, /socket hang up/);
});

test('missing credentials make no call at all', async () => {
  const f = mockFetch(() => {
    throw new Error('should not be called');
  });
  const g = await ground({ keywords: ['x y'], fetchImpl: f, now: NOW });
  assert.equal(g.ok, false);
  assert.equal(f.calls.length, 0);
});

test('a failed related call keeps the target and notes the gap error', async () => {
  const f = mockFetch([overviewResponse([['a b', 400, 20]]), () => jsonResponse({ status_code: 50000 }, 500)]);
  const g = await ground({ keywords: ['a b'], fetchImpl: f, now: NOW, ...creds });
  assert.equal(g.ok, true);
  assert.equal(g.gap, null);
  assert.match(g.gapError, /500/);
});
