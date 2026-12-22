'use strict';
// Nhập hóa đơn điện tử hàng loạt:
//  - file XML hóa đơn (định dạng theo Quyết định 1510/QĐ-TCT, NĐ 123/2020/NĐ-CP sửa đổi bởi NĐ 70/2025/NĐ-CP), hoặc file .zip chứa nhiều XML;
//  - file Excel danh sách hóa đơn tải từ hoadondientu.gdt.gov.vn (chỉ có số tổng, không có dòng hàng).
// Ghi nhớ cách hạch toán theo từng NCC / mặt hàng để lần sau tự điền.
const { db, tx } = require('./db');
const X = require('./xlsx');
const P = require('./posting');
const { mapFor } = require('./charts');

const addCol = (t, c, ty) => { if (!db.prepare(`PRAGMA table_info(${t})`).all().some(x => x.name === c)) db.exec(`ALTER TABLE ${t} ADD COLUMN ${c} ${ty}`); };
addCol('vouchers', 'inv_series', 'TEXT');   // ký hiệu mẫu số + ký hiệu hóa đơn, ví dụ 1C26TAA
addCol('vouchers', 'inv_tax', 'TEXT');      // MST người bán (HĐ mua vào) / người mua (HĐ bán ra) trên hóa đơn
addCol('vouchers', 'inv_source', 'TEXT');   // xml | excel
db.exec(`CREATE TABLE IF NOT EXISTS einv_rules (
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  dir TEXT NOT NULL, tax_code TEXT NOT NULL DEFAULT '', name_key TEXT NOT NULL DEFAULT '*',
  mode TEXT, item_id INTEGER, account TEXT, cp_group TEXT, bl_id INTEGER, months INTEGER, kind TEXT,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (company_id, dir, tax_code, name_key)
);
CREATE INDEX IF NOT EXISTS ix_vouchers_inv ON vouchers(company_id, inv_tax, invoice_no);`);
// Bỏ chức năng đăng nhập cổng thuế tự động (cổng chặn truy cập tự động): xóa tài khoản, mật khẩu đã lưu
db.exec('DROP TABLE IF EXISTS gdt_accounts');

// ---------- Đọc XML tối giản ----------
function parseXml(str) {
  str = str.replace(/^﻿/, '').replace(/<\?[\s\S]*?\?>/g, '').replace(/<!--[\s\S]*?-->/g, '');
  const root = { tag: '#root', kids: [], text: '' }, stack = [root];
  const re = /<(\/?)([\w:.-]+)([^>]*?)(\/?)>|<!\[CDATA\[([\s\S]*?)\]\]>|([^<]+)/g; let m;
  while ((m = re.exec(str))) {
    const top = stack[stack.length - 1];
    if (m[5] !== undefined) top.text += m[5];
    else if (m[6] !== undefined) top.text += X.unesc(m[6]);
    else if (m[1]) { if (stack.length > 1) stack.pop(); }
    else { const node = { tag: m[2].replace(/^\w+:/, ''), kids: [], text: '' }; top.kids.push(node); if (!m[4]) stack.push(node); }
  }
  return root;
}
const kid = (n, ...path) => { for (const t of path) { n = n?.kids.find(k => k.tag === t); if (!n) return null; } return n; };
const kids = (n, t) => n ? n.kids.filter(k => k.tag === t) : [];
const txt = (n, ...path) => (kid(n, ...path)?.text || '').trim();
const find = (n, t) => { if (!n) return null; if (n.tag === t) return n; for (const k of n.kids) { const r = find(k, t); if (r) return r; } return null; };
const findAll = (n, t, out = []) => { if (!n) return out; if (n.tag === t) out.push(n); else for (const k of n.kids) findAll(k, t, out); return out; };
const num = s => { const v = String(s ?? '').trim(); if (!v) return 0; return X.toNum(v.includes(',') && !v.includes('.') ? v.replace(',', '.') : v); };
const rate = s => { const v = String(s ?? '').trim().toUpperCase(); const m = /(\d+(?:[.,]\d+)?)/.exec(v); return m ? +m[1].replace(',', '.') : 0; };
const normName = s => X.norm(s).slice(0, 120);
const cleanTax = s => String(s ?? '').replace(/[^0-9-]/g, '');

