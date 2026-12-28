// redline(): the full flow. Scan the source, optionally ground it, ask the
// model for a rewrite, scan the answer, retry once with the findings fed back,
// then return the clean copy, the redline and the receipt.

import { scan } from './scan.js';
import { factScan, keptFacts, KIND_NOUN } from './factscan.js';
import { resolveVoice } from './voices.js';
import { resolveDestination } from './destinations.js';
import { buildSystemPrompt, buildUserMessage, buildRetryMessage, parseReply } from './prompt.js';
import { callAnthropic, RailError } from './anthropic.js';
import { resolveModel } from './models.js';
import { ground } from './grounding.js';
import { receipt as makeReceipt, redlineSection } from './receipt.js';

/** What is wrong with a candidate rewrite. Empty array means it passes. */
export function problemsWith({ after, facts, length, limit, dropped = [] }) {
  const problems = [];
  if (after.tellCount) {
    const list = Object.entries(after.tells).map(([k, n]) => `"${k}" x${n}`).join(', ');
    problems.push(`Banned tells are still present: ${list}.`);
  }
  if (after.dashes) problems.push(`${after.dashes} em or en dash(es) remain. Use a period or a comma.`);
  for (const f of facts.findings) {
    problems.push(`Unsupported ${KIND_NOUN[f.kind] ?? f.kind} "${f.value}" is not in the source text (${f.context}).`);
  }
  for (const value of dropped) problems.push(`Missing fact "${value}". The source states it and your copy does not.`);
  if (limit && length > limit) problems.push(`The copy is ${length} characters. The limit is ${limit}.`);
  return problems;
}

/**
 * Run a full redline.
 *
 * @param {object} o
 * @param {string} o.text                 the original copy
 * @param {string} [o.apiKey]             Anthropic key (the CLI passes ANTHROPIC_API_KEY)
 * @param {string} [o.model]              default: the newest Claude Sonnet on your account
 * @param {string} [o.voice]              plain | warm | technical | authoritative | path to a voice file
 * @param {string} [o.destination]        website | document | linkedin | instagram | email | x | meta
 * @param {string} [o.intent]
 * @param {string[]} [o.ground]           keyword phrases for DataForSEO grounding
 * @param {string[]} [o.exclude]          phrases to exclude from the target on purpose
 * @param {{login?: string, password?: string}} [o.dataforseo]
 * @param {number} [o.maxRetries]         default 1
 * @param {typeof fetch} [o.fetchImpl]
 * @param {Date} [o.now]
 * @param {string} [o.tz]
 */
export async function redline(o) {
  const {
    text,
    apiKey,
    intent = '',
    maxRetries = 1,
    fetchImpl = globalThis.fetch,
    now = new Date(),
    tz,
  } = o;
  if (!text || !text.trim()) throw new Error('There is no text to redline.');

  const voice = typeof o.voice === 'object' && o.voice?.rules ? o.voice : resolveVoice(o.voice);
  const destination = typeof o.destination === 'object' && o.destination?.note ? o.destination : resolveDestination(o.destination);
  const before = scan(text, { markdown: true });

  // What the user typed alongside the source counts as supplied by the user.
  const support = [text, intent, ...(o.ground || [])].join('\n');

  // Grounding (optional, never fatal).
  let grounding = null;
  if (o.ground?.length) {
    const login = o.dataforseo?.login;
    const password = o.dataforseo?.password;
    if (!login || !password) {
      grounding = { skipped: 'DATAFORSEO_LOGIN and DATAFORSEO_PASSWORD are not set' };
    } else {
      grounding = await ground({
        keywords: o.ground,
        sourceText: text,
        exclude: o.exclude || [],
        login,
        password,
        fetchImpl,
        now,
      });
    }
  }

  const system = buildSystemPrompt({ voice, destination, intent, grounding });
  const messages = [{ role: 'user', content: buildUserMessage(text) }];
  const model = o.model || (apiKey ? await resolveModel({ apiKey, fetchImpl }) : undefined);
  // Room for the rewrite plus the thinking newer models do, which counts against the same limit.
  const maxTokens = Math.min(32_000, Math.ceil(text.length / 2) + 8_000);

  let reply = await callAnthropic({ apiKey, model, system, messages, maxTokens, fetchImpl });
  let parsed = parseReply(reply.text);
  let usage = { input: reply.usage.input, output: reply.usage.output };
  let engine = reply.model;
  let retries = 0;

  const evaluate = (copy) => {
    const after = scan(copy, { markdown: true });
    const facts = factScan(support, copy);
    // A short surface or a stated intent can cut facts on purpose, so those are
    // only listed on the receipt. Otherwise a lost fact fails the run.
    const dropped = destination.limit || intent.trim() || !copy.trim() ? [] : keptFacts(text, copy).dropped;
    const problems = problemsWith({ after, facts, length: copy.length, limit: destination.limit, dropped });
    if (!copy.trim()) problems.push('The answer holds no copy.');
    return { after, facts, problems };
  };

  let result = evaluate(parsed.copy);
  while (result.problems.length && retries < maxRetries) {
    retries++;
    messages.push({ role: 'assistant', content: reply.text });
    messages.push({ role: 'user', content: buildRetryMessage(result.problems) });
    reply = await callAnthropic({ apiKey, model, system, messages, maxTokens, fetchImpl });
    parsed = parseReply(reply.text);
    usage = { input: usage.input + reply.usage.input, output: usage.output + reply.usage.output };
    engine = reply.model;
    result = evaluate(parsed.copy);
  }

  if (!parsed.copy.trim()) throw new RailError('The model returned no copy. Nothing was rewritten.', { code: 'empty' });

  // Only the draft's own claims count here, not what was typed beside it.
  const kept = keptFacts(text, parsed.copy);
  const receiptText = makeReceipt({
    now,
    tz,
    model: engine,
    voice: voice.name,
    destination: destination.name,
    before,
    after: result.after,
    facts: result.facts,
    kept,
    grounding,
    retries,
    length: parsed.copy.length,
    limit: destination.limit,
  });
  const redlineText = redlineSection({ before, after: result.after, kept, moves: parsed.moves, facts: result.facts });

  return {
    copy: parsed.copy,
    redline: redlineText,
    receipt: receiptText,
    passed: result.problems.length === 0,
    problems: result.problems,
    report: { before, after: result.after, facts: result.facts, kept, grounding, retries, usage, model: engine, moves: parsed.moves },
    /** The three parts in one block of markdown. */
    output: formatOutput({ copy: parsed.copy, redline: redlineText, receipt: receiptText }),
  };
}

export function formatOutput({ copy, redline, receipt }) {
  return ['## Clean copy', '', copy, '', '## Redline', '', '```', redline, '```', '', '## Receipt', '', '```', receipt, '```', ''].join('\n');
}
