import { handle, HttpError } from './_lib/auth.js';
import { tg, sendToOwner, appUrl } from './_lib/telegram.js';
import { getState } from './_lib/state.js';

export default handle(async (req, res) => {
  // Bir martalik sozlash: /api/bot?setup=<CRON_SECRET>
  if (req.method === 'GET') {
    if (!process.env.CRON_SECRET || req.query.setup !== process.env.CRON_SECRET) throw new HttpError(403, 'Ruxsat yo\'q');
    const webhook = await tg('setWebhook', {
      url: `${appUrl()}/api/bot`,
      secret_token: process.env.CRON_SECRET,
      allowed_updates: ['message'],
    });
    const menu = await tg('setChatMenuButton', {
      menu_button: { type: 'web_app', text: "O'yin", web_app: { url: appUrl() } },
    });
    const commands = await tg('setMyCommands', {
      commands: [
        { command: 'start', description: "O'yinni ochish" },
        { command: 'stats', description: 'Qisqa statistika' },
      ],
    });
    return res.status(200).json({ webhook, menu, commands });
  }

  if (req.headers['x-telegram-bot-api-secret-token'] !== process.env.CRON_SECRET) throw new HttpError(403, 'Ruxsat yo\'q');
  const msg = req.body?.message;
  if (!msg || String(msg.from?.id) !== String(process.env.OWNER_ID)) return res.status(200).json({ ok: true });

  const textIn = (msg.text || '').trim();
  if (textIn.startsWith('/stats')) {
    const s = await getState();
    const lines = s.areas.map((a) => `${a.icon} ${a.name}: L${a.level} (${a.xp} XP)`).join('\n');
    await sendToOwner(`<b>O'yinchi: L${s.player.level}</b> · ${s.player.xp} XP · 🪙 ${s.player.coins}\n\n${lines}`);
  } else {
    await sendToOwner("Salom! Hayot o'yiniga xush kelibsiz. Pastdagi tugma orqali oching.");
  }
  res.status(200).json({ ok: true });
});
