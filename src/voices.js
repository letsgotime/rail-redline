// Voice profiles. A profile is a list of rules with teeth, not a mood board.
// A voice file you supply always wins over the stock four, except for the hard
// rules: facts kept, tells banned, nothing invented.

import { readFileSync, existsSync } from 'node:fs';

export const VOICES = {
  plain:
    'Voice: plain. Say what is meant in the fewest words that keep the meaning. Short sentences. Concrete nouns. No decoration, no throat-clearing. When in doubt, cut.',
  warm:
    'Voice: warm. One person talking to one customer they respect. Second person where the surface allows it. Contractions. No corporate distance and no third-person self-reference. Lead with the reader\'s real problem in their own words before the answer. Keep every trust-builder: real pricing, honest tradeoffs, telling them when they do not need something.',
  technical:
    'Voice: precise and technical. Use a specific figure wherever one exists in the source, and never let an adjective do a number\'s job. No superlatives. State units and timeframes. Comfortable being read by an expert.',
  authoritative:
    'Voice: authoritative. State the position first, then support it. No hedging before the claim. No qualifications in the opener.',
};

export const VOICE_NAMES = Object.keys(VOICES);

/**
 * Resolve a --voice value. A stock name returns its profile. Anything else is
 * treated as a path to a text or markdown file holding the brand's own rules.
 * @returns {{name: string, rules: string, custom: boolean}}
 */
export function resolveVoice(value = 'plain', { read = readFileSync, exists = existsSync } = {}) {
  const key = String(value).toLowerCase();
  if (Object.hasOwn(VOICES, key)) return { name: key, rules: VOICES[key], custom: false };
  if (exists(value)) {
    const body = String(read(value, 'utf8')).trim();
    if (!body) throw new Error(`Voice file is empty: ${value}`);
    return {
      name: 'custom',
      rules: `Voice, in the brand's own words. These rules override every other voice instruction in this prompt:\n${body}`,
      custom: true,
      path: value,
    };
  }
  throw new Error(`Unknown voice "${value}". Use one of ${VOICE_NAMES.join(', ')}, or a path to a voice file.`);
}
