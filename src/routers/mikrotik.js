// MikroTik Hotspot
// Njia mbili:
//  - mode "api":    tunaunda hotspot user kupitia RouterOS v7 REST API (/rest/ip/hotspot/user), kisha tunamwingiza mteja.
//  - mode "radius": MikroTik inauliza seva yetu ya RADIUS; tunatuma tu username/password kwenye login ya hotspot.
// Router config: { host: "https://192.168.88.1", user, pass, profile: "default", insecure: true }
const { request } = require('./http');
const { autoSubmitForm } = require('./common');

function parsePortalParams(q) {
  // login.html ya MikroTik inatuma: mac, ip, link-login-only, link-orig
  return {
    mac: q.mac, ip: q.ip,
    loginUrl: q['link-login-only'] || q.loginUrl,
    dst: q['link-orig'] || q.dst || '',
  };
}

function api(router, path, opts = {}) {
  const c = router.config;
  const auth = 'Basic ' + Buffer.from(`${c.user}:${c.pass}`).toString('base64');
  return request(`${c.host.replace(/\/$/, '')}/rest${path}`, { ...opts, insecure: c.insecure !== false, headers: { Authorization: auth } });
}

async function authorize(router, { voucher, secondsLeft, ctx }) {
  if (router.mode === 'api') {
    const existing = await api(router, `/ip/hotspot/user?name=${encodeURIComponent(voucher.code)}`);
    if (existing.status >= 400) throw new Error(`MikroTik API error ${existing.status}: ${existing.text}`);
    const body = {
      name: voucher.code,
      password: voucher.code,
      profile: router.config.profile || 'default',
      'limit-uptime': `${secondsLeft}s`,
      comment: `wifi-billing expires ${voucher.expires_at}`,
    };
    if (voucher.data_mb) body['limit-bytes-total'] = String(voucher.data_mb * 1024 * 1024);
    if (voucher.mac) body['mac-address'] = voucher.mac;
    const res = existing.json && existing.json.length
      ? await api(router, `/ip/hotspot/user/${existing.json[0]['.id']}`, { method: 'PATCH', body: { 'limit-uptime': body['limit-uptime'] } })
      : await api(router, '/ip/hotspot/user', { method: 'PUT', body });
    if (res.status >= 400) throw new Error(`MikroTik API error ${res.status}: ${res.text}`);
  }
  if (!ctx.loginUrl) throw new Error('Hakuna link-login-only kutoka MikroTik (angalia login.html)');
  return { html: autoSubmitForm(ctx.loginUrl, { username: voucher.code, password: voucher.code, dst: ctx.dst || '', popup: 'true' }) };
}

// Muda ukiisha: futa user na mtoe kwenye active
async function expire(router, voucher) {
  if (router.mode !== 'api') return; // radius: Session-Timeout inashughulikia
  const active = await api(router, `/ip/hotspot/active?user=${encodeURIComponent(voucher.code)}`);
  for (const a of active.json || []) await api(router, `/ip/hotspot/active/${a['.id']}`, { method: 'DELETE' });
  const users = await api(router, `/ip/hotspot/user?name=${encodeURIComponent(voucher.code)}`);
  for (const u of users.json || []) await api(router, `/ip/hotspot/user/${u['.id']}`, { method: 'DELETE' });
}

async function test(router) {
  const r = await api(router, '/system/resource');
  if (r.status >= 400) throw new Error(`HTTP ${r.status}: ${r.text}`);
  return `RouterOS ${r.json.version} (${r.json['board-name']})`;
}

module.exports = { parsePortalParams, authorize, expire, test };
