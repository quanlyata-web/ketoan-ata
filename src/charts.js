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

// ===== Hệ thống tài khoản theo Phụ lục I Thông tư 200/2014/TT-BTC =====
// (hết hiệu lực từ 01/01/2026 – chỉ dùng cho dữ liệu năm 2025 trở về trước)
const TT200 = [
  ['111','Tiền mặt',null,'D'],['1111','Tiền Việt Nam','111','D'],['1112','Ngoại tệ','111','D'],['1113','Vàng tiền tệ','111','D'],
  ['112','Tiền gửi ngân hàng',null,'D'],['1121','Tiền Việt Nam','112','D'],['1122','Ngoại tệ','112','D'],['1123','Vàng tiền tệ','112','D'],
  ['113','Tiền đang chuyển',null,'D'],['1131','Tiền Việt Nam','113','D'],['1132','Ngoại tệ','113','D'],
  ['121','Chứng khoán kinh doanh',null,'D'],['1211','Cổ phiếu','121','D'],['1212','Trái phiếu','121','D'],['1218','Chứng khoán và công cụ tài chính khác','121','D'],
  ['128','Đầu tư nắm giữ đến ngày đáo hạn',null,'D'],['1281','Tiền gửi có kỳ hạn','128','D'],['1282','Trái phiếu','128','D'],['1283','Cho vay','128','D'],['1288','Các khoản đầu tư khác nắm giữ đến ngày đáo hạn','128','D'],
  ['131','Phải thu của khách hàng',null,'L'],
  ['133','Thuế GTGT được khấu trừ',null,'D'],['1331','Thuế GTGT được khấu trừ của hàng hóa, dịch vụ','133','D'],['1332','Thuế GTGT được khấu trừ của TSCĐ','133','D'],
  ['136','Phải thu nội bộ',null,'D'],['1361','Vốn kinh doanh ở đơn vị trực thuộc','136','D'],['1362','Phải thu nội bộ về chênh lệch tỷ giá','136','D'],['1363','Phải thu nội bộ về chi phí đi vay đủ điều kiện được vốn hoá','136','D'],['1368','Phải thu nội bộ khác','136','D'],
  ['138','Phải thu khác',null,'L'],['1381','Tài sản thiếu chờ xử lý','138','D'],['1385','Phải thu về cổ phần hoá','138','D'],['1388','Phải thu khác','138','L'],
  ['141','Tạm ứng',null,'D'],
  ['151','Hàng mua đang đi đường',null,'D'],['152','Nguyên liệu, vật liệu',null,'D'],['153','Công cụ, dụng cụ',null,'D'],
  ['154','Chi phí sản xuất, kinh doanh dở dang',null,'D'],['155','Thành phẩm',null,'D'],['156','Hàng hóa',null,'D'],['157','Hàng gửi đi bán',null,'D'],['158','Hàng hoá kho bảo thuế',null,'D'],
  ['161','Chi sự nghiệp',null,'D'],['1611','Chi sự nghiệp năm trước','161','D'],['1612','Chi sự nghiệp năm nay','161','D'],
  ['171','Giao dịch mua, bán lại trái phiếu Chính phủ',null,'L'],
  ['211','Tài sản cố định hữu hình',null,'D'],['2111','Nhà cửa, vật kiến trúc','211','D'],['2112','Máy móc, thiết bị','211','D'],['2113','Phương tiện vận tải, truyền dẫn','211','D'],['2114','Thiết bị, dụng cụ quản lý','211','D'],['2115','Cây lâu năm, súc vật làm việc và cho sản phẩm','211','D'],['2118','TSCĐ khác','211','D'],
  ['212','Tài sản cố định thuê tài chính',null,'D'],['2121','TSCĐ hữu hình thuê tài chính','212','D'],['2122','TSCĐ vô hình thuê tài chính','212','D'],
  ['213','Tài sản cố định vô hình',null,'D'],['2131','Quyền sử dụng đất','213','D'],['2132','Quyền phát hành','213','D'],['2133','Bản quyền, bằng sáng chế','213','D'],['2134','Nhãn hiệu, tên thương mại','213','D'],['2135','Chương trình phần mềm','213','D'],['2136','Giấy phép và giấy phép nhượng quyền','213','D'],['2138','TSCĐ vô hình khác','213','D'],
  ['214','Hao mòn tài sản cố định',null,'C'],['2141','Hao mòn TSCĐ hữu hình','214','C'],['2142','Hao mòn TSCĐ thuê tài chính','214','C'],['2143','Hao mòn TSCĐ vô hình','214','C'],['2147','Hao mòn bất động sản đầu tư','214','C'],
  ['217','Bất động sản đầu tư',null,'D'],['221','Đầu tư vào công ty con',null,'D'],['222','Đầu tư vào công ty liên doanh, liên kết',null,'D'],
  ['228','Đầu tư khác',null,'D'],['2281','Đầu tư góp vốn vào đơn vị khác','228','D'],['2288','Đầu tư khác','228','D'],
  ['229','Dự phòng tổn thất tài sản',null,'C'],['2291','Dự phòng giảm giá chứng khoán kinh doanh','229','C'],['2292','Dự phòng tổn thất đầu tư vào đơn vị khác','229','C'],['2293','Dự phòng phải thu khó đòi','229','C'],['2294','Dự phòng giảm giá hàng tồn kho','229','C'],
  ['241','Xây dựng cơ bản dở dang',null,'D'],['2411','Mua sắm TSCĐ','241','D'],['2412','Xây dựng cơ bản','241','D'],['2413','Sửa chữa lớn TSCĐ','241','D'],
  ['242','Chi phí trả trước',null,'D'],['243','Tài sản thuế thu nhập hoãn lại',null,'D'],['244','Cầm cố, thế chấp, ký quỹ, ký cược',null,'D'],
  ['331','Phải trả cho người bán',null,'L'],
  ['333','Thuế và các khoản phải nộp Nhà nước',null,'L'],
  ['3331','Thuế giá trị gia tăng phải nộp','333','C'],['33311','Thuế GTGT đầu ra','3331','C'],['33312','Thuế GTGT hàng nhập khẩu','3331','C'],
  ['3332','Thuế tiêu thụ đặc biệt','333','C'],['3333','Thuế xuất, nhập khẩu','333','C'],['3334','Thuế thu nhập doanh nghiệp','333','L'],
  ['3335','Thuế thu nhập cá nhân','333','C'],['3336','Thuế tài nguyên','333','C'],['3337','Thuế nhà đất, tiền thuê đất','333','C'],
  ['3338','Thuế bảo vệ môi trường và các loại thuế khác','333','C'],['33381','Thuế bảo vệ môi trường','3338','C'],['33382','Các loại thuế khác','3338','C'],
  ['3339','Phí, lệ phí và các khoản phải nộp khác','333','C'],
  ['334','Phải trả người lao động',null,'L'],['3341','Phải trả công nhân viên','334','L'],['3348','Phải trả người lao động khác','334','L'],
  ['335','Chi phí phải trả',null,'C'],
  ['336','Phải trả nội bộ',null,'C'],['3361','Phải trả nội bộ về vốn kinh doanh','336','C'],['3362','Phải trả nội bộ về chênh lệch tỷ giá','336','C'],['3363','Phải trả nội bộ về chi phí đi vay đủ điều kiện được vốn hoá','336','C'],['3368','Phải trả nội bộ khác','336','C'],
  ['337','Thanh toán theo tiến độ kế hoạch hợp đồng xây dựng',null,'L'],
  ['338','Phải trả, phải nộp khác',null,'L'],['3381','Tài sản thừa chờ giải quyết','338','C'],['3382','Kinh phí công đoàn','338','C'],['3383','Bảo hiểm xã hội','338','C'],['3384','Bảo hiểm y tế','338','C'],['3385','Phải trả về cổ phần hoá','338','C'],['3386','Bảo hiểm thất nghiệp','338','C'],['3387','Doanh thu chưa thực hiện','338','C'],['3388','Phải trả, phải nộp khác','338','L'],
  ['341','Vay và nợ thuê tài chính',null,'C'],['3411','Các khoản đi vay','341','C'],['3412','Nợ thuê tài chính','341','C'],
  ['343','Trái phiếu phát hành',null,'C'],['3431','Trái phiếu thường','343','C'],['3432','Trái phiếu chuyển đổi','343','C'],
  ['344','Nhận ký quỹ, ký cược',null,'C'],['347','Thuế thu nhập hoãn lại phải trả',null,'C'],
  ['352','Dự phòng phải trả',null,'C'],['3521','Dự phòng bảo hành sản phẩm hàng hóa','352','C'],['3522','Dự phòng bảo hành công trình xây dựng','352','C'],['3523','Dự phòng tái cơ cấu doanh nghiệp','352','C'],['3524','Dự phòng phải trả khác','352','C'],
  ['353','Quỹ khen thưởng phúc lợi',null,'C'],['3531','Quỹ khen thưởng','353','C'],['3532','Quỹ phúc lợi','353','C'],['3533','Quỹ phúc lợi đã hình thành TSCĐ','353','C'],['3534','Quỹ thưởng ban quản lý điều hành công ty','353','C'],
  ['356','Quỹ phát triển khoa học và công nghệ',null,'C'],['3561','Quỹ phát triển khoa học và công nghệ','356','C'],['3562','Quỹ phát triển KH&CN đã hình thành TSCĐ','356','C'],
  ['357','Quỹ bình ổn giá',null,'C'],
  ['411','Vốn đầu tư của chủ sở hữu',null,'C'],['4111','Vốn góp của chủ sở hữu','411','C'],['4112','Thặng dư vốn cổ phần','411','C'],['4113','Quyền chọn chuyển đổi trái phiếu','411','C'],['4118','Vốn khác','411','C'],
  ['412','Chênh lệch đánh giá lại tài sản',null,'L'],['413','Chênh lệch tỷ giá hối đoái',null,'L'],['414','Quỹ đầu tư phát triển',null,'C'],
  ['417','Quỹ hỗ trợ sắp xếp doanh nghiệp',null,'C'],['418','Các quỹ khác thuộc vốn chủ sở hữu',null,'C'],['419','Cổ phiếu quỹ',null,'D'],
  ['421','Lợi nhuận sau thuế chưa phân phối',null,'L'],['4211','Lợi nhuận sau thuế chưa phân phối năm trước','421','L'],['4212','Lợi nhuận sau thuế chưa phân phối năm nay','421','L'],
  ['441','Nguồn vốn đầu tư xây dựng cơ bản',null,'C'],
  ['461','Nguồn kinh phí sự nghiệp',null,'C'],['4611','Nguồn kinh phí sự nghiệp năm trước','461','C'],['4612','Nguồn kinh phí sự nghiệp năm nay','461','C'],
  ['466','Nguồn kinh phí đã hình thành TSCĐ',null,'C'],
  ['511','Doanh thu bán hàng và cung cấp dịch vụ',null,'C'],['5111','Doanh thu bán hàng hóa','511','C'],['5112','Doanh thu bán các thành phẩm','511','C'],['5113','Doanh thu cung cấp dịch vụ','511','C'],['5114','Doanh thu trợ cấp, trợ giá','511','C'],['5117','Doanh thu kinh doanh bất động sản đầu tư','511','C'],['5118','Doanh thu khác','511','C'],
  ['515','Doanh thu hoạt động tài chính',null,'C'],
  ['521','Các khoản giảm trừ doanh thu',null,'D'],['5211','Chiết khấu thương mại','521','D'],['5212','Hàng bán bị trả lại','521','D'],['5213','Giảm giá hàng bán','521','D'],
  ['611','Mua hàng',null,'D'],['6111','Mua nguyên liệu, vật liệu','611','D'],['6112','Mua hàng hóa','611','D'],
  ['621','Chi phí nguyên liệu, vật liệu trực tiếp',null,'D'],['622','Chi phí nhân công trực tiếp',null,'D'],
  ['623','Chi phí sử dụng máy thi công',null,'D'],['6231','Chi phí nhân công','623','D'],['6232','Chi phí nguyên, vật liệu','623','D'],['6233','Chi phí dụng cụ sản xuất','623','D'],['6234','Chi phí khấu hao máy thi công','623','D'],['6237','Chi phí dịch vụ mua ngoài','623','D'],['6238','Chi phí bằng tiền khác','623','D'],
  ['627','Chi phí sản xuất chung',null,'D'],['6271','Chi phí nhân viên phân xưởng','627','D'],['6272','Chi phí nguyên, vật liệu','627','D'],['6273','Chi phí dụng cụ sản xuất','627','D'],['6274','Chi phí khấu hao TSCĐ','627','D'],['6277','Chi phí dịch vụ mua ngoài','627','D'],['6278','Chi phí bằng tiền khác','627','D'],
  ['631','Giá thành sản xuất',null,'D'],['632','Giá vốn hàng bán',null,'D'],['635','Chi phí tài chính',null,'D'],
  ['641','Chi phí bán hàng',null,'D'],['6411','Chi phí nhân viên','641','D'],['6412','Chi phí nguyên vật liệu, bao bì','641','D'],['6413','Chi phí dụng cụ, đồ dùng','641','D'],['6414','Chi phí khấu hao TSCĐ','641','D'],['6415','Chi phí bảo hành','641','D'],['6417','Chi phí dịch vụ mua ngoài','641','D'],['6418','Chi phí bằng tiền khác','641','D'],
  ['642','Chi phí quản lý doanh nghiệp',null,'D'],['6421','Chi phí nhân viên quản lý','642','D'],['6422','Chi phí vật liệu quản lý','642','D'],['6423','Chi phí đồ dùng văn phòng','642','D'],['6424','Chi phí khấu hao TSCĐ','642','D'],['6425','Thuế, phí và lệ phí','642','D'],['6426','Chi phí dự phòng','642','D'],['6427','Chi phí dịch vụ mua ngoài','642','D'],['6428','Chi phí bằng tiền khác','642','D'],
  ['711','Thu nhập khác',null,'C'],['811','Chi phí khác',null,'D'],
  ['821','Chi phí thuế thu nhập doanh nghiệp',null,'D'],['8211','Chi phí thuế TNDN hiện hành','821','D'],['8212','Chi phí thuế TNDN hoãn lại','821','D'],
  ['911','Xác định kết quả kinh doanh',null,'L'],
];

