// Dashibodi ya msimamizi (Basic Auth): takwimu, vifurushi, routers, vocha, malipo
const express = require('express');
const crypto = require('crypto');
const config = require('../config');
const db = require('../db');
const vouchers = require('../vouchers');
const payments = require('../payments');
const routers = require('../routers');
const { esc } = require('../routers/common');

const r = express.Router();

const safeEq = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
r.use('/admin', (req, res, next) => {
  const [u, p] = Buffer.from((req.headers.authorization || '').replace(/^Basic /, ''), 'base64').toString().split(':');
  if (safeEq(u || '', config.admin.user) && safeEq(p || '', config.admin.pass)) return next();
  res.set('WWW-Authenticate', 'Basic realm="WiFi Billing Admin"').status(401).send('Ingia kwanza');
});

const layout = (title, body) => `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · Admin</title><style>
body{font-family:system-ui,sans-serif;margin:0;background:#f1f5f9;color:#0f172a}nav{background:#0f172a;padding:12px 20px}
nav a{color:#cbd5e1;margin-right:16px;text-decoration:none}nav a:hover{color:#fff}main{padding:20px;max-width:1200px;margin:auto}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px}.stat{background:#fff;border-radius:10px;padding:16px}
.stat b{display:block;font-size:26px}section{background:#fff;border-radius:10px;padding:16px;margin:16px 0;overflow-x:auto}
table{border-collapse:collapse;width:100%;font-size:14px}td,th{border-bottom:1px solid #e2e8f0;padding:6px 8px;text-align:left}
input,select,textarea{padding:6px;border:1px solid #cbd5e1;border-radius:6px}button{padding:7px 12px;border:0;border-radius:6px;background:#2563eb;color:#fff;cursor:pointer}
button.danger{background:#dc2626}form.inline{display:inline}.ok{color:#15803d}.bad{color:#b91c1c}code{font-weight:600}
</style></head><body><nav><a href="/admin">Dashibodi</a><a href="/admin/packages">Vifurushi</a><a href="/admin/routers">Routers</a>
<a href="/admin/vouchers">Vocha</a><a href="/admin/payments">Malipo</a></nav><main><h1>${esc(title)}</h1>${body}</main></body></html>`;

const money = (n) => `${config.currency} ${Number(n || 0).toLocaleString()}`;
const table = (cols, rows) => `<table><tr>${cols.map((c) => `<th>${c}</th>`).join('')}</tr>${rows.join('')}</table>`;

r.get('/admin', (req, res) => {
  const q = (sql) => db.prepare(sql).get();
  const today = q("SELECT COALESCE(SUM(amount),0) s, COUNT(*) n FROM payments WHERE status='paid' AND date(paid_at)=date('now')");
  const month = q("SELECT COALESCE(SUM(amount),0) s FROM payments WHERE status='paid' AND strftime('%Y-%m',paid_at)=strftime('%Y-%m','now')");
  const total = q("SELECT COALESCE(SUM(amount),0) s FROM payments WHERE status='paid'");
  const active = q("SELECT COUNT(*) n FROM vouchers WHERE status='active'");
  const unused = q("SELECT COUNT(*) n FROM vouchers WHERE status='unused'");
  const recent = db.prepare(`SELECT p.*, k.name pkg FROM payments p JOIN packages k ON k.id=p.package_id ORDER BY p.id DESC LIMIT 10`).all();
  res.send(layout('Dashibodi', `<div class="grid">
<div class="stat">Mapato leo<b>${money(today.s)}</b>${today.n} malipo</div>
<div class="stat">Mwezi huu<b>${money(month.s)}</b></div><div class="stat">Jumla<b>${money(total.s)}</b></div>
<div class="stat">Watumiaji hai<b>${active.n}</b></div><div class="stat">Vocha ambazo hazijatumika<b>${unused.n}</b></div></div>
<section><h3>Malipo ya karibuni</h3>${paymentsTable(recent)}</section>`));
});

