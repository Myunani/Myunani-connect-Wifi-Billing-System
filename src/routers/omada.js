// TP-Link Omada - External Portal Server (Controller v5.x, OC200/OC300, Software Controller)
// Omada inamtuma mteja kwenye portal yetu na: clientMac, apMac, ssidName, radioId, site, redirectUrl (EAP)
// au clientMac, gatewayMac, vid, site, redirectUrl (Gateway). Tunamruhusu kupitia hotspot API:
//   GET  /api/info                                  -> omadacId
//   POST /{omadacId}/api/v2/hotspot/login           -> token (+ cookie)
//   POST /{omadacId}/api/v2/hotspot/extPortal/auth  (Csrf-Token header)
// Router config: { controller: "https://10.0.0.2:8043", operator: "hotspot-operator", password, insecure: true }
const { request } = require('./http');

function parsePortalParams(q) {
  return {
    mac: q.clientMac, ip: q.clientIp,
    apMac: q.apMac, gatewayMac: q.gatewayMac, vid: q.vid,
    ssidName: q.ssidName, radioId: q.radioId, site: q.site,
    redirectUrl: q.redirectUrl,
  };
}

async function session(router) {
  const c = router.config;
  const base = c.controller.replace(/\/$/, '');
  const insecure = c.insecure !== false;
  const cookies = new Map();
  let omadacId = c.omadacId;
  if (!omadacId) {
    const info = await request(`${base}/api/info`, { insecure, cookies });
    omadacId = info.json && info.json.result && info.json.result.omadacId;
    if (!omadacId) throw new Error(`Omada: imeshindwa kupata omadacId (${info.status})`);
  }
  const login = await request(`${base}/${omadacId}/api/v2/hotspot/login`, {
    method: 'POST', insecure, cookies, body: { name: c.operator, password: c.password },
  });
  if (!login.json || login.json.errorCode !== 0) throw new Error(`Omada login imeshindwa: ${login.text}`);
  return { base, omadacId, insecure, cookies, token: login.json.result.token };
}

async function authorize(router, { secondsLeft, ctx }) {
  const s = await session(router);
  const body = { clientMac: ctx.mac, site: ctx.site, time: secondsLeft * 1000000, authType: 4 }; // time = microseconds
  if (ctx.gatewayMac) Object.assign(body, { gatewayMac: ctx.gatewayMac, vid: ctx.vid });
  else Object.assign(body, { apMac: ctx.apMac, ssidName: ctx.ssidName, radioId: ctx.radioId });
  const res = await request(`${s.base}/${s.omadacId}/api/v2/hotspot/extPortal/auth`, {
    method: 'POST', insecure: s.insecure, cookies: s.cookies, headers: { 'Csrf-Token': s.token }, body,
  });
  if (!res.json || res.json.errorCode !== 0) throw new Error(`Omada auth imeshindwa: ${res.text}`);
  return { redirect: ctx.redirectUrl || null };
}

async function expire() { /* Omada inamtoa mteja yenyewe baada ya muda (time) */ }

async function test(router) { const s = await session(router); return `Omada controller OK (omadacId ${s.omadacId})`; }

module.exports = { parsePortalParams, authorize, expire, test };
