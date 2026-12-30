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
    // Gateway zinasimamiwa kwenye /admin/gateways. Hii inatumika mara ya kwanza tu kutengeneza gateway kutoka .env.
    provider: env.PAYMENT_PROVIDER || 'mock', // mock | azampay | selcom | mpesa_daraja
  },
};
