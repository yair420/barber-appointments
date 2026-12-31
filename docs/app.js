{
const L = window.Logic, $ = id => document.getElementById(id), panel = $('panel');
const esc = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const live = document.documentElement.dataset.mode === 'live';
const still = matchMedia('(prefers-reduced-motion:reduce)').matches;
const box = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { } } };

// ---------- גישה לנתונים: שרת אמיתי, או הדגמה בדפדפן ----------
async function call(url, body) {
  let r;
  try { r = await fetch(url, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}); }
  catch { throw new Error('אין חיבור לשרת. בדקו את הרשת ונסו שוב.'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.error || 'משהו השתבש. נסו שוב.'), { code: r.status });
  return d;
}
const remote = {
  state: () => call('/api/state'), book: b => call('/api/book', b), cancel: b => call('/api/cancel', b),
  login: p => call('/api/login', { password: p }), logout: () => call('/api/logout', {}), admin: () => call('/api/admin'),
  block: b => call('/api/admin/block', b), settings: s => call('/api/admin/settings', s), kill: id => call('/api/admin/cancel', { id })
};
function demoStore() {
  let s = box.get('barber-demo', null);
  if (!s || s.v !== 3) { // גרסה 3: שעות 9 עד 15, בלי שישי. תורים וחסימות שהמשתמש יצר נשמרים
    s = { v: 3, settings: { ...JSON.parse(JSON.stringify(L.DEFAULTS)), ...(s ? { name: s.settings.name } : {}) }, blocks: s ? s.blocks : [], busy: s ? s.busy.filter(b => !b.id.startsWith('ex')) : [] };
    const at = L.now();
    L.range(at.date).slice(0, 9).forEach((d, i) => L.daySlots(s, d, at).forEach((x, j) => {
      if (x.st === 'free' && (i * 5 + j * 7) % 4 === 0) s.busy.push({ id: `ex${i}-${j}`, date: d, time: x.time, dur: 30, name: `לקוח לדוגמה ${s.busy.length + 1}`, phone: '05555501' + String(s.busy.length + 10).slice(-2) });
    }));
  }
  const save = () => { box.set('barber-demo', s); return JSON.parse(JSON.stringify(s)); };
  return {
    state: async () => save(), admin: async () => save(), login: async () => save(), logout: async () => { },
    book: async b => { const x = L.check(s, b, L.now()), id = 'd' + Date.now(); s.busy.push({ id, ...x }); save(); return { id, token: id, date: x.date, time: x.time }; },
    cancel: async b => { s.busy = s.busy.filter(x => x.id !== b.id); save(); }, kill: async id => { s.busy = s.busy.filter(x => x.id !== id); return save(); },
    settings: async v => { s.settings = L.cleanSettings(v); return save(); },
    block: async b => { const x = L.cleanBlock(s, b); s.blocks = s.blocks.filter(k => !L.blockHits(k, x)); if (x.on) s.blocks.push({ date: x.date, time: x.time, dur: x.dur }); return save(); }
  };
}
const api = live ? remote : demoStore();
$('demo').hidden = live;

// ---------- מצב ----------
let data = null, ui = { view: 'book', step: 'date', date: '', time: '', name: '', phone: '', aDate: '' }, last = null, busy = false, dir = '', timer = 0;
const S = () => window.Scene3D || { view() { }, date() { }, time() { } };
const STEPS = ['date', 'time', 'details', 'done'];
const free = d => L.daySlots(data, d, L.now()).filter(x => x.st === 'free').length;
const mine = () => { const n = L.now(); return box.get('barber-mine', []).filter(m => m.date > n.date || (m.date === n.date && m.time > n.time)); };

function calendar(cell) {
  const days = L.range(L.now().date);
  let h = L.DAYS.map((d, i) => `<b><abbr title="${d}" style="text-decoration:none">${'אבגדהוש'[i]}׳</abbr></b>`).join('');
  h += days.map((d, i) => {
    const c = cell(d), at = i ? '' : `style="grid-column:${L.dow(d) + 1}"`;
    return `<button type="button" data-date="${d}" ${at} class="${c.cls || ''}" ${c.off ? 'disabled' : ''} aria-pressed="${!!c.sel}" aria-label="${L.longDate(d)}, ${c.say}">${+d.slice(8)}${i === 0 || d.endsWith('-01') ? '.' + +d.slice(5, 7) : ''}<small>${c.note}</small></button>`;
  }).join('');
  return `<div class="cal">${h}</div>`;
}

