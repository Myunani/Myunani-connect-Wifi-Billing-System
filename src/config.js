// Mipangilio yote inasomwa kutoka environment variables (.env)
const fs = require('fs');
const path = require('path');

const envFile = path.join(__dirname, '..', '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const env = process.env;
module.exports = {
  port: Number(env.PORT || 3000),
  publicUrl: env.PUBLIC_URL || 'http://localhost:3000',
  dbFile: env.DB_FILE || path.join(__dirname, '..', 'data.sqlite'),
  businessName: env.BUSINESS_NAME || 'WiFi Hotspot',
  callbackSecret: env.CALLBACK_SECRET || 'badilisha-siri-hii',
  currency: env.CURRENCY || 'TZS',
  admin: { user: env.ADMIN_USER || 'admin', pass: env.ADMIN_PASS || 'admin123' },
  wallet: {
    // Makato yanafanyika kabla pesa hazijaingia wallet ya muuzaji; muuzaji anaona kiasi halisi tu.
    gatewayFeePct: Number(env.GATEWAY_FEE_PCT ?? 2),       // gharama ya AzamPay/Selcom kwa muamala
    feePct: Number(env.PLATFORM_FEE_PCT ?? 5),             // mapato ya platform kwa muamala (hakuna ada ya mwezi)
    minWithdrawal: Number(env.MIN_WITHDRAWAL ?? 5000),
    withdrawalFee: Number(env.WITHDRAWAL_FEE ?? 0),        // ada ya kudumu kwa kila ombi (0 = bure)
    autoPayout: env.AUTO_PAYOUT === 'true',                // (bado) - malipo yanaidhinishwa na admin kwa mkono
  },
  radius: {
    enabled: env.RADIUS_ENABLED !== 'false',
    authPort: Number(env.RADIUS_AUTH_PORT || 1812),
    acctPort: Number(env.RADIUS_ACCT_PORT || 1813),
    secret: env.RADIUS_SECRET || 'testing123',
  },
  payment: {
    provider: env.PAYMENT_PROVIDER || 'mock', // mock | azampay | selcom | mpesa_daraja
    azampay: {
      authUrl: env.AZAMPAY_AUTH_URL || 'https://authenticator-sandbox.azampay.co.tz',
      checkoutUrl: env.AZAMPAY_CHECKOUT_URL || 'https://sandbox.azampay.co.tz',
      appName: env.AZAMPAY_APP_NAME,
      clientId: env.AZAMPAY_CLIENT_ID,
      clientSecret: env.AZAMPAY_CLIENT_SECRET,
      apiKey: env.AZAMPAY_API_KEY,
    },
    selcom: {
      baseUrl: env.SELCOM_BASE_URL || 'https://apigw.selcommobile.com/v1',
      apiKey: env.SELCOM_API_KEY,
      apiSecret: env.SELCOM_API_SECRET,
      vendor: env.SELCOM_VENDOR,
      buyerEmail: env.SELCOM_BUYER_EMAIL || 'wifi@example.com',
    },
    daraja: {
      baseUrl: env.DARAJA_BASE_URL || 'https://sandbox.safaricom.co.ke',
      consumerKey: env.DARAJA_CONSUMER_KEY,
      consumerSecret: env.DARAJA_CONSUMER_SECRET,
      shortcode: env.DARAJA_SHORTCODE,
      passkey: env.DARAJA_PASSKEY,
    },
  },
};
