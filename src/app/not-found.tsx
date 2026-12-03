import Link from "next/link";
import { KuromiSakuraEmblem } from "@/components/Icons";

export default function NotFound() {
  return (
    <main className="login-wrap">
      <div className="card login-card fade-up center">
        <div className="login-header">
          <KuromiSakuraEmblem size={48} className="login-emblem" />
          <h1>Page not found</h1>
          <p className="muted small">That page doesn’t exist.</p>
        </div>
        <div>
          <Link href="/" className="btn primary">
            Go home
          </Link>
        </div>
      </div>
    </main>
  );
}
