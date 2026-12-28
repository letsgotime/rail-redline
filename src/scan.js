// scan(text): the offline, free pass. Counts tells and brags, em and en dashes,
// words and average sentence length. No network, no key.

import { findTells, TELL_CATEGORIES } from './tells.js';
import { findBrags, splitSentences, bragLabel } from './brags.js';

const EM = '\u2014';
const EN = '\u2013';

/** Replace a matched region with spaces, keeping newlines, so offsets stay valid. */
function blank(s) {
  return s.replace(/[^\n]/g, ' ');
}

/**
 * Remove the parts of a document that are not prose: fenced code, inline code,
 * HTML comments, tags, link targets. Same length as the input, so every hit
 * maps back to a real line and column.
 */
export function stripMarkup(text, { markdown = true, html = false, links = true } = {}) {
  let out = text;
  if (html) {
    out = out
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, blank)
      .replace(/<!--[\s\S]*?-->/g, blank)
      .replace(/<[^<>]+>/g, blank);
  }
  if (markdown) {
    out = out
      // YAML front matter at the top of a file is settings, not prose.
      .replace(/^---\r?\n(?=[\w-]+:)[\s\S]*?\r?\n---(?=\r?\n|$)/, blank)
      .replace(/^(```|~~~)[^\n]*\n[\s\S]*?^\1[^\n]*$/gm, blank)
      .replace(/<!--[\s\S]*?-->/g, blank)
      .replace(/`[^`\n]+`/g, blank)
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, blank)
      .replace(/<(?!https?:)[^<>\n]+>/g, blank);
    // links: false keeps addresses, for the fact scan, which has to see an invented one.
    if (links) out = out.replace(/\]\([^)\n]*\)/g, (m) => '] ' + blank(m.slice(2))).replace(/https?:\/\/[^\s)>\]]+/g, blank);
  }
  return out;
}

/** Returns a lookup from an offset to its line and column, without re-reading the text for every hit. */
function lineFinder(text) {
  const starts = [0];
  for (let i = text.indexOf('\n'); i !== -1; i = text.indexOf('\n', i + 1)) starts.push(i + 1);
  return (index) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= index) lo = mid;
      else hi = mid - 1;
    }
    return { line: lo + 1, col: index - starts[lo] + 1 };
  };
}

function wordsIn(text) {
  return text.match(/[A-Za-z0-9][A-Za-z0-9'\u2019-]*/g) || [];
}

function round(n, places = 1) {
  const f = 10 ** places;
  return Math.round(n * f) / f;
}

/**
 * Scan prose.
 *
 * @param {string} text
 * @param {{markdown?: boolean, html?: boolean, brags?: boolean}} [opts]
 *   markdown: skip fenced code, inline code, comments and link targets.
 *   html: skip tags, scripts and styles.
 *   brags: set false to skip the brag pass.
 */
export function scan(text, opts = {}) {
  const { markdown = false, html = false, brags: doBrags = true } = opts;
  const prose = markdown || html ? stripMarkup(text, { markdown, html }) : text;

  const lineCol = lineFinder(text);
  const words = wordsIn(prose);
  const sentences = splitSentences(prose);
  const sentenceWords = sentences.map((s) => wordsIn(s.text).length).filter((n) => n > 0);
  const avgSentenceLength = sentenceWords.length
    ? round(sentenceWords.reduce((a, b) => a + b, 0) / sentenceWords.length)
    : 0;

  const tellHits = findTells(prose).map((h) => ({ ...h, ...lineCol(h.index) }));
  const tells = {};
  for (const h of tellHits) tells[h.label] = (tells[h.label] || 0) + 1;

  const bragHits = doBrags ? findBrags(prose).map((h) => ({ ...h, ...lineCol(h.index) })) : [];
  const bragsByCategory = {};
  for (const h of bragHits) {
    const l = bragLabel(h.category);
    bragsByCategory[l] = (bragsByCategory[l] || 0) + 1;
  }

  // HTML and Markdown can spell a dash as an entity.
  const dashHits = [];
  for (const m of prose.matchAll(new RegExp(`${EM}|${EN}|&mdash;|&ndash;|&#8212;|&#8211;|&#x2014;|&#x2013;`, 'gi'))) {
    const match = [EM, '&mdash;', '&#8212;', '&#x2014;'].includes(m[0].toLowerCase()) ? EM : EN;
    dashHits.push({ match, index: m.index, ...lineCol(m.index) });
  }
  const emDashes = dashHits.filter((h) => h.match === EM).length;
  const enDashes = dashHits.length - emDashes;

  return {
    words: words.length,
    sentences: sentences.length,
    avgSentenceLength,
    emDashes,
    enDashes,
    dashes: emDashes + enDashes,
    dashHits,
    tellCount: tellHits.length,
    tells, // label -> count
    tellHits,
    bragCount: bragHits.length,
    brags: bragsByCategory, // category label -> count
    bragHits,
    bragDensity: words.length ? round((bragHits.length / words.length) * 100, 2) : 0,
    categories: TELL_CATEGORIES,
  };
}