function paymentsTable(rows) {
  return table(['Ref', 'Simu', 'Kifurushi', 'Kiasi', 'Hali', 'Vocha', 'Muda'], rows.map((p) => `<tr><td>${esc(p.reference)}</td><td>${esc(p.phone)}</td>
<td>${esc(p.pkg)}</td><td>${money(p.amount)}</td><td class="${p.status === 'paid' ? 'ok' : p.status === 'failed' ? 'bad' : ''}">${esc(p.status)}</td>
<td><code>${esc(p.voucher_code || '')}</code></td><td>${esc(p.created_at)}</td></tr>`));
}

// ---- Vifurushi
r.get('/admin/packages', (req, res) => {
  const rows = db.prepare('SELECT * FROM packages ORDER BY active DESC, price').all();
  res.send(layout('Vifurushi', `<section><form method="POST">
<input name="name" placeholder="Jina (mf. Saa 24)" required> <input name="price" type="number" placeholder="Bei" required>
<input name="duration_minutes" type="number" placeholder="Muda (dakika)" required> <input name="data_mb" type="number" placeholder="Data MB (hiari)">
<input name="rate_limit" placeholder="Kasi mf. 2M/2M (hiari)"> <button>Ongeza</button></form></section>
<section>${table(['Jina', 'Bei', 'Dakika', 'Data MB', 'Kasi', 'Hali', ''], rows.map((p) => `<tr><td>${esc(p.name)}</td><td>${money(p.price)}</td>
<td>${p.duration_minutes}</td><td>${p.data_mb ?? '∞'}</td><td>${esc(p.rate_limit || '')}</td><td>${p.active ? 'Hai' : 'Imezimwa'}</td>
<td><form class="inline" method="POST" action="/admin/packages/${p.id}/toggle"><button>${p.active ? 'Zima' : 'Washa'}</button></form></td></tr>`))}</section>`));
});
r.post('/admin/packages', (req, res) => {
  const b = req.body;
  db.prepare('INSERT INTO packages (name, price, duration_minutes, data_mb, rate_limit) VALUES (?,?,?,?,?)')
    .run(b.name, Number(b.price), Number(b.duration_minutes), b.data_mb ? Number(b.data_mb) : null, b.rate_limit || null);
  res.redirect('/admin/packages');
});
r.post('/admin/packages/:id/toggle', (req, res) => {
  db.prepare('UPDATE packages SET active = 1 - active WHERE id=?').run(Number(req.params.id));
  res.redirect('/admin/packages');
});

