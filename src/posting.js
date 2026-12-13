'use strict';
const { db, tx } = require('./db');
const { MAP, REGIMES, mapFor, isSimple } = require('./charts');

const STOCK_KINDS = ['HH', 'VL', 'DC', 'TP'];
const PREFIX = { BAN: 'BH', MUA: 'MH', THU: 'PT', CHI: 'PC', CHUYEN: 'CT', NK: 'NK', XK: 'XK', KHAC: 'NV' };
const TYPE_NAMES = { BAN: 'Hóa đơn bán ra', MUA: 'Hóa đơn mua vào', THU: 'Phiếu thu', CHI: 'Phiếu chi', CHUYEN: 'Chuyển tiền nội bộ', NK: 'Phiếu nhập kho', XK: 'Phiếu xuất kho', KHAC: 'Chứng từ nghiệp vụ khác' };

// Mục đích thu/chi -> tài khoản đối ứng mặc định (và nhóm chi phí S2b-DNSN)
const THU_PURPOSES = {
  thu_no: ['Thu nợ khách hàng', '131'], hoan_ung: ['Thu hoàn tạm ứng', '141'], vay: ['Nhận tiền vay', '3411'],
  gop_von: ['Nhận vốn góp của chủ sở hữu', '4111'], dt_tc: ['Thu lãi tiền gửi, doanh thu tài chính', '515'],
  thu_khac: ['Thu nhập khác', '711'], hoan_thue: ['Nhận hoàn thuế GTGT', '1331'], khac: ['Thu khác', '3388'],
};
const CHI_PURPOSES = {
  tra_no: ['Trả nợ nhà cung cấp', '331'], chi_phi: ['Chi phí hoạt động', '6422', 'e'], dv_mua_ngoai: ['Chi dịch vụ mua ngoài (điện, nước, thuê nhà...)', '6422', 'd'],
  tra_luong: ['Trả lương nhân viên', '334'], nop_bh: ['Nộp bảo hiểm', '3383'], nop_gtgt: ['Nộp thuế GTGT', '33311'],
  nop_tndn: ['Nộp thuế TNDN', '3334'], nop_tncn: ['Nộp thuế TNCN', '3335'], nop_thue_khac: ['Nộp thuế, phí, lệ phí khác', '3339'],
  tam_ung: ['Chi tạm ứng', '141'], tra_vay: ['Trả nợ gốc vay', '3411'], tra_lai: ['Trả lãi vay', '635', 'đ'],
  mua_tscd: ['Mua tài sản cố định', '2111'], rut_von: ['Hoàn trả vốn góp', '4111'], khac: ['Chi khác', '811', 'e'],
};

function stockAccount(kind) { return MAP.stock[kind] || null; }

function defaultCpGroup(account) {
  if (!account) return null;
  if (account === '632') return 'a';
  if (account === '635') return 'đ';
  if (account.startsWith('642') || account.startsWith('641')) return 'd';
  if (/^62[1-7]/.test(account)) return 'a';
  if (account === '811') return 'e';
  return null;
}

function nextNumber(companyId, type) {
  const p = PREFIX[type] || 'CT';
  const rows = db.prepare('SELECT number FROM vouchers WHERE company_id=? AND type=?').all(companyId, type);
  let max = 0;
  for (const r of rows) { const m = /(\d+)$/.exec(r.number); if (m) max = Math.max(max, +m[1]); }
  return p + String(max + 1).padStart(5, '0');
}

function round(n) { return Math.round((+n || 0)); }

