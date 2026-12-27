// The `rail` command line. Two commands:
//   rail check    offline, free, CI friendly. Exit 1 on problems.
//   rail redline  rewrite with your own Anthropic key, then scan the answer.

import { readFileSync, readdirSync, statSync, lstatSync, writeFileSync, existsSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { scan, stripMarkup } from './scan.js';
import { factScan, KIND_NOUN } from './factscan.js';
import { redline } from './redline.js';
import { VOICE_NAMES } from './voices.js';
import { DESTINATION_NAMES } from './destinations.js';

const VERSION = '1.1.0';

const HELP = `rail: an open source AI writing editor that removes AI tells and shows its work.

Usage
  rail check <file|dir|-> [--source original.txt] [--json] [--allow-dashes] [--skip-brags]
  rail redline <file|-> [options]

rail check (offline, free, exit 1 on problems)
  Counts tells, brags, em and en dashes and average sentence length.
  With --source it also runs the fact scan: numbers, prices, percentages,
  dates, times, web addresses and proper nouns in the copy that the source
  lacks. Markdown files skip code blocks and inline code.
    --source <file>     the original text to check facts against
    --json              print the results as JSON
    --allow-dashes      do not count em and en dashes as problems
    --skip-brags        skip the brag pass

rail redline (needs ANTHROPIC_API_KEY)
    --voice <name|file>        ${VOICE_NAMES.join(' | ')} | path to your voice file (default plain)
    --destination <name>       ${DESTINATION_NAMES.join(' | ')} (default website)
    --intent "<text>"          what the copy should become, in your words
    --ground "kw one,kw two"   ground in DataForSEO search data (needs DATAFORSEO_LOGIN and DATAFORSEO_PASSWORD)
    --exclude "kw one,kw two"  phrases to leave out of the target on purpose
    --model <id>               default: the newest Claude Sonnet on your account, or set RAIL_MODEL
    --out <file>               write the three parts to a file
    --copy-only                print only the clean copy
    --json                     print the full result as JSON

Exit codes: 0 clean, 1 problems found, 2 usage or input error.
Docs: https://github.com/letsgotime/rail-redline
`;

const TEXT_EXT = new Set(['.md', '.markdown', '.mdx', '.txt', '.html', '.htm']);
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', 'coverage']);

class UsageError extends Error {}

/** Parse argv into { _: positionals, flags }. Flags with values take the next token. */
export function parseArgs(argv) {
  const valueFlags = new Set(['source', 'voice', 'destination', 'intent', 'ground', 'exclude', 'model', 'out']);
  const boolFlags = new Set(['json', 'allow-dashes', 'skip-brags', 'copy-only', 'help', 'version']);
  const out = { _: [], flags: {} };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h') out.flags.help = true;
    else if (a === '-v') out.flags.version = true;
    else if (a.startsWith('--')) {
      const [rawKey, inline] = a.slice(2).split(/=(.*)/s);
      if (valueFlags.has(rawKey)) {
        const v = inline !== undefined ? inline : argv[++i];
        if (v === undefined) throw new UsageError(`--${rawKey} needs a value.`);
        out.flags[rawKey] = v;
      } else if (boolFlags.has(rawKey)) out.flags[rawKey] = true;
      else throw new UsageError(`Unknown option --${rawKey}. Try rail --help.`);
    } else out._.push(a);
  }
  return out;
}

function walk(dir, found = []) {
  for (const name of readdirSync(dir).sort()) {
    if (name.startsWith('.') || SKIP_DIRS.has(name)) continue;
    const p = join(dir, name);
    let st = lstatSync(p);
    // A linked folder is skipped (it can loop back on itself), and so is a link that points nowhere.
    if (st.isSymbolicLink()) {
      st = statSync(p, { throwIfNoEntry: false });
      if (!st?.isFile()) continue;
    }
    if (st.isDirectory()) walk(p, found);
    else if (TEXT_EXT.has(extname(name).toLowerCase())) found.push(p);
  }
  return found;
}

