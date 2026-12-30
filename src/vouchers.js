const crypto = require('crypto');
const db = require('./db');

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // bila 0/O/1/I kuepuka kuchanganya

function newCode(len = 8) {
  const bytes = crypto.randomBytes(len);
  let s = '';
  for (let i = 0; i < len; i++) s += ALPHABET[bytes[i] % ALPHABET.length];
  return s;
}

// Vocha ni ya mmiliki wa kifurushi
function create(packageId, source = 'manual') {
  const pkg = db.prepare('SELECT operator_id FROM packages WHERE id=?').get(packageId);
  if (!pkg) throw new Error('Kifurushi hakipo');
  for (let i = 0; i < 5; i++) {
    const code = newCode();
    try {
      db.prepare('INSERT INTO vouchers (code, package_id, source, operator_id) VALUES (?,?,?,?)').run(code, packageId, source, pkg.operator_id);
      return code;
    } catch (e) { if (!String(e.message).includes('UNIQUE')) throw e; }
  }
  throw new Error('Imeshindwa kutengeneza vocha');
}

function get(code) {
  return db.prepare(`SELECT v.*, p.name package_name, p.duration_minutes, p.data_mb, p.rate_limit
                     FROM vouchers v JOIN packages p ON p.id = v.package_id WHERE v.code = ?`).get(String(code || '').trim().toUpperCase());
}

function isExpired(v) {
  return v.status === 'expired' || (v.expires_at && new Date(v.expires_at) <= new Date())
    || (v.data_mb && v.bytes_used >= v.data_mb * 1024 * 1024);
}

// Inawasha vocha (kama haijawahi kutumika) na kurudisha muda uliobaki kwa sekunde.
// operatorId: vocha inatumika tu kwenye routers za mmiliki wake
function activate(code, { mac, routerId, operatorId } = {}) {
  const v = get(code);
  if (!v || (operatorId && v.operator_id !== operatorId)) return { ok: false, error: 'Vocha haipo' };
  if (isExpired(v)) {
    db.prepare("UPDATE vouchers SET status='expired' WHERE code=?").run(v.code);
    return { ok: false, error: 'Vocha imeisha muda' };
  }
  if (v.status === 'active' && v.mac && mac && normMac(v.mac) !== normMac(mac)) {
    return { ok: false, error: 'Vocha hii inatumika kwenye kifaa kingine' };
  }
  if (v.status === 'unused') {
    const now = new Date();
    const exp = new Date(now.getTime() + v.duration_minutes * 60000);
    db.prepare("UPDATE vouchers SET status='active', activated_at=?, expires_at=?, mac=?, router_id=? WHERE code=?")
      .run(now.toISOString(), exp.toISOString(), mac || null, routerId || null, v.code);
  }
  const fresh = get(v.code);
  const secondsLeft = Math.max(0, Math.floor((new Date(fresh.expires_at) - Date.now()) / 1000));
  return { ok: true, voucher: fresh, secondsLeft };
}

function normMac(m) { return String(m || '').replace(/[^0-9a-f]/gi, '').toUpperCase(); }

module.exports = { create, get, activate, isExpired, normMac };
