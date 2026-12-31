'use strict';
const express = require('express');
const cookieParser = require('cookie-parser');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const { db, tx } = require('./src/db');
const { REGIMES, MAP, mapFor, CP_GROUPS, cpBase, DEFAULT_LINES, HKD_LINES, isSimple } = require('./src/charts');
const P = require('./src/posting');
const R = require('./src/reports');
const TK = require('./src/tasks');

const app = express();
// Chạy sau reverse proxy (Caddy/Nginx, HTTPS): đặt TRUST_PROXY=1 để nhận đúng IP và giao thức
if (process.env.TRUST_PROXY) app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.set({ 'X-Frame-Options': 'DENY', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin',
    'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'" });
  if (req.secure) res.set('Strict-Transport-Security', 'max-age=31536000');
  next();
});
app.use(cookieParser());
// Nhập file (Excel, XML hóa đơn, sao kê) gửi kèm nội dung file: cho phép tới 25MB, chỉ sau khi đã đăng nhập (xem route)
const jsonSmall = express.json({ limit: '2mb' }), jsonBig = express.json({ limit: '25mb' });
app.use((req, res, next) => (/^\/api\/c\/\d+\/(import\/|files$)/.test(req.path) && req.cookies?.sid ? jsonBig : jsonSmall)(req, res, next));
// Giao diện luôn mới sau mỗi lần cập nhật: trang chính không lưu đệm, app.js/style.css gắn ?v=<phiên bản theo nội dung file>
// (Cloudflare mặc định cho trình duyệt giữ .js/.css 4 giờ; đổi đường dẫn thì trình duyệt buộc tải bản mới)
const PUB = path.join(__dirname, 'public');
const assetVer = f => { try { const st = fs.statSync(path.join(PUB, f)); return st.mtimeMs.toString(36).replace('.', '') + st.size.toString(36); } catch { return '0'; } };
app.get(['/', '/index.html'], (req, res) => {
  const html = fs.readFileSync(path.join(PUB, 'index.html'), 'utf8')
    .replace('href="/style.css"', `href="/style.css?v=${assetVer('style.css')}"`)
    .replace('src="/app.js"', `src="/app.js?v=${assetVer('app.js')}"`);
  res.set('Cache-Control', 'no-cache, no-store, must-revalidate').type('html').send(html);
});
app.use(express.static(PUB, { setHeaders: (res, f) => { if (/\.(js|css)$/.test(f)) res.set('Cache-Control', 'no-cache'); } }));

// ---------- Mật khẩu & phiên ----------
function hash(pw) { const salt = crypto.randomBytes(16).toString('hex'); return salt + ':' + crypto.scryptSync(pw, salt, 64).toString('hex'); }
function verify(pw, h) { const [salt, k] = h.split(':'); const kk = crypto.scryptSync(pw, salt, 64).toString('hex'); return crypto.timingSafeEqual(Buffer.from(k, 'hex'), Buffer.from(kk, 'hex')); }

if (!db.prepare('SELECT 1 FROM users LIMIT 1').get()) {
  const pw = process.env.ADMIN_PASSWORD || 'admin123';
  db.prepare('INSERT INTO users (username, password_hash, full_name, is_admin) VALUES (?,?,?,1)').run('admin', hash(pw), 'Quản trị hệ thống');
  console.log('Đã tạo tài khoản quản trị: admin /', pw);
}

const wrap = fn => (req, res) => { try { const r = fn(req, res); if (r !== undefined) res.json(r); } catch (e) { res.status(400).json({ error: e.message }); } };

function auth(req, res, next) {
  const s = req.cookies.sid && db.prepare('SELECT * FROM sessions WHERE token=? AND expires>?').get(req.cookies.sid, Date.now());
  if (!s) return res.status(401).json({ error: 'Chưa đăng nhập' });
  req.user = db.prepare('SELECT id, username, full_name, is_admin, must_change, totp_on, can_create_company FROM users WHERE id=? AND active=1 AND status=\'active\'').get(s.user_id);
  if (!req.user) return res.status(401).json({ error: 'Tài khoản đã bị khóa' });
  // Mật khẩu mặc định / quá yếu: chỉ cho xem thông tin và đổi mật khẩu
  if (req.user.must_change && !['/me', '/me/password', '/logout'].includes(req.path)) return res.status(403).json({ error: 'Vui lòng đổi mật khẩu trước khi sử dụng' });
  next();
}
const adminOnly = (req, res, next) => req.user.is_admin ? next() : res.status(403).json({ error: 'Chỉ quản trị hệ thống' });

// Chống dò mật khẩu: sai 5 lần trong 15 phút (theo IP + tên đăng nhập) thì khóa 15 phút; sai 30 lần/15 phút theo IP thì khóa IP
const FAILS = new Map(), WIN = 15 * 60e3;
const failCount = k => { const a = (FAILS.get(k) || []).filter(t => t > Date.now() - WIN); FAILS.set(k, a); return a.length; };
const audit = (companyId, userId, action, detail, ip) => {
  try { db.prepare('INSERT INTO audit_log (company_id, user_id, action, detail, ip) VALUES (?,?,?,?,?)').run(companyId ?? null, userId ?? null, action, String(detail ?? '').slice(0, 300), ip || null); } catch (e) { console.error('audit', e.message); }
};
const WEAK = ['admin123', '123456', '12345678', 'password', 'admin'];
app.post('/api/login', wrap((req, res) => {
  const name = String(req.body.username || '').trim().toLowerCase(), ip = req.ip || '';
  const k1 = ip + '|' + name, k2 = ip;
  if (failCount(k1) >= 5 || failCount(k2) >= 30) throw new Error('Đăng nhập sai quá nhiều lần. Vui lòng thử lại sau 15 phút.');
  const pw = String(req.body.password || '');
  const u = db.prepare("SELECT * FROM users WHERE lower(username)=? AND (active=1 OR status IN ('pending','rejected'))").get(name);
  if (!u || !verify(pw, u.password_hash)) {
    FAILS.get(k1).push(Date.now()); FAILS.get(k2).push(Date.now());
    console.warn(new Date().toISOString(), 'Đăng nhập sai:', name, ip);
    audit(null, u?.id, 'Đăng nhập sai', name, ip);
    throw new Error('Sai tên đăng nhập hoặc mật khẩu');
  }
  // Chỉ báo trạng thái chờ duyệt / từ chối khi đã nhập đúng mật khẩu (không lộ thông tin cho người dò)
  if (u.status === 'pending') throw new Error('Tài khoản đang chờ duyệt. Vui lòng liên hệ quản lý hoặc chờ được duyệt.');
  if (u.status === 'rejected') throw new Error('Đăng ký tài khoản đã bị từ chối' + (u.review_note ? ': ' + u.review_note : '') + '. Vui lòng liên hệ quản trị.');
  // Xác thực 2 lớp: đúng mật khẩu nhưng chưa nhập mã OTP -> yêu cầu nhập mã (chưa tạo phiên)
  if (u.totp_on) {
    if (!req.body.otp) return { need_otp: true };
    const how = TOTP.verifyLogin(u, req.body.otp);
    if (!how) { FAILS.get(k1).push(Date.now()); FAILS.get(k2).push(Date.now()); audit(null, u.id, 'Đăng nhập sai mã OTP', u.username, ip); throw new Error('Mã xác thực không đúng hoặc đã dùng'); }
    if (how === 'backup') audit(null, u.id, 'Đăng nhập bằng mã dự phòng 2FA', u.username, ip);
  }
  FAILS.delete(k1);
  if (WEAK.includes(pw)) db.prepare('UPDATE users SET must_change=1 WHERE id=?').run(u.id);
  db.prepare('DELETE FROM sessions WHERE expires<?').run(Date.now());
  const token = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(token, u.id, Date.now() + 12 * 3600e3);
  audit(null, u.id, 'Đăng nhập', u.username, ip);
  res.cookie('sid', token, { httpOnly: true, sameSite: 'lax', secure: !!req.secure, maxAge: 12 * 3600e3 });
  return { ok: true };
}));
// ---------- Tự đăng ký tài khoản (chờ duyệt) ----------
// Giới hạn: mỗi IP tối đa 3 lần đăng ký thành công / 24 giờ và 10 lần gửi / giờ; toàn hệ thống tối đa 30 tài khoản chờ duyệt
const REG = new Map();
const regHits = (k, win) => { const a = (REG.get(k) || []).filter(t => t > Date.now() - win); REG.set(k, a); return a; };
const USERNAME_RE = /^[a-z0-9][a-z0-9._]{2,29}$/;
function checkStrong(pw, username) {
  if (pw.length < 8 || !/[A-Za-z]/.test(pw) || !/\d/.test(pw)) throw new Error('Mật khẩu tối thiểu 8 ký tự, gồm cả chữ và số');
  const low = pw.toLowerCase();
  if (WEAK.includes(low) || (username && low.includes(username))) throw new Error('Mật khẩu quá dễ đoán (không dùng mật khẩu phổ biến hoặc chứa tên đăng nhập)');
}
app.post('/api/register', wrap(req => {
  const ip = req.ip || '', b = req.body || {};
  if (regHits('try|' + ip, 3600e3).length >= 10 || regHits('ok|' + ip, 24 * 3600e3).length >= 3) throw new Error('Đã đăng ký quá nhiều lần từ máy này. Vui lòng thử lại sau.');
  REG.get('try|' + ip).push(Date.now());
  if (b.website) throw new Error('Không hợp lệ'); // ô ẩn chống máy tự động điền
  const username = String(b.username || '').trim().toLowerCase();
  const full_name = String(b.full_name || '').trim().replace(/\s+/g, ' ').slice(0, 80);
  const contact = String(b.contact || '').trim().slice(0, 80);
  const pw = String(b.password || '');
  if (full_name.length < 4) throw new Error('Nhập đầy đủ họ và tên');
  if (!USERNAME_RE.test(username)) throw new Error('Tên đăng nhập 3–30 ký tự, chỉ gồm chữ không dấu, số, dấu chấm hoặc gạch dưới, viết liền (ví dụ: nguyenvana)');
  const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(contact), isPhone = /^(\+?84|0)\d{9,10}$/.test(contact.replace(/[\s.-]/g, ''));
  if (!isEmail && !isPhone) throw new Error('Nhập email hoặc số điện thoại hợp lệ để quản lý liên hệ');
  checkStrong(pw, username);
  if (pw !== String(b.password2 || '')) throw new Error('Hai lần nhập mật khẩu không khớp');
  if (db.prepare("SELECT COUNT(*) n FROM users WHERE status='pending'").get().n >= 30) throw new Error('Hệ thống đang có nhiều yêu cầu chờ duyệt. Vui lòng liên hệ quản trị.');
  const old = db.prepare('SELECT id, status FROM users WHERE lower(username)=?').get(username);
  if (old && old.status !== 'rejected') throw new Error('Tên đăng nhập đã có người dùng, vui lòng chọn tên khác');
  tx(() => {
    // tên từng bị từ chối thì cho đăng ký lại: đổi tên bản ghi cũ để giữ lịch sử
    if (old) db.prepare("UPDATE users SET username = username || '~tuchoi' || id WHERE id=?").run(old.id);
    const r = db.prepare("INSERT INTO users (username, password_hash, full_name, is_admin, active, status, contact, reg_ip) VALUES (?,?,?,0,0,'pending',?,?)").run(username, hash(pw), full_name, contact, ip);
    audit(null, Number(r.lastInsertRowid), 'Đăng ký tài khoản', `${username} – ${full_name} – ${contact}`, ip);
  });
  REG.get('ok|' + ip).push(Date.now());
  console.log(new Date().toISOString(), 'Đăng ký mới chờ duyệt:', username, ip);
  return { ok: true };
}));

