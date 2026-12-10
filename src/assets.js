'use strict';
// Phân hệ khấu hao TSCĐ, phân bổ chi phí chờ phân bổ / CCDC (TK 242)
// - Doanh nghiệp: khấu hao đường thẳng theo tháng; tháng bắt đầu (và tháng thôi trích) tính theo số ngày sử dụng thực tế
//   (nguyên tắc trích khấu hao theo ngày của Thông tư 45/2013/TT-BTC).
// - Đơn vị HCSN (TT24): tài sản chọn "hao mòn theo năm" được tính một lần vào tháng 12 cho số tháng sử dụng trong năm.
// - Chi phí chờ phân bổ: phân bổ đều theo số kỳ (tháng), từ tháng bắt đầu.
const { db, tx } = require('./db');
const { mapFor } = require('./charts');
const { saveVoucher, recalcCosts } = require('./posting');
// Nguyên giá của tài sản ghi tăng từ chứng từ = số ghi Nợ TK tài sản trên dòng chứng từ (kể cả giá xuất kho CCDC tự tính)
function linkedCost(companyId) {
  recalcCosts(companyId);
  return Object.fromEntries(db.prepare('SELECT a.id, SUM(j.amount) s FROM assets a JOIN journal j ON j.line_id=a.line_id AND j.debit=a.asset_account WHERE a.company_id=? AND a.line_id IS NOT NULL GROUP BY a.id').all(companyId).map(r => [r.id, r.s]));
}
const withCost = (list, lc) => list.map(a => a.line_id ? { ...a, cost: lc[a.id] || 0 } : a);

const pad = n => String(n).padStart(2, '0');
const lastDay = p => { const [y, m] = p.split('-').map(Number); return `${p}-${pad(new Date(Date.UTC(y, m, 0)).getUTCDate())}`; };
const dim = p => +lastDay(p).slice(8);
const monthsBetween = (a, b) => { const [y1, m1] = a.split('-').map(Number), [y2, m2] = b.split('-').map(Number); return (y2 - y1) * 12 + (m2 - m1); };

function defaults(company, o, linked) {
  const M = mapFor(company.regime);
  o.kind = o.kind === 'PB' ? 'PB' : 'TS';
  if (o.kind === 'PB') { o.asset_account = o.asset_account || '242'; o.dep_account = o.dep_account || o.asset_account; o.exp_account = o.exp_account || M.admin_exp; o.method = 'M'; }
  else { o.asset_account = o.asset_account || M.fixed; o.dep_account = o.dep_account || M.dep; o.exp_account = o.exp_account || M.dep_exp; o.method = o.method === 'Y' ? 'Y' : 'M'; }
  o.cost = +o.cost || 0; o.months = +o.months || 0; o.accum_open = +o.accum_open || 0;
  if (!o.code || !o.name) throw new Error('Nhập mã và tên');
  if (o.cost <= 0 && !linked) throw new Error('Nguyên giá / giá trị phải lớn hơn 0');
  if (o.months <= 0) throw new Error('Nhập số tháng sử dụng / số kỳ phân bổ');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(o.start_date || '')) throw new Error('Nhập ngày bắt đầu tính khấu hao / phân bổ');
  if (o.accum_open < 0 || (!linked && o.accum_open > o.cost)) throw new Error('Lũy kế đầu kỳ không hợp lệ');
  {
    const known = new Set(db.prepare('SELECT code FROM accounts WHERE company_id=?').all(company.id).map(a => a.code));
    for (const a of [o.asset_account, o.dep_account, o.exp_account]) if (!known.has(a)) throw new Error(`Tài khoản ${a} không có trong hệ thống tài khoản của DN`);
  }
  o.cost_object_id = +o.cost_object_id || null;
  o.stop_date = o.stop_date || null;
  return o;
}

// Số khấu hao / phân bổ của một tài sản cho kỳ p (YYYY-MM)
function amountFor(a, p, postedBefore) {
  const first = p + '-01', last = lastDay(p);
  if (a.start_date > last) return 0;
  if (a.stop_date && a.stop_date < first) return 0;
  const remaining = a.cost - a.accum_open - postedBefore;
  if (remaining <= 0.5) return 0;
  const monthly = a.cost / a.months;
  let amt;
  if (a.method === 'Y') {
    if (!p.endsWith('-12')) return 0;
    const y = p.slice(0, 4), s = a.start_date.slice(0, 7) > `${y}-01` ? a.start_date.slice(0, 7) : `${y}-01`;
    const e = a.stop_date && a.stop_date.slice(0, 7) < `${y}-12` ? a.stop_date.slice(0, 7) : `${y}-12`;
    amt = monthly * Math.max(0, monthsBetween(s, e) + 1);
  } else {
    let days = dim(p), from = 1, to = days;
    if (a.kind === 'TS' && a.start_date.slice(0, 7) === p) from = +a.start_date.slice(8);
    if (a.kind === 'TS' && a.stop_date && a.stop_date.slice(0, 7) === p) to = +a.stop_date.slice(8);
    amt = monthly * Math.max(0, to - from + 1) / days;
  }
  amt = Math.round(Math.min(amt, remaining));
  if (remaining - amt < 1) amt = Math.round(remaining);
  return amt;
}

