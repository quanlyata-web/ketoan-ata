'use strict';
// Hạn thanh toán, tuổi nợ phải thu (131) / phải trả (331); tách ngắn hạn – dài hạn theo kỳ hạn còn lại tại ngày báo cáo
const { db } = require('./db');
for (const [t, c] of [['vouchers', 'due_date TEXT'], ['partners', 'pay_days INTEGER']]) { try { db.exec(`ALTER TABLE ${t} ADD COLUMN ${c}`); } catch { } }
for (const c of ['pay_days INTEGER DEFAULT 30']) { try { db.exec('ALTER TABLE companies ADD COLUMN ' + c); } catch { } }

const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const diff = (a, b) => Math.round((Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / 864e5);
const sw = (a, ps) => ps.some(p => (a || '').startsWith(p));
const BUCKETS = [['chua_den_han', 'Chưa đến hạn', -1e9, 0], ['qh30', 'Quá hạn 1–30 ngày', 1, 30], ['qh60', '31–60 ngày', 31, 60], ['qh90', '61–90 ngày', 61, 90], ['qh180', '91–180 ngày', 91, 180], ['qh365', '181–365 ngày', 181, 365], ['qh_tren1nam', 'Trên 1 năm', 366, 1e9]];

// Khoản nợ còn lại theo từng đối tượng, phân bổ thanh toán theo nguyên tắc nhập trước – trả trước (FIFO)
// side 'R' = phải thu (Nợ 131 tăng), 'P' = phải trả (Có 331 tăng)
function openItems(c, side, to) {
  const pfx = side === 'R' ? ['131'] : ['331'];
  const defDays = c.company.pay_days ?? 30;
  const by = new Map();
  for (const r of c.rows) {
    if (r.date > to) break;
    const inc = side === 'R' ? sw(r.debit, pfx) : sw(r.credit, pfx), dec = side === 'R' ? sw(r.credit, pfx) : sw(r.debit, pfx);
    if (!inc && !dec) continue;
    const pidInc = side === 'R' ? (r.debit_partner_id || r.partner_id || 0) : (r.credit_partner_id || r.partner_id || 0);
    const pidDec = side === 'R' ? (r.credit_partner_id || r.partner_id || 0) : (r.debit_partner_id || r.partner_id || 0);
    if (inc) {
      const p = c.partners[pidInc], days = p?.pay_days ?? defDays;
      const due = r.src === 'open' ? r.date : (r.vdue || addDays(r.vdate || r.date, days));
      const st = by.get(pidInc) || by.set(pidInc, { items: [], credit: 0 }).get(pidInc);
      const same = r.voucher_id && st.items.find(x => x.voucher_id === r.voucher_id && x.han === due);
      if (same) { same.so_tien += r.amount; same.con_lai += r.amount; }
      else st.items.push({ so: r.src === 'open' ? 'SDĐK' : (r.vnumber || ''), voucher_id: r.voucher_id, ngay: r.src === 'open' ? '' : r.date, han: due, so_tien: r.amount, con_lai: r.amount });
    }
    if (dec) { const st = by.get(pidDec) || by.set(pidDec, { items: [], credit: 0 }).get(pidDec); st.credit += r.amount; }
  }
  const out = [];
  for (const [pid, st] of by) {
    let cr = st.credit;
    st.items.sort((a, b) => (a.han || '').localeCompare(b.han || ''));
    for (const it of st.items) { const u = Math.min(cr, it.con_lai); it.con_lai -= u; cr -= u; }
    const open = st.items.filter(i => i.con_lai > 0.5);
    out.push({ partner_id: pid, name: c.partners[pid]?.name || '(Không có đối tượng)', code: c.partners[pid]?.code || '', items: open, ung_truoc: Math.round(cr) });
  }
  return out;
}

function report(c, side, to) {
  const res = [];
  const tot = Object.fromEntries(BUCKETS.map(b => [b[0], 0])); let tong = 0, ung = 0;
  for (const p of openItems(c, side, to)) {
    const row = { ...p, ...Object.fromEntries(BUCKETS.map(b => [b[0], 0])), tong: 0, qua_han_lau_nhat: 0 };
    for (const it of p.items) {
      const d = diff(to, it.han); it.qua_han = Math.max(0, d);
      const b = BUCKETS.find(x => d >= x[2] && d <= x[3]) || BUCKETS[0];
      row[b[0]] += it.con_lai; row.tong += it.con_lai; row.qua_han_lau_nhat = Math.max(row.qua_han_lau_nhat, d);
    }
    if (!row.tong && !p.ung_truoc) continue;
    for (const b of BUCKETS) tot[b[0]] += row[b[0]];
    tong += row.tong; ung += p.ung_truoc;
    res.push(row);
  }
  res.sort((a, b) => b.qua_han_lau_nhat - a.qua_han_lau_nhat || b.tong - a.tong);
  return { side, to, buckets: BUCKETS.map(b => ({ key: b[0], name: b[1] })), rows: res, tong_cong: { ...tot, tong, ung_truoc: ung } };
}

// Phần còn lại của các khoản có hạn thanh toán sau 12 tháng kể từ ngày báo cáo (trình bày dài hạn trên B01-DN)
function longTerm(c, side, to) {
  const lim = addDays(to, 365); let s = 0;
  for (const p of openItems(c, side, to)) for (const it of p.items) if (it.han > lim) s += it.con_lai;
  return Math.round(s);
}

module.exports = { report, longTerm, openItems, BUCKETS };
