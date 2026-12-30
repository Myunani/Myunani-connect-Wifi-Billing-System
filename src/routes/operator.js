// Dashibodi ya mmiliki wa WiFi: routers, vifurushi, vocha, malipo na wallet (kutoa pesa)
const express = require('express');
const config = require('../config');
const db = require('../db');
const auth = require('../auth');
const wallet = require('../wallet');
const vouchers = require('../vouchers');
const routers = require('../routers');
const { esc, money, table, layout, statusClass } = require('../ui');

const r = express.Router();
r.use(auth.sameOrigin);

const NAV = [['/dashboard', 'Muhtasari'], ['/dashboard/wallet', 'Wallet'], ['/dashboard/routers', 'Routers'],
  ['/dashboard/packages', 'Vifurushi'], ['/dashboard/vouchers', 'Vocha'], ['/dashboard/payments', 'Malipo'], ['/logout', 'Toka', 'right']];
const page = (req, title, body) => layout(title, NAV, body, { msg: req.query.msg, err: req.query.err });
const back = (res, path, key, text) => res.redirect(`${path}?${key}=${encodeURIComponent(text)}`);
const normPhone = (p) => String(p || '').replace(/\D/g, '').replace(/^0/, '255');

// ---- Usajili / kuingia
const authPage = (title, form, err) => layout(title, null, `<div class="auth">${err ? `<p class="err">${esc(err)}</p>` : ''}${form}</div>`);

r.get('/register', (req, res) => res.send(authPage('Jisajili', `<form method="POST">
<input name="business_name" placeholder="Jina la biashara (mf. Juma WiFi)" required>
<input name="owner_name" placeholder="Jina lako kamili" required>
<input name="phone" type="tel" placeholder="Namba ya simu (mf. 0712345678)" required>
<input name="email" type="email" placeholder="Barua pepe (hiari)">
<input name="password" type="password" placeholder="Nenosiri (angalau herufi 8)" minlength="8" required>
<button>Jisajili</button></form><p class="muted">Una akaunti? <a href="/login">Ingia</a></p>`, req.query.err)));

r.post('/register', (req, res) => {
  const b = req.body;
  const phone = normPhone(b.phone);
  const fail = (e) => back(res, '/register', 'err', e);
  if (!/^255\d{9}$/.test(phone)) return fail('Namba ya simu si sahihi');
  if (String(b.password || '').length < 8) return fail('Nenosiri liwe na angalau herufi 8');
  if (!String(b.business_name || '').trim() || !String(b.owner_name || '').trim()) return fail('Jaza majina yote');
  if (db.prepare('SELECT 1 FROM operators WHERE phone=?').get(phone)) return fail('Namba hii tayari imesajiliwa');
  const id = db.tx(() => {
    const id = Number(db.prepare('INSERT INTO operators (business_name, owner_name, phone, email, password_hash) VALUES (?,?,?,?,?)')
      .run(b.business_name.trim(), b.owner_name.trim(), phone, b.email || null, auth.hashPassword(b.password)).lastInsertRowid);
    db.seedPackages(id);
    return id;
  });
  auth.login(res, id, req.secure);
  res.redirect('/dashboard');
});

r.get('/login', (req, res) => res.send(authPage('Ingia', `<form method="POST">
<input name="phone" type="tel" placeholder="Namba ya simu" required><input name="password" type="password" placeholder="Nenosiri" required>
<button>Ingia</button></form><p class="muted">Huna akaunti? <a href="/register">Jisajili</a></p>`, req.query.err)));

r.post('/login', (req, res) => {
  if (auth.tooManyAttempts(req.ip)) return back(res, '/login', 'err', 'Majaribio mengi. Subiri dakika 15.');
  const op = db.prepare('SELECT * FROM operators WHERE phone=?').get(normPhone(req.body.phone));
  if (!op || !auth.verifyPassword(req.body.password, op.password_hash)) {
    auth.recordFailure(req.ip);
    return back(res, '/login', 'err', 'Namba au nenosiri si sahihi');
  }
  if (op.status !== 'active') return back(res, '/login', 'err', 'Akaunti imesimamishwa. Wasiliana na msimamizi.');
  auth.login(res, op.id, req.secure);
  res.redirect('/dashboard');
});

r.get('/logout', (req, res) => { auth.logout(req, res); res.redirect('/login'); });

// ---- Kurasa zote za /dashboard zinahitaji kuingia
r.use('/dashboard', auth.requireOperator);

