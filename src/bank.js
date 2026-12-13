'use strict';
// Nhập sao kê tài khoản ngân hàng (Excel .xlsx) -> chứng từ báo có / báo nợ (nghiệp vụ khác Nợ/Có TK 112)
const { db, tx } = require('./db');
const X = require('./xlsx');
const P = require('./posting');
const { mapFor, isSimple } = require('./charts');

db.exec(`CREATE TABLE IF NOT EXISTS bank_lines (
  id INTEGER PRIMARY KEY, company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  cash_account_id INTEGER NOT NULL, date TEXT NOT NULL, ref TEXT, amount REAL NOT NULL, description TEXT,
  hash TEXT NOT NULL, voucher_id INTEGER REFERENCES vouchers(id) ON DELETE SET NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (company_id, hash)
);`);

// Tiêu đề cột sao kê các ngân hàng (so khớp chứa cụm từ, không dấu)
const H = {
  date: ['ngay giao dich', 'ngay gd', 'ngay hieu luc', 'ngay ghi so', 'transaction date', 'ngay hach toan', 'ngay thuc hien', 'ngay'],
  ref: ['so tham chieu', 'so but toan', 'ma giao dich', 'so giao dich', 'so gd', 'reference', 'transaction no', 'so ct', 'ma gd'],
  out: ['so tien ghi no', 'ghi no', 'rut ra', 'phat sinh no', 'so tien rut', 'debit', 'tien ra', 'chi ra', 'no'],
  in: ['so tien ghi co', 'ghi co', 'gui vao', 'phat sinh co', 'so tien gui', 'credit', 'tien vao', 'thu vao', 'co'],
  amount: ['so tien giao dich', 'so tien', 'amount'],
  balance: ['so du', 'balance'],
  desc: ['noi dung giao dich', 'noi dung', 'dien giai', 'mo ta', 'chi tiet giao dich', 'description', 'transaction details', 'remark'],
  counter: ['ten doi ung', 'doi tac', 'ten tai khoan doi ung', 'nguoi chuyen', 'ben thu huong', 'ten nguoi nhan', 'counterparty'],
};
const ORDER = ['balance', 'out', 'in', 'ref', 'date', 'counter', 'desc', 'amount'];
const has = (h, k) => (' ' + h + ' ').includes(' ' + k + ' ');

function parse(buf) {
  for (const sh of X.read(buf)) {
    let best = null;
    for (let r = 0; r < Math.min(sh.rows.length, 30); r++) {
      const idx = {};
      (sh.rows[r] || []).forEach((cell, c) => {
        if (typeof cell !== 'string') return; const h = X.norm(cell); if (!h || h.length > 80) return;
        for (const f of ORDER) if (idx[f] === undefined && H[f].some(k => has(h, k))) { idx[f] = c; break; }
      });
      const ok = idx.date !== undefined && (idx.in !== undefined && idx.out !== undefined || idx.amount !== undefined);
      if (ok && (!best || Object.keys(idx).length > Object.keys(best.idx).length)) best = { r, idx };
    }
    if (!best) continue;
    const g = (row, f) => best.idx[f] === undefined ? null : row[best.idx[f]];
    const out = [];
    for (const row of sh.rows.slice(best.r + 1)) {
      const date = X.toDate(g(row, 'date')); if (!date) continue;
      let amt;
      if (best.idx.in !== undefined) amt = Math.round(X.toNum(g(row, 'in'))) - Math.round(Math.abs(X.toNum(g(row, 'out'))));
      else amt = Math.round(X.toNum(g(row, 'amount')));
      if (!amt) continue;
      const desc = [g(row, 'counter'), g(row, 'desc')].filter(x => x !== null && String(x).trim()).join(' – ').slice(0, 300);
      out.push({ date, ref: String(g(row, 'ref') ?? '').trim().slice(0, 60), amount: amt, description: desc });
    }
    if (out.length) return { sheet: sh.name, rows: out };
  }
  throw new Error('Không nhận ra sao kê: cần có cột Ngày giao dịch, Số tiền ghi nợ / ghi có (hoặc Rút ra / Gửi vào), Nội dung. File .xls cũ: mở bằng Excel, lưu thành .xlsx rồi tải lại.');
}

