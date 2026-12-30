// Mpangilio wa kurasa za dashibodi (admin na wamiliki)
const config = require('./config');
const { esc } = require('./routers/common');

const money = (n) => `${config.currency} ${Number(n || 0).toLocaleString()}`;
const table = (cols, rows) => (rows.length
  ? `<table><tr>${cols.map((c) => `<th>${c}</th>`).join('')}</tr>${rows.join('')}</table>`
  : '<p class="muted">Hakuna kitu bado.</p>');

const CSS = `body{font-family:system-ui,sans-serif;margin:0;background:#f1f5f9;color:#0f172a}
nav{background:#0f172a;padding:12px 20px;display:flex;flex-wrap:wrap;gap:16px;align-items:center}nav a{color:#cbd5e1;text-decoration:none}nav a:hover{color:#fff}
nav .brand{color:#fff;font-weight:700;margin-right:12px}nav .right{margin-left:auto}main{padding:20px;max-width:1200px;margin:auto}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px}.stat{background:#fff;border-radius:10px;padding:16px}
.stat b{display:block;font-size:24px}.stat.hl{background:#1d4ed8;color:#fff}section{background:#fff;border-radius:10px;padding:16px;margin:16px 0;overflow-x:auto}
table{border-collapse:collapse;width:100%;font-size:14px}td,th{border-bottom:1px solid #e2e8f0;padding:6px 8px;text-align:left;vertical-align:top}
input,select,textarea{padding:7px;border:1px solid #cbd5e1;border-radius:6px;font:inherit}button{padding:7px 12px;border:0;border-radius:6px;background:#2563eb;color:#fff;cursor:pointer;font:inherit}
button.danger{background:#dc2626}button.ok{background:#15803d}form.inline{display:inline}.ok{color:#15803d}.bad{color:#b91c1c}.warn{color:#b45309}code{font-weight:600}
.muted{color:#64748b}.msg{padding:10px;border-radius:8px;background:#dbeafe}.err{padding:10px;border-radius:8px;background:#fee2e2;color:#991b1b}
.auth{max-width:380px;margin:40px auto;background:#fff;border-radius:12px;padding:24px}.auth input,.auth button{width:100%;box-sizing:border-box;margin:6px 0;padding:11px}`;

function layout(title, links, body, { msg, err } = {}) {
  const nav = links ? `<nav><span class="brand">${esc(config.businessName)}</span>${links.map(([h, t, cls]) => `<a href="${h}"${cls ? ` class="${cls}"` : ''}>${t}</a>`).join('')}</nav>` : '';
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><style>${CSS}</style></head><body>${nav}<main><h1>${esc(title)}</h1>
${msg ? `<p class="msg">${esc(msg)}</p>` : ''}${err ? `<p class="err">${esc(err)}</p>` : ''}${body}</main></body></html>`;
}

const statusClass = (s) => ({ paid: 'ok', active: 'ok', failed: 'bad', rejected: 'bad', suspended: 'bad', pending: 'warn' }[s] || '');

module.exports = { esc, money, table, layout, statusClass };
