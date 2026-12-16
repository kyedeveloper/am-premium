'use strict';

const $ = id => document.getElementById(id);
const vp = $('vp');
const BASE = location.origin;
const HISTORY_KEY = 'zk-history';

let state = { user: null, quota: 20, premium: false, seq: 1, keyShown: false, apiKey: '', invoice: null, poll: null };

/* ---------- util ---------- */

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(BASE + path, {
    method,
    credentials: 'same-origin',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = {};
  try { data = await res.json(); } catch { /* kosong */ }
  return { ok: res.ok, status: res.status, data };
}

function toast(msg, bad) {
  const t = $('toast');
  t.textContent = msg;
  t.className = 'toast show' + (bad ? ' bad' : '');
  clearTimeout(toast._h);
  toast._h = setTimeout(() => { t.className = 'toast'; }, 2400);
}

const isEmail = v => /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test((v || '').trim());

function stamp() {
  return new Date().toLocaleTimeString('id-ID', { hour12: false }).slice(0, 5);
}

function logTo(el, txt, cls) {
  const d = document.createElement('div');
  d.innerHTML = '<span class="t">' + stamp() + '</span> ' +
    (cls ? '<span class="' + cls + '">' + escapeHtml(txt) + '</span>' : escapeHtml(txt));
  el.appendChild(d);
  el.scrollTop = el.scrollHeight;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function reason(status, message) {
  if (status === 401) return '401 LOGIN_REQUIRED · masuk dulu';
  if (status === 403) return '403 · bukan hak lo';
  if (status === 429) return '429 ' + (message || 'QUOTA_EXCEEDED') + ' · reset 00:00 WIB';
  return (status || 500) + ' ' + (message || 'GAGAL');
}

/* ---------- tema & aksen ---------- */

vp.dataset.theme = localStorage.getItem('zk-theme') || 'light';
vp.dataset.accent = localStorage.getItem('zk-accent') || 'violet';

const syncTheme = () => document.querySelectorAll('[data-theme-set]')
  .forEach(b => b.setAttribute('aria-pressed', String(b.dataset.themeSet === vp.dataset.theme)));
const syncAccent = () => document.querySelectorAll('[data-accent]')
  .forEach(b => b.setAttribute('aria-pressed', String(b.dataset.accent === vp.dataset.accent)));

function setTheme(t) {
  vp.dataset.theme = t;
  localStorage.setItem('zk-theme', t);
  syncTheme();
}

syncTheme();
syncAccent();
$('tgl').onclick = () => setTheme(vp.dataset.theme === 'dark' ? 'light' : 'dark');
document.querySelectorAll('[data-theme-set]').forEach(b => { b.onclick = () => setTheme(b.dataset.themeSet); });
document.querySelectorAll('[data-accent]').forEach(b => {
  b.onclick = () => {
    vp.dataset.accent = b.dataset.accent;
    localStorage.setItem('zk-accent', vp.dataset.accent);
    syncAccent();
  };
});

/* ---------- reveal & counter ---------- */

const io = new IntersectionObserver(entries => entries.forEach(e => {
  if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
}), { threshold: .12, rootMargin: '0px 0px -40px' });
document.querySelectorAll('.rv').forEach(el => io.observe(el));
requestAnimationFrame(() => vp.classList.add('loaded'));

function countUp(el, target) {
  let n = 0;
  const step = Math.max(1, Math.round(target / 30));
  const iv = setInterval(() => {
    n = Math.min(target, n + step);
    el.textContent = n.toLocaleString('id-ID');
    if (n >= target) clearInterval(iv);
  }, 22);
}

const cio = new IntersectionObserver(entries => entries.forEach(e => {
  if (!e.isIntersecting) return;
  const el = e.target;
  el.dataset.count = el.dataset.count || '0';
  countUp(el, Number(el.dataset.count));
  cio.unobserve(el);
}), { threshold: .5 });
document.querySelectorAll('[data-count]').forEach(el => cio.observe(el));

/* ---------- render state ---------- */

function paintQuota() {
  const logged = Boolean(state.user);
  const label = !logged ? 'login dulu' : (state.premium ? 'tanpa batas' : state.quota + ' / 20');

  $('sess-plan').textContent = logged ? (state.premium ? 'premium' : 'free') : 'tamu';
  $('sess-quota').textContent = label;
  $('sess-bar').style.width = logged ? (state.premium ? 100 : (state.quota / 20) * 100) + '%' : '0%';
  $('cbar-quota').textContent = logged ? (state.premium ? 'kuota ∞' : 'kuota ' + state.quota) : 'kuota —';

  $('ac-q').textContent = state.premium ? '∞' : state.quota;
  $('ac-q-txt').textContent = state.premium ? 'tanpa batas' : state.quota + ' / 20';
  $('ac-bar').style.width = state.premium ? 100 : (state.quota / 20) * 100 + '%';
  $('ac-pak').textContent = state.premium ? 'premium' : 'free';
  $('ac-today').textContent = readHistory().filter(h => h.tanggal === todayKey()).length;
}

function todayKey() {
  return new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
}

function readHistory() {
  try { return JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]'); } catch { return []; }
}

function pushHistory(entry) {
  const list = readHistory();
  list.unshift(entry);
  localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, 100)));
}

