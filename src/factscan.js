// The fact scan: a containment check for rewritten copy.
//
// A prompt rule is a request, not a guarantee. Models invent confident
// specifics that read as publishable: an acreage, a town, a price, a deadline.
// This scan is not fact-checking. Nothing offline can know whether a shop is
// open on Tuesdays. The only question is: did this come from the source text?
//
// Every number, price, percentage, date, time, web address and proper noun in
// the output is matched against the source. Anything without support is
// returned. The scan never rewrites anything. It is deterministic, instant,
// free, and cannot be talked out of its answer.

const MONTHS = [
  'january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december',
];
const MONTH_ALT = [...MONTHS, ...MONTHS.map((m) => m.slice(0, 3)), 'sept'].join('|');

const ONES = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19,
};
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const SCALES = { hundred: 100, thousand: 1000, million: 1_000_000, billion: 1_000_000_000 };
const NUM_WORD = [...Object.keys(ONES), ...Object.keys(TENS), ...Object.keys(SCALES)].join('|');
const WORD_NUMBER_RE = new RegExp(`\\b(?:${NUM_WORD})(?:(?:[\\s-]+(?:and[\\s]+)?)(?:${NUM_WORD}))*\\b`, 'gi');

/** "four hundred and twelve" -> 412. Returns null when the phrase is not a number. */
export function wordsToNumber(phrase) {
  const parts = phrase.toLowerCase().split(/[\s-]+/).filter((p) => p && p !== 'and');
  if (!parts.length) return null;
  let total = 0;
  let current = 0;
  for (const p of parts) {
    if (p in ONES) current += ONES[p];
    else if (p in TENS) current += TENS[p];
    else if (p === 'hundred') current = (current || 1) * 100;
    else if (p === 'thousand' || p === 'million' || p === 'billion') {
      total += (current || 1) * SCALES[p];
      current = 0;
    } else return null;
  }
  return total + current;
}

/** Words capitalized for reasons other than being a name. */
const NOT_NAMES = new Set([
  'a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'from', 'in', 'into', 'of', 'on', 'or', 'per', 'the', 'to', 'with',
  'we', 'you', 'your', 'our', 'their', 'it', 'its', 'this', 'that', 'these', 'those', 'if', 'is', 'are', 'was', 'were',
  'be', 'been', 'has', 'have', 'had', 'do', 'does', 'did', 'not', 'no', 'yes', 'all', 'any', 'each', 'every', 'more',
  'most', 'less', 'than', 'then', 'when', 'where', 'what', 'which', 'who', 'how', 'why', 'so', 'up', 'down', 'out',
  'over', 'under', 'after', 'before', 'while', 'because', 'about', 'also', 'only', 'one', 'two', 'three', 'first',
  'next', 'last', 'new', 'now', 'here', 'there', 'subject', 'email',
]);

const NUM = '[0-9]+(?:,[0-9]{3})*(?:\\.[0-9]+)?';
const DIGIT_RE = new RegExp(NUM, 'g');
const SCALED_RE = new RegExp(`(${NUM})\\s?(thousand|million|billion)\\b`, 'gi');
/** "10k", "5x", "400ml", "100GB": a figure with its unit stuck or spaced onto it. */
const UNIT_RE = new RegExp(`\\b(${NUM})([A-Za-z]{1,3})\\b`, 'g');
const SPACED_UNIT_RE = new RegExp(`(${NUM})\\s?([A-Za-z]{1,3})\\b`, 'g');
const ORDINAL = /^(?:st|nd|rd|th)$/i;
/** A bare figure in the source can back a price only when the words around it say it is money. */
const MONEY_BEFORE = /(?:price|cost|total|fee|rate|pay|paid|usd|budget)s?\b[^.!?\n\d]{0,20}$/i;
const MONEY_AFTER = /^\s?(?:dollars?|bucks|usd)\b/i;
/** All capitals that are not a claim. */
const PLAIN_CAPS = new Set(['SUBJECT', 'OK', 'AM', 'PM', 'FAQ', 'CTA']);