// Hóa đơn từ XML -> { series, number, date, seller:{tax,name,addr}, buyer:{...}, lines:[], total, vat, pay, currency, rel }
function fromXml(xml, fname) {
  const doc = parseXml(xml), list = [];
  for (const hd of findAll(doc, 'HDon')) {
    const d = kid(hd, 'DLHDon'); if (!d) continue;
    const tc = kid(d, 'TTChung'), nd = kid(d, 'NDHDon');
    const party = n => ({ tax: cleanTax(txt(n, 'MST')), name: txt(n, 'Ten') || txt(n, 'HVTNMHang'), addr: txt(n, 'DChi') });
    const lines = kids(kid(nd, 'DSHHDVu'), 'HHDVu').map(h => {
      const kind = +txt(h, 'TChat') || 1, qty = num(txt(h, 'SLuong')), price = num(txt(h, 'DGia'));
      let amount = num(txt(h, 'ThTien')); if (kind === 3 && amount > 0) amount = -amount; // chiết khấu thương mại
      const vr = txt(h, 'TSuat'); const vat_amount = num(txt(h, 'TThue') || find(h, 'TThue')?.text);
      return { kind, code: txt(h, 'MHHDVu'), name: txt(h, 'THHDVu'), unit: txt(h, 'DVTinh'), qty, price, amount, vat_rate: rate(vr), vat_text: vr, vat_amount };
    }).filter(l => l.kind !== 4 && (l.amount || l.qty));
    const tt = kid(nd, 'TToan');
    // Thuế GTGT theo từng dòng thường không có: phân bổ theo bảng tổng hợp thuế suất
    const vat = num(txt(tt, 'TgTThue')), sumBy = {};
    for (const lt of findAll(kid(tt, 'THTTLTSuat'), 'LTSuat')) sumBy[rate(txt(lt, 'TSuat'))] = (sumBy[rate(txt(lt, 'TSuat'))] || 0) + num(txt(lt, 'TThue'));
    if (lines.length && !lines.some(l => l.vat_amount)) {
      const groups = {}; for (const l of lines) (groups[l.vat_rate] ||= []).push(l);
      for (const [r, ls] of Object.entries(groups)) {
        const target = sumBy[r] ?? Math.round(ls.reduce((s, l) => s + l.amount, 0) * r / 100);
        let left = target; const base = ls.reduce((s, l) => s + l.amount, 0);
        ls.forEach((l, i) => { l.vat_amount = i === ls.length - 1 ? left : Math.round(base ? target * l.amount / base : 0); left -= l.vat_amount; });
      }
    }
    const rel = kid(tc, 'TTHDLQuan');
    list.push({
      source: 'xml', file: fname,
      form: txt(tc, 'KHMSHDon'), symbol: txt(tc, 'KHHDon'), number: txt(tc, 'SHDon').replace(/^0+(?=\d)/, ''), date: X.toDate(txt(tc, 'NLap')),
      currency: txt(tc, 'DVTTe') || 'VND', fx: num(txt(tc, 'TGia')) || 1,
      seller: party(kid(nd, 'NBan')), buyer: party(kid(nd, 'NMua')), lines,
      total: num(txt(tt, 'TgTCThue')) || lines.reduce((s, l) => s + l.amount, 0), vat: vat || lines.reduce((s, l) => s + l.vat_amount, 0), pay: num(txt(tt, 'TgTTTBSo')),
      // TTHDLQuan: TCHDon 1 = thay thế, 2 = điều chỉnh (QĐ 1510/QĐ-TCT; Điều 19 NĐ 123/2020 sửa bởi NĐ 70/2025)
      rel: rel ? { type: +txt(rel, 'TCHDon'), series: txt(rel, 'KHMSHDCLQuan') + txt(rel, 'KHHDCLQuan'), number: txt(rel, 'SHDCLQuan').replace(/^0+(?=\d)/, ''), date: X.toDate(txt(rel, 'NLHDCLQuan')) } : null,
    });
  }
  return list;
}