function showLoggedOut() {
  $('acct-out').hidden = false;
  $('acct-in').hidden = true;
  $('acct-badge').textContent = 'private';
  $('sess-login').textContent = 'masuk ke akun';
  $('owner').hidden = true;
}

function showLoggedIn() {
  $('acct-out').hidden = true;
  $('acct-in').hidden = false;
  $('acct-badge').textContent = 'aktif';
  $('sess-login').textContent = 'sesi aktif';
  $('ac-em').textContent = state.user.email;
  $('ac-key').textContent = state.keyShown ? state.apiKey : 'am_••••••••••••••••••••••••';
  paintQuota();
}

async function refreshMe() {
  const { ok, data } = await api('/api/auth/me');
  const user = ok ? data.user : null;

  if (!user) {
    state.user = null;
    showLoggedOut();
    paintQuota();
    return;
  }

  state.user = user;
  state.premium = Boolean(user.premium || user.plan === 'premium');
  state.quota = Number(data.quota?.remaining ?? user.quota ?? 20);
  showLoggedIn();
  paintQuota();
  loadOwnerPanel();
}

async function loadOwnerPanel() {
  const { ok, data } = await api('/api/admin/stats');
  if (!ok) { $('owner').hidden = true; return; }
  $('owner').hidden = false;
  $('ow-users').dataset.count = data.totalUsers || 0;
  $('ow-today').dataset.count = data.injectToday || 0;
  countUp($('ow-users'), data.totalUsers || 0);
  countUp($('ow-today'), data.injectToday || 0);
}

/* ---------- lab tabs ---------- */

document.querySelectorAll('.labtabs button').forEach(b => {
  b.onclick = () => {
    document.querySelectorAll('.labtabs button').forEach(x => x.setAttribute('aria-selected', String(x === b)));
    document.querySelectorAll('.pane').forEach(p => { p.hidden = p.id !== 'pane-' + b.dataset.pane; });
  };
});

$('newmail').onclick = async () => {
  const prov = $('ml-prov').value;
  logTo($('ml-out'), 'POST /api/lab?action=mail step=new provider=' + prov);
  const { ok, data } = await api('/api/lab?action=mail', { method: 'POST', body: { step: 'new', provider: prov } });
  if (!ok) { logTo($('ml-out'), reason(data.status || 0, data.message), 'bad'); return; }
  const addr = data.address || data.email || data.items?.[0]?.address;
  $('addr').innerHTML = '<b>' + escapeHtml(addr || '—') + '</b>';
  logTo($('ml-out'), 'alamat dibuat: ' + (addr || '—'), 'ok');
};

$('sh-go') && ($('sh-go').onclick = runShell);
async function runShell() {
  const lang = $('sh-lang').value;
  const files = [{ name: 'main', content: $('sh-code').value || 'echo hello' }];
  logTo($('sh-out'), 'exec ' + lang);
  const { ok, data } = await api('/api/lab?action=exec', { method: 'POST', body: { lang, files } });
  if (!ok) { logTo($('sh-out'), reason(data.status || 0, data.message), 'bad'); return; }
  logTo($('sh-out'), data.stdout || '(kosong)', 'ok');
  if (data.stderr) logTo($('sh-out'), data.stderr, 'warn');
}

$('dl-go').onclick = async () => {
  const url = $('dl-url').value.trim();
  if (!url) return;
  logTo($('dl-out'), 'dl ' + url);
  const { ok, data } = await api('/api/lab?action=dl', { method: 'POST', body: { url, format: $('dl-fmt').value } });
  if (!ok) { logTo($('dl-out'), reason(data.status || 0, data.message), 'bad'); return; }
  (data.items || []).forEach(it => logTo($('dl-out'), it.label + ' → ' + it.url, 'ok'));
  if (!(data.items || []).length) logTo($('dl-out'), 'tidak ada hasil', 'warn');
};