app.post('/api/logout', (req, res) => { if (req.cookies.sid) db.prepare('DELETE FROM sessions WHERE token=?').run(req.cookies.sid); res.clearCookie('sid'); res.json({ ok: true }); });

app.use('/api', auth);

// Nhật ký thao tác: ghi mọi thao tác thêm/sửa/xóa thành công
const ENT = { vouchers: 'chứng từ', partners: 'đối tượng', items: 'vật tư hàng hóa', cash_accounts: 'quỹ/ngân hàng', business_lines: 'ngành nghề', warehouses: 'kho', cost_objects: 'đối tượng THCP', accounts: 'tài khoản', assets: 'tài sản', depreciation: 'khấu hao, phân bổ', closing: 'kết chuyển', openings: 'số dư đầu kỳ', settings: 'thông tin doanh nghiệp', tasks: 'công việc', users: 'người dùng', companies: 'doanh nghiệp', password: 'mật khẩu', lock: 'khóa sổ' };
const VERB = { POST: 'Thêm', PUT: 'Sửa', DELETE: 'Xóa' };
app.use('/api', (req, res, next) => {
  if (req.method === 'GET' || req.path === '/logout') return next();
  res.on('finish', () => {
    if (res.statusCode >= 400 || req._audited || !req.user) return;
    const segs = req.originalUrl.split('?')[0].split('/').filter(Boolean); // api, c, 5, vouchers, 12
    const cidv = segs[1] === 'c' ? +segs[2] : null;
    const rest = segs[1] === 'c' ? segs.slice(3) : segs.slice(1);
    const ent = rest.find(x => ENT[x]) || rest[0] || '';
    const id = rest.find(x => /^\d+$/.test(x));
    const b = req.body || {};
    let verb = VERB[req.method] || req.method;
    if (ent === 'depreciation' || ent === 'closing') verb = 'Chạy';
    if (ent === 'password' || ent === 'openings' || ent === 'settings') verb = 'Cập nhật';
    const detail = [b.type, b.number, b.code, b.name, b.username, b.date && 'ngày ' + b.date, b.period && 'kỳ ' + b.period, id && '#' + id].filter(Boolean).join(' ');
    audit(cidv, req.user.id, `${verb} ${ENT[ent] || ent}`, detail, req.ip);
  });
  next();
});

app.get('/api/me', wrap(req => {
  const companies = req.user.is_admin
    ? db.prepare("SELECT c.id, c.name, c.tax_code, c.regime, 'quanly' role FROM companies c ORDER BY c.name").all()
    : db.prepare('SELECT c.id, c.name, c.tax_code, c.regime, m.role FROM companies c JOIN memberships m ON m.company_id=c.id WHERE m.user_id=? ORDER BY c.name').all(req.user.id);
  const approve = approverCompanies(req.user);
  const pending = approve ? db.prepare("SELECT COUNT(*) n FROM users WHERE status='pending'").get().n : 0;
  return { user: { ...req.user, can_approve: !!approve }, companies, regimes: REGIMES_PUBLIC, pending, tasks: TK.myCounts(req.user), fees: req.user.is_admin ? require('./src/fees').alerts() : null };
}));
const REGIMES_PUBLIC = Object.fromEntries(Object.entries(REGIMES).map(([k, v]) => [k, { name: v.name, ready: v.ready, accounts_visible: v.accounts_visible }]));

