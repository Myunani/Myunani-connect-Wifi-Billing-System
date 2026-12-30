// Dashibodi ya msimamizi wa platform (Basic Auth): mapato, wamiliki, maombi ya kutoa pesa, malipo yote
const express = require('express');
const crypto = require('crypto');
const config = require('../config');
const db = require('../db');
const wallet = require('../wallet');
const auth = require('../auth');
const payments = require('../payments');
const gateways = require('../payments/gateways');
const { esc, money, table, layout, statusClass } = require('../ui');

const r = express.Router();

const safeEq = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
r.use('/admin', (req, res, next) => {
  const [u, p] = Buffer.from((req.headers.authorization || '').replace(/^Basic /, ''), 'base64').toString().split(':');
  if (safeEq(u || '', config.admin.user) && safeEq(p || '', config.admin.pass)) return next();
  res.set('WWW-Authenticate', 'Basic realm="Platform Admin"').status(401).send('Ingia kwanza');
});
r.use('/admin', auth.sameOrigin);

const NAV = [['/admin', 'Muhtasari'], ['/admin/review', 'Malipo yenye utata'], ['/admin/withdrawals', 'Maombi ya kutoa'], ['/admin/gateways', 'Gateways'],
  ['/admin/operators', 'Wamiliki'], ['/admin/payments', 'Malipo']];
const page = (req, title, body) => layout(title, NAV, body, { msg: req.query.msg, err: req.query.err });
const back = (res, path, key, text) => res.redirect(`${path}?${key}=${encodeURIComponent(text)}`);

r.get('/admin', (req, res) => {
  const q = (sql) => db.prepare(sql).get();
  const sums = "COALESCE(SUM(amount),0) s, COALESCE(SUM(gateway_fee),0) g, COALESCE(SUM(fee),0) f, COALESCE(SUM(net),0) net, COUNT(*) n FROM payments WHERE status='paid'";
  const today = q(`SELECT ${sums} AND date(paid_at)=date('now')`);
  const month = q(`SELECT ${sums} AND strftime('%Y-%m',paid_at)=strftime('%Y-%m','now')`);
  const owed = q('SELECT COALESCE(SUM(amount),0) s FROM ledger').s;              // salio la wamiliki wote (bado hawajatoa)
  const pend = q("SELECT COUNT(*) n, COALESCE(SUM(amount),0) s FROM withdrawals WHERE status='pending'");
  const paidOut = q("SELECT COALESCE(SUM(amount),0) s FROM withdrawals WHERE status='paid'").s;
  const ops = q("SELECT COUNT(*) n FROM operators").n;
  const review = q("SELECT COUNT(*) n FROM payments WHERE status IN ('pending','expired') AND created_at >= datetime('now','-7 days')").n;
  res.send(page(req, 'Muhtasari wa Platform', `<div class="grid">
<div class="stat">Mauzo leo (jumla)<b>${money(today.s)}</b>${today.n} malipo</div>
<div class="stat hl">Mapato yako leo<b>${money(today.f)}</b>gateway ${money(today.g)} · wauzaji ${money(today.net)}</div>
<div class="stat">Mauzo mwezi huu<b>${money(month.s)}</b>gateway ${money(month.g)}</div>
<div class="stat hl">Mapato yako mwezi huu<b>${money(month.f)}</b>wauzaji ${money(month.net)}</div>
<div class="stat${review ? ' hl' : ''}">Malipo yenye utata<b>${review}</b><a href="/admin/review"${review ? ' style="color:#fff"' : ''}>Kagua →</a></div>
<div class="stat">Maombi ya kutoa yanayosubiri<b>${pend.n}</b>${money(pend.s)} · <a href="/admin/withdrawals">Shughulikia →</a></div>
<div class="stat">Salio la wamiliki (deni)<b>${money(owed)}</b>linapaswa kuwepo kwenye akaunti yako</div>
<div class="stat">Zilizolipwa kwa wamiliki<b>${money(paidOut)}</b></div><div class="stat">Wamiliki<b>${ops}</b></div></div>
<p class="muted">Makato kwa kila muamala: gateway ${config.wallet.gatewayFeePct}% + platform ${config.wallet.feePct}% (GATEWAY_FEE_PCT, PLATFORM_FEE_PCT).
Pesa za kusubiri kutolewa (${money(pend.s)}) tayari zimeondolewa kwenye salio la wamiliki; hakikisha akaunti ya AzamPay/Selcom ina angalau
${money(owed + pend.s)}.</p>`));
});