// ---------- מסך הלקוח ----------
const screens = {
  date() {
    return `<h1 tabindex="-1">באיזה יום נוח לך להסתפר?</h1>
      <p class="mute">היומן פתוח עד ${L.longDate(L.addMonth(L.now().date))}. המספר הקטן הוא כמות השעות הפנויות, ויום עם קו חוצה סגור או מלא.</p>
      ${calendar(d => { const n = free(d), sel = d === ui.date; return { off: !n, sel, cls: sel ? 'sel' : '', note: n || '', say: n ? `${n} שעות פנויות` : 'אין שעות פנויות' }; })}
      ${mineHtml()}`;
  },
  time() {
    const list = L.daySlots(data, ui.date, L.now()).filter(x => x.st !== 'past');
    const say = { taken: 'תפוס', blocked: 'לא זמין' };
    return `<div><button type="button" class="link" data-go="date">חזרה לבחירת יום</button><h1 tabindex="-1">${L.longDate(ui.date)}</h1></div>
      <p class="mute">כל תור נמשך ${data.settings.slot} דקות.</p>
      <div class="slots">${list.map((x, i) => `<button type="button" style="--i:${i}" data-time="${x.time}" class="${x.time === ui.time && x.st === 'free' ? 'sel' : ''}" ${x.st === 'free' ? '' : 'disabled'}>${x.time}${x.st === 'free' ? '' : `<small>${say[x.st]}</small>`}</button>`).join('')}</div>
      <p class="err" role="alert" id="msg"></p>${list.some(x => x.st === 'free') ? '' : '<p>לא נשארו שעות פנויות ביום הזה. בחרו יום אחר.</p>'}`;
  },
  details() {
    return `<div><button type="button" class="link" data-go="time">חזרה לבחירת שעה</button><h1 tabindex="-1">על שם מי התור?</h1></div>
      <p class="pick">${L.longDate(ui.date)}, בשעה ${ui.time}</p>
      <form id="form" novalidate class="step" style="animation:none">
        <label>שם מלא<input id="name" autocomplete="name" maxlength="40" value="${esc(ui.name)}"></label>
        <label>טלפון נייד<input id="phone" type="tel" inputmode="tel" autocomplete="tel" maxlength="20" placeholder="052-123-4567" aria-describedby="phoneHint" value="${esc(ui.phone)}"></label>
        <p class="mute" id="phoneHint">חובה. מספר ישראלי שמתחיל ב־05. הוא מוצג רק לספר.</p>
        <p class="err" role="alert" id="msg"></p>
        <button class="go" id="send">קביעת התור</button>
      </form>`;
  },
  done() {
    return `<h1 tabindex="-1">${live ? 'התור נקבע' : 'התור נקבע (הדגמה)'}</h1>
      <div class="ticket"><b>${last.time}</b><span>${L.longDate(last.date)}</span><span>${esc(last.name)}</span></div>
      <p class="mute">אם משהו השתנה, אפשר לבטל מכאן, מאותו מכשיר.</p>
      <div class="row"><button type="button" class="go" data-new>סיום</button></div>${mineHtml()}`;
  }
};
function mineHtml() {
  const m = mine();
  return m.length ? `<section class="mine"><h2>התורים שלך</h2>${m.map(x => `<div class="row"><span>${L.longDate(x.date)}, ${esc(x.time)}</span><button type="button" class="warn" data-cancel="${esc(x.id)}">ביטול התור</button></div>`).join('')}<p class="err" role="alert" id="mineMsg"></p></section>` : '';
}