// ---------- Xác thực 2 lớp (OTP) ----------
const TOTP = require('./src/totp');
app.post('/api/me/2fa/setup', wrap(req => {
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(req.user.id);
  if (!verify(String(req.body.password || ''), u.password_hash)) throw new Error('Mật khẩu không đúng');
  return TOTP.setup(u);
}));
app.post('/api/me/2fa/enable', wrap(req => { const r = TOTP.enable(req.user.id, req.body.otp); audit(null, req.user.id, 'Bật xác thực 2 lớp', req.user.username, req.ip); return r; }));
app.post('/api/me/2fa/disable', wrap(req => {
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(req.user.id);
  if (!verify(String(req.body.password || ''), u.password_hash)) throw new Error('Mật khẩu không đúng');
  if (u.totp_on && !TOTP.check(u.totp_secret, req.body.otp)) throw new Error('Mã OTP không đúng');
  TOTP.disable(u.id); audit(null, u.id, 'Tắt xác thực 2 lớp', u.username, req.ip); return { ok: true };
}));
// ---------- Hợp đồng dịch vụ, phí dịch vụ ATA (B6) – chỉ quản trị ----------
const FE = require('./src/fees');
app.get('/api/fees/contracts', adminOnly, wrap(() => FE.list()));
app.post('/api/fees/contracts', adminOnly, wrap(req => ({ id: FE.save(req.body, req.user.id) })));
app.put('/api/fees/contracts/:id', adminOnly, wrap(req => ({ id: FE.save(req.body, req.user.id, +req.params.id) })));
app.delete('/api/fees/contracts/:id', adminOnly, wrap(req => { FE.remove(+req.params.id); return { ok: true }; }));
app.post('/api/fees/generate', adminOnly, wrap(req => FE.generate(req.body.ym)));
app.get('/api/fees/bills', adminOnly, wrap(req => FE.bills(req.query)));
app.put('/api/fees/bills/:id', adminOnly, wrap(req => FE.updateBill(+req.params.id, req.body)));
app.delete('/api/fees/bills/:id', adminOnly, wrap(req => { FE.removeBill(+req.params.id); return { ok: true }; }));
// ---------- Báo cáo tổng hợp nhiều khách hàng (B7) ----------
app.get('/api/summary', wrap(req => {
  const from = req.query.from || `${new Date().getFullYear()}-01-01`, to = req.query.to || `${new Date().getFullYear()}-12-31`;
  const list = req.user.is_admin ? db.prepare('SELECT c.*, NULL role FROM companies c ORDER BY c.name').all()
    : db.prepare('SELECT c.*, m.role FROM companies c JOIN memberships m ON m.company_id=c.id WHERE m.user_id=? ORDER BY c.name').all(req.user.id);
  const today = new Date().toISOString().slice(0, 10);
  const users = Object.fromEntries(db.prepare('SELECT id, username, full_name FROM users').all().map(u => [u.id, u.full_name || u.username]));
  return list.map(c => {
    let s = {}; try { s = R.summary(c.id, from, to); } catch (e) { s = { error: e.message }; }
    const t = db.prepare(`SELECT COALESCE(SUM(CASE WHEN status IN ('todo','doing','waiting','review') AND due_date<? THEN 1 ELSE 0 END),0) qua_han,
      COALESCE(SUM(CASE WHEN status IN ('todo','doing','waiting','review') THEN 1 ELSE 0 END),0) mo, MIN(CASE WHEN status IN ('todo','doing','waiting','review') THEN due_date END) han_gan FROM tasks WHERE company_id=?`).get(today, c.id);
    return { id: c.id, name: c.name, tax_code: c.tax_code, regime: c.regime, group: c.tt58_group, vat_method: c.vat_method, locked_until: c.locked_until, staff: users[c.staff_id] || '', reviewer: users[c.reviewer_id] || '', ...s, viec_mo: t.mo, viec_qua_han: t.qua_han, han_gan: t.han_gan };
  });
}));
app.post('/api/me/password', wrap(req => {
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(req.user.id);
  if (!verify(String(req.body.old || ''), u.password_hash)) throw new Error('Mật khẩu cũ không đúng');
  const nw = String(req.body.new || '');
  if (nw.length < 8 || !/[A-Za-z]/.test(nw) || !/\d/.test(nw)) throw new Error('Mật khẩu mới tối thiểu 8 ký tự, gồm cả chữ và số');
  if (WEAK.includes(nw.toLowerCase()) || nw === req.body.old) throw new Error('Mật khẩu mới quá dễ đoán hoặc trùng mật khẩu cũ');
  db.prepare('UPDATE users SET password_hash=?, must_change=0 WHERE id=?').run(hash(nw), u.id);
  db.prepare('DELETE FROM sessions WHERE user_id=? AND token<>?').run(u.id, req.cookies.sid || '');
  return { ok: true };
}));

// ---------- Duyệt tài khoản tự đăng ký ----------
// Người duyệt: quản trị hệ thống (mọi DN, mọi quyền) hoặc người có quyền Quản lý ở ít nhất 1 DN
// (chỉ giao được DN mình quản lý, quyền Kế toán hoặc Chỉ xem). Trả về null nếu không có quyền duyệt.
function approverCompanies(user) {
  if (user.is_admin) return { roles: ['quanly', 'ketoan', 'xem'], companies: db.prepare('SELECT id, name, tax_code FROM companies ORDER BY name').all() };
  const cs = db.prepare("SELECT c.id, c.name, c.tax_code FROM companies c JOIN memberships m ON m.company_id=c.id WHERE m.user_id=? AND m.role='quanly' ORDER BY c.name").all(user.id);
  return cs.length ? { roles: ['ketoan', 'xem'], companies: cs } : null;
}
const approverOnly = (req, res, next) => { req.approve = approverCompanies(req.user); return req.approve ? next() : res.status(403).json({ error: 'Chỉ quản trị hoặc quản lý được duyệt tài khoản' }); };
app.get('/api/approvals', approverOnly, wrap(req => ({
  ...req.approve,
  pending: db.prepare("SELECT id, username, full_name, contact, reg_ip, created_at FROM users WHERE status='pending' ORDER BY id").all(),
  recent: db.prepare("SELECT u.id, u.username, u.full_name, u.contact, u.status, u.reviewed_at, u.review_note, r.username reviewer FROM users u LEFT JOIN users r ON r.id=u.reviewed_by WHERE u.reviewed_at IS NOT NULL ORDER BY u.reviewed_at DESC LIMIT 30").all()
})));
const pendingUser = id => { const u = db.prepare("SELECT * FROM users WHERE id=? AND status='pending'").get(id); if (!u) throw new Error('Không tìm thấy yêu cầu đăng ký (có thể đã được người khác xử lý)'); return u; };
app.post('/api/approvals/:id/approve', approverOnly, wrap(req => {
  const u = pendingUser(+req.params.id);
  const allowedC = new Set(req.approve.companies.map(c => c.id));
  const ms = (Array.isArray(req.body.memberships) ? req.body.memberships : []).filter(m => m && m.role);
  if (!ms.length) throw new Error('Chọn ít nhất 1 doanh nghiệp và quyền cho người dùng');
  for (const m of ms) {
    if (!allowedC.has(+m.company_id)) throw new Error('Bạn không có quyền giao doanh nghiệp này');
    if (!req.approve.roles.includes(m.role)) throw new Error('Bạn không được giao quyền này');
  }
  tx(() => {
    db.prepare("UPDATE users SET status='active', active=1, must_change=0, reviewed_by=?, reviewed_at=datetime('now') WHERE id=?").run(req.user.id, u.id);
    for (const m of ms) db.prepare('INSERT OR REPLACE INTO memberships VALUES (?,?,?)').run(u.id, +m.company_id, m.role);
  });
  const names = ms.map(m => `${req.approve.companies.find(c => c.id === +m.company_id).name} (${{ quanly: 'Quản lý', ketoan: 'Kế toán', xem: 'Chỉ xem' }[m.role]})`).join(', ');
  audit(null, req.user.id, 'Duyệt tài khoản', `${u.username} – ${names}`, req.ip); req._audited = true;
  return { ok: true };
}));
app.post('/api/approvals/:id/reject', approverOnly, wrap(req => {
  const u = pendingUser(+req.params.id), note = String(req.body.reason || '').trim().slice(0, 200);
  db.prepare("UPDATE users SET status='rejected', active=0, reviewed_by=?, reviewed_at=datetime('now'), review_note=? WHERE id=?").run(req.user.id, note || null, u.id);
  audit(null, req.user.id, 'Từ chối tài khoản', u.username + (note ? ' – ' + note : ''), req.ip); req._audited = true;
  return { ok: true };
}));

// ---------- Hướng dẫn sử dụng, hỏi đáp ----------
const HA = require('./src/helpai');
app.get('/api/help', wrap(req => ({ articles: HA.articles(), status: HA.status(), is_admin: !!req.user.is_admin })));
app.post('/api/help/ask', async (req, res) => {
  try {
    req._audited = true; // câu hỏi đã ghi ở help_log
    const b = req.body || {}, cidN = +b.company_id || null;
    const company = cidN ? db.prepare('SELECT id, name, regime, tt58_group, vat_method FROM companies WHERE id=?').get(cidN) : null;
    const role = company && (req.user.is_admin ? 'quanly' : db.prepare('SELECT role FROM memberships WHERE user_id=? AND company_id=?').get(req.user.id, company.id)?.role);
    res.json(await HA.ask({ question: b.question, history: b.history, user: req.user, company: role ? company : null, role }));
  } catch (e) { res.status(400).json({ error: e.message }); }
});
app.get('/api/help/log', adminOnly, wrap(() => HA.recent(200)));
app.put('/api/help/key', adminOnly, wrap(req => { const r = HA.saveKey(req.body?.key); audit(null, req.user.id, 'Cài khóa trợ lý AI', req.body?.key ? 'đặt khóa mới' : 'xóa khóa', req.ip); req._audited = true; return r; }));