/** "$1,496.99" and "1496.99" and "1,496.990" all compare equal. */
export function normalizeNumber(s) {
  let d = s.replace(/[^0-9.]/g, '');
  if (d.includes('.')) d = d.replace(/0+$/, '').replace(/\.$/, '');
  return d.replace(/^0+(?=\d)/, '');
}

function monthIndex(name) {
  const n = name.toLowerCase().replace(/\.$/, '');
  const i = MONTHS.findIndex((m) => m === n || m.slice(0, 3) === n.slice(0, 3));
  return i + 1;
}

function dateKey(monthName, day) {
  return `${monthIndex(monthName)}-${Number(day)}`;
}

function timeKeys(h, mm, suffix) {
  const base = `${Number(h)}:${mm || '00'}`;
  const sfx = suffix ? suffix.toLowerCase().replace(/\./g, '') : '';
  return { base, full: sfx ? base + sfx : base };
}

function contextAround(text, index, len) {
  const start = Math.max(0, index - 30);
  const end = Math.min(text.length, index + len + 30);
  return (start > 0 ? '\u2026' : '') + text.slice(start, end).replace(/\s+/g, ' ').trim() + (end < text.length ? '\u2026' : '');
}

/**
 * Pull every checkable fact out of `text`.
 * Each fact: { kind, value, key, index }. `key` is the normalized form that
 * support is checked by. A span never yields two facts: the digits inside a
 * date or time are part of that date or time.
 */
