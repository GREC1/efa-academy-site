/*
 * API de conversion Meta (Conversions API) — envoi serveur à serveur.
 * Inactive tant que les variables d'environnement Vercel FB_PIXEL_ID et FB_ACCESS_TOKEN ne sont pas définies.
 * Le jeton d'accès reste côté serveur : il n'apparaît jamais dans le code du site.
 * Variables optionnelles : FB_TEST_EVENT_CODE (onglet « Tester les événements »), SITE_ORIGINS (domaines autorisés, séparés par des virgules).
 */
const ALLOWED_EVENTS = new Set(['PageView', 'Lead', 'InitiateCheckout']);
const DEFAULT_ORIGINS = ['https://efa-academy-site-omega.vercel.app'];

function str(v, max) { return typeof v === 'string' && v.length <= max ? v : undefined; }

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).end(); }

  const pixel = process.env.FB_PIXEL_ID, token = process.env.FB_ACCESS_TOKEN;
  if (!pixel || !token) return res.status(204).end(); // non configuré : rien à faire

  const origins = DEFAULT_ORIGINS.concat((process.env.SITE_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean));
  const origin = req.headers.origin || '';
  if (!origins.includes(origin)) return res.status(403).end();

  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { return res.status(400).end(); } }
  if (!b || typeof b !== 'object') return res.status(400).end();

  const name = str(b.event_name, 40), id = str(b.event_id, 64), url = str(b.event_source_url, 500);
  if (!name || !ALLOWED_EVENTS.has(name) || !id || !url || !url.startsWith(origin)) return res.status(400).end();

  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  const ua = str(req.headers['user-agent'], 500);
  const user = { client_user_agent: ua };
  if (ip) user.client_ip_address = ip;
  const fbp = str(b.fbp, 120), fbc = str(b.fbc, 200);
  if (fbp && /^fb\.\d\.\d+\.\d+$/.test(fbp)) user.fbp = fbp;
  if (fbc && /^fb\.\d\.\d+\.[\w-]+$/.test(fbc)) user.fbc = fbc;

  const payload = {
    access_token: token,
    data: [{ event_name: name, event_time: Math.floor(Date.now() / 1000), event_id: id, event_source_url: url, action_source: 'website', user_data: user }]
  };
  if (process.env.FB_TEST_EVENT_CODE) payload.test_event_code = process.env.FB_TEST_EVENT_CODE;

  try {
    const r = await fetch('https://graph.facebook.com/v21.0/' + encodeURIComponent(pixel) + '/events', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
    });
    return res.status(r.ok ? 204 : 502).end();
  } catch (e) { return res.status(502).end(); }
};
