// Daily e-mail that reminds the pilot moderator to check in.
// Vercel Cron calls GET /api/moderator-reminder with "Authorization: Bearer $CRON_SECRET".
// The moderator key (KB_MODERATOR_KEY) reads the pilot status through the same key-checked
// database function the moderator page uses, and goes into the one-tap link in the e-mail.
// Nothing is checked in automatically: the moderator must open the page and tap the button,
// so an e-mail scanner that opens links can never keep the pilot open by itself.
import { createHash, timingSafeEqual } from 'node:crypto';

export const SITE = 'https://kvartersbyte-independent.vercel.app';
const SUPABASE = 'https://dlidcuaiirypinjzlbsd.supabase.co';
const PUBLISHABLE = 'sb_publishable_k40vye_YXbZ5nZXsvQU2jg_SyfAIBrw';
export const TO = 'christo@beetlesense.com';
export const FROM = 'Kvartersbyte <paminnelse@notifications.beetlesense.ai>';
export const SUBJECT = '[Kvartersbyte] Daily moderator check-in';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const when = d => new Date(d).toLocaleString('sv-SE', { timeZone: 'Europe/Stockholm', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
function equal(a, b) { const x = createHash('sha256').update(a).digest(), y = createHash('sha256').update(b).digest(); return timingSafeEqual(x, y); }

// Decide whether to send, and build the message. Pure, so it can be tested without a network.
export function buildReminder(v, key, now = new Date()) {
  if (!v || !v.active || !v.ends_at) return { send: false, reason: 'pilot_not_active' };
  if (now >= new Date(v.ends_at)) return { send: false, reason: 'pilot_ended' };
  const link = `${SITE}/moderator/#k=${encodeURIComponent(key)}`;
  const due = v.review_due ? new Date(v.review_due) : null;
  const open = !!v.open;
  const reports = Array.isArray(v.reports) ? v.reports.length : 0;
  const support = Array.isArray(v.support) ? v.support.length : 0;
  const status = open
    ? `Piloten är öppen. Den pausas ${esc(when(due))} om du inte checkar in före dess.`
    : 'Piloten är PAUSAD just nu: nya annonser och nya kontakter är stängda. Den öppnar igen så fort du checkar in.';
  const facts = [
    `${v.participants ?? 0} av ${v.participant_limit ?? 30} deltagare`,
    `${v.live_listings ?? 0} aktiva annonser`,
    `${reports} anmälda annonser att läsa`,
    `${support} frågor att svara på`,
  ];
  const lines = [
    'Hej Christo,', '',
    status, '',
    ...facts.map(f => '- ' + f), '',
    'Öppna moderatorsidan, läs anmälningar och frågor, och tryck på den gröna knappen:',
    link, '',
    `Piloten pågår till ${when(v.ends_at)}.`,
    'Länken innehåller din privata nyckel. Vidarebefordra inte mejlet.',
  ];
  const html = `<!doctype html><html lang="sv"><body style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#183d38;max-width:560px;margin:0 auto;padding:24px">
<p style="font-size:13px;letter-spacing:.08em;text-transform:uppercase;margin:0 0 12px">kvartersbyte · daglig moderering</p>
<p>Hej Christo,</p>
<p style="padding:12px 14px;border-radius:10px;background:${open ? '#e7f3ee' : '#fdecea'};font-weight:600">${status}</p>
<ul>${facts.map(f => `<li>${esc(f)}</li>`).join('')}</ul>
<p><a href="${esc(link)}" style="display:inline-block;background:#1f7a55;color:#fff;text-decoration:none;font-weight:700;padding:14px 20px;border-radius:10px">Öppna moderatorsidan</a></p>
<p style="font-size:14px">Läs anmälningar och frågor, och tryck sedan på den gröna knappen &rdquo;Jag har kollat idag&rdquo;. Piloten pågår till ${esc(when(v.ends_at))}.</p>
<p style="font-size:12px;color:#5b6b67">Länken innehåller din privata nyckel. Vidarebefordra inte mejlet.</p>
</body></html>`;
  return { send: true, open, subject: open ? SUBJECT : SUBJECT + ' (pilot paused)', text: lines.join('\n'), html };
}

export async function handle(req, { env = process.env, fetchImpl = fetch, now = new Date() } = {}) {
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  if (req.method !== 'GET') return json({ error: 'Method not allowed' }, 405);
  if (!env.CRON_SECRET || !equal(req.headers.get('authorization') || '', `Bearer ${env.CRON_SECRET}`)) return json({ error: 'Unauthorized' }, 401);
  const key = env.KB_MODERATOR_KEY, resend = env.RESEND_API_KEY;
  if (!key || !resend) return json({ error: 'Reminder not configured' }, 503);
  let view;
  try {
    const r = await fetchImpl(`${SUPABASE}/rest/v1/rpc/kb_moderator_view`, { method: 'POST', headers: { apikey: PUBLISHABLE, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_key: key }), signal: AbortSignal.timeout(8000) });
    if (!r.ok) return json({ error: 'status_unavailable' }, 502);
    view = await r.json();
  } catch { return json({ error: 'status_unavailable' }, 502); }
  const m = buildReminder(view, key, now);
  if (!m.send) return json({ sent: false, reason: m.reason });
  const day = new Date(now).toLocaleDateString('sv-SE', { timeZone: 'Europe/Stockholm' });
  try {
    const r = await fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${resend}`, 'Content-Type': 'application/json', 'Idempotency-Key': `kb-moderator-${day}` },
      body: JSON.stringify({ from: FROM, to: [TO], subject: m.subject, text: m.text, html: m.html }),
      signal: AbortSignal.timeout(8000),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.id) { console.error('kb_reminder_send_failed', r.status, d?.name || ''); return json({ error: 'send_failed' }, 502); }
    console.log('kb_reminder_sent', d.id, m.open ? 'open' : 'paused');
    return json({ sent: true, id: d.id, open: m.open });
  } catch { console.error('kb_reminder_send_failed', 'network'); return json({ error: 'send_failed' }, 502); }
}

export default async function handler(req, res) {
  const request = new Request(`https://${req.headers.host}${req.url}`, { method: req.method, headers: req.headers });
  const result = await handle(request);
  res.statusCode = result.status; result.headers.forEach((v, k) => res.setHeader(k, v)); res.end(await result.text());
}
