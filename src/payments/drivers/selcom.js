// Selcom Checkout API - wallet pull (USSD push) kwa mitandao yote
//   Auth headers: Authorization "SELCOM base64(apiKey)", Digest-Method HS256, Timestamp,
//   Digest = base64(HMAC-SHA256(apiSecret, "timestamp=T&k1=v1&k2=v2...")), Signed-Fields "k1,k2,..."
//   1) POST /checkout/create-order-minimal   2) POST /checkout/wallet-payment {transid, order_id, msisdn}
// Callback haiaminiwi peke yake: tunauliza Selcom hali ya order (/checkout/order-status) kabla ya kutoa vocha.
const crypto = require('crypto');
const config = require('../../config');
const { request } = require('../../routers/http');

function timestamp() {
  // Mfano: 2026-12-18T11:05:09+03:00 (saa za Afrika Mashariki)
  const d = new Date(Date.now() + 3 * 3600 * 1000);
  return d.toISOString().slice(0, 19) + '+03:00';
}

function create(c, gw) {
function headers(data) {
  const ts = timestamp();
  const keys = Object.keys(data);
  const signed = 'timestamp=' + ts + keys.map((k) => `&${k}=${data[k]}`).join('');
  return {
    Authorization: 'SELCOM ' + Buffer.from(c.apiKey, 'ascii').toString('base64'),
    'Digest-Method': 'HS256',
    Digest: crypto.createHmac('sha256', c.apiSecret).update(signed).digest('base64'),
    Timestamp: ts,
    'Signed-Fields': keys.join(','),
  };
}

async function call(method, path, data) {
  const base = c.baseUrl.replace(/\/$/, '');
  const url = method === 'GET' ? `${base}${path}?${new URLSearchParams(data)}` : `${base}${path}`;
  const r = await request(url, { method, insecure: false, headers: headers(data), body: method === 'GET' ? undefined : data });
  if (!r.json) throw new Error(`Selcom ${path} (${r.status}): ${r.text}`);
  return r.json;
}

const ok = (j) => String(j.result || '').toUpperCase() === 'SUCCESS' || j.resultcode === '000';

return {
  async initiate({ reference, phone, amount }) {
    const order = await call('POST', '/checkout/create-order-minimal', {
      vendor: c.vendor, order_id: reference, buyer_email: c.buyerEmail, buyer_name: 'WiFi Customer',
      buyer_phone: phone, amount, currency: 'TZS', no_of_items: 1,
      webhook: Buffer.from(gw.callbackUrl).toString('base64'),
      buyer_remarks: 'WiFi', merchant_remarks: reference,
    });
    if (!ok(order)) throw new Error(`Selcom order: ${order.message || JSON.stringify(order)}`);
    const pay = await call('POST', '/checkout/wallet-payment', { transid: reference, order_id: reference, msisdn: phone });
    if (!ok(pay)) throw new Error(`Selcom: ${pay.message || JSON.stringify(pay)}`);
    return { providerRef: reference, message: 'Angalia simu yako uweke PIN kuthibitisha malipo' };
  },
  async parseCallback(b) {
    const reference = b && (b.order_id || b.transid);
    if (!reference) return null;
    return { reference, ...(await this.checkStatus(reference)) };
  },
  // Inauliza Selcom moja kwa moja: COMPLETED = imelipwa
  async checkStatus(reference) {
    const s = await call('GET', '/checkout/order-status', { order_id: reference });
    const row = Array.isArray(s.data) ? s.data[0] : s.data;
    const st = String((row && row.payment_status) || '').toUpperCase();
    if (st === 'COMPLETED') return { success: true, amount: Number(row.amount), receipt: row.reference || row.transid };
    if (['CANCELLED', 'REJECTED', 'USERCANCELLED', 'FAILED'].includes(st)) return { success: false };
    return { pending: true };
  },
};
}

module.exports = {
  driver: 'selcom',
  label: 'Selcom Checkout (wallet pull)',
  canCheckStatus: true,
  template: { baseUrl: 'https://apigw.selcommobile.com/v1', apiKey: 'env:SELCOM_API_KEY', apiSecret: 'env:SELCOM_API_SECRET', vendor: 'env:SELCOM_VENDOR', buyerEmail: 'wifi@mfano.co.tz' },
  create,
};
