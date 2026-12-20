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

export function sendToOwner(text, buttonText = 'Life OS', path = '') {
  return tg('sendMessage', {
    chat_id: process.env.OWNER_ID,
    text,
    parse_mode: 'HTML',
    reply_markup: { inline_keyboard: [[{ text: buttonText, web_app: { url: appUrl() + path } }]] },
  });
}

/** Faylni egasiga Telegram hujjat sifatida yuboradi (Mini App ichida yuklab olish o'rniga). */
export async function sendDocumentToOwner(filename, content, caption) {
  const form = new FormData();
  form.append('chat_id', String(process.env.OWNER_ID));
  if (caption) form.append('caption', caption);
  form.append('document', new Blob([content], { type: 'application/json' }), filename);
  const r = await fetch(`https://api.telegram.org/bot${process.env.BOT_TOKEN}/sendDocument`, { method: 'POST', body: form });
  const j = await r.json();
  if (!j.ok) throw new Error(`Telegram: ${j.description || 'yuborilmadi'}`);
  return j;
}

export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