// Loại giao dịch -> TK đối ứng
const KINDS = {
  thu_kh: { name: 'Thu tiền khách hàng', dir: 1, acc: '131', partner: true },
  thu_lai: { name: 'Lãi tiền gửi', dir: 1, acc: '515' },
  gop_von: { name: 'Nhận vốn góp', dir: 1, acc: '4111' },
  vay: { name: 'Nhận tiền vay', dir: 1, acc: '3411', partner: true },
  thu_khac: { name: 'Thu khác', dir: 1, acc: '3388', partner: true },
  tra_ncc: { name: 'Trả tiền nhà cung cấp', dir: -1, acc: '331', partner: true },
  phi_nh: { name: 'Phí ngân hàng', dir: -1, acc: 'admin_exp', cp: 'd' },
  nop_thue: { name: 'Nộp thuế', dir: -1, acc: '3339' },
  luong: { name: 'Trả lương', dir: -1, acc: '334' },
  bao_hiem: { name: 'Nộp bảo hiểm', dir: -1, acc: '3383' },
  rut_tm: { name: 'Rút tiền về quỹ tiền mặt', dir: -1, acc: 'cash' },
  tra_vay: { name: 'Trả nợ vay, lãi vay', dir: -1, acc: '3411', partner: true },
  chi_khac: { name: 'Chi phí khác', dir: -1, acc: 'admin_exp', cp: 'e' },
  chuyen_tm: { name: 'Nộp tiền mặt vào tài khoản', dir: 1, acc: 'cash' },
  bo_qua: { name: 'Bỏ qua (không ghi)', dir: 0 },
};

function suggest(company, t, partners) {
  const d = X.norm(t.description), cid = company.id;
  // Đối tượng: MST trong nội dung, hoặc tên đối tượng xuất hiện trong nội dung
  let p = partners.find(x => x.tax_code && x.tax_code.length >= 10 && d.replace(/\s/g, '').includes(x.tax_code.replace(/\D/g, '')));
  if (!p) p = partners.filter(x => x.nk.length >= 6 && d.includes(x.nk)).sort((a, b) => b.nk.length - a.nk.length)[0];
  if (!p) p = partners.filter(x => x.short && x.short.length >= 4 && has(d, x.short)).sort((a, b) => b.short.length - a.short.length)[0];
  let kind;
  if (t.amount > 0) {
    if (/(lai tien gui|tra lai|interest|lai nhap goc|lai khong ky han)/.test(d)) kind = 'thu_lai';
    else if (/(nop tien mat|nop tien vao|cash deposit)/.test(d)) kind = 'chuyen_tm';
    else if (/(gop von|von gop)/.test(d)) kind = 'gop_von';
    else if (/(giai ngan|nhan no|khoan vay)/.test(d)) kind = 'vay';
    else if (p && p.is_customer) kind = 'thu_kh';
    else if (p) kind = 'thu_khac';
    else kind = 'thu_kh';
  } else {
    if (/(phi |phi$|fee|phi dich vu|phi quan ly|phi chuyen|phi sms|phi thuong nien|vat phi|charge)/.test(d + ' ') && Math.abs(t.amount) <= 2000000) kind = 'phi_nh';
    else if (/(nsnn|ngan sach|nop thue|thue gtgt|thue tndn|thue tncn|mon bai|kho bac)/.test(d)) kind = 'nop_thue';
    else if (/(bhxh|bao hiem xa hoi|bhyt|bhtn)/.test(d)) kind = 'bao_hiem';
    else if (/(luong|salary|payroll)/.test(d)) kind = 'luong';
    else if (/(rut tien mat|rut tien|atm|withdrawal)/.test(d)) kind = 'rut_tm';
    else if (/(tra no vay|thu no vay|tra lai vay|thu lai vay|tra goc)/.test(d)) kind = 'tra_vay';
    else if (p && p.is_supplier) kind = 'tra_ncc';
    else if (p) kind = 'tra_ncc';
    else kind = 'tra_ncc';
  }
  let acc = null;
  if (kind === 'nop_thue') acc = /gtgt|vat/.test(d) ? '33311' : /tndn/.test(d) ? '3334' : /tncn/.test(d) ? '3335' : '3339';
  return { kind, partner_id: p?.id || null, account: acc };
}