// Excel danh sách hóa đơn (cổng hoadondientu.gdt.gov.vn): tiêu đề có thể 2 tầng ("Thông tin người bán" / "MST")
const XL = {
  form: ['ky hieu mau so', 'mau so', 'ky hieu mau so hoa don'], symbol: ['ky hieu hoa don', 'ky hieu'], number: ['so hoa don', 'so hd'], date: ['ngay lap', 'ngay hoa don', 'ngay lap hoa don'],
  seller_tax: ['mst nguoi ban', 'ma so thue nguoi ban', 'thong tin nguoi ban mst', 'nguoi ban mst', 'mst nguoi ban mst nguoi xuat hang', 'thong tin hoa don mst nguoi ban'],
  seller_name: ['ten nguoi ban', 'thong tin nguoi ban ten', 'nguoi ban ten', 'ten nguoi ban ten nguoi xuat hang', 'thong tin hoa don ten nguoi ban'],
  buyer_tax: ['mst nguoi mua', 'ma so thue nguoi mua', 'thong tin nguoi mua mst', 'nguoi mua mst', 'mst nguoi mua mst nguoi nhan hang', 'thong tin hoa don mst nguoi mua'],
  buyer_name: ['ten nguoi mua', 'thong tin nguoi mua ten', 'nguoi mua ten', 'ten nguoi mua ten nguoi nhan hang', 'thong tin hoa don ten nguoi mua'],
  total: ['tong tien chua thue', 'tong tien hang', 'tien chua thue', 'tong tien chua thue gtgt'], vat: ['tong tien thue', 'tien thue', 'tong tien thue gtgt'],
  discount: ['tong tien chiet khau thuong mai', 'tong tien chiet khau'], pay: ['tong tien thanh toan', 'tong cong tien thanh toan'],
  currency: ['don vi tien te'], status: ['trang thai hoa don', 'trang thai'], check: ['ket qua kiem tra hoa don', 'ket qua kiem tra'],
};
function fromExcel(buf, fname) {
  const out = [];
  for (const sh of X.read(buf)) {
    let best = null;
    for (let r = 0; r < Math.min(sh.rows.length, 15); r++) {
      // dòng tiêu đề r, có thể kèm dòng tiêu đề con r+1 (ô gộp "Thông tin người bán" / "MST", "Tên")
      const idx = {};
      for (const [row, prev] of [[sh.rows[r] || [], []], [sh.rows[r + 1] || [], sh.rows[r] || []]]) {
        let parent = '';
        for (let c = 0; c < Math.max(row.length, prev.length); c++) {
          if (prev[c]) parent = X.norm(prev[c]);
          const h = X.norm(row[c]); if (!h || typeof row[c] === 'number') continue;
          for (const [f, names] of Object.entries(XL)) if (idx[f] === undefined && !Object.values(idx).includes(c) && (names.includes(h) || names.includes(parent + ' ' + h))) { idx[f] = c; break; }
        }
      }
      const score = Object.keys(idx).length;
      if (idx.number !== undefined && score >= 4 && (!best || score > best.score)) best = { r, idx, score };
    }
    if (!best) continue;
    const g = (row, f) => best.idx[f] === undefined ? null : row[best.idx[f]];
    for (const row of sh.rows.slice(best.r + 1)) {
      const number = String(g(row, 'number') ?? '').trim(); if (!/^\d+$/.test(number)) continue;
      const total = X.toNum(g(row, 'total')), vat = X.toNum(g(row, 'vat'));
      out.push({ source: 'excel', file: fname, form: String(g(row, 'form') ?? '').trim(), symbol: String(g(row, 'symbol') ?? '').trim(), number: number.replace(/^0+(?=\d)/, ''), date: X.toDate(g(row, 'date')),
        currency: String(g(row, 'currency') || 'VND'), fx: 1, status: String(g(row, 'status') ?? '').trim(), check: String(g(row, 'check') ?? '').trim(),
        seller: { tax: cleanTax(g(row, 'seller_tax')), name: String(g(row, 'seller_name') ?? '').trim() }, buyer: { tax: cleanTax(g(row, 'buyer_tax')), name: String(g(row, 'buyer_name') ?? '').trim() },
        total, vat, pay: X.toNum(g(row, 'pay')),
        lines: [{ kind: 1, code: '', name: '', unit: '', qty: 0, price: 0, amount: total, vat_rate: [0, 5, 8, 10].reduce((b, r) => Math.abs(total * r / 100 - vat) < Math.abs(total * b / 100 - vat) ? r : b, 0), vat_amount: vat, summary: true }] });
    }
  }
  return out;
}

// Giải mã nội dung file văn bản: UTF-8 (có/không BOM) hoặc UTF-16
function decodeText(buf) {
  if (buf[0] === 0xff && buf[1] === 0xfe) return buf.slice(2).toString('utf16le');
  if (buf[0] === 0xfe && buf[1] === 0xff) { const b = Buffer.from(buf.slice(2)); b.swap16(); return b.toString('utf16le'); }
  if (buf.length > 3 && buf[0] === 0x3c && buf[1] === 0) return buf.toString('utf16le');
  return buf.toString('utf8');
}
const isZip = buf => buf.length > 4 && buf.readUInt32LE(0) === 0x04034b50;
const looksXml = s => /^\s*(\ufeff)?\s*</.test(s);