// ===== Hệ thống tài khoản theo Phụ lục II Thông tư 99/2025/TT-BTC (hiệu lực 01/01/2026, thay thế TT200) =====
const TT99_DROP = new Set(['1385','3524','161','1611','1612','3385','417','441','461','4611','4612','466','611','6111','6112','631','8211']);
const TT99_RENAME = {
  '112': 'Tiền gửi không kỳ hạn', '138': 'Phải thu khác', '211': 'Tài sản cố định hữu hình', '242': 'Chi phí chờ phân bổ', '244': 'Ký quỹ, ký cược',
  '228': 'Đầu tư khác', '3387': 'Doanh thu chờ phân bổ', '4112': 'Thặng dư vốn', '418': 'Các quỹ khác thuộc vốn chủ sở hữu',
};
const TT99_ADD = [
  ['1383','Thuế tiêu thụ đặc biệt của hàng nhập khẩu','138','D'],
  ['215','Tài sản sinh học',null,'D'],['2151','Súc vật nuôi cho sản phẩm định kỳ','215','D'],['21511','Súc vật nuôi chưa trưởng thành','2151','D'],['21512','Súc vật nuôi đã trưởng thành','2151','D'],
  ['215121','Nguyên giá','21512','D'],['215122','Khấu hao lũy kế','21512','C'],['2152','Súc vật nuôi lấy sản phẩm một lần','215','D'],['2153','Cây trồng theo mùa vụ hoặc lấy sản phẩm một lần','215','D'],
  ['2295','Dự phòng tổn thất tài sản sinh học','229','C'],['2414','Nâng cấp, cải tạo TSCĐ','241','D'],
  ['332','Phải trả cổ tức, lợi nhuận',null,'C'],['3525','Dự phòng phải trả khác','352','C'],
  ['41111','Cổ phiếu phổ thông có quyền biểu quyết','4111','C'],['41112','Cổ phiếu ưu đãi','4111','C'],
  ['8211','Chi phí thuế TNDN hiện hành','821','D'],['82111','Chi phí thuế TNDN hiện hành (không bao gồm thuế TNDN bổ sung)','8211','D'],['82112','Chi phí thuế TNDN bổ sung theo quy định về thuế tối thiểu toàn cầu','8211','D'],
];
const TT99 = TT200.filter(a => !TT99_DROP.has(a[0])).map(a => TT99_RENAME[a[0]] ? [a[0], TT99_RENAME[a[0]], a[2], a[3]] : a)
  .concat(TT99_ADD).sort((a, b) => a[0].localeCompare(b[0]));

