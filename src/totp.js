'use strict';
// Xác thực 2 lớp bằng mã OTP 6 số theo thời gian (TOTP, RFC 6238) – dùng với Google Authenticator, Microsoft Authenticator...
const crypto = require('crypto');
const { db } = require('./db');

for (const c of ['totp_secret TEXT', 'totp_pending TEXT', 'totp_on INTEGER DEFAULT 0', 'totp_last INTEGER DEFAULT 0', 'totp_backup TEXT']) {
  try { db.exec('ALTER TABLE users ADD COLUMN ' + c); } catch { }
}

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function b32enc(buf) { let bits = 0, val = 0, out = ''; for (const b of buf) { val = (val << 8) | b; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } } if (bits) out += B32[(val << (5 - bits)) & 31]; return out; }
function b32dec(s) { let bits = 0, val = 0; const out = []; for (const ch of s.replace(/[\s=]/g, '').toUpperCase()) { const i = B32.indexOf(ch); if (i < 0) continue; val = (val << 5) | i; bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; } } return Buffer.from(out); }
function code(secret, step) {
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(step));
  const h = crypto.createHmac('sha1', b32dec(secret)).update(msg).digest();
  const o = h[h.length - 1] & 15;
  return String(((h.readUInt32BE(o) & 0x7fffffff) % 1e6)).padStart(6, '0');
}
// Trả về bước thời gian khớp (cho phép lệch ±1 bước 30 giây), hoặc 0
function check(secret, otp, now = Date.now()) {
  otp = String(otp || '').replace(/\D/g, ''); if (otp.length !== 6 || !secret) return 0;
  const t = Math.floor(now / 30000);
  for (const s of [t, t - 1, t + 1]) if (crypto.timingSafeEqual(Buffer.from(code(secret, s)), Buffer.from(otp))) return s;
  return 0;
}
const hashCode = c => crypto.createHash('sha256').update('ata2fa:' + String(c).replace(/[^0-9a-z]/gi, '').toLowerCase()).digest('hex');

function setup(user) {
  const secret = b32enc(crypto.randomBytes(20));
  db.prepare('UPDATE users SET totp_pending=? WHERE id=?').run(secret, user.id);
  const label = encodeURIComponent('Kế toán ATA:' + user.username);
  return { secret, url: `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent('Kế toán ATA')}&algorithm=SHA1&digits=6&period=30` };
}
function enable(userId, otp) {
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(userId);
  const st = check(u.totp_pending, otp);
  if (!st) throw new Error('Mã OTP không đúng. Kiểm tra giờ trên điện thoại đã tự động chưa rồi nhập mã mới.');
  const codes = Array.from({ length: 8 }, () => crypto.randomBytes(5).toString('hex').replace(/(.{5})/, '$1-'));
  db.prepare('UPDATE users SET totp_secret=totp_pending, totp_pending=NULL, totp_on=1, totp_last=?, totp_backup=? WHERE id=?').run(st, JSON.stringify(codes.map(hashCode)), userId);
  return { backup: codes };
}
function disable(userId) { db.prepare('UPDATE users SET totp_secret=NULL, totp_pending=NULL, totp_on=0, totp_last=0, totp_backup=NULL WHERE id=?').run(userId); }
// Kiểm tra khi đăng nhập: mã OTP (chống dùng lại cùng mã) hoặc mã dự phòng (dùng 1 lần)
function verifyLogin(u, otp) {
  const st = check(u.totp_secret, otp);
  if (st) { if (st <= (u.totp_last || 0)) return false; db.prepare('UPDATE users SET totp_last=? WHERE id=?').run(st, u.id); return 'otp'; }
  const list = JSON.parse(u.totp_backup || '[]'), h = hashCode(otp), i = list.indexOf(h);
  if (String(otp || '').replace(/\W/g, '').length >= 10 && i >= 0) { list.splice(i, 1); db.prepare('UPDATE users SET totp_backup=? WHERE id=?').run(JSON.stringify(list), u.id); return 'backup'; }
  return false;
}

module.exports = { setup, enable, disable, verifyLogin, check, code, b32enc };
