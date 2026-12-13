'use strict';
// In phiếu thu (01-TT), phiếu chi (02-TT), phiếu nhập kho (01-VT), phiếu xuất kho (02-VT) từ bút toán của chứng từ.
// Chứng từ kế toán phải có đủ nội dung tại Điều 16 Luật Kế toán số 88/2015/QH13; mẫu tham khảo theo chế độ kế toán DN áp dụng.
const { db } = require('./db');
const { isSimple } = require('./charts');
const { recalcCosts } = require('./posting');

const DIGITS = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];
function read3(n, full) {
  const h = Math.floor(n / 100), t = Math.floor(n % 100 / 10), u = n % 10, w = [];
  if (full || h) w.push(DIGITS[h] + ' trăm');
  if (t > 1) { w.push(DIGITS[t] + ' mươi'); if (u === 1) w.push('mốt'); else if (u === 5) w.push('lăm'); else if (u) w.push(DIGITS[u]); }
  else if (t === 1) { w.push('mười'); if (u === 5) w.push('lăm'); else if (u) w.push(DIGITS[u]); }
  else if (u) { if (full || h) w.push('lẻ'); w.push(DIGITS[u]); }
  return w.join(' ');
}
// Đọc số tiền bằng chữ: 1.250.000 -> "Một triệu hai trăm năm mươi nghìn đồng"
function words(amount) {
  let n = Math.round(Math.abs(+amount || 0));
  if (!n) return 'Không đồng';
  const units = ['', ' nghìn', ' triệu', ' tỷ', ' nghìn tỷ', ' triệu tỷ'];
  const groups = []; while (n > 0) { groups.push(n % 1000); n = Math.floor(n / 1000); }
  const parts = [];
  for (let i = groups.length - 1; i >= 0; i--) if (groups[i]) parts.push(read3(groups[i], i < groups.length - 1) + units[i]);
  const s = parts.join(' ').replace(/\s+/g, ' ').trim();
  return (amount < 0 ? 'Âm ' : '') + s.charAt(0).toUpperCase() + s.slice(1) + ' đồng';
}

const KIND = { PT: 'Phiếu thu', PC: 'Phiếu chi', NK: 'Phiếu nhập kho', XK: 'Phiếu xuất kho' };
const FORM = { PT: '01-TT', PC: '02-TT', NK: '01-VT', XK: '02-VT' };

