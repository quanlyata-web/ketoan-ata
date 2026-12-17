'use strict';
// Lấy hóa đơn điện tử trực tiếp từ cổng hoadondientu.gdt.gov.vn (Cục Thuế) bằng tài khoản tra cứu của DN
//  - Đăng nhập: GET /api/captcha -> {key, content(svg)}; người dùng tự gõ mã xác nhận; POST /api/security-taxpayer/authenticate -> {token}
//    (phần mềm KHÔNG tự giải mã xác nhận; mỗi lần đăng nhập người dùng gõ mã một lần, sau đó dùng phiên đăng nhập để tải hóa đơn)
//  - Danh sách: /query/invoices/purchase|sold (HĐ có mã, không mã), /sco-query/invoices/... (HĐ khởi tạo từ máy tính tiền)
//  - Tải XML gốc: /query/invoices/export-xml (file zip có invoice.xml); không tải được thì dựng XML từ /query/invoices/detail
// Mật khẩu lưu mã hóa AES-256-GCM, khóa nằm ở file data/gdt.key (không nằm trong CSDL, không lên git).
const https = process.env.GDT_HTTP ? require('http') : require('https'); // GDT_HTTP: chỉ dùng khi kiểm thử với máy chủ giả lập
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { db, DB_PATH } = require('./db');

const HOST = process.env.GDT_HOST || 'hoadondientu.gdt.gov.vn', PORT = +process.env.GDT_PORT || 443, BASE = process.env.GDT_BASE ?? '/api';
db.exec(`CREATE TABLE IF NOT EXISTS gdt_accounts (
  company_id INTEGER PRIMARY KEY REFERENCES companies(id) ON DELETE CASCADE,
  username TEXT NOT NULL, pass_enc TEXT, last_sync TEXT, last_result TEXT, updated_by INTEGER, updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);`);

// ---------- Mã hóa mật khẩu ----------
let KEY = null;
function key() {
  if (KEY) return KEY;
  const f = process.env.GDT_KEY_FILE || path.join(path.dirname(path.resolve(DB_PATH)), 'gdt.key');
  if (!fs.existsSync(f)) fs.writeFileSync(f, crypto.randomBytes(32).toString('base64'), { mode: 0o600 });
  KEY = Buffer.from(fs.readFileSync(f, 'utf8').trim(), 'base64');
  if (KEY.length !== 32) throw new Error('File khóa gdt.key không hợp lệ');
  return KEY;
}
function enc(s) { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key(), iv); const e = Buffer.concat([c.update(String(s), 'utf8'), c.final()]); return [iv, c.getAuthTag(), e].map(b => b.toString('base64')).join('.'); }
function dec(s) { const [iv, tag, e] = String(s).split('.').map(x => Buffer.from(x, 'base64')); const d = crypto.createDecipheriv('aes-256-gcm', key(), iv); d.setAuthTag(tag); return Buffer.concat([d.update(e), d.final()]).toString('utf8'); }

function getAccount(cid) {
  const a = db.prepare('SELECT * FROM gdt_accounts WHERE company_id=?').get(cid);
  return a ? { username: a.username, has_password: !!a.pass_enc, last_sync: a.last_sync, last_result: a.last_result ? JSON.parse(a.last_result) : null } : null;
}
function saveAccount(cid, b, uid) {
  const u = String(b.username || '').trim();
  if (!u) throw new Error('Nhập tên đăng nhập (thường là MST của DN)');
  const old = db.prepare('SELECT pass_enc FROM gdt_accounts WHERE company_id=?').get(cid);
  const pe = b.password ? enc(b.password) : old?.pass_enc || null;
  db.prepare(`INSERT INTO gdt_accounts (company_id, username, pass_enc, updated_by, updated_at) VALUES (?,?,?,?,CURRENT_TIMESTAMP)
    ON CONFLICT(company_id) DO UPDATE SET username=excluded.username, pass_enc=excluded.pass_enc, updated_by=excluded.updated_by, updated_at=CURRENT_TIMESTAMP`).run(cid, u, pe, uid);
  TOKENS.delete(cid);
  return getAccount(cid);
}
function removeAccount(cid) { db.prepare('DELETE FROM gdt_accounts WHERE company_id=?').run(cid); TOKENS.delete(cid); }

