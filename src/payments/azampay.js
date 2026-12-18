// AzamPay - MNO Checkout (USSD push): M-Pesa, Mixx/Tigo Pesa, Airtel Money, HaloPesa, AzamPesa
//   Token:    POST {auth}/AppRegistration/GenerateToken  {appName, clientId, clientSecret} -> data.accessToken
//   Checkout: POST {checkout}/azampay/mno/checkout       Authorization: Bearer, X-API-Key
// Callback URL inasajiliwa kwenye AzamPay merchant portal:  PUBLIC_URL/payments/callback/azampay?key=CALLBACK_SECRET
const config = require('../config');
const { request } = require('../routers/http');
const { detectNetwork } = require('./tz');

const c = config.payment.azampay;
let cached = { token: null, exp: 0 };

async function token() {
  if (cached.token && Date.now() < cached.exp) return cached.token;
  const r = await request(`${c.authUrl}/AppRegistration/GenerateToken`, {
    method: 'POST', insecure: false, body: { appName: c.appName, clientId: c.clientId, clientSecret: c.clientSecret },
  });
  const t = r.json && r.json.data && r.json.data.accessToken;
  if (!t) throw new Error(`AzamPay token imeshindwa (${r.status}): ${r.text}`);
  cached = { token: t, exp: Date.now() + 50 * 60 * 1000 };
  return t;
}

module.exports = {
  name: 'azampay',
  async initiate({ reference, phone, amount, network }) {
    const provider = network || detectNetwork(phone);
    if (!provider) throw new Error('Hatukuweza kutambua mtandao wa namba hii');
    const r = await request(`${c.checkoutUrl}/azampay/mno/checkout`, {
      method: 'POST', insecure: false,
      headers: { Authorization: `Bearer ${await token()}`, 'X-API-Key': c.apiKey },
      body: { accountNumber: phone, amount: String(amount), currency: 'TZS', externalId: reference, provider, additionalProperties: { reference } },
    });
    if (!r.json || r.json.success !== true) throw new Error(`AzamPay: ${(r.json && r.json.message) || r.text}`);
    return { providerRef: r.json.transactionId, message: `Angalia simu yako (${provider}) uweke PIN kuthibitisha malipo` };
  },
  // Callback ya AzamPay: { utilityref (= externalId), transactionstatus: "success"|"failure", reference, amount, msisdn, ... }
  async parseCallback(b) {
    if (!b) return null;
    const reference = b.utilityref || b.externalreference || b.externalId || (b.additionalProperties && b.additionalProperties.reference);
    if (!reference) return null;
    return { reference, success: String(b.transactionstatus || '').toLowerCase() === 'success', amount: Number(b.amount), receipt: b.reference };
  },
};