// Sinh bút toán kép từ chứng từ
function buildEntries(company, v, lines) {
  const items = new Map(db.prepare('SELECT * FROM items WHERE company_id=?').all(company.id).map(i => [i.id, i]));
  const cash = v.cash_account_id ? db.prepare('SELECT * FROM cash_accounts WHERE id=? AND company_id=?').get(v.cash_account_id, company.id) : null;
  const cash2 = v.cash_account2_id ? db.prepare('SELECT * FROM cash_accounts WHERE id=? AND company_id=?').get(v.cash_account2_id, company.id) : null;
  const out = [];
  const M = mapFor(company.regime);
  const base = { date: v.date, partner_id: v.partner_id || null };
  const deduct = company.vat_method === 'KT';
  const E = (o) => out.push({ ...base, qty: 0, ...o, description: o.description || v.description || '' });

  const isStockAcc = a => /^15[235-7]/.test(a || ''); // 152,153,155,156,157 (154 là chi phí dở dang)
  const ext = l => ({ debit_partner_id: l.debit_partner_id || null, credit_partner_id: l.credit_partner_id || null, debit_wh_id: l.debit_wh_id || null, credit_wh_id: l.credit_wh_id || null, cost_object_id: l.cost_object_id || null });
  if (v.type === 'BAN') {
    const counter = cash ? cash.account_code : MAP.ar;
    for (const l of lines) {
      const it = l.item_id ? items.get(+l.item_id) : null;
      const dr = l.account || counter;
      const cr = l.account2 || (it ? ({ HH: M.rev_goods, TP: M.rev_fg, DV: M.rev_service }[it.kind] || M.rev_other) : M.rev_service);
      const x = ext(l); if (!x.debit_partner_id && !dr.startsWith('11')) x.debit_partner_id = v.partner_id || null;
      const dcash = dr.startsWith('11') ? cash?.id : null;
      E({ line_id: l.id, debit: dr, credit: cr, amount: l.amount, debit_cash_id: dcash, item_id: it?.id, qty: l.qty, bl_id: l.bl_id || it?.bl_id || null, kind: 'revenue', description: l.description, ...x });
      if (deduct && l.vat_amount > 0) E({ line_id: l.id, debit: dr, credit: MAP.vat_out, amount: l.vat_amount, debit_cash_id: dcash, kind: 'vat_out', description: 'Thuế GTGT đầu ra - ' + (l.description || v.description || ''), debit_partner_id: x.debit_partner_id, cost_object_id: x.cost_object_id });
    }
  } else if (v.type === 'MUA') {
    const counter = cash ? cash.account_code : MAP.ap;
    for (const l of lines) {
      const it = l.item_id ? items.get(+l.item_id) : null;
      const stockedItem = it && STOCK_KINDS.includes(it.kind);
      const dr = l.account || (stockedItem ? stockAccount(it.kind) : M.admin_exp);
      const cr = l.account2 || counter;
      const stocked = stockedItem && isStockAcc(dr);
      const x = ext(l); if (!x.credit_partner_id && !cr.startsWith('11')) x.credit_partner_id = v.partner_id || null;
      const ccash = cr.startsWith('11') ? cash?.id : null;
      const vatDeduct = deduct && v.has_invoice && l.vat_amount > 0;
      const cost = l.amount + (vatDeduct ? 0 : (l.vat_amount || 0));
      E({ line_id: l.id, debit: dr, credit: cr, amount: cost, credit_cash_id: ccash, item_id: it?.id, qty: stocked ? l.qty : 0,
          kind: stocked ? 'stock_in' : 'expense', cp_group: stocked ? null : (l.cp_group || defaultCpGroup(dr)), description: l.description, ...x });
      if (vatDeduct) E({ line_id: l.id, debit: /^21[123]/.test(dr) && db.prepare('SELECT 1 FROM accounts WHERE company_id=? AND code=?').get(company.id, '1332') ? '1332' : MAP.vat_in, credit: cr, amount: l.vat_amount, credit_cash_id: ccash, kind: 'vat_in', description: 'Thuế GTGT đầu vào - ' + (l.description || v.description || ''), credit_partner_id: x.credit_partner_id });
    }
  } else if (v.type === 'THU') {
    if (!cash) throw new Error('Chưa chọn quỹ tiền / tài khoản ngân hàng');
    for (const l of lines) E({ line_id: l.id, debit: cash.account_code, credit: l.account || '3388', amount: l.amount, debit_cash_id: cash.id, kind: 'cash', description: l.description });
  } else if (v.type === 'CHI') {
    if (!cash) throw new Error('Chưa chọn quỹ tiền / tài khoản ngân hàng');
    for (const l of lines) {
      const dr = l.account || '811';
      E({ line_id: l.id, debit: dr, credit: cash.account_code, amount: l.amount, credit_cash_id: cash.id, kind: 'cash', cp_group: l.cp_group || defaultCpGroup(dr), description: l.description });
    }
  } else if (v.type === 'CHUYEN') {
    if (!cash || !cash2) throw new Error('Chọn đủ tài khoản chuyển đi và nhận');
    for (const l of lines) E({ line_id: l.id, debit: cash2.account_code, credit: cash.account_code, amount: l.amount, debit_cash_id: cash2.id, credit_cash_id: cash.id, kind: 'transfer', description: l.description });
  } else if (v.type === 'NK') {
    for (const l of lines) {
      const it = items.get(+l.item_id); if (!it || !STOCK_KINDS.includes(it.kind)) throw new Error('Phiếu nhập kho chỉ dùng cho vật tư, hàng hóa, thành phẩm');
      E({ line_id: l.id, debit: stockAccount(it.kind), credit: l.account2 || MAP.wip, amount: l.amount, item_id: it.id, qty: l.qty, kind: 'stock_in', description: l.description });
    }
  } else if (v.type === 'XK') {
    for (const l of lines) {
      const it = items.get(+l.item_id); if (!it || !STOCK_KINDS.includes(it.kind)) throw new Error('Phiếu xuất kho chỉ dùng cho vật tư, hàng hóa, thành phẩm');
    }
    // Giá trị xuất kho do hàm tính giá bình quân sinh ra (src='cost')
  } else if (v.type === 'KHAC') {
    for (const l of lines) {
      const offB = a => /^0/.test(a || '');
      if (offB(l.account) || offB(l.account2)) {
        // TK ngoài bảng (loại 0): ghi đơn, chỉ ghi Nợ (tăng) hoặc chỉ ghi Có (giảm)
        if (l.account && l.account2) throw new Error('TK ngoài bảng (loại 0) ghi đơn: chỉ nhập TK Nợ (ghi tăng) hoặc TK Có (ghi giảm) trên một dòng');
        E({ line_id: l.id, debit: l.account || '', credit: l.account2 || '', amount: l.amount, kind: 'offbal', description: l.description, cost_object_id: l.cost_object_id || null });
        continue;
      }
      if (!l.account || !l.account2) throw new Error('Nhập đủ TK Nợ và TK Có');
      const it = l.item_id ? items.get(+l.item_id) : null;
      const stockedItem = it && STOCK_KINDS.includes(it.kind);
      if (stockedItem && isStockAcc(l.account2) && !isStockAcc(l.account)) continue; // xuất kho: giá trị tự tính
      const stockIn = stockedItem && isStockAcc(l.account);
      E({ line_id: l.id, debit: l.account, credit: l.account2, amount: l.amount, partner_id: l.partner_id || v.partner_id || null, item_id: it?.id || null, qty: stockIn ? l.qty : 0,
          kind: stockIn ? 'stock_in' : 'other', cp_group: l.cp_group || defaultCpGroup(l.account), description: l.description, ...ext(l) });
    }
  }
  // Gán quỹ tiền / tài khoản ngân hàng cho bút toán ghi TK 111, 112 (để lên sổ quỹ, sổ tiền gửi)
  const cashList = db.prepare('SELECT * FROM cash_accounts WHERE company_id=? ORDER BY id').all(company.id);
  const findCash = code => (cash && code.startsWith(cash.account_code) ? cash : null) || cashList.find(x => code.startsWith(x.account_code)) || cashList.find(x => x.account_code.slice(0, 3) === code.slice(0, 3));
  for (const e of out) {
    if (/^11[12]/.test(e.debit) && !e.debit_cash_id) e.debit_cash_id = findCash(e.debit)?.id || null;
    if (/^11[12]/.test(e.credit) && !e.credit_cash_id) e.credit_cash_id = findCash(e.credit)?.id || null;
  }
  // Dòng nhập kho chưa chọn kho: lấy kho mặc định của mặt hàng, nếu không có thì kho đầu tiên
  const defWh = db.prepare('SELECT MIN(id) id FROM warehouses WHERE company_id=?').get(company.id)?.id || null;
  for (const e of out) if (e.item_id && isStockAcc(e.debit) && !e.debit_wh_id) e.debit_wh_id = items.get(+e.item_id)?.wh_id || defWh;
  for (const e of out) e.amount = round(e.amount);
  return out.filter(e => e.amount !== 0 || e.qty);
}