// Đọc hóa đơn từ một chuỗi XML; nếu không thấy thẻ HDon thì thử XML hóa đơn bị nhúng dạng escape (&lt;HDon&gt;) hoặc base64
function fromXmlAny(str, fname) {
  let list = fromXml(str, fname);
  if (list.length) return list;
  if (/&lt;(\w+:)?HDon[\s&]/.test(str)) { list = fromXml(X.unesc(str), fname); if (list.length) return list; }
  for (const m of str.matchAll(/>\s*([A-Za-z0-9+/=\r\n]{200,})\s*</g)) {
    try { const t = decodeText(Buffer.from(m[1].replace(/\s+/g, ''), 'base64')); if (/<(\w+:)?HDon[\s>]/.test(t)) { list = fromXml(t, fname); if (list.length) return list; } } catch { }
  }
  return [];
}

// Một file (hoặc một mục trong zip): nhận .xml, .zip (kể cả zip lồng trong zip), .xlsx; mục không rõ đuôi thì nhận theo nội dung
function readOne(buf, name, out, seen, depth) {
  const n = name.toLowerCase();
  if (isZip(buf) && !n.endsWith('.xlsx')) {
    if (depth > 3) return;
    const z = X.unzip(buf);
    for (const [k, get] of Object.entries(z)) {
      if (k.endsWith('/') || /(^|\/)(__MACOSX|\.)/.test(k)) continue;
      const kl = k.toLowerCase();
      if (kl.endsWith('.pdf')) out.pdf.push(k);
      if (!/\.(xml|zip|xlsx|txt|inv)$/.test(kl) && /\.(html?|js|css|pdf|png|jpe?g|gif|json|sig|p7s)$/.test(kl)) continue;
      seen.push(k);
      try { readOne(get(), name + '/' + k, out, seen, depth + 1); } catch (e) { out.err.push(k + ': ' + e.message); }
    }
    return;
  }
  if (n.endsWith('.xlsx')) { out.list.push(...fromExcel(buf, name)); return; }
  const s = decodeText(buf);
  if (n.endsWith('.xml') || looksXml(s)) out.list.push(...fromXmlAny(s, name));
}

// files: [{ name, data(base64) }]
function parseFiles(files) {
  const out = [], bad = [];
  for (const f of files) {
    const buf = Buffer.from(String(f.data).replace(/^data:[^,]*,/, ''), 'base64'), n = String(f.name || '').toLowerCase();
    try {
      if (n.endsWith('.pdf')) { bad.push({ file: f.name, msg: 'Hóa đơn PDF chỉ là bản thể hiện, phần mềm không đọc được số liệu. Anh/chị tải file XML của hóa đơn rồi nhập lại.' }); continue; }
      if (!/\.(xml|zip|xlsx)$/.test(n)) { bad.push({ file: f.name, msg: 'Chỉ nhận file .xml, .zip hoặc .xlsx' }); continue; }
      if (!buf.length) { bad.push({ file: f.name, msg: 'File rỗng (0 byte). Anh/chị tải lại file từ cổng hóa đơn.' }); continue; }
      if (n.endsWith('.zip') && !isZip(buf)) { bad.push({ file: f.name, msg: 'File không phải file nén .zip hợp lệ (có thể tải về bị lỗi, hoặc là file .rar/.7z đổi đuôi). Anh/chị giải nén rồi chọn các file .xml bên trong.' }); continue; }
      const r = { list: [], err: [], pdf: [] }, seen = [];
      readOne(buf, f.name, r, seen, 0);
      out.push(...r.list);
      if (!r.list.length && r.pdf.length && !seen.length) bad.push({ file: f.name, msg: `File nén chỉ có hóa đơn PDF (${r.pdf.slice(0, 5).join(', ')}${r.pdf.length > 5 ? ', …' : ''}). Hóa đơn PDF chỉ là bản thể hiện để xem/in, phần mềm không đọc được số liệu. Anh/chị tải file XML hóa đơn (trên hoadondientu.gdt.gov.vn: chọn hóa đơn > "Tải XML"; hoặc trên cổng của nhà cung cấp hóa đơn) rồi nhập lại.` });
      else if (!r.list.length) bad.push({ file: f.name, msg: 'Không tìm thấy hóa đơn điện tử nào trong file'
        + (n.endsWith('.zip') ? (seen.length ? ` (trong file nén có: ${seen.slice(0, 8).join(', ')}${seen.length > 8 ? ', …' : ''})` : ' (file nén không có file nào bên trong)') : '')
        + (r.err.length ? '. Lỗi: ' + r.err.slice(0, 3).join('; ') : '')
        + '. File XML hóa đơn hợp lệ phải có thẻ <HDon> theo Quyết định 1510/QĐ-TCT.' });
      else if (r.err.length) bad.push({ file: f.name, msg: 'Một số mục trong file nén không đọc được: ' + r.err.slice(0, 3).join('; ') });
    } catch (e) { bad.push({ file: f.name, msg: e.message }); }
  }
  return { invoices: out, bad };
}