$('md-go').onclick = () => {
  const url = $('md-url').value.trim();
  if (!url) return;
  logTo($('md-out'), 'proxy → ' + url, 'ok');
  window.open('/api/lab?action=proxy&url=' + encodeURIComponent(url), '_blank');
};

$('mg-go').onclick = async () => {
  const q = $('mg-q').value.trim();
  if (!q) return;
  logTo($('mg-out'), 'cari manga: ' + q);
  const { ok, data } = await api('/api/lab?action=manga', { method: 'POST', body: { step: 'search', q } });
  if (!ok) { logTo($('mg-out'), reason(data.status || 0, data.message), 'bad'); return; }
  (data.items || []).slice(0, 8).forEach(it => logTo($('mg-out'), it.title + ' — ' + (it.source || ''), 'ok'));
};

$('ms-go').onclick = async () => {
  const q = $('ms-q').value.trim();
  if (!q) return;
  logTo($('ms-out'), 'cari lagu: ' + q);
  const { ok, data } = await api('/api/lab?action=music', { method: 'POST', body: { step: 'search', q } });
  if (!ok) { logTo($('ms-out'), reason(data.status || 0, data.message), 'bad'); return; }
  (data.items || []).slice(0, 8).forEach(it => logTo($('ms-out'), it.title + ' — ' + (it.artist || ''), 'ok'));
};

/* ---------- snippet ---------- */

const snippets = {
  js: "await fetch('/api/inject', {\n  method: 'POST',\n  headers: { 'Content-Type': 'application/json', 'x-api-key': 'am_xxxxxxxx' },\n  body: JSON.stringify({ email, oobCode: 'OOB_CODE', orderId: 'VIP-00001' }),\n});",
  py: "import requests\nrequests.post('https://www.juikoprem.my.id/api/inject',\n  json={'email': email, 'oobCode': 'OOB_CODE', 'orderId': 'VIP-00001'},\n  headers={'x-api-key': 'am_xxxxxxxx'})",
  curl: "curl -X POST https://www.juikoprem.my.id/api/inject \\\n  -H 'Content-Type: application/json' \\\n  -H 'x-api-key: am_xxxxxxxx' \\\n  -d '{\"email\":\"buyer@email.com\",\"oobCode\":\"OOB_CODE\",\"orderId\":\"VIP-00001\"}'",
  php: "<?php\n$c = curl_init('https://www.juikoprem.my.id/api/inject');\ncurl_setopt_array($c, [\n  CURLOPT_POSTFIELDS => json_encode(['email'=>$e,'oobCode'=>$code,'orderId'=>'VIP-00001']),\n  CURLOPT_HTTPHEADER => ['Content-Type:application/json','x-api-key:am_xxxxxxxx'],\n  CURLOPT_RETURNTRANSFER => true,\n]);\necho curl_exec($c);",
};

document.querySelectorAll('.tabs [data-code]').forEach(b => {
  b.onclick = () => {
    document.querySelectorAll('.tabs [data-code]').forEach(x => x.setAttribute('aria-selected', String(x === b)));
    $('code').textContent = snippets[b.dataset.code];
  };
});
$('code').textContent = snippets.js;

/* ---------- order id ---------- */

