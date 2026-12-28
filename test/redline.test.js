import test from 'node:test';
import assert from 'node:assert/strict';
import { redline, receipt, scan, formatOutput, parseReply } from '../src/index.js';
import { mockFetch, modelReply, anthropicReply, overviewResponse, relatedResponse, jsonResponse } from './helpers.js';

const SOURCE = "Larkspur Coffee Roasters is truly passionate about coffee. A 12 oz bag is just $14.50 and we roast every Tuesday. Orders ship within 2 days. Look no further!";
const GOOD = 'Larkspur Coffee Roasters roasts every Tuesday. A 12 oz bag is $14.50. Orders ship within 2 days.';
const NOW = new Date('2026-12-20T12:00:00Z');
const base = { text: SOURCE, apiKey: 'sk-test-not-real', now: NOW, tz: 'UTC' };

test('a clean first answer passes with one API call', async () => {
  const f = mockFetch([modelReply(GOOD)]);
  const r = await redline({ ...base, fetchImpl: f });
  assert.equal(r.passed, true);
  assert.equal(r.copy, GOOD);
  assert.equal(r.report.retries, 0);
  assert.equal(f.calls.length, 1);
});

test('calls the Messages API with the key, version header and default model', async () => {
  const f = mockFetch([modelReply(GOOD)]);
  await redline({ ...base, fetchImpl: f });
  const c = f.calls[0];
  assert.equal(c.url, 'https://api.anthropic.com/v1/messages');
  assert.equal(c.init.headers['x-api-key'], 'sk-test-not-real');
  assert.equal(c.init.headers['anthropic-version'], '2023-06-01');
  assert.equal(c.body.model, 'claude-sonnet-5-6');
  assert.match(c.body.system, /RULE ZERO/);
  assert.match(c.body.messages[0].content, /Larkspur/);
});

test('the model can be overridden', async () => {
  const f = mockFetch([modelReply(GOOD)]);
  await redline({ ...base, model: 'claude-test-model', fetchImpl: f });
  assert.equal(f.calls[0].body.model, 'claude-test-model');
});

test('rule zero and the tell list ride in the system prompt', async () => {
  const f = mockFetch([modelReply(GOOD)]);
  await redline({ ...base, voice: 'warm', destination: 'linkedin', intent: 'Make it friendlier', fetchImpl: f });
  const sys = f.calls[0].body.system;
  assert.match(sys, /Voice: warm/);
  assert.match(sys, /This is for LinkedIn/);
  assert.match(sys, /Make it friendlier/);
  assert.match(sys, /leverage/);
  assert.match(sys, /\[PRICE\]/);
});

test('an invented fact fails the scan and triggers one retry with the findings fed back', async () => {
  const bad = GOOD + ' Subscriptions start at $9.';
  const f = mockFetch([modelReply(bad), modelReply(GOOD)]);
  const r = await redline({ ...base, fetchImpl: f });
  assert.equal(f.calls.length, 2);
  assert.equal(r.report.retries, 1);
  assert.equal(r.passed, true);
  assert.equal(r.copy, GOOD);
  const retryTurn = f.calls[1].body.messages;
  assert.equal(retryTurn.length, 3);
  assert.equal(retryTurn[1].role, 'assistant');
  assert.match(retryTurn[2].content, /Unsupported price "\$9"/);
  assert.match(r.receipt, /RETRIES: 1/);
});

test('a leftover tell also triggers the retry', async () => {
  const f = mockFetch([modelReply('Larkspur Coffee Roasters roasts every Tuesday, truly. A 12 oz bag is $14.50.'), modelReply(GOOD)]);
  const r = await redline({ ...base, fetchImpl: f });
  assert.match(f.calls[1].body.messages[2].content, /"truly"/);
  assert.equal(r.passed, true);
});

test('a dash in the answer triggers the retry', async () => {
  const f = mockFetch([modelReply('Larkspur Coffee Roasters \u2014 roasts every Tuesday.'), modelReply(GOOD)]);
  const r = await redline({ ...base, fetchImpl: f });
  assert.equal(r.report.retries, 1);
  assert.equal(r.report.after.dashes, 0);
});

test('retries only once: a second failure is reported honestly, not hidden', async () => {
  const bad = GOOD + ' It costs $99.';
  const f = mockFetch([modelReply(bad), modelReply(bad)]);
  const r = await redline({ ...base, fetchImpl: f });
  assert.equal(f.calls.length, 2);
  assert.equal(r.passed, false);
  assert.match(r.receipt, /FACT SCAN: FAILED/);
  assert.match(r.receipt, /PRICE: \$99/);
  assert.ok(r.problems.length > 0);
});