// ---------- Công việc, hạn nộp hồ sơ (mọi DN được phân quyền) ----------
app.get('/api/tasks', wrap(req => TK.list(req.user, req.query)));
app.post('/api/tasks', wrap(req => TK.create(req.user, req.body || {})));
app.put('/api/tasks/:id', wrap(req => {
  const r = TK.update(req.user, +req.params.id, req.body || {});
  req._audited = 1; audit(r.task.company_id, req.user.id, 'Cập nhật công việc', `${r.task.title}: ${TK.STATUS[r.status]}`, req.ip);
  return { ok: true };
}));
app.delete('/api/tasks/:id', wrap(req => {
  const r = TK.remove(req.user, +req.params.id);
  req._audited = 1; audit(r.task.company_id, req.user.id, 'Xóa công việc', r.task.title, req.ip);
  return { ok: true };
}));

// ---------- Quản trị hệ thống ----------
app.get('/api/admin/users', adminOnly, wrap(() => {
  const users = db.prepare('SELECT id, username, full_name, is_admin, active, contact, totp_on, can_create_company FROM users WHERE status=\'active\' ORDER BY username').all();
  const ms = db.prepare('SELECT * FROM memberships').all();
  return users.map(u => ({ ...u, memberships: ms.filter(m => m.user_id === u.id) }));
}));
app.get('/api/admin/audit', adminOnly, wrap(() => db.prepare('SELECT a.*, u.username, c.name company FROM audit_log a LEFT JOIN users u ON u.id=a.user_id LEFT JOIN companies c ON c.id=a.company_id ORDER BY a.id DESC LIMIT 500').all()));
app.post('/api/admin/users', adminOnly, wrap(req => {
  const b = req.body;
  if (!b.username || !b.password) throw new Error('Nhập tên đăng nhập và mật khẩu');
  if (String(b.password).length < 8) throw new Error('Mật khẩu tạm tối thiểu 8 ký tự');
  const r = db.prepare('INSERT INTO users (username, password_hash, full_name, is_admin, must_change, can_create_company) VALUES (?,?,?,?,1,?)').run(b.username.trim(), hash(b.password), b.full_name || '', b.is_admin ? 1 : 0, b.can_create_company ? 1 : 0);
  return { id: Number(r.lastInsertRowid) };
}));
app.put('/api/admin/users/:id', adminOnly, wrap(req => {
  const b = req.body, id = +req.params.id;
  if (db.prepare("SELECT 1 FROM users WHERE id=? AND coalesce(status,'active')<>'active'").get(id)) throw new Error('Tài khoản đang chờ duyệt: xử lý ở mục Duyệt tài khoản');
  tx(() => {
    const prev = db.prepare('SELECT username, can_create_company FROM users WHERE id=?').get(id);
    db.prepare('UPDATE users SET full_name=?, is_admin=?, active=? WHERE id=?').run(b.full_name || '', b.is_admin ? 1 : 0, b.active === false ? 0 : 1, id);
    if (b.can_create_company !== undefined && prev && !!prev.can_create_company !== !!b.can_create_company) {
      db.prepare('UPDATE users SET can_create_company=? WHERE id=?').run(b.can_create_company ? 1 : 0, id);
      audit(null, req.user.id, b.can_create_company ? 'Cấp quyền tạo DN mới' : 'Thu hồi quyền tạo DN mới', prev.username, req.ip);
    }
    if (b.password) {
      if (String(b.password).length < 8) throw new Error('Mật khẩu tạm tối thiểu 8 ký tự');
      // Quản trị đặt lại mật khẩu cho người khác: người đó phải tự đổi ở lần đăng nhập tới, đăng xuất mọi phiên cũ
      db.prepare('UPDATE users SET password_hash=?, must_change=? WHERE id=?').run(hash(b.password), id === req.user.id ? 0 : 1, id);
      if (id !== req.user.id) db.prepare('DELETE FROM sessions WHERE user_id=?').run(id);
    }
    if (Array.isArray(b.memberships)) {
      db.prepare('DELETE FROM memberships WHERE user_id=?').run(id);
      for (const m of b.memberships) if (m.role) db.prepare('INSERT INTO memberships VALUES (?,?,?)').run(id, +m.company_id, m.role);
    }
    if (b.active === false) db.prepare('DELETE FROM sessions WHERE user_id=?').run(id);
    if (b.reset_2fa) { TOTP.disable(id); audit(null, req.user.id, 'Gỡ xác thực 2 lớp của người dùng', String(id), req.ip); }
  });
  return { ok: true };
}));

function seedCompany(cid, regime) {
  const reg = REGIMES[regime];
  const ins = db.prepare('INSERT OR IGNORE INTO accounts VALUES (?,?,?,?,?)');
  for (const [code, name, parent, nature] of reg.chart) ins.run(cid, code, name, parent, nature);
  db.prepare("INSERT INTO cash_accounts (company_id, name, kind, account_code) VALUES (?, 'Tiền mặt tại quỹ', 'TM', ?)").run(cid, MAP.cash);
  db.prepare("INSERT INTO warehouses (company_id, code, name) VALUES (?, 'KHO01', 'Kho chính')").run(cid);
  const bl = db.prepare('INSERT INTO business_lines (company_id, name, vat_pct, cit_pct) VALUES (?,?,?,?)');
  for (const [n, v, c] of (regime === 'HKD' ? HKD_LINES : DEFAULT_LINES)) bl.run(cid, n, v, c);
}
const COMPANY_FIELDS = ['name', 'tax_code', 'address', 'legal_rep', 'chief_accountant', 'regime', 'tt58_group', 'vat_method', 'cit_method', 'cit_rate', 'start_date', 'vat_period', 'pit_period', 'annual_tasks', 'pay_days'];
function normCompany(b) {
  const o = {}; for (const f of COMPANY_FIELDS) o[f] = b[f] ?? null;
  if (!o.name) throw new Error('Nhập tên doanh nghiệp');
  if (!REGIMES[o.regime]) throw new Error('Chế độ kế toán không hợp lệ');
  if (!REGIMES[o.regime].ready) throw new Error(`${REGIMES[o.regime].name}: đang phát triển (giai đoạn sau)`);
  if (o.regime === 'TT58') {
    o.tt58_group = +o.tt58_group || 1;
    o.vat_method = [3, 4].includes(o.tt58_group) ? 'KT' : 'TT';
    o.cit_method = [2, 4].includes(o.tt58_group) ? 'TN' : 'TL';
  } else if (o.regime === 'HKD') {
    // Nhóm 1: không chịu GTGT, không nộp TNCN (doanh thu năm ≤ 500 triệu); nhóm 2: GTGT và TNCN theo tỷ lệ % doanh thu;
    // nhóm 3: GTGT theo tỷ lệ %, TNCN trên thu nhập tính thuế (Điều 4, 5, 6 Thông tư 152/2025/TT-BTC)
    o.tt58_group = Math.min(3, Math.max(1, +o.tt58_group || 2));
    o.vat_method = 'TT'; o.cit_method = o.tt58_group === 3 ? 'TN' : 'TL';
  } else { o.tt58_group = null; o.vat_method = o.vat_method || 'KT'; o.cit_method = 'TN'; }
  o.cit_rate = o.cit_rate === null || o.cit_rate === '' ? 15 : +o.cit_rate;
  o.vat_period = ['M', 'Q'].includes(o.vat_period) ? o.vat_period : (o.vat_period === '' ? '' : 'Q');
  o.pit_period = ['M', 'Q'].includes(o.pit_period) ? o.pit_period : '';
  o.annual_tasks = o.annual_tasks === null ? 1 : (+o.annual_tasks ? 1 : 0);
  o.pay_days = o.pay_days === null || o.pay_days === '' || o.pay_days === undefined ? 30 : Math.max(0, Math.min(3650, Math.round(+o.pay_days) || 0));
  o.start_date = o.start_date || (o.regime === 'TT200' ? '2025-01-01' : '2027-01-01');
  const maxD = REGIMES[o.regime].max_date;
  if (maxD && o.start_date > maxD) throw new Error(`${REGIMES[o.regime].name}. Ngày bắt đầu hạch toán không được sau ${maxD.split('-').reverse().join('/')}; từ năm 2026 chọn TT 99/2025/TT-BTC.`);
  return o;
}
// Nhân viên phụ trách, người kiểm tra của DN. Quản trị chọn được mọi người dùng (tự cấp quyền Kế toán nếu chưa có);
// quản lý DN chỉ chọn trong số người đã được phân quyền Quản lý / Kế toán ở DN này.
function setStaff(user, c, b) {
  if (b.staff_id === undefined && b.reviewer_id === undefined) return;
  const pick = f => (b[f] === undefined ? c[f] : (+b[f] || null));
  const staff = pick('staff_id'), reviewer = pick('reviewer_id');
  for (const uid of [staff, reviewer]) {
    if (!uid) continue;
    const u = db.prepare("SELECT id, is_admin FROM users WHERE id=? AND active=1 AND status='active'").get(uid);
    if (!u) throw new Error('Người dùng được chọn không tồn tại hoặc đã bị khóa');
    if (u.is_admin) continue;
    const m = db.prepare('SELECT role FROM memberships WHERE user_id=? AND company_id=?').get(uid, c.id);
    if (!m || m.role === 'xem') {
      if (!user.is_admin) throw new Error('Người được chọn chưa có quyền Kế toán hoặc Quản lý ở DN này. Nhờ quản trị phân quyền trước.');
      db.prepare("INSERT OR REPLACE INTO memberships VALUES (?,?,'ketoan')").run(uid, c.id);
    }
  }
  db.prepare('UPDATE companies SET staff_id=?, reviewer_id=? WHERE id=?').run(staff, reviewer, c.id);
  TK.reassignOnStaffChange(c.id, c.staff_id, staff);
}
function createCompany(user, body, ip) {
  const o = normCompany(body);
  const mst = String(o.tax_code || '').replace(/\s/g, '');
  if (!user.is_admin && mst) {
    const dup = db.prepare("SELECT name FROM companies WHERE replace(coalesce(tax_code,''),' ','')=?").get(mst);
    if (dup) throw new Error(`Mã số thuế ${mst} đã có trên phần mềm (${dup.name}). Liên hệ quản trị để được phân quyền vào DN này, không tạo trùng.`);
  }
  return tx(() => {
    const r = db.prepare(`INSERT INTO companies (${COMPANY_FIELDS.join(',')}) VALUES (${COMPANY_FIELDS.map(() => '?').join(',')})`).run(...COMPANY_FIELDS.map(f => o[f]));
    const id = Number(r.lastInsertRowid); seedCompany(id, o.regime);
    if (user.is_admin) setStaff(user, { id, staff_id: null, reviewer_id: null }, body);
    else {
      // Nhân viên tự tạo: tự thành Quản lý DN, là nhân viên phụ trách; người kiểm tra do quản trị/quản lý chọn sau
      db.prepare("INSERT OR REPLACE INTO memberships VALUES (?,?,'quanly')").run(user.id, id);
      setStaff(user, { id, staff_id: null, reviewer_id: null }, { staff_id: user.id });
    }
    audit(id, user.id, 'Tạo doanh nghiệp', `${o.name}${mst ? ' – MST ' + mst : ''}`, ip);
    return { id };
  });
}
app.post('/api/admin/companies', adminOnly, wrap(req => { req._audited = 1; return createCompany(req.user, req.body, req.ip); }));
// Nhân viên được cấp quyền "Được tạo DN mới" (hoặc quản trị)
app.post('/api/companies', wrap(req => {
  if (!req.user.is_admin && !req.user.can_create_company) throw new Error('Tài khoản chưa được cấp quyền tạo doanh nghiệp mới. Liên hệ quản trị.');
  req._audited = 1; return createCompany(req.user, req.body, req.ip);
}));
app.delete('/api/admin/companies/:id', adminOnly, wrap(req => {
  const c = db.prepare('SELECT * FROM companies WHERE id=?').get(+req.params.id);
  if (!c) throw new Error('Không tìm thấy');
  if (req.body?.confirm !== c.tax_code && req.body?.confirm !== c.name) throw new Error('Nhập đúng mã số thuế (hoặc tên DN) để xác nhận xóa');
  db.prepare('DELETE FROM companies WHERE id=?').run(c.id); return { ok: true };
}));

