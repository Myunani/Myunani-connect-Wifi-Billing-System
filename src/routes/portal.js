// Captive portal ya wateja: chagua kifurushi -> lipa kwa simu -> unganishwa. Au weka vocha.
const express = require('express');
const config = require('../config');
const db = require('../db');
const vouchers = require('../vouchers');
const payments = require('../payments');
const routers = require('../routers');
const { esc } = require('../routers/common');

const r = express.Router();

const encCtx = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const decCtx = (s) => { try { return JSON.parse(Buffer.from(String(s || ''), 'base64url').toString()); } catch { return {}; } };

function fmtDuration(min) {
  if (min % 43200 === 0) return `Mwezi ${min / 43200}`;
  if (min % 10080 === 0) return `Wiki ${min / 10080}`;
  if (min % 1440 === 0) return `Siku ${min / 1440}`;
  if (min % 60 === 0) return `Saa ${min / 60}`;
  return `Dakika ${min}`;
}

// URL ya portal kwa kila router: /portal/<routerId>
r.get('/portal/:routerId', (req, res) => {
  const router = routers.load(req.params.routerId);
  if (!router) return res.status(404).send('Router haijasajiliwa');
  const ctx = router.adapter.parsePortalParams(req.query, router);
  const pkgs = db.prepare('SELECT * FROM packages WHERE active=1 AND operator_id=? ORDER BY price').all(router.operator_id);
  res.send(page(router, pkgs, encCtx(ctx), req.query.error));
});

r.post('/portal/:routerId/pay', async (req, res) => {
  try {
    const out = await payments.start({ phone: req.body.phone, network: req.body.network, packageId: req.body.packageId, routerId: Number(req.params.routerId), ctx: decCtx(req.body.ctx) });
    res.json({ ok: true, reference: out.reference, message: out.message });
  } catch (e) { res.status(400).json({ ok: false, error: e.message }); }
});

r.get('/portal/status/:reference', (req, res) => {
  const p = db.prepare('SELECT status, voucher_code FROM payments WHERE reference=?').get(req.params.reference);
  if (!p) return res.status(404).json({ ok: false });
  res.json({ ok: true, status: p.status, code: p.status === 'paid' ? p.voucher_code : undefined });
});

r.post('/portal/:routerId/connect', async (req, res) => {
  const router = routers.load(req.params.routerId);
  if (!router) return res.status(404).send('Router haijasajiliwa');
  const ctx = decCtx(req.body.ctx);
  const back = (msg) => res.redirect(`/portal/${router.id}?error=${encodeURIComponent(msg)}`);
  const act = vouchers.activate(req.body.code, { mac: ctx.mac, routerId: router.id, operatorId: router.operator_id });
  if (!act.ok) return back(act.error);
  try {
    const out = await router.adapter.authorize(router, { voucher: act.voucher, secondsLeft: act.secondsLeft, ctx });
    if (out.html) return res.send(out.html);
    return res.send(successPage(act.voucher, out.redirect));
  } catch (e) {
    console.error('[authorize]', router.vendor, e.message);
    return back('Imeshindwa kukuunganisha, jaribu tena. Vocha yako: ' + act.voucher.code);
  }
});

function successPage(v, redirect) {
  return `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Umeunganishwa</title>
${redirect ? `<meta http-equiv="refresh" content="3;url=${esc(redirect)}">` : ''}${style()}</head><body><div class="card">
<h2>✅ Umeunganishwa!</h2><p>Kifurushi: <b>${esc(v.package_name)}</b></p>
<p>Kinaisha: <b>${esc(new Date(v.expires_at).toLocaleString('sw-TZ'))}</b></p>
<p>Vocha yako: <code>${esc(v.code)}</code> (ihifadhi ukihitaji kuunganisha tena)</p></div></body></html>`;
}