r.get('/dashboard', (req, res) => {
  const id = req.operator.id;
  const q = (sql) => db.prepare(sql).get(id);
  const today = q("SELECT COALESCE(SUM(amount),0) s, COALESCE(SUM(net),0) n, COUNT(*) c FROM payments WHERE operator_id=? AND status='paid' AND date(paid_at)=date('now')");
  const month = q("SELECT COALESCE(SUM(net),0) n FROM payments WHERE operator_id=? AND status='paid' AND strftime('%Y-%m',paid_at)=strftime('%Y-%m','now')");
  const active = q("SELECT COUNT(*) n FROM vouchers WHERE operator_id=? AND status='active'");
  const pending = q("SELECT COALESCE(SUM(amount),0) s FROM withdrawals WHERE operator_id=? AND status='pending'");
  res.send(page(req, `Karibu, ${req.operator.business_name}`, `<div class="grid">
<div class="stat hl">Salio la wallet<b>${money(wallet.balance(id))}</b><a href="/dashboard/wallet" style="color:#fff">Toa pesa →</a></div>
<div class="stat">Mauzo leo<b>${money(today.s)}</b>${today.c} malipo · unapata ${money(today.n)}</div>
<div class="stat">Mapato mwezi huu<b>${money(month.n)}</b>baada ya ada</div>
<div class="stat">Watumiaji hai<b>${active.n}</b></div>
<div class="stat">Maombi ya kutoa yanayosubiri<b>${money(pending.s)}</b></div></div>
<p class="muted">Ada ya platform: ${req.operator.fee_pct ?? config.wallet.feePct}% kwa kila malipo ya mteja.</p>`));
});

// ---- Wallet
r.get('/dashboard/wallet', (req, res) => {
  const id = req.operator.id;
  const bal = wallet.balance(id);
  const wds = db.prepare('SELECT * FROM withdrawals WHERE operator_id=? ORDER BY id DESC LIMIT 50').all(id);
  const led = db.prepare('SELECT * FROM ledger WHERE operator_id=? ORDER BY id DESC LIMIT 100').all(id);
  const opts = (list) => list.map((x) => `<option>${esc(x)}</option>`).join('');
  res.send(page(req, 'Wallet', `<div class="grid"><div class="stat hl">Salio linaloweza kutolewa<b>${money(bal)}</b></div></div>
<section><h3>Omba kutoa pesa</h3>
<form method="POST" action="/dashboard/wallet/withdraw">
<p><label><input type="radio" name="method" value="mobile" checked onchange="sw()"> Simu (Mobile money)</label>
<label><input type="radio" name="method" value="bank" onchange="sw()"> Benki</label></p>
<p><select name="provider" id="pm">${opts(wallet.NETWORKS)}</select><select name="provider" id="pb" disabled hidden>${opts(wallet.BANKS)}</select>
<input name="account_number" id="acc" placeholder="Namba ya simu" required>
<input name="account_name" placeholder="Jina la mwenye akaunti" required></p>
<p><input name="amount" type="number" min="${config.wallet.minWithdrawal}" max="${Math.max(0, bal - config.wallet.withdrawalFee)}" placeholder="Kiasi" required>
<button>Tuma ombi</button></p>
<p class="muted">Kiwango cha chini ${money(config.wallet.minWithdrawal)}${config.wallet.withdrawalFee ? ` · ada ya kutoa ${money(config.wallet.withdrawalFee)}` : ''}.
Pesa zinazuiliwa mara moja; ombi likikataliwa zinarudi kwenye salio.</p></form>
<script>function sw(){const b=document.querySelector('[name=method]:checked').value==='bank';
pm.hidden=pm.disabled=b;pb.hidden=pb.disabled=!b;acc.placeholder=b?'Namba ya akaunti ya benki':'Namba ya simu'}</script></section>
<section><h3>Maombi yangu</h3>${table(['#', 'Tarehe', 'Kiasi', 'Kwenda', 'Hali', 'Reference / Maelezo'], wds.map((w) => `<tr><td>${w.id}</td><td>${esc(w.created_at)}</td>
<td>${money(w.amount)}</td><td>${esc(w.provider)} ${esc(w.account_number)}<br><span class="muted">${esc(w.account_name)}</span></td>
<td class="${statusClass(w.status)}">${esc(w.status)}</td><td>${esc(w.payout_ref || '')} ${esc(w.admin_note || '')}</td></tr>`))}</section>
<section><h3>Taarifa ya miamala</h3>${table(['Tarehe', 'Aina', 'Kiasi', 'Maelezo'], led.map((l) => `<tr><td>${esc(l.created_at)}</td><td>${esc(l.type)}</td>
<td class="${l.amount < 0 ? 'bad' : 'ok'}">${l.amount > 0 ? '+' : ''}${money(l.amount)}</td><td>${esc(l.note || '')}</td></tr>`))}</section>`));
});

