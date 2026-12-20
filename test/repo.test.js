import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { main } from '../src/cli.js';
import { sink } from './helpers.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TEXT = new Set(['.js', '.md', '.txt', '.json', '.yml', '.html', '']);

function files(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === '.git') continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) files(p, out);
    else if (TEXT.has(extname(name)) && !name.endsWith('.tgz')) out.push(p);
  }
  return out;
}

test('no file in the repo contains an em dash or an en dash', () => {
  const bad = [];
  for (const f of files(ROOT)) {
    const t = readFileSync(f, 'utf8');
    if (/[\u2013\u2014]/.test(t)) bad.push(f.replace(ROOT, ''));
  }
  assert.deepEqual(bad, []);
});

test('the README and CONTRIBUTING pass the tool\'s own check', async () => {
  const stdout = sink();
  const code = await main(['check', join(ROOT, 'README.md'), join(ROOT, 'CONTRIBUTING.md')], { stdout, stderr: sink(), env: {}, color: false });
  assert.equal(code, 0, stdout.text);
});

test('the example rewrite is clean against its original', async () => {
  const stdout = sink();
  const code = await main(
    ['check', join(ROOT, 'examples/after.txt'), '--source', join(ROOT, 'examples/before.txt')],
    { stdout, stderr: sink(), env: {}, color: false },
  );
  assert.equal(code, 0, stdout.text);
});

test('the example original is full of tells, which is the point of it', async () => {
  const stdout = sink();
  const code = await main(['check', join(ROOT, 'examples/before.txt')], { stdout, stderr: sink(), env: {}, color: false });
  assert.equal(code, 1);
});

test('package.json exposes a rail binary and needs no dependencies', () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.bin.rail, 'bin/rail.js');
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.devDependencies, undefined);
  assert.equal(pkg.license, 'MIT');
  assert.match(pkg.engines.node, /18/);
});

test('the library entry point exports the documented functions', async () => {
  const lib = await import('../src/index.js');
  for (const name of ['scan', 'factScan', 'redline', 'receipt']) assert.equal(typeof lib[name], 'function', name);
});
