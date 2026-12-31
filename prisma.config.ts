import { defineConfig } from 'prisma/config';

try { process.loadEnvFile(); } catch { /* אין קובץ .env, למשל בשרת */ }

// מיגרציות צריכות חיבור ישיר. אם הוגדר רק החיבור המאוגד של Prisma Postgres, גוזרים ממנו את הישיר
const url = process.env.DIRECT_URL
  || (process.env.DATABASE_URL || '').replace('@pooled.db.prisma.io', '@db.prisma.io');

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: { url }
});
