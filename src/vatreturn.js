'use strict';
// Tờ khai thuế GTGT: Mẫu 01/GTGT (phương pháp khấu trừ) và Mẫu 04/GTGT (trực tiếp trên doanh thu)
// Căn cứ: Phụ lục I Thông tư 89/2026/TT-BTC (hiệu lực 01/7/2026, thay TT 80/2021/TT-BTC); bổ sung chỉ tiêu [32b], [34a] trên 01/GTGT.
const { db } = require('./db');

const r0 = n => Math.round(+n || 0);
const dvn = d => d ? d.split('-').reverse().join('/') : '';
const addMonths = (d, n) => { const [y, m] = d.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1 + n, 1)); return t.toISOString().slice(0, 10); };
const lastDay = d => { const n = addMonths(d, 1); return new Date(Date.parse(n) - 864e5).toISOString().slice(0, 10); };

// Kỳ kê khai chứa ngày d theo loại kỳ M/Q
function periodOf(d, kind) {
  const [y, m] = d.split('-').map(Number);
  const sm = kind === 'Q' ? Math.floor((m - 1) / 3) * 3 + 1 : m;
  const from = `${y}-${String(sm).padStart(2, '0')}-01`;
  return { from, to: lastDay(addMonths(from, kind === 'Q' ? 2 : 0)), kind, label: kind === 'Q' ? `Quý ${(sm + 2) / 3}/${y}` : `Tháng ${String(m).padStart(2, '0')}/${y}`, ky: kind === 'Q' ? `${(sm + 2) / 3}/${y}` : `${String(m).padStart(2, '0')}/${y}` };
}

// Số liệu 01/GTGT tự tính trong một kỳ
function raw01(cid, from, to) {
  const sales = db.prepare(`SELECT l.vat_rate, SUM(l.amount) amount, SUM(l.vat_amount) vat FROM voucher_lines l JOIN vouchers v ON v.id=l.voucher_id
    WHERE v.company_id=? AND v.type='BAN' AND v.date BETWEEN ? AND ? GROUP BY l.vat_rate`).all(cid, from, to);
  const buy = db.prepare(`SELECT COALESCE(SUM(l.amount),0) amount, COALESCE(SUM(l.vat_amount),0) vat FROM voucher_lines l JOIN vouchers v ON v.id=l.voucher_id
    WHERE v.company_id=? AND v.type='MUA' AND v.has_invoice=1 AND l.vat_amount<>0 AND v.date BETWEEN ? AND ?`).get(cid, from, to);
  const ded = db.prepare(`SELECT COALESCE(SUM(amount),0) s FROM journal WHERE company_id=? AND kind='vat_in' AND date BETWEEN ? AND ?`).get(cid, from, to).s;
  const v = { ct23: r0(buy.amount), ct24: r0(buy.vat), ct25: r0(ded), ct26: 0, ct29: 0, ct30: 0, ct31: 0, ct32: 0, ct33: 0 };
  for (const s of sales) {
    const rate = +s.vat_rate || 0;
    if (rate === 0) v.ct26 += r0(s.amount); // mặc định: không chịu thuế; xuất khẩu 0% thì chuyển sang [29]
    else if (rate === 5) { v.ct30 += r0(s.amount); v.ct31 += r0(s.vat); }
    else { v.ct32 += r0(s.amount); v.ct33 += r0(s.vat); } // 10% và 8% (giảm thuế) kê vào dòng thuế suất 10%
  }
  return v;
}

