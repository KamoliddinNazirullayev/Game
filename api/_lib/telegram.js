export function appUrl() {
  return process.env.APP_URL || `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
}

export async function tg(method, payload) {
  const r = await fetch(`https://api.telegram.org/bot${process.env.BOT_TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return r.json();
}

export function sendToOwner(text, buttonText = "🎮 O'yinni ochish") {
  return tg('sendMessage', {
    chat_id: process.env.OWNER_ID,
    text,
    parse_mode: 'HTML',
    reply_markup: { inline_keyboard: [[{ text: buttonText, web_app: { url: appUrl() } }]] },
  });
}

export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
