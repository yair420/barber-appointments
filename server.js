// שרת תורים למספרה. בלי תלויות חיצוניות: Node 22.13 ומעלה.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const L = require('./docs/logic.js');

const PORT = +(process.env.PORT || 3000);
const PASSWORD = process.env.ADMIN_PASSWORD || '';
const DB_FILE = process.env.DB_FILE || path.join(__dirname, 'barber.db');
const SECURE = process.env.NODE_ENV === 'production';
// שם הכותרת שבה הפרוקסי של שירות האחסון שולח את כתובת הלקוח
const IP_HEADER = (process.env.IP_HEADER || '').toLowerCase();

if (PASSWORD.length < 10) {
  console.error('חסרה סיסמת מנהל. הגדירו ADMIN_PASSWORD באורך 10 תווים לפחות.');
  process.exit(1);
}

const db = new DatabaseSync(DB_FILE);
db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS settings (id INTEGER PRIMARY KEY CHECK (id = 1), json TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS bookings (
    id TEXT PRIMARY KEY, token TEXT NOT NULL, date TEXT NOT NULL, time TEXT NOT NULL, dur INTEGER NOT NULL,
    name TEXT NOT NULL, phone TEXT NOT NULL, created TEXT NOT NULL, UNIQUE (date, time));
  CREATE TABLE IF NOT EXISTS blocks (date TEXT NOT NULL, time TEXT NOT NULL, dur INTEGER NOT NULL, PRIMARY KEY (date, time));
  CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, expires INTEGER NOT NULL);
