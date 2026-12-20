# Contributing to RAIL Redline

Thanks for helping. This is a small tool with no dependencies, and it should stay that way.

## Set up

Node 18 or newer. Nothing else to install.

```
git clone https://github.com/letsgotime/rail-redline.git
cd rail-redline
npm test
```

## What a good change looks like

- It has a test. The suite uses `node:test` and a mocked `fetch`. No test may call Anthropic or DataForSEO, and no test may read a real key.
- It keeps the package free of dependencies.
- The docs still pass the tool's own check: `npm run check:self`. The README and this file are held to the same rules as the copy the tool edits.
- It keeps the no-invented-facts rule intact. Anything that lets a model add a number, a name or a date without the fact scan seeing it will not be merged.

## Adding a tell

Tells live in `src/tells.js` as a label, a pattern and a category. Add a test in `test/tells.test.js` that shows a hit and a near miss, such as `just` against `adjust`.

## Adding a voice or a destination

Stock voices live in `src/voices.js` and destinations in `src/destinations.js`. A voice is a list of rules with teeth, not a mood. A destination changes the shape of the copy and never the claims in it.

## Style

Use US spelling. No em dashes or en dashes anywhere in the repo, in code comments included. Write the escapes `\u2014` and `\u2013` in code instead.

## Reporting a problem

Open an issue with the smallest text that reproduces it. Please remove anything private from the text first, and never paste an API key.
