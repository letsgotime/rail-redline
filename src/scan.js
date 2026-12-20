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
export function stripMarkup(text, { markdown = true, html = false } = {}) {
  let out = text;
  if (html) {
    out = out
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, blank)
      .replace(/<!--[\s\S]*?-->/g, blank)
      .replace(/<[^>]+>/g, blank);
  }
  if (markdown) {
    out = out
      .replace(/^(```|~~~)[^\n]*\n[\s\S]*?^\1[^\n]*$/gm, blank)
      .replace(/<!--[\s\S]*?-->/g, blank)
      .replace(/`[^`\n]+`/g, blank)
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, blank)
      .replace(/<[^>\n]+>/g, blank)
      .replace(/\]\([^)\n]*\)/g, (m) => '] ' + blank(m.slice(2)))
      .replace(/https?:\/\/[^\s)>\]]+/g, blank);
  }
  return out;
}

function lineCol(text, index) {
  const before = text.slice(0, index);
  const line = before.split('\n').length;
  const col = index - before.lastIndexOf('\n');
  return { line, col };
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

  const words = wordsIn(prose);
  const sentences = splitSentences(prose);
  const sentenceWords = sentences.map((s) => wordsIn(s.text).length).filter((n) => n > 0);
  const avgSentenceLength = sentenceWords.length
    ? round(sentenceWords.reduce((a, b) => a + b, 0) / sentenceWords.length)
    : 0;

  const tellHits = findTells(prose).map((h) => ({ ...h, ...lineCol(text, h.index) }));
  const tells = {};
  for (const h of tellHits) tells[h.label] = (tells[h.label] || 0) + 1;

  const bragHits = doBrags ? findBrags(prose).map((h) => ({ ...h, ...lineCol(text, h.index) })) : [];
  const bragsByCategory = {};
  for (const h of bragHits) {
    const l = bragLabel(h.category);
    bragsByCategory[l] = (bragsByCategory[l] || 0) + 1;
  }

  const emDashes = (prose.match(new RegExp(EM, 'g')) || []).length;
  const enDashes = (prose.match(new RegExp(EN, 'g')) || []).length;
  const dashHits = [];
  for (const m of prose.matchAll(new RegExp(`[${EM}${EN}]`, 'g'))) {
    dashHits.push({ match: m[0], index: m.index, ...lineCol(text, m.index) });
  }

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
