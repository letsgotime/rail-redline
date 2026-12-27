// Cases found by trying to break the tool.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { factScan, scan, redline, callAnthropic, resolveVoice, resolveDestination, redlineSection } from '../src/index.js';
import { main } from '../src/cli.js';
import { mockFetch, modelReply, sink } from './helpers.js';

const caught = (source, output) => factScan(source, output).findings.map((f) => f.value);
const flags = (source, output) => assert.notDeepEqual(caught(source, output), [], `${source} -> ${output}`);
const clean = (source, output) => assert.deepEqual(caught(source, output), [], `${source} -> ${output}`);

async function cli(args, fetchImpl) {
  const stdout = sink();
  const stderr = sink();
  const code = await main(args, { stdout, stderr, env: { ANTHROPIC_API_KEY: 'k' }, fetchImpl, color: false });
  return { code, out: stdout.text, err: stderr.text };
}

test('a key with a line break is never echoed', async () => {
  const bad = 'sk-ant-FAKE\nexport FOO=1';
  await assert.rejects(callAnthropic({ apiKey: bad, system: 's', messages: [] }), (e) => !e.message.includes('FAKE'));
  const leaky = async () => {
    throw new Error('header sk-ant-FAKE is bad');
  };
  await assert.rejects(callAnthropic({ apiKey: 'sk-ant-FAKE', system: 's', messages: [], fetchImpl: leaky }), (e) => !e.message.includes('FAKE'));
});

test('swapped AM and PM, borrowed digits and look-alike names are caught', () => {
  flags('Open 8:00 AM to 5:00 PM.', 'Open 8:00 PM to 5:00 AM.');
  clean('Open at 8 am.', 'Open at 8:00.');
  flags('We have 2 roasters and 30 staff.', 'Save 30% today.');
  flags('We have 2 roasters and 30 staff.', 'Only $2.');
  flags('Raised $5.', 'We have 5 billion users.');
  flags('We are in Arkansas.', 'We are in Kansas.');
  flags('See acme.community today.', 'See acme.co today.');
  flags('We roast coffee.', 'Visit us in\nAustin.');
  flags('We roast coffee.', 'Home base: Nashville.');
  flags('We roast coffee.', 'New York is where we roast.');
  clean('We are in Montr\u00e9al.', 'Find us in Montr\u00e9al.');
});

test('figures with units, acronyms and gaps that hide a claim are caught', () => {
  for (const out of ['Trusted by 10k people.', 'It is 5x faster.', 'In 400ml cups.', 'Holds 100GB.', 'We are FDA approved.', '[FREE SHIPPING OVER 50 DOLLARS]']) flags('We sell cups.', out);
  clean('Cups hold 400 ml.', 'Cups hold 400ml.');
  clean('Cups.', 'Cups cost [PRICE] in [CITY].');
});

test('a weekday made plural is the same day', () => {
  clean('We roast every Tuesday.', 'We roast on Tuesdays.');
  flags('We roast every Tuesday.', 'We roast on Fridays.');
});

test('wrapped tells and dash entities are found', () => {
  assert.equal(scan('We did it in order\nto win on the cutting\nedge.').tellCount, 2);
  assert.equal(scan('Fast&mdash;cheap &ndash; good', { html: true }).dashes, 2);
});

test('large and awkward input finishes quickly', () => {
  const start = Date.now();
  scan('a'.repeat(100_000) + '.x');
  scan('<'.repeat(100_000), { html: true });
  scan('one \u2014 two.\n'.repeat(12_000));
  factScan('x', 'We go. Now.\n'.repeat(3_000));
  assert.ok(Date.now() - start < 8_000, `${Date.now() - start} ms`);
});

test('inherited object keys are not voices or destinations', () => {
  for (const name of ['constructor', '__proto__', 'toString']) {
    assert.throws(() => resolveVoice(name));
    assert.throws(() => resolveDestination(name));
  }
});

test('dropped claims are never called identical', () => {
  const none = { tells: {}, brags: {}, dashes: 0 };
  assert.doesNotMatch(redlineSection({ before: none, after: none, kept: { kept: 0, total: 4, dropped: ['12'] } }), /identical/);
});

test('an empty answer is an error', async () => {
  await assert.rejects(redline({ text: 'A bag is $14.50.', apiKey: 'k', model: 'm', fetchImpl: mockFetch([modelReply(''), modelReply('')]) }), /no copy/);
});

test('check: empty --source, code blocks and broken links', async () => {
  const d = mkdtempSync(join(tmpdir(), 'rail-'));
  writeFileSync(join(d, 'src.md'), 'Install it.\n');
  writeFileSync(join(d, 'out.md'), 'Install it.\n\n```\nnpm install thing@2.4.1 --port 8080\n```\n');
  assert.equal((await cli(['check', join(d, 'out.md'), '--source='])).code, 2);
  assert.equal((await cli(['check', join(d, 'out.md'), '--source', join(d, 'src.md')])).code, 0);
  mkdirSync(join(d, 'w'));
  writeFileSync(join(d, 'w', 'ok.md'), 'Fine words.\n');
  symlinkSync('nowhere', join(d, 'w', 'broken.md'));
  symlinkSync('.', join(d, 'w', 'loop'));
  assert.equal((await cli(['check', join(d, 'w')])).code, 0);
});

test('a bad --out path stops before anything is paid for', async () => {
  const d = mkdtempSync(join(tmpdir(), 'rail-'));
  writeFileSync(join(d, 'a.txt'), 'A bag is $14.50.');
  const f = mockFetch([]);
  assert.equal((await cli(['redline', join(d, 'a.txt'), '--out', join(d, 'no', 'r.md')], f)).code, 2);
  assert.equal(f.calls.length, 0);
});

test('short lines in a sign-off or a list are not read as names', () => {
  clean('Call us.', 'Thanks for reading\nWelcome back');
});
