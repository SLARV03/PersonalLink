"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { RefreshIcon, SakuraFlower, SettingsIcon } from "./Icons";
import { KuromiSticker } from "./KuromiSticker";
import { ThemeToggle } from "./ThemeToggle";

const LINKS = [
  { href: "/", label: "Space", icon: SakuraFlower },
  { href: "/settings", label: "Settings", icon: SettingsIcon },
];

export function NavBar() {
  const pathname = usePathname();
  const router = useRouter();
  const [refreshing, startTransition] = useTransition();

  const navRef = useRef<HTMLDivElement>(null);
  const linkRefs = useRef<Record<string, HTMLAnchorElement | null>>({});
  const [pill, setPill] = useState<{ x: number; width: number; ready: boolean }>({ x: 0, width: 0, ready: false });

  const updatePill = useCallback(() => {
    const active = linkRefs.current[pathname];
    if (!active) return;
    setPill({ x: active.offsetLeft, width: active.offsetWidth, ready: true });
  }, [pathname]);

  useLayoutEffect(() => {
    updatePill();
  }, [updatePill]);

  useEffect(() => {
    window.addEventListener("resize", updatePill);
    return () => window.removeEventListener("resize", updatePill);
  }, [updatePill]);

  return (
    <header className="nav">
      <div className="nav-inner container">
        <Link href="/" className="brand-link" aria-label="Ariboard home">
          <KuromiSticker mood="wink" size={34} className="brand-emblem" />
          <span className="brand">Ariboard</span>
        </Link>
        <nav aria-label="Main navigation">
          <div className="nav-track" ref={navRef}>
            <span
              className={`nav-pill ${pill.ready ? "ready" : ""}`}
              aria-hidden="true"
              style={{
                width: `${pill.width}px`,
                transform: `translate3d(${pill.x}px, 0, 0)`,
              }}
            />
            {LINKS.map((l) => {
              const Icon = l.icon;
              const active = pathname === l.href;
              return (
                <Link
                  key={l.href}
                  href={l.href}
                  ref={(el) => {
                    linkRefs.current[l.href] = el;
                  }}
                  className={active ? "active" : ""}
                >
                  <Icon size={16} />
                  <span>{l.label}</span>
                </Link>
              );
            })}
          </div>
        </nav>
        <div className="nav-actions">
          <ThemeToggle />
          <button
            type="button"
            className="btn icon"
            title="Refresh"
            aria-label="Refresh"
            onClick={() => startTransition(() => router.refresh())}
            disabled={refreshing}
          >
            <RefreshIcon className={refreshing ? "spin" : ""} />
          </button>
        </div>
      </div>
    </header>
  );
}
