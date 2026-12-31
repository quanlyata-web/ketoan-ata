'use strict';
/* Nội dung hướng dẫn sử dụng phần mềm Kế toán ATA.
   Mỗi bài: id, nhóm, tiêu đề, link màn hình (hash), từ khóa tìm kiếm, các bước.
   Khi thêm tính năng mới: bổ sung / sửa bài ở đây; trợ lý AI và ô tìm kiếm dùng chung nội dung này. */

const ARTICLES = [
  // ---------- Bắt đầu ----------
  { id: 'dangnhap', group: 'Bắt đầu', title: 'Đăng nhập, đăng ký tài khoản, quên mật khẩu', link: '/password',
    keys: 'đăng nhập đăng ký tài khoản quên mật khẩu chờ duyệt khóa sai mật khẩu remote desktop',
    body: `- Nhân viên mới: ở trang đăng nhập bấm "Đăng ký tài khoản", nhập họ tên, tên đăng nhập (chữ không dấu, viết liền), email hoặc số điện thoại, mật khẩu (tối thiểu 8 ký tự, có cả chữ và số). Tài khoản ở trạng thái chờ duyệt cho đến khi quản lý duyệt.
- Quản lý duyệt ở menu "Duyệt tài khoản": chọn doanh nghiệp được giao và quyền, bấm "Duyệt" hoặc "Từ chối".
- Gõ sai mật khẩu 5 lần trong 15 phút thì tài khoản bị khóa tạm 15 phút. Chờ hết thời gian rồi đăng nhập lại.
- Quên mật khẩu: nhờ quản trị vào "Quản trị DN, người dùng", bấm vào người dùng, nhập mật khẩu mới ở ô "Đặt lại mật khẩu", bấm "Lưu phân quyền".
- Gõ mật khẩu qua Chrome Remote Desktop bị sai ký tự: tích "Hiện mật khẩu" để nhìn thấy ký tự đang gõ.
- Tài khoản dùng mật khẩu mặc định hoặc quá dễ đoán sẽ bị bắt đổi mật khẩu trước khi dùng.` },
  { id: 'baomat2lop', group: 'Bắt đầu', title: 'Đổi mật khẩu, bật xác thực 2 lớp (mã OTP trên điện thoại)', link: '/password',
    keys: 'đổi mật khẩu xác thực 2 lớp 2fa otp authenticator google microsoft mã dự phòng mất điện thoại',
    body: `- Vào menu "Mật khẩu, bảo mật 2 lớp". Nhập mật khẩu hiện tại, mật khẩu mới, bấm lưu.
- Bật xác thực 2 lớp: cài Google Authenticator hoặc Microsoft Authenticator trên điện thoại, nhập mật khẩu, bấm "Bật xác thực 2 lớp", quét mã QR (hoặc gõ khóa thiết lập), nhập mã 6 số, bấm "Xác nhận bật".
- Phần mềm hiện 8 mã dự phòng một lần duy nhất: in ra hoặc chép lại. Mỗi mã dùng 1 lần khi mất điện thoại (gõ vào ô mã xác thực khi đăng nhập).
- Mất cả điện thoại và mã dự phòng: nhờ quản trị vào "Quản trị DN, người dùng", mở người dùng và tích tắt 2FA để đặt lại.` },
  { id: 'chondn', group: 'Bắt đầu', title: 'Chọn doanh nghiệp đang làm việc, quyền của tài khoản', link: '/',
    keys: 'chọn doanh nghiệp chuyển công ty khách hàng quyền quản lý kế toán chỉ xem không thấy doanh nghiệp',
    body: `- Ô chọn doanh nghiệp nằm ở thanh trên cùng. Chọn DN nào thì mọi chứng từ, sổ sách, báo cáo đang xem là của DN đó.
- Bên cạnh có nhãn chế độ kế toán (TT58, TT133, TT99, HKD...), nhóm thuế, ngày khóa sổ và quyền của anh/chị trên DN đó.
- Ba quyền: "Quản lý" (sửa thông tin DN, khóa sổ, kết chuyển, xem nhật ký), "Kế toán" (lập, sửa chứng từ), "Chỉ xem" (không sửa được gì).
- Không thấy DN cần làm: anh/chị chưa được giao DN đó. Báo quản trị vào "Quản trị DN, người dùng" để phân quyền.` },
  { id: 'taodn', group: 'Bắt đầu', title: 'Tạo doanh nghiệp mới và chọn chế độ kế toán', link: '/admin',
    keys: 'tạo doanh nghiệp mới thêm doanh nghiệp mới thêm khách hàng mới cơ sở dữ liệu được tạo dn mới trùng mã số thuế chế độ kế toán tt58 tt133 tt99 tt200 tt24 hộ kinh doanh nhóm thuế khấu trừ trực tiếp ngày bắt đầu',
    body: `- Quản trị: vào "Quản trị DN, người dùng" > "Thêm doanh nghiệp".
- Nhân viên được quản trị cấp quyền "Được tạo DN mới": vào menu "Thêm doanh nghiệp mới". Người tạo tự có quyền Quản lý và là nhân viên phụ trách DN đó. Phần mềm chặn tạo trùng mã số thuế với DN đã có: nếu báo trùng, liên hệ quản trị để được giao DN. Chỉ quản trị xóa được DN.
- Nhập tên, mã số thuế, địa chỉ, người đại diện, kế toán trưởng.
- Chọn chế độ kế toán:
  - TT58/2026 cho DN siêu nhỏ (không dùng tài khoản kế toán, ghi sổ S1–S4). Chọn thêm nhóm 1–4 theo phương pháp tính thuế GTGT (tỷ lệ % hay khấu trừ) và TNDN (tỷ lệ % doanh thu hay thu nhập tính thuế).
  - TT133/2016 cho DN nhỏ và vừa. TT99/2025 thay TT200 từ 01/01/2026. TT200 chỉ dùng cho dữ liệu đến 31/12/2025. TT24/2024 cho đơn vị hành chính sự nghiệp.
  - Hộ kinh doanh theo TT152/2025: chọn nhóm hộ kinh doanh.
- Chọn phương pháp tính thuế GTGT (khấu trừ/trực tiếp), thuế suất TNDN, ngày bắt đầu hạch toán, kỳ khai GTGT, kỳ khai TNCN, nhân viên phụ trách.
- Bấm "Tạo doanh nghiệp". Sau đó khai danh mục và số dư đầu kỳ.` },
  { id: 'thongtindn', group: 'Bắt đầu', title: 'Sửa thông tin doanh nghiệp, kỳ khai thuế, nhân viên phụ trách', link: '/settings',
    keys: 'thông tin doanh nghiệp sửa mã số thuế kỳ khai thuế tháng quý nhân viên phụ trách số ngày nợ mặc định thuế suất tndn',
    body: `- Vào "Thông tin DN, khóa sổ". Người có quyền Quản lý sửa được và bấm "Lưu thông tin".
- Kỳ khai thuế GTGT, TNCN và nhân viên phụ trách dùng để phần mềm tự lập lịch hạn nộp ở "Công việc, hạn nộp".
- "Số ngày nợ mặc định" dùng tính hạn thanh toán khi hóa đơn không ghi hạn.
- Thuế suất TNDN: 15% với DN doanh thu năm không quá 3 tỷ, 17% từ trên 3 tỷ đến 50 tỷ, 20% còn lại (Điều 10 Luật Thuế TNDN số 67/2025/QH15).` },

  // ---------- Danh mục ----------
  { id: 'khachhang', group: 'Danh mục', title: 'Thêm khách hàng, nhà cung cấp', link: '/cat/partners',
    keys: 'khách hàng nhà cung cấp đối tượng thêm mới sửa xóa mã số thuế công nợ số ngày nợ',
    body: `- Vào "Danh mục" > "Khách hàng, NCC" > "+ Thêm mới". Nhập mã, tên, mã số thuế, địa chỉ; tích "Khách hàng" và/hoặc "Nhà cung cấp".
- Bấm vào một dòng để sửa hoặc xóa. Ô "Lọc nhanh" để tìm.
- Khi nhập hóa đơn điện tử, phần mềm tự thêm khách hàng, NCC mới theo mã số thuế trên hóa đơn.
- Nhập hàng loạt: bấm "Nhập từ Excel" (xem bài Nhập danh mục từ Excel).` },
  { id: 'hanghoa', group: 'Danh mục', title: 'Thêm hàng hóa, dịch vụ, kho, đơn vị tính', link: '/cat/items',
    keys: 'hàng hóa dịch vụ thành phẩm nguyên vật liệu mã hàng kho đơn vị tính giá bán thuế suất ngành nghề',
    body: `- Vào "Danh mục" > "Hàng hóa, dịch vụ" > "+ Thêm mới". Chọn loại: hàng hóa, thành phẩm, nguyên vật liệu, dịch vụ... Loại dịch vụ không theo dõi tồn kho.
- Khai đơn vị tính, giá bán, thuế suất GTGT, kho mặc định, ngành nghề (tỷ lệ thuế) để chứng từ tự điền.
- Kho: "Danh mục" > "Kho". Nếu chỉ có một kho thì để một kho mặc định.
- Ngành nghề, tỷ lệ thuế: "Danh mục" > "Ngành nghề, tỷ lệ thuế" (dùng cho DN, hộ kinh doanh nộp thuế theo tỷ lệ % doanh thu).` },
  { id: 'quytien', group: 'Danh mục', title: 'Khai quỹ tiền mặt, tài khoản ngân hàng', link: '/cat/cash_accounts',
    keys: 'quỹ tiền mặt tài khoản ngân hàng tiền gửi thêm ngân hàng số tài khoản 111 112',
    body: `- Vào "Danh mục" > "Quỹ tiền, ngân hàng" > "+ Thêm mới". Chọn loại "Tiền mặt" hoặc "Ngân hàng", nhập tên, số tài khoản.
- Phải khai tài khoản ngân hàng trước khi nhập sao kê.
- Số dư tiền đầu kỳ nhập ở "Số dư đầu kỳ" mục 1.` },
  { id: 'nhomchiphi', group: 'Danh mục', title: 'Thêm nhóm chi phí chi tiết (phí ngân hàng, xăng xe, tiếp khách...)', link: '/cat/cp_subgroups',
    keys: 'nhóm chi phí chi tiết thêm nhóm chi phí s2b phí ngân hàng xăng xe tiếp khách theo dõi chi phí trong đó',
    body: `- Vào "Danh mục" > "Nhóm chi phí" > "+ Thêm mới". Quyền Kế toán hoặc Quản lý làm được, mỗi DN có danh mục riêng.
- Chọn "Thuộc nhóm (mẫu S2b)" là 1 trong 6 nhóm chi phí theo sổ S2b-DNSN (TT 58/2026/TT-BTC), nhập tên nhóm chi tiết (ví dụ: Phí ngân hàng, Xăng xe, Tiếp khách).
- Khi lập chứng từ, chọn nhóm chi tiết ở cột "Nhóm chi phí (S2b)". Trên sổ S2b, BCTC, tờ khai số liệu vẫn cộng vào nhóm gốc; sổ S2b hiện thêm dòng "Trong đó" theo nhóm chi tiết.
- Nhóm đã dùng trên chứng từ thì không xóa, không đổi nhóm gốc được, chỉ sửa tên.` },
  { id: 'nhapexcel', group: 'Danh mục', title: 'Nhập danh mục, số dư đầu kỳ từ Excel (chuyển từ MISA)', link: '/cat/partners',
    keys: 'nhập excel import file mẫu chuyển dữ liệu misa danh mục số dư hàng loạt',
    body: `- Ở "Khách hàng, NCC", "Hàng hóa, dịch vụ" hoặc "Số dư đầu kỳ", bấm "Nhập từ Excel" / "Nhập số dư từ Excel".
- Tải "file mẫu (.xlsx)" để xem cấu trúc. Có thể dùng file danh mục xuất từ MISA. Một file có thể gồm nhiều sheet: Khách hàng – NCC, Hàng hóa – dịch vụ, Số dư đầu kỳ.
- Chọn file, phần mềm hiện bản xem trước và báo lỗi từng dòng. Sửa lỗi trong file rồi chọn lại.
- Không còn lỗi thì bấm "Ghi dữ liệu vào phần mềm". Lưu ý: nhập sheet số dư sẽ thay toàn bộ số dư đầu kỳ đang có.` },
  { id: 'taikhoan', group: 'Danh mục', title: 'Thêm tài khoản chi tiết (TT133, TT99)', link: '/accounts',
    keys: 'hệ thống tài khoản thêm tài khoản chi tiết tk cấp 2 cấp 3 mở tiểu khoản',
    body: `- Vào "Danh mục" > "Hệ thống tài khoản" (không có ở TT58 và hộ kinh doanh vì không dùng tài khoản).
- Người có quyền Quản lý nhập TK cấp trên, số hiệu TK chi tiết, tên, bấm "Thêm TK chi tiết".
- Khi đã có TK chi tiết, hạch toán phải chọn TK chi tiết (TK lá), không chọn TK tổng hợp.` },
  { id: 'sodudauky', group: 'Danh mục', title: 'Nhập số dư đầu kỳ', link: '/openings',
    keys: 'số dư đầu kỳ đầu năm tồn đầu công nợ đầu kỳ hàng tồn kho đầu kỳ chuyển sổ',
    body: `- Vào "Số dư đầu kỳ". Số dư tính tại ngày bắt đầu hạch toán của DN.
- Mục 1 Tiền: số dư từng quỹ, tài khoản ngân hàng.
- Mục 2 Công nợ: bấm "+ Dòng", chọn đối tượng, tài khoản/khoản mục, số tiền phải thu hoặc phải trả.
- Mục 3 Hàng tồn kho: chọn mặt hàng, kho, số lượng, giá trị.
- Mục 4 Khoản mục khác (vốn góp, TSCĐ, thuế, vay...).
- Bấm "Lưu số dư đầu kỳ". DN chuyển từ TT132/2018 sang TT58/2026 dùng số dư cuối năm 2026 trên sổ cũ.
- Báo cáo tình hình tài chính báo "Tổng tài sản lệch tổng nguồn vốn" thường do số dư đầu kỳ chưa cân.` },

  // ---------- Chứng từ ----------
  { id: 'hoadonban', group: 'Chứng từ', title: 'Lập hóa đơn bán ra (Hóa đơn BR)', link: '/hachtoan/BR',
    keys: 'hóa đơn bán ra doanh thu bán hàng xuất hóa đơn ghi doanh thu thu tiền ngay ghi nợ khách hàng giá vốn',
    body: `- Vào "Chứng từ" > "Hóa đơn BR" > "+ Thêm mới".
- Nhập ngày, chọn khách hàng, ô "Thanh toán": để "Ghi nợ (chưa thanh toán)" nếu khách chưa trả, hoặc chọn quỹ tiền/ngân hàng nếu thu ngay.
- Nhập số hóa đơn, ngày hóa đơn, hạn thanh toán (bỏ trống thì tự tính theo số ngày nợ).
- Từng dòng: chọn hàng hóa, dịch vụ (tự điền diễn giải, đơn giá, thuế suất), nhập số lượng, đơn giá; thành tiền và tiền thuế tự tính. Các cột TK Nợ, TK Có, đối tượng, kho tự điền theo mặc định, sửa được.
- Hàng có theo dõi kho: phần mềm tự xuất kho và tự tính giá vốn (bình quân cuối kỳ).
- Bấm "Lưu chứng từ" hoặc "Lưu và thêm mới".
- Có file XML hóa đơn: dùng "Nhập hóa đơn điện tử" nhanh hơn (xem bài riêng).` },
  { id: 'hoadonmua', group: 'Chứng từ', title: 'Lập hóa đơn mua vào (Hóa đơn MV), bảng kê không hóa đơn', link: '/hachtoan/MV',
    keys: 'hóa đơn mua vào mua hàng nhập kho chi phí thuế đầu vào khấu trừ bảng kê không có hóa đơn 01/tndn trả tiền ngay',
    body: `- Vào "Chứng từ" > "Hóa đơn MV" > "+ Thêm mới".
- Chọn nhà cung cấp, "Thanh toán" (ghi nợ hoặc trả ngay từ quỹ/ngân hàng), số và ngày hóa đơn.
- Ô "Chứng từ đầu vào": chọn "Có hóa đơn" hoặc "Bảng kê mua vào không có hóa đơn" (mua của cá nhân không có hóa đơn).
- Dòng hàng hóa có kho: phần mềm ghi nhập kho (cột Nhóm chi phí hiện "Nhập kho"). Dòng dịch vụ, chi phí: chọn TK chi phí hoặc nhóm chi phí S2b (TT58).
- Mua TSCĐ, công cụ dụng cụ, chi phí trả trước (TK 211, 213, 242...): nhập "Số tháng KH/PB", phần mềm tự ghi vào danh mục tài sản để trích khấu hao, phân bổ hằng tháng.
- Thuế GTGT đầu vào tự hạch toán khấu trừ nếu DN theo phương pháp khấu trừ.` },
  { id: 'nghiepvukhac', group: 'Chứng từ', title: 'Nghiệp vụ khác: thu, chi, chuyển tiền, bút toán tổng hợp', link: '/hachtoan/KHAC',
    keys: 'nghiệp vụ khác phiếu thu phiếu chi chuyển tiền rút tiền nộp tiền ngân hàng trả nợ thu nợ bút toán tổng hợp điều chỉnh tạm ứng lương nộp thuế',
    body: `- Vào "Chứng từ" > "Nghiệp vụ khác" > "+ Thêm mới". Dùng cho mọi nghiệp vụ không phải hóa đơn: thu tiền khách hàng, trả tiền NCC, nộp/rút tiền ngân hàng, nộp thuế, trả lương, tạm ứng, góp vốn, vay, điều chỉnh...
- Mỗi dòng nhập: diễn giải, TK Nợ, TK Có, đối tượng Nợ/Có (nếu là TK công nợ), kho Nợ/Có (nếu là TK hàng tồn kho), đối tượng THCP, số tiền.
- Ví dụ thu tiền khách bằng chuyển khoản: Nợ 1121 / Có 131, chọn khách ở "Đối tượng Có".
- Ví dụ trả tiền NCC bằng tiền mặt: Nợ 331 (chọn NCC ở "Đối tượng Nợ") / Có 1111.
- Giao dịch qua ngân hàng nhiều: dùng "Nhập sao kê ngân hàng" để tạo chứng từ hàng loạt.
- Phiếu thu, chi tiền mặt in ở "In phiếu thu, chi, nhập, xuất".` },
  { id: 'suaxoact', group: 'Chứng từ', title: 'Tìm, sửa, xóa chứng từ; đính kèm chứng từ gốc', link: '/hachtoan/BR',
    keys: 'tìm chứng từ sửa chứng từ xóa chứng từ không sửa được khóa sổ đính kèm file pdf ảnh chứng từ gốc',
    body: `- Ở danh sách chứng từ, chọn kỳ (Từ ngày, Đến ngày hoặc Kỳ nhanh), gõ số CT, tên đối tượng hoặc diễn giải vào ô "Tìm kiếm", bấm "Lọc".
- Bấm vào dòng để mở, sửa rồi "Lưu chứng từ"; bấm "Xóa" để xóa.
- Không sửa, xóa được: chứng từ nằm trong kỳ đã khóa sổ, hoặc tài khoản chỉ có quyền xem. Nhờ người Quản lý mở khóa sổ (lùi ngày khóa).
- Đính kèm: mở chứng từ đã lưu, ở khung "Chứng từ gốc đính kèm" chọn file hoặc kéo thả (PDF, ảnh, XML, Excel, Word... tối đa 10MB mỗi file). Dòng chứng từ có file hiện biểu tượng 📎.` },
  { id: 'nhaphddt', group: 'Chứng từ', title: 'Nhập hóa đơn điện tử từ file XML, Excel', link: '/nhaphd/MUA',
    keys: 'nhập hóa đơn điện tử xml zip tải từ cổng hoadondientu.gdt.gov.vn hàng loạt import hóa đơn đã nhớ trùng',
    body: `- Tải file từ cổng: đăng nhập hoadondientu.gdt.gov.vn bằng tài khoản của DN > Tra cứu > Tra cứu hóa đơn > thẻ bán ra hoặc mua vào; chọn ngày lập trong tháng; với từng mục kết quả kiểm tra (đã cấp mã, không mã, máy tính tiền) bấm Tìm kiếm > Xuất Excel. Cần chi tiết hàng hóa để theo dõi kho thì tải thêm XML từng hóa đơn (file .zip, không cần giải nén).
- Trong phần mềm: vào "Hóa đơn BR" hoặc "Hóa đơn MV", bấm "Nhập hóa đơn điện tử".
- Chọn một hoặc nhiều file XML (hoặc file .zip chứa nhiều XML) tải từ hoadondientu.gdt.gov.vn hay email người bán. Cũng nhận file Excel danh sách hóa đơn xuất từ cổng, nhưng file này chỉ có số tổng, không có chi tiết hàng: nên dùng XML khi cần theo dõi kho.
- Chọn "Thanh toán" (ghi nợ hoặc đã trả/thu bằng quỹ nào).
- Bảng 1 "Cách hạch toán từng mặt hàng": chọn mã hàng hoặc tài khoản cho từng mặt hàng. Dòng có nhãn "đã nhớ" lấy theo lần nhập trước; lựa chọn hôm nay được nhớ cho lần sau.
- Bảng 2 "Hóa đơn trong file": mỗi hóa đơn có nhãn Mới, Điều chỉnh hoặc Thay thế; hóa đơn trùng, đã hủy, đã nhập trước đó được tự bỏ qua, không ghi lại. Tích chọn hóa đơn mới rồi bấm "Ghi chứng từ cho các hóa đơn đã chọn".
- Mỗi lần tải tối đa khoảng 18MB.` },
  { id: 'saoke', group: 'Chứng từ', title: 'Nhập sao kê ngân hàng', link: '/saoke',
    keys: 'sao kê ngân hàng internet banking vietcombank acb techcombank bidv vietinbank mb sacombank excel giao dịch ngân hàng',
    body: `- Vào "Nghiệp vụ khác" > "Nhập sao kê ngân hàng". Phải khai tài khoản ngân hàng ở "Quỹ tiền, ngân hàng" trước.
- Chọn tài khoản ngân hàng, chọn file Excel (.xlsx) sao kê tải từ internet banking (Vietcombank, ACB, Techcombank, BIDV, VietinBank, MB, Sacombank...).
- Phần mềm tự nhận cột ngày, tiền ghi nợ/ghi có, nội dung; gợi ý loại giao dịch và khách hàng, NCC theo nội dung chuyển khoản; báo dòng đã có.
- Kiểm tra, sửa gợi ý từng dòng, tích chọn rồi bấm "Ghi chứng từ cho các dòng đã chọn".` },
  { id: 'ketchuyen', group: 'Chứng từ', title: 'Kết chuyển kết quả kinh doanh cuối kỳ', link: '/hachtoan/KC',
    keys: 'kết chuyển cuối kỳ 911 lãi lỗ 4212 khấu trừ thuế gtgt 133 3331 kết chuyển 154 xác định kết quả kinh doanh',
    body: `- Vào "Chứng từ" > "Kết chuyển KQKD", chọn kỳ, xem bảng kết quả kinh doanh.
- TT133, TT99, TT200: bấm "Tạo bút toán kết chuyển cho kỳ này". Phần mềm lập chứng từ khấu trừ thuế GTGT (Nợ 33311/Có 1331), kết chuyển chi phí sản xuất sang 154 theo đối tượng THCP (TT99/TT200), kết chuyển doanh thu, chi phí sang 911 và lãi/lỗ sang 4212.
- Làm sau khi đã hạch toán đủ chứng từ, trích khấu hao, lương; trước khi khóa sổ. Làm lại thì xóa bút toán kết chuyển cũ trong danh sách rồi tạo lại.
- TT58 và hộ kinh doanh: không có tài khoản nên không cần kết chuyển; phần mềm tự xác định kết quả trên sổ S2b-DNSN, B02-DNSN.` },

  // ---------- Tài sản, lương ----------
  { id: 'taisan', group: 'Tài sản, lương', title: 'Khai TSCĐ, công cụ dụng cụ, chi phí trả trước', link: '/cat/assets',
    keys: 'tài sản cố định tscđ công cụ dụng cụ ccdc chi phí trả trước 242 nguyên giá thời gian khấu hao phân bổ ghi tăng',
    body: `- Vào "Tài sản" > "TSCĐ, CCDC, CP trả trước" > "+ Thêm mới": chọn loại, nhập mã, tên, nguyên giá, ngày bắt đầu, số tháng khấu hao/phân bổ, TK chi phí, đối tượng THCP.
- Mua tài sản qua Hóa đơn MV có nhập "Số tháng KH/PB" thì phần mềm tự ghi tăng vào danh mục này, không cần khai lại.` },
  { id: 'khauhao', group: 'Tài sản, lương', title: 'Trích khấu hao, phân bổ chi phí hằng tháng', link: '/khauhao',
    keys: 'khấu hao phân bổ trích khấu hao hằng tháng chi phí trả trước tính lại',
    body: `- Vào "Tài sản" > "Khấu hao, phân bổ", chọn tháng, bấm "Xem" để kiểm tra số trích.
- Bấm "Lập chứng từ khấu hao, phân bổ". Phần mềm lập một chứng từ cho cả tháng.
- Sửa danh mục tài sản xong thì bấm "Tính lại và lập lại chứng từ" (xóa chứng từ cũ, lập lại theo danh mục hiện tại).` },
  { id: 'luong', group: 'Tài sản, lương', title: 'Tính lương, bảo hiểm, thuế TNCN và hạch toán', link: '/luong',
    keys: 'lương bảng lương nhân viên bảo hiểm xã hội bhxh bhyt bhtn thuế tncn giảm trừ gia cảnh người phụ thuộc ngày công làm thêm giờ đoàn phí hạch toán lương',
    body: `- Vào "Tiền lương" > "Lương, bảo hiểm, thuế TNCN".
- Thẻ "Nhân viên": "+ Thêm nhân viên", nhập mã, họ tên, MST cá nhân, CCCD, loại hợp đồng (HĐLĐ từ 3 tháng hay thời vụ), cư trú, lương HĐ, lương đóng BH (bỏ trống = lương HĐ), phụ cấp chịu thuế, không chịu thuế, số người phụ thuộc, đóng bảo hiểm, đoàn viên, TK chi phí lương.
- Thẻ "Tham số tính lương": giảm trừ bản thân, người phụ thuộc, tỷ lệ bảo hiểm, lương cơ sở, lương tối thiểu vùng, số ngày công chuẩn. Mặc định theo Luật Thuế TNCN số 109/2025/QH15 và Nghị quyết 110/2025/UBTVQH15.
- Thẻ "Bảng lương tháng": chọn tháng, nhập ngày công (bỏ trống = đủ công), làm thêm giờ, thuế TNCN (bỏ trống để tự tính). Bấm "Lưu và hạch toán" để tạo bút toán lương, bảo hiểm, thuế TNCN. Có nút In, Xuất Excel.
- Thẻ "Thuế TNCN": số liệu tờ khai 05/KK-TNCN theo tháng/quý và quyết toán năm (bảng kê 05-1, 05-2, 05-3).` },

  // ---------- Sổ sách, báo cáo, thuế ----------
  { id: 'sobaocao', group: 'Sổ sách, báo cáo, thuế', title: 'Xem, in, xuất Excel sổ kế toán và báo cáo tài chính', link: '/reports',
    keys: 'sổ kế toán báo cáo tài chính bctc in sổ xuất excel sổ cái sổ nhật ký chung bảng cân đối b01 b02 s1 s2 dnsn sổ chi tiết công nợ tồn kho',
    body: `- Vào "Sổ sách, báo cáo" > "Sổ kế toán và BCTC". Danh sách sổ thay đổi theo chế độ kế toán của DN (TT58: S1–S4-DNSN, B01/B02-DNSN; TT133: sổ nhật ký chung, sổ cái, B01-DNN...; TT99: B01-DN...). Nhãn "Bắt buộc"/"Tự chọn" cho biết sổ có bắt buộc không.
- Bấm vào sổ, chọn kỳ (và tài khoản, kho, mặt hàng nếu có), bấm "Xem".
- "In" để in hoặc lưu PDF; "Xuất Excel" để chỉnh sửa.
- Thuyết minh BCTC: các dòng "........" cần kế toán bổ sung trước khi in, ký.
- Xuất toàn bộ sổ của một hay nhiều DN một lần: dùng "Xuất hàng loạt sổ, BCTC".` },
  { id: 'congno', group: 'Sổ sách, báo cáo, thuế', title: 'Xem công nợ, tuổi nợ phải thu, phải trả', link: '/reports',
    keys: 'công nợ phải thu phải trả tuổi nợ quá hạn đối chiếu công nợ khách hàng còn nợ hạn thanh toán',
    body: `- Vào "Sổ kế toán và BCTC", mở sổ chi tiết công nợ hoặc tổng hợp công nợ, chọn kỳ, tài khoản.
- Báo cáo tuổi nợ tính đến ngày cuối kỳ: tiền thanh toán được trừ vào khoản nợ có hạn sớm nhất trước. Hạn lấy theo ô "Hạn thanh toán" trên hóa đơn; bỏ trống thì bằng ngày chứng từ cộng "Số ngày nợ" của đối tượng (hoặc mặc định của DN).
- Bấm vào từng dòng để xem chi tiết hóa đơn còn nợ.` },
  { id: 'tokhaigtgt', group: 'Sổ sách, báo cáo, thuế', title: 'Lập tờ khai thuế GTGT (01/GTGT, 04/GTGT) và tải XML', link: '/tokhai',
    keys: 'tờ khai thuế gtgt 01/gtgt 04/gtgt khai thuế giá trị gia tăng xml htkk nộp tờ khai bảng kê hóa đơn chỉ tiêu 22 25 26 29',
    body: `- Vào "Sổ sách, báo cáo" > "Tờ khai thuế GTGT", chọn kỳ (tháng/quý). DN khấu trừ ra mẫu 01/GTGT, DN trực tiếp ra mẫu 04/GTGT.
- Số liệu tự lấy từ chứng từ. Bấm vào ô để sửa tay; ô nền vàng là số đã sửa tay. "Bỏ số sửa tay" để quay về số tự tính.
- Lưu ý mặc định: hóa đơn bán 0% vào [26] không chịu thuế (hàng xuất khẩu thì sửa sang [29]); thuế suất 8% kê dòng 10%; [22] lấy nối tiếp từ số còn được khấu trừ kỳ trước.
- Bên dưới có bảng kê hóa đơn bán ra, mua vào để đối chiếu.
- "In tờ khai" hoặc "Tải XML". File XML là bản thử nghiệm: mở bằng HTKK hoặc tải lên thuedientu.gdt.gov.vn để kiểm tra trước khi ký nộp.` },
  { id: 'tndn', group: 'Sổ sách, báo cáo, thuế', title: 'Thuế TNDN tạm tính quý, quyết toán năm', link: '/tndn',
    keys: 'thuế thu nhập doanh nghiệp tndn tạm tính quý quyết toán năm 03/tndn chi phí không được trừ chuyển lỗ',
    body: `- Vào "Sổ sách, báo cáo" > "Thuế TNDN tạm tính, quyết toán", chọn năm.
- Xem thuế TNDN phát sinh từng quý và hạn nộp, số liệu quyết toán năm. Một số ô cho nhập tay (chi phí không được trừ, lỗ chuyển...).
- DN siêu nhỏ nộp TNDN theo tỷ lệ % doanh thu: tỷ lệ khai ở "Danh mục" > "Ngành nghề, tỷ lệ thuế".
- Bấm "In" để in.` },
  { id: 'ruasoat', group: 'Sổ sách, báo cáo, thuế', title: 'Rà soát sai sót trước khi khóa sổ, nộp tờ khai', link: '/ruasoat',
    keys: 'rà soát sai sót kiểm tra lỗi trước khi nộp tồn kho âm quỹ âm hóa đơn thiếu chứng từ cảnh báo',
    body: `- Vào "Sổ sách, báo cáo" > "Rà soát sai sót", chọn kỳ, bấm "Rà soát".
- Phần mềm liệt kê từng nhóm lỗi, mức độ, căn cứ quy định. Bấm vào từng dòng để mở chứng từ hoặc sổ liên quan và sửa.
- Nên chạy trước khi khóa sổ, lập tờ khai thuế và BCTC.` },
  { id: 'inphieu', group: 'Sổ sách, báo cáo, thuế', title: 'In phiếu thu, phiếu chi, phiếu nhập kho, xuất kho', link: '/inphieu',
    keys: 'in phiếu thu phiếu chi phiếu nhập kho phiếu xuất kho in hàng loạt a5 a4',
    body: `- In một phiếu: mở chứng từ, bấm "In phiếu".
- In hàng loạt: vào "In phiếu thu, chi, nhập, xuất", chọn kỳ, tích loại phiếu, bấm "In ... phiếu".
- Phiếu thu, chi chỉ lập cho quỹ tiền mặt (giao dịch ngân hàng dùng giấy báo của ngân hàng). Khi in chọn khổ A4 (phiếu thu, chi có thể chọn A5).` },
  { id: 'xuatso', group: 'Sổ sách, báo cáo, thuế', title: 'Xuất hàng loạt sổ sách, BCTC để bàn giao, lưu trữ', link: '/xuatso',
    keys: 'xuất hàng loạt sổ sách bctc file zip bàn giao khách hàng lưu trữ in pdf nhiều doanh nghiệp',
    body: `- Vào "Xuất hàng loạt sổ, BCTC". Chọn kỳ, tích các doanh nghiệp (hoặc "Chọn tất cả").
- "Tải file nén Excel (.zip)": mỗi sổ là một file Excel.
- "In / lưu PDF tất cả": chọn máy in "Lưu thành PDF" để có file PDF.` },
  { id: 'khoaso', group: 'Sổ sách, báo cáo, thuế', title: 'Khóa sổ, mở khóa sổ kế toán', link: '/settings',
    keys: 'khóa sổ mở khóa sổ không cho sửa chứng từ kỳ đã nộp',
    body: `- Vào "Thông tin DN, khóa sổ", mục "Khóa sổ kế toán", chọn "Khóa sổ đến ngày", bấm lưu. Cần quyền Quản lý.
- Sau khi khóa, không ai thêm, sửa, xóa được chứng từ có ngày từ ngày khóa trở về trước.
- Mở khóa: lùi ngày khóa về trước hoặc xóa trống ô ngày rồi lưu.
- Nên chạy "Rà soát sai sót" trước khi khóa.` },

  // ---------- Quản lý công việc ----------
  { id: 'congviec', group: 'Quản lý công việc', title: 'Theo dõi công việc, hạn nộp hồ sơ thuế', link: '/congviec',
    keys: 'công việc hạn nộp hồ sơ nhắc việc quá hạn đến hạn chờ khách gửi chứng từ chờ kiểm tra giao việc thêm việc lịch nộp tờ khai',
    body: `- Vào "Công việc, hạn nộp". Phần mềm tự lập lịch tờ khai GTGT, TNCN (theo kỳ khai ở Thông tin DN), BCTC, quyết toán năm. Hạn trùng thứ Bảy, Chủ nhật, lễ được lùi sang ngày làm việc kế tiếp; nghỉ Tết, nghỉ bù thì quản lý sửa hạn tay.
- Số đỏ cạnh menu là số việc của anh/chị đã quá hạn; số xám là việc đến hạn trong 7 ngày.
- Bảng "Tổng hợp theo nhân viên": bấm vào dòng để lọc việc của từng người.
- Mỗi việc: đổi trạng thái (Chưa làm, Đang làm, Chờ KH gửi chứng từ, Chờ kiểm tra, Đã nộp / hoàn thành, Không phát sinh), ghi chú vướng mắc. Người quản lý sửa được hạn nộp.
- "+ Thêm việc" để thêm việc ngoài lịch tự động (chọn DN, nội dung, hạn, người làm).` },
  { id: 'tonghop', group: 'Quản lý công việc', title: 'Tổng hợp số liệu tất cả khách hàng', link: '/tonghop',
    keys: 'tổng hợp khách hàng tất cả doanh nghiệp doanh thu lợi nhuận thuế phát sinh nhiều công ty',
    body: `- Vào "Tổng hợp khách hàng", chọn kỳ, sắp xếp (tên, hồ sơ quá hạn, doanh thu, số chứng từ), bấm "Xem".
- Mỗi dòng là một DN: doanh thu, lợi nhuận, thuế GTGT và TNDN/TNCN tạm tính, tiền, phải thu, phải trả, tình trạng hồ sơ.
- Bấm tên DN để chuyển sang làm việc với DN đó. "Xuất Excel" để gửi báo cáo.` },
  { id: 'hopdong', group: 'Quản lý công việc', title: 'Hợp đồng dịch vụ, phí dịch vụ phải thu (quản trị)', link: '/hopdong',
    keys: 'hợp đồng dịch vụ phí dịch vụ phí kế toán thu phí khách hàng lập phí hết hạn hợp đồng',
    body: `- Chỉ quản trị thấy menu "Hợp đồng, phí dịch vụ".
- Thẻ "Hợp đồng": "+ Thêm hợp đồng", nhập DN, số HĐ, dịch vụ, phí, VAT, chu kỳ thu (tháng/quý/năm), số chứng từ tối đa, nhân viên phụ trách, đính kèm file hợp đồng. Cột "CT/tháng thực tế" so với giới hạn để biết khách vượt khối lượng.
- Thẻ "Phí phải thu": chọn tháng, bấm "Lập phí" (bấm lại không tạo trùng). Nhập số hóa đơn, bấm "Đã thu đủ" khi khách trả.` },

  // ---------- Quản trị ----------
  { id: 'phanquyen', group: 'Quản trị', title: 'Thêm người dùng, phân quyền, khóa tài khoản', link: '/admin',
    keys: 'thêm người dùng phân quyền được tạo dn mới cấp quyền tạo doanh nghiệp nhân viên nghỉ việc khóa tài khoản giao doanh nghiệp quyền duyệt tài khoản nhật ký',
    body: `- Vào "Quản trị DN, người dùng" (chỉ quản trị).
- Thêm người dùng: nhập tên đăng nhập, họ tên, mật khẩu, bấm thêm. Hoặc để nhân viên tự đăng ký rồi duyệt ở "Duyệt tài khoản".
- Bấm vào người dùng để: đặt lại mật khẩu, giao DN kèm quyền (Quản lý/Kế toán/Chỉ xem), tích "Được tạo DN mới" để nhân viên tự tạo DN khách hàng mới, bỏ tích ô hoạt động để khóa tài khoản khi nhân viên nghỉ, đặt lại 2FA.
- Nhật ký đăng nhập và thao tác (500 dòng gần nhất) ở cuối trang.` },
  { id: 'saoluu', group: 'Quản trị', title: 'Sao lưu dữ liệu, truy cập từ xa', link: '/settings',
    keys: 'sao lưu backup dữ liệu mất dữ liệu onedrive truy cập từ xa internet link phần mềm',
    body: `- Dữ liệu được sao lưu tự động hằng ngày lên OneDrive của máy chủ văn phòng. Cần khôi phục dữ liệu cũ: báo quản trị.
- Truy cập từ ngoài văn phòng qua địa chỉ web công ty đã cấp. Nên bật xác thực 2 lớp khi dùng qua Internet.` },
];