// ===== Hệ thống tài khoản theo Phụ lục II Thông tư 24/2024/TT-BTC (HCSN, hiệu lực 01/01/2025, thay TT 107/2017) =====
// Loại 0: tài khoản ngoài bảng – ghi đơn (chỉ ghi Nợ hoặc chỉ ghi Có)
const TT24 = [
  ['111','Tiền mặt',null,'D'],['1111','Tiền Việt Nam','111','D'],['1112','Ngoại tệ','111','D'],
  ['112','Tiền gửi Ngân hàng, Kho bạc',null,'D'],['1121','Tiền Việt Nam','112','D'],['1122','Ngoại tệ','112','D'],
  ['113','Tiền đang chuyển',null,'D'],
  ['121','Đầu tư tài chính',null,'D'],['1211','Đầu tư nắm giữ đến ngày đáo hạn','121','D'],['1212','Đầu tư góp vốn vào đơn vị khác','121','D'],['1218','Đầu tư khác','121','D'],
  ['131','Phải thu khách hàng',null,'L'],
  ['133','Thuế GTGT được khấu trừ',null,'D'],['1331','Thuế GTGT được khấu trừ của hàng hóa, dịch vụ','133','D'],['1332','Thuế GTGT được khấu trừ của TSCĐ','133','D'],
  ['135','Phải thu kinh phí được cấp',null,'L'],['1351','Phải thu từ ngân sách nhà nước','135','L'],['1352','Phải thu từ nhà tài trợ','135','L'],['1353','Phải thu từ đơn vị kế toán cấp trên','135','L'],
  ['136','Phải thu nội bộ đơn vị kế toán',null,'D'],
  ['137','Phải thu nhận ủy quyền, ủy thác chi trả',null,'D'],['1371','Phải thu kinh phí ủy quyền từ ngân sách nhà nước','137','D'],['1378','Phải thu ủy thác, ủy quyền từ đối tượng khác','137','D'],
  ['138','Phải thu khác',null,'L'],['1381','Tài sản thiếu chờ xử lý','138','D'],['1382','Chi hoạt động liên doanh, liên kết chờ phân bổ','138','D'],['1383','Phải thu phí, lệ phí','138','D'],['1384','Phải thu bán hàng dự trữ quốc gia','138','D'],['1385','Phải thu tiền lãi','138','D'],['1388','Phải thu khác','138','L'],
  ['141','Tạm ứng',null,'D'],['1411','Tạm ứng với người lao động','141','D'],['1412','Tạm ứng với đầu mối chi tiêu','141','D'],
  ['151','Hàng mua đang đi đường',null,'D'],['152','Nguyên liệu, vật liệu',null,'D'],['153','Công cụ, dụng cụ',null,'D'],
  ['154','Chi phí sản xuất kinh doanh, dịch vụ dở dang',null,'D'],['155','Sản phẩm',null,'D'],['156','Hàng hóa',null,'D'],
  ['172','Hàng dự trữ quốc gia',null,'D'],['1721','Hàng dự trữ quốc gia đang đi đường','172','D'],['1722','Hàng dự trữ quốc gia trực tiếp bảo quản','172','D'],['1723','Hàng dự trữ quốc gia thuê bảo quản','172','D'],['1724','Hàng dự trữ quốc gia tạm xuất','172','D'],
  ['211','Tài sản cố định của đơn vị',null,'D'],['2111','Tài sản cố định hữu hình','211','D'],['2113','Tài sản cố định vô hình','211','D'],
  ['212','Tài sản kết cấu hạ tầng đơn vị trực tiếp khai thác, sử dụng',null,'D'],['2121','Tài sản cố định hữu hình','212','D'],['2123','Tài sản cố định vô hình','212','D'],
  ['214','Khấu hao và hao mòn lũy kế tài sản cố định của đơn vị',null,'C'],['2141','Khấu hao và hao mòn lũy kế TSCĐ hữu hình','214','C'],['2143','Khấu hao và hao mòn lũy kế TSCĐ vô hình','214','C'],
  ['215','Hao mòn lũy kế tài sản kết cấu hạ tầng đơn vị trực tiếp khai thác, sử dụng',null,'C'],['2151','Hao mòn lũy kế TSCĐ hữu hình','215','C'],['2153','Hao mòn lũy kế TSCĐ vô hình','215','C'],
  ['229','Dự phòng tổn thất tài sản',null,'C'],['2291','Dự phòng giảm giá hàng tồn kho','229','C'],['2292','Dự phòng phải thu khó đòi','229','C'],['2293','Dự phòng tổn thất đầu tư','229','C'],
  ['241','Mua sắm, đầu tư xây dựng dở dang',null,'D'],['2411','Mua sắm tài sản cố định','241','D'],['2412','Đầu tư xây dựng dở dang','241','D'],['24121','Chi phí đầu tư xây dựng','2412','D'],['24122','Chi phí đầu tư xây dựng chờ phê duyệt quyết toán','2412','D'],['2413','Nâng cấp tài sản cố định','241','D'],
  ['242','Chi phí trả trước',null,'D'],['248','Đặt cọc, ký quỹ, ký cược',null,'D'],
  ['331','Phải trả cho người bán',null,'L'],
  ['332','Các khoản phải nộp theo lương',null,'C'],['3321','Bảo hiểm xã hội','332','C'],['3322','Bảo hiểm y tế','332','C'],['3323','Bảo hiểm thất nghiệp','332','C'],['3324','Kinh phí công đoàn','332','C'],
  ['333','Các khoản phải nộp nhà nước',null,'L'],['3331','Thuế GTGT phải nộp','333','C'],['33311','Thuế GTGT đầu ra','3331','C'],['33312','Thuế GTGT hàng nhập khẩu','3331','C'],
  ['3332','Phí, lệ phí','333','C'],['3334','Thuế thu nhập doanh nghiệp','333','L'],['3335','Thuế thu nhập cá nhân','333','C'],['3337','Thuế khác','333','C'],['3338','Các khoản phải nộp nhà nước khác','333','C'],
  ['334','Phải trả người lao động',null,'L'],['336','Phải trả nội bộ đơn vị kế toán',null,'C'],
  ['338','Phải trả khác',null,'L'],['3381','Tài sản thừa chờ xử lý','338','C'],['3382','Thu hoạt động liên doanh, liên kết chờ phân bổ','338','C'],['3383','Thu phí, lệ phí','338','C'],['3387','Doanh thu nhận trước','338','C'],['3388','Phải trả khác','338','L'],
  ['341','Phải trả nợ vay',null,'C'],['348','Nhận đặt cọc, ký quỹ, ký cược',null,'C'],['352','Dự phòng phải trả',null,'C'],
  ['353','Các quỹ phải trả',null,'C'],['3531','Quỹ bổ sung thu nhập','353','C'],['3532','Quỹ khen thưởng','353','C'],['3533','Quỹ phúc lợi','353','C'],['35331','Quỹ phúc lợi','3533','C'],['35332','Quỹ phúc lợi hình thành tài sản','3533','C'],['3534','Quỹ dự phòng ổn định thu nhập','353','C'],['3538','Các quỹ phải trả khác','353','C'],
  ['356','Kinh phí điều hòa tập trung',null,'C'],['372','Kinh phí dự trữ quốc gia',null,'C'],
  ['411','Vốn góp',null,'C'],['413','Chênh lệch tỷ giá hối đoái',null,'L'],['421','Thặng dư (thâm hụt) lũy kế',null,'L'],
  ['431','Các quỹ thuộc đơn vị',null,'C'],['4311','Quỹ phát triển hoạt động sự nghiệp','431','C'],['4318','Quỹ khác thuộc đơn vị','431','C'],
  ['468','Nguồn kinh phí mang sang năm sau',null,'C'],['4681','Kinh phí cải cách tiền lương','468','C'],['4688','Kinh phí khác','468','C'],
  ['511','Doanh thu từ kinh phí NSNN cấp',null,'C'],['512','Doanh thu từ nhà tài trợ nước ngoài',null,'C'],['5121','Doanh thu viện trợ nước ngoài','512','C'],['5122','Doanh thu vay nợ nước ngoài','512','C'],
  ['514','Doanh thu từ phí được khấu trừ, để lại',null,'C'],['515','Doanh thu tài chính',null,'C'],['518','Doanh thu từ hoạt động nghiệp vụ',null,'C'],
  ['531','Doanh thu từ hoạt động sản xuất kinh doanh, dịch vụ',null,'C'],['5311','Doanh thu do đơn vị trực tiếp thu','531','C'],['5312','Doanh thu kinh phí cung cấp dịch vụ sự nghiệp công từ NSNN','531','C'],
  ['611','Chi phí hoạt động không giao tự chủ',null,'D'],['6111','Chi phí tiền lương, tiền công và chi phí khác cho người lao động','611','D'],['6112','Chi phí vật tư và dịch vụ đã sử dụng','611','D'],['6113','Chi phí hao mòn tài sản cố định','611','D'],['6118','Chi phí khác của hoạt động không giao tự chủ','611','D'],
  ['612','Chi phí hoạt động giao tự chủ',null,'D'],['6121','Chi phí tiền lương, tiền công và chi phí khác cho người lao động','612','D'],['6122','Chi phí vật tư và dịch vụ đã sử dụng','612','D'],['6123','Chi phí hao mòn tài sản cố định','612','D'],['6128','Chi phí khác của hoạt động giao tự chủ','612','D'],
  ['615','Chi phí tài chính',null,'D'],['632','Giá vốn hàng bán',null,'D'],['641','Chi phí bán hàng',null,'D'],
  ['642','Chi phí quản lý hoạt động sản xuất kinh doanh, dịch vụ',null,'D'],['6421','Chi phí tiền lương, tiền công và chi phí khác cho người lao động','642','D'],['6422','Chi phí vật tư và dịch vụ đã sử dụng','642','D'],['6423','Chi phí hao mòn/khấu hao tài sản cố định','642','D'],['6428','Chi phí khác của hoạt động quản lý sản xuất kinh doanh, dịch vụ','642','D'],
  ['711','Thu nhập khác',null,'C'],['811','Chi phí khác',null,'D'],['812','Chi phí tài sản bàn giao',null,'D'],['821','Chi phí thuế thu nhập doanh nghiệp',null,'D'],
  ['911','Xác định kết quả',null,'L'],
  // Tài khoản ngoài bảng
  ['001','Tài sản đi thuê, mượn',null,'D'],['002','Tài sản nhận giữ hộ, nhận gia công',null,'D'],['003','Công cụ, dụng cụ đang sử dụng',null,'D'],['004','Ngoại tệ các loại',null,'D'],
  ['005','Lệnh chi tiền tạm ứng',null,'D'],['0051','Năm trước','005','D'],['00511','Kinh phí hoạt động','0051','D'],['00513','Kinh phí chi đầu tư','0051','D'],['00514','Kinh phí chi dự trữ quốc gia','0051','D'],
  ['0052','Năm nay','005','D'],['00521','Kinh phí hoạt động','0052','D'],['00523','Kinh phí chi đầu tư','0052','D'],['00524','Kinh phí chi dự trữ quốc gia','0052','D'],
  ['006','Dự toán vay nợ nước ngoài',null,'D'],['0061','Năm trước','006','D'],['0062','Năm nay','006','D'],
  ['007','Dự toán viện trợ không hoàn lại',null,'D'],['0071','Năm trước','007','D'],['0072','Năm nay','007','D'],
  ['008','Dự toán chi hoạt động',null,'D'],['0081','Năm trước','008','D'],
  ['00811','Dự toán không giao tự chủ','0081','D'],['008111','Tạm ứng','00811','D'],['008112','Thực chi','00811','D'],
  ['00812','Dự toán giao tự chủ','0081','D'],['008121','Tạm ứng','00812','D'],['008122','Thực chi','00812','D'],
  ['0082','Năm nay','008','D'],
  ['00821','Dự toán không giao tự chủ','0082','D'],['008211','Tạm ứng','00821','D'],['008212','Thực chi','00821','D'],
  ['00822','Dự toán giao tự chủ','0082','D'],['008221','Tạm ứng','00822','D'],['008222','Thực chi','00822','D'],
  ['009','Dự toán chi đầu tư',null,'D'],['0091','Năm trước','009','D'],['00911','Tạm ứng','0091','D'],['00912','Thực chi','0091','D'],
  ['0092','Năm nay','009','D'],['00921','Tạm ứng','0092','D'],['00922','Thực chi','0092','D'],['0093','Năm sau','009','D'],['00931','Tạm ứng','0093','D'],['00932','Thực chi','0093','D'],
  ['010','Dự toán chi dự trữ quốc gia',null,'D'],['0101','Năm trước','010','D'],['01011','Tạm ứng','0101','D'],['01012','Thực chi','0101','D'],['0102','Năm nay','010','D'],['01021','Tạm ứng','0102','D'],['01022','Thực chi','0102','D'],
  ['011','Kinh phí ngân sách cấp bằng tiền',null,'D'],['0111','Năm trước','011','D'],['01111','Kinh phí hoạt động không giao tự chủ','0111','D'],['01112','Kinh phí hoạt động giao tự chủ','0111','D'],['01113','Kinh phí chi đầu tư','0111','D'],['01114','Kinh phí chi dự trữ quốc gia','0111','D'],
  ['0112','Năm nay','011','D'],['01121','Kinh phí hoạt động không giao tự chủ','0112','D'],['01122','Kinh phí hoạt động giao tự chủ','0112','D'],['01123','Kinh phí chi đầu tư','0112','D'],['01124','Kinh phí chi dự trữ quốc gia','0112','D'],
  ['0113','Năm sau','011','D'],['01133','Kinh phí chi đầu tư','0113','D'],
  ['012','Phí được khấu trừ, để lại',null,'D'],['0121','Năm trước','012','D'],['0122','Năm nay','012','D'],
  ['013','Kinh phí hoạt động nghiệp vụ',null,'D'],['0131','Năm trước','013','D'],['0132','Năm nay','013','D'],
];

