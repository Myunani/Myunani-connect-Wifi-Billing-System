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
  radius: {
    enabled: env.RADIUS_ENABLED !== 'false',
    authPort: Number(env.RADIUS_AUTH_PORT || 1812),
    acctPort: Number(env.RADIUS_ACCT_PORT || 1813),
    secret: env.RADIUS_SECRET || 'testing123',
  },
  payment: {
    provider: env.PAYMENT_PROVIDER || 'mock', // mock | mpesa_daraja
    daraja: {
      baseUrl: env.DARAJA_BASE_URL || 'https://sandbox.safaricom.co.ke',
      consumerKey: env.DARAJA_CONSUMER_KEY,
      consumerSecret: env.DARAJA_CONSUMER_SECRET,
      shortcode: env.DARAJA_SHORTCODE,
      passkey: env.DARAJA_PASSKEY,
    },
  },
};
