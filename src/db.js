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

// ---- Wamiliki (operators), wallet na kutoa pesa
db.exec(`
CREATE TABLE IF NOT EXISTS operators (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  business_name TEXT NOT NULL,
  owner_name TEXT NOT NULL,
  phone TEXT UNIQUE NOT NULL,
  email TEXT,
  password_hash TEXT NOT NULL,
  fee_pct REAL,                              -- NULL = tumia PLATFORM_FEE_PCT
  status TEXT NOT NULL DEFAULT 'active',     -- active | suspended
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  operator_id INTEGER NOT NULL REFERENCES operators(id),
  expires_at TEXT NOT NULL
);
-- Ledger: kila mabadiliko ya salio ni mstari mmoja. Salio = SUM(amount). Haifutwi wala kubadilishwa.
CREATE TABLE IF NOT EXISTS ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  operator_id INTEGER NOT NULL REFERENCES operators(id),
  type TEXT NOT NULL,                        -- sale | withdrawal | withdrawal_reversal | adjustment
  amount INTEGER NOT NULL,                   -- + inaongeza salio, - inapunguza
  payment_id INTEGER REFERENCES payments(id),
  withdrawal_id INTEGER,
  note TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS ledger_sale_once ON ledger(payment_id) WHERE type = 'sale';
CREATE TABLE IF NOT EXISTS withdrawals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  operator_id INTEGER NOT NULL REFERENCES operators(id),
  amount INTEGER NOT NULL,                   -- kiasi atakachopokea
  fee INTEGER NOT NULL DEFAULT 0,            -- ada ya kutoa
  method TEXT NOT NULL CHECK (method IN ('mobile','bank')),
  provider TEXT NOT NULL,                    -- mf. Mpesa / Airtel / CRDB / NMB
  account_number TEXT NOT NULL,
  account_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',    -- pending | paid | rejected
  payout_ref TEXT,
  admin_note TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  processed_at TEXT
);
`);

// Migration: ongeza operator_id kwenye jedwali za zamani
function addColumn(table, col, def) {
  if (!db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
}
for (const t of ['routers', 'packages', 'vouchers', 'payments']) addColumn(t, 'operator_id', 'INTEGER REFERENCES operators(id)');
addColumn('payments', 'fee', 'INTEGER');
addColumn('payments', 'net', 'INTEGER');
addColumn('payments', 'gateway_fee', 'INTEGER');
addColumn('payments', 'receipt', 'TEXT');           // namba ya muamala ya gateway/M-Pesa
addColumn('payments', 'confirmed_by', 'TEXT');      // callback | poll | admin | mock
addColumn('payments', 'review_note', 'TEXT');
addColumn('payments', 'last_checked_at', 'TEXT');
addColumn('payments', 'gateway_id', 'INTEGER');
db.exec(`CREATE TABLE IF NOT EXISTS gateways (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE NOT NULL,                 -- inatumika kwenye callback URL: /payments/callback/<code>
  name TEXT NOT NULL,
  driver TEXT NOT NULL,                      -- azampay | selcom | mpesa_daraja | http | mock
  enabled INTEGER NOT NULL DEFAULT 1,
  priority INTEGER NOT NULL DEFAULT 10,      -- ndogo = inajaribiwa kwanza
  fee_pct REAL NOT NULL DEFAULT 2,           -- gharama ya gateway kwa muamala
  networks TEXT NOT NULL DEFAULT '[]',       -- [] = mitandao yote; mf. ["Mpesa","Airtel"]
  config TEXT NOT NULL DEFAULT '{}',         -- siri ziandikwe "env:JINA" ili zibaki kwenye .env
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
)`);
db.exec("CREATE UNIQUE INDEX IF NOT EXISTS payments_receipt_once ON payments(receipt) WHERE receipt IS NOT NULL");

// Data ya toleo la zamani (bila mmiliki): ipewe mmiliki wa awali
const orphans = ['routers', 'packages', 'vouchers', 'payments'].some((t) => db.prepare(`SELECT 1 FROM ${t} WHERE operator_id IS NULL LIMIT 1`).get());
if (orphans) {
  const crypto = require('crypto');
  const pass = crypto.randomBytes(6).toString('base64url');
  const salt = crypto.randomBytes(16);
  const hash = `scrypt$${salt.toString('hex')}$${crypto.scryptSync(pass, salt, 64).toString('hex')}`;
  const id = Number(db.prepare("INSERT INTO operators (business_name, owner_name, phone, password_hash) VALUES ('Mmiliki wa Awali','Admin','255000000000',?)").run(hash).lastInsertRowid);
  for (const t of ['routers', 'packages', 'vouchers', 'payments']) db.prepare(`UPDATE ${t} SET operator_id=? WHERE operator_id IS NULL`).run(id);
  console.warn(`[migration] Data ya zamani imehamishiwa kwa mmiliki #${id}: ingia kwa simu 255000000000 na nenosiri ${pass} (libadilishe)`);
}

// Vifurushi vya mfano kwa mmiliki mpya
db.seedPackages = (operatorId) => {
  const ins = db.prepare('INSERT INTO packages (operator_id, name, price, duration_minutes, data_mb, rate_limit) VALUES (?,?,?,?,?,?)');
  ins.run(operatorId, 'Saa 1', 500, 60, null, '2M/2M');
  ins.run(operatorId, 'Saa 24', 1000, 1440, null, '3M/3M');
  ins.run(operatorId, 'Wiki 1', 5000, 10080, null, '5M/5M');
  ins.run(operatorId, 'Mwezi 1', 15000, 43200, null, '5M/5M');
};

// Kazi ndani ya transaction moja (BEGIN IMMEDIATE inazuia maombi mawili kutumia salio moja)
db.tx = (fn) => {
  db.exec('BEGIN IMMEDIATE');
  try { const out = fn(); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; }
};

module.exports = db;