const REGIMES = {
  TT58:  { name: 'TT 58/2026/TT-BTC – DN siêu nhỏ', chart: TT133, ready: true, accounts_visible: false },
  HKD:   { name: 'TT 152/2025/TT-BTC – Hộ kinh doanh, cá nhân kinh doanh', chart: TT133, ready: true, accounts_visible: false },
  TT133: { name: 'TT 133/2016/TT-BTC – DN nhỏ và vừa', chart: TT133, ready: true, accounts_visible: true },
  TT99:  { name: 'TT 99/2025/TT-BTC – Chế độ kế toán DN', chart: TT99, ready: true, accounts_visible: true },
  TT200: { name: 'TT 200/2014/TT-BTC – hết hiệu lực từ 01/01/2026 (chỉ dữ liệu năm 2025 trở về trước)', chart: TT200, ready: true, accounts_visible: true, max_date: '2025-12-31' },
  TT24:  { name: 'TT 24/2024/TT-BTC – Hành chính, sự nghiệp', chart: TT24, ready: true, accounts_visible: true },
};

// Tài khoản mặc định theo nghiệp vụ (dùng cho cả TT58 ẩn và TT133)
const MAP = {
  cash: '1111', bank: '1121', ar: '131', ap: '331', vat_in: '1331', vat_out: '33311', cit: '3334', pit: '3335',
  other_tax: '33382', fee: '3339', salary: '334', ins: '3383', advance: '141', loan: '3411',
  dep_exp: '6422', capital: '4111', retained: '4212', funds: '418', fixed: '2111', dep: '2141', prepaid: '242', wip: '154',
  rev_goods: '5111', rev_fg: '5112', rev_service: '5113', fin_rev: '515', other_inc: '711',
  cogs: '632', fin_exp: '635', sell_exp: '6421', admin_exp: '6422', other_exp: '811', cit_exp: '821',
  other_recv: '1388', other_pay: '3388',
  stock: { HH: '156', VL: '152', DC: '153', TP: '155' },
};

