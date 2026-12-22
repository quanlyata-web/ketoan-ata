'use strict';
require('./aging'); // tạo cột hạn thanh toán
const { db } = require('./db');
const { CP_GROUPS, cpBase } = require('./charts');
const { recalcCosts } = require('./posting');

const OPEN_DATE = '1900-01-01';
const sw = (code, prefixes) => prefixes.some(p => code.startsWith(p));
const r0 = n => Math.round(n || 0);
const prevDay = d => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() - 1); return t.toISOString().slice(0, 10); };

class Ctx {
  constructor(companyId) {
    recalcCosts(companyId);
    this.company = db.prepare('SELECT * FROM companies WHERE id=?').get(companyId);
    this.rows = db.prepare(`SELECT j.*, v.number vnumber, v.type vtype, v.date vdate, v.due_date vdue FROM journal j LEFT JOIN vouchers v ON v.id=j.voucher_id
      WHERE j.company_id=? ORDER BY j.date, j.voucher_id, j.id`).all(companyId);
    // nhóm chi phí chi tiết (vd "e.5") cộng vào nhóm S2b gốc; giữ mã chi tiết ở cp_sub
    this.cpSub = Object.fromEntries(db.prepare('SELECT * FROM cp_subgroups WHERE company_id=?').all(companyId).map(g => [g.parent + '.' + g.id, g.name]));
    for (const r of this.rows) if (r.cp_group && r.cp_group.includes('.')) { r.cp_sub = r.cp_group; r.cp_group = cpBase(r.cp_group); }
    this.accounts = db.prepare('SELECT * FROM accounts WHERE company_id=? ORDER BY code').all(companyId);
    this.accName = Object.fromEntries(this.accounts.map(a => [a.code, a.name]));
    this.partners = Object.fromEntries(db.prepare('SELECT * FROM partners WHERE company_id=?').all(companyId).map(p => [p.id, p]));
    this.items = db.prepare('SELECT * FROM items WHERE company_id=? ORDER BY code').all(companyId);
    this.cash = db.prepare('SELECT * FROM cash_accounts WHERE company_id=? ORDER BY kind DESC, id').all(companyId);
    this.lines = db.prepare('SELECT * FROM business_lines WHERE company_id=? ORDER BY id').all(companyId);
    this.whs = Object.fromEntries(db.prepare('SELECT * FROM warehouses WHERE company_id=?').all(companyId).map(w => [w.id, w]));
    this.cos = Object.fromEntries(db.prepare('SELECT * FROM cost_objects WHERE company_id=?').all(companyId).map(w => [w.id, w]));
  }
  whName(id) { return this.whs[id]?.name || ''; }
  coName(id) { return this.cos[id] ? `${this.cos[id].code} – ${this.cos[id].name}` : ''; }
  // Số dư Nợ - Có của các TK theo tiền tố, tính đến hết ngày `upto` (bao gồm), lọc thêm tùy chọn
  bal(prefixes, upto, filter) {
    let s = 0;
    for (const r of this.rows) {
      if (upto && r.date > upto) break;
      if (filter && !filter(r)) continue;
      if (sw(r.debit, prefixes)) s += r.amount;
      if (sw(r.credit, prefixes)) s -= r.amount;
    }
    return s;
  }
  // Dư theo từng đối tượng (dùng cho TK lưỡng tính 131, 331...)
  balByPartner(prefixes, upto) {
    const m = {};
    for (const r of this.rows) {
      if (upto && r.date > upto) break;
      if (sw(r.debit, prefixes)) { const k = dP(r) || 0; m[k] = (m[k] || 0) + r.amount; }
      if (sw(r.credit, prefixes)) { const k = cP(r) || 0; m[k] = (m[k] || 0) - r.amount; }
    }
    return m;
  }
  inRange(r, from, to) { return r.date >= from && r.date <= to; }
  period(from, to) { return this.rows.filter(r => r.src !== 'open' && r.date >= from && r.date <= to); }
  ref(r) { return { so: r.src === 'open' ? 'SDĐK' : (r.vnumber || ''), ngay: r.date === OPEN_DATE ? '' : r.date }; }
  partnerName(id) { return this.partners[id]?.name || ''; }
}

const dP = r => r.debit_partner_id || r.partner_id, cP = r => r.credit_partner_id || r.partner_id;
const is911 = r => r.debit.startsWith('911') || r.credit.startsWith('911');

// ===== Lợi nhuận / thuế dùng chung =====
function revenueRows(c, from, to) { return c.rows.filter(r => r.kind === 'revenue' && r.date >= from && r.date <= to); }
const HKD_FREE = 500000000; // Doanh thu năm từ 500 triệu đồng trở xuống: không chịu GTGT, không nộp TNCN (Luật Thuế TNCN số 109/2025/QH15, Luật Thuế GTGT sửa đổi)
const isHKD = c => c.company.regime === 'HKD';
function vatDirect(c, from, to) {
  if (c.company.vat_method === 'KT') return 0;
  if (isHKD(c) && +c.company.tt58_group === 1) return 0;
  const bl = Object.fromEntries(c.lines.map(l => [l.id, l]));
  return revenueRows(c, from, to).reduce((s, r) => s + r.amount * (bl[r.bl_id]?.vat_pct || 0) / 100, 0);
}
function pnl(c, from, to) {
  // doanh thu, thu nhập; chi phí theo nhóm S2b
  const rows = c.period(from, to).filter(r => !is911(r));
  let rev = 0, other = 0, giamtru = 0; const cp = Object.fromEntries(Object.keys(CP_GROUPS).map(k => [k, 0]));
  for (const r of rows) {
    if (r.credit.startsWith('511')) rev += r.amount;
    if (sw(r.debit, ['511', '521'])) giamtru += r.amount;
    if (r.credit.startsWith('521')) giamtru -= r.amount;
    if (sw(r.credit, ['515', '711'])) other += r.amount;
    if (sw(r.debit, ['515', '711'])) other -= r.amount;
    if (sw(r.debit, ['632', '635', '641', '642', '811'])) cp[r.cp_group && cp[r.cp_group] !== undefined ? r.cp_group : (r.debit === '632' ? 'a' : 'e')] += r.amount;
    if (sw(r.credit, ['632', '635', '641', '642', '811'])) cp[r.cp_group && cp[r.cp_group] !== undefined ? r.cp_group : (r.credit === '632' ? 'a' : 'e')] -= r.amount;
  }
  const vat = vatDirect(c, from, to);
  const totalCp = Object.values(cp).reduce((a, b) => a + b, 0);
  return { rev, giamtru, other, vat, cp, totalCp, income: rev - giamtru - vat + other, profit: rev - giamtru - vat + other - totalCp };
}
// Thuế TNDN tạm tính (TT58): theo tỷ lệ % doanh thu hoặc theo thu nhập tính thuế, tách theo từng năm
function citCalc(c, from, to) {
  if (from > to) return 0;
  const bl = Object.fromEntries(c.lines.map(l => [l.id, l]));
  if (isHKD(c) && +c.company.tt58_group === 1) return 0;
  if (isHKD(c) && c.company.cit_method === 'TL') return pitByRate(c, from, to);
  if (c.company.cit_method === 'TL') return revenueRows(c, from, to).reduce((s, r) => s + r.amount * (bl[r.bl_id]?.cit_pct || 0) / 100, 0);
  let total = 0;
  for (let y = +from.slice(0, 4); y <= +to.slice(0, 4); y++) {
    const a = from > `${y}-01-01` ? from : `${y}-01-01`, b = to < `${y}-12-31` ? to : `${y}-12-31`;
    const p = pnl(c, a, b).profit; if (p > 0) total += p * (c.company.cit_rate || 0) / 100;
  }
  return total;
}
// Thuế TNCN hộ kinh doanh theo tỷ lệ %: phần doanh thu vượt 500 triệu đồng/năm × tỷ lệ của ngành (trừ dần theo thứ tự ghi sổ trong năm)
function pitByRate(c, from, to) {
  const bl = Object.fromEntries(c.lines.map(l => [l.id, l])); let total = 0;
  for (let y = +from.slice(0, 4); y <= +to.slice(0, 4); y++) {
    let free = HKD_FREE;
    for (const r of revenueRows(c, `${y}-01-01`, `${y}-12-31`)) {
      const taxable = Math.max(0, r.amount - free); free = Math.max(0, free - r.amount);
      if (r.date >= from && r.date <= to) total += taxable * (bl[r.bl_id]?.cit_pct || 0) / 100;
    }
  }
  return total;
}
const START = '1900-01-02';
function paidTo(c, acc, from, to) { return c.rows.filter(r => r.date >= from && r.date <= to && r.debit.startsWith(acc) && (r.debit_cash_id || r.credit_cash_id || r.kind === 'cash')).reduce((s, r) => s + r.amount, 0); }

// ===== Sổ chung =====
function nhatKyChung(c, from, to) {
  return c.period(from, to).map(r => ({ ...c.ref(r), dien_giai: r.description, no: r.debit, co: r.credit, so_tien: r.amount, doi_tuong: c.partnerName(r.partner_id),
    dt_no: c.partnerName(r.debit_partner_id), dt_co: c.partnerName(r.credit_partner_id), kho_no: c.whName(r.debit_wh_id), kho_co: c.whName(r.credit_wh_id), thcp: c.coName(r.cost_object_id) }));
}
function soCai(c, acc, from, to) {
  const open = c.bal([acc], prevDay(from));
  const rows = []; let run = open;
  for (const r of c.period(from, to)) {
    const d = r.debit.startsWith(acc), k = r.credit.startsWith(acc);
    if (!d && !k) continue;
    if (d && k) continue; // bút toán nội bộ trong cùng TK
    run += d ? r.amount : -r.amount;
    rows.push({ ...c.ref(r), dien_giai: r.description, tk_doi_ung: d ? r.credit : r.debit, no: d ? r.amount : 0, co: k ? r.amount : 0, du: run });
  }
  return { account: acc, name: c.accName[acc] || '', open, rows, ps_no: rows.reduce((s, x) => s + x.no, 0), ps_co: rows.reduce((s, x) => s + x.co, 0), close: run };
}
function bangCanDoiTK(c, from, to) {
  const res = [];
  for (const a of c.accounts) {
    const open = c.bal([a.code], prevDay(from));
    let no = 0, co = 0;
    for (const r of c.period(from, to)) {
      const d = r.debit.startsWith(a.code), k = r.credit.startsWith(a.code);
      if (d && k) continue;
      if (d) no += r.amount; if (k) co += r.amount;
    }
    const close = open + no - co;
    if (!open && !no && !co) continue;
    res.push({ code: a.code, name: a.name, level: a.parent ? (a.code.length - 2) : 1, dk_no: open > 0 ? open : 0, dk_co: open < 0 ? -open : 0, ps_no: no, ps_co: co, ck_no: close > 0 ? close : 0, ck_co: close < 0 ? -close : 0 });
  }
  return res;
}

// ===== Sổ chi tiết dùng chung =====
function soTien(c, from, to) {
  return c.cash.map(ca => {
    const f = r => r.debit_cash_id === ca.id || r.credit_cash_id === ca.id;
    let open = 0;
    for (const r of c.rows) { if (r.date >= from) break; if (r.debit_cash_id === ca.id) open += r.amount; if (r.credit_cash_id === ca.id) open -= r.amount; }
    let run = open; const rows = [];
    for (const r of c.period(from, to)) {
      if (!f(r)) continue;
      const thu = r.debit_cash_id === ca.id ? r.amount : 0, chi = r.credit_cash_id === ca.id ? r.amount : 0;
      run += thu - chi;
      rows.push({ ...c.ref(r), dien_giai: r.description, tk_doi_ung: thu ? r.credit : r.debit, thu, chi, ton: run });
    }
    return { id: ca.id, name: ca.name, kind: ca.kind, bank_no: ca.bank_no, open, thu: rows.reduce((s, x) => s + x.thu, 0), chi: rows.reduce((s, x) => s + x.chi, 0), close: run, rows };
  });
}
function soKho(c, from, to, itemId, whId) {
  const res = [];
  for (const it of c.items.filter(i => i.kind !== 'DV' && (!itemId || i.id === +itemId))) {
    const isIn = r => r.item_id === it.id && (r.kind === 'stock_in' || r.kind === 'open_stock') && (!whId || r.debit_wh_id === +whId);
    const isOut = r => r.item_id === it.id && r.kind === 'stock_out' && (!whId || r.credit_wh_id === +whId);
    let oq = 0, ov = 0;
    for (const r of c.rows) { if (r.date >= from) break; if (isIn(r)) { oq += r.qty; ov += r.amount; } if (isOut(r)) { oq -= r.qty; ov -= r.amount; } }
    let q = oq, v = ov; const rows = [];
    for (const r of c.period(from, to)) {
      if (!isIn(r) && !isOut(r)) continue;
      const inn = isIn(r);
      q += inn ? r.qty : -r.qty; v += inn ? r.amount : -r.amount;
      rows.push({ ...c.ref(r), dien_giai: r.description, dvt: it.unit, don_gia: r.qty ? r.amount / r.qty : 0,
        nhap_sl: inn ? r.qty : 0, nhap_tt: inn ? r.amount : 0, xuat_sl: inn ? 0 : r.qty, xuat_tt: inn ? 0 : r.amount, ton_sl: q, ton_tt: v });
    }
    if (!oq && !ov && !rows.length) continue;
    res.push({ id: it.id, code: it.code, name: it.name, unit: it.unit, open_sl: oq, open_tt: ov, rows, close_sl: q, close_tt: v,
      nhap_sl: rows.reduce((s, x) => s + x.nhap_sl, 0), nhap_tt: rows.reduce((s, x) => s + x.nhap_tt, 0), xuat_sl: rows.reduce((s, x) => s + x.xuat_sl, 0), xuat_tt: rows.reduce((s, x) => s + x.xuat_tt, 0) });
  }
  return res;
}
const RECV = ['131', '1388', '141'], PAY = ['331', '3388', '3411', '3412'];
function soCongNo(c, from, to) {
  const ids = new Set(); for (const r of c.rows) { if (sw(r.debit, [...RECV, ...PAY]) && dP(r)) ids.add(dP(r)); if (sw(r.credit, [...RECV, ...PAY]) && cP(r)) ids.add(cP(r)); }
  const res = [];
  for (const pid of ids) {
    const mine = r => dP(r) === pid || cP(r) === pid;
    let openR = 0, openP = 0;
    for (const r of c.rows) { if (r.date >= from) break;
      if (dP(r) === pid) { if (sw(r.debit, RECV)) openR += r.amount; if (sw(r.debit, PAY)) openP -= r.amount; }
      if (cP(r) === pid) { if (sw(r.credit, RECV)) openR -= r.amount; if (sw(r.credit, PAY)) openP += r.amount; } }
    let rr = openR, pp = openP; const rows = [];
    for (const r of c.period(from, to)) {
      if (!mine(r)) continue;
      const dm = dP(r) === pid, cm = cP(r) === pid;
      const pt = dm && sw(r.debit, RECV) ? r.amount : 0, dt = cm && sw(r.credit, RECV) ? r.amount : 0;
      const ptr = cm && sw(r.credit, PAY) ? r.amount : 0, dtr = dm && sw(r.debit, PAY) ? r.amount : 0;
      if (!pt && !dt && !ptr && !dtr) continue;
      rr += pt - dt; pp += ptr - dtr;
      rows.push({ ...c.ref(r), dien_giai: r.description, phai_thu: pt, da_thu: dt, con_phai_thu: rr, phai_tra: ptr, da_tra: dtr, con_phai_tra: pp });
    }
    if (!openR && !openP && !rows.length) continue;
    res.push({ id: pid, name: c.partnerName(pid), code: c.partners[pid]?.code, open_thu: openR, open_tra: openP, close_thu: rr, close_tra: pp, rows });
  }
  return res.sort((a, b) => (a.code || '').localeCompare(b.code || ''));
}