// ---------- HTTP ----------
const sleep = ms => new Promise(r => setTimeout(r, ms));
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
function req(method, p, { token, body, binary, timeout = 30000 } = {}) {
  return new Promise((resolve, reject) => {
    const data = body ? Buffer.from(JSON.stringify(body)) : null;
    const r = https.request({ host: HOST, port: PORT, method, path: BASE + p, timeout, headers: {
      'User-Agent': UA, Accept: binary ? '*/*' : 'application/json, text/plain, */*', Origin: 'https://hoadondientu.gdt.gov.vn', Referer: 'https://hoadondientu.gdt.gov.vn/',
      ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(data ? { 'Content-Type': 'application/json', 'Content-Length': data.length } : {}) } }, res => {
      const chunks = []; res.on('data', c => chunks.push(c)); res.on('end', () => {
        const buf = Buffer.concat(chunks);
        if (binary && res.statusCode === 200) return resolve(buf);
        let j = null; try { j = JSON.parse(buf.toString('utf8')); } catch { }
        if (res.statusCode >= 400) { const e = new Error(gdtMsg(res.statusCode, j, buf)); e.status = res.statusCode; return reject(e); }
        resolve(j ?? buf);
      });
    });
    r.on('timeout', () => r.destroy(new Error('Cổng hóa đơn điện tử không phản hồi (quá thời gian chờ)')));
    r.on('error', e => reject(/CERT|certificate|SELF_SIGNED|UNABLE_TO_VERIFY/i.test(e.code + e.message) ? new Error('Lỗi chứng chỉ bảo mật khi kết nối cổng thuế: ' + e.message) : /ENOTFOUND|ECONNREFUSED|ETIMEDOUT|ECONNRESET/.test(e.code || '') ? new Error('Không kết nối được cổng hóa đơn điện tử (' + e.code + ')') : e));
    if (data) r.write(data); r.end();
  });
}
function gdtMsg(st, j, buf) {
  const m = j?.message || j?.error || (typeof j === 'string' ? j : '') || buf.toString('utf8').slice(0, 200);
  if (st === 401) return 'Phiên đăng nhập cổng thuế đã hết hạn hoặc chưa đăng nhập';
  if (st === 429) return 'Cổng thuế báo gửi quá nhiều yêu cầu, chờ vài phút rồi thử lại';
  return `Cổng thuế báo lỗi ${st}${m ? ': ' + m : ''}`;
}

// ---------- Đăng nhập ----------
const TOKENS = new Map(); // company_id -> { token, exp }
async function captcha() { const c = await req('GET', '/captcha'); if (!c?.key || !c?.content) throw new Error('Không lấy được mã xác nhận từ cổng thuế'); return c; }
async function authenticate(user, pass, cvalue, ckey) {
  const r = await req('POST', '/security-taxpayer/authenticate', { body: { username: user, password: pass, cvalue, ckey } });
  if (!r?.token) throw new Error('Cổng thuế không trả về phiên đăng nhập');
  return r.token;
}
const badCaptcha = e => /captcha|mã xác (nhận|thực)|ma xac/i.test(e.message);

// Đăng nhập bằng mã xác nhận người dùng tự gõ. Chưa có mã -> trả về ảnh mã xác nhận để hiện cho người dùng.
async function login(cid, manual) {
  const a = db.prepare('SELECT * FROM gdt_accounts WHERE company_id=?').get(cid);
  if (!a || !a.pass_enc) throw new Error('Chưa khai báo tài khoản cổng hóa đơn điện tử của DN');
  if (manual?.ckey && manual?.cvalue) {
    try {
      const token = await authenticate(a.username, dec(a.pass_enc), String(manual.cvalue).trim(), manual.ckey);
      TOKENS.set(cid, { token, exp: Date.now() + 25 * 60e3 }); return { token };
    } catch (e) { if (!badCaptcha(e)) throw e; const c = await captcha(); return { need_captcha: true, ckey: c.key, svg: c.content, msg: 'Mã xác nhận không đúng, vui lòng nhập lại' }; }
  }
  const c = await captcha();
  return { need_captcha: true, ckey: c.key, svg: c.content };
}