// TK mặc định riêng theo chế độ: TT99/TT200 tách 641 (bán hàng) và 642 (quản lý DN) có TK cấp 2 theo yếu tố chi phí
const MAP_OVERRIDE = {
  TT99: { sell_exp: '6418', admin_exp: '6428', svc_exp: '6427', dep_exp: '6424' },
  TT200: { sell_exp: '6418', admin_exp: '6428', svc_exp: '6427', dep_exp: '6424' },
  TT24: { dep_exp: '6123', ins: '3321', loan: '341', capital: '411', retained: '421', funds: '4311', other_tax: '3337', fee: '3332', prepaid: '242',
    rev_goods: '5311', rev_fg: '5311', rev_service: '5311', rev_other: '5311', fin_exp: '615', sell_exp: '641', admin_exp: '6122', svc_exp: '6122', advance: '1411' },
};
const mapFor = regime => ({ ...MAP, svc_exp: MAP.admin_exp, rev_other: '5118', ...(MAP_OVERRIDE[regime] || {}) });

// Nhóm chi phí theo mẫu S2b-DNSN (TT58/2026)
const CP_GROUPS = {
  a: 'Chi phí nguyên liệu, vật liệu, hàng hóa',
  b: 'Chi phí tiền lương, tiền công, bảo hiểm',
  c: 'Chi phí khấu hao TSCĐ',
  d: 'Chi phí dịch vụ mua ngoài',
  'đ': 'Chi phí lãi tiền vay',
  e: 'Chi phí khác',
};
// Nhóm chi phí chi tiết do người dùng tự thêm (bảng cp_subgroups): mã lưu dạng "<nhóm S2b>.<id>", vd "e.5".
// Sổ S2b, BCTC... luôn cộng vào nhóm gốc (phần trước dấu chấm).
const cpBase = k => (k ? String(k).split('.')[0] : k);

