import Link from "next/link";
import { KuromiSticker } from "@/components/KuromiSticker";

export default function NotFound() {
  return (
    <main className="login-wrap">
      <div className="card login-card fade-up center">
        <div className="login-header">
          <KuromiSticker mood="confused" size={104} className="login-sticker" />
          <h1>Page not found</h1>
          <p className="muted small">Hmm… that page doesn’t exist.</p>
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
