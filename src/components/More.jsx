import { useState } from 'react';

/** Kamdan-kam kerak bo'ladigan maydonlar: bosilgandagina ochiladi. */
export default function More({ label, open: initial = false, children }) {
  const [open, setOpen] = useState(initial);
  return (
    <>
      <button type="button" className="link small more-toggle" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        {open ? "Qo'shimchani yig'ish" : `Qo'shimcha: ${label}`} <span aria-hidden="true">{open ? '‹' : '›'}</span>
      </button>
      {open && <div className="more-body">{children}</div>}
    </>
  );
}
