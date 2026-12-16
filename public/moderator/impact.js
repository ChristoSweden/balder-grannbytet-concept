'use strict';
// Landlord sustainability report (hållbarhetsrapport) for the moderator page.
// Pure helpers only: the numbers come from the database function
// kb_moderator_impact, which returns totals and never names, hashes or texts.
(function (g) {
  // Climate estimate. Only furniture gets one, because only furniture has a
  // reliable published per-item factor. We count each reused piece as one
  // avoided new storage/shelving item: 47.0 kg CO2e (production, A1-A3), the
  // mean of the EPDs in EPD-Norge as published in DFØ's "Effektkalkylator för
  // möbler" (anskaffelser.no). Sofas (116) and desks (114) are higher, so this
  // is the cautious choice. Other categories and loans are counted, not estimated.
  const FURNITURE_KG_CO2E = 47.0;
  const SOURCE = 'DFØ, Effektkalkylator för möbler (EPD-Norge, medelvärde förvaringsmöbel/hylla 47,0 kg CO₂e per ny produkt, tillverkning A1–A3)';
  const CATEGORY = { furniture: 'Möbler', home: 'Hem och kök', tools: 'Verktyg', plants: 'Växter', kids: 'Barn', other: 'Övrigt' };
  const COMPANY = { finnvedsbostader: 'Finnvedsbostäder', balder: 'Balder', nivika: 'Nivika', heimstaden: 'Heimstaden' };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (n) => Number(n || 0).toLocaleString('sv-SE', { maximumFractionDigits: 0 });
  const cap = (s) => String(s || '').replace(/^\p{L}/u, (c) => c.toLocaleUpperCase('sv'));

  // Default period: the month so far (first day of this month to today).
  function defaultPeriod(now = new Date()) {
    const pad = (n) => String(n).padStart(2, '0');
    const y = now.getFullYear(), m = pad(now.getMonth() + 1), d = pad(now.getDate());
    return { from: `${y}-${m}-01`, to: `${y}-${m}-${d}` };
  }

  function summarize(r) {
    const cats = (r.by_category || []).map((c) => ({ ...c, label: CATEGORY[c.category] || c.category }));
    const furniture = cats.filter((c) => c.category === 'furniture').reduce((s, c) => s + (c.reused || 0), 0);
    return {
      company: COMPANY[r.company] || r.company || '',
      area: cap(r.area),
      completed: r.completed || 0,
      reused: r.reused || 0,
      loans: r.loans || 0,
      households: r.households ?? null,
      published: r.listings_published || 0,
      furniture,
      co2Kg: Math.round(furniture * FURNITURE_KG_CO2E),
      categories: cats,
      areas: r.by_area || [],
      kinds: r.by_kind || {},
    };
  }

  const csvCell = (v) => (/[";\r\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  // Semicolons and a BOM so Swedish Excel opens it with å, ä, ö intact.
  function csv(r) {
    const s = summarize(r);
    const rows = [
      ['Kvartersbyte hållbarhetsrapport', `${s.company} ${s.area}`.trim()],
      ['Period', `${r.from} – ${r.to}`],
      [],
      ['Mått', 'Antal'],
      ['Genomförda överlämningar', s.completed],
      ['Saker som fick ett nytt hem (ge bort, sälja, efterlyst)', s.reused],
      ['Lån mellan grannar', s.loans],
      ['Nya annonser', s.published],
      ['Hushåll som deltog', s.households ?? 'färre än 3'],
      ['Uppskattat undviken klimatpåverkan, möbler (kg CO2e)', s.co2Kg],
      [],
      ['Kategori', 'Nytt hem', 'Lån'],
      ...s.categories.map((c) => [c.label, c.reused || 0, c.loans || 0]),
      [],
      ['Område', 'Genomförda överlämningar'],
      ...s.areas.map((a) => [cap(a.area), a.completed]),
      [],
      ['Källa klimatuppskattning', SOURCE],
    ];
    return '﻿' + rows.map((row) => row.map(csvCell).join(';')).join('\r\n') + '\r\n';
  }

  function html(r) {
    const s = summarize(r);
    const stat = (label, value, note = '') => `<div class="stat"><p class="v">${esc(value)}</p><p class="l">${esc(label)}</p>${note ? `<p class="n">${esc(note)}</p>` : ''}</div>`;
    const empty = s.completed === 0;
    return `<article class="impact" aria-labelledby="impact-h">
<p class="eyebrow">Kvartersbyte · hållbarhetsrapport</p>
<h3 id="impact-h">${esc(s.company)}${s.area ? ' · ' + esc(s.area) : ''}</h3>
<p class="fine">Period ${esc(r.from)} – ${esc(r.to)} · skapad ${esc(new Date(r.generated_at || Date.now()).toLocaleString('sv-SE'))}</p>
<div class="stats">
${stat('saker fick ett nytt hem', num(s.reused), 'gavs bort, såldes eller hittade den som efterlyste dem')}
${stat('lån mellan grannar', num(s.loans), 'saker som lånades i stället för att köpas')}
${stat('kg CO₂e undvikna (möbler)', num(s.co2Kg), s.furniture ? `${num(s.furniture)} möbler × 47 kg, försiktig uppskattning` : 'inga möbler bytte ägare under perioden')}
${stat('hushåll deltog', s.households === null ? 'färre än 3' : num(s.households), 'visas först från 3, så att ingen kan pekas ut')}
</div>
${empty ? '<p class="card">Inga överlämningar har markerats som klara under perioden. Rapporten räknar bara överlämningar som båda grannarna har bekräftat.</p>' : ''}
<table><caption>Per kategori</caption><thead><tr><th scope="col">Kategori</th><th scope="col">Nytt hem</th><th scope="col">Lån</th></tr></thead><tbody>
${s.categories.length ? s.categories.map((c) => `<tr><td>${esc(c.label)}</td><td>${num(c.reused)}</td><td>${num(c.loans)}</td></tr>`).join('') : '<tr><td colspan="3">Inget att visa ännu.</td></tr>'}
</tbody></table>
<table><caption>Per område</caption><thead><tr><th scope="col">Område</th><th scope="col">Genomförda överlämningar</th></tr></thead><tbody>
${s.areas.length ? s.areas.map((a) => `<tr><td>${esc(cap(a.area))}</td><td>${num(a.completed)}</td></tr>`).join('') : '<tr><td colspan="2">Inget att visa ännu.</td></tr>'}
</tbody></table>
<p class="fine">Nya annonser under perioden: ${num(s.published)}. Områden med färre än 3 överlämningar redovisas tillsammans som "övriga områden".</p>
<p class="fine">Så räknar vi: en överlämning räknas när båda grannarna har bekräftat den. Klimatsiffran gäller bara möbler och räknar varje återbrukad möbel som en ny förvaringsmöbel som inte behövde tillverkas (47,0 kg CO₂e). Källa: ${esc(SOURCE)}. Soffor och skrivbord ligger högre, så den verkliga besparingen är sannolikt större. Övriga kategorier och lån redovisas som antal, utan klimatsiffra. Rapporten innehåller bara summor: inga namn, lägenheter eller meddelanden.</p>
</article>`;
  }

  g.KBImpact = { FURNITURE_KG_CO2E, SOURCE, defaultPeriod, summarize, csv, html };
})(globalThis);