// ---------- מסך הספר ----------
function loginHtml() {
  return `<div class="step"><h1 tabindex="-1">כניסת הספר</h1><form id="login" class="col" style="max-width:360px"><label>סיסמה<input id="password" type="password" autocomplete="current-password"></label><p class="err" role="alert" id="msg"></p><div class="row"><button class="go">כניסה</button><button type="button" data-exit>חזרה</button></div></form></div>`;
}
function adminHtml() {
  const at = L.now(), d = ui.aDate, slots = L.daySlots(data, d, at), all = data.blocks.some(b => b.date === d && !b.time), list = data.busy.filter(b => b.date === d).sort((a, b) => a.time < b.time ? -1 : 1);
  const s = data.settings, count = x => data.busy.filter(b => b.date === x).length;
  return `<div class="row top"><h1 tabindex="-1">ניהול היומן</h1><button type="button" data-exit>${live ? 'יציאה' : 'חזרה למסך הלקוח'}</button></div>
  <p class="err" role="alert" id="msg"></p>
  <div class="two"><section class="col">
    ${calendar(x => { const n = count(x), shut = data.blocks.some(b => b.date === x && !b.time) || !s.week[L.dow(x)], sel = x === d; return { sel, cls: sel ? 'sel' : shut ? 'shut' : '', note: shut ? (n ? 'סגור·' + n : 'סגור') : n || '', say: (shut ? 'סגור, ' : '') + n + ' תורים' }; })}
    <p class="mute">המספר הקטן הוא כמות התורים שנקבעו באותו יום.</p>
    <h2>תורים ב${L.longDate(d)}</h2>
    <div>${list.map(b => `<div class="bk"><div class="row"><span><b>${esc(b.time)}</b> ${esc(b.name)}</span><a href="tel:${esc(b.phone)}" dir="ltr">${esc(L.showPhone(b.phone))}</a></div><div class="row"><span></span><button type="button" class="warn" data-kill="${esc(b.id)}">ביטול התור</button></div></div>`).join('') || '<p class="mute">אין תורים ביום הזה.</p>'}</div>
  </section><section class="col">
    <h2>זמינות ב${L.longDate(d)}</h2>
    ${s.week[L.dow(d)] ? `<div><button type="button" id="dayBtn" class="${all ? 'go' : 'warn'}" data-day="${all ? '' : 1}">${all ? 'פתיחת היום לתורים' : 'חסימת כל היום'}</button></div>
    ${list.length && all ? `<p class="warn"><b>${list.length === 1 ? 'תור אחד עדיין רשום' : list.length + ' תורים עדיין רשומים'} ביום הזה. חסימה לא מבטלת תורים קיימים.</b></p>` : ''}
    ${all ? '' : `<p class="mute">לחיצה על שעה חוסמת או פותחת אותה.</p><div class="slots">${slots.map(x => `<button type="button" style="animation:none" data-slot="${x.time}" data-on="${x.st === 'blocked' ? '' : 1}" class="${x.st === 'blocked' ? 'shut' : ''}" ${x.st === 'taken' || x.st === 'past' ? 'disabled' : ''}>${x.time}<small>${{ free: 'פתוח', blocked: 'חסום', taken: 'יש תור', past: 'עבר' }[x.st]}</small></button>`).join('')}</div>`}` : '<p>המספרה סגורה בקביעות ביום הזה. אפשר לשנות זאת בשעות הפתיחה.</p>'}
    <h2 style="margin-top:18px">שעות פתיחה קבועות</h2>
    <form id="settings" class="col" novalidate>
      <div>${L.DAYS.map((n, i) => { const w = s.week[i]; return `<div class="wk"><label><input type="checkbox" id="w${i}" ${w ? 'checked' : ''}>${n}</label><input type="time" id="f${i}" aria-label="פתיחה, ${n}" value="${w ? w[0] : '09:00'}" ${w ? '' : 'disabled'}><input type="time" id="t${i}" aria-label="סגירה, ${n}" value="${w ? w[1] : '15:00'}" ${w ? '' : 'disabled'}></div>`; }).join('<div style="height:6px"></div>')}</div>
      <div class="pair"><label>הפסקה יומית מ־<input type="time" id="b0" value="${s.brk[0]}"></label><label>עד<input type="time" id="b1" value="${s.brk[1]}"></label></div>
      <div class="pair"><label>אורך תור<select id="slot">${[...new Set([15, 20, 30, 40, 45, 60, s.slot])].sort((a, b) => a - b).map(m => `<option value="${m}" ${m === s.slot ? 'selected' : ''}>${m} דקות</option>`).join('')}</select></label><label>שם המספרה<input id="shopName" maxlength="30" value="${esc(s.name)}"></label></div>
      <p class="err" role="status" id="setMsg"></p><button class="go">שמירת השעות</button>
    </form></section></div>`;
}

