'use strict';
// Hợp đồng dịch vụ kế toán ATA ký với khách hàng, phí dịch vụ phải thu, nhắc hết hạn, so sánh khối lượng chứng từ với mức phí
const { db, tx } = require('./db');

db.exec(`CREATE TABLE IF NOT EXISTS contracts (
  id INTEGER PRIMARY KEY, company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  number TEXT, sign_date TEXT, start_date TEXT NOT NULL, end_date TEXT, services TEXT,
  fee REAL NOT NULL DEFAULT 0, cycle TEXT NOT NULL DEFAULT 'M', vat_rate REAL DEFAULT 0, max_vouchers INTEGER, pay_days INTEGER DEFAULT 10,
  contact TEXT, note TEXT, active INTEGER DEFAULT 1, created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS fee_bills (
  id INTEGER PRIMARY KEY, contract_id INTEGER NOT NULL REFERENCES contracts(id) ON DELETE CASCADE, company_id INTEGER NOT NULL,
  period TEXT NOT NULL, amount REAL NOT NULL, vat REAL DEFAULT 0, issue_date TEXT, due_date TEXT, paid REAL DEFAULT 0, paid_date TEXT, invoice_no TEXT, note TEXT,
  UNIQUE (contract_id, period)
);`);

const iso = d => d.toISOString().slice(0, 10);
const addDays = (d, n) => iso(new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5));
const CYCLE = { M: 'Hằng tháng', Q: 'Hằng quý', Y: 'Hằng năm' };
const r0 = n => Math.round(+n || 0);

// Kỳ thu phí chứa tháng ym theo chu kỳ hợp đồng
function periodOf(ym, cycle) {
  const [y, m] = ym.split('-').map(Number);
  if (cycle === 'Q') { const q = Math.floor((m - 1) / 3) + 1; return { key: `${y}-Q${q}`, from: `${y}-${String(q * 3 - 2).padStart(2, '0')}-01`, label: `Quý ${q}/${y}` }; }
  if (cycle === 'Y') return { key: `${y}`, from: `${y}-01-01`, label: `Năm ${y}` };
  return { key: ym, from: `${ym}-01`, label: `Tháng ${String(m).padStart(2, '0')}/${y}` };
}

function norm(b) {
  const o = {
    company_id: +b.company_id, number: String(b.number || '').slice(0, 50), sign_date: b.sign_date || null, start_date: b.start_date, end_date: b.end_date || null,
    services: String(b.services || '').slice(0, 500), fee: r0(b.fee), cycle: ['M', 'Q', 'Y'].includes(b.cycle) ? b.cycle : 'M', vat_rate: +b.vat_rate || 0,
    max_vouchers: b.max_vouchers === '' || b.max_vouchers == null ? null : Math.max(0, Math.round(+b.max_vouchers)), pay_days: b.pay_days === '' || b.pay_days == null ? 10 : Math.max(0, Math.round(+b.pay_days)),
    contact: String(b.contact || '').slice(0, 200), note: String(b.note || '').slice(0, 500), active: b.active === false || b.active === 0 ? 0 : 1,
  };
  if (!o.company_id || !db.prepare('SELECT 1 FROM companies WHERE id=?').get(o.company_id)) throw new Error('Chọn khách hàng (doanh nghiệp)');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(o.start_date || '')) throw new Error('Nhập ngày bắt đầu hợp đồng');
  if (o.end_date && o.end_date < o.start_date) throw new Error('Ngày hết hạn trước ngày bắt đầu');
  if (o.fee < 0) throw new Error('Phí dịch vụ không hợp lệ');
  return o;
}
const F = ['company_id', 'number', 'sign_date', 'start_date', 'end_date', 'services', 'fee', 'cycle', 'vat_rate', 'max_vouchers', 'pay_days', 'contact', 'note', 'active'];
function save(b, userId, id) {
  const o = norm(b);
  if (id) { db.prepare(`UPDATE contracts SET ${F.map(f => f + '=?').join(', ')} WHERE id=?`).run(...F.map(f => o[f]), id); return id; }
  return Number(db.prepare(`INSERT INTO contracts (${F.join(', ')}, created_by) VALUES (${F.map(() => '?').join(', ')}, ?)`).run(...F.map(f => o[f]), userId).lastInsertRowid);
}
function remove(id) { db.prepare('DELETE FROM contracts WHERE id=?').run(id); }

// Số chứng từ thực tế từng tháng (để so với khối lượng trong hợp đồng)
function volume(companyId, from, to) {
  return db.prepare("SELECT substr(date,1,7) ym, COUNT(*) n FROM vouchers WHERE company_id=? AND date BETWEEN ? AND ? AND (purpose IS NULL OR purpose NOT LIKE 'KHPB:%') AND description NOT LIKE 'Kết chuyển cuối kỳ%' GROUP BY ym").all(companyId, from, to);
}