function expand(targets) {
  const files = [];
  for (const t of targets) {
    if (t === '-') {
      files.push('-');
      continue;
    }
    if (!existsSync(t)) throw new UsageError(`No such file or directory: ${t}`);
    if (statSync(t).isDirectory()) files.push(...walk(t));
    else files.push(t);
  }
  return files;
}

function paint(on) {
  const c = (code) => (s) => (on ? `\u001b[${code}m${s}\u001b[0m` : s);
  return { red: c(31), yellow: c(33), dim: c(2), bold: c(1), green: c(32) };
}

function checkOne({ label, text, ext, source, flags }) {
  const markdown = ext === '.md' || ext === '.markdown' || ext === '.mdx';
  const html = ext === '.html' || ext === '.htm';
  const s = scan(text, { markdown, html, brags: !flags['skip-brags'] });
  // Code, scripts and tags are not claims. Addresses stay in.
  const facts = source !== null ? factScan(source, markdown || html ? stripMarkup(text, { markdown, html, links: false }) : text) : null;
  const problems = [];
  for (const h of s.tellHits) problems.push({ kind: 'tell', line: h.line, col: h.col, message: `${h.match} (${h.category})` });
  for (const h of s.bragHits) problems.push({ kind: 'brag', line: h.line, col: h.col, message: `${h.category}: "${h.match.slice(0, 60)}"` });
  if (!flags['allow-dashes']) {
    for (const h of s.dashHits ?? []) problems.push({ kind: 'dash', line: h.line, col: h.col, message: h.match === '\u2014' ? 'em dash' : 'en dash' });
  }
  if (facts) {
    for (const f of facts.findings) problems.push({ kind: 'fact', line: 0, col: 0, message: `${KIND_NOUN[f.kind] ?? f.kind} ${f.value} is not in the source`, context: f.context });
  }
  problems.sort((a, b) => a.line - b.line || a.col - b.col);
  return { file: label, ok: problems.length === 0, problems, stats: stripHits(s), facts };
}

function stripHits(s) {
  const { tellHits, bragHits, dashHits, categories, ...rest } = s;
  return rest;
}

async function runCheck({ positionals, flags, io }) {
  if (!positionals.length) throw new UsageError('rail check needs a file, a directory or - for stdin.');
  if (flags.source !== undefined && !flags.source) throw new UsageError('--source needs a file name, and got an empty value.');
  let source = flags.source !== undefined ? readText(flags.source, 'source') : null;
  if (source !== null) {
    const ext = extname(flags.source).toLowerCase();
    const markdown = ['.md', '.markdown', '.mdx'].includes(ext);
    const html = ext === '.html' || ext === '.htm';
    if (markdown || html) source = stripMarkup(source, { markdown, html, links: false });
  }
  const files = expand(positionals);
  if (!files.length) throw new UsageError('No .md, .txt or .html files found there.');
  const results = [];
  for (const f of files) {
    const text = f === '-' ? await io.readStdin() : readText(f, f);
    results.push(checkOne({ label: f === '-' ? '(stdin)' : f, text, ext: f === '-' ? '.txt' : extname(f).toLowerCase(), source, flags }));
  }

  if (flags.json) {
    io.stdout.write(JSON.stringify(results.length === 1 ? results[0] : results, null, 2) + '\n');
  } else {
    const c = paint(io.color);
    for (const r of results) {
      io.stdout.write(`${c.bold(r.file)}\n`);
      for (const p of r.problems) {
        const pos = p.line ? `${p.line}:${p.col}`.padEnd(8) : ''.padEnd(8);
        const kind = p.kind === 'tell' ? c.yellow(p.kind.padEnd(6)) : c.red(p.kind.padEnd(6));
        io.stdout.write(`  ${c.dim(pos)}${kind} ${p.message}\n`);
        if (p.context) io.stdout.write(`  ${''.padEnd(8)}${c.dim(p.context)}\n`);
      }
      const st = r.stats;
      io.stdout.write(
        `  ${r.ok ? c.green('clean') : c.red(r.problems.length + ' problem' + (r.problems.length === 1 ? '' : 's'))}` +
          ` ${c.dim(`· ${st.words} words · avg sentence ${st.avgSentenceLength} · tells ${st.tellCount} · brags ${st.bragCount} · dashes ${st.dashes}${r.facts ? ' · facts ' + (r.facts.ok ? 'clean' : r.facts.findings.length + ' unsupported') : ''}`)}\n`,
      );
    }
    const bad = results.filter((r) => !r.ok).length;
    if (results.length > 1) io.stdout.write(`\nChecked ${results.length} files: ${results.length - bad} clean, ${bad} with problems.\n`);
  }
  return results.every((r) => r.ok) ? 0 : 1;
}

