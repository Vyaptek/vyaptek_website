export default function NotFoundPage() {
  return (
    <section className="section notfound">
      <div className="container">
        <p className="eyebrow">404</p>
        <h1>Page not found</h1>
        <p className="lead">The page you're looking for doesn't exist or has moved.</p>
        <div className="hero-actions">
          <a className="btn btn-primary" href="/">Go to Home</a>
          <a className="btn btn-ghost" href="/hms/">Vyaptek HMS</a>
          <a className="btn btn-ghost" href="/pms/">Vyaptek PMS</a>
        </div>
      </div>
    </section>
  );
}