function analyze(company, cashId, buf) {
  const cid = company.id;
  const ca = db.prepare("SELECT * FROM cash_accounts WHERE id=? AND company_id=?").get(+cashId, cid);
  if (!ca) throw new Error('Chọn tài khoản ngân hàng');
  const { sheet, rows } = parse(buf);
  const partners = db.prepare('SELECT * FROM partners WHERE company_id=?').all(cid).map(p => { const nk = X.norm(p.name); return { ...p, nk, short: nk.replace(/^(cong ty|cty|ct)( co phan| tnhh| cp)?( mot thanh vien| mtv)?( thuong mai| dich vu| tm| dv| san xuat| sx| xay dung| xd)*\s*/, '').trim() }; });
  const seen = new Map();
  const list = rows.map((t, i) => {
    const base = `${ca.id}|${t.date}|${t.amount}|${t.ref || X.norm(t.description).slice(0, 60)}`;
    const n = (seen.get(base) || 0) + 1; seen.set(base, n);
    const hash = base + '|' + n;
    const done = db.prepare('SELECT b.voucher_id, v.number FROM bank_lines b LEFT JOIN vouchers v ON v.id=b.voucher_id WHERE b.company_id=? AND b.hash=?').get(cid, hash);
    const o = { i, ...t, hash, status: 'new', msg: '' };
    if (done) { o.status = 'done'; o.msg = done.number ? 'Đã ghi chứng từ ' + done.number : 'Đã đánh dấu bỏ qua'; }
    else {
      // Bút toán đã nhập tay cùng ngày, cùng số tiền trên tài khoản này
      const m = db.prepare(`SELECT v.number FROM journal j JOIN vouchers v ON v.id=j.voucher_id WHERE j.company_id=? AND j.date=? AND j.amount=? AND ${t.amount > 0 ? 'j.debit_cash_id' : 'j.credit_cash_id'}=? LIMIT 1`).get(cid, t.date, Math.abs(t.amount), ca.id);
      if (m) { o.status = 'match'; o.msg = 'Có thể đã nhập: chứng từ ' + m.number; }
      if (company.start_date && t.date < company.start_date) { o.status = 'error'; o.msg = 'Trước ngày bắt đầu hạch toán'; }
      if (company.locked_until && t.date <= company.locked_until) { o.status = 'error'; o.msg = 'Thuộc kỳ đã khóa sổ'; }
    }
    o.sug = suggest(company, t, partners);
    return o;
  });
  // Đối chiếu số dư: số dư sổ sách đầu kỳ sao kê
  const first = rows.reduce((m, r) => r.date < m ? r.date : m, '9999');
  const bal = db.prepare('SELECT COALESCE(SUM(CASE WHEN debit_cash_id=? THEN amount ELSE 0 END),0) - COALESCE(SUM(CASE WHEN credit_cash_id=? THEN amount ELSE 0 END),0) b FROM journal WHERE company_id=? AND date<?').get(ca.id, ca.id, cid, first).b;
  return { sheet, account: ca, rows: list, book_open: bal, from: first, total_in: rows.filter(r => r.amount > 0).reduce((s, r) => s + r.amount, 0), total_out: -rows.filter(r => r.amount < 0).reduce((s, r) => s + r.amount, 0), kinds: Object.fromEntries(Object.entries(KINDS).map(([k, v]) => [k, { name: v.name, dir: v.dir, partner: !!v.partner, acc: v.acc === 'admin_exp' ? mapFor(company.regime).admin_exp : v.acc === 'cash' ? (db.prepare("SELECT account_code FROM cash_accounts WHERE company_id=? AND kind='TM' ORDER BY id").get(cid)?.account_code || '111') : v.acc }])) };
}

