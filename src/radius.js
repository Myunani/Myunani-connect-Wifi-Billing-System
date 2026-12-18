// Seva ndogo ya RADIUS (PAP) - kwa Ruijie, na MikroTik/Omada zikitumia mode "radius".
// Username = Password = code ya vocha. Jibu: Session-Timeout + (MikroTik) kasi na kikomo cha data.
const dgram = require('dgram');
const path = require('path');
const radius = require('radius');
const config = require('./config');
const db = require('./db');
const vouchers = require('./vouchers');

radius.add_dictionary(path.join(__dirname, '..', 'dictionary.mikrotik'));

function reply(sock, packet, rinfo, code, attributes = []) {
  const buf = radius.encode_response({ packet, code, secret: config.radius.secret, attributes });
  sock.send(buf, 0, buf.length, rinfo.port, rinfo.address);
}

function handleAuth(sock, msg, rinfo) {
  let p; try { p = radius.decode({ packet: msg, secret: config.radius.secret }); } catch (e) { return console.error('[radius] decode', e.message); }
  if (p.code !== 'Access-Request') return;
  const a = p.attributes;
  const user = String(a['User-Name'] || '').toUpperCase();
  const pass = String(a['User-Password'] || '').toUpperCase();
  const mac = a['Calling-Station-Id'];
  if (!user || user !== pass) return reply(sock, p, rinfo, 'Access-Reject', [['Reply-Message', 'Vocha si sahihi']]);
  const act = vouchers.activate(user, { mac });
  if (!act.ok) return reply(sock, p, rinfo, 'Access-Reject', [['Reply-Message', act.error]]);
  const v = act.voucher;
  const attrs = [['Session-Timeout', act.secondsLeft], ['Acct-Interim-Interval', 300]];
  const vsa = [];
  if (v.rate_limit) vsa.push(['Mikrotik-Rate-Limit', v.rate_limit]);
  if (v.data_mb) {
    const left = Math.max(0, v.data_mb * 1048576 - v.bytes_used);
    vsa.push(['Mikrotik-Total-Limit', left % 4294967296], ['Mikrotik-Total-Limit-Gigawords', Math.floor(left / 4294967296)]);
  }
  if (vsa.length) attrs.push(['Vendor-Specific', 14988, vsa]);
  reply(sock, p, rinfo, 'Access-Accept', attrs);
}

function handleAcct(sock, msg, rinfo) {
  let p; try { p = radius.decode({ packet: msg, secret: config.radius.secret }); } catch (e) { return console.error('[radius] decode', e.message); }
  if (p.code !== 'Accounting-Request') return;
  const a = p.attributes;
  const user = String(a['User-Name'] || '').toUpperCase();
  const type = a['Acct-Status-Type'];
  const inB = (a['Acct-Input-Octets'] || 0) + (a['Acct-Input-Gigawords'] || 0) * 4294967296;
  const outB = (a['Acct-Output-Octets'] || 0) + (a['Acct-Output-Gigawords'] || 0) * 4294967296;
  const now = new Date().toISOString();
  db.prepare(`INSERT INTO radius_sessions (session_id, username, nas_ip, mac, framed_ip, start_at, input_bytes, output_bytes)
              VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(session_id, username) DO UPDATE SET input_bytes=excluded.input_bytes,
              output_bytes=excluded.output_bytes, stop_at=?`)
    .run(a['Acct-Session-Id'], user, a['NAS-IP-Address'] || rinfo.address, a['Calling-Station-Id'] || null, a['Framed-IP-Address'] || null,
      now, inB, outB, type === 'Stop' ? now : null);
  db.prepare(`UPDATE vouchers SET bytes_used = (SELECT COALESCE(SUM(input_bytes+output_bytes),0) FROM radius_sessions WHERE username=?) WHERE code=?`).run(user, user);
  reply(sock, p, rinfo, 'Accounting-Response');
}

function start() {
  const auth = dgram.createSocket('udp4'); const acct = dgram.createSocket('udp4');
  auth.on('message', (m, r) => handleAuth(auth, m, r));
  acct.on('message', (m, r) => handleAcct(acct, m, r));
  auth.bind(config.radius.authPort); acct.bind(config.radius.acctPort);
  console.log(`RADIUS inasikiliza UDP ${config.radius.authPort} (auth) na ${config.radius.acctPort} (acct)`);
  return { auth, acct };
}

module.exports = { start };