// Sổ chi phí theo đối tượng tập hợp chi phí
function soTHCP(c, from, to) {
  const ids = [...new Set(c.rows.filter(r => r.cost_object_id).map(r => r.cost_object_id))];
  return ids.map(id => {
    let run = 0; const rows = [];
    for (const r of c.period(from, to)) {
      if (r.cost_object_id !== id) continue;
      if (r.debit.startsWith('154') && /^62[1-7]/.test(r.credit)) continue; // kết chuyển 62x -> 154: không tính trùng
      const d = /^(15|6|8)/.test(r.debit) ? r.amount : 0, k = /^(15|6|8)/.test(r.credit) && !/^(15|6|8)/.test(r.debit) ? r.amount : 0;
      run += d - k;
      rows.push({ ...c.ref(r), dien_giai: r.description, no: r.debit, co: r.credit, phat_sinh: d, giam: k, luy_ke: run });
    }
    return { id, name: c.coName(id), rows, total: run };
  }).filter(g => g.rows.length);
}

// ===== TT58/2026 – sổ DN siêu nhỏ =====
function soDoanhThu(c, from, to) {
  const groups = c.lines.map(l => ({ id: l.id, name: l.name, vat_pct: l.vat_pct, cit_pct: l.cit_pct, rows: [] }));
  const other = { id: null, name: 'Chưa phân loại ngành nghề', vat_pct: 0, cit_pct: 0, rows: [] };
  for (const r of revenueRows(c, from, to)) {
    const g = groups.find(x => x.id === r.bl_id) || other;
    g.rows.push({ ...c.ref(r), dien_giai: r.description, so_tien: r.amount });
  }
  const all = [...groups, ...(other.rows.length ? [other] : [])].filter(g => g.rows.length);
  for (const g of all) { g.total = g.rows.reduce((s, x) => s + x.so_tien, 0); g.vat = g.total * g.vat_pct / 100; g.cit = g.total * g.cit_pct / 100; }
  return { groups: all, total: all.reduce((s, g) => s + g.total, 0), vat: r0(all.reduce((s, g) => s + g.vat, 0)), cit: r0(all.reduce((s, g) => s + g.cit, 0)) };
}
function vatDirectBlock(c, from, to) {
  const open = -c.bal(['33311'], prevDay(from), r => r.src === 'open') + vatDirect(c, START, prevDay(from)) - paidTo(c, '33311', START, prevDay(from));
  const ps = vatDirect(c, from, to), paid = paidTo(c, '33311', from, to);
  return { dau_ky: r0(open), phai_nop: r0(ps), da_nop: r0(paid), cuoi_ky: r0(open + ps - paid) };
}
function citBlock(c, from, to) {
  const open = -c.bal(['3334'], prevDay(from), r => r.src === 'open') + citCalc(c, START, prevDay(from)) - paidTo(c, '3334', START, prevDay(from));
  const ps = citCalc(c, from, to), paid = paidTo(c, '3334', from, to);
  return { dau_ky: r0(open), phai_nop: r0(ps), da_nop: r0(paid), cuoi_ky: r0(open + ps - paid) };
}
function S1(c, from, to) { return { ...soDoanhThu(c, from, to) }; }
function S2a(c, from, to) { return { ...soDoanhThu(c, from, to), thue_gtgt: vatDirectBlock(c, from, to) }; }
function S3a(c, from, to) { return { ...soDoanhThu(c, from, to), thue_tndn: citBlock(c, from, to) }; }
function S2b(c, from, to) {
  const rows = c.period(from, to).filter(r => !is911(r));
  const thu = rows.filter(r => sw(r.credit, ['511', '515', '711'])).map(r => ({ ...c.ref(r), dien_giai: r.description, so_tien: r.amount }));
  const cp = Object.entries(CP_GROUPS).map(([k, name]) => ({ key: k, name, rows: [] }));
  for (const r of rows) {
    if (!sw(r.debit, ['632', '635', '642', '811'])) continue;
    const k = r.cp_group && CP_GROUPS[r.cp_group] ? r.cp_group : (r.debit === '632' ? 'a' : 'e');
    cp.find(x => x.key === k).rows.push({ ...c.ref(r), dien_giai: r.description, so_tien: r.amount, nhom: r.cp_sub && c.cpSub[r.cp_sub] && cpBase(r.cp_sub) === k ? c.cpSub[r.cp_sub] : null });
  }
  cp.forEach(g => {
    g.total = g.rows.reduce((s, x) => s + x.so_tien, 0);
    // "Trong đó" theo nhóm chi tiết người dùng tự thêm (chỉ để theo dõi, không đổi số liệu mẫu S2b)
    const m = {}; for (const x of g.rows) if (x.nhom) m[x.nhom] = (m[x.nhom] || 0) + x.so_tien;
    g.subs = Object.entries(m).map(([name, total]) => ({ name, total }));
  });
  const p = pnl(c, from, to);
  return { thu_nhap: thu, tong_thu_nhap: thu.reduce((s, x) => s + x.so_tien, 0), thue_gtgt_truc_tiep: r0(p.vat), chi_phi: cp, tong_chi_phi: cp.reduce((s, g) => s + g.total, 0), loi_nhuan: r0(p.profit), thue_tndn: citBlock(c, from, to) };
}
function vatPosition(c, upto) { // >0: còn phải nộp, <0: còn được khấu trừ
  return -c.bal(['1331', '1332', '33311'], upto);
}
function S3b(c, from, to) {
  const P0 = vatPosition(c, prevDay(from));
  const rows = [];
  let vin = 0, vout = 0, paid = 0, refund = 0;
  for (const r of c.period(from, to)) {
    const isIn = sw(r.debit, ['1331', '1332']) && r.kind !== 'cash' && !r.credit_cash_id || (r.kind === 'vat_in');
    if (r.kind === 'vat_in' || (sw(r.debit, ['1331', '1332']) && !r.debit_cash_id && !r.credit_cash_id && !sw(r.credit, ['33311']))) { vin += r.amount; rows.push({ ...c.ref(r), dien_giai: r.description, dau_vao: r.amount, dau_ra: 0 }); continue; }
    if (r.kind === 'vat_out' || (r.credit.startsWith('33311') && !r.debit_cash_id && !sw(r.debit, ['1331', '1332']))) { vout += r.amount; rows.push({ ...c.ref(r), dien_giai: r.description, dau_vao: 0, dau_ra: r.amount }); continue; }
    if (r.debit.startsWith('33311') && r.credit_cash_id) paid += r.amount;
    if (sw(r.credit, ['1331', '1332']) && r.debit_cash_id) refund += r.amount;
    void isIn;
  }
  const P1 = P0 + vout - vin - paid + refund;
  return { dau_ky_khau_tru: P0 < 0 ? -P0 : 0, dau_ky_phai_nop: P0 > 0 ? P0 : 0, rows, dau_vao: vin, dau_ra: vout,
    phai_nop_trong_ky: Math.max(0, vout - vin), da_nop: paid, da_hoan: refund, cuoi_ky_khau_tru: P1 < 0 ? -P1 : 0, cuoi_ky_phai_nop: P1 > 0 ? P1 : 0 };
}
function S4d(c, from, to) {
  const mk = (name, prefixes) => {
    const open = -c.bal(prefixes, prevDay(from)); let run = open; const rows = [];
    for (const r of c.period(from, to)) {
      const t = sw(r.credit, prefixes) ? r.amount : 0, g = sw(r.debit, prefixes) ? r.amount : 0; if (!t && !g) continue;
      run += t - g; rows.push({ ...c.ref(r), dien_giai: r.description, tang: t, giam: g, so_du: run });
    }
    return { name, open, rows, close: run };
  };
  const von = mk('Vốn góp của chủ sở hữu', ['411']);
  const quy = mk('Các quỹ thuộc vốn chủ sở hữu', ['418']);
  const ln = mk('Lợi nhuận sau thuế chưa phân phối', ['421']);
  const lnOpen = retainedTT58(c, prevDay(from)); const lnClose = retainedTT58(c, to);
  ln.rows.push({ so: '', ngay: to, dien_giai: 'Lợi nhuận sau thuế trong kỳ (tạm tính)', tang: r0(lnClose - lnOpen - ln.rows.reduce((s, x) => s + x.tang - x.giam, 0)), giam: 0 });
  ln.open = r0(lnOpen); ln.close = r0(lnClose);
  return { groups: [von, ln, quy] };
}
function retainedTT58(c, upto) {
  // 421 + lãi/lỗ chưa kết chuyển - thuế tính ngoài sổ (GTGT trực tiếp, TNDN tạm tính)
  const pl = -c.bal(['5', '6', '7', '8', '9'], upto);
  return -c.bal(['421'], upto) + pl - vatDirect(c, START, upto) - citCalc(c, START, upto);
}
function B01_DNSN(c, to) {
  const pr = c.balByPartner(['131'], to), pp = c.balByPartner(['331'], to);
  const pos = o => Object.values(o).filter(x => x > 0).reduce((a, b) => a + b, 0), neg = o => -Object.values(o).filter(x => x < 0).reduce((a, b) => a + b, 0);
  const v110 = c.bal(['111', '112'], to);
  const v120 = pos(pr) + pos(pp) + Math.max(0, c.bal(['138'], to)) + c.bal(['141'], to) + Math.max(0, c.bal(['334'], to)) + Math.max(0, c.bal(['338'], to));
  const v130 = c.bal(['151', '152', '153', '154', '155', '156', '157'], to);
  const v140 = c.bal(['211', '214'], to);
  const vp = vatPosition(c, to);
  const v150 = c.bal(['121', '128', '228', '242', '241', '217'], to) + (vp < 0 ? -vp : 0);
  const v310 = neg(pr) + neg(pp) + Math.max(0, -c.bal(['334'], to)) + Math.max(0, -c.bal(['338'], to)) + Math.max(0, -c.bal(['138'], to)) - c.bal(['335', '341', '352', '353', '356', '336'], to);
  const vatDirectPayable = -c.bal(['33311'], to, r => r.src === 'open') + vatDirect(c, START, to) - paidTo(c, '33311', START, to);
  const citPayable = -c.bal(['3334'], to, r => r.src === 'open') + citCalc(c, START, to) - paidTo(c, '3334', START, to);
  const otherTax = -c.bal(['3332', '3333', '3335', '3336', '3337', '3338', '3339', '33312'], to);
  const v320 = (c.company.vat_method === 'KT' ? Math.max(0, vp) : vatDirectPayable) + citPayable + otherTax;
  const v410 = -c.bal(['411'], to), v430 = -c.bal(['418'], to), v420 = retainedTT58(c, to);
  const ts = v110 + v120 + v130 + v140 + v150, nv = v310 + v320 + v410 + v420 + v430;
  return { lines: [
    ['A', 'TÀI SẢN', '', null], ['1', 'Tiền', '110', v110], ['2', 'Các khoản nợ phải thu', '120', v120], ['3', 'Hàng tồn kho', '130', v130],
    ['4', 'Tài sản cố định', '140', v140], ['5', 'Tài sản khác', '150', v150], ['', 'TỔNG CỘNG TÀI SẢN (200 = 110+120+130+140+150)', '200', ts],
    ['B', 'NGUỒN VỐN', '', null], ['I', 'Nợ phải trả (300 = 310+320)', '300', v310 + v320], ['1', 'Các khoản nợ phải trả', '310', v310], ['2', 'Thuế và các khoản phải nộp Nhà nước', '320', v320],
    ['II', 'Vốn chủ sở hữu (400 = 410+420+430)', '400', v410 + v420 + v430], ['1', 'Vốn đầu tư của chủ sở hữu', '410', v410], ['2', 'Lợi nhuận sau thuế chưa phân phối', '420', v420], ['3', 'Các quỹ thuộc vốn chủ sở hữu', '430', v430],
    ['', 'TỔNG CỘNG NGUỒN VỐN (500 = 300+400)', '500', nv],
  ].map(([stt, name, code, val]) => ({ stt, name, code, value: val === null ? null : r0(val) })), balanced: Math.abs(ts - nv) < 1, diff: r0(ts - nv) };
}
function B02_DNSN(c, from, to) {
  const p = pnl(c, from, to), cit = citCalc(c, from, to);
  return { lines: [
    ['1', 'Doanh thu và thu nhập thuần', '01', p.income], ['2', 'Các khoản chi phí', '02', p.totalCp], ['3', 'Lợi nhuận kế toán trước thuế TNDN (03 = 01 - 02)', '03', p.profit],
    ['4', 'Chi phí thuế TNDN', '10', cit], ['5', 'Lợi nhuận sau thuế TNDN (20 = 03 - 10)', '20', p.profit - cit],
  ].map(([stt, name, code, v]) => ({ stt, name, code, value: r0(v) })) };
}

