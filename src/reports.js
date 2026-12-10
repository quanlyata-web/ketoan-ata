'use strict';
const { db } = require('./db');
const { CP_GROUPS } = require('./charts');
const { recalcCosts } = require('./posting');

const OPEN_DATE = '1900-01-01';
const sw = (code, prefixes) => prefixes.some(p => code.startsWith(p));
const r0 = n => Math.round(n || 0);
const prevDay = d => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() - 1); return t.toISOString().slice(0, 10); };

class Ctx {
  constructor(companyId) {
    recalcCosts(companyId);
    this.company = db.prepare('SELECT * FROM companies WHERE id=?').get(companyId);
    this.rows = db.prepare(`SELECT j.*, v.number vnumber, v.type vtype, v.date vdate FROM journal j LEFT JOIN vouchers v ON v.id=j.voucher_id
      WHERE j.company_id=? ORDER BY j.date, j.voucher_id, j.id`).all(companyId);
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
function vatDirect(c, from, to) {
  if (c.company.vat_method === 'KT') return 0;
  const bl = Object.fromEntries(c.lines.map(l => [l.id, l]));
  return revenueRows(c, from, to).reduce((s, r) => s + r.amount * (bl[r.bl_id]?.vat_pct || 0) / 100, 0);
}
function pnl(c, from, to) {
  // doanh thu, thu nhập; chi phí theo nhóm S2b
  const rows = c.period(from, to).filter(r => !is911(r));
  let rev = 0, other = 0, giamtru = 0; const cp = Object.fromEntries(Object.keys(CP_GROUPS).map(k => [k, 0]));
  for (const r of rows) {
    if (r.credit.startsWith('511')) rev += r.amount;
    if (r.debit.startsWith('511')) giamtru += r.amount;
    if (sw(r.credit, ['515', '711'])) other += r.amount;
    if (sw(r.debit, ['515', '711'])) other -= r.amount;
    if (sw(r.debit, ['632', '635', '642', '811'])) cp[r.cp_group && cp[r.cp_group] !== undefined ? r.cp_group : (r.debit === '632' ? 'a' : 'e')] += r.amount;
    if (sw(r.credit, ['632', '635', '642', '811'])) cp[r.cp_group && cp[r.cp_group] !== undefined ? r.cp_group : (r.credit === '632' ? 'a' : 'e')] -= r.amount;
  }
  const vat = vatDirect(c, from, to);
  const totalCp = Object.values(cp).reduce((a, b) => a + b, 0);
  return { rev, giamtru, other, vat, cp, totalCp, income: rev - giamtru - vat + other, profit: rev - giamtru - vat + other - totalCp };
}
// Thuế TNDN tạm tính (TT58): theo tỷ lệ % doanh thu hoặc theo thu nhập tính thuế, tách theo từng năm
function citCalc(c, from, to) {
  if (from > to) return 0;
  const bl = Object.fromEntries(c.lines.map(l => [l.id, l]));
  if (c.company.cit_method === 'TL') return revenueRows(c, from, to).reduce((s, r) => s + r.amount * (bl[r.bl_id]?.cit_pct || 0) / 100, 0);
  let total = 0;
  for (let y = +from.slice(0, 4); y <= +to.slice(0, 4); y++) {
    const a = from > `${y}-01-01` ? from : `${y}-01-01`, b = to < `${y}-12-31` ? to : `${y}-12-31`;
    const p = pnl(c, a, b).profit; if (p > 0) total += p * (c.company.cit_rate || 0) / 100;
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
    cp.find(x => x.key === k).rows.push({ ...c.ref(r), dien_giai: r.description, so_tien: r.amount });
  }
  cp.forEach(g => g.total = g.rows.reduce((s, x) => s + x.so_tien, 0));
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

// Danh mục sổ theo chế độ và nhóm
const TT58_BOOKS = {
  1: ['S1'], 2: ['S2a', 'S2b', 'S2c', 'S2d'], 3: ['S3a', 'S3b'], 4: ['S2b', 'S2c', 'S2d', 'S3b'],
};
function bookList(company) {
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
  return [
    { key: 'NKC', name: 'S03a-DNN Sổ Nhật ký chung', required: true }, { key: 'SOCAI', name: 'S03b-DNN Sổ Cái', required: true },
    { key: 'TIEN', name: 'Sổ quỹ tiền mặt / Sổ tiền gửi ngân hàng', required: true }, { key: 'KHO', name: 'Sổ chi tiết vật liệu, dụng cụ, sản phẩm, hàng hóa', required: true },
    { key: 'CONGNO', name: 'Sổ chi tiết thanh toán với người mua, người bán', required: true },
    { key: 'THCP', name: 'Sổ chi phí theo đối tượng tập hợp chi phí', required: false },
    { key: 'CDTK', name: 'F01-DNN Bảng cân đối tài khoản', required: true }, { key: 'B01_DNN', name: 'B01a-DNN Báo cáo tình hình tài chính', required: true },
    { key: 'B02_DNN', name: 'B02-DNN Báo cáo kết quả hoạt động kinh doanh', required: true },
  ];
}

function run(companyId, key, q) {
  const c = new Ctx(companyId);
  const from = q.from || `${new Date().getFullYear()}-01-01`, to = q.to || `${new Date().getFullYear()}-12-31`;
  const map = {
    S1: () => S1(c, from, to), S2a: () => S2a(c, from, to), S3a: () => S3a(c, from, to), S2b: () => S2b(c, from, to),
    S2c: () => soKho(c, from, to, q.item_id, q.wh_id), KHO: () => soKho(c, from, to, q.item_id, q.wh_id), THCP: () => soTHCP(c, from, to), S2d: () => soTien(c, from, to), TIEN: () => soTien(c, from, to),
    S3b: () => S3b(c, from, to), S4a: () => soCongNo(c, from, to), CONGNO: () => soCongNo(c, from, to), S4d: () => S4d(c, from, to),
    B01_DNSN: () => B01_DNSN(c, to), B02_DNSN: () => B02_DNSN(c, from, to),
    NKC: () => nhatKyChung(c, from, to), SOCAI: () => soCai(c, q.account || '111', from, to), CDTK: () => bangCanDoiTK(c, from, to),
    B01_DNN: () => B01_DNN(c, to), B02_DNN: () => B02_DNN(c, from, to),
  };
  if (!map[key]) throw new Error('Không có mẫu sổ này');
  return { key, from, to, company: c.company, data: map[key]() };
}

function dashboard(companyId, from, to) {
  const c = new Ctx(companyId);
  const p = pnl(c, from, to);
  const cash = soTien(c, from, to);
  const cn = soCongNo(c, from, to);
  return {
    doanh_thu: r0(p.rev - p.giamtru), chi_phi: r0(p.totalCp), loi_nhuan: r0(p.profit),
    tien: r0(cash.reduce((s, x) => s + x.close, 0)), phai_thu: r0(cn.reduce((s, x) => s + Math.max(0, x.close_thu), 0)), phai_tra: r0(cn.reduce((s, x) => s + Math.max(0, x.close_tra), 0)),
    ton_kho: r0(c.bal(['152', '153', '155', '156'], to)),
  };
}

module.exports = { run, bookList, dashboard };
