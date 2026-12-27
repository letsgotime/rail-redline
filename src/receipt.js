// The receipt. Every run writes its own record, so the rewrite is checkable in
// six months when someone asks why a page reads the way it does. A line is
// never invented: when a pass did not run, the receipt says so.

import { KIND_NOUN } from './factscan.js';

const fmt = (n) => Number(n).toLocaleString('en-US');

function localParts(now, tz) {
  const opts = tz ? { timeZone: tz } : {};
  const d = new Intl.DateTimeFormat('en-CA', { ...opts, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  const t = new Intl.DateTimeFormat('en-US', {
    ...opts,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZoneName: 'short',
  }).format(now);
  // "08:41 CST" (some locales prefix the date; keep the last two tokens)
  const parts = t.split(' ');
  return { date: d, time: parts.slice(-2).join(' ') };
}

/** Tells present before and not after, with how many were cut. */
export function diffCounts(before, after) {
  const cut = [];
  const left = [];
  for (const [label, n] of Object.entries(before)) {
    const remaining = after[label] || 0;
    if (n > remaining) cut.push({ label, count: n - remaining });
    if (remaining > 0) left.push({ label, count: remaining });
  }
  for (const [label, n] of Object.entries(after)) {
    if (!(label in before)) left.push({ label, count: n });
  }
  return { cut, left, cutTotal: cut.reduce((a, c) => a + c.count, 0), leftTotal: left.reduce((a, c) => a + c.count, 0) };
}

/** Wrap a long line at the " · " separators so the receipt stays readable in a terminal. */
function wrapLine(line, width = 88) {
  if (line.length <= width) return line;
  const parts = line.split(' · ');
  const out = [];
  let cur = parts.shift();
  for (const p of parts) {
    if ((cur + ' · ' + p).length > width) {
      out.push(cur + ' ·');
      cur = '  ' + p;
    } else cur += ' · ' + p;
  }
  out.push(cur);
  return out.join('\n');
}

const list = (xs) => xs.map((x) => `${x.label} ${x.count}`).join(' · ');

function groundingBlock(g) {
  if (!g) return ['DATAFORSEO: NOT RUN, REWRITE RAN UNGROUNDED'];
  if (g.skipped) return [`DATAFORSEO: SKIPPED (${g.skipped}), REWRITE RAN UNGROUNDED`];
  if (!g.ok) return [`DATAFORSEO: UNAVAILABLE (${g.error}), REWRITE RAN UNGROUNDED`];
  const kd = (r) =>
    r.kd == null ? `KD n/a (paid competition ${r.competition == null ? 'n/a' : Number(r.competition).toFixed(2)})` : `KD ${r.kd}`;
  const lines = [`DATAFORSEO (${g.market} · ${g.language}, pulled ${g.pulled}):`];
  lines.push(`  TARGET PHRASE: ${g.target.keyword} · ${fmt(g.target.volume)}/mo · ${kd(g.target)}${g.target.intent ? ' · ' + g.target.intent : ''}`);
  for (const v of g.variants) lines.push(`  BUYER VARIANT: ${v.keyword} · ${fmt(v.volume)}/mo · ${kd(v)}`);
  if (g.question) lines.push(`  BUYER QUESTION: ${g.question.keyword} · ${fmt(g.question.volume)}/mo`);
  if (g.gap) {
    lines.push(
      `  GAP NEVER MENTIONED: ${g.gap.keyword} · ${fmt(g.gap.volume)}/mo${g.gap.intent ? ' · ' + g.gap.intent : ''}${g.gap.cpc != null ? ' · CPC $' + Number(g.gap.cpc).toFixed(2) : ''}`,
    );
  } else if (g.gapError) {
    lines.push(`  GAP: UNAVAILABLE (${g.gapError})`);
  }
  for (const e of g.excluded ?? []) lines.push(`  EXCLUDED ON PURPOSE: ${e.keyword} · ${fmt(e.volume)}/mo`);
  if (g.noData?.length) lines.push(`  NO DATA: ${g.noData.join(' · ')}`);
  lines.push(`  ${g.requested} phrases pulled in one batch · ${g.returned} returned · ${g.calls} call${g.calls === 1 ? '' : 's'}${g.costUsd == null ? '' : `, $${g.costUsd.toFixed(4)} billed by DataForSEO`} · one provider, no substitution`);
  return lines;
}

/**
 * Build the receipt text.
 * @param {object} o
 * @param {Date} [o.now]
 * @param {string} [o.tz]            IANA zone for the stamp (default: this machine's)
 * @param {string} [o.tier]          default "Local CLI"
 * @param {string|null} [o.model]
 * @param {string} o.voice
 * @param {string} o.destination
 * @param {object} o.before          scan() result for the source
 * @param {object} o.after           scan() result for the copy
 * @param {object|null} [o.facts]    factScan() result for the copy
 * @param {object|null} [o.kept]     keptFacts() result
 * @param {object|null} [o.grounding]
 * @param {number} [o.retries]
 * @param {number} [o.length]        characters in the copy
 * @param {number|null} [o.limit]    destination character limit
 * @param {boolean} [o.sample]       label the receipt as a hand-written sample
 */
export function receipt(o) {
  const { date, time } = localParts(o.now ?? new Date(), o.tz);
  const tells = diffCounts(o.before.tells, o.after.tells);
  const brags = diffCounts(o.before.brags, o.after.brags);
  const out = [];
  if (o.sample) out.push('SAMPLE RECEIPT. Written by hand to show the format. Not from a live run.');
  out.push('RAIL REDLINE RUN RECEIPT');
  out.push(`${date} · ${time}`);
  out.push(`TIER: ${o.tier ?? 'Local CLI'}`);
  out.push(`ENGINE: ${o.model ? `Claude (${o.model})` : o.sample ? 'none, hand-written sample' : 'not run'}`);
  out.push(`VOICE: ${String(o.voice).toUpperCase()} · DESTINATION: ${String(o.destination).toUpperCase()}`);
  out.push(...groundingBlock(o.grounding));
  out.push(
    `TELLS: ${o.before.tellCount} → ${o.after.tellCount} · CUT (${tells.cutTotal}): ${tells.cut.length ? list(tells.cut) : 'none found'}${tells.leftTotal ? ` · STILL PRESENT (${tells.leftTotal}): ${list(tells.left)}` : ''}`,
  );
  out.push(
    `BRAGS: ${o.before.bragCount} → ${o.after.bragCount} · CUT (${brags.cutTotal}): ${brags.cut.length ? list(brags.cut) : 'none found'}${brags.leftTotal ? ` · STILL PRESENT (${brags.leftTotal}): ${list(brags.left)}` : ''} · DENSITY: ${o.before.bragDensity} → ${o.after.bragDensity} per 100 words`,
  );
  out.push(
    `WORDS: ${o.before.words} → ${o.after.words} · AVG SENTENCE: ${o.before.avgSentenceLength} → ${o.after.avgSentenceLength} · EM DASHES: ${o.before.emDashes} → ${o.after.emDashes} · EN DASHES: ${o.before.enDashes} → ${o.after.enDashes}`,
  );
  if (o.facts) {
    out.push(`FACT SCAN: ${o.facts.ok ? 'CLEAN' : 'FAILED'}, ${o.facts.summary} (${o.facts.checked} facts checked)`);
    for (const f of o.facts.findings) out.push(`  ${(KIND_NOUN[f.kind] ?? f.kind).toUpperCase()}: ${f.value} (${f.context})`);
  } else {
    out.push('FACT SCAN: NOT RUN');
  }
  if (o.kept) out.push(`CLAIMS KEPT INTACT: ${o.kept.kept} of ${o.kept.total}${o.kept.dropped.length ? ` · NOT CARRIED OVER: ${o.kept.dropped.join(', ')}` : ''}`);
  const gaps = o.facts?.gaps ?? [];
  if (gaps.length) out.push(`GAPS LEFT FOR YOU: ${[...new Set(gaps)].join(' ')}`);
  if (o.limit) out.push(`LENGTH: ${o.length} of ${o.limit} characters${o.length > o.limit ? ' (OVER THE LIMIT)' : ''}`);
  if (o.retries) out.push(`RETRIES: ${o.retries} (the first answer failed its own scan and was sent back with the findings)`);
  return out.map((l) => wrapLine(l)).join('\n');
}

/** The redline section: what changed and what was kept. */
export function redlineSection({ before, after, kept, moves = [], facts }) {
  const tells = diffCounts(before.tells, after.tells);
  const brags = diffCounts(before.brags, after.brags);
  const lines = [];
  lines.push(`Tells cut (${tells.cutTotal}): ${tells.cut.length ? list(tells.cut) : 'none found'}`);
  lines.push(`Brags cut (${brags.cutTotal}): ${brags.cut.length ? list(brags.cut) : 'none found'}`);
  lines.push(`Dashes removed: ${before.dashes - after.dashes > 0 ? before.dashes - after.dashes : 0}`);
  if (kept) lines.push(`Claims kept (${kept.kept} of ${kept.total}): ${!kept.total ? 'the original states none' : kept.kept === kept.total ? 'identical to the original' : 'some were not carried over'}`);
  if (kept?.dropped.length) lines.push(`Not carried over: ${kept.dropped.join(', ')}`);
  if (facts?.gaps.length) lines.push(`Gaps left for you: ${[...new Set(facts.gaps)].join(' ')}`);
  for (const m of moves) lines.push(`Move: ${m}`);
  return lines.map((l) => wrapLine(l)).join('\n');
}
