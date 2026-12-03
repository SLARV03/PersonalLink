"use client";

const PETALS = [
  { left: "6%", size: 15, delay: "0s", duration: "19s", drift: "38px" },
  { left: "18%", size: 11, delay: "-6s", duration: "23s", drift: "-32px" },
  { left: "31%", size: 14, delay: "-11s", duration: "21s", drift: "46px" },
  { left: "47%", size: 12, delay: "-3s", duration: "25s", drift: "-26px" },
  { left: "63%", size: 16, delay: "-15s", duration: "20s", drift: "34px" },
  { left: "76%", size: 11, delay: "-8s", duration: "24s", drift: "-40px" },
  { left: "88%", size: 14, delay: "-13s", duration: "18s", drift: "28px" },
  { left: "94%", size: 10, delay: "-4s", duration: "22s", drift: "-24px" },
];

/** Subtle, GPU-composited drifting cherry blossom petals in the background. */
export function SakuraBackdrop() {
  return (
    <div className="sakura-backdrop" aria-hidden="true">
      {PETALS.map((p, i) => (
        <span
          key={i}
          className="sakura-petal"
          style={
            {
              left: p.left,
              width: p.size,
              height: p.size,
              animationDelay: p.delay,
              animationDuration: p.duration,
              "--drift": p.drift,
            } as React.CSSProperties
          }
        >
          <svg viewBox="0 0 24 24" fill="currentColor" width="100%" height="100%">
            <path d="M12 2C8 5.2 5 9.5 6.3 14.5C7.3 18.4 10 20.6 12 22C14 20.6 16.7 18.4 17.7 14.5C19 9.5 16 5.2 12 2ZM12 5.4C11.4 4.1 12.6 4.1 12 5.4Z" />
          </svg>
        </span>
      ))}
    </div>
  );
}
