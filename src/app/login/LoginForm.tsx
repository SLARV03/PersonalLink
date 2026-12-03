"use client";

import { useActionState } from "react";
import { loginAction, type LoginState } from "./actions";

export function LoginForm() {
  const [state, formAction, pending] = useActionState<LoginState, FormData>(loginAction, {});

  return (
    <form action={formAction} className="card login-card">
      <h1>PersonalLink</h1>
      <label className="field">
        <span>Password</span>
        <input type="password" name="password" autoComplete="current-password" autoFocus required />
      </label>
      <label className="check">
        <input type="checkbox" name="remember" defaultChecked />
        <span>Remember this device for 30 days</span>
      </label>
      {state.error && (
        <p className="error" role="alert">
          {state.error}
        </p>
      )}
      <button type="submit" className="btn primary" disabled={pending}>
        {pending ? "Checking…" : "Unlock"}
      </button>
      <p className="muted small">Untick “Remember” on a shared computer; you’ll be signed out when the browser closes.</p>
    </form>
  );
}
