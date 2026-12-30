const crypto = require('crypto');
const config = require('../config');
const db = require('../db');
const vouchers = require('../vouchers');
const wallet = require('../wallet');

const providers = { mock: require('./mock'), azampay: require('./azampay'), selcom: require('./selcom'), mpesa_daraja: require('./mpesa_daraja') };
const provider = () => providers[config.payment.provider] || providers.mock;

function normalizePhone(p) {
  let s = String(p || '').replace(/\D/g, '');
  if (s.startsWith('0')) s = (process.env.PHONE_COUNTRY_CODE || '255') + s.slice(1);
  return s;
}

async function start({ phone, packageId, routerId, ctx, network }) {
  const router = db.prepare('SELECT operator_id FROM routers WHERE id=?').get(Number(routerId));
  if (!router) throw new Error('Router haipo');
  const op = db.prepare("SELECT status FROM operators WHERE id=?").get(router.operator_id);
  if (!op || op.status !== 'active') throw new Error('Huduma haipatikani kwa sasa');
  const pkg = db.prepare('SELECT * FROM packages WHERE id=? AND active=1 AND operator_id=?').get(Number(packageId), router.operator_id);
  if (!pkg) throw new Error('Kifurushi hakipo');
  const reference = 'WF' + Date.now().toString(36).toUpperCase() + crypto.randomBytes(2).toString('hex').toUpperCase();
  const p = provider();
  const ph = normalizePhone(phone);
  if (ph.length < 10) throw new Error('Namba ya simu si sahihi');
  const info = db.prepare(`INSERT INTO payments (reference, phone, amount, package_id, router_id, operator_id, provider, client_ctx)
              VALUES (?,?,?,?,?,?,?,?)`).run(reference, ph, pkg.price, pkg.id, Number(routerId), router.operator_id, p.name, JSON.stringify(ctx || {}));
  try {
    const r = await p.initiate({ reference, phone: ph, amount: pkg.price, network: network || undefined }, complete);
    db.prepare('UPDATE payments SET provider_ref=? WHERE reference=?').run(r.providerRef, reference);
    return { id: Number(info.lastInsertRowid), reference, message: r.message };
  } catch (e) {
    db.prepare("UPDATE payments SET status='failed' WHERE reference=?").run(reference);
    throw e;
  }
}

// Inaitwa na callback ya mtoa huduma: { reference | providerRef, success, amount?, pending? }
function complete({ reference, providerRef, success, amount, pending, receipt }) {
  const pay = reference
    ? db.prepare('SELECT * FROM payments WHERE reference=?').get(reference)
    : db.prepare('SELECT * FROM payments WHERE provider_ref=?').get(providerRef);
  if (!pay || pay.status !== 'pending' || pending) return pay;
  if (success && amount !== undefined && !Number.isNaN(amount) && amount < pay.amount) {
    console.error(`[payment] ${pay.reference}: kiasi ${amount} < ${pay.amount}, haikukubaliwa`);
    success = false;
  }
  if (receipt) db.prepare('UPDATE payments SET provider_ref=COALESCE(provider_ref, ?) WHERE id=?').run(String(receipt), pay.id);
  if (!success) { db.prepare("UPDATE payments SET status='failed' WHERE id=?").run(pay.id); return pay; }
  // Vocha + salio la mmiliki vinaandikwa pamoja (transaction moja), na mara moja tu
  try { db.tx(() => {
    const code = vouchers.create(pay.package_id, 'payment');
    const r = db.prepare("UPDATE payments SET status='paid', paid_at=CURRENT_TIMESTAMP, voucher_code=? WHERE id=? AND status='pending'").run(code, pay.id);
    if (!r.changes) throw new Error('already-paid');
    wallet.creditSale(pay);
  }); } catch (e) { if (e.message !== 'already-paid') throw e; }
  return db.prepare('SELECT * FROM payments WHERE id=?').get(pay.id);
}

// Kama webhook haikufika: uliza mtoa huduma (anayeweza) hali ya malipo yaliyosubiri kwa dakika 1-15
async function pollPending() {
  const p = provider();
  if (!p.checkStatus) return;
  const rows = db.prepare(`SELECT reference FROM payments WHERE status='pending' AND provider=?
    AND created_at <= datetime('now','-1 minute') AND created_at >= datetime('now','-15 minutes')`).all(p.name);
  for (const r of rows) {
    try { complete({ reference: r.reference, ...(await p.checkStatus(r.reference)) }); }
    catch (e) { console.error('[poll]', r.reference, e.message); }
  }
  db.prepare("UPDATE payments SET status='failed' WHERE status='pending' AND created_at < datetime('now','-30 minutes')").run();
}

module.exports = { start, complete, pollPending, providers, provider, normalizePhone };
