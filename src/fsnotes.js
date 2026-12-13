'use strict';
// B03 Báo cáo lưu chuyển tiền tệ (phương pháp trực tiếp) và B09 Bản thuyết minh BCTC
// TT133/2016 (B03-DNN, B09-DNN); TT99/2025 và TT200/2014 (B03-DN, B09-DN). Số liệu lấy từ bút toán có TK tiền (111, 112, 113).
const r0 = n => Math.round(n || 0);
const sw = (code, ps) => ps.some(p => code.startsWith(p));
const prevDay = d => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() - 1); return t.toISOString().slice(0, 10); };
const CASH = ['111', '112', '113'];

// Phân loại dòng tiền theo TK đối ứng. dn = true: mẫu B03-DN (TT99/TT200), false: B03-DNN (TT133)
function classify(dn, inflow, acc, assetVoucher) {
  if (inflow) {
    if (sw(acc, ['511', '131', '3331', '33311', '33312', '521'])) return '01';
    if (sw(acc, ['711']) && assetVoucher) return '22';
    if (sw(acc, ['128', '1283', '1288'])) return dn ? '24' : '24';
    if (sw(acc, ['221', '222', '228'])) return dn ? '26' : '24';
    if (sw(acc, ['515'])) return dn ? '27' : '25';
    if (sw(acc, ['411'])) return '31';
    if (sw(acc, ['341', '3411'])) return '33';
    return '06';
  }
  if (sw(acc, ['334'])) return '03';
  if (sw(acc, ['635', '335'])) return '04';
  if (sw(acc, ['3334'])) return '05';
  if (sw(acc, ['211', '212', '213', '217', '241'])) return '21';
  if (sw(acc, ['128'])) return '23';
  if (sw(acc, ['221', '222', '228'])) return dn ? '25' : '23';
  if (sw(acc, ['411', '419'])) return '32';
  if (sw(acc, ['3412'])) return dn ? '35' : '34';
  if (sw(acc, ['341'])) return '34';
  if (sw(acc, ['421'])) return dn ? '36' : '35';
  if (sw(acc, ['331', '15', '133', '6', '242', '154', '632', '641', '642'])) return '02';
  return '07';
}