// Ngành nghề mặc định: tỷ lệ % GTGT (Luật Thuế GTGT 2024) và % TNDN (Điều 11 Luật Thuế TNDN 2025, Điều 12 NĐ 320/2025/NĐ-CP – DN doanh thu ≤ 3 tỷ)
const DEFAULT_LINES = [
  ['Phân phối, cung cấp hàng hóa', 1, 0.3],
  ['Dịch vụ, xây dựng không bao thầu NVL', 5, 1.5],
  ['Sản xuất, vận tải, dịch vụ gắn với hàng hóa, xây dựng có bao thầu NVL', 3, 1.2],
  ['Cho thuê tài sản, đại lý bảo hiểm, xổ số, đa cấp, nội dung số', 5, 4],
  ['Hoạt động kinh doanh khác', 2, 0.5],
];

// Hộ kinh doanh: tỷ lệ % GTGT và % TNCN tính trên doanh thu theo ngành (Phụ lục I Thông tư 40/2021/TT-BTC).
// Từ kỳ tính thuế 2026 áp dụng Luật Thuế TNCN số 109/2025/QH15: kiểm tra lại tỷ lệ theo văn bản hướng dẫn mới khi có thay đổi.
const HKD_LINES = [
  ['Phân phối, cung cấp hàng hóa', 1, 0.5],
  ['Dịch vụ, xây dựng không bao thầu NVL', 5, 2],
  ['Sản xuất, vận tải, dịch vụ gắn với hàng hóa, xây dựng có bao thầu NVL', 3, 1.5],
  ['Cho thuê tài sản', 5, 5],
  ['Hoạt động kinh doanh khác', 2, 1],
];
// Chế độ không dùng tài khoản trên giao diện (phần mềm hạch toán ẩn theo hệ thống TK TT133)
const SIMPLE = ['TT58', 'HKD'];
const isSimple = r => SIMPLE.includes(typeof r === 'string' ? r : r?.regime);

module.exports = { TT133, TT200, TT99, TT24, REGIMES, MAP, mapFor, CP_GROUPS, cpBase, DEFAULT_LINES, HKD_LINES, SIMPLE, isSimple };
