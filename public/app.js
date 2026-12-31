'use strict';
/* Phần mềm kế toán ATA – giao diện web (vanilla JS) */
const S = { me: null, cid: +localStorage.getItem('cid') || null, meta: null };
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => (n === null || n === undefined || n === '') ? '' : (Math.round(+n) === 0 ? '' : Math.round(+n).toLocaleString('vi-VN'));
const fmt0 = n => Math.round(+n || 0).toLocaleString('vi-VN');
const fmtQ = n => (+n ? (+n).toLocaleString('vi-VN', { maximumFractionDigits: 3 }) : '');
const num = s => +String(s ?? '').replace(/\./g, '').replace(/,/g, '.') || 0;
const dvn = d => d ? d.split('-').reverse().join('/') : '';
const year = new Date().getFullYear();
let Q = { from: `${year}-01-01`, to: `${year}-12-31` };

function toast(msg, err) { const d = document.createElement('div'); d.textContent = msg; if (err) d.className = 'err'; $('#toast').append(d); setTimeout(() => d.remove(), err ? 6000 : 3000); }
async function api(method, url, body) {
  const r = await fetch('/api' + url, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && url !== '/login') { S.me = null; location.hash = '#/login'; throw new Error(j.error || 'Hết phiên đăng nhập'); }
  if (!r.ok) throw Object.assign(new Error(j.error || 'Lỗi máy chủ'), { errors: j.errors });
  return j;
}
const C = u => `/c/${S.cid}${u}`;
const opts = (list, val, lab, sel, blank) => (blank !== undefined ? `<option value="">${esc(blank)}</option>` : '') + list.map(x => `<option value="${esc(x[val])}" ${String(x[val]) === String(sel ?? '') ? 'selected' : ''}>${esc(typeof lab === 'function' ? lab(x) : x[lab])}</option>`).join('');
const isTT58 = () => ['TT58', 'HKD'].includes(S.meta?.company.regime); // chế độ không dùng tài khoản trên giao diện
const isHKD = () => S.meta?.company.regime === 'HKD';
const canWrite = () => S.meta && S.meta.role !== 'xem';
// Nhóm chi phí: 6 nhóm S2b (a..e) và nhóm chi tiết tự thêm (mã "e.5") hiện thụt vào dưới nhóm gốc
const cpBase = k => (k ? String(k).split('.')[0] : k);
const cpLabel = (k, n) => k.includes('.') ? `\u00a0\u00a0\u00a0└ ${n}` : `${k}) ${n}`;
const leafAccounts = () => S.meta.accounts.filter(a => !S.meta.accounts.some(b => b.parent === a.code));

// ---------------- Khung giao diện ----------------
function shell(active, content) {
  const m = S.meta, tt58 = isTT58();
  const L = (h, t) => `<a href="#${h}" class="${active === h ? 'on' : ''}">${t}</a>`;
  return `<div class="layout"><nav class="side">
    <div class="brand"><img src="/logo.png" alt="ATA"><span>Kế toán ATA<small>Phần mềm kế toán đa chế độ</small></span></div>
    ${L('/congviec', `Công việc, hạn nộp${S.me.tasks?.overdue ? ` <span class="badge red" title="Việc của anh/chị đã quá hạn">${S.me.tasks.overdue}</span>` : ''}${S.me.tasks?.soon ? ` <span class="badge" title="Đến hạn trong 7 ngày">${S.me.tasks.soon}</span>` : ''}`)}
    ${S.me.user.is_admin || S.me.companies.length > 1 ? L('/tonghop', 'Tổng hợp khách hàng') : ''}
    ${S.me.user.is_admin ? L('/hopdong', `Hợp đồng, phí dịch vụ${S.me.fees?.expiring || S.me.fees?.overdue_bills ? ` <span class="badge red" title="Hợp đồng sắp hết hạn / phí quá hạn">${(S.me.fees.expiring || 0) + (S.me.fees.overdue_bills || 0)}</span>` : ''}`) : ''}
    ${m ? `${L('/', 'Tổng quan')}
    <div class="grp">Chứng từ</div>
    ${L('/hachtoan/BR', 'Hóa đơn BR')}${L('/hachtoan/MV', 'Hóa đơn MV')}${L('/hachtoan/KHAC', 'Nghiệp vụ khác')}${L('/hachtoan/KC', 'Kết chuyển KQKD')}

    <div class="grp">Danh mục</div>
    ${L('/cat/partners', 'Khách hàng, NCC')}${L('/cat/items', 'Hàng hóa, dịch vụ')}${L('/cat/cash_accounts', 'Quỹ tiền, ngân hàng')}${L('/cat/warehouses', 'Kho')}${L('/cat/cost_objects', 'Đối tượng THCP')}${L('/cat/business_lines', 'Ngành nghề, tỷ lệ thuế')}${L('/cat/cp_subgroups', 'Nhóm chi phí')}
    ${tt58 ? '' : L('/accounts', 'Hệ thống tài khoản')}${L('/openings', 'Số dư đầu kỳ')}
    ${m.company.regime === 'TT24' ? '' : `<div class="grp">Tiền lương</div>${L('/luong', 'Lương, bảo hiểm, thuế TNCN')}`}
    <div class="grp">Tài sản</div>${L('/cat/assets', 'TSCĐ, CCDC, CP trả trước')}${L('/khauhao', 'Khấu hao, phân bổ')}
    <div class="grp">Sổ sách, báo cáo</div>${L('/reports', 'Sổ kế toán và BCTC')}${L('/ruasoat', 'Rà soát sai sót')}${L('/inphieu', 'In phiếu thu, chi, nhập, xuất')}${L('/xuatso', 'Xuất hàng loạt sổ, BCTC')}${m.company.regime === 'HKD' || m.company.regime === 'TT24' ? '' : L('/tokhai', 'Tờ khai thuế GTGT')}${m.company.regime === 'HKD' || m.company.regime === 'TT24' ? '' : L('/tndn', 'Thuế TNDN tạm tính, quyết toán')}
    <div class="grp">Hệ thống</div>${L('/settings', 'Thông tin DN, khóa sổ')}` : ''}
    ${S.me.user.is_admin ? L('/admin', 'Quản trị DN, người dùng') : ''}${!S.me.user.is_admin && S.me.user.can_create_company ? L('/taodn', 'Thêm doanh nghiệp mới') : ''}${S.me.user.can_approve ? L('/duyet', `Duyệt tài khoản${S.me.pending ? ` <span class="badge">${S.me.pending}</span>` : ''}`) : ''}${L('/password', 'Mật khẩu, bảo mật 2 lớp')}${L('/huongdan', 'Hướng dẫn sử dụng, hỏi đáp')}
  </nav><div class="side-mask" id="sidemask"></div><div><div class="top">
    <button id="menubtn" class="menubtn" aria-label="Mở menu">☰</button>
    <select id="cosel">${opts(S.me.companies, 'id', c => `${c.name}${c.tax_code ? ' – ' + c.tax_code : ''} (${c.regime})`, S.cid, S.me.companies.length ? undefined : '— Chưa có doanh nghiệp —')}</select>
    ${m ? `<span class="tag">${esc(m.regime.name)}${tt58 ? ' · Nhóm ' + m.company.tt58_group : ''}</span>${m.company.locked_until ? `<span class="tag warn">Khóa sổ đến ${dvn(m.company.locked_until)}</span>` : ''}<span class="tag">${{ quanly: 'Quản lý', ketoan: 'Kế toán', xem: 'Chỉ xem' }[m.role]}</span>` : ''}
    <span class="sp"></span><a class="btn help-btn" href="#/huongdan" title="Hỏi cách dùng phần mềm">? Hỏi đáp</a><span>${esc(S.me.user.full_name || S.me.user.username)}</span><button id="logout">Đăng xuất</button>
  </div><main class="main">${content}</main></div></div>`;
}
async function loadMeta() { S.meta = S.cid ? await api('GET', C('/meta')) : null; }
function bindShell() {
  $('#cosel')?.addEventListener('change', async e => { S.cid = +e.target.value; localStorage.setItem('cid', S.cid); await loadMeta(); location.hash = '#/'; route(); });
  const tog = () => $('.layout')?.classList.toggle('menu-open');
  $('#menubtn')?.addEventListener('click', tog); $('#sidemask')?.addEventListener('click', tog);
  $('#logout')?.addEventListener('click', async () => { await api('POST', '/logout'); S.me = null; location.hash = '#/login'; });
}

// ---------------- Router ----------------
const routes = [];
const on = (re, fn) => routes.push([re, fn]);
async function route() {
  const h = location.hash.slice(1) || '/';
  try {
    if (h === '/register') return renderRegister();
    if (h !== '/login' && !S.me) {
      try { S.me = await api('GET', '/me'); } catch { return renderLogin(); }
      if (!S.me.companies.some(c => c.id === S.cid)) S.cid = S.me.companies[0]?.id || null;
      if (!S.me.user.must_change) await loadMeta();
    }
    if (h === '/login') return renderLogin();
    if (S.me?.user.must_change && h !== '/password') { location.hash = '#/password'; return; }
    for (const [re, fn] of routes) { const m = h.match(re); if (m) { await fn(...m.slice(1)); bindShell(); return; } }
    location.hash = '#/';
  } catch (e) { toast(e.message, true); }
}
window.addEventListener('hashchange', route);
const page = (active, html) => { $('#app').innerHTML = shell(active, html); };
const needCompany = () => { if (!S.meta) { page('', `<div class="card">Chưa có doanh nghiệp nào. ${S.me.user.is_admin ? '<a href="#/admin">Tạo doanh nghiệp</a>' : S.me.user.can_create_company ? '<a href="#/taodn">Thêm doanh nghiệp mới</a>' : 'Liên hệ quản trị để được phân quyền.'}</div>`); return true; } return false; };

function renderLogin() {
  $('#app').innerHTML = `<div class="login card"><img class="login-logo" src="/logo.png" alt="Logo ATA"><h1>Kế toán ATA</h1><p class="mut login-sub">Công ty Cổ phần Tư vấn Thuế ATA</p>
    <div style="margin-bottom:10px"><label>Tên đăng nhập</label><input id="u" autofocus></div>
    <div style="margin-bottom:6px"><label>Mật khẩu</label><input id="p" type="password" autocomplete="current-password"></div>
    <div style="margin-bottom:14px"><label style="display:flex;gap:6px;align-items:center;font-size:13px"><input type="checkbox" id="showp"> Hiện mật khẩu (dùng khi gõ qua Remote Desktop)</label></div>
    <button class="pri" id="go" style="width:100%">Đăng nhập</button>
    <p class="login-alt">Chưa có tài khoản? <a href="#/register">Đăng ký tài khoản</a></p></div>`;
  const go = async () => {
    try {
      const r = await api('POST', '/login', { username: $('#u').value, password: $('#p').value, otp: $('#otp')?.value || undefined });
      if (r.need_otp) {
        if (!$('#otp')) { $('#go').insertAdjacentHTML('beforebegin', `<div style="margin-bottom:14px"><label>Mã xác thực 6 số trên ứng dụng Authenticator</label><input id="otp" inputmode="numeric" autocomplete="one-time-code" maxlength="11" placeholder="123456"><small class="mut">Mất điện thoại: nhập một mã dự phòng (dạng xxxxx-xxxxx).</small></div>`); $('#otp').onkeydown = e => { if (e.key === 'Enter') go(); }; }
        $('#otp').focus(); return;
      }
      S.me = null; location.hash = '#/'; route();
    } catch (e) { toast(e.message, true); }
  };
  $('#go').onclick = go; $('#showp').onchange = e => $('#p').type = e.target.checked ? 'text' : 'password'; $('#p').onkeydown = e => { if (e.key === 'Enter') go(); };
}

function renderRegister() {
  const F = (id, lab, attrs = '', hint = '') => `<div style="margin-bottom:10px"><label for="${id}">${lab}</label><input id="${id}" ${attrs}>${hint ? `<small class="mut">${hint}</small>` : ''}</div>`;
  $('#app').innerHTML = `<div class="login card"><img class="login-logo" src="/logo.png" alt="Logo ATA"><h1>Đăng ký tài khoản</h1><p class="mut login-sub">Tài khoản sẽ được quản lý duyệt trước khi sử dụng</p>
    <div id="regf">${F('r_n', 'Họ và tên', 'autocomplete="name" autofocus')}
    ${F('r_u', 'Tên đăng nhập', 'autocomplete="username" autocapitalize="none"', 'Chữ không dấu, số, dấu chấm, viết liền, ví dụ: nguyenvana')}
    ${F('r_c', 'Email hoặc số điện thoại', 'autocomplete="email"', 'Để quản lý liên hệ khi duyệt')}
    ${F('r_p', 'Mật khẩu', 'type="password" autocomplete="new-password"', 'Tối thiểu 8 ký tự, gồm cả chữ và số')}
    ${F('r_p2', 'Nhập lại mật khẩu', 'type="password" autocomplete="new-password"')}
    <input id="r_w" tabindex="-1" autocomplete="off" aria-hidden="true" style="position:absolute;left:-9999px;width:1px;height:1px">
    <div style="margin-bottom:14px"><label style="display:flex;gap:6px;align-items:center;font-size:13px"><input type="checkbox" id="showp"> Hiện mật khẩu</label></div>
    <button class="pri" id="reg" style="width:100%">Gửi đăng ký</button></div>
    <p class="login-alt"><a href="#/login">← Quay lại đăng nhập</a></p></div>`;
  $('#showp').onchange = e => { $('#r_p').type = $('#r_p2').type = e.target.checked ? 'text' : 'password'; };
  $('#reg').onclick = async () => {
    const b = { full_name: $('#r_n').value, username: $('#r_u').value, contact: $('#r_c').value, password: $('#r_p').value, password2: $('#r_p2').value, website: $('#r_w').value };
    if (b.password !== b.password2) return toast('Hai lần nhập mật khẩu không khớp', true);
    $('#reg').disabled = true;
    try {
      await api('POST', '/register', b);
      $('#regf').innerHTML = `<div class="reg-ok"><b>Đã gửi đăng ký.</b><p>Tài khoản <b>${esc(b.username.trim().toLowerCase())}</b> đang <b>chờ duyệt</b>. Khi quản lý duyệt xong, anh/chị đăng nhập bằng tên đăng nhập và mật khẩu vừa đặt.</p></div>`;
    } catch (e) { toast(e.message, true); $('#reg').disabled = false; }
  };
}

// ---------------- Tổng quan ----------------
on(/^\/$/, async () => {
  if (needCompany()) return;
  const d = await api('GET', C(`/dashboard?from=${Q.from}&to=${Q.to}`));
  const m = S.meta, K = (t, v) => `<div class="card"><span class="mut">${t}</span><b>${fmt0(v)}</b></div>`;
  page('/', `<h1>${esc(m.company.name)}</h1>
    <div class="toolbar">${periodPicker()}<button id="ref">Xem</button></div>
    <div class="kpi">${K('Doanh thu', d.doanh_thu)}${K('Chi phí', d.chi_phi)}${K('Lợi nhuận trước thuế', d.loi_nhuan)}${K('Tiền mặt + ngân hàng', d.tien)}${K('Phải thu khách hàng', d.phai_thu)}${K('Phải trả nhà cung cấp', d.phai_tra)}${K('Hàng tồn kho', d.ton_kho)}</div>
    <h2>Lập chứng từ nhanh</h2><div class="row" style="gap:8px">${canWrite() ? Object.entries(m.types).filter(([k]) => ['BAN', 'MUA', 'KHAC'].includes(k)).map(([k, n]) => `<a class="btn" href="#/voucher/new/${k}">+ ${n}</a>`).join('') : '<span class="mut">Tài khoản chỉ có quyền xem</span>'}</div>
    <h2>Sổ kế toán theo chế độ ${esc(m.company.regime)}</h2>
    <div class="card"><table><tr><th>Mẫu sổ / báo cáo</th><th style="width:140px">Tình trạng</th></tr>
    ${m.books.map(b => `<tr class="click" data-k="${b.key}"><td>${esc(b.name)}</td><td class="c">${b.required ? '<span class="tag req">Bắt buộc</span>' : '<span class="tag">Tự chọn</span>'}</td></tr>`).join('')}</table></div>`);
  bindPeriod(() => route());
  $$('tr[data-k]').forEach(tr => tr.onclick = () => location.hash = '#/report/' + tr.dataset.k);
});
function periodPicker() { return `<div><label>Từ ngày</label><input type="date" id="pf" value="${Q.from}"></div><div><label>Đến ngày</label><input type="date" id="pt" value="${Q.to}"></div>
  <div><label>Kỳ nhanh</label><select id="pq"><option value="">—</option>${[1, 2, 3, 4].map(q => `<option value="q${q}">Quý ${q}</option>`).join('')}${Array.from({ length: 12 }, (_, i) => `<option value="m${i + 1}">Tháng ${i + 1}</option>`).join('')}<option value="y">Cả năm</option></select></div>`; }
function bindPeriod(cb) {
  const y = () => (Q.from || `${year}`).slice(0, 4);
  $('#pq').onchange = e => { const v = e.target.value, Y = y(); if (!v) return;
    const last = (yy, mm) => new Date(Date.UTC(+yy, mm, 0)).toISOString().slice(0, 10);
    if (v === 'y') { Q.from = `${Y}-01-01`; Q.to = `${Y}-12-31`; }
    else if (v[0] === 'q') { const q = +v[1]; Q.from = `${Y}-${String(q * 3 - 2).padStart(2, '0')}-01`; Q.to = last(Y, q * 3); }
    else { const mm = +v.slice(1); Q.from = `${Y}-${String(mm).padStart(2, '0')}-01`; Q.to = last(Y, mm); }
    $('#pf').value = Q.from; $('#pt').value = Q.to; cb(); };
  $('#pf').onchange = e => Q.from = e.target.value; $('#pt').onchange = e => Q.to = e.target.value;
  if ($('#ref')) $('#ref').onclick = cb;
}

// ---------------- Danh sách chứng từ ----------------
const HT_TABS = [['BR', 'Hóa đơn BR', 'BAN'], ['MV', 'Hóa đơn MV', 'MUA'], ['KHAC', 'Nghiệp vụ khác', 'KHAC'], ['KC', 'Kết chuyển KQKD', null]];
const htTabs = active => `<h1>Hạch toán chứng từ</h1><div class="tabs">${HT_TABS.map(([k, n]) => `<a href="#/hachtoan/${k}" class="${k === active ? 'on' : ''}">${n}</a>`).join('')}</div>`;
const backOf = T => ({ BAN: '#/hachtoan/BR', MUA: '#/hachtoan/MV', KHAC: '#/hachtoan/KHAC' }[T] || '#/vouchers/' + T);
on(/^\/hachtoan\/?(\w*)$/, async (tab) => {
  if (needCompany()) return;
  tab = HT_TABS.some(t => t[0] === tab) ? tab : 'BR';
  if (tab !== 'KC') return voucherList(HT_TABS.find(t => t[0] === tab)[2], '/hachtoan/' + tab, htTabs(tab));
  const tt58 = isTT58();
  const key = tt58 ? 'B02_DNSN' : S.meta.company.regime === 'TT24' ? 'B02_BCTC' : (['TT99', 'TT200'].includes(S.meta.company.regime) ? 'B02_DN' : 'B02_DNN');
  const r = await api('GET', C(`/reports/${key}?from=${Q.from}&to=${Q.to}`));
  const kcs = await api('GET', C(`/vouchers?type=KHAC&from=${Q.from}&to=${Q.to}&q=${encodeURIComponent('Kết chuyển')}`));
  page('/hachtoan/KC', `${htTabs('KC')}<div class="toolbar">${periodPicker()}<button id="ref">Xem</button></div>
    <div class="card"><h2 style="margin-top:0">${S.meta.company.regime === 'TT24' ? 'Kết quả hoạt động' : 'Kết quả kinh doanh'} ${tt58 ? 'tạm tính ' : ''}từ ${dvn(Q.from)} đến ${dvn(Q.to)}</h2>
    <table><tr><th>STT</th><th>Chỉ tiêu</th><th>Mã số</th><th>Số tiền</th></tr>${r.data.lines.map(l => tr([[esc(l.stt), 'c'], esc(l.name), [l.code, 'c'], [fmt0(l.value), 'n']], ['20', '60', '03'].includes(l.code) ? 'b' : '')).join('')}</table></div>
    ${isHKD() ? `<div class="card"><p>Hộ kinh doanh áp dụng <b>TT 152/2025/TT-BTC</b> không dùng tài khoản kế toán, không cần bút toán kết chuyển. Phần mềm tự lên sổ doanh thu, chi phí và thuế phải nộp theo kỳ đã chọn.</p><a class="btn" href="#/reports">Mở sổ kế toán</a></div>`
    : tt58 ? `<div class="card"><p>Doanh nghiệp áp dụng <b>TT 58/2026/TT-BTC</b> không dùng tài khoản kế toán, nên không cần bút toán kết chuyển. Phần mềm tự xác định kết quả kinh doanh và lên Sổ S2b-DNSN, B02-DNSN theo kỳ đã chọn.</p><a class="btn" href="#/report/B02_DNSN">Mở B02-DNSN</a></div>`
    : `<div class="card"><p class="mut">Bút toán kết chuyển gồm: khấu trừ thuế GTGT (Nợ 33311 / Có 1331), ${['TT99', 'TT200'].includes(S.meta.company.regime) ? 'kết chuyển chi phí sản xuất (TK 621, 622, 623, 627) sang TK 154 theo từng đối tượng THCP, ' : ''}kết chuyển doanh thu, thu nhập, chi phí (TK loại 5, 6, 7, 8) sang TK 911 và kết chuyển lãi/lỗ sang TK 4212. Thực hiện cuối tháng, quý hoặc năm, sau khi đã hạch toán đủ chứng từ và trước khi khóa sổ.</p>
      ${canWrite() ? '<button class="pri" id="kc">Tạo bút toán kết chuyển cho kỳ này</button>' : ''}</div>
      <div class="card"><h2 style="margin-top:0">Các bút toán kết chuyển trong kỳ</h2><table><tr><th>Ngày</th><th>Số CT</th><th>Diễn giải</th><th>Số tiền</th></tr>${kcs.map(v => `<tr class="click" data-id="${v.id}"><td class="c">${dvn(v.date)}</td><td>${esc(v.number)}</td><td>${esc(v.description)}</td><td class="n">${fmt(v.total)}</td></tr>`).join('') || '<tr><td colspan="4" class="c mut">Chưa có bút toán kết chuyển</td></tr>'}</table></div>`}`);
  bindPeriod(() => route());
  $$('tr[data-id]').forEach(x => x.onclick = () => location.hash = '#/voucher/' + x.dataset.id);
  if ($('#kc')) $('#kc').onclick = async () => { if (!confirm('Tạo bút toán kết chuyển cho kỳ ' + dvn(Q.from) + ' – ' + dvn(Q.to) + '?')) return; try { const x = await api('POST', C('/closing'), Q); toast('Đã tạo bút toán kết chuyển'); location.hash = '#/voucher/' + x.id; } catch (e) { toast(e.message, true); } };
});
on(/^\/vouchers\/(\w+)$/, async (type) => voucherList(type, '/vouchers/' + type, `<h1>${esc(S.meta?.types[type] || '')}</h1>`));
async function voucherList(type, active, head) {
  if (needCompany()) return;
  const q = $('#vq')?.value || '';
  const list = await api('GET', C(`/vouchers?type=${type}&from=${Q.from}&to=${Q.to}&q=${encodeURIComponent(q)}`));
  page(active, `${head}
    <div class="toolbar">${periodPicker()}<div><label>Tìm kiếm</label><input id="vq" value="${esc(q)}" placeholder="Số CT, đối tượng, diễn giải"></div><button id="ref">Lọc</button>
    <span style="flex:1"></span>${canWrite() && ['BAN', 'MUA'].includes(type) ? `<a class="btn" href="#/nhaphd/${type}">Nhập hóa đơn điện tử</a>` : ''}${canWrite() && type === 'KHAC' ? `<a class="btn" href="#/saoke">Nhập sao kê ngân hàng</a>` : ''}${canWrite() ? `<a class="btn pri" href="#/voucher/new/${type}">+ Thêm mới</a>` : ''}</div>
    <div class="card"><table><tr><th>Ngày</th><th>Số CT</th>${['BAN', 'MUA'].includes(type) ? '<th>Số HĐ</th>' : ''}<th>Đối tượng</th><th>Diễn giải</th><th>Số tiền</th>${['BAN', 'MUA'].includes(type) ? '<th>Thuế GTGT</th>' : ''}<th>Người lập</th></tr>
    ${list.map(v => `<tr class="click" data-id="${v.id}"><td class="c">${dvn(v.date)}</td><td>${esc(v.number)}${v.files ? ` <span title="${v.files} file đính kèm">📎${v.files}</span>` : ''}</td>${['BAN', 'MUA'].includes(type) ? `<td>${esc(v.invoice_no || (v.has_invoice ? '' : 'Bảng kê'))}</td>` : ''}<td>${esc(v.partner_name || '')}</td><td>${esc(v.description)}</td><td class="n">${fmt(v.total)}</td>${['BAN', 'MUA'].includes(type) ? `<td class="n">${fmt(v.vat_total)}</td>` : ''}<td>${esc(v.created_by_name || '')}</td></tr>`).join('') || '<tr><td colspan="8" class="c mut">Chưa có chứng từ trong kỳ</td></tr>'}
    <tr class="b"><td colspan="${['BAN', 'MUA'].includes(type) ? 5 : 4}">Tổng cộng (${list.length} chứng từ)</td><td class="n">${fmt(list.reduce((s, v) => s + v.total, 0))}</td>${['BAN', 'MUA'].includes(type) ? `<td class="n">${fmt(list.reduce((s, v) => s + v.vat_total, 0))}</td>` : ''}<td></td></tr></table></div>`);
  bindPeriod(() => route());
  $('#vq').onkeydown = e => { if (e.key === 'Enter') route(); };
  $$('tr[data-id]').forEach(tr => tr.onclick = () => location.hash = '#/voucher/' + tr.dataset.id);
}

