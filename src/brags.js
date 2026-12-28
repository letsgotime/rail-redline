// The brag list: the second pass. Copy can be clean of machine tells, true in
// every detail, and still make the reader dislike the person it is about. Nine
// categories. Pattern-based detectors catch the ones that can be caught by
// shape; the rest is judgment, and the model prompt carries the full list.

const APOS = "['\\u2019]";

export const BRAG_CATEGORIES = [
  { id: 'kicker', label: 'kicker', help: 'A short closing line that tells the reader the paragraph mattered.' },
  { id: 'virtue', label: 'volunteered virtue', help: 'Stating your own diligence, passion or standards.' },
  { id: 'contrast', label: 'contrast flex', help: 'Naming what others do so your half looks better.' },
  { id: 'myth', label: 'self-mythology', help: 'Describing years of life in the abstract.' },
  { id: 'weight', label: 'weight number', help: 'A figure carried for impressiveness, not meaning.' },
  { id: 'plug', label: 'embedded plug', help: 'A product or service pitched inside a story.' },
  { id: 'meaning', label: 'telling what it meant', help: 'Instructing the reader how to feel about it.' },
  { id: 'credit', label: 'first person carrying credit', help: 'An "I" attached to outcome, scale or status.' },
  { id: 'staff', label: 'wrong audience', help: 'Staff notes that escaped onto a page a customer reads.' },
];

/** Phrase detectors: [category id, regex source]. */
const PHRASES = [
  // 2. volunteered virtue
  ['virtue', `\\bI (?:have )?never once\\b`],
  ['virtue', `\\bI care (?:deeply |a lot |so much )?about\\b`],
  ['virtue', `\\bI(?:${APOS}m| am) (?:passionate|obsessed|dedicated|committed|meticulous|a perfectionist)\\b`],
  ['virtue', `\\bI(?:${APOS}d| would) work my (?:butt|tail) off\\b`],
  ['virtue', `\\bmore than most people do\\b`],
  ['virtue', `\\bwe read every (?:one|email|message|review)\\b`],
  ['virtue', `\\bI (?:read|reply to) every (?:one|email|message|review)\\b`],

  // 3. contrast flex
  ['contrast', `\\bmost (?:people|agencies|companies|sellers|vendors) (?:selling|meet|do|just|only|never|don${APOS}t)\\b`],
  ['contrast', `\\b(?:nobody|no one) else\\b`],
  ['contrast', `\\bnot an? \\w+, not an? \\w+\\b`],
  ['contrast', `\\bunlike (?:most|other|everyone)\\b`],
  ['contrast', `\\bwhile (?:others|everyone else)\\b`],

  ['contrast', `\\bit${APOS}s not (?:just |only |merely )?[^.!?,;\\n]{1,40}[,;] (?:it|but it)${APOS}s\\b`],

  // 4. self-mythology
  ['myth', `\\ban? \\w+ of one\\b`],
  ['myth', `\\ba (?:whole )?life (?:beside|spent|lived)\\b`],
  ['myth', `\\bnever once inside\\b`],
  ['myth', `\\bI${APOS}ve stopped trying\\b`],

  // 6. embedded plug
  ['plug', `\\ball of it is in\\b`],
  ['plug', `\\bit${APOS}s all in (?:the|my|our)\\b`],
  ['plug', `\\b(?:read|get|buy|grab) (?:my|the|our) (?:book|guide|course|playbook)\\b`],

  // 7. telling the reader what it meant
  ['meaning', `\\bthat${APOS}s the (?:only )?part (?:nobody|no one|most)\\b`],
  ['meaning', `\\bit${APOS}s the only (?:part|thing) I want to\\b`],
  ['meaning', `\\bwhich is why it matters\\b`],
  ['meaning', `\\bAnd that${APOS}s what matters\\b`],

  // 8. the I that carries credit
  ['credit', `\\bI (?:built|ran|grew|closed|created|launched|scaled|founded|led|won|delivered|transformed|turned around)\\b`],

  // 9. staff notes on a public page
  ['staff', `\\b(?:best guess|provisional|internal note|note to self|per our call|as discussed|FIXME|TODO|TBD)\\b`],
];

