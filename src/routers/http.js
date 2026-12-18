// Msaidizi mdogo wa HTTP(S): unaruhusu cheti cha self-signed (routers nyingi zinatumia) na unahifadhi cookies.
const http = require('http');
const https = require('https');

function request(url, { method = 'GET', headers = {}, body, insecure = true, cookies } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const lib = u.protocol === 'https:' ? https : http;
    const data = body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body));
    const h = { Accept: 'application/json', ...headers };
    if (data !== undefined) { h['Content-Type'] = h['Content-Type'] || 'application/json'; h['Content-Length'] = Buffer.byteLength(data); }
    if (cookies && cookies.size) h.Cookie = [...cookies].map(([k, v]) => `${k}=${v}`).join('; ');
    const req = lib.request(u, { method, headers: h, rejectUnauthorized: !insecure, timeout: 15000 }, (res) => {
      let buf = '';
      res.on('data', (c) => (buf += c));
      res.on('end', () => {
        if (cookies) for (const c of [].concat(res.headers['set-cookie'] || [])) {
          const [kv] = c.split(';'); const i = kv.indexOf('=');
          cookies.set(kv.slice(0, i).trim(), kv.slice(i + 1).trim());
        }
        let json; try { json = buf ? JSON.parse(buf) : undefined; } catch { /* si JSON */ }
        resolve({ status: res.statusCode, headers: res.headers, text: buf, json });
      });
    });
    req.on('timeout', () => req.destroy(new Error(`Timeout: ${method} ${url}`)));
    req.on('error', reject);
    if (data !== undefined) req.write(data);
    req.end();
  });
}

module.exports = { request };
