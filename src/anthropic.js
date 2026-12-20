// A minimal Anthropic Messages API client built on fetch. No SDK.
// The key comes from the caller (the CLI reads ANTHROPIC_API_KEY). It is never
// logged, never written to a file and never included in an error message.

export const DEFAULT_MODEL = 'claude-sonnet-5-5';
const ENDPOINT = 'https://api.anthropic.com/v1/messages';
const API_VERSION = '2023-06-01';

export class RailError extends Error {
  constructor(message, { status, code } = {}) {
    super(message);
    this.name = 'RailError';
    this.status = status;
    this.code = code;
  }
}

/**
 * Send one Messages API request.
 * @param {object} o
 * @param {string} o.apiKey
 * @param {string} [o.model]
 * @param {string} o.system
 * @param {Array<{role: 'user'|'assistant', content: string}>} o.messages
 * @param {number} [o.maxTokens]
 * @param {typeof fetch} [o.fetchImpl]
 * @param {string} [o.endpoint]
 * @param {number} [o.timeoutMs]
 * @returns {Promise<{text: string, model: string, usage: {input: number, output: number}}>}
 */
export async function callAnthropic({
  apiKey,
  model = DEFAULT_MODEL,
  system,
  messages,
  maxTokens = 2000,
  fetchImpl = globalThis.fetch,
  endpoint = ENDPOINT,
  timeoutMs = 120_000,
}) {
  if (!apiKey) throw new RailError('ANTHROPIC_API_KEY is not set.', { code: 'no_key' });
  if (typeof fetchImpl !== 'function') throw new RailError('No fetch available. Use Node 18 or newer.', { code: 'no_fetch' });

  let res;
  try {
    res = await fetchImpl(endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': API_VERSION,
      },
      body: JSON.stringify({ model, max_tokens: maxTokens, system, messages }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    throw new RailError(`Could not reach the Anthropic API: ${e?.name === 'TimeoutError' ? 'request timed out' : e?.message || 'network error'}`, {
      code: 'network',
    });
  }

  let body = null;
  try {
    body = await res.json();
  } catch {
    /* handled below */
  }
  if (!res.ok) {
    const detail = body?.error?.message ? `: ${String(body.error.message).split(apiKey).join('[key]')}` : '';
    throw new RailError(`The Anthropic API answered ${res.status}${detail}`, { status: res.status, code: body?.error?.type });
  }
  const text = (body?.content || [])
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('');
  if (!text.trim()) throw new RailError('The model returned no text.', { code: 'empty' });
  return {
    text,
    model: body.model || model,
    usage: { input: body.usage?.input_tokens ?? 0, output: body.usage?.output_tokens ?? 0 },
  };
}
