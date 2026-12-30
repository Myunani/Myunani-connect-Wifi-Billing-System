const crypto = require('crypto');
const config = require('../config');
const db = require('../db');
const vouchers = require('../vouchers');
const wallet = require('../wallet');

const gateways = require('./gateways');
const { detectNetwork } = require('./tz');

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
  const ph = normalizePhone(phone);
  if (ph.length < 10) throw new Error('Namba ya simu si sahihi');
  const net = network || detectNetwork(ph);
  const list = gateways.candidates(net);
  if (!list.length) throw new Error('Hakuna njia ya malipo inayopatikana kwa mtandao huu kwa sasa');
  const reference = 'WF' + Date.now().toString(36).toUpperCase() + crypto.randomBytes(2).toString('hex').toUpperCase();
  const info = db.prepare(`INSERT INTO payments (reference, phone, amount, package_id, router_id, operator_id, provider, gateway_id, client_ctx)
              VALUES (?,?,?,?,?,?,?,?,?)`).run(reference, ph, pkg.price, pkg.id, Number(routerId), router.operator_id, list[0].driver, list[0].id, JSON.stringify(ctx || {}));
  // Failover: gateway ikikataa ombi, jaribu inayofuata. Lakini timeout haifanyiwi failover:
  // huenda ombi la PIN tayari limemfikia mteja, na kujaribu gateway nyingine kunaweza kumkata mara mbili.
  let lastErr;
  for (const gw of list) {
    db.prepare('UPDATE payments SET provider=?, gateway_id=? WHERE reference=?').run(gw.driver, gw.id, reference);
    try {
      const r = await gateways.instance(gw).initiate({ reference, phone: ph, amount: pkg.price, network: net || undefined },
        (res) => complete(res, gw.driver === 'mock' ? 'mock' : 'callback'));
      db.prepare('UPDATE payments SET provider_ref=? WHERE reference=?').run(r.providerRef ?? null, reference);
      return { id: Number(info.lastInsertRowid), reference, gateway: gw.code, message: r.message };
    } catch (e) {
      lastErr = e;
      console.error(`[payment] ${reference} gateway ${gw.code}: ${e.message}`);
      if (/timeout/i.test(e.message)) {
        return { id: Number(info.lastInsertRowid), reference, gateway: gw.code, message: 'Kama umepokea ombi la PIN kwenye simu, thibitisha. Tunahakiki malipo yako.' };
      }
    }
  }
  db.prepare("UPDATE payments SET status='failed', review_note=? WHERE reference=?").run(`Gateway zote zimeshindwa: ${lastErr.message}`.slice(0, 500), reference);
  throw new Error('Imeshindwa kuanzisha malipo, jaribu tena baadaye');
}

// Hali za malipo:
//   pending  - ombi limetumwa, tunasubiri gateway
//   expired  - hakuna uthibitisho ndani ya dakika 30 (bado tunaendelea kuhakiki hadi saa 24, na admin anaweza kuidhinisha)
//   paid     - imethibitishwa (callback, ukaguzi wa gateway, au admin): vocha + wallet ya muuzaji
//   failed   - gateway imesema imeshindwa, au admin amekataa
const OPEN = ['pending', 'expired'];
const PENDING_MINUTES = 30;
const RECHECK_HOURS = 24;

const findPayment = (reference, providerRef) => (reference
  ? db.prepare('SELECT * FROM payments WHERE reference=?').get(reference)
  : db.prepare('SELECT * FROM payments WHERE provider_ref=?').get(providerRef));

// Inatoa vocha na kumwongezea muuzaji salio, mara moja tu (transaction moja)
function finalize(pay, { source, receipt, note }) {
  try {
    db.tx(() => {
      if (receipt && db.prepare('SELECT 1 FROM payments WHERE receipt=? AND id<>?').get(receipt, pay.id)) throw new Error('receipt-used');
      const code = vouchers.create(pay.package_id, 'payment');
      const r = db.prepare(`UPDATE payments SET status='paid', paid_at=CURRENT_TIMESTAMP, voucher_code=?, confirmed_by=?,
                            receipt=COALESCE(?, receipt), review_note=COALESCE(?, review_note) WHERE id=? AND status IN ('pending','expired','failed')`)
        .run(code, source, receipt || null, note || null, pay.id);
      if (!r.changes) throw new Error('already-paid');
      wallet.creditSale(pay);
    });
  } catch (e) {
    if (e.message === 'receipt-used') throw new Error('Namba hii ya muamala tayari imetumika kwenye malipo mengine');
    if (e.message !== 'already-paid') throw e;
  }
  return db.prepare('SELECT * FROM payments WHERE id=?').get(pay.id);
}

