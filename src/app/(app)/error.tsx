"use client";

import { KuromiSticker } from "@/components/KuromiSticker";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="card stack narrow center fade-up" style={{ alignItems: "center", padding: "32px 24px" }}>
      <KuromiSticker mood="crying" size={100} />
      <h2>Something went wrong</h2>
      <p className="muted small">{error.message || "An unexpected error occurred."}</p>
      <div>
        <button type="button" className="btn primary" onClick={reset}>
          Try again
        </button>
      </div>
    </div>
  );
}