const JCOLS = ['company_id', 'voucher_id', 'line_id', 'src', 'date', 'debit', 'credit', 'amount', 'description', 'partner_id', 'item_id', 'qty', 'debit_cash_id', 'credit_cash_id', 'cp_group', 'bl_id', 'kind', 'debit_partner_id', 'credit_partner_id', 'debit_wh_id', 'credit_wh_id', 'cost_object_id'];
const insJournal = () => { const st = db.prepare(`INSERT INTO journal (${JCOLS.join(',')}) VALUES (${JCOLS.map(() => '?').join(',')})`); return { put: o => st.run(...JCOLS.map(c => o[c] ?? (c === 'qty' ? 0 : null))) }; };

function saveVoucher(company, userId, input, id) {
  const type = input.type;
  if (!PREFIX[type]) throw new Error('Loại chứng từ không hợp lệ');
  if (!input.date) throw new Error('Chưa nhập ngày chứng từ');
  if (company.start_date && input.date < company.start_date) throw new Error('Ngày chứng từ trước ngày bắt đầu hạch toán (' + company.start_date + ')');
  if (company.locked_until && input.date <= company.locked_until) throw new Error('Kỳ kế toán đã khóa sổ đến ngày ' + company.locked_until);
  const maxDate = REGIMES[company.regime]?.max_date;
  if (maxDate && input.date > maxDate) throw new Error(`${REGIMES[company.regime].name}: chỉ ghi sổ đến hết ngày ${maxDate.split('-').reverse().join('/')}. Từ năm 2026 chuyển sang TT 99/2025/TT-BTC.`);
  const lines = (input.lines || []).map(l => {
    const qty = +l.qty || 0, price = +l.price || 0;
    let amount = l.amount !== undefined && l.amount !== '' && l.amount !== null ? +l.amount : qty * price;
    amount = round(amount);
    const vat_rate = +l.vat_rate || 0;
    const vat_amount = l.vat_amount !== undefined && l.vat_amount !== '' && l.vat_amount !== null ? round(l.vat_amount) : round(amount * vat_rate / 100);
    return { item_id: l.item_id ? +l.item_id : null, description: l.description || '', qty, price, amount,
      vat_rate, vat_amount: (type === 'BAN' || type === 'MUA') ? vat_amount : 0,
      bl_id: l.bl_id ? +l.bl_id : null, account: l.account || null, account2: l.account2 || null, cp_group: l.cp_group || null, partner_id: l.partner_id ? +l.partner_id : null,
      debit_partner_id: +l.debit_partner_id || null, credit_partner_id: +l.credit_partner_id || null, debit_wh_id: +l.debit_wh_id || null, credit_wh_id: +l.credit_wh_id || null, cost_object_id: +l.cost_object_id || null, months: +l.months || null };
  }).filter(l => l.amount || l.qty);
  if (!lines.length) throw new Error('Chứng từ chưa có dòng chi tiết');
  if (['XK', 'NK', 'BAN', 'MUA'].includes(type)) for (const l of lines) if (l.qty < 0) throw new Error('Số lượng không được âm');
  if (!isSimple(company)) {
    const known = new Set(db.prepare('SELECT code FROM accounts WHERE company_id=?').all(company.id).map(a => a.code));
    for (const l of lines) for (const a of [l.account, l.account2]) if (a && !known.has(a)) throw new Error(`Tài khoản ${a} không có trong hệ thống tài khoản ${company.regime} của DN`);
  }

  return tx(() => {
    if (id) {
      const old = db.prepare('SELECT * FROM vouchers WHERE id=? AND company_id=?').get(id, company.id);
      if (!old) throw new Error('Không tìm thấy chứng từ');
      if (company.locked_until && old.date <= company.locked_until) throw new Error('Chứng từ thuộc kỳ đã khóa sổ');
    }
    const number = input.number || nextNumber(company.id, type);
    const v = {
      type, number, date: input.date, description: input.description || '', partner_id: input.partner_id ? +input.partner_id : null,
      cash_account_id: input.cash_account_id ? +input.cash_account_id : null, cash_account2_id: input.cash_account2_id ? +input.cash_account2_id : null,
      purpose: input.purpose || null, invoice_no: input.invoice_no || null, invoice_date: input.invoice_date || null, due_date: input.due_date || null,
      has_invoice: input.has_invoice === false || input.has_invoice === 0 || input.has_invoice === '0' ? 0 : 1,
      total: lines.reduce((s, l) => s + l.amount, 0), vat_total: lines.reduce((s, l) => s + l.vat_amount, 0),
    };
    if (id) {
      db.prepare(`UPDATE vouchers SET type=?, number=?, date=?, description=?, partner_id=?, cash_account_id=?, cash_account2_id=?, purpose=?, invoice_no=?, invoice_date=?, has_invoice=?, due_date=?, total=?, vat_total=?, updated_by=?, updated_at=CURRENT_TIMESTAMP WHERE id=? AND company_id=?`)
        .run(v.type, v.number, v.date, v.description, v.partner_id, v.cash_account_id, v.cash_account2_id, v.purpose, v.invoice_no, v.invoice_date, v.has_invoice, v.due_date, v.total, v.vat_total, userId, id, company.id);
      db.prepare('DELETE FROM voucher_lines WHERE voucher_id=?').run(id);
      db.prepare('DELETE FROM journal WHERE voucher_id=?').run(id);
    } else {
      const r = db.prepare(`INSERT INTO vouchers (company_id, type, number, date, description, partner_id, cash_account_id, cash_account2_id, purpose, invoice_no, invoice_date, has_invoice, due_date, total, vat_total, created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(company.id, v.type, v.number, v.date, v.description, v.partner_id, v.cash_account_id, v.cash_account2_id, v.purpose, v.invoice_no, v.invoice_date, v.has_invoice, v.due_date, v.total, v.vat_total, userId);
      id = Number(r.lastInsertRowid);
    }
    const insLine = db.prepare(`INSERT INTO voucher_lines (voucher_id, item_id, description, qty, price, amount, vat_rate, vat_amount, bl_id, account, account2, cp_group, partner_id, debit_partner_id, credit_partner_id, debit_wh_id, credit_wh_id, cost_object_id, months) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
    for (const l of lines) {
      const r = insLine.run(id, l.item_id, l.description, l.qty, l.price, l.amount, l.vat_rate, l.vat_amount, l.bl_id, l.account, l.account2, l.cp_group, l.partner_id, l.debit_partner_id, l.credit_partner_id, l.debit_wh_id, l.credit_wh_id, l.cost_object_id, l.months);
      l.id = Number(r.lastInsertRowid);
    }
    require('./assets').syncFromVoucher(company, v, id, lines);
    const entries = buildEntries(company, v, lines);
    const ins = insJournal();
    for (const e of entries) ins.put({ ...e, partner_id: e.partner_id || e.debit_partner_id || e.credit_partner_id || null, company_id: company.id, voucher_id: id, src: 'v' });
    db.prepare('INSERT INTO audit_log (company_id, user_id, action, detail) VALUES (?,?,?,?)').run(company.id, userId, input._edit ? 'sua_chung_tu' : 'luu_chung_tu', `${type} ${number}`);
    return id;
  });
}

// Tính giá xuất kho theo phương pháp bình quân gia quyền cuối tháng
// (đơn giá xuất = (giá trị tồn đầu kỳ + giá trị nhập trong kỳ) / (SL tồn đầu kỳ + SL nhập trong kỳ))
function recalcCosts(companyId) {
  tx(() => {
    db.prepare("DELETE FROM journal WHERE company_id=? AND src='cost'").run(companyId);
    const items = db.prepare("SELECT * FROM items WHERE company_id=? AND kind IN ('HH','VL','DC','TP')").all(companyId);
    if (!items.length) return;
    const ins = db.prepare("SELECT item_id, date, qty, amount FROM journal WHERE company_id=? AND item_id IS NOT NULL AND kind IN ('stock_in','open_stock') ORDER BY date, id").all(companyId);
    const outs = db.prepare(`SELECT v.id vid, v.type, v.date, v.description vdesc, v.partner_id, l.id lid, l.item_id, l.qty, l.account, l.account2, l.cp_group, l.description, l.credit_wh_id, l.cost_object_id
      FROM voucher_lines l JOIN vouchers v ON v.id=l.voucher_id WHERE v.company_id=? AND l.item_id IS NOT NULL AND l.qty>0
      AND (v.type IN ('BAN','XK') OR (v.type='KHAC' AND l.account2 GLOB '15[235-7]*' AND NOT l.account GLOB '15[235-7]*')) ORDER BY v.date, v.id, l.id`).all(companyId);
    const insJ = insJournal();
    const defWh = db.prepare('SELECT MIN(id) id FROM warehouses WHERE company_id=?').get(companyId)?.id || null;
    for (const it of items) {
      const acct = stockAccount(it.kind);
      const myIn = ins.filter(r => r.item_id === it.id);
      const myOut = outs.filter(r => r.item_id === it.id);
      if (!myOut.length) continue;
      const months = [...new Set([...myIn.map(r => r.date.slice(0, 7)), ...myOut.map(r => r.date.slice(0, 7))])].sort();
      let q = 0, val = 0;
      for (const m of months) {
        const inM = myIn.filter(r => r.date.slice(0, 7) === m);
        const outM = myOut.filter(r => r.date.slice(0, 7) === m);
        const qIn = inM.reduce((s, r) => s + r.qty, 0), vIn = inM.reduce((s, r) => s + r.amount, 0);
        const avg = (q + qIn) > 0 ? (val + vIn) / (q + qIn) : 0;
        q += qIn; val += vIn;
        outM.forEach((o, idx) => {
          // dòng xuất cuối cùng làm tròn để hết giá trị khi xuất hết
          let amt = Math.round(o.qty * avg);
          q -= o.qty;
          if (Math.abs(q) < 1e-9 && idx === outM.length - 1) { amt = Math.round(val); }
          val -= amt;
          const isSale = o.type === 'BAN';
          const dr = isSale ? MAP.cogs : (o.account || MAP.wip);
          const cracc = o.type === 'KHAC' ? o.account2 : acct;
          const cp = isSale ? 'a' : (o.cp_group || (dr.startsWith('6') ? 'a' : null));
          insJ.put({ company_id: companyId, voucher_id: o.vid, line_id: o.lid, src: 'cost', date: o.date, debit: dr, credit: cracc, amount: amt, description: (isSale ? 'Giá vốn - ' : 'Xuất kho - ') + (o.description || it.name),
            item_id: it.id, qty: o.qty, cp_group: cp, kind: 'stock_out', credit_wh_id: o.credit_wh_id || it.wh_id || defWh, cost_object_id: o.cost_object_id });
        });
      }
    }
  });
}

module.exports = { saveVoucher, recalcCosts, nextNumber, TYPE_NAMES, THU_PURPOSES, CHI_PURPOSES, STOCK_KINDS };

// Kết chuyển cuối kỳ (TT133): bù trừ thuế GTGT, kết chuyển doanh thu/chi phí sang 911 và lãi/lỗ sang 4212
function closingEntries(company, userId, from, to) {
  if (isSimple(company)) throw new Error('TT58 và hộ kinh doanh không cần kết chuyển: phần mềm tự tính trên sổ');
  recalcCosts(company.id);
  const rows = db.prepare("SELECT * FROM journal WHERE company_id=? AND date<=? AND (date>=? OR src='open')").all(company.id, to, from);
  const bal = (pfx, onlyPeriod) => rows.filter(r => !onlyPeriod || r.src !== 'open').reduce((s, r) => s + (r.debit.startsWith(pfx) ? r.amount : 0) - (r.credit.startsWith(pfx) ? r.amount : 0), 0);
  const allRows = db.prepare('SELECT * FROM journal WHERE company_id=? AND date<=?').all(company.id, to);
  const balAll = pfx => allRows.reduce((s, r) => s + (r.debit.startsWith(pfx) ? r.amount : 0) - (r.credit.startsWith(pfx) ? r.amount : 0), 0);
  const lines = [];
  const vin = balAll('1331'), vout = -balAll('33311');
  const off = Math.min(Math.max(0, vin), Math.max(0, vout));
  if (off > 0) lines.push({ account: '33311', account2: '1331', amount: off, description: 'Khấu trừ thuế GTGT' });
  const accs = db.prepare("SELECT code FROM accounts WHERE company_id=? AND code GLOB '[5-8]*' AND code NOT IN (SELECT parent FROM accounts WHERE company_id=? AND parent IS NOT NULL)").all(company.id, company.id).map(a => a.code);
  let profit = 0;
  // TT99/TT200: chi phí sản xuất 621, 622, 623, 627 kết chuyển sang TK 154 theo từng đối tượng THCP
  for (const a of accs.filter(x => /^62[1-7]/.test(x))) {
    const by = {};
    for (const r of allRows) {
      if (r.debit.startsWith(a)) by[r.cost_object_id || 0] = (by[r.cost_object_id || 0] || 0) + r.amount;
      if (r.credit.startsWith(a)) by[r.cost_object_id || 0] = (by[r.cost_object_id || 0] || 0) - r.amount;
    }
    for (const [co, b] of Object.entries(by)) if (Math.round(b)) lines.push({ account: b > 0 ? MAP.wip : a, account2: b > 0 ? a : MAP.wip, amount: Math.abs(Math.round(b)), cost_object_id: +co || null, description: 'Kết chuyển chi phí sản xuất ' + a });
  }
  for (const a of accs.filter(x => !/^62[1-7]/.test(x))) {
    const b = balAll(a); if (!b) continue;
    if (b < 0) lines.push({ account: a, account2: '911', amount: -b, description: 'Kết chuyển ' + a });
    else lines.push({ account: '911', account2: a, amount: b, description: 'Kết chuyển ' + a });
    profit -= b;
  }
  const ret = mapFor(company.regime).retained, isHC = company.regime === 'TT24';
  if (profit > 0) lines.push({ account: '911', account2: ret, amount: profit, description: isHC ? 'Kết chuyển thặng dư' : 'Kết chuyển lãi' });
  if (profit < 0) lines.push({ account: ret, account2: '911', amount: -profit, description: isHC ? 'Kết chuyển thâm hụt' : 'Kết chuyển lỗ' });
  void bal;
  if (!lines.length) throw new Error('Không có số dư cần kết chuyển');
  return saveVoucher(company, userId, { type: 'KHAC', date: to, description: `Kết chuyển cuối kỳ ${from} đến ${to}`, lines });
}
module.exports.closingEntries = closingEntries;