const strip = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
const STOP = new Set(['lam', 'sao', 'the', 'nao', 'cach', 'de', 'em', 'anh', 'chi', 'toi', 'minh', 'co', 'khong', 'la', 'va', 'cua', 'cho', 'o', 'dau', 'gi', 'nhu', 'muon', 'can', 'duoc', 'trong', 'mot', 'cac', 'nhung', 'thi', 'ra', 'vao', 'voi', 'bi', 'a', 'oi', 'nhe', 'giup', 'huong', 'dan', 'phan', 'mem', 'tren']);
const words = s => strip(s).split(/[^a-z0-9/]+/).filter(w => w && !STOP.has(w));

const INDEX = ARTICLES.map(a => ({ a, t: new Set(words(a.title)), k: new Set(words(a.keys)), b: new Set(words(a.body)), raw: strip(a.title + ' ' + a.keys) }));

/** Tìm bài phù hợp nhất với câu hỏi (không cần AI). */
function search(q, limit = 3) {
  const ws = [...new Set(words(q))];
  if (!ws.length) return [];
  const qs = strip(q);
  return INDEX.map(x => {
    let s = 0;
    for (const w of ws) s += (x.t.has(w) ? 3 : 0) + (x.k.has(w) ? 2 : 0) + (x.b.has(w) ? 0.5 : 0);
    // cụm 2 từ liên tiếp trùng tiêu đề/từ khóa: cộng thêm
    for (let i = 0; i + 1 < ws.length; i++) if (x.raw.includes(ws[i] + ' ' + ws[i + 1])) s += 2;
    if (qs.length > 4 && x.raw.includes(qs)) s += 5;
    return { a: x.a, s };
  }).filter(x => x.s >= 2).sort((p, q2) => q2.s - p.s).slice(0, limit).map(x => x.a);
}

/** Toàn bộ hướng dẫn dạng văn bản, dùng làm tài liệu cho trợ lý AI. */
function fullText() {
  return ARTICLES.map(a => `## ${a.title}\nNhóm: ${a.group}. Màn hình: #${a.link}\n${a.body}`).join('\n\n');
}

module.exports = { ARTICLES, search, fullText };
