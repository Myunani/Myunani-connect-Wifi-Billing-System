// Ukurasa unaojituma wenyewe (auto-submit) - hutumika kumwingiza mteja kwenye login ya router.
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

function autoSubmitForm(action, fields, method = 'POST') {
  const inputs = Object.entries(fields).map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`).join('');
  return `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Inaunganisha...</title></head>
<body style="font-family:sans-serif;text-align:center;padding:40px">
<p>Inakuunganisha kwenye intaneti...</p>
<form id="f" method="${method}" action="${esc(action)}">${inputs}<noscript><button>Endelea</button></noscript></form>
<script>document.getElementById('f').submit()</script></body></html>`;
}

module.exports = { esc, autoSubmitForm };