// ===== TT133/2016 – BCTC DN nhỏ và vừa =====
function B01_DNN(c, to) {
  const pr = c.balByPartner(['131'], to), pp = c.balByPartner(['331'], to);
  const pos = o => Object.values(o).filter(x => x > 0).reduce((a, b) => a + b, 0), neg = o => -Object.values(o).filter(x => x < 0).reduce((a, b) => a + b, 0);
  const B = p => c.bal(p, to), Dpos = p => Math.max(0, B(p)), Cpos = p => Math.max(0, -B(p));
  const tax = c.accounts.filter(a => a.code.startsWith('333') && !c.accounts.some(x => x.parent === a.code)).map(a => B([a.code]));
  const L = {};
  L['110'] = B(['111', '112']);
  L['121'] = B(['121']); L['122'] = B(['128']); L['123'] = B(['228']); L['124'] = B(['2291', '2292']); L['120'] = L['121'] + L['122'] + L['123'] + L['124'];
  L['131'] = pos(pr); L['132'] = pos(pp); L['133'] = B(['1361']); L['134'] = B(['1368', '1386', '141']) + Dpos(['1388']) + Dpos(['334']) + Dpos(['3388']); L['135'] = B(['1381']); L['136'] = B(['2293']);
  L['130'] = L['131'] + L['132'] + L['133'] + L['134'] + L['135'] + L['136'];
  L['141'] = B(['151', '152', '153', '154', '155', '156', '157']); L['142'] = B(['2294']); L['140'] = L['141'] + L['142'];
  L['151'] = B(['211']); L['152'] = B(['2141', '2142', '2143']); L['150'] = L['151'] + L['152'];
  L['161'] = B(['217']); L['162'] = B(['2147']); L['160'] = L['161'] + L['162'];
  L['170'] = B(['241']);
  L['181'] = B(['133']); L['182'] = B(['242']) + tax.filter(x => x > 0).reduce((a, b) => a + b, 0); L['180'] = L['181'] + L['182'];
  L['200'] = L['110'] + L['120'] + L['130'] + L['140'] + L['150'] + L['160'] + L['170'] + L['180'];
  L['311'] = neg(pp); L['312'] = neg(pr); L['313'] = -tax.filter(x => x < 0).reduce((a, b) => a + b, 0); L['314'] = Cpos(['334']);
  L['315'] = -B(['335', '3381', '3382', '3383', '3384', '3385', '3386', '3387']) + Cpos(['3388']) + Cpos(['1388']); L['316'] = -B(['341']); L['317'] = -B(['3361']);
  L['318'] = -B(['352']); L['319'] = -B(['353']); L['320'] = -B(['356']);
  L['300'] = ['311', '312', '313', '314', '315', '316', '317', '318', '319', '320'].reduce((s, k) => s + L[k], 0);
  L['411'] = -B(['4111']); L['412'] = -B(['4112']); L['413'] = -B(['4118']); L['414'] = -B(['419']); L['415'] = -B(['413']); L['416'] = -B(['418']);
  L['417'] = -B(['421']) - B(['5', '6', '7', '8', '9']);
  L['400'] = ['411', '412', '413', '414', '415', '416', '417'].reduce((s, k) => s + L[k], 0);
  L['500'] = L['300'] + L['400'];
  const S = [
    ['', 'TÀI SẢN', ''], ['I', 'Tiền và các khoản tương đương tiền', '110'], ['II', 'Đầu tư tài chính', '120'], ['1', 'Chứng khoán kinh doanh', '121'], ['2', 'Đầu tư nắm giữ đến ngày đáo hạn', '122'], ['3', 'Đầu tư góp vốn vào đơn vị khác', '123'], ['4', 'Dự phòng tổn thất đầu tư tài chính (*)', '124'],
    ['III', 'Các khoản phải thu', '130'], ['1', 'Phải thu của khách hàng', '131'], ['2', 'Trả trước cho người bán', '132'], ['3', 'Vốn kinh doanh ở đơn vị trực thuộc', '133'], ['4', 'Phải thu khác', '134'], ['5', 'Tài sản thiếu chờ xử lý', '135'], ['6', 'Dự phòng phải thu khó đòi (*)', '136'],
    ['IV', 'Hàng tồn kho', '140'], ['1', 'Hàng tồn kho', '141'], ['2', 'Dự phòng giảm giá hàng tồn kho (*)', '142'],
    ['V', 'Tài sản cố định', '150'], ['', '- Nguyên giá', '151'], ['', '- Giá trị hao mòn lũy kế (*)', '152'], ['VI', 'Bất động sản đầu tư', '160'], ['', '- Nguyên giá', '161'], ['', '- Giá trị hao mòn lũy kế (*)', '162'],
    ['VII', 'XDCB dở dang', '170'], ['VIII', 'Tài sản khác', '180'], ['1', 'Thuế GTGT được khấu trừ', '181'], ['2', 'Tài sản khác', '182'], ['', 'TỔNG CỘNG TÀI SẢN', '200'],
    ['', 'NGUỒN VỐN', ''], ['I', 'NỢ PHẢI TRẢ', '300'], ['1', 'Phải trả người bán', '311'], ['2', 'Người mua trả tiền trước', '312'], ['3', 'Thuế và các khoản phải nộp Nhà nước', '313'], ['4', 'Phải trả người lao động', '314'], ['5', 'Phải trả khác', '315'],
    ['6', 'Vay và nợ thuê tài chính', '316'], ['7', 'Phải trả nội bộ về vốn kinh doanh', '317'], ['8', 'Dự phòng phải trả', '318'], ['9', 'Quỹ khen thưởng, phúc lợi', '319'], ['10', 'Quỹ phát triển khoa học và công nghệ', '320'],
    ['II', 'VỐN CHỦ SỞ HỮU', '400'], ['1', 'Vốn góp của chủ sở hữu', '411'], ['2', 'Thặng dư vốn cổ phần', '412'], ['3', 'Vốn khác của chủ sở hữu', '413'], ['4', 'Cổ phiếu quỹ (*)', '414'], ['5', 'Chênh lệch tỷ giá hối đoái', '415'], ['6', 'Các quỹ thuộc vốn chủ sở hữu', '416'], ['7', 'Lợi nhuận sau thuế chưa phân phối', '417'],
    ['', 'TỔNG CỘNG NGUỒN VỐN', '500'],
  ];
  return { lines: S.map(([stt, name, code]) => ({ stt, name, code, value: code ? r0(L[code]) : null })), balanced: Math.abs(L['200'] - L['500']) < 1, diff: r0(L['200'] - L['500']) };
}
function B02_DNN(c, from, to) {
  const rows = c.period(from, to).filter(r => !is911(r));
  const sum = (dr, cr) => rows.reduce((s, r) => s + (dr && sw(r.debit, dr) ? r.amount : 0) - (cr && sw(r.credit, cr) ? r.amount : 0), 0);
  const L = {};
  L['01'] = -sum(null, ['511']); L['02'] = sum(['511'], null); L['10'] = L['01'] - L['02'];
  L['11'] = sum(['632'], ['632']); L['20'] = L['10'] - L['11'];
  L['21'] = -sum(['515'], ['515']); L['22'] = sum(['635'], ['635']); L['23'] = rows.filter(r => r.debit.startsWith('635') && r.cp_group === 'đ').reduce((s, r) => s + r.amount, 0);
  L['24'] = sum(['642'], ['642']); L['30'] = L['20'] + L['21'] - L['22'] - L['24'];
  L['31'] = -sum(['711'], ['711']); L['32'] = sum(['811'], ['811']); L['40'] = L['31'] - L['32'];
  L['50'] = L['30'] + L['40']; L['51'] = sum(['821'], ['821']); L['60'] = L['50'] - L['51'];
  const S = [['1', 'Doanh thu bán hàng và cung cấp dịch vụ', '01'], ['2', 'Các khoản giảm trừ doanh thu', '02'], ['3', 'Doanh thu thuần về bán hàng và cung cấp dịch vụ (10 = 01 - 02)', '10'],
    ['4', 'Giá vốn hàng bán', '11'], ['5', 'Lợi nhuận gộp về bán hàng và cung cấp dịch vụ (20 = 10 - 11)', '20'], ['6', 'Doanh thu hoạt động tài chính', '21'], ['7', 'Chi phí tài chính', '22'], ['', '- Trong đó: Chi phí lãi vay', '23'],
    ['8', 'Chi phí quản lý kinh doanh', '24'], ['9', 'Lợi nhuận thuần từ hoạt động kinh doanh (30 = 20 + 21 - 22 - 24)', '30'], ['10', 'Thu nhập khác', '31'], ['11', 'Chi phí khác', '32'], ['12', 'Lợi nhuận khác (40 = 31 - 32)', '40'],
    ['13', 'Tổng lợi nhuận kế toán trước thuế (50 = 30 + 40)', '50'], ['14', 'Chi phí thuế TNDN', '51'], ['15', 'Lợi nhuận sau thuế thu nhập doanh nghiệp (60 = 50 - 51)', '60']];
  return { lines: S.map(([stt, name, code]) => ({ stt, name, code, value: r0(L[code]) })) };
}

