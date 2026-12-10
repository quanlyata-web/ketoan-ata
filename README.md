# Phần mềm kế toán ATA – bản thử nghiệm 0.3 (Giai đoạn 1, 2, 3)

Web app kế toán nhiều doanh nghiệp, nhiều người dùng, chọn chế độ kế toán theo từng DN.

## Chế độ kế toán hỗ trợ
| Chế độ | Trạng thái |
|---|---|
| TT 58/2026/TT-BTC – DN siêu nhỏ (hiệu lực 01/7/2026, thay TT 132/2018) | Có: S1, S2a–S2d, S3a–S3b, S4a, S4d-DNSN, B01/B02-DNSN, 4 nhóm theo PP tính thuế |
| TT 133/2016/TT-BTC – DN nhỏ và vừa (còn hiệu lực) | Có: S03a-DNN Nhật ký chung, S03b-DNN Sổ Cái, sổ tiền, kho, công nợ, F01-DNN, B01a-DNN, B02-DNN, kết chuyển cuối kỳ |
| TT 99/2025/TT-BTC – Chế độ kế toán DN (ban hành 27/10/2025, hiệu lực 01/01/2026, thay TT 200/2014) | Có: hệ thống TK Phụ lục II, S03a-DN, S03b-DN, sổ tiền, kho, công nợ, chi phí SXKD, Bảng cân đối TK, B01-DN Báo cáo tình hình tài chính, B02-DN, kết chuyển 621/622/623/627 → 154 và 911 |
| TT 200/2014/TT-BTC – hết hiệu lực từ 01/01/2026 | Có (chỉ cho dữ liệu đến 31/12/2025): hệ thống TK, sổ như TT99, B01-DN Bảng cân đối kế toán, B02-DN. Có thể chuyển DN từ TT200 sang TT99 |
| TT 24/2024/TT-BTC – Hành chính, sự nghiệp (ban hành 17/4/2024, hiệu lực 01/01/2025, thay TT 107/2017) | Có: hệ thống TK gồm TK ngoài bảng (ghi đơn), Nhật ký chung, Sổ Cái, sổ tiền, kho, công nợ, Bảng cân đối TK, B01/BCTC, B02/BCTC, B01/BCQT (phần NSNN – TK 008, phí – TK 012, nghiệp vụ – TK 013), kết chuyển 911 → 421 |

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
6. Cuối kỳ: (TT133, TT99, TT200, TT24) tạo bút toán kết chuyển; khóa sổ.

## Ghi chú nghiệp vụ
- Giá xuất kho: bình quân gia quyền cuối tháng (theo hướng dẫn mẫu S2c-DNSN).
- TT58: phần mềm hạch toán Nợ/Có ẩn theo hệ thống TK TT133 để tự lên sổ; người dùng không cần biết tài khoản.
- TT58 nhóm 1–3: thuế GTGT/TNDN tính theo tỷ lệ % của ngành nghề gắn với từng dòng bán hàng.
- TT58 nhóm 2, 4: thuế TNDN tạm tính = lợi nhuận × thuế suất (cài đặt ở Thông tin DN).
- TT99/TT200: chưa theo dõi kỳ hạn công nợ; phải thu, phải trả, chi phí chờ phân bổ (242) trình bày ở phần ngắn hạn của B01-DN.
- TT99/TT200: TK chi phí mặc định khi mua dịch vụ không qua kho là 6428 (chi phí bằng tiền khác); hệ thống báo lỗi nếu nhập TK không có trong danh mục.
- TT24: TK ngoài bảng (loại 0) ghi đơn trên màn Nghiệp vụ khác: chỉ nhập TK Nợ (ghi tăng, ví dụ nhận dự toán Nợ 00822) hoặc chỉ TK Có (ghi giảm, ví dụ rút dự toán thực chi Có 008222). Bút toán ngoài bảng cần lập dòng riêng, phần mềm chưa tự sinh kèm bút toán chi phí.
- TT24: B01/BCQT chưa có phần viện trợ, vay nợ nước ngoài và chỉ tiêu kinh phí giảm trong năm; phụ biểu F01-01, F01-02/BCQT chưa có.

## Chạy trên máy chủ riêng (VPS) với tên miền
- Trỏ bản ghi DNS A của tên miền (vd. `ketoan.tuvanthueata.vn`) về IP của VPS.
- Trên VPS Ubuntu: `sudo DOMAIN=ketoan.tuvanthueata.vn REPO_URL=<địa chỉ git> bash deploy/install-vps.sh`. Kho đang để riêng tư nên cần token hoặc deploy key để clone.
- Script này cài Node 22, Caddy (tự cấp HTTPS), dịch vụ systemd và lịch sao lưu hằng ngày lúc 23:30 vào `/var/lib/ketoan/backup` (giữ 30 bản).
- Cập nhật bản mới: `sudo bash /opt/ketoan/deploy/update.sh`.
- Chuyển dữ liệu từ máy cũ: chép `data/ketoan.db` (sau khi tắt phần mềm) vào `/var/lib/ketoan/ketoan.db`, rồi chạy `chown ketoan:ketoan` cho file đó và `systemctl restart ketoan`.
