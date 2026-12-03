"use client";

import { useActionState } from "react";
import { KuromiSakuraEmblem, LockIcon } from "@/components/Icons";
import { ThemeToggle } from "@/components/ThemeToggle";
import { loginAction, type LoginState } from "./actions";

export function LoginForm() {
  const [state, formAction, pending] = useActionState<LoginState, FormData>(loginAction, {});

  return (
    <div className="login-shell">
      <div className="login-theme">
        <ThemeToggle />
      </div>
      <form action={formAction} className="card login-card fade-up">
        <div className="login-header">
          <KuromiSakuraEmblem size={54} className="login-emblem" />
          <h1>PersonalLink</h1>
          <p className="muted small">Your private bookmarks &amp; clipboard</p>
        </div>

        <label className="field">
          <span>Password</span>
          <input
            type="password"
            name="password"
            placeholder="Enter password"
            autoComplete="current-password"
            autoFocus
            required
          />
        </label>

        <label className="check">
          <input type="checkbox" name="remember" defaultChecked />
          <span>Remember this device for 30 days</span>
        </label>

        {state.error && (
          <p className="error banner" role="alert">
            {state.error}
          </p>
        )}

        <button type="submit" className="btn primary lg" disabled={pending}>
          <LockIcon size={16} />
          <span>{pending ? "Unlocking…" : "Unlock"}</span>
        </button>

        <p className="muted small center">
          Untick “Remember” on a shared computer; you’ll be signed out when the browser closes.
        </p>
      </form>
    </div>
  );
}