// ---------------- Lập / sửa chứng từ ----------------
on(/^\/voucher\/(new\/\w+|\d+)$/, async (arg) => {
  if (needCompany()) return;
  const m = S.meta, tt58 = isTT58(), kt = m.company.vat_method === 'KT';
  let v;
  if (arg.startsWith('new/')) { const type = arg.slice(4); v = { type, date: new Date().toISOString().slice(0, 10), has_invoice: 1, lines: [{}], number: '' }; v.number = (await api('GET', C('/vouchers/next/' + type))).number; if (['THU', 'CHI', 'CHUYEN'].includes(type)) v.cash_account_id = m.cash[0]?.id; }
  else v = await api('GET', C('/vouchers/' + arg));
  const T = v.type;
  const purposes = T === 'THU' ? m.thu : T === 'CHI' ? m.chi : null;
  const items = m.items, stocked = it => it && it.kind !== 'DV';
  const accOpts = sel => `<option value="">—</option>` + leafAccounts().map(a => `<option value="${a.code}" ${a.code === sel ? 'selected' : ''}>${a.code} – ${esc(a.name)}</option>`).join('');
  const cpOpts = sel => `<option value="">—</option>` + Object.entries(m.cp_groups).map(([k, n]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${esc(cpLabel(k, n))}</option>`).join('');
  const blOpts = sel => opts(m.lines, 'id', l => `${l.name} (GTGT ${l.vat_pct}%, TNDN ${l.cit_pct}%)`, sel, '—');
  const showBL = T === 'BAN' && (!kt || m.company.cit_method === 'TL');
  const purposeOf = l => purposes ? (Object.entries(purposes).find(([, p]) => p[1] === l.account && (!p[2] || p[2] === l.cp_group))?.[0] || '') : '';
  const lines = (v.lines.length ? v.lines : [{}]).map(l => ({ ...l, purpose: purposeOf(l) }));

  const cols = {
    BAN: ['item', 'desc', ...(showBL ? ['bl'] : []), 'qty', 'price', 'amount', ...(kt ? ['vat', 'vatamt'] : []), 'acc', 'acc2', 'dpart', 'cpart', 'dwh', 'cwh', 'co'],
    MUA: ['item', 'desc', 'qty', 'price', 'amount', 'vat', 'vatamt', 'acc', 'acc2', 'dpart', 'cpart', 'dwh', 'cwh', 'co', 'months', 'cp'],
    THU: ['purpose', 'desc', ...(tt58 ? [] : ['acc']), 'amount'],
    CHI: ['purpose', 'desc', ...(tt58 ? [] : ['acc']), 'cp', 'amount'],
    CHUYEN: ['desc', 'amount'],
    NK: ['item', 'desc', 'qty', 'amount', ...(tt58 ? [] : ['acc2'])],
    XK: ['item', 'desc', 'qty', tt58 ? 'cp' : 'acc'],
    KHAC: ['desc', 'acc', 'acc2', 'dpart', 'cpart', 'dwh', 'cwh', 'co', 'months', 'item', 'qty', 'amount', 'cp'],
  }[T];
  const H = { item: 'Hàng hóa, dịch vụ', desc: 'Diễn giải', bl: 'Ngành nghề (tỷ lệ thuế)', qty: 'Số lượng', price: 'Đơn giá', amount: T === 'XK' ? '' : 'Thành tiền', vat: '% GTGT', vatamt: 'Tiền thuế GTGT',
    acc: T === 'THU' ? 'TK Có' : 'TK Nợ', acc2: 'TK Có', cp: 'Nhóm chi phí (S2b)', dpart: 'Đối tượng Nợ', cpart: 'Đối tượng Có', dwh: 'Kho Nợ', cwh: 'Kho Có', co: 'Đối tượng THCP', months: 'Số tháng KH/PB', purpose: T === 'THU' ? 'Nội dung thu' : 'Nội dung chi', partner: 'Đối tượng' };
  const cell = (c, l, i) => {
    switch (c) {
      case 'item': return `<select data-f="item_id" data-i="${i}">${opts(items, 'id', x => `${x.code} – ${x.name}`, l.item_id, '— Chọn —')}</select>`;
      case 'desc': return `<input data-f="description" data-i="${i}" value="${esc(l.description)}">`;
      case 'bl': return `<select data-f="bl_id" data-i="${i}">${blOpts(l.bl_id)}</select>`;
      case 'qty': return `<input data-f="qty" data-i="${i}" value="${fmtQ(l.qty)}" style="text-align:right;width:80px">`;
      case 'price': return `<input data-f="price" data-i="${i}" value="${fmt(l.price)}" style="text-align:right;width:110px">`;
      case 'amount': return (T === 'XK' || (T === 'KHAC' && stocked(items.find(x => x.id == l.item_id)) && /^15[235-7]/.test(l.account2 || '') && !/^15[235-7]/.test(l.account || ''))) ? '<span class="mut">Giá xuất tự tính</span>' : `<input data-f="amount" data-i="${i}" value="${fmt(l.amount)}" style="text-align:right;width:130px">`;
      case 'vat': return `<select data-f="vat_rate" data-i="${i}" style="width:70px">${[0, 5, 8, 10].map(r => `<option ${+l.vat_rate === r ? 'selected' : ''}>${r}</option>`).join('')}</select>`;
      case 'vatamt': return `<input data-f="vat_amount" data-i="${i}" value="${fmt(l.vat_amount)}" style="text-align:right;width:110px">`;
      case 'acc': return ['BAN', 'MUA', 'KHAC'].includes(T) ? `<input list="dlacc" data-f="account" data-i="${i}" value="${esc(l.account || '')}" style="width:80px">` : `<select data-f="account" data-i="${i}">${accOpts(l.account)}</select>`;
      case 'acc2': return ['BAN', 'MUA', 'KHAC'].includes(T) ? `<input list="dlacc" data-f="account2" data-i="${i}" value="${esc(l.account2 || '')}" style="width:80px">` : `<select data-f="account2" data-i="${i}">${accOpts(l.account2)}</select>`;
      case 'dpart': return `<select data-f="debit_partner_id" data-i="${i}">${opts(m.partners, 'id', p => `${p.code} – ${p.name}`, l.debit_partner_id, '—')}</select>`;
      case 'cpart': return `<select data-f="credit_partner_id" data-i="${i}">${opts(m.partners, 'id', p => `${p.code} – ${p.name}`, l.credit_partner_id, '—')}</select>`;
      case 'dwh': return `<select data-f="debit_wh_id" data-i="${i}">${opts(m.whs, 'id', 'name', l.debit_wh_id, '—')}</select>`;
      case 'cwh': return `<select data-f="credit_wh_id" data-i="${i}">${opts(m.whs, 'id', 'name', l.credit_wh_id, '—')}</select>`;
      case 'months': return /^(21[123]|242)/.test(l.account || '') ? `<input data-f="months" data-i="${i}" value="${l.months || ''}" placeholder="tháng" title="Số tháng khấu hao (TSCĐ) hoặc số kỳ phân bổ (TK 242, CCDC). Phần mềm tự ghi tăng vào danh mục TSCĐ, CCDC." style="text-align:right;width:70px;background:#fffbe6">` : '<span class="mut">—</span>';
      case 'co': return `<select data-f="cost_object_id" data-i="${i}">${opts(m.cos, 'id', x => `${x.code} – ${x.name}`, l.cost_object_id, '—')}</select>`;
      case 'cp': return (T === 'MUA' && /^15[235-7]/.test(l.account || '')) ? '<span class="mut">Nhập kho</span>' : `<select data-f="cp_group" data-i="${i}">${cpOpts(l.cp_group)}</select>`;
      case 'purpose': return `<select data-f="purpose" data-i="${i}">${opts(Object.entries(purposes).map(([k, p]) => ({ k, n: p[0] })), 'k', 'n', l.purpose, '— Chọn —')}</select>`;
      case 'partner': return `<select data-f="partner_id" data-i="${i}">${opts(m.partners, 'id', 'name', l.partner_id, '—')}</select>`;
    }
  };
  const cashCode = () => { const c = m.cash.find(x => x.id == ($('#f_cash')?.value || v.cash_account_id)); return c ? c.account_code : null; };
  const hdrPartner = () => +($('#f_partner')?.value || v.partner_id) || null;
  const defWh = it => it?.wh_id || m.whs[0]?.id || null;
  const fillDefaults = l => {
    const it = items.find(x => x.id == l.item_id), stk = stocked(it);
    if (T === 'BAN') {
      l.account = l.account || cashCode() || '131';
      l.account2 = l.account2 || (it ? ({ HH: m.map.rev_goods, TP: m.map.rev_fg, DV: m.map.rev_service }[it.kind] || m.map.rev_other) : m.map.rev_service);
      if (!l.debit_partner_id && !/^11/.test(l.account)) l.debit_partner_id = hdrPartner();
      if (stk && !l.credit_wh_id) l.credit_wh_id = defWh(it);
    } else if (T === 'MUA') {
      l.account = l.account || (stk ? m.map.stock[it.kind] : (cpBase(l.cp_group) === 'đ' ? '635' : m.map.admin_exp));
      l.account2 = l.account2 || cashCode() || '331';
      if (!l.credit_partner_id && !/^11/.test(l.account2)) l.credit_partner_id = hdrPartner();
      if (stk && /^15[235-7]/.test(l.account) && !l.debit_wh_id) l.debit_wh_id = defWh(it);
    }
  };
  const partnerList = T === 'BAN' ? m.partners.filter(p => p.is_customer) : T === 'MUA' ? m.partners.filter(p => p.is_supplier) : m.partners;
  const payOpts = `<option value="">Ghi nợ (chưa thanh toán)</option>` + opts(m.cash, 'id', 'name', v.cash_account_id);
  const header = `<div class="row">
    <div class="sm"><label>Số chứng từ</label><input id="f_number" value="${esc(v.number)}"></div>
    <div class="sm" style="flex-basis:150px"><label>Ngày</label><input type="date" id="f_date" value="${v.date}"></div>
    ${T !== 'CHUYEN' ? `<div class="w2"><label>${T === 'BAN' ? 'Khách hàng' : T === 'MUA' ? 'Nhà cung cấp' : 'Đối tượng'}</label><select id="f_partner">${opts(partnerList, 'id', p => `${p.code} – ${p.name}`, v.partner_id, '—')}</select></div>` : ''}
    ${['BAN', 'MUA'].includes(T) ? `<div><label>Thanh toán</label><select id="f_cash">${payOpts}</select></div>` : ''}
    ${['THU', 'CHI'].includes(T) ? `<div><label>${T === 'THU' ? 'Thu vào' : 'Chi từ'}</label><select id="f_cash">${opts(m.cash, 'id', 'name', v.cash_account_id)}</select></div>` : ''}
    ${T === 'CHUYEN' ? `<div><label>Chuyển từ</label><select id="f_cash">${opts(m.cash, 'id', 'name', v.cash_account_id)}</select></div><div><label>Chuyển đến</label><select id="f_cash2">${opts(m.cash, 'id', 'name', v.cash_account2_id)}</select></div>` : ''}
  </div><div class="row" style="margin-top:8px">
    <div class="w2"><label>Diễn giải</label><input id="f_desc" value="${esc(v.description)}"></div>
    ${['BAN', 'MUA'].includes(T) ? `<div class="sm"><label>Số hóa đơn</label><input id="f_inv" value="${esc(v.invoice_no)}"></div><div class="sm" style="flex-basis:150px"><label>Ngày hóa đơn</label><input type="date" id="f_invd" value="${v.invoice_date || ''}"></div><div class="sm" style="flex-basis:150px"><label title="Bỏ trống: ngày chứng từ + số ngày nợ của đối tượng (mặc định ${m.company.pay_days ?? 30} ngày)">Hạn thanh toán</label><input type="date" id="f_due" value="${v.due_date || ''}"></div>` : ''}
    ${T === 'MUA' ? `<div><label>Chứng từ đầu vào</label><select id="f_hasinv"><option value="1">Có hóa đơn</option><option value="0" ${v.has_invoice ? '' : 'selected'}>Bảng kê mua vào không có hóa đơn</option></select></div>` : ''}
  </div>`;
  const draw = () => {
    lines.forEach(fillDefaults);
    $('#lines').innerHTML = `<datalist id="dlacc">${leafAccounts().map(a => `<option value="${a.code}">${esc(a.name)}</option>`).join('')}</datalist><div style="overflow-x:auto"><table class="lines"><tr><th style="width:30px">#</th>${cols.map(c => `<th>${H[c]}</th>`).join('')}<th style="width:30px"></th></tr>
      ${lines.map((l, i) => `<tr><td class="c">${i + 1}</td>${cols.map(c => `<td${['qty', 'price', 'amount', 'vatamt'].includes(c) ? ' class="n"' : ''}>${cell(c, l, i)}</td>`).join('')}<td><button data-del="${i}" title="Xóa dòng">×</button></td></tr>`).join('')}
      <tr class="b"><td></td><td colspan="${cols.indexOf('amount') > 0 ? cols.indexOf('amount') : cols.length}">Tổng cộng</td>${cols.indexOf('amount') >= 0 ? `<td class="n" id="tot"></td>${cols.slice(cols.indexOf('amount') + 1).map(c => `<td class="n" ${c === 'vatamt' ? 'id="totv"' : ''}></td>`).join('')}` : ''}<td></td></tr></table>
      </div><button id="addl" style="margin-top:6px">+ Thêm dòng</button>`;
    totals();
    $$('#lines [data-f]').forEach(el => el.onchange = e => {
      const i = +el.dataset.i, f = el.dataset.f, l = lines[i];
      l[f] = ['qty', 'price', 'amount', 'vat_amount', 'months'].includes(f) ? num(el.value) : el.value;
      if (f === 'item_id' && T !== 'KHAC') { l.account = T === 'MUA' ? '' : l.account; l.account2 = T === 'BAN' ? '' : l.account2; l.debit_wh_id = l.credit_wh_id = null; }
      if (f === 'item_id') { const it = items.find(x => x.id == el.value); if (it) { l.description = l.description || it.name; if (T === 'BAN') { l.price = l.price || it.sale_price; l.bl_id = l.bl_id || it.bl_id; } l.vat_rate = kt ? it.vat_rate : (T === 'MUA' ? it.vat_rate : 0); } }
      if (f === 'purpose' && purposes[l.purpose]) { const p = purposes[l.purpose]; l.account = p[1]; l.cp_group = p[2] || (T === 'CHI' && /^(6|8)/.test(p[1]) ? 'e' : ''); l.description = l.description || p[0]; }
      if (['qty', 'price', 'item_id'].includes(f) && T !== 'XK' && T !== 'NK' && l.qty && l.price) l.amount = Math.round(l.qty * l.price);
      if (['qty', 'price', 'amount', 'vat_rate', 'item_id'].includes(f)) l.vat_amount = Math.round((l.amount || 0) * (+l.vat_rate || 0) / 100);
      fillDefaults(l);
      draw();
    });
    $$('[data-del]').forEach(b => b.onclick = () => { lines.splice(+b.dataset.del, 1); if (!lines.length) lines.push({}); draw(); });
    $('#addl').onclick = () => { lines.push({ vat_rate: lines[lines.length - 1]?.vat_rate }); draw(); };
  };
  const totals = () => { if ($('#tot')) $('#tot').textContent = fmt0(lines.reduce((s, l) => s + (+l.amount || 0), 0)); if ($('#totv')) $('#totv').textContent = fmt0(lines.reduce((s, l) => s + (+l.vat_amount || 0), 0)); };
  page(['BAN', 'MUA', 'KHAC'].includes(T) ? '/hachtoan/' + { BAN: 'BR', MUA: 'MV', KHAC: 'KHAC' }[T] : '/vouchers/' + T, `${['BAN', 'MUA', 'KHAC'].includes(T) ? htTabs({ BAN: 'BR', MUA: 'MV', KHAC: 'KHAC' }[T]) : ''}<h${['BAN', 'MUA', 'KHAC'].includes(T) ? 2 : 1}>${esc(m.types[T])} ${v.id ? '– ' + esc(v.number) : '(mới)'}</h${['BAN', 'MUA', 'KHAC'].includes(T) ? 2 : 1}>
    <div class="card">${header}</div><div class="card" id="lines"></div>
    ${v.id ? '<div class="card noprint" id="att"></div>' : ''}
    ${v.entries?.length && !tt58 ? `<div class="card"><h2 style="margin-top:0">Bút toán</h2><table><tr><th>TK Nợ</th><th>TK Có</th><th>Số tiền</th><th>Diễn giải</th></tr>${v.entries.map(e => `<tr><td class="c">${e.debit}</td><td class="c">${e.credit}</td><td class="n">${fmt(e.amount)}</td><td>${esc(e.description)}${e.src === 'cost' ? ' <span class="tag">tự tính</span>' : ''}</td></tr>`).join('')}</table></div>` : ''}
    <div class="row noprint" style="gap:8px">${canWrite() ? `<button class="pri" id="save">Lưu chứng từ</button>${v.id ? '<button class="danger" id="del">Xóa</button>' : ''}<button id="savenew">Lưu và thêm mới</button>` : ''}${v.id ? `<a class="btn" href="#/inphieu/${v.id}">In phiếu</a>` : ''}<a class="btn" href="${backOf(T)}">Quay lại</a></div>`);
  draw();
  let prevPartner = hdrPartner(), prevCash = cashCode() || (T === 'BAN' ? '131' : '331');
  $('#f_partner')?.addEventListener('change', () => { const np = hdrPartner(); for (const l of lines) { const k = T === 'BAN' ? 'debit_partner_id' : T === 'MUA' ? 'credit_partner_id' : null; if (k && (!l[k] || l[k] == prevPartner)) l[k] = np; } prevPartner = np; draw(); });
  $('#f_cash')?.addEventListener('change', () => { if (!['BAN', 'MUA'].includes(T)) return; const nc = cashCode() || (T === 'BAN' ? '131' : '331'); const k = T === 'BAN' ? 'account' : 'account2'; for (const l of lines) if (!l[k] || l[k] === prevCash) l[k] = nc; prevCash = nc; draw(); });
  const collect = () => ({ type: T, number: $('#f_number').value, date: $('#f_date').value, description: $('#f_desc').value, partner_id: $('#f_partner')?.value || null,
    cash_account_id: $('#f_cash')?.value || null, cash_account2_id: $('#f_cash2')?.value || null, invoice_no: $('#f_inv')?.value, invoice_date: $('#f_invd')?.value || null, due_date: $('#f_due')?.value || null,
    has_invoice: $('#f_hasinv') ? $('#f_hasinv').value === '1' : true, lines: lines.map(l => (T === 'MUA' && tt58 && !l.account && !stocked(items.find(x => x.id == l.item_id))) ? { ...l, account: cpBase(l.cp_group) === 'đ' ? '635' : '6422' } : (T === 'XK' && tt58 ? { ...l, account: '6422', cp_group: l.cp_group || 'a' } : l)) });
  const save = async (next) => { try { const r = v.id ? await api('PUT', C('/vouchers/' + v.id), collect()) : await api('POST', C('/vouchers'), collect()); toast('Đã lưu chứng từ'); location.hash = next ? '#/voucher/new/' + T + '?' + Date.now() : '#/voucher/' + r.id; if (next) route(); } catch (e) { toast(e.message, true); } };
  if ($('#save')) { $('#save').onclick = () => save(false); $('#savenew').onclick = () => save(true); }
  if (v.id) attachBox($('#att'), { voucher_id: v.id });
  if ($('#del')) $('#del').onclick = async () => { if (!confirm('Xóa chứng từ ' + v.number + '?')) return; try { await api('DELETE', C('/vouchers/' + v.id)); toast('Đã xóa'); location.hash = backOf(T); } catch (e) { toast(e.message, true); } };
});
on(/^\/voucher\/new\/(\w+)\?\d+$/, async (t) => { location.hash = '#/voucher/new/' + t; });

// ---------------- Khấu hao, phân bổ ----------------
let KP = new Date().toISOString().slice(0, 7);
on(/^\/khauhao$/, async () => {
  if (needCompany()) return;
  const d = await api('GET', C('/depreciation?period=' + KP));
  const sum = d.lines.reduce((s, x) => s + x.amount, 0);
  page('/khauhao', `<h1>Tính khấu hao TSCĐ, phân bổ chi phí</h1>
    <div class="toolbar"><div><label>Kỳ (tháng)</label><input type="month" id="kp" value="${KP}"></div><button id="xem">Xem</button>${canWrite() ? `<button class="pri" id="run">${d.voucher ? 'Tính lại và lập lại chứng từ' : 'Lập chứng từ khấu hao, phân bổ'}</button>` : ''}<a class="btn" href="#/cat/assets">Danh mục TSCĐ, CP trả trước</a></div>
    ${d.voucher ? `<p class="tag">Đã lập chứng từ <a href="#/voucher/${d.voucher.id}">${esc(d.voucher.number)}</a> – ${fmt(d.voucher.total)} đ. Bấm "Tính lại" sẽ xóa chứng từ cũ và lập lại theo danh mục hiện tại.</p>` : ''}
    <div class="card"><table><tr><th>Mã</th><th>Tên</th><th>Loại</th><th>TK Nợ</th><th>TK Có</th><th>Nguyên giá / giá trị</th><th>Lũy kế trước kỳ</th><th>Số trích kỳ này</th><th>Lũy kế sau kỳ</th></tr>
    ${d.lines.map(x => tr([esc(x.code), esc(x.name), AKINDS[x.kind], [x.debit, 'c'], [x.credit, 'c'], N(x.cost), N(x.before), N(x.amount), N(x.after)])).join('') || '<tr><td colspan="9" class="c mut">Không có tài sản / khoản chi phí cần trích trong kỳ</td></tr>'}
    ${tr([['Tổng cộng', '', 7], N(sum), ['', '']], 'b')}</table></div>`);
  $('#xem').onclick = () => { KP = $('#kp').value; route(); };
  $('#kp').onchange = () => { KP = $('#kp').value; route(); };
  if ($('#run')) $('#run').onclick = async () => { try { const r = await api('POST', C('/depreciation'), { period: $('#kp').value }); toast(r.id ? `Đã lập chứng từ (${r.count} dòng, ${fmt(r.total)} đ)` : 'Không có số cần trích'); route(); } catch (e) { toast(e.message, true); } };
});

// ---------------- Danh mục ----------------
const CAT = {
  partners: { title: 'Khách hàng, nhà cung cấp, nhân viên', cols: [['code', 'Mã'], ['name', 'Tên'], ['tax_code', 'MST'], ['address', 'Địa chỉ'], ['phone', 'Điện thoại'], ['is_customer', 'Khách hàng', 'bool'], ['is_supplier', 'NCC', 'bool'], ['is_employee', 'Nhân viên', 'bool'], ['pay_days', 'Số ngày nợ', 'num']] },
  items: { title: 'Hàng hóa, vật tư, dịch vụ', cols: [['code', 'Mã'], ['name', 'Tên'], ['unit', 'ĐVT'], ['kind', 'Loại', 'kind'], ['sale_price', 'Giá bán', 'num'], ['vat_rate', '% GTGT', 'num'], ['bl_id', 'Ngành nghề', 'bl'], ['wh_id', 'Kho mặc định', 'wh']] },
  cash_accounts: { title: 'Quỹ tiền mặt, tài khoản ngân hàng', cols: [['name', 'Tên'], ['kind', 'Loại', 'cashkind'], ['bank_no', 'Số tài khoản'], ['bank_name', 'Ngân hàng']] },
  warehouses: { title: 'Kho', cols: [['code', 'Mã kho'], ['name', 'Tên kho'], ['address', 'Địa chỉ']] },
  cost_objects: { title: 'Đối tượng tập hợp chi phí', note: 'Công trình, đơn hàng, sản phẩm, bộ phận... dùng để tập hợp chi phí sản xuất, kinh doanh.', cols: [['code', 'Mã'], ['name', 'Tên đối tượng'], ['kind', 'Loại (công trình, đơn hàng, sản phẩm...)']] },
  cp_subgroups: { title: 'Nhóm chi phí', note: 'Nhân viên kế toán tự thêm nhóm chi phí chi tiết để theo dõi (ví dụ: Phí ngân hàng, Xăng xe, Tiếp khách...). Mỗi nhóm phải thuộc 1 trong 6 nhóm chi phí theo mẫu sổ S2b-DNSN (Thông tư 58/2026/TT-BTC): trên sổ S2b, BCTC, tờ khai số liệu vẫn cộng vào nhóm gốc, sổ S2b hiện thêm dòng "Trong đó" theo nhóm chi tiết. Nhóm đã dùng trên chứng từ thì không xóa, không đổi nhóm gốc được (chỉ sửa tên).', cols: [['parent', 'Thuộc nhóm (mẫu S2b)', 'cpparent'], ['name', 'Tên nhóm chi phí']] },
  business_lines: { title: 'Ngành nghề và tỷ lệ % tính thuế', note: 'Tỷ lệ % GTGT theo Luật Thuế GTGT 2024 (phương pháp trực tiếp); tỷ lệ % TNDN theo Điều 11 Luật Thuế TNDN 2025 và Điều 12 Nghị định 320/2025/NĐ-CP (DN doanh thu năm ≤ 3 tỷ đồng). Anh/chị kiểm tra và chỉnh theo thực tế.', cols: [['name', 'Tên ngành nghề'], ['vat_pct', '% GTGT', 'num'], ['cit_pct', '% TNDN', 'num']] },
};
CAT.assets = { title: 'TSCĐ, công cụ dụng cụ, chi phí chờ phân bổ', note: 'Loại "TSCĐ": khấu hao đường thẳng theo tháng, tháng đầu và tháng thôi trích tính theo số ngày (TT 45/2013/TT-BTC); đơn vị HCSN có thể chọn "Hao mòn theo năm" (tính 1 lần vào tháng 12). Loại "Phân bổ": chi phí chờ phân bổ, CCDC (TK 242) phân bổ đều theo số kỳ. Để trống TK thì phần mềm lấy TK mặc định theo chế độ kế toán. Lũy kế đầu kỳ: số đã khấu hao / phân bổ trước khi dùng phần mềm. TSCĐ, CCDC mua mới: chỉ cần hạch toán Nợ 211x, 213x hoặc 242 trên Hóa đơn MV / Nghiệp vụ khác và nhập "Số tháng KH/PB", phần mềm tự ghi tăng vào danh mục này (nguyên giá, số tháng lấy theo chứng từ).',
  cols: [['code', 'Mã'], ['name', 'Tên tài sản / khoản chi phí'], ['kind', 'Loại', 'akind'], ['cost', 'Nguyên giá / giá trị', 'num'], ['start_date', 'Ngày bắt đầu tính', 'date'], ['months', 'Số tháng SD / số kỳ PB', 'num'],
    ['accum_open', 'Lũy kế đầu kỳ', 'num'], ['asset_account', 'TK tài sản', 'acc'], ['dep_account', 'TK khấu hao / TK Có', 'acc'], ['exp_account', 'TK chi phí', 'acc'], ['cost_object_id', 'Đối tượng THCP', 'co'], ['method', 'Cách tính', 'method'], ['stop_date', 'Ngày thôi trích', 'date'], ['posted', 'Đã trích (phần mềm)', 'ro'], ['vnumber', 'Chứng từ ghi tăng', 'txt']] };
const AKINDS = { TS: 'TSCĐ', PB: 'Phân bổ (242, CCDC)' }, METHODS = { M: 'Theo tháng', Y: 'Hao mòn theo năm (HCSN)' };
const KINDS = { HH: 'Hàng hóa', VL: 'Nguyên vật liệu', DC: 'Công cụ dụng cụ', TP: 'Thành phẩm', DV: 'Dịch vụ' };
on(/^\/cat\/(\w+)$/, async (t) => {
  if (needCompany()) return;
  const cfg = CAT[t], list = await api('GET', C('/' + t));
  const show = (c, x) => c[2] === 'bool' ? (x[c[0]] ? '✓' : '') : c[2] === 'kind' ? KINDS[x[c[0]]] : c[2] === 'cashkind' ? (x[c[0]] === 'NH' ? 'Ngân hàng' : 'Tiền mặt') : c[2] === 'bl' ? (S.meta.lines.find(l => l.id === x[c[0]])?.name || '') : c[2] === 'wh' ? (S.meta.whs.find(l => l.id === x[c[0]])?.name || '') : c[2] === 'num' || c[2] === 'ro' ? fmtQ(x[c[0]]) : c[2] === 'akind' ? AKINDS[x[c[0]]] || '' : c[2] === 'cpparent' ? esc(`${x[c[0]]}) ${S.meta.cp_groups[x[c[0]]] || ''}`) : c[2] === 'method' ? (x.kind === 'TS' ? METHODS[x[c[0]]] || '' : '') : c[2] === 'co' ? (S.meta.cos.find(l => l.id === x[c[0]])?.code || '') : c[2] === 'date' ? dvn(x[c[0]]) : esc(x[c[0]]);
  const input = (c, x) => c[2] === 'bool' ? `<input type="checkbox" id="e_${c[0]}" ${x[c[0]] ? 'checked' : ''}>` : c[2] === 'kind' ? `<select id="e_${c[0]}">${opts(Object.entries(KINDS).map(([k, n]) => ({ k, n })), 'k', 'n', x[c[0]] || 'HH')}</select>`
    : c[2] === 'cashkind' ? `<select id="e_${c[0]}"><option value="TM">Tiền mặt</option><option value="NH" ${x[c[0]] === 'NH' ? 'selected' : ''}>Ngân hàng</option></select>` : c[2] === 'bl' ? `<select id="e_${c[0]}">${opts(S.meta.lines, 'id', 'name', x[c[0]], '—')}</select>` : c[2] === 'wh' ? `<select id="e_${c[0]}">${opts(S.meta.whs, 'id', 'name', x[c[0]], '—')}</select>`
    : c[2] === 'cpparent' ? `<select id="e_${c[0]}">${opts(Object.entries(S.meta.cp_groups).filter(([k]) => !k.includes('.')).map(([k, n]) => ({ k, n: `${k}) ${n}` })), 'k', 'n', x[c[0]] || 'e')}</select>`
    : c[2] === 'akind' ? `<select id="e_${c[0]}">${opts(Object.entries(AKINDS).map(([k, n]) => ({ k, n })), 'k', 'n', x[c[0]] || 'TS')}</select>`
    : c[2] === 'method' ? `<select id="e_${c[0]}">${opts(Object.entries(METHODS).map(([k, n]) => ({ k, n })), 'k', 'n', x[c[0]] || 'M')}</select>`
    : c[2] === 'co' ? `<select id="e_${c[0]}">${opts(S.meta.cos, 'id', o => `${o.code} – ${o.name}`, x[c[0]], '—')}</select>`
    : c[2] === 'acc' ? `<input id="e_${c[0]}" list="dlacc2" value="${esc(x[c[0]] || '')}" placeholder="mặc định"><datalist id="dlacc2">${leafAccounts().map(a => `<option value="${a.code}">${esc(a.name)}</option>`).join('')}</datalist>`
    : c[2] === 'date' ? `<input type="date" id="e_${c[0]}" value="${esc(x[c[0]] || '')}">`
    : c[2] === 'ro' ? `<input id="e_${c[0]}" value="${fmtQ(x[c[0]] || 0)}" disabled>` : c[2] === 'txt' ? `<input id="e_${c[0]}" value="${esc(x[c[0]] || '')}" disabled>`
    : `<input id="e_${c[0]}" value="${esc(c[2] === 'num' ? (x[c[0]] ?? '') : x[c[0]])}">`;
  page('/cat/' + t, `<h1>${cfg.title}</h1>${cfg.note ? `<p class="mut">${cfg.note}</p>` : ''}
    <div class="card" id="edit" style="display:none"></div>
    <div class="card" id="imp" style="display:none"></div>
    <div class="toolbar">${canWrite() ? `<button class="pri" id="add">+ Thêm mới</button>${['partners', 'items'].includes(t) ? '<button id="impb">Nhập từ Excel</button>' : ''}` : ''}<div><input id="flt" placeholder="Lọc nhanh..."></div></div>
    <div class="card"><table id="tbl"><tr>${cfg.cols.map(c => `<th>${c[1]}</th>`).join('')}</tr>${list.map(x => `<tr class="click" data-id="${x.id}">${cfg.cols.map(c => `<td class="${c[2] === 'num' ? 'n' : c[2] === 'bool' ? 'c' : ''}">${show(c, x)}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="9" class="c mut">Chưa có dữ liệu</td></tr>`}</table></div>`);
  const edit = (x) => {
    const el = $('#edit'); el.style.display = '';
    el.innerHTML = `<div class="row">${cfg.cols.map(c => `<div class="${c[0] === 'name' || c[0] === 'address' ? 'w2' : ''}"><label>${c[1]}</label>${input(c, x)}</div>`).join('')}</div>
      <div class="row" style="margin-top:10px;gap:8px">${canWrite() ? `<button class="pri" id="sv">Lưu</button>${x.id ? '<button class="danger" id="dl">Xóa</button>' : ''}` : ''}<button id="cc">Đóng</button></div>`;
    $('#cc').onclick = () => el.style.display = 'none';
    if ($('#sv')) $('#sv').onclick = async () => {
      const b = {}; for (const c of cfg.cols.filter(c => !['ro', 'txt'].includes(c[2]))) { const e = $('#e_' + c[0]); b[c[0]] = c[2] === 'bool' ? e.checked : c[2] === 'num' ? (e.value === '' ? null : +e.value.replace(',', '.')) : e.value; }
      try { x.id ? await api('PUT', C(`/${t}/${x.id}`), b) : await api('POST', C('/' + t), b); toast('Đã lưu'); await loadMeta(); route(); } catch (e) { toast(e.message, true); }
    };
    if ($('#dl')) $('#dl').onclick = async () => { if (!confirm('Xóa?')) return; try { await api('DELETE', C(`/${t}/${x.id}`)); await loadMeta(); route(); } catch (e) { toast(e.message, true); } };
    el.scrollIntoView();
  };
  if ($('#impb')) $('#impb').onclick = () => importBox($('#imp'), { target: t });
  if ($('#add')) $('#add').onclick = () => edit(t === 'partners' ? { is_customer: 1 } : t === 'items' ? { vat_rate: 10 } : t === 'assets' ? { kind: 'TS', method: 'M' } : {});
  $$('#tbl tr[data-id]').forEach(tr => tr.onclick = () => edit(list.find(x => x.id == tr.dataset.id)));
  $('#flt').oninput = e => { const s = e.target.value.toLowerCase(); $$('#tbl tr[data-id]').forEach(tr => tr.style.display = tr.textContent.toLowerCase().includes(s) ? '' : 'none'); };
});

// ---------------- Hệ thống tài khoản ----------------
on(/^\/accounts$/, async () => {
  if (needCompany()) return;
  page('/accounts', `<h1>Hệ thống tài khoản (${esc(S.meta.company.regime)})</h1>
    ${S.meta.role === 'quanly' ? `<div class="card"><div class="row"><div class="sm"><label>TK cấp trên</label><input id="ap"></div><div class="sm"><label>Số hiệu TK chi tiết</label><input id="ac"></div><div class="w2"><label>Tên tài khoản</label><input id="an"></div><button class="pri" id="aa">Thêm TK chi tiết</button></div></div>` : ''}
    <div class="card"><table><tr><th>Số hiệu</th><th>Tên tài khoản</th><th>Tính chất</th></tr>${S.meta.accounts.map(a => `<tr><td style="padding-left:${(a.code.length - 3) * 10 + 7}px">${a.parent ? a.code : '<b>' + a.code + '</b>'}</td><td>${a.parent ? esc(a.name) : '<b>' + esc(a.name) + '</b>'}</td><td class="c">${{ D: 'Dư Nợ', C: 'Dư Có', L: 'Lưỡng tính' }[a.nature] || ''}</td></tr>`).join('')}</table></div>`);
  if ($('#aa')) $('#aa').onclick = async () => { try { await api('POST', C('/accounts'), { parent: $('#ap').value, code: $('#ac').value, name: $('#an').value }); await loadMeta(); toast('Đã thêm'); route(); } catch (e) { toast(e.message, true); } };
});

// ---------------- Số dư đầu kỳ ----------------
on(/^\/openings$/, async () => {
  if (needCompany()) return;
  const m = S.meta, rows = await api('GET', C('/openings'));
  const cash = m.cash.map(c => ({ c, amt: rows.filter(r => r.debit_cash_id === c.id).reduce((s, r) => s + r.amount, 0) }));
  const stock = rows.filter(r => r.kind === 'open_stock');
  const partner = rows.filter(r => r.partner_id && !r.item_id);
  const other = rows.filter(r => !r.partner_id && !r.item_id && !r.debit_cash_id);
  const pRows = partner.map(r => ({ partner_id: r.partner_id, account: r.debit !== '000' ? r.debit : r.credit, side: r.debit !== '000' ? 'D' : 'C', amount: r.amount }));
  const sRows = stock.map(r => ({ item_id: r.item_id, qty: r.qty, amount: r.amount }));
  const oRows = other.map(r => ({ account: r.debit !== '000' ? r.debit : r.credit, side: r.debit !== '000' ? 'D' : 'C', amount: r.amount }));
  const accSel = (sel, filter) => `<option value="">—</option>` + leafAccounts().filter(a => !filter || filter(a.code)).map(a => `<option value="${a.code}" ${a.code === sel ? 'selected' : ''}>${a.code} – ${esc(a.name)}</option>`).join('');
  const tt58 = isTT58();
  const otherAccs = c => !/^(111|112|131|331|15)/.test(c) && !/^[5-9]/.test(c);
  page('/openings', `<h1>Số dư đầu kỳ (ngày bắt đầu: ${dvn(m.company.start_date)})</h1>
    ${canWrite() ? '<div class="toolbar"><button id="impb">Nhập số dư từ Excel</button></div><div class="card" id="imp" style="display:none"></div>' : ''}
    <p class="mut">Nhập số dư tại thời điểm bắt đầu sử dụng phần mềm. DN chuyển từ TT 132/2018 sang TT 58/2026 dùng số dư cuối năm 2026 trên sổ cũ.${tt58 ? ' Với TT58, "Khoản mục" tương ứng với các chỉ tiêu trên Báo cáo tình hình tài chính B01-DNSN.' : ''}</p>
    <div class="card"><h2 style="margin-top:0">1. Tiền</h2><table><tr><th>Quỹ / tài khoản</th><th>Số dư</th></tr>${cash.map(x => `<tr><td>${esc(x.c.name)}</td><td class="n"><input class="oc" data-id="${x.c.id}" value="${fmt(x.amt)}" style="text-align:right"></td></tr>`).join('')}</table></div>
    <div class="card"><h2 style="margin-top:0">2. Công nợ phải thu, phải trả</h2><table id="tp"></table><button id="ap">+ Dòng</button></div>
    <div class="card"><h2 style="margin-top:0">3. Hàng tồn kho</h2><table id="ts"></table><button id="as">+ Dòng</button></div>
    <div class="card"><h2 style="margin-top:0">4. ${tt58 ? 'Khoản mục khác (vốn góp, TSCĐ, thuế, vay...)' : 'Tài khoản khác'}</h2><table id="to"></table><button id="ao">+ Dòng</button></div>
    <div class="card"><b id="chk"></b></div>
    ${canWrite() ? '<button class="pri" id="save">Lưu số dư đầu kỳ</button>' : ''}`);
  const drawP = () => { $('#tp').innerHTML = `<tr><th>Đối tượng</th><th>Loại</th><th>Số tiền</th><th></th></tr>` + pRows.map((r, i) => `<tr><td><select data-a="p" data-i="${i}" data-f="partner_id">${opts(m.partners, 'id', p => `${p.code} – ${p.name}`, r.partner_id, '—')}</select></td>
    <td><select data-a="p" data-i="${i}" data-f="kind">${[['131D', 'Phải thu khách hàng'], ['131C', 'Khách hàng trả trước'], ['331C', 'Phải trả nhà cung cấp'], ['331D', 'Trả trước cho NCC'], ['141D', 'Tạm ứng nhân viên'], ['3411C', 'Vay phải trả']].map(([k, n]) => `<option value="${k}" ${r.account + r.side === k ? 'selected' : ''}>${n}</option>`).join('')}</select></td>
    <td class="n"><input data-a="p" data-i="${i}" data-f="amount" value="${fmt(r.amount)}" style="text-align:right"></td><td><button data-x="p" data-i="${i}">×</button></td></tr>`).join(''); bind(); };
  const drawS = () => { $('#ts').innerHTML = `<tr><th>Hàng hóa, vật tư</th><th>Số lượng</th><th>Giá trị</th><th></th></tr>` + sRows.map((r, i) => `<tr><td><select data-a="s" data-i="${i}" data-f="item_id">${opts(m.items.filter(x => x.kind !== 'DV'), 'id', x => `${x.code} – ${x.name}`, r.item_id, '—')}</select></td>
    <td class="n"><input data-a="s" data-i="${i}" data-f="qty" value="${fmtQ(r.qty)}" style="text-align:right"></td><td class="n"><input data-a="s" data-i="${i}" data-f="amount" value="${fmt(r.amount)}" style="text-align:right"></td><td><button data-x="s" data-i="${i}">×</button></td></tr>`).join(''); bind(); };
  const drawO = () => { $('#to').innerHTML = `<tr><th>${tt58 ? 'Khoản mục' : 'Tài khoản'}</th><th>Dư Nợ / Có</th><th>Số tiền</th><th></th></tr>` + oRows.map((r, i) => `<tr><td><select data-a="o" data-i="${i}" data-f="account">${tt58 ? [['4111', 'Vốn góp của chủ sở hữu', 'C'], ['4211', 'Lợi nhuận sau thuế chưa phân phối', 'C'], ['418', 'Các quỹ thuộc vốn chủ sở hữu', 'C'], ['2111', 'Nguyên giá TSCĐ', 'D'], ['2141', 'Hao mòn lũy kế TSCĐ', 'C'], ['242', 'Chi phí trả trước, tài sản khác', 'D'], ['1331', 'Thuế GTGT còn được khấu trừ', 'D'], ['33311', 'Thuế GTGT còn phải nộp', 'C'], ['3334', 'Thuế TNDN còn phải nộp', 'C'], ['3388', 'Phải trả khác', 'C'], ['1388', 'Phải thu khác', 'D'], ['334', 'Phải trả người lao động', 'C']].map(([k, n, sd]) => `<option value="${k}" data-sd="${sd}" ${r.account === k ? 'selected' : ''}>${n}</option>`).join('') : accSel(r.account, otherAccs)}</select></td>
    <td><select data-a="o" data-i="${i}" data-f="side"><option value="D">Dư Nợ</option><option value="C" ${r.side === 'C' ? 'selected' : ''}>Dư Có</option></select></td>
    <td class="n"><input data-a="o" data-i="${i}" data-f="amount" value="${fmt(r.amount)}" style="text-align:right"></td><td><button data-x="o" data-i="${i}">×</button></td></tr>`).join(''); bind(); };
  const arr = { p: pRows, s: sRows, o: oRows }, redraw = { p: drawP, s: drawS, o: drawO };
  const check = () => {
    let d = $$('.oc').reduce((s, e) => s + num(e.value), 0) + sRows.reduce((s, r) => s + (+r.amount || 0), 0), c = 0;
    for (const r of [...pRows, ...oRows]) (r.side === 'C' ? c += +r.amount || 0 : d += +r.amount || 0);
    $('#chk').innerHTML = `Tổng dư Nợ: ${fmt0(d)} · Tổng dư Có: ${fmt0(c)} · ${Math.round(d - c) === 0 ? '<span class="tag req">Cân đối</span>' : `<span class="tag warn">Chênh lệch ${fmt0(d - c)}</span>`}`;
  };
  function bind() {
    $$('[data-a]').forEach(el => el.onchange = () => { const r = arr[el.dataset.a][+el.dataset.i], f = el.dataset.f;
      if (f === 'kind') { r.account = el.value.slice(0, -1); r.side = el.value.slice(-1); }
      else if (f === 'account' && tt58 && el.dataset.a === 'o') { r.account = el.value; r.side = el.selectedOptions[0].dataset.sd; redraw.o(); }
      else r[f] = ['amount', 'qty'].includes(f) ? num(el.value) : el.value; check(); });
    $$('[data-x]').forEach(b => b.onclick = () => { arr[b.dataset.x].splice(+b.dataset.i, 1); redraw[b.dataset.x](); check(); });
    $$('.oc').forEach(e => e.onchange = check);
  }
  drawP(); drawS(); drawO(); check();
  if ($('#impb')) $('#impb').onclick = () => importBox($('#imp'), { target: 'openings' });
  $('#ap').onclick = () => { pRows.push({ account: '131', side: 'D' }); drawP(); };
  $('#as').onclick = () => { sRows.push({}); drawS(); };
  $('#ao').onclick = () => { oRows.push(tt58 ? { account: '4111', side: 'C' } : { side: 'D' }); drawO(); };
  if ($('#save')) $('#save').onclick = async () => {
    const out = [...$$('.oc').map(e => ({ cash_account_id: e.dataset.id, side: 'D', amount: num(e.value) })), ...pRows, ...sRows.map(r => ({ ...r, side: 'D' })), ...oRows];
    try { await api('PUT', C('/openings'), { rows: out }); toast('Đã lưu số dư đầu kỳ'); route(); } catch (e) { toast(e.message, true); }
  };
});

// ---------------- Sổ sách, báo cáo ----------------
on(/^\/reports$/, async () => {
  if (needCompany()) return;
  page('/reports', `<h1>Sổ kế toán và báo cáo tài chính</h1><p class="mut">Chế độ: ${esc(S.meta.regime.name)}${isHKD() ? ' · ' + esc(HKDG[S.meta.company.tt58_group] || '') : isTT58() ? ` · Nhóm ${S.meta.company.tt58_group} (${['', 'GTGT và TNDN theo tỷ lệ % doanh thu', 'GTGT theo tỷ lệ %, TNDN theo thu nhập tính thuế', 'GTGT khấu trừ, TNDN theo tỷ lệ % doanh thu', 'GTGT khấu trừ, TNDN theo thu nhập tính thuế'][S.meta.company.tt58_group]})` : ''}</p>
    <div class="card"><table><tr><th>Mẫu sổ / báo cáo</th><th style="width:140px">Tình trạng</th></tr>${S.meta.books.map(b => `<tr class="click" data-k="${b.key}"><td>${esc(b.name)}</td><td class="c">${b.required ? '<span class="tag req">Bắt buộc</span>' : '<span class="tag">Tự chọn</span>'}</td></tr>`).join('')}</table></div>`);
  $$('tr[data-k]').forEach(tr => tr.onclick = () => location.hash = '#/report/' + tr.dataset.k);
});
let RQ = {};
on(/^\/report\/(\w+)$/, async (key) => {
  if (needCompany()) return;
  const book = S.meta.books.find(b => b.key === key) || { name: key };
  const q = new URLSearchParams({ from: Q.from, to: Q.to, ...(RQ.account ? { account: RQ.account } : {}), ...(RQ.item_id ? { item_id: RQ.item_id } : {}), ...(RQ.wh_id ? { wh_id: RQ.wh_id } : {}), ...(RQ.acc ? { acc: RQ.acc } : {}) });
  const r = await api('GET', C(`/reports/${key}?${q}`));
  let prev = null;
  if (key.startsWith('B01')) { const d = new Date(Q.from + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - 1); prev = await api('GET', C(`/reports/${key}?to=${d.toISOString().slice(0, 10)}&from=1900-01-01`)); }
  const co = S.meta.company, [code, ...rest] = book.nocode ? ['', book.name] : book.name.split(' ');
  const extra = key === 'SOCAI' ? `<div><label>Tài khoản</label><select id="racc">${S.meta.accounts.map(a => `<option value="${a.code}" ${a.code === (RQ.account || '111') ? 'selected' : ''}>${a.code} – ${esc(a.name)}</option>`).join('')}</select></div>`
    : key === 'THCN' ? `<div><label>Tài khoản</label><select id="racc2"><option value="">Tất cả TK công nợ</option>${S.meta.accounts.filter(a => /^(13[1-8]|141|33[1-8])/.test(a.code)).map(a => `<option value="${a.code}" ${a.code === RQ.acc ? 'selected' : ''}>${a.code} – ${esc(a.name)}</option>`).join('')}</select></div>`
    : key === 'THTK' ? `<div><label>Kho</label><select id="rwh">${opts(S.meta.whs, 'id', 'name', RQ.wh_id, 'Tất cả')}</select></div>`
    : ['S2c', 'KHO', 'H2d'].includes(key) ? `<div><label>Mặt hàng</label><select id="ritem">${opts(S.meta.items.filter(i => i.kind !== 'DV'), 'id', i => `${i.code} – ${i.name}`, RQ.item_id, 'Tất cả')}</select></div><div><label>Kho</label><select id="rwh">${opts(S.meta.whs, 'id', 'name', RQ.wh_id, 'Tất cả')}</select></div>` : '';
  page('/reports', `<div class="toolbar">${periodPicker()}${extra}<button id="ref" class="pri">Xem</button><button id="prn">In</button><button id="xls">Xuất Excel</button><a class="btn" href="#/reports">Danh sách sổ</a></div>
    <div class="card" id="rpt">
      ${rptInner(key, book, r.data, prev?.data, co, Q.from, Q.to)}
    </div>`);
  bindPeriod(() => route());
  $$('[data-ag]').forEach(x => x.onclick = () => { const r = $(`[data-agd="${x.dataset.ag}"]`); r.style.display = r.style.display === 'none' ? '' : 'none'; });
  if ($('#racc')) $('#racc').onchange = e => RQ.account = e.target.value;
  if ($('#ritem')) $('#ritem').onchange = e => RQ.item_id = e.target.value;
  if ($('#rwh')) $('#rwh').onchange = e => RQ.wh_id = e.target.value;
  if ($('#racc2')) $('#racc2').onchange = e => RQ.acc = e.target.value;
  $('#prn').onclick = () => window.print();
  $('#xls').onclick = () => {
    const html = `<html><head><meta charset="utf-8"></head><body>${$('#rpt').innerHTML.replace(/class="print-head"/, '').replace(/class="signs"/, '')}</body></html>`;
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + html], { type: 'application/vnd.ms-excel' }));
    a.download = `${code}_${co.tax_code || co.id}_${Q.from}_${Q.to}.xls`; a.click();
  };
});
function rptInner(key, book, data, prevData, co, from, to) {
  const [code, ...rest] = book.nocode ? ['', book.name] : book.name.split(' ');
  return `<div class="print-head"><div><b>${co.regime === 'HKD' ? 'HỘ, CÁ NHÂN KINH DOANH' : 'Đơn vị'}:</b> ${esc(co.name)}<br><b>Địa chỉ:</b> ${esc(co.address || '')}<br><b>MST:</b> ${esc(co.tax_code || '')}</div><div style="text-align:right">${code ? `<b>Mẫu số ${esc(code)}</b><br>` : ''}<i>(Kèm theo ${({ HKD: 'Thông tư số 152/2025/TT-BTC ngày 31/12/2025', TT58: 'Thông tư số 58/2026/TT-BTC ngày 25/5/2026', TT133: 'Thông tư số 133/2016/TT-BTC ngày 26/8/2016', TT99: 'Thông tư số 99/2025/TT-BTC ngày 27/10/2025', TT200: 'Thông tư số 200/2014/TT-BTC ngày 22/12/2014', TT24: 'Thông tư số 24/2024/TT-BTC ngày 17/4/2024' })[co.regime] || ''} của Bộ Tài chính)</i></div></div>
      <div class="rpt-title"><h2>${esc(rest.join(' ') || code)}</h2><div>${key.startsWith('B01') ? `Tại ngày ${dvn(to)}` : `Từ ngày ${dvn(from)} đến ngày ${dvn(to)}`}</div><div class="mut">Đơn vị tính: đồng</div></div>
      ${renderReport(key, data, prevData)}
      <div class="signs"><div><b>NGƯỜI LẬP BIỂU</b><br><i>(Ký, họ tên)</i></div><div><b>${co.regime === 'TT58' ? 'NGƯỜI PHỤ TRÁCH KẾ TOÁN' : 'KẾ TOÁN TRƯỞNG'}</b><br><i>(Ký, họ tên)</i><br><br><br><br>${esc(co.chief_accountant || '')}</div><div>Ngày ... tháng ... năm ...<br><b>${co.regime === 'TT24' ? 'THỦ TRƯỞNG ĐƠN VỊ' : co.regime === 'HKD' ? 'NGƯỜI ĐẠI DIỆN HỘ KINH DOANH / CÁ NHÂN KINH DOANH' : 'NGƯỜI ĐẠI DIỆN THEO PHÁP LUẬT'}</b><br><i>(Ký, họ tên, đóng dấu)</i><br><br><br>${esc(co.legal_rep || '')}</div></div>`;
}
const tr = (cells, cls = '') => `<tr class="${cls}">${cells.map(c => Array.isArray(c) ? `<td class="${c[1] || ''}" ${c[2] ? `colspan="${c[2]}"` : ''}>${c[0]}</td>` : `<td>${c}</td>`).join('')}</tr>`;
const N = v => [fmt(v), 'n'];
function renderReport(key, d, prev) {
  const doc = (rows) => rows.map(x => tr([esc(x.so), [dvn(x.ngay), 'c'], esc(x.dien_giai), N(x.so_tien)])).join('');
  if (key === 'H2d') key = 'S2c'; if (key === 'H2e') key = 'S2d';
  if (key === 'H1a') {
    let h = `<table><tr><th>Ngày tháng</th><th>Diễn giải</th><th>Số tiền</th></tr><tr><th>A</th><th>B</th><th>1</th></tr>`;
    for (const g of d.groups) h += g.rows.map(x => tr([[dvn(x.ngay), 'c'], esc(x.dien_giai) + (x.so ? ` <span class="mut">(${esc(x.so)})</span>` : ''), N(x.so_tien)])).join('');
    return h + tr([['Tổng cộng', '', 2], N(d.total)], 'b') + '</table>';
  }
  if (['H2a', 'H2b'].includes(key)) {
    let h = `<table><tr><th colspan="2">Chứng từ</th><th rowspan="2">Diễn giải</th><th rowspan="2">Số tiền</th></tr><tr><th>Số hiệu</th><th>Ngày, tháng</th></tr><tr><th>A</th><th>B</th><th>C</th><th>1</th></tr>`;
    d.groups.forEach((g, i) => { h += tr([[`<b>${i + 1}. Ngành nghề: ${esc(g.name)}</b>`, '', 4]]) + doc(g.rows) + tr([[`Tổng cộng (${i + 1})`, '', 3], N(g.total)], 'sub') + tr([[`Thuế GTGT (tỷ lệ ${g.vat_pct}%)`, '', 3], N(g.vat)]) + (key === 'H2a' ? tr([[`Thuế TNCN theo tỷ lệ ${g.cit_pct}% (chưa trừ mức 500 triệu đồng)`, "", 3], N(g.cit)]) : ''); });
    h += tr([['Tổng số thuế GTGT phải nộp', '', 3], N(d.vat)], 'b');
    if (key === 'H2a') h += tr([['Tổng số thuế TNCN phải nộp (sau khi trừ doanh thu 500 triệu đồng/năm không phải nộp thuế)', '', 3], N(d.cit)], 'b');
    return h + '</table>';
  }
  if (key === 'H2c') {
    let h = `<table><tr><th colspan="2">Chứng từ</th><th rowspan="2">Diễn giải</th><th rowspan="2">Số tiền</th></tr><tr><th>Số hiệu</th><th>Ngày, tháng</th></tr><tr><th>A</th><th>B</th><th>C</th><th>1</th></tr>`;
    h += tr([['<b>1. Doanh thu bán hàng hóa, dịch vụ</b>', '', 4]]) + doc(d.thu_nhap) + tr([['Cộng doanh thu (1)', '', 3], N(d.tong_thu_nhap)], 'sub');
    h += tr([['<b>2. Chi phí hợp lý</b>', '', 4]]);
    for (const g of d.chi_phi) h += tr([[`${g.key}) ${esc(g.name)}`, '', 4]]) + doc(g.rows) + (g.rows.length ? tr([['Cộng', '', 3], N(g.total)], 'sub') : '') + (g.subs || []).map(x => tr([[`<i>Trong đó: ${esc(x.name)}</i>`, '', 3], N(x.total)])).join('');
    h += tr([['Cộng chi phí hợp lý (2)', '', 3], N(d.tong_chi_phi)], 'b') + tr([['3. Chênh lệch (3) = (1) - (2)', '', 3], N(d.chenh_lech)], 'b');
    h += tr([[`4. Thuế TNCN phải nộp (4) = (3) × ${d.thue_suat}%`, '', 3], N(d.thue_tncn)], 'b');
    return h + '</table>';
  }
  if (['S1', 'S2a', 'S3a'].includes(key)) {
    let h = `<table><tr><th colspan="2">Chứng từ</th><th rowspan="2">Diễn giải</th><th rowspan="2">Số tiền</th></tr><tr><th>Số hiệu</th><th>Ngày, tháng</th></tr><tr><th>A</th><th>B</th><th>C</th><th>1</th></tr>`;
    for (const g of d.groups) h += tr([[`<b>${esc(g.name)}</b> ${key !== 'S3a' ? `– tỷ lệ GTGT ${g.vat_pct}%` : ''}${key !== 'S2a' ? ` – tỷ lệ TNDN ${g.cit_pct}%` : ''}`, '', 4]]) + doc(g.rows) + tr([['', '', 3], N(g.total)].map((x, i) => i === 0 ? ['Tổng cộng', '', 3] : x), 'sub');
    h += tr([['Tổng doanh thu', '', 3], N(d.total)], 'b');
    if (key === 'S1') h += tr([['Thuế GTGT phải nộp', '', 3], N(d.vat)], 'b') + tr([['Thuế TNDN phải nộp', '', 3], N(d.cit)], 'b');
    const blk = d.thue_gtgt || d.thue_tndn, t = d.thue_gtgt ? 'GTGT' : 'TNDN';
    if (blk) h += tr([[`Số thuế ${t} còn phải nộp đầu kỳ (1)`, '', 3], N(blk.dau_ky)]) + tr([[`Tổng số thuế ${t} phải nộp trong kỳ (2)`, '', 3], N(blk.phai_nop)]) + tr([[`Số thuế ${t} đã nộp trong kỳ (3)`, '', 3], N(blk.da_nop)]) + tr([[`Số thuế ${t} còn phải nộp cuối kỳ (4) = (1) + (2) - (3)`, '', 3], N(blk.cuoi_ky)], 'b');
    return h + '</table>';
  }
  if (key === 'S2b') {
    const t = d.thue_tndn;
    let h = `<table><tr><th colspan="2">Chứng từ</th><th rowspan="2">Diễn giải</th><th rowspan="2">Số tiền</th></tr><tr><th>Số hiệu</th><th>Ngày, tháng</th></tr><tr><th>A</th><th>B</th><th>C</th><th>1</th></tr>`;
    h += tr([['Số thuế TNDN còn phải nộp đầu kỳ (1)', '', 3], N(t.dau_ky)]) + tr([['<b>1. Doanh thu và thu nhập</b>', '', 4]]) + doc(d.thu_nhap) + tr([['Cộng doanh thu và thu nhập', '', 3], N(d.tong_thu_nhap)], 'sub');
    if (d.thue_gtgt_truc_tiep) h += tr([['Thuế GTGT tính theo tỷ lệ % trên doanh thu (giảm trừ)', '', 3], N(d.thue_gtgt_truc_tiep)], 'sub');
    h += tr([['<b>2. Chi phí</b>', '', 4]]);
    for (const g of d.chi_phi) h += tr([[`${g.key}) ${esc(g.name)}`, '', 4]]) + doc(g.rows) + (g.rows.length ? tr([['Cộng', '', 3], N(g.total)], 'sub') : '') + (g.subs || []).map(x => tr([[`<i>Trong đó: ${esc(x.name)}</i>`, '', 3], N(x.total)])).join('');
    h += tr([['Cộng chi phí', '', 3], N(d.tong_chi_phi)], 'b') + tr([['Lợi nhuận trước thuế', '', 3], N(d.loi_nhuan)], 'b');
    h += tr([['Tổng số thuế TNDN phải nộp trong kỳ (2)', '', 3], N(t.phai_nop)]) + tr([['Số thuế TNDN đã nộp trong kỳ (3)', '', 3], N(t.da_nop)]) + tr([['Số thuế TNDN còn phải nộp cuối kỳ (4) = (1) + (2) - (3)', '', 3], N(t.cuoi_ky)], 'b');
    return h + '</table>';
  }
  if (['S2c', 'KHO'].includes(key)) {
    return d.map(it => `<h2>${esc(it.code)} – ${esc(it.name)} (${esc(it.unit || '')})</h2><table><tr><th colspan="2">Chứng từ</th><th rowspan="2">Diễn giải</th><th rowspan="2">ĐVT</th><th rowspan="2">Đơn giá</th><th colspan="2">Nhập</th><th colspan="2">Xuất</th><th colspan="2">Tồn</th></tr>
      <tr><th>Số hiệu</th><th>Ngày</th><th>SL</th><th>Thành tiền</th><th>SL</th><th>Thành tiền</th><th>SL</th><th>Thành tiền</th></tr>
      ${tr([['Số dư đầu kỳ', '', 5], ['', '', 4], [fmtQ(it.open_sl), 'n'], N(it.open_tt)], 'sub')}
      ${it.rows.map(x => tr([esc(x.so), [dvn(x.ngay), 'c'], esc(x.dien_giai), esc(x.dvt || ''), N(x.don_gia), [fmtQ(x.nhap_sl), 'n'], N(x.nhap_tt), [fmtQ(x.xuat_sl), 'n'], N(x.xuat_tt), [fmtQ(x.ton_sl), 'n'], N(x.ton_tt)])).join('')}
      ${tr([['Cộng phát sinh / Tồn cuối kỳ', '', 5], [fmtQ(it.nhap_sl), 'n'], N(it.nhap_tt), [fmtQ(it.xuat_sl), 'n'], N(it.xuat_tt), [fmtQ(it.close_sl), 'n'], N(it.close_tt)], 'b')}</table>`).join('') || '<p class="mut">Không có số liệu</p>';
  }
  if (['S2d', 'TIEN'].includes(key)) {
    return d.map(c => `<h2>${c.kind === 'NH' ? 'Tiền gửi' : 'Tiền mặt'}: ${esc(c.name)}${c.bank_no ? ' – TK ' + esc(c.bank_no) : ''}</h2><table><tr><th>Số hiệu</th><th>Ngày</th><th>Diễn giải</th>${key === 'TIEN' ? '<th>TK đối ứng</th>' : ''}<th>${c.kind === 'NH' ? 'Gửi vào' : 'Thu'}</th><th>${c.kind === 'NH' ? 'Rút ra' : 'Chi'}</th><th>Tồn</th></tr>
      ${tr([['Số tồn đầu kỳ', '', key === 'TIEN' ? 4 : 3], ['', ''], ['', ''], N(c.open)], 'sub')}
      ${c.rows.map(x => tr([esc(x.so), [dvn(x.ngay), 'c'], esc(x.dien_giai), ...(key === 'TIEN' ? [[x.tk_doi_ung, 'c']] : []), N(x.thu), N(x.chi), N(x.ton)])).join('')}
      ${tr([['Cộng phát sinh / Tồn cuối kỳ', '', key === 'TIEN' ? 4 : 3], N(c.thu), N(c.chi), N(c.close)], 'b')}</table>`).join('');
  }
  if (key === 'S3b') {
    let h = `<table><tr><th colspan="2">Chứng từ</th><th rowspan="2">Diễn giải</th><th rowspan="2">Thuế GTGT đầu vào</th><th rowspan="2">Thuế GTGT đầu ra</th></tr><tr><th>Số hiệu</th><th>Ngày</th></tr><tr><th>A</th><th>B</th><th>C</th><th>1</th><th>2</th></tr>`;
    h += tr([['Số dư đầu kỳ (thuế GTGT còn được khấu trừ / còn phải nộp)', '', 3], N(d.dau_ky_khau_tru), N(d.dau_ky_phai_nop)], 'sub');
    h += d.rows.map(x => tr([esc(x.so), [dvn(x.ngay), 'c'], esc(x.dien_giai), N(x.dau_vao), N(x.dau_ra)])).join('');
    h += tr([['Cộng số phát sinh trong kỳ', '', 3], N(d.dau_vao), N(d.dau_ra)], 'b') + tr([['Tổng số thuế GTGT phải nộp trong kỳ', '', 3], ['', ''], N(d.phai_nop_trong_ky)]) + tr([['Số thuế GTGT đã nộp trong kỳ', '', 3], ['', ''], N(d.da_nop)]) + tr([['Số thuế GTGT đã được hoàn trong kỳ', '', 3], N(d.da_hoan), ['', '']]);
    return h + tr([['Số dư cuối kỳ (thuế GTGT còn được khấu trừ, được hoàn / còn phải nộp)', '', 3], N(d.cuoi_ky_khau_tru), N(d.cuoi_ky_phai_nop)], 'b') + '</table>';
  }
  if (['S4a', 'CONGNO'].includes(key)) {
    return d.map(p => `<h2>${esc(p.code || '')} – ${esc(p.name)}</h2><table><tr><th colspan="2">Chứng từ</th><th rowspan="2">Diễn giải</th><th colspan="3">Nợ phải thu</th><th colspan="3">Nợ phải trả</th></tr><tr><th>Số hiệu</th><th>Ngày</th><th>Phải thu</th><th>Đã thu</th><th>Còn phải thu</th><th>Phải trả</th><th>Đã trả</th><th>Còn phải trả</th></tr>
      ${tr([['Số dư đầu kỳ', '', 3], ['', ''], ['', ''], N(p.open_thu), ['', ''], ['', ''], N(p.open_tra)], 'sub')}
      ${p.rows.map(x => tr([esc(x.so), [dvn(x.ngay), 'c'], esc(x.dien_giai), N(x.phai_thu), N(x.da_thu), N(x.con_phai_thu), N(x.phai_tra), N(x.da_tra), N(x.con_phai_tra)])).join('')}
      ${tr([['Số dư cuối kỳ', '', 3], ['', ''], ['', ''], N(p.close_thu), ['', ''], ['', ''], N(p.close_tra)], 'b')}</table>`).join('') || '<p class="mut">Không có số liệu</p>';
  }
  if (key === 'S4d') {
    return `<table><tr><th>Số hiệu</th><th>Ngày</th><th>Diễn giải</th><th>Tăng trong kỳ</th><th>Giảm trong kỳ</th><th>Số dư</th></tr>${d.groups.map(g => tr([[`<b>${esc(g.name)}</b>`, '', 6]]) + tr([['Số dư đầu kỳ', '', 5], N(g.open)], 'sub') + g.rows.map(x => tr([esc(x.so), [dvn(x.ngay), 'c'], esc(x.dien_giai), N(x.tang), N(x.giam), N(x.so_du)])).join('') + tr([['Số dư cuối kỳ', '', 5], N(g.close)], 'b')).join('')}</table>`;
  }
  if (key === 'B09') {
    const tb = t => t && t.rows.length ? `<table><tr>${t.head.map((h, i) => `<th${i ? ' class="n"' : ''}>${esc(h)}</th>`).join('')}</tr>${t.rows.map(r => tr(r.map((x, i) => i ? N(x) : esc(x)))).join('')}${t.total ? tr(t.total.map((x, i) => i ? N(x) : esc(x)), 'b') : ''}</table>` : (t ? '<p class="mut">Không có số dư, phát sinh.</p>' : '');
    return d.sections.map(x => `<h3 style="margin:14px 0 6px">${esc(x.title)}</h3>${(x.text || []).map(t => `<p style="margin:4px 0">${esc(t)}</p>`).join('')}${tb(x.table)}${x.table2 ? '<p style="margin:6px 0 2px"><i>Hao mòn lũy kế</i></p>' + tb(x.table2) : ''}`).join('') + '<p class="mut">Các dòng "........" cần kế toán bổ sung trước khi in, ký. Có thể Xuất Excel để chỉnh sửa.</p>';
  }
  if (key.startsWith('B03')) {
    return `${d.balanced === false ? `<p class="tag warn">Tiền cuối kỳ theo báo cáo lệch số dư TK tiền ${fmt0(d.diff)}</p>` : ''}<p class="mut">${esc(d.method)}. Phân loại theo TK đối ứng của bút toán thu, chi tiền; chuyển tiền giữa quỹ và ngân hàng không tính.</p><table><tr><th>STT</th><th>Chỉ tiêu</th><th>Mã số</th><th>Kỳ này</th></tr>
      ${d.lines.map(l => tr([[esc(l.stt), 'c'], esc(l.name), [l.code, 'c'], l.value === null ? '' : [fmt0(l.value), 'n']], /^[IV]+$/.test(l.stt) || ['20', '30', '40', '50', '70'].includes(l.code) ? 'b' : '')).join('')}</table>`;
  }
  if (key.startsWith('B0') || key === 'BCQT') {
    const pv = prev ? Object.fromEntries(prev.lines.map(l => [l.code, l.value])) : null;
    const isB01 = key.startsWith('B01');
    return `${d.balanced === false ? `<p class="tag warn">Tổng tài sản lệch tổng nguồn vốn ${fmt0(d.diff)} – kiểm tra số dư đầu kỳ</p>` : ''}<table><tr><th>STT</th><th>Chỉ tiêu</th><th>Mã số</th><th>${isB01 ? 'Số cuối kỳ' : 'Kỳ này'}</th>${isB01 ? '<th>Số đầu kỳ</th>' : ''}</tr>
      ${d.lines.map(l => tr([[esc(l.stt), 'c'], esc(l.name), [l.code, 'c'], l.value === null ? '' : [fmt0(l.value), 'n'], ...(isB01 ? [l.value === null ? '' : [fmt0(pv?.[l.code]), 'n']] : [])], /^(TÀI|NGUỒN|TỔNG|[A-Z]{1,4}$)/.test(l.name) || /^[A-Z]+$/.test(l.stt) || ['200', '500', '300', '400', '60', '20', '270', '280', '440', '100', '160', '230', '240', '290', '450', '520'].includes(l.code) ? 'b' : '')).join('')}</table>`;
  }
  if (key === 'NKC') {
    return `<table><tr><th>Số hiệu</th><th>Ngày</th><th>Diễn giải</th><th>TK Nợ</th><th>TK Có</th><th>Số tiền</th><th>Đối tượng Nợ</th><th>Đối tượng Có</th><th>Kho Nợ</th><th>Kho Có</th><th>Đối tượng THCP</th></tr>${d.map(x => tr([esc(x.so), [dvn(x.ngay), 'c'], esc(x.dien_giai), [x.no, 'c'], [x.co, 'c'], N(x.so_tien), esc(x.dt_no), esc(x.dt_co), esc(x.kho_no), esc(x.kho_co), esc(x.thcp)])).join('')}${tr([['Cộng phát sinh', '', 5], N(d.reduce((s, x) => s + x.so_tien, 0)), ['', '', 5]], 'b')}</table>`;
  }
  if (key === 'TSCD' || key === 'PBCP') {
    const ts = key === 'TSCD';
    return `<table><tr><th>Mã</th><th>Tên</th><th>Ngày bắt đầu</th><th>Số tháng</th><th>TK</th><th>TK chi phí</th><th>${ts ? 'Nguyên giá' : 'Giá trị'}</th><th>Mức trích tháng</th><th>Lũy kế đầu kỳ</th><th>${ts ? 'Khấu hao / hao mòn' : 'Phân bổ'} trong kỳ</th><th>Lũy kế cuối kỳ</th><th>Giá trị còn lại</th></tr>
      ${d.rows.map(x => tr([esc(x.code), esc(x.name) + (x.stop_date ? ` <span class="tag">thôi trích ${dvn(x.stop_date)}</span>` : ''), [dvn(x.start_date), 'c'], [x.months, 'c'], [x.asset_account, 'c'], [x.exp_account, 'c'], N(x.cost), N(x.monthly), N(x.open), N(x.period), N(x.close), N(x.remain)])).join('')}
      ${tr([['Tổng cộng', '', 6], N(d.tot.cost), ['', ''], N(d.tot.open), N(d.tot.period), N(d.tot.close), N(d.tot.remain)], 'b')}</table>`;
  }
  if (key === 'THCN') {
    const H = '<tr><th rowspan="2">Mã</th><th rowspan="2">Đối tượng</th><th colspan="2">Số dư đầu kỳ</th><th colspan="2">Số phát sinh</th><th colspan="2">Số dư cuối kỳ</th></tr><tr><th>Nợ</th><th>Có</th><th>Nợ</th><th>Có</th><th>Nợ</th><th>Có</th></tr>';
    const F = ['dk_no', 'dk_co', 'ps_no', 'ps_co', 'ck_no', 'ck_co'];
    return d.map(g => `<h2>Tài khoản ${g.account} – ${esc(g.name)}</h2><table>${H}${g.rows.map(x => tr([esc(x.code), esc(x.name), ...F.map(f => N(x[f]))])).join('')}${tr([['Cộng', '', 2], ...F.map(f => N(g.tot[f]))], 'b')}</table>`).join('') || '<p class="mut">Không có số liệu</p>';
  }
  if (key === 'TUOINO_R' || key === 'TUOINO_P') {
    const B = d.buckets;
    return `<p class="mut">Tính đến ngày ${dvn(d.to)}. Số tiền thanh toán được trừ vào khoản nợ có hạn sớm nhất trước. Hạn thanh toán lấy theo ô "Hạn thanh toán" trên hóa đơn; bỏ trống thì bằng ngày chứng từ cộng "Số ngày nợ" của đối tượng (mặc định theo DN).</p>
      <table><tr><th>Mã</th><th>${d.side === 'R' ? 'Khách hàng' : 'Nhà cung cấp'}</th>${B.map(b => `<th>${b.name}</th>`).join('')}<th>Tổng còn nợ</th><th>${d.side === 'R' ? 'Khách trả trước' : 'Ứng trước NCC'}</th></tr>
      ${d.rows.map(x => `<tr class="click" data-ag="${x.partner_id}"><td>${esc(x.code)}</td><td>${esc(x.name)}${x.qua_han_lau_nhat > 0 && x.tong ? ` <span class="tag warn">quá hạn ${x.qua_han_lau_nhat} ngày</span>` : ''}</td>${B.map(b => `<td class="n">${x[b.key] ? fmt(x[b.key]) : ''}</td>`).join('')}<td class="n"><b>${fmt(x.tong)}</b></td><td class="n">${x.ung_truoc ? fmt(x.ung_truoc) : ''}</td></tr>
        <tr class="agd" data-agd="${x.partner_id}" style="display:none"><td></td><td colspan="${B.length + 3}"><table><tr><th>Chứng từ</th><th>Ngày</th><th>Hạn thanh toán</th><th>Số tiền</th><th>Còn nợ</th><th>Quá hạn</th></tr>${x.items.map(i => `<tr><td>${i.voucher_id ? `<a href="#/voucher/${i.voucher_id}">${esc(i.so)}</a>` : esc(i.so)}</td><td class="c">${dvn(i.ngay)}</td><td class="c">${dvn(i.han)}</td><td class="n">${fmt(i.so_tien)}</td><td class="n">${fmt(i.con_lai)}</td><td class="c">${i.qua_han ? i.qua_han + ' ngày' : ''}</td></tr>`).join('')}</table></td></tr>`).join('')}
      ${tr([['Tổng cộng', '', 2], ...B.map(b => N(d.tong_cong[b.key])), N(d.tong_cong.tong), N(d.tong_cong.ung_truoc)], 'b')}</table><p class="mut noprint">Bấm vào từng dòng để xem chi tiết hóa đơn còn nợ.</p>`;
  }
  if (key === 'THTK') {
    const H = '<tr><th rowspan="2">Mã</th><th rowspan="2">Tên vật tư, hàng hóa / đối tượng</th><th rowspan="2">ĐVT</th><th rowspan="2">Kho</th><th colspan="2">Tồn đầu kỳ</th><th colspan="2">Nhập trong kỳ</th><th colspan="2">Xuất trong kỳ</th><th colspan="2">Tồn cuối kỳ</th></tr><tr><th>SL</th><th>Giá trị</th><th>SL</th><th>Giá trị</th><th>SL</th><th>Giá trị</th><th>SL</th><th>Giá trị</th></tr>';
    const Q2 = v => [v ? fmt(v) : '', 'n'];
    return d.map(g => `<h2>Tài khoản ${g.account} – ${esc(g.name)}</h2><table>${H}${g.rows.map(x => tr([esc(x.code), esc(x.name), esc(x.unit), esc(x.kho), Q2(x.dk_sl), N(x.dk_gt), Q2(x.n_sl), N(x.n_gt), Q2(x.x_sl), N(x.x_gt), Q2(x.ck_sl), N(x.ck_gt)])).join('')}${tr([['Cộng', '', 4], ['', ''], N(g.tot.dk_gt), ['', ''], N(g.tot.n_gt), ['', ''], N(g.tot.x_gt), ['', ''], N(g.tot.ck_gt)], 'b')}</table>`).join('') || '<p class="mut">Không có số liệu</p>';
  }
  if (key === 'LLTHCP') {
    const F = ['doanh_thu', 'giam_tru', 'dt_thuan', 'gia_von', 'lai_gop', 'cp_ql', 'cp_khac', 'lai_lo'];
    return `<table><tr><th>Mã</th><th>Đối tượng THCP</th><th>Doanh thu</th><th>Giảm trừ</th><th>Doanh thu thuần</th><th>Giá vốn</th><th>Lãi gộp</th><th>Chi phí bán hàng, quản lý</th><th>Chi phí tài chính, khác</th><th>Lãi (lỗ)</th><th>Tỷ suất LN/DT</th></tr>
      ${d.rows.map(x => tr([esc(x.code), esc(x.name), ...F.map(f => N(x[f])), [x.ty_suat === null ? '' : x.ty_suat + '%', 'n']])).join('')}
      ${tr([['Tổng cộng', '', 2], ...F.map(f => N(d.tot[f])), [d.tot.dt_thuan ? Math.round(d.tot.lai_lo / d.tot.dt_thuan * 1000) / 10 + '%' : '', 'n']], 'b')}</table>
      <p class="mut">Số liệu lấy theo cột "Đối tượng THCP" trên dòng hạch toán (doanh thu, giá vốn, chi phí). Dòng không chọn đối tượng gom vào "(Không xác định đối tượng)". Không gồm chi phí sản xuất 621, 622, 623, 627, 154 chưa kết chuyển vào giá vốn và chi phí thuế TNDN.</p>`;
  }
  if (key === 'THCP') {
    return d.map(g => `<h2>${esc(g.name)}</h2><table><tr><th>Số hiệu</th><th>Ngày</th><th>Diễn giải</th><th>TK Nợ</th><th>TK Có</th><th>Chi phí phát sinh</th><th>Giảm / kết chuyển</th><th>Lũy kế</th></tr>${g.rows.map(x => tr([esc(x.so), [dvn(x.ngay), 'c'], esc(x.dien_giai), [x.no, 'c'], [x.co, 'c'], N(x.phat_sinh), N(x.giam), N(x.luy_ke)])).join('')}${tr([['Cộng', '', 7], N(g.total)], 'b')}</table>`).join('') || '<p class="mut">Chưa có chi phí gắn với đối tượng THCP trong kỳ</p>';
  }
  if (key === 'SOCAI') {
    return `<h2>Tài khoản ${d.account} – ${esc(d.name)}</h2><table><tr><th>Số hiệu</th><th>Ngày</th><th>Diễn giải</th><th>TK đối ứng</th><th>Nợ</th><th>Có</th><th>Số dư</th></tr>${tr([['Số dư đầu kỳ', '', 6], N(d.open)], 'sub')}${d.rows.map(x => tr([esc(x.so), [dvn(x.ngay), 'c'], esc(x.dien_giai), [x.tk_doi_ung, 'c'], N(x.no), N(x.co), N(x.du)])).join('')}${tr([['Cộng phát sinh / Số dư cuối kỳ', '', 4], N(d.ps_no), N(d.ps_co), N(d.close)], 'b')}</table><p class="mut">Số dư dương: dư Nợ; số dư âm: dư Có.</p>`;
  }
  if (key === 'CDTK') {
    const sum = f => d.filter(x => x.level === 1 && !/^0/.test(x.code)).reduce((s, x) => s + x[f], 0);
    const off = d.filter(x => /^0/.test(x.code)), on = d.filter(x => !/^0/.test(x.code));
    return `<table><tr><th rowspan="2">Số hiệu TK</th><th rowspan="2">Tên tài khoản</th><th colspan="2">Số dư đầu kỳ</th><th colspan="2">Số phát sinh trong kỳ</th><th colspan="2">Số dư cuối kỳ</th></tr><tr><th>Nợ</th><th>Có</th><th>Nợ</th><th>Có</th><th>Nợ</th><th>Có</th></tr>
      ${on.map(x => tr([x.level === 1 ? `<b>${x.code}</b>` : x.code, x.level === 1 ? `<b>${esc(x.name)}</b>` : esc(x.name), N(x.dk_no), N(x.dk_co), N(x.ps_no), N(x.ps_co), N(x.ck_no), N(x.ck_co)])).join('')}
      ${tr([['Tổng cộng', '', 2], N(sum('dk_no')), N(sum('dk_co')), N(sum('ps_no')), N(sum('ps_co')), N(sum('ck_no')), N(sum('ck_co'))], 'b')}
      ${off.length ? tr([['TÀI KHOẢN NGOÀI BẢNG', '', 8]], 'b') + off.map(x => tr([x.code, esc(x.name), N(x.dk_no), N(x.dk_co), N(x.ps_no), N(x.ps_co), N(x.ck_no), N(x.ck_co)])).join('') : ''}</table>`;
  }
  return `<pre>${esc(JSON.stringify(d, null, 2))}</pre>`;
}

