// Lokal ishlab chiqish: API'ni Vercel'siz ishga tushiradi. Vite /api so'rovlarini shu yerga yo'naltiradi.
// DB_DRIVER=pg DATABASE_URL=postgres://... APP_PASSWORD=... node scripts/dev-api.js
import http from 'node:http';
import handler from '../api/index.js';

const port = Number(process.env.API_PORT || 3001);

http.createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString();
  try { req.body = raw ? JSON.parse(raw) : undefined; } catch { req.body = undefined; }
  req.query = Object.fromEntries(new URL(req.url, 'http://local').searchParams);
  res.status = (c) => { res.statusCode = c; return res; };
  res.json = (b) => { if (!res.getHeader('Content-Type')) res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(b)); return res; };
  res.send = (b) => { res.end(b); return res; };
  await handler(req, res);
}).listen(port, () => console.log(`API: http://localhost:${port}`));
