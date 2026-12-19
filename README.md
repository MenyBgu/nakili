# ארגני-לי (Argeni-Li)

ארגני-לי היא אפליקציית Web קטנה, בעברית וב־RTL, לניהול וארגון משימות הבית השבועיות.
קניות, ניקיון, סידורים, ארגון ותחזוקה — בוחרים משימה, מסמנים באילו ימים היא
חוזרת, ומקבלים שבוע ברור שאפשר לסמן ממנו ביצוע בלחיצה.

## מה יש ב־MVP

- תצוגת שבוע ראשון–שבת עם תאריך, היום הנוכחי והתקדמות.
- סוגי מטלות: ניקיון, סידורים מחוץ לבית, סדר וארגון, תחזוקה ואחר.
- מטלות חוזרות לפי כמה ימים בשבוע ומטלות חד־פעמיות.
- סימון ביצוע, ביטול ביצוע ודילוג על מופע יחיד.
- חלוקת אחריות אופציונלית בין בני הבית.
- קוד בית אקראי במקום תעודת זהות או מידע אישי.
- חיבור מכשיר נוסף לאותו משתמש באמצעות קוד חד־פעמי.
- מסך סיכום: כמה משימות בוצעו, על ידי מי, באילו ימים, ורצף ימים מלאים.
- מצב מקומי מלא ללא חשבונות, כדי להריץ את הפרויקט מיד.
- Supabase Anonymous Auth, Postgres ו־RLS במצב Production.
- ייצוא JSON/CSV מקומי.
- הוספה חד־פעמית של משימה ליומן Google, Apple או Outlook.
- כניסה אופציונלית עם Google והצגת יומנים משותפים של בני הבית בהרשאת קריאה נפרדת.

## הרצה מקומית

דרישות: Node.js 20 ומעלה.

```bash
npm install
npm run dev
```

פתחו את `http://localhost:3000`. ללא משתני סביבה האפליקציה פועלת במצב
מקומי והמידע נשמר ב־Local Storage של הדפדפן.

## הפעלה עם Supabase

1. צרו פרויקט חינמי ב־Supabase והפעילו Anonymous Sign-ins.
2. העתיקו `.env.example` ל־`.env.local`.
3. הגדירו את כתובת הפרויקט, מפתח ה־anon ומפתח ה־service role.
4. הריצו לפי הסדר ב־SQL Editor את `supabase/migrations/0001_initial_schema.sql`,
   `supabase/migrations/0002_add_chore_categories.sql`, `supabase/migrations/0003_grants_and_hardening.sql`, `supabase/migrations/0004_member_profiles.sql`, `supabase/migrations/0005_chore_recurrence.sql`, `supabase/migrations/0006_device_pairing.sql`, `supabase/migrations/0007_device_nickname.sql`, `supabase/migrations/0008_shopping_list.sql` (קטגוריית קניות עם רשימה ממוספרת), `supabase/migrations/0009_shopping_item_checks.sql` (סימון מוצרים שנקנו), `supabase/migrations/0010_recovery_codes.sql` (קוד שחזור אישי שלא פג) ו־`supabase/migrations/0011_google_calendars.sql` (חיבור אופציונלי ליומן).
5. הפעילו:

```bash
npm run dev
```

מפתח `SUPABASE_SERVICE_ROLE_KEY` משמש רק ב־Route Handlers בצד השרת. אין
להוסיף אותו לקוד הדפדפן או למאגר.

להפעלה אופציונלית של כניסה עם Google או חיבור לקריאה מ־Google Calendar, ראו
[הוראות הגדרה ובדיקה](docs/google-setup.md).

## פריסה חינמית

המלצה: לחבר את מאגר GitHub ל־Vercel Hobby ולהגדיר שם את שלושת משתני הסביבה.
המאגר הציבורי מיועד לקוד ולתיעוד בלבד. נתוני הבתים נשמרים ב־Supabase ואינם
נכתבים ל־GitHub. שכבות חינם כפופות למכסות ולתנאי הספקים; פרויקט Supabase
חינמי עשוי להיעצר לאחר תקופה ללא פעילות.

## בדיקות

```bash
npm run lint
npm test
npm run build
npm run test:e2e
```

## פרטיות ואבטחה

אין להזין תעודת זהות, כתובת, פרטים רפואיים או מידע רגיש. קוד הבית הוא מפתח
גישה מסוג bearer secret: כל מי שמחזיק בו יכול להצטרף לבית. במקרה של חשיפה,
החליפו אותו במסך ההגדרות. לפרטים נוספים ראו [`SECURITY.md`](SECURITY.md) ואת
[`docs/privacy.md`](docs/privacy.md).
