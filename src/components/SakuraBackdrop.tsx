"use client";

type BlossomItem = {
  left: string;
  size: number;
  delay: string;
  duration: string;
  drift: string;
  kind: "petal" | "flower";
  depth: "far" | "mid" | "near";
};

const BLOSSOMS: BlossomItem[] = [
  { left: "3%", size: 14, delay: "0s", duration: "18s", drift: "42px", kind: "petal", depth: "mid" },
  { left: "10%", size: 19, delay: "-12s", duration: "24s", drift: "-34px", kind: "flower", depth: "near" },
  { left: "17%", size: 11, delay: "-5s", duration: "21s", drift: "30px", kind: "petal", depth: "far" },
  { left: "25%", size: 16, delay: "-16s", duration: "19s", drift: "-44px", kind: "petal", depth: "mid" },
  { left: "33%", size: 13, delay: "-8s", duration: "23s", drift: "48px", kind: "petal", depth: "mid" },
  { left: "41%", size: 18, delay: "-2s", duration: "26s", drift: "-28px", kind: "flower", depth: "far" },
  { left: "49%", size: 12, delay: "-14s", duration: "20s", drift: "36px", kind: "petal", depth: "far" },
  { left: "57%", size: 16, delay: "-7s", duration: "18s", drift: "-38px", kind: "petal", depth: "near" },
  { left: "65%", size: 20, delay: "-19s", duration: "25s", drift: "40px", kind: "flower", depth: "mid" },
  { left: "73%", size: 11, delay: "-4s", duration: "22s", drift: "-32px", kind: "petal", depth: "far" },
  { left: "80%", size: 15, delay: "-11s", duration: "17s", drift: "46px", kind: "petal", depth: "near" },
  { left: "87%", size: 17, delay: "-15s", duration: "23s", drift: "-36px", kind: "flower", depth: "mid" },
  { left: "93%", size: 13, delay: "-9s", duration: "19s", drift: "26px", kind: "petal", depth: "mid" },
  { left: "97%", size: 10, delay: "-3s", duration: "21s", drift: "-24px", kind: "petal", depth: "far" },
];

/** Subtle, GPU-composited drifting cherry blossom petals & flowers in the background. */
export function SakuraBackdrop() {
  return (
    <div className="sakura-backdrop" aria-hidden="true">
      {BLOSSOMS.map((b, i) => (
        <span
          key={i}
          className={`sakura-petal depth-${b.depth}`}
          style={
            {
              left: b.left,
              width: b.size,
              height: b.size,
              animationDelay: b.delay,
              animationDuration: b.duration,
              "--drift": b.drift,
            } as React.CSSProperties
          }
        >
          {b.kind === "flower" ? (
            <svg viewBox="0 0 24 24" fill="currentColor" width="100%" height="100%">
              <path d="M12 2.4C13.9 4.5 14.4 7.2 12 9.6C9.6 7.2 10.1 4.5 12 2.4Z" />
              <path d="M21.2 9.2C19.9 11.6 17.5 12.9 14.3 11.5C16 8.5 18.7 8 21.2 9.2Z" />
              <path d="M17.7 20.3C15.1 19.8 13 17.9 13.4 14.5C16.7 15.1 18.1 17.6 17.7 20.3Z" />
              <path d="M6.3 20.3C5.9 17.6 7.3 15.1 10.6 14.5C11 17.9 8.9 19.8 6.3 20.3Z" />
              <path d="M2.8 9.2C5.3 8 8 8.5 9.7 11.5C6.5 12.9 4.1 11.6 2.8 9.2Z" />
              <circle cx="12" cy="12" r="1.9" fill="var(--bg)" opacity="0.85" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" fill="currentColor" width="100%" height="100%">
              <path d="M12 2C8 5.2 5 9.5 6.3 14.5C7.3 18.4 10 20.6 12 22C14 20.6 16.7 18.4 17.7 14.5C19 9.5 16 5.2 12 2ZM12 5.4C11.4 4.1 12.6 4.1 12 5.4Z" />
            </svg>
          )}
        </span>
      ))}
    </div>
  );
}
