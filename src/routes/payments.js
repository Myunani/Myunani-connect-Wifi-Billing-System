// Callbacks (webhooks) kutoka kwa watoa huduma za malipo
const express = require('express');
const payments = require('../payments');
const config = require('../config');
const db = require('../db');
const r = express.Router();

// Kila gateway ina URL yake: /payments/callback/<code>?key=CALLBACK_SECRET (inaonekana kwenye /admin/gateways)
r.post('/payments/callback/:code', async (req, res) => {
  const gw = payments.gateways.byCode(req.params.code);
  if (!gw) return res.status(404).end();
  if (req.query.key !== config.callbackSecret) return res.status(403).end();
  try {
    const parsed = await payments.gateways.instance(gw).parseCallback(req.body, req);
    if (parsed) {
      const pay = db.prepare('SELECT gateway_id FROM payments WHERE reference=? OR provider_ref=?').get(parsed.reference ?? '', parsed.providerRef ?? '');
      // Callback lazima itoke kwenye gateway ileile iliyoanzisha malipo
      if (pay && pay.gateway_id && pay.gateway_id !== gw.id) console.error(`[callback] ${gw.code}: malipo si ya gateway hii`, parsed.reference);
      else payments.complete(parsed);
    }
  } catch (e) { console.error('[callback]', req.params.code, e.message); }
  // Daraja inategemea jibu hili
  res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
});

module.exports = r;