// ---- Routers
const sampleConfig = {
  mikrotik: { host: 'https://192.168.88.1', user: 'api-user', pass: 'siri', profile: 'default', insecure: true },
  omada: { controller: 'https://192.168.0.2:8043', operator: 'hotspot-operator', password: 'siri', insecure: true },
  ruijie: { loginUrl: 'http://192.168.110.1/portal/login', userField: 'username', passField: 'password', method: 'POST' },
};
r.get('/admin/routers', (req, res) => {
  const rows = db.prepare('SELECT * FROM routers ORDER BY id').all();
  res.send(layout('Routers', `<section><form method="POST">
<input name="name" placeholder="Jina (mf. Tawi la Kariakoo)" required>
<select name="vendor" id="vendor"><option>mikrotik</option><option>omada</option><option>ruijie</option></select>
<select name="mode"><option value="api">api</option><option value="radius">radius</option></select><br><br>
<textarea name="config" id="cfg" rows="7" cols="70">${esc(JSON.stringify(sampleConfig.mikrotik, null, 2))}</textarea><br><button>Ongeza Router</button></form>
<script>const s=${JSON.stringify(sampleConfig)};vendor.onchange=()=>cfg.value=JSON.stringify(s[vendor.value],null,2)</script>
<p>${req.query.msg ? esc(req.query.msg) : ''}</p></section>
<section>${table(['ID', 'Jina', 'Aina', 'Mode', 'Portal URL', ''], rows.map((x) => `<tr><td>${x.id}</td><td>${esc(x.name)}</td><td>${x.vendor}</td><td>${x.mode}</td>
<td><code>${esc(config.publicUrl)}/portal/${x.id}</code></td><td>
<form class="inline" method="POST" action="/admin/routers/${x.id}/test"><button>Jaribu</button></form>
<form class="inline" method="POST" action="/admin/routers/${x.id}/delete" onsubmit="return confirm('Futa?')"><button class="danger">Futa</button></form></td></tr>`))}</section>`));
});
r.post('/admin/routers', (req, res) => {
  let cfg; try { cfg = JSON.parse(req.body.config || '{}'); } catch { return res.redirect('/admin/routers?msg=' + encodeURIComponent('Config si JSON sahihi')); }
  db.prepare('INSERT INTO routers (name, vendor, mode, config) VALUES (?,?,?,?)').run(req.body.name, req.body.vendor, req.body.mode || 'api', JSON.stringify(cfg));
  res.redirect('/admin/routers');
});
r.post('/admin/routers/:id/test', async (req, res) => {
  const x = routers.load(req.params.id);
  let msg; try { msg = '✅ ' + await x.adapter.test(x); } catch (e) { msg = '❌ ' + e.message; }
  res.redirect('/admin/routers?msg=' + encodeURIComponent(msg));
});
r.post('/admin/routers/:id/delete', (req, res) => {
  db.prepare('DELETE FROM routers WHERE id=?').run(Number(req.params.id));
  res.redirect('/admin/routers');
});

// ---- Vocha
r.get('/admin/vouchers', (req, res) => {
  const pkgs = db.prepare('SELECT * FROM packages WHERE active=1').all();
  const status = ['unused', 'active', 'expired'].includes(req.query.status) ? req.query.status : null;
  const rows = db.prepare(`SELECT v.*, p.name pkg FROM vouchers v JOIN packages p ON p.id=v.package_id ${status ? 'WHERE v.status=?' : ''} ORDER BY v.created_at DESC LIMIT 300`).all(...(status ? [status] : []));
  res.send(layout('Vocha', `<section><form method="POST"><select name="package_id">${pkgs.map((p) => `<option value="${p.id}">${esc(p.name)} - ${money(p.price)}</option>`).join('')}</select>
<input name="count" type="number" value="10" min="1" max="500"> <button>Tengeneza vocha</button></form>
<p>Chuja: <a href="?">Zote</a> · <a href="?status=unused">Hazijatumika</a> · <a href="?status=active">Hai</a> · <a href="?status=expired">Zimeisha</a></p></section>
<section>${table(['Code', 'Kifurushi', 'Hali', 'Chanzo', 'MAC', 'Ilianza', 'Inaisha', 'Data iliyotumika'], rows.map((v) => `<tr><td><code>${v.code}</code></td><td>${esc(v.pkg)}</td>
<td>${v.status}</td><td>${v.source}</td><td>${esc(v.mac || '')}</td><td>${esc(v.activated_at || '')}</td><td>${esc(v.expires_at || '')}</td>
<td>${(v.bytes_used / 1048576).toFixed(1)} MB</td></tr>`))}</section>`));
});
r.post('/admin/vouchers', (req, res) => {
  const n = Math.min(500, Math.max(1, Number(req.body.count) || 1));
  for (let i = 0; i < n; i++) vouchers.create(Number(req.body.package_id), 'manual');
  res.redirect('/admin/vouchers?status=unused');
});

// ---- Malipo
r.get('/admin/payments', (req, res) => {
  const rows = db.prepare('SELECT p.*, k.name pkg FROM payments p JOIN packages k ON k.id=p.package_id ORDER BY p.id DESC LIMIT 300').all();
  res.send(layout('Malipo', `<section>${paymentsTable(rows)}</section>`));
});

module.exports = r;
