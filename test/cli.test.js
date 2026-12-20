import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { main, parseArgs } from '../src/cli.js';
import { sink, mockFetch, modelReply, EM } from './helpers.js';

const BIN = fileURLToPath(new URL('../bin/rail.js', import.meta.url));

function tmp() {
  return mkdtempSync(join(tmpdir(), 'rail-test-'));
}

async function run(argv, io = {}) {
  const stdout = sink();
  const stderr = sink();
  const code = await main(argv, { stdout, stderr, env: {}, color: false, ...io });
  return { code, out: stdout.text, err: stderr.text };
}

test('check: a clean file exits 0', async () => {
  const d = tmp();
  writeFileSync(join(d, 'a.txt'), 'The shop opens at nine. Coffee is on the left.');
  const r = await run(['check', join(d, 'a.txt')]);
  assert.equal(r.code, 0);
  assert.match(r.out, /clean/);
  rmSync(d, { recursive: true });
});

test('check: tells exit 1 and are listed with line and column', async () => {
  const d = tmp();
  writeFileSync(join(d, 'a.txt'), 'Fine line.\nWe leverage robust tools.');
  const r = await run(['check', join(d, 'a.txt')]);
  assert.equal(r.code, 1);
  assert.match(r.out, /2:4\s+tell\s+leverage/);
  assert.match(r.out, /robust/);
  rmSync(d, { recursive: true });
});

test('check: dashes fail by default and pass with --allow-dashes', async () => {
  const d = tmp();
  writeFileSync(join(d, 'a.txt'), `One${EM}two.`);
  assert.equal((await run(['check', join(d, 'a.txt')])).code, 1);
  assert.equal((await run(['check', join(d, 'a.txt'), '--allow-dashes'])).code, 0);
  rmSync(d, { recursive: true });
});

test('check: brags fail unless --skip-brags', async () => {
  const d = tmp();
  writeFileSync(join(d, 'a.txt'), 'I never once complained.');
  assert.equal((await run(['check', join(d, 'a.txt')])).code, 1);
  assert.equal((await run(['check', join(d, 'a.txt'), '--skip-brags'])).code, 0);
  rmSync(d, { recursive: true });
});

test('check: a missing file exits 2 with a plain message', async () => {
  const r = await run(['check', '/no/such/file.txt']);
  assert.equal(r.code, 2);
  assert.match(r.err, /No such file/);
});

test('check: no target exits 2', async () => {
  assert.equal((await run(['check'])).code, 2);
});

test('check: a directory is walked, skipping node_modules and dot folders', async () => {
  const d = tmp();
  mkdirSync(join(d, 'docs'));
  mkdirSync(join(d, 'node_modules'));
  mkdirSync(join(d, '.git'));
  writeFileSync(join(d, 'docs', 'a.md'), 'Plain words.');
  writeFileSync(join(d, 'docs', 'b.txt'), 'More plain words.');
  writeFileSync(join(d, 'docs', 'c.png'), 'not text');
  writeFileSync(join(d, 'node_modules', 'x.md'), 'We leverage this.');
  writeFileSync(join(d, '.git', 'y.md'), 'We leverage this.');
  const r = await run(['check', d]);
  assert.equal(r.code, 0);
  assert.match(r.out, /Checked 2 files: 2 clean, 0 with problems/);
  rmSync(d, { recursive: true });
});

test('check: markdown files skip code blocks', async () => {
  const d = tmp();
  writeFileSync(join(d, 'a.md'), 'Plain words.\n\n```\nleverage robust\n```\n');
  assert.equal((await run(['check', join(d, 'a.md')])).code, 0);
  writeFileSync(join(d, 'b.txt'), 'Plain words.\n\n```\nleverage robust\n```\n');
  assert.equal((await run(['check', join(d, 'b.txt')])).code, 1);
  rmSync(d, { recursive: true });
});

test('check: --source runs the fact scan and fails on an unsupported price', async () => {
  const d = tmp();
  writeFileSync(join(d, 'source.txt'), 'A bag of coffee.');
  writeFileSync(join(d, 'copy.txt'), 'A bag costs $14.50.');
  const r = await run(['check', join(d, 'copy.txt'), '--source', join(d, 'source.txt')]);
  assert.equal(r.code, 1);
  assert.match(r.out, /fact\s+price \$14\.50 is not in the source/);
  writeFileSync(join(d, 'source.txt'), 'A bag costs $14.50.');
  assert.equal((await run(['check', join(d, 'copy.txt'), '--source', join(d, 'source.txt')])).code, 0);
  rmSync(d, { recursive: true });
});

test('check: --source with a missing file exits 2', async () => {
  const d = tmp();
  writeFileSync(join(d, 'copy.txt'), 'Fine.');
  assert.equal((await run(['check', join(d, 'copy.txt'), '--source', '/no/such'])).code, 2);
  rmSync(d, { recursive: true });
});

test('check: --json prints parseable results', async () => {
  const d = tmp();
  writeFileSync(join(d, 'a.txt'), 'We leverage it.');
  const r = await run(['check', join(d, 'a.txt'), '--json']);
  const j = JSON.parse(r.out);
  assert.equal(j.ok, false);
  assert.equal(j.stats.tells.leverage, 1);
  assert.equal(r.code, 1);
  rmSync(d, { recursive: true });
});

test('check: - reads stdin', async () => {
  const r = await run(['check', '-'], { readStdin: async () => 'We leverage it.' });
  assert.equal(r.code, 1);
  assert.match(r.out, /\(stdin\)/);
});

