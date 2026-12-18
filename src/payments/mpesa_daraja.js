// M-Pesa Daraja (Safaricom) - STK Push (Lipa Na M-Pesa Online)
const config = require('../config');
const { request } = require('../routers/http');

const c = config.payment.daraja;

async function token() {
  const auth = Buffer.from(`${c.consumerKey}:${c.consumerSecret}`).toString('base64');
  const r = await request(`${c.baseUrl}/oauth/v1/generate?grant_type=client_credentials`, { insecure: false, headers: { Authorization: `Basic ${auth}` } });
  if (!r.json || !r.json.access_token) throw new Error(`Daraja token imeshindwa: ${r.text}`);
  return r.json.access_token;
}

function timestamp() {
  const d = new Date(); const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

module.exports = {
  name: 'mpesa_daraja',
  async initiate({ reference, phone, amount }) {
    const ts = timestamp();
    const r = await request(`${c.baseUrl}/mpesa/stkpush/v1/processrequest`, {
      method: 'POST', insecure: false, headers: { Authorization: `Bearer ${await token()}` },
      body: {
        BusinessShortCode: c.shortcode,
        Password: Buffer.from(c.shortcode + c.passkey + ts).toString('base64'),
        Timestamp: ts,
        TransactionType: 'CustomerPayBillOnline',
        Amount: amount, PartyA: phone, PartyB: c.shortcode, PhoneNumber: phone,
        CallBackURL: `${config.publicUrl}/payments/callback/mpesa_daraja?key=${encodeURIComponent(config.callbackSecret)}`,
        AccountReference: reference, TransactionDesc: 'WiFi',
      },
    });
    if (!r.json || r.json.ResponseCode !== '0') throw new Error(`STK push imeshindwa: ${r.text}`);
    return { providerRef: r.json.CheckoutRequestID, message: 'Angalia simu yako uweke PIN ya M-Pesa' };
  },
  // Inarudisha { providerRef, success } - reference inapatikana kupitia providerRef (CheckoutRequestID)
  parseCallback(body) {
    const cb = body && body.Body && body.Body.stkCallback;
    if (!cb) return null;
    const receipt = ((cb.CallbackMetadata || {}).Item || []).find((i) => i.Name === 'MpesaReceiptNumber');
    return { providerRef: cb.CheckoutRequestID, success: cb.ResultCode === 0, receipt: receipt && receipt.Value };
  },
};