function list(today = iso(new Date())) {
  const rows = db.prepare(`SELECT k.*, c.name company_name, c.tax_code, u.full_name staff_name, u.username staff_user FROM contracts k JOIN companies c ON c.id=k.company_id LEFT JOIN users u ON u.id=c.staff_id ORDER BY c.name, k.start_date DESC`).all();
  const bills = db.prepare('SELECT contract_id, COALESCE(SUM(amount+vat-paid),0) owed, COALESCE(SUM(CASE WHEN due_date<? AND amount+vat-paid>0.5 THEN amount+vat-paid ELSE 0 END),0) overdue FROM fee_bills GROUP BY contract_id').all(today);
  const bm = Object.fromEntries(bills.map(b => [b.contract_id, b]));
  const from12 = addDays(today, -365);
  return rows.map(k => {
    const days = k.end_date ? Math.round((Date.parse(k.end_date) - Date.parse(today)) / 864e5) : null;
    const vf = from12 > k.start_date ? from12 : k.start_date, vol = volume(k.company_id, vf, today);
    const months = Math.max(1, (+today.slice(0, 4) - +vf.slice(0, 4)) * 12 + (+today.slice(5, 7) - +vf.slice(5, 7)) + 1);
    const avg = Math.round(vol.reduce((s, v) => s + v.n, 0) / months);
    const maxM = vol.reduce((m, v) => Math.max(m, v.n), 0);
    const monthlyFee = k.cycle === 'Q' ? k.fee / 3 : k.cycle === 'Y' ? k.fee / 12 : k.fee;
    return { ...k, days_left: days, expired: days !== null && days < 0, expiring: days !== null && days >= 0 && days <= 30, owed: r0(bm[k.id]?.owed), overdue: r0(bm[k.id]?.overdue),
      avg_vouchers: avg, max_month_vouchers: maxM, over_volume: !!(k.max_vouchers && avg > k.max_vouchers), fee_per_voucher: avg ? r0(monthlyFee / avg) : null,
      suggest_fee: k.max_vouchers && avg > k.max_vouchers ? r0(k.fee * avg / k.max_vouchers / 10000) * 10000 : null };
  });
}

// Lập phí phải thu cho kỳ chứa tháng ym (các hợp đồng còn hiệu lực, đúng chu kỳ)
function generate(ym) {
  if (!/^\d{4}-\d{2}$/.test(ym || '')) throw new Error('Chọn tháng');
  let n = 0;
  tx(() => {
    for (const k of db.prepare('SELECT * FROM contracts WHERE active=1').all()) {
      const P = periodOf(ym, k.cycle);
      if (k.cycle === 'Q' && ![1, 4, 7, 10].includes(+ym.slice(5))) continue; // phí quý lập vào tháng đầu quý
      if (k.cycle === 'Y' && ym.slice(5) !== '01' && ym !== k.start_date.slice(0, 7)) continue;
      if (k.start_date > `${ym}-31` || (k.end_date && k.end_date < `${ym}-01`)) continue;
      const issue = `${ym}-01`;
      const r = db.prepare('INSERT OR IGNORE INTO fee_bills (contract_id, company_id, period, amount, vat, issue_date, due_date) VALUES (?,?,?,?,?,?,?)')
        .run(k.id, k.company_id, P.key, k.fee, r0(k.fee * (k.vat_rate || 0) / 100), issue, addDays(issue, k.pay_days ?? 10));
      n += Number(r.changes);
    }
  });
  return { created: n };
}
function bills(q = {}) {
  const w = [], a = [];
  if (q.company_id) { w.push('b.company_id=?'); a.push(+q.company_id); }
  if (q.status === 'open') w.push('b.amount+b.vat-b.paid>0.5');
  if (q.from) { w.push('b.issue_date>=?'); a.push(q.from); }
  if (q.to) { w.push('b.issue_date<=?'); a.push(q.to); }
  return db.prepare(`SELECT b.*, c.name company_name, k.number contract_no FROM fee_bills b JOIN companies c ON c.id=b.company_id JOIN contracts k ON k.id=b.contract_id ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY b.issue_date DESC, c.name LIMIT 2000`).all(...a);
}
function updateBill(id, b) {
  const x = db.prepare('SELECT * FROM fee_bills WHERE id=?').get(id); if (!x) throw new Error('Không tìm thấy khoản phí');
  const paid = b.paid === undefined ? x.paid : Math.max(0, r0(b.paid));
  db.prepare('UPDATE fee_bills SET amount=?, vat=?, paid=?, paid_date=?, invoice_no=?, note=?, due_date=? WHERE id=?')
    .run(b.amount === undefined ? x.amount : r0(b.amount), b.vat === undefined ? x.vat : r0(b.vat), paid, paid ? (b.paid_date || x.paid_date || iso(new Date())) : null, b.invoice_no ?? x.invoice_no, b.note ?? x.note, b.due_date || x.due_date, id);
  return { ok: true };
}
function removeBill(id) { db.prepare('DELETE FROM fee_bills WHERE id=?').run(id); }
// Nhắc trên menu: số hợp đồng hết hạn trong 30 ngày, số khoản phí quá hạn
function alerts(today = iso(new Date())) {
  const exp = db.prepare("SELECT COUNT(*) n FROM contracts WHERE active=1 AND end_date IS NOT NULL AND end_date<=?").get(addDays(today, 30)).n;
  const od = db.prepare('SELECT COUNT(*) n FROM fee_bills WHERE due_date<? AND amount+vat-paid>0.5').get(today).n;
  return { expiring: exp, overdue_bills: od };
}

module.exports = { save, remove, list, generate, bills, updateBill, removeBill, alerts, periodOf, CYCLE };