// ---------------- Thông tin DN, khóa sổ ----------------
const TT58G = ['', 'Nhóm 1: GTGT và TNDN theo tỷ lệ % doanh thu', 'Nhóm 2: GTGT theo tỷ lệ %, TNDN theo thu nhập tính thuế', 'Nhóm 3: GTGT khấu trừ, TNDN theo tỷ lệ % doanh thu', 'Nhóm 4: GTGT khấu trừ, TNDN theo thu nhập tính thuế'];
// ---------------- Nhập dữ liệu từ file (dùng chung) ----------------
const readFileB64 = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = () => no(new Error('Không đọc được file')); r.readAsDataURL(f); });
const KIND_VI = { partners: 'Khách hàng, NCC', items: 'Hàng hóa, dịch vụ', openings: 'Số dư đầu kỳ' };
const errTable = errs => errs?.length ? `<h3 style="color:var(--err)">Dòng lỗi (${errs.length}) – sửa trong file rồi chọn lại</h3><table><tr><th>Sheet</th><th>Dòng</th><th>Lỗi</th></tr>${errs.slice(0, 200).map(e => tr([esc(e.sheet), [e.row, 'c'], esc(e.msg)])).join('')}</table>` : '';
// Hộp nhập Excel danh mục / số dư: chọn file -> xem trước -> ghi
function importBox(el, { target, onDone }) {
  el.style.display = '';
  el.innerHTML = `<h2 style="margin-top:0">Nhập từ Excel</h2>
    <p class="mut">Dùng <a href="/api${C('/import/template')}">file mẫu (.xlsx)</a> hoặc file danh mục xuất từ phần mềm khác (MISA...). File có thể gồm nhiều sheet: Khách hàng – NCC, Hàng hóa – dịch vụ, Số dư đầu kỳ. Phần mềm hiện bản xem trước trước khi ghi.</p>
    <div class="row"><div class="w2"><input type="file" id="im_f" accept=".xlsx"></div><button id="im_x">Đóng</button></div><div id="im_r"></div>`;
  let b64 = null, name = '';
  $('#im_x').onclick = () => { el.style.display = 'none'; };
  $('#im_f').onchange = async e => {
    const f = e.target.files[0]; if (!f) return; name = f.name; b64 = await readFileB64(f);
    $('#im_r').innerHTML = '<p class="mut">Đang đọc file...</p>';
    try {
      const r = await api('POST', C('/import/catalog'), { file: b64, target, name });
      const hasOpen = r.report.some(x => x.kind === 'openings' && x.add);
      $('#im_r').innerHTML = `<table style="margin-top:10px"><tr><th>Sheet</th><th>Loại dữ liệu</th><th class="n">Số dòng</th><th class="n">Thêm mới</th><th class="n">Cập nhật</th><th>Ví dụ</th></tr>${r.report.map(x => tr([esc(x.sheet), KIND_VI[x.kind], [x.rows, 'n'], [x.add, 'n'], [x.update || '', 'n'], x.kind === 'openings' ? `Tổng Dư Nợ ${fmt0(x.debit)} · Dư Có ${fmt0(x.credit)} ${Math.round(x.debit - x.credit) ? `<span class="tag warn">Lệch ${fmt0(x.debit - x.credit)}</span>` : '<span class="tag req">Cân đối</span>'}` : esc(x.sample.join('; '))])).join('')}</table>
        ${hasOpen ? '<p class="tag warn" style="margin-top:8px">Nhập sheet số dư sẽ thay toàn bộ số dư đầu kỳ hiện có.</p>' : ''}${errTable(r.errors)}
        ${r.errors.length ? '' : `<button class="pri" id="im_ok" style="margin-top:10px">Ghi dữ liệu vào phần mềm</button>`}`;
      if ($('#im_ok')) $('#im_ok').onclick = async () => {
        if (hasOpen && !confirm('Thay toàn bộ số dư đầu kỳ bằng số liệu trong file?')) return;
        try { await api('POST', C('/import/catalog'), { file: b64, target, name, apply: true, has_openings: hasOpen }); toast('Đã nhập dữ liệu từ Excel'); await loadMeta(); onDone ? onDone() : route(); } catch (e) { toast(e.message, true); $('#im_r').insertAdjacentHTML('beforeend', errTable(e.errors)); }
      };
    } catch (e2) { $('#im_r').innerHTML = `<p class="tag warn">${esc(e2.message)}</p>${errTable(e2.errors)}`; }
  };
}

