// Which Claude model a run uses when you do not name one. The newest Sonnet is
// read from your own account's model list, so a new release is picked up and a
// retired model drops out without a new version of this tool. --model or
// RAIL_MODEL holds it on one.

export const DEFAULT_MODEL = 'claude-sonnet-5-6'; // used when the list cannot be read
const LIST_ENDPOINT = 'https://api.anthropic.com/v1/models?limit=100';

/** Newest plain Sonnet in a list of ids. Dated snapshots and other families are ignored. */
export function newestSonnet(ids) {
  let best = null;
  let bestRank = -1;
  for (const id of ids) {
    const m = /^claude-sonnet-(\d{1,2})(?:-(\d{1,2}))?$/.exec(String(id));
    if (!m) continue;
    const rank = Number(m[1]) * 100 + Number(m[2] ?? 0);
    if (rank > bestRank) [best, bestRank] = [id, rank];
  }
  return best;
}

export async function resolveModel({ apiKey, fetchImpl = globalThis.fetch }) {
  try {
    const res = await fetchImpl(LIST_ENDPOINT, {
      headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return DEFAULT_MODEL;
    const body = await res.json();
    return newestSonnet((body.data ?? []).map((m) => m.id)) ?? DEFAULT_MODEL;
  } catch {
    return DEFAULT_MODEL;
  }
}
