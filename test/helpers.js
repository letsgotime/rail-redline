// Test helpers. Every network call in this suite goes through a mock. Nothing
// here can reach Anthropic or DataForSEO, and no test reads a real key.

export const EM = '\u2014';
export const EN = '\u2013';

/** A fake Messages API response with the given text. */
export function anthropicReply(text, { model = 'claude-sonnet-5-6', input = 100, output = 50, stop = 'end_turn' } = {}) {
  return {
    ok: true,
    status: 200,
    json: async () => ({ model, stop_reason: stop, content: [{ type: 'text', text }], usage: { input_tokens: input, output_tokens: output } }),
  };
}

export function jsonResponse(body, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

/**
 * A fetch mock. `handlers` is a function (url, init) => response, or an array
 * of responses used in order. Calls are recorded on `.calls`.
 */
export function mockFetch(handlers) {
  const calls = [];
  const queue = Array.isArray(handlers) ? [...handlers] : null;
  const fn = async (url, init = {}) => {
    // A queued mock answers the model list by itself, so the queue and `.calls` hold only the runs.
    if (queue && String(url).includes('/v1/models')) return jsonResponse({ data: [{ id: 'claude-sonnet-5-6' }] });
    calls.push({ url: String(url), init, body: init.body ? JSON.parse(init.body) : null });
    if (queue) {
      const next = queue.shift();
      if (!next) throw new Error('mock fetch: no response left for ' + url);
      return typeof next === 'function' ? next(url, init) : next;
    }
    return handlers(String(url), init);
  };
  fn.calls = calls;
  return fn;
}

/** In-memory stream for the CLI tests. */
export function sink() {
  let buf = '';
  return { write: (s) => ((buf += s), true), get text() { return buf; } };
}

export function modelReply(copy, moves = ['Cut the filler.']) {
  return anthropicReply(`<copy>\n${copy}\n</copy>\n<moves>\n${moves.map((m) => `- ${m}`).join('\n')}\n</moves>`);
}

/** DataForSEO keyword_overview response. rows: [keyword, volume, kd|null, competition] */
export function overviewResponse(rows, { cost = 0.0101, code = 20000 } = {}) {
  return jsonResponse({
    status_code: 20000,
    tasks: [
      {
        status_code: code,
        status_message: code === 20000 ? 'Ok.' : 'Failure',
        cost,
        result: [
          {
            items: rows.map(([keyword, vol, kd, comp = 0]) => ({
              keyword,
              keyword_info: { search_volume: vol, cpc: 1.5, competition: comp },
              keyword_properties: { keyword_difficulty: kd },
              search_intent_info: { main_intent: 'informational' },
            })),
          },
        ],
      },
    ],
  });
}

export function relatedResponse(rows, { cost = 0.0101 } = {}) {
  return jsonResponse({
    status_code: 20000,
    tasks: [
      {
        status_code: 20000,
        cost,
        result: [
          {
            items: rows.map(([keyword, vol]) => ({
              keyword_data: {
                keyword,
                keyword_info: { search_volume: vol, cpc: 2.1, competition: 0.1 },
                keyword_properties: { keyword_difficulty: 20 },
                search_intent_info: { main_intent: 'transactional' },
              },
            })),
          },
        ],
      },
    ],
  });
}
