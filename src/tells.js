// The tell list: words and phrases that make a careful reader think a machine
// wrote the page, or a committee approved it. Each entry has a label (what the
// receipt prints), a regular expression source, and a category.
//
// The rule behind the list: rewrite around a tell, never swap in a synonym with
// the same emptiness. "Utilize" to "use" is a fix. "Leverage" to "harness" is not.

const APOS = "['\\u2019]";

/** [label, pattern source, category] */
const RAW = [
  // Filler intensifiers
  ['actually', 'actually', 'intensifier'],
  ['really', 'really', 'intensifier'],
  ['very', 'very', 'intensifier'],
  ['truly', 'truly', 'intensifier'],
  ['simply', 'simply', 'intensifier'],
  ['just', 'just', 'intensifier'],
  ['quite', 'quite', 'intensifier'],
  ['basically', 'basically', 'intensifier'],
  ['definitely', 'definitely', 'intensifier'],
  ['certainly', 'certainly', 'intensifier'],
  ['honestly', 'honestly', 'intensifier'],
  ['obviously', 'obviously', 'intensifier'],
  ['incredibly', 'incredibly', 'intensifier'],
  ['extremely', 'extremely', 'intensifier'],
  ['seriously', 'seriously', 'intensifier'],
  ['literally', 'literally', 'intensifier'],
  ['undoubtedly', 'undoubtedly', 'intensifier'],

  // Corporate slop
  ['leverage', 'leverag(?:e|es|ed|ing)', 'corporate slop'],
  ['utilize', 'utiliz(?:e|es|ed|ing)', 'corporate slop'],
  ['robust', 'robust', 'corporate slop'],
  ['seamless', 'seamless(?:ly)?', 'corporate slop'],
  ['cutting-edge', 'cutting[- ]edge', 'corporate slop'],
  ['state-of-the-art', 'state[- ]of[- ]the[- ]art', 'corporate slop'],
  ['best-in-class', 'best[- ]in[- ]class', 'corporate slop'],
  ['world-class', 'world[- ]class', 'corporate slop'],
  ['industry-leading', 'industry[- ]leading', 'corporate slop'],
  ['top-notch', 'top[- ]notch', 'corporate slop'],
  ['next-level', 'next[- ]level', 'corporate slop'],
  ['innovative', 'innovative', 'corporate slop'],
  ['revolutionary', 'revolutionary', 'corporate slop'],
  ['revolutionize', 'revolutioniz(?:e|es|ed|ing)', 'corporate slop'],
  ['transformative', 'transformative', 'corporate slop'],
  ['game-changing', 'game[- ]chang(?:er|ers|ing)', 'corporate slop'],
  ['disruptive', 'disruptive', 'corporate slop'],
  ['passionate', 'passionate(?:ly)?', 'corporate slop'],
  ['unparalleled', 'unparalleled', 'corporate slop'],
  ['unmatched', 'unmatched', 'corporate slop'],
  ['synergy', 'synerg(?:y|ies)', 'corporate slop'],
  ['holistic', 'holistic', 'corporate slop'],
  ['bespoke', 'bespoke', 'corporate slop'],
  ['touchpoint', 'touchpoints?', 'corporate slop'],

  // AI-era tells
  ['delve', 'delv(?:e|es|ed|ing)', 'ai-era'],
  ['elevate', 'elevat(?:e|es|ed|ing)', 'ai-era'],
  ['unlock', 'unlock(?:s|ed|ing)?', 'ai-era'],
  ['unleash', 'unleash(?:es|ed|ing)?', 'ai-era'],
  ['empower', 'empower(?:s|ed|ing)?', 'ai-era'],
  ['embark', 'embark(?:s|ed|ing)?', 'ai-era'],
  ['tapestry', 'tapestry', 'ai-era'],
  ['testament', 'testament', 'ai-era'],
  ['realm', 'realm', 'ai-era'],
  ['ever-evolving', 'ever[- ]evolving', 'ai-era'],
  ['deep dive', '(?:deep dive|dive deep)', 'ai-era'],
  ['stay tuned', 'stay tuned', 'ai-era'],
  ['buckle up', 'buckle up', 'ai-era'],
  ['look no further', 'look no further', 'ai-era'],
  ['fast-paced world', 'fast[- ]paced world', 'ai-era'],
  ["in today's world", `in today${APOS}s (?:world|digital age|digital landscape)`, 'ai-era'],
  ['at the end of the day', 'at the end of the day', 'ai-era'],

  ['moreover', 'moreover', 'ai-era'],
  ['furthermore', 'furthermore', 'ai-era'],
  ["let's dive in", `let${APOS}s (?:dive|jump) (?:in|into)`, 'ai-era'],
  ['thrilled to announce', '(?:thrilled|excited|delighted) to (?:announce|share)', 'ai-era'],

  // Hedges and dead weight
  ['in order to', 'in order to', 'hedge'],
  ['strives to', 'strives? to', 'hedge'],
  ['aims to', 'aims? to', 'hedge'],
  ['committed to providing', 'committed to providing', 'hedge'],
  ['dedicated to providing', 'dedicated to providing', 'hedge'],
  ['we understand that', 'we understand that', 'hedge'],
  ["it's important to note", `it(?:${APOS}s| is) (?:important|worth) (?:to )?not(?:e|ing)`, 'hedge'],
  ['needless to say', 'needless to say', 'hedge'],
  ['when it comes to', 'when it comes to', 'hedge'],
  ['take it to the next level', 'take it to the next level', 'hedge'],
  ['tailored to your unique needs', 'tailored to (?:your|their|our) unique needs', 'hedge'],
  ['unique needs', 'unique needs', 'hedge'],
  ['exceed expectations', 'exceed(?:s|ed|ing)? expectations', 'hedge'],
];

export const TELLS = RAW.map(([label, source, category]) => ({
  label,
  category,
  // Any run of space matches, so a phrase split by a hard wrap is still found.
  regex: new RegExp(`(?<![\\w-])(?:${source.replaceAll('[- ]', '[-\\s]').replaceAll(' ', '\\s+')})(?![\\w-])`, 'gi'),
}));

export const TELL_CATEGORIES = ['intensifier', 'corporate slop', 'ai-era', 'hedge'];

/** Plain list of the labels, used in prompts. */
export const TELL_LABELS = TELLS.map((t) => t.label);

/**
 * Find every tell in `text`. Returns one hit per occurrence with its offset.
 * Whole-word matching, so "just" does not fire inside "adjust".
 */
export function findTells(text) {
  const hits = [];
  for (const t of TELLS) {
    t.regex.lastIndex = 0;
    for (const m of text.matchAll(t.regex)) {
      hits.push({ label: t.label, category: t.category, match: m[0], index: m.index });
    }
  }
  // Overlapping hits ("unique needs" inside "tailored to your unique needs"):
  // keep the longest, so one phrase is counted once.
  hits.sort((a, b) => a.index - b.index || b.match.length - a.match.length);
  const kept = [];
  let end = -1;
  for (const h of hits) {
    if (h.index < end) continue;
    kept.push(h);
    end = h.index + h.match.length;
  }
  return kept;
}