// ---------- ציור ----------
let adminIn = false;
function draw(focus) {
  document.body.classList.toggle('adm', ui.view === 'admin');
  document.body.classList.toggle('form', ui.view === 'book' && ui.step === 'details');
  if (!data) return;
  $('shop').textContent = data.settings.name;
  if (ui.view === 'admin') panel.innerHTML = adminIn ? adminHtml() : loginHtml();
  else {
    const i = STEPS.indexOf(ui.step);
    panel.className = dir;
    panel.innerHTML = `<div class="steps" role="img" aria-label="שלב ${Math.min(i + 1, 3)} מתוך 3">${[0, 1, 2].map(k => `<span class="${k < i ? 'on' : ''}"></span>`).join('')}</div><div class="step">${screens[ui.step]()}</div>`;
    if (i < 3) requestAnimationFrame(() => { const e = panel.querySelectorAll('.steps span')[i]; if (e) e.classList.add('on'); });
    S().view(ui.step); S().time(ui.time);
    if (ui.date) S().date(ui.date);
    if (ui.step === 'details') { checkPhone(false); }
  }
  if (focus) { scrollTo({ top: 0, behavior: still ? 'auto' : 'smooth' }); panel.querySelector('h1')?.focus({ preventScroll: true }); }
}
function go(step) { clearTimeout(timer); dir = STEPS.indexOf(step) < STEPS.indexOf(ui.step) ? 'back' : ''; ui.step = step; draw(true); }
const say = (id, t) => { const e = $(id); if (e) e.textContent = t; };
function fixStep() { // אם השעה שנבחרה נתפסה בינתיים
  if (ui.step === 'done' && !last) ui.step = 'date';
  if ((ui.step === 'time' || ui.step === 'details') && !L.range(L.now().date).includes(ui.date)) ui.step = 'date';
  if (ui.step === 'details' && !L.daySlots(data, ui.date, L.now()).some(x => x.time === ui.time && x.st === 'free')) { ui.step = 'time'; ui.time = ''; return true; }
}
async function refresh() {
  if (!data || busy || (ui.view === 'admin' && !adminIn)) return;
  try {
    const n = await (ui.view === 'admin' ? api.admin() : api.state());
    if (busy || JSON.stringify(n) === JSON.stringify(data)) return;
    if (ui.view === 'admin' && panel.contains(document.activeElement) && document.activeElement.closest('#settings')) return;
    data = n;
    if (ui.view === 'book' && ui.step === 'details') { if (fixStep()) { draw(true); say('msg', 'השעה שבחרת נתפסה הרגע. בחרו שעה אחרת.'); } }
    else if (ui.step !== 'done' || ui.view === 'admin') { const y = scrollY; draw(); scrollTo(0, y); }
  } catch (e) { if (e.code === 401) { adminIn = false; draw(true); } }
}
function checkPhone(strict) {
  const e = $('phone'), ok = !!L.phone(e.value);
  e.classList.toggle('good', ok);
  if (ok || !strict) e.removeAttribute('aria-invalid'); else e.setAttribute('aria-invalid', 'true');
  return ok;
}
async function act(fn, id = 'msg') { // פעולה אחת בכל רגע, עם הודעת שגיאה במקום הנכון
  if (busy) return; busy = true;
  try { return await fn(); }
  catch (e) { if (e.code === 401 && adminIn) { adminIn = false; draw(true); } say($(id) ? id : 'msg', e.message); }
  finally { busy = false; }
}
// הודעה קופצת קצרה אחרי שינוי שנשמר בהצלחה
let toastT = 0;
function toast(t) { const e = $('toast'); if (!e) return; e.textContent = t; e.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('show'), 3000); }
async function adminDo(fn) { await act(async () => { data = await fn(); const y = scrollY; draw(); scrollTo(0, y); toast('השינויים נשמרו'); }); }
// ביטול דורש לחיצה שנייה
function sure(b) { if (b.dataset.sure) return true; b.dataset.sure = 1; const t = b.textContent; b.textContent = 'לחצו שוב לאישור הביטול'; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = t; } }, 4000); return false; }

