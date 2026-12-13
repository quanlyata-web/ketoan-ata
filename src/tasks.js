'use strict';
// Lịch hạn nộp, nhắc việc, theo dõi tiến độ hồ sơ theo từng khách hàng (doanh nghiệp)
// Hạn nộp hồ sơ khai thuế: Điều 10 Nghị định 252/2026/NĐ-CP (hướng dẫn Luật Quản lý thuế 2025, hiệu lực 01/7/2026):
//  - khai theo tháng: chậm nhất ngày 20 của tháng tiếp theo;
//  - khai theo quý: chậm nhất ngày cuối cùng của tháng đầu quý tiếp theo;
//  - quyết toán năm: chậm nhất ngày cuối cùng của tháng thứ 3 kể từ ngày kết thúc năm.
// BCTC năm của DN (nộp cho cơ quan thuế): cùng hạn quyết toán thuế TNDN (tháng thứ 3 sau khi kết thúc năm tài chính).
// Hạn trùng ngày nghỉ: lùi sang ngày làm việc tiếp theo (khoản 5 Điều 148 Bộ luật Dân sự 2015).
const { db, tx } = require('./db');

function addCol(table, col, type) {
  if (!db.prepare(`PRAGMA table_info(${table})`).all().some(c => c.name === col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${type}`);
}
addCol('companies', 'staff_id', 'INTEGER');      // nhân viên phụ trách
addCol('companies', 'reviewer_id', 'INTEGER');   // người kiểm tra
addCol('companies', 'vat_period', "TEXT DEFAULT 'Q'");  // M | Q | '' (không kê khai)
addCol('companies', 'pit_period', "TEXT DEFAULT ''");   // M | Q | '' (không có khấu trừ TNCN)
addCol('companies', 'annual_tasks', 'INTEGER DEFAULT 1'); // có quyết toán, BCTC năm
addCol('companies', 'tasks_since', 'TEXT');      // chỉ sinh việc có hạn từ ngày này (tránh sinh hàng loạt việc cũ quá hạn)
db.exec(`CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY, company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,            -- GTGT | TNCN | BCTC | QTTNDN | QTTNCN | KHAC
  period TEXT NOT NULL,          -- 2027-01 | 2027-Q1 | 2027 | (KHAC: mã tự sinh)
  title TEXT NOT NULL, due_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'todo', -- todo | doing | waiting | review | done | skip
  assignee_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  note TEXT, auto INTEGER DEFAULT 1,
  done_at TEXT, done_by INTEGER, updated_at TEXT, updated_by INTEGER,
  UNIQUE (company_id, kind, period)
);
CREATE INDEX IF NOT EXISTS ix_tasks_due ON tasks(due_date);`);

const KINDS = {
  GTGT: 'Tờ khai thuế GTGT', TNCN: 'Tờ khai thuế TNCN (khấu trừ)', BCTC: 'Báo cáo tài chính năm',
  QTTNDN: 'Quyết toán thuế TNDN', QTTNCN: 'Quyết toán thuế TNCN', KHAC: 'Việc khác',
};
const STATUS = { todo: 'Chưa làm', doing: 'Đang làm', waiting: 'Chờ KH gửi chứng từ', review: 'Chờ kiểm tra', done: 'Đã nộp / hoàn thành', skip: 'Không phát sinh' };
const OPEN = ['todo', 'doing', 'waiting', 'review'];

const iso = d => d.toISOString().slice(0, 10);
const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)); // m: 1..12 -> ngày cuối tháng m
// Ngày nghỉ lễ dương lịch cố định (Điều 112 Bộ luật Lao động 2019). Tết Âm lịch, Giỗ Tổ và ngày nghỉ bù
// thay đổi theo thông báo hằng năm của Chính phủ: quản lý tự sửa hạn của việc khi cần.
const FIXED_HOLIDAYS = ['01-01', '04-30', '05-01', '09-02'];
function nextWorkday(d) {
  const x = new Date(d);
  while (x.getUTCDay() === 0 || x.getUTCDay() === 6 || FIXED_HOLIDAYS.includes(iso(x).slice(5))) x.setUTCDate(x.getUTCDate() + 1);
  return iso(x);
}
const dueMonthly = (y, m) => nextWorkday(new Date(Date.UTC(m === 12 ? y + 1 : y, m === 12 ? 0 : m, 20)));
const dueQuarterly = (y, q) => { const m = q * 3 + 1; return nextWorkday(m > 12 ? lastDay(y + 1, 1) : lastDay(y, m)); };
const dueAnnual = y => nextWorkday(lastDay(y + 1, 3));

// Danh sách việc định kỳ của 1 DN trong năm y (kỳ thuộc năm y)
function planFor(c, y) {
  const out = [];
  const startYm = (c.start_date || '1900-01-01').slice(0, 7);
  const per = (kind, mode) => {
    if (mode === 'M') for (let m = 1; m <= 12; m++) {
      const p = `${y}-${String(m).padStart(2, '0')}`; if (p < startYm) continue;
      out.push({ kind, period: p, title: `${KINDS[kind]} tháng ${m}/${y}`, due_date: dueMonthly(y, m) });
    }
    if (mode === 'Q') for (let q = 1; q <= 4; q++) {
      if (`${y}-${String(q * 3).padStart(2, '0')}` < startYm) continue;
      out.push({ kind, period: `${y}-Q${q}`, title: `${KINDS[kind]} quý ${q}/${y}`, due_date: dueQuarterly(y, q) });
    }
  };
  per('GTGT', c.vat_period); per('TNCN', c.pit_period);
  if (c.regime === 'HKD') { // hộ kinh doanh: không lập BCTC, không quyết toán TNDN
    if (c.annual_tasks && +c.tt58_group === 3 && `${y}-12` >= startYm) out.push({ kind: 'QTTNCN', period: String(y), title: `Quyết toán thuế TNCN hộ kinh doanh năm ${y}`, due_date: dueAnnual(y) });
  } else if (c.annual_tasks && `${y}-12` >= startYm) {
    const d = dueAnnual(y);
    out.push({ kind: 'BCTC', period: String(y), title: `${KINDS.BCTC} ${y}`, due_date: d });
    out.push({ kind: 'QTTNDN', period: String(y), title: `${KINDS.QTTNDN} năm ${y}`, due_date: d });
    if (c.pit_period) out.push({ kind: 'QTTNCN', period: String(y), title: `${KINDS.QTTNCN} năm ${y}`, due_date: d });
  }
  return out;
}

// Tạo việc định kỳ còn thiếu cho các DN; bỏ việc tự sinh "chưa làm" không còn đúng cấu hình (đổi kỳ khai)
function ensure(companyIds, years) {
  if (!companyIds.length) return;
  tx(() => {
    const ins = db.prepare('INSERT OR IGNORE INTO tasks (company_id, kind, period, title, due_date, assignee_id, auto) VALUES (?,?,?,?,?,?,1)');
    for (const id of companyIds) {
      const c = db.prepare('SELECT * FROM companies WHERE id=?').get(id); if (!c) continue;
      if (!c.tasks_since) { c.tasks_since = iso(new Date(Date.now() - 31 * 864e5)); db.prepare('UPDATE companies SET tasks_since=? WHERE id=?').run(c.tasks_since, c.id); }
      for (const y of years) {
        const plan = planFor(c, y).filter(p => p.due_date >= c.tasks_since), keys = new Set(plan.map(p => p.kind + '|' + p.period));
        for (const p of plan) ins.run(c.id, p.kind, p.period, p.title, p.due_date, c.staff_id || null);
        const auto = db.prepare("SELECT id, kind, period FROM tasks WHERE company_id=? AND auto=1 AND status='todo' AND note IS NULL AND (period=? OR period LIKE ?)").all(c.id, String(y), y + '-%');
        for (const t of auto) if (!keys.has(t.kind + '|' + t.period)) db.prepare('DELETE FROM tasks WHERE id=?').run(t.id);
      }
    }
  });
}

// DN người dùng được xem việc: quản trị = tất cả; người khác = DN được phân quyền
function visibleCompanies(user) {
  return user.is_admin
    ? db.prepare("SELECT id, name, tax_code, 'quanly' role, staff_id, reviewer_id FROM companies ORDER BY name").all()
    : db.prepare('SELECT c.id, c.name, c.tax_code, m.role, c.staff_id, c.reviewer_id FROM companies c JOIN memberships m ON m.company_id=c.id WHERE m.user_id=? ORDER BY c.name').all(user.id);
}

function list(user, q) {
  const cs = visibleCompanies(user), ids = cs.map(c => c.id);
  const today = q.today || iso(new Date());
  const y = +today.slice(0, 4);
  ensure(ids, [y - 1, y]);
  if (!ids.length) return { tasks: [], companies: [], users: [], summary: [], today };
  const args = [...ids]; let w = `t.company_id IN (${ids.map(() => '?').join(',')})`;
  if (q.status === 'open') w += ` AND t.status IN ('todo','doing','waiting','review')`;
  else if (q.status) { w += ' AND t.status=?'; args.push(q.status); }
  if (q.company_id) { w += ' AND t.company_id=?'; args.push(+q.company_id); }
  if (q.assignee === 'me') { w += ' AND (t.assignee_id=? OR (t.status=\'review\' AND c.reviewer_id=?))'; args.push(user.id, user.id); }
  else if (q.assignee === 'none') w += ' AND t.assignee_id IS NULL';
  else if (q.assignee) { w += ' AND t.assignee_id=?'; args.push(+q.assignee); }
  // Mặc định: việc chưa xong đến hạn trong 45 ngày tới (kể cả quá hạn) + việc xong trong 30 ngày gần đây
  if (q.to) { w += ' AND t.due_date<=?'; args.push(q.to); }
  if (q.from) { w += ' AND t.due_date>=?'; args.push(q.from); }
  const tasks = db.prepare(`SELECT t.*, c.name company_name, c.tax_code, c.reviewer_id, u.full_name assignee_name, u.username assignee_username, r.full_name reviewer_name, d.full_name done_by_name
    FROM tasks t JOIN companies c ON c.id=t.company_id LEFT JOIN users u ON u.id=t.assignee_id LEFT JOIN users r ON r.id=c.reviewer_id LEFT JOIN users d ON d.id=t.done_by
    WHERE ${w} ORDER BY CASE WHEN t.status IN ('done','skip') THEN 1 ELSE 0 END, t.due_date, c.name LIMIT 2000`).all(...args);
  const in7 = iso(new Date(Date.parse(today) + 7 * 864e5));
  // Tổng hợp theo nhân viên (việc chưa xong trên toàn bộ DN được xem)
  const sum = db.prepare(`SELECT t.assignee_id, u.full_name, u.username,
      SUM(CASE WHEN t.due_date<? THEN 1 ELSE 0 END) overdue, SUM(CASE WHEN t.due_date>=? AND t.due_date<=? THEN 1 ELSE 0 END) soon,
      SUM(CASE WHEN t.status='waiting' THEN 1 ELSE 0 END) waiting, SUM(CASE WHEN t.status='review' THEN 1 ELSE 0 END) review, COUNT(*) open
    FROM tasks t LEFT JOIN users u ON u.id=t.assignee_id WHERE t.company_id IN (${ids.map(() => '?').join(',')}) AND t.status IN ('todo','doing','waiting','review') AND t.due_date<=?
    GROUP BY t.assignee_id ORDER BY overdue DESC, soon DESC`).all(today, today, in7, ...ids, iso(new Date(Date.parse(today) + 45 * 864e5)));
  return { tasks, companies: cs, users: assignableUsers(user, ids), summary: sum, today, kinds: KINDS, statuses: STATUS };
}

// Người có thể được giao việc: thành viên (không phải "chỉ xem") của các DN + quản trị
function assignableUsers(user, ids) {
  if (!ids.length) return [];
  return db.prepare(`SELECT DISTINCT u.id, u.username, u.full_name, u.is_admin FROM users u LEFT JOIN memberships m ON m.user_id=u.id
    WHERE u.active=1 AND u.status='active' AND (u.is_admin=1 OR (m.role IN ('quanly','ketoan') AND m.company_id IN (${ids.map(() => '?').join(',')}))) ORDER BY u.full_name, u.username`).all(...ids);
}

// Số việc quá hạn / đến hạn 7 ngày của chính người dùng (hiện số trên menu)
function myCounts(user) {
  const today = iso(new Date()), in7 = iso(new Date(Date.now() + 7 * 864e5));
  const ids = visibleCompanies(user).map(c => c.id);
  if (!ids.length) return { overdue: 0, soon: 0 };
  ensure(ids, [+today.slice(0, 4) - 1, +today.slice(0, 4)]);
  return db.prepare(`SELECT COALESCE(SUM(CASE WHEN due_date<? THEN 1 ELSE 0 END),0) overdue, COALESCE(SUM(CASE WHEN due_date>=? AND due_date<=? THEN 1 ELSE 0 END),0) soon
    FROM tasks t JOIN companies c ON c.id=t.company_id WHERE t.company_id IN (${ids.map(() => '?').join(',')}) AND t.status IN ('todo','doing','waiting','review')
    AND (t.assignee_id=? OR (t.status='review' AND c.reviewer_id=?))`).get(today, today, in7, ...ids, user.id, user.id);
}

function roleIn(user, companyId) {
  if (user.is_admin) return 'quanly';
  return db.prepare('SELECT role FROM memberships WHERE user_id=? AND company_id=?').get(user.id, companyId)?.role || null;
}

function update(user, id, b) {
  const t = db.prepare('SELECT * FROM tasks WHERE id=?').get(id);
  if (!t) throw new Error('Không tìm thấy công việc');
  const role = roleIn(user, t.company_id);
  if (!role || role === 'xem') throw new Error('Anh/chị không có quyền cập nhật công việc của doanh nghiệp này');
  const o = { ...t };
  if (b.status !== undefined) { if (!STATUS[b.status]) throw new Error('Trạng thái không hợp lệ'); o.status = b.status; }
  if (b.note !== undefined) o.note = String(b.note || '').slice(0, 500) || null;
  // Đổi hạn, người làm, tiêu đề: người quản lý DN (hoặc người tạo việc khác)
  const canManage = role === 'quanly' || (t.kind === 'KHAC' && t.updated_by === user.id);
  for (const f of ['due_date', 'assignee_id', 'title']) if (b[f] !== undefined && String(b[f] ?? '') !== String(t[f] ?? '')) {
    if (!canManage) throw new Error('Chỉ người quản lý DN được đổi hạn, người thực hiện hoặc tên việc');
    o[f] = f === 'assignee_id' ? (+b[f] || null) : String(b[f]).trim();
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(o.due_date)) throw new Error('Hạn hoàn thành không hợp lệ');
  if (!o.title) throw new Error('Nhập tên công việc');
  const doneNow = ['done', 'skip'].includes(o.status) && !['done', 'skip'].includes(t.status);
  const reopened = !['done', 'skip'].includes(o.status);
  db.prepare("UPDATE tasks SET status=?, note=?, due_date=?, assignee_id=?, title=?, done_at=?, done_by=?, updated_at=datetime('now'), updated_by=? WHERE id=?")
    .run(o.status, o.note, o.due_date, o.assignee_id, o.title, doneNow ? iso(new Date()) : (reopened ? null : t.done_at), doneNow ? user.id : (reopened ? null : t.done_by), user.id, id);
  return { ok: true, task: t, status: o.status };
}

function create(user, b) {
  const cid = +b.company_id, role = roleIn(user, cid);
  if (!role || role === 'xem') throw new Error('Anh/chị không có quyền thêm việc cho doanh nghiệp này');
  const title = String(b.title || '').trim().slice(0, 200);
  if (!title) throw new Error('Nhập tên công việc');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.due_date || '')) throw new Error('Chọn hạn hoàn thành');
  const c = db.prepare('SELECT staff_id FROM companies WHERE id=?').get(cid);
  const r = db.prepare("INSERT INTO tasks (company_id, kind, period, title, due_date, assignee_id, note, auto, updated_by, updated_at) VALUES (?, 'KHAC', ?, ?, ?, ?, ?, 0, ?, datetime('now'))")
    .run(cid, 'K' + Date.now() + Math.floor(Math.random() * 1000), title, b.due_date, +b.assignee_id || c?.staff_id || null, String(b.note || '').slice(0, 500) || null, user.id);
  return { id: Number(r.lastInsertRowid) };
}

function remove(user, id) {
  const t = db.prepare('SELECT * FROM tasks WHERE id=?').get(id);
  if (!t) throw new Error('Không tìm thấy công việc');
  if (t.kind !== 'KHAC') throw new Error('Việc định kỳ tự sinh theo cấu hình kỳ khai của DN: chọn trạng thái "Không phát sinh" thay vì xóa');
  if (roleIn(user, t.company_id) !== 'quanly' && t.updated_by !== user.id) throw new Error('Chỉ người quản lý DN hoặc người tạo được xóa việc');
  db.prepare('DELETE FROM tasks WHERE id=?').run(id);
  return { ok: true, task: t };
}

// Đổi nhân viên phụ trách DN: giao lại các việc chưa xong đang thuộc người cũ (hoặc chưa giao)
function reassignOnStaffChange(companyId, oldStaff, newStaff) {
  if ((oldStaff || null) === (newStaff || null)) return;
  db.prepare(`UPDATE tasks SET assignee_id=? WHERE company_id=? AND status IN ('todo','doing','waiting','review') AND (assignee_id IS NULL OR assignee_id=?)`).run(newStaff || null, companyId, oldStaff || -1);
}

module.exports = { list, update, create, remove, myCounts, ensure, planFor, reassignOnStaffChange, assignableUsers, KINDS, STATUS, OPEN, nextWorkday };