// ---------------- Đính kèm chứng từ gốc (dùng chung) ----------------
const fsize = n => n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
async function attachBox(el, ref0) {
  const { _cid, ...ref } = ref0, C = u => `/c/${_cid || S.cid}${u}`;
  const q = new URLSearchParams(ref).toString(), list = await api('GET', C('/files?' + q));
  el.innerHTML = `<h2 style="margin-top:0">Chứng từ gốc đính kèm (${list.length})</h2>
    ${list.length ? `<table><tr><th>Tên file</th><th>Dung lượng</th><th>Người tải</th><th>Thời gian</th><th></th></tr>${list.map(f => `<tr><td><a href="/api${C('/files/' + f.id)}" target="_blank" rel="noopener">${esc(f.name)}</a></td><td class="n">${fsize(f.size)}</td><td>${esc(f.username || '')}</td><td>${esc(new Date(f.created_at.replace(' ', 'T') + 'Z').toLocaleString('vi-VN'))}</td><td style="white-space:nowrap"><a class="btn" href="/api${C('/files/' + f.id)}?dl=1">Tải về</a>${canWrite() ? ` <button class="danger" data-fdel="${f.id}">Xóa</button>` : ''}</td></tr>`).join('')}</table>` : '<p class="mut">Chưa có file. Đính kèm ảnh chụp, PDF hóa đơn, hợp đồng, biên bản... để tra cứu khi kiểm tra.</p>'}
    ${canWrite() ? `<div id="fdrop" style="margin-top:10px;border:2px dashed #cbd5e1;border-radius:8px;padding:14px;text-align:center"><input type="file" id="fadd" multiple accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.xml,.zip,.xlsx,.xls,.docx,.doc,.txt"><div class="mut" style="margin-top:4px">Hoặc kéo thả file vào đây. Tối đa 10MB mỗi file.</div></div>` : ''}`;
  const up = async fl => {
    fl = [...fl]; if (!fl.length) return;
    if (fl.reduce((a, f) => a + f.size, 0) > 18e6) return toast('Tổng dung lượng mỗi lần tải tối đa khoảng 18MB', true);
    try { const files = await Promise.all(fl.map(async f => ({ name: f.name, data: await readFileB64(f) }))); await api('POST', C('/files'), { ...ref, files }); toast(`Đã đính kèm ${fl.length} file`); attachBox(el, ref0); }
    catch (e) { toast(e.message, true); }
  };
  if ($('#fadd')) $('#fadd').onchange = e => up(e.target.files);
  const dz = $('#fdrop'); if (dz) { dz.ondragover = e => { e.preventDefault(); dz.style.background = '#f0fdfa'; }; dz.ondragleave = () => { dz.style.background = ''; }; dz.ondrop = e => { e.preventDefault(); dz.style.background = ''; up(e.dataTransfer.files); }; }
  el.querySelectorAll('[data-fdel]').forEach(b => b.onclick = async () => { if (!confirm('Xóa file đính kèm này?')) return; try { await api('DELETE', C('/files/' + b.dataset.fdel)); attachBox(el, ref0); } catch (e) { toast(e.message, true); } });
}

// ---------------- Nhập hóa đơn điện tử ----------------
on(/^\/nhaphd\/(BAN|MUA)$/, async (T) => {
  if (needCompany()) return;
  const m = S.meta, tt58 = isTT58(), showBL = m.company.regime === 'TT58' && m.company.vat_method === 'TT';
  const tab = T === 'BAN' ? 'BR' : 'MV';
  page('/hachtoan/' + tab, `${htTabs(tab)}<h2>Nhập hóa đơn điện tử ${T === 'BAN' ? 'bán ra' : 'mua vào'}</h2>
    <div class="card"><p class="mut" style="margin-top:0">Chọn một hoặc nhiều file: <b>XML hóa đơn</b> (hoặc file <b>.zip</b> chứa nhiều XML) tải từ hoadondientu.gdt.gov.vn hay email người bán, hoặc <b>Excel danh sách hóa đơn</b> xuất từ cổng (chỉ có số tổng, không có chi tiết hàng hóa: nên dùng XML khi cần theo dõi kho). Phần mềm tự nhận hóa đơn bán ra hay mua vào theo MST của DN (${esc(m.company.tax_code || 'chưa khai MST')}), báo hóa đơn trùng, bị hủy, bị thay thế; tự thêm khách hàng, NCC, hàng hóa mới; ghi nhớ cách hạch toán từng mặt hàng cho lần sau.</p>
    <div class="row"><div class="w2"><label>File hóa đơn</label><input type="file" id="hf" multiple accept=".xml,.zip,.xlsx"></div>
    <div><label>Thanh toán</label><select id="hpay"><option value="">Ghi nợ (chưa thanh toán)</option>${opts(m.cash, 'id', 'name', '')}</select></div></div></div>
    <div class="card"><h3 style="margin:0 0 6px">Tải hóa đơn từ cổng hoadondientu.gdt.gov.vn</h3><ol style="margin:0;padding-left:20px">
      <li>Đăng nhập <a href="https://hoadondientu.gdt.gov.vn" target="_blank" rel="noopener">hoadondientu.gdt.gov.vn</a> bằng tài khoản của DN (MST ${esc(m.company.tax_code || '')}).</li>
      <li>Tra cứu → Tra cứu hóa đơn → thẻ <b>${T === 'BAN' ? 'bán ra' : 'mua vào'}</b>; chọn ngày lập trong tháng; với từng mục Kết quả kiểm tra (đã cấp mã, không mã, máy tính tiền): Tìm kiếm → <b>Xuất Excel</b>.</li>
      <li>Cần chi tiết hàng hóa (theo dõi kho): tải thêm <b>XML</b> của từng hóa đơn đó (file .zip, không cần giải nén).</li>
      <li>Chọn tất cả file vừa tải ở ô <b>File hóa đơn</b> phía trên (chọn nhiều file một lần được). Hóa đơn trùng, đã hủy, đã nhập trước đó được tự bỏ qua.</li></ol></div>
    <div id="hres"></div>`);
  let files = [], A = null;
  const draw = () => {
    const pre = (x, f) => (x.sug && x.sug[f] != null) ? x.sug[f] : '';
    const stockItems = m.items.filter(i => i.kind !== 'DV');
    const modeOpts = g => (g.dir === 'BAN' ? [['item', 'Mã hàng đã có'], ['new', 'Tạo mã hàng mới'], ['none', 'Không gắn mã hàng']] : [['stock', 'Nhập kho (hàng hóa, vật tư)'], ['expense', 'Chi phí'], ['asset', 'TSCĐ, CCDC, CP trả trước']]).map(([k, n]) => `<option value="${k}" ${g.sug.mode === k ? 'selected' : ''}>${n}</option>`).join('');
    const detail = g => {
      const sg = g.sug, k = esc(g.key);
      if (g.dir === 'BAN') return (sg.mode === 'item' ? `<select data-g="${k}" data-f="item_id">${opts(m.items, 'id', i => `${i.code} – ${i.name}`, sg.item_id, '— Chọn —')}</select>` : sg.mode === 'new' ? `<select data-g="${k}" data-f="kind">${[['HH', 'Hàng hóa'], ['TP', 'Thành phẩm'], ['DV', 'Dịch vụ']].map(([a, b]) => `<option value="${a}" ${sg.kind === a ? 'selected' : ''}>${b}</option>`).join('')}</select>` : '')
        + (showBL ? `<select data-g="${k}" data-f="bl_id" title="Ngành nghề (tỷ lệ % thuế)">${opts(m.lines, 'id', l => `${l.name} (${l.vat_pct}%)`, sg.bl_id, '— Ngành nghề —')}</select>` : '');
      if (sg.mode === 'stock') return `<select data-g="${k}" data-f="item_id">${opts(stockItems, 'id', i => `${i.code} – ${i.name}`, sg.item_id, '— Tạo mã hàng mới —')}</select>${sg.item_id ? '' : `<select data-g="${k}" data-f="kind">${[['HH', 'Hàng hóa'], ['VL', 'Nguyên vật liệu'], ['DC', 'Công cụ dụng cụ'], ['TP', 'Thành phẩm']].map(([a, b]) => `<option value="${a}" ${sg.kind === a ? 'selected' : ''}>${b}</option>`).join('')}</select>`}`;
      if (sg.mode === 'asset') return `<input data-g="${k}" data-f="account" list="dlacc" value="${esc(sg.account || '2111')}" style="width:80px" title="2111 TSCĐ hữu hình, 242 CCDC / chi phí trả trước"><input data-g="${k}" data-f="months" value="${esc(sg.months || '')}" placeholder="số tháng" style="width:80px">`;
      return `${tt58 ? '' : `<input data-g="${k}" data-f="account" list="dlacc" value="${esc(sg.account || m.map.admin_exp)}" style="width:80px">`}<select data-g="${k}" data-f="cp_group" title="Nhóm chi phí S2b">${opts(Object.entries(m.cp_groups).map(([a, b]) => ({ a, b: cpLabel(a, b) })), 'a', 'b', sg.cp_group, '— Nhóm CP —')}</select>`;
    };
    const KD = { new: '<span class="tag req">Mới</span>', adjust: '<span class="tag" style="background:#fff4e0;color:#b45309">Điều chỉnh</span>', replace: '<span class="tag" style="background:#e8f0fe;color:#1d4ed8">Thay thế</span>' };
    const ST = { new: '<span class="tag req">Mới</span>', dup: '<span class="tag">Đã có</span>', skip: '<span class="tag warn">Bỏ qua</span>', error: '<span class="tag warn">Lỗi</span>' };
    const nNew = A.invoices.filter(i => i.status === 'new').length;
    $('#hres').innerHTML = `<datalist id="dlacc">${leafAccounts().map(a => `<option value="${a.code}">${esc(a.name)}</option>`).join('')}</datalist>
      ${A.bad.length ? `<div class="card"><b style="color:var(--err)">File không đọc được</b><ul>${A.bad.map(b => `<li>${esc(b.file)}: ${esc(b.msg)}</li>`).join('')}</ul></div>` : ''}
      ${A.groups.length ? `<div class="card"><h2 style="margin-top:0">1. Cách hạch toán từng mặt hàng (${A.groups.length})</h2><p class="mut">Dòng có nhãn "đã nhớ" lấy theo lần nhập trước. Lựa chọn hôm nay được ghi nhớ cho lần sau.</p>
      <table class="lines"><tr>${T === 'MUA' ? '<th>Nhà cung cấp</th>' : ''}<th>Tên hàng hóa, dịch vụ trên hóa đơn</th><th>ĐVT</th><th class="n">Số dòng</th><th class="n">Giá trị</th><th>Hạch toán</th><th>Chi tiết</th></tr>
      ${A.groups.map(g => `<tr>${T === 'MUA' ? `<td style="padding:6px 8px">${esc(g.partner)}<br><small class="mut">${esc(g.tax)}</small></td>` : ''}<td style="padding:6px 8px">${esc(g.name)}${g.sug.learned ? ' <span class="tag">đã nhớ</span>' : ''}</td><td style="padding:6px 8px">${esc(g.unit || '')}</td><td class="n">${g.count}</td><td class="n">${fmt(g.amount)}</td><td><select data-g="${esc(g.key)}" data-f="mode">${modeOpts(g)}</select></td><td style="white-space:nowrap">${detail(g)}</td></tr>`).join('')}</table></div>` : ''}
      <div class="card"><h2 style="margin-top:0">${A.groups.length ? '2. ' : ''}Hóa đơn trong file (${A.invoices.length}, mới ${nNew})</h2>
      <table><tr><th><input type="checkbox" id="hall" checked></th><th>Ngày</th><th>Ký hiệu</th><th>Số HĐ</th><th>${T === 'BAN' ? 'Người mua' : 'Người bán'}</th><th class="n">Tiền hàng</th><th class="n">Thuế GTGT</th><th>Tình trạng</th></tr>
      ${A.invoices.map(o => `<tr><td>${o.status === 'new' ? `<input type="checkbox" data-sel="${o.i}" checked>` : ''}</td><td class="c">${dvn(o.date)}</td><td>${esc(o.series)}</td><td>${esc(o.number)}</td><td>${esc(o.partner?.name || '')}<br><small class="mut">${esc(o.partner?.tax || '')}</small></td><td class="n">${fmt(o.total)}</td><td class="n">${fmt(o.vat)}</td><td>${o.status === 'new' ? KD[o.kind || 'new'] : ST[o.status]}${o.status !== 'new' && o.kind && o.kind !== 'new' ? ' ' + KD[o.kind] : ''}${o.dir && o.dir !== T ? ` <span class="tag">${o.dir === 'BAN' ? 'Bán ra' : 'Mua vào'}</span>` : ''}${o.relText ? `<br><b style="font-size:12px">${esc(o.relText)}</b>` : ''}${o.msg ? `<br><small class="mut">${esc(o.msg)}</small>` : ''}</td></tr>`).join('')}</table>
      ${nNew ? `<button class="pri" id="hok" style="margin-top:12px">Ghi chứng từ cho các hóa đơn đã chọn</button>` : ''}</div>`;
    $$('[data-g]').forEach(el => el.onchange = () => {
      const g = A.groups.find(x => x.key === el.dataset.g), f = el.dataset.f;
      g.sug = { ...g.sug, [f]: ['item_id', 'bl_id', 'months'].includes(f) ? (+el.value || null) : el.value, learned: false };
      if (f === 'mode') { g.sug.item_id = g.sug.mode === 'item' ? g.sug.item_id : null; if (g.sug.mode === 'asset') g.sug.account = '2111'; if (g.sug.mode === 'expense') { g.sug.account = m.map.admin_exp; g.sug.cp_group = g.sug.cp_group || 'd'; } }
      draw();
    });
    if ($('#hall')) $('#hall').onchange = e => $$('[data-sel]').forEach(x => x.checked = e.target.checked);
    if ($('#hok')) $('#hok').onclick = async () => {
      const selected = $$('[data-sel]').filter(x => x.checked).map(x => +x.dataset.sel);
      if (!selected.length) return toast('Chưa chọn hóa đơn nào', true);
      const bad = A.groups.find(g => g.dir === 'BAN' && g.sug.mode === 'item' && !g.sug.item_id);
      if (bad) return toast('Chọn mã hàng cho: ' + bad.name, true);
      $('#hok').disabled = true;
      try {
        const maps = Object.fromEntries(A.groups.map(g => [g.key, g.sug]));
        const r = await api('POST', C('/import/einvoice'), { files, apply: true, selected, maps, dir: T, payment: $('#hpay').value ? { all: $('#hpay').value } : {} });
        toast(`Đã ghi ${r.created} chứng từ` + (r.skipped?.length ? `; bỏ qua ${r.skipped.length} HĐ không có số tiền (${r.skipped.join(', ')})` : '')); await loadMeta(); location.hash = '#/hachtoan/' + tab;
      } catch (e) { toast(e.message, true); $('#hok').disabled = false; }
    };
  };
  $('#hf').onchange = async e => {
    const fl = [...e.target.files]; if (!fl.length) return;
    const total = fl.reduce((a, f) => a + f.size, 0); if (total > 18e6) return toast('Tổng dung lượng file quá lớn (tối đa khoảng 18MB mỗi lần)', true);
    $('#hres').innerHTML = '<div class="card mut">Đang đọc file...</div>';
    try { files = await Promise.all(fl.map(async f => ({ name: f.name, data: await readFileB64(f) }))); A = await api('POST', C('/import/einvoice'), { files, dir: T }); draw(); }
    catch (e2) { $('#hres').innerHTML = `<div class="card"><span class="tag warn">${esc(e2.message)}</span></div>`; }
  };
});

// ---------------- Nhập sao kê ngân hàng ----------------
on(/^\/saoke$/, async () => {
  if (needCompany()) return;
  const m = S.meta, tt58 = isTT58(), banks = m.cash.filter(c => c.kind === 'NH');
  page('/hachtoan/KHAC', `${htTabs('KHAC')}<h2>Nhập sao kê tài khoản ngân hàng</h2>
    <div class="card"><p class="mut" style="margin-top:0">Tải file sao kê <b>Excel (.xlsx)</b> từ internet banking (Vietcombank, ACB, Techcombank, BIDV, VietinBank, MB, Sacombank...). Phần mềm tự nhận các cột Ngày, Số tiền ghi nợ/ghi có, Nội dung; gợi ý loại giao dịch và khách hàng, nhà cung cấp theo nội dung chuyển khoản; báo dòng đã nhập trước đó. Mỗi dòng được chọn sẽ ghi thành một chứng từ nghiệp vụ khác (báo có / báo nợ).</p>
    ${banks.length ? `<div class="row"><div><label>Tài khoản ngân hàng</label><select id="bk_a">${opts(banks, 'id', c => `${c.name}${c.bank_no ? ' – ' + c.bank_no : ''}`, banks[0].id)}</select></div><div class="w2"><label>File sao kê (.xlsx)</label><input type="file" id="bk_f" accept=".xlsx"></div></div>`
    : '<p class="tag warn">Chưa khai báo tài khoản ngân hàng. Vào Danh mục &gt; Quỹ tiền, ngân hàng để thêm (loại Ngân hàng).</p>'}</div><div id="bk_r"></div>`);
  if (!banks.length) return;
  let b64 = null, name = '', A = null, dec = {};
  const draw = () => {
    const ST = { new: '<span class="tag req">Mới</span>', done: '<span class="tag">Đã nhập</span>', match: '<span class="tag warn">Có thể trùng</span>', error: '<span class="tag warn">Lỗi</span>' };
    const kindOpts = (o, v) => Object.entries(A.kinds).filter(([, k]) => !k.dir || k.dir === Math.sign(o.amount)).map(([id, k]) => `<option value="${id}" ${id === v ? 'selected' : ''}>${k.name}</option>`).join('');
    const cur = o => ({ ...o.sug, ...(dec[o.i] || {}) });
    const nNew = A.rows.filter(o => o.status === 'new' || o.status === 'match').length;
    const close = A.book_open + A.total_in - A.total_out;
    $('#bk_r').innerHTML = `<div class="card"><p style="margin:0">Sheet <b>${esc(A.sheet)}</b>: ${A.rows.length} giao dịch từ ${dvn(A.from)}. Tổng tiền vào <b>${fmt0(A.total_in)}</b>, tiền ra <b>${fmt0(A.total_out)}</b>.
      Số dư trên sổ trước ngày ${dvn(A.from)}: <b>${fmt0(A.book_open)}</b>, số dư sau khi nhập đủ: <b>${fmt0(close)}</b>. Đối chiếu với số dư cuối trên sao kê.</p></div>
      ${!tt58 ? `<datalist id="dlacc">${leafAccounts().map(a => `<option value="${a.code}">${esc(a.name)}</option>`).join('')}</datalist>` : ''}
      <div class="card"><table class="lines"><tr><th><input type="checkbox" id="bk_all" checked></th><th>Ngày</th><th>Nội dung</th><th class="n">Tiền vào</th><th class="n">Tiền ra</th><th>Loại giao dịch</th><th>Đối tượng</th>${tt58 ? '' : '<th>TK đối ứng</th>'}<th>Tình trạng</th></tr>
      ${A.rows.map(o => { const d = cur(o), K = A.kinds[d.kind] || {}, can = o.status === 'new' || o.status === 'match';
        return `<tr><td>${can ? `<input type="checkbox" data-sel="${o.i}" ${o.status === 'new' ? 'checked' : ''}>` : ''}</td><td class="c" style="white-space:nowrap">${dvn(o.date)}</td><td style="padding:6px 8px;max-width:360px">${esc(o.description)}${o.ref ? `<br><small class="mut">${esc(o.ref)}</small>` : ''}</td>
        <td class="n">${o.amount > 0 ? fmt(o.amount) : ''}</td><td class="n">${o.amount < 0 ? fmt(-o.amount) : ''}</td>
        <td>${can ? `<select data-i="${o.i}" data-f="kind">${kindOpts(o, d.kind)}</select>` : ''}</td>
        <td>${can && K.partner ? `<select data-i="${o.i}" data-f="partner_id">${opts(m.partners, 'id', p => `${p.code} – ${p.name}`, d.partner_id, '— Chọn —')}</select>` : ''}</td>
        ${tt58 ? '' : `<td>${can && d.kind !== 'bo_qua' ? `<input data-i="${o.i}" data-f="account" list="dlacc" value="${esc(d.account || '')}" placeholder="${esc(K.acc || '')}" title="Để trống: dùng TK ${esc(K.acc || '')}" style="width:80px">` : ''}</td>`}
        <td>${ST[o.status]}${o.msg ? `<br><small class="mut">${esc(o.msg)}</small>` : ''}</td></tr>`; }).join('')}</table>
      ${nNew ? `<button class="pri" id="bk_ok" style="margin-top:12px">Ghi chứng từ cho các dòng đã chọn</button>` : ''}</div>`;
    $$('[data-i]').forEach(el => el.onchange = () => {
      const i = +el.dataset.i, f = el.dataset.f; dec[i] = { ...(dec[i] || {}), [f]: f === 'partner_id' ? (+el.value || null) : el.value };
      if (f === 'kind') { dec[i].account = ''; draw(); }
    });
    if ($('#bk_all')) $('#bk_all').onchange = e => $$('[data-sel]').forEach(x => x.checked = e.target.checked);
    if ($('#bk_ok')) $('#bk_ok').onclick = async () => {
      const selected = $$('[data-sel]').filter(x => x.checked).map(x => +x.dataset.sel);
      if (!selected.length) return toast('Chưa chọn dòng nào', true);
      $('#bk_ok').disabled = true;
      try {
        const r = await api('POST', C('/import/bank'), { file: b64, name, cash_account_id: $('#bk_a').value, apply: true, selected, decisions: dec });
        toast(`Đã ghi ${r.created} chứng từ${r.skipped ? `, bỏ qua ${r.skipped} dòng` : ''}`); location.hash = '#/hachtoan/KHAC';
      } catch (e) { toast(e.message, true); $('#bk_ok').disabled = false; }
    };
  };
  const load = async () => {
    if (!b64) return; $('#bk_r').innerHTML = '<div class="card mut">Đang đọc file...</div>';
    try { A = await api('POST', C('/import/bank'), { file: b64, name, cash_account_id: $('#bk_a').value }); dec = {}; draw(); }
    catch (e) { $('#bk_r').innerHTML = `<div class="card"><span class="tag warn">${esc(e.message)}</span></div>`; }
  };
  $('#bk_f').onchange = async e => { const f = e.target.files[0]; if (!f) return; name = f.name; b64 = await readFileB64(f); load(); };
  $('#bk_a').onchange = load;
});

