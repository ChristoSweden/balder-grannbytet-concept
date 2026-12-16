// Landlord sustainability report helpers (public/moderator/impact.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const ctx = {};
vm.runInNewContext(fs.readFileSync('public/moderator/impact.js', 'utf8'), { globalThis: ctx });
const K = ctx.KBImpact;

const report = {
  company: 'finnvedsbostader', area: 'värnamo', from: '2026-12-01', to: '2026-12-31', generated_at: '2026-12-31T20:00:00Z',
  completed: 9, reused: 7, loans: 2, households: 11, listings_published: 15,
  by_kind: { give: 4, sell: 2, wanted: 1, lend: 2 },
  by_category: [{ category: 'furniture', reused: 3, loans: 0 }, { category: 'tools', reused: 1, loans: 2 }, { category: 'kids', reused: 3, loans: 0 }],
  by_area: [{ area: 'brogatan 4', completed: 6 }, { area: 'övriga områden', completed: 3 }],
};

test('climate estimate covers furniture only, 47 kg CO2e each', () => {
  const s = K.summarize(report);
  assert.equal(s.furniture, 3);
  assert.equal(s.co2Kg, 141);
  assert.equal(s.company, 'Finnvedsbostäder');
  assert.equal(s.area, 'Värnamo');
});

test('loans and other categories get no climate figure', () => {
  const s = K.summarize({ ...report, by_category: [{ category: 'tools', reused: 0, loans: 5 }] });
  assert.equal(s.co2Kg, 0);
});

test('fewer than 3 households is shown as such, never a small number', () => {
  const html = K.html({ ...report, households: null });
  assert.match(html, /färre än 3/);
  assert.match(K.csv({ ...report, households: null }), /Hushåll som deltog;färre än 3/);
});

test('CSV opens in Swedish Excel: BOM, semicolons, CRLF, source line', () => {
  const c = K.csv(report);
  assert.ok(c.startsWith('﻿'));
  assert.match(c, /Genomförda överlämningar;9\r\n/);
  assert.match(c, /Möbler;3;0\r\n/);
  assert.match(c, /Brogatan 4;6\r\n/);
  assert.match(c, /Källa klimatuppskattning;DFØ/);
});

test('report escapes text and states the method and source', () => {
  const html = K.html({ ...report, by_area: [{ area: '<b>x</b>', completed: 3 }] });
  assert.doesNotMatch(html, /<b>x<\/b>/);
  assert.match(html, /&lt;b&gt;x&lt;\/b&gt;/);
  assert.match(html, /47,0 kg CO₂e/);
  assert.match(html, /inga namn/);
});

test('empty period says so instead of showing a blank report', () => {
  const html = K.html({ ...report, completed: 0, reused: 0, loans: 0, by_category: [], by_area: [] });
  assert.match(html, /Inga överlämningar har markerats som klara/);
  assert.match(html, /Inget att visa ännu/);
});

test('default period is this month up to today', () => {
  assert.deepEqual({ ...K.defaultPeriod(new Date(2026, 11, 10)) }, { from: '2026-12-01', to: '2026-12-10' });
});

test('moderator page loads the report helpers before the page script and offers the report', () => {
  const page = fs.readFileSync('public/moderator/index.html', 'utf8');
  assert.ok(page.indexOf('/moderator/impact.js') < page.indexOf('/moderator/moderator.js'));
  assert.match(page, /Hållbarhetsrapport till hyresvärden/);
  assert.match(fs.readFileSync('public/moderator/moderator.js', 'utf8'), /kb_moderator_impact/);
});
