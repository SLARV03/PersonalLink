import Link from "next/link";

export default function NotFound() {
  return (
    <main className="login-wrap">
      <div className="card login-card">
        <h1>Page not found</h1>
        <p className="muted">That page doesn’t exist.</p>
        <div>
          <Link href="/" className="btn primary">
            Go home
          </Link>
        </div>
      </div>
    </main>
  );
}
