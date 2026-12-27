# המטבח של עידו ואופיר

מנות השבוע, רשימת קניות, השלמות לבית וספר מתכונים, כאתר סטטי ב-GitHub Pages.

- `index.html` השבוע, `shop.html` קניות, `home.html` השלמות לבית, `book.html` ספר המתכונים, `history.html` היסטוריית קניות
- `week.js`: ההצעה לשבת. בכל שבוע מעדכנים את `id` (התאריך) יחד עם המנות
- `data.js`, `book-data.js`, `recipe-steps.js`: מצרכים, מחירים, תיאורים ושלבים
- `app.js`: מחירים לפי חנות, תשלום, תנועה. `shared.js`: סנכרון ושמירה בטלפון
- `backup.js`: גיבוי לקובץ וטעינה ממנו, בתחתית ההיסטוריה
- `firebase-config.js`: פרטי החיבור. `null` פירושו שכל מכשיר שומר לעצמו
- `firestore.rules`: הכללים להדבקה ב-Firebase, עם מקום לשני מזהי המשתמשים
- `vendor/firebase.js`: חבילת Firebase JS SDK 13.5.1 (App, Auth, Firestore), רישיון Apache 2.0
- אחרי שינוי ב-css או js מעלים את `?v=` בקובצי ה-html
