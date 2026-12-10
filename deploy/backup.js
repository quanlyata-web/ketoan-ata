// Sao lưu CSDL nhất quán (kể cả khi đang chạy) bằng VACUUM INTO, giữ 30 bản gần nhất.
const { DatabaseSync } = require('node:sqlite');
const fs = require('fs'), path = require('path');
const db = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'ketoan.db');
const dir = process.env.BACKUP_DIR || path.join(path.dirname(db), 'backup');
fs.mkdirSync(dir, { recursive: true });
const ts = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 12);
const out = path.join(dir, `ketoan-${ts}.db`);
new DatabaseSync(db).exec(`VACUUM INTO '${out.replace(/'/g, "''")}'`);
const keep = +(process.env.KEEP || 30);
fs.readdirSync(dir).filter(f => /^ketoan-\d+\.db$/.test(f)).sort().reverse().slice(keep)
  .forEach(f => fs.unlinkSync(path.join(dir, f)));
console.log('Đã sao lưu:', out);
