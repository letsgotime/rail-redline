// Optional grounding through DataForSEO, the only search-data provider this
// tool talks to. Bring your own account: DATAFORSEO_LOGIN and
// DATAFORSEO_PASSWORD. Two calls at most: one keyword_overview batch for every
// phrase, then one related_keywords call on the winner to find the gap.
//
// Score = volume / max(10, keyword difficulty). When difficulty is missing the
// floor of 10 is used and the receipt prints "KD n/a". Every figure carries its
// market, language and pull date. On any error the receipt says so and the run
// carries on ungrounded. Nothing is ever estimated.

const BASE = 'https://api.dataforseo.com/v3';
export const MARKET = { location_name: 'United States', language_code: 'en' };

const QUESTION_RE = /^(?:how|what|why|when|where|which|who|can|should|does|is|are)\s/i;
const STOP = new Set(['a', 'an', 'the', 'and', 'or', 'of', 'to', 'for', 'in', 'on', 'with', 'my', 'your', 'near', 'me', 'best', 'vs']);

function basicAuth(login, password) {
  return 'Basic ' + Buffer.from(`${login}:${password}`).toString('base64');
}

async function post({ path, payload, login, password, fetchImpl, timeoutMs }) {
  const res = await fetchImpl(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: basicAuth(login, password) },
    body: JSON.stringify([payload]),
    signal: AbortSignal.timeout(timeoutMs),
  });
  let body = null;
  try {
    body = await res.json();
  } catch {
    /* handled below */
  }
  if (!res.ok) throw new Error(`status ${res.status}${body?.status_message ? `, ${body.status_message}` : ''}`);
  const task = body?.tasks?.[0];
  const code = task?.status_code ?? body?.status_code;
  if (body?.status_code !== 20000 || code !== 20000) {
    throw new Error(`status ${code}, ${task?.status_message ?? body?.status_message ?? 'unknown error'}`);
  }
  return { result: task.result?.[0], cost: Number(task.cost ?? 0) };
}

/** Score = volume / max(10, KD). KD may be missing. */
export function score(volume, kd) {
  return (volume || 0) / Math.max(10, kd ?? 10);
}

function rowFrom(item) {
  const info = item.keyword_info || {};
  const props = item.keyword_properties || {};
  const intent = item.search_intent_info || {};
  return {
    keyword: String(item.keyword || '').toLowerCase(),
    volume: info.search_volume ?? 0,
    kd: props.keyword_difficulty ?? null,
    cpc: info.cpc ?? null,
    competition: info.competition ?? null,
    intent: intent.main_intent ?? null,
  };
}

function words(s) {
  return s.toLowerCase().match(/[a-z0-9]+/g) || [];
}

/** True when every meaningful word of `phrase` already appears in `text`. */
function mentions(text, phrase) {
  const have = new Set(words(text));
  const need = words(phrase).filter((w) => !STOP.has(w));
  return need.length > 0 && need.every((w) => have.has(w));
}

/**
 * Ground a run in search data.
 *
 * @param {object} o
 * @param {string[]} o.keywords        candidate phrases a buyer would type
 * @param {string} o.sourceText        the original copy, to find what it never mentions
 * @param {string[]} [o.exclude]       phrases to leave out on purpose
 * @param {string} o.login
 * @param {string} o.password
 * @param {typeof fetch} [o.fetchImpl]
 * @param {Date} [o.now]
 * @returns {Promise<object>} { ok: true, ... } or { ok: false, error, market, language, pulled }
 */
export async function ground({
  keywords,
  sourceText = '',
  exclude = [],
  login,
  password,
  fetchImpl = globalThis.fetch,
  now = new Date(),
  timeoutMs = 60_000,
}) {
  const pulled = now.toISOString().slice(0, 10);
  const meta = { market: MARKET.location_name, language: MARKET.language_code, pulled };
  const phrases = [...new Set(keywords.map((k) => k.trim().toLowerCase()).filter(Boolean))].slice(0, 100);
  if (!phrases.length) return { ok: false, error: 'no keywords given', ...meta };
  if (!login || !password) {
    return { ok: false, error: 'DATAFORSEO_LOGIN and DATAFORSEO_PASSWORD are not set', ...meta };
  }

  try {
    let cost = 0;
    let calls = 0;
    const overview = await post({
      path: '/dataforseo_labs/google/keyword_overview/live',
      payload: { keywords: phrases, ...MARKET },
      login,
      password,
      fetchImpl,
      timeoutMs,
    });
    calls++;
    cost += overview.cost;
    const rows = (overview.result?.items || []).map(rowFrom).filter((r) => r.keyword);
    if (!rows.length) throw new Error('DataForSEO returned no data for any phrase');

    const returned = new Set(rows.map((r) => r.keyword));
    const noData = phrases.filter((p) => !returned.has(p));
    const excludeSet = new Set(exclude.map((e) => e.trim().toLowerCase()).filter(Boolean));
    const excluded = rows.filter((r) => excludeSet.has(r.keyword));
    const eligible = rows.filter((r) => !excludeSet.has(r.keyword) && r.volume > 0);
    if (!eligible.length) throw new Error('no phrase with search volume was left to choose from');

    const ranked = eligible.map((r) => ({ ...r, score: score(r.volume, r.kd) })).sort((a, b) => b.score - a.score);
    const target = ranked[0];
    const variants = ranked.slice(1, 3);

    // The gap: a related phrase with real demand that the source never mentions.
    let gap = null;
    let question = null;
    try {
      const related = await post({
        path: '/dataforseo_labs/google/related_keywords/live',
        payload: { keyword: target.keyword, depth: 1, limit: 30, ...MARKET },
        login,
        password,
        fetchImpl,
        timeoutMs,
      });
      calls++;
      cost += related.cost;
      const rel = (related.result?.items || [])
        .map((i) => rowFrom({ ...i.keyword_data, keyword: i.keyword_data?.keyword }))
        .filter((r) => r.keyword && r.keyword !== target.keyword && r.volume > 0)
        .sort((a, b) => b.volume - a.volume);
      gap = rel.find((r) => !mentions(sourceText, r.keyword) && !QUESTION_RE.test(r.keyword)) || null;
      question = rel.find((r) => QUESTION_RE.test(r.keyword)) || null;
    } catch (e) {
      meta.gapError = e.message;
    }

    return {
      ok: true,
      ...meta,
      target,
      variants,
      gap,
      question,
      excluded,
      noData,
      requested: phrases.length,
      returned: rows.length,
      calls,
      costUsd: Math.round(cost * 10000) / 10000,
    };
  } catch (e) {
    return { ok: false, error: e.message, ...meta };
  }
}