// Matokeo kutoka gateway (callback au ukaguzi): { reference | providerRef, success, amount?, pending?, receipt? }
function complete({ reference, providerRef, success, amount, pending, receipt }, source = 'callback') {
  const pay = findPayment(reference, providerRef);
  if (!pay || !OPEN.includes(pay.status) || pending) return pay;
  if (success && amount !== undefined && !Number.isNaN(amount) && amount < pay.amount) {
    console.error(`[payment] ${pay.reference}: kiasi ${amount} < ${pay.amount}, haikukubaliwa`);
    db.prepare("UPDATE payments SET status='failed', review_note=? WHERE id=?").run(`Kiasi kilichopokelewa ${amount} < ${pay.amount}`, pay.id);
    return pay;
  }
  if (!success) {
    db.prepare("UPDATE payments SET status='failed', confirmed_by=? WHERE id=? AND status IN ('pending','expired')").run(source, pay.id);
    return pay;
  }
  return finalize(pay, { source, receipt: receipt ? String(receipt) : null });
}

// Uliza gateway sasa hivi (kama inaweza). Inarudisha hali mpya ya malipo.
async function recheck(reference, source = 'poll') {
  const pay = findPayment(reference);
  const gw = pay && gateways.forPayment(pay);
  db.prepare('UPDATE payments SET last_checked_at=CURRENT_TIMESTAMP WHERE reference=?').run(reference);
  const inst = gw && gateways.canCheckStatus(gw) && gateways.instance(gw);
  if (!inst || !inst.checkStatus) return { supported: false, payment: pay };
  const result = await inst.checkStatus(reference, pay.provider_ref);
  return { supported: true, result, payment: complete({ reference, ...result }, source) || findPayment(reference) };
}

// Admin: ameona pesa kwenye akaunti ya gateway (au SMS ya mteja) - anaidhinisha kwa namba ya muamala
function approveManual(reference, receipt, note) {
  receipt = String(receipt || '').trim().toUpperCase();
  if (receipt.length < 4) throw new Error('Weka namba ya muamala ya gateway/M-Pesa');
  const pay = findPayment(reference);
  if (!pay) throw new Error('Malipo hayapo');
  if (pay.status === 'paid') throw new Error('Malipo haya tayari yameidhinishwa');
  return finalize(pay, { source: 'admin', receipt, note: note || 'Imeidhinishwa na admin' });
}

function rejectManual(reference, note) {
  const r = db.prepare("UPDATE payments SET status='failed', confirmed_by='admin', review_note=? WHERE reference=? AND status IN ('pending','expired')")
    .run(note || 'Imekataliwa na admin', reference);
  if (!r.changes) throw new Error('Malipo haya hayasubiri tena');
}

// Kila sekunde 30: (1) pending > dakika 30 -> expired, (2) uliza gateway kwa malipo yaliyo wazi hadi saa 24:
// dakika 15 za kwanza kila mara, baada ya hapo kila dakika 10.
async function pollPending() {
  db.prepare(`UPDATE payments SET status='expired' WHERE status='pending' AND created_at < datetime('now','-${PENDING_MINUTES} minutes')`).run();
  const withStatus = gateways.list().filter(gateways.canCheckStatus).map((g) => g.id);
  if (!withStatus.length) return;
  const rows = db.prepare(`SELECT reference FROM payments WHERE status IN ('pending','expired')
    AND gateway_id IN (${withStatus.map(() => '?').join(',')})
    AND created_at <= datetime('now','-1 minute') AND created_at >= datetime('now','-${RECHECK_HOURS} hours')
    AND (created_at >= datetime('now','-15 minutes') OR last_checked_at IS NULL OR last_checked_at <= datetime('now','-10 minutes'))
    LIMIT 50`).all(...withStatus);
  for (const r of rows) {
    try { await recheck(r.reference, 'poll'); } catch (e) { console.error('[poll]', r.reference, e.message); }
  }
}

module.exports = { start, complete, recheck, approveManual, rejectManual, pollPending, OPEN, gateways, normalizePhone };