// ===== TT99/2025 và TT200/2014 – BCTC doanh nghiệp (B01-DN, B02-DN) =====
// Phần mềm chưa theo dõi kỳ hạn công nợ: phải thu, phải trả, chi phí chờ phân bổ được trình bày ở phần ngắn hạn.
function B01_DN(c, to, ver) {
  const t99 = ver === 'TT99';
  const AG = require('./aging'), ltR = AG.longTerm(c, 'R', to), ltP = AG.longTerm(c, 'P', to); // nợ có hạn thanh toán còn trên 12 tháng: dài hạn
  const pr = c.balByPartner(['131'], to), pp = c.balByPartner(['331'], to);
  const pos = o => Object.values(o).filter(x => x > 0).reduce((a, b) => a + b, 0), neg = o => -Object.values(o).filter(x => x < 0).reduce((a, b) => a + b, 0);
  const B = p => c.bal(p, to), Dpos = p => Math.max(0, B(p)), Cpos = p => Math.max(0, -B(p));
  const leaves = pfx => c.accounts.filter(a => a.code.startsWith(pfx) && !c.accounts.some(x => x.parent === a.code)).map(a => B([a.code]));
  const sumPos = arr => arr.filter(x => x > 0).reduce((a, b) => a + b, 0), sumNeg = arr => -arr.filter(x => x < 0).reduce((a, b) => a + b, 0);
  const tax = leaves('333'), oth = ['1388', '3388', '334'].map(a => B([a]));
  const L = {}, S = (...k) => k.reduce((s, x) => s + (L[x] || 0), 0);
  const wip62 = B(['621', '622', '623', '627']); // chi phí sản xuất chưa kết chuyển sang 154: trình bày trong hàng tồn kho
  // --- Tài sản ngắn hạn
  L['111'] = B(['111', '112', '113']); L['112'] = 0; L['110'] = S('111', '112');
  L['121'] = B(['121']); L['122'] = B(['2291']); L['123'] = B(t99 ? ['128'] : ['1281', '1282', '1288']);
  if (t99) { L['124'] = 0; L['125'] = 0; L['126'] = 0; L['120'] = S('121', '122', '123', '124', '125', '126'); } else L['120'] = S('121', '122', '123');
  const otherRecv = B(['141', '244']) + (t99 ? 0 : B(['1385'])) + sumPos(oth);
  if (t99) {
    L['131'] = pos(pr) - ltR; L['132'] = pos(pp); L['133'] = B(['1362', '1363', '1368']); L['134'] = Dpos(['337']); L['135'] = otherRecv; L['136'] = B(['2293']); L['137'] = B(['1381']);
    L['130'] = S('131', '132', '133', '134', '135', '136', '137');
    L['141'] = B(['151', '152', '153', '154', '155', '156', '157', '158']) + wip62; L['142'] = B(['2294']); L['140'] = S('141', '142');
    L['151'] = 0; L['152'] = 0; L['153'] = 0; L['150'] = 0; // tài sản sinh học: trình bày ở dài hạn
    L['161'] = B(['242']); L['162'] = B(['133']); L['163'] = sumPos(tax) + B(['1383']); L['164'] = Dpos(['171']); L['165'] = B(['2288']);
    L['160'] = S('161', '162', '163', '164', '165');
    L['100'] = S('110', '120', '130', '140', '150', '160');
  } else {
    L['131'] = pos(pr) - ltR; L['132'] = pos(pp); L['133'] = B(['1362', '1363', '1368']); L['134'] = Dpos(['337']); L['135'] = B(['1283']); L['136'] = otherRecv; L['137'] = B(['2293']); L['139'] = B(['1381']);
    L['130'] = S('131', '132', '133', '134', '135', '136', '137', '139');
    L['141'] = B(['151', '152', '153', '154', '155', '156', '157', '158']) + wip62; L['149'] = B(['2294']); L['140'] = S('141', '149');
    L['151'] = B(['242']); L['152'] = B(['133']); L['153'] = sumPos(tax); L['154'] = Dpos(['171']); L['155'] = B(['2288']);
    L['150'] = S('151', '152', '153', '154', '155');
    L['100'] = S('110', '120', '130', '140', '150');
  }
  // --- Tài sản dài hạn
  L['211'] = ltR; L['212'] = 0; L['213'] = B(['1361']); L['214'] = 0; L['215'] = 0; L['216'] = 0; if (!t99) L['219'] = 0;
  L['210'] = S('211', '212', '213', '214', '215', '216', '219');
  L['222'] = B(['211']); L['223'] = B(['2141']); L['221'] = S('222', '223');
  L['225'] = B(['212']); L['226'] = B(['2142']); L['224'] = S('225', '226');
  L['228'] = B(['213']); L['229'] = B(['2143']); L['227'] = S('228', '229'); L['220'] = S('221', '224', '227');
  if (t99) {
    L['232'] = B(['21511']); L['234'] = B(['215121']); L['235'] = B(['215122']); L['233'] = S('234', '235'); L['231'] = S('232', '233');
    L['236'] = B(['2152']); L['237'] = B(['2153']); L['238'] = B(['2295']); L['230'] = S('231', '236', '237', '238');
    L['241'] = B(['217']); L['242'] = B(['2147']); L['240'] = S('241', '242');
    L['251'] = 0; L['252'] = B(['241']); L['250'] = S('251', '252');
    L['261'] = B(['221']); L['262'] = B(['222']); L['263'] = B(['2281']); L['264'] = B(['2292']); L['265'] = 0; L['266'] = 0; L['260'] = S('261', '262', '263', '264', '265', '266');
    L['271'] = 0; L['272'] = B(['243']); L['273'] = 0; L['274'] = 0; L['270'] = S('271', '272', '273', '274');
    L['200'] = S('210', '220', '230', '240', '250', '260', '270'); L['280'] = S('100', '200');
  } else {
    L['231'] = B(['217']); L['232'] = B(['2147']); L['230'] = S('231', '232');
    L['241'] = 0; L['242'] = B(['241']); L['240'] = S('241', '242');
    L['251'] = B(['221']); L['252'] = B(['222']); L['253'] = B(['2281']); L['254'] = B(['2292']); L['255'] = 0; L['250'] = S('251', '252', '253', '254', '255');
    L['261'] = 0; L['262'] = B(['243']); L['263'] = 0; L['268'] = 0; L['260'] = S('261', '262', '263', '268');
    L['200'] = S('210', '220', '230', '240', '250', '260'); L['270'] = S('100', '200');
  }
  // --- Nợ phải trả (ngắn hạn)
  const otherPay = Cpos(['3381', '3382', '3383', '3384', '3385', '3386']) + sumNeg(oth.slice(0, 2)) + Cpos(['344']);
  const fin = -B(['341']) - B(t99 ? ['343'] : ['3431']);
  if (t99) {
    L['311'] = neg(pp) - ltP; L['312'] = neg(pr); L['313'] = -B(['332']); L['314'] = sumNeg(tax); L['315'] = Cpos(['334']) ; L['316'] = -B(['335']); L['317'] = -B(['3362', '3363', '3368']);
    L['318'] = Cpos(['337']); L['319'] = -B(['3387']); L['320'] = otherPay; L['321'] = fin; L['322'] = -B(['352']); L['323'] = -B(['353']); L['324'] = -B(['357']); L['325'] = Cpos(['171']);
    L['310'] = S('311', '312', '313', '314', '315', '316', '317', '318', '319', '320', '321', '322', '323', '324', '325');
    for (const k of ['331', '332', '333', '334', '336', '337', '338', '339', '340', '341', '342', '343', '344']) L[k] = 0;
    L['331'] = ltP; L['335'] = -B(['3361']); L['340'] = 0; L['341'] = 0; L['342'] = -B(['347']); L['344'] = -B(['356']);
    L['330'] = S('331', '332', '333', '334', '335', '336', '337', '338', '339', '340', '341', '342', '343', '344');
  } else {
    L['311'] = neg(pp) - ltP; L['312'] = neg(pr); L['313'] = sumNeg(tax); L['314'] = Cpos(['334']); L['315'] = -B(['335']); L['316'] = -B(['3362', '3363', '3368']); L['317'] = Cpos(['337']);
    L['318'] = -B(['3387']); L['319'] = otherPay; L['320'] = fin; L['321'] = -B(['352']); L['322'] = -B(['353']); L['323'] = -B(['357']); L['324'] = Cpos(['171']);
    L['310'] = S('311', '312', '313', '314', '315', '316', '317', '318', '319', '320', '321', '322', '323', '324');
    for (const k of ['331', '332', '333', '335', '336', '337', '338', '339', '340', '342']) L[k] = 0;
    L['331'] = ltP; L['334'] = -B(['3361']); L['339'] = -B(['3432']); L['341'] = -B(['347']); L['343'] = -B(['356']);
    L['330'] = S('331', '332', '333', '334', '335', '336', '337', '338', '339', '340', '341', '342', '343');
  }
  L['300'] = S('310', '330');
  // --- Vốn chủ sở hữu (lãi/lỗ chưa kết chuyển của kỳ được cộng vào LNST chưa phân phối năm nay)
  const unclosed = -B(['5', '6', '7', '8', '9']) + wip62;
  const lnA = -B(['4211']), lnB = -B(['4212']) + unclosed;
  L['411'] = -B(['4111']); L['411a'] = t99 ? -B(['41111']) : 0; L['411b'] = t99 ? -B(['41112']) : 0;
  L['412'] = -B(['4112']); L['413'] = -B(['4113']); L['414'] = -B(['4118']); L['415'] = -B(['419']); L['416'] = -B(['412']); L['417'] = -B(['413']);
  if (t99) {
    L['418'] = -B(['414']); L['419'] = -B(['418']); L['420a'] = lnA; L['420b'] = lnB; L['420'] = lnA + lnB;
    L['400'] = S('411', '412', '413', '414', '415', '416', '417', '418', '419', '420'); L['440'] = S('300', '400');
  } else {
    L['418'] = -B(['414']); L['419'] = -B(['417']); L['420'] = -B(['418']); L['421a'] = lnA; L['421b'] = lnB; L['421'] = lnA + lnB; L['422'] = -B(['441']);
    L['410'] = S('411', '412', '413', '414', '415', '416', '417', '418', '419', '420', '421', '422');
    L['431'] = -B(['461']) - B(['161']); L['432'] = -B(['466']); L['430'] = S('431', '432');
    L['400'] = S('410', '430'); L['440'] = S('300', '400');
  }
  const totA = t99 ? L['280'] : L['270'];
  const rows = t99 ? B01_TT99_ROWS : B01_TT200_ROWS;
  return { lines: rows.map(([stt, name, code]) => ({ stt, name, code, value: code ? r0(L[code]) : null })), balanced: Math.abs(totA - L['440']) < 1, diff: r0(totA - L['440']) };
}
const B01_TT99_ROWS = [
  ['', 'TÀI SẢN', ''], ['A', 'TÀI SẢN NGẮN HẠN', '100'],
  ['I', 'Tiền và các khoản tương đương tiền', '110'], ['1', 'Tiền', '111'], ['2', 'Các khoản tương đương tiền', '112'],
  ['II', 'Đầu tư tài chính ngắn hạn', '120'], ['1', 'Chứng khoán kinh doanh', '121'], ['2', 'Dự phòng giảm giá chứng khoán kinh doanh (*)', '122'], ['3', 'Đầu tư nắm giữ đến ngày đáo hạn ngắn hạn', '123'], ['4', 'Dự phòng đầu tư nắm giữ đến ngày đáo hạn ngắn hạn (*)', '124'], ['5', 'Đầu tư ngắn hạn khác', '125'], ['6', 'Dự phòng tổn thất đầu tư ngắn hạn khác (*)', '126'],
  ['III', 'Các khoản phải thu ngắn hạn', '130'], ['1', 'Phải thu ngắn hạn của khách hàng', '131'], ['2', 'Trả trước cho người bán ngắn hạn', '132'], ['3', 'Phải thu nội bộ ngắn hạn', '133'], ['4', 'Phải thu theo tiến độ kế hoạch hợp đồng xây dựng', '134'], ['5', 'Phải thu ngắn hạn khác', '135'], ['6', 'Dự phòng phải thu ngắn hạn khó đòi (*)', '136'], ['7', 'Tài sản thiếu chờ xử lý', '137'],
  ['IV', 'Hàng tồn kho', '140'], ['1', 'Hàng tồn kho', '141'], ['2', 'Dự phòng giảm giá hàng tồn kho (*)', '142'],
  ['V', 'Tài sản sinh học ngắn hạn', '150'], ['1', 'Súc vật nuôi lấy sản phẩm một lần ngắn hạn', '151'], ['2', 'Cây trồng theo mùa vụ hoặc lấy sản phẩm một lần ngắn hạn', '152'], ['3', 'Dự phòng tổn thất tài sản sinh học ngắn hạn (*)', '153'],
  ['VI', 'Tài sản ngắn hạn khác', '160'], ['1', 'Chi phí chờ phân bổ ngắn hạn', '161'], ['2', 'Thuế GTGT được khấu trừ', '162'], ['3', 'Thuế và các khoản khác phải thu Nhà nước', '163'], ['4', 'Giao dịch mua bán lại trái phiếu Chính phủ', '164'], ['5', 'Tài sản ngắn hạn khác', '165'],
  ['B', 'TÀI SẢN DÀI HẠN', '200'],
  ['I', 'Các khoản phải thu dài hạn', '210'], ['1', 'Phải thu dài hạn của khách hàng', '211'], ['2', 'Trả trước cho người bán dài hạn', '212'], ['3', 'Vốn kinh doanh ở đơn vị trực thuộc', '213'], ['4', 'Phải thu nội bộ dài hạn', '214'], ['5', 'Phải thu dài hạn khác', '215'], ['6', 'Dự phòng phải thu dài hạn khó đòi (*)', '216'],
  ['II', 'Tài sản cố định', '220'], ['1', 'Tài sản cố định hữu hình', '221'], ['', '- Nguyên giá', '222'], ['', '- Giá trị hao mòn lũy kế (*)', '223'], ['2', 'Tài sản cố định thuê tài chính', '224'], ['', '- Nguyên giá', '225'], ['', '- Giá trị hao mòn lũy kế (*)', '226'], ['3', 'Tài sản cố định vô hình', '227'], ['', '- Nguyên giá', '228'], ['', '- Giá trị hao mòn lũy kế (*)', '229'],
  ['III', 'Tài sản sinh học dài hạn', '230'], ['1', 'Súc vật nuôi cho sản phẩm định kỳ dài hạn', '231'], ['a', 'Súc vật nuôi chưa đến giai đoạn trưởng thành', '232'], ['b', 'Súc vật nuôi đã đến giai đoạn trưởng thành', '233'], ['', '- Nguyên giá', '234'], ['', '- Giá trị khấu hao lũy kế (*)', '235'], ['2', 'Súc vật nuôi lấy sản phẩm một lần dài hạn', '236'], ['3', 'Cây trồng theo mùa vụ hoặc lấy sản phẩm một lần dài hạn', '237'], ['4', 'Dự phòng tổn thất tài sản sinh học dài hạn (*)', '238'],
  ['IV', 'Bất động sản đầu tư', '240'], ['', '- Nguyên giá', '241'], ['', '- Giá trị hao mòn lũy kế (*)', '242'],
  ['V', 'Tài sản dở dang dài hạn', '250'], ['1', 'Chi phí sản xuất, kinh doanh dở dang dài hạn', '251'], ['2', 'Chi phí xây dựng cơ bản dở dang', '252'],
  ['VI', 'Đầu tư tài chính dài hạn', '260'], ['1', 'Đầu tư vào công ty con', '261'], ['2', 'Đầu tư vào công ty liên doanh, liên kết', '262'], ['3', 'Đầu tư góp vốn vào đơn vị khác', '263'], ['4', 'Dự phòng tổn thất đầu tư vào đơn vị khác dài hạn (*)', '264'], ['5', 'Đầu tư nắm giữ đến ngày đáo hạn dài hạn', '265'], ['6', 'Dự phòng đầu tư nắm giữ đến ngày đáo hạn dài hạn (*)', '266'],
  ['VII', 'Tài sản dài hạn khác', '270'], ['1', 'Chi phí chờ phân bổ dài hạn', '271'], ['2', 'Tài sản thuế thu nhập hoãn lại', '272'], ['3', 'Thiết bị, vật tư, phụ tùng thay thế dài hạn', '273'], ['4', 'Tài sản dài hạn khác', '274'],
  ['', 'TỔNG CỘNG TÀI SẢN (280 = 100 + 200)', '280'],
  ['', 'NGUỒN VỐN', ''], ['C', 'NỢ PHẢI TRẢ', '300'],
  ['I', 'Nợ ngắn hạn', '310'], ['1', 'Phải trả người bán ngắn hạn', '311'], ['2', 'Người mua trả tiền trước ngắn hạn', '312'], ['3', 'Phải trả cổ tức, lợi nhuận', '313'], ['4', 'Thuế và các khoản phải nộp Nhà nước', '314'], ['5', 'Phải trả người lao động', '315'], ['6', 'Chi phí phải trả ngắn hạn', '316'], ['7', 'Phải trả nội bộ ngắn hạn', '317'], ['8', 'Phải trả theo tiến độ kế hoạch hợp đồng xây dựng', '318'], ['9', 'Doanh thu chờ phân bổ ngắn hạn', '319'], ['10', 'Phải trả ngắn hạn khác', '320'], ['11', 'Vay và nợ thuê tài chính ngắn hạn', '321'], ['12', 'Dự phòng phải trả ngắn hạn', '322'], ['13', 'Quỹ khen thưởng, phúc lợi', '323'], ['14', 'Quỹ bình ổn giá', '324'], ['15', 'Giao dịch mua bán lại trái phiếu Chính phủ', '325'],
  ['II', 'Nợ dài hạn', '330'], ['1', 'Phải trả người bán dài hạn', '331'], ['2', 'Người mua trả tiền trước dài hạn', '332'], ['3', 'Thuế và các khoản phải nộp Nhà nước dài hạn', '333'], ['4', 'Chi phí phải trả dài hạn', '334'], ['5', 'Phải trả nội bộ về vốn kinh doanh', '335'], ['6', 'Phải trả nội bộ dài hạn', '336'], ['7', 'Doanh thu chờ phân bổ dài hạn', '337'], ['8', 'Phải trả dài hạn khác', '338'], ['9', 'Vay và nợ thuê tài chính dài hạn', '339'], ['10', 'Trái phiếu chuyển đổi', '340'], ['11', 'Cổ phiếu ưu đãi', '341'], ['12', 'Thuế thu nhập hoãn lại phải trả', '342'], ['13', 'Dự phòng phải trả dài hạn', '343'], ['14', 'Quỹ phát triển khoa học và công nghệ', '344'],
  ['D', 'VỐN CHỦ SỞ HỮU', '400'], ['1', 'Vốn góp của chủ sở hữu', '411'], ['', '- Cổ phiếu phổ thông có quyền biểu quyết', '411a'], ['', '- Cổ phiếu ưu đãi', '411b'], ['2', 'Thặng dư vốn', '412'], ['3', 'Quyền chọn chuyển đổi trái phiếu', '413'], ['4', 'Vốn khác của chủ sở hữu', '414'], ['5', 'Cổ phiếu mua lại của chính mình (*)', '415'], ['6', 'Chênh lệch đánh giá lại tài sản', '416'], ['7', 'Chênh lệch tỷ giá hối đoái', '417'], ['8', 'Quỹ đầu tư phát triển', '418'], ['9', 'Quỹ khác thuộc vốn chủ sở hữu', '419'], ['10', 'Lợi nhuận sau thuế chưa phân phối', '420'], ['', '- LNST chưa phân phối lũy kế đến cuối kỳ trước', '420a'], ['', '- LNST chưa phân phối kỳ này', '420b'],
  ['', 'TỔNG CỘNG NGUỒN VỐN (440 = 300 + 400)', '440'],
];
const B01_TT200_ROWS = [
  ['', 'TÀI SẢN', ''], ['A', 'TÀI SẢN NGẮN HẠN', '100'],
  ['I', 'Tiền và các khoản tương đương tiền', '110'], ['1', 'Tiền', '111'], ['2', 'Các khoản tương đương tiền', '112'],
  ['II', 'Đầu tư tài chính ngắn hạn', '120'], ['1', 'Chứng khoán kinh doanh', '121'], ['2', 'Dự phòng giảm giá chứng khoán kinh doanh (*)', '122'], ['3', 'Đầu tư nắm giữ đến ngày đáo hạn', '123'],
  ['III', 'Các khoản phải thu ngắn hạn', '130'], ['1', 'Phải thu ngắn hạn của khách hàng', '131'], ['2', 'Trả trước cho người bán ngắn hạn', '132'], ['3', 'Phải thu nội bộ ngắn hạn', '133'], ['4', 'Phải thu theo tiến độ kế hoạch hợp đồng xây dựng', '134'], ['5', 'Phải thu về cho vay ngắn hạn', '135'], ['6', 'Phải thu ngắn hạn khác', '136'], ['7', 'Dự phòng phải thu ngắn hạn khó đòi (*)', '137'], ['8', 'Tài sản thiếu chờ xử lý', '139'],
  ['IV', 'Hàng tồn kho', '140'], ['1', 'Hàng tồn kho', '141'], ['2', 'Dự phòng giảm giá hàng tồn kho (*)', '149'],
  ['V', 'Tài sản ngắn hạn khác', '150'], ['1', 'Chi phí trả trước ngắn hạn', '151'], ['2', 'Thuế GTGT được khấu trừ', '152'], ['3', 'Thuế và các khoản khác phải thu Nhà nước', '153'], ['4', 'Giao dịch mua bán lại trái phiếu Chính phủ', '154'], ['5', 'Tài sản ngắn hạn khác', '155'],
  ['B', 'TÀI SẢN DÀI HẠN', '200'],
  ['I', 'Các khoản phải thu dài hạn', '210'], ['1', 'Phải thu dài hạn của khách hàng', '211'], ['2', 'Trả trước cho người bán dài hạn', '212'], ['3', 'Vốn kinh doanh ở đơn vị trực thuộc', '213'], ['4', 'Phải thu nội bộ dài hạn', '214'], ['5', 'Phải thu về cho vay dài hạn', '215'], ['6', 'Phải thu dài hạn khác', '216'], ['7', 'Dự phòng phải thu dài hạn khó đòi (*)', '219'],
  ['II', 'Tài sản cố định', '220'], ['1', 'Tài sản cố định hữu hình', '221'], ['', '- Nguyên giá', '222'], ['', '- Giá trị hao mòn lũy kế (*)', '223'], ['2', 'Tài sản cố định thuê tài chính', '224'], ['', '- Nguyên giá', '225'], ['', '- Giá trị hao mòn lũy kế (*)', '226'], ['3', 'Tài sản cố định vô hình', '227'], ['', '- Nguyên giá', '228'], ['', '- Giá trị hao mòn lũy kế (*)', '229'],
  ['III', 'Bất động sản đầu tư', '230'], ['', '- Nguyên giá', '231'], ['', '- Giá trị hao mòn lũy kế (*)', '232'],
  ['IV', 'Tài sản dở dang dài hạn', '240'], ['1', 'Chi phí sản xuất, kinh doanh dở dang dài hạn', '241'], ['2', 'Chi phí xây dựng cơ bản dở dang', '242'],
  ['V', 'Đầu tư tài chính dài hạn', '250'], ['1', 'Đầu tư vào công ty con', '251'], ['2', 'Đầu tư vào công ty liên doanh, liên kết', '252'], ['3', 'Đầu tư góp vốn vào đơn vị khác', '253'], ['4', 'Dự phòng đầu tư tài chính dài hạn (*)', '254'], ['5', 'Đầu tư nắm giữ đến ngày đáo hạn', '255'],
  ['VI', 'Tài sản dài hạn khác', '260'], ['1', 'Chi phí trả trước dài hạn', '261'], ['2', 'Tài sản thuế thu nhập hoãn lại', '262'], ['3', 'Thiết bị, vật tư, phụ tùng thay thế dài hạn', '263'], ['4', 'Tài sản dài hạn khác', '268'],
  ['', 'TỔNG CỘNG TÀI SẢN (270 = 100 + 200)', '270'],
  ['', 'NGUỒN VỐN', ''], ['C', 'NỢ PHẢI TRẢ', '300'],
  ['I', 'Nợ ngắn hạn', '310'], ['1', 'Phải trả người bán ngắn hạn', '311'], ['2', 'Người mua trả tiền trước ngắn hạn', '312'], ['3', 'Thuế và các khoản phải nộp Nhà nước', '313'], ['4', 'Phải trả người lao động', '314'], ['5', 'Chi phí phải trả ngắn hạn', '315'], ['6', 'Phải trả nội bộ ngắn hạn', '316'], ['7', 'Phải trả theo tiến độ kế hoạch hợp đồng xây dựng', '317'], ['8', 'Doanh thu chưa thực hiện ngắn hạn', '318'], ['9', 'Phải trả ngắn hạn khác', '319'], ['10', 'Vay và nợ thuê tài chính ngắn hạn', '320'], ['11', 'Dự phòng phải trả ngắn hạn', '321'], ['12', 'Quỹ khen thưởng, phúc lợi', '322'], ['13', 'Quỹ bình ổn giá', '323'], ['14', 'Giao dịch mua bán lại trái phiếu Chính phủ', '324'],
  ['II', 'Nợ dài hạn', '330'], ['1', 'Phải trả người bán dài hạn', '331'], ['2', 'Người mua trả tiền trước dài hạn', '332'], ['3', 'Chi phí phải trả dài hạn', '333'], ['4', 'Phải trả nội bộ về vốn kinh doanh', '334'], ['5', 'Phải trả nội bộ dài hạn', '335'], ['6', 'Doanh thu chưa thực hiện dài hạn', '336'], ['7', 'Phải trả dài hạn khác', '337'], ['8', 'Vay và nợ thuê tài chính dài hạn', '338'], ['9', 'Trái phiếu chuyển đổi', '339'], ['10', 'Cổ phiếu ưu đãi', '340'], ['11', 'Thuế thu nhập hoãn lại phải trả', '341'], ['12', 'Dự phòng phải trả dài hạn', '342'], ['13', 'Quỹ phát triển khoa học và công nghệ', '343'],
  ['D', 'VỐN CHỦ SỞ HỮU', '400'], ['I', 'Vốn chủ sở hữu', '410'], ['1', 'Vốn góp của chủ sở hữu', '411'], ['2', 'Thặng dư vốn cổ phần', '412'], ['3', 'Quyền chọn chuyển đổi trái phiếu', '413'], ['4', 'Vốn khác của chủ sở hữu', '414'], ['5', 'Cổ phiếu quỹ (*)', '415'], ['6', 'Chênh lệch đánh giá lại tài sản', '416'], ['7', 'Chênh lệch tỷ giá hối đoái', '417'], ['8', 'Quỹ đầu tư phát triển', '418'], ['9', 'Quỹ hỗ trợ sắp xếp doanh nghiệp', '419'], ['10', 'Quỹ khác thuộc vốn chủ sở hữu', '420'], ['11', 'Lợi nhuận sau thuế chưa phân phối', '421'], ['', '- LNST chưa phân phối lũy kế đến cuối kỳ trước', '421a'], ['', '- LNST chưa phân phối kỳ này', '421b'], ['12', 'Nguồn vốn đầu tư XDCB', '422'],
  ['II', 'Nguồn kinh phí và quỹ khác', '430'], ['1', 'Nguồn kinh phí', '431'], ['2', 'Nguồn kinh phí đã hình thành TSCĐ', '432'],
  ['', 'TỔNG CỘNG NGUỒN VỐN (440 = 300 + 400)', '440'],
];
function B02_DN(c, from, to, ver) {
  const t99 = ver === 'TT99';
  const rows = c.period(from, to).filter(r => !is911(r));
  const sum = (dr, cr) => rows.reduce((s, r) => s + (dr && sw(r.debit, dr) ? r.amount : 0) - (cr && sw(r.credit, cr) ? r.amount : 0), 0);
  const lai = rows.filter(r => r.debit.startsWith('635') && r.cp_group === 'đ').reduce((s, r) => s + r.amount, 0);
  const L = {};
  L['01'] = -sum(null, ['511']); L['02'] = sum(['511', '521'], ['521']); L['10'] = L['01'] - L['02'];
  L['11'] = sum(['632'], ['632']); L['20'] = L['10'] - L['11'];
  if (t99) {
    L['21'] = 0; L['22'] = -sum(['515'], ['515']); L['23'] = sum(['635'], ['635']); L['24'] = lai;
    L['25'] = sum(['641'], ['641']); L['26'] = sum(['642'], ['642']); L['30'] = L['20'] + L['21'] + L['22'] - (L['23'] + L['25'] + L['26']);
  } else {
    L['21'] = -sum(['515'], ['515']); L['22'] = sum(['635'], ['635']); L['23'] = lai;
    L['25'] = sum(['641'], ['641']); L['26'] = sum(['642'], ['642']); L['30'] = L['20'] + (L['21'] - L['22']) - (L['25'] + L['26']);
  }
  L['31'] = -sum(['711'], ['711']); L['32'] = sum(['811'], ['811']); L['40'] = L['31'] - L['32'];
  L['50'] = L['30'] + L['40']; L['51'] = sum(['8211'], ['8211']); L['52'] = sum(['8212'], ['8212']);
  if (!c.accounts.some(a => a.parent === '821')) L['51'] = sum(['821'], ['821']);
  L['60'] = L['50'] - L['51'] - L['52'];
  const S = t99 ? [
    ['1', 'Doanh thu bán hàng và cung cấp dịch vụ', '01'], ['2', 'Các khoản giảm trừ doanh thu', '02'], ['3', 'Doanh thu thuần về bán hàng và cung cấp dịch vụ (10 = 01 - 02)', '10'], ['4', 'Giá vốn hàng bán', '11'],
    ['5', 'Lợi nhuận gộp về bán hàng và cung cấp dịch vụ (20 = 10 - 11)', '20'], ['6', 'Lãi/lỗ từ hoạt động bán, thanh lý bất động sản đầu tư', '21'], ['7', 'Doanh thu hoạt động tài chính', '22'], ['8', 'Chi phí tài chính', '23'], ['', '- Trong đó: Chi phí đi vay', '24'],
    ['9', 'Chi phí bán hàng', '25'], ['10', 'Chi phí quản lý doanh nghiệp', '26'], ['11', 'Lợi nhuận thuần từ hoạt động kinh doanh (30 = 20 + 21 + 22 - (23 + 25 + 26))', '30'],
    ['12', 'Thu nhập khác', '31'], ['13', 'Chi phí khác', '32'], ['14', 'Lợi nhuận khác (40 = 31 - 32)', '40'], ['15', 'Tổng lợi nhuận kế toán trước thuế (50 = 30 + 40)', '50'],
    ['16', 'Chi phí thuế TNDN hiện hành', '51'], ['17', 'Chi phí thuế TNDN hoãn lại', '52'], ['18', 'Lợi nhuận sau thuế thu nhập doanh nghiệp (60 = 50 - 51 - 52)', '60']]
  : [
    ['1', 'Doanh thu bán hàng và cung cấp dịch vụ', '01'], ['2', 'Các khoản giảm trừ doanh thu', '02'], ['3', 'Doanh thu thuần về bán hàng và cung cấp dịch vụ (10 = 01 - 02)', '10'], ['4', 'Giá vốn hàng bán', '11'],
    ['5', 'Lợi nhuận gộp về bán hàng và cung cấp dịch vụ (20 = 10 - 11)', '20'], ['6', 'Doanh thu hoạt động tài chính', '21'], ['7', 'Chi phí tài chính', '22'], ['', '- Trong đó: Chi phí lãi vay', '23'],
    ['8', 'Chi phí bán hàng', '25'], ['9', 'Chi phí quản lý doanh nghiệp', '26'], ['10', 'Lợi nhuận thuần từ hoạt động kinh doanh (30 = 20 + (21 - 22) - (25 + 26))', '30'],
    ['11', 'Thu nhập khác', '31'], ['12', 'Chi phí khác', '32'], ['13', 'Lợi nhuận khác (40 = 31 - 32)', '40'], ['14', 'Tổng lợi nhuận kế toán trước thuế (50 = 30 + 40)', '50'],
    ['15', 'Chi phí thuế TNDN hiện hành', '51'], ['16', 'Chi phí thuế TNDN hoãn lại', '52'], ['17', 'Lợi nhuận sau thuế thu nhập doanh nghiệp (60 = 50 - 51 - 52)', '60']];
  return { lines: S.map(([stt, name, code]) => ({ stt, name, code, value: r0(L[code]) })) };
}

