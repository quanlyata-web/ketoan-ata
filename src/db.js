'use strict';
const { DatabaseSync } = require('node:sqlite');
const path = require('path');
const fs = require('fs');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'ketoan.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL,
  full_name TEXT, is_admin INTEGER DEFAULT 0, active INTEGER DEFAULT 1, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS companies (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, tax_code TEXT, address TEXT, legal_rep TEXT, chief_accountant TEXT,
  regime TEXT NOT NULL DEFAULT 'TT58',          -- TT58 | TT133 | TT99 | TT200 | TT24
  tt58_group INTEGER DEFAULT 1,                  -- 1..4 (chỉ dùng cho TT58)
  vat_method TEXT DEFAULT 'TT',                  -- KT: khấu trừ | TT: trực tiếp (tỷ lệ %)
  cit_method TEXT DEFAULT 'TL',                  -- TN: thu nhập tính thuế | TL: tỷ lệ % doanh thu
  cit_rate REAL DEFAULT 15,
  start_date TEXT NOT NULL DEFAULT '2027-01-01', -- ngày bắt đầu hạch toán trên phần mềm
  locked_until TEXT,                             -- khóa sổ đến ngày
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS memberships (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'ketoan',           -- quanly | ketoan | xem
  PRIMARY KEY (user_id, company_id)
);
CREATE TABLE IF NOT EXISTS accounts (
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  code TEXT NOT NULL, name TEXT NOT NULL, parent TEXT, nature TEXT, -- D: dư Nợ | C: dư Có | L: lưỡng tính
  PRIMARY KEY (company_id, code)
);
CREATE TABLE IF NOT EXISTS partners (
  id INTEGER PRIMARY KEY, company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  code TEXT NOT NULL, name TEXT NOT NULL, tax_code TEXT, address TEXT, phone TEXT,
  is_customer INTEGER DEFAULT 1, is_supplier INTEGER DEFAULT 0, is_employee INTEGER DEFAULT 0,
  UNIQUE (company_id, code)
);
CREATE TABLE IF NOT EXISTS items (
  id INTEGER PRIMARY KEY, company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  code TEXT NOT NULL, name TEXT NOT NULL, unit TEXT, kind TEXT DEFAULT 'HH', -- HH, VL, DC, TP, DV
  sale_price REAL DEFAULT 0, vat_rate REAL DEFAULT 10, bl_id INTEGER,
  UNIQUE (company_id, code)
);
CREATE TABLE IF NOT EXISTS cash_accounts (
  id INTEGER PRIMARY KEY, company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'TM', bank_no TEXT, bank_name TEXT, account_code TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS business_lines (
  id INTEGER PRIMARY KEY, company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name TEXT NOT NULL, vat_pct REAL DEFAULT 0, cit_pct REAL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS vouchers (
  id INTEGER PRIMARY KEY, company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  type TEXT NOT NULL,           -- BAN, MUA, THU, CHI, CHUYEN, NK, XK, KHAC
  number TEXT NOT NULL, date TEXT NOT NULL, description TEXT,
  partner_id INTEGER REFERENCES partners(id), cash_account_id INTEGER REFERENCES cash_accounts(id),
  cash_account2_id INTEGER REFERENCES cash_accounts(id),
  purpose TEXT, account TEXT, cp_group TEXT,
  invoice_no TEXT, invoice_date TEXT, has_invoice INTEGER DEFAULT 1,
  total REAL DEFAULT 0, vat_total REAL DEFAULT 0,
  created_by INTEGER, updated_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT,
  UNIQUE (company_id, type, number)
);
CREATE TABLE IF NOT EXISTS voucher_lines (
  id INTEGER PRIMARY KEY, voucher_id INTEGER NOT NULL REFERENCES vouchers(id) ON DELETE CASCADE,
  item_id INTEGER REFERENCES items(id), description TEXT, qty REAL DEFAULT 0, price REAL DEFAULT 0,
  amount REAL DEFAULT 0, vat_rate REAL DEFAULT 0, vat_amount REAL DEFAULT 0,
  bl_id INTEGER, account TEXT, account2 TEXT, cp_group TEXT, partner_id INTEGER
);
CREATE TABLE IF NOT EXISTS journal (
  id INTEGER PRIMARY KEY, company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  voucher_id INTEGER REFERENCES vouchers(id) ON DELETE CASCADE, line_id INTEGER,
  src TEXT DEFAULT 'v',         -- v: chứng từ | cost: giá vốn tự tính | open: số dư đầu kỳ
  date TEXT NOT NULL, debit TEXT NOT NULL, credit TEXT NOT NULL, amount REAL NOT NULL, description TEXT,
  partner_id INTEGER, item_id INTEGER, qty REAL DEFAULT 0, debit_cash_id INTEGER, credit_cash_id INTEGER,
  cp_group TEXT, bl_id INTEGER, kind TEXT  -- kind: revenue | vat_in | vat_out | cost | stock_in | stock_out ...
);
CREATE INDEX IF NOT EXISTS ix_journal_cd ON journal(company_id, date);
CREATE INDEX IF NOT EXISTS ix_journal_v ON journal(voucher_id);
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY, company_id INTEGER, user_id INTEGER, action TEXT, detail TEXT, at TEXT DEFAULT CURRENT_TIMESTAMP
);
`);

// ---- Nâng cấp cấu trúc (giữ dữ liệu cũ) ----
db.exec(`
CREATE TABLE IF NOT EXISTS warehouses (
  id INTEGER PRIMARY KEY, company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  code TEXT NOT NULL, name TEXT NOT NULL, address TEXT, UNIQUE (company_id, code)
);
CREATE TABLE IF NOT EXISTS cost_objects (
  id INTEGER PRIMARY KEY, company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  code TEXT NOT NULL, name TEXT NOT NULL, kind TEXT, UNIQUE (company_id, code)
);`);
db.exec(`CREATE TABLE IF NOT EXISTS assets (
  id INTEGER PRIMARY KEY, company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  code TEXT NOT NULL, name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'TS',            -- TS: tài sản cố định | PB: chi phí chờ phân bổ, CCDC (TK 242)
  asset_account TEXT, dep_account TEXT, exp_account TEXT,
  cost REAL NOT NULL DEFAULT 0, start_date TEXT, months INTEGER, accum_open REAL DEFAULT 0,
  cost_object_id INTEGER, method TEXT DEFAULT 'M', -- M: theo tháng | Y: hao mòn theo năm (HCSN)
  stop_date TEXT, note TEXT, UNIQUE (company_id, code)
);
CREATE TABLE IF NOT EXISTS dep_entries (
  id INTEGER PRIMARY KEY, company_id INTEGER NOT NULL, asset_id INTEGER NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  period TEXT NOT NULL, amount REAL NOT NULL, voucher_id INTEGER REFERENCES vouchers(id) ON DELETE CASCADE
);`);
// Nhóm chi phí chi tiết do nhân viên tự thêm, thuộc 1 trong 6 nhóm S2b (a, b, c, d, đ, e)
db.exec(`CREATE TABLE IF NOT EXISTS cp_subgroups (
  id INTEGER PRIMARY KEY, company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  parent TEXT NOT NULL, name TEXT NOT NULL
);`);
function addCol(table, col, type) {
  if (!db.prepare(`PRAGMA table_info(${table})`).all().some(c => c.name === col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${type}`);
}
for (const t of ['voucher_lines', 'journal']) for (const c of ['debit_partner_id', 'credit_partner_id', 'debit_wh_id', 'credit_wh_id', 'cost_object_id']) addCol(t, c, 'INTEGER');
addCol('items', 'wh_id', 'INTEGER');
addCol('voucher_lines', 'months', 'INTEGER');
addCol('users', 'must_change', 'INTEGER DEFAULT 0');
// Tự đăng ký: status = active | pending (chờ duyệt) | rejected (bị từ chối)
addCol('users', 'status', "TEXT DEFAULT 'active'");
addCol('users', 'contact', 'TEXT');        // email hoặc số điện thoại người đăng ký tự khai
addCol('users', 'reg_ip', 'TEXT');
addCol('users', 'reviewed_by', 'INTEGER');
addCol('users', 'reviewed_at', 'TEXT');
addCol('users', 'review_note', 'TEXT');
// Quyền riêng: nhân viên được tự tạo doanh nghiệp mới (tự thành Quản lý DN đó; chỉ quản trị xóa được DN)
addCol('users', 'can_create_company', 'INTEGER DEFAULT 0');
addCol('audit_log', 'ip', 'TEXT');
for (const c of ['voucher_id', 'line_no', 'line_id']) addCol('assets', c, 'INTEGER');
// dữ liệu cũ: chép đối tượng chung sang vế phù hợp
db.exec(`UPDATE journal SET debit_partner_id = partner_id WHERE partner_id IS NOT NULL AND debit_partner_id IS NULL AND credit_partner_id IS NULL AND (debit GLOB '13*' OR debit GLOB '14*' OR debit GLOB '33*' OR debit GLOB '34*');
UPDATE journal SET credit_partner_id = partner_id WHERE partner_id IS NOT NULL AND credit_partner_id IS NULL AND (credit GLOB '13*' OR credit GLOB '14*' OR credit GLOB '33*' OR credit GLOB '34*');`);
for (const c of db.prepare('SELECT id FROM companies WHERE id NOT IN (SELECT company_id FROM warehouses)').all())
  db.prepare("INSERT INTO warehouses (company_id, code, name) VALUES (?, 'KHO01', 'Kho chính')").run(c.id);
