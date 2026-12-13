'use strict';
// Nhập danh mục (khách hàng, NCC, hàng hóa) và số dư đầu kỳ từ file Excel .xlsx
// Nhận cả file mẫu của phần mềm lẫn file xuất danh mục từ phần mềm khác (so khớp tên cột không dấu).
const { db, tx } = require('./db');
const X = require('./xlsx');
const { MAP } = require('./charts');

const COLS = {
  partners: {
    code: ['ma', 'ma khach hang', 'ma doi tuong', 'ma nha cung cap', 'ma ncc', 'ma kh', 'ma nhan vien'],
    name: ['ten', 'ten khach hang', 'ten doi tuong', 'ten nha cung cap', 'ten ncc', 'ten kh', 'ho va ten', 'ho ten', 'ten don vi'],
    tax_code: ['mst', 'ma so thue', 'ma so thue cccd', 'ma so thue cmnd'],
    address: ['dia chi'], phone: ['dien thoai', 'so dien thoai', 'dt', 'sdt'],
    is_customer: ['khach hang', 'la khach hang', 'kh'], is_supplier: ['ncc', 'nha cung cap', 'la nha cung cap'], is_employee: ['nhan vien', 'la nhan vien', 'nv'],
  },
  items: {
    code: ['ma', 'ma hang', 'ma hang hoa', 'ma vat tu', 'ma hh', 'ma vthh', 'ma hang hoa dich vu'],
    name: ['ten', 'ten hang', 'ten hang hoa', 'ten vat tu', 'ten vat tu hang hoa', 'ten hang hoa dich vu', 'ten vthh'],
    unit: ['dvt', 'don vi tinh', 'don vi'], kind: ['loai', 'tinh chat', 'loai hang'],
    sale_price: ['gia ban', 'don gia ban'], vat_rate: ['% gtgt', 'thue suat', 'thue suat gtgt', '% thue gtgt', 'thue suat %', 'thue gtgt %', 'thue suat gtgt %'],
  },
  openings: {
    type: ['loai', 'loai so du'], code: ['ma', 'ma doi tuong', 'ma hang', 'ma quy tk', 'ma quy tai khoan doi tuong hang', 'doi tuong'],
    account: ['tai khoan', 'tk', 'so hieu tk', 'so tai khoan'], qty: ['so luong', 'sl'],
    debit: ['du no', 'so du no', 'no'], credit: ['du co', 'so du co', 'co'], note: ['ghi chu', 'dien giai'],
  },
};
const SHEET_KIND = n => { const s = X.norm(n); return /so du/.test(s) ? 'openings' : /(khach|ncc|nha cung|doi tuong|nhan vien)/.test(s) ? 'partners' : /(hang|vat tu|dich vu|vthh)/.test(s) ? 'items' : /huong dan/.test(s) ? 'skip' : null; };
const KIND_MAP = v => { const s = X.norm(v).replace(/\s/g, ''); if (!s) return null;
  if (['hh', 'hanghoa'].includes(s)) return 'HH'; if (['vl', 'vattu', 'nguyenvatlieu', 'nguyenlieuvatlieu', 'nvl'].includes(s)) return 'VL';
  if (['dc', 'ccdc', 'congcudungcu', 'congcu'].includes(s)) return 'DC'; if (['tp', 'thanhpham'].includes(s)) return 'TP'; if (['dv', 'dichvu'].includes(s)) return 'DV'; return undefined; };
const truthy = v => v === true || v === 1 || /^(x|có|co|1|yes|true|v|✓)$/i.test(String(v ?? '').trim());

// Tìm dòng tiêu đề (trong 10 dòng đầu) khớp nhiều cột nhất
function mapHeader(rows, spec) {
  let best = { score: 0 };
  for (let r = 0; r < Math.min(rows.length, 10); r++) {
    const idx = {}; let score = 0;
    (rows[r] || []).forEach((h, i) => { const n = X.norm(h); for (const [f, names] of Object.entries(spec)) if (idx[f] === undefined && names.includes(n)) { idx[f] = i; score++; } });
    if (score > best.score) best = { score, row: r, idx };
  }
  return best.score >= 2 ? best : null;
}

