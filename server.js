// שרת תורים למספרה. הנתונים נשמרים ב־Postgres דרך Prisma.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { PrismaClient } = require('@prisma/client');
const { PrismaPg } = require('@prisma/adapter-pg');
const L = require('./docs/logic.js');

const PORT = +(process.env.PORT || 3000);
const PASSWORD = process.env.ADMIN_PASSWORD || '';
const SECURE = process.env.NODE_ENV === 'production';
// שם הכותרת שבה הפרוקסי של שירות האחסון שולח את כתובת הלקוח
const IP_HEADER = (process.env.IP_HEADER || '').toLowerCase();

if (PASSWORD.length < 10) {
  console.error('חסרה סיסמת מנהל. הגדירו ADMIN_PASSWORD באורך 10 תווים לפחות.');
  process.exit(1);
}

if (!process.env.DATABASE_URL) {
  console.error('חסר DATABASE_URL: מחרוזת החיבור למסד הנתונים.');
  process.exit(1);
}

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL, max: 5, connectionTimeoutMillis: 10000 }) });

const sha = s => crypto.createHash('sha256').update(String(s)).digest();
const hex = s => sha(s).toString('hex');
const same = (a, b) => crypto.timingSafeEqual(sha(a), sha(b));

async function load(c) {
  const where = { date: { gte: L.now().date } }, orderBy = [{ date: 'asc' }, { time: 'asc' }];
  const row = await c.setting.findUnique({ where: { id: 1 } });
  const blocks = await c.block.findMany({ where, orderBy });
  const busy = await c.booking.findMany({ where, orderBy, select: { id: true, date: true, time: true, dur: true, name: true, phone: true } });
  return { settings: row.data, blocks, busy };
}

// היומן נשמר בזיכרון עד דקה כדי לחסוך פניות למסד. כל שינוי מנקה אותו
let cache = null, version = 0;
async function fullState() {
  if (cache && Date.now() - cache.at < 6e4) return cache.state;
  const v = version, state = await load(db);
  if (v === version) cache = { at: Date.now(), state };
  return state;
}
const changed = () => { version++; cache = null; };

// שינויים ביומן רצים אחד אחרי השני, גם אם יש כמה שרתים, ולכן אי אפשר לתפוס אותה שעה פעמיים
async function change(fn) {
  try {
    return await db.$transaction(async t => {
      await t.$executeRaw`SELECT pg_advisory_xact_lock(7001)`;
      return fn(t, await load(t));
    }, { maxWait: 10000, timeout: 15000 });
  } finally { changed(); }
}

// ללקוחות: רק מה תפוס, בלי שמות וטלפונים
async function publicState() {
  const s = await fullState();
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
  db.session.deleteMany({ where: { expires: { lt: new Date() } } }).catch(e => console.error(e));
}, 6e5).unref();

const fail = (code, msg) => Object.assign(new Error(msg), { code, safe: true });
const ipOf = req => (IP_HEADER && req.headers[IP_HEADER]) || req.socket.remoteAddress;
const cookieOf = req => (/(?:^|;\s*)sid=([a-f0-9]{64})/.exec(req.headers.cookie || '') || [])[1];

async function isAdmin(req) {
  const sid = cookieOf(req);
  if (!sid) return false;
  return !!await db.session.findFirst({ where: { hash: hex(sid), expires: { gt: new Date() } } });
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
  'POST /api/book': async (req, b) => {
    limit('book:' + ipOf(req), 10, 36e5);
    const token = crypto.randomBytes(24).toString('hex');
    const row = await change((t, state) => {
      const x = rule(() => L.check(state, b, L.now()));
      return t.booking.create({ data: { ...x, tokenHash: hex(token) } });
    });
    return { id: row.id, token, date: row.date, time: row.time };
  },
  'POST /api/cancel': async (req, b) => {
    limit('cancel:' + ipOf(req), 20, 36e5);
    const id = String(b.id), row = await db.booking.findUnique({ where: { id } });
    if (row && !same(row.tokenHash, hex(b.token))) throw fail(403, 'אין הרשאה לבטל את התור הזה.');
    if (row) { await db.booking.deleteMany({ where: { id } }); changed(); }
    return { ok: true };
  },
  'POST /api/login': async (req, b, res) => {
    limit('login:' + ipOf(req), 8, 9e5);
    if (!same(b.password || '', PASSWORD)) throw fail(401, 'הסיסמה שגויה.');
    const sid = crypto.randomBytes(32).toString('hex');
    await db.session.create({ data: { hash: hex(sid), expires: new Date(Date.now() + 12 * 36e5) } });
    const state = await fullState();
    res.setHeader('Set-Cookie', cookie(sid, 43200));
    return state;
  },
  'POST /api/logout': async (req, b, res) => {
    const sid = cookieOf(req);
    if (sid) await db.session.deleteMany({ where: { hash: hex(sid) } });
    res.setHeader('Set-Cookie', cookie('', 0));
    return { ok: true };
  }
};
const admin = {
  'POST /api/admin/settings': async (req, b) => {
    const data = rule(() => L.cleanSettings(b));
    await change(t => t.setting.update({ where: { id: 1 }, data: { data } }));
    return fullState();
  },
  'POST /api/admin/block': async (req, b) => {
    await change(async (t, state) => {
      const x = rule(() => L.cleanBlock(state, b)), key = { date: x.date, time: x.time };
      if (x.on) await t.block.upsert({ where: { date_time: key }, create: { ...key, dur: x.dur }, update: { dur: x.dur } });
      else for (const k of state.blocks.filter(k => L.blockHits(k, x))) await t.block.deleteMany({ where: { date: k.date, time: k.time } });
    });
    return fullState();
  },
  'POST /api/admin/cancel': async (req, b) => {
    await db.booking.deleteMany({ where: { id: String(b.id) } });
    changed();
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
    // בלי פנייה למסד, כי שירות האחסון בודק את הכתובת הזו כל הזמן
    if (key === 'GET /healthz') return send(200, { ok: true });
    if (key === 'GET /api/state') return send(200, await publicState());
    if (key === 'GET /api/admin') return await isAdmin(req) ? send(200, await fullState()) : send(401, { error: 'צריך להתחבר.' });
    if (open[key]) return send(200, await open[key](req, await readBody(req), res));
    if (admin[key]) {
      if (!await isAdmin(req)) return send(401, { error: 'צריך להתחבר מחדש.' });
      return send(200, await admin[key](req, await readBody(req), res));
    }
    send(404, { error: 'לא נמצא.' });
  } catch (e) {
    if (!e.safe) console.error(e);
    if (!res.headersSent) send(e.safe ? e.code : 500, { error: e.safe ? e.message : 'תקלה בשרת. נסו שוב.' });
  }
});

async function main() {
  await db.setting.createMany({ data: [{ id: 1, data: L.DEFAULTS }], skipDuplicates: true });
  server.listen(PORT, () => console.log('פועל בכתובת http://localhost:' + PORT));
}
main().catch(e => { console.error('החיבור למסד הנתונים נכשל. בדקו את DATABASE_URL ושהרצתם npm run build.\n', e.message); process.exit(1); });

process.on('SIGTERM', () => server.close(() => db.$disconnect().finally(() => process.exit(0))));
