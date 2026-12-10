'use strict';
// Hệ thống tài khoản theo Phụ lục I Thông tư 133/2016/TT-BTC.
// TT58/2026 không dùng tài khoản: phần mềm dùng bộ này ở chế độ ẩn để tự lên sổ S1..S4d-DNSN.
// nature: D dư Nợ, C dư Có, L lưỡng tính
const TT133 = [
  ['111','Tiền mặt',null,'D'],['1111','Tiền Việt Nam','111','D'],['1112','Ngoại tệ','111','D'],
  ['112','Tiền gửi ngân hàng',null,'D'],['1121','Tiền Việt Nam','112','D'],['1122','Ngoại tệ','112','D'],
  ['121','Chứng khoán kinh doanh',null,'D'],
  ['128','Đầu tư nắm giữ đến ngày đáo hạn',null,'D'],['1281','Tiền gửi có kỳ hạn','128','D'],['1288','Các khoản đầu tư khác nắm giữ đến ngày đáo hạn','128','D'],
  ['131','Phải thu của khách hàng',null,'L'],
  ['133','Thuế GTGT được khấu trừ',null,'D'],['1331','Thuế GTGT được khấu trừ của hàng hóa, dịch vụ','133','D'],['1332','Thuế GTGT được khấu trừ của TSCĐ','133','D'],
  ['136','Phải thu nội bộ',null,'D'],['1361','Vốn kinh doanh ở đơn vị trực thuộc','136','D'],['1368','Phải thu nội bộ khác','136','D'],
  ['138','Phải thu khác',null,'L'],['1381','Tài sản thiếu chờ xử lý','138','D'],['1386','Cầm cố, thế chấp, ký quỹ, ký cược','138','D'],['1388','Phải thu khác','138','L'],
  ['141','Tạm ứng',null,'D'],
  ['151','Hàng mua đang đi đường',null,'D'],['152','Nguyên liệu, vật liệu',null,'D'],['153','Công cụ, dụng cụ',null,'D'],
  ['154','Chi phí sản xuất, kinh doanh dở dang',null,'D'],['155','Thành phẩm',null,'D'],['156','Hàng hóa',null,'D'],['157','Hàng gửi đi bán',null,'D'],
  ['211','Tài sản cố định',null,'D'],['2111','TSCĐ hữu hình','211','D'],['2112','TSCĐ thuê tài chính','211','D'],['2113','TSCĐ vô hình','211','D'],
  ['214','Hao mòn tài sản cố định',null,'C'],['2141','Hao mòn TSCĐ hữu hình','214','C'],['2142','Hao mòn TSCĐ thuê tài chính','214','C'],['2143','Hao mòn TSCĐ vô hình','214','C'],['2147','Hao mòn bất động sản đầu tư','214','C'],
  ['217','Bất động sản đầu tư',null,'D'],
  ['228','Đầu tư góp vốn vào đơn vị khác',null,'D'],['2281','Đầu tư vào công ty liên doanh, liên kết','228','D'],['2288','Đầu tư khác','228','D'],
  ['229','Dự phòng tổn thất tài sản',null,'C'],['2291','Dự phòng giảm giá chứng khoán kinh doanh','229','C'],['2292','Dự phòng tổn thất đầu tư vào đơn vị khác','229','C'],['2293','Dự phòng phải thu khó đòi','229','C'],['2294','Dự phòng giảm giá hàng tồn kho','229','C'],
  ['241','Xây dựng cơ bản dở dang',null,'D'],['2411','Mua sắm TSCĐ','241','D'],['2412','Xây dựng cơ bản','241','D'],['2413','Sửa chữa lớn TSCĐ','241','D'],
  ['242','Chi phí trả trước',null,'D'],
  ['331','Phải trả cho người bán',null,'L'],
  ['333','Thuế và các khoản phải nộp Nhà nước',null,'L'],
  ['3331','Thuế giá trị gia tăng phải nộp','333','C'],['33311','Thuế GTGT đầu ra','3331','C'],['33312','Thuế GTGT hàng nhập khẩu','3331','C'],
  ['3332','Thuế tiêu thụ đặc biệt','333','C'],['3333','Thuế xuất, nhập khẩu','333','C'],['3334','Thuế thu nhập doanh nghiệp','333','L'],
  ['3335','Thuế thu nhập cá nhân','333','C'],['3336','Thuế tài nguyên','333','C'],['3337','Thuế nhà đất, tiền thuê đất','333','C'],
  ['3338','Thuế bảo vệ môi trường và các loại thuế khác','333','C'],['33381','Thuế bảo vệ môi trường','3338','C'],['33382','Các loại thuế khác','3338','C'],
  ['3339','Phí, lệ phí và các khoản phải nộp khác','333','C'],
  ['334','Phải trả người lao động',null,'L'],['335','Chi phí phải trả',null,'C'],
  ['336','Phải trả nội bộ',null,'C'],['3361','Phải trả nội bộ về vốn kinh doanh','336','C'],['3368','Phải trả nội bộ khác','336','C'],
  ['338','Phải trả, phải nộp khác',null,'L'],['3381','Tài sản thừa chờ giải quyết','338','C'],['3382','Kinh phí công đoàn','338','C'],['3383','Bảo hiểm xã hội','338','C'],
  ['3384','Bảo hiểm y tế','338','C'],['3385','Bảo hiểm thất nghiệp','338','C'],['3386','Nhận ký quỹ, ký cược','338','C'],['3387','Doanh thu chưa thực hiện','338','C'],['3388','Phải trả, phải nộp khác','338','L'],
  ['341','Vay và nợ thuê tài chính',null,'C'],['3411','Các khoản đi vay','341','C'],['3412','Nợ thuê tài chính','341','C'],
  ['352','Dự phòng phải trả',null,'C'],['3521','Dự phòng bảo hành sản phẩm hàng hóa','352','C'],['3522','Dự phòng bảo hành công trình xây dựng','352','C'],['3524','Dự phòng phải trả khác','352','C'],
  ['353','Quỹ khen thưởng phúc lợi',null,'C'],['3531','Quỹ khen thưởng','353','C'],['3532','Quỹ phúc lợi','353','C'],['3533','Quỹ phúc lợi đã hình thành TSCĐ','353','C'],['3534','Quỹ thưởng ban quản lý điều hành công ty','353','C'],
  ['356','Quỹ phát triển khoa học và công nghệ',null,'C'],['3561','Quỹ phát triển khoa học và công nghệ','356','C'],['3562','Quỹ phát triển KH&CN đã hình thành TSCĐ','356','C'],
  ['411','Vốn đầu tư của chủ sở hữu',null,'C'],['4111','Vốn góp của chủ sở hữu','411','C'],['4112','Thặng dư vốn cổ phần','411','C'],['4118','Vốn khác','411','C'],
  ['413','Chênh lệch tỷ giá hối đoái',null,'L'],['418','Các quỹ thuộc vốn chủ sở hữu',null,'C'],['419','Cổ phiếu quỹ',null,'D'],
  ['421','Lợi nhuận sau thuế chưa phân phối',null,'L'],['4211','Lợi nhuận sau thuế chưa phân phối năm trước','421','L'],['4212','Lợi nhuận sau thuế chưa phân phối năm nay','421','L'],
  ['511','Doanh thu bán hàng và cung cấp dịch vụ',null,'C'],['5111','Doanh thu bán hàng hóa','511','C'],['5112','Doanh thu bán thành phẩm','511','C'],['5113','Doanh thu cung cấp dịch vụ','511','C'],['5118','Doanh thu khác','511','C'],
  ['515','Doanh thu hoạt động tài chính',null,'C'],
  ['611','Mua hàng',null,'D'],['631','Giá thành sản xuất',null,'D'],['632','Giá vốn hàng bán',null,'D'],['635','Chi phí tài chính',null,'D'],
  ['642','Chi phí quản lý kinh doanh',null,'D'],['6421','Chi phí bán hàng','642','D'],['6422','Chi phí quản lý doanh nghiệp','642','D'],
  ['711','Thu nhập khác',null,'C'],['811','Chi phí khác',null,'D'],['821','Chi phí thuế thu nhập doanh nghiệp',null,'D'],
  ['911','Xác định kết quả kinh doanh',null,'L'],
];