// ---- Maombi ya kutoa pesa
r.get('/admin/withdrawals', (req, res) => {
  const status = ['pending', 'paid', 'rejected'].includes(req.query.status) ? req.query.status : 'pending';
  const rows = db.prepare(`SELECT w.*, o.business_name, o.phone op_phone FROM withdrawals w JOIN operators o ON o.id=w.operator_id
                           WHERE w.status=? ORDER BY w.id ${status === 'pending' ? 'ASC' : 'DESC'} LIMIT 300`).all(status);
  res.send(page(req, 'Maombi ya kutoa pesa', `<p>Chuja: <a href="?status=pending">Yanayosubiri</a> · <a href="?status=paid">Yaliyolipwa</a> · <a href="?status=rejected">Yaliyokataliwa</a></p>
<section>${table(['#', 'Tarehe', 'Mmiliki', 'Kiasi cha kutuma', 'Kwenda', 'Hali', status === 'pending' ? 'Hatua' : 'Reference / Maelezo'], rows.map((w) => `<tr>
<td>${w.id}</td><td>${esc(w.created_at)}</td><td>${esc(w.business_name)}<br><span class="muted">${esc(w.op_phone)}</span></td>
<td><b>${money(w.amount)}</b>${w.fee ? `<br><span class="muted">ada ${money(w.fee)}</span>` : ''}</td>
<td>${w.method === 'bank' ? '🏦' : '📱'} <b>${esc(w.provider)}</b><br><code>${esc(w.account_number)}</code><br>${esc(w.account_name)}</td>
<td class="${statusClass(w.status)}">${esc(w.status)}</td><td>${w.status === 'pending' ? `
<form method="POST" action="/admin/withdrawals/${w.id}/paid"><input name="payout_ref" placeholder="Namba ya muamala uliotuma" required> <button class="ok">Nimelipa</button></form>
<form method="POST" action="/admin/withdrawals/${w.id}/reject" onsubmit="return confirm('Kataa na kurudisha pesa kwenye wallet?')" style="margin-top:6px">
<input name="note" placeholder="Sababu"> <button class="danger">Kataa</button></form>` : `${esc(w.payout_ref || '')} ${esc(w.admin_note || '')}<br><span class="muted">${esc(w.processed_at || '')}</span>`}</td></tr>`))}</section>`));
});
r.post('/admin/withdrawals/:id/paid', (req, res) => {
  try { wallet.markPaid(req.params.id, req.body.payout_ref, req.body.note); back(res, '/admin/withdrawals', 'msg', `Ombi #${req.params.id} limewekwa kama limelipwa`); }
  catch (e) { back(res, '/admin/withdrawals', 'err', e.message); }
});
r.post('/admin/withdrawals/:id/reject', (req, res) => {
  try { wallet.reject(req.params.id, req.body.note); back(res, '/admin/withdrawals', 'msg', `Ombi #${req.params.id} limekataliwa, pesa zimerudishwa`); }
  catch (e) { back(res, '/admin/withdrawals', 'err', e.message); }
});

