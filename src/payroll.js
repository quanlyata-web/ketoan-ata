'use strict';
// Tiền lương, bảo hiểm bắt buộc, thuế TNCN khấu trừ tại nguồn
// Căn cứ (kiểm tra 12/2026):
// - Luật Thuế TNCN số 109/2025/QH15: biểu lũy tiến 5 bậc (đến 10tr 5%; 10-30tr 10%; 30-60tr 20%; 60-100tr 30%; trên 100tr 35%), áp dụng thu nhập từ tiền lương, tiền công từ kỳ tính thuế 2026.
// - Nghị quyết 110/2025/UBTVQH15: giảm trừ bản thân 15,5 triệu đồng/tháng, người phụ thuộc 6,2 triệu đồng/người/tháng (từ kỳ tính thuế 2026).
// - Luật BHXH số 41/2024/QH15, Luật BHYT, Luật Việc làm: NLĐ 8% BHXH + 1,5% BHYT + 1% BHTN; DN 17% BHXH + 0,5% TNLĐ-BNN + 3% BHYT + 1% BHTN; KPCĐ 2% (Luật Công đoàn 2024).
// - Mức trần BHXH, BHYT: 20 lần lương cơ sở (lương cơ sở 2.530.000 đ từ 01/7/2026 theo Nghị định 161/2026/NĐ-CP); trần BHTN: 20 lần lương tối thiểu vùng (NĐ 293/2025/NĐ-CP).
// Các tỷ lệ lưu theo từng DN, sửa được khi có văn bản mới.
const { db, tx } = require('./db');
const { saveVoucher } = require('./posting');

db.exec(`CREATE TABLE IF NOT EXISTS employees (
  id INTEGER PRIMARY KEY, company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  code TEXT NOT NULL, name TEXT NOT NULL, tax_code TEXT, id_no TEXT, position TEXT, dept TEXT,
  contract TEXT NOT NULL DEFAULT 'HD', resident INTEGER DEFAULT 1, salary REAL DEFAULT 0, ins_salary REAL DEFAULT 0,
  allow_tax REAL DEFAULT 0, allow_free REAL DEFAULT 0, dependents INTEGER DEFAULT 0, insured INTEGER DEFAULT 1, union_fee INTEGER DEFAULT 0,
  exp_account TEXT, start_date TEXT, end_date TEXT, active INTEGER DEFAULT 1, note TEXT, UNIQUE (company_id, code)
);
CREATE TABLE IF NOT EXISTS payrolls (
  id INTEGER PRIMARY KEY, company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE, period TEXT NOT NULL,
  data TEXT NOT NULL, voucher_id INTEGER, created_by INTEGER, updated_at TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE (company_id, period)
);
CREATE TABLE IF NOT EXISTS payroll_cfg (company_id INTEGER PRIMARY KEY REFERENCES companies(id) ON DELETE CASCADE, data TEXT NOT NULL);`);

const r0 = n => Math.round(+n || 0);
const DEFAULT_CFG = {
  std_days: 26, self_ded: 15500000, dep_ded: 6200000, base_wage: 2530000, region_min: 5310000,
  e_bhxh: 8, e_bhyt: 1.5, e_bhtn: 1, c_bhxh: 17.5, c_bhyt: 3, c_bhtn: 1, c_kpcd: 2, union_rate: 1, casual_rate: 10, casual_min: 2000000,
};
const BRACKETS = [[10e6, 5], [30e6, 10], [60e6, 20], [100e6, 30], [Infinity, 35]];
function pitProgressive(ti, months = 1) {
  let tax = 0, prev = 0;
  for (const [cap, rate] of BRACKETS) { const c = cap * months; if (ti <= prev) break; tax += (Math.min(ti, c) - prev) * rate / 100; prev = c; }
  return r0(tax);
}

function cfg(cid) {
  const r = db.prepare('SELECT data FROM payroll_cfg WHERE company_id=?').get(cid);
  let d = {}; try { d = r ? JSON.parse(r.data) : {}; } catch { }
  return { ...DEFAULT_CFG, ...d };
}
function saveCfg(cid, body) {
  const d = {}; for (const k of Object.keys(DEFAULT_CFG)) if (body[k] !== undefined && body[k] !== '') d[k] = Math.max(0, +body[k] || 0);
  db.prepare('INSERT INTO payroll_cfg (company_id, data) VALUES (?,?) ON CONFLICT(company_id) DO UPDATE SET data=excluded.data').run(cid, JSON.stringify(d));
  return cfg(cid);
}