`);
db.prepare('INSERT OR IGNORE INTO settings VALUES (1, ?)').run(JSON.stringify(L.DEFAULTS));

const sha = s => crypto.createHash('sha256').update(String(s)).digest();
const same = (a, b) => crypto.timingSafeEqual(sha(a), sha(b));

function fullState() {
  const today = L.now().date;
  return {
    settings: JSON.parse(db.prepare('SELECT json FROM settings WHERE id = 1').get().json),
    blocks: db.prepare('SELECT date, time, dur FROM blocks WHERE date >= ? ORDER BY date, time').all(today),
    busy: db.prepare('SELECT id, date, time, dur, name, phone FROM bookings WHERE date >= ? ORDER BY date, time').all(today)
  };
}
// ללקוחות: רק מה תפוס, בלי שמות וטלפונים
function publicState() {
  const s = fullState();
  return { ...s, busy: s.busy.map(({ date, time, dur }) => ({ date, time, dur })) };
}

const buckets = new Map();
function limit(key, max, ms) {
  const t = Date.now();
  const list = (buckets.get(key) || []).filter(x => t - x < ms);
  if (list.length >= max) throw fail(429, 'יותר מדי ניסיונות. נסו שוב בעוד כמה דקות.');
  list.push(t);
  buckets.set(key, list);
}
setInterval(() => {
  const t = Date.now();
  for (const [k, v] of buckets) if (t - v[v.length - 1] > 36e5) buckets.delete(k);
  db.prepare('DELETE FROM sessions WHERE expires < ?').run(t);
}, 6e5).unref();

const fail = (code, msg) => Object.assign(new Error(msg), { code, safe: true });
const ipOf = req => (IP_HEADER && req.headers[IP_HEADER]) || req.socket.remoteAddress;
const cookieOf = req => (/(?:^|;\s*)sid=([a-f0-9]{64})/.exec(req.headers.cookie || '') || [])[1];

function isAdmin(req) {
  const sid = cookieOf(req);
  if (!sid) return false;
  return !!db.prepare('SELECT 1 FROM sessions WHERE hash = ? AND expires > ?').get(sha(sid).toString('hex'), Date.now());
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    if (!/^application\/json/.test(req.headers['content-type'] || '')) return reject(fail(415, 'בקשה לא תקינה.'));
    let size = 0;
    const parts = [];
    req.on('data', c => { size += c.length; if (size > 1e4) { reject(fail(413, 'הבקשה גדולה מדי.')); req.destroy(); } else parts.push(c); });
    req.on('end', () => {
      try {
        const v = JSON.parse(Buffer.concat(parts).toString('utf8'));
        if (!v || typeof v !== 'object') throw 0;
        resolve(v);
      } catch { reject(fail(400, 'בקשה לא תקינה.')); }
    });
    req.on('error', reject);
  });
}
const rule = fn => { try { return fn(); } catch (e) { throw fail(400, e.message); } };
const cookie = (v, age) => `sid=${v}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}${SECURE ? '; Secure' : ''}`;

const open = {
  'POST /api/book': (req, b) => {
    limit('book:' + ipOf(req), 10, 36e5);
    // הבדיקה והשמירה סינכרוניות, ולכן שני לקוחות לא יכולים לתפוס אותה שעה
    const x = rule(() => L.check(fullState(), b, L.now()));
    const id = crypto.randomUUID(), token = crypto.randomBytes(24).toString('hex');
    db.prepare('INSERT INTO bookings VALUES (?,?,?,?,?,?,?,?)').run(id, token, x.date, x.time, x.dur, x.name, x.phone, new Date().toISOString());
    return { id, token, date: x.date, time: x.time };
  },
  'POST /api/cancel': (req, b) => {
    limit('cancel:' + ipOf(req), 20, 36e5);
    const row = db.prepare('SELECT token FROM bookings WHERE id = ?').get(String(b.id));
    if (row && !same(row.token, b.token)) throw fail(403, 'אין הרשאה לבטל את התור הזה.');
    if (row) db.prepare('DELETE FROM bookings WHERE id = ?').run(String(b.id));
    return { ok: true };
  },
  'POST /api/login': (req, b, res) => {
    limit('login:' + ipOf(req), 8, 9e5);
    if (!same(b.password || '', PASSWORD)) throw fail(401, 'הסיסמה שגויה.');
    const sid = crypto.randomBytes(32).toString('hex');
    db.prepare('INSERT INTO sessions VALUES (?, ?)').run(sha(sid).toString('hex'), Date.now() + 12 * 36e5);
    res.setHeader('Set-Cookie', cookie(sid, 43200));
    return fullState();
  },
  'POST /api/logout': (req, b, res) => {
    const sid = cookieOf(req);
    if (sid) db.prepare('DELETE FROM sessions WHERE hash = ?').run(sha(sid).toString('hex'));
    res.setHeader('Set-Cookie', cookie('', 0));
    return { ok: true };
  }
};
const admin = {
  'POST /api/admin/settings': (req, b) => {
    const s = rule(() => L.cleanSettings(b));
    db.prepare('UPDATE settings SET json = ? WHERE id = 1').run(JSON.stringify(s));
    return fullState();
  },
  'POST /api/admin/block': (req, b) => {
    const st = fullState(), x = rule(() => L.cleanBlock(st, b));
    if (x.on) db.prepare('INSERT OR REPLACE INTO blocks VALUES (?,?,?)').run(x.date, x.time, x.dur);
    else st.blocks.filter(k => L.blockHits(k, x)).forEach(k => db.prepare('DELETE FROM blocks WHERE date = ? AND time = ?').run(k.date, k.time));
    return fullState();
  },
  'POST /api/admin/cancel': (req, b) => {
    db.prepare('DELETE FROM bookings WHERE id = ?').run(String(b.id));
    return fullState();
  }
};

const PUB = path.join(__dirname, 'docs');
const files = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/scene.js': ['scene.js', 'text/javascript; charset=utf-8'],
  '/logic.js': ['logic.js', 'text/javascript; charset=utf-8'],
  '/three.min.js': ['three.min.js', 'text/javascript; charset=utf-8']
};

const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  const send = (code, obj) => {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(obj));
  };
  try {
    const url = req.url.split('?')[0], key = req.method + ' ' + url;
    if (req.method === 'GET' && files[url]) {
      let body = fs.readFileSync(path.join(PUB, files[url][0]));
      if (url === '/') body = body.toString('utf8').replace('data-mode="demo"', 'data-mode="live"');
      res.writeHead(200, { 'Content-Type': files[url][1], 'Cache-Control': url === '/three.min.js' ? 'public, max-age=604800' : 'no-cache' });
      return res.end(body);
    }
    if (key === 'GET /api/state') return send(200, publicState());
    if (key === 'GET /api/admin') return isAdmin(req) ? send(200, fullState()) : send(401, { error: 'צריך להתחבר.' });
    if (open[key]) return send(200, open[key](req, await readBody(req), res));
    if (admin[key]) {
      if (!isAdmin(req)) return send(401, { error: 'צריך להתחבר מחדש.' });
      return send(200, admin[key](req, await readBody(req), res));
    }
    send(404, { error: 'לא נמצא.' });
  } catch (e) {
    if (!e.safe) console.error(e);
    if (!res.headersSent) send(e.safe ? e.code : 500, { error: e.safe ? e.message : 'תקלה בשרת. נסו שוב.' });
  }
});
server.listen(PORT, () => console.log('פועל בכתובת http://localhost:' + PORT));