// ---- Malipo yenye utata: pending/expired (au failed ukihitaji), hakiki kwa gateway au idhinisha kwa mkono
r.get('/admin/review', (req, res) => {
  const status = ['open', 'failed'].includes(req.query.status) ? req.query.status : 'open';
  const where = status === 'open' ? "p.status IN ('pending','expired')" : "p.status='failed'";
  const rows = db.prepare(`SELECT p.*, k.name pkg, o.business_name, g.code gw_code, g.name gw_name FROM payments p JOIN packages k ON k.id=p.package_id
    LEFT JOIN operators o ON o.id=p.operator_id LEFT JOIN gateways g ON g.id=p.gateway_id
    WHERE ${where} AND p.created_at >= datetime('now','-7 days') ORDER BY p.id DESC LIMIT 200`).all();
  res.send(page(req, 'Malipo yenye utata', `<p>Chuja: <a href="?status=open">Yanayosubiri / yaliyoisha muda</a> · <a href="?status=failed">Yaliyoshindwa</a></p>
<p class="muted">Mfumo unahakiki wenyewe kila dakika 10 hadi saa 24 kwa gateway zinazoruhusu. Kabla ya kuidhinisha kwa mkono,
thibitisha muamala kwenye portal ya gateway au SMS ya mteja, kisha weka namba yake ya muamala (haiwezi kutumika mara mbili).</p>
<section>${table(['Ref', 'Tarehe', 'Mmiliki', 'Simu', 'Kiasi', 'Gateway', 'Hali', 'Hatua'], rows.map((p) => {
    const gw = gateways.forPayment(p);
    const canCheck = gw && gateways.canCheckStatus(gw);
    return `<tr><td><code>${esc(p.reference)}</code><br><span class="muted">${esc(p.provider_ref || '')}</span></td><td>${esc(p.created_at)}</td>
<td>${esc(p.business_name || '')}</td><td>${esc(p.phone)}</td><td>${money(p.amount)}<br><span class="muted">${esc(p.pkg)}</span></td>
<td>${esc(p.gw_name || p.provider || '')}</td><td class="${statusClass(p.status)}">${esc(p.status)}${p.review_note ? `<br><span class="muted">${esc(p.review_note)}</span>` : ''}</td><td>
${canCheck ? `<form class="inline" method="POST" action="/admin/review/${encodeURIComponent(p.reference)}/check"><button>Hakiki kwa gateway</button></form>` : '<span class="muted">Gateway hii haina ukaguzi wa hali</span>'}
<form method="POST" action="/admin/review/${encodeURIComponent(p.reference)}/approve" style="margin-top:6px">
<input name="receipt" placeholder="Namba ya muamala" required> <input name="note" placeholder="Maelezo"> <button class="ok">Idhinisha</button></form>
${p.status !== 'failed' ? `<form method="POST" action="/admin/review/${encodeURIComponent(p.reference)}/reject" style="margin-top:6px" onsubmit="return confirm('Kataa malipo haya?')">
<input name="note" placeholder="Sababu"> <button class="danger">Kataa</button></form>` : ''}</td></tr>`;
  }))}</section>`));
});
r.post('/admin/review/:ref/check', async (req, res) => {
  try {
    const out = await payments.recheck(req.params.ref, 'admin-check');
    if (!out.supported) return back(res, '/admin/review', 'err', 'Gateway hii haina API ya kuhakiki hali');
    const st = out.payment && out.payment.status;
    back(res, '/admin/review', st === 'paid' ? 'msg' : 'err', st === 'paid' ? `✅ ${req.params.ref}: gateway imethibitisha, vocha imetolewa` : `${req.params.ref}: gateway inasema bado ${out.result.pending ? 'inasubiri' : 'haijafanikiwa'}`);
  } catch (e) { back(res, '/admin/review', 'err', e.message); }
});
r.post('/admin/review/:ref/approve', (req, res) => {
  try { payments.approveManual(req.params.ref, req.body.receipt, req.body.note); back(res, '/admin/review', 'msg', `✅ ${req.params.ref} imeidhinishwa: vocha imetolewa na muuzaji ameongezewa salio`); }
  catch (e) { back(res, '/admin/review', 'err', e.message); }
});
r.post('/admin/review/:ref/reject', (req, res) => {
  try { payments.rejectManual(req.params.ref, req.body.note); back(res, '/admin/review', 'msg', `${req.params.ref} imekataliwa`); }
  catch (e) { back(res, '/admin/review', 'err', e.message); }
});

