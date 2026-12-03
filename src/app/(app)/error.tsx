"use client";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="card stack">
      <h2>Something went wrong</h2>
      <p className="muted">{error.message || "An unexpected error occurred."}</p>
      <div>
        <button type="button" className="btn primary" onClick={reset}>
          Try again
        </button>
      </div>
    </div>
  );
}