// Tính lại các chỉ tiêu theo công thức của mẫu 01/GTGT
function calc01(x) {
  const v = { ...x };
  for (const k of ['ct22', 'ct23', 'ct23a', 'ct24', 'ct24a', 'ct25', 'ct26', 'ct29', 'ct30', 'ct31', 'ct32', 'ct32a', 'ct32b', 'ct33', 'ct34a', 'ct37', 'ct38', 'ct39a', 'ct40b', 'ct42']) v[k] = r0(v[k]);
  v.ct27 = v.ct29 + v.ct30 + v.ct32 + v.ct32a - v.ct32b;
  v.ct28 = v.ct31 + v.ct33;
  v.ct34 = v.ct26 + v.ct27 + v.ct34a;
  v.ct35 = v.ct28;
  v.ct36 = v.ct35 - v.ct25;
  const net = v.ct36 - v.ct22 + v.ct37 - v.ct38 - v.ct39a;
  v.ct40a = Math.max(0, net);
  v.ct40b = Math.min(v.ct40b, v.ct40a);
  v.ct40 = v.ct40a - v.ct40b;
  v.ct41 = Math.max(0, -net);
  v.ct42 = Math.min(v.ct42, v.ct41);
  v.ct43 = v.ct41 - v.ct42;
  v.ct21 = !(v.ct23 || v.ct24 || v.ct26 || v.ct27 || v.ct34a);
  return v;
}

// [22]: thuế GTGT còn được khấu trừ kỳ trước chuyển sang = [43] các kỳ trước, tính nối tiếp từ ngày bắt đầu hạch toán
function carry(company, from, kind) {
  const cid = company.id;
  let c = db.prepare(`SELECT COALESCE(SUM(amount),0) s FROM journal WHERE company_id=? AND src='open' AND debit GLOB '133*'`).get(cid).s
    - db.prepare(`SELECT COALESCE(SUM(amount),0) s FROM journal WHERE company_id=? AND src='open' AND credit GLOB '133*'`).get(cid).s;
  c = Math.max(0, c);
  const first = db.prepare(`SELECT MIN(date) d FROM vouchers WHERE company_id=? AND type IN ('BAN','MUA')`).get(cid).d;
  let p = periodOf(company.start_date && company.start_date > (first || '') ? company.start_date : (first || from), kind);
  let guard = 0;
  while (p.from < from && guard++ < 400) {
    const v = raw01(cid, p.from, p.to);
    c = Math.max(0, c + v.ct25 - (v.ct31 + v.ct33));
    p = periodOf(addMonths(p.from, kind === 'Q' ? 3 : 1), kind);
  }
  return r0(c);
}

// Mẫu 04/GTGT: doanh thu theo nhóm ngành nghề (tỷ lệ % theo ngành nghề khai báo cho DN)
const G04 = [
  { pct: 1, rev: 'ct22', tax: 'ct23', name: 'Phân phối, cung cấp hàng hóa' },
  { pct: 5, rev: 'ct24', tax: 'ct25', name: 'Dịch vụ, xây dựng không bao thầu nguyên vật liệu' },
  { pct: 3, rev: 'ct26', tax: 'ct27', name: 'Sản xuất, vận tải, dịch vụ có gắn với hàng hóa, xây dựng có bao thầu nguyên vật liệu' },
  { pct: 2, rev: 'ct28', tax: 'ct29', name: 'Hoạt động kinh doanh khác' },
];
function raw04(cid, from, to) {
  const rows = db.prepare(`SELECT j.bl_id, b.vat_pct, SUM(j.amount) amount FROM journal j LEFT JOIN business_lines b ON b.id=j.bl_id
    WHERE j.company_id=? AND j.kind='revenue' AND j.date BETWEEN ? AND ? GROUP BY j.bl_id`).all(cid, from, to);
  const v = { ct21: 0, ct22: 0, ct24: 0, ct26: 0, ct28: 0 };
  for (const r of rows) {
    const p = +r.vat_pct || 0;
    if (!p) { v.ct21 += r0(r.amount); continue; }
    const g = G04.reduce((b, x) => Math.abs(x.pct - p) < Math.abs(b.pct - p) ? x : b);
    v[g.rev] += r0(r.amount);
  }
  return v;
}
function calc04(x) {
  const v = {};
  for (const k of ['ct21', 'ct22', 'ct24', 'ct26', 'ct28']) v[k] = r0(x[k]);
  for (const g of G04) v[g.tax] = r0(v[g.rev] * g.pct / 100);
  v.ct30 = v.ct22 + v.ct24 + v.ct26 + v.ct28;
  v.ct31 = v.ct23 + v.ct25 + v.ct27 + v.ct29;
  v.ct32 = v.ct21 + v.ct30;
  v.none = !v.ct32;
  return v;
}

