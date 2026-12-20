import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';

const tg = window.Telegram?.WebApp;

// Yorug'/qorong'i rejim Telegram temasidan olinadi; Telegram tashqarisida tizim sozlamasi ishlaydi.
function applyTheme() {
  if (!tg?.colorScheme) return;
  document.documentElement.dataset.theme = tg.colorScheme;
  const bg = tg.colorScheme === 'dark' ? '#0b0b0e' : '#f1f1f4';
  try { tg.setHeaderColor?.(bg); tg.setBackgroundColor?.(bg); } catch { /* eski Telegram versiyalari */ }
}
applyTheme();
tg?.onEvent?.('themeChanged', applyTheme);
tg?.ready();
tg?.expand();
createRoot(document.getElementById('root')).render(<App />);
