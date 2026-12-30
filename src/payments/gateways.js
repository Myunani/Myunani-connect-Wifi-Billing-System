// Gateway nyingi kwa wakati mmoja: kila moja ina driver, mipangilio, ada, kipaumbele na mitandao inayoihudumia.
const config = require('../config');
const db = require('../db');

const drivers = Object.fromEntries(['azampay', 'selcom', 'mpesa_daraja', 'http', 'mock']
  .map((d) => { const m = require(`./drivers/${d}`); return [m.driver, m]; }));
const NETWORKS = ['Mpesa', 'Tigo', 'Airtel', 'Halopesa', 'Azampesa'];

// "env:JINA" -> thamani ya process.env.JINA (siri hazihifadhiwi kwenye database)
function resolveEnv(v) {
  if (typeof v === 'string' && v.startsWith('env:')) return process.env[v.slice(4)] ?? '';
  if (Array.isArray(v)) return v.map(resolveEnv);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, resolveEnv(x)]));
  return v;
}

const parse = (row) => row && { ...row, networks: JSON.parse(row.networks || '[]'), config: JSON.parse(row.config || '{}') };
const callbackUrl = (gw) => `${config.publicUrl}/payments/callback/${encodeURIComponent(gw.code)}?key=${encodeURIComponent(config.callbackSecret)}`;

const cache = new Map();
function instance(gw) {
  const key = `${gw.id}:${gw.updated_at}`;
  if (!cache.has(key)) {
    const d = drivers[gw.driver];
    if (!d) throw new Error(`Driver "${gw.driver}" haipo`);
    cache.set(key, d.create(resolveEnv(gw.config), { code: gw.code, callbackUrl: callbackUrl(gw) }));
  }
  return cache.get(key);
}

const byId = (id) => parse(db.prepare('SELECT * FROM gateways WHERE id=?').get(Number(id)));
const byCode = (code) => parse(db.prepare('SELECT * FROM gateways WHERE code=?').get(String(code)));
const list = () => db.prepare('SELECT * FROM gateways ORDER BY enabled DESC, priority, id').all().map(parse);
const canCheckStatus = (gw) => { const d = drivers[gw.driver]; return !!d && (typeof d.canCheckStatus === 'function' ? d.canCheckStatus(gw.config) : d.canCheckStatus); };

// Gateway zinazoweza kuhudumia mtandao huu, kwa mpangilio wa kipaumbele
function candidates(network) {
  return list().filter((g) => g.enabled && (!g.networks.length || (network && g.networks.includes(network))));
}

// Gateway ya malipo (kwa malipo ya zamani yasiyo na gateway_id: tafuta kwa jina la driver)
function forPayment(pay) {
  return (pay.gateway_id && byId(pay.gateway_id)) || byCode(pay.provider) || null;
}

// Mara ya kwanza: tengeneza gateway kutoka mipangilio ya zamani ya .env (PAYMENT_PROVIDER)
function seedFromEnv() {
  if (db.prepare('SELECT COUNT(*) n FROM gateways').get().n) return;
  const d = config.payment.provider in drivers ? config.payment.provider : 'mock';
  const env = {
    azampay: { authUrl: process.env.AZAMPAY_AUTH_URL || drivers.azampay.template.authUrl, checkoutUrl: process.env.AZAMPAY_CHECKOUT_URL || drivers.azampay.template.checkoutUrl },
    selcom: { baseUrl: process.env.SELCOM_BASE_URL || drivers.selcom.template.baseUrl, buyerEmail: process.env.SELCOM_BUYER_EMAIL || 'wifi@example.com' },
    mpesa_daraja: { baseUrl: process.env.DARAJA_BASE_URL || drivers.mpesa_daraja.template.baseUrl, shortcode: 'env:DARAJA_SHORTCODE' },
  }[d] || {};
  db.prepare('INSERT INTO gateways (code, name, driver, fee_pct, config) VALUES (?,?,?,?,?)')
    .run(d, drivers[d].label, d, config.wallet.gatewayFeePct, JSON.stringify({ ...drivers[d].template, ...env }));
  console.log(`[gateways] Gateway "${d}" imetengenezwa kutoka .env - simamia gateway zote kwenye /admin/gateways`);
}

module.exports = { seedFromEnv, drivers, NETWORKS, list, byId, byCode, candidates, instance, forPayment, canCheckStatus, callbackUrl, resolveEnv };