test('maxRetries 0 never retries', async () => {
  const f = mockFetch([modelReply(GOOD + ' It costs $99.')]);
  const r = await redline({ ...base, maxRetries: 0, fetchImpl: f });
  assert.equal(f.calls.length, 1);
  assert.equal(r.passed, false);
});

test('bracketed gaps pass the scan and are listed on the receipt', async () => {
  const f = mockFetch([modelReply(GOOD + ' Subscriptions start at [SUBSCRIPTION PRICE].')]);
  const r = await redline({ ...base, fetchImpl: f });
  assert.equal(r.passed, true);
  assert.match(r.receipt, /GAPS LEFT FOR YOU: \[SUBSCRIPTION PRICE\]/);
});

test('the receipt carries the tier, before and after counts and a clean fact scan', async () => {
  const f = mockFetch([modelReply(GOOD)]);
  const r = await redline({ ...base, fetchImpl: f });
  assert.match(r.receipt, /TIER: Local CLI/);
  assert.match(r.receipt, /ENGINE: Claude \(claude-sonnet-5-6\)/);
  assert.match(r.receipt, /TELLS: 4 → 0/);
  assert.match(r.receipt, /FACT SCAN: CLEAN/);
  assert.match(r.receipt, /CLAIMS KEPT INTACT: 5 of 5/);
  assert.match(r.receipt, /DATAFORSEO: NOT RUN, REWRITE RAN UNGROUNDED/);
});

test('text the user typed in the intent counts as supplied by the user', async () => {
  const f = mockFetch([modelReply(GOOD + ' Based in Nashville.')]);
  const r = await redline({ ...base, intent: 'Mention that we are in Nashville', fetchImpl: f });
  assert.equal(r.passed, true);
});

test('the character limit is enforced for X and shown on the receipt', async () => {
  const long = 'Larkspur Coffee Roasters roasts every Tuesday. ' + 'A 12 oz bag is $14.50. '.repeat(14);
  const f = mockFetch([modelReply(long), modelReply(GOOD)]);
  const r = await redline({ ...base, destination: 'x', fetchImpl: f });
  assert.match(f.calls[1].body.messages[2].content, /limit is 280/);
  assert.match(r.receipt, /LENGTH: \d+ of 280 characters/);
});

test('a reply without tags is treated as all copy', async () => {
  const f = mockFetch([anthropicReply(GOOD)]);
  const r = await redline({ ...base, fetchImpl: f });
  assert.equal(r.copy, GOOD);
});

test('parseReply splits copy and moves', () => {
  const p = parseReply('<copy>\nHello.\n</copy>\n<moves>\n- One\n- Two\n</moves>');
  assert.equal(p.copy, 'Hello.');
  assert.deepEqual(p.moves, ['One', 'Two']);
});

test('the Anthropic key never appears in the output, the receipt or an error', async () => {
  const f = mockFetch([jsonResponse({ error: { type: 'authentication_error', message: 'bad key sk-test-not-real' } }, 401)]);
  await assert.rejects(redline({ ...base, fetchImpl: f }), (e) => {
    assert.match(e.message, /401/);
    assert.doesNotMatch(e.message, /sk-test-not-real/);
    return true;
  });
  const ok = await redline({ ...base, fetchImpl: mockFetch([modelReply(GOOD)]) });
  assert.doesNotMatch(ok.output + ok.receipt, /sk-test-not-real/);
});

test('an API failure surfaces as an error, not a silent pass', async () => {
  const f = mockFetch([jsonResponse({ error: { message: 'overloaded' } }, 529)]);
  await assert.rejects(redline({ ...base, fetchImpl: f }), /529/);
});

test('refuses empty input', async () => {
  await assert.rejects(redline({ ...base, text: '  ', fetchImpl: mockFetch([]) }), /no text/i);
});

// ---- grounding inside a run (all mocked; no real DataForSEO call) ----

const dfs = { login: 'test-login', password: 'test-password' };

test('grounding adds the target phrase to the prompt and a dated block to the receipt', async () => {
  const f = mockFetch((url) => {
    if (url.includes('keyword_overview')) return overviewResponse([['fresh roasted coffee', 4000, 30, 0.4], ['coffee subscription', 6000, 60]]);
    if (url.includes('related_keywords')) return relatedResponse([['coffee gift ideas', 900]]);
    return modelReply(GOOD);
  });
  const r = await redline({ ...base, ground: ['fresh roasted coffee', 'coffee subscription', 'nobody searches this'], dataforseo: dfs, fetchImpl: f });
  const modelCall = f.calls.find((c) => c.url.includes('/v1/messages'));
  assert.match(modelCall.body.system, /rank for: "fresh roasted coffee"/);
  assert.match(modelCall.body.system, /coffee gift ideas/);
  assert.match(r.receipt, /DATAFORSEO \(United States · en, pulled 2026-12-20\)/);
  assert.match(r.receipt, /TARGET PHRASE: fresh roasted coffee · 4,000\/mo · KD 30/);
  assert.match(r.receipt, /GAP NEVER MENTIONED: coffee gift ideas · 900\/mo/);
  assert.match(r.receipt, /NO DATA: nobody searches this/);
  assert.match(r.receipt, /3 phrases pulled in one batch · 2 returned/);
});