// ===== TT24/2024 – Hành chính, sự nghiệp =====
// B01/BCTC Báo cáo tình hình tài chính (phần mềm chưa theo dõi kỳ hạn: phải thu, phải trả trình bày ngắn hạn)
function B01_BCTC(c, to) {
  const pr = c.balByPartner(['131'], to), pp = c.balByPartner(['331'], to);
  const pos = o => Object.values(o).filter(x => x > 0).reduce((a, b) => a + b, 0), neg = o => -Object.values(o).filter(x => x < 0).reduce((a, b) => a + b, 0);
  const B = p => c.bal(p, to), Dpos = p => Math.max(0, B(p)), Cpos = p => Math.max(0, -B(p));
  const leafBal = pfx => c.accounts.filter(a => a.code.startsWith(pfx) && !c.accounts.some(x => x.parent === a.code)).map(a => B([a.code]));
  const sp = arr => arr.filter(x => x > 0).reduce((a, b) => a + b, 0), sn = arr => -arr.filter(x => x < 0).reduce((a, b) => a + b, 0);
  const L = {}, S = (...k) => k.reduce((s, x) => s + (L[x] || 0), 0);
  L['110'] = B(['111', '112', '113']);
  L['121'] = B(['121']); L['122'] = B(['2293']); L['120'] = S('121', '122');
  L['131'] = pos(pr); L['132'] = sp(leafBal('135')); L['133'] = pos(pp);
  L['134'] = B(['136', '137', '141']) + sp(['138', '332', '333', '334', '336', '338'].flatMap(leafBal)); L['135'] = B(['2292']);
  L['130'] = S('131', '132', '133', '134', '135');
  L['141'] = B(['151', '152', '153', '154', '155', '156', '172']); L['142'] = B(['2291']); L['140'] = S('141', '142');
  L['150'] = B(['133', '242']);
  L['100'] = S('110', '120', '130', '140', '150');
  L['171'] = 0; L['172'] = 0; L['170'] = 0; L['181'] = 0; L['182'] = 0; L['183'] = 0; L['184'] = 0; L['180'] = 0;
  L['192'] = B(['2111']); L['193'] = B(['2141']); L['191'] = S('192', '193'); L['195'] = B(['2113']); L['196'] = B(['2143']); L['194'] = S('195', '196'); L['190'] = S('191', '194');
  L['202'] = B(['2121']); L['203'] = B(['2151']); L['201'] = S('202', '203'); L['205'] = B(['2123']); L['206'] = B(['2153']); L['204'] = S('205', '206'); L['200'] = S('201', '204');
  L['211'] = B(['2411', '2413']); L['212'] = B(['24121']); L['213'] = B(['24122']); L['210'] = S('211', '212', '213');
  L['220'] = B(['248']);
  L['160'] = S('170', '180', '190', '200', '210', '220'); L['230'] = S('100', '160');
  L['251'] = neg(pp); L['252'] = neg(pr) + Cpos(['3387']); L['253'] = sn(leafBal('135')); L['254'] = -B(['341']); L['255'] = -B(['352']); L['256'] = -B(['353']);
  L['257'] = sn(['138', '332', '333', '334', '336', '338'].flatMap(leafBal)) - Cpos(['3387']) - B(['348', '356', '372']);
  L['250'] = S('251', '252', '253', '254', '255', '256', '257');
  for (const k of ['261', '262', '263', '264', '265']) L[k] = 0; L['260'] = 0; L['240'] = S('250', '260');
  L['281'] = -B(['411']); L['282'] = -B(['421']) - B(['5', '6', '7', '8', '9']); L['283'] = -B(['431']); L['284'] = -B(['468']); L['285'] = -B(['413']);
  L['280'] = S('281', '282', '283', '284', '285'); L['290'] = S('240', '280');
  const R = [
    ['', 'TÀI SẢN', ''], ['A', 'TÀI SẢN NGẮN HẠN', '100'], ['I', 'Tiền và tương đương tiền', '110'],
    ['II', 'Đầu tư tài chính ngắn hạn', '120'], ['1', 'Đầu tư tài chính ngắn hạn', '121'], ['2', 'Dự phòng tổn thất đầu tư tài chính ngắn hạn (*)', '122'],
    ['III', 'Các khoản phải thu ngắn hạn', '130'], ['1', 'Phải thu của khách hàng ngắn hạn', '131'], ['2', 'Phải thu kinh phí được cấp', '132'], ['3', 'Trả trước cho người bán ngắn hạn', '133'], ['4', 'Các khoản phải thu ngắn hạn khác', '134'], ['5', 'Dự phòng phải thu ngắn hạn khó đòi (*)', '135'],
    ['IV', 'Hàng tồn kho', '140'], ['1', 'Hàng tồn kho', '141'], ['2', 'Dự phòng giảm giá hàng tồn kho (*)', '142'], ['V', 'Tài sản ngắn hạn khác', '150'],
    ['B', 'TÀI SẢN DÀI HẠN', '160'], ['I', 'Đầu tư tài chính dài hạn', '170'], ['1', 'Đầu tư tài chính dài hạn', '171'], ['2', 'Dự phòng tổn thất đầu tư tài chính dài hạn (*)', '172'],
    ['II', 'Các khoản phải thu dài hạn', '180'], ['1', 'Phải thu của khách hàng dài hạn', '181'], ['2', 'Trả trước cho người bán dài hạn', '182'], ['3', 'Các khoản phải thu dài hạn khác', '183'], ['4', 'Dự phòng phải thu dài hạn khó đòi (*)', '184'],
    ['III', 'Tài sản cố định của đơn vị', '190'], ['1', 'Tài sản cố định hữu hình', '191'], ['', '- Nguyên giá', '192'], ['', '- Khấu hao và hao mòn lũy kế (*)', '193'], ['2', 'Tài sản cố định vô hình', '194'], ['', '- Nguyên giá', '195'], ['', '- Khấu hao và hao mòn lũy kế (*)', '196'],
    ['IV', 'Tài sản kết cấu hạ tầng đơn vị trực tiếp khai thác, sử dụng', '200'], ['1', 'Tài sản cố định hữu hình', '201'], ['', '- Nguyên giá', '202'], ['', '- Hao mòn lũy kế (*)', '203'], ['2', 'Tài sản cố định vô hình', '204'], ['', '- Nguyên giá', '205'], ['', '- Hao mòn lũy kế (*)', '206'],
    ['V', 'Mua sắm, đầu tư xây dựng dở dang', '210'], ['1', 'Mua sắm, nâng cấp tài sản cố định', '211'], ['2', 'Đầu tư, xây dựng dở dang', '212'], ['3', 'Dự án, công trình đầu tư xây dựng đã bàn giao, chờ phê duyệt quyết toán', '213'],
    ['VI', 'Tài sản dài hạn khác', '220'], ['', 'TỔNG CỘNG TÀI SẢN', '230'],
    ['', 'NGUỒN VỐN', ''], ['A', 'NỢ PHẢI TRẢ', '240'], ['I', 'Nợ ngắn hạn', '250'], ['1', 'Phải trả người bán ngắn hạn', '251'], ['2', 'Các khoản nhận trước của khách hàng ngắn hạn', '252'], ['3', 'Các khoản nhận trước kinh phí được cấp', '253'], ['4', 'Phải trả nợ vay ngắn hạn', '254'], ['5', 'Dự phòng phải trả ngắn hạn', '255'], ['6', 'Các quỹ phải trả', '256'], ['7', 'Các khoản nợ phải trả ngắn hạn khác', '257'],
    ['II', 'Nợ dài hạn', '260'], ['1', 'Phải trả người bán dài hạn', '261'], ['2', 'Các khoản nhận trước của khách hàng dài hạn', '262'], ['3', 'Phải trả nợ vay dài hạn', '263'], ['4', 'Dự phòng phải trả dài hạn', '264'], ['5', 'Các khoản nợ phải trả dài hạn khác', '265'],
    ['B', 'TÀI SẢN THUẦN', '280'], ['1', 'Vốn góp', '281'], ['2', 'Thặng dư/thâm hụt lũy kế', '282'], ['3', 'Quỹ thuộc đơn vị', '283'], ['4', 'Kinh phí mang sang năm sau', '284'], ['5', 'Tài sản thuần khác', '285'],
    ['', 'TỔNG CỘNG NGUỒN VỐN', '290'],
  ];
  return { lines: R.map(([stt, name, code]) => ({ stt, name, code, value: code ? r0(L[code]) : null })), balanced: Math.abs(L['230'] - L['290']) < 1, diff: r0(L['230'] - L['290']) };
}
// B02/BCTC Báo cáo kết quả hoạt động
function B02_BCTC(c, from, to) {
  const rows = c.period(from, to).filter(r => !is911(r));
  const sum = p => rows.reduce((s, r) => s + (sw(r.debit, p) ? r.amount : 0) - (sw(r.credit, p) ? r.amount : 0), 0);
  const L = {};
  L['411'] = -sum(['511']); L['412'] = -sum(['512']); L['413'] = -sum(['514']); L['414'] = -sum(['515']); L['415'] = -sum(['518']);
  L['417'] = -sum(['5311']); L['418'] = -sum(['5312']); L['416'] = -sum(['531']); L['419'] = -sum(['711']);
  L['400'] = ['411', '412', '413', '414', '415', '416', '419'].reduce((s, k) => s + L[k], 0);
  L['451'] = sum(['611']); L['452'] = sum(['612']); L['453'] = sum(['615']); L['454'] = sum(['632']); L['455'] = sum(['641']); L['456'] = sum(['642']); L['457'] = sum(['811']); L['458'] = sum(['812']);
  L['450'] = ['451', '452', '453', '454', '455', '456', '457', '458'].reduce((s, k) => s + L[k], 0);
  L['460'] = sum(['821']); L['500'] = L['400'] - L['450'] - L['460']; L['510'] = 0; L['520'] = L['500'] + L['510'];
  L['521'] = 0; L['522'] = 0; L['525'] = L['520'] - L['521'] - L['522'];
  const R = [
    ['1', 'DOANH THU', '400'], ['1.1', 'Doanh thu từ kinh phí NSNN cấp', '411'], ['1.2', 'Doanh thu từ nhà tài trợ nước ngoài', '412'], ['1.3', 'Doanh thu từ phí được khấu trừ, để lại', '413'], ['1.4', 'Doanh thu tài chính', '414'], ['1.5', 'Doanh thu từ hoạt động nghiệp vụ', '415'],
    ['1.6', 'Doanh thu từ hoạt động sản xuất kinh doanh, dịch vụ', '416'], ['', '- Doanh thu do đơn vị trực tiếp thu', '417'], ['', '- Doanh thu kinh phí cung cấp dịch vụ sự nghiệp công từ NSNN', '418'], ['1.7', 'Thu nhập khác', '419'],
    ['2', 'CHI PHÍ', '450'], ['2.1', 'Chi phí hoạt động không giao tự chủ', '451'], ['2.2', 'Chi phí hoạt động giao tự chủ', '452'], ['2.3', 'Chi phí tài chính', '453'], ['2.4', 'Giá vốn hàng bán', '454'], ['2.5', 'Chi phí bán hàng', '455'],
    ['2.6', 'Chi phí quản lý của hoạt động sản xuất kinh doanh, dịch vụ', '456'], ['2.7', 'Chi phí khác', '457'], ['2.8', 'Chi phí tài sản bàn giao', '458'],
    ['3', 'CHI PHÍ THUẾ THU NHẬP DOANH NGHIỆP', '460'], ['4', 'KẾT QUẢ HOẠT ĐỘNG TRONG NĂM', '500'], ['5', 'ĐIỀU CHỈNH KẾT QUẢ HOẠT ĐỘNG DO CHI PHÍ GHI NHẬN NĂM NAY NHƯNG DOANH THU ĐÃ GHI NHẬN NĂM TRƯỚC', '510'],
    ['6', 'THẶNG DƯ/THÂM HỤT TRONG NĂM', '520'], ['', '- Các khoản phân phối vào quỹ thuộc đơn vị', '521'], ['', '- Nguồn kinh phí mang sang năm sau', '522'], ['', '- Thặng dư không phân phối/thâm hụt chuyển năm sau', '525'],
  ];
  return { lines: R.map(([stt, name, code]) => ({ stt, name, code, value: r0(L[code]) })) };
}
// B01/BCQT Báo cáo quyết toán kinh phí hoạt động – lấy từ TK ngoài bảng 008 (NSNN), 012 (phí), 013 (nghiệp vụ)
function BCQT(c, from, to) {
  const rows = c.rows.filter(r => r.date <= to);
  const inP = r => r.src === 'open' || (r.date >= from && r.date <= to);
  const D = p => rows.filter(r => inP(r) && sw(r.debit, p)).reduce((s, r) => s + r.amount, 0);
  const C = p => rows.filter(r => inP(r) && sw(r.credit, p)).reduce((s, r) => s + r.amount, 0);
  const L = {};
  // I. NSNN: 0081 năm trước, 0082 năm nay; tự chủ = 00812/00822, không tự chủ = 00811/00821; thực chi = ...2
  L['102'] = D(['00812']); L['105'] = D(['00811']); L['101'] = L['102'] + L['105'];
  L['109'] = D(['00822']); L['110'] = D(['00821']); L['108'] = L['109'] + L['110'];
  L['112'] = L['102'] + L['109']; L['113'] = L['105'] + L['110']; L['111'] = L['112'] + L['113'];
  L['115'] = C(['00812', '00822']); L['116'] = C(['00811', '00821']); L['114'] = L['115'] + L['116'];
  L['118'] = C(['008122', '008222']); L['119'] = C(['008112', '008212']); L['117'] = L['118'] + L['119'];
  L['121'] = 0; L['125'] = 0; L['120'] = 0;
  L['130'] = L['112'] - L['118'] - L['121']; L['133'] = L['113'] - L['119'] - L['125']; L['129'] = L['130'] + L['133'];
  // B. Phí được khấu trừ, để lại (TK 012)
  L['166'] = D(['0121']); L['170'] = 0; L['173'] = D(['0122']); L['177'] = L['166'] + L['173']; L['180'] = C(['012']); L['183'] = 0; L['193'] = L['177'] - L['180'] - L['183'];
  // C. Kinh phí hoạt động nghiệp vụ (TK 013)
  L['197'] = D(['0131']); L['200'] = 0; L['203'] = D(['0132']); L['206'] = L['197'] + L['203']; L['209'] = C(['013']); L['212'] = 0; L['215'] = L['206'] - L['209'] - L['212'];
  const R = [
    ['A', 'NGUỒN NGÂN SÁCH NHÀ NƯỚC (TK 008)', ''], ['1', 'Số dư kinh phí năm trước chuyển sang', '101'], ['1.1', 'Kinh phí được giao tự chủ', '102'], ['1.2', 'Kinh phí không được giao tự chủ', '105'],
    ['2', 'Dự toán được giao trong năm', '108'], ['', '- Kinh phí được giao tự chủ', '109'], ['', '- Kinh phí không được giao tự chủ', '110'],
    ['3', 'Tổng số được sử dụng trong năm', '111'], ['', '- Kinh phí được giao tự chủ', '112'], ['', '- Kinh phí không được giao tự chủ', '113'],
    ['4', 'Kinh phí thực nhận trong năm', '114'], ['', '- Kinh phí được giao tự chủ', '115'], ['', '- Kinh phí không được giao tự chủ', '116'],
    ['5', 'Kinh phí đề nghị quyết toán', '117'], ['', '- Kinh phí được giao tự chủ', '118'], ['', '- Kinh phí không được giao tự chủ', '119'],
    ['6', 'Kinh phí giảm trong năm', '120'], ['6.1', 'Kinh phí được giao tự chủ', '121'], ['6.2', 'Kinh phí không được giao tự chủ', '125'],
    ['7', 'Số dư kinh phí được phép chuyển sang năm sau sử dụng và quyết toán', '129'], ['7.1', 'Kinh phí được giao tự chủ', '130'], ['7.2', 'Kinh phí không được giao tự chủ', '133'],
    ['B', 'NGUỒN PHÍ ĐƯỢC KHẤU TRỪ, ĐỂ LẠI (TK 012)', ''], ['1', 'Số dư kinh phí chưa sử dụng năm trước chuyển sang', '166'], ['2', 'Dự toán được giao trong năm', '170'], ['3', 'Số thu được trong năm', '173'],
    ['4', 'Tổng số kinh phí được sử dụng trong năm', '177'], ['5', 'Số kinh phí đã sử dụng đề nghị quyết toán', '180'], ['6', 'Kinh phí giảm trong năm', '183'], ['7', 'Số dư kinh phí được phép chuyển sang năm sau sử dụng và quyết toán', '193'],
    ['C', 'NGUỒN KINH PHÍ HOẠT ĐỘNG NGHIỆP VỤ (TK 013)', ''], ['1', 'Số dư kinh phí chưa sử dụng năm trước chuyển sang', '197'], ['2', 'Dự toán được giao trong năm', '200'], ['3', 'Số thu được trong năm', '203'],
    ['4', 'Tổng số kinh phí được sử dụng trong năm', '206'], ['5', 'Số kinh phí đã sử dụng đề nghị quyết toán', '209'], ['6', 'Kinh phí giảm trong năm', '212'], ['7', 'Số dư kinh phí được phép chuyển sang năm sau sử dụng và quyết toán', '215'],
  ];
  return { lines: R.map(([stt, name, code]) => ({ stt, name, code, value: code ? r0(L[code]) : null })) };
}

