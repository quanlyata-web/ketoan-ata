'use strict';
// Rà soát sai sót trước khi khóa sổ, nộp tờ khai
const { db } = require('./db');
const { recalcCosts } = require('./posting');

const VAT_CASH_LIMIT = 5000000; // Luật Thuế GTGT số 48/2024/QH15, Điều 14: HĐ mua từ 5 triệu đồng (giá có thuế) phải thanh toán không dùng tiền mặt

function run(company, from, to) {
  const cid = company.id, out = [];
  const add = (level, title, law, items) => { if (items.length) out.push({ level, title, law, count: items.length, items: items.slice(0, 100) }); };
  const vlink = (v, text) => ({ text, voucher_id: v.voucher_id ?? v.id });
  recalcCosts(cid);

  // 1. Quỹ tiền âm (theo ngày)
  for (const ca of db.prepare('SELECT * FROM cash_accounts WHERE company_id=?').all(cid)) {
    const rows = db.prepare(`SELECT date, SUM(CASE WHEN debit_cash_id=? THEN amount ELSE 0 END) - SUM(CASE WHEN credit_cash_id=? THEN amount ELSE 0 END) d
      FROM journal WHERE company_id=? AND (debit_cash_id=? OR credit_cash_id=?) AND date<=? GROUP BY date ORDER BY date`).all(ca.id, ca.id, cid, ca.id, ca.id, to);
    let bal = 0, first = null;
    for (const r of rows) { bal += r.d; if (bal < -0.5 && r.date >= from && !first) first = { date: r.date, bal }; }
    if (first) add('error', `${ca.name}: số dư âm`, ca.kind === 'TM' ? 'Quỹ tiền mặt không thể âm: thường do thiếu phiếu thu, rút tiền gửi về quỹ hoặc ghi sai ngày.' : 'Tài khoản ngân hàng âm: kiểm tra sao kê, thiếu chứng từ thu.',
      [{ text: `Âm từ ngày ${first.date.split('-').reverse().join('/')}: ${Math.round(first.bal).toLocaleString('vi-VN')} đ`, report: 'TIEN' }]);
  }

  // 2. Tồn kho âm
  const neg = [];
  for (const it of db.prepare("SELECT * FROM items WHERE company_id=? AND kind<>'DV'").all(cid)) {
    const rows = db.prepare(`SELECT date, SUM(CASE WHEN item_id=? AND kind IN ('stock_in','open_stock') THEN qty ELSE 0 END) - SUM(CASE WHEN item_id=? AND kind='stock_out' THEN qty ELSE 0 END) q
      FROM journal WHERE company_id=? AND item_id=? AND date<=? GROUP BY date ORDER BY date`).all(it.id, it.id, cid, it.id, to);
    let q = 0; for (const r of rows) { q += r.q; if (q < -1e-6 && r.date >= from) { neg.push({ text: `${it.code} – ${it.name}: âm ${(-q).toLocaleString('vi-VN')} ${it.unit || ''} ngày ${r.date.split('-').reverse().join('/')}`, report: 'KHO' }); break; } }
  }
  add('error', 'Hàng tồn kho âm (xuất nhiều hơn tồn)', 'Thiếu hóa đơn mua vào / phiếu nhập kho, hoặc nhập sai mã hàng. Giá vốn tính sai khi kho âm.', neg);

  // 3. Hóa đơn trùng số
  const dups = db.prepare(`SELECT v.type, v.invoice_no, COALESCE(v.inv_series,'') s, COALESCE(p.tax_code, p.name, '') pk, GROUP_CONCAT(v.number, ', ') nums, MIN(v.id) id, COUNT(*) n
    FROM vouchers v LEFT JOIN partners p ON p.id=v.partner_id WHERE v.company_id=? AND v.type IN ('BAN','MUA') AND COALESCE(v.invoice_no,'')<>'' AND v.date BETWEEN ? AND ?
    GROUP BY v.type, ltrim(v.invoice_no,'0'), s, pk HAVING n>1`).all(cid, from, to);
  add('error', 'Hóa đơn bị nhập trùng', 'Cùng đối tác, cùng ký hiệu và số hóa đơn được hạch toán nhiều lần.', dups.map(d => vlink(d, `${d.type === 'BAN' ? 'Bán ra' : 'Mua vào'} HĐ ${d.s} số ${d.invoice_no}: chứng từ ${d.nums}`)));

  // 4. Hóa đơn thiếu số / đối tác thiếu MST
  const noInv = db.prepare(`SELECT v.*, p.name pn FROM vouchers v LEFT JOIN partners p ON p.id=v.partner_id WHERE v.company_id=? AND v.type IN ('BAN','MUA') AND v.has_invoice=1 AND COALESCE(v.invoice_no,'')='' AND v.date BETWEEN ? AND ? ORDER BY v.date`).all(cid, from, to);
  add('warn', 'Chứng từ hóa đơn chưa nhập số hóa đơn', 'Bổ sung số, ký hiệu hóa đơn để đối chiếu với dữ liệu hóa đơn điện tử và lên bảng kê.', noInv.map(v => vlink(v, `${v.number} ngày ${v.date.split('-').reverse().join('/')} – ${v.pn || ''}`)));
  const noTax = db.prepare(`SELECT v.*, p.name pn FROM vouchers v JOIN partners p ON p.id=v.partner_id WHERE v.company_id=? AND v.type='MUA' AND v.has_invoice=1 AND v.vat_total>0 AND COALESCE(p.tax_code,'')='' AND v.date BETWEEN ? AND ? ORDER BY v.date`).all(cid, from, to);
  add('warn', 'Nhà cung cấp trên hóa đơn có thuế GTGT nhưng thiếu MST', 'Hóa đơn GTGT mua vào phải ghi MST người bán; khai MST trong danh mục để lên bảng kê, tờ khai.', noTax.map(v => vlink(v, `${v.number} – ${v.pn}`)));
  const noPartner = db.prepare(`SELECT DISTINCT v.id, v.number, v.date, j.debit, j.credit FROM journal j JOIN vouchers v ON v.id=j.voucher_id WHERE j.company_id=? AND j.date BETWEEN ? AND ?
    AND ((j.debit GLOB '13[16]*' OR j.debit GLOB '33[16]*') AND j.debit_partner_id IS NULL OR (j.credit GLOB '13[16]*' OR j.credit GLOB '33[16]*') AND j.credit_partner_id IS NULL) ORDER BY v.date LIMIT 100`).all(cid, from, to);
  add('warn', 'Bút toán công nợ (131, 331) chưa chọn đối tượng', 'Không lên được sổ chi tiết công nợ theo từng khách hàng, nhà cung cấp.', noPartner.map(v => vlink(v, `${v.number} ngày ${v.date.split('-').reverse().join('/')}: Nợ ${v.debit} / Có ${v.credit}`)));

  // 5. Mua hàng từ 5 triệu đồng thanh toán bằng tiền mặt
  if (company.vat_method === 'KT' || !['TT58', 'HKD'].includes(company.regime) || (company.regime === 'TT58' && [2, 4].includes(+company.tt58_group)) || (company.regime === 'HKD' && +company.tt58_group === 3)) {
    const cashBuy = db.prepare(`SELECT v.*, p.name pn FROM vouchers v JOIN cash_accounts c ON c.id=v.cash_account_id LEFT JOIN partners p ON p.id=v.partner_id
      WHERE v.company_id=? AND v.type='MUA' AND c.kind='TM' AND v.total + v.vat_total >= ? AND v.date BETWEEN ? AND ? ORDER BY v.date`).all(cid, VAT_CASH_LIMIT, from, to);
    const cashPay = db.prepare(`SELECT j.voucher_id, v.number, j.date, j.amount, p.name pn FROM journal j JOIN vouchers v ON v.id=j.voucher_id JOIN cash_accounts c ON c.id=j.credit_cash_id LEFT JOIN partners p ON p.id=j.debit_partner_id
      WHERE j.company_id=? AND c.kind='TM' AND j.debit GLOB '331*' AND j.amount >= ? AND j.date BETWEEN ? AND ? ORDER BY j.date`).all(cid, VAT_CASH_LIMIT, from, to);
    add('warn', 'Mua hàng từ 5 triệu đồng trở lên trả bằng tiền mặt',
      'Không đủ điều kiện khấu trừ thuế GTGT đầu vào (Điều 14 Luật Thuế GTGT số 48/2024/QH15) và có thể bị loại khỏi chi phí được trừ khi tính thuế TNDN. Nên chuyển khoản.',
      [...cashBuy.map(v => vlink(v, `${v.number} ngày ${v.date.split('-').reverse().join('/')} – ${v.pn || ''}: ${Math.round(v.total + v.vat_total).toLocaleString('vi-VN')} đ`)),
       ...cashPay.map(v => vlink(v, `${v.number} ngày ${v.date.split('-').reverse().join('/')} trả ${v.pn || 'NCC'} bằng tiền mặt: ${Math.round(v.amount).toLocaleString('vi-VN')} đ`))]);
  }

  // 6. Khấu hao, phân bổ chưa trích
  const months = []; for (let d = new Date(from.slice(0, 7) + '-01T00:00:00Z'); d.toISOString().slice(0, 10) <= to; d.setUTCMonth(d.getUTCMonth() + 1)) months.push(d.toISOString().slice(0, 7));
  const today = new Date().toISOString().slice(0, 7);
  const assets = db.prepare('SELECT * FROM assets WHERE company_id=?').all(cid), miss = [];
  for (const m of months) {
    if (m >= today) continue;
    const due = assets.filter(a => a.start_date && a.start_date.slice(0, 7) <= m && (!a.stop_date || a.stop_date.slice(0, 7) >= m));
    if (due.length && !db.prepare('SELECT 1 FROM dep_entries WHERE company_id=? AND period=? LIMIT 1').get(cid, m)) miss.push({ text: `Tháng ${m.split('-').reverse().join('/')}: chưa chạy khấu hao, phân bổ (${due.length} tài sản / khoản chi phí)`, page: 'khauhao' });
  }
  add('warn', 'Chưa trích khấu hao TSCĐ, phân bổ chi phí trả trước', 'Chạy ở mục Tài sản > Khấu hao, phân bổ trước khi khóa sổ.', miss);

  // 7. Công nợ bất thường: NCC dư Nợ, khách hàng dư Có
  const ap = db.prepare(`SELECT p.id, p.code, p.name, SUM(CASE WHEN j.credit GLOB '331*' THEN j.amount ELSE 0 END) - SUM(CASE WHEN j.debit GLOB '331*' THEN j.amount ELSE 0 END) bal
    FROM journal j JOIN partners p ON p.id = COALESCE(j.credit_partner_id, j.debit_partner_id) WHERE j.company_id=? AND j.date<=? AND (j.debit GLOB '331*' OR j.credit GLOB '331*') GROUP BY p.id HAVING bal < -0.5`).all(cid, to);
  add('info', 'Nhà cung cấp dư Nợ (đã trả trước hoặc trả thừa)', 'Kiểm tra lại: có thể thiếu hóa đơn mua vào tương ứng.', ap.map(p => ({ text: `${p.code} – ${p.name}: ${Math.round(-p.bal).toLocaleString('vi-VN')} đ`, report: 'CONGNO' })));
  const ar = db.prepare(`SELECT p.id, p.code, p.name, SUM(CASE WHEN j.debit GLOB '131*' THEN j.amount ELSE 0 END) - SUM(CASE WHEN j.credit GLOB '131*' THEN j.amount ELSE 0 END) bal
    FROM journal j JOIN partners p ON p.id = COALESCE(j.debit_partner_id, j.credit_partner_id) WHERE j.company_id=? AND j.date<=? AND (j.debit GLOB '131*' OR j.credit GLOB '131*') GROUP BY p.id HAVING bal < -0.5`).all(cid, to);
  add('info', 'Khách hàng dư Có (ứng trước hoặc trả thừa)', 'Kiểm tra lại: có thể thiếu hóa đơn bán ra tương ứng (xuất hóa đơn khi nhận tiền ứng trước đối với dịch vụ).', ar.map(p => ({ text: `${p.code} – ${p.name}: ${Math.round(-p.bal).toLocaleString('vi-VN')} đ`, report: 'CONGNO' })));

  return { from, to, checks: out, ok: !out.some(c => c.level === 'error') };
}

module.exports = { run };