function compute(company, p) {
  if (!/^\d{4}-\d{2}$/.test(p || '')) throw new Error('Chọn kỳ (tháng/năm)');
  const assets = withCost(db.prepare('SELECT * FROM assets WHERE company_id=? ORDER BY kind DESC, code').all(company.id), linkedCost(company.id));
  const posted = db.prepare('SELECT asset_id, SUM(amount) s FROM dep_entries WHERE company_id=? AND period<? GROUP BY asset_id').all(company.id, p);
  const pm = Object.fromEntries(posted.map(r => [r.asset_id, r.s]));
  return assets.map(a => ({ asset: a, amount: amountFor(a, p, pm[a.id] || 0), before: a.accum_open + (pm[a.id] || 0) })).filter(x => x.amount > 0);
}

function existing(company, p) {
  return db.prepare("SELECT * FROM vouchers WHERE company_id=? AND type='KHAC' AND purpose=?").get(company.id, 'KHPB:' + p);
}

function preview(company, p) {
  const v = existing(company, p);
  return { period: p, voucher: v ? { id: v.id, number: v.number, total: v.total } : null,
    lines: compute(company, p).map(x => ({ id: x.asset.id, code: x.asset.code, name: x.asset.name, kind: x.asset.kind, debit: x.asset.exp_account, credit: x.asset.dep_account, cost: x.asset.cost, before: x.before, amount: x.amount, after: x.before + x.amount })) };
}

// Lập (hoặc lập lại) chứng từ khấu hao, phân bổ của kỳ p
function run(company, userId, p) {
  const date = lastDay(p);
  if (company.locked_until && date <= company.locked_until) throw new Error('Kỳ kế toán đã khóa sổ đến ngày ' + company.locked_until);
  return tx(() => {
    const old = existing(company, p);
    if (old) db.prepare('DELETE FROM vouchers WHERE id=?').run(old.id);
    db.prepare('DELETE FROM dep_entries WHERE company_id=? AND period=?').run(company.id, p);
    const rows = compute(company, p);
    if (!rows.length) return { id: null, count: 0 };
    const [y, m] = p.split('-');
    const id = saveVoucher(company, userId, { type: 'KHAC', date, number: old?.number, purpose: 'KHPB:' + p, description: `Trích khấu hao TSCĐ, phân bổ chi phí tháng ${m}/${y}`,
      lines: rows.map(x => ({ account: x.asset.exp_account, account2: x.asset.dep_account, amount: x.amount, cost_object_id: x.asset.cost_object_id, cp_group: x.asset.kind === 'TS' ? 'c' : 'd', description: `${x.asset.kind === 'TS' ? (x.asset.method === 'Y' ? 'Hao mòn' : 'Khấu hao') : 'Phân bổ'} ${x.asset.code} – ${x.asset.name}` })) });
    const ins = db.prepare('INSERT INTO dep_entries (company_id, asset_id, period, amount, voucher_id) VALUES (?,?,?,?,?)');
    for (const x of rows) ins.run(company.id, x.asset.id, p, x.amount, id);
    return { id, count: rows.length, total: rows.reduce((s, x) => s + x.amount, 0) };
  });
}

// Bảng tính khấu hao TSCĐ / bảng phân bổ chi phí trả trước cho khoảng thời gian
function report(companyId, kind, from, to) {
  const pf = from.slice(0, 7), pt = to.slice(0, 7);
  const assets = withCost(db.prepare('SELECT * FROM assets WHERE company_id=? AND kind=? ORDER BY code').all(companyId, kind), linkedCost(companyId));
  const ent = db.prepare('SELECT asset_id, period, amount FROM dep_entries WHERE company_id=?').all(companyId);
  const rows = assets.map(a => {
    const mine = ent.filter(e => e.asset_id === a.id);
    const open = a.accum_open + mine.filter(e => e.period < pf).reduce((s, e) => s + e.amount, 0);
    const inP = mine.filter(e => e.period >= pf && e.period <= pt).reduce((s, e) => s + e.amount, 0);
    return { code: a.code, name: a.name, start_date: a.start_date, months: a.months, method: a.method, asset_account: a.asset_account, exp_account: a.exp_account,
      cost: a.cost, monthly: Math.round(a.cost / a.months), open: Math.round(open), period: Math.round(inP), close: Math.round(open + inP), remain: Math.round(a.cost - open - inP), stop_date: a.stop_date };
  }).filter(r => r.start_date <= to);
  const tot = Object.fromEntries(['cost', 'open', 'period', 'close', 'remain'].map(f => [f, rows.reduce((s, r) => s + r[f], 0)]));
  return { kind, rows, tot };
}

