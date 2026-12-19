# כניסה עם Google וחיבור יומן

אלה שתי הגדרות נפרדות. אפשר להפעיל רק כניסה, רק קריאת יומנים, את שתיהן או אף אחת.
„הוסף ליומן” עובד גם בלי ההגדרות האלה, כולל במצב מקומי.

## 1. כניסה עם Google

1. הגדירו OAuth Web Client ב־Google Cloud עבור הכניסה. ברשימת כתובות החזרה של הלקוח הוסיפו את כתובת Auth Callback שמופיעה ב־Supabase תחת Google Provider (בדרך כלל `https://<project-ref>.supabase.co/auth/v1/callback`).
2. ב־Supabase Auth הפעילו את Google, הזינו את פרטי הלקוח והפעילו **Manual identity linking**. השאירו את הכניסה האנונימית פעילה.
3. תחת Auth → URL Configuration הוסיפו במפורש את `https://nakili-six.vercel.app/auth/google/callback` (או את הכתובת הפעילה של האתר). לבדיקה מקומית הוסיפו גם `http://localhost:3000/auth/google/callback`. ודאו ש־Site URL הוא הכתובת הרשמית של האפליקציה.
4. הגדירו `GOOGLE_SIGN_IN_ENABLED=true` בסביבה של האפליקציה ובצעו פריסה מחדש. אין להוסיף הרשאות Calendar ללקוח הזה.
5. בדקו תחילה בבית בדיקה: היכנסו עם קוד, פתחו הגדרות → **קישור חשבון Google**, ובמכשיר או בדפדפן אחר בחרו **כניסה עם Google**. ודאו שחזרתם לאותו בית, לאותו כינוי ולאותן משימות. בדקו גם ביטול באמצע וקישור לחשבון שכבר מקושר למשתמש אחר. אין איחוד חשבונות אוטומטי.

[תיעוד Supabase: Google](https://supabase.com/docs/guides/auth/social-login/auth-google) · [קישור זהויות](https://supabase.com/docs/guides/auth/auth-identity-linking)

## 2. הצגת יומנים של בני הבית

1. הריצו ב־Supabase SQL Editor את [`0011_google_calendars.sql`](../supabase/migrations/0011_google_calendars.sql). היא יוצרת טבלה נפרדת לשרת, ולא משנה משימות או חברויות קיימות.
2. הגדירו לקוח OAuth Web נפרד ל־Google Calendar, רצוי בפרויקט Google Cloud נפרד כדי שאפשר יהיה לבטל את הרשאת Calendar בנפרד מהכניסה. הפעילו Google Calendar API והגדירו את מסך ההסכמה. הוסיפו את כתובת החזרה `https://nakili-six.vercel.app/api/calendar/callback`, או כתובת האתר הפעיל. לבדיקה מקומית הוסיפו `http://localhost:3000/api/calendar/callback`.
3. הגדירו את המשתנים הבאים בשרת בלבד:
   - `GOOGLE_CALENDAR_CLIENT_ID`, `GOOGLE_CALENDAR_CLIENT_SECRET`: פרטי לקוח היומן, לא לקוח הכניסה.
   - `GOOGLE_CALENDAR_REDIRECT_URI`: כתובת החזרה המדויקת שהוגדרה ב־Google. כל סביבה משתמשת בכתובת שלה.
   - `GOOGLE_CALENDAR_TOKEN_KEY`: מפתח אקראי של 32 בתים ב־Base64 (אפשר ליצור מקומית עם `openssl rand -base64 32` ולהכניס אותו ישירות למנהל הסודות). שינוי המפתח מצריך חיבור מחדש של היומנים שכבר קושרו.
4. הגדירו את הרשאות הקריאה ב־Google: `calendar.freebusy` לשעות תפוסות מהיומן הראשי בלבד; `calendar.events.owned.readonly` ו־`calendar.calendarlist.readonly` לבחירה והצגה של אירועים מיומן בבעלות המשתמש. לא נדרשת הרשאת כתיבה.
5. לאחר פריסה, בדקו עם שני חברים בבית בדיקה: אחד משתף שעות תפוסות, השני משתף יומן נבחר. ודאו שאירועים פרטיים לא חושפים כותרת, מעבר שבוע עובד, בית אחר לא מקבל אירועים, וניתוק מפסיק את ההצגה ברענון. בדקו את שני המצבים גם בחשבון Google נוסף.

משתמשי Google OAuth במצב Testing חייבים להיות ברשימת משתמשי הבדיקה, ואסימוני הרענון להרשאות Calendar במצב זה מוגבלים בדרך כלל לשבעה ימים. להפעלה ציבורית קבועה יש לפרסם את מסך ההסכמה ולטפל בדרישות האימות ש־Google מציגה להרשאות שנבחרו. השתמשו בדף `/privacy` באתר הרשמי ככתובת מדיניות הפרטיות במסך ההסכמה. [תיעוד ההרשאות של Google](https://developers.google.com/workspace/calendar/api/auth).

קריאת היומן מתבצעת לשרת לפי השבוע שמוצג; שמות וזמני האירועים אינם נשמרים במסד הנתונים. ניתוק באפליקציה מסיר את ההרשאה ששמר השרת. ניתן גם להסיר את ההרשאה מחשבון Google תחת החיבורים לאפליקציות חיצוניות. ההרשאה לא משפיעה על כניסה עם Google או על חברות בבית.
