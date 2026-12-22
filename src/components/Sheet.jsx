import { useEffect } from 'react';
import { createPortal } from 'react-dom';

/** Telefonda pastdan chiqadigan, kompyuterda markazdagi oyna. */
export default function Sheet({ title, onClose, children }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // body'ga chiqariladi: animatsiya yoki blur bo'lgan ota element ichida "fixed" oyna
  // ekranga emas, o'sha elementga bog'lanib qoladi va yuqori qismi kesiladi
  return createPortal(
    <div className="overlay" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="row between sheet-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Yopish">✕</button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}
