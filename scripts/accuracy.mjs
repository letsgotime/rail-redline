// Runs the fact scan over accuracy/cases.json and writes ACCURACY.md.
import { readFileSync, writeFileSync } from 'node:fs';
import { factScan } from '../src/factscan.js';

const at = (p) => new URL(`../${p}`, import.meta.url);

export function report() {
  const cases = JSON.parse(readFileSync(at('accuracy/cases.json'), 'utf8')).map((c) => ({
    ...c,
    got: factScan(c.draft, c.rewrite).findings.length ? 'flag' : 'pass',
  }));
  const right = (list) => list.filter((c) => c.got === c.expect).length;
  const changed = cases.filter((c) => c.expect === 'flag');
  const faithful = cases.filter((c) => c.expect === 'pass');
  const table = (list) =>
    ['| Draft | Rewrite | Should | Did |', '|---|---|---|---|']
      .concat(list.map((c) => `| ${c.draft} | ${c.rewrite} | ${c.expect} | ${c.got} |`))
      .join('\n');
  return `# What the fact check catches, and what it misses

The fact check compares a rewrite with your draft and flags numbers, prices, dates, names and web addresses that the draft does not support. It runs without a model, so anyone can repeat these results with \`node scripts/accuracy.mjs\`.

These are cases we wrote to probe it, hard ones included. They are not a sample of real traffic and the share below is not an error rate.

- Changed or invented facts flagged: ${right(changed)} of ${changed.length}
- Faithful rewrites passed: ${right(faithful)} of ${faithful.length}

## Misses

Read your copy before you publish. These got through:

${table(cases.filter((c) => c.got !== c.expect))}

## Handled correctly

${table(cases.filter((c) => c.got === c.expect))}

Found a miss that is not listed? [Open an issue](https://github.com/letsgotime/rail-redline/issues/new/choose).
`;
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  writeFileSync(at('ACCURACY.md'), report());
}
