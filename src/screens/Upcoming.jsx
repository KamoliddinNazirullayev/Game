export default function Upcoming({ title, stage, text }) {
  return (
    <>
      <header className="page-head"><h1>{title}</h1></header>
      <section className="card empty">
        <p>{text}</p>
        <p className="muted small">Bu bo'lim MVP rejasining {stage}-bosqichida quriladi.</p>
      </section>
    </>
  );
}