// Bảng kê hóa đơn trong kỳ (để rà soát trước khi nộp)
function invoices(cid, type, from, to) {
  return db.prepare(`SELECT v.id, v.number, v.date, v.invoice_no, v.inv_series, v.has_invoice, p.name partner, p.tax_code,
      l.vat_rate, SUM(l.amount) amount, SUM(l.vat_amount) vat
    FROM vouchers v JOIN voucher_lines l ON l.voucher_id=v.id LEFT JOIN partners p ON p.id=v.partner_id
    WHERE v.company_id=? AND v.type=? AND v.date BETWEEN ? AND ? GROUP BY v.id, l.vat_rate ORDER BY v.date, v.id`).all(cid, type, from, to)
    .map(r => ({ ...r, amount: r0(r.amount), vat: r0(r.vat) }));
}

function build(company, q) {
  if (company.regime === 'HKD') throw new Error('Hộ kinh doanh không lập tờ khai 01/GTGT hay 04/GTGT: kê khai theo mẫu 01/CNKD (chưa hỗ trợ trong phần mềm)');
  const kind = q.kind === 'M' || q.kind === 'Q' ? q.kind : (company.vat_period === 'M' ? 'M' : 'Q');
  const P = periodOf(q.from || new Date().toISOString().slice(0, 10), kind);
  const form = company.vat_method === 'KT' ? '01' : '04';
  const ov = q.ov || {};
  let v;
  if (form === '01') {
    const base = { ct22: carry(company, P.from, kind), ct23a: 0, ct24a: 0, ct32a: 0, ct32b: 0, ct34a: 0, ct37: 0, ct38: 0, ct39a: 0, ct40b: 0, ct42: 0, ...raw01(company.id, P.from, P.to) };
    v = calc01({ ...base, ...ov });
    v.auto = base;
  } else {
    const base = raw04(company.id, P.from, P.to);
    v = calc04({ ...base, ...ov });
    v.auto = base;
  }
  return { form, period: P, company: { name: company.name, tax_code: company.tax_code, address: company.address, legal_rep: company.legal_rep }, v,
    sales: invoices(company.id, 'BAN', P.from, P.to), buys: invoices(company.id, 'MUA', P.from, P.to), groups04: G04 };
}