// ---------- Theo doanh nghiệp ----------
const co = express.Router({ mergeParams: true });
app.use('/api/c/:cid', co);
co.use((req, res, next) => {
  const cid = +req.params.cid;
  req.company = db.prepare('SELECT * FROM companies WHERE id=?').get(cid);
  if (!req.company) return res.status(404).json({ error: 'Không tìm thấy doanh nghiệp' });
  req.role = req.user.is_admin ? 'quanly' : db.prepare('SELECT role FROM memberships WHERE user_id=? AND company_id=?').get(req.user.id, cid)?.role;
  if (!req.role) return res.status(403).json({ error: 'Anh/chị không có quyền với doanh nghiệp này' });
  if (req.method !== 'GET' && req.role === 'xem') return res.status(403).json({ error: 'Tài khoản chỉ có quyền xem' });
  next();
});
const managerOnly = (req, res, next) => req.role === 'quanly' ? next() : res.status(403).json({ error: 'Chỉ người quản lý DN được thực hiện' });
const cid = req => req.company.id;
// 6 nhóm S2b + nhóm chi tiết người dùng tự thêm (xếp ngay dưới nhóm gốc), vd { a:..., 'a.3':..., b:... }
function cpGroupsFor(companyId) {
  const subs = db.prepare('SELECT * FROM cp_subgroups WHERE company_id=? ORDER BY name').all(companyId);
  const o = {};
  for (const [k, n] of Object.entries(CP_GROUPS)) { o[k] = n; for (const g of subs.filter(g => g.parent === k)) o[k + '.' + g.id] = g.name; }
  return o;
}

co.get('/meta', wrap(req => ({
  company: req.company, role: req.role, regime: REGIMES_PUBLIC[req.company.regime],
  accounts: db.prepare('SELECT code, name, parent, nature FROM accounts WHERE company_id=? ORDER BY code').all(cid(req)),
  partners: db.prepare('SELECT * FROM partners WHERE company_id=? ORDER BY code').all(cid(req)),
  items: db.prepare('SELECT * FROM items WHERE company_id=? ORDER BY code').all(cid(req)),
  cash: db.prepare('SELECT * FROM cash_accounts WHERE company_id=? ORDER BY kind DESC, id').all(cid(req)),
  lines: db.prepare('SELECT * FROM business_lines WHERE company_id=? ORDER BY id').all(cid(req)),
  whs: db.prepare('SELECT * FROM warehouses WHERE company_id=? ORDER BY code').all(cid(req)),
  cos: db.prepare('SELECT * FROM cost_objects WHERE company_id=? ORDER BY code').all(cid(req)),
  types: P.TYPE_NAMES, thu: P.THU_PURPOSES, chi: P.CHI_PURPOSES, cp_groups: cpGroupsFor(cid(req)), map: mapFor(req.company.regime), books: R.bookList(req.company),
})));

co.get('/members', wrap(req => req.user.is_admin
  ? db.prepare("SELECT id, username, full_name, is_admin FROM users WHERE active=1 AND status='active' ORDER BY full_name, username").all()
  : TK.assignableUsers(req.user, [cid(req)])));
co.put('/settings', managerOnly, wrap(req => {
  const o = normCompany({ ...req.company, ...req.body });
  if (o.regime !== req.company.regime) {
    const used = db.prepare('SELECT 1 FROM journal WHERE company_id=? LIMIT 1').get(cid(req));
    const ok = (['TT58', 'TT133', 'HKD'].includes(o.regime) && ['TT58', 'TT133', 'HKD'].includes(req.company.regime)) || (req.company.regime === 'TT200' && o.regime === 'TT99');
    if (used && !ok) throw new Error('DN đã có dữ liệu, chỉ được chuyển giữa TT58, TT133 và hộ kinh doanh, hoặc từ TT200 sang TT99');
    const ins = db.prepare('INSERT INTO accounts VALUES (?,?,?,?,?) ON CONFLICT DO UPDATE SET name=excluded.name');
    for (const [code, name, parent, nature] of REGIMES[o.regime].chart) ins.run(cid(req), code, name, parent, nature);
  }
  tx(() => {
    db.prepare(`UPDATE companies SET ${COMPANY_FIELDS.map(f => f + '=?').join(',')} WHERE id=?`).run(...COMPANY_FIELDS.map(f => o[f]), cid(req));
    setStaff(req.user, req.company, req.body);
  });
  return { ok: true };
}));
co.put('/lock', managerOnly, wrap(req => {
  db.prepare('UPDATE companies SET locked_until=? WHERE id=?').run(req.body.locked_until || null, cid(req));
  req._audited = 1; audit(cid(req), req.user.id, 'Khóa sổ', req.body.locked_until ? 'đến ' + req.body.locked_until : 'mở khóa', req.ip);
  return { ok: true };
}));

