'use strict';
// Thuế thu nhập doanh nghiệp: tạm tính theo quý và quyết toán năm (cấu trúc theo Mẫu 03/TNDN)
// Căn cứ: Luật Thuế TNDN số 67/2025/QH15 (hiệu lực 01/10/2025, áp dụng từ kỳ tính thuế năm 2025):
//   Điều 10 thuế suất 20%; 15% nếu tổng doanh thu năm trước ≤ 3 tỷ đồng; 17% nếu > 3 tỷ đến ≤ 50 tỷ đồng.
// Mẫu 03/TNDN, 04/TNDN: Thông tư 89/2026/TT-BTC (thay TT 80/2021/TT-BTC). Thời hạn tạm nộp quý: ngày cuối tháng đầu quý sau.
const { db } = require('./db');
const R = require('./reports');

db.exec(`CREATE TABLE IF NOT EXISTS cit_years (
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE, year INTEGER NOT NULL,
  data TEXT NOT NULL DEFAULT '{}', updated_by INTEGER, updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (company_id, year))`);

const r0 = n => Math.round(+n || 0);
const NUMS = ['b_nd_khac', 'b_tang_khac', 'b_giam', 'b15', 'c2', 'c3', 'c5', 'mien_giam', 'tam_nop', 'dt_nam_truoc', 'thue_suat'];
const sw = (a, ps) => ps.some(p => a.startsWith(p));
const qEnd = (y, q) => new Date(Date.UTC(y, q * 3, 0)).toISOString().slice(0, 10);
const qDeadline = (y, q) => new Date(Date.UTC(y, q * 3 + 1, 0)).toISOString().slice(0, 10); // ngày cuối tháng đầu quý sau

function load(cid, year) {
  const r = db.prepare('SELECT data FROM cit_years WHERE company_id=? AND year=?').get(cid, year);
  try { return r ? JSON.parse(r.data) : {}; } catch { return {}; }
}
function save(cid, year, body, uid) {
  const d = {};
  for (const k of NUMS) if (body[k] !== undefined && body[k] !== null && body[k] !== '') d[k] = k === 'thue_suat' ? Math.max(0, Math.min(50, +body[k] || 0)) : r0(body[k]);
  d.loai = Array.isArray(body.loai) ? body.loai.map(String).filter(s => /^\d+\|\d+$/.test(s)).slice(0, 5000) : [];
  d.ghi_chu = String(body.ghi_chu || '').slice(0, 2000);
  db.prepare(`INSERT INTO cit_years (company_id, year, data, updated_by, updated_at) VALUES (?,?,?,?,CURRENT_TIMESTAMP)
    ON CONFLICT(company_id, year) DO UPDATE SET data=excluded.data, updated_by=excluded.updated_by, updated_at=CURRENT_TIMESTAMP`).run(cid, year, JSON.stringify(d), uid);
  return d;
}

function suggestRate(dt) { return dt <= 3e9 ? 15 : dt <= 50e9 ? 17 : 20; }

