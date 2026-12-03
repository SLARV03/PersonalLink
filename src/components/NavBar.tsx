"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTransition } from "react";
import { BookmarkIcon, ClipboardIcon, KuromiSakuraEmblem, RefreshIcon, SettingsIcon } from "./Icons";
import { ThemeToggle } from "./ThemeToggle";

const LINKS = [
  { href: "/", label: "Clipboard", icon: ClipboardIcon },
  { href: "/bookmarks", label: "Bookmarks", icon: BookmarkIcon },
  { href: "/settings", label: "Settings", icon: SettingsIcon },
];

export function NavBar() {
  const pathname = usePathname();
  const router = useRouter();
  const [refreshing, startTransition] = useTransition();

  return (
    <header className="nav">
      <div className="nav-inner container">
        <Link href="/" className="brand-link" aria-label="PersonalLink home">
          <KuromiSakuraEmblem size={32} className="brand-emblem" />
          <span className="brand">PersonalLink</span>
        </Link>
        <nav aria-label="Main navigation">
          {LINKS.map((l) => {
            const Icon = l.icon;
            const active = pathname === l.href;
            return (
              <Link key={l.href} href={l.href} className={active ? "active" : ""}>
                <Icon size={16} />
                <span>{l.label}</span>
              </Link>
            );
          })}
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