function parse(buf, target) {
  const sheets = X.read(buf), out = [];
  for (const sh of sheets) {
    let kind = SHEET_KIND(sh.name); if (kind === 'skip') continue;
    let hdr = null;
    const tryKinds = kind ? [kind] : (target ? [target] : ['partners', 'items', 'openings']);
    for (const k of [...tryKinds, ...Object.keys(COLS)]) { hdr = mapHeader(sh.rows, COLS[k]); if (hdr && (k === 'openings' ? hdr.idx.debit !== undefined || hdr.idx.credit !== undefined : hdr.idx.name !== undefined)) { kind = k; break; } hdr = null; }
    if (!hdr) continue;
    const rows = sh.rows.slice(hdr.row + 1).map((r, i) => ({ _row: hdr.row + i + 2, ...Object.fromEntries(Object.entries(hdr.idx).map(([f, c]) => [f, r[c]])) }))
      .filter(r => Object.entries(r).some(([k, v]) => k !== '_row' && v !== null && v !== undefined && String(v).trim() !== ''));
    out.push({ sheet: sh.name, kind, rows });
  }
  if (!out.length) throw new Error('Không nhận ra dữ liệu trong file. Dùng file mẫu của phần mềm (nút "Tải file mẫu"), giữ nguyên dòng tiêu đề.');
  return out;
}

const s = v => (v === null || v === undefined) ? '' : String(typeof v === 'number' && Number.isInteger(v) ? v : v).trim();
function nextCode(cid, table, prefix, taken) {
  let n = 0; const re = new RegExp('^' + prefix + '(\\d+)$');
  for (const r of db.prepare(`SELECT code FROM ${table} WHERE company_id=?`).all(cid)) { const m = re.exec(r.code); if (m) n = Math.max(n, +m[1]); }
  for (const c of taken) { const m = re.exec(c); if (m) n = Math.max(n, +m[1]); }
  return prefix + String(n + 1).padStart(4, '0');
}

