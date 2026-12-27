// A minimal Anthropic Messages API client built on fetch. No SDK.
// The key comes from the caller (the CLI reads ANTHROPIC_API_KEY). It is never
// logged, never written to a file and never included in an error message.

import { DEFAULT_MODEL } from './models.js';
export { DEFAULT_MODEL };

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
  maxTokens = 8000,
  fetchImpl = globalThis.fetch,
  endpoint = ENDPOINT,
  timeoutMs = 600_000,
}) {
  if (!apiKey) throw new RailError('ANTHROPIC_API_KEY is not set.', { code: 'no_key' });
  // A key with a line break or a space would be echoed back by fetch in its own error.
  const key = String(apiKey).trim();
  if (!/^[\x21-\x7e]+$/.test(key)) throw new RailError('ANTHROPIC_API_KEY is not a valid key: it holds spaces, line breaks or other characters. Set it again.', { code: 'bad_key' });
  if (typeof fetchImpl !== 'function') throw new RailError('No fetch available. Use Node 18 or newer.', { code: 'no_fetch' });

  let res;
  try {
    res = await fetchImpl(endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': key,
        'anthropic-version': API_VERSION,
      },
      body: JSON.stringify({ model, max_tokens: maxTokens, system, messages }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    throw new RailError(`Could not reach the Anthropic API: ${e?.name === 'TimeoutError' ? 'request timed out' : String(e?.message || 'network error').split(key).join('[key]')}`, {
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
    const detail = body?.error?.message ? `: ${String(body.error.message).split(key).join('[key]')}` : '';
    throw new RailError(`The Anthropic API answered ${res.status}${detail}`, { status: res.status, code: body?.error?.type });
  }
  // An unfinished answer must never pass for a rewrite.
  if (body?.stop_reason === 'max_tokens') throw new RailError('The answer was cut off before it finished. Split the text into shorter files and run each one.', { code: 'cut_off' });
  if (body?.stop_reason === 'refusal') throw new RailError('The model declined this text. Nothing was rewritten.', { code: 'refusal' });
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
