const db = require('../db');
const adapters = { mikrotik: require('./mikrotik'), omada: require('./omada'), ruijie: require('./ruijie') };

function load(id) {
  const r = db.prepare('SELECT * FROM routers WHERE id = ?').get(Number(id));
  if (!r) return null;
  return { ...r, config: JSON.parse(r.config || '{}'), adapter: adapters[r.vendor] };
}

module.exports = { adapters, load };
