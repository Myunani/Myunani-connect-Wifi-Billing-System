// Callbacks (webhooks) kutoka kwa watoa huduma za malipo
const express = require('express');
const payments = require('../payments');
const config = require('../config');
const r = express.Router();

r.post('/payments/callback/:provider', async (req, res) => {
  const p = payments.providers[req.params.provider];
  if (!p) return res.status(404).end();
  if (req.query.key !== config.callbackSecret) return res.status(403).end();
  try {
    const parsed = await p.parseCallback(req.body, req);
    if (parsed) payments.complete(parsed);
  } catch (e) { console.error('[callback]', req.params.provider, e.message); }
  // Daraja inategemea jibu hili
  res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
});

module.exports = r;