// dữ liệu cũ chưa có kho: gán kho đầu tiên của DN
const W = "(SELECT MIN(id) FROM warehouses w WHERE w.company_id = journal.company_id)";
db.exec(`UPDATE journal SET debit_wh_id = ${W} WHERE debit_wh_id IS NULL AND item_id IS NOT NULL AND kind IN ('stock_in','open_stock');
UPDATE voucher_lines SET credit_wh_id = (SELECT MIN(w.id) FROM warehouses w JOIN vouchers v ON v.company_id = w.company_id WHERE v.id = voucher_lines.voucher_id)
  WHERE credit_wh_id IS NULL AND item_id IS NOT NULL AND voucher_id IN (SELECT id FROM vouchers WHERE type IN ('BAN','XK'));`);
// Bút toán ghi TK 111/112 nhưng chưa gắn quỹ tiền (nghiệp vụ khác): gắn quỹ đầu tiên cùng số hiệu TK
const CA = side => `(SELECT MIN(ca.id) FROM cash_accounts ca WHERE ca.company_id = journal.company_id AND journal.${side} GLOB ca.account_code || '*')`;
db.exec(`UPDATE journal SET debit_cash_id = ${CA('debit')} WHERE debit_cash_id IS NULL AND debit GLOB '11[12]*';
UPDATE journal SET credit_cash_id = ${CA('credit')} WHERE credit_cash_id IS NULL AND credit GLOB '11[12]*';`);

let txDepth = 0;
function tx(fn) {
  if (txDepth > 0) { txDepth++; try { return fn(); } finally { txDepth--; } }
  db.exec('BEGIN'); txDepth = 1;
  try { const r = fn(); db.exec('COMMIT'); return r; }
  catch (e) { db.exec('ROLLBACK'); throw e; }
  finally { txDepth = 0; }
}

module.exports = { db, tx, DB_PATH };