document.querySelectorAll('[data-oid]').forEach(b => {
  b.onclick = () => {
    document.querySelectorAll('[data-oid]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    $('oid').value = b.dataset.oid === 'acak'
      ? 'ZUKAI-VIP-' + String(Math.floor(10000 + Math.random() * 89999))
      : 'ZUKAI-VIP-' + String(state.seq).padStart(5, '0');
  };
});

/* ---------- oobCode ---------- */

function oobOf(raw) {
  const v = (raw || '').trim();
  if (!v) return '';
  try {
    const u = new URL(v);
    const inner = u.searchParams.get('link') || u.searchParams.get('continueUrl');
    if (inner) {
      try { return new URL(inner).searchParams.get('oobCode') || ''; } catch { /* lanjut */ }
    }
    return u.searchParams.get('oobCode') || '';
  } catch {
    const m = v.match(/oobCode=([^&]+)/);
    return m ? decodeURIComponent(m[1]) : '';
  }
}

const em = $('em'), oob = $('oob'), btnT = $('transmit'), btnI = $('inject');
let sent = false;

em.addEventListener('input', () => {
  const bad = em.value.length > 3 && !isEmail(em.value);
  em.classList.toggle('bad', bad);
  $('em-err').textContent = bad ? 'format email tidak valid.' : '';
  $('valid').textContent = isEmail(em.value) ? 'ok' : '';
});

oob.addEventListener('input', () => {
  const code = oobOf(oob.value);
  $('oob-err').textContent = oob.value && !code ? 'oobCode tidak ditemukan.' : (code ? 'oobCode terbaca' : '');
  btnI.disabled = !(sent && code);
});

btnT.onclick = async () => {
  if (!isEmail(em.value)) {
    $('em-err').textContent = 'format email tidak valid.';
    em.classList.add('bad');
    return;
  }
  btnT.disabled = true;
  logTo($('term'), 'POST /api/magic-link → ' + em.value.trim());

  const { ok, status, data } = await api('/api/magic-link', { method: 'POST', body: { email: em.value.trim() } });

  if (!ok) {
    btnT.disabled = false;
    logTo($('term'), reason(status, data.message), 'bad');
    toast('gagal kirim magic link', true);
    return;
  }

  sent = true;
  btnT.textContent = 'terkirim';
  $('hint').textContent = 'ambil link dari inbox, tempel di bawah';
  logTo($('term'), 'magic link terkirim, cek inbox', 'warn');
  toast('magic link dikirim');
  btnI.disabled = !oobOf(oob.value);
};

btnI.onclick = async () => {
  const code = oobOf(oob.value);
  if (!code) return;

  btnI.disabled = true;
  $('hint').textContent = 'jangan tutup tab ini';
  $('pg').style.width = '35%';
  logTo($('term'), 'POST /api/inject → ' + $('oid').value);

  const { ok, status, data } = await api('/api/inject', {
    method: 'POST',
    body: { email: em.value.trim(), oobCode: code, orderId: $('oid').value },
  });

  $('pg').style.width = '100%';

  if (!ok) {
    logTo($('term'), reason(status, data.message), 'bad');
    toast(status === 429 ? 'kuota habis' : 'inject gagal', true);
    if (status === 429 && data.quota) { state.quota = Number(data.quota.remaining ?? 0); paintQuota(); }
    btnI.disabled = false;
    setTimeout(() => { $('pg').style.width = '0%'; }, 900);
    return;
  }

  logTo($('term'), 'emailLinkSignin → idToken', 'ok');
  logTo($('term'), 'verifyPurchase 200 OK', 'ok');
  logTo($('term'), 'premium aktif · order ' + data.orderId, 'ok');

  state.quota = Number(data.quota?.remaining ?? state.quota);
  state.seq += 1;
  paintQuota();
  pushHistory({ order: data.orderId, email: em.value.trim(), tanggal: todayKey(), waktu: new Date().toISOString() });

  $('hint').textContent = 'selesai';
  btnT.disabled = false;
  btnT.textContent = 'transmit';
  btnI.textContent = 'inject lagi';
  btnI.disabled = false;
  toast('premium aktif');
  setTimeout(() => { $('pg').style.width = '0%'; }, 900);
};

/* ---------- antrian ---------- */

const qin = $('qin'), qwrap = $('qwrap');

function queueCount() {
  const n = qin.value.split('\n').filter(x => x.trim()).length;
  $('qcount').textContent = n > 30 ? '30 / 30 · ' + (n - 30) + ' dibuang' : n + ' / 30 baris';
}

qin.addEventListener('input', queueCount);

async function runRow(row, index) {
  const st = row.querySelector('.st');
  const mail = row.dataset.mail;
  st.className = 'st run';
  st.textContent = 'jalan';

  const orderId = 'ZUKAI-VIP-' + String(state.seq + index).padStart(5, '0');
  const { ok, status, data } = await api('/api/magic-link', { method: 'POST', body: { email: mail } });

  if (!ok) {
    st.className = 'st bad';
    st.textContent = status === 429 ? 'limit' : 'gagal';
    if (!row.querySelector('button')) {
      const btn = document.createElement('button');
      btn.textContent = 'ulang';
      btn.onclick = () => runRow(row, index);
      row.appendChild(btn);
    }
    return;
  }

  st.className = 'st ok';
  st.textContent = 'sukses';
  pushHistory({ order: orderId, email: mail, tanggal: todayKey(), waktu: new Date().toISOString() });
}

$('qstart').onclick = async () => {
  const list = qin.value.split('\n').map(x => x.trim()).filter(Boolean).slice(0, 30);
  if (!list.length) { qin.focus(); return; }

  qwrap.innerHTML = '';
  const rows = list.map((mail, i) => {
    const row = document.createElement('div');
    row.className = 'qrow';
    row.dataset.mail = mail;
    row.innerHTML = '<span class="idx">' + String(i + 1).padStart(2, '0') + '</span><span>' +
      escapeHtml(mail) + '</span><span class="st">menunggu</span>';
    qwrap.appendChild(row);
    return row;
  });

  toast(list.length + ' email masuk antrian');

  for (let i = 0; i < rows.length; i++) {
    if (!isEmail(list[i])) {
      const st = rows[i].querySelector('.st');
      st.className = 'st bad';
      st.textContent = 'format';
      continue;
    }
    await runRow(rows[i], i);
    await new Promise(r => setTimeout(r, 1200));
  }

  state.seq += rows.length;
  paintQuota();
};

$('qclear').onclick = () => {
  qin.value = '';
  queueCount();
  qwrap.innerHTML = '<p class="qempty">Belum ada antrian. Baris gagal bisa dicoba ulang sendiri.</p>';
};

/* ---------- auth ---------- */

document.querySelectorAll('[data-auth]').forEach(b => {
  b.onclick = () => {
    document.querySelectorAll('[data-auth]').forEach(x => x.setAttribute('aria-selected', String(x === b)));
    $('auth-pw').hidden = b.dataset.auth !== 'pw';
    $('auth-otp').hidden = b.dataset.auth !== 'otp';
    $('auth-err').textContent = '';
  };
});

$('pw-go').onclick = async () => {
  const email = $('pw-em').value.trim();
  const password = $('pw-pass').value;
  if (!isEmail(email)) { $('auth-err').textContent = 'format email tidak valid.'; return; }

  const { ok, status, data } = await api('/api/auth/login', { method: 'POST', body: { email, password } });
  if (!ok) { $('auth-err').textContent = reason(status, data.message); return; }

  $('auth-err').textContent = '';
  $('pw-pass').value = '';
  await refreshMe();
  toast('masuk sebagai ' + email);
};

$('otp-send').onclick = async () => {
  const email = $('otp-em').value.trim();
  if (!isEmail(email)) { $('auth-err').textContent = 'format email tidak valid.'; return; }

  const { ok, status, data } = await api('/api/auth/request-code', { method: 'POST', body: { email } });
  if (!ok) { $('auth-err').textContent = reason(status, data.message); return; }

  $('otp-row').hidden = false;
  $('auth-err').textContent = 'kode dikirim, cek inbox.';
};

$('otp-go').onclick = async () => {
  const email = $('otp-em').value.trim();
  const code = $('otp-code').value.trim();
  if (code.length !== 6) { $('auth-err').textContent = 'kode harus 6 digit.'; return; }

  const { ok, status, data } = await api('/api/auth/verify-code', { method: 'POST', body: { email, code } });
  if (!ok) { $('auth-err').textContent = reason(status, data.message); return; }

  await refreshMe();
  toast('masuk sebagai ' + email);
};

$('ac-out-btn').onclick = async () => {
  await api('/api/auth/logout', { method: 'POST' });
  state.user = null;
  state.premium = false;
  state.quota = 20;
  showLoggedOut();
  paintQuota();
  toast('keluar');
};

$('sess-login').onclick = () => {
  $('akun').scrollIntoView({ behavior: 'smooth', block: 'start' });
  setTimeout(() => $('pw-em').focus({ preventScroll: true }), 500);
};

$('ac-csv').onclick = () => {
  const rows = [['order_id', 'email', 'tanggal', 'waktu']].concat(
    readHistory().map(h => [h.order, h.email, h.tanggal, h.waktu])
  );
  const csv = rows.map(r => r.map(v => '"' + String(v).replace(/"/g, '""') + '"').join(',')).join('\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'riwayat.csv';
  a.click();
  URL.revokeObjectURL(url);
  toast('riwayat diekspor');
};

$('key-show').onclick = () => {
  state.keyShown = !state.keyShown;
  $('ac-key').textContent = state.keyShown ? (state.apiKey || '—') : 'am_••••••••••••••••••••••••';
  $('key-show').textContent = state.keyShown ? 'sembunyi' : 'lihat';
};

$('key-rot').onclick = async () => {
  const { ok, status, data } = await api('/api/auth/key', { method: 'POST' });
  if (!ok) { toast(reason(status, data.message), true); return; }
  state.apiKey = data.key || data.apiKey || '';
  state.keyShown = true;
  $('ac-key').textContent = state.apiKey;
  $('key-show').textContent = 'sembunyi';
  toast('key baru dibuat, key lama dicabut');
};

/* ---------- pembayaran ---------- */

const sheet = $('pay-sheet');

async function openPay() {
  if (!state.user) { toast('masuk dulu buat beli premium', true); $('sess-login').click(); return; }
  if (state.premium) { toast('akun lo sudah premium'); return; }

  const { ok, status, data } = await api('/api/payment/create', { method: 'POST' });
  if (!ok) { toast(reason(status, data.message), true); return; }

  state.invoice = data.id;
  $('qr').src = data.qr || '';
  $('poll').textContent = 'menunggu pembayaran…';
  sheet.hidden = false;

  let tick = 0;
  clearInterval(state.poll);
  state.poll = setInterval(async () => {
    tick += 1;
    $('poll').textContent = 'cek status… ' + tick * 3 + 's';
    const r = await api('/api/payment/status?id=' + encodeURIComponent(state.invoice));
    if (!r.ok) return;
    if (r.data.invoice?.status === 'paid') {
      clearInterval(state.poll);
      sheet.hidden = true;
      toast('pembayaran lunas, premium aktif');
      await refreshMe();
    }
    if (tick > 100) { clearInterval(state.poll); $('poll').textContent = 'invoice kedaluwarsa'; }
  }, 3000);
}

$('plan-prem').onclick = openPay;
$('plan-free').onclick = () => toast('20 inject gratis per hari, tanpa kartu');
$('pay-cancel').onclick = () => { sheet.hidden = true; clearInterval(state.poll); };

/* ---------- owner ---------- */

$('grant').onclick = async () => {
  const email = $('ow-email').value.trim();
  if (!isEmail(email)) { toast('email nggak valid', true); return; }
  const { ok, status, data } = await api('/api/admin/grant', {
    method: 'POST',
    body: { email, days: Number($('ow-days').value) },
  });
  if (!ok) { toast(reason(status, data.message), true); return; }
  toast('premium di-grant sampai ' + new Date(data.premiumUntil).toLocaleDateString('id-ID'));
};

$('banner').onclick = async () => {
  const text = $('ow-banner').value.trim();
  if (!text) return;
  const { ok, status, data } = await api('/api/admin/announcement', { method: 'POST', body: { text } });
  if (!ok) { toast(reason(status, data.message), true); return; }
  $('announce').textContent = text;
  $('announce').hidden = false;
  toast('banner dipasang');
};

$('mt-on').onclick = () => setMaintenance(true);
$('mt-off').onclick = () => setMaintenance(false);

async function setMaintenance(active) {
  const { ok, status, data } = await api('/api/admin/maintenance', { method: 'POST', body: { active } });
  if (!ok) { toast(reason(status, data.message), true); return; }
  $('mt-on').setAttribute('aria-pressed', String(active));
  $('mt-off').setAttribute('aria-pressed', String(!active));
  $('mtchip').hidden = !active;
  toast('maintenance ' + (active ? 'on' : 'off'));
}

/* ---------- lokal ---------- */

$('clr').onclick = () => {
  localStorage.removeItem(HISTORY_KEY);
  $('cache').textContent = '0 B';
  $('clr').textContent = 'terbersihkan';
  setTimeout(() => { $('clr').textContent = 'bersihkan'; }, 1600);
  toast('cache lokal dibersihkan');
};

$('exp').onclick = () => {
  const data = {
    tema: vp.dataset.theme,
    aksen: vp.dataset.accent,
    riwayat: readHistory(),
    waktu: new Date().toISOString(),
  };
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'zukai-lokal.json';
  a.click();
  URL.revokeObjectURL(url);
  toast('data lokal diekspor');
};

/* ---------- boot ---------- */

(async function boot() {
  $('term').innerHTML = '';
  logTo($('term'), 'zukai_kernel v9.0.1 · mount /api/inject ok');
  logTo($('term'), 'menunggu email target');

  const h = await api('/api/health');
  if (h.ok && h.data?.version) $('ver').textContent = 'v' + h.data.version;

  const ann = await api('/api/admin/announcement');
  if (ann.ok && ann.data?.text) {
    $('announce').textContent = ann.data.text;
    $('announce').hidden = false;
  }

  const mt = await api('/api/admin/maintenance');
  if (mt.ok) $('mtchip').hidden = !mt.data?.active;

  await refreshMe();
})();
