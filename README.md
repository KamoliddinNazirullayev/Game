# Life OS

Shaxsiy hayotni boshqarish tizimi: Direction → Planning → Execution → Review.
Bitta foydalanuvchi uchun. XP, level, tanga va virtual mukofotlar yo'q.

Stack: React + Vite (Telegram Mini App va oddiy brauzer), Vercel serverless (bitta API router), Neon Postgres.

## Tuzilma
- `api/index.js` — yagona serverless funksiya; `vercel.json` barcha `/api/*` so'rovlarini shu yerga yo'naltiradi.
- `api/_routes/` — modullar: `session`, `areas`, `settings`, `export`, `legacy`, `bot`, `cron`.
- `api/_lib/migrations.js` — versiyalangan migratsiyalar. Barcha jadvallar alohida `lifeos` sxemasida, eski "Hayot o'yini" jadvallari (`public.*`) tegilmaydi.
- `src/` — ilova: Bugun, Vazifalar, Maqsadlar, Yo'nalishlar, Tahlil, Sozlamalar.

## Ma'lumotlar xavfsizligi
- Metrika qiymatlari faqat qo'shiladi; obyektlar o'chirilmaydi, arxivlanadi.
- Sozlamalar → Eksport: barcha ma'lumot JSON'da (Telegram ichida fayl chatga yuboriladi), har jadval CSV'da (brauzerda).
- Sozlamalar → Eski ma'lumotlar: odatlar, ularning tarixi, metrikalar, kayfiyat yozuvlari va kvestlar (vazifa sifatida) ko'chiriladi. XP, tanga, mukofotlar ko'chirilmaydi. Qayta bosish takror yaratmaydi.

## Environment variables (Vercel → Settings)
- `BOT_TOKEN`, `OWNER_ID`, `CRON_SECRET` — avvalgidek.
- `APP_PASSWORD` — kompyuter brauzeridan kirish paroli, kamida 12 belgi. Bo'sh bo'lsa, faqat Telegram orqali kiriladi. Parolni almashtirish barcha brauzer sessiyalarini bekor qiladi.
- `DATABASE_URL` — Neon integratsiyasi qo'shadi.

Telegram webhook va menyu tugmasini yangilash (bir marta): `https://<loyiha>.vercel.app/api/bot?setup=<CRON_SECRET>`.

Eslatmalar (08:00, 21:00, yakshanba 20:00 Toshkent) kunlik reja va review tayyor bo'lgach yoqiladi; hozircha cron hech narsa yubormaydi.

## Lokal ishlab chiqish va testlar
```bash
npm install
# API (lokal Postgres bilan) va frontend
DB_DRIVER=pg DATABASE_URL=postgres://... APP_PASSWORD='uzun parol 12+' npm run dev:api
npm run dev
# Testlar (bazasiz testlar doim ishlaydi; DB testlari uchun bo'sh test bazasi kerak)
TEST_DATABASE_URL=postgres://... npm test
```