// ===== Báo cáo tổng hợp quản trị (dùng chung mọi chế độ) =====
const CN_ACCS = ['131', '135', '136', '137', '138', '141', '331', '334', '336', '338'];
// Tổng hợp công nợ theo tài khoản chi tiết và đối tượng
function tongHopCongNo(c, from, to, accFilter) {
  const pfx = accFilter ? [accFilter] : CN_ACCS;
  const m = new Map();
  const get = (acc, pid) => { const k = acc + '|' + (pid || 0); if (!m.has(k)) m.set(k, { account: acc, partner_id: pid || null, open: 0, no: 0, co: 0 }); return m.get(k); };
  for (const r of c.rows) {
    if (r.date > to) break;
    const isOpen = r.src === 'open' || r.date < from;
    if (sw(r.debit, pfx)) { const g = get(r.debit, dP(r)); if (isOpen) g.open += r.amount; else g.no += r.amount; }
    if (sw(r.credit, pfx)) { const g = get(r.credit, cP(r)); if (isOpen) g.open -= r.amount; else g.co += r.amount; }
  }
  const groups = {};
  for (const g of m.values()) {
    if (!g.open && !g.no && !g.co) continue;
    const close = g.open + g.no - g.co;
    const p = c.partners[g.partner_id];
    (groups[g.account] = groups[g.account] || []).push({ code: p?.code || '', name: p ? p.name : '(Chưa chọn đối tượng)', dk_no: Math.max(0, g.open), dk_co: Math.max(0, -g.open), ps_no: g.no, ps_co: g.co, ck_no: Math.max(0, close), ck_co: Math.max(0, -close) });
  }
  return Object.keys(groups).sort().map(acc => {
    const rows = groups[acc].sort((a, b) => (a.code + a.name).localeCompare(b.code + b.name));
    const tot = Object.fromEntries(['dk_no', 'dk_co', 'ps_no', 'ps_co', 'ck_no', 'ck_co'].map(f => [f, rows.reduce((s, x) => s + x[f], 0)]));
    return { account: acc, name: c.accName[acc] || '', rows, tot };
  });
}
// Tổng hợp tồn kho theo TK, kho, mặt hàng (TK 154 theo đối tượng THCP)
function tongHopTonKho(c, from, to, whFilter) {
  const pfx = ['151', '152', '153', '154', '155', '156', '157'];
  const m = new Map(); const items = Object.fromEntries(c.items.map(i => [i.id, i]));
  const add = (acc, wh, r, sign, isOpen) => {
    if (whFilter && +whFilter !== (wh || 0)) return;
    const is154 = acc.startsWith('154'), key = [acc, is154 ? 0 : (wh || 0), is154 ? (r.cost_object_id || 0) : (r.item_id || 0)].join('|');
    if (!m.has(key)) m.set(key, { account: acc, wh_id: is154 ? null : wh || null, item_id: is154 ? null : r.item_id || null, co_id: is154 ? r.cost_object_id || null : null, oq: 0, ov: 0, iq: 0, iv: 0, xq: 0, xv: 0 });
    const g = m.get(key), q = !is154 && r.item_id ? (r.qty || 0) : 0;
    if (isOpen) { g.oq += sign * q; g.ov += sign * r.amount; } else if (sign > 0) { g.iq += q; g.iv += r.amount; } else { g.xq += q; g.xv += r.amount; }
  };
  for (const r of c.rows) {
    if (r.date > to) break;
    const isOpen = r.src === 'open' || r.date < from;
    const d = sw(r.debit, pfx), k = sw(r.credit, pfx);
    if (d && k && r.debit === r.credit && (r.debit_wh_id || 0) === (r.credit_wh_id || 0)) continue;
    if (d) add(r.debit, r.debit_wh_id, r, 1, isOpen);
    if (k) add(r.credit, r.credit_wh_id, r, -1, isOpen);
  }
  const groups = {};
  for (const g of m.values()) {
    const cq = g.oq + g.iq - g.xq, cv = g.ov + g.iv - g.xv;
    if (!g.ov && !g.iv && !g.xv && !g.oq && !g.iq && !g.xq) continue;
    const it = items[g.item_id];
    (groups[g.account] = groups[g.account] || []).push({ code: it?.code || (g.co_id ? c.cos[g.co_id]?.code : '') || '', name: it?.name || (g.co_id ? c.cos[g.co_id]?.name : '') || '(Không chi tiết)', unit: it?.unit || '', kho: c.whName(g.wh_id),
      dk_sl: g.oq, dk_gt: r0(g.ov), n_sl: g.iq, n_gt: r0(g.iv), x_sl: g.xq, x_gt: r0(g.xv), ck_sl: cq, ck_gt: r0(cv) });
  }
  return Object.keys(groups).sort().map(acc => {
    const rows = groups[acc].sort((a, b) => (a.kho + a.code).localeCompare(b.kho + b.code));
    const tot = Object.fromEntries(['dk_gt', 'n_gt', 'x_gt', 'ck_gt'].map(f => [f, rows.reduce((s, x) => s + x[f], 0)]));
    return { account: acc, name: c.accName[acc] || '', rows, tot };
  });
}
// Lãi lỗ theo đối tượng THCP (không gồm chi phí sản xuất 62x/154 chưa kết chuyển và thuế TNDN)
function laiLoTHCP(c, from, to) {
  const m = new Map();
  const get = id => { if (!m.has(id)) m.set(id, { dt: 0, gt: 0, gv: 0, cpql: 0, cpk: 0 }); return m.get(id); };
  const cls = a => {
    if (/^5/.test(a)) return a.startsWith('521') ? 'gt' : 'dt';
    if (/^7/.test(a)) return 'dt';
    if (a.startsWith('632')) return 'gv';
    if (/^(641|642|611|612)/.test(a)) return 'cpql';
    if (/^(635|615|811|812)/.test(a)) return 'cpk';
    return null;
  };
  for (const r of c.period(from, to)) {
    if (is911(r)) continue;
    const id = r.cost_object_id || 0;
    const cd = cls(r.debit), ck = cls(r.credit);
    if (cd) { const g = get(id); if (cd === 'dt') g.gt += r.amount; else g[cd] += r.amount; }
    if (ck) { const g = get(id); if (ck === 'dt') g.dt += r.amount; else if (ck === 'gt') g.gt -= r.amount; else g[ck] -= r.amount; }
  }
  const rows = [...m.entries()].map(([id, g]) => {
    const dtt = g.dt - g.gt, lg = dtt - g.gv, ln = lg - g.cpql - g.cpk;
    return { id, code: c.cos[id]?.code || '', name: id ? c.cos[id]?.name || '' : '(Không xác định đối tượng)', doanh_thu: r0(g.dt), giam_tru: r0(g.gt), dt_thuan: r0(dtt), gia_von: r0(g.gv), lai_gop: r0(lg), cp_ql: r0(g.cpql), cp_khac: r0(g.cpk), lai_lo: r0(ln), ty_suat: dtt ? Math.round(ln / dtt * 1000) / 10 : null };
  }).filter(x => x.doanh_thu || x.giam_tru || x.gia_von || x.cp_ql || x.cp_khac).sort((a, b) => (a.id ? 0 : 1) - (b.id ? 0 : 1) || a.code.localeCompare(b.code));
  const tot = Object.fromEntries(['doanh_thu', 'giam_tru', 'dt_thuan', 'gia_von', 'lai_gop', 'cp_ql', 'cp_khac', 'lai_lo'].map(f => [f, rows.reduce((s, x) => s + x[f], 0)]));
  return { rows, tot };
}
const TH_BOOKS = [
  { key: 'TSCD', name: 'Sổ tài sản cố định – Bảng tính khấu hao (hao mòn) TSCĐ', required: false, optional: true, nocode: true },
  { key: 'PBCP', name: 'Bảng phân bổ chi phí trả trước, công cụ dụng cụ (TK 242)', required: false, optional: true, nocode: true },
  { key: 'THCN', name: 'Bảng tổng hợp công nợ (131, 136, 138, 141, 331, 334, 338...)', required: false, optional: true, nocode: true },
  { key: 'TUOINO_R', name: 'Phân tích tuổi nợ phải thu khách hàng (hạn thanh toán, quá hạn)', required: false, optional: true, nocode: true },
  { key: 'TUOINO_P', name: 'Phân tích tuổi nợ phải trả nhà cung cấp (hạn thanh toán, quá hạn)', required: false, optional: true, nocode: true },
  { key: 'THTK', name: 'Bảng tổng hợp nhập – xuất – tồn kho (151–157)', required: false, optional: true, nocode: true },
  { key: 'LLTHCP', name: 'Báo cáo lãi lỗ theo đối tượng THCP', required: false, optional: true, nocode: true },
];

