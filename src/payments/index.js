const crypto = require('crypto');
const config = require('../config');
const db = require('../db');
const vouchers = require('../vouchers');

const providers = { mock: require('./mock'), mpesa_daraja: require('./mpesa_daraja') };
const provider = () => providers[config.payment.provider] || providers.mock;

function normalizePhone(p) {
  let s = String(p || '').replace(/\D/g, '');
  if (s.startsWith('0')) s = (process.env.PHONE_COUNTRY_CODE || '255') + s.slice(1);
  return s;
}

async function start({ phone, packageId, routerId, ctx }) {
  const pkg = db.prepare('SELECT * FROM packages WHERE id=? AND active=1').get(Number(packageId));
  if (!pkg) throw new Error('Kifurushi hakipo');
  const reference = 'WF' + Date.now().toString(36).toUpperCase() + crypto.randomBytes(2).toString('hex').toUpperCase();
  const p = provider();
  const ph = normalizePhone(phone);
  if (ph.length < 10) throw new Error('Namba ya simu si sahihi');
  const info = db.prepare(`INSERT INTO payments (reference, phone, amount, package_id, router_id, provider, client_ctx)
              VALUES (?,?,?,?,?,?,?)`).run(reference, ph, pkg.price, pkg.id, routerId || null, p.name, JSON.stringify(ctx || {}));
  try {
    const r = await p.initiate({ reference, phone: ph, amount: pkg.price }, complete);
    db.prepare('UPDATE payments SET provider_ref=? WHERE reference=?').run(r.providerRef, reference);
    return { id: Number(info.lastInsertRowid), reference, message: r.message };
  } catch (e) {
    db.prepare("UPDATE payments SET status='failed' WHERE reference=?").run(reference);
    throw e;
  }
}

// Inaitwa na callback ya mtoa huduma: { reference | providerRef, success }
function complete({ reference, providerRef, success }) {
  const pay = reference
    ? db.prepare('SELECT * FROM payments WHERE reference=?').get(reference)
    : db.prepare('SELECT * FROM payments WHERE provider_ref=?').get(providerRef);
  if (!pay || pay.status !== 'pending') return pay;
  if (!success) { db.prepare("UPDATE payments SET status='failed' WHERE id=?").run(pay.id); return pay; }
  const code = vouchers.create(pay.package_id, 'payment');
  db.prepare("UPDATE payments SET status='paid', paid_at=CURRENT_TIMESTAMP, voucher_code=? WHERE id=? AND status='pending'").run(code, pay.id);
  return db.prepare('SELECT * FROM payments WHERE id=?').get(pay.id);
}

module.exports = { start, complete, providers, provider, normalizePhone };