// Danh mục chung: partners, items, cash_accounts, business_lines
const CATALOGS = {
  partners: ['code', 'name', 'tax_code', 'address', 'phone', 'is_customer', 'is_supplier', 'is_employee', 'pay_days'],
  items: ['code', 'name', 'unit', 'kind', 'sale_price', 'vat_rate', 'bl_id', 'wh_id'],
  warehouses: ['code', 'name', 'address'],
  cost_objects: ['code', 'name', 'kind'],
  cash_accounts: ['name', 'kind', 'bank_no', 'bank_name', 'account_code'],
  business_lines: ['name', 'vat_pct', 'cit_pct'],
  cp_subgroups: ['parent', 'name'],
};
for (const [t, fields] of Object.entries(CATALOGS)) {
  const fix = (b) => {
    const o = {}; for (const f of fields) o[f] = b[f] === '' || b[f] === undefined ? null : b[f];
    if (t === 'cash_accounts') { o.kind = o.kind === 'NH' ? 'NH' : 'TM'; o.account_code = o.kind === 'NH' ? MAP.bank : MAP.cash; }
    for (const f of ['is_customer', 'is_supplier', 'is_employee']) if (f in o) o[f] = o[f] ? 1 : 0;
    if (!o.name) throw new Error('Nhập tên');
    if (t === 'cp_subgroups') {
      if (!CP_GROUPS[o.parent]) throw new Error('Chọn nhóm chi phí theo mẫu S2b (a, b, c, d, đ, e)');
      o.name = String(o.name).trim().slice(0, 120);
    }
    return o;
  };
  co.get('/' + t, wrap(req => db.prepare(`SELECT * FROM ${t} WHERE company_id=? ORDER BY ${['cash_accounts', 'business_lines'].includes(t) ? 'id' : t === 'cp_subgroups' ? 'parent, name' : 'code'}`).all(cid(req))));
  co.post('/' + t, wrap(req => {
    const o = fix(req.body);
    if (t === 'cp_subgroups' && db.prepare('SELECT 1 FROM cp_subgroups WHERE company_id=? AND parent=? AND lower(name)=lower(?)').get(cid(req), o.parent, o.name)) throw new Error('Nhóm chi phí này đã có');
    const r = db.prepare(`INSERT INTO ${t} (company_id, ${fields.join(',')}) VALUES (?, ${fields.map(() => '?').join(',')})`).run(cid(req), ...fields.map(f => o[f]));
    return { id: Number(r.lastInsertRowid) };
  }));
  co.put('/' + t + '/:id', wrap(req => {
    const o = fix(req.body);
    if (t === 'cp_subgroups') {
      const g = db.prepare('SELECT * FROM cp_subgroups WHERE id=? AND company_id=?').get(+req.params.id, cid(req));
      if (g && g.parent !== o.parent && cpUsed(cid(req), g)) throw new Error('Nhóm đã phát sinh nghiệp vụ, không đổi nhóm S2b được (chỉ sửa tên)');
    }
    db.prepare(`UPDATE ${t} SET ${fields.map(f => f + '=?').join(',')} WHERE id=? AND company_id=?`).run(...fields.map(f => o[f]), +req.params.id, cid(req));
    return { ok: true };
  }));
  co.delete('/' + t + '/:id', wrap(req => {
    if (t === 'cp_subgroups') {
      const g = db.prepare('SELECT * FROM cp_subgroups WHERE id=? AND company_id=?').get(+req.params.id, cid(req));
      if (g && cpUsed(cid(req), g)) throw new Error('Nhóm đã được dùng trên chứng từ, không xóa được');
      db.prepare('DELETE FROM cp_subgroups WHERE id=? AND company_id=?').run(+req.params.id, cid(req));
      return { ok: true };
    }
    const cols = { partners: ['partner_id', 'debit_partner_id', 'credit_partner_id'], items: ['item_id'], cash_accounts: ['debit_cash_id', 'credit_cash_id'], business_lines: ['bl_id'], warehouses: ['debit_wh_id', 'credit_wh_id'], cost_objects: ['cost_object_id'] }[t];
    const used = db.prepare(`SELECT 1 FROM journal WHERE company_id=? AND (${cols.map(c => c + '=?').join(' OR ')}) LIMIT 1`).get(cid(req), ...cols.map(() => +req.params.id));
    if (used) throw new Error('Đã phát sinh nghiệp vụ, không xóa được');
    db.prepare(`DELETE FROM ${t} WHERE id=? AND company_id=?`).run(+req.params.id, cid(req));
    return { ok: true };
  }));
}

function cpUsed(companyId, g) {
  const k = g.parent + '.' + g.id;
  return db.prepare(`SELECT 1 FROM journal WHERE company_id=? AND cp_group=?
    UNION ALL SELECT 1 FROM voucher_lines l JOIN vouchers v ON v.id=l.voucher_id WHERE v.company_id=? AND l.cp_group=?
    UNION ALL SELECT 1 FROM einv_rules WHERE company_id=? AND cp_group=? LIMIT 1`).get(companyId, k, companyId, k, companyId, k);
}

// Tài khoản chi tiết (TT133)
co.post('/accounts', managerOnly, wrap(req => {
  const { code, name, parent } = req.body;
  const p = db.prepare('SELECT * FROM accounts WHERE company_id=? AND code=?').get(cid(req), parent);
  if (!p) throw new Error('Tài khoản cấp trên không tồn tại');
  if (!String(code).startsWith(parent) || code === parent) throw new Error('Số hiệu TK chi tiết phải bắt đầu bằng TK cấp trên');
  if (db.prepare('SELECT 1 FROM journal WHERE company_id=? AND (debit=? OR credit=?) LIMIT 1').get(cid(req), parent, parent)) throw new Error('TK cấp trên đã phát sinh, không mở thêm TK chi tiết được');
  db.prepare('INSERT INTO accounts VALUES (?,?,?,?,?)').run(cid(req), code, name, parent, p.nature);
  return { ok: true };
}));

