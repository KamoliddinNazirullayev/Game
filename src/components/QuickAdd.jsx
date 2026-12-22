import { useState } from 'react';
import Sheet from './Sheet.jsx';
import TaskQuickAdd from './TaskQuickAdd.jsx';

/** "+" tugmasi: istalgan ekrandan bitta ishni tez yozish. */
export default function QuickAdd({ onChange }) {
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState('');

  function close() {
    setOpen(false);
    setSaved('');
  }

  return (
    <>
      <button className="fab" onClick={() => setOpen(true)} aria-label="Yangi ish">+</button>
      {open && (
        <Sheet title="Yangi ish" onClose={close}>
          <TaskQuickAdd autoFocus onAdded={(t) => { setSaved(`"${t.title}" ${t.due_date ? 'rejaga' : "Inbox'ga"} qo'shildi.`); onChange?.(); }} />
          {saved && <p className="notice">{saved}</p>}
        </Sheet>
      )}
    </>
  );
}
