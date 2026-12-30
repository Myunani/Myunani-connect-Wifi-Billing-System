const express = require('express');
const config = require('./config');
const db = require('./db');
const routers = require('./routers');
require('./payments/gateways').seedFromEnv();

const app = express();
app.set('trust proxy', true);
app.use(express.urlencoded({ extended: false }));
app.use(express.json());
app.use(require('./routes/portal'));
app.use(require('./routes/payments'));
app.use(require('./routes/admin'));
app.use(require('./routes/operator'));
app.get('/', (req, res) => res.redirect('/dashboard'));

// Kila dakika: vocha zilizoisha muda -> expired, na kumtoa mteja kwenye router (MikroTik api mode)
async function expireJob() {
  const rows = db.prepare(`SELECT v.*, p.data_mb FROM vouchers v JOIN packages p ON p.id=v.package_id
    WHERE v.status='active' AND (v.expires_at <= ? OR (p.data_mb IS NOT NULL AND v.bytes_used >= p.data_mb*1048576))`).all(new Date().toISOString());
  for (const v of rows) {
    db.prepare("UPDATE vouchers SET status='expired' WHERE code=?").run(v.code);
    const router = v.router_id && routers.load(v.router_id);
    if (router) router.adapter.expire(router, v).catch((e) => console.error('[expire]', v.code, e.message));
  }
}
setInterval(expireJob, 60000).unref();
setInterval(() => require('./payments').pollPending().catch((e) => console.error('[poll]', e.message)), 30000).unref();

const weak = [];
if (config.admin.pass === 'admin123') weak.push('ADMIN_PASS');
if (config.radius.secret === 'testing123') weak.push('RADIUS_SECRET');
if (config.callbackSecret === 'badilisha-siri-hii') weak.push('CALLBACK_SECRET');
if (weak.length) console.warn(`⚠️  ONYO: badilisha ${weak.join(', ')} kwenye .env kabla ya kutumia mfumo kazini`);

app.listen(config.port, () => console.log(`WiFi Billing: port ${config.port} · wamiliki: /register /dashboard · platform admin: /admin`));
if (config.radius.enabled) require('./radius').start();
