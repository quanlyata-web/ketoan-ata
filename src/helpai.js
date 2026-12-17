'use strict';
/* Hỏi đáp hướng dẫn sử dụng: trợ lý AI (Claude) trả lời dựa trên tài liệu hướng dẫn;
   chưa cài khóa API thì tìm bài hướng dẫn phù hợp nhất. */
const { db } = require('./db');
const H = require('./helpdocs');

db.exec(`CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS help_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, company_id INTEGER, question TEXT NOT NULL,
  answer TEXT, mode TEXT, created_at TEXT DEFAULT (datetime('now'))
);`);

const MODEL = 'claude-opus-5-5';
const getSetting = k => db.prepare('SELECT value FROM app_settings WHERE key=?').get(k)?.value || null;
const setSetting = (k, v) => v ? db.prepare('INSERT INTO app_settings (key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(k, v) : db.prepare('DELETE FROM app_settings WHERE key=?').run(k);
const apiKey = () => process.env.ANTHROPIC_API_KEY || getSetting('anthropic_api_key');

let SDK = null, sdkErr = null;
function sdk() {
  if (SDK || sdkErr) return SDK;
  try { SDK = require('@anthropic-ai/sdk'); } catch (e) { sdkErr = 'Chưa cài thư viện @anthropic-ai/sdk (chạy "npm install" trong thư mục phần mềm rồi mở lại)'; }
  return SDK;
}

function status() {
  const k = apiKey();
  return { ai: !!(k && sdk()), has_key: !!k, from_env: !!process.env.ANTHROPIC_API_KEY, key_hint: k ? '…' + k.slice(-4) : null, sdk_error: sdkErr, model: MODEL };
}
function saveKey(key) {
  key = String(key || '').trim();
  if (key && !/^sk-ant-[A-Za-z0-9_\-]{20,}$/.test(key)) throw new Error('Khóa API không đúng dạng (bắt đầu bằng sk-ant-...)');
  setSetting('anthropic_api_key', key || null);
  return status();
}

const SYSTEM = `Bạn là trợ lý hướng dẫn sử dụng "Phần mềm kế toán ATA" của Công ty Cổ phần Tư vấn Thuế ATA. Người hỏi là nhân viên kế toán của ATA, đang dùng phần mềm để làm sổ sách cho khách hàng (doanh nghiệp siêu nhỏ, nhỏ và vừa, hộ kinh doanh).

Cách trả lời:
- Luôn trả lời bằng tiếng Việt, xưng "em", gọi người hỏi là "anh/chị". Giọng chuyên nghiệp, ngắn gọn.
- Trả lời cách làm trên phần mềm theo từng bước đánh số, ghi đúng tên menu, nút bấm như trong tài liệu (đặt trong dấu ngoặc kép). Cuối câu trả lời ghi "Màn hình: #/..." của bài liên quan nhất để người hỏi bấm mở.
- Chỉ dựa vào TÀI LIỆU HƯỚNG DẪN bên dưới khi nói phần mềm có chức năng gì, nằm ở đâu. Nếu tài liệu không có chức năng được hỏi, nói rõ là phần mềm hiện chưa có hoặc em chưa có hướng dẫn, gợi ý cách làm thay thế trong phần mềm (nếu có) và đề nghị hỏi anh Truyền. Không bịa tên menu, nút bấm.
- Câu hỏi nghiệp vụ kế toán, thuế (hạch toán thế nào, tài khoản nào): trả lời ngắn cách hạch toán theo chế độ kế toán của doanh nghiệp đang chọn, nêu căn cứ (số hiệu Luật, Nghị định, Thông tư, điều khoản) khi chắc chắn; nếu không chắc về quy định, nói rõ là cần kiểm tra lại văn bản gốc. Sau đó chỉ cách nhập trên phần mềm.
- Định dạng: văn bản thuần, dùng "1." "2." cho bước và "- " cho ý phụ, có thể dùng **in đậm** cho tên nút. Không dùng bảng, không dùng tiêu đề #.
- Không trả lời các chủ đề không liên quan đến công việc kế toán, thuế và phần mềm.

TÀI LIỆU HƯỚNG DẪN SỬ DỤNG PHẦN MỀM:
` + H.fullText();

const RATE = new Map(); // user_id -> [thời điểm hỏi]
function rateOk(uid) {
  const a = (RATE.get(uid) || []).filter(t => t > Date.now() - 3600e3);
  if (a.length >= 40) return false;
  a.push(Date.now()); RATE.set(uid, a); return true;
}

const REGIME_NAME = { TT58: 'TT 58/2026/TT-BTC (DN siêu nhỏ, không dùng tài khoản)', TT133: 'TT 133/2016/TT-BTC', TT99: 'TT 99/2025/TT-BTC', TT200: 'TT 200/2014/TT-BTC (dữ liệu đến 2025)', TT24: 'TT 24/2024/TT-BTC (HCSN)', HKD: 'Hộ kinh doanh TT 152/2025/TT-BTC' };

async function askAI(question, history, company, role) {
  const A = sdk(); if (!A) throw new Error(sdkErr);
  const Anthropic = A.default || A;
  const client = new Anthropic({ apiKey: apiKey(), timeout: 90e3, maxRetries: 1 });
  const ctx = company ? `[Bối cảnh: doanh nghiệp đang chọn "${company.name}", chế độ ${REGIME_NAME[company.regime] || company.regime}${company.regime === 'TT58' || company.regime === 'HKD' ? ', nhóm ' + company.tt58_group : ''}, thuế GTGT ${company.vat_method === 'TT' ? 'trực tiếp' : 'khấu trừ'}; quyền của người hỏi: ${{ quanly: 'Quản lý', ketoan: 'Kế toán', xem: 'Chỉ xem' }[role] || role || 'không rõ'}]\n` : '[Bối cảnh: chưa chọn doanh nghiệp]\n';
  const messages = [];
  for (const h of (Array.isArray(history) ? history : []).slice(-6)) {
    if (!h || !h.q || !h.a) continue;
    messages.push({ role: 'user', content: String(h.q).slice(0, 2000) }, { role: 'assistant', content: String(h.a).slice(0, 6000) });
  }
  messages.push({ role: 'user', content: ctx + question });
  const params = {
    model: MODEL, max_tokens: 8000,
    output_config: { effort: 'low' },
    system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
    messages,
  };
  let r;
  try {
    r = await client.beta.messages.create({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' });
  } catch (e) {
    // Tài khoản chưa hỗ trợ tham số dự phòng: gửi lại bản thường
    if (e instanceof Anthropic.BadRequestError && /fallback/i.test(e.message)) r = await client.messages.create(params);
    else throw e;
  }
  if (r.stop_reason === 'refusal') return 'Em không trả lời được câu hỏi này. Anh/chị hỏi lại theo cách khác hoặc hỏi trực tiếp anh Truyền giúp em.';
  const text = r.content.filter(b => b.type === 'text').map(b => b.text).join('').trim();
  return text || 'Em chưa có câu trả lời. Anh/chị hỏi lại giúp em.';
}

function aiError(e) {
  const A = SDK && (SDK.default || SDK);
  if (A && e instanceof A.AuthenticationError) return 'Khóa API không hợp lệ hoặc đã bị thu hồi. Quản trị kiểm tra lại ở trang Hướng dẫn sử dụng.';
  if (A && e instanceof A.PermissionDeniedError) return 'Khóa API không có quyền dùng mô hình. Quản trị kiểm tra tài khoản Claude Console.';
  if (A && e instanceof A.RateLimitError) return 'Trợ lý AI đang quá tải hoặc tài khoản hết hạn mức. Thử lại sau ít phút.';
  if (A && e instanceof A.APIConnectionError) return 'Máy chủ không kết nối được tới dịch vụ AI (kiểm tra Internet).';
  if (A && e instanceof A.APIError) return `Dịch vụ AI báo lỗi ${e.status || ''}. Thử lại sau.`;
  return e.message || 'Lỗi trợ lý AI';
}

/** Trả lời câu hỏi: { answer (văn bản AI) | null, articles: [bài gợi ý], mode, notice } */
async function ask({ question, history, user, company, role }) {
  question = String(question || '').trim().slice(0, 1500);
  if (question.length < 3) throw new Error('Nhập câu hỏi cụ thể hơn');
  const articles = H.search(question, 3).map(a => ({ id: a.id, title: a.title, link: a.link, group: a.group, body: a.body }));
  let answer = null, mode = articles.length ? 'search' : 'none', notice = null;
  if (status().ai) {
    if (!rateOk(user.id)) notice = 'Anh/chị đã hỏi trợ lý AI 40 lần trong 1 giờ. Tạm thời em chỉ tìm trong bài hướng dẫn.';
    else {
      try { answer = await askAI(question, history, company, role); mode = 'ai'; }
      catch (e) { notice = aiError(e) + ' Em tìm trong bài hướng dẫn thay thế.'; console.error('helpai', e.status || '', e.message); }
    }
  }
  db.prepare('INSERT INTO help_log (user_id, company_id, question, answer, mode) VALUES (?,?,?,?,?)')
    .run(user.id, company?.id ?? null, question, answer ? answer.slice(0, 8000) : articles.map(a => a.title).join(' | ') || null, mode);
  return { answer, articles, mode, notice };
}

function recent(limit = 200) {
  return db.prepare(`SELECT l.id, l.question, l.answer, l.mode, l.created_at, u.username, u.full_name, c.name company_name
    FROM help_log l LEFT JOIN users u ON u.id=l.user_id LEFT JOIN companies c ON c.id=l.company_id ORDER BY l.id DESC LIMIT ?`).all(limit);
}

module.exports = { ask, status, saveKey, recent, articles: () => H.ARTICLES };