// ---------- Truy vấn ----------
const dmy = (d, end) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}T${end ? '23:59:59' : '00:00:00'}`;
function months(from, to) { // cổng giới hạn khoảng tìm kiếm trong 1 tháng
  const out = []; let a = from;
  while (a <= to) { const [y, m] = a.split('-').map(Number); const last = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); const b = last < to ? last : to; out.push([a, b]); a = new Date(Date.parse(b) + 864e5).toISOString().slice(0, 10); }
  return out;
}
const SOURCES = { MUA: [['query', 'purchase', 5], ['query', 'purchase', 6], ['sco-query', 'purchase', 8]], BAN: [['query', 'sold', null], ['sco-query', 'sold', null]] };
async function list(token, dir, from, to) {
  const all = [];
  for (const [a, b] of months(from, to)) for (const [base, kind, ttxly] of SOURCES[dir]) {
    let state = '', guard = 0;
    do {
      const search = `tdlap=ge=${dmy(a)};tdlap=le=${dmy(b, true)}${ttxly ? ';ttxly==' + ttxly : ''}`;
      const q = `/${base}/invoices/${kind}?sort=tdlap:desc,khmshdon:asc,shdon:desc&size=50&search=${encodeURIComponent(search)}${state ? '&state=' + encodeURIComponent(state) : ''}`;
      let r;
      try { r = await req('GET', q, { token }); } catch (e) { if (e.status === 404 || e.status === 400) break; throw e; }
      for (const x of r?.datas || []) all.push({ ...x, _base: base });
      state = r?.state || ''; guard++; await sleep(300);
      if (!(r?.datas || []).length) break;
    } while (state && guard < 200);
  }
  return all;
}
const invKey = x => `${x.nbmst}|${x.khmshdon}${x.khhdon}|${x.shdon}`;
async function xmlOf(token, x) {
  const qs = `nbmst=${encodeURIComponent(x.nbmst)}&khhdon=${encodeURIComponent(x.khhdon)}&shdon=${encodeURIComponent(x.shdon)}&khmshdon=${encodeURIComponent(x.khmshdon)}`;
  try {
    const b = await req('GET', `/${x._base}/invoices/export-xml?${qs}`, { token, binary: true, timeout: 45000 });
    if (Buffer.isBuffer(b) && b.length > 100 && (b[0] === 0x50 && b[1] === 0x4b)) return { name: `${x.nbmst}_${x.khhdon}_${x.shdon}.zip`, data: b.toString('base64') };
    if (Buffer.isBuffer(b) && /<HDon/i.test(b.toString('utf8', 0, 2000))) return { name: `${x.nbmst}_${x.khhdon}_${x.shdon}.xml`, data: b.toString('base64') };
  } catch (e) { if (e.status === 401) throw e; }
  let d = x;
  try { d = await req('GET', `/${x._base}/invoices/detail?${qs}`, { token }) || x; } catch (e) { if (e.status === 401) throw e; }
  return { name: `${x.nbmst}_${x.khhdon}_${x.shdon}_congthue.xml`, data: Buffer.from(detailToXml(d)).toString('base64') };
}
const xe = s => String(s ?? '').replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]);
const ymd = s => { const v = String(s || ''); const t = /T\d/.test(v) ? Date.parse(v.replace(/([+-]\d{2})(\d{2})$/, '$1:$2')) : NaN; if (Number.isFinite(t)) return new Date(t + 7 * 3600e3).toISOString().slice(0, 10); const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v); return m ? `${m[1]}-${m[2]}-${m[3]}` : ''; }; // giờ Việt Nam
const ratePct = v => { if (v === null || v === undefined || v === '') return ''; const s = String(v); if (/%|KCT|KKKNT|KHAC/i.test(s)) return s; const n = +s; return n <= 1 ? Math.round(n * 100) + '%' : n + '%'; };
// Dựng XML theo cấu trúc hóa đơn (QĐ 1510/QĐ-TCT) từ dữ liệu chi tiết JSON của cổng, để dùng chung bộ đọc XML
function detailToXml(d) {
  const lines = (d.hdhhdvu || []).map((h, i) => `<HHDVu><TChat>${xe(h.tchat || 1)}</TChat><STT>${i + 1}</STT><MHHDVu>${xe(h.mhhdvu)}</MHHDVu><THHDVu>${xe(h.ten || h.thhdvu)}</THHDVu><DVTinh>${xe(h.dvtinh)}</DVTinh><SLuong>${xe(h.sluong ?? '')}</SLuong><DGia>${xe(h.dgia ?? '')}</DGia><ThTien>${xe(h.thtien ?? 0)}</ThTien><TSuat>${xe(h.ltsuat || ratePct(h.tsuat))}</TSuat><TThue>${xe(h.tthue ?? '')}</TThue></HHDVu>`);
  if (!lines.length) {
    const rs = d.thttltsuat?.length ? d.thttltsuat : [{ tsuat: '', thtien: d.tgtcthue, tthue: d.tgtthue }];
    rs.forEach((r, i) => lines.push(`<HHDVu><TChat>1</TChat><STT>${i + 1}</STT><THHDVu>Hàng hóa, dịch vụ theo hóa đơn (cổng thuế không có chi tiết)</THHDVu><ThTien>${xe(r.thtien ?? 0)}</ThTien><TSuat>${xe(ratePct(r.tsuat))}</TSuat><TThue>${xe(r.tthue ?? 0)}</TThue></HHDVu>`));
  }
  return `<?xml version="1.0" encoding="UTF-8"?><HDon><DLHDon><TTChung><KHMSHDon>${xe(d.khmshdon)}</KHMSHDon><KHHDon>${xe(d.khhdon)}</KHHDon><SHDon>${xe(d.shdon)}</SHDon><NLap>${xe(ymd(d.tdlap || d.ntao))}</NLap><DVTTe>${xe(d.dvtte || 'VND')}</DVTTe><TGia>${xe(d.tgia || 1)}</TGia></TTChung>
