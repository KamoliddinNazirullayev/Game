# Hayot o'yini

Shaxsiy gamifikatsiya platformasi. Telegram Mini App + Vercel (frontend, API, cron) + Neon (Postgres).

## Tuzilma
- `src/` — Mini App (React + Vite): Bugun, Sohalar, Mukofot, Statistika
- `api/state.js` — butun holatni qaytaradi
- `api/action.js` — barcha o'zgarishlar (odat, kvest, mukofot, check-in, metrika)
- `api/bot.js` — Telegram webhook (/start, /stats) va bir martalik sozlash
- `api/cron.js` — ertalabki (08:00), kechki (21:00) xabar va yakshanbalik hisobot (20:00, Toshkent vaqti)
- Jadvallar birinchi so'rovda avtomatik yaratiladi.

## O'yin qoidalari
- Soha leveli chegaralari: 0, 100, 300, 600, 1000 ... XP (`50·L·(L−1)`). Umumiy level shu formulaning 3 baravari.
- Odat: 5–30 XP. Kvest: Oson 10, O'rta 25, Qiyin 50, Epik 100 XP. Check-in: +15 XP (Fikrlash).
- 1 XP = 1 tanga. Tangalar mukofotlar do'konida sarflanadi.
- Streak: haftasiga bitta o'tkazib yuborilgan kun avtomatik "muzlatiladi".

## Ishga tushirish
1. **Bot:** Telegram'da @BotFather → `/newbot` → tokenni saqlang (hech kimga yubormang).
2. **Telegram ID:** @userinfobot ga yozing, ID'ingizni oling.
3. **Vercel:** GitHub repo'ni Import qiling (Framework: Vite).
4. **Neon:** Vercel → Storage → Neon → Create va loyihaga ulang (`DATABASE_URL` o'zi qo'shiladi).
5. **Environment Variables** (Vercel → Settings):
   - `BOT_TOKEN` — BotFather tokeni
   - `OWNER_ID` — Telegram ID'ingiz
   - `CRON_SECRET` — tasodifiy uzun satr, faqat harf/raqam (masalan, 40 belgi)
6. Redeploy qiling, keyin brauzerda bir marta oching:
   `https://<loyiha>.vercel.app/api/bot?setup=<CRON_SECRET>` — webhook va menyu tugmasi sozlanadi.
7. Botga `/start` yozing va "O'yin" tugmasini bosing.