// ===== TT 152/2025/TT-BTC – sổ hộ kinh doanh =====
function H2c(c, from, to) { // Sổ chi tiết doanh thu, chi phí: (3) = (1) - (2); (4) thuế TNCN = (3) x thuế suất
  const d = S2b(c, from, to), p = pnl(c, from, to);
  const rev = d.tong_thu_nhap, cp = d.tong_chi_phi, diff = rev - cp;
  return { ...d, chenh_lech: r0(diff), thue_suat: c.company.cit_rate || 0, thue_tncn: r0(Math.max(0, diff) * (c.company.cit_rate || 0) / 100), thue_gtgt_truc_tiep: r0(p.vat) };
}
function H2a(c, from, to) { const d = soDoanhThu(c, from, to); return { ...d, vat: r0(vatDirect(c, from, to)), cit: r0(citCalc(c, from, to)), thue_gtgt: vatDirectBlock(c, from, to), thue_tncn: citBlock(c, from, to) }; }

// Danh mục sổ theo chế độ và nhóm
const TT58_BOOKS = {
  1: ['S1'], 2: ['S2a', 'S2b', 'S2c', 'S2d'], 3: ['S3a', 'S3b'], 4: ['S2b', 'S2c', 'S2d', 'S3b'],
};
function bookList(company) { return bookList0(company).concat(TH_BOOKS); }
const HKD_BOOKS = { 1: ['H1a'], 2: ['H2a'], 3: ['H2b', 'H2c', 'H2d', 'H2e'] };
function bookList0(company) {
  if (company.regime === 'HKD') {
    const req = HKD_BOOKS[company.tt58_group] || [];
    return [['H1a', 'S1a-HKD Sổ doanh thu bán hàng hóa, dịch vụ'], ['H2a', 'S2a-HKD Sổ doanh thu bán hàng hóa, dịch vụ'], ['H2b', 'S2b-HKD Sổ doanh thu bán hàng hóa, dịch vụ'],
      ['H2c', 'S2c-HKD Sổ chi tiết doanh thu, chi phí'], ['H2d', 'S2d-HKD Sổ chi tiết vật liệu, dụng cụ, sản phẩm, hàng hóa'], ['H2e', 'S2e-HKD Sổ chi tiết tiền'], ['S4a', 'Sổ chi tiết công nợ (tự chọn)']]
      .map(([k, n]) => ({ key: k, name: n, required: req.includes(k), optional: !req.includes(k) })).filter(b => b.required || ['H2d', 'H2e', 'S4a'].includes(b.key));
  }
  if (company.regime === 'TT58') {
    const req = TT58_BOOKS[company.tt58_group] || [];
    const all = [
      ['S1', 'S1-DNSN Sổ doanh thu bán hàng hóa, dịch vụ'], ['S2a', 'S2a-DNSN Sổ doanh thu bán hàng hóa, dịch vụ'], ['S2b', 'S2b-DNSN Sổ chi tiết doanh thu, chi phí'],
      ['S2c', 'S2c-DNSN Sổ chi tiết vật liệu, dụng cụ, sản phẩm, hàng hóa'], ['S2d', 'S2d-DNSN Sổ chi tiết tiền'], ['S3a', 'S3a-DNSN Sổ doanh thu bán hàng hóa, dịch vụ'],
      ['S3b', 'S3b-DNSN Sổ theo dõi nghĩa vụ thuế GTGT'], ['S4a', 'S4a-DNSN Sổ chi tiết thanh toán công nợ'], ['S4d', 'S4d-DNSN Sổ theo dõi vốn chủ sở hữu'],
    ];
    const books = all.map(([k, n]) => ({ key: k, name: n, required: req.includes(k), optional: k.startsWith('S4') })).filter(b => b.required || b.optional);
    const fin = [2, 4].includes(+company.tt58_group);
    books.push({ key: 'THCP', name: 'Sổ chi phí theo đối tượng tập hợp chi phí', required: false, optional: true });
    books.push({ key: 'B01_DNSN', name: 'B01-DNSN Báo cáo tình hình tài chính', required: fin, optional: !fin });
    books.push({ key: 'B02_DNSN', name: 'B02-DNSN Báo cáo kết quả hoạt động kinh doanh', required: fin, optional: !fin });
    return books;
  }
  if (company.regime === 'TT24') return [
    { key: 'NKC', name: 'Sổ Nhật ký chung', required: true }, { key: 'SOCAI', name: 'Sổ Cái (kể cả TK ngoài bảng 008, 012, 013...)', required: true },
    { key: 'TIEN', name: 'Sổ quỹ tiền mặt / Sổ tiền gửi ngân hàng, kho bạc', required: true }, { key: 'KHO', name: 'Sổ chi tiết nguyên liệu, vật liệu, công cụ, dụng cụ, sản phẩm, hàng hóa', required: true },
    { key: 'CONGNO', name: 'Sổ chi tiết thanh toán với người mua, người bán', required: true },
    { key: 'THCP', name: 'Sổ chi phí theo đối tượng tập hợp chi phí', required: false },
    { key: 'CDTK', name: 'Bảng cân đối tài khoản (gồm TK ngoài bảng)', required: true },
    { key: 'B01_BCTC', name: 'B01/BCTC Báo cáo tình hình tài chính', required: true },
    { key: 'B02_BCTC', name: 'B02/BCTC Báo cáo kết quả hoạt động', required: true },
    { key: 'BCQT', name: 'B01/BCQT Báo cáo quyết toán kinh phí hoạt động', required: true },
  ];
  if (['TT99', 'TT200'].includes(company.regime)) return [
    { key: 'NKC', name: 'S03a-DN Sổ Nhật ký chung', required: true }, { key: 'SOCAI', name: 'S03b-DN Sổ Cái', required: true },
    { key: 'TIEN', name: 'S07-DN Sổ quỹ tiền mặt / S08-DN Sổ tiền gửi ngân hàng', required: true }, { key: 'KHO', name: 'S10-DN Sổ chi tiết vật liệu, dụng cụ, sản phẩm, hàng hóa', required: true },
    { key: 'CONGNO', name: 'S31-DN Sổ chi tiết thanh toán với người mua, người bán', required: true },
    { key: 'THCP', name: 'S36-DN Sổ chi phí sản xuất, kinh doanh (theo đối tượng THCP)', required: false },
    { key: 'CDTK', name: 'Bảng cân đối tài khoản', required: true },
    { key: 'B01_DN', name: company.regime === 'TT99' ? 'B01-DN Báo cáo tình hình tài chính' : 'B01-DN Bảng cân đối kế toán', required: true },
    { key: 'B02_DN', name: 'B02-DN Báo cáo kết quả hoạt động kinh doanh', required: true },
    { key: 'B03_DN', name: 'B03-DN Báo cáo lưu chuyển tiền tệ (phương pháp trực tiếp)', required: true },
    { key: 'B09', name: 'B09-DN Bản thuyết minh báo cáo tài chính', required: true },
  ];
  return [
    { key: 'NKC', name: 'S03a-DNN Sổ Nhật ký chung', required: true }, { key: 'SOCAI', name: 'S03b-DNN Sổ Cái', required: true },
    { key: 'TIEN', name: 'Sổ quỹ tiền mặt / Sổ tiền gửi ngân hàng', required: true }, { key: 'KHO', name: 'Sổ chi tiết vật liệu, dụng cụ, sản phẩm, hàng hóa', required: true },
    { key: 'CONGNO', name: 'Sổ chi tiết thanh toán với người mua, người bán', required: true },
    { key: 'THCP', name: 'Sổ chi phí theo đối tượng tập hợp chi phí', required: false },
    { key: 'CDTK', name: 'F01-DNN Bảng cân đối tài khoản', required: true }, { key: 'B01_DNN', name: 'B01a-DNN Báo cáo tình hình tài chính', required: true },
    { key: 'B02_DNN', name: 'B02-DNN Báo cáo kết quả hoạt động kinh doanh', required: true },
    { key: 'B03_DNN', name: 'B03-DNN Báo cáo lưu chuyển tiền tệ (phương pháp trực tiếp, khuyến khích lập)', required: false },
    { key: 'B09', name: 'B09-DNN Bản thuyết minh báo cáo tài chính', required: true },
  ];
}