function readText(path, what) {
  try {
    return readFileSync(path, 'utf8');
  } catch (e) {
    throw new UsageError(`Could not read ${what}: ${e.code === 'ENOENT' ? 'no such file' : e.message}`);
  }
}

const csv = (s) => (s ? s.split(',').map((x) => x.trim()).filter(Boolean) : []);

async function runRedline({ positionals, flags, io }) {
  if (positionals.length !== 1) throw new UsageError('rail redline needs exactly one file (or - for stdin).');
  const target = positionals[0];
  const text = target === '-' ? await io.readStdin() : readText(target, target);
  const apiKey = io.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new UsageError('ANTHROPIC_API_KEY is not set. rail redline calls the Anthropic API with your own key.');

  // Found before the run, not after it has been paid for.
  if (flags.out !== undefined && (!flags.out || !existsSync(dirname(flags.out)))) throw new UsageError(`Cannot write --out ${flags.out}: that folder does not exist.`);

  const result = await redline({
    text,
    apiKey,
    model: flags.model || io.env.RAIL_MODEL,
    voice: flags.voice || 'plain',
    destination: flags.destination || 'website',
    intent: flags.intent || '',
    ground: csv(flags.ground),
    exclude: csv(flags.exclude),
    dataforseo: { login: io.env.DATAFORSEO_LOGIN, password: io.env.DATAFORSEO_PASSWORD },
    fetchImpl: io.fetchImpl,
    now: io.now?.() ?? new Date(),
  });

  if (flags.out) {
    try {
      writeFileSync(flags.out, result.output);
    } catch (e) {
      io.stderr.write(`rail: could not write ${flags.out} (${e.code}). The result follows.\n`);
    }
  }
  if (flags.json) io.stdout.write(JSON.stringify(result, null, 2) + '\n');
  else if (flags['copy-only']) io.stdout.write(result.copy + '\n');
  else io.stdout.write(result.output);

  if (!result.passed) {
    io.stderr.write(`\nThe copy still fails its own scan after ${result.report.retries} retry:\n${result.problems.map((p) => `  - ${p}`).join('\n')}\nReview before you publish.\n`);
    return 1;
  }
  return 0;
}

/**
 * Run the CLI. Returns the exit code. Nothing here calls process.exit, so the
 * tests can drive it with fake streams and a fake fetch.
 */
export async function main(argv, io = {}) {
  const full = {
    stdout: io.stdout ?? process.stdout,
    stderr: io.stderr ?? process.stderr,
    env: io.env ?? process.env,
    fetchImpl: io.fetchImpl ?? globalThis.fetch,
    readStdin: io.readStdin ?? (async () => readFileSync(0, 'utf8')),
    now: io.now,
    color: io.color ?? Boolean((io.stdout ?? process.stdout).isTTY && !(io.env ?? process.env).NO_COLOR),
  };
  try {
    const { _: pos, flags } = parseArgs(argv);
    if (flags.version) {
      full.stdout.write(`${VERSION}\n`);
      return 0;
    }
    const [cmd, ...rest] = pos;
    if (flags.help || !cmd || cmd === 'help') {
      full.stdout.write(HELP);
      return cmd || flags.help ? 0 : 2;
    }
    if (cmd === 'check') return await runCheck({ positionals: rest, flags, io: full });
    if (cmd === 'redline') return await runRedline({ positionals: rest, flags, io: full });
    throw new UsageError(`Unknown command "${cmd}". Try rail --help.`);
  } catch (e) {
    full.stderr.write(`rail: ${e.message}\n`);
    return 2;
  }
}

export { HELP, VERSION };
