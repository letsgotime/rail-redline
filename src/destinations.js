// Destination rules. The same message lands differently in different rooms.
// The destination changes the shape of the copy, never the claims in it.

export const DESTINATIONS = {
  website: {
    limit: null,
    note:
      'This is website copy. Front-load the point: the first sentence carries the meaning of the target phrase naturally. Short paragraphs a scanner can catch. Subheadings worded as the questions buyers type. End on a plain next step, not a slogan.',
  },
  document: {
    limit: null,
    note:
      'This is document prose. Full sentences that flow when read aloud. No fragments and no headline voice. Professional without stiffening. Use headings only when the document has real parts.',
  },
  linkedin: {
    limit: 3000,
    note:
      'This is for LinkedIn. The first line is under 12 words and strong enough to stop a scroll, because it stands alone before the fold. The first 210 characters matter most. Short paragraphs with air between them. One idea per post. End with one plain question or invitation. No hashtags unless the intent asks for them. Up to 3,000 characters.',
  },
  instagram: {
    limit: 2200,
    note:
      'This is for Instagram. The first line hooks in under 8 words. First 125 characters show before the fold. Tight lines, natural breaks, written to be read on a phone. Under 150 words unless the source needs more. No links. Up to 2,200 characters. No emoji and no hashtags unless the intent asks for them.',
  },
  email: {
    limit: null,
    note:
      'This is email copy. Start with a SUBJECT: line of fewer than 7 words, then a blank line, then the body. One idea, one ask. Short enough to read without scrolling. The sign-off matches the voice. The subject earns the open with a specific, not a tease.',
  },
  x: {
    limit: 280,
    note: 'This is for X. Hard stop at 280 characters. No hashtags unless the source already has them.',
  },
  meta: {
    limit: 155,
    note: 'This is meta description copy. Keep the total under 155 characters. No markdown.',
  },
};

export const DESTINATION_NAMES = Object.keys(DESTINATIONS);

export function resolveDestination(value = 'website') {
  const key = String(value).toLowerCase();
  if (!Object.hasOwn(DESTINATIONS, key)) {
    throw new Error(`Unknown destination "${value}". Use one of ${DESTINATION_NAMES.join(', ')}.`);
  }
  return { name: key, ...DESTINATIONS[key] };
}
