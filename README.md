# RAIL Redline: an open source AI writing editor that removes AI tells and shows its work

<p align="center"><img src="docs/social-preview.png" alt="RAIL Redline, free and open source. An illustrative edit cuts a 14 word sentence to 6 words and takes 3 tells to none." width="100%"></p>

**Free and open source.** Run it on your own machine with your own key, or try the hosted version in a browser: [paddock20.com/rail/redline](https://paddock20.com/rail/redline).

[![test](https://github.com/letsgotime/rail-redline/actions/workflows/test.yml/badge.svg)](https://github.com/letsgotime/rail-redline/actions/workflows/test.yml) ![license MIT](https://img.shields.io/badge/license-MIT-F6A62B) ![dependencies 0](https://img.shields.io/badge/dependencies-0-F04E1A) ![node 18+](https://img.shields.io/badge/node-18%2B-9AA0AA)

RAIL Redline is a command line tool and a library that edits copy written by a model or a committee. It cuts the words that make a reader suspect a machine wrote the page, tells the model to keep your facts and add none, and flags numbers, prices, dates and names your draft does not support. The check is not perfect: see [what it catches and misses](ACCURACY.md). Every run ends with a receipt, so the edit can be checked months later. Use it to humanize AI text before it ships, to hold a folder of docs to one standard in CI, or to rewrite a page in a voice you define.

The rewrite runs on [Claude](https://claude.com), the AI model made by Anthropic. The offline `check` needs no model. Paddock20 is not affiliated with or endorsed by Anthropic.

## Quick start in 60 seconds

You need Node 18 or newer. Nothing else to install.

Check a file. This is offline and free, and it exits 1 when it finds a problem:

```
npx github:letsgotime/rail-redline check page.md
```

<p align="center"><img src="docs/images/hero.png" alt="The rail check command listing AI tells found in a paragraph, with a count and exit code 1" width="100%"></p>

Rewrite a file with your own Anthropic key:

```
export ANTHROPIC_API_KEY="your key"
npx github:letsgotime/rail-redline redline page.md --voice warm --destination website
```

You get the clean copy, the redline and the receipt, in that order. Add `--out result.md` to save all three, or `--copy-only` to print the copy alone.

To keep the command short, install it once: `npm install --global github:letsgotime/rail-redline`. Then run `rail check page.md`.

## The receipt

Every run writes its own record. Nothing on it is invented, and a pass that did not run says so.

<p align="center"><img src="docs/images/receipt.png" alt="A sample receipt showing tells cut, word counts, a clean fact scan and one gap left for the author" width="100%"></p>

The receipt above is a sample, written by hand from the method in [`examples/`](examples/). A real run prints the same fields with its own numbers, the model name, and, when you ground a run, the search data with its market, language and pull date.

## The three outputs

<p align="center"><img src="docs/images/outputs.png" alt="The three outputs of a run: clean copy, redline and receipt" width="100%"></p>

1. **Clean copy.** Ready to paste. For email, it starts with a `SUBJECT:` line.
2. **Redline.** What was cut and what was kept: tells and brags removed with counts, claims carried over, anything not carried over, gaps left for you, and the structural moves the model made.
3. **Receipt.** The record of the run, with before and after counts for tells, brags, words, sentence length and dashes, plus the fact scan result.

The full sample is in [`examples/sample-output.md`](examples/sample-output.md), next to the [original paragraph](examples/before.txt) and the [rewrite](examples/after.txt).

## What it catches

**Tells.** More than 60 words and phrases that make a careful reader think a machine wrote the page: filler intensifiers, corporate slop, AI-era phrases and hedges. The list lives in [`src/tells.js`](src/tells.js). The rule is to rewrite around a tell. Swapping `leverage` for `harness` keeps the same emptiness in a different costume.

**Brags.** Nine categories of copy that is clean, true and still makes the reader dislike the writer: the kicker line that says the paragraph mattered, volunteered virtue, the contrast flex, self-mythology, the weight number, the embedded plug, telling the reader what it meant, the first person carrying credit, and staff notes that escaped onto a public page.

**Dashes.** Em dashes and en dashes are counted on their own line of the receipt. More than one per 150 words reads as generated, and `rail check` fails on any by default. Pass `--allow-dashes` if your house style differs.

## `check` in CI

`rail check` reads files, folders or stdin. It skips code blocks and inline code in Markdown, and tags and scripts in HTML.

```yaml
# .github/workflows/copy.yml
name: copy
on: [pull_request]
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: npx github:letsgotime/rail-redline check README.md docs/
```

| Option | What it does |
| --- | --- |
| `--source original.txt` | Runs the fact scan: flags numbers, prices, percentages, dates, times, web addresses and names in the copy that the original lacks |
| `--json` | Prints results as JSON |
| `--allow-dashes` | Stops counting em and en dashes as problems |
| `--skip-brags` | Skips the brag pass |

Exit code 0 means clean, 1 means problems were found, and 2 means a usage or input error.

## Voices and destinations

`--voice` takes a stock name or a path to your own file. A voice file is plain text with rules that have teeth: banned words, a sentence length ceiling, stance rules. It overrides the stock voices. It cannot override the hard rules: facts kept, tells banned, nothing invented. See [`examples/voice.example.md`](examples/voice.example.md).

| Voice | What it does |
| --- | --- |
| `plain` | The fewest words that keep the meaning. Short sentences, concrete nouns. The default. |
| `warm` | One person talking to one customer. Second person, contractions, every trust-builder kept. |
| `technical` | A figure wherever the source has one. No superlatives. Units and timeframes stated. |
| `authoritative` | The position first, then the support. No hedging before the claim. |
| `your-voice.md` | Your own rules, in your own words. |

`--destination` changes the shape of the copy and never the claims in it.

| Destination | Shape | Limit checked |
| --- | --- | --- |
| `website` | Point first, short paragraphs, subheadings worded as buyer questions, a plain next step | none |
| `document` | Full sentences that read aloud, headings where the document has parts | none |
| `linkedin` | A first line under 12 words, short paragraphs, one idea, one closing question | 3,000 characters |
| `instagram` | A hook under 8 words, tight lines for a phone, no links | 2,200 characters |
| `email` | A `SUBJECT:` line under 7 words, one idea, one ask | none |
| `x` | One post, no hashtags unless the source has them | 280 characters |
| `meta` | A meta description | 155 characters |

Add `--intent "what the copy should become"` to say what you want in your own words.

## How the fact scan works

<p align="center"><img src="docs/images/facts.png" alt="The fact scan flagging an invented price, date and city that the original text does not contain" width="100%"></p>

A prompt rule is a request, and a model can ignore it. Models invent specifics that read as true: an acreage, a town, a price, a deadline. The first rule in the prompt is rule zero, which outranks every other instruction: never add a fact the original lacks. When the copy needs a specific it does not have, it leaves a bracketed gap such as `[PRICE]` for you to fill.

Then the code checks the model's work. After the answer comes back, the fact scan matches every number, price, percentage, date, time, web address and proper noun in the copy against your original text. Anything unsupported gets listed. If the copy fails its own scan, or still contains a tell or a dash, the findings go back to the model for one retry. A second miss is written on the receipt and the command exits 1. Nothing is hidden.

The same applies to a fact that goes missing. If your text states a price or a date and the copy drops it, the run goes back for the retry. Short surfaces with a character limit, and runs where you pass `--intent`, can cut on purpose, so there the loss is listed on the receipt instead. An answer the model did not finish is an error, and no copy is written.

The scan is a containment check, not fact-checking. Nothing offline can know whether a shop opens on Tuesdays. It asks one question: did this come from your text? That makes it deterministic, instant and free, and it cannot be talked out of its answer.

What it understands:

- `$1,496.99` and `1496.99` are the same number, and `1,200`, `1200` and `1200.00` match each other.
- `Jan 15`, `January 15` and `15 January` are the same date.
- `8 am` and `8:00 AM` are the same time.
- `four hundred` and `400` are the same number, in either direction.
- Gaps like `[PRICE]` pass, and are listed on the receipt so you can fill them.
- Text you type in `--intent` or `--ground` counts as supplied by you.

What it does not do: judge whether a claim is true, catch an invented fact that has no number, date or name in it, flag a lone capitalized word at the start of a sentence (which is grammar and not evidence), or check a spelled number under ten such as `nine`. It matches words, not meaning, so a number moved from one thing to another can pass. Read the diff.

## Grounding with DataForSEO (optional)

Bring your own [DataForSEO](https://dataforseo.com) account. Set `DATAFORSEO_LOGIN` and `DATAFORSEO_PASSWORD`, then pass the phrases a buyer would type:

```
rail redline page.md --ground "fresh roasted coffee,coffee subscription,coffee delivery"
```

One batch call to Labs `keyword_overview` (United States, English) pulls volume, difficulty, cost per click and intent for every phrase. Each phrase is scored as search volume divided by the larger of 10 and its keyword difficulty, so a big phrase that is hard to win does not beat a specific one you can. The winner goes into the prompt as the phrase to rank for. One call to `related_keywords` on the winner looks for a phrase with real demand that your text never mentions, and for a buyer question that can serve as a subheading. Use `--exclude` to leave a phrase out on purpose, such as a phrase for a product you do not sell.

Every figure on the receipt carries its market, language and pull date. These figures come from a real pull on 2026-12-20, formatted the way the receipt prints them:

```
DATAFORSEO (United States · en, pulled 2026-12-20):
  TARGET PHRASE: humanize ai text · 27,100/mo · KD 68 · informational
  BUYER VARIANT: ai writing detector · 27,100/mo · KD 79
  BUYER VARIANT: ai text humanizer · 9,900/mo · KD 82
  NO DATA: open source ai writing editor · remove em dashes from ai text
  10 phrases pulled in one batch · 8 returned · 1 call · one provider, no substitution
```

Phrases the API omits are listed under `NO DATA`. When difficulty is missing, the floor of 10 is used and the receipt prints `KD n/a` beside the paid competition value. If DataForSEO returns an error, the receipt says so, for example `DATAFORSEO: UNAVAILABLE (status 40100, ...), REWRITE RAN UNGROUNDED`, and the run continues. Nothing is estimated and no other provider is substituted. Without credentials, `--ground` is skipped and the receipt says that too.

DataForSEO bills your account for each call. Check their pricing first.

## Use it as a library

```
npm install github:letsgotime/rail-redline
```

```js
import { scan, factScan, redline, receipt } from 'rail-redline';

// Offline: tells, brags, dashes, sentence length
const s = scan('We leverage robust tools.');
s.tellCount;          // 2
s.tells;              // { leverage: 1, robust: 1 }
s.avgSentenceLength;  // 4

// Offline: facts in the output that the source lacks
const f = factScan('Tickets are available.', 'Tickets cost $750.');
f.ok;                 // false
f.findings;           // [{ kind: 'money', value: '$750', context: '...' }]

// Online: a full run. Pass your own key and, if you like, your own fetch.
const r = await redline({
  text: 'Your original copy.',
  apiKey: process.env.ANTHROPIC_API_KEY,
  voice: 'warm',
  destination: 'website',
});
r.copy;      // the clean copy
r.redline;   // what was cut and kept
r.receipt;   // the run receipt
r.passed;    // true when the copy cleared its own scan
```

`receipt(...)` builds a receipt from two scans and an optional fact scan, grounding block and retry count. `redline()` accepts `model`, `intent`, `ground`, `exclude`, `dataforseo`, `maxRetries` and `fetchImpl`. Everything is plain ESM JavaScript with no dependencies, and every network call goes through the `fetch` you pass in, which is how the test suite runs with no keys and no network.

## FAQ

**Is this an AI detector?** No. It does not predict what a detector will say. Detectors disagree with each other and with themselves. RAIL Redline edits for the reader: it removes the phrases people associate with machine writing and keeps what you said. It makes no promise about any detector.

**Can I trust the output as final?** Treat it as a first pass. It works as an editing aid. Read the redline, check the receipt, and review the diff before you publish. The fact scan catches invented numbers, dates and names. It cannot catch every possible mistake, and it cannot tell you whether your original was right.

**Where does my text go?** `check` runs entirely on your machine. `redline` sends your text to the Anthropic Messages API with your own key. With `--ground`, the phrases you list go to DataForSEO with your own login. Nothing goes anywhere else, and nothing is stored.

**What does a run cost?** You pay Anthropic for the request, or two requests when the retry runs, and DataForSEO for any grounding calls. The tool sets no prices and adds no fees.

**Which model does it use?** The newest Claude Sonnet on your account, read from the Anthropic model list at the start of a run, so a new release needs no update here. Set `RAIL_MODEL` or pass `--model` to hold it on one. The receipt names the model that answered.

**Why no dependencies?** The whole tool is plain JavaScript over `fetch`. The source is all there is to audit, and nothing can break on install.

**Does it work on code or contracts?** No. It edits marketing copy, documentation and posts. It skips code blocks in Markdown.

## Contributing

Pull requests are welcome. Read [`CONTRIBUTING.md`](CONTRIBUTING.md) first. In short: add a test, keep the package free of dependencies, and keep the README passing its own check with `npm run check:self`.

```
npm test
```

## License

MIT. See [`LICENSE`](LICENSE).

---

Made by [Paddock20](https://paddock20.com), a website design and development company in Nashville, TN. See [website development services](https://paddock20.com/website-development). Free to use, free to change. Want it set up for your team or built into your site? [paddock20.com/discovery](https://paddock20.com/discovery)