const isZeroInv = inv => !Math.round(inv.total || 0) && !Math.round(inv.vat || 0) && !inv.lines.some(l => Math.round(l.amount || 0) || Math.round(l.vat_amount || 0) || l.qty);
const dirOf = (c, inv) => { const t = cleanTax(c.tax_code); if (t && inv.seller.tax === t) return 'BAN'; if (t && inv.buyer.tax === t) return 'MUA'; return null; };
const keyOf = (dir, inv, l) => `${dir}|${dir === 'BAN' ? '' : inv.seller.tax}|${l.summary ? '*' : normName(l.name)}`;

function getRule(cid, dir, tax, nk) {
  const q = db.prepare('SELECT * FROM einv_rules WHERE company_id=? AND dir=? AND tax_code=? AND name_key=?');
  return q.get(cid, dir, tax, nk) || (dir === 'MUA' && nk !== '*' ? q.get(cid, dir, tax, '*') : null);
}

// Phân tích: trạng thái từng hóa đơn + nhóm dòng hàng cần chọn cách hạch toán (kèm gợi ý)
function analyze(company, files, forceDir) {
  const cid = company.id, M = mapFor(company.regime), { invoices, bad } = parseFiles(files);
  const items = db.prepare('SELECT * FROM items WHERE company_id=?').all(cid);
  const groups = new Map(), seen = new Set();
  // HĐ gốc bị thay thế bởi một HĐ khác trong cùng lô file: không ghi sổ HĐ gốc
  const pairKey = (a, b, series, no) => `${a}|${b}|${series}|${String(no).replace(/^0+(?=\d)/, '')}`, replacedBy = new Map();
  for (const inv of invoices) if (inv.rel && inv.rel.type === 1) replacedBy.set(pairKey(inv.seller.tax, inv.buyer.tax, inv.rel.series, inv.rel.number), { series: (inv.form || '') + (inv.symbol || ''), number: inv.number });
  const res = invoices.map((inv, i) => {
    const dir = dirOf(company, inv) || forceDir || null;
    const o = { i, dir, file: inv.file, source: inv.source, series: (inv.form || '') + (inv.symbol || ''), number: inv.number, date: inv.date, seller: inv.seller, buyer: inv.buyer, total: inv.total, vat: inv.vat, pay: inv.pay, currency: inv.currency, rel: inv.rel, nlines: inv.lines.length, status: 'new', msg: '' };
    const other = dir === 'BAN' ? inv.buyer : inv.seller;
    // Loại hóa đơn: Mới / Điều chỉnh / Thay thế
    const stn = X.norm(inv.status || '');
    o.kind = inv.rel ? (inv.rel.type === 1 ? 'replace' : 'adjust') : /dieu chinh/.test(stn) && !/bi dieu chinh/.test(stn) ? 'adjust' : /thay the/.test(stn) && !/bi thay the/.test(stn) ? 'replace' : 'new';
    o.partner = other;
    const st = X.norm(inv.status || '');
    if (!dir) { o.status = 'error'; o.msg = `MST DN (${company.tax_code || 'chưa khai'}) không trùng MST người bán hay người mua`; }
    else if (!inv.date) { o.status = 'error'; o.msg = 'Không đọc được ngày lập'; }
    else if (/huy/.test(st)) { o.status = 'skip'; o.msg = 'Hóa đơn đã bị hủy'; }
    else if (/bi thay the/.test(st)) { o.status = 'skip'; o.msg = 'Hóa đơn đã bị thay thế'; }
    else if (inv.currency && !/^vnd$/i.test(inv.currency) && inv.fx === 1) { o.status = 'error'; o.msg = 'Hóa đơn ngoại tệ: nhập tay'; }
    else if (company.start_date && inv.date < company.start_date) { o.status = 'error'; o.msg = 'Ngày hóa đơn trước ngày bắt đầu hạch toán'; }
    else if (company.locked_until && inv.date <= company.locked_until) { o.status = 'error'; o.msg = 'Thuộc kỳ đã khóa sổ'; }
    else {
      const k = `${dir}|${other.tax}|${o.series}|${inv.number}`;
      const dup = db.prepare("SELECT number FROM vouchers WHERE company_id=? AND type=? AND inv_tax=? AND COALESCE(inv_series,'')=? AND (invoice_no=? OR invoice_no=?)").get(cid, dir, other.tax, o.series, inv.number, inv.number.padStart(8, '0'))
        || db.prepare("SELECT v.number FROM vouchers v JOIN partners p ON p.id=v.partner_id WHERE v.company_id=? AND v.type=? AND p.tax_code=? AND ltrim(v.invoice_no,'0')=? AND v.inv_series IS NULL").get(cid, dir, other.tax, inv.number);
      if (dup) { o.status = 'dup'; o.msg = 'Đã có chứng từ ' + dup.number; }
      else if (seen.has(k)) { o.status = 'dup'; o.msg = 'Trùng trong các file đã chọn'; }
      seen.add(k);
      const by = replacedBy.get(pairKey(inv.seller.tax, inv.buyer.tax, o.series, inv.number));
      if (by && o.status === 'new') { o.status = 'skip'; o.msg = `Đã bị thay thế bởi HĐ ${by.series} số ${by.number} (có trong file đã chọn): không ghi sổ HĐ này`; }
      if (inv.rel) {
        const r = inv.rel, orig = db.prepare("SELECT number FROM vouchers WHERE company_id=? AND type=? AND inv_tax=? AND COALESCE(inv_series,'')=? AND ltrim(invoice_no,'0')=?").get(cid, dir, other.tax, r.series, r.number)
          || db.prepare("SELECT v.number FROM vouchers v JOIN partners p ON p.id=v.partner_id WHERE v.company_id=? AND v.type=? AND p.tax_code=? AND ltrim(v.invoice_no,'0')=? AND v.inv_series IS NULL").get(cid, dir, other.tax, r.number);
        const inBatch = invoices.some(x => x !== inv && (x.form || '') + (x.symbol || '') === r.series && x.number === r.number && x.seller.tax === inv.seller.tax);
        let note = orig ? `HĐ gốc đã ghi ở chứng từ ${orig.number}` : inBatch ? 'HĐ gốc có trong file đã chọn' : 'HĐ gốc chưa có trên phần mềm';
        if (o.kind === 'replace' && orig && o.status === 'new') note += ': sau khi ghi HĐ thay thế, cần xóa chứng từ ' + orig.number + ' để không ghi trùng';
        o.relText = `${o.kind === 'replace' ? 'Thay thế cho' : 'Điều chỉnh cho'} HĐ ${r.series} số ${r.number}${r.date ? ' ngày ' + r.date.split('-').reverse().join('/') : ''}`;
        o.msg = o.msg ? note + ' · ' + o.msg : note;
      } else if (o.kind !== 'new') o.relText = (o.kind === 'replace' ? 'Hóa đơn thay thế' : 'Hóa đơn điều chỉnh') + ' (file Excel không ghi HĐ gốc, xem trên cổng hóa đơn)';
      if (inv.source === 'excel' && /khong hop le|sai/.test(X.norm(inv.check))) o.msg = (o.msg ? o.msg + ' · ' : '') + inv.check;
      // HĐ điều chỉnh/thay thế chỉ sửa thông tin (tên, địa chỉ, MST...), không có số tiền: không phát sinh bút toán
      if (o.status === 'new' && isZeroInv(inv)) { o.status = 'skip'; o.msg = (o.msg ? o.msg + ' · ' : '') + 'Không có số tiền (điều chỉnh thông tin): không cần ghi sổ'; }
    }
    if (['new'].includes(o.status)) for (const l of inv.lines) {
      const key = keyOf(dir, inv, l);
      if (!groups.has(key)) {
        const rule = getRule(cid, dir, dir === 'BAN' ? '' : inv.seller.tax, l.summary ? '*' : normName(l.name));
        const it = (rule?.item_id && items.find(x => x.id === rule.item_id)) || (l.code && items.find(x => x.code.toUpperCase() === l.code.toUpperCase())) || (l.name && items.find(x => normName(x.name) === normName(l.name)));
        let sug;
        if (rule) sug = { mode: rule.mode, item_id: rule.item_id, account: rule.account, cp_group: rule.cp_group, bl_id: rule.bl_id, months: rule.months, kind: rule.kind, learned: true };
        else if (dir === 'BAN') sug = it ? { mode: 'item', item_id: it.id } : { mode: l.summary || l.kind === 3 ? 'none' : 'new', kind: l.qty && l.unit && !/(lan|goi|thang|dich vu|chuyen|gio|ngay|nam|thue bao)/.test(X.norm(l.unit)) ? 'HH' : 'DV' };
        else if (it && it.kind !== 'DV') sug = { mode: 'stock', item_id: it.id };
        else if (!l.summary && l.kind !== 3 && l.qty && l.unit && !/(lan|goi|thang|ky|dich vu|kwh|m3|so|chuyen|gio|ngay|nam|thue bao)/.test(X.norm(l.unit))) sug = { mode: 'stock', item_id: null, kind: 'HH' };
        else sug = { mode: 'expense', account: M.admin_exp, cp_group: 'd' };
        groups.set(key, { key, dir, partner: dir === 'BAN' ? '' : inv.seller.name, tax: dir === 'BAN' ? '' : inv.seller.tax, name: l.summary ? '(Danh sách Excel: không có chi tiết dòng hàng)' : l.name, unit: l.unit, code: l.code, vat_rate: l.vat_rate, count: 0, amount: 0, sug });
      }
      const g = groups.get(key); g.count++; g.amount += l.amount;
    }
    return o;
  });
  return { invoices: res, groups: [...groups.values()], bad };
}