test('a grounding error is stated on the receipt and the rewrite continues', async () => {
  const f = mockFetch((url) => (url.includes('dataforseo') ? jsonResponse({ status_code: 40100, status_message: 'Authentication failed.' }, 401) : modelReply(GOOD)));
  const r = await redline({ ...base, ground: ['fresh roasted coffee'], dataforseo: dfs, fetchImpl: f });
  assert.equal(r.passed, true);
  assert.match(r.receipt, /DATAFORSEO: UNAVAILABLE \(status 401.*\), REWRITE RAN UNGROUNDED/);
  assert.equal(f.calls.filter((c) => c.url.includes('/v1/messages')).length, 1);
});

test('missing DataForSEO credentials skip grounding without a DataForSEO call', async () => {
  const f = mockFetch((url) => {
    assert.ok(!url.includes('dataforseo'), 'no DataForSEO call may be made');
    return modelReply(GOOD);
  });
  const r = await redline({ ...base, ground: ['fresh roasted coffee'], fetchImpl: f });
  assert.match(r.receipt, /DATAFORSEO: SKIPPED \(DATAFORSEO_LOGIN and DATAFORSEO_PASSWORD are not set\)/);
});

test('grounded keywords the user typed do not trip the fact scan', async () => {
  const f = mockFetch((url) => {
    if (url.includes('keyword_overview')) return overviewResponse([['coffee in Nashville', 800, 20]]);
    if (url.includes('related_keywords')) return relatedResponse([]);
    return modelReply(GOOD + ' Find us in Nashville.');
  });
  const r = await redline({ ...base, ground: ['coffee in Nashville'], dataforseo: dfs, fetchImpl: f });
  assert.equal(r.passed, true);
});

// ---- library surface ----

test('receipt() builds from scans alone and labels a sample', () => {
  const text = receipt({ now: NOW, tz: 'UTC', voice: 'plain', destination: 'website', before: scan('Really good.'), after: scan('Good.'), sample: true });
  assert.match(text, /^SAMPLE RECEIPT\. Written by hand/);
  assert.match(text, /ENGINE: none, hand-written sample/);
  assert.match(text, /FACT SCAN: NOT RUN/);
});

test('formatOutput puts the three parts in order', () => {
  const out = formatOutput({ copy: 'C', redline: 'R', receipt: 'X' });
  assert.ok(out.indexOf('## Clean copy') < out.indexOf('## Redline'));
  assert.ok(out.indexOf('## Redline') < out.indexOf('## Receipt'));
});

test('a cut-off answer is an error, never a passing run', async () => {
  const cut = { ok: true, status: 200, json: async () => ({ stop_reason: 'max_tokens', content: [{ type: 'text', text: '<copy>\nLarkspur' }], usage: {} }) };
  await assert.rejects(redline({ ...base, fetchImpl: mockFetch([cut]) }), /cut off/);
});

test('a refusal is reported as a refusal', async () => {
  const no = { ok: true, status: 200, json: async () => ({ stop_reason: 'refusal', content: [], usage: {} }) };
  await assert.rejects(redline({ ...base, fetchImpl: mockFetch([no]) }), /declined/);
});

test('a dropped fact triggers the retry', async () => {
  const short = 'Larkspur Coffee Roasters roasts every Tuesday.';
  const f = mockFetch([modelReply(short), modelReply(GOOD)]);
  const r = await redline({ ...base, fetchImpl: f });
  assert.match(f.calls[1].body.messages[2].content, /Missing fact "\$14\.50"/);
  assert.equal(r.passed, true);
});

test('a short surface or a stated intent may cut facts, and the receipt lists them', async () => {
  const short = 'Larkspur Coffee Roasters roasts every Tuesday.';
  for (const extra of [{ destination: 'x' }, { intent: 'Only the roasting day, under 50 words' }]) {
    const f = mockFetch([modelReply(short)]);
    const r = await redline({ ...base, ...extra, fetchImpl: f });
    assert.equal(f.calls.length, 1);
    assert.match(r.receipt, /NOT CARRIED OVER/);
    assert.doesNotMatch(r.receipt, /NOT CARRIED OVER:[^\n]*(?<![.\d])50(?![.\d])/);
  }
});
