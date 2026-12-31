# תורים למספרה

אפליקציית תורים בעברית: לקוחות קובעים תור עד חודש קדימה, והספר מנהל את היומן.
התורים נשמרים ב־Prisma Postgres. צריך Node 22.18 ומעלה.

## מסד הנתונים

1. ב־[Prisma Console](https://console.prisma.io) יוצרים פרויקט עם מסד Prisma Postgres.
2. לוחצים Connect to your database, יוצרים מחרוזת חיבור ומעתיקים את ה־pooled.
3. שמים אותה במשתנה `DATABASE_URL`. זו סיסמה לכל דבר: לא מעלים אותה ל־GitHub ולא שולחים לאף אחד.

הטבלאות נוצרות לבד בפקודה `npm run build`. לצפייה בנתונים: `npm run studio`.

## הפעלה במחשב

```bash
cp .env.example .env   # וממלאים את הערכים
npm install
npm run build
npm start
```

- מסך הלקוח: http://localhost:3000
- מסך הספר: http://localhost:3000/#admin

## העלאה ל־Render

New ‏> Blueprint ובוחרים את המאגר. `render.yaml` מגדיר הכול, ו־Render יבקש את `DATABASE_URL` ואת `ADMIN_PASSWORD`.

שירות חינמי ב־Render נרדם אחרי 15 דקות בלי תנועה. `.github/workflows/keep-awake.yml` פונה ל־`/healthz` כל 10 דקות כדי שיישאר ער. ב־GitHub מאגר ציבורי מריץ את זה בחינם, אבל מכבה תזמון אחרי 60 יום בלי פעילות במאגר. אם הכתובת ב־Render משתנה, מעדכנים את `SITE_URL` בקובץ.

## משתני סביבה

| משתנה | תפקיד |
|---|---|
| `DATABASE_URL` | חובה. מחרוזת החיבור של האפליקציה |
| `ADMIN_PASSWORD` | חובה. סיסמת הספר, 10 תווים לפחות |
| `DIRECT_URL` | חיבור ישיר למיגרציות. ב־Prisma Postgres נגזר לבד מ־`DATABASE_URL` |
| `PORT` | ברירת מחדל 3000 |
| `NODE_ENV=production` | עוגיית הכניסה נשלחת רק ב־HTTPS |
| `IP_HEADER` | שם הכותרת שבה שירות האחסון שולח את כתובת הלקוח, להגבלת קצב. ב־Render: `cf-connecting-ip` |

## GitHub Pages

האתר ב־GitHub Pages (`main`, תיקיית `/docs`) הוא הדגמה בלבד. הוא לא מחובר למסד הנתונים, ותורים שנקבעים בו לא מגיעים לספר.

## מבנה

- `server.js`: שרת והרשאות
- `prisma/`: מבנה הטבלאות והמיגרציות
- `docs/logic.js`: כללי היומן ובדיקת הטלפון. משותף לשרת ולדפדפן
- `docs/app.js`: המסכים
- `docs/scene.js`: סצנת התלת־ממד (three.js)

## כללים

- מספר נייד ישראלי הוא חובה. נבדק המבנה, לא הבעלות על המספר.
- עד 2 תורים עתידיים לכל מספר, ועד 10 קביעות בשעה מכל כתובת רשת.
- חסימת יום או שעה לא מבטלת תורים שכבר נקבעו.
- השעון תמיד לפי ישראל.