<NDHDon><NBan><Ten>${xe(d.nbten)}</Ten><MST>${xe(d.nbmst)}</MST><DChi>${xe(d.nbdchi)}</DChi></NBan><NMua><Ten>${xe(d.nmten || d.nmtnmua)}</Ten><MST>${xe(d.nmmst)}</MST><DChi>${xe(d.nmdchi)}</DChi></NMua><DSHHDVu>${lines.join('')}</DSHHDVu>
<TToan><TgTCThue>${xe(d.tgtcthue ?? 0)}</TgTCThue><TgTThue>${xe(d.tgtthue ?? 0)}</TgTThue><TgTTTBSo>${xe(d.tgtttbso ?? 0)}</TgTTTBSo></TToan></NDHDon></DLHDon></HDon>`;
}

const TT = { 1: 'Hóa đơn mới', 2: 'Hóa đơn thay thế', 3: 'Hóa đơn điều chỉnh', 4: 'Hóa đơn đã bị thay thế', 5: 'Hóa đơn đã bị điều chỉnh', 6: 'Hóa đơn đã bị hủy' };

// Lấy hóa đơn: trả về file XML/zip của các hóa đơn chưa có trên sổ (để đưa vào màn hình nhập hóa đơn điện tử)
async function fetchInvoices(company, { dir, from, to, ckey, cvalue }) {
  if (!['MUA', 'BAN'].includes(dir)) throw new Error('Chọn hóa đơn mua vào hoặc bán ra');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from || '') || !/^\d{4}-\d{2}-\d{2}$/.test(to || '') || from > to) throw new Error('Khoảng ngày không hợp lệ');
  if ((Date.parse(to) - Date.parse(from)) / 864e5 > 370) throw new Error('Mỗi lần lấy tối đa 12 tháng');
  const cid = company.id;
  let t = TOKENS.get(cid);
  if (!t || t.exp < Date.now() || cvalue) {
    const r = await login(cid, cvalue ? { ckey, cvalue } : null);
    if (r.need_captcha) return r;
    t = TOKENS.get(cid);
  }
  let rows;
  try { rows = await list(t.token, dir, from, to); }
  catch (e) { if (e.status !== 401) throw e; TOKENS.delete(cid); const r = await login(cid); if (r.need_captcha) return r; t = TOKENS.get(cid); rows = await list(t.token, dir, from, to); }
  const seen = new Set(), files = [], existing = [], skipped = [];
  for (const x of rows) {
    const k = invKey(x); if (seen.has(k)) continue; seen.add(k);
    const other = dir === 'MUA' ? x.nbmst : (x.nmmst || '');
    const series = `${x.khmshdon ?? ''}${x.khhdon ?? ''}`, no = String(x.shdon ?? '');
    const dup = db.prepare("SELECT number FROM vouchers WHERE company_id=? AND type=? AND COALESCE(inv_tax,'')=? AND COALESCE(inv_series,'')=? AND ltrim(invoice_no,'0')=ltrim(?,'0')").get(cid, dir, other, series, no);
    if (dup) { existing.push({ series, number: no, voucher: dup.number }); continue; }
    if (+x.tthai === 6) { skipped.push({ series, number: no, msg: TT[6] }); continue; }
    files.push(await xmlOf(t.token, x)); await sleep(300); // giãn nhịp tải, tránh dồn yêu cầu lên cổng thuế
  }
  const res = { found: seen.size, files, existing, skipped, at: new Date().toISOString(), dir, from, to };
  db.prepare('UPDATE gdt_accounts SET last_sync=CURRENT_TIMESTAMP, last_result=? WHERE company_id=?').run(JSON.stringify({ dir, from, to, found: res.found, new: files.length, existing: existing.length }), cid);
  return res;
}

module.exports = { getAccount, saveAccount, removeAccount, fetchInvoices, detailToXml, months, _enc: enc, _dec: dec };