export function extractFacts(text) {
  const facts = [];
  const taken = []; // [start, end) spans already claimed
  const free = (i, len) => !taken.some(([s, e]) => i < e && i + len > s);
  const claim = (i, len) => taken.push([i, i + len]);
  const add = (kind, value, index, key) => {
    claim(index, value.length);
    facts.push({ kind, value, index, key });
  };

  // Web addresses and emails first, so their digits and capitals stay out of the rest.
  for (const m of text.matchAll(/\bhttps?:\/\/[^\s<>)"'\]]+|\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b|\b(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|org|net|io|dev|ai|co|app|us)\b(?:\/[^\s<>)"']*)?/gi)) {
    const value = m[0].replace(/[.,;:!?]+$/, '');
    add('url', value, m.index, value.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/$/, ''));
  }

  // Dates: "January 15", "Jan. 15, 2026", "15 January", "the 15th of March"
  const monthFirst = new RegExp(`\\b(${MONTH_ALT})\\.?\\s+([0-9]{1,2})(?:st|nd|rd|th)?(?:,?\\s+([0-9]{4}))?\\b`, 'gi');
  for (const m of text.matchAll(monthFirst)) {
    if (!free(m.index, m[0].length)) continue;
    add('date', m[0], m.index, dateKey(m[1], m[2]));
    if (m[3]) facts.push({ kind: 'number', value: m[3], index: m.index + m[0].length - 4, key: normalizeNumber(m[3]) });
  }
  const dayFirst = new RegExp(`\\b([0-9]{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${MONTH_ALT})\\b\\.?(?:,?\\s+([0-9]{4}))?`, 'gi');
  for (const m of text.matchAll(dayFirst)) {
    if (!free(m.index, m[0].length)) continue;
    add('date', m[0].replace(/\.$/, ''), m.index, dateKey(m[2], m[1]));
    if (m[3]) facts.push({ kind: 'number', value: m[3], index: m.index + m[0].length - 4, key: normalizeNumber(m[3]) });
  }

  // Times: "8:00 AM", "8 am", "14:30"
  for (const m of text.matchAll(/\b([0-9]{1,2})(?::([0-9]{2}))?\s?(a\.?m\.?|p\.?m\.?)(?![a-z])|\b([0-9]{1,2}):([0-9]{2})\b/gi)) {
    if (!free(m.index, m[0].length)) continue;
    const h = m[1] ?? m[4];
    const mm = m[2] ?? m[5];
    const { base, full } = timeKeys(h, mm, m[3]);
    claim(m.index, m[0].length);
    facts.push({ kind: 'time', value: m[0].trim().replace(/([ap]m)\.$/i, '$1'), index: m.index, key: full, alt: base });
  }

  // Money: "$750", "$1,496.99", "$1.5 million"
  for (const m of text.matchAll(new RegExp(`\\$\\s?${NUM}(?:\\s?(?:million|billion|thousand|k|m)\\b)?`, 'gi'))) {
    if (!free(m.index, m[0].length)) continue;
    add('money', m[0].trim(), m.index, normalizeNumber(m[0].replace(/[a-z\s]+$/i, '')) + scaleSuffix(m[0]));
  }

  // Percentages: "2%", "30 percent"
  for (const m of text.matchAll(new RegExp(`${NUM}\\s?(?:%|percent\\b)`, 'gi'))) {
    if (!free(m.index, m[0].length)) continue;
    add('percent', m[0].trim(), m.index, normalizeNumber(m[0]));
  }

  for (const m of text.matchAll(SCALED_RE)) {
    if (!free(m.index, m[0].length)) continue;
    add('number', m[0], m.index, `${normalizeNumber(m[1])} ${m[2].toLowerCase()}`);
  }
  for (const m of text.matchAll(UNIT_RE)) {
    if (ORDINAL.test(m[2]) || !free(m.index, m[0].length)) continue;
    add('number', m[0], m.index, normalizeNumber(m[1]) + m[2].toLowerCase());
  }

  // Spelled-out quantities: "four hundred", "twelve", "twenty-five". Single words
  // below ten are ordinary prose ("one reason", "three steps") and stay unflagged.
  for (const m of text.matchAll(WORD_NUMBER_RE)) {
    if (!free(m.index, m[0].length)) continue;
    const n = wordsToNumber(m[0]);
    if (n === null) continue;
    if (!/[\s-]/.test(m[0]) && n < 10) continue;
    add('number', m[0], m.index, String(n));
  }

  // Digits: "400", "12", "2026", "15th"
  for (const m of text.matchAll(new RegExp(`\\b${NUM}(?:st|nd|rd|th)?\\b`, 'g'))) {
    if (!free(m.index, m[0].length)) continue;
    const raw = m[0].replace(/(?:st|nd|rd|th)$/i, '');
    add('number', m[0], m.index, normalizeNumber(raw));
  }

  // Acronyms are claims too ("FDA approved"). A line set wholly in capitals is a heading.
  for (const m of text.matchAll(/(?<![\p{L}\p{N}_])\p{Lu}{2,6}(?![\p{L}\p{N}_])/gu)) {
    if (PLAIN_CAPS.has(m[0]) || !free(m.index, m[0].length) || !/\p{Ll}/u.test(lineAt(text, m.index))) continue;
    add('name', m[0], m.index, m[0].toLowerCase());
  }

  // Proper nouns: a capitalized word or run of up to three, not a grammar capital.
  for (const m of text.matchAll(/(?<![\p{L}\p{N}_])\p{Lu}\p{L}{2,}(?:\s+\p{Lu}\p{L}{2,}){0,2}(?![\p{L}\p{N}_])/gu)) {
    if (!free(m.index, m[0].length)) continue;
    const name = m[0];
    const words = name.toLowerCase().split(/\s+/);
    if (name === name.toUpperCase()) continue; // acronyms and shouted headings
    if (words.every((w) => NOT_NAMES.has(w) || MONTHS.includes(w))) continue;
    const startsSentence = isSentenceStart(text, m.index);
    // A lone capital at the start of a sentence is grammar, not evidence. A run of
    // two or more capitalized words there is a name ("Acme Corp ships...").
    // After a colon, a lone capital that ends the sentence is a value ("Home base: Nashville.").
    const afterColon = /:\s*$/.test(text.slice(Math.max(0, m.index - 10), m.index)) && /^\s*(?:[.!?]|$)/.test(text.slice(m.index + name.length, m.index + name.length + 4));
    if (startsSentence && words.length < 2 && !afterColon) continue;
    if (startsSentence && looksLikeHeading(text, m.index)) continue;
    const trimmed = trimLeadingGrammar(name, startsSentence && !afterColon);
    if (!trimmed) continue;
    facts.push({ kind: 'name', value: trimmed.name, index: m.index + trimmed.offset, key: trimmed.name.toLowerCase() });
  }

  return facts.sort((a, b) => a.index - b.index);
}