// Chứng từ
co.get('/vouchers', wrap(req => {
  const q = req.query; const args = [cid(req)]; let w = 'v.company_id=?';
  if (q.type) { w += ' AND v.type=?'; args.push(q.type); }
  if (q.from) { w += ' AND v.date>=?'; args.push(q.from); }
  if (q.to) { w += ' AND v.date<=?'; args.push(q.to); }
  if (q.q) { w += ' AND (v.number LIKE ? OR v.description LIKE ? OR p.name LIKE ? OR v.invoice_no LIKE ?)'; const s = `%${q.q}%`; args.push(s, s, s, s); }
  const list = db.prepare(`SELECT v.*, p.name partner_name, u.username created_by_name FROM vouchers v LEFT JOIN partners p ON p.id=v.partner_id LEFT JOIN users u ON u.id=v.created_by WHERE ${w} ORDER BY v.date DESC, v.id DESC LIMIT 1000`).all(...args);
  const n = FL.counts(cid(req), list.map(v => v.id)); for (const v of list) v.files = n[v.id] || 0;
  return list;
}));
// Đính kèm chứng từ gốc
const FL = require('./src/files');
co.use('/files', (req, res, next) => (String(req.query.ref_type || req.body?.ref_type || '') === 'contract' && !req.user.is_admin ? res.status(403).json({ error: 'Chỉ quản trị xem hồ sơ hợp đồng' }) : next()));
co.get('/files', wrap(req => FL.list(cid(req), req.query.voucher_id ? { voucher_id: +req.query.voucher_id } : { ref_type: String(req.query.ref_type || ''), ref_id: +req.query.ref_id })));
co.post('/files', wrap(req => {
  if (req.role === 'xem') throw new Error('Tài khoản chỉ có quyền xem');
  const b = req.body || {}, ref = b.voucher_id ? { voucher_id: +b.voucher_id } : { ref_type: String(b.ref_type || ''), ref_id: +b.ref_id };
  if (!ref.voucher_id && !(ref.ref_type && ref.ref_id)) throw new Error('Thiếu chứng từ cần đính kèm');
  const fl = (Array.isArray(b.files) ? b.files : []).slice(0, 20);
  for (const f of fl) { const ext = String(f.name || '').split('.').pop().toLowerCase(); if (!FL.TYPES[ext]) throw new Error(`Không nhận loại file .${ext} (${f.name}). Chỉ nhận: ${Object.keys(FL.TYPES).join(', ')}`); }
  const out = fl.map(f => FL.add(req.company, req.user.id, ref, f));
  req._audited = 1; audit(cid(req), req.user.id, 'Đính kèm file', out.map(f => f.name).join(', ').slice(0, 300), req.ip);
  return out;
}));
co.get('/files/:id', (req, res) => {
  try { const a = FL.get(cid(req), req.params.id); if (a.ref_type === 'contract' && !req.user.is_admin) throw new Error('Không có quyền'); res.set({ 'Content-Type': a.mime || 'application/octet-stream', 'Content-Disposition': `${/^(image|application\/pdf)/.test(a.mime) && !req.query.dl ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(a.name)}`, 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox" }); res.sendFile(a.abs); }
  catch (e) { res.status(404).json({ error: e.message }); }
});
co.delete('/files/:id', wrap(req => { if (req.role === 'xem') throw new Error('Tài khoản chỉ có quyền xem'); if (FL.get(cid(req), req.params.id).ref_type === 'contract' && !req.user.is_admin) throw new Error('Không có quyền'); const a = FL.remove(cid(req), req.params.id); req._audited = 1; audit(cid(req), req.user.id, 'Xóa file đính kèm', a.name, req.ip); return { ok: true }; }));
co.get('/vouchers/next/:type', wrap(req => ({ number: P.nextNumber(cid(req), req.params.type) })));
co.get('/vouchers/:id', wrap(req => {
  const v = db.prepare('SELECT * FROM vouchers WHERE id=? AND company_id=?').get(+req.params.id, cid(req));
  if (!v) throw new Error('Không tìm thấy chứng từ');
  v.lines = db.prepare('SELECT * FROM voucher_lines WHERE voucher_id=? ORDER BY id').all(v.id);
  v.entries = db.prepare('SELECT debit, credit, amount, description, src FROM journal WHERE voucher_id=? ORDER BY id').all(v.id);
  return v;
}));
co.post('/vouchers', wrap(req => ({ id: P.saveVoucher(req.company, req.user.id, req.body) })));
co.put('/vouchers/:id', wrap(req => ({ id: P.saveVoucher(req.company, req.user.id, { ...req.body, _edit: true }, +req.params.id) })));
// ---------- TSCĐ, chi phí chờ phân bổ, khấu hao ----------
const AS = require('./src/assets');
const AF = ['code', 'name', 'kind', 'asset_account', 'dep_account', 'exp_account', 'cost', 'start_date', 'months', 'accum_open', 'cost_object_id', 'method', 'stop_date', 'note'];
co.get('/assets', wrap(req => AS.withCost(db.prepare(`SELECT a.*, (SELECT COALESCE(SUM(amount),0) FROM dep_entries e WHERE e.asset_id=a.id) posted, (SELECT number FROM vouchers v WHERE v.id=a.voucher_id) vnumber FROM assets a WHERE company_id=? ORDER BY kind DESC, code`).all(cid(req)), AS.linkedCost(cid(req)))));
co.post('/assets', wrap(req => {
  const o = AS.defaults(req.company, Object.fromEntries(AF.map(f => [f, req.body[f] === '' ? null : req.body[f] ?? null])));
  const r = db.prepare(`INSERT INTO assets (company_id, ${AF.join(',')}) VALUES (?, ${AF.map(() => '?').join(',')})`).run(cid(req), ...AF.map(f => o[f]));
  return { id: Number(r.lastInsertRowid) };
}));
co.put('/assets/:id', wrap(req => {
  const cur = db.prepare('SELECT * FROM assets WHERE id=? AND company_id=?').get(+req.params.id, cid(req));
  if (!cur) throw new Error('Không tìm thấy');
  const b = Object.fromEntries(AF.map(f => [f, req.body[f] === '' ? null : req.body[f] ?? null]));
  if (cur.voucher_id) for (const f of ['kind', 'cost', 'months', 'asset_account', 'start_date']) b[f] = f === 'start_date' ? (b.start_date || cur.start_date) : cur[f]; // ghi tăng từ chứng từ: nguyên giá, số tháng, TK lấy theo chứng từ
  const o = AS.defaults(req.company, b, !!cur.voucher_id);
  db.prepare(`UPDATE assets SET ${AF.map(f => f + '=?').join(',')} WHERE id=? AND company_id=?`).run(...AF.map(f => o[f]), +req.params.id, cid(req));
  return { ok: true };
}));
co.delete('/assets/:id', wrap(req => {
  if (db.prepare('SELECT voucher_id FROM assets WHERE id=? AND company_id=?').get(+req.params.id, cid(req))?.voucher_id) throw new Error('Tài sản ghi tăng từ chứng từ: xóa hoặc sửa dòng trên chứng từ gốc');
  if (db.prepare('SELECT 1 FROM dep_entries WHERE asset_id=? AND company_id=? LIMIT 1').get(+req.params.id, cid(req))) throw new Error('Đã trích khấu hao / phân bổ, không xóa được. Nhập "Ngày thôi trích" nếu đã thanh lý hoặc ngừng sử dụng.');
  db.prepare('DELETE FROM assets WHERE id=? AND company_id=?').run(+req.params.id, cid(req)); return { ok: true };
}));
co.get('/depreciation', wrap(req => AS.preview(req.company, req.query.period)));
co.post('/depreciation', wrap(req => AS.run(req.company, req.user.id, req.body.period)));

co.delete('/vouchers/:id', wrap(req => {
  const v = db.prepare('SELECT * FROM vouchers WHERE id=? AND company_id=?').get(+req.params.id, cid(req));
  if (!v) throw new Error('Không tìm thấy chứng từ');
  if (req.company.locked_until && v.date <= req.company.locked_until) throw new Error('Chứng từ thuộc kỳ đã khóa sổ');
  const att = db.prepare('SELECT id FROM attachments WHERE company_id=? AND voucher_id=?').all(cid(req), v.id);
  tx(() => { AS.beforeVoucherDelete(cid(req), v.id); db.prepare('DELETE FROM vouchers WHERE id=?').run(v.id); });
  for (const a of att) { try { FL.remove(cid(req), a.id); } catch { } }
  req._audited = 1; audit(cid(req), req.user.id, 'Xóa chứng từ', `${v.type} ${v.number} ngày ${v.date}`, req.ip);
  return { ok: true };
}));

co.post('/closing', wrap(req => ({ id: P.closingEntries(req.company, req.user.id, req.body.from, req.body.to) })));

// Số dư đầu kỳ
co.get('/openings', wrap(req => db.prepare("SELECT * FROM journal WHERE company_id=? AND src='open' ORDER BY id").all(cid(req))));
co.put('/openings', wrap(req => { saveOpenings(req.company, req.body.rows || []); return { ok: true }; }));
function saveOpenings(company, rows) {
  const cid = () => company.id;
  if (company.locked_until) throw new Error('DN đã khóa sổ, không sửa số dư đầu kỳ được');
  const items = new Map(db.prepare('SELECT * FROM items WHERE company_id=?').all(cid()).map(i => [i.id, i]));
  const cash = new Map(db.prepare('SELECT * FROM cash_accounts WHERE company_id=?').all(cid()).map(i => [i.id, i]));
  tx(() => {
    db.prepare("DELETE FROM journal WHERE company_id=? AND src='open'").run(cid());
    const defWh = db.prepare('SELECT MIN(id) id FROM warehouses WHERE company_id=?').get(cid())?.id || null;
    const ins = db.prepare(`INSERT INTO journal (company_id, src, date, debit, credit, amount, description, partner_id, item_id, qty, debit_cash_id, credit_cash_id, kind, debit_partner_id, credit_partner_id, debit_wh_id) VALUES (?, 'open', '1900-01-01', ?, ?, ?, 'Số dư đầu kỳ', ?, ?, ?, ?, NULL, ?, ?, ?, ?)`);
    for (const r of rows) {
      let acc = r.account; const amt = Math.round(+r.amount || 0); if (!amt && !+r.qty) continue;
      let cashId = null, kind = 'open';
      if (r.item_id) { const it = items.get(+r.item_id); acc = MAP.stock[it.kind]; kind = 'open_stock'; }
      if (r.cash_account_id) { const c = cash.get(+r.cash_account_id); acc = c.account_code; cashId = c.id; }
      if (!acc) throw new Error('Thiếu tài khoản cho số dư đầu kỳ');
      const side = r.side === 'C' ? 'C' : 'D';
      const pid = r.partner_id ? +r.partner_id : null;
      ins.run(cid(), side === 'D' ? acc : '000', side === 'D' ? '000' : acc, amt, pid, r.item_id ? +r.item_id : null, +r.qty || 0, cashId, kind,
        side === 'D' ? pid : null, side === 'C' ? pid : null, kind === 'open_stock' ? (+r.wh_id || +items.get(+r.item_id)?.wh_id || defWh) : null);
    }
  });
}

// ---------- Nhập từ Excel: danh mục, số dư đầu kỳ ----------
const IM = require('./src/importer');
const fileBuf = b => { if (!b || !b.file) throw new Error('Chưa chọn file'); return Buffer.from(String(b.file).replace(/^data:[^,]*,/, ''), 'base64'); };
co.get('/import/template', (req, res) => {
  res.set({ 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="MauNhapLieu_KetoanATA.xlsx"` });
  res.send(IM.template(req.company));
});
// ---------- Nhập hóa đơn điện tử (XML, zip, Excel danh sách từ cổng TCT) ----------
const EI = require('./src/einvoice');
co.post('/import/einvoice', (req, res) => {
  try {
    const b = req.body || {}, files = Array.isArray(b.files) ? b.files : [];
    if (!files.length) throw new Error('Chưa chọn file');
    if (!b.apply) return res.json(EI.analyze(req.company, files, b.dir || null));
    if (req.role === 'xem') throw new Error('Tài khoản chỉ có quyền xem');
    const r = EI.apply(req.company, req.user.id, files, { selected: b.selected || [], maps: b.maps || {}, forceDir: b.dir || null, payment: b.payment || {} });
    req._audited = 1; audit(cid(req), req.user.id, 'Nhập hóa đơn điện tử', `${r.created} hóa đơn từ ${files.map(f => f.name).join(', ')}`.slice(0, 300), req.ip);
    res.json(r);
  } catch (e) { res.status(400).json({ error: e.message }); }
});
// ---------- Nhập sao kê ngân hàng (Excel) -> chứng từ báo có / báo nợ ----------
const BK = require('./src/bank');
co.post('/import/bank', (req, res) => {
  try {
    const b = req.body || {}, buf = fileBuf(b);
    if (!b.apply) return res.json(BK.analyze(req.company, b.cash_account_id, buf));
    if (req.role === 'xem') throw new Error('Tài khoản chỉ có quyền xem');
    const r = BK.apply(req.company, req.user.id, b.cash_account_id, buf, b.selected || [], b.decisions || {});
    req._audited = 1; audit(cid(req), req.user.id, 'Nhập sao kê ngân hàng', `${b.name || ''}: ${r.created} chứng từ, ${r.skipped} dòng bỏ qua`.slice(0, 300), req.ip);
    res.json(r);
  } catch (e) { res.status(400).json({ error: e.message }); }
});
co.post('/import/catalog', (req, res) => {
  try {
    const apply = !!req.body.apply;
    if (apply && req.body.has_openings && req.role !== 'quanly' && req.company.locked_until) throw new Error('DN đã khóa sổ');
    const r = IM.run(req.company, fileBuf(req.body), { apply, target: req.body.target || null, saveOpenings });
    if (apply) { req._audited = 1; audit(cid(req), req.user.id, 'Nhập Excel', `${req.body.name || ''}: ` + r.report.map(x => `${x.sheet} +${x.add}/~${x.update}`).join(', '), req.ip); }
    res.json(r);
  } catch (e) { res.status(400).json({ error: e.message, errors: e.errors }); }
});

// Sổ sách, báo cáo
co.get('/reports/:key', wrap(req => R.run(cid(req), req.params.key, req.query)));
co.get('/checks', wrap(req => require('./src/checks').run(req.company, req.query.from || '1900-01-01', req.query.to || '2999-12-31')));
// Tờ khai thuế GTGT 01/GTGT, 04/GTGT (TT 89/2026/TT-BTC)
const VR = require('./src/vatreturn');
const vrQ = q => { let ov = {}; try { ov = q.ov ? JSON.parse(q.ov) : {}; } catch { } return { from: q.from, kind: q.kind, ov, lan: Math.max(0, Math.min(99, +q.lan || 0)), cqt: String(q.cqt || '').slice(0, 10) }; };
co.get('/vat-return', wrap(req => VR.build(req.company, vrQ(req.query))));
co.get('/vat-return/xml', (req, res) => {
  try {
    const r = VR.xml(req.company, vrQ(req.query));
    audit(cid(req), req.user.id, 'Xuất XML tờ khai GTGT', r.name, req.ip);
    res.set({ 'Content-Type': 'application/xml; charset=utf-8', 'Content-Disposition': `attachment; filename="${r.name}"` }).send(r.xml);
  } catch (e) { res.status(400).json({ error: e.message }); }
});
// In phiếu thu, chi, nhập kho, xuất kho
co.get('/print-docs', wrap(req => require('./src/printdocs').docs(req.company, {
  vids: req.query.vid ? String(req.query.vid).split(',').map(Number).filter(Boolean).slice(0, 500) : null,
  from: req.query.from || '1900-01-01', to: req.query.to || '2999-12-31', kinds: req.query.kinds ? String(req.query.kinds).split(',') : null })));
// Thuế TNDN: tạm tính quý, quyết toán năm (Luật 67/2025/QH15, Mẫu 03/TNDN TT 89/2026/TT-BTC)
const CIT = require('./src/cit');
co.get('/cit', wrap(req => CIT.build(req.company, +req.query.year)));
co.put('/cit/:year', wrap(req => { const y = +req.params.year; if (!(y >= 2000 && y <= 2100)) throw new Error('Năm không hợp lệ'); CIT.save(cid(req), y, req.body || {}, req.user.id); audit(cid(req), req.user.id, 'Lưu số liệu quyết toán TNDN', String(y), req.ip); return CIT.build(req.company, y); }));
// Tiền lương, bảo hiểm, thuế TNCN
const PR = require('./src/payroll');
const noHC = req => { if (req.company.regime === 'TT24') throw new Error('Đơn vị HCSN (TT24) chưa hỗ trợ bảng lương trong phần mềm'); };
co.get('/payroll/employees', wrap(req => PR.listEmp(cid(req))));
co.post('/payroll/employees', wrap(req => { noHC(req); const id = PR.saveEmp(req.company, req.body || {}); audit(cid(req), req.user.id, 'Thêm nhân viên', req.body?.name, req.ip); return { id }; }));
co.put('/payroll/employees/:id', wrap(req => ({ id: PR.saveEmp(req.company, req.body || {}, +req.params.id) })));
co.delete('/payroll/employees/:id', wrap(req => PR.removeEmp(cid(req), +req.params.id)));
co.get('/payroll/cfg', wrap(req => ({ cfg: PR.cfg(cid(req)), defaults: PR.DEFAULT_CFG })));
co.put('/payroll/cfg', managerOnly, wrap(req => { audit(cid(req), req.user.id, 'Sửa tham số tính lương', '', req.ip); return PR.saveCfg(cid(req), req.body || {}); }));
co.get('/payroll/pit', wrap(req => PR.pitReport(req.company, String(req.query.from || ''), String(req.query.to || ''))));
co.get('/payroll/:period', wrap(req => { noHC(req); return PR.preview(req.company, req.params.period, null); }));
co.post('/payroll/:period/preview', wrap(req => PR.preview(req.company, req.params.period, req.body?.inputs || null)));
co.post('/payroll/:period', wrap(req => { noHC(req); const r = PR.post(req.company, req.user.id, req.params.period, req.body?.inputs || null); audit(cid(req), req.user.id, 'Lập bảng lương, hạch toán', req.params.period, req.ip); return r; }));
co.delete('/payroll/:period', wrap(req => { const r = PR.removePayroll(req.company, req.params.period); audit(cid(req), req.user.id, 'Xóa bảng lương', req.params.period, req.ip); return r; }));
co.get('/dashboard', wrap(req => R.dashboard(cid(req), req.query.from, req.query.to)));
co.get('/audit', managerOnly, wrap(req => db.prepare('SELECT a.*, u.username FROM audit_log a LEFT JOIN users u ON u.id=a.user_id WHERE company_id=? ORDER BY a.id DESC LIMIT 300').all(cid(req))));

app.get(/^\/(?!api).*/, (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

const PORT = process.env.PORT || 3000, HOST = process.env.HOST || '0.0.0.0';
if (require.main === module) app.listen(PORT, HOST, () => {
  console.log(`Phần mềm kế toán ATA đang chạy: http://localhost:${PORT}`);
  const ips = Object.values(require('os').networkInterfaces()).flat().filter(i => i && i.family === 'IPv4' && !i.internal).map(i => i.address);
  if (ips.length) console.log('Máy khác cùng mạng nội bộ truy cập: ' + ips.map(ip => `http://${ip}:${PORT}`).join('  '));
  console.log('Giữ cửa sổ này mở trong khi sử dụng. Đóng cửa sổ để tắt phần mềm.');
});
module.exports = app;