// ---------- Xuất XML theo cấu trúc hồ sơ khai thuế điện tử (HSoKhaiThue) ----------
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const T = (n, v) => `<${n}>${esc(v)}</${n}>`;
// Mã tờ khai và phiên bản XML theo HTKK: cần đối chiếu với file XML xuất từ HTKK bản theo TT 89/2026 trước khi dùng nộp thật
const XMLINFO = {
  '01': { maTKhai: '842', ten: 'TỜ KHAI THUẾ GIÁ TRỊ GIA TĂNG (Mẫu số 01/GTGT)', moTa: '(Ban hành kèm theo Thông tư số 89/2026/TT-BTC)', pban: '2.6.0' },
  '04': { maTKhai: '844', ten: 'TỜ KHAI THUẾ GIÁ TRỊ GIA TĂNG (Mẫu số 04/GTGT)', moTa: '(Ban hành kèm theo Thông tư số 89/2026/TT-BTC)', pban: '2.6.0' },
};
function xml(company, q) {
  const R = build(company, q), v = R.v, P = R.period, I = XMLINFO[R.form], today = new Date().toISOString().slice(0, 10);
  const head = `<TTinChung><TTinDVu>${T('maDVu', 'ATA')}${T('tenDVu', 'Kế toán ATA')}${T('pbanDVu', '1.0')}${T('ttinNhaCCapDVu', 'Công ty Cổ phần Tư vấn Thuế ATA')}</TTinDVu>
<TTinTKhaiThue><TKhaiThue>${T('maTKhai', I.maTKhai)}${T('tenTKhai', I.ten)}${T('moTaBMau', I.moTa)}${T('pbanTKhaiXML', I.pban)}${T('loaiTKhai', q.lan > 0 ? 'B' : 'C')}${T('soLan', q.lan > 0 ? q.lan : 0)}
<KyKKhaiThue>${T('kieuKy', P.kind)}${T('kyKKhai', P.ky)}${T('kyKKhaiTuNgay', dvn(P.from))}${T('kyKKhaiDenNgay', dvn(P.to))}${T('kyKKhaiTuThang', '')}${T('kyKKhaiDenThang', '')}</KyKKhaiThue>
${T('maCQTNoiNop', q.cqt || '')}${T('tenCQTNoiNop', '')}${T('ngayLapTKhai', today)}<GiaHan>${T('maLyDoGiaHan', '')}${T('lyDoGiaHan', '')}</GiaHan>${T('nguoiKy', company.legal_rep || '')}${T('ngayKy', today)}${T('nganhNgheKD', '')}</TKhaiThue>
<NNT>${T('mst', (company.tax_code || '').replace(/\s/g, ''))}${T('tenNNT', company.name)}${T('dchiNNT', company.address || '')}${T('phuongXa', '')}${T('maHuyenNNT', '')}${T('tenHuyenNNT', '')}${T('maTinhNNT', '')}${T('tenTinhNNT', '')}${T('dthoaiNNT', '')}${T('faxNNT', '')}${T('emailNNT', '')}</NNT></TTinTKhaiThue></TTinChung>`;
  let body;
  if (R.form === '01') {
    body = `<CTieuTKhaiChinh>${T('ct21', v.ct21 ? 1 : 0)}${T('ct22', v.ct22)}
<GiaTriVaThueGTGTHHDVMuaVao>${T('ct23', v.ct23)}${T('ct23a', v.ct23a)}${T('ct24', v.ct24)}${T('ct24a', v.ct24a)}</GiaTriVaThueGTGTHHDVMuaVao>${T('ct25', v.ct25)}${T('ct26', v.ct26)}
<HHDVBRaChiuThueGTGT>${T('ct27', v.ct27)}${T('ct28', v.ct28)}</HHDVBRaChiuThueGTGT>${T('ct29', v.ct29)}
<HHDVBRaChiuTSuat5>${T('ct30', v.ct30)}${T('ct31', v.ct31)}</HHDVBRaChiuTSuat5><HHDVBRaChiuTSuat10>${T('ct32', v.ct32)}${T('ct33', v.ct33)}</HHDVBRaChiuTSuat10>
<HHDVBRaKhongTinhThue>${T('ct32a', v.ct32a)}${T('ct32b', v.ct32b)}</HHDVBRaKhongTinhThue>${T('ct34a', v.ct34a)}
<TongDThuVaThueGTGTHHDVBRa>${T('ct34', v.ct34)}${T('ct35', v.ct35)}</TongDThuVaThueGTGTHHDVBRa>${T('ct36', v.ct36)}${T('ct37', v.ct37)}${T('ct38', v.ct38)}${T('ct39a', v.ct39a)}${T('ct40a', v.ct40a)}${T('ct40b', v.ct40b)}${T('ct40', v.ct40)}${T('ct41', v.ct41)}${T('ct42', v.ct42)}${T('ct43', v.ct43)}</CTieuTKhaiChinh>`;
  } else {
    body = `<CTieuTKhaiChinh>${T('ct21', v.ct21)}${['ct22', 'ct23', 'ct24', 'ct25', 'ct26', 'ct27', 'ct28', 'ct29', 'ct30', 'ct31', 'ct32'].map(k => T(k, v[k])).join('')}</CTieuTKhaiChinh>`;
  }
  const out = `<?xml version="1.0" encoding="UTF-8"?>\n<HSoThueDTu xmlns="http://kekhaithue.gdt.gov.vn/TKhaiThue" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">\n<HSoKhaiThue id="_NODE_TO_SIGN">\n${head}\n${body}\n<PLuc/>\n</HSoKhaiThue>\n<CKyDTu/>\n</HSoThueDTu>\n`;
  const name = `${(company.tax_code || 'MST').replace(/\D/g, '')}-${R.form}_GTGT-${P.kind}${P.ky.replace('/', '')}-L${String(q.lan || 0).padStart(2, '0')}.xml`;
  return { name, xml: out };
}

module.exports = { build, xml, periodOf, calc01, calc04 };
