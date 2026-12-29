// כללי היומן. אותו קובץ רץ בדפדפן ובשרת, כדי ששניהם יסכימו מה פנוי.
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.Logic = make();
})(typeof self !== 'undefined' ? self : this, function () {
  const TZ = 'Asia/Jerusalem';
  const DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
  const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
  const MAX_PER_PHONE = 2;

  const DEFAULTS = {
    name: 'המספרה',
    slot: 30,
    brk: ['12:00', '13:00'],
    // אינדקס 0 = יום ראשון. null = סגור
    week: [['09:00', '15:00'], ['09:00', '15:00'], ['09:00', '15:00'], ['09:00', '15:00'], ['09:00', '15:00'], ['09:00', '15:00'], null]
  };

  const pad = n => String(n).padStart(2, '0');
  const mins = t => +t.slice(0, 2) * 60 + +t.slice(3, 5);
  const hhmm = m => pad(Math.floor(m / 60)) + ':' + pad(m % 60);
  const isTime = t => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
  const utc = d => new Date(d + 'T00:00:00Z');
  const iso = d => d.toISOString().slice(0, 10);
  const isDate = d => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d) && !isNaN(utc(d)) && iso(utc(d)) === d;
  const addDays = (d, n) => { const x = utc(d); x.setUTCDate(x.getUTCDate() + n); return iso(x); };
  const dow = d => utc(d).getUTCDay();

  function addMonth(d) {
    const [y, m, day] = d.split('-').map(Number);
    const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return iso(new Date(Date.UTC(y, m, Math.min(day, last))));
  }

  // השעה תמיד לפי ישראל, גם אם השרת או הטלפון באזור זמן אחר
  function now(at) {
    const p = {};
    new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
      .formatToParts(at || new Date()).forEach(x => { p[x.type] = x.value; });
    return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
  }

  function range(today) {
    const out = [], end = addMonth(today);
    for (let d = today; d <= end; d = addDays(d, 1)) out.push(d);
    return out;
  }

  const hits = (a, aLen, b, bLen) => a < b + bLen && b < a + aLen;

  // כל השעות של יום אחד, עם המצב של כל אחת: free / taken / blocked / past
  function daySlots(state, date, at) {
    const s = state.settings, w = s.week[dow(date)];
    if (!w) return [];
    const out = [], end = mins(w[1]);
    const blocks = state.blocks.filter(b => b.date === date);
    const busy = state.busy.filter(b => b.date === date);
    const hasBreak = s.brk[0] && s.brk[1];
    for (let m = mins(w[0]); m + s.slot <= end; m += s.slot) {
      if (hasBreak && hits(m, s.slot, mins(s.brk[0]), mins(s.brk[1]) - mins(s.brk[0]))) continue;
      const time = hhmm(m);
      let st = 'free';
      if (blocks.some(b => !b.time || hits(m, s.slot, mins(b.time), b.dur))) st = 'blocked';
      if (busy.some(b => hits(m, s.slot, mins(b.time), b.dur))) st = 'taken';
      if (date < at.date || (date === at.date && time <= at.time)) st = 'past';
      out.push({ time, st });
    }
    return out;
  }

  // מחזיר מספר נייד ישראלי מנורמל (05XXXXXXXX) או null
  function phone(v) {
    if (!/^[\d\s()+\-.]+$/.test(String(v || ''))) return null;
    let d = String(v).replace(/\D/g, '');
    if (d.startsWith('00972')) d = d.slice(2);
    if (d.startsWith('972')) d = '0' + d.slice(3).replace(/^0/, '');
    if (!/^05[0-689]\d{7}$/.test(d)) return null;
    if (/^(\d)\1{6}$/.test(d.slice(3))) return null;
    return d;
  }
  const showPhone = p => p.slice(0, 3) + '-' + p.slice(3, 6) + '-' + p.slice(6);

  const longDate = d => `יום ${DAYS[dow(d)]}, ${+d.slice(8)} ב${MONTHS[+d.slice(5, 7) - 1]}`;

  // בודק בקשת תור. זורק שגיאה בעברית או מחזיר תור נקי לשמירה
  function check(state, input, at) {
    const i = input || {};
    const name = String(i.name || '').replace(/\s+/g, ' ').trim();
    if (name.length < 2 || name.length > 40) throw new Error('צריך שם באורך 2 עד 40 תווים.');
    const ph = phone(i.phone);
    if (!ph) throw new Error('מספר הנייד לא תקין. דוגמה: 052-123-4567.');
    if (!isDate(i.date) || i.date < at.date || i.date > addMonth(at.date)) throw new Error('אפשר לקבוע תור עד חודש קדימה.');
    const slot = daySlots(state, i.date, at).find(x => x.time === i.time);
    if (!slot || slot.st !== 'free') throw new Error('השעה הזו כבר לא פנויה. בחרו שעה אחרת.');
    const mine = state.busy.filter(b => b.phone === ph && (b.date > at.date || (b.date === at.date && b.time > at.time)));
    if (mine.length >= MAX_PER_PHONE) throw new Error(`כבר יש ${MAX_PER_PHONE} תורים עתידיים על המספר הזה.`);
    return { date: i.date, time: i.time, dur: state.settings.slot, name, phone: ph };
  }

  function cleanSettings(v) {
    const s = v || {};
    const name = String(s.name || '').trim().slice(0, 30);
    if (!name) throw new Error('צריך שם למספרה.');
    const slot = +s.slot;
    if (!Number.isInteger(slot) || slot < 10 || slot > 180) throw new Error('אורך התור צריך להיות בין 10 ל־180 דקות.');
    const b = Array.isArray(s.brk) ? s.brk : ['', ''];
    let brk = ['', ''];
    if (b[0] || b[1]) {
      if (!isTime(b[0]) || !isTime(b[1]) || b[0] >= b[1]) throw new Error('בהפסקה, שעת הסיום צריכה להיות אחרי ההתחלה.');
      brk = [b[0], b[1]];
    }
    if (!Array.isArray(s.week) || s.week.length !== 7) throw new Error('חסרות שעות פתיחה.');
    const week = s.week.map((w, i) => {
      if (!w) return null;
      if (!isTime(w[0]) || !isTime(w[1]) || w[0] >= w[1]) throw new Error(`ביום ${DAYS[i]}, שעת הסגירה צריכה להיות אחרי הפתיחה.`);
      return [w[0], w[1]];
    });
    return { name, slot, brk, week };
  }

  // בודק חסימה או פתיחה של שעה (או יום שלם כשאין שעה)
  function cleanBlock(state, v) {
    const b = v || {};
    if (!isDate(b.date)) throw new Error('תאריך לא תקין.');
    if (b.time && !isTime(b.time)) throw new Error('שעה לא תקינה.');
    return { date: b.date, time: b.time || '', dur: b.time ? state.settings.slot : 1440, on: !!b.on };
  }
  const blockHits = (b, x) => b.date === x.date && (x.time ? !!b.time && hits(mins(b.time), b.dur, mins(x.time), x.dur) : !b.time);

  return { TZ, DAYS, MONTHS, DEFAULTS, now, range, dow, addDays, addMonth, daySlots, phone, showPhone, longDate, check, cleanSettings, cleanBlock, blockHits, isDate };
});