function build(company, year) {
  year = +year || new Date().getFullYear();
  if (company.regime === 'HKD') throw new Error('Hộ kinh doanh không nộp thuế TNDN (nộp thuế TNCN theo TT 152/2025/TT-BTC).');
  if (company.regime === 'TT24') throw new Error('Đơn vị hành chính sự nghiệp (TT24) không áp dụng màn hình này.');
  const c = new R.Ctx(company.id), from = `${year}-01-01`, to = `${year}-12-31`, saved = load(company.id, year);
  const prev = R.pnl(c, `${year - 1}-01-01`, `${year - 1}-12-31`);
  const prevRev = r0(prev.rev - prev.giamtru), hasPrev = c.rows.some(r => r.src !== 'open' && r.date.startsWith(String(year - 1)));
  const head = { company: { name: company.name, tax_code: company.tax_code, address: company.address, regime: company.regime }, year, saved, updated: db.prepare('SELECT updated_at FROM cit_years WHERE company_id=? AND year=?').get(company.id, year)?.updated_at || null };

  // Tính theo tỷ lệ % doanh thu (TT58 nhóm 1, 3)
  if (company.cit_method === 'TL') {
    const bl = Object.fromEntries(c.lines.map(l => [l.id, l])), g = {};
    for (const r of c.rows) if (r.kind === 'revenue' && r.date >= from && r.date <= to) {
      const k = r.bl_id || 0; g[k] = g[k] || { name: bl[k]?.name || 'Chưa chọn ngành nghề', pct: +bl[k]?.cit_pct || 0, rev: 0 }; g[k].rev += r.amount;
    }
    const groups = Object.values(g).map(x => ({ ...x, rev: r0(x.rev), tax: r0(x.rev * x.pct / 100) }));
    const quarters = [1, 2, 3, 4].map(q => {
      const a = `${year}-${String(q * 3 - 2).padStart(2, '0')}-01`, b = qEnd(year, q);
      return { q, from: a, to: b, deadline: qDeadline(year, q), tax: r0(R.citCalc(c, a, b)) };
    });
    return { ...head, method: 'TL', groups, total: groups.reduce((s, x) => s + x.tax, 0), quarters };
  }

  // Theo thu nhập tính thuế
  const p = R.pnl(c, from, to);
  const vInfo = Object.fromEntries(db.prepare(`SELECT id, type, has_invoice FROM vouchers WHERE company_id=? AND date BETWEEN ? AND ?`).all(company.id, from, to).map(v => [v.id, v]));
  const EXP = ['632', '635', '641', '642', '811'], m = {};
  for (const r of c.period(from, to)) {
    if (r.debit.startsWith('911') || r.credit.startsWith('911') || !r.voucher_id) continue;
    let acc, sgn = 1;
    if (sw(r.debit, EXP)) acc = r.debit; else if (sw(r.credit, EXP)) { acc = r.credit; sgn = -1; } else continue;
    if (acc.startsWith('632') && r.kind === 'stock_out') continue; // giá vốn hàng bán xuất kho: không đưa vào danh sách rà soát
    const k = `${r.voucher_id}|${acc}`;
    if (!m[k]) {
      const v = vInfo[r.voucher_id] || {}, flags = [];
      if (v.type === 'MUA' && !v.has_invoice) flags.push('Không có hóa đơn');
      if (acc.startsWith('811')) flags.push('Chi phí khác (tiền phạt, vi phạm, chi không liên quan SXKD?)');
      m[k] = { key: k, voucher_id: r.voucher_id, number: r.vnumber, date: r.date, account: acc, description: r.description, partner: c.partnerName(r.debit_partner_id || r.credit_partner_id || r.partner_id), amount: 0, flags };
    }
    m[k].amount += sgn * r.amount;
  }
  const loai = new Set(saved.loai || []);
  const lines = Object.values(m).filter(x => r0(x.amount)).map(x => ({ ...x, amount: r0(x.amount), excluded: loai.has(x.key) }))
    .sort((a, b) => (b.flags.length - a.flags.length) || (a.date < b.date ? -1 : 1)).slice(0, 3000);
  const ndAuto = lines.filter(x => x.excluded).reduce((s, x) => s + x.amount, 0);

  const sv = k => r0(saved[k]);
  const dtNamTruoc = saved.dt_nam_truoc !== undefined ? sv('dt_nam_truoc') : prevRev;
  const rateSuggest = suggestRate(dtNamTruoc), rate = saved.thue_suat !== undefined ? +saved.thue_suat : rateSuggest;
  const v = {};
  v.a1 = r0(p.profit);
  v.b_nd = ndAuto + sv('b_nd_khac');
  v.b_tang = v.b_nd + sv('b_tang_khac');
  v.b_giam = sv('b_giam');
  v.b13 = v.a1 + v.b_tang - v.b_giam;
  v.b15 = sv('b15'); v.b14 = v.b13 - v.b15;
  v.c1 = v.b14; v.c2 = Math.min(sv('c2'), Math.max(0, v.c1));
  v.c3 = Math.min(sv('c3'), Math.max(0, v.c1 - v.c2));
  v.c4 = v.c1 - v.c2 - v.c3;
  v.c5 = Math.min(sv('c5'), Math.max(0, r0(v.c4 * 0.1)));
  v.c6 = v.c4 - v.c5;
  v.thue = r0(Math.max(0, v.c6) * rate / 100);
  v.mien_giam = Math.min(sv('mien_giam'), v.thue);
  v.phai_nop = v.thue - v.mien_giam;

  // Số đã tạm nộp: Nợ 3334 đối ứng tiền, từ 01/4 năm nay đến 31/01 năm sau (quý 1 → quý 4); số đã ghi tay thì dùng số ghi tay
  const paidRows = c.rows.filter(r => r.debit.startsWith('3334') && (r.debit_cash_id || r.credit_cash_id || sw(r.credit, ['111', '112'])));
  const paidIn = (a, b) => r0(paidRows.filter(r => r.date >= a && r.date <= b).reduce((s, r) => s + r.amount, 0));
  const tamNopAuto = paidIn(`${year}-04-01`, `${year + 1}-01-31`);
  v.tam_nop = saved.tam_nop !== undefined ? sv('tam_nop') : tamNopAuto;
  v.con_phai_nop = v.phai_nop - v.tam_nop;
  v.ty_le_tam_nop = v.phai_nop > 0 ? Math.round(v.tam_nop / v.phai_nop * 1000) / 10 : null;

  // Tạm tính theo quý: lợi nhuận lũy kế × thuế suất (chưa điều chỉnh), trừ số đã tạm nộp các quý trước
  let cum = 0;
  const quarters = [1, 2, 3, 4].map(q => {
    const b = qEnd(year, q), lk = r0(R.pnl(c, from, b).profit), est = r0(Math.max(0, lk) * rate / 100);
    const row = { q, to: b, deadline: qDeadline(year, q), profit_lk: lk, tax_lk: est, tam_nop_ky: Math.max(0, est - cum), paid_by_deadline: paidIn(`${year}-04-01`, qDeadline(year, q)) };
    cum = Math.max(cum, est); return row;
  });

  // Gợi ý lỗ các năm trước được chuyển (tối đa 5 năm liên tục)
  const losses = [];
  for (let y = year - 5; y < year; y++) {
    const s = load(company.id, y), pp = R.pnl(c, `${y}-01-01`, `${y}-12-31`);
    if (!c.rows.some(r => r.src !== 'open' && r.date.startsWith(String(y)))) continue;
    if (pp.profit < 0) losses.push({ year: y, loss: r0(-pp.profit), saved: !!Object.keys(s).length });
  }

  return { ...head, method: 'TN', v, rate, rate_suggest: rateSuggest, rate_company: +company.cit_rate || 0, dt_nam_truoc: dtNamTruoc, dt_nam_truoc_auto: prevRev, has_prev: hasPrev,
    doanh_thu: r0(p.rev - p.giamtru), thu_nhap_khac: r0(p.other), chi_phi: r0(p.totalCp), tam_nop_auto: tamNopAuto, lines, quarters, losses,
    deadline_qt: `${year + 1}-03-31` };
}

module.exports = { build, save, load, suggestRate };