// Tài khoản theo chế độ kế toán
function accounts(company) {
  const has = c => !!db.prepare('SELECT 1 FROM accounts WHERE company_id=? AND code=?').get(company.id, c);
  const dn = ['TT99', 'TT200'].includes(company.regime);
  return { salary: has('3341') ? '3341' : '334', bhxh: '3383', bhyt: '3384', bhtn: dn ? '3386' : '3385', kpcd: '3382', pit: '3335', exp: dn ? '6421' : '6422' };
}

const EMP_FIELDS = ['code', 'name', 'tax_code', 'id_no', 'position', 'dept', 'contract', 'resident', 'salary', 'ins_salary', 'allow_tax', 'allow_free', 'dependents', 'insured', 'union_fee', 'exp_account', 'start_date', 'end_date', 'active', 'note'];
function listEmp(cid) { return db.prepare('SELECT * FROM employees WHERE company_id=? ORDER BY active DESC, code').all(cid); }
function saveEmp(company, b, id) {
  const o = {};
  for (const f of EMP_FIELDS) o[f] = b[f] === undefined || b[f] === '' ? null : b[f];
  o.code = String(o.code || '').trim(); o.name = String(o.name || '').trim();
  if (!o.code || !o.name) throw new Error('Nhập mã và họ tên nhân viên');
  o.contract = ['HD', 'TV'].includes(o.contract) ? o.contract : 'HD';
  for (const f of ['salary', 'ins_salary', 'allow_tax', 'allow_free']) o[f] = Math.max(0, r0(o[f]));
  o.dependents = Math.max(0, Math.min(20, +o.dependents || 0));
  for (const f of ['resident', 'insured', 'active']) o[f] = o[f] === null ? 1 : (+o[f] ? 1 : 0);
  o.union_fee = +o.union_fee ? 1 : 0;
  if (o.exp_account && !/^6\d{2,5}$|^154$|^241\d*$|^627\d*$|^622\d*$/.test(o.exp_account)) throw new Error('TK chi phí lương không hợp lệ (6xx, 154, 241)');
  const cols = EMP_FIELDS;
  if (id) db.prepare(`UPDATE employees SET ${cols.map(c => c + '=?').join(',')} WHERE id=? AND company_id=?`).run(...cols.map(c => o[c]), id, company.id);
  else id = Number(db.prepare(`INSERT INTO employees (company_id, ${cols.join(',')}) VALUES (?, ${cols.map(() => '?').join(',')})`).run(company.id, ...cols.map(c => o[c])).lastInsertRowid);
  return id;
}
function removeEmp(cid, id) {
  const used = db.prepare('SELECT data FROM payrolls WHERE company_id=?').all(cid).some(p => { try { return JSON.parse(p.data).rows.some(r => r.emp_id === id); } catch { return false; } });
  if (used) db.prepare('UPDATE employees SET active=0 WHERE id=? AND company_id=?').run(id, cid);
  else db.prepare('DELETE FROM employees WHERE id=? AND company_id=?').run(id, cid);
  return { deactivated: used };
}