r.post('/dashboard/wallet/withdraw', (req, res) => {
  try {
    const id = wallet.requestWithdrawal(req.operator.id, {
      amount: req.body.amount, method: req.body.method, provider: req.body.provider,
      accountNumber: req.body.account_number, accountName: req.body.account_name,
    });
    back(res, '/dashboard/wallet', 'msg', `Ombi #${id} limetumwa. Utajulishwa likishalipwa.`);
  } catch (e) { back(res, '/dashboard/wallet', 'err', e.message); }
});

// ---- Routers
const sampleConfig = {
  mikrotik: { host: 'https://192.168.88.1', user: 'api-user', pass: 'siri', profile: 'default', insecure: true },
  omada: { controller: 'https://192.168.0.2:8043', operator: 'hotspot-operator', password: 'siri', insecure: true },
  ruijie: { loginUrl: 'http://192.168.110.1/portal/login', userField: 'username', passField: 'password', method: 'POST' },
};
const ownRouter = (req) => { const x = routers.load(req.params.id); return x && x.operator_id === req.operator.id ? x : null; };

r.get('/dashboard/routers', (req, res) => {
  const rows = db.prepare('SELECT * FROM routers WHERE operator_id=? ORDER BY id').all(req.operator.id);
  res.send(page(req, 'Routers', `<section><form method="POST">
<input name="name" placeholder="Jina (mf. Tawi la Kariakoo)" required>
<select name="vendor" id="vendor"><option>mikrotik</option><option>omada</option><option>ruijie</option></select>
<select name="mode"><option value="api">api</option><option value="radius">radius</option></select><br><br>
<textarea name="config" id="cfg" rows="7" cols="70">${esc(JSON.stringify(sampleConfig.mikrotik, null, 2))}</textarea><br><button>Ongeza Router</button></form>
<script>const s=${JSON.stringify(sampleConfig)};vendor.onchange=()=>cfg.value=JSON.stringify(s[vendor.value],null,2)</script></section>
<section>${table(['ID', 'Jina', 'Aina', 'Mode', 'Portal URL', ''], rows.map((x) => `<tr><td>${x.id}</td><td>${esc(x.name)}</td><td>${x.vendor}</td><td>${x.mode}</td>
<td><code>${esc(config.publicUrl)}/portal/${x.id}</code></td><td>
<form class="inline" method="POST" action="/dashboard/routers/${x.id}/test"><button>Jaribu</button></form>
<form class="inline" method="POST" action="/dashboard/routers/${x.id}/delete" onsubmit="return confirm('Futa?')"><button class="danger">Futa</button></form></td></tr>`))}</section>`));
});
r.post('/dashboard/routers', (req, res) => {
  let cfg; try { cfg = JSON.parse(req.body.config || '{}'); } catch { return back(res, '/dashboard/routers', 'err', 'Config si JSON sahihi'); }
  if (!routers.adapters[req.body.vendor]) return back(res, '/dashboard/routers', 'err', 'Aina ya router si sahihi');
  db.prepare('INSERT INTO routers (operator_id, name, vendor, mode, config) VALUES (?,?,?,?,?)')
    .run(req.operator.id, req.body.name, req.body.vendor, req.body.mode === 'radius' ? 'radius' : 'api', JSON.stringify(cfg));
  res.redirect('/dashboard/routers');
});
r.post('/dashboard/routers/:id/test', async (req, res) => {
  const x = ownRouter(req);
  if (!x) return res.status(404).send('Haipo');
  try { back(res, '/dashboard/routers', 'msg', '✅ ' + await x.adapter.test(x)); } catch (e) { back(res, '/dashboard/routers', 'err', '❌ ' + e.message); }
});
r.post('/dashboard/routers/:id/delete', (req, res) => {
  db.prepare('DELETE FROM routers WHERE id=? AND operator_id=?').run(Number(req.params.id), req.operator.id);
  res.redirect('/dashboard/routers');
});