// ---- Gateways: nyingi kwa wakati mmoja
const SECRET = /secret|pass|key|token/i;
const MASK = '********';
function mask(v, k = '') {
  if (typeof v === 'string') return SECRET.test(k) && v && !v.startsWith('env:') ? MASK : v;
  if (Array.isArray(v)) return v.map((x) => mask(x, k));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([kk, x]) => [kk, mask(x, kk)]));
  return v;
}
function unmask(nv, ov) {   // "********" = weka thamani ya zamani
  if (nv === MASK) return ov;
  if (nv && typeof nv === 'object' && !Array.isArray(nv)) return Object.fromEntries(Object.entries(nv).map(([k, x]) => [k, unmask(x, ov && ov[k])]));
  return nv;
}
function gatewayForm(g, action) {
  const nets = gateways.NETWORKS.map((n) => `<label><input type="checkbox" name="networks" value="${n}" ${g.networks.includes(n) ? 'checked' : ''}> ${n}</label>`).join(' ');
  return `<form method="POST" action="${action}">
<p><input name="code" value="${esc(g.code)}" placeholder="code (mf. azampay-2)" ${g.id ? 'readonly' : 'required'} pattern="[a-z0-9_-]{2,40}">
<input name="name" value="${esc(g.name)}" placeholder="Jina" required>
<select name="driver" ${g.id ? 'disabled' : 'id="drv"'}>${Object.values(gateways.drivers).map((d) => `<option value="${d.driver}" ${d.driver === g.driver ? 'selected' : ''}>${esc(d.label)}</option>`).join('')}</select></p>
<p>Ada ya gateway % <input name="fee_pct" type="number" step="0.01" min="0" max="50" value="${g.fee_pct}" style="width:80px">
Kipaumbele <input name="priority" type="number" value="${g.priority}" style="width:70px"> (ndogo = kwanza)
<label><input type="checkbox" name="enabled" value="1" ${g.enabled ? 'checked' : ''}> Inatumika</label></p>
<p>Mitandao (bila kuchagua = yote): ${nets}</p>
<textarea name="config" ${g.id ? '' : 'id="gcfg"'} rows="12" cols="90">${esc(JSON.stringify(mask(g.config), null, 2))}</textarea>
<p class="muted">Siri ziandikwe "env:JINA_LA_VARIABLE" ili zibaki kwenye .env. Siri zilizoandikwa moja kwa moja zinaonyeshwa kama ${MASK}; ukiziacha hivyo hazibadiliki.</p>
<button>Hifadhi</button></form>`;
}
r.get('/admin/gateways', (req, res) => {
  const rows = gateways.list();
  const stats = db.prepare(`SELECT gateway_id, COUNT(*) n, SUM(status='paid') paid, SUM(CASE WHEN status='paid' THEN amount ELSE 0 END) total
    FROM payments WHERE created_at >= datetime('now','-30 days') GROUP BY gateway_id`).all();
  const st = Object.fromEntries(stats.map((x) => [x.gateway_id, x]));
  const templates = Object.fromEntries(Object.values(gateways.drivers).map((d) => [d.driver, d.template]));
  res.send(page(req, 'Gateways za malipo', `<p class="muted">Mfumo unachagua gateway kwa mtandao wa mteja na kipaumbele. Gateway ikikataa ombi, inayofuata inajaribiwa (failover).
Sajili <b>callback URL</b> ya kila gateway kwenye portal ya gateway husika.</p>
${rows.map((g) => { const s = st[g.id] || {}; return `<section><h3>${esc(g.name)} <span class="muted">(${esc(g.code)} · ${esc(g.driver)})</span>
<span class="${g.enabled ? 'ok' : 'bad'}">${g.enabled ? 'Inatumika' : 'Imezimwa'}</span></h3>
<p>Callback URL: <code>${esc(gateways.callbackUrl(g))}</code><br>Siku 30: ${s.n || 0} maombi · ${s.paid || 0} yamelipwa ·
${money(s.total)} · ${s.n ? Math.round((100 * (s.paid || 0)) / s.n) : 0}% mafanikio · ukaguzi wa hali: ${gateways.canCheckStatus(g) ? 'ndiyo' : 'hapana'}</p>
<details><summary>Badilisha</summary>${gatewayForm(g, `/admin/gateways/${g.id}`)}</details></section>`; }).join('')}
<section><h3>Ongeza gateway</h3>${gatewayForm({ code: '', name: '', driver: 'azampay', fee_pct: config.wallet.gatewayFeePct, priority: 10, enabled: 1, networks: [], config: gateways.drivers.azampay.template }, '/admin/gateways')}
<script>const T=${JSON.stringify(templates)};drv.onchange=()=>gcfg.value=JSON.stringify(T[drv.value],null,2)</script></section>`));
});
function readGateway(b, old) {
  let cfg; try { cfg = JSON.parse(b.config || '{}'); } catch { throw new Error('Config si JSON sahihi'); }
  const networks = [].concat(b.networks || []).filter((n) => gateways.NETWORKS.includes(n));
  const fee = Number(b.fee_pct);
  if (!(fee >= 0 && fee <= 50)) throw new Error('Ada ya gateway iwe kati ya 0 na 50');
  return { name: String(b.name || '').trim(), fee_pct: fee, priority: Math.floor(Number(b.priority) || 10), enabled: b.enabled ? 1 : 0,
    networks: JSON.stringify(networks), config: JSON.stringify(old ? unmask(cfg, old.config) : cfg) };
}
r.post('/admin/gateways', (req, res) => {
  try {
    const code = String(req.body.code || '').trim();
    if (!/^[a-z0-9_-]{2,40}$/.test(code)) throw new Error('Code iwe herufi ndogo, namba, - au _');
    if (!gateways.drivers[req.body.driver]) throw new Error('Driver haipo');
    if (gateways.byCode(code)) throw new Error('Code hii tayari ipo');
    const g = readGateway(req.body);
    db.prepare('INSERT INTO gateways (code, name, driver, enabled, priority, fee_pct, networks, config) VALUES (?,?,?,?,?,?,?,?)')
      .run(code, g.name, req.body.driver, g.enabled, g.priority, g.fee_pct, g.networks, g.config);
    back(res, '/admin/gateways', 'msg', `Gateway ${code} imeongezwa`);
  } catch (e) { back(res, '/admin/gateways', 'err', e.message); }
});
r.post('/admin/gateways/:id', (req, res) => {
  try {
    const old = gateways.byId(req.params.id);
    if (!old) throw new Error('Gateway haipo');
    const g = readGateway(req.body, old);
    db.prepare("UPDATE gateways SET name=?, enabled=?, priority=?, fee_pct=?, networks=?, config=?, updated_at=strftime('%Y-%m-%d %H:%M:%f','now') WHERE id=?")
      .run(g.name, g.enabled, g.priority, g.fee_pct, g.networks, g.config, old.id);
    back(res, '/admin/gateways', 'msg', `Gateway ${old.code} imehifadhiwa`);
  } catch (e) { back(res, '/admin/gateways', 'err', e.message); }
});

