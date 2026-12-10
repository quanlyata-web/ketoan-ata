# Phần mềm kế toán ATA – bản thử nghiệm 0.1 (Giai đoạn 1)

Web app kế toán nhiều doanh nghiệp, nhiều người dùng, chọn chế độ kế toán theo từng DN.

## Chế độ kế toán hỗ trợ
| Chế độ | Trạng thái |
|---|---|
| TT 58/2026/TT-BTC – DN siêu nhỏ (hiệu lực 01/7/2026, thay TT 132/2018) | Có: S1, S2a–S2d, S3a–S3b, S4a, S4d-DNSN, B01/B02-DNSN, 4 nhóm theo PP tính thuế |
| TT 133/2016/TT-BTC – DN nhỏ và vừa (còn hiệu lực) | Có: S03a-DNN Nhật ký chung, S03b-DNN Sổ Cái, sổ tiền, kho, công nợ, F01-DNN, B01a-DNN, B02-DNN, kết chuyển cuối kỳ |
| TT 99/2025/TT-BTC – Chế độ kế toán DN (hiệu lực 01/01/2026) | Giai đoạn 2 |
| TT 200/2014/TT-BTC – hết hiệu lực 01/01/2026 | Giai đoạn 2 (chỉ xem dữ liệu cũ) |
| TT 24/2024/TT-BTC – Hành chính, sự nghiệp | Giai đoạn 3 |

## Cài đặt và chạy
1. Cài Node.js bản 22.13 trở lên (https://nodejs.org).
2. Windows: nhấp đúp file `ChayKeToan.bat`. Hoặc mở Command Prompt tại thư mục này, chạy:
   ```
   npm install
   npm start
   ```
3. Mở trình duyệt: http://localhost:3000
4. Đăng nhập lần đầu: `admin` / `admin123` – **đổi mật khẩu ngay** (menu Đổi mật khẩu).
   Có thể đặt mật khẩu admin ban đầu bằng biến môi trường `ADMIN_PASSWORD`.

Dữ liệu lưu trong file `data/ketoan.db` (SQLite). Sao lưu: copy file này (khi phần mềm đang tắt).

## Quy trình dùng
1. Quản trị DN, người dùng → tạo doanh nghiệp, chọn chế độ (TT58 chọn thêm nhóm 1–4), ngày bắt đầu hạch toán.
2. Tạo người dùng, phân quyền theo từng DN: Quản lý / Kế toán / Chỉ xem.
3. Danh mục: khách hàng – NCC, hàng hóa – dịch vụ, quỹ tiền – ngân hàng, ngành nghề (tỷ lệ % thuế).
4. Số dư đầu kỳ → nhập chứng từ (bán hàng, mua hàng, thu, chi, chuyển tiền, nhập/xuất kho, nghiệp vụ khác).
5. Sổ kế toán và BCTC → chọn kỳ → Xem / In / Xuất Excel.
6. Cuối kỳ: (TT133) tạo bút toán kết chuyển; khóa sổ.

## Ghi chú nghiệp vụ
- Giá xuất kho: bình quân gia quyền cuối tháng (theo hướng dẫn mẫu S2c-DNSN).
- TT58: phần mềm hạch toán Nợ/Có ẩn theo hệ thống TK TT133 để tự lên sổ; người dùng không cần biết tài khoản.
- TT58 nhóm 1–3: thuế GTGT/TNDN tính theo tỷ lệ % của ngành nghề gắn với từng dòng bán hàng.
- TT58 nhóm 2, 4: thuế TNDN tạm tính = lợi nhuận × thuế suất (cài đặt ở Thông tin DN).