// Tính một dòng lương
function calcRow(e, inp, C) {
  const days = inp.days !== undefined && inp.days !== '' ? +inp.days : C.std_days;
  const basic = r0(e.salary * Math.min(days, C.std_days * 2) / (C.std_days || 26));
  const ot = r0(inp.ot), bonus = r0(inp.bonus), ot_free = r0(inp.ot_free);
  const allow_tax = inp.allow_tax !== undefined && inp.allow_tax !== '' ? r0(inp.allow_tax) : r0(e.allow_tax);
  const allow_free = inp.allow_free !== undefined && inp.allow_free !== '' ? r0(inp.allow_free) : r0(e.allow_free);
  const gross = basic + allow_tax + allow_free + ot + bonus;
  const insured = e.contract === 'HD' && e.insured;
  const capS = 20 * C.base_wage, capU = 20 * C.region_min, base = insured ? (e.ins_salary || e.salary) : 0;
  const bS = Math.min(base, capS), bU = Math.min(base, capU);
  const e_bhxh = r0(bS * C.e_bhxh / 100), e_bhyt = r0(bS * C.e_bhyt / 100), e_bhtn = r0(bU * C.e_bhtn / 100);
  const c_bhxh = r0(bS * C.c_bhxh / 100), c_bhyt = r0(bS * C.c_bhyt / 100), c_bhtn = r0(bU * C.c_bhtn / 100), c_kpcd = insured ? r0(bS * C.c_kpcd / 100) : 0;
  const union = e.union_fee ? r0(Math.min(base || e.salary, 10 * C.base_wage) * C.union_rate / 100) : 0;
  const ins_emp = e_bhxh + e_bhyt + e_bhtn;
  const taxable = Math.max(0, gross - allow_free - ot_free); // thu nhập chịu thuế (trừ phụ cấp không chịu thuế, phần tiền làm thêm giờ được miễn)
  let ded = 0, ti = 0, pit = 0;
  if (e.contract === 'HD' && e.resident) {
    ded = C.self_ded + C.dep_ded * (e.dependents || 0);
    ti = Math.max(0, taxable - ins_emp - ded - union);
    pit = pitProgressive(ti);
  } else if (e.contract === 'TV' && e.resident) { pit = taxable >= C.casual_min ? r0(taxable * C.casual_rate / 100) : 0; ti = taxable; }
  else { pit = r0(taxable * 20 / 100); ti = taxable; } // cá nhân không cư trú: 20% trên thu nhập chịu thuế
  if (inp.pit_override !== undefined && inp.pit_override !== '') pit = r0(inp.pit_override);
  const advance = r0(inp.advance), other_ded = r0(inp.other_ded);
  const net = gross - ins_emp - union - pit - advance - other_ded;
  return { emp_id: e.id, code: e.code, name: e.name, tax_code: e.tax_code, contract: e.contract, resident: e.resident, dependents: e.dependents || 0, exp_account: e.exp_account,
    days, salary: e.salary, basic, allow_tax, allow_free, ot, ot_free, bonus, gross, ins_base: base, e_bhxh, e_bhyt, e_bhtn, ins_emp, union, c_bhxh, c_bhyt, c_bhtn, c_kpcd, ins_co: c_bhxh + c_bhyt + c_bhtn + c_kpcd,
    taxable, ded, ti, pit, advance, other_ded, net, input: inp };
}

function getPayroll(cid, period) {
  const p = db.prepare('SELECT * FROM payrolls WHERE company_id=? AND period=?').get(cid, period);
  if (!p) return null;
  const d = JSON.parse(p.data);
  const v = p.voucher_id ? db.prepare('SELECT id, number, date FROM vouchers WHERE id=?').get(p.voucher_id) : null;
  return { ...d, id: p.id, voucher: v, updated_at: p.updated_at };
}

// Xem trước bảng lương: lấy số đã lưu (nếu có) làm số nhập, tính lại theo hồ sơ nhân viên hiện tại
function preview(company, period, inputs) {
  if (!/^\d{4}-\d{2}$/.test(period)) throw new Error('Kỳ lương không hợp lệ');
  const C = cfg(company.id), saved = getPayroll(company.id, period);
  const first = period + '-01', last = new Date(Date.UTC(+period.slice(0, 4), +period.slice(5, 7), 0)).toISOString().slice(0, 10);
  const emps = listEmp(company.id).filter(e => (e.active || saved?.rows.some(r => r.emp_id === e.id)) && (!e.start_date || e.start_date <= last) && (!e.end_date || e.end_date >= first));
  const inpOf = e => inputs?.[e.id] || saved?.rows.find(r => r.emp_id === e.id)?.input || {};
  const rows = emps.map(e => calcRow(e, inpOf(e), C));
  const sum = f => rows.reduce((s, r) => s + (r[f] || 0), 0);
  const tot = Object.fromEntries(['basic', 'allow_tax', 'allow_free', 'ot', 'bonus', 'gross', 'e_bhxh', 'e_bhyt', 'e_bhtn', 'ins_emp', 'union', 'c_bhxh', 'c_bhyt', 'c_bhtn', 'c_kpcd', 'ins_co', 'taxable', 'ti', 'pit', 'advance', 'other_ded', 'net'].map(f => [f, sum(f)]));
  return { period, cfg: C, acc: accounts(company), rows, tot, saved: saved ? { voucher: saved.voucher, updated_at: saved.updated_at } : null };
}

