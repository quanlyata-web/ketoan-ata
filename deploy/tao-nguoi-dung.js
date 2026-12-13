// Tạo hàng loạt người dùng với mật khẩu tạm (bắt đổi ở lần đăng nhập đầu).
// Dùng: node --no-warnings deploy/tao-nguoi-dung.js danh-sach.json ket-qua.txt
// danh-sach.json: [{ "username": "nttdung", "full_name": "Nguyễn Thị Thùy Dung", "role": "ketoan" }, ...]
// role áp cho mọi doanh nghiệp hiện có: quanly | ketoan | xem. Người đã có thì bỏ qua.
const fs = require('fs'), crypto = require('crypto');
const { db } = require('../src/db');
const [, , inFile, outFile] = process.argv;
if (!inFile || !outFile) { console.error('Thiếu tham số: danh-sach.json ket-qua.txt'); process.exit(1); }
const list = JSON.parse(fs.readFileSync(inFile, 'utf8'));
const hash = pw => { const s = crypto.randomBytes(16).toString('hex'); return s + ':' + crypto.scryptSync(pw, s, 64).toString('hex'); };
const ABC = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const temp = () => { let p; do { p = Array.from(crypto.randomBytes(10), b => ABC[b % ABC.length]).join(''); } while (!/\d/.test(p) || !/[a-z]/i.test(p)); return p; };
const companies = db.prepare('SELECT id, name FROM companies').all();
const out = ['DANH SÁCH TÀI KHOẢN VÀ MẬT KHẨU TẠM (người dùng phải đổi ở lần đăng nhập đầu)', 'Tạo lúc: ' + new Date().toLocaleString('vi-VN'), ''];
for (const u of list) {
  const name = String(u.username).trim().toLowerCase();
  if (db.prepare('SELECT 1 FROM users WHERE lower(username)=?').get(name)) { out.push(`${name}: ĐÃ CÓ, bỏ qua`); continue; }
  const pw = temp();
  const id = Number(db.prepare('INSERT INTO users (username, password_hash, full_name, is_admin, must_change) VALUES (?,?,?,0,1)').run(name, hash(pw), u.full_name || '').lastInsertRowid);
  for (const c of companies) if (u.role) db.prepare('INSERT OR IGNORE INTO memberships VALUES (?,?,?)').run(id, c.id, u.role);
  db.prepare('INSERT INTO audit_log (company_id, user_id, action, detail) VALUES (NULL, NULL, ?, ?)').run('Thêm người dùng', name + ' (tạo hàng loạt)');
  out.push(`${u.full_name} | Tên đăng nhập: ${name} | Mật khẩu tạm: ${pw} | Quyền: ${{ quanly: 'Quản lý', ketoan: 'Kế toán', xem: 'Chỉ xem' }[u.role] || 'chưa phân quyền'}`);
}
fs.writeFileSync(outFile, out.join('\r\n') + '\r\n', 'utf8');
console.log('Xong. Kết quả ghi vào', outFile);
