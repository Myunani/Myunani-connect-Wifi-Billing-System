const db = require('../db');
const adapters = { mikrotik: require('./mikrotik'), omada: require('./omada'), ruijie: require('./ruijie') };

function load(id) {
  const r = db.prepare('SELECT r.*, o.business_name FROM routers r LEFT JOIN operators o ON o.id = r.operator_id WHERE r.id = ?').get(Number(id));
  if (!r) return null;
  return { ...r, config: JSON.parse(r.config || '{}'), adapter: adapters[r.vendor] };
}

module.exports = { adapters, load };