panel.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.date && ui.view === 'admin') { ui.aDate = d.date; const y = scrollY; draw(); scrollTo(0, y); panel.querySelector(`[data-date="${d.date}"]`).focus({ preventScroll: true }); }
  else if (d.date || d.time) {
    // רגע קצר לראות את לוח השנה או השעון זזים, ואז ממשיכים
    const step = d.date ? 'time' : 'details';
    if (d.date) { if (d.date !== ui.date) ui.time = ''; ui.date = d.date; S().date(d.date); } else { ui.time = d.time; S().time(d.time); }
    b.parentElement.querySelector('.sel')?.classList.remove('sel'); b.classList.add('sel');
    clearTimeout(timer); timer = setTimeout(() => go(step), still ? 0 : 620);
  }
  else if (d.go) go(d.go);
  else if ('new' in d) { ui.date = ui.time = ''; go('date'); }
  else if (d.cancel) { if (sure(b)) act(async () => { const m = mine().find(x => x.id === d.cancel); await api.cancel({ id: m.id, token: m.token }); box.set('barber-mine', mine().filter(x => x.id !== m.id)); data = await api.state(); ui.date = ui.time = ''; dir = 'back'; ui.step = 'date'; draw(true); }, 'mineMsg'); }
  else if (d.kill) { if (sure(b)) adminDo(() => api.kill(d.kill)); }
  else if ('day' in d) adminDo(() => api.block({ date: ui.aDate, on: !!d.day }));
  else if (d.slot) adminDo(() => api.block({ date: ui.aDate, time: d.slot, on: !!d.on }));
  else if ('exit' in d) act(async () => { if (adminIn) await api.logout(); adminIn = false; ui.view = 'book'; data = await api.state(); history.replaceState(null, '', '#book'); fixStep(); draw(true); });
});
panel.addEventListener('input', e => {
  if (e.target.id === 'name') ui.name = e.target.value;
  if (e.target.id === 'phone') { ui.phone = e.target.value; checkPhone(false); say('msg', ''); }
  const w = /^w(\d)$/.exec(e.target.id); if (w) for (const k of 'ft') $(k + w[1]).disabled = !e.target.checked;
});
panel.addEventListener('focusout', e => { if (e.target.id === 'phone' && e.target.value) { if (!checkPhone(true)) say('msg', 'מספר הנייד לא תקין. דוגמה: 052-123-4567.'); } });
panel.addEventListener('submit', async e => {
  e.preventDefault();
  if (e.target.id === 'form') {
    if (ui.name.trim().length < 2) { say('msg', 'צריך למלא שם.'); return $('name').focus(); }
    if (!checkPhone(true)) { say('msg', 'צריך מספר נייד ישראלי תקין. דוגמה: 052-123-4567.'); return $('phone').focus(); }
    const btn = $('send'); btn.disabled = true; btn.textContent = 'קובעים…';
    const r = await act(() => api.book({ date: ui.date, time: ui.time, name: ui.name, phone: ui.phone }));
    if (r) { last = { ...r, name: ui.name.trim() }; box.set('barber-mine', [...mine(), r]); try { data = await api.state(); } catch { } go('done'); }
    else { btn.disabled = false; btn.textContent = 'קביעת התור'; const t = $('msg').textContent; try { data = await api.state(); if (fixStep()) { dir = 'back'; draw(true); say('msg', t); } } catch { } }
  }
  if (e.target.id === 'login') act(async () => { data = await api.login($('password').value); adminIn = true; ui.aDate = L.now().date; draw(true); });
  if (e.target.id === 'settings') act(async () => {
    const v = { name: $('shopName').value, slot: +$('slot').value, brk: [$('b0').value, $('b1').value], week: L.DAYS.map((_, i) => $('w' + i).checked ? [$('f' + i).value, $('t' + i).value] : null) };
    data = await api.settings(v); const y = scrollY; draw(); scrollTo(0, y); say('setMsg', 'השעות נשמרו. תורים שכבר נקבעו לא השתנו.'); toast('השינויים נשמרו');
  }, 'setMsg');
});
async function openAdmin() {
  clearTimeout(timer); ui.view = 'admin'; history.replaceState(null, '', '#admin');
  try { data = await api.admin(); adminIn = true; } catch { adminIn = false; }
  ui.aDate = L.range(L.now().date).includes(ui.aDate) ? ui.aDate : L.now().date; draw(true);
}
$('toAdmin').addEventListener('click', openAdmin);

const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ ui, last }));
async function start(saved) {
  if (saved?.ui) { ui = { ...ui, ...saved.ui }; last = saved.last || null; }
  try {
    data = await api.state(); fixStep();
    if (ui.view === 'admin' || location.hash === '#admin') await openAdmin(); else draw();
  } catch (e) {
    panel.innerHTML = `<div class="col"><h1>היומן לא נטען</h1><p>${esc(e.message)}</p><div><button type="button" class="go" id="retry">ניסיון נוסף</button></div></div>`;
    $('retry').addEventListener('click', () => start(saved));
  }
}
if (hot?.ready) hot.ready(start); else start(hot?.data);
addEventListener('load', () => { if (data && ui.view === 'book') { S().view(ui.step); S().time(ui.time); if (ui.date) S().date(ui.date); } });
setInterval(() => { if (!document.hidden) refresh(); }, 30000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
}