module.exports = { defaults, preview, run, report, lastDay, linkedCost, withCost };

// ===== Ghi tăng TSCĐ, CCDC / chi phí trả trước từ chứng từ (Hóa đơn MV, Nghiệp vụ khác) =====
const isFA = (regime, a) => /^21[123]/.test(a || '');
const isPB = a => /^242/.test(a || '');
function depAccFor(company, acc, known) {
  const map24 = { '2111': '2141', '2113': '2143', '2121': '2151', '2123': '2153' };
  let d = company.regime === 'TT24' ? map24[acc] || '2141' : acc.startsWith('212') ? '2142' : acc.startsWith('213') ? '2143' : '2141';
  if (!known.has(d)) d = known.has('214') ? '214' : d;
  return d;
}
function syncFromVoucher(company, v, voucherId, lines) {
  const linked = db.prepare('SELECT * FROM assets WHERE company_id=? AND voucher_id=?').all(company.id, voucherId);
  const M = mapFor(company.regime);
  const known = new Set(db.prepare('SELECT code FROM accounts WHERE company_id=?').all(company.id).map(a => a.code));
  const items = new Map(db.prepare('SELECT * FROM items WHERE company_id=?').all(company.id).map(i => [i.id, i]));
  const keep = new Set();
  if (['MUA', 'KHAC'].includes(v.type)) lines.forEach((l, i) => {
    const acc = l.account; if (!(isFA(company.regime, acc) || isPB(acc))) return;
    const no = i + 1, kind = isPB(acc) ? 'PB' : 'TS';
    if (!(+l.months > 0)) throw new Error(`Dòng ${no}: TK Nợ ${acc} là ${kind === 'TS' ? 'TSCĐ' : 'chi phí chờ phân bổ / CCDC'} – nhập "Số tháng KH/PB" để phần mềm ghi tăng và tự tính ${kind === 'TS' ? 'khấu hao' : 'phân bổ'}`);
    const name = (l.description || items.get(+l.item_id)?.name || v.description || acc).slice(0, 200);
    const old = linked.find(a => a.line_no === no);
    if (old) {
      db.prepare('UPDATE assets SET line_id=?, cost=?, months=?, asset_account=?, kind=?, cost_object_id=COALESCE(?, cost_object_id) WHERE id=?')
        .run(l.id, l.amount || 0, +l.months, acc, kind, l.cost_object_id || null, old.id);
      keep.add(old.id);
    } else {
      const code = `${kind}-${v.number}-${no}`;
      const r = db.prepare(`INSERT INTO assets (company_id, code, name, kind, asset_account, dep_account, exp_account, cost, start_date, months, accum_open, cost_object_id, method, voucher_id, line_no, line_id)
        VALUES (?,?,?,?,?,?,?,?,?,?,0,?,?,?,?,?)`).run(company.id, code, name, kind, acc, kind === 'TS' ? depAccFor(company, acc, known) : acc,
          kind === 'TS' ? M.dep_exp : M.admin_exp, l.amount || 0, v.date, +l.months, l.cost_object_id || null, kind === 'TS' && company.regime === 'TT24' ? 'Y' : 'M', voucherId, no, l.id);
      keep.add(Number(r.lastInsertRowid));
    }
  });
  for (const a of linked) if (!keep.has(a.id)) {
    if (db.prepare('SELECT 1 FROM dep_entries WHERE asset_id=? LIMIT 1').get(a.id)) throw new Error(`${a.code} – ${a.name} đã trích khấu hao / phân bổ, không bỏ ghi tăng được`);
    db.prepare('DELETE FROM assets WHERE id=?').run(a.id);
  }
}
function beforeVoucherDelete(companyId, voucherId) {
  const a = db.prepare('SELECT a.* FROM assets a WHERE a.company_id=? AND a.voucher_id=? AND EXISTS (SELECT 1 FROM dep_entries e WHERE e.asset_id=a.id) LIMIT 1').get(companyId, voucherId);
  if (a) throw new Error(`Chứng từ đã ghi tăng ${a.code} – ${a.name} và đã trích khấu hao / phân bổ, không xóa được`);
  db.prepare('DELETE FROM assets WHERE company_id=? AND voucher_id=?').run(companyId, voucherId);
}
module.exports.syncFromVoucher = syncFromVoucher;
module.exports.beforeVoucherDelete = beforeVoucherDelete;