function style() {
  return `<style>body{font-family:system-ui,sans-serif;background:#0f172a;color:#0f172a;margin:0;padding:16px}
.card{background:#fff;max-width:420px;margin:16px auto;border-radius:14px;padding:20px}
h1,h2{margin:0 0 12px}.pkg{display:flex;justify-content:space-between;align-items:center;border:2px solid #e2e8f0;border-radius:10px;padding:12px;margin:8px 0;cursor:pointer}
.pkg input{margin-right:10px}.pkg:has(input:checked){border-color:#2563eb;background:#eff6ff}
input[type=tel],input[type=text]{width:100%;box-sizing:border-box;padding:12px;border:1px solid #cbd5e1;border-radius:8px;font-size:16px;margin:8px 0}
button{width:100%;padding:13px;border:0;border-radius:8px;background:#2563eb;color:#fff;font-size:16px;font-weight:600}
.err{background:#fee2e2;color:#991b1b;padding:10px;border-radius:8px}.muted{color:#64748b;font-size:14px}code{font-size:18px;font-weight:700}</style>`;
}

function page(router, pkgs, ctx, error) {
  const items = pkgs.map((p, i) => `<label class="pkg"><span><input type="radio" name="packageId" value="${p.id}" ${i === 0 ? 'checked' : ''}>
<b>${esc(p.name)}</b><br><span class="muted">${fmtDuration(p.duration_minutes)}${p.data_mb ? ` · ${p.data_mb >= 1024 ? p.data_mb / 1024 + 'GB' : p.data_mb + 'MB'}` : ' · Bila kikomo'}</span></span>
<b>${config.currency} ${p.price.toLocaleString()}</b></label>`).join('');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(router.business_name || config.businessName)}</title>${style()}</head><body>
<div class="card"><h1>${esc(router.business_name || config.businessName)}</h1>
${error ? `<p class="err">${esc(error)}</p>` : ''}
<form id="pay">${items}
<input type="tel" name="phone" placeholder="Namba ya simu (mf. 0712345678)" required>
<select name="network" style="width:100%;padding:12px;border:1px solid #cbd5e1;border-radius:8px;font-size:16px;margin-bottom:8px">
<option value="">Mtandao: tambua wenyewe</option><option value="Mpesa">M-Pesa (Vodacom)</option><option value="Tigo">Mixx by Yas (Tigo Pesa)</option>
<option value="Airtel">Airtel Money</option><option value="Halopesa">HaloPesa</option><option value="Azampesa">AzamPesa</option></select>
<input type="hidden" name="ctx" value="${ctx}"><button>Lipa na Unganishwa</button></form>
<p id="msg" class="muted"></p></div>
<div class="card"><h2>Una vocha?</h2>
<form id="connect" method="POST" action="/portal/${router.id}/connect">
<input type="text" name="code" placeholder="Weka namba ya vocha" autocapitalize="characters" required>
<input type="hidden" name="ctx" value="${ctx}"><button>Unganisha</button></form></div>
<script>
const msg = document.getElementById('msg');
document.getElementById('pay').onsubmit = async (e) => {
  e.preventDefault();
  const btn = e.target.querySelector('button'); btn.disabled = true;
  msg.textContent = 'Inatuma ombi la malipo...';
  const body = new URLSearchParams(new FormData(e.target));
  const r = await fetch('/portal/${router.id}/pay', { method: 'POST', body }).then(r => r.json()).catch(() => ({ ok: false, error: 'Mtandao' }));
  if (!r.ok) { msg.textContent = 'Hitilafu: ' + r.error; btn.disabled = false; return; }
  msg.textContent = r.message || 'Thibitisha malipo kwenye simu yako...';
  const started = Date.now();
  const poll = async () => {
    const s = await fetch('/portal/status/' + r.reference).then(r => r.json()).catch(() => ({}));
    if (s.status === 'paid') {
      msg.innerHTML = 'Malipo yamepokelewa! Vocha yako: <code>' + s.code + '</code>. Inakuunganisha...';
      const f = document.getElementById('connect'); f.code.value = s.code; setTimeout(() => f.submit(), 1500); return;
    }
    if (s.status === 'failed') { msg.textContent = 'Malipo hayakufanikiwa. Jaribu tena.'; btn.disabled = false; return; }
    if (Date.now() - started > 180000) { msg.textContent = 'Muda umeisha. Kama umelipa, wasiliana nasi na namba ya kumbukumbu ' + r.reference; btn.disabled = false; return; }
    setTimeout(poll, 3000);
  };
  poll();
};
</script></body></html>`;
}

module.exports = r;
