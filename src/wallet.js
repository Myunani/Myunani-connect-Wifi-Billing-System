// Wallet ya kila mmiliki: inategemea ledger (SUM ya miamala). Pesa halisi zote ziko kwenye akaunti moja ya platform.
const config = require('./config');
const db = require('./db');

function balance(operatorId) {
  return db.prepare('SELECT COALESCE(SUM(amount),0) b FROM ledger WHERE operator_id=?').get(operatorId).b;
}

const platformPct = (operator) => (operator && operator.fee_pct !== null && operator.fee_pct !== undefined ? operator.fee_pct : config.wallet.feePct);

// Makato ya muamala: gateway (gharama) + platform (mapato yetu). Muuzaji anapata kinachobaki.
function deductions(operator, amount, gatewayPct = config.wallet.gatewayFeePct) {
  const gateway = Math.round((amount * gatewayPct) / 100);
  const platform = Math.round((amount * platformPct(operator)) / 100);
  return { gateway, platform, net: Math.max(0, amount - gateway - platform) };
}

// Inaitwa ndani ya transaction ya malipo: muuzaji anaongezewa kiasi halisi tu (baada ya makato yote)
function creditSale(payment) {
  const op = db.prepare('SELECT * FROM operators WHERE id=?').get(payment.operator_id);
  if (!op) return;
  const gw = payment.gateway_id && db.prepare('SELECT fee_pct FROM gateways WHERE id=?').get(payment.gateway_id);
  const d = deductions(op, payment.amount, gw ? gw.fee_pct : config.wallet.gatewayFeePct);
  db.prepare('UPDATE payments SET gateway_fee=?, fee=?, net=? WHERE id=?').run(d.gateway, d.platform, d.net, payment.id);
  db.prepare("INSERT INTO ledger (operator_id, type, amount, payment_id, note) VALUES (?, 'sale', ?, ?, ?)")
    .run(op.id, d.net, payment.id, `Mauzo ${payment.reference}`);
}

const BANKS = ['CRDB', 'NMB', 'NBC', 'Stanbic', 'Absa', 'Equity', 'Exim', 'DTB', 'Azania', 'TCB', 'KCB', 'Benki nyingine'];
const NETWORKS = ['Mpesa', 'Tigo', 'Airtel', 'Halopesa', 'Azampesa'];

// Ombi la kutoa: pesa zinazuiliwa (debit) mara moja ili zisitumike mara mbili
function requestWithdrawal(operatorId, { amount, method, provider, accountNumber, accountName }) {
  amount = Math.floor(Number(amount));
  const fee = config.wallet.withdrawalFee;
  if (!Number.isFinite(amount) || amount < config.wallet.minWithdrawal) throw new Error(`Kiwango cha chini ni ${config.currency} ${config.wallet.minWithdrawal.toLocaleString()}`);
  if (!['mobile', 'bank'].includes(method)) throw new Error('Chagua njia ya kupokea');
  if (method === 'mobile' && !NETWORKS.includes(provider)) throw new Error('Chagua mtandao');
  if (method === 'bank' && !BANKS.includes(provider)) throw new Error('Chagua benki');
  accountNumber = String(accountNumber || '').replace(/\s/g, '');
  if (method === 'mobile') {
    accountNumber = accountNumber.replace(/\D/g, '').replace(/^0/, '255');
    if (!/^255\d{9}$/.test(accountNumber)) throw new Error('Namba ya simu si sahihi');
  } else if (!/^[0-9A-Za-z-]{6,30}$/.test(accountNumber)) throw new Error('Namba ya akaunti si sahihi');
  accountName = String(accountName || '').trim();
  if (accountName.length < 3) throw new Error('Weka jina la mwenye akaunti');

  return db.tx(() => {
    const bal = balance(operatorId);
    if (amount + fee > bal) throw new Error(`Salio halitoshi (salio: ${bal.toLocaleString()}, unahitaji ${(amount + fee).toLocaleString()})`);
    const id = Number(db.prepare(`INSERT INTO withdrawals (operator_id, amount, fee, method, provider, account_number, account_name)
                                  VALUES (?,?,?,?,?,?,?)`).run(operatorId, amount, fee, method, provider, accountNumber, accountName).lastInsertRowid);
    db.prepare("INSERT INTO ledger (operator_id, type, amount, withdrawal_id, note) VALUES (?, 'withdrawal', ?, ?, ?)")
      .run(operatorId, -(amount + fee), id, `Ombi la kutoa #${id} kwenda ${provider} ${accountNumber}${fee ? ` (ada ${fee})` : ''}`);
    return id;
  });
}

// Admin: amemtumia pesa (kwa mkono au API) - weka namba ya muamala
function markPaid(id, payoutRef, note) {
  if (!String(payoutRef || '').trim()) throw new Error('Weka namba ya muamala (reference)');
  const r = db.prepare("UPDATE withdrawals SET status='paid', payout_ref=?, admin_note=?, processed_at=CURRENT_TIMESTAMP WHERE id=? AND status='pending'")
    .run(String(payoutRef).trim(), note || null, Number(id));
  if (!r.changes) throw new Error('Ombi hili limeshashughulikiwa');
}

// Admin: amekataa - pesa zinarudishwa kwenye wallet
function reject(id, note) {
  db.tx(() => {
    const w = db.prepare("SELECT * FROM withdrawals WHERE id=? AND status='pending'").get(Number(id));
    if (!w) throw new Error('Ombi hili limeshashughulikiwa');
    db.prepare("UPDATE withdrawals SET status='rejected', admin_note=?, processed_at=CURRENT_TIMESTAMP WHERE id=?").run(note || null, w.id);
    db.prepare("INSERT INTO ledger (operator_id, type, amount, withdrawal_id, note) VALUES (?, 'withdrawal_reversal', ?, ?, ?)")
      .run(w.operator_id, w.amount + w.fee, w.id, `Ombi #${w.id} limekataliwa: pesa zimerudishwa${note ? ` (${note})` : ''}`);
  });
}

module.exports = { balance, deductions, platformPct, creditSale, requestWithdrawal, markPaid, reject, BANKS, NETWORKS };