function run(companyId, key, q) {
  const c = new Ctx(companyId);
  const from = q.from || `${new Date().getFullYear()}-01-01`, to = q.to || `${new Date().getFullYear()}-12-31`;
  const map = {
    H1a: () => soDoanhThu(c, from, to), H2a: () => H2a(c, from, to), H2b: () => ({ ...soDoanhThu(c, from, to), vat: r0(vatDirect(c, from, to)), thue_gtgt: vatDirectBlock(c, from, to) }),
    H2c: () => H2c(c, from, to), H2d: () => soKho(c, from, to, q.item_id, q.wh_id), H2e: () => soTien(c, from, to),
    S1: () => S1(c, from, to), S2a: () => S2a(c, from, to), S3a: () => S3a(c, from, to), S2b: () => S2b(c, from, to),
    S2c: () => soKho(c, from, to, q.item_id, q.wh_id), KHO: () => soKho(c, from, to, q.item_id, q.wh_id), THCP: () => soTHCP(c, from, to), S2d: () => soTien(c, from, to), TIEN: () => soTien(c, from, to),
    S3b: () => S3b(c, from, to), S4a: () => soCongNo(c, from, to), CONGNO: () => soCongNo(c, from, to), S4d: () => S4d(c, from, to),
    B01_DNSN: () => B01_DNSN(c, to), B02_DNSN: () => B02_DNSN(c, from, to),
    NKC: () => nhatKyChung(c, from, to), SOCAI: () => soCai(c, q.account || '111', from, to), CDTK: () => bangCanDoiTK(c, from, to),
    B01_DNN: () => B01_DNN(c, to), B02_DNN: () => B02_DNN(c, from, to),
    TSCD: () => require('./assets').report(companyId, 'TS', from, to), PBCP: () => require('./assets').report(companyId, 'PB', from, to),
    THCN: () => tongHopCongNo(c, from, to, q.acc), TUOINO_R: () => require('./aging').report(c, 'R', to), TUOINO_P: () => require('./aging').report(c, 'P', to), THTK: () => tongHopTonKho(c, from, to, q.wh_id), LLTHCP: () => laiLoTHCP(c, from, to),
    B01_BCTC: () => B01_BCTC(c, to), B02_BCTC: () => B02_BCTC(c, from, to), BCQT: () => BCQT(c, from, to),
    B01_DN: () => B01_DN(c, to, c.company.regime), B02_DN: () => B02_DN(c, from, to, c.company.regime),
    B03_DN: () => require('./fsnotes').B03(c, from, to), B03_DNN: () => require('./fsnotes').B03(c, from, to),
    B09: () => require('./fsnotes').B09(c, from, to, ['TT99', 'TT200'].includes(c.company.regime) ? B02_DN(c, from, to, c.company.regime) : B02_DNN(c, from, to)),
  };
  if (!map[key]) throw new Error('Không có mẫu sổ này');
  return { key, from, to, company: c.company, data: map[key]() };
}

function dashboard(companyId, from, to) {
  const c = new Ctx(companyId);
  let p = pnl(c, from, to);
  if (c.company.regime === 'TT24') { const v = Object.fromEntries(B02_BCTC(c, from, to).lines.map(l => [l.code, l.value])); p = { rev: v['400'], giamtru: 0, totalCp: v['450'] + v['460'], profit: v['520'] }; }
  const cash = soTien(c, from, to);
  const cn = soCongNo(c, from, to);
  return {
    doanh_thu: r0(p.rev - p.giamtru), chi_phi: r0(p.totalCp), loi_nhuan: r0(p.profit),
    tien: r0(cash.reduce((s, x) => s + x.close, 0)), phai_thu: r0(cn.reduce((s, x) => s + Math.max(0, x.close_thu), 0)), phai_tra: r0(cn.reduce((s, x) => s + Math.max(0, x.close_tra), 0)),
    ton_kho: r0(c.bal(['152', '153', '155', '156'], to)),
  };
}

// Tổng hợp một DN cho báo cáo nhiều khách hàng (B7): doanh thu, lợi nhuận, thuế phát sinh trong kỳ, tiền, công nợ
function summary(companyId, from, to) {
  const c = new Ctx(companyId), d = dashboard(companyId, from, to);
  let vat;
  if (c.company.vat_method === 'KT') { const rs = c.period(from, to); vat = rs.filter(r => r.kind === 'vat_out').reduce((s, r) => s + r.amount, 0) - rs.filter(r => r.kind === 'vat_in').reduce((s, r) => s + r.amount, 0); }
  else vat = vatDirect(c, from, to);
  const cit = c.company.regime === 'TT24' ? 0 : citCalc(c, from, to);
  const q = db.prepare(`SELECT COUNT(*) n, MAX(date) last, SUM(CASE WHEN type='BAN' THEN 1 ELSE 0 END) ban, SUM(CASE WHEN type='MUA' THEN 1 ELSE 0 END) mua FROM vouchers WHERE company_id=? AND date BETWEEN ? AND ?`).get(companyId, from, to);
  const last = db.prepare('SELECT MAX(date) d, MAX(created_at) c FROM vouchers WHERE company_id=?').get(companyId);
  return { ...d, thue_gtgt: r0(vat), thue_tn: r0(cit), so_ct: q.n, so_ban: q.ban || 0, so_mua: q.mua || 0, ct_cuoi: last.d, nhap_cuoi: last.c };
}

module.exports = { run, bookList, dashboard, summary, Ctx, pnl, citCalc };