function B03(c, from, to) {
  const dn = ['TT99', 'TT200'].includes(c.company.regime);
  const L = {}; const add = (k, v) => { L[k] = (L[k] || 0) + v; };
  const rows = c.period(from, to);
  const assetV = new Set(rows.filter(r => sw(r.debit, ['214']) && sw(r.credit, ['211', '213', '217'])).map(r => r.voucher_id));
  for (const r of rows) {
    const di = sw(r.debit, CASH), ci = sw(r.credit, CASH);
    if (di === ci) continue; // không liên quan tiền hoặc chuyển tiền nội bộ (111 <-> 112)
    if (di) add(classify(dn, true, r.credit, assetV.has(r.voucher_id)), r.amount);
    else add(classify(dn, false, r.debit, false), -r.amount);
  }
  const g = ks => ks.reduce((s, k) => s + (L[k] || 0), 0);
  L['20'] = g(['01', '02', '03', '04', '05', '06', '07']);
  L['30'] = g(dn ? ['21', '22', '23', '24', '25', '26', '27'] : ['21', '22', '23', '24', '25']);
  L['40'] = g(dn ? ['31', '32', '33', '34', '35', '36'] : ['31', '32', '33', '34', '35']);
  L['50'] = L['20'] + L['30'] + L['40'];
  L['60'] = c.bal(CASH, prevDay(from)); L['61'] = 0; L['70'] = L['50'] + L['60'] + L['61'];
  const close = c.bal(CASH, to);
  const S = [
    ['I', 'Lưu chuyển tiền từ hoạt động kinh doanh', ''],
    ['1', 'Tiền thu từ bán hàng, cung cấp dịch vụ và doanh thu khác', '01'], ['2', 'Tiền chi trả cho người cung cấp hàng hóa và dịch vụ', '02'], ['3', 'Tiền chi trả cho người lao động', '03'],
    ['4', 'Tiền lãi vay đã trả', '04'], ['5', 'Thuế thu nhập doanh nghiệp đã nộp', '05'], ['6', 'Tiền thu khác từ hoạt động kinh doanh', '06'], ['7', 'Tiền chi khác cho hoạt động kinh doanh', '07'],
    ['', 'Lưu chuyển tiền thuần từ hoạt động kinh doanh', '20'],
    ['II', 'Lưu chuyển tiền từ hoạt động đầu tư', ''],
    ...(dn ? [
      ['1', 'Tiền chi để mua sắm, xây dựng TSCĐ và các tài sản dài hạn khác', '21'], ['2', 'Tiền thu từ thanh lý, nhượng bán TSCĐ và các tài sản dài hạn khác', '22'],
      ['3', 'Tiền chi cho vay, mua các công cụ nợ của đơn vị khác', '23'], ['4', 'Tiền thu hồi cho vay, bán lại các công cụ nợ của đơn vị khác', '24'],
      ['5', 'Tiền chi đầu tư góp vốn vào đơn vị khác', '25'], ['6', 'Tiền thu hồi đầu tư góp vốn vào đơn vị khác', '26'], ['7', 'Tiền thu lãi cho vay, cổ tức và lợi nhuận được chia', '27'],
    ] : [
      ['1', 'Tiền chi để mua sắm, xây dựng TSCĐ, BĐSĐT và các tài sản dài hạn khác', '21'], ['2', 'Tiền thu từ thanh lý, nhượng bán TSCĐ, BĐSĐT và các tài sản dài hạn khác', '22'],
      ['3', 'Tiền chi cho vay, đầu tư góp vốn vào đơn vị khác', '23'], ['4', 'Tiền thu hồi cho vay, đầu tư góp vốn vào đơn vị khác', '24'], ['5', 'Tiền thu lãi cho vay, cổ tức và lợi nhuận được chia', '25'],
    ]),
    ['', 'Lưu chuyển tiền thuần từ hoạt động đầu tư', '30'],
    ['III', 'Lưu chuyển tiền từ hoạt động tài chính', ''],
    ['1', 'Tiền thu từ phát hành cổ phiếu, nhận vốn góp của chủ sở hữu', '31'], ['2', 'Tiền trả lại vốn góp cho các chủ sở hữu, mua lại cổ phiếu của doanh nghiệp đã phát hành', '32'],
    ['3', 'Tiền thu từ đi vay', '33'],
    ...(dn ? [['4', 'Tiền trả nợ gốc vay', '34'], ['5', 'Tiền trả nợ gốc thuê tài chính', '35'], ['6', 'Cổ tức, lợi nhuận đã trả cho chủ sở hữu', '36']]
      : [['4', 'Tiền trả nợ gốc vay và nợ thuê tài chính', '34'], ['5', 'Cổ tức, lợi nhuận đã trả cho chủ sở hữu', '35']]),
    ['', 'Lưu chuyển tiền thuần từ hoạt động tài chính', '40'],
    ['', 'Lưu chuyển tiền thuần trong kỳ (50 = 20 + 30 + 40)', '50'], ['', 'Tiền và tương đương tiền đầu kỳ', '60'], ['', 'Ảnh hưởng của thay đổi tỷ giá hối đoái quy đổi ngoại tệ', '61'],
    ['', 'Tiền và tương đương tiền cuối kỳ (70 = 50 + 60 + 61)', '70'],
  ];
  return { method: 'Phương pháp trực tiếp', lines: S.map(([stt, name, code]) => ({ stt, name, code, value: code ? r0(L[code]) : null })), balanced: Math.abs(L['70'] - close) < 1, diff: r0(L['70'] - close) };
}

