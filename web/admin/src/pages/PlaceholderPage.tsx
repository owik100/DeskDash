export function PlaceholderPage({ title, text }: { title: string; text: string }) {
  return (
    <>
      <header className="page-head">
        <h1>{title}</h1>
      </header>
      <section className="card placeholder">
        <p>{text}</p>
        <p className="muted">Coming in one of the next steps.</p>
      </section>
    </>
  );
}