// Chuẩn bị (và nếu apply=true thì ghi) dữ liệu nhập
function run(company, buf, { apply = false, target = null, saveOpenings } = {}) {
  const cid = company.id, parts = parse(buf, target), report = [], errors = [];
  const err = (sheet, row, msg) => errors.push({ sheet, row, msg });
  const doIt = () => {
    for (const p of parts) {
      const r = { sheet: p.sheet, kind: p.kind, add: 0, update: 0, rows: p.rows.length, sample: [] };
      if (p.kind === 'partners') {
        const taken = new Set();
        for (const row of p.rows) {
          const name = s(row.name); if (!name) { err(p.sheet, row._row, 'Thiếu tên'); continue; }
          const tax = s(row.tax_code).replace(/\s/g, '');
          let code = s(row.code).toUpperCase();
          const flags = ['is_customer', 'is_supplier', 'is_employee'].some(f => row[f] !== undefined && s(row[f]) !== '');
          const o = { name, tax_code: tax || null, address: s(row.address) || null, phone: s(row.phone) || null,
            is_customer: flags ? (truthy(row.is_customer) ? 1 : 0) : (target === 'supplier' ? 0 : 1), is_supplier: flags ? (truthy(row.is_supplier) ? 1 : 0) : (target === 'supplier' ? 1 : 0), is_employee: truthy(row.is_employee) ? 1 : 0 };
          if (!o.is_customer && !o.is_supplier && !o.is_employee) o.is_customer = 1;
          let ex = code ? db.prepare('SELECT * FROM partners WHERE company_id=? AND upper(code)=?').get(cid, code) : null;
          if (!ex && tax) ex = db.prepare('SELECT * FROM partners WHERE company_id=? AND replace(tax_code,\' \',\'\')=?').get(cid, tax);
          if (ex) {
            db.prepare('UPDATE partners SET name=?, tax_code=COALESCE(?,tax_code), address=COALESCE(?,address), phone=COALESCE(?,phone), is_customer=MAX(is_customer,?), is_supplier=MAX(is_supplier,?), is_employee=MAX(is_employee,?) WHERE id=?')
              .run(o.name, o.tax_code, o.address, o.phone, o.is_customer, o.is_supplier, o.is_employee, ex.id); r.update++;
          } else {
            if (!code) code = nextCode(cid, 'partners', o.is_supplier && !o.is_customer ? 'NCC' : o.is_employee && !o.is_customer ? 'NV' : 'KH', taken);
            if (taken.has(code)) { err(p.sheet, row._row, `Mã ${code} bị trùng trong file`); continue; }
            taken.add(code);
            db.prepare('INSERT INTO partners (company_id, code, name, tax_code, address, phone, is_customer, is_supplier, is_employee) VALUES (?,?,?,?,?,?,?,?,?)').run(cid, code, o.name, o.tax_code, o.address, o.phone, o.is_customer, o.is_supplier, o.is_employee); r.add++;
          }
          if (r.sample.length < 5) r.sample.push(`${code || ex?.code} – ${name}`);
        }
      } else if (p.kind === 'items') {
        const taken = new Set();
        for (const row of p.rows) {
          const name = s(row.name); if (!name) { err(p.sheet, row._row, 'Thiếu tên'); continue; }
          const kind = row.kind === undefined || s(row.kind) === '' ? 'HH' : KIND_MAP(row.kind);
          if (kind === undefined) { err(p.sheet, row._row, `Loại "${s(row.kind)}" không hợp lệ (HH, VL, DC, TP, DV)`); continue; }
          let vat = row.vat_rate === undefined || s(row.vat_rate) === '' ? null : X.toNum(String(row.vat_rate).replace('%', ''));
          if (vat !== null && vat > 0 && vat < 1) vat = Math.round(vat * 100);
          let code = s(row.code).toUpperCase();
          const ex = code ? db.prepare('SELECT * FROM items WHERE company_id=? AND upper(code)=?').get(cid, code) : db.prepare('SELECT * FROM items WHERE company_id=? AND lower(name)=lower(?)').get(cid, name);
          const price = row.sale_price === undefined || s(row.sale_price) === '' ? null : X.toNum(row.sale_price);
          if (ex) { db.prepare('UPDATE items SET name=?, unit=COALESCE(?,unit), kind=?, sale_price=COALESCE(?,sale_price), vat_rate=COALESCE(?,vat_rate) WHERE id=?').run(name, s(row.unit) || null, kind, price, vat, ex.id); r.update++; }
          else {
            if (!code) code = nextCode(cid, 'items', kind === 'DV' ? 'DV' : 'HH', taken);
            if (taken.has(code)) { err(p.sheet, row._row, `Mã ${code} bị trùng trong file`); continue; }
            taken.add(code);
            db.prepare('INSERT INTO items (company_id, code, name, unit, kind, sale_price, vat_rate) VALUES (?,?,?,?,?,?,?)').run(cid, code, name, s(row.unit) || null, kind, price || 0, vat ?? 10); r.add++;
          }
          if (r.sample.length < 5) r.sample.push(`${code || ex.code} – ${name}`);
        }
      } else if (p.kind === 'openings') {
        const rows = [], accts = new Set(db.prepare('SELECT code FROM accounts WHERE company_id=?').all(cid).map(a => a.code));
        const cash = db.prepare('SELECT * FROM cash_accounts WHERE company_id=?').all(cid);
        let td = 0, tc = 0;
        for (const row of p.rows) {
          const type = X.norm(row.type).replace(/\s/g, ''), code = s(row.code), acc = s(row.account), qty = X.toNum(row.qty);
          const d = Math.round(X.toNum(row.debit)), c = Math.round(X.toNum(row.credit));
          if (!d && !c && !qty) continue;
          if (d && c) { err(p.sheet, row._row, 'Một dòng chỉ nhập Dư Nợ hoặc Dư Có'); continue; }
          const side = c ? 'C' : 'D', amount = d || c;
          const T = /^tien|quy|nganhang/.test(type) ? 'TIEN' : /^congno|doituong/.test(type) ? 'CONGNO' : /^tonkho|hang|kho/.test(type) ? 'TONKHO' : /^tk|taikhoan|khac/.test(type) || !type ? (code && !acc ? 'CONGNO' : 'TK') : null;
          if (!T) { err(p.sheet, row._row, `Loại "${s(row.type)}" không hợp lệ (Tiền, Công nợ, Tồn kho, TK)`); continue; }
          if (T === 'TIEN') {
            let ca = cash.find(x => X.norm(x.name) === X.norm(code) || (x.bank_no && x.bank_no.replace(/\D/g, '') === code.replace(/\D/g, '') && code.replace(/\D/g, '')));
            if (!ca && !code) ca = cash.find(x => x.kind === (/^112/.test(acc) ? 'NH' : 'TM'));
            if (!ca) {
              const isBank = /^112/.test(acc) || /\d{6,}/.test(code);
              const rr = db.prepare('INSERT INTO cash_accounts (company_id, name, kind, bank_no, account_code) VALUES (?,?,?,?,?)').run(cid, isBank ? 'TK ngân hàng ' + code : code, isBank ? 'NH' : 'TM', isBank ? code : null, isBank ? MAP.bank : MAP.cash);
              ca = { id: Number(rr.lastInsertRowid) }; cash.push({ ...ca, name: code, kind: isBank ? 'NH' : 'TM', bank_no: isBank ? code : null });
            }
            if (side === 'C') { err(p.sheet, row._row, 'Số dư tiền phải là Dư Nợ'); continue; }
            rows.push({ cash_account_id: ca.id, side: 'D', amount });
          } else if (T === 'CONGNO') {
            const pt = db.prepare('SELECT * FROM partners WHERE company_id=? AND (upper(code)=upper(?) OR (tax_code<>\'\' AND tax_code=?))').get(cid, code, code);
            if (!pt) { err(p.sheet, row._row, `Không tìm thấy đối tượng mã "${code}" (khai trong sheet Khách hàng, NCC)`); continue; }
            const a = acc || (pt.is_customer ? '131' : pt.is_supplier ? '331' : pt.is_employee ? '141' : '131');
            if (company.regime !== 'TT58' && !accts.has(a)) { err(p.sheet, row._row, `TK ${a} không có trong hệ thống tài khoản của DN`); continue; }
            rows.push({ partner_id: pt.id, account: a, side, amount });
          } else if (T === 'TONKHO') {
            const it = db.prepare('SELECT * FROM items WHERE company_id=? AND upper(code)=upper(?)').get(cid, code);
            if (!it) { err(p.sheet, row._row, `Không tìm thấy mặt hàng mã "${code}"`); continue; }
            if (it.kind === 'DV') { err(p.sheet, row._row, `${code} là dịch vụ, không có tồn kho`); continue; }
            rows.push({ item_id: it.id, qty, amount, side: 'D' });
          } else {
            if (!acc) { err(p.sheet, row._row, 'Thiếu số hiệu tài khoản'); continue; }
            if (company.regime !== 'TT58' && !accts.has(acc)) { err(p.sheet, row._row, `TK ${acc} không có trong hệ thống tài khoản của DN`); continue; }
            if (/^(111|112)/.test(acc)) { const ca = cash.find(x => x.account_code === acc.slice(0, 3) || acc.startsWith(x.account_code)); if (ca) { rows.push({ cash_account_id: ca.id, side: 'D', amount }); td += amount; continue; } }
            rows.push({ account: acc, side, amount });
          }
          if (side === 'C') tc += amount; else td += amount;
        }
        r.add = rows.length; r.debit = td; r.credit = tc; r.replace = true;
        if (rows.length) saveOpenings(company, rows);
      }
      report.push(r);
    }
  };
  // Xem trước: chạy thật trong giao dịch rồi hoàn tác, để báo đúng số dòng thêm mới / cập nhật và lỗi
  if (apply) {
    tx(() => { doIt(); if (errors.length) { const e = new Error('Có ' + errors.length + ' dòng lỗi, chưa nhập. Sửa file rồi thử lại.'); e.errors = errors; throw e; } });
  } else {
    try { tx(() => { doIt(); throw Object.assign(new Error('preview'), { preview: true }); }); } catch (e) { if (!e.preview) throw e; }
  }
  return { report, errors };
}

