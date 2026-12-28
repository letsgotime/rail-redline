import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { report } from '../scripts/accuracy.mjs';

test('ACCURACY.md matches what the fact scan does today', () => {
  assert.equal(readFileSync(new URL('../ACCURACY.md', import.meta.url), 'utf8'), report(), 'run: node scripts/accuracy.mjs');
});
