import { HttpError } from '../_lib/http.js';
import { tg, sendToOwner, appUrl } from '../_lib/telegram.js';

export default async function bot(req, res) {
  // Bir martalik sozlash: /api/bot?setup=<CRON_SECRET>
  if (req.method === 'GET') {
    if (!process.env.CRON_SECRET || req.query.setup !== process.env.CRON_SECRET) throw new HttpError(403, "Ruxsat yo'q");
    const webhook = await tg('setWebhook', {
      url: `${appUrl()}/api/bot`,
      secret_token: process.env.CRON_SECRET,
      allowed_updates: ['message'],
    });
    const menu = await tg('setChatMenuButton', {
      menu_button: { type: 'web_app', text: 'Life OS', web_app: { url: appUrl() } },
    });
    const commands = await tg('setMyCommands', { commands: [{ command: 'start', description: 'Life OS ni ochish' }] });
    return res.status(200).json({ webhook, menu, commands });
  }

  if (req.headers['x-telegram-bot-api-secret-token'] !== process.env.CRON_SECRET) throw new HttpError(403, "Ruxsat yo'q");
  const msg = req.body?.message;
  if (msg && String(msg.from?.id) === String(process.env.OWNER_ID)) {
    await sendToOwner('Life OS. Pastdagi tugma orqali oching.');
  }
  res.status(200).json({ ok: true });
}
