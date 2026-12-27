import test from 'node:test';
import assert from 'node:assert/strict';
import { factScan, keptFacts, extractFacts, wordsToNumber, normalizeNumber } from '../src/index.js';

const kinds = (source, output) => factScan(source, output).findings.map((f) => `${f.kind}:${f.value}`);

test('copy with nothing new is clean', () => {
  const r = factScan('The bag is $14.50 and ships in 2 days.', 'A bag costs $14.50. Shipping takes 2 days.');
  assert.equal(r.ok, true);
  assert.equal(r.findings.length, 0);
});

test('flags an invented price', () => {
  assert.deepEqual(kinds('Tickets are available.', 'Tickets cost $750.'), ['money:$750']);
});

test('$1,496.99 and 1496.99 are the same number, both directions', () => {
  assert.equal(factScan('The total is 1496.99.', 'The total is $1,496.99.').ok, true);
  assert.equal(factScan('The total is $1,496.99.', 'The total is 1496.99.').ok, true);
  assert.equal(factScan('The total is $1,496.99.', 'The total is $1,496.9.').ok, false);
});

test('1,200 and 1200 and 1200.00 collapse to one value', () => {
  assert.equal(normalizeNumber('1,200'), '1200');
  assert.equal(normalizeNumber('1200.00'), '1200');
  assert.equal(normalizeNumber('$10.50'), '10.5');
  assert.equal(factScan('Capacity is 1200.00 people.', 'Room for 1,200 people.').ok, true);
});

test('flags an invented percentage, and accepts "30 percent" for 30%', () => {
  assert.deepEqual(kinds('Sales grew.', 'Sales grew 40%.'), ['percent:40%']);
  assert.equal(factScan('Sales grew 30%.', 'Sales grew 30 percent.').ok, true);
});

test('month dates: Jan 15 matches January 15, a new date is flagged', () => {
  assert.equal(factScan('Doors open Jan 15.', 'Doors open January 15.').ok, true);
  assert.equal(factScan('Doors open 15 January.', 'Doors open January 15th.').ok, true);
  assert.deepEqual(kinds('Doors open soon.', 'Doors open January 15.'), ['date:January 15']);
});

test('a date counts once, not as a date plus loose digits', () => {
  const r = factScan('Nothing here.', 'Join us March 3, 2026.');
  assert.equal(r.findings.filter((f) => f.kind === 'date').length, 1);
  assert.ok(r.findings.every((f) => f.value !== '3'));
});

test('times: 8 am in the source supports 8:00 AM in the copy', () => {
  assert.equal(factScan('Open at 8 am.', 'Open at 8:00 AM.').ok, true);
  assert.deepEqual(kinds('Open early.', 'Open at 9:30 PM.'), ['time:9:30 PM']);
});

test('word numbers: "four hundred" is 400 in either form', () => {
  assert.equal(wordsToNumber('four hundred'), 400);
  assert.equal(wordsToNumber('twenty-five'), 25);
  assert.equal(wordsToNumber('one thousand two hundred and five'), 1205);
  assert.equal(factScan('The ranch has 400 acres.', 'The ranch has four hundred acres.').ok, true);
  assert.equal(factScan('The ranch has four hundred acres.', 'The ranch has 400 acres.').ok, true);
  assert.deepEqual(kinds('A big ranch.', 'A ranch of four hundred acres.'), ['number:four hundred']);
});

test('single small word numbers are ordinary prose', () => {
  assert.equal(factScan('A short note.', 'One reason, two steps, three parts.').ok, true);
});

test('a bare invented number is flagged, a supported one is not', () => {
  assert.deepEqual(kinds('Rooms for guests.', 'There are 12 rooms.'), ['number:12']);
  assert.equal(factScan('There are 12 rooms.', 'We have 12 rooms.').ok, true);
});

test('proper nouns: a new mid-sentence name is flagged, a supported one is not', () => {
  assert.deepEqual(kinds('We ship coffee.', 'We ship coffee from Austin.'), ['name:Austin']);
  assert.equal(factScan('We ship from Austin.', 'Orders leave Austin on Tuesday.').findings.some((f) => f.value === 'Austin'), false);
});

test('sentence-initial capitals are grammar, not names', () => {
  assert.equal(factScan('We ship coffee.', 'Orders ship fast. Coffee arrives fresh. Shipping is free.').ok, true);
});

test('a multi-word name at the start of a sentence is still caught', () => {
  assert.deepEqual(kinds('We roast coffee.', 'Acme Corp roasts coffee.'), ['name:Acme Corp']);
});

test('a leading "The" is trimmed off a name at the start of a sentence', () => {
  assert.deepEqual(kinds('We roast coffee.', 'The Harbor Cafe roasts coffee.'), ['name:Harbor Cafe']);
});

test('Title Case headings are not read as invented names', () => {
  assert.equal(factScan('We roast coffee.', 'Our Coffee Subscription\n\nWe roast coffee.').ok, true);
});

test('months and all-capital heading lines are not names', () => {
  assert.equal(factScan('Light roast.', 'FRESH THIS WEEK\n\nLight roast, shipped in March.').ok, true);
});

test('an invented acronym is a claim', () => {
  assert.deepEqual(kinds('Light roast.', 'Light roast, shipped with USPS.'), ['name:USPS']);
});

test('web addresses and emails need support', () => {
  assert.deepEqual(kinds('Visit our site.', 'Visit https://example.com/shop today.'), ['url:https://example.com/shop']);
  assert.equal(factScan('Email hello@example.com.', 'Write to hello@example.com.').ok, true);
  assert.equal(factScan('Visit https://www.example.com.', 'Visit example.com.').ok, true);
});

test('bracketed gaps are the sanctioned way to leave a hole and are reported', () => {
  const r = factScan('Tickets are available.', 'Tickets cost [PRICE] and sit in [CITY].');
  assert.equal(r.ok, true);
  assert.deepEqual(r.gaps, ['[PRICE]', '[CITY]']);
});

test('the same invented fact is reported once', () => {
  const r = factScan('Nothing.', 'It costs $99. Yes, $99.');
  assert.equal(r.findings.length, 1);
});

test('findings carry context to find them by eye', () => {
  const [f] = factScan('A small shop.', 'The shop holds 400 people on busy days.').findings;
  assert.match(f.context, /holds 400 people/);
});

test('keptFacts reports what survived and what was dropped', () => {
  const k = keptFacts('A $20 bag ships in 2 days. Order by March 3.', 'A $20 bag ships in 2 days.');
  assert.equal(k.total, 3);
  assert.equal(k.kept, 2);
  assert.deepEqual(k.dropped, ['March 3']);
});

test('extractFacts returns each span once', () => {
  const facts = extractFacts('Call 8:00 AM, pay $5, save 10%.');
  assert.deepEqual(facts.map((f) => f.kind), ['time', 'money', 'percent']);
});