test('flags: unknown options and commands exit 2', async () => {
  assert.equal((await run(['check', 'x', '--nope'])).code, 2);
  assert.equal((await run(['frobnicate'])).code, 2);
});

test('help and version exit 0, bare rail exits 2', async () => {
  assert.equal((await run(['--help'])).code, 0);
  assert.equal((await run(['--version'])).out.trim(), '1.0.0');
  assert.equal((await run([])).code, 2);
});

test('parseArgs handles --flag=value and booleans', () => {
  const a = parseArgs(['redline', 'f.txt', '--voice=warm', '--json']);
  assert.deepEqual(a._, ['redline', 'f.txt']);
  assert.equal(a.flags.voice, 'warm');
  assert.equal(a.flags.json, true);
});

test('redline: no ANTHROPIC_API_KEY exits 2 and names the variable', async () => {
  const d = tmp();
  writeFileSync(join(d, 'a.txt'), 'Some copy.');
  const r = await run(['redline', join(d, 'a.txt')], { env: {} });
  assert.equal(r.code, 2);
  assert.match(r.err, /ANTHROPIC_API_KEY/);
  rmSync(d, { recursive: true });
});

test('redline: runs end to end with a mocked API and writes --out', async () => {
  const d = tmp();
  writeFileSync(join(d, 'a.txt'), 'We are truly passionate. A bag is $14.50.');
  const f = mockFetch([modelReply('A bag is $14.50.')]);
  const r = await run(['redline', join(d, 'a.txt'), '--out', join(d, 'out.md'), '--voice', 'plain', '--destination', 'website'], {
    env: { ANTHROPIC_API_KEY: 'sk-test-not-real', RAIL_MODEL: 'claude-test-model' },
    fetchImpl: f,
  });
  assert.equal(r.code, 0);
  assert.match(r.out, /## Clean copy/);
  assert.match(r.out, /RAIL REDLINE RUN RECEIPT/);
  assert.equal(f.calls[0].body.model, 'claude-test-model');
  assert.match(readFileSync(join(d, 'out.md'), 'utf8'), /## Receipt/);
  rmSync(d, { recursive: true });
});

test('redline: --copy-only prints just the copy', async () => {
  const d = tmp();
  writeFileSync(join(d, 'a.txt'), 'We are truly passionate. A bag is $14.50.');
  const r = await run(['redline', join(d, 'a.txt'), '--copy-only'], { env: { ANTHROPIC_API_KEY: 'k' }, fetchImpl: mockFetch([modelReply('A bag is $14.50.')]) });
  assert.equal(r.out, 'A bag is $14.50.\n');
  rmSync(d, { recursive: true });
});

test('redline: a voice file is read and its rules reach the prompt', async () => {
  const d = tmp();
  writeFileSync(join(d, 'a.txt'), 'A bag is $14.50.');
  writeFileSync(join(d, 'voice.md'), 'Never say solutions. Under twenty words a sentence.');
  const f = mockFetch([modelReply('A bag is $14.50.')]);
  await run(['redline', join(d, 'a.txt'), '--voice', join(d, 'voice.md')], { env: { ANTHROPIC_API_KEY: 'k' }, fetchImpl: f });
  assert.match(f.calls[0].body.system, /Never say solutions/);
  rmSync(d, { recursive: true });
});

test('redline: an unknown voice or destination exits 2', async () => {
  const d = tmp();
  writeFileSync(join(d, 'a.txt'), 'Copy.');
  const env = { ANTHROPIC_API_KEY: 'k' };
  assert.equal((await run(['redline', join(d, 'a.txt'), '--voice', 'sparkly'], { env, fetchImpl: mockFetch([]) })).code, 2);
  assert.equal((await run(['redline', join(d, 'a.txt'), '--destination', 'billboard'], { env, fetchImpl: mockFetch([]) })).code, 2);
  rmSync(d, { recursive: true });
});

test('redline: an output that still fails after the retry exits 1 and says why', async () => {
  const d = tmp();
  writeFileSync(join(d, 'a.txt'), 'A bag of coffee.');
  const bad = modelReply('A bag costs $99.');
  const r = await run(['redline', join(d, 'a.txt')], { env: { ANTHROPIC_API_KEY: 'k' }, fetchImpl: mockFetch([bad, bad]) });
  assert.equal(r.code, 1);
  assert.match(r.err, /still fails its own scan/);
  assert.match(r.out, /FACT SCAN: FAILED/);
  rmSync(d, { recursive: true });
});

test('redline: an API error exits 2 without printing the key', async () => {
  const d = tmp();
  writeFileSync(join(d, 'a.txt'), 'Copy.');
  const f = mockFetch([{ ok: false, status: 401, json: async () => ({ error: { message: 'invalid x-api-key' } }) }]);
  const r = await run(['redline', join(d, 'a.txt')], { env: { ANTHROPIC_API_KEY: 'sk-test-not-real' }, fetchImpl: f });
  assert.equal(r.code, 2);
  assert.doesNotMatch(r.err + r.out, /sk-test-not-real/);
  rmSync(d, { recursive: true });
});

test('the real binary runs: exit 1 on problems, exit 0 when clean', () => {
  const d = tmp();
  writeFileSync(join(d, 'bad.txt'), 'We leverage it.');
  writeFileSync(join(d, 'good.txt'), 'We use it.');
  const bad = spawnSync(process.execPath, [BIN, 'check', join(d, 'bad.txt')], { encoding: 'utf8' });
  const good = spawnSync(process.execPath, [BIN, 'check', join(d, 'good.txt')], { encoding: 'utf8' });
  assert.equal(bad.status, 1);
  assert.equal(good.status, 0);
  rmSync(d, { recursive: true });
});