const REGIMES = {
  TT58:  { name: 'TT 58/2026/TT-BTC – DN siêu nhỏ', chart: TT133, ready: true, accounts_visible: false },
  TT133: { name: 'TT 133/2016/TT-BTC – DN nhỏ và vừa', chart: TT133, ready: true, accounts_visible: true },
  TT99:  { name: 'TT 99/2025/TT-BTC – Chế độ kế toán DN', chart: null, ready: false, accounts_visible: true },
  TT200: { name: 'TT 200/2014/TT-BTC – hết hiệu lực từ 01/01/2026 (chỉ xem dữ liệu cũ)', chart: null, ready: false, accounts_visible: true },
  TT24:  { name: 'TT 24/2024/TT-BTC – Hành chính, sự nghiệp', chart: null, ready: false, accounts_visible: true },
};

// Tài khoản mặc định theo nghiệp vụ (dùng cho cả TT58 ẩn và TT133)
const MAP = {
  cash: '1111', bank: '1121', ar: '131', ap: '331', vat_in: '1331', vat_out: '33311', cit: '3334', pit: '3335',
  other_tax: '33382', fee: '3339', salary: '334', ins: '3383', advance: '141', loan: '3411',
  capital: '4111', retained: '4212', funds: '418', fixed: '2111', dep: '2141', prepaid: '242', wip: '154',
  rev_goods: '5111', rev_fg: '5112', rev_service: '5113', fin_rev: '515', other_inc: '711',
  cogs: '632', fin_exp: '635', sell_exp: '6421', admin_exp: '6422', other_exp: '811', cit_exp: '821',
  other_recv: '1388', other_pay: '3388',
  stock: { HH: '156', VL: '152', DC: '153', TP: '155' },
};

// Nhóm chi phí theo mẫu S2b-DNSN (TT58/2026)
const CP_GROUPS = {
  a: 'Chi phí nguyên liệu, vật liệu, hàng hóa',
  b: 'Chi phí tiền lương, tiền công, bảo hiểm',
  c: 'Chi phí khấu hao TSCĐ',
  d: 'Chi phí dịch vụ mua ngoài',
  'đ': 'Chi phí lãi tiền vay',
  e: 'Chi phí khác',
};

// Ngành nghề mặc định: tỷ lệ % GTGT (Luật Thuế GTGT 2024) và % TNDN (Điều 11 Luật Thuế TNDN 2025, Điều 12 NĐ 320/2025/NĐ-CP – DN doanh thu ≤ 3 tỷ)
const DEFAULT_LINES = [
  ['Phân phối, cung cấp hàng hóa', 1, 0.3],
  ['Dịch vụ, xây dựng không bao thầu NVL', 5, 1.5],
  ['Sản xuất, vận tải, dịch vụ gắn với hàng hóa, xây dựng có bao thầu NVL', 3, 1.2],
  ['Cho thuê tài sản, đại lý bảo hiểm, xổ số, đa cấp, nội dung số', 5, 4],
  ['Hoạt động kinh doanh khác', 2, 0.5],
];

module.exports = { TT133, REGIMES, MAP, CP_GROUPS, DEFAULT_LINES };