// Lưu bảng lương và lập chứng từ hạch toán (ghi đè chứng từ cũ của kỳ)
function post(company, userId, period, inputs) {
  const pv = preview(company, period, inputs);
  if (!pv.rows.length) throw new Error('Chưa có nhân viên trong kỳ');
  const A = pv.acc, [y, m] = period.split('-');
  const date = new Date(Date.UTC(+y, +m, 0)).toISOString().slice(0, 10);
  if (company.locked_until && date <= company.locked_until) throw new Error('Kỳ kế toán đã khóa sổ đến ngày ' + company.locked_until);
  return tx(() => {
    const old = db.prepare('SELECT voucher_id FROM payrolls WHERE company_id=? AND period=?').get(company.id, period);
    let oldNo = null;
    if (old?.voucher_id) { oldNo = db.prepare('SELECT number FROM vouchers WHERE id=?').get(old.voucher_id)?.number; db.prepare('DELETE FROM journal WHERE voucher_id=?').run(old.voucher_id); db.prepare('DELETE FROM vouchers WHERE id=?').run(old.voucher_id); }
    const L = [], byExp = {};
    for (const r of pv.rows) { const ea = r.exp_account || A.exp; byExp[ea] = byExp[ea] || { gross: 0, ins: 0 }; byExp[ea].gross += r.gross; byExp[ea].ins += r.ins_co; }
    for (const [ea, x] of Object.entries(byExp)) {
      if (x.gross) L.push({ account: ea, account2: A.salary, amount: x.gross, cp_group: 'b', description: `Tiền lương phải trả tháng ${m}/${y}` });
    }
    const T = pv.tot;
    const pairs = [[A.bhxh, T.c_bhxh, 'BHXH (gồm TNLĐ-BNN) DN đóng'], [A.bhyt, T.c_bhyt, 'BHYT DN đóng'], [A.bhtn, T.c_bhtn, 'BHTN DN đóng'], [A.kpcd, T.c_kpcd, 'Kinh phí công đoàn']];
    // Bảo hiểm DN đóng: phân theo TK chi phí theo tỷ lệ
    const totIns = T.ins_co;
    for (const [acc, amt, desc] of pairs) {
      if (!amt) continue; let left = amt; const ents = Object.entries(byExp).filter(([, x]) => x.ins);
      ents.forEach(([ea, x], i) => { const a = i === ents.length - 1 ? left : r0(amt * x.ins / totIns); left -= a; if (a) L.push({ account: ea, account2: acc, amount: a, cp_group: 'b', description: `${desc} tháng ${m}/${y}` }); });
    }
    if (T.e_bhxh) L.push({ account: A.salary, account2: A.bhxh, amount: T.e_bhxh, description: `Khấu trừ BHXH người lao động tháng ${m}/${y}` });
    if (T.e_bhyt) L.push({ account: A.salary, account2: A.bhyt, amount: T.e_bhyt, description: `Khấu trừ BHYT người lao động tháng ${m}/${y}` });
    if (T.e_bhtn) L.push({ account: A.salary, account2: A.bhtn, amount: T.e_bhtn, description: `Khấu trừ BHTN người lao động tháng ${m}/${y}` });
    if (T.union) L.push({ account: A.salary, account2: A.kpcd, amount: T.union, description: `Khấu trừ đoàn phí công đoàn tháng ${m}/${y}` });
    if (T.pit) L.push({ account: A.salary, account2: A.pit, amount: T.pit, description: `Khấu trừ thuế TNCN tháng ${m}/${y}` });
    if (T.advance) L.push({ account: A.salary, account2: '141', amount: T.advance, description: `Trừ tạm ứng vào lương tháng ${m}/${y}` });
    if (T.other_ded) L.push({ account: A.salary, account2: '1388', amount: T.other_ded, description: `Khoản khấu trừ khác vào lương tháng ${m}/${y}` });
    const vid = saveVoucher(company, userId, { type: 'KHAC', date, number: oldNo, purpose: 'LUONG:' + period, description: `Hạch toán tiền lương, bảo hiểm, thuế TNCN tháng ${m}/${y}`, lines: L });
    const data = JSON.stringify({ period, cfg: pv.cfg, acc: A, rows: pv.rows, tot: pv.tot });
    db.prepare(`INSERT INTO payrolls (company_id, period, data, voucher_id, created_by) VALUES (?,?,?,?,?)
      ON CONFLICT(company_id, period) DO UPDATE SET data=excluded.data, voucher_id=excluded.voucher_id, created_by=excluded.created_by, updated_at=CURRENT_TIMESTAMP`).run(company.id, period, data, vid, userId);
    return { voucher_id: vid, lines: L.length };
  });
}
function removePayroll(company, period) {
  return tx(() => {
    const p = db.prepare('SELECT * FROM payrolls WHERE company_id=? AND period=?').get(company.id, period);
    if (!p) return { ok: true };
    if (p.voucher_id) { const v = db.prepare('SELECT date FROM vouchers WHERE id=?').get(p.voucher_id); if (v && company.locked_until && v.date <= company.locked_until) throw new Error('Kỳ đã khóa sổ'); db.prepare('DELETE FROM journal WHERE voucher_id=?').run(p.voucher_id); db.prepare('DELETE FROM vouchers WHERE id=?').run(p.voucher_id); }
    db.prepare('DELETE FROM payrolls WHERE id=?').run(p.id);
    return { ok: true };
  });
}