// ---------------- Tờ khai thuế GTGT (01/GTGT, 04/GTGT) ----------------
let TK = { kind: '', month: '', ov: {}, key: '', lan: 0, cqt: '' };
on(/^\/tokhai$/, async () => {
  if (needCompany()) return;
  const m = S.meta, c = m.company;
  if (!TK.kind) TK.kind = c.vat_period === 'M' ? 'M' : 'Q';
  if (!TK.month) { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - (TK.kind === 'Q' ? 3 : 1)); TK.month = d.toISOString().slice(0, 7); }
  const key = `${S.cid}|${TK.kind}|${TK.month}`; if (TK.key !== key) { TK.ov = {}; TK.key = key; }
  const qs = () => new URLSearchParams({ from: TK.month + '-01', kind: TK.kind, ov: JSON.stringify(TK.ov), lan: TK.lan, cqt: TK.cqt }).toString();
  let R;
  try { R = await api('GET', C('/vat-return?' + qs())); }
  catch (e) { return page('/tokhai', `<h1>Tờ khai thuế GTGT</h1><div class="card"><span class="tag warn">${esc(e.message)}</span></div>`); }
  const v = R.v, A = v.auto, ed = canWrite();
  const num = (k, edit) => {
    if (!edit || !ed) return `<td class="n">${k === 'ct21' && R.form === '01' ? (v.ct21 === true ? '[X]' : '[ ]') : fmt0(v[k])}</td>`;
    const changed = TK.ov[k] !== undefined && +TK.ov[k] !== +(A[k] || 0);
    return `<td class="n"><input data-ct="${k}" value="${fmt0(v[k])}" style="width:130px;text-align:right${changed ? ';background:#fef3c7' : ''}" title="${changed ? 'Đã sửa tay. Số tự tính: ' + fmt0(A[k]) : 'Số tự tính từ chứng từ, có thể sửa'}"></td>`;
  };
  const E01 = new Set(['ct22', 'ct23', 'ct23a', 'ct24', 'ct24a', 'ct25', 'ct26', 'ct29', 'ct30', 'ct31', 'ct32', 'ct32a', 'ct32b', 'ct33', 'ct34a', 'ct37', 'ct38', 'ct39a', 'ct40b', 'ct42']);
  // [STT, chỉ tiêu, mã giá trị, mã thuế, in đậm]
  const L01 = [
    ['A', 'Không phát sinh hoạt động mua, bán trong kỳ (đánh dấu "X")', null, 'ct21', 1],
    ['B', 'Thuế GTGT còn được khấu trừ kỳ trước chuyển sang', null, 'ct22', 1],
    ['C', 'Kê khai thuế GTGT phải nộp ngân sách nhà nước', null, null, 1],
    ['I', 'Hàng hoá, dịch vụ (HHDV) mua vào trong kỳ', null, null, 1],
    ['1', 'Giá trị và thuế GTGT của hàng hoá, dịch vụ mua vào', 'ct23', 'ct24'],
    ['', 'Trong đó: hàng hoá nhập khẩu', 'ct23a', 'ct24a'],
    ['2', 'Thuế GTGT của HHDV mua vào được khấu trừ kỳ này', null, 'ct25'],
    ['II', 'Hàng hoá, dịch vụ bán ra trong kỳ', null, null, 1],
    ['1', 'Hàng hóa, dịch vụ bán ra không chịu thuế GTGT', 'ct26', null],
    ['2', 'Hàng hóa, dịch vụ bán ra chịu thuế GTGT ([27]=[29]+[30]+[32]+[32a]−[32b]; [28]=[31]+[33])', 'ct27', 'ct28'],
    ['a', 'Hàng hoá, dịch vụ bán ra chịu thuế suất 0%', 'ct29', null],
    ['b', 'Hàng hoá, dịch vụ bán ra chịu thuế suất 5%', 'ct30', 'ct31'],
    ['c', 'Hàng hoá, dịch vụ bán ra chịu thuế suất 10% (gồm cả mức giảm còn 8%)', 'ct32', 'ct33'],
    ['d', 'Hàng hoá, dịch vụ bán ra không phải kê khai, tính nộp thuế GTGT', 'ct32a', null],
    ['đ', 'Hàng hoá, dịch vụ không thuộc giá tính thuế GTGT (chỉ tiêu mới)', 'ct32b', null],
    ['3', 'Hàng hoá, dịch vụ không thuộc phạm vi điều chỉnh của Luật Thuế GTGT (chỉ tiêu mới)', 'ct34a', null],
    ['4', 'Tổng doanh thu và thuế GTGT của HHDV bán ra ([34]=[26]+[27]+[34a]; [35]=[28])', 'ct34', 'ct35'],
    ['III', 'Thuế GTGT phát sinh trong kỳ ([36]=[35]−[25])', null, 'ct36', 1],
    ['IV', 'Điều chỉnh giảm thuế GTGT còn được khấu trừ của các kỳ trước', null, 'ct37'],
    ['', 'Điều chỉnh tăng thuế GTGT còn được khấu trừ của các kỳ trước', null, 'ct38'],
    ['V', 'Thuế GTGT nhận bàn giao được khấu trừ trong kỳ', null, 'ct39a'],
    ['VI', 'Xác định nghĩa vụ thuế GTGT phải nộp trong kỳ', null, null, 1],
    ['1', 'Thuế GTGT phải nộp của hoạt động sản xuất kinh doanh trong kỳ ([40a]=[36]−[22]+[37]−[38]−[39a] ≥ 0)', null, 'ct40a'],
    ['2', 'Thuế GTGT mua vào của dự án đầu tư được bù trừ với thuế GTGT phải nộp', null, 'ct40b'],
    ['3', 'Thuế GTGT còn phải nộp trong kỳ ([40]=[40a]−[40b])', null, 'ct40', 1],
    ['4', 'Thuế GTGT chưa khấu trừ hết kỳ này (< 0)', null, 'ct41'],
    ['4.1', 'Thuế GTGT đề nghị hoàn', null, 'ct42'],
    ['4.2', 'Thuế GTGT còn được khấu trừ chuyển kỳ sau ([43]=[41]−[42])', null, 'ct43', 1],
  ];
  const code = k => k ? `[${k.slice(2)}]` : '';
  const body01 = () => `<table><tr><th>STT</th><th>Chỉ tiêu</th><th class="c">Mã</th><th class="n">Giá trị HHDV (chưa có thuế GTGT)</th><th class="c">Mã</th><th class="n">Thuế GTGT</th></tr>
    ${L01.map(([stt, name, a, b, bold]) => `<tr class="${bold ? 'b' : ''}"><td class="c">${stt}</td><td>${esc(name)}</td><td class="c">${code(a)}</td>${a ? num(a, E01.has(a)) : '<td></td>'}<td class="c">${code(b)}</td>${b ? num(b, E01.has(b)) : '<td></td>'}</tr>`).join('')}</table>`;
  const body04 = () => `<table><tr><th>STT</th><th>Nhóm ngành nghề</th><th class="n">Doanh thu chịu thuế 0% / không chịu thuế</th><th class="n">Doanh thu chịu thuế GTGT</th><th class="n">Thuế GTGT phải nộp</th></tr>
    <tr><td class="c">1</td><td>Hàng hoá, dịch vụ không chịu thuế GTGT, chịu thuế 0% (tổng)</td><td class="c">[21]</td>${num('ct21', true)}<td></td></tr>
    ${R.groups04.map((g, i) => `<tr><td class="c">${i + 2}</td><td>${esc(g.name)} (tỷ lệ ${g.pct}%)</td><td></td>${num(g.rev, true).replace('<td class="n">', `<td class="n"><small class="mut">${code(g.rev)}</small> `)}${num(g.tax).replace('<td class="n">', `<td class="n"><small class="mut">${code(g.tax)}</small> `)}</tr>`).join('')}
    <tr class="b"><td class="c">6</td><td>Tổng cộng</td><td></td><td class="n"><small class="mut">[30]</small> ${fmt0(v.ct30)}</td><td class="n"><small class="mut">[31]</small> ${fmt0(v.ct31)}</td></tr>
    <tr class="b"><td></td><td>Tổng doanh thu hàng hoá, dịch vụ bán ra ([32]=[21]+[30])</td><td></td><td class="n"><small class="mut">[32]</small> ${fmt0(v.ct32)}</td><td></td></tr></table>`;
  const bk = (rows, t) => `<table><tr><th>Ngày</th><th>Số CT</th><th>Ký hiệu</th><th>Số HĐ</th><th>${t === 'BAN' ? 'Người mua' : 'Người bán'}</th><th>MST</th><th class="n">Thuế suất</th><th class="n">Giá trị chưa thuế</th><th class="n">Thuế GTGT</th></tr>
    ${rows.map(r => `<tr class="click" data-id="${r.id}"><td class="c">${dvn(r.date)}</td><td>${esc(r.number)}</td><td>${esc(r.inv_series || '')}</td><td>${esc(r.invoice_no || (r.has_invoice ? '' : 'Không HĐ'))}</td><td>${esc(r.partner || '')}</td><td>${esc(r.tax_code || '')}</td><td class="n">${r.vat_rate}%</td><td class="n">${fmt0(r.amount)}</td><td class="n">${fmt0(r.vat)}</td></tr>`).join('') || '<tr><td colspan="9" class="c mut">Không có hóa đơn</td></tr>'}
    <tr class="b"><td colspan="7">Tổng cộng</td><td class="n">${fmt0(rows.reduce((s, r) => s + r.amount, 0))}</td><td class="n">${fmt0(rows.reduce((s, r) => s + r.vat, 0))}</td></tr></table>`;
  const P = R.period, f01 = R.form === '01';
  page('/tokhai', `<h1>Tờ khai thuế GTGT</h1>
    <div class="toolbar"><div><label>Kỳ kê khai</label><select id="tk_k"><option value="M" ${TK.kind === 'M' ? 'selected' : ''}>Tháng</option><option value="Q" ${TK.kind === 'Q' ? 'selected' : ''}>Quý</option></select></div>
    <div><label>${TK.kind === 'Q' ? 'Tháng bất kỳ trong quý' : 'Tháng'}</label><input type="month" id="tk_m" value="${TK.month}"></div>
    <div><label>Lần nộp</label><select id="tk_l"><option value="0">Lần đầu</option>${[1, 2, 3, 4, 5].map(i => `<option value="${i}" ${+TK.lan === i ? 'selected' : ''}>Bổ sung lần ${i}</option>`).join('')}</select></div>
    <div><label>Mã CQT nơi nộp</label><input id="tk_c" value="${esc(TK.cqt)}" placeholder="VD: 79xxx" style="width:110px"></div>
    <span style="flex:1"></span>${Object.keys(TK.ov).length ? '<button id="tk_r">Bỏ số sửa tay</button>' : ''}<button id="tk_p">In tờ khai</button><a class="btn pri" href="/api${C('/vat-return/xml?' + qs())}">Tải XML</a></div>
    <div class="card"><div style="text-align:center"><b>TỜ KHAI THUẾ GIÁ TRỊ GIA TĂNG</b><br><i>Mẫu số ${R.form}/GTGT ${f01 ? '(áp dụng đối với người nộp thuế tính thuế theo phương pháp khấu trừ có hoạt động sản xuất kinh doanh)' : '(áp dụng đối với người nộp thuế tính thuế theo phương pháp trực tiếp trên doanh thu)'}</i><br>
    <small>(Ban hành kèm theo Thông tư số 89/2026/TT-BTC của Bộ trưởng Bộ Tài chính)</small><br>[01] Kỳ tính thuế: ${esc(P.label)} (từ ${dvn(P.from)} đến ${dvn(P.to)}) · [02] Lần đầu ${+TK.lan ? '[ ]' : '[X]'} · [03] Bổ sung lần thứ: ${+TK.lan || ''}</div>
    <p>[04] Tên người nộp thuế: <b>${esc(R.company.name)}</b><br>[05] Mã số thuế: <b>${esc(R.company.tax_code || '')}</b></p>
    <p class="mut" style="text-align:right">Đơn vị tiền: đồng Việt Nam</p>
    ${f01 ? body01() : body04()}
    <p class="mut">Ô nền vàng là số đã sửa tay. Số tự tính lấy từ chứng từ: ${f01 ? 'hóa đơn bán ra thuế suất 0% mặc định vào [26] không chịu thuế (hàng xuất khẩu 0% thì chuyển sang [29]); thuế suất 8% (giảm thuế) kê vào dòng 10%; [25] là thuế GTGT đầu vào đã hạch toán khấu trừ (Nợ TK 133); [22] bằng [43] của kỳ trước, tính nối tiếp từ số dư đầu kỳ TK 133.' : 'doanh thu theo ngành nghề và tỷ lệ % GTGT khai báo ở Danh mục > Ngành nghề, tỷ lệ thuế.'}</p></div>
    <div class="card"><h2 style="margin-top:0">Bảng kê hóa đơn bán ra trong kỳ (${R.sales.length})</h2>${bk(R.sales, 'BAN')}</div>
    ${f01 ? `<div class="card"><h2 style="margin-top:0">Bảng kê hóa đơn mua vào trong kỳ (${R.buys.length})</h2>${bk(R.buys, 'MUA')}</div>` : ''}
    <div class="card"><p class="mut" style="margin:0"><b>File XML</b> theo cấu trúc hồ sơ khai thuế điện tử (HSoKhaiThue). Bản thử nghiệm: mở bằng HTKK hoặc tải lên thuedientu.gdt.gov.vn để kiểm tra trước khi ký nộp.</p></div>`);
  $('#tk_k').onchange = e => { TK.kind = e.target.value; route(); };
  $('#tk_m').onchange = e => { if (e.target.value) { TK.month = e.target.value; route(); } };
  $('#tk_l').onchange = e => { TK.lan = +e.target.value; route(); };
  $('#tk_c').onchange = e => { TK.cqt = e.target.value.trim(); route(); };
  $('#tk_p').onclick = () => print();
  if ($('#tk_r')) $('#tk_r').onclick = () => { TK.ov = {}; route(); };
  $$('[data-ct]').forEach(el => el.onchange = () => { TK.ov[el.dataset.ct] = Math.round(+el.value.replace(/[^\d-]/g, '') || 0); route(); });
  $$('tr[data-id]').forEach(x => x.onclick = () => location.hash = '#/voucher/' + x.dataset.id);
});

// ---------------- In phiếu thu, chi, nhập kho, xuất kho ----------------
const PD_LAW = { HKD: 'Thông tư số 152/2025/TT-BTC ngày 31/12/2025', TT58: 'Thông tư số 58/2026/TT-BTC ngày 25/5/2026', TT133: 'Thông tư số 133/2016/TT-BTC ngày 26/8/2016', TT99: 'Thông tư số 99/2025/TT-BTC ngày 27/10/2025', TT200: 'Thông tư số 200/2014/TT-BTC ngày 22/12/2014', TT24: 'Thông tư số 24/2024/TT-BTC ngày 17/4/2024' };
function printDoc(d, co) {
  const [y, mo, da] = d.date.split('-');
  const cash = d.kind === 'PT' || d.kind === 'PC';
  const sig = cash ? (d.kind === 'PT' ? ['Giám đốc', 'Kế toán trưởng', 'Người nộp tiền', 'Người lập phiếu', 'Thủ quỹ'] : ['Giám đốc', 'Kế toán trưởng', 'Thủ quỹ', 'Người lập phiếu', 'Người nhận tiền'])
    : d.kind === 'NK' ? ['Người lập phiếu', 'Người giao hàng', 'Thủ kho', 'Kế toán trưởng'] : ['Người lập phiếu', 'Người nhận hàng', 'Thủ kho', 'Kế toán trưởng', 'Giám đốc'];
  const acc = d.debit || d.credit ? `<div class="pd-acc">Nợ: ${esc(d.debit)}<br>Có: ${esc(d.credit)}</div>` : '';
  const body = cash ? `<p>Họ và tên người ${d.kind === 'PT' ? 'nộp' : 'nhận'} tiền: <b>${esc(d.person)}</b></p><p>Địa chỉ: ${esc(d.address || '')}</p>
      <p>Lý do ${d.kind === 'PT' ? 'nộp' : 'chi'}: ${esc(d.reason)}</p><p>Số tiền: <b>${fmt0(d.amount)}</b> đồng &nbsp; (Viết bằng chữ): <i>${esc(d.words)}</i></p><p>Kèm theo: ........ chứng từ gốc${d.invoice_no ? ' (hóa đơn số ' + esc(d.invoice_no) + ')' : ''}.</p>`
    : `<p>- Họ và tên người ${d.kind === 'NK' ? 'giao' : 'nhận'} hàng: <b>${esc(d.person)}</b></p><p>- ${d.kind === 'NK' ? 'Theo' : 'Lý do xuất kho'}: ${esc(d.reason)}${d.invoice_no ? ' – hóa đơn số ' + esc(d.invoice_no) : ''}</p><p>- ${d.kind === 'NK' ? 'Nhập tại' : 'Xuất tại'} kho: ${esc(d.warehouse || '')}</p>
      <table class="pd-t"><tr><th>STT</th><th>Tên, nhãn hiệu, quy cách, phẩm chất vật tư, dụng cụ, sản phẩm, hàng hóa</th><th>Mã số</th><th>ĐVT</th><th>Số lượng</th><th>Đơn giá</th><th>Thành tiền</th></tr>
      ${d.lines.map((l, i) => `<tr><td class="c">${i + 1}</td><td>${esc(l.name)}</td><td>${esc(l.code)}</td><td class="c">${esc(l.unit)}</td><td class="n">${fmtQ(l.qty)}</td><td class="n">${fmt0(l.price)}</td><td class="n">${fmt0(l.amount)}</td></tr>`).join('')}
      <tr><td></td><td><b>Cộng</b></td><td></td><td></td><td></td><td></td><td class="n"><b>${fmt0(d.amount)}</b></td></tr></table>
      <p>- Tổng số tiền (viết bằng chữ): <i>${esc(d.words)}</i></p><p>- Số chứng từ gốc kèm theo: ........</p>`;
  return `<div class="pdoc"><div class="pd-head"><div><b>Đơn vị:</b> ${esc(co.name)}<br><b>Địa chỉ:</b> ${esc(co.address || '')}${co.tax_code ? `<br><b>MST:</b> ${esc(co.tax_code)}` : ''}</div>
    <div style="text-align:center"><b>Mẫu số ${d.form}</b><br><i>(${['TT133', 'TT99', 'TT200'].includes(co.regime) ? `Ban hành theo ${PD_LAW[co.regime]} của Bộ Tài chính` : 'Mẫu tham khảo, nội dung theo Điều 16 Luật Kế toán số 88/2015/QH13'})</i></div></div>
    <div class="pd-title"><div></div><div style="text-align:center"><h2>${d.title}</h2><i>Ngày ${da} tháng ${mo} năm ${y}</i><br>Số: ${esc(d.number)}</div>${acc}</div>
    ${body}
    <div class="pd-sign" style="grid-template-columns:repeat(${sig.length},1fr)">${sig.map(s => `<div><b>${s}</b><br><i>(Ký, họ tên${s === 'Giám đốc' ? ', đóng dấu' : ''})</i></div>`).join('')}</div>
    ${cash ? `<p class="pd-foot">${d.kind === 'PT' ? 'Đã nhận đủ số tiền' : 'Đã nhận đủ số tiền'} (viết bằng chữ): ............................................................</p>` : ''}</div>`;
}
async function inPhieu(q, single) {
  if (needCompany()) return;
  const co = S.meta.company;
  const ds = await api('GET', C('/print-docs?' + new URLSearchParams(q)));
  const PK = { PT: 'Phiếu thu', PC: 'Phiếu chi', NK: 'Phiếu nhập kho', XK: 'Phiếu xuất kho' };
  const sel = (q.kinds || 'PT,PC,NK,XK').split(',');
  page('/inphieu', `<h1 class="noprint">In phiếu thu, chi, nhập kho, xuất kho</h1>
    <div class="toolbar noprint">${single ? `<a class="btn" href="#/voucher/${q.vid}">Quay lại chứng từ</a>` : `${periodPicker()}<div><label>Loại phiếu</label><div style="display:flex;gap:10px;padding-top:6px">${Object.entries(PK).map(([k, n]) => `<label style="display:flex;gap:4px;align-items:center;margin:0"><input type="checkbox" data-pk="${k}" ${sel.includes(k) ? 'checked' : ''}>${n}</label>`).join('')}</div></div><button id="ref">Xem</button>`}
    <span style="flex:1"></span><button class="pri" id="pd_p" ${ds.length ? '' : 'disabled'}>In ${ds.length} phiếu</button></div>
    ${ds.length ? '' : `<div class="card mut">${single ? 'Chứng từ này không có thu chi tiền mặt hay nhập, xuất kho nên không có phiếu để in.' : 'Không có phiếu nào trong kỳ đã chọn.'}</div>`}
    <p class="mut noprint">Phiếu thu, chi chỉ lập cho quỹ tiền mặt (giao dịch ngân hàng dùng giấy báo của ngân hàng). Khi in, chọn khổ A4 (phiếu thu, chi có thể chọn A5).</p>
    ${ds.map(d => printDoc(d, co)).join('')}`);
  $('#pd_p').onclick = () => print();
  if (!single) bindPeriod(() => { QP.kinds = $$('[data-pk]').filter(x => x.checked).map(x => x.dataset.pk).join(','); route(); });
}
const QP = { kinds: 'PT,PC,NK,XK' };
on(/^\/inphieu$/, async () => inPhieu({ from: Q.from, to: Q.to, kinds: QP.kinds }));
on(/^\/inphieu\/(\d+)$/, async (vid) => inPhieu({ vid }, true));

