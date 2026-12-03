"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { keepAliveAction } from "@/app/actions/session";

/** Re-fetches data when the tab regains focus, and keeps "remember me" sessions alive. */
export function AutoRefresh() {
  const router = useRouter();
  const lastRefresh = useRef(Date.now());

  useEffect(() => {
    keepAliveAction().catch(() => {});

    const onFocus = () => {
      if (document.visibilityState !== "visible") return;
      // Avoid double refreshes when both focus and visibilitychange fire.
      if (Date.now() - lastRefresh.current < 2000) return;
      lastRefresh.current = Date.now();
      router.refresh();
      keepAliveAction().catch(() => {});
    };

    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [router]);

  return null;
}
