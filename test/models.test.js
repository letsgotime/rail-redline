import test from 'node:test';
import assert from 'node:assert/strict';
import { newestSonnet, resolveModel, DEFAULT_MODEL } from '../src/models.js';
import { redline } from '../src/index.js';
import { mockFetch, modelReply, jsonResponse, anthropicReply } from './helpers.js';

const list = (...ids) => jsonResponse({ data: ids.map((id) => ({ id })) });

test('the newest Sonnet wins, ignoring dated ids and other families', () => {
  const ids = ['claude-sonnet-4-5-20250929', 'claude-sonnet-5-6', 'claude-sonnet-6', 'claude-opus-7', 'claude-sonnet-5-10'];
  assert.equal(newestSonnet(ids), 'claude-sonnet-6');
  assert.equal(newestSonnet(['claude-opus-7']), null);
});

test('falls back to the built-in model when the list cannot be read', async () => {
  const down = mockFetch(() => {
    throw new Error('offline');
  });
  assert.equal(await resolveModel({ apiKey: 'k', fetchImpl: down }), DEFAULT_MODEL);
  assert.equal(await resolveModel({ apiKey: 'k', fetchImpl: mockFetch(() => jsonResponse({}, 500)) }), DEFAULT_MODEL);
});

test('a run without a named model uses the newest one', async () => {
  const f = mockFetch((url) => (url.includes('/v1/models') ? list('claude-sonnet-9') : modelReply('A bag is $14.50.')));
  await redline({ text: 'A bag is $14.50.', apiKey: 'k', fetchImpl: f });
  assert.equal(f.calls.at(-1).body.model, 'claude-sonnet-9');
});

test('a cut off or declined answer is an error, never a finished rewrite', async () => {
  for (const [stop, message] of [['max_tokens', /cut off/], ['refusal', /declined/]]) {
    const f = mockFetch([anthropicReply('<copy>\nA bag is', { stop })]);
    await assert.rejects(redline({ text: 'A bag is $14.50.', apiKey: 'k', model: 'm', fetchImpl: f }), message);
  }
});

test('a long draft gets a long enough answer limit', async () => {
  const f = mockFetch([modelReply('A bag is $14.50.')]);
  await redline({ text: 'A bag is $14.50. '.repeat(2000), apiKey: 'k', model: 'm', fetchImpl: f });
  assert.ok(f.calls[0].body.max_tokens > 16_000);
});