// ---- Vifurushi
r.get('/dashboard/packages', (req, res) => {
  const rows = db.prepare('SELECT * FROM packages WHERE operator_id=? ORDER BY active DESC, price').all(req.operator.id);
  res.send(page(req, 'Vifurushi', `<section><form method="POST">
<input name="name" placeholder="Jina (mf. Saa 24)" required> <input name="price" type="number" min="100" placeholder="Bei" required>
<input name="duration_minutes" type="number" min="1" placeholder="Muda (dakika)" required> <input name="data_mb" type="number" placeholder="Data MB (hiari)">
<input name="rate_limit" placeholder="Kasi mf. 2M/2M (hiari)"> <button>Ongeza</button></form></section>
<section>${table(['Jina', 'Bei', 'Dakika', 'Data MB', 'Kasi', 'Hali', ''], rows.map((p) => `<tr><td>${esc(p.name)}</td><td>${money(p.price)}</td>
<td>${p.duration_minutes}</td><td>${p.data_mb ?? '∞'}</td><td>${esc(p.rate_limit || '')}</td><td>${p.active ? 'Hai' : 'Imezimwa'}</td>
<td><form class="inline" method="POST" action="/dashboard/packages/${p.id}/toggle"><button>${p.active ? 'Zima' : 'Washa'}</button></form></td></tr>`))}</section>`));
});
r.post('/dashboard/packages', (req, res) => {
  const b = req.body;
  const price = Math.floor(Number(b.price)); const mins = Math.floor(Number(b.duration_minutes));
  if (!(price >= 100) || !(mins >= 1)) return back(res, '/dashboard/packages', 'err', 'Bei au muda si sahihi');
  db.prepare('INSERT INTO packages (operator_id, name, price, duration_minutes, data_mb, rate_limit) VALUES (?,?,?,?,?,?)')
    .run(req.operator.id, b.name, price, mins, b.data_mb ? Number(b.data_mb) : null, b.rate_limit || null);
  res.redirect('/dashboard/packages');
});
r.post('/dashboard/packages/:id/toggle', (req, res) => {
  db.prepare('UPDATE packages SET active = 1 - active WHERE id=? AND operator_id=?').run(Number(req.params.id), req.operator.id);
  res.redirect('/dashboard/packages');
});

// ---- Vocha (za kuuza kwa mkono/cash - hazipiti kwenye wallet)
r.get('/dashboard/vouchers', (req, res) => {
  const id = req.operator.id;
  const pkgs = db.prepare('SELECT * FROM packages WHERE active=1 AND operator_id=?').all(id);
  const status = ['unused', 'active', 'expired'].includes(req.query.status) ? req.query.status : null;
  const rows = db.prepare(`SELECT v.*, p.name pkg FROM vouchers v JOIN packages p ON p.id=v.package_id
    WHERE v.operator_id=? ${status ? 'AND v.status=?' : ''} ORDER BY v.created_at DESC LIMIT 300`).all(id, ...(status ? [status] : []));
  res.send(page(req, 'Vocha', `<section><form method="POST"><select name="package_id">${pkgs.map((p) => `<option value="${p.id}">${esc(p.name)} - ${money(p.price)}</option>`).join('')}</select>
<input name="count" type="number" value="10" min="1" max="500"> <button>Tengeneza vocha</button></form>
<p class="muted">Vocha hizi ni za kuuza kwa cash; pesa zake hazipiti kwenye wallet.</p>
<p>Chuja: <a href="?">Zote</a> · <a href="?status=unused">Hazijatumika</a> · <a href="?status=active">Hai</a> · <a href="?status=expired">Zimeisha</a></p></section>
<section>${table(['Code', 'Kifurushi', 'Hali', 'Chanzo', 'MAC', 'Ilianza', 'Inaisha', 'Data'], rows.map((v) => `<tr><td><code>${v.code}</code></td><td>${esc(v.pkg)}</td>
<td>${v.status}</td><td>${v.source}</td><td>${esc(v.mac || '')}</td><td>${esc(v.activated_at || '')}</td><td>${esc(v.expires_at || '')}</td>
<td>${(v.bytes_used / 1048576).toFixed(1)} MB</td></tr>`))}</section>`));
});
r.post('/dashboard/vouchers', (req, res) => {
  const pkg = db.prepare('SELECT id FROM packages WHERE id=? AND operator_id=?').get(Number(req.body.package_id), req.operator.id);
  if (!pkg) return back(res, '/dashboard/vouchers', 'err', 'Kifurushi hakipo');
  const n = Math.min(500, Math.max(1, Number(req.body.count) || 1));
  for (let i = 0; i < n; i++) vouchers.create(pkg.id, 'manual', req.operator.id);
  res.redirect('/dashboard/vouchers?status=unused');
});

// ---- Malipo
r.get('/dashboard/payments', (req, res) => {
  const rows = db.prepare('SELECT p.*, k.name pkg FROM payments p JOIN packages k ON k.id=p.package_id WHERE p.operator_id=? ORDER BY p.id DESC LIMIT 300').all(req.operator.id);
  res.send(page(req, 'Malipo', `<section>${table(['Ref', 'Simu', 'Kifurushi', 'Bei', 'Ada', 'Unapata', 'Hali', 'Vocha', 'Muda'], rows.map((p) => `<tr>
<td>${esc(p.reference)}</td><td>${esc(p.phone)}</td><td>${esc(p.pkg)}</td><td>${money(p.amount)}</td><td>${p.fee !== null ? money(p.fee) : ''}</td>
<td>${p.net !== null ? money(p.net) : ''}</td><td class="${statusClass(p.status)}">${esc(p.status)}</td><td><code>${esc(p.voucher_code || '')}</code></td><td>${esc(p.created_at)}</td></tr>`))}</section>`));
});

module.exports = r;
