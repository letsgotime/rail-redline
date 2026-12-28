# Changelog

## 1.1.1 (2026-12-28)

- A rewrite that drops a price, date or other fact from your draft goes back for one retry. Character-limited surfaces and `--intent` runs only list it.
- New tells: moreover, furthermore, let's dive in, thrilled to announce. A new brag: "it's not just X, it's Y".
- `check` skips the front matter at the top of a Markdown file.

## 1.1.0 (2026-12-28)

- Picks the newest Claude Sonnet model for your key. Pin one with `--model` or `RAIL_MODEL`.
- A cut-off or refused answer is now an error instead of half a rewrite.
- The fact check no longer lets a figure borrow digits from another one, and catches swapped AM and PM, look-alike names, units and acronyms.
- A weekday made plural is no longer flagged.
- API keys are checked before use and kept out of error messages.
- A wrong `--out` path or an empty `--source` file now stops the run before anything is billed.
- Publishes a list of [what the fact check catches and misses](ACCURACY.md).

## 1.0.0 (2026-12-20)

- First release.