// ---------------- Tổng hợp nhiều khách hàng ----------------
let SQ = { staff: '', sort: 'name' };
on(/^\/tonghop$/, async () => {
  const d = await api('GET', `/summary?from=${Q.from}&to=${Q.to}`);
  const staffs = [...new Set(d.map(x => x.staff).filter(Boolean))].sort();
  let rows = d.filter(x => !SQ.staff || (SQ.staff === '-' ? !x.staff : x.staff === SQ.staff));
  const SORT = { name: (a, b) => a.name.localeCompare(b.name), doanh_thu: (a, b) => (b.doanh_thu || 0) - (a.doanh_thu || 0), qua_han: (a, b) => b.viec_qua_han - a.viec_qua_han || (a.han_gan || '9').localeCompare(b.han_gan || '9'), so_ct: (a, b) => (b.so_ct || 0) - (a.so_ct || 0) };
  rows = rows.sort(SORT[SQ.sort] || SORT.name);
  const sum = f => rows.reduce((s, x) => s + (+x[f] || 0), 0);
  const today = new Date().toISOString().slice(0, 10);
  page('/tonghop', `<h1>Tổng hợp các khách hàng</h1><p class="mut">Số liệu từng doanh nghiệp trong kỳ đã chọn: doanh thu, lợi nhuận, thuế phát sinh (tạm tính), số chứng từ, tình trạng hồ sơ. Bấm tên DN để chuyển sang làm việc với DN đó.</p>
    <div class="toolbar">${periodPicker()}<div><label>Nhân viên phụ trách</label><select id="s_st"><option value="">Tất cả</option><option value="-" ${SQ.staff === '-' ? 'selected' : ''}>Chưa giao</option>${staffs.map(s => `<option ${SQ.staff === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></div>
    <div><label>Sắp xếp</label><select id="s_so">${[['name', 'Tên DN'], ['qua_han', 'Hồ sơ quá hạn'], ['doanh_thu', 'Doanh thu'], ['so_ct', 'Số chứng từ']].map(([k, n]) => `<option value="${k}" ${SQ.sort === k ? 'selected' : ''}>${n}</option>`).join('')}</select></div><button id="ref" class="pri">Xem</button><button id="s_x">Xuất Excel</button></div>
    <div class="row" style="gap:12px;margin-bottom:12px">${[['Số DN', rows.length, ''], ['Tổng doanh thu', fmt0(sum('doanh_thu')), ''], ['Thuế GTGT phát sinh', fmt0(sum('thue_gtgt')), ''], ['Thuế TNDN/TNCN tạm tính', fmt0(sum('thue_tn')), ''], ['Hồ sơ quá hạn', sum('viec_qua_han'), sum('viec_qua_han') ? 'color:var(--err)' : '']].map(([a, b, st]) => `<div class="card" style="flex:1;min-width:150px;margin:0"><div class="mut">${a}</div><div style="font-size:22px;font-weight:700;${st}">${b}</div></div>`).join('')}</div>
    <div class="card" style="overflow-x:auto"><table id="s_t"><tr><th>Doanh nghiệp</th><th>Chế độ</th><th>Phụ trách</th><th class="n">Doanh thu</th><th class="n">Lợi nhuận</th><th class="n">Thuế GTGT</th><th class="n">Thuế TNDN / TNCN</th><th class="n">Tiền cuối kỳ</th><th class="n">Phải thu</th><th class="n">Phải trả</th><th class="n">Số CT</th><th>CT cuối</th><th>Khóa sổ đến</th><th>Hồ sơ</th></tr>
    ${rows.map(x => `<tr><td><a href="#" data-co="${x.id}">${esc(x.name)}</a><br><small class="mut">${esc(x.tax_code || '')}</small></td><td>${esc(x.regime)}${x.group ? ' N' + x.group : ''}</td><td>${esc(x.staff)}</td>
      ${x.error ? `<td colspan="7" class="mut">${esc(x.error)}</td>` : `<td class="n">${fmt(x.doanh_thu)}</td><td class="n">${fmt(x.loi_nhuan)}</td><td class="n">${fmt(x.thue_gtgt)}</td><td class="n">${fmt(x.thue_tn)}</td><td class="n">${fmt(x.tien)}</td><td class="n">${fmt(x.phai_thu)}</td><td class="n">${fmt(x.phai_tra)}</td>`}
      <td class="n">${x.so_ct ?? ''}</td><td class="c">${dvn(x.ct_cuoi || '')}</td><td class="c">${dvn(x.locked_until || '')}</td>
      <td>${x.viec_qua_han ? `<span class="tag warn">${x.viec_qua_han} quá hạn</span> ` : ''}${x.viec_mo ? `<small class="mut">${x.viec_mo} việc mở${x.han_gan && x.han_gan >= today ? ', hạn gần ' + dvn(x.han_gan) : ''}</small>` : '<span class="tag req">Xong</span>'}</td></tr>`).join('') || '<tr><td colspan="14" class="c mut">Chưa có doanh nghiệp</td></tr>'}
    ${rows.length ? tr([['Tổng cộng', '', 3], N(sum('doanh_thu')), N(sum('loi_nhuan')), N(sum('thue_gtgt')), N(sum('thue_tn')), N(sum('tien')), N(sum('phai_thu')), N(sum('phai_tra')), [sum('so_ct'), 'n'], ['', '', 3]], 'b') : ''}</table>
    <p class="mut">Thuế GTGT: DN khấu trừ = thuế đầu ra trừ thuế đầu vào được khấu trừ phát sinh trong kỳ (chưa trừ số còn được khấu trừ kỳ trước); DN trực tiếp, hộ kinh doanh = tỷ lệ % trên doanh thu. Thuế TNDN/TNCN là số tạm tính theo chế độ của DN.</p></div>`);
  bindPeriod(() => route());
  $('#s_st').onchange = e => { SQ.staff = e.target.value; route(); };
  $('#s_so').onchange = e => { SQ.sort = e.target.value; route(); };
  $$('[data-co]').forEach(a => a.onclick = async e => { e.preventDefault(); S.cid = +a.dataset.co; localStorage.setItem('cid', S.cid); await loadMeta(); location.hash = '#/'; route(); });
  $('#s_x').onclick = () => {
    const html = `<html><head><meta charset="utf-8"></head><body><h3>Tổng hợp các khách hàng từ ${dvn(Q.from)} đến ${dvn(Q.to)}</h3>${$('#s_t').outerHTML.replace(/<a [^>]*>|<\/a>/g, '')}</body></html>`;
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + html], { type: 'application/vnd.ms-excel' })); a.download = `TongHopKhachHang_${Q.from}_${Q.to}.xls`; a.click();
  };
});

// ---------------- Xuất hàng loạt sổ sách, BCTC (bàn giao khách, lưu trữ) ----------------
// File nén .zip không nén (STORE) tạo ngay trên trình duyệt
const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = u8 => { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = CRC_T[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function makeZip(files) {
  const enc = new TextEncoder(), parts = [], central = []; let off = 0;
  const d = new Date(), dt = ((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)) & 0xFFFF, dd = (((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xFFFF;
  for (const f of files) {
    const name = enc.encode(f.name), data = typeof f.data === 'string' ? enc.encode(f.data) : f.data, crc = crc32(data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true); h.setUint16(10, dt, true); h.setUint16(12, dd, true);
    h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
    parts.push(new Uint8Array(h.buffer), name, data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true); c.setUint16(12, dt, true); c.setUint16(14, dd, true);
    c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true); c.setUint32(42, off, true);
    central.push(new Uint8Array(c.buffer), name);
    off += 30 + name.length + data.length;
  }
  const csize = central.reduce((a, x) => a + x.length, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, csize, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...central, new Uint8Array(e.buffer)], { type: 'application/zip' });
}
const fileSafe = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').replace(/[^\w.-]+/g, '_').replace(/_+/g, '_').slice(0, 60);
const XLS_CSS = 'table{border-collapse:collapse}td,th{border:1px solid #999;padding:3px 5px;font-family:"Times New Roman";font-size:12pt}.n{text-align:right;mso-number-format:"#,##0"}.c{text-align:center}.b td{font-weight:bold}.print-head{display:flex;justify-content:space-between}.signs{display:grid;grid-template-columns:repeat(3,1fr);text-align:center;margin-top:20px}';
let XQ = { sel: null, books: 'req' };
on(/^\/xuatso$/, async () => {
  const cos = S.me.companies;
  if (!cos.length) return needCompany();
  if (!XQ.sel) XQ.sel = new Set([S.cid]);
  page('/xuatso', `<h1>Xuất hàng loạt sổ sách, báo cáo tài chính</h1>
    <p class="mut">Tạo một file nén (.zip) gồm toàn bộ sổ kế toán, BCTC của một hoặc nhiều doanh nghiệp trong kỳ, mỗi sổ là một file Excel; hoặc in tất cả (chọn máy in "Lưu thành PDF" để có file PDF). Dùng để bàn giao cho khách và lưu trữ tài liệu kế toán theo Điều 41 Luật Kế toán số 88/2015/QH13 và Nghị định 174/2016/NĐ-CP.</p>
    <div class="toolbar">${periodPicker()}<div><label>Sổ cần xuất</label><select id="x_b"><option value="req" ${XQ.books === 'req' ? 'selected' : ''}>Sổ, báo cáo bắt buộc</option><option value="all" ${XQ.books === 'all' ? 'selected' : ''}>Tất cả sổ, báo cáo</option></select></div></div>
    <div class="card"><h2 style="margin-top:0">Doanh nghiệp (${cos.length})</h2><label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="x_all" ${XQ.sel.size === cos.length ? 'checked' : ''}> Chọn tất cả</label>
    <div style="columns:3;margin-top:8px">${cos.map(c => `<label style="display:flex;gap:6px;align-items:center;break-inside:avoid"><input type="checkbox" data-xc="${c.id}" ${XQ.sel.has(c.id) ? 'checked' : ''}> ${esc(c.name)} <small class="mut">(${c.regime})</small></label>`).join('')}</div>
    <div class="row" style="gap:8px;margin-top:12px"><button class="pri" id="x_zip">Tải file nén Excel (.zip)</button><button id="x_prn">In / lưu PDF tất cả</button></div><div id="x_st" class="mut" style="margin-top:8px"></div></div>
    <div id="x_out"></div>`);
  bindPeriod(() => route());
  $('#x_b').onchange = e => { XQ.books = e.target.value; };
  $$('[data-xc]').forEach(x => x.onchange = () => { x.checked ? XQ.sel.add(+x.dataset.xc) : XQ.sel.delete(+x.dataset.xc); });
  $('#x_all').onchange = e => { XQ.sel = new Set(e.target.checked ? cos.map(c => c.id) : []); route(); };
  // Lấy toàn bộ sổ của các DN đã chọn: [{company, book, html}]
  const collect = async () => {
    const ids = cos.filter(c => XQ.sel.has(c.id)).map(c => c.id);
    if (!ids.length) throw new Error('Chọn ít nhất một doanh nghiệp');
    const keepCid = S.cid, keepMeta = S.meta, out = [];
    try {
      for (const [ci, id] of ids.entries()) {
        S.cid = id; S.meta = await api('GET', C('/meta'));
        const co = S.meta.company, books = S.meta.books.filter(b => XQ.books === 'all' || b.required);
        for (const [bi, b] of books.entries()) {
          $('#x_st').textContent = `Đang lập ${co.name} (${ci + 1}/${ids.length}): ${b.name} (${bi + 1}/${books.length})...`;
          try {
            if (b.key === 'SOCAI') {
              const cd = (await api('GET', C(`/reports/CDTK?from=${Q.from}&to=${Q.to}`))).data;
              const accs = (cd.rows || cd).filter(x => x.code && !/^0/.test(x.code) && (x.dk_no || x.dk_co || x.ps_no || x.ps_co) && !S.meta.accounts.some(a => a.parent === x.code)).map(x => x.code);
              let html = '';
              for (const a of accs) { const r = await api('GET', C(`/reports/SOCAI?from=${Q.from}&to=${Q.to}&account=${a}`)); html += rptInner('SOCAI', { ...b, name: b.name + ' – TK ' + a }, r.data, null, co, Q.from, Q.to) + '<br style="page-break-after:always">'; }
              out.push({ co, b, html });
              continue;
            }
            const r = await api('GET', C(`/reports/${b.key}?from=${Q.from}&to=${Q.to}`));
            let prev = null;
            if (b.key.startsWith('B01')) { const d = new Date(Q.from + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - 1); prev = (await api('GET', C(`/reports/${b.key}?to=${d.toISOString().slice(0, 10)}&from=1900-01-01`))).data; }
            out.push({ co, b, html: rptInner(b.key, b, r.data, prev, co, Q.from, Q.to) });
          } catch (e) { out.push({ co, b, html: `<p>Lỗi lập ${esc(b.name)}: ${esc(e.message)}</p>` }); }
        }
      }
    } finally { S.cid = keepCid; S.meta = keepMeta; }
    return out;
  };
  const busy = on => { $('#x_zip').disabled = $('#x_prn').disabled = on; };
  $('#x_zip').onclick = async () => {
    busy(true);
    try {
      const list = await collect(), files = [];
      for (const [i, x] of list.entries()) {
        const dir = `${fileSafe(x.co.tax_code || x.co.id)}_${fileSafe(x.co.name)}`;
        files.push({ name: `${dir}/${String(i + 1).padStart(2, '0')}_${fileSafe(x.b.name.split(' ')[0])}_${fileSafe(x.b.key)}.xls`, data: '﻿' + `<html><head><meta charset="utf-8"><style>${XLS_CSS}</style></head><body>${x.html}</body></html>` });
      }
      const a = document.createElement('a'); a.href = URL.createObjectURL(makeZip(files)); a.download = `SoSach_BCTC_${Q.from}_${Q.to}.zip`; a.click();
      $('#x_st').textContent = `Đã tạo ${files.length} file sổ, báo cáo của ${XQ.sel.size} doanh nghiệp.`;
    } catch (e) { toast(e.message, true); $('#x_st').textContent = ''; }
    busy(false);
  };
  $('#x_prn').onclick = async () => {
    busy(true);
    try {
      const list = await collect();
      $('#x_out').innerHTML = list.map(x => `<div class="card xso" style="page-break-after:always;break-after:page">${x.html}</div>`).join('');
      $('#x_st').textContent = `Đã lập ${list.length} sổ, báo cáo. Đang mở hộp thoại in...`;
      setTimeout(() => window.print(), 300);
    } catch (e) { toast(e.message, true); }
    busy(false);
  };
});

// ---------------- Hợp đồng dịch vụ, phí dịch vụ ATA ----------------
let HQ = { tab: 'hd', ym: new Date().toISOString().slice(0, 7), bstatus: 'open' };
on(/^\/hopdong$/, async () => {
  if (!S.me.user.is_admin) { location.hash = '#/'; return; }
  const CYC = { M: 'Tháng', Q: 'Quý', Y: 'Năm' };
  const tabs = `<div class="tabs">${[['hd', 'Hợp đồng'], ['phi', 'Phí phải thu']].map(([k, n]) => `<a href="#" data-tab="${k}" class="${HQ.tab === k ? 'on' : ''}">${n}</a>`).join('')}</div>`;
  if (HQ.tab === 'hd') {
    const ks = await api('GET', '/fees/contracts');
    const exp = ks.filter(k => k.active && (k.expired || k.expiring)), over = ks.filter(k => k.active && k.over_volume);
    page('/hopdong', `<h1>Hợp đồng dịch vụ, phí dịch vụ</h1>${tabs}
      ${exp.length ? `<div class="card"><b style="color:var(--err)">Hợp đồng hết hạn hoặc sắp hết hạn trong 30 ngày (${exp.length})</b><ul>${exp.map(k => `<li>${esc(k.company_name)} – HĐ ${esc(k.number || '')}: ${k.expired ? `đã hết hạn ${-k.days_left} ngày` : `còn ${k.days_left} ngày`} (${dvn(k.end_date)})</li>`).join('')}</ul></div>` : ''}
      ${over.length ? `<div class="card"><b>Khách có khối lượng chứng từ vượt mức trong hợp đồng (${over.length})</b> – cân nhắc điều chỉnh phí:<ul>${over.map(k => `<li>${esc(k.company_name)}: bình quân ${k.avg_vouchers} CT/tháng, hợp đồng ${k.max_vouchers} CT/tháng; phí hiện ${fmt0(k.fee)}/${CYC[k.cycle].toLowerCase()}, gợi ý ${fmt0(k.suggest_fee)}</li>`).join('')}</ul></div>` : ''}
      <div class="toolbar"><span style="flex:1"></span><button class="pri" id="k_add">+ Thêm hợp đồng</button></div><div class="card" id="k_form" style="display:none"></div>
      <div class="card" style="overflow-x:auto"><table><tr><th>Khách hàng</th><th>Số HĐ</th><th>Hiệu lực</th><th>Dịch vụ</th><th class="n">Phí</th><th>Kỳ thu</th><th class="n">CT/tháng (HĐ)</th><th class="n">CT/tháng thực tế</th><th class="n">Phí / CT</th><th class="n">Còn nợ phí</th><th>Phụ trách</th><th></th></tr>
      ${ks.map(k => `<tr${k.active ? '' : ' style="opacity:.55"'}><td>${esc(k.company_name)}<br><small class="mut">${esc(k.tax_code || '')}</small></td><td>${esc(k.number || '')}</td>
        <td style="white-space:nowrap">${dvn(k.start_date)} – ${k.end_date ? dvn(k.end_date) : 'không thời hạn'}${k.expired ? ' <span class="tag warn">Hết hạn</span>' : k.expiring ? ` <span class="tag warn">còn ${k.days_left} ngày</span>` : ''}${k.active ? '' : ' <span class="tag">Đã thanh lý</span>'}</td>
        <td>${esc(k.services || '')}</td><td class="n">${fmt(k.fee)}${k.vat_rate ? `<br><small class="mut">+VAT ${k.vat_rate}%</small>` : ''}</td><td>${CYC[k.cycle]}</td><td class="n">${k.max_vouchers ?? ''}</td>
        <td class="n">${k.avg_vouchers}${k.over_volume ? ' <span class="tag warn">vượt</span>' : ''}<br><small class="mut">cao nhất ${k.max_month_vouchers}</small></td><td class="n">${k.fee_per_voucher ? fmt(k.fee_per_voucher) : ''}</td>
        <td class="n">${k.owed ? fmt(k.owed) : ''}${k.overdue ? `<br><span class="tag warn">quá hạn ${fmt0(k.overdue)}</span>` : ''}</td><td>${esc(k.staff_name || k.staff_user || '')}</td><td><button data-k="${k.id}">Sửa</button></td></tr>`).join('') || '<tr><td colspan="12" class="c mut">Chưa có hợp đồng. Bấm "Thêm hợp đồng".</td></tr>'}</table>
      <p class="mut">"CT/tháng thực tế" là số chứng từ bình quân mỗi tháng trong 12 tháng gần nhất (hoặc từ ngày bắt đầu hợp đồng) (không tính bút toán khấu hao, kết chuyển tự động). "Phí / CT" = phí quy ra tháng chia số chứng từ bình quân.</p></div>`);
    const form = k => {
      const el = $('#k_form'); el.style.display = '';
      el.innerHTML = `<h2 style="margin-top:0">${k.id ? 'Sửa hợp đồng' : 'Thêm hợp đồng'}</h2>
        <div class="row"><div class="w2"><label>Khách hàng (doanh nghiệp)</label><select id="k_c">${opts(S.me.companies, 'id', c => `${c.name}${c.tax_code ? ' – ' + c.tax_code : ''}`, k.company_id, '— Chọn —')}</select></div><div><label>Số hợp đồng</label><input id="k_no" value="${esc(k.number || '')}"></div><div><label>Ngày ký</label><input type="date" id="k_sd" value="${k.sign_date || ''}"></div></div>
        <div class="row" style="margin-top:8px"><div><label>Bắt đầu</label><input type="date" id="k_st" value="${k.start_date || ''}"></div><div><label>Hết hạn (bỏ trống nếu không thời hạn)</label><input type="date" id="k_en" value="${k.end_date || ''}"></div><div class="w2"><label>Dịch vụ</label><input id="k_sv" value="${esc(k.services || 'Kế toán trọn gói, kê khai thuế')}"></div></div>
        <div class="row" style="margin-top:8px"><div><label>Phí dịch vụ (chưa VAT)</label><input id="k_fee" value="${k.fee ? fmt0(k.fee) : ''}"></div><div><label>Kỳ thu phí</label><select id="k_cy">${Object.entries(CYC).map(([a, b]) => `<option value="${a}" ${k.cycle === a ? 'selected' : ''}>${b}</option>`).join('')}</select></div><div class="sm"><label>Thuế GTGT %</label><input id="k_vat" value="${k.vat_rate ?? 0}"></div><div class="sm"><label>Hạn thanh toán (ngày)</label><input id="k_pd" value="${k.pay_days ?? 10}"></div><div class="sm"><label>Số CT/tháng theo phí</label><input id="k_mx" value="${k.max_vouchers ?? ''}"></div></div>
        <div class="row" style="margin-top:8px"><div class="w2"><label>Người liên hệ của khách</label><input id="k_ct" value="${esc(k.contact || '')}"></div><div class="w2"><label>Ghi chú</label><input id="k_nt" value="${esc(k.note || '')}"></div><div class="sm"><label>Còn hiệu lực</label><input type="checkbox" id="k_ac" ${k.active === 0 ? '' : 'checked'}></div></div>
        <div class="row" style="gap:8px;margin-top:10px"><button class="pri" id="k_sv2">Lưu</button>${k.id ? '<button class="danger" id="k_del">Xóa</button>' : ''}<button id="k_x">Đóng</button></div>${k.id ? '<div id="k_att" style="margin-top:14px"></div>' : ''}`;
      $('#k_x').onclick = () => { el.style.display = 'none'; };
      $('#k_sv2').onclick = async () => {
        const b = { company_id: $('#k_c').value, number: $('#k_no').value, sign_date: $('#k_sd').value, start_date: $('#k_st').value, end_date: $('#k_en').value, services: $('#k_sv').value, fee: num($('#k_fee').value), cycle: $('#k_cy').value, vat_rate: $('#k_vat').value, pay_days: $('#k_pd').value, max_vouchers: $('#k_mx').value, contact: $('#k_ct').value, note: $('#k_nt').value, active: $('#k_ac').checked };
        try { await api(k.id ? 'PUT' : 'POST', '/fees/contracts' + (k.id ? '/' + k.id : ''), b); toast('Đã lưu hợp đồng'); S.me = await api('GET', '/me'); route(); } catch (e) { toast(e.message, true); }
      };
      if ($('#k_del')) $('#k_del').onclick = async () => { if (!confirm('Xóa hợp đồng và các khoản phí của hợp đồng này?')) return; try { await api('DELETE', '/fees/contracts/' + k.id); route(); } catch (e) { toast(e.message, true); } };
      if (k.id) attachBox($('#k_att'), { ref_type: 'contract', ref_id: k.id, _cid: k.company_id });
      el.scrollIntoView();
    };
    $('#k_add').onclick = () => form({ start_date: new Date().toISOString().slice(0, 10), cycle: 'M', company_id: S.cid });
    $$('[data-k]').forEach(b => b.onclick = () => form(ks.find(k => k.id === +b.dataset.k)));
  } else {
    const bs = await api('GET', '/fees/bills?' + new URLSearchParams(HQ.bstatus === 'open' ? { status: 'open' } : {}));
    const today = new Date().toISOString().slice(0, 10), owe = x => x.amount + x.vat - x.paid;
    page('/hopdong', `<h1>Hợp đồng dịch vụ, phí dịch vụ</h1>${tabs}
      <div class="toolbar"><div><label>Lập phí phải thu cho tháng</label><input type="month" id="b_ym" value="${HQ.ym}"></div><button class="pri" id="b_gen">Lập phí</button>
      <div><label>Hiển thị</label><select id="b_st"><option value="open" ${HQ.bstatus === 'open' ? 'selected' : ''}>Còn nợ</option><option value="all" ${HQ.bstatus === 'all' ? 'selected' : ''}>Tất cả</option></select></div></div>
      <p class="mut">"Lập phí" tạo khoản phí của kỳ cho mọi hợp đồng còn hiệu lực (phí quý lập vào tháng đầu quý, phí năm vào tháng 1). Bấm lại không tạo trùng.</p>
      <div class="card" style="overflow-x:auto"><table><tr><th>Khách hàng</th><th>Kỳ</th><th>Ngày lập</th><th>Hạn TT</th><th class="n">Phí</th><th class="n">VAT</th><th class="n">Đã thu</th><th class="n">Còn nợ</th><th>Số HĐ GTGT</th><th>Ngày thu</th><th></th></tr>
      ${bs.map(x => `<tr><td>${esc(x.company_name)}</td><td>${esc(x.period)}</td><td class="c">${dvn(x.issue_date)}</td><td class="c">${dvn(x.due_date)}${owe(x) > 0.5 && x.due_date < today ? ' <span class="tag warn">quá hạn</span>' : ''}</td>
        <td class="n">${fmt(x.amount)}</td><td class="n">${fmt(x.vat)}</td><td class="n">${fmt(x.paid)}</td><td class="n"><b>${fmt(owe(x))}</b></td><td><input data-bi="${x.id}" value="${esc(x.invoice_no || '')}" style="width:90px"></td><td class="c">${dvn(x.paid_date || '')}</td>
        <td style="white-space:nowrap">${owe(x) > 0.5 ? `<button data-bp="${x.id}">Đã thu đủ</button>` : ''} <button class="danger" data-bd="${x.id}">Xóa</button></td></tr>`).join('') || '<tr><td colspan="11" class="c mut">Không có khoản phí</td></tr>'}
      ${bs.length ? tr([['Cộng', '', 4], N(bs.reduce((s, x) => s + x.amount, 0)), N(bs.reduce((s, x) => s + x.vat, 0)), N(bs.reduce((s, x) => s + x.paid, 0)), N(bs.reduce((s, x) => s + owe(x), 0)), ['', '', 3]], 'b') : ''}</table></div>`);
    $('#b_ym').onchange = e => { HQ.ym = e.target.value; };
    $('#b_st').onchange = e => { HQ.bstatus = e.target.value; route(); };
    $('#b_gen').onclick = async () => { try { const r = await api('POST', '/fees/generate', { ym: $('#b_ym').value }); toast(`Đã lập ${r.created} khoản phí`); route(); } catch (e) { toast(e.message, true); } };
    $$('[data-bp]').forEach(b => b.onclick = async () => { const x = bs.find(y => y.id === +b.dataset.bp); try { await api('PUT', '/fees/bills/' + x.id, { paid: x.amount + x.vat }); S.me = await api('GET', '/me'); route(); } catch (e) { toast(e.message, true); } });
    $$('[data-bi]').forEach(i => i.onchange = async () => { try { await api('PUT', '/fees/bills/' + i.dataset.bi, { invoice_no: i.value }); toast('Đã lưu số hóa đơn'); } catch (e) { toast(e.message, true); } });
    $$('[data-bd]').forEach(b => b.onclick = async () => { if (!confirm('Xóa khoản phí này?')) return; try { await api('DELETE', '/fees/bills/' + b.dataset.bd); route(); } catch (e) { toast(e.message, true); } });
  }
  $$('[data-tab]').forEach(a => a.onclick = e => { e.preventDefault(); HQ.tab = a.dataset.tab; route(); });
});

// ---------------- Rà soát sai sót ----------------
on(/^\/ruasoat$/, async () => {
  if (needCompany()) return;
  const d = await api('GET', C(`/checks?from=${Q.from}&to=${Q.to}`));
  const LV = { error: ['Lỗi cần sửa', 'warn'], warn: ['Cảnh báo', ''], info: ['Lưu ý', ''] };
  page('/ruasoat', `<h1>Rà soát sai sót</h1><p class="mut">Chạy trước khi khóa sổ, lập tờ khai thuế, BCTC. Bấm vào từng dòng để mở chứng từ hoặc sổ liên quan.</p>
    <div class="toolbar">${periodPicker()}<button id="ref" class="pri">Rà soát</button></div>
    ${d.checks.length ? '' : '<div class="card"><span class="tag req">Không phát hiện sai sót</span> trong kỳ đã chọn.</div>'}
    ${d.checks.map(c => `<div class="card"><h2 style="margin-top:0"><span class="tag ${LV[c.level][1]}">${LV[c.level][0]}</span> ${esc(c.title)} (${c.count})</h2><p class="mut">${esc(c.law)}</p>
      <ul class="chk">${c.items.map(x => `<li>${x.voucher_id ? `<a href="#/voucher/${x.voucher_id}">${esc(x.text)}</a>` : x.report ? `<a href="#/report/${x.report}">${esc(x.text)}</a>` : x.page ? `<a href="#/${x.page}">${esc(x.text)}</a>` : esc(x.text)}</li>`).join('')}</ul>${c.count > c.items.length ? `<p class="mut">… và ${c.count - c.items.length} dòng khác</p>` : ''}</div>`).join('')}`);
  bindPeriod(() => route());
});

// ---------------- Công việc, hạn nộp hồ sơ ----------------
let TQ = { assignee: null, status: 'open', company_id: '', range: '45' };
const TS_CLASS = { todo: '', doing: 'blue', waiting: 'amber', review: 'violet', done: 'green', skip: 'grey' };
on(/^\/congviec$/, async () => {
  if (TQ.assignee === null) TQ.assignee = S.me.user.is_admin ? '' : 'me';
  const today = new Date().toISOString().slice(0, 10), addD = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  const q = new URLSearchParams({ status: TQ.status, assignee: TQ.assignee, company_id: TQ.company_id, ...(TQ.range ? { to: addD(+TQ.range) } : {}), ...(TQ.status === 'done' ? { from: addD(-90) } : {}) });
  const d = await api('GET', '/tasks?' + q);
  S.me.tasks = await api('GET', '/me').then(x => x.tasks).catch(() => S.me.tasks);
  const uname = u => u ? (u.full_name || u.username) : '';
  const late = t => !['done', 'skip'].includes(t.status) && t.due_date < d.today;
  const soon = t => !['done', 'skip'].includes(t.status) && !late(t) && t.due_date <= addD(7);
  const mgrOf = cid => d.companies.find(c => c.id === cid)?.role === 'quanly';
  const canEdit = cid => ['quanly', 'ketoan'].includes(d.companies.find(c => c.id === cid)?.role);
  const days = t => Math.round((Date.parse(t.due_date) - Date.parse(d.today)) / 864e5);
  page('/congviec', `<h1>Công việc, hạn nộp hồ sơ</h1>
    <p class="mut">Phần mềm tự lập lịch tờ khai GTGT, TNCN (theo kỳ khai cài ở Thông tin DN), BCTC và quyết toán năm. Hạn nộp theo Điều 10 Nghị định 252/2026/NĐ-CP; hạn trùng thứ Bảy, Chủ nhật, lễ 1/1, 30/4, 1/5, 2/9 được lùi sang ngày làm việc kế tiếp. Nghỉ Tết Âm lịch, nghỉ bù: quản lý sửa hạn trực tiếp.</p>
    <div class="card"><h2 style="margin-top:0">Tổng hợp theo nhân viên (việc chưa xong, hạn trong 45 ngày)</h2><table><tr><th>Nhân viên</th><th class="n">Quá hạn</th><th class="n">Đến hạn 7 ngày</th><th class="n">Chờ KH gửi chứng từ</th><th class="n">Chờ kiểm tra</th><th class="n">Tổng chưa xong</th></tr>
    ${d.summary.map(x => `<tr class="click" data-sum="${x.assignee_id ?? 'none'}"><td>${x.assignee_id ? esc(uname(x)) : '<i class="mut">Chưa giao</i>'}</td><td class="n">${x.overdue ? `<span class="tag warn">${x.overdue}</span>` : ''}</td><td class="n">${x.soon || ''}</td><td class="n">${x.waiting || ''}</td><td class="n">${x.review || ''}</td><td class="n">${x.open}</td></tr>`).join('') || '<tr><td colspan="6" class="mut c">Không có việc dở dang</td></tr>'}</table></div>
    <div class="toolbar">
      <div><label>Người thực hiện</label><select id="t_as"><option value="me" ${TQ.assignee === 'me' ? 'selected' : ''}>Việc của tôi</option><option value="" ${TQ.assignee === '' ? 'selected' : ''}>Tất cả</option><option value="none" ${TQ.assignee === 'none' ? 'selected' : ''}>Chưa giao</option>${d.users.map(u => `<option value="${u.id}" ${String(TQ.assignee) === String(u.id) ? 'selected' : ''}>${esc(uname(u))}</option>`).join('')}</select></div>
      <div><label>Trạng thái</label><select id="t_st"><option value="open">Chưa xong</option><option value="">Tất cả</option>${Object.entries(d.statuses).map(([k, n]) => `<option value="${k}" ${TQ.status === k ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
      <div><label>Hạn đến</label><select id="t_rg">${[['7', '7 ngày tới'], ['45', '45 ngày tới'], ['120', '4 tháng tới'], ['', 'Tất cả']].map(([k, n]) => `<option value="${k}" ${TQ.range === k ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
      <div class="w2" style="min-width:220px"><label>Khách hàng</label><select id="t_co">${opts(d.companies, 'id', c => c.name + (c.tax_code ? ' – ' + c.tax_code : ''), TQ.company_id, 'Tất cả khách hàng')}</select></div>
      <span style="flex:1"></span>${d.companies.some(c => canEdit(c.id)) ? '<button class="pri" id="t_new">+ Thêm việc</button>' : ''}</div>
    <div class="card" id="t_add" style="display:none"><div class="row"><div class="w2"><label>Khách hàng</label><select id="n_co">${opts(d.companies.filter(c => canEdit(c.id)), 'id', 'name', TQ.company_id)}</select></div><div class="w2"><label>Tên công việc</label><input id="n_ti" placeholder="Ví dụ: Nộp hồ sơ thay đổi ĐKKD, đối chiếu công nợ..."></div><div class="sm" style="flex-basis:150px"><label>Hạn</label><input type="date" id="n_du" value="${addD(7)}"></div><div><label>Người thực hiện</label><select id="n_as">${opts(d.users, 'id', uname, '', 'Nhân viên phụ trách DN')}</select></div><button class="pri" id="n_ok">Lưu</button></div></div>
    <div class="card"><table class="tasks"><tr><th>Hạn</th><th>Khách hàng</th><th>Công việc</th><th>Người thực hiện</th><th>Trạng thái</th><th>Ghi chú</th></tr>
    ${d.tasks.map(t => `<tr data-t="${t.id}" class="${late(t) ? 'late' : soon(t) ? 'soon' : ''}">
      <td class="c" style="white-space:nowrap">${mgrOf(t.company_id) ? `<input type="date" data-f="due_date" value="${t.due_date}" style="width:140px">` : dvn(t.due_date)}<br><small class="mut">${['done', 'skip'].includes(t.status) ? (t.done_at ? 'Xong ' + dvn(t.done_at) : '') : late(t) ? `<b style="color:var(--err)">Quá hạn ${-days(t)} ngày</b>` : days(t) === 0 ? '<b>Hạn hôm nay</b>' : `Còn ${days(t)} ngày`}</small></td>
      <td><a href="#" data-go="${t.company_id}">${esc(t.company_name)}</a>${t.tax_code ? `<br><small class="mut">${esc(t.tax_code)}</small>` : ''}</td>
      <td>${esc(t.title)}${t.kind === 'KHAC' && (mgrOf(t.company_id) || t.updated_by === S.me.user.id) ? ` <button data-del title="Xóa việc" style="padding:0 6px">×</button>` : ''}${t.reviewer_name && t.status === 'review' ? `<br><small class="mut">Người kiểm tra: ${esc(t.reviewer_name)}</small>` : ''}</td>
      <td>${mgrOf(t.company_id) ? `<select data-f="assignee_id">${opts(d.users, 'id', uname, t.assignee_id, '— Chưa giao —')}</select>` : esc(t.assignee_name || t.assignee_username || '')}</td>
      <td>${canEdit(t.company_id) ? `<select data-f="status" class="st ${TS_CLASS[t.status]}">${Object.entries(d.statuses).map(([k, n]) => `<option value="${k}" ${t.status === k ? 'selected' : ''}>${n}</option>`).join('')}</select>` : `<span class="tag">${d.statuses[t.status]}</span>`}${t.done_by_name && ['done', 'skip'].includes(t.status) ? `<br><small class="mut">${esc(t.done_by_name)}</small>` : ''}</td>
      <td>${canEdit(t.company_id) ? `<input data-f="note" value="${esc(t.note || '')}" placeholder="Ghi chú, vướng mắc...">` : esc(t.note || '')}</td></tr>`).join('') || '<tr><td colspan="6" class="mut c">Không có công việc phù hợp bộ lọc</td></tr>'}</table></div>`);
  const reload = () => route();
  $('#t_as').onchange = e => { TQ.assignee = e.target.value; reload(); };
  $('#t_st').onchange = e => { TQ.status = e.target.value; reload(); };
  $('#t_st').value = TQ.status;
  $('#t_rg').onchange = e => { TQ.range = e.target.value; reload(); };
  $('#t_co').onchange = e => { TQ.company_id = e.target.value; reload(); };
  $$('[data-sum]').forEach(r => r.onclick = () => { TQ.assignee = r.dataset.sum === 'none' ? 'none' : (r.dataset.sum === String(S.me.user.id) ? 'me' : r.dataset.sum); TQ.status = 'open'; reload(); });
  $$('[data-go]').forEach(a => a.onclick = async e => { e.preventDefault(); S.cid = +a.dataset.go; localStorage.setItem('cid', S.cid); await loadMeta(); location.hash = '#/'; });
  if ($('#t_new')) $('#t_new').onclick = () => { $('#t_add').style.display = ''; $('#n_ti').focus(); };
  if ($('#n_ok')) $('#n_ok').onclick = async () => { try { await api('POST', '/tasks', { company_id: $('#n_co').value, title: $('#n_ti').value, due_date: $('#n_du').value, assignee_id: $('#n_as').value }); toast('Đã thêm việc'); reload(); } catch (e) { toast(e.message, true); } };
  $$('tr[data-t]').forEach(row => {
    const id = row.dataset.t;
    $$('[data-f]', row).forEach(el => el.onchange = async () => {
      try { await api('PUT', '/tasks/' + id, { [el.dataset.f]: el.value }); toast('Đã cập nhật'); if (el.dataset.f !== 'note') reload(); } catch (e) { toast(e.message, true); reload(); }
    });
    const del = $('[data-del]', row);
    if (del) del.onclick = async () => { if (!confirm('Xóa việc này?')) return; try { await api('DELETE', '/tasks/' + id); reload(); } catch (e) { toast(e.message, true); } };
  });
});

function companyForm(c, users) {
  const regs = S.me.regimes;
  return `<div class="row"><div class="w2"><label>Tên doanh nghiệp</label><input id="c_name" value="${esc(c.name)}"></div><div><label>Mã số thuế</label><input id="c_tax_code" value="${esc(c.tax_code)}"></div></div>
  <div class="row" style="margin-top:8px"><div class="w2"><label>Địa chỉ</label><input id="c_address" value="${esc(c.address)}"></div><div><label>Người đại diện theo pháp luật</label><input id="c_legal_rep" value="${esc(c.legal_rep)}"></div><div><label>Kế toán trưởng / người phụ trách kế toán</label><input id="c_chief_accountant" value="${esc(c.chief_accountant)}"></div></div>
  <div class="row" style="margin-top:8px"><div class="w2"><label>Chế độ kế toán</label><select id="c_regime">${Object.entries(regs).map(([k, r]) => `<option value="${k}" ${k === (c.regime || 'TT58') ? 'selected' : ''} ${r.ready ? '' : 'disabled'}>${esc(r.name)}${r.ready ? '' : ' (đang phát triển)'}</option>`).join('')}</select></div>
  <div class="w2" id="g58"><label>Nhóm theo phương pháp tính thuế (TT58)</label><select id="c_tt58_group">${[1, 2, 3, 4].map(g => `<option value="${g}" ${+c.tt58_group === g ? 'selected' : ''}>${TT58G[g]}</option>`).join('')}</select></div>
  <div class="w2" id="ghkd"><label>Nhóm hộ kinh doanh (TT 152/2025/TT-BTC)</label><select id="c_hkd_group">${[1, 2, 3].map(g => `<option value="${g}" ${+(c.regime === 'HKD' ? c.tt58_group : 2) === g ? 'selected' : ''}>${HKDG[g]}</option>`).join('')}</select></div>
  <div id="g133"><label>Phương pháp tính thuế GTGT</label><select id="c_vat_method"><option value="KT">Khấu trừ</option><option value="TT" ${c.vat_method === 'TT' ? 'selected' : ''}>Trực tiếp</option></select></div>
  <div class="sm"><label id="l_cit">Thuế suất TNDN (%)</label><input id="c_cit_rate" value="${c.cit_rate ?? 15}"></div><div class="sm" style="flex-basis:150px"><label>Ngày bắt đầu hạch toán</label><input type="date" id="c_start_date" value="${c.start_date || year + 1 + '-01-01'}"></div></div>
  <div class="row" style="margin-top:8px"><div><label>Kỳ khai thuế GTGT</label><select id="c_vat_period">${[['M', 'Theo tháng'], ['Q', 'Theo quý'], ['', 'Không kê khai']].map(([k, n]) => `<option value="${k}" ${(c.vat_period ?? 'Q') === k ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
  <div><label>Kỳ khai thuế TNCN (khấu trừ)</label><select id="c_pit_period">${[['', 'Không phát sinh'], ['M', 'Theo tháng'], ['Q', 'Theo quý']].map(([k, n]) => `<option value="${k}" ${(c.pit_period ?? '') === k ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
  <div><label>Quyết toán, BCTC năm</label><select id="c_annual_tasks"><option value="1">Có</option><option value="0" ${c.annual_tasks === 0 ? 'selected' : ''}>Không theo dõi</option></select></div>
  <div class="sm"><label title="Dùng tính hạn thanh toán khi hóa đơn không ghi hạn và đối tượng không khai số ngày nợ">Số ngày nợ mặc định</label><input id="c_pay_days" type="number" min="0" value="${c.pay_days ?? 30}"></div>
  ${users ? `<div><label>Nhân viên phụ trách</label><select id="c_staff_id">${opts(users, 'id', u => u.full_name || u.username, c.staff_id, '— Chưa giao —')}</select></div>
  <div><label>Người kiểm tra</label><select id="c_reviewer_id">${opts(users, 'id', u => u.full_name || u.username, c.reviewer_id, '— Không —')}</select></div>` : ''}</div>
  <p class="mut">Kỳ khai, nhân viên phụ trách dùng để tự lập lịch hạn nộp ở mục <a href="#/congviec">Công việc, hạn nộp</a>.</p>
  <p class="mut">Hộ kinh doanh: doanh thu năm đến 500 triệu đồng không chịu thuế GTGT, không nộp TNCN; trên 500 triệu đến 3 tỷ đồng được chọn nộp TNCN theo tỷ lệ % doanh thu (phần vượt 500 triệu) hoặc trên thu nhập, thuế suất 15% (Luật Thuế TNCN số 109/2025/QH15, áp dụng từ kỳ tính thuế 2026). Sổ kế toán theo Thông tư 152/2025/TT-BTC (hiệu lực 01/01/2026, thay TT 88/2021/TT-BTC).</p>
  <p class="mut">Thuế suất TNDN: 15% với DN tổng doanh thu năm không quá 3 tỷ đồng, 17% với DN từ trên 3 tỷ đến 50 tỷ đồng, 20% các trường hợp khác (Điều 10 Luật Thuế TNDN số 67/2025/QH15).</p>`;
}
const readCompany = () => { const o = Object.fromEntries(['name', 'tax_code', 'address', 'legal_rep', 'chief_accountant', 'regime', 'tt58_group', 'vat_method', 'cit_rate', 'start_date', 'vat_period', 'pit_period', 'annual_tasks', 'pay_days', 'staff_id', 'reviewer_id'].filter(f => $('#c_' + f)).map(f => [f, $('#c_' + f).value])); if (o.regime === 'HKD') o.tt58_group = $('#c_hkd_group').value; return o; };
const HKDG = ['', 'Nhóm 1: doanh thu năm ≤ 500 triệu – không chịu GTGT, không nộp TNCN (sổ S1a-HKD)', 'Nhóm 2: GTGT và TNCN theo tỷ lệ % doanh thu (sổ S2a-HKD)', 'Nhóm 3: GTGT theo tỷ lệ %, TNCN trên thu nhập tính thuế (sổ S2b–S2e-HKD)'];
const toggleRegime = () => { const r = $('#c_regime').value, t = r === 'TT58', h = r === 'HKD'; $('#g58').style.display = t ? '' : 'none'; $('#ghkd').style.display = h ? '' : 'none'; $('#g133').style.display = t || h ? 'none' : ''; $('#l_cit').textContent = h ? 'Thuế suất TNCN trên thu nhập (%) – nhóm 3' : 'Thuế suất TNDN (%)'; };
on(/^\/settings$/, async () => {
  if (needCompany()) return;
  const c = S.meta.company, mgr = S.meta.role === 'quanly';
  const members = mgr ? await api('GET', C('/members')) : null;
  page('/settings', `<h1>Thông tin doanh nghiệp</h1><div class="card">${companyForm(c, members)}${mgr ? '<button class="pri" id="sv" style="margin-top:10px">Lưu thông tin</button>' : ''}</div>
    <h2>Khóa sổ kế toán</h2><div class="card"><p class="mut">Sau khi khóa sổ, không ai được thêm, sửa, xóa chứng từ có ngày từ ngày khóa trở về trước. Nên chạy <a href="#/ruasoat">Rà soát sai sót</a> trước khi khóa sổ.</p><div class="row"><div class="sm" style="flex-basis:160px"><label>Khóa sổ đến ngày</label><input type="date" id="lk" value="${c.locked_until || ''}"></div>${mgr ? '<button id="lks">Cập nhật khóa sổ</button>' : ''}</div></div>
    ${!isTT58() && mgr ? `<h2>Kết chuyển cuối kỳ</h2><div class="card"><p class="mut">Tạo chứng từ nghiệp vụ khác: khấu trừ thuế GTGT, kết chuyển doanh thu, chi phí sang TK 911 và lãi/lỗ sang TK 4212 cho kỳ đang chọn (${dvn(Q.from)} – ${dvn(Q.to)}).</p><button id="kc">Tạo bút toán kết chuyển</button></div>` : ''}
    ${mgr ? '<h2>Nhật ký thao tác</h2><div class="card" id="aud"></div>' : ''}`);
  toggleRegime(); $('#c_regime').onchange = toggleRegime;
  if ($('#sv')) $('#sv').onclick = async () => { try { await api('PUT', C('/settings'), readCompany()); toast('Đã lưu'); S.me = await api('GET', '/me'); await loadMeta(); route(); } catch (e) { toast(e.message, true); } };
  if ($('#lks')) $('#lks').onclick = async () => { try { await api('PUT', C('/lock'), { locked_until: $('#lk').value }); await loadMeta(); toast('Đã cập nhật khóa sổ'); route(); } catch (e) { toast(e.message, true); } };
  if ($('#kc')) $('#kc').onclick = async () => { if (!confirm('Tạo bút toán kết chuyển cho kỳ ' + dvn(Q.from) + ' – ' + dvn(Q.to) + '?')) return; try { const r = await api('POST', C('/closing'), Q); location.hash = '#/voucher/' + r.id; } catch (e) { toast(e.message, true); } };
  if ($('#aud')) { const a = await api('GET', C('/audit')); $('#aud').innerHTML = `<table><tr><th>Thời gian</th><th>Người dùng</th><th>Thao tác</th><th>Nội dung</th><th>IP</th></tr>${a.map(x => tr([esc(localTime(x.at)), esc(x.username), esc(x.action), esc(x.detail), esc(x.ip || '')])).join('')}</table>`; }
});

const localTime = t => { if (!t) return ''; const d = new Date(String(t).replace(' ', 'T') + 'Z'); return isNaN(d) ? t : d.toLocaleString('vi-VN', { hour12: false }); };
// ---------------- Quản trị ----------------
on(/^\/admin$/, async () => {
  if (!S.me.user.is_admin) { location.hash = '#/'; return; }
  const users = await api('GET', '/admin/users');
  page('/admin', `<h1>Quản trị hệ thống</h1>
    <h2>Thêm doanh nghiệp</h2><div class="card">${companyForm({}, users.filter(u => u.active))}<button class="pri" id="addc" style="margin-top:10px">Tạo doanh nghiệp</button></div>
    <h2>Người dùng và phân quyền</h2><div class="card"><div class="row"><div><label>Tên đăng nhập</label><input id="nu"></div><div><label>Họ tên</label><input id="nf"></div><div><label>Mật khẩu</label><input id="np" type="password"></div><div class="sm"><label>Quản trị hệ thống</label><input type="checkbox" id="na"></div><div class="sm"><label title="Tự tạo DN khách hàng mới, tự thành Quản lý DN đó">Được tạo DN mới</label><input type="checkbox" id="ncc"></div><button class="pri" id="addu">Thêm người dùng</button></div></div>
    <div class="card"><table><tr><th>Tên đăng nhập</th><th>Họ tên</th><th>Vai trò</th><th>Doanh nghiệp được phân quyền</th><th></th></tr>
    ${users.map(u => `<tr><td>${esc(u.username)}</td><td>${esc(u.full_name)}</td><td>${u.is_admin ? 'Quản trị' : 'Người dùng'}${u.active ? '' : ' <span class="tag warn">Đã khóa</span>'}${u.totp_on ? ' <span class="tag req" title="Đã bật xác thực 2 lớp">2FA</span>' : ''}${!u.is_admin && u.can_create_company ? ' <span class="tag" title="Được tự tạo doanh nghiệp mới">Tạo DN</span>' : ''}</td><td>${u.is_admin ? '<span class="mut">Tất cả</span>' : u.memberships.map(m => `${esc(S.me.companies.find(c => c.id === m.company_id)?.name || m.company_id)} <span class="tag">${{ quanly: 'Quản lý', ketoan: 'Kế toán', xem: 'Chỉ xem' }[m.role]}</span>`).join('<br>')}</td><td><button data-u="${u.id}">Phân quyền</button></td></tr>`).join('')}</table></div>
    <div class="card" id="perm" style="display:none"></div>
    <h2>Nhật ký đăng nhập và thao tác (500 dòng gần nhất)</h2><div class="card" id="aaud" style="max-height:420px;overflow:auto"></div>`);
  api('GET', '/admin/audit').then(a => { $('#aaud').innerHTML = `<table><tr><th>Thời gian</th><th>Người dùng</th><th>Doanh nghiệp</th><th>Thao tác</th><th>Nội dung</th><th>IP</th></tr>${a.map(x => tr([esc(localTime(x.at)), esc(x.username || ''), esc(x.company || ''), x.action === 'Đăng nhập sai' ? '<span class="tag warn">Đăng nhập sai</span>' : esc(x.action), esc(x.detail), esc(x.ip || '')])).join('')}</table>`; }).catch(() => {});
  toggleRegime(); $('#c_regime').onchange = toggleRegime;
  $('#addc').onclick = async () => { try { const r = await api('POST', '/admin/companies', readCompany()); S.me = await api('GET', '/me'); S.cid = r.id; localStorage.setItem('cid', r.id); await loadMeta(); toast('Đã tạo doanh nghiệp'); location.hash = '#/settings'; } catch (e) { toast(e.message, true); } };
  $('#addu').onclick = async () => { try { await api('POST', '/admin/users', { username: $('#nu').value, full_name: $('#nf').value, password: $('#np').value, is_admin: $('#na').checked, can_create_company: $('#ncc').checked }); toast('Đã thêm người dùng'); route(); } catch (e) { toast(e.message, true); } };
  $$('[data-u]').forEach(b => b.onclick = () => {
    const u = users.find(x => x.id == b.dataset.u), el = $('#perm'); el.style.display = '';
    el.innerHTML = `<h2 style="margin-top:0">Phân quyền: ${esc(u.username)}</h2><div class="row"><div><label>Họ tên</label><input id="pf_n" value="${esc(u.full_name)}"></div><div><label>Đặt lại mật khẩu (bỏ trống nếu không đổi)</label><input id="pf_p" type="password"></div><div class="sm"><label>Quản trị</label><input type="checkbox" id="pf_a" ${u.is_admin ? 'checked' : ''}></div><div class="sm"><label>Đang hoạt động</label><input type="checkbox" id="pf_on" ${u.active ? 'checked' : ''}></div><div class="sm"><label title="Tự tạo DN khách hàng mới, tự thành Quản lý DN đó. Chỉ quản trị xóa được DN.">Được tạo DN mới</label><input type="checkbox" id="pf_cc" ${u.can_create_company ? 'checked' : ''}></div>${u.totp_on ? '<div><label>Xác thực 2 lớp</label><label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="pf_2fa"> Gỡ 2FA (người dùng mất điện thoại)</label></div>' : ''}</div>
      <table style="margin-top:10px"><tr><th>Doanh nghiệp</th><th>Quyền</th></tr>${S.me.companies.map(c => `<tr><td>${esc(c.name)}</td><td><select data-c="${c.id}"><option value="">Không truy cập</option>${[['quanly', 'Quản lý (toàn quyền DN)'], ['ketoan', 'Kế toán (nhập liệu)'], ['xem', 'Chỉ xem']].map(([k, n]) => `<option value="${k}" ${u.memberships.find(m => m.company_id === c.id)?.role === k ? 'selected' : ''}>${n}</option>`).join('')}</select></td></tr>`).join('')}</table>
      <button class="pri" id="pf_s" style="margin-top:10px">Lưu phân quyền</button>`;
    $('#pf_s').onclick = async () => { try { await api('PUT', '/admin/users/' + u.id, { full_name: $('#pf_n').value, password: $('#pf_p').value, is_admin: $('#pf_a').checked, active: $('#pf_on').checked, can_create_company: $('#pf_cc').checked, reset_2fa: !!$('#pf_2fa')?.checked, memberships: $$('[data-c]').map(s => ({ company_id: +s.dataset.c, role: s.value })) }); toast('Đã lưu'); route(); } catch (e) { toast(e.message, true); } };
    el.scrollIntoView();
  });
});
// ---------------- Nhân viên tự tạo doanh nghiệp mới (quyền "Được tạo DN mới") ----------------
on(/^\/taodn$/, async () => {
  if (S.me.user.is_admin) { location.hash = '#/admin'; return; }
  if (!S.me.user.can_create_company) { location.hash = '#/'; return; }
  page('/taodn', `<h1>Thêm doanh nghiệp mới</h1>
    <div class="card"><p class="mut">Anh/chị sẽ tự động có quyền <b>Quản lý</b> và là nhân viên phụ trách DN vừa tạo. Kiểm tra kỹ mã số thuế: nếu DN đã có trên phần mềm, liên hệ quản trị để được phân quyền, không tạo trùng. Chỉ quản trị xóa được doanh nghiệp.</p>
    ${companyForm({}, null)}<button class="pri" id="addc" style="margin-top:10px">Tạo doanh nghiệp</button></div>`);
  toggleRegime(); $('#c_regime').onchange = toggleRegime;
  $('#addc').onclick = async () => {
    const o = readCompany();
    if (!o.name?.trim()) return toast('Nhập tên doanh nghiệp', true);
    if (!confirm(`Tạo doanh nghiệp "${o.name}"${o.tax_code ? ' – MST ' + o.tax_code : ''}?`)) return;
    try { const r = await api('POST', '/companies', o); S.me = await api('GET', '/me'); S.cid = r.id; localStorage.setItem('cid', r.id); await loadMeta(); toast('Đã tạo doanh nghiệp. Tiếp theo: khai danh mục, số dư đầu kỳ.'); location.hash = '#/settings'; } catch (e) { toast(e.message, true); }
  };
});
// ---------------- Duyệt tài khoản tự đăng ký ----------------
const ROLE_N = { quanly: 'Quản lý (toàn quyền DN)', ketoan: 'Kế toán (nhập liệu)', xem: 'Chỉ xem' };
on(/^\/duyet$/, async () => {
  if (!S.me.user.can_approve) { location.hash = '#/'; return; }
  const d = await api('GET', '/approvals');
  S.me.pending = d.pending.length;
  const st = { active: '<span class="tag">Đã duyệt</span>', rejected: '<span class="tag warn">Từ chối</span>', pending: '<span class="tag">Chờ duyệt</span>' };
  page('/duyet', `<h1>Duyệt tài khoản đăng ký</h1>
    <p class="mut">Người dùng tự đăng ký ở trang đăng nhập. Kiểm tra đúng người (gọi điện/nhắn tin theo thông tin liên hệ) trước khi duyệt. ${S.me.user.is_admin ? '' : 'Anh/chị chỉ giao được doanh nghiệp mình quản lý, quyền Kế toán hoặc Chỉ xem.'}</p>
    <h2>Đang chờ duyệt (${d.pending.length})</h2>
    ${d.pending.length ? d.pending.map(u => `<div class="card" data-p="${u.id}">
      <div class="row" style="gap:18px"><div><span class="mut">Họ tên</span><br><b>${esc(u.full_name)}</b></div><div><span class="mut">Tên đăng nhập</span><br><b>${esc(u.username)}</b></div><div><span class="mut">Liên hệ</span><br>${esc(u.contact)}</div><div><span class="mut">Thời gian đăng ký</span><br>${esc(localTime(u.created_at))}</div><div><span class="mut">IP</span><br>${esc(u.reg_ip || '')}</div></div>
      <div class="row" style="margin-top:10px;gap:8px;align-items:end"><div style="flex:0 0 260px"><label>Quyền áp cho các DN được chọn</label><select data-role>${d.roles.map(r => `<option value="${r}" ${r === 'ketoan' ? 'selected' : ''}>${ROLE_N[r]}</option>`).join('')}</select></div>
      <label style="display:flex;gap:6px;align-items:center;font-size:13px"><input type="checkbox" data-all> Chọn tất cả doanh nghiệp</label></div>
      <div class="co-pick">${d.companies.map(c => `<label><input type="checkbox" data-co="${c.id}"> ${esc(c.name)}${c.tax_code ? ' <span class="mut">– ' + esc(c.tax_code) + '</span>' : ''}</label>`).join('') || '<span class="mut">Chưa có doanh nghiệp nào</span>'}</div>
      <div class="row" style="margin-top:10px;gap:8px"><button class="pri" data-ok>Duyệt</button><input data-why placeholder="Lý do từ chối (không bắt buộc)" style="max-width:280px"><button class="danger" data-no>Từ chối</button></div>
    </div>`).join('') : '<div class="card mut">Không có yêu cầu nào đang chờ duyệt.</div>'}
    <h2>Đã xử lý gần đây</h2><div class="card"><table><tr><th>Thời gian</th><th>Tên đăng nhập</th><th>Họ tên</th><th>Liên hệ</th><th>Kết quả</th><th>Người xử lý</th><th>Ghi chú</th></tr>
    ${d.recent.map(u => tr([esc(localTime(u.reviewed_at)), esc(u.username), esc(u.full_name), esc(u.contact || ''), st[u.status] || esc(u.status), esc(u.reviewer || ''), esc(u.review_note || '')])).join('') || '<tr><td colspan="7" class="mut">Chưa có</td></tr>'}</table></div>`);
  $$('[data-p]').forEach(card => {
    const id = card.dataset.p;
    $('[data-all]', card).onchange = e => $$('[data-co]', card).forEach(x => x.checked = e.target.checked);
    $('[data-ok]', card).onclick = async () => {
      const role = $('[data-role]', card).value, ms = $$('[data-co]', card).filter(x => x.checked).map(x => ({ company_id: +x.dataset.co, role }));
      if (!ms.length) return toast('Chọn ít nhất 1 doanh nghiệp', true);
      try { await api('POST', `/approvals/${id}/approve`, { memberships: ms }); toast('Đã duyệt tài khoản'); route(); } catch (e) { toast(e.message, true); }
    };
    $('[data-no]', card).onclick = async () => {
      if (!confirm('Từ chối yêu cầu đăng ký này?')) return;
      try { await api('POST', `/approvals/${id}/reject`, { reason: $('[data-why]', card).value }); toast('Đã từ chối'); route(); } catch (e) { toast(e.message, true); }
    };
  });
});
function twoFA() {
  const el = $('#tfa'), on2 = !!S.me.user.totp_on;
  el.innerHTML = on2 ? `<p><span class="tag req">Đang bật</span> Mỗi lần đăng nhập cần nhập mã 6 số trên ứng dụng Authenticator của điện thoại.</p>
      <div class="row"><div><label>Mật khẩu</label><input type="password" id="t_pw"></div><div><label>Mã OTP hiện tại</label><input id="t_otp" inputmode="numeric" maxlength="6"></div><button class="danger" id="t_off">Tắt xác thực 2 lớp</button></div>`
    : `<p>Bảo vệ tài khoản khi phần mềm mở trên Internet: ngoài mật khẩu, mỗi lần đăng nhập cần nhập mã 6 số đổi sau mỗi 30 giây trên điện thoại. Cài ứng dụng <b>Google Authenticator</b> hoặc <b>Microsoft Authenticator</b> trước.</p>
      <div class="row"><div><label>Nhập mật khẩu để bắt đầu</label><input type="password" id="t_pw"></div><button class="pri" id="t_set">Bật xác thực 2 lớp</button></div><div id="t_qr"></div>`;
  if ($('#t_off')) $('#t_off').onclick = async () => { try { await api('POST', '/me/2fa/disable', { password: $('#t_pw').value, otp: $('#t_otp').value }); S.me.user.totp_on = 0; toast('Đã tắt xác thực 2 lớp'); twoFA(); } catch (e) { toast(e.message, true); } };
  if ($('#t_set')) $('#t_set').onclick = async () => {
    try {
      const r = await api('POST', '/me/2fa/setup', { password: $('#t_pw').value });
      let qr = ''; try { const q = qrcode(0, 'M'); q.addData(r.url); q.make(); qr = q.createSvgTag({ cellSize: 5, margin: 2, scalable: false }); } catch { }
      $('#t_qr').innerHTML = `<div class="row" style="align-items:flex-start;margin-top:12px"><div style="flex:0 0 auto;background:#fff;padding:6px;border-radius:8px">${qr}</div><div>
        <p><b>Bước 1.</b> Mở ứng dụng Authenticator, chọn thêm tài khoản, quét mã QR.<br>Không quét được: chọn "Nhập khóa thiết lập" và gõ khóa <code style="user-select:all">${r.secret.replace(/(.{4})/g, '$1 ').trim()}</code></p>
        <p><b>Bước 2.</b> Nhập mã 6 số ứng dụng hiện ra:</p><div class="row"><input id="t_c" inputmode="numeric" maxlength="6" style="width:120px"><button class="pri" id="t_ok">Xác nhận bật</button></div></div></div>`;
      $('#t_ok').onclick = async () => {
        try {
          const x = await api('POST', '/me/2fa/enable', { otp: $('#t_c').value }); S.me.user.totp_on = 1;
          el.innerHTML = `<p><span class="tag req">Đã bật</span> Lưu lại <b>8 mã dự phòng</b> dưới đây (in ra hoặc chép vào nơi an toàn). Mỗi mã dùng được 1 lần để đăng nhập khi mất điện thoại. Mã chỉ hiện một lần này.</p>
            <pre style="font-size:16px;columns:2">${x.backup.join('\n')}</pre><button id="t_done">Tôi đã lưu mã dự phòng</button>`;
          $('#t_done').onclick = () => twoFA();
        } catch (e) { toast(e.message, true); }
      };
    } catch (e) { toast(e.message, true); }
  };
}
// ---------------- Hướng dẫn sử dụng, hỏi đáp ----------------
const HD = { chat: [], open: null };
// Định dạng câu trả lời: chỉ cho phép **đậm**, xuống dòng và link màn hình #/...
const mdLite = t => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[\s(:])#(\/[a-z0-9_/]+)/gi, '$1<a href="#$2">mở màn hình</a>').replace(/\n/g, '<br>');
on(/^\/huongdan$/, async () => {
  const d = await api('GET', '/help');
  const groups = [...new Set(d.articles.map(a => a.group))];
  const artBox = (a, open) => `<details class="hd-art" ${open ? 'open' : ''}><summary>${esc(a.title)}</summary><div class="hd-body">${mdLite(a.body)}</div><a class="btn" href="#${a.link}">Mở màn hình này</a></details>`;
  const art = a => artBox(a, HD.open === a.id).replace('<details class="hd-art"', `<details class="hd-art" id="hd-${a.id}"`);
  const bubble = m => `<div class="hd-q">${esc(m.q)}</div><div class="hd-a">${m.pending ? '<span class="mut">Em đang tìm câu trả lời…</span>' : `${m.notice ? `<p class="tag warn">${esc(m.notice)}</p>` : ''}${m.a ? `<div>${mdLite(m.a)}</div>` : ''}
    ${m.arts?.length ? (m.a ? `<div class="hd-sug"><span class="mut">Bài hướng dẫn liên quan:</span> ${m.arts.map(a => `<a href="#" data-art="${a.id}">${esc(a.title)}</a>`).join(' · ')}</div>` : `<div class="hd-sug"><p style="margin:0 0 6px">Em tìm được các bài hướng dẫn sau:</p>${m.arts.map((a, i) => artBox(a, i === 0)).join('')}</div>`) : ''}
    ${!m.a && !m.arts?.length ? '<p style="margin:0">Em chưa tìm thấy hướng dẫn cho câu hỏi này. Anh/chị thử hỏi bằng từ khóa khác (ví dụ: "nhập hóa đơn", "khóa sổ", "tính lương") hoặc xem danh sách bài bên dưới.</p>' : ''}`}</div>`;
  const drawChat = () => {
    const el = $('#hd-chat');
    el.innerHTML = HD.chat.length ? HD.chat.map(bubble).join('') : `<p class="mut" style="margin:0">Ví dụ: "Nhập hóa đơn mua vào từ file XML thế nào?", "Thu tiền khách hàng chuyển khoản nhập ở đâu?", "Sao không sửa được chứng từ tháng trước?"</p>`;
    el.scrollTop = el.scrollHeight;
    $$('[data-art]', el).forEach(x => x.onclick = e => { e.preventDefault(); HD.open = x.dataset.art; const t = $('#hd-' + x.dataset.art); if (t) { t.open = true; t.scrollIntoView({ behavior: 'smooth' }); } });
  };
  const st = d.status;
  page('/huongdan', `<h1>Hướng dẫn sử dụng, hỏi đáp</h1>
    <div class="card hd-box"><h2 style="margin-top:0">Anh/chị cần làm gì trên phần mềm?</h2>
      <p class="mut" style="margin-top:0">${st.ai ? 'Gõ câu hỏi, trợ lý AI trả lời cách làm từng bước theo tài liệu hướng dẫn và chế độ kế toán của doanh nghiệp đang chọn.' : 'Gõ câu hỏi, phần mềm tìm bài hướng dẫn phù hợp nhất.'} ${HD.chat.length ? '<a href="#" id="hd-clr">Xóa hội thoại</a>' : ''}</p>
      <div id="hd-chat" class="hd-chat"></div>
      <div class="hd-ask"><textarea id="hd-q" rows="2" placeholder="Nhập câu hỏi… (Enter để gửi, Shift+Enter xuống dòng)"></textarea><button class="pri" id="hd-go">Hỏi</button></div></div>
    <h2>Tất cả bài hướng dẫn (${d.articles.length})</h2><div class="toolbar"><div style="flex:1;max-width:420px"><input id="hd-f" placeholder="Lọc nhanh theo tên bài..."></div></div>
    ${groups.map(g => `<div class="card hd-grp"><h2 style="margin-top:0">${esc(g)}</h2>${d.articles.filter(a => a.group === g).map(art).join('')}</div>`).join('')}
    ${d.is_admin ? `<h2>Quản trị trợ lý AI</h2><div class="card" id="hd-adm"><p style="margin-top:0">Trạng thái: ${st.ai ? `<span class="tag req">Đang bật</span> mô hình ${esc(st.model)}, khóa ${esc(st.key_hint)}${st.from_env ? ' (lấy từ biến môi trường)' : ''}` : st.has_key ? `<span class="tag warn">Có khóa nhưng chưa chạy được</span> ${esc(st.sdk_error || '')}` : '<span class="tag warn">Chưa bật</span> đang trả lời bằng cách tìm bài hướng dẫn.'}</p>
      <p class="mut">Bật trả lời bằng AI: tạo khóa API ở Claude Console (platform.claude.com, mục API Keys, nạp tiền trả trước), dán vào ô dưới, bấm "Lưu khóa". Khóa chỉ lưu trên máy chủ, không hiện lại. Chi phí tính theo số câu hỏi; mỗi người tối đa 40 câu/giờ.</p>
      ${st.from_env ? '' : `<div class="row"><div class="w2"><label>Khóa API (sk-ant-...)</label><input id="hd-key" type="password" autocomplete="off" placeholder="${st.has_key ? 'Đã có khóa ' + esc(st.key_hint) + ', nhập khóa mới để thay' : 'sk-ant-...'}"></div><button class="pri" id="hd-ks">Lưu khóa</button>${st.has_key ? '<button class="danger" id="hd-kd">Xóa khóa</button>' : ''}</div>`}
      <h2>Câu hỏi gần đây của nhân viên</h2><div id="hd-log" style="max-height:420px;overflow:auto"><span class="mut">Đang tải…</span></div></div>` : ''}`);
  drawChat();
  const send = async () => {
    const q = $('#hd-q').value.trim(); if (!q) return;
    const m = { q, pending: true }; HD.chat.push(m); $('#hd-q').value = ''; $('#hd-go').disabled = true; drawChat();
    try {
      const r = await api('POST', '/help/ask', { question: q, company_id: S.cid || null, history: HD.chat.filter(x => x.a && x !== m).slice(-4).map(x => ({ q: x.q, a: x.a })) });
      Object.assign(m, { pending: false, a: r.answer, arts: r.articles, notice: r.notice });
    } catch (e) { Object.assign(m, { pending: false, notice: e.message }); }
    if ($('#hd-chat')) { $('#hd-go').disabled = false; drawChat(); $('#hd-q').focus(); }
  };
  $('#hd-go').onclick = send;
  $('#hd-q').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } };
  if ($('#hd-clr')) $('#hd-clr').onclick = e => { e.preventDefault(); HD.chat = []; route(); };
  $('#hd-f').oninput = e => { const v = e.target.value.trim().toLowerCase(); $$('.hd-grp .hd-art').forEach(x => x.style.display = !v || x.textContent.toLowerCase().includes(v) ? '' : 'none'); };
  $$('.hd-grp .hd-art').forEach(x => x.ontoggle = () => { if (x.open) HD.open = x.id.slice(3); });
  if (!d.is_admin) return;
  const ks = async key => { try { await api('PUT', '/help/key', { key }); toast(key ? 'Đã lưu khóa API' : 'Đã xóa khóa API'); route(); } catch (e) { toast(e.message, true); } };
  if ($('#hd-ks')) $('#hd-ks').onclick = () => { const k = $('#hd-key').value.trim(); if (!k) return toast('Nhập khóa API', true); ks(k); };
  if ($('#hd-kd')) $('#hd-kd').onclick = () => { if (confirm('Xóa khóa API? Trợ lý sẽ chuyển sang tìm bài hướng dẫn.')) ks(''); };
  const MODE = { ai: 'AI trả lời', search: 'Tìm thấy bài', none: '<span class="tag warn">Không tìm thấy</span>' };
  try {
    const log = await api('GET', '/help/log');
    $('#hd-log').innerHTML = log.length ? `<table><tr><th>Thời gian</th><th>Người hỏi</th><th>Câu hỏi</th><th>Kết quả</th></tr>${log.map(x => `<tr><td style="white-space:nowrap">${esc(localTime(x.created_at))}</td><td>${esc(x.full_name || x.username || '')}${x.company_name ? `<br><small class="mut">${esc(x.company_name)}</small>` : ''}</td><td>${esc(x.question)}${x.answer && x.mode === 'ai' ? `<details><summary class="mut">Xem trả lời</summary><div class="hd-body">${mdLite(x.answer)}</div></details>` : ''}</td><td>${MODE[x.mode] || esc(x.mode || '')}${x.mode === 'search' ? `<br><small class="mut">${esc(x.answer || '')}</small>` : ''}</td></tr>`).join('')}</table>
      <p class="mut">Câu hỏi "Không tìm thấy" là chỗ tài liệu hướng dẫn còn thiếu: báo để bổ sung bài mới.</p>` : '<span class="mut">Chưa có câu hỏi</span>';
  } catch (e) { $('#hd-log').innerHTML = `<span class="tag warn">${esc(e.message)}</span>`; }
});

on(/^\/password$/, async () => {
  page('/password', `<h1>Đổi mật khẩu, xác thực 2 lớp</h1>${S.me?.user.must_change ? '<p class="tag warn">Tài khoản đang dùng mật khẩu mặc định hoặc quá dễ đoán. Vui lòng đổi mật khẩu (tối thiểu 8 ký tự, gồm chữ và số) trước khi sử dụng.</p>' : ''}<div class="card" style="max-width:400px"><label>Mật khẩu hiện tại</label><input type="password" id="o"><label style="margin-top:8px">Mật khẩu mới</label><input type="password" id="n"><label style="display:flex;gap:6px;align-items:center;font-size:13px;margin-top:6px"><input type="checkbox" id="showp"> Hiện mật khẩu</label><button class="pri" id="s" style="margin-top:10px">Đổi mật khẩu</button></div><h2>Xác thực 2 lớp (mã OTP)</h2><div class="card" style="max-width:620px" id="tfa"></div>`);
  $('#showp').onchange = e => { $('#o').type = $('#n').type = e.target.checked ? 'text' : 'password'; };
  twoFA();
  $('#s').onclick = async () => { try { await api('POST', '/me/password', { old: $('#o').value, new: $('#n').value }); toast('Đã đổi mật khẩu'); if (S.me?.user.must_change) { S.me = null; location.hash = '#/'; } } catch (e) { toast(e.message, true); } };
});


// ---------------- Thuế TNDN: tạm tính quý, quyết toán năm ----------------
let TN = { year: new Date().getFullYear() - (new Date().getMonth() < 3 ? 1 : 0), form: null, showAll: false };
on(/^\/tndn$/, async () => {
  if (needCompany()) return;
  let R;
  try { R = await api('GET', C('/cit?year=' + TN.year)); }
  catch (e) { return page('/tndn', `<h1>Thuế thu nhập doanh nghiệp</h1><div class="card"><span class="tag warn">${esc(e.message)}</span></div>`); }
  const ed = canWrite(), y = R.year;
  const yearSel = `<div><label>Năm tính thuế</label><select id="tn_y">${[0, 1, 2, 3, 4].map(i => new Date().getFullYear() + 1 - i).map(x => `<option ${x === y ? 'selected' : ''}>${x}</option>`).join('')}</select></div>`;
  const head = `<div style="text-align:center"><b>${R.method === 'TL' ? 'THUẾ TNDN TÍNH THEO TỶ LỆ % TRÊN DOANH THU' : 'TỜ KHAI QUYẾT TOÁN THUẾ THU NHẬP DOANH NGHIỆP'}</b><br><i>${R.method === 'TL' ? '(Tham khảo Mẫu 04/TNDN)' : '(Bảng tính theo cấu trúc Mẫu 03/TNDN)'} – Thông tư số 89/2026/TT-BTC</i><br>Kỳ tính thuế: năm ${y} (từ 01/01/${y} đến 31/12/${y})</div>
    <p>Tên người nộp thuế: <b>${esc(R.company.name)}</b><br>Mã số thuế: <b>${esc(R.company.tax_code || '')}</b></p>`;
  if (R.method === 'TL') {
    page('/tndn', `<h1>Thuế thu nhập doanh nghiệp</h1><div class="toolbar">${yearSel}<span style="flex:1"></span><button id="tn_p">In</button></div>
      <div class="card">${head}<table><tr><th>STT</th><th>Ngành nghề</th><th class="n">Doanh thu</th><th class="n">Tỷ lệ (%)</th><th class="n">Thuế TNDN</th></tr>
      ${R.groups.map((g, i) => `<tr><td class="c">${i + 1}</td><td>${esc(g.name)}</td><td class="n">${fmt0(g.rev)}</td><td class="n">${g.pct}</td><td class="n">${fmt0(g.tax)}</td></tr>`).join('') || '<tr><td colspan="5" class="c mut">Chưa có doanh thu</td></tr>'}
      <tr class="b"><td></td><td>Tổng cộng</td><td class="n">${fmt0(R.groups.reduce((s, g) => s + g.rev, 0))}</td><td></td><td class="n">${fmt0(R.total)}</td></tr></table>
      <h2>Theo quý</h2><table><tr><th>Quý</th><th class="n">Thuế TNDN phát sinh</th><th class="c">Hạn nộp</th></tr>${R.quarters.map(q => `<tr><td class="c">${q.q}</td><td class="n">${fmt0(q.tax)}</td><td class="c">${dvn(q.deadline)}</td></tr>`).join('')}</table>
      <p class="mut">Tỷ lệ % TNDN khai ở Danh mục > Ngành nghề, tỷ lệ thuế. Áp dụng cho DN siêu nhỏ chọn nộp thuế TNDN theo tỷ lệ % doanh thu (Luật Thuế TNDN số 67/2025/QH15, Điều 10 khoản 3).</p></div>`);
    $('#tn_y').onchange = e => { TN.year = +e.target.value; TN.form = null; route(); };
    $('#tn_p').onclick = () => print();
    return;
  }
  const v = R.v, s = R.saved || {};
  const F = TN.form && TN.form.year === y && TN.form.cid === S.cid ? TN.form : (TN.form = { year: y, cid: S.cid, ...s, loai: s.loai || [] });
  const inp = (k, title, ph) => ed ? `<input data-f="${k}" value="${F[k] !== undefined && F[k] !== '' ? fmt0(F[k]) : ''}" placeholder="${ph || 0}" style="width:140px;text-align:right" title="${esc(title || 'Nhập tay')}">` : fmt0(F[k] || 0);
  const row = (code, name, val, opt = {}) => `<tr class="${opt.b ? 'b' : ''}"><td class="c">${code || ''}</td><td>${opt.sub ? '&nbsp;&nbsp;&nbsp;' : ''}${esc(name)}${opt.note ? `<br><small class="mut">${opt.note}</small>` : ''}</td><td class="n">${opt.input ? inp(opt.input, opt.title, opt.ph) : opt.blank ? '' : fmt0(val)}</td></tr>`;
  const lossHint = R.losses.length ? `Lỗ theo sổ các năm trước: ${R.losses.map(l => `${l.year}: ${fmt0(l.loss)}`).join('; ')}. Chuyển lỗ liên tục không quá 5 năm (Điều 16 Luật 67/2025/QH15); chỉ chuyển phần lỗ trên tờ khai quyết toán đã nộp.` : 'Không thấy năm lỗ trên sổ 5 năm trước. Nếu DN có lỗ trước khi dùng phần mềm, nhập theo tờ khai quyết toán các năm trước.';
  const ratePart = `<div class="card noprint"><h2 style="margin-top:0">Thuế suất</h2>
    <p>Tổng doanh thu năm ${y - 1}: ${ed ? `<input data-f="dt_nam_truoc" value="${F.dt_nam_truoc !== undefined && F.dt_nam_truoc !== '' ? fmt0(F.dt_nam_truoc) : ''}" placeholder="${fmt0(R.dt_nam_truoc_auto)}" style="width:160px;text-align:right">` : fmt0(R.dt_nam_truoc)}
    <small class="mut">(theo sổ: ${fmt0(R.dt_nam_truoc_auto)}${R.has_prev ? '' : ' – chưa có số liệu năm trước trên phần mềm, nên nhập theo BCTC/tờ khai năm trước'})</small></p>
    <p>Thuế suất gợi ý: <b>${R.rate_suggest}%</b> (Điều 10 Luật Thuế TNDN số 67/2025/QH15: 15% nếu tổng doanh thu năm trước ≤ 3 tỷ đồng; 17% nếu > 3 tỷ đến ≤ 50 tỷ đồng; còn lại 20%). Thuế suất áp dụng: ${ed ? `<input data-f="thue_suat" value="${F.thue_suat ?? ''}" placeholder="${R.rate_suggest}" style="width:60px;text-align:right">` : R.rate}% ${R.rate_company && R.rate_company !== R.rate ? `<span class="tag warn">Thông tin DN đang ghi ${R.rate_company}% (dùng cho số tạm tính trên sổ, BCTC)</span>` : ''}</p>
    <p class="mut" style="margin:0">Không áp dụng 15%, 17% cho DN là công ty con/công ty có quan hệ liên kết mà công ty liên kết không đáp ứng điều kiện (Điều 10 khoản 2, 3 Luật 67/2025/QH15 và văn bản hướng dẫn) – nếu thuộc trường hợp này, nhập 20%.</p></div>`;
  const shown = TN.showAll ? R.lines : R.lines.filter(l => l.flags.length || F.loai.includes(l.key)).concat(R.lines.filter(l => !l.flags.length && !F.loai.includes(l.key)).slice(0, 30));
  const linesPart = `<div class="card noprint"><h2 style="margin-top:0">Rà soát chi phí không được trừ (đưa vào chỉ tiêu điều chỉnh tăng)</h2>
    <p class="mut">Đánh dấu các khoản chi không đủ điều kiện được trừ theo Điều 9 Luật 67/2025/QH15 (không có hóa đơn, chứng từ hợp pháp; khoản chi từ 5 triệu đồng không có chứng từ thanh toán không dùng tiền mặt; tiền phạt vi phạm hành chính; chi không phục vụ SXKD; vượt mức khống chế...). Dòng có cảnh báo được xếp lên đầu. Đang hiện ${shown.length}/${R.lines.length} dòng.</p>
    <table><tr><th></th><th>Ngày</th><th>Số CT</th><th>TK</th><th>Diễn giải</th><th>Đối tượng</th><th class="n">Số tiền</th><th>Cảnh báo</th></tr>
    ${shown.map(l => `<tr><td class="c"><input type="checkbox" data-loai="${l.key}" ${F.loai.includes(l.key) ? 'checked' : ''} ${ed ? '' : 'disabled'}></td><td class="c">${dvn(l.date)}</td><td><a href="#/voucher/${l.voucher_id}">${esc(l.number || '')}</a></td><td>${esc(l.account)}</td><td>${esc(l.description || '')}</td><td>${esc(l.partner || '')}</td><td class="n">${fmt0(l.amount)}</td><td>${l.flags.map(f => `<span class="tag warn">${esc(f)}</span>`).join(' ')}</td></tr>`).join('') || '<tr><td colspan="8" class="c mut">Không có khoản chi phí</td></tr>'}</table>
    ${R.lines.length > shown.length || TN.showAll ? `<button id="tn_all" style="margin-top:6px">${TN.showAll ? 'Chỉ hiện dòng cảnh báo, đã chọn' : 'Hiện tất cả ' + R.lines.length + ' dòng'}</button>` : ''}</div>`;
  const qPart = `<div class="card"><h2 style="margin-top:0">Tạm nộp thuế TNDN theo quý năm ${y}</h2><table><tr><th>Quý</th><th class="n">Lợi nhuận lũy kế</th><th class="n">Thuế TNDN lũy kế (× ${R.rate}%)</th><th class="n">Gợi ý tạm nộp quý</th><th class="c">Hạn nộp</th><th class="n">Đã nộp lũy kế đến hạn</th></tr>
    ${R.quarters.map(q => `<tr><td class="c">${q.q}</td><td class="n">${fmt0(q.profit_lk)}</td><td class="n">${fmt0(q.tax_lk)}</td><td class="n">${fmt0(q.tam_nop_ky)}</td><td class="c">${dvn(q.deadline)}</td><td class="n">${fmt0(q.paid_by_deadline)}</td></tr>`).join('')}</table>
    <p class="mut">Số tạm tính lấy lợi nhuận kế toán lũy kế, chưa trừ chi phí không được trừ, lỗ chuyển sang. Hạn tạm nộp quý: chậm nhất ngày cuối cùng của tháng đầu quý sau (Luật Quản lý thuế số 108/2025/QH15 và Nghị định hướng dẫn). Theo Nghị định 126/2020/NĐ-CP (Điều 8 khoản 6), tổng số tạm nộp 4 quý không được thấp hơn 80% số thuế quyết toán, nếu thấp hơn thì tính tiền chậm nộp phần chênh lệch – <b>kiểm tra lại quy định hiện hành</b> trước khi tư vấn khách hàng.</p></div>`;
  page('/tndn', `<h1>Thuế thu nhập doanh nghiệp</h1>
    <div class="toolbar">${yearSel}<span style="flex:1"></span>${ed ? '<button class="pri" id="tn_s">Lưu số liệu</button>' : ''}<button id="tn_p">In tờ khai</button></div>
    ${R.updated ? `<p class="mut noprint">Lưu lần cuối: ${esc(R.updated)} (giờ UTC)</p>` : ''}
    ${ratePart}${linesPart}
    <div class="card">${head}<p class="mut" style="text-align:right">Đơn vị tiền: đồng Việt Nam</p>
    <table><tr><th class="c">Mã</th><th>Chỉ tiêu</th><th class="n">Số tiền</th></tr>
    ${row('A', 'Kết quả kinh doanh ghi nhận theo báo cáo tài chính', null, { b: 1, blank: 1 })}
    ${row('A1', 'Tổng lợi nhuận kế toán trước thuế thu nhập doanh nghiệp', v.a1, { note: `Doanh thu thuần ${fmt0(R.doanh_thu)}; thu nhập khác, doanh thu tài chính ${fmt0(R.thu_nhap_khac)}; chi phí ${fmt0(R.chi_phi)}` })}
    ${row('B', 'Xác định thu nhập chịu thuế theo Luật thuế thu nhập doanh nghiệp', null, { b: 1, blank: 1 })}
    ${row('', 'Điều chỉnh tăng tổng lợi nhuận trước thuế', v.b_tang, { b: 1 })}
    ${row('', 'Chi phí không được trừ – đã đánh dấu ở danh sách trên', v.b_nd - (+F.b_nd_khac || 0), { sub: 1 })}
    ${row('', 'Chi phí không được trừ khác (nhập tay)', null, { sub: 1, input: 'b_nd_khac' })}
    ${row('', 'Các khoản điều chỉnh tăng khác (doanh thu điều chỉnh tăng, giao dịch liên kết...)', null, { sub: 1, input: 'b_tang_khac' })}
    ${row('', 'Điều chỉnh giảm tổng lợi nhuận trước thuế (nhập tay)', null, { b: 1, input: 'b_giam', title: 'Doanh thu đã tính thuế năm trước, chi phí của phần doanh thu điều chỉnh tăng, khoản giảm khác' })}
    ${row('B13', 'Tổng thu nhập chịu thuế', v.b13, { b: 1 })}
    ${row('B14', 'Thu nhập chịu thuế từ hoạt động sản xuất, kinh doanh (B14 = B13 − B15)', v.b14, { sub: 1 })}
    ${row('B15', 'Thu nhập chịu thuế từ hoạt động chuyển nhượng bất động sản', null, { sub: 1, input: 'b15' })}
    ${row('C', 'Xác định thuế TNDN phải nộp từ hoạt động sản xuất kinh doanh', null, { b: 1, blank: 1 })}
    ${row('C1', 'Thu nhập chịu thuế (C1 = B14)', v.c1)}
    ${row('C2', 'Thu nhập miễn thuế', null, { input: 'c2', note: v.c2 !== (+F.c2 || 0) ? 'Đã giới hạn bằng ' + fmt0(v.c2) : '' })}
    ${row('C3', 'Chuyển lỗ và bù trừ lãi, lỗ', null, { input: 'c3', note: esc(lossHint) + (v.c3 !== (+F.c3 || 0) ? ' Đã giới hạn bằng ' + fmt0(v.c3) : '') })}
    ${row('C4', 'Thu nhập tính thuế (C4 = C1 − C2 − C3)', v.c4, { b: 1 })}
    ${row('C5', 'Trích lập quỹ phát triển khoa học và công nghệ (nếu có, tối đa 10% thu nhập tính thuế)', null, { input: 'c5' })}
    ${row('C6', 'Thu nhập tính thuế sau khi đã trích lập quỹ (C6 = C4 − C5)', v.c6, { b: 1 })}
    ${row('', `Thuế TNDN phát sinh (C6 × ${R.rate}%)`, v.thue, { b: 1 })}
    ${row('', 'Thuế TNDN được miễn, giảm', null, { input: 'mien_giam' })}
    ${row('', 'Thuế TNDN phải nộp của năm', v.phai_nop, { b: 1 })}
    ${row('', 'Số thuế TNDN đã tạm nộp trong năm', null, { input: 'tam_nop', title: 'Tự tính: Nợ TK 3334 đối ứng tiền từ 01/4/' + y + ' đến 31/01/' + (y + 1), note: `Theo sổ (Nợ 3334 đối ứng tiền từ 01/4/${y} đến 31/01/${y + 1}): ${fmt0(R.tam_nop_auto)}${F.tam_nop === undefined || F.tam_nop === '' ? ' – đang dùng số này' : ''}`, ph: fmt0(R.tam_nop_auto) })}
    ${row('', v.con_phai_nop >= 0 ? 'Thuế TNDN còn phải nộp khi quyết toán' : 'Thuế TNDN nộp thừa', Math.abs(v.con_phai_nop), { b: 1 })}
    </table>
    ${v.ty_le_tam_nop !== null ? `<p>Tỷ lệ đã tạm nộp/số quyết toán: <b>${v.ty_le_tam_nop}%</b> ${v.ty_le_tam_nop < 80 ? '<span class="tag warn">Dưới 80%: có thể phát sinh tiền chậm nộp phần chênh lệch</span>' : '<span class="tag req">Đạt từ 80%</span>'}</p>` : ''}
    <p class="mut">Hạn nộp tờ khai quyết toán và số thuế còn phải nộp: ${dvn(R.deadline_qt)} (ngày cuối cùng của tháng thứ 3 kể từ khi kết thúc năm tài chính, Luật Quản lý thuế). Bảng tính dùng để lập hồ sơ trên HTKK/eTax; mã chỉ tiêu A1, B13–B15, C1–C6 theo Mẫu 03/TNDN TT 89/2026/TT-BTC, các dòng không có mã là tổng hợp – đối chiếu lại chỉ tiêu chi tiết trên HTKK khi nộp.</p>
    <label class="noprint">Ghi chú hồ sơ</label><textarea data-f="ghi_chu" class="noprint" rows="2" style="width:100%" ${ed ? '' : 'disabled'}>${esc(F.ghi_chu || '')}</textarea></div>
    ${qPart}`);
  $('#tn_y').onchange = e => { TN.year = +e.target.value; TN.form = null; route(); };
  $('#tn_p').onclick = () => print();
  if ($('#tn_all')) $('#tn_all').onclick = () => { TN.showAll = !TN.showAll; route(); };
  const save = async () => {
    const body = { ...F }; delete body.year; delete body.cid;
    try { await api('PUT', C('/cit/' + y), body); TN.form = null; toast('Đã lưu số liệu TNDN năm ' + y); route(); } catch (e) { toast(e.message, true); }
  };
  if ($('#tn_s')) $('#tn_s').onclick = save;
  $$('[data-f]').forEach(el => el.onchange = () => {
    const k = el.dataset.f;
    if (k === 'ghi_chu') { F.ghi_chu = el.value; return; }
    const t = el.value.trim();
    if (t === '') delete F[k]; else F[k] = k === 'thue_suat' ? +t.replace(',', '.') || 0 : Math.round(+t.replace(/[^\d-]/g, '') || 0);
    save();
  });
  $$('[data-loai]').forEach(el => el.onchange = () => {
    const k = el.dataset.loai; F.loai = F.loai.filter(x => x !== k); if (el.checked) F.loai.push(k); save();
  });
});

// ---------------- Tiền lương, bảo hiểm, thuế TNCN ----------------
const LQ = { tab: 'bl', ym: (() => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return d.toISOString().slice(0, 7); })(), inputs: null, key: '', pk: 'Q', pv: '' };
on(/^\/luong$/, async () => {
  if (needCompany()) return;
  if (S.meta.company.regime === 'TT24') return page('/luong', '<h1>Tiền lương, bảo hiểm, thuế TNCN</h1><div class="card"><span class="tag warn">Đơn vị HCSN (TT24) chưa hỗ trợ bảng lương trong phần mềm</span></div>');
  const ed = canWrite(), mgr = S.meta.role === 'quanly';
  const tabs = `<div class="tabs">${[['bl', 'Bảng lương tháng'], ['nv', 'Nhân viên'], ['tncn', 'Thuế TNCN'], ['ts', 'Tham số tính lương']].map(([k, n]) => `<a href="#" data-tab="${k}" class="${LQ.tab === k ? 'on' : ''}">${n}</a>`).join('')}</div>`;
  const H = '<h1>Tiền lương, bảo hiểm, thuế TNCN</h1>';
  const done = () => $$('[data-tab]').forEach(a => a.onclick = e => { e.preventDefault(); LQ.tab = a.dataset.tab; route(); });
  if (LQ.tab === 'nv') {
    const es = await api('GET', C('/payroll/employees'));
    const expAcc = leafAccounts ? leafAccounts().filter(a => /^(6|154|241)/.test(a.code)) : [];
    page('/luong', `${H}${tabs}<div class="toolbar"><span style="flex:1"></span>${ed ? '<button class="pri" id="e_add">+ Thêm nhân viên</button>' : ''}</div><div class="card" id="e_form" style="display:none"></div>
      <div class="card" style="overflow-x:auto"><table><tr><th>Mã</th><th>Họ tên</th><th>MST</th><th>Chức vụ</th><th>Loại HĐ</th><th class="n">Lương HĐ</th><th class="n">Lương đóng BH</th><th class="n">PC chịu thuế</th><th class="n">PC không chịu thuế</th><th class="n">NPT</th><th>TK chi phí</th><th></th></tr>
      ${es.map(e => `<tr${e.active ? '' : ' style="opacity:.5"'}><td>${esc(e.code)}</td><td>${esc(e.name)}</td><td>${esc(e.tax_code || '')}</td><td>${esc(e.position || '')}</td><td>${e.contract === 'TV' ? 'Thời vụ < 3 tháng' : 'HĐ từ 3 tháng'}${e.resident ? '' : ' · không cư trú'}${e.insured || e.contract === 'TV' ? '' : ' · không đóng BH'}</td>
        <td class="n">${fmt0(e.salary)}</td><td class="n">${fmt0(e.ins_salary || 0)}</td><td class="n">${fmt0(e.allow_tax)}</td><td class="n">${fmt0(e.allow_free)}</td><td class="n">${e.dependents || ''}</td><td>${esc(e.exp_account || 'mặc định')}</td><td>${ed ? `<button data-e="${e.id}">Sửa</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="12" class="c mut">Chưa có nhân viên</td></tr>'}</table></div>
      <p class="mut">Lương đóng BH bỏ trống thì lấy lương HĐ. Phụ cấp không chịu thuế: tiền ăn giữa ca, phụ cấp điện thoại/công tác theo quy chế... trong mức được miễn theo quy định thuế TNCN hiện hành. NPT: số người phụ thuộc đã đăng ký giảm trừ.</p>`);
    const form = e => {
      const el = $('#e_form'); el.style.display = '';
      const I = (id, lbl, v, ex = '') => `<div><label>${lbl}</label><input id="${id}" value="${esc(v ?? '')}" ${ex}></div>`;
      el.innerHTML = `<h2 style="margin-top:0">${e.id ? 'Sửa nhân viên' : 'Thêm nhân viên'}</h2>
        <div class="row">${I('e_code', 'Mã NV', e.code)}<div class="w2"><label>Họ tên</label><input id="e_name" value="${esc(e.name || '')}"></div>${I('e_tax', 'MST cá nhân', e.tax_code)}${I('e_idno', 'Số CCCD', e.id_no)}</div>
        <div class="row" style="margin-top:8px">${I('e_pos', 'Chức vụ', e.position)}${I('e_dept', 'Bộ phận', e.dept)}<div><label>Loại hợp đồng</label><select id="e_ct"><option value="HD" ${e.contract !== 'TV' ? 'selected' : ''}>HĐLĐ từ 3 tháng trở lên</option><option value="TV" ${e.contract === 'TV' ? 'selected' : ''}>Thời vụ, dưới 3 tháng (khấu trừ 10%)</option></select></div>
          <div><label>Cư trú</label><select id="e_res"><option value="1" ${e.resident !== 0 ? 'selected' : ''}>Cá nhân cư trú</option><option value="0" ${e.resident === 0 ? 'selected' : ''}>Không cư trú (20%)</option></select></div></div>
        <div class="row" style="margin-top:8px">${I('e_sal', 'Lương theo HĐ (tháng)', e.salary ? fmt0(e.salary) : '')}${I('e_ins', 'Lương đóng BHXH', e.ins_salary ? fmt0(e.ins_salary) : '', 'placeholder="= lương HĐ"')}${I('e_at', 'Phụ cấp chịu thuế', e.allow_tax ? fmt0(e.allow_tax) : '')}${I('e_af', 'Phụ cấp không chịu thuế', e.allow_free ? fmt0(e.allow_free) : '')}${I('e_dep', 'Số người phụ thuộc', e.dependents || '')}</div>
        <div class="row" style="margin-top:8px"><div><label>Đóng BHXH, BHYT, BHTN</label><select id="e_isd"><option value="1" ${e.insured !== 0 ? 'selected' : ''}>Có</option><option value="0" ${e.insured === 0 ? 'selected' : ''}>Không</option></select></div>
          <div><label>Đoàn viên (trừ 1% đoàn phí)</label><select id="e_un"><option value="0">Không</option><option value="1" ${e.union_fee ? 'selected' : ''}>Có</option></select></div>
          <div><label>TK chi phí lương</label><select id="e_acc"><option value="">Mặc định</option>${expAcc.map(a => `<option value="${a.code}" ${a.code === e.exp_account ? 'selected' : ''}>${a.code} – ${esc(a.name)}</option>`).join('')}</select></div>
          ${I('e_sd', 'Ngày vào làm', e.start_date, 'type="date"')}${I('e_ed', 'Ngày nghỉ việc', e.end_date, 'type="date"')}<div><label>Trạng thái</label><select id="e_act"><option value="1">Đang làm</option><option value="0" ${e.active === 0 ? 'selected' : ''}>Đã nghỉ</option></select></div></div>
        <div class="row" style="gap:8px;margin-top:10px"><button class="pri" id="e_sv">Lưu</button>${e.id ? '<button class="danger" id="e_del">Xóa</button>' : ''}<button id="e_x">Đóng</button></div>`;
      $('#e_x').onclick = () => { el.style.display = 'none'; };
      $('#e_sv').onclick = async () => {
        const b = { code: $('#e_code').value, name: $('#e_name').value, tax_code: $('#e_tax').value, id_no: $('#e_idno').value, position: $('#e_pos').value, dept: $('#e_dept').value, contract: $('#e_ct').value, resident: $('#e_res').value,
          salary: num($('#e_sal').value), ins_salary: num($('#e_ins').value), allow_tax: num($('#e_at').value), allow_free: num($('#e_af').value), dependents: $('#e_dep').value, insured: $('#e_isd').value, union_fee: $('#e_un').value,
          exp_account: $('#e_acc').value, start_date: $('#e_sd').value, end_date: $('#e_ed').value, active: $('#e_act').value };
        try { await api(e.id ? 'PUT' : 'POST', C('/payroll/employees' + (e.id ? '/' + e.id : '')), b); toast('Đã lưu nhân viên'); route(); } catch (x) { toast(x.message, true); }
      };
      if ($('#e_del')) $('#e_del').onclick = async () => { if (!confirm('Xóa nhân viên này? (Nếu đã có bảng lương thì chuyển sang "Đã nghỉ")')) return; try { const r = await api('DELETE', C('/payroll/employees/' + e.id)); toast(r.deactivated ? 'Nhân viên đã có bảng lương: chuyển sang Đã nghỉ' : 'Đã xóa'); route(); } catch (x) { toast(x.message, true); } };
      el.scrollIntoView();
    };
    if ($('#e_add')) $('#e_add').onclick = () => form({ code: 'NV' + String(es.length + 1).padStart(3, '0') });
    $$('[data-e]').forEach(b => b.onclick = () => form(es.find(e => e.id === +b.dataset.e)));
    return done();
  }
  if (LQ.tab === 'ts') {
    const { cfg: c, defaults: d } = await api('GET', C('/payroll/cfg'));
    const F = [['std_days', 'Số ngày công chuẩn/tháng'], ['self_ded', 'Giảm trừ bản thân (đ/tháng)'], ['dep_ded', 'Giảm trừ mỗi người phụ thuộc (đ/tháng)'], ['base_wage', 'Lương cơ sở (trần BHXH, BHYT = 20 lần)'], ['region_min', 'Lương tối thiểu vùng (trần BHTN = 20 lần)'],
      ['e_bhxh', 'NLĐ đóng BHXH (%)'], ['e_bhyt', 'NLĐ đóng BHYT (%)'], ['e_bhtn', 'NLĐ đóng BHTN (%)'], ['c_bhxh', 'DN đóng BHXH gồm TNLĐ-BNN (%)'], ['c_bhyt', 'DN đóng BHYT (%)'], ['c_bhtn', 'DN đóng BHTN (%)'], ['c_kpcd', 'Kinh phí công đoàn DN đóng (%)'], ['union_rate', 'Đoàn phí đoàn viên (%)'], ['casual_rate', 'Khấu trừ HĐ thời vụ (%)'], ['casual_min', 'Ngưỡng khấu trừ HĐ thời vụ (đ/lần)']];
    page('/luong', `${H}${tabs}<div class="card" style="max-width:760px"><table><tr><th>Tham số</th><th class="n">Đang dùng</th><th class="n">Mặc định</th></tr>
      ${F.map(([k, n]) => `<tr><td>${n}</td><td class="n">${mgr ? `<input data-c="${k}" value="${c[k]}" style="width:130px;text-align:right">` : fmt(c[k])}</td><td class="n mut">${fmt(d[k])}</td></tr>`).join('')}</table>
      ${mgr ? '<button class="pri" id="c_sv" style="margin-top:10px">Lưu tham số</button>' : ''}
      <p class="mut">Mặc định theo: Luật Thuế TNCN số 109/2025/QH15 (biểu lũy tiến 5 bậc: đến 10 triệu 5%; trên 10–30 triệu 10%; trên 30–60 triệu 20%; trên 60–100 triệu 30%; trên 100 triệu 35%); Nghị quyết 110/2025/UBTVQH15 (giảm trừ 15,5 triệu và 6,2 triệu đồng/tháng); Luật BHXH số 41/2024/QH15; lương cơ sở 2.530.000 đồng từ 01/7/2026 (Nghị định 161/2026/NĐ-CP); lương tối thiểu vùng I 5.310.000 đồng (Nghị định 293/2025/NĐ-CP – vùng II 4.730.000, vùng III 4.140.000, vùng IV 3.700.000). Khi có văn bản mới, sửa tham số tại đây.</p></div>`);
    if ($('#c_sv')) $('#c_sv').onclick = async () => { const b = {}; $$('[data-c]').forEach(i => b[i.dataset.c] = i.value.replace(/\./g, '').replace(',', '.')); try { await api('PUT', C('/payroll/cfg'), b); toast('Đã lưu tham số'); route(); } catch (x) { toast(x.message, true); } };
    return done();
  }
  if (LQ.tab === 'tncn') {
    const y = (LQ.pv || LQ.ym).slice(0, 4), m = +(LQ.pv || LQ.ym).slice(5, 7);
    let from, to, label;
    if (LQ.pk === 'M') { from = `${LQ.ym}-01`; to = new Date(Date.UTC(+LQ.ym.slice(0, 4), +LQ.ym.slice(5, 7), 0)).toISOString().slice(0, 10); label = `tháng ${LQ.ym.slice(5)}/${LQ.ym.slice(0, 4)}`; }
    else if (LQ.pk === 'Q') { const q = Math.floor((+LQ.ym.slice(5, 7) - 1) / 3) + 1, yy = LQ.ym.slice(0, 4); from = `${yy}-${String(q * 3 - 2).padStart(2, '0')}-01`; to = new Date(Date.UTC(+yy, q * 3, 0)).toISOString().slice(0, 10); label = `quý ${q}/${yy}`; }
    else { const yy = LQ.ym.slice(0, 4); from = `${yy}-01-01`; to = `${yy}-12-31`; label = `năm ${yy}`; }
    void y; void m;
    const R = await api('GET', C('/payroll/pit?' + new URLSearchParams({ from, to }))), s = R.summary;
    const row = (n, v, b) => `<tr class="${b ? 'b' : ''}"><td>${n}</td><td class="n">${typeof v === 'number' ? fmt0(v) : v}</td></tr>`;
    page('/luong', `${H}${tabs}<div class="toolbar"><div><label>Kỳ</label><select id="t_k"><option value="M" ${LQ.pk === 'M' ? 'selected' : ''}>Tháng</option><option value="Q" ${LQ.pk === 'Q' ? 'selected' : ''}>Quý</option><option value="Y" ${LQ.pk === 'Y' ? 'selected' : ''}>Năm (quyết toán)</option></select></div>
      <div><label>${LQ.pk === 'M' ? 'Tháng' : 'Tháng bất kỳ trong kỳ'}</label><input type="month" id="t_m" value="${LQ.ym}"></div><span style="flex:1"></span><button id="t_p">In</button><button id="t_x">Xuất Excel</button></div>
      <div class="card" id="t_body"><div style="text-align:center"><b>${R.isYear ? 'SỐ LIỆU LẬP TỜ KHAI QUYẾT TOÁN THUẾ TNCN (Mẫu 05/QTT-TNCN) VÀ BẢNG KÊ 05-1/BK-QTT-TNCN' : 'SỐ LIỆU LẬP TỜ KHAI KHẤU TRỪ THUẾ TNCN (Mẫu 05/KK-TNCN)'}</b><br><i>Áp dụng cho tổ chức trả thu nhập từ tiền lương, tiền công – Thông tư số 89/2026/TT-BTC</i><br>Kỳ tính thuế: ${label} · Bảng lương đã lập: ${R.months.join(', ') || 'chưa có'}</div>
      <p>Tên người nộp thuế: <b>${esc(S.meta.company.name)}</b> · MST: <b>${esc(S.meta.company.tax_code || '')}</b></p>
      <table><tr><th>Chỉ tiêu</th><th class="n">Số liệu</th></tr>
      ${row('Tổng số người lao động', s.so_nld)}${row('Trong đó: cá nhân cư trú có hợp đồng lao động từ 3 tháng', s.so_cu_tru_hd)}${row('Tổng số cá nhân đã khấu trừ thuế', s.so_ca_nhan_khau_tru)}
      ${row('Tổng thu nhập chịu thuế trả cho cá nhân', s.tnct, 1)}${row('– Cá nhân cư trú có HĐLĐ', s.tnct_cu_tru_hd)}${row('– Cá nhân cư trú không có HĐLĐ hoặc HĐ dưới 3 tháng', s.tnct_thoi_vu)}${row('– Cá nhân không cư trú', s.tnct_khong_cu_tru)}
      ${row('Tổng thu nhập chịu thuế trả cho cá nhân thuộc diện phải khấu trừ thuế', s.tnct_khau_tru)}
      ${row('Tổng số thuế TNCN đã khấu trừ', s.thue, 1)}${row('– Cá nhân cư trú có HĐLĐ', s.thue_cu_tru_hd)}${row('– Cá nhân cư trú không có HĐLĐ hoặc HĐ dưới 3 tháng', s.thue_thoi_vu)}${row('– Cá nhân không cư trú', s.thue_khong_cu_tru)}
      ${row('Các khoản đóng bảo hiểm bắt buộc được trừ', s.bh)}
      ${R.isYear ? row('Tổng số thuế phải nộp sau quyết toán thay (cá nhân cư trú có HĐLĐ)', s.thue_qt, 1) + row(s.chenh_lech >= 0 ? 'Số thuế còn phải khấu trừ thêm' : 'Số thuế nộp thừa (bù trừ/hoàn cho NLĐ)', Math.abs(s.chenh_lech), 1) : ''}</table>
      <h2>Chi tiết theo cá nhân${R.isYear ? ' (bảng kê 05-1/BK-QTT-TNCN, 05-2, 05-3)' : ''}</h2><div style="overflow-x:auto"><table><tr><th>Mã</th><th>Họ tên</th><th>MST</th><th>Loại</th><th class="n">Số tháng</th><th class="n">Tổng thu nhập</th><th class="n">TN chịu thuế</th><th class="n">Bảo hiểm</th><th class="n">Giảm trừ gia cảnh</th><th class="n">Thuế đã khấu trừ</th>${R.isYear ? '<th class="n">TN tính thuế năm</th><th class="n">Thuế phải nộp năm</th><th class="n">Chênh lệch</th>' : ''}</tr>
      ${R.rows.map(r => `<tr><td>${esc(r.code)}</td><td>${esc(r.name)}${r.tax_code ? '' : ' <span class="tag warn">thiếu MST</span>'}</td><td>${esc(r.tax_code || '')}</td><td>${!r.resident ? 'Không cư trú' : r.contract === 'TV' ? 'Thời vụ' : 'HĐLĐ'}</td><td class="n">${r.months}</td><td class="n">${fmt0(r.gross)}</td><td class="n">${fmt0(r.taxable)}</td><td class="n">${fmt0(r.ins_emp)}</td><td class="n">${fmt0(R.isYear && r.ded_year ? r.ded_year : r.ded)}</td><td class="n">${fmt0(r.pit)}</td>${R.isYear ? `<td class="n">${r.ti_year !== undefined ? fmt0(r.ti_year) : ''}</td><td class="n">${r.pit_year !== undefined ? fmt0(r.pit_year) : ''}</td><td class="n">${r.diff !== undefined ? fmt0(r.diff) : ''}</td>` : ''}</tr>`).join('') || '<tr><td colspan="13" class="c mut">Chưa lập bảng lương trong kỳ</td></tr>'}</table></div>
      <p class="mut">Hạn nộp tờ khai 05/KK-TNCN: ngày 20 tháng sau (khai tháng) hoặc ngày cuối tháng đầu quý sau (khai quý); quyết toán năm: ngày cuối tháng thứ 3 sau năm (Luật Quản lý thuế). ${R.isYear ? 'Quyết toán thay: giảm trừ bản thân đủ 12 tháng, người phụ thuộc theo số tháng đã tính trên bảng lương; chỉ quyết toán thay cho NLĐ có HĐ từ 3 tháng đang làm việc tại thời điểm quyết toán và có ủy quyền – kiểm tra điều kiện từng người. ' : ''}Mã chỉ tiêu chi tiết đối chiếu trên HTKK khi lập tờ khai.</p></div>`);
    $('#t_k').onchange = e => { LQ.pk = e.target.value; route(); };
    $('#t_m').onchange = e => { if (e.target.value) { LQ.ym = e.target.value; route(); } };
    $('#t_p').onclick = () => print();
    $('#t_x').onclick = () => { const b = new Blob(['﻿<html><head><meta charset="utf-8"></head><body>' + $('#t_body').innerHTML + '</body></html>'], { type: 'application/vnd.ms-excel' }); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `TNCN_${label.replace(/[\s/]/g, '_')}.xls`; a.click(); };
    return done();
  }
  // Bảng lương tháng
  const key = S.cid + '|' + LQ.ym; if (LQ.key !== key) { LQ.inputs = null; LQ.key = key; }
  const R = LQ.inputs ? await api('POST', C(`/payroll/${LQ.ym}/preview`), { inputs: LQ.inputs }) : await api('GET', C('/payroll/' + LQ.ym));
  if (!LQ.inputs) LQ.inputs = Object.fromEntries(R.rows.map(r => [r.emp_id, { ...r.input }]));
  const T = R.tot, dirty = R.saved && JSON.stringify(Object.fromEntries(R.rows.map(r => [r.emp_id, r.input]))) !== JSON.stringify(LQ.inputs);
  const inp = (r, f, w = 100) => ed ? `<input data-i="${r.emp_id}" data-f="${f}" value="${LQ.inputs[r.emp_id]?.[f] !== undefined && LQ.inputs[r.emp_id][f] !== '' ? fmt0(LQ.inputs[r.emp_id][f]) : ''}" placeholder="${f === 'days' ? R.cfg.std_days : f === 'pit_override' ? fmt0(r.pit) : ''}" style="width:${w}px;text-align:right">` : '';
  const [yy, mm] = LQ.ym.split('-');
  page('/luong', `${H}${tabs}<div class="toolbar"><div><label>Tháng lương</label><input type="month" id="l_m" value="${LQ.ym}"></div><span style="flex:1"></span>
    ${R.saved?.voucher ? `<span class="tag req">Đã hạch toán: <a href="#/voucher/${R.saved.voucher.id}">${esc(R.saved.voucher.number)}</a></span>` : '<span class="tag">Chưa hạch toán</span>'}${dirty ? ' <span class="tag warn">Có thay đổi chưa lưu</span>' : ''}
    ${ed && R.rows.length ? `<button class="pri" id="l_post">${R.saved ? 'Lưu và hạch toán lại' : 'Lưu và hạch toán'}</button>` : ''}${ed && R.saved ? '<button class="danger" id="l_del">Xóa bảng lương</button>' : ''}<button id="l_p">In</button><button id="l_x">Xuất Excel</button></div>
    <div class="card" id="l_body" style="overflow-x:auto"><div style="text-align:center"><b>BẢNG THANH TOÁN TIỀN LƯƠNG</b><br>Tháng ${mm} năm ${yy}<br><small>${esc(S.meta.company.name)}</small></div>
    <table style="font-size:12.5px"><tr><th rowspan="2">Mã</th><th rowspan="2">Họ tên</th><th rowspan="2" class="n">Lương HĐ</th><th rowspan="2" class="n">Ngày công</th><th rowspan="2" class="n">Lương theo ngày công</th><th rowspan="2" class="n">Phụ cấp</th><th rowspan="2" class="n">Làm thêm giờ<br><small>(phần miễn thuế)</small></th><th rowspan="2" class="n">Thưởng, khác</th><th rowspan="2" class="n">Tổng thu nhập</th>
      <th colspan="4" class="c">Khấu trừ của người lao động</th><th rowspan="2" class="n">Thu nhập tính thuế</th><th rowspan="2" class="n">Thuế TNCN<br><small>(sửa tay)</small></th><th rowspan="2" class="n">Tạm ứng, khấu trừ khác</th><th rowspan="2" class="n">Thực lĩnh</th><th rowspan="2" class="n">BH, KPCĐ DN đóng</th><th rowspan="2" class="noprint">Ký nhận</th></tr>
      <tr><th class="n">BHXH</th><th class="n">BHYT</th><th class="n">BHTN</th><th class="n">Đoàn phí</th></tr>
      ${R.rows.map(r => `<tr><td>${esc(r.code)}</td><td>${esc(r.name)}${r.contract === 'TV' ? ' <small class="mut">(thời vụ)</small>' : ''}</td><td class="n">${fmt0(r.salary)}</td><td class="n">${ed ? inp(r, 'days', 50) : r.days}</td><td class="n">${fmt0(r.basic)}</td>
        <td class="n">${fmt0(r.allow_tax + r.allow_free)}${r.allow_free ? `<br><small class="mut">không chịu thuế ${fmt0(r.allow_free)}</small>` : ''}</td><td class="n">${ed ? inp(r, 'ot', 90) + '<br>' + inp(r, 'ot_free', 90) : fmt0(r.ot)}</td><td class="n">${ed ? inp(r, 'bonus', 100) : fmt0(r.bonus)}</td><td class="n"><b>${fmt0(r.gross)}</b></td>
        <td class="n">${fmt0(r.e_bhxh)}</td><td class="n">${fmt0(r.e_bhyt)}</td><td class="n">${fmt0(r.e_bhtn)}</td><td class="n">${fmt0(r.union)}</td><td class="n">${fmt0(r.ti)}</td><td class="n">${ed ? inp(r, 'pit_override', 90) : fmt0(r.pit)}</td>
        <td class="n">${ed ? inp(r, 'advance', 90) + '<br>' + inp(r, 'other_ded', 90) : fmt0(r.advance + r.other_ded)}</td><td class="n"><b>${fmt0(r.net)}</b></td><td class="n">${fmt0(r.ins_co)}</td><td class="noprint"></td></tr>`).join('') || '<tr><td colspan="19" class="c mut">Chưa có nhân viên – thêm ở thẻ Nhân viên</td></tr>'}
      ${R.rows.length ? `<tr class="b"><td colspan="4">Tổng cộng</td><td class="n">${fmt0(T.basic)}</td><td class="n">${fmt0(T.allow_tax + T.allow_free)}</td><td class="n">${fmt0(T.ot)}</td><td class="n">${fmt0(T.bonus)}</td><td class="n">${fmt0(T.gross)}</td><td class="n">${fmt0(T.e_bhxh)}</td><td class="n">${fmt0(T.e_bhyt)}</td><td class="n">${fmt0(T.e_bhtn)}</td><td class="n">${fmt0(T.union)}</td><td class="n">${fmt0(T.ti)}</td><td class="n">${fmt0(T.pit)}</td><td class="n">${fmt0(T.advance + T.other_ded)}</td><td class="n">${fmt0(T.net)}</td><td class="n">${fmt0(T.ins_co)}</td><td class="noprint"></td></tr>` : ''}</table>
    <p class="mut noprint">Ô nhập: ngày công (bỏ trống = ${R.cfg.std_days} ngày); làm thêm giờ: dòng trên là tổng tiền, dòng dưới là phần trả cao hơn so với giờ làm bình thường được miễn thuế; thuế TNCN: bỏ trống để phần mềm tự tính; dòng trên cột khấu trừ là tạm ứng (TK 141), dòng dưới là khấu trừ khác (TK 1388).
    Hạch toán: Nợ TK chi phí / Có ${R.acc.salary} (tổng thu nhập); Nợ TK chi phí / Có ${R.acc.bhxh}, ${R.acc.bhyt}, ${R.acc.bhtn}, ${R.acc.kpcd} (phần DN đóng); Nợ ${R.acc.salary} / Có ${R.acc.bhxh}, ${R.acc.bhyt}, ${R.acc.bhtn} (phần NLĐ), Có ${R.acc.pit} (thuế TNCN). Chi trả lương lập ở Nghiệp vụ khác/Phiếu chi: Nợ ${R.acc.salary} / Có 111, 112. TK chi phí mặc định ${R.acc.exp}, đổi theo từng nhân viên.</p>
    <div class="print-only" style="display:flex;justify-content:space-around;margin-top:20px;text-align:center"><div><b>Người lập biểu</b><br><i>(Ký, họ tên)</i></div><div><b>Kế toán trưởng</b><br><i>(Ký, họ tên)</i></div><div><b>Giám đốc</b><br><i>(Ký, họ tên, đóng dấu)</i></div></div></div>`);
  $('#l_m').onchange = e => { if (e.target.value) { LQ.ym = e.target.value; route(); } };
  $('#l_p').onclick = () => print();
  $('#l_x').onclick = () => { const b = new Blob(['﻿<html><head><meta charset="utf-8"></head><body>' + $('#l_body').innerHTML.replace(/<input[^>]*value="([^"]*)"[^>]*>/g, '$1') + '</body></html>'], { type: 'application/vnd.ms-excel' }); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `BangLuong_${LQ.ym}.xls`; a.click(); };
  $$('[data-i]').forEach(el => el.onchange = () => { const o = LQ.inputs[el.dataset.i] = LQ.inputs[el.dataset.i] || {}; const v = el.value.trim(); if (v === '') delete o[el.dataset.f]; else o[el.dataset.f] = el.dataset.f === 'days' ? +v.replace(',', '.') || 0 : num(v); route(); });
  if ($('#l_post')) $('#l_post').onclick = async () => { try { const r = await api('POST', C('/payroll/' + LQ.ym), { inputs: LQ.inputs }); toast('Đã lưu bảng lương và hạch toán (' + r.lines + ' dòng)'); LQ.key = ''; route(); } catch (x) { toast(x.message, true); } };
  if ($('#l_del')) $('#l_del').onclick = async () => { if (!confirm('Xóa bảng lương và chứng từ hạch toán của tháng này?')) return; try { await api('DELETE', C('/payroll/' + LQ.ym)); LQ.key = ''; route(); } catch (x) { toast(x.message, true); } };
  done();
});

route();