// decisions: { [i]: { kind, partner_id, account } } – chỉ ghi các dòng i có trong selected
function apply(company, userId, cashId, buf, selected, decisions) {
  const A = analyze(company, cashId, buf), M = mapFor(company.regime), cid = company.id, ca = A.account;
  const cashTM = db.prepare("SELECT * FROM cash_accounts WHERE company_id=? AND kind='TM' ORDER BY id").get(cid);
  const known = new Set(db.prepare('SELECT code FROM accounts WHERE company_id=?').all(cid).map(a => a.code));
  const sel = new Set(selected.map(Number)); let created = 0, skipped = 0;
  tx(() => {
    for (const o of A.rows) {
      if (!sel.has(o.i) || !['new', 'match'].includes(o.status)) continue;
      const dc = { ...o.sug, ...(decisions[o.i] || {}) }, K = KINDS[dc.kind];
      if (!K) throw new Error(`Dòng ${o.i + 1}: loại giao dịch không hợp lệ`);
      if (dc.kind === 'bo_qua') { db.prepare('INSERT INTO bank_lines (company_id, cash_account_id, date, ref, amount, description, hash) VALUES (?,?,?,?,?,?,?)').run(cid, ca.id, o.date, o.ref, o.amount, o.description, o.hash); skipped++; continue; }
      if (K.dir * o.amount < 0) throw new Error(`Dòng ngày ${o.date}: "${K.name}" không đúng chiều tiền ${o.amount > 0 ? 'vào' : 'ra'}`);
      let acc = dc.account && !isSimple(company) ? dc.account : (dc.account || K.acc);
      if (acc === 'admin_exp') acc = M.admin_exp;
      if (acc === 'cash') { if (!cashTM) throw new Error('Chưa có quỹ tiền mặt'); acc = cashTM.account_code; }
      if (!isSimple(company) && !known.has(acc)) throw new Error(`Tài khoản ${acc} không có trong hệ thống tài khoản của DN`);
      const pid = K.partner || /^(13|33|14)/.test(acc) ? (+dc.partner_id || null) : null;
      if (/^(131|331)/.test(acc) && !pid) throw new Error(`Dòng ngày ${o.date.split('-').reverse().join('/')} (${Math.abs(o.amount).toLocaleString('vi-VN')} đ): chọn khách hàng / nhà cung cấp`);
      const amt = Math.abs(o.amount), inflow = o.amount > 0;
      const line = inflow
        ? { description: o.description.slice(0, 200), account: ca.account_code, account2: acc, amount: amt, credit_partner_id: pid }
        : { description: o.description.slice(0, 200), account: acc, account2: ca.account_code, amount: amt, debit_partner_id: pid, cp_group: K.cp || null };
      const vid = P.saveVoucher(company, userId, { type: 'KHAC', date: o.date, description: `${inflow ? 'Báo có' : 'Báo nợ'} ${ca.bank_name || ca.name}${o.ref ? ' – ' + o.ref : ''}: ${K.name}`.slice(0, 250), partner_id: pid, cash_account_id: ca.id, lines: [line] });
      db.prepare('INSERT INTO bank_lines (company_id, cash_account_id, date, ref, amount, description, hash, voucher_id) VALUES (?,?,?,?,?,?,?,?)').run(cid, ca.id, o.date, o.ref, o.amount, o.description, o.hash, vid);
      created++;
    }
  });
  return { created, skipped };
}

module.exports = { analyze, apply, parse, KINDS };