function scaleSuffix(s) {
  const m = s.match(/\b(million|billion|thousand|k|m)\b\s*$/i);
  if (!m) return '';
  const w = m[1].toLowerCase();
  return w === 'k' ? ' thousand' : w === 'm' ? ' million' : ' ' + w;
}

/** A short line with no sentence punctuation is a heading or a list label, where Title Case is style. */
function looksLikeHeading(text, index) {
  const start = text.lastIndexOf('\n', index - 1) + 1;
  let end = text.indexOf('\n', index);
  if (end === -1) end = text.length;
  const line = text.slice(start, end).replace(/^[\s>#*\-\u2022]+/, '').trim();
  return line.split(/\s+/).length <= 10 && !/[.!?]["')\]]?$/.test(line) && !/[.!?]\s/.test(line);
}

function lineAt(text, index) {
  const start = text.lastIndexOf('\n', index - 1) + 1;
  const end = text.indexOf('\n', index);
  return text.slice(start, end === -1 ? text.length : end);
}

function isSentenceStart(text, index) {
  // Only the last few characters matter, and reading the whole prefix each time is slow on long files.
  const from = Math.max(0, index - 80);
  const before = text.slice(from, index);
  if (from === 0 && /^[\s>#*\-\u2022]*$/.test(before)) return true;
  // A hard-wrapped line carries on the sentence above it.
  // Only when the line above plainly is unfinished, so a list of short lines is left alone.
  if (/(?:,|\b(?:a|an|and|at|by|for|from|in|near|of|on|or|our|the|to|with)|[^\n]{60}\p{Ll})[ \t]*\r?\n[ \t]*$/u.test(before)) return false;
  if (/\n[\s>#*\-\u2022]*$/.test(before)) return true;
  return /[.!?:]["')\]]?\s+$/.test(before);
}

/** "The Larkspur" at a sentence start: drop the grammar word and keep the name. */
function trimLeadingGrammar(name, startsSentence) {
  const parts = name.split(/(\s+)/);
  let offset = 0;
  let i = 0;
  while (i < parts.length) {
    const w = parts[i];
    if (/^\s+$/.test(w)) {
      offset += w.length;
      i++;
      continue;
    }
    // "New York" keeps its first word.
    if (NOT_NAMES.has(w.toLowerCase()) && !(w === 'New' && parts.length > i + 2)) {
      offset += w.length;
      i++;
      continue;
    }
    break;
  }
  const rest = parts.slice(i).join('').trim();
  if (!rest) return null;
  if (startsSentence && !/\s/.test(rest)) return null; // single word left at a sentence start
  return { name: rest, offset };
}

/**
 * Build the lookup of everything the source supports.
 * `extra` is text the user typed alongside the source (an intent line, search
 * phrases), which counts as supplied by the user.
 */
export function supportOf(source) {
  const lower = source.toLowerCase();
  const nums = new Set();
  const moneyKeys = new Set();
  const dates = new Set();
  const times = new Set();
  const bareTimes = new Set();
  const bases = new Set();
  const percents = new Set();
  const units = new Set();
  const urls = new Set();

  for (const m of source.matchAll(DIGIT_RE)) nums.add(normalizeNumber(m[0]));
  for (const m of source.matchAll(WORD_NUMBER_RE)) {
    const n = wordsToNumber(m[0]);
    if (n !== null) nums.add(String(n));
  }
  for (const m of source.matchAll(SCALED_RE)) nums.add(`${normalizeNumber(m[1])} ${m[2].toLowerCase()}`);
  for (const m of source.matchAll(SPACED_UNIT_RE)) units.add(normalizeNumber(m[1]) + m[2].toLowerCase());
  for (const m of source.matchAll(DIGIT_RE)) {
    const near = MONEY_BEFORE.test(source.slice(Math.max(0, m.index - 40), m.index)) || MONEY_AFTER.test(source.slice(m.index + m[0].length, m.index + m[0].length + 10));
    if (near) moneyKeys.add(normalizeNumber(m[0]));
  }
  for (const f of extractFacts(source)) {
    if (f.kind === 'date') dates.add(f.key);
    if (f.kind === 'time') {
      times.add(f.key);
      bases.add(f.alt);
      if (f.key === f.alt) bareTimes.add(f.alt);
    }
    if (f.kind === 'url') urls.add(f.key);
    if (f.kind === 'money') moneyKeys.add(f.key);
    if (f.kind === 'percent') percents.add(f.key);
  }
  return { lower: lower.replace(/\s+/g, ' '), nums, moneyKeys, percents, units, dates, times, bareTimes, bases, urls };
}

const escapeRe = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function isSupported(fact, sup) {
  switch (fact.kind) {
    case 'money':
      return sup.moneyKeys.has(fact.key);
    case 'percent':
      return sup.percents.has(fact.key);
    case 'number':
      return sup.nums.has(fact.key) || sup.units.has(fact.key);
    case 'date':
      return sup.dates.has(fact.key);
    case 'time':
      // With am or pm it must match, or the source must have given none. Without, any time at that hour will do.
      return fact.key === fact.alt ? sup.bases.has(fact.alt) : sup.times.has(fact.key) || sup.bareTimes.has(fact.alt);
    case 'url':
      return sup.urls.has(fact.key) || new RegExp(`${escapeRe(fact.key)}(?![a-z0-9-]|\\.[a-z])`).test(sup.lower);
    case 'name': {
      // "Tuesdays" is the Tuesday the draft named.
      const name = escapeRe(fact.key.replace(/\s+/g, ' ').replace(/days$/, 'day'));
      return new RegExp(`(?<![\\p{L}\\p{N}])${name}(?:e?s)?(?![\\p{L}\\p{N}])`, 'u').test(sup.lower);
    }
    default:
      return false;
  }
}

/** Bracketed gaps like [PRICE] are the sanctioned way to leave a hole. */
export const GAP_RE = /\[[A-Z]+(?:[ _/-][A-Z]+){0,2}(?: \d)?\]/g;

function blankGaps(text) {
  return text.replace(GAP_RE, (m) => ' '.repeat(m.length));
}

/**
 * Facts present in `output` that the source does not support.
 *
 * @param {string} source  the original text (plus anything the user typed alongside it)
 * @param {string} output  the rewritten copy
 * @returns {{ok: boolean, findings: Array, gaps: string[], summary: string, counts: object, checked: number}}
 */
export function factScan(source, output) {
  const sup = supportOf(source);
  const gaps = [...output.matchAll(GAP_RE)].map((m) => m[0]);
  const prose = blankGaps(output);
  const seen = new Set();
  const findings = [];
  const all = extractFacts(prose);
  for (const f of all) {
    if (isSupported(f, sup)) continue;
    const k = `${f.kind}:${f.key}`;
    if (seen.has(k)) continue;
    seen.add(k);
    findings.push({ kind: f.kind, value: f.value, context: contextAround(output, f.index, f.value.length) });
  }
  const counts = findings.reduce((a, f) => ((a[f.kind] = (a[f.kind] || 0) + 1), a), {});
  return {
    ok: findings.length === 0,
    findings,
    gaps,
    counts,
    checked: all.length,
    summary: summarize(findings),
  };
}

export const KIND_NOUN = { money: 'price', percent: 'percentage', number: 'number', date: 'date', time: 'time', name: 'name', url: 'web address' };

export function summarize(findings) {
  if (!findings.length) return 'every fact in the copy traces to the original';
  const by = findings.reduce((a, f) => ((a[f.kind] = (a[f.kind] || 0) + 1), a), {});
  return (
    Object.entries(by)
      .map(([k, n]) => `${n} ${KIND_NOUN[k] ?? k}${n > 1 ? 's' : ''}`)
      .join(', ') + ' with no support in the original'
  );
}

/**
 * Of the facts the source states, how many survive into the output?
 * Returns { kept, total, dropped: [] }. Names are matched loosely, the rest exactly.
 */
export function keptFacts(source, output) {
  const outSup = supportOf(output);
  const facts = extractFacts(blankGaps(source)).filter((f) => f.kind !== 'name' || f.value.length > 2);
  const seen = new Set();
  const uniq = facts.filter((f) => {
    const k = `${f.kind}:${f.key}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  const dropped = uniq.filter((f) => !isSupported(f, outSup));
  return { total: uniq.length, kept: uniq.length - dropped.length, dropped: dropped.map((f) => f.value) };
}