// ---- Wamiliki
r.get('/admin/operators', (req, res) => {
  const rows = db.prepare(`SELECT o.*, (SELECT COALESCE(SUM(amount),0) FROM ledger l WHERE l.operator_id=o.id) balance,
    (SELECT COALESCE(SUM(amount),0) FROM payments p WHERE p.operator_id=o.id AND p.status='paid') sales,
    (SELECT COUNT(*) FROM routers x WHERE x.operator_id=o.id) routers FROM operators o ORDER BY o.id DESC`).all();
  res.send(page(req, 'Wamiliki', `<section>${table(['#', 'Biashara', 'Mmiliki', 'Simu', 'Routers', 'Mauzo', 'Salio', 'Ada yetu %', 'Hali', ''], rows.map((o) => `<tr>
<td>${o.id}</td><td>${esc(o.business_name)}</td><td>${esc(o.owner_name)}</td><td>${esc(o.phone)}</td><td>${o.routers}</td><td>${money(o.sales)}</td><td><b>${money(o.balance)}</b></td>
<td><form class="inline" method="POST" action="/admin/operators/${o.id}/fee"><input name="fee_pct" type="number" step="0.1" min="0" max="100" style="width:70px"
value="${o.fee_pct ?? ''}" placeholder="${config.wallet.feePct}"> <button>Hifadhi</button></form></td>
<td class="${statusClass(o.status)}">${o.status}</td><td><form class="inline" method="POST" action="/admin/operators/${o.id}/toggle">
<button class="${o.status === 'active' ? 'danger' : 'ok'}">${o.status === 'active' ? 'Simamisha' : 'Washa'}</button></form></td></tr>`))}</section>
<p class="muted">Ada tupu = asilimia ya kawaida (${config.wallet.feePct}%), juu ya gateway ${config.wallet.gatewayFeePct}%. Kusimamisha mmiliki kunazuia kuingia na kuuza kwenye portal zake.</p>`));
});
r.post('/admin/operators/:id/fee', (req, res) => {
  const v = req.body.fee_pct === '' ? null : Number(req.body.fee_pct);
  if (v !== null && !(v >= 0 && v <= 100)) return back(res, '/admin/operators', 'err', 'Ada iwe kati ya 0 na 100');
  db.prepare('UPDATE operators SET fee_pct=? WHERE id=?').run(v, Number(req.params.id));
  back(res, '/admin/operators', 'msg', 'Ada imehifadhiwa (inatumika kwa malipo mapya)');
});
r.post('/admin/operators/:id/toggle', (req, res) => {
  db.prepare("UPDATE operators SET status = CASE status WHEN 'active' THEN 'suspended' ELSE 'active' END WHERE id=?").run(Number(req.params.id));
  db.prepare('DELETE FROM sessions WHERE operator_id=?').run(Number(req.params.id));
  res.redirect('/admin/operators');
});

// ---- Malipo yote
r.get('/admin/payments', (req, res) => {
  const rows = db.prepare(`SELECT p.*, k.name pkg, o.business_name FROM payments p JOIN packages k ON k.id=p.package_id
                           LEFT JOIN operators o ON o.id=p.operator_id ORDER BY p.id DESC LIMIT 300`).all();
  res.send(page(req, 'Malipo yote', `<section>${table(['Ref', 'Mmiliki', 'Simu', 'Kifurushi', 'Kiasi', 'Gateway', 'Mapato yetu', 'Muuzaji', 'Hali', 'Muda'], rows.map((p) => `<tr>
<td>${esc(p.reference)}</td><td>${esc(p.business_name || '')}</td><td>${esc(p.phone)}</td><td>${esc(p.pkg)}</td><td>${money(p.amount)}</td>
<td>${p.gateway_fee !== null ? money(p.gateway_fee) : ''}</td><td>${p.fee !== null ? money(p.fee) : ''}</td><td>${p.net !== null ? money(p.net) : ''}</td><td class="${statusClass(p.status)}">${esc(p.status)}</td><td>${esc(p.created_at)}</td></tr>`))}</section>`));
});

module.exports = r;