function template(company) {
  const tt58 = company.regime === 'TT58';
  return X.write([
    { name: 'KhachHang_NCC', widths: [12, 40, 16, 40, 14, 12, 10, 12], rows: [['Mã', 'Tên', 'MST', 'Địa chỉ', 'Điện thoại', 'Khách hàng', 'NCC', 'Nhân viên'],
      ['KH0001', 'Công ty TNHH ABC', '0312345678', '12 Nguyễn Huệ, Q.1, TP.HCM', '0909000000', 'x', '', ''], ['NCC0001', 'Công ty CP XYZ', '0398765432', '', '', '', 'x', '']] },
    { name: 'HangHoa_DichVu', widths: [12, 40, 10, 10, 14, 10], rows: [['Mã', 'Tên', 'ĐVT', 'Loại', 'Giá bán', '% GTGT'], ['NON01', 'Nón kết lưỡi trai', 'Cái', 'HH', 120000, 10], ['DV01', 'Dịch vụ tư vấn', 'Lần', 'DV', 2000000, 10]] },
    { name: 'SoDuDauKy', widths: [12, 20, 12, 12, 16, 16, 30], rows: [['Loại', 'Mã', 'Tài khoản', 'Số lượng', 'Dư Nợ', 'Dư Có', 'Ghi chú'],
      ['Tiền', 'Tiền mặt tại quỹ', '111', '', 50000000, '', 'Mã = tên quỹ hoặc số tài khoản ngân hàng'], ['Công nợ', 'KH0001', '131', '', 15000000, '', 'Khách hàng còn nợ'], ['Công nợ', 'NCC0001', '331', '', '', 8000000, 'Còn nợ nhà cung cấp'],
      ['Tồn kho', 'NON01', '', 100, 6000000, '', 'Số lượng và giá trị tồn'], ['TK', '', '4111', '', '', 63000000, tt58 ? 'Vốn góp của chủ sở hữu' : 'Tài khoản khác: nhập số hiệu TK']] },
    { name: 'HuongDan', header: false, widths: [110], rows: [['HƯỚNG DẪN NHẬP DỮ LIỆU TỪ EXCEL – PHẦN MỀM KẾ TOÁN ATA'], [''],
      ['1. Giữ nguyên dòng tiêu đề của mỗi sheet. Xóa các dòng ví dụ, nhập dữ liệu thật từ dòng 2. Có thể xóa sheet không dùng.'],
      ['2. Sheet KhachHang_NCC: đánh "x" ở cột Khách hàng / NCC / Nhân viên. Bỏ trống Mã thì phần mềm tự đặt (KH0001, NCC0001...). Trùng Mã hoặc MST với đối tượng đã có thì cập nhật, không tạo mới.'],
      ['3. Sheet HangHoa_DichVu: Loại = HH (hàng hóa), VL (nguyên vật liệu), DC (công cụ dụng cụ), TP (thành phẩm), DV (dịch vụ). % GTGT: 0, 5, 8, 10.'],
      ['4. Sheet SoDuDauKy: Loại = Tiền, Công nợ, Tồn kho hoặc TK. Mỗi dòng chỉ nhập Dư Nợ hoặc Dư Có. Tổng Dư Nợ phải bằng tổng Dư Có.'],
      ['   Lưu ý: nhập sheet SoDuDauKy sẽ THAY TOÀN BỘ số dư đầu kỳ hiện có của doanh nghiệp.'],
      ['5. Có thể dùng file xuất danh mục từ phần mềm khác (MISA...): phần mềm tự nhận cột Mã, Tên, Mã số thuế, Địa chỉ, Đơn vị tính...'],
      ['6. Trước khi ghi, phần mềm hiện bản xem trước: số dòng thêm mới, cập nhật và các dòng lỗi để sửa.']] },
  ]);
}

module.exports = { run, template, parse };
