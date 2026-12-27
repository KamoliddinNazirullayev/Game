import { HttpError } from './_lib/http.js';
import { requireAuth } from './_lib/auth.js';
import { ensureSchema } from './_lib/migrations.js';
import session from './_routes/session.js';
import areas from './_routes/areas.js';
import metrics from './_routes/metrics.js';
import goals from './_routes/goals.js';
import projects from './_routes/projects.js';
import tasks from './_routes/tasks.js';
import time from './_routes/time.js';
import habits from './_routes/habits.js';
import plan from './_routes/plan.js';
import reviews from './_routes/reviews.js';
import analyticsRoute from './_routes/analytics.js';
import settings from './_routes/settings.js';
import exportRoute from './_routes/export.js';
import legacy from './_routes/legacy.js';
import bot from './_routes/bot.js';
import cron from './_routes/cron.js';
import spaces, { items, clientsRoute, leads, money, debts, planned } from './_routes/spaces.js';
import overview from './_routes/overview.js';
import prayer from './_routes/prayer.js';

// Bitta serverless funksiya: barcha /api/* so'rovlari vercel.json orqali shu yerga keladi.
// public = o'z autentifikatsiyasiga ega (sessiya, Telegram webhook siri, cron siri).
const ROUTES = {
  session: { handler: session, public: true },
  bot: { handler: bot, public: true },
  cron: { handler: cron, public: true },
  areas: { handler: areas },
  metrics: { handler: metrics },
  goals: { handler: goals },
  projects: { handler: projects },
  tasks: { handler: tasks },
  time: { handler: time },
  habits: { handler: habits },
  plan: { handler: plan },
  reviews: { handler: reviews },
  analytics: { handler: analyticsRoute },
  settings: { handler: settings },
  export: { handler: exportRoute },
  legacy: { handler: legacy },
  spaces: { handler: spaces },
  items: { handler: items },
  clients: { handler: clientsRoute },
  leads: { handler: leads },
  money: { handler: money },
  debts: { handler: debts },
  planned: { handler: planned },
  overview: { handler: overview },
  prayer: { handler: prayer },
};

export function routePath(req) {
  const url = new URL(req.url || '/', 'http://local');
  // Rewrite'dan keyin asl query parametrlari (masalan, ?job=morning) req.query'da bo'lmasa, URL'dan olinadi
  req.query = { ...Object.fromEntries(url.searchParams), ...(req.query || {}) };
  const fromQuery = req.query.path;
  const raw = fromQuery !== undefined
    ? (Array.isArray(fromQuery) ? fromQuery.join('/') : String(fromQuery))
    : url.pathname.replace(/^\/api\/?/, '');
  return raw.split('/').filter(Boolean);
}

export default async function handler(req, res) {
  try {
    const [name, ...rest] = routePath(req);
    const route = ROUTES[name];
    if (!route) throw new HttpError(404, 'Topilmadi');
    if (!route.public) requireAuth(req);
    if (name !== 'bot') await ensureSchema();
    res.setHeader('Cache-Control', 'no-store');
    await route.handler(req, res, rest);
  } catch (e) {
    const status = e.status || 500;
    if (status === 500) console.error(e);
    if (!res.headersSent) res.status(status).json({ error: status === 500 ? 'Server xatosi' : e.message });
  }
}
