// Hifadhidata: SQLite iliyojengwa ndani ya Node 22 (node:sqlite) - hakuna native module.
const { DatabaseSync } = require('node:sqlite');
const config = require('./config');

const db = new DatabaseSync(config.dbFile);
db.exec(`
PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS routers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  vendor TEXT NOT NULL CHECK (vendor IN ('mikrotik','omada','ruijie')),
  mode TEXT NOT NULL DEFAULT 'api',          -- api | radius
  config TEXT NOT NULL DEFAULT '{}',         -- JSON: host, user, pass ...
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS packages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  price INTEGER NOT NULL,
  duration_minutes INTEGER NOT NULL,
  data_mb INTEGER,                           -- NULL = bila kikomo
  rate_limit TEXT,                           -- mfano "2M/2M" (upload/download)
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  reference TEXT UNIQUE NOT NULL,
  phone TEXT NOT NULL,
  amount INTEGER NOT NULL,
  package_id INTEGER NOT NULL REFERENCES packages(id),
  router_id INTEGER REFERENCES routers(id),
  status TEXT NOT NULL DEFAULT 'pending',    -- pending | paid | failed
  provider TEXT,
  provider_ref TEXT,
  client_ctx TEXT,                           -- JSON ya vigezo kutoka kwa router (mac, ap, n.k.)
  voucher_code TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  paid_at TEXT
);
CREATE TABLE IF NOT EXISTS vouchers (
  code TEXT PRIMARY KEY,
  package_id INTEGER NOT NULL REFERENCES packages(id),
  status TEXT NOT NULL DEFAULT 'unused',     -- unused | active | expired
  source TEXT NOT NULL DEFAULT 'manual',     -- manual | payment
  mac TEXT,
  router_id INTEGER REFERENCES routers(id),
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  activated_at TEXT,
  expires_at TEXT,
  bytes_used INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS radius_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT,
  username TEXT,
  nas_ip TEXT,
  mac TEXT,
  framed_ip TEXT,
  start_at TEXT,
  stop_at TEXT,
  input_bytes INTEGER DEFAULT 0,
  output_bytes INTEGER DEFAULT 0,
  UNIQUE(session_id, username)
);
`);

// Vifurushi vya mfano mara ya kwanza
if (db.prepare('SELECT COUNT(*) n FROM packages').get().n === 0) {
  const ins = db.prepare('INSERT INTO packages (name, price, duration_minutes, data_mb, rate_limit) VALUES (?,?,?,?,?)');
  ins.run('Saa 1', 500, 60, null, '2M/2M');
  ins.run('Saa 24', 1000, 1440, null, '3M/3M');
  ins.run('Wiki 1', 5000, 10080, null, '5M/5M');
  ins.run('Mwezi 1', 15000, 43200, null, '5M/5M');
}

module.exports = db;