// kinds: mảng PT/PC/NK/XK; vids: danh sách id chứng từ (hoặc null = theo kỳ from..to)
function docs(company, { vids, from, to, kinds }) {
  recalcCosts(company.id); // giá xuất kho bình quân tính lại trước khi in phiếu xuất
  const cid = company.id, want = new Set(kinds && kinds.length ? kinds : Object.keys(KIND)), simple = isSimple(company);
  const vs = vids ? db.prepare(`SELECT v.*, p.name pname, p.address paddr, p.tax_code ptax FROM vouchers v LEFT JOIN partners p ON p.id=v.partner_id WHERE v.company_id=? AND v.id IN (${vids.map(() => '?').join(',') || 'NULL'}) ORDER BY v.date, v.id`).all(cid, ...vids)
    : db.prepare(`SELECT v.*, p.name pname, p.address paddr, p.tax_code ptax FROM vouchers v LEFT JOIN partners p ON p.id=v.partner_id WHERE v.company_id=? AND v.date BETWEEN ? AND ? ORDER BY v.date, v.id`).all(cid, from, to);
  if (!vs.length) return [];
  const ids = vs.map(v => v.id);
  const J = db.prepare(`SELECT j.*, i.code icode, i.name iname, i.unit, w.name wname, c.kind ckind_d, c2.kind ckind_c,
      pd.name pdname, pc.name pcname, pd.address pdaddr, pc.address pcaddr
    FROM journal j LEFT JOIN items i ON i.id=j.item_id LEFT JOIN warehouses w ON w.id=COALESCE(j.debit_wh_id, j.credit_wh_id)
    LEFT JOIN cash_accounts c ON c.id=j.debit_cash_id LEFT JOIN cash_accounts c2 ON c2.id=j.credit_cash_id
    LEFT JOIN partners pd ON pd.id=j.debit_partner_id LEFT JOIN partners pc ON pc.id=j.credit_partner_id
    WHERE j.company_id=? AND j.voucher_id IN (${ids.map(() => '?').join(',')}) ORDER BY j.id`).all(cid, ...ids);
  const byV = new Map(); for (const j of J) (byV.get(j.voucher_id) || byV.set(j.voucher_id, []).get(j.voucher_id)).push(j);
  const out = [];
  const accs = (rows, side) => [...new Set(rows.map(r => r[side]).filter(Boolean))].join(', ');
  for (const v of vs) {
    const rows = byV.get(v.id) || [];
    const base = { voucher_id: v.id, number: v.number, date: v.date, description: v.description || '', invoice_no: v.invoice_no };
    // Tiền mặt (chỉ quỹ tiền mặt, không lập phiếu cho tiền gửi ngân hàng)
    const tIn = rows.filter(r => r.ckind_d === 'TM' && r.credit && !r.credit.startsWith('111'));
    const tOut = rows.filter(r => r.ckind_c === 'TM' && r.debit && !r.debit.startsWith('111'));
    const tTr = rows.filter(r => r.ckind_d === 'TM' && r.ckind_c === 'TM');
    const person = (rs, side) => rs.map(r => side === 'c' ? r.pcname : r.pdname).find(Boolean) || v.pname || '';
    const addr = (rs, side) => rs.map(r => side === 'c' ? r.pcaddr : r.pdaddr).find(Boolean) || v.paddr || '';
    if (want.has('PT') && tIn.length) {
      const amt = tIn.reduce((s, r) => s + r.amount, 0);
      out.push({ ...base, kind: 'PT', form: FORM.PT, title: 'PHIẾU THU', person: person(tIn, 'c'), address: addr(tIn, 'c'), reason: v.description || tIn[0].description || '', amount: amt, words: words(amt), debit: simple ? '' : accs(tIn, 'debit'), credit: simple ? '' : accs(tIn, 'credit') });
    }
    if (want.has('PC') && tOut.length) {
      const amt = tOut.reduce((s, r) => s + r.amount, 0);
      out.push({ ...base, kind: 'PC', form: FORM.PC, title: 'PHIẾU CHI', person: person(tOut, 'd'), address: addr(tOut, 'd'), reason: v.description || tOut[0].description || '', amount: amt, words: words(amt), debit: simple ? '' : accs(tOut, 'debit'), credit: simple ? '' : accs(tOut, 'credit') });
    }
    void tTr;
    const lineOf = r => ({ code: r.icode || '', name: r.iname || r.description || '', unit: r.unit || '', qty: r.qty || 0, price: r.qty ? r.amount / r.qty : 0, amount: r.amount });
    const sIn = rows.filter(r => r.kind === 'stock_in' && r.item_id);
    if (want.has('NK') && sIn.length) {
      const amt = sIn.reduce((s, r) => s + r.amount, 0);
      out.push({ ...base, kind: 'NK', form: FORM.NK, title: 'PHIẾU NHẬP KHO', person: v.pname || '', reason: v.description || '', warehouse: sIn[0].wname || '', lines: sIn.map(lineOf), amount: amt, words: words(amt), debit: simple ? '' : accs(sIn, 'debit'), credit: simple ? '' : accs(sIn, 'credit') });
    }
    const sOut = rows.filter(r => r.kind === 'stock_out' && r.item_id);
    if (want.has('XK') && sOut.length) {
      const amt = sOut.reduce((s, r) => s + r.amount, 0);
      out.push({ ...base, kind: 'XK', form: FORM.XK, title: 'PHIẾU XUẤT KHO', person: v.pname || '', reason: v.description || '', warehouse: sOut[0].wname || '', lines: sOut.map(lineOf), amount: amt, words: words(amt), debit: simple ? '' : accs(sOut, 'debit'), credit: simple ? '' : accs(sOut, 'credit') });
    }
  }
  // Số phiếu: dùng số chứng từ gốc, phiếu thu/chi/nhập/xuất cùng chứng từ thì thêm tiền tố loại phiếu
  return out;
}

module.exports = { docs, words, KIND };
