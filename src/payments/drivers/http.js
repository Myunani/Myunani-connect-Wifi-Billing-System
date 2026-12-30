// Gateway yoyote ya REST bila kuandika code: kila kitu kinapangwa kwenye config (JSON) ya gateway.
// Placeholders kwenye url/headers/body: {{reference}} {{amount}} {{phone}} (255...) {{phone_local}} (0...)
//   {{network}} {{currency}} {{callback_url}} {{provider_ref}} {{token}}
// Njia za JSON (paths) zinaandikwa kwa nukta, mf. "data.transaction.id".
//
// Mfano wa config:
// {
//   "auth": { "type": "oauth", "tokenUrl": "https://api.gateway.co.tz/token", "tokenBody": {"client_id":"env:GW_ID","client_secret":"env:GW_SECRET"}, "tokenPath": "access_token" },
//   "initiate": { "method": "POST", "url": "https://api.gateway.co.tz/v1/ussd-push",
//                 "headers": { "Authorization": "Bearer {{token}}" },
//                 "body": { "phone": "{{phone}}", "amount": "{{amount}}", "order_id": "{{reference}}", "callback": "{{callback_url}}" },
//                 "okPath": "status", "okValues": ["SUCCESS", "PENDING"], "refPath": "data.id", "messagePath": "message" },
//   "callback": { "referencePath": "order_id", "statusPath": "status", "successValues": ["SUCCESS","COMPLETED"],
//                 "failureValues": ["FAILED","CANCELLED"], "amountPath": "amount", "receiptPath": "transaction_id" },
//   "status":   { "method": "GET", "url": "https://api.gateway.co.tz/v1/payments/{{reference}}", "headers": { "Authorization": "Bearer {{token}}" },
//                 "statusPath": "data.status", "successValues": ["SUCCESS","COMPLETED"], "failureValues": ["FAILED"],
//                 "amountPath": "data.amount", "receiptPath": "data.receipt" },
//   "verifyCallbackWithStatus": true
// }
// auth.type: none | bearer (auth.token) | basic (auth.username/password) | header (auth.header + auth.value) | oauth (tokenUrl...)
const { request } = require('../../routers/http');

const get = (obj, path) => String(path || '').split('.').filter(Boolean).reduce((o, k) => (o == null ? undefined : o[k]), obj);
const up = (v) => String(v ?? '').toUpperCase();

function fill(tpl, vars) {
  if (typeof tpl === 'string') {
    const whole = tpl.match(/^\{\{(\w+)\}\}$/);
    if (whole) return vars[whole[1]] ?? '';                 // "{{amount}}" -> namba, si string
    return tpl.replace(/\{\{(\w+)\}\}/g, (_, k) => String(vars[k] ?? ''));
  }
  if (Array.isArray(tpl)) return tpl.map((x) => fill(x, vars));
  if (tpl && typeof tpl === 'object') return Object.fromEntries(Object.entries(tpl).map(([k, v]) => [k, fill(v, vars)]));
  return tpl;
}

function classify(json, spec) {
  const st = up(get(json, spec.statusPath));
  const amount = spec.amountPath ? Number(get(json, spec.amountPath)) : undefined;
  const receipt = spec.receiptPath ? get(json, spec.receiptPath) : undefined;
  if ((spec.successValues || []).map(up).includes(st)) return { success: true, amount, receipt };
  if ((spec.failureValues || []).map(up).includes(st)) return { success: false };
  return { pending: true };
}

module.exports = {
  driver: 'http',
  label: 'Generic HTTP/REST (bila code)',
  canCheckStatus: (cfg) => !!(cfg && cfg.status && cfg.status.url),
  template: {
    auth: { type: 'bearer', token: 'env:GATEWAY_TOKEN' },
    initiate: { method: 'POST', url: 'https://api.gateway.example/v1/push', headers: { Authorization: 'Bearer {{token}}' },
      body: { phone: '{{phone}}', amount: '{{amount}}', reference: '{{reference}}', callback_url: '{{callback_url}}' },
      okPath: 'status', okValues: ['SUCCESS', 'PENDING'], refPath: 'id', messagePath: 'message' },
    callback: { referencePath: 'reference', statusPath: 'status', successValues: ['SUCCESS'], failureValues: ['FAILED'], amountPath: 'amount', receiptPath: 'transaction_id' },
    status: { method: 'GET', url: '', headers: { Authorization: 'Bearer {{token}}' }, statusPath: 'status', successValues: ['SUCCESS'], failureValues: ['FAILED'], amountPath: 'amount', receiptPath: 'transaction_id' },
    verifyCallbackWithStatus: false,
  },
  create(c, gw) {
    const auth = c.auth || { type: 'none' };
    let cached = { token: null, exp: 0 };
    async function token() {
      if (auth.type === 'bearer') return auth.token;
      if (auth.type !== 'oauth') return '';
      if (cached.token && Date.now() < cached.exp) return cached.token;
      const r = await request(auth.tokenUrl, { method: auth.tokenMethod || 'POST', insecure: false, headers: auth.tokenHeaders || {}, body: auth.tokenBody });
      const t = get(r.json, auth.tokenPath || 'access_token');
      if (!t) throw new Error(`${gw.code}: token imeshindwa (${r.status}): ${r.text.slice(0, 200)}`);
      cached = { token: t, exp: Date.now() + Number(auth.tokenTtlSeconds || 3000) * 1000 };
      return t;
    }
    async function call(spec, vars) {
      const v = { ...vars, token: await token(), callback_url: gw.callbackUrl, currency: c.currency || 'TZS' };
      const headers = fill(spec.headers || {}, v);
      if (auth.type === 'basic') headers.Authorization = 'Basic ' + Buffer.from(`${auth.username}:${auth.password}`).toString('base64');
      if (auth.type === 'header') headers[auth.header] = auth.value;
      const method = (spec.method || 'POST').toUpperCase();
      const r = await request(fill(spec.url, v), { method, insecure: false, headers, body: method === 'GET' ? undefined : fill(spec.body || {}, v) });
      if (!r.json) throw new Error(`${gw.code}: jibu si JSON (${r.status}): ${r.text.slice(0, 200)}`);
      return r;
    }
    const inst = {
      async initiate({ reference, phone, amount, network }) {
        const s = c.initiate;
        const r = await call(s, { reference, amount, phone, phone_local: '0' + String(phone).slice(3), network: network || '' });
        const okVal = up(get(r.json, s.okPath));
        if (r.status >= 400 || (s.okPath && !(s.okValues || []).map(up).includes(okVal))) {
          throw new Error(`${gw.code}: ${get(r.json, s.messagePath || 'message') || r.text.slice(0, 200)}`);
        }
        return { providerRef: s.refPath ? get(r.json, s.refPath) : reference, message: get(r.json, s.messagePath) || 'Angalia simu yako uweke PIN kuthibitisha malipo' };
      },
      async parseCallback(b) {
        const reference = get(b, c.callback.referencePath);
        if (!reference) return null;
        if (c.verifyCallbackWithStatus && inst.checkStatus) return { reference, ...(await inst.checkStatus(reference)) };
        return { reference, ...classify(b, c.callback) };
      },
    };
    if (c.status && c.status.url) {
      inst.checkStatus = async (reference, providerRef) => classify((await call(c.status, { reference, provider_ref: providerRef || '' })).json, c.status);
    }
    return inst;
  },
};