const COMPILED = PHRASES.map(([id, src]) => ({ id, regex: new RegExp(src, 'gi') }));

const KICKER_OPENERS = new RegExp(
  `^(?:That${APOS}s|It${APOS}s|This is|And that${APOS}s|Which is why|None of it|That is)\\b`,
  'i',
);
// Single digits as words ("One reason.") are ordinary prose, so only ten and up count.
const BIG_NUMBER_WORD =
  '(?:ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million)';
const UNIT_WORD = '(?:one|two|three|four|five|six|seven|eight|nine)';

/** Split text into sentences with offsets. Keeps abbreviations like "e.g." whole. */
export function splitSentences(text) {
  const masked = text.replace(
    /\b(?:e\.g|i\.e|vs|etc|Mr|Mrs|Ms|Dr|St|No|U\.S|U\.K|Inc|Ltd|Co)\./g,
    (m) => m.replace(/\./g, '\u0001'),
  );
  const out = [];
  let start = 0;
  const push = (end) => {
    const raw = masked.slice(start, end);
    const trimmed = raw.trim();
    if (trimmed) out.push({ text: trimmed.replace(/\u0001/g, '.'), index: start + raw.length - raw.trimStart().length });
  };
  // One pass: a sentence ends at a line break, or at . ! ? followed by space or the end.
  for (const m of masked.matchAll(/[.!?]+|\n/g)) {
    const after = m.index + m[0].length;
    if (m[0] === '\n') push(m.index);
    else if (after === masked.length || /\s/.test(masked[after])) push(after);
    else continue;
    start = after;
  }
  push(masked.length);
  return out;
}

function wordCount(s) {
  return (s.match(/[A-Za-z0-9][A-Za-z0-9'\u2019-]*/g) || []).length;
}

/** Shape-based detectors that need sentence context: kickers and weight numbers. */
function shapeBrags(text) {
  const hits = [];
  const paragraphs = [];
  const re = /[^\n]+(?:\n(?!\s*\n)[^\n]+)*/g;
  for (const m of text.matchAll(re)) paragraphs.push({ text: m[0], index: m.index });

  for (const p of paragraphs) {
    const sentences = splitSentences(p.text).map((s) => ({ ...s, index: s.index + p.index }));
    if (!sentences.length) continue;
    // Kicker: last sentence is shorter than every earlier one on average,
    // opens with a verdict phrase, and the paragraph had a point before it.
    const last = sentences[sentences.length - 1];
    const earlier = sentences.slice(0, -1);
    if (earlier.length) {
      const avg = earlier.reduce((n, s) => n + wordCount(s.text), 0) / earlier.length;
      if (KICKER_OPENERS.test(last.text) && wordCount(last.text) < avg && wordCount(last.text) <= 9) {
        hits.push({ category: 'kicker', match: last.text, index: last.index });
      }
    }
    // Weight number: a fragment of four words or fewer that is only a count.
    for (const s of sentences) {
      const w = wordCount(s.text);
      const startsWithCount = new RegExp(`^(?:\\$?[0-9][0-9,.]*[MKBmkb+%]?|${BIG_NUMBER_WORD}(?:-${UNIT_WORD})?)\\b`, 'i').test(s.text);
      if (w <= 4 && w >= 2 && startsWithCount && /[.!]$/.test(s.text)) {
        hits.push({ category: 'weight', match: s.text, index: s.index });
      }
    }
  }
  return hits;
}

/** Find every brag in `text`. Each hit carries a category id, the matched text and an offset. */
export function findBrags(text) {
  const hits = [];
  for (const { id, regex } of COMPILED) {
    regex.lastIndex = 0;
    for (const m of text.matchAll(regex)) {
      hits.push({ category: id, match: m[0], index: m.index });
    }
  }
  hits.push(...shapeBrags(text));
  // One hit per (category, offset).
  const seen = new Set();
  return hits
    .filter((h) => {
      const k = `${h.category}:${h.index}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .sort((a, b) => a.index - b.index);
}

export function bragLabel(id) {
  return BRAG_CATEGORIES.find((c) => c.id === id)?.label ?? id;
}