// ===== B09 Thuyết minh BCTC: phần chữ theo chế độ của DN, phần số tự lấy từ sổ =====
function B09(c, from, to, pl) {
  const co = c.company, dn = ['TT99', 'TT200'].includes(co.regime), before = prevDay(from);
  const LAW = { TT133: 'Chế độ kế toán doanh nghiệp nhỏ và vừa ban hành theo Thông tư số 133/2016/TT-BTC ngày 26/8/2016 của Bộ Tài chính', TT99: 'Chế độ kế toán doanh nghiệp ban hành theo Thông tư số 99/2025/TT-BTC ngày 27/10/2025 của Bộ Tài chính', TT200: 'Chế độ kế toán doanh nghiệp ban hành theo Thông tư số 200/2014/TT-BTC ngày 22/12/2014 của Bộ Tài chính' };
  const leaf = p => c.accounts.filter(a => a.code.startsWith(p) && !c.accounts.some(x => x.parent === a.code));
  const ps = (pfx, side) => c.period(from, to).reduce((s, r) => s + (side === 'D' ? (sw(r.debit, pfx) ? r.amount : 0) : (sw(r.credit, pfx) ? r.amount : 0)), 0);
  const accTable = (codes, credit) => {
    const rows = codes.map(a => { const o = c.bal([a.code], before), cl = c.bal([a.code], to), s = credit ? -1 : 1; return [`${a.code} – ${a.name}`, r0(s * o), r0(credit ? ps([a.code], 'C') : ps([a.code], 'D')), r0(credit ? ps([a.code], 'D') : ps([a.code], 'C')), r0(s * cl)]; })
      .filter(r => r.slice(1).some(Boolean));
    return { head: ['Khoản mục', 'Đầu kỳ', 'Tăng trong kỳ', 'Giảm trong kỳ', 'Cuối kỳ'], rows, total: rows.length ? ['Cộng', ...[1, 2, 3, 4].map(i => rows.reduce((s, r) => s + r[i], 0))] : null };
  };
  const topPartners = (acc, sign) => {
    const end = c.balByPartner([acc], to), beg = c.balByPartner([acc], before);
    const rows = Object.keys({ ...end, ...beg }).map(k => [c.partnerName(+k) || 'Không chi tiết đối tượng', r0(sign * (beg[k] || 0)), r0(sign * (end[k] || 0))]).filter(r => r[1] > 0 || r[2] > 0).sort((a, b) => b[2] - a[2]);
    const top = rows.slice(0, 10), rest = rows.slice(10);
    if (rest.length) top.push([`Các đối tượng khác (${rest.length})`, rest.reduce((s, r) => s + r[1], 0), rest.reduce((s, r) => s + r[2], 0)]);
    return { head: ['Đối tượng', 'Đầu kỳ', 'Cuối kỳ'], rows: top, total: top.length ? ['Cộng', top.reduce((s, r) => s + r[1], 0), top.reduce((s, r) => s + r[2], 0)] : null };
  };
  const cash = c.cash.map(ca => { let o = 0, cl = 0; for (const r of c.rows) { if (r.date > to) break; const v = r.debit_cash_id === ca.id ? r.amount : r.credit_cash_id === ca.id ? -r.amount : 0; cl += v; if (r.date <= before) o += v; } return [`${ca.kind === 'NH' ? 'Tiền gửi ngân hàng' : 'Tiền mặt'}: ${ca.name}${ca.bank_no ? ' – ' + ca.bank_no : ''}`, r0(o), r0(cl)]; }).filter(r => r[1] || r[2]);
  const plv = Object.fromEntries(pl.lines.map(l => [l.code, l.value]));
  const vatText = co.vat_method === 'KT' ? 'phương pháp khấu trừ' : 'phương pháp trực tiếp trên doanh thu';
  const sec = [];
  sec.push({ title: 'I. Đặc điểm hoạt động của doanh nghiệp', text: [`Tên doanh nghiệp: ${co.name}. Mã số thuế: ${co.tax_code || '........'}. Địa chỉ: ${co.address || '........'}.`, 'Hình thức sở hữu vốn: ........ Lĩnh vực kinh doanh: ........ Ngành nghề kinh doanh: ........', 'Chu kỳ sản xuất, kinh doanh thông thường: 12 tháng. Đặc điểm hoạt động trong năm có ảnh hưởng đến BCTC: ........'] });
  sec.push({ title: 'II. Kỳ kế toán, đơn vị tiền tệ sử dụng trong kế toán', text: [`Kỳ kế toán năm bắt đầu từ ngày 01/01 và kết thúc vào ngày 31/12. Kỳ lập báo cáo này: từ ${from.split('-').reverse().join('/')} đến ${to.split('-').reverse().join('/')}.`, 'Đơn vị tiền tệ sử dụng trong kế toán: Đồng Việt Nam (VND).'] });
  sec.push({ title: 'III. Chuẩn mực và chế độ kế toán áp dụng', text: [`Doanh nghiệp áp dụng ${LAW[co.regime] || co.regime}${co.regime === 'TT200' ? ' (áp dụng cho kỳ kế toán đến hết năm 2025; từ 01/01/2026 thay bằng Thông tư số 99/2025/TT-BTC)' : ''}.`, 'Doanh nghiệp tuân thủ đầy đủ các chuẩn mực kế toán Việt Nam và chế độ kế toán hiện hành trong việc lập và trình bày báo cáo tài chính.', 'Hình thức kế toán áp dụng: Nhật ký chung, trên máy vi tính.'] });
  sec.push({ title: 'IV. Các chính sách kế toán áp dụng', text: [
    'Tiền và các khoản tương đương tiền: gồm tiền mặt, tiền gửi ngân hàng không kỳ hạn' + (dn ? ', tiền đang chuyển' : '') + '.',
    'Hàng tồn kho: ghi nhận theo giá gốc; giá xuất kho tính theo phương pháp bình quân gia quyền cuối tháng; hạch toán hàng tồn kho theo phương pháp kê khai thường xuyên.',
    'Tài sản cố định: ghi nhận theo nguyên giá; khấu hao theo phương pháp đường thẳng, thời gian khấu hao theo khung quy định tại Thông tư số 45/2013/TT-BTC (còn hiệu lực đến hết 31/12/2026).',
    'Chi phí trả trước: phân bổ dần vào chi phí theo phương pháp đường thẳng trong thời gian hưởng lợi.',
    'Doanh thu: ghi nhận khi chuyển giao phần lớn rủi ro và lợi ích gắn với quyền sở hữu hàng hóa hoặc hoàn thành dịch vụ, xác định được doanh thu một cách chắc chắn.',
    `Thuế GTGT: kê khai theo ${vatText}. Thuế TNDN: ${co.cit_method === 'TL' ? 'theo tỷ lệ % trên doanh thu' : `theo thu nhập tính thuế, thuế suất ${co.cit_rate || 0}%`}.`] });
  sec.push({ title: 'V. Thông tin bổ sung cho các khoản mục trình bày trong Báo cáo tình hình tài chính' });
  sec.push({ title: '1. Tiền và các khoản tương đương tiền', table: { head: ['Khoản mục', 'Đầu kỳ', 'Cuối kỳ'], rows: cash, total: cash.length ? ['Cộng', cash.reduce((s, r) => s + r[1], 0), cash.reduce((s, r) => s + r[2], 0)] : null } });
  sec.push({ title: '2. Phải thu của khách hàng', table: topPartners('131', 1) });
  sec.push({ title: '3. Hàng tồn kho', table: accTable(['151', '152', '153', '154', '155', '156', '157'].flatMap(p => leaf(p)), false) });
  sec.push({ title: '4. Tài sản cố định (nguyên giá, hao mòn lũy kế)', table: accTable([...leaf('211'), ...leaf('213'), ...leaf('217')], false), table2: accTable(leaf('214'), true) });
  sec.push({ title: '5. Chi phí trả trước', table: accTable(leaf('242'), false) });
  sec.push({ title: '6. Phải trả người bán', table: topPartners('331', -1) });
  sec.push({ title: '7. Thuế và các khoản phải nộp Nhà nước', table: { ...accTable(leaf('333'), true), head: ['Loại thuế', 'Phải nộp đầu kỳ', 'Số phải nộp trong kỳ', 'Số đã nộp trong kỳ', 'Phải nộp cuối kỳ'] } });
  sec.push({ title: '8. Vay và nợ thuê tài chính', table: accTable(leaf('341'), true) });
  sec.push({ title: '9. Vốn chủ sở hữu', table: accTable([...leaf('411'), ...leaf('418'), ...leaf('421')], true), text: ['Lợi nhuận sau thuế chưa phân phối cuối kỳ chưa gồm kết quả kinh doanh chưa kết chuyển (nếu có).'] });
  sec.push({ title: dn ? 'VI. Thông tin bổ sung cho các khoản mục trình bày trong Báo cáo kết quả hoạt động kinh doanh' : 'VI. Thông tin bổ sung cho các khoản mục trình bày trong Báo cáo kết quả hoạt động kinh doanh' });
  sec.push({ title: '1. Doanh thu, giá vốn, chi phí', table: { head: ['Khoản mục', 'Kỳ này'], rows: pl.lines.filter(l => !['10', '20', '30', '40', '50', '60'].includes(l.code)).map(l => [`${l.name} (mã ${l.code})`, l.value]).filter(r => r[1]) } });
  sec.push({ title: '2. Kết quả', text: [`Tổng lợi nhuận kế toán trước thuế: ${(plv['50'] || 0).toLocaleString('vi-VN')} đồng; lợi nhuận sau thuế: ${(plv['60'] || 0).toLocaleString('vi-VN')} đồng.`] });
  sec.push({ title: 'VII. Những thông tin khác', text: ['Những khoản nợ tiềm tàng, khoản cam kết và thông tin tài chính khác: ........', 'Những sự kiện phát sinh sau ngày kết thúc kỳ kế toán năm: ........', 'Thông tin về các bên liên quan: ........', 'Thông tin về hoạt động liên tục: ........'] });
  return { form: dn ? 'B09-DN' : 'B09-DNN', sections: sec };
}

module.exports = { B03, B09 };
