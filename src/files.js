'use strict';
// Đính kèm chứng từ gốc (ảnh, PDF hóa đơn, hợp đồng...) vào chứng từ kế toán.
// File lưu ở thư mục data/dinhkem/<id DN>/<năm>/ (cùng ổ với CSDL), thông tin file lưu trong bảng attachments.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { db, DB_PATH } = require('./db');

const ROOT = process.env.FILES_DIR || path.join(path.dirname(DB_PATH || path.join(__dirname, '..', 'data', 'ketoan.db')), 'dinhkem');
db.exec(`CREATE TABLE IF NOT EXISTS attachments (
  id INTEGER PRIMARY KEY, company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  voucher_id INTEGER REFERENCES vouchers(id) ON DELETE SET NULL, ref_type TEXT, ref_id INTEGER,
  name TEXT NOT NULL, mime TEXT, size INTEGER, sha256 TEXT, rel_path TEXT NOT NULL,
  created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_att_v ON attachments(company_id, voucher_id);
CREATE INDEX IF NOT EXISTS idx_att_r ON attachments(company_id, ref_type, ref_id);`);

const TYPES = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic', xml: 'application/xml', zip: 'application/zip',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', xls: 'application/vnd.ms-excel', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', doc: 'application/msword', txt: 'text/plain' };
const MAX = 10 * 1024 * 1024;
const safeName = n => String(n || 'file').normalize('NFC').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/^\.+/, '').slice(-120) || 'file';

// ref: { voucher_id } hoặc { ref_type: 'contract', ref_id }
function add(company, userId, ref, file) {
  const name = safeName(file.name), ext = (name.split('.').pop() || '').toLowerCase();
  if (!TYPES[ext]) throw new Error(`Không nhận loại file .${ext}. Chỉ nhận: ${Object.keys(TYPES).join(', ')}`);
  const buf = Buffer.from(String(file.data || '').replace(/^data:[^,]*,/, ''), 'base64');
  if (!buf.length) throw new Error('File rỗng');
  if (buf.length > MAX) throw new Error(`File ${name} lớn hơn 10MB`);
  if (ref.voucher_id && !db.prepare('SELECT 1 FROM vouchers WHERE id=? AND company_id=?').get(ref.voucher_id, company.id)) throw new Error('Không tìm thấy chứng từ');
  const sha = crypto.createHash('sha256').update(buf).digest('hex');
  const dup = db.prepare('SELECT name FROM attachments WHERE company_id=? AND sha256=? AND COALESCE(voucher_id,0)=? AND COALESCE(ref_id,0)=?').get(company.id, sha, ref.voucher_id || 0, ref.ref_id || 0);
  if (dup) throw new Error(`File ${name} đã đính kèm (trùng nội dung với ${dup.name})`);
  const rel = path.join(String(company.id), new Date().getFullYear().toString(), `${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`);
  const abs = path.join(ROOT, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, buf);
  const r = db.prepare('INSERT INTO attachments (company_id, voucher_id, ref_type, ref_id, name, mime, size, sha256, rel_path, created_by) VALUES (?,?,?,?,?,?,?,?,?,?)')
    .run(company.id, ref.voucher_id || null, ref.ref_type || null, ref.ref_id || null, name, TYPES[ext], buf.length, sha, rel, userId);
  return { id: Number(r.lastInsertRowid), name, size: buf.length };
}
function list(companyId, ref) {
  const q = ref.voucher_id ? ['voucher_id=?', ref.voucher_id] : ['ref_type=? AND ref_id=?', ref.ref_type, ref.ref_id];
  return db.prepare(`SELECT a.id, a.name, a.mime, a.size, a.created_at, u.username FROM attachments a LEFT JOIN users u ON u.id=a.created_by WHERE a.company_id=? AND ${q[0]} ORDER BY a.id`).all(companyId, ...q.slice(1));
}
function get(companyId, id) {
  const a = db.prepare('SELECT * FROM attachments WHERE id=? AND company_id=?').get(+id, companyId);
  if (!a) throw new Error('Không tìm thấy file');
  const abs = path.join(ROOT, a.rel_path);
  if (!abs.startsWith(ROOT) || !fs.existsSync(abs)) throw new Error('File không còn trên máy chủ');
  return { ...a, abs };
}
function remove(companyId, id) {
  const a = get(companyId, id);
  db.prepare('DELETE FROM attachments WHERE id=?').run(a.id);
  try { fs.unlinkSync(a.abs); } catch { }
  return a;
}
// Số file đính kèm theo chứng từ (hiện biểu tượng ở danh sách)
function counts(companyId, ids) {
  if (!ids.length) return {};
  return Object.fromEntries(db.prepare(`SELECT voucher_id, COUNT(*) n FROM attachments WHERE company_id=? AND voucher_id IN (${ids.map(() => '?').join(',')}) GROUP BY voucher_id`).all(companyId, ...ids).map(r => [r.voucher_id, r.n]));
}
function usage() { return db.prepare('SELECT COUNT(*) n, COALESCE(SUM(size),0) s FROM attachments').get(); }

module.exports = { add, list, get, remove, counts, usage, ROOT, TYPES };