// Tổng hợp thuế TNCN đã khấu trừ theo tháng/quý (số liệu lập Mẫu 05/KK-TNCN) hoặc năm (05/QTT-TNCN và bảng kê 05-1, 05-2)
function pitReport(company, from, to) {
  const ps = db.prepare('SELECT period, data FROM payrolls WHERE company_id=? AND period BETWEEN ? AND ? ORDER BY period').all(company.id, from.slice(0, 7), to.slice(0, 7)).map(p => JSON.parse(p.data));
  const per = {};
  for (const p of ps) for (const r of p.rows) {
    const k = r.emp_id; const o = per[k] = per[k] || { emp_id: k, code: r.code, name: r.name, tax_code: r.tax_code, contract: r.contract, resident: r.resident, months: 0, dep_months: 0, taxable: 0, ins_emp: 0, union: 0, ded: 0, pit: 0, gross: 0 };
    o.months++; o.dep_months += r.dependents || 0; o.taxable += r.taxable; o.ins_emp += r.ins_emp; o.union += r.union || 0; o.ded += r.ded; o.pit += r.pit; o.gross += r.gross;
  }
  const rows = Object.values(per);
  const C = cfg(company.id);
  const isYear = from.slice(5) === '01-01' && to.slice(5) === '12-31' && from.slice(0, 4) === to.slice(0, 4);
  if (isYear) for (const o of rows.filter(x => x.contract === 'HD' && x.resident)) {
    // Quyết toán thay: giảm trừ bản thân đủ 12 tháng, người phụ thuộc theo số tháng thực tế đã tính; biểu thuế năm = biểu tháng × 12
    o.ded_year = C.self_ded * 12 + C.dep_ded * o.dep_months;
    o.ti_year = Math.max(0, o.taxable - o.ins_emp - o.union - o.ded_year);
    o.pit_year = pitProgressive(o.ti_year, 12);
    o.diff = o.pit_year - o.pit;
  }
  const S = (f, filt = () => true) => rows.filter(filt).reduce((s, r) => s + (r[f] || 0), 0);
  const res = x => x.resident && x.contract === 'HD', cas = x => x.resident && x.contract === 'TV', non = x => !x.resident;
  const summary = {
    so_nld: rows.length, so_cu_tru_hd: rows.filter(res).length,
    so_ca_nhan_khau_tru: rows.filter(x => x.pit > 0).length,
    tnct: S('taxable'), tnct_cu_tru_hd: S('taxable', res), tnct_thoi_vu: S('taxable', cas), tnct_khong_cu_tru: S('taxable', non),
    tnct_khau_tru: S('taxable', x => x.pit > 0),
    thue: S('pit'), thue_cu_tru_hd: S('pit', res), thue_thoi_vu: S('pit', cas), thue_khong_cu_tru: S('pit', non),
    bh: S('ins_emp'),
  };
  if (isYear) Object.assign(summary, { thue_qt: S('pit_year', res), chenh_lech: S('diff', res) });
  return { from, to, isYear, months: ps.map(p => p.period), rows, summary };
}

module.exports = { cfg, saveCfg, listEmp, saveEmp, removeEmp, preview, post, getPayroll, removePayroll, pitReport, pitProgressive, DEFAULT_CFG };
