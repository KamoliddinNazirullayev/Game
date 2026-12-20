import { longDate } from '../format.js';

export default function Today() {
  return (
    <>
      <header className="page-head">
        <p className="eyebrow">Bugun</p>
        <h1>{longDate()}</h1>
      </header>
      <section className="card">
        <h2>Kunlik reja</h2>
        <p className="muted">Ertalabki reja, bugungi ustuvorliklar va kechki review 5–6-bosqichlarda ishga tushadi.</p>
      </section>
      <section className="card">
        <h2>Hozir tayyor</h2>
        <ul className="plain">
          <li><a href="#/areas">Yo'nalishlar va metrikalar: hozirgi holatni raqamlarda kiriting</a></li>
          <li><a href="#/settings">Ma'lumotlarni eksport qilish</a></li>
          <li><a href="#/settings">Eski "Hayot o'yini" ma'lumotlarini ko'chirish</a></li>
        </ul>
      </section>
    </>
  );
}
