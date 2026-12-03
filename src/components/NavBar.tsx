"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTransition } from "react";

const LINKS = [
  { href: "/", label: "Clipboard" },
  { href: "/bookmarks", label: "Bookmarks" },
  { href: "/settings", label: "Settings" },
];

export function NavBar() {
  const pathname = usePathname();
  const router = useRouter();
  const [refreshing, startTransition] = useTransition();

  return (
    <header className="nav">
      <div className="nav-inner container">
        <span className="brand">PersonalLink</span>
        <nav>
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} className={pathname === l.href ? "active" : ""}>
              {l.label}
            </Link>
          ))}
        </nav>
        <button
          type="button"
          className="btn icon"
          title="Refresh"
          aria-label="Refresh"
          onClick={() => startTransition(() => router.refresh())}
          disabled={refreshing}
        >
          <span className={refreshing ? "spin" : ""}>↻</span>
        </button>
      </div>
    </header>
  );
}
