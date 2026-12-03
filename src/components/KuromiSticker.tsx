"use client";

export type KuromiMood =
  | "smirk"
  | "blush"
  | "confused"
  | "shocked"
  | "wink"
  | "sleepy"
  | "grumpy"
  | "crying"
  | "whistle";

export function KuromiSticker({
  mood,
  size = 84,
  alt = "",
  className = "",
}: {
  mood: KuromiMood;
  size?: number;
  alt?: string;
  className?: string;
}) {
  return (
    /* eslint-disable-next-line @next/next/no-img-element */
    <img
      key={mood}
      src={`/kuromi/${mood}.png`}
      width={size}
      height={size}
      alt={alt}
      aria-hidden={alt === ""}
      draggable={false}
      className={`kuromi-sticker ${className}`}
    />
  );
}
