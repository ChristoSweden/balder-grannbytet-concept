// Daily e-mail that reminds the pilot moderator to check in.
// Vercel Cron calls GET /api/moderator-reminder with "Authorization: Bearer $CRON_SECRET".
// It reads the public pilot status (no secrets) and links to the moderator page, which
// remembers the moderator key on the moderator's own device after the private link was opened once.
// Nothing is checked in automatically: the moderator must open the page and tap the button,
// so an e-mail scanner that opens links can never keep the pilot open by itself.
import { createHash, timingSafeEqual } from 'node:crypto';

export const SITE = 'https://kvartersbyte-independent.vercel.app';
const STATUS_URL = 'https://dlidcuaiirypinjzlbsd.supabase.co/functions/v1/kvartersbyte-community?action=pilot';
export const TO = 'christo@beetlesense.com';
export const FROM = 'Kvartersbyte <paminnelse@notifications.beetlesense.ai>';
export const SUBJECT = '[Kvartersbyte] Daily moderator check-in';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const when = d => new Date(d).toLocaleString('sv-SE', { timeZone: 'Europe/Stockholm', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
function equal(a, b) { const x = createHash('sha256').update(a).digest(), y = createHash('sha256').update(b).digest(); return timingSafeEqual(x, y); }

// Decide whether to send, and build the message. Pure, so it can be tested without a network.
export function buildReminder(v, now = new Date()) {
  if (!v || !v.ends_at) return { send: false, reason: 'pilot_not_active' };
  if (now >= new Date(v.ends_at)) return { send: false, reason: 'pilot_ended' };
  const link = `${SITE}/moderator/`;
  const open = !!v.open;
  const status = open
    ? 'Piloten är öppen. Checka in i dag så att den hålls öppen 24 timmar till.'
    : 'Piloten är PAUSAD just nu: nya annonser och nya kontakter är stängda. Den öppnar igen så fort du checkar in.';
  const lines = [
    'Hej Christo,', '',
    status, '',
    'Öppna moderatorsidan, läs anmälningar och frågor, och tryck på den gröna knappen:',
    link, '',
    `Piloten pågår till ${when(v.ends_at)}.`,
    'Öppnas sidan låst? Öppna din privata moderatorlänk en gång på den här enheten, så kommer sidan ihåg dig.',
  ];
  const html = `<!doctype html><html lang="sv"><body style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#183d38;max-width:560px;margin:0 auto;padding:24px">
<p style="font-size:13px;letter-spacing:.08em;text-transform:uppercase;margin:0 0 12px">kvartersbyte · daglig moderering</p>
<p>Hej Christo,</p>
<p style="padding:12px 14px;border-radius:10px;background:${open ? '#e7f3ee' : '#fdecea'};font-weight:600">${esc(status)}</p>
<p><a href="${esc(link)}" style="display:inline-block;background:#1f7a55;color:#fff;text-decoration:none;font-weight:700;padding:14px 20px;border-radius:10px">Öppna moderatorsidan</a></p>
<p style="font-size:14px">Läs anmälningar och frågor, och tryck sedan på den gröna knappen &rdquo;Jag har kollat idag&rdquo;. Piloten pågår till ${esc(when(v.ends_at))}.</p>
<p style="font-size:12px;color:#5b6b67">Öppnas sidan låst? Öppna din privata moderatorlänk en gång på den här enheten, så kommer sidan ihåg dig.</p>
</body></html>`;
  return { send: true, open, subject: open ? SUBJECT : SUBJECT + ' (pilot paused)', text: lines.join('\n'), html };
}

export async function handle(req, { env = process.env, fetchImpl = fetch, now = new Date() } = {}) {
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  if (req.method !== 'GET') return json({ error: 'Method not allowed' }, 405);
  if (!env.CRON_SECRET || !equal(req.headers.get('authorization') || '', `Bearer ${env.CRON_SECRET}`)) return json({ error: 'Unauthorized' }, 401);
  const resend = env.RESEND_API_KEY;
  if (!resend) return json({ error: 'Reminder not configured' }, 503);
  let view;
  try {
    const r = await fetchImpl(STATUS_URL, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) return json({ error: 'status_unavailable' }, 502);
    view = await r.json();
  } catch { return json({ error: 'status_unavailable' }, 502); }
  const m = buildReminder(view, now);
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