// Ghi chứng từ cho các hóa đơn được chọn. maps: { [groupKey]: {mode, item_id, kind, account, cp_group, bl_id, months} }
function apply(company, userId, files, { selected = [], maps = {}, forceDir = null, payment = {} }) {
  const cid = company.id, M = mapFor(company.regime), A = analyze(company, files, forceDir);
  const { invoices } = parseFiles(files);
  const sel = new Set(selected.map(Number)), created = [], skipped = [];
  const lines = db.prepare('SELECT * FROM business_lines WHERE company_id=? ORDER BY id').all(cid);
  tx(() => {
    const itemCache = new Map();
    const partnerFor = (dir, p) => {
      if (!p.tax && !p.name) return null;
      let pt = p.tax ? db.prepare('SELECT * FROM partners WHERE company_id=? AND replace(tax_code,\' \',\'\')=?').get(cid, p.tax) : db.prepare('SELECT * FROM partners WHERE company_id=? AND lower(name)=lower(?)').get(cid, p.name);
      const flag = dir === 'BAN' ? 'is_customer' : 'is_supplier';
      if (pt) { if (!pt[flag]) db.prepare(`UPDATE partners SET ${flag}=1 WHERE id=?`).run(pt.id); return pt.id; }
      const pre = dir === 'BAN' ? 'KH' : 'NCC'; let n = 0; const re = new RegExp('^' + pre + '(\\d+)$');
      for (const r of db.prepare('SELECT code FROM partners WHERE company_id=?').all(cid)) { const m = re.exec(r.code); if (m) n = Math.max(n, +m[1]); }
      const r = db.prepare('INSERT INTO partners (company_id, code, name, tax_code, address, is_customer, is_supplier) VALUES (?,?,?,?,?,?,?)').run(cid, pre + String(n + 1).padStart(4, '0'), p.name || p.tax, p.tax || null, p.addr || null, dir === 'BAN' ? 1 : 0, dir === 'MUA' ? 1 : 0);
      return Number(r.lastInsertRowid);
    };
    const newItem = (l, kind, mp) => {
      const ck = normName(l.name); if (itemCache.has(ck)) return itemCache.get(ck);
      const ex = db.prepare('SELECT id FROM items WHERE company_id=? AND lower(name)=lower(?)').get(cid, l.name);
      if (ex) { itemCache.set(ck, ex.id); return ex.id; }
      const pre = kind === 'DV' ? 'DV' : 'HH'; let n = 0; const re = new RegExp('^' + pre + '(\\d+)$');
      for (const r of db.prepare('SELECT code FROM items WHERE company_id=?').all(cid)) { const m = re.exec(r.code); if (m) n = Math.max(n, +m[1]); }
      const r = db.prepare('INSERT INTO items (company_id, code, name, unit, kind, sale_price, vat_rate, bl_id) VALUES (?,?,?,?,?,?,?,?)').run(cid, pre + String(n + 1).padStart(4, '0'), l.name.slice(0, 200), l.unit || null, kind || 'HH', 0, l.vat_rate || 0, mp.bl_id ? +mp.bl_id : null);
      const id = Number(r.lastInsertRowid); itemCache.set(ck, id); return id;
    };
    const saveRule = (dir, tax, nk, mp, item_id) => db.prepare(`INSERT INTO einv_rules (company_id, dir, tax_code, name_key, mode, item_id, account, cp_group, bl_id, months, kind, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,datetime('now'))
      ON CONFLICT(company_id, dir, tax_code, name_key) DO UPDATE SET mode=excluded.mode, item_id=excluded.item_id, account=excluded.account, cp_group=excluded.cp_group, bl_id=excluded.bl_id, months=excluded.months, kind=excluded.kind, updated_at=excluded.updated_at`)
      .run(cid, dir, tax, nk, mp.mode, item_id || null, mp.account || null, mp.cp_group || null, mp.bl_id ? +mp.bl_id : null, mp.months ? +mp.months : null, mp.kind || null);
    for (const o of A.invoices) {
      if (!sel.has(o.i) || o.status !== 'new') continue;
      const inv = invoices[o.i], dir = o.dir;
      if (isZeroInv(inv)) { skipped.push(`${o.series} số ${o.number}`); continue; }
      const vlines = [];
      for (const l of inv.lines) {
        const key = keyOf(dir, inv, l), g = A.groups.find(x => x.key === key), mp = { ...(g?.sug || {}), ...(maps[key] || {}) };
        const base = { description: l.name || `Hàng hóa, dịch vụ theo HĐ ${o.series} số ${o.number}`, qty: l.qty, price: l.price, amount: Math.round(l.amount * inv.fx), vat_rate: l.vat_rate, vat_amount: Math.round(l.vat_amount * inv.fx) };
        let item_id = null;
        if (dir === 'BAN') {
          if (mp.mode === 'item') item_id = +mp.item_id || null;
          else if (mp.mode === 'new') item_id = newItem(l, mp.kind || 'HH', mp);
          const bl = mp.bl_id || (item_id && db.prepare('SELECT bl_id FROM items WHERE id=?').get(item_id)?.bl_id) || null;
          vlines.push({ ...base, item_id, bl_id: bl || (['TT58', 'HKD'].includes(company.regime) && company.vat_method === 'TT' ? lines[0]?.id : null), qty: item_id ? l.qty : 0 });
        } else {
          if (mp.mode === 'stock') {
            item_id = +mp.item_id || newItem(l, mp.kind || 'HH', mp);
            const it = db.prepare('SELECT kind FROM items WHERE id=?').get(item_id);
            vlines.push({ ...base, item_id, account: it?.kind === 'DV' ? M.admin_exp : null });
          } else if (mp.mode === 'asset') vlines.push({ ...base, qty: 0, account: mp.account || '2111', months: +mp.months || null });
          else vlines.push({ ...base, qty: 0, account: mp.account || M.admin_exp, cp_group: mp.cp_group || null });
        }
        if (!l.summary || dir === 'MUA') saveRule(dir, dir === 'BAN' ? '' : inv.seller.tax, l.summary ? '*' : normName(l.name), { ...mp, mode: mp.mode === 'new' ? 'item' : mp.mode }, item_id);
      }
      const partner_id = partnerFor(dir, o.partner);
      const pay = payment[o.i] || payment.all || null;
      // HĐ điều chỉnh giảm có thể ghi số lượng âm: không ghi nhập/xuất kho, chỉ ghi giảm doanh thu/chi phí và thuế
      for (const v of vlines) if (v.qty < 0) v.qty = 0;
      let vid;
      try { vid = P.saveVoucher(company, userId, { type: dir, date: inv.date, description: `${dir === 'BAN' ? 'Bán hàng' : 'Mua hàng'} theo HĐ ${o.series} số ${o.number} – ${o.partner.name}`.slice(0, 250),
        partner_id, cash_account_id: pay ? +pay : null, invoice_no: o.number, invoice_date: inv.date, has_invoice: true, lines: vlines }); }
      catch (e) { throw new Error(`HĐ ${o.series} số ${o.number}: ${e.message}. Chưa ghi hóa đơn nào, anh/chị bỏ chọn hóa đơn này rồi ghi lại.`); }
      db.prepare('UPDATE vouchers SET inv_series=?, inv_tax=?, inv_source=? WHERE id=?').run(o.series, o.partner.tax || null, inv.source, vid);
      created.push(vid);
    }
  });
  if (created.length) P.recalcCosts(cid);
  return { created: created.length, ids: created, skipped };
}

module.exports = { analyze, apply, parseFiles, fromXml, fromExcel };
