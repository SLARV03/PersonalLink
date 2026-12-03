"use client";

import { useActionState, useState, useTransition } from "react";
import { changePasswordAction, logoutAction, logoutOthersAction } from "@/app/actions/session";
import { importAction, type ImportState } from "@/app/actions/backup";
import { timeAgo } from "@/components/clipboard/clientUtils";
import { DownloadIcon, LockIcon, LogOutIcon, SakuraFlower, UploadIcon } from "@/components/Icons";
import { KuromiSticker } from "@/components/KuromiSticker";

type SessionInfo = { id: string; device: string; remember: boolean; lastSeen: string; current: boolean };
type Result = { ok: true; message?: string } | { ok: false; error: string } | null;

export function SettingsView({ sessions }: { sessions: SessionInfo[] }) {
  const [pwState, pwAction, pwPending] = useActionState<Result, FormData>(changePasswordAction, null);
  const [importState, importFormAction, importPending] = useActionState<ImportState, FormData>(importAction, null);
  const [othersMsg, setOthersMsg] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();
  const [mode, setMode] = useState<"merge" | "replace">("merge");

  return (
    <div className="stack narrow fade-up">
      <section className="card stack">
        <div className="row">
          <LockIcon size={18} className="sakura-accent" />
          <h2>Change password</h2>
        </div>
        <form
          action={pwAction}
          className="stack"
          key={pwState?.ok ? "done" : "form"} // clears the fields after success
        >
          <label className="field">
            <span>Current password</span>
            <input type="password" name="current" autoComplete="current-password" required />
          </label>
          <label className="field">
            <span>New password</span>
            <input type="password" name="next" autoComplete="new-password" minLength={6} required />
          </label>
          <label className="field">
            <span>Confirm new password</span>
            <input type="password" name="confirm" autoComplete="new-password" minLength={6} required />
          </label>
          {pwState && !pwState.ok && (
            <div className="error banner row" role="alert">
              <KuromiSticker mood="grumpy" size={40} />
              <span>{pwState.error}</span>
            </div>
          )}
          {pwState?.ok && (
            <div className="success banner row">
              <KuromiSticker mood="blush" size={40} />
              <span>{pwState.message}</span>
            </div>
          )}
          <div>
            <button className="btn primary" type="submit" disabled={pwPending}>
              {pwPending ? "Saving…" : "Change password"}
            </button>
          </div>
        </form>
      </section>

      <section className="card stack">
        <div className="row">
          <SakuraFlower size={18} className="sakura-accent" />
          <h2>Signed-in devices</h2>
        </div>
        <ul className="session-list">
          {sessions.map((s) => (
            <li key={s.id} className="row between">
              <span className="row">
                <span className={`dot ${s.current ? "active" : ""}`} aria-hidden="true" />
                <span>
                  {s.device} {s.current && <strong className="this-device">This device</strong>}
                </span>
              </span>
              <span className="muted small" suppressHydrationWarning>
                {s.remember ? "Remembered" : "One-time"} · active {timeAgo(s.lastSeen)}
              </span>
            </li>
          ))}
        </ul>
        {othersMsg && (
          <div className="success banner row">
            <KuromiSticker mood="whistle" size={40} />
            <span>{othersMsg}</span>
          </div>
        )}
        <div className="row wrap">
          <button
            type="button"
            className="btn soft"
            disabled={busy || sessions.length <= 1}
            onClick={() =>
              startTransition(async () => {
                const res = await logoutOthersAction();
                if (res.ok) setOthersMsg(res.message ?? "Done.");
              })
            }
          >
            Sign out all other devices
          </button>
          <button type="button" className="btn danger" onClick={() => startTransition(() => logoutAction())}>
            <LogOutIcon size={15} />
            <span>Sign out</span>
          </button>
        </div>
      </section>

      <section className="card stack">
        <div className="row">
          <DownloadIcon size={18} className="sakura-accent" />
          <h2>Backup</h2>
        </div>
        <p className="muted small">
          Download everything (bookmarks, folders, tags and clips) as a JSON file. Images are saved as links to
          their stored copies, not the image files themselves.
        </p>
        <div>
          <a className="btn soft" href="/api/export" download>
            <DownloadIcon size={15} />
            <span>Export backup</span>
          </a>
        </div>

        <hr className="divider" />

        <h3>Import backup</h3>
        <form
          action={importFormAction}
          onSubmit={(e) => {
            if (mode === "replace" && !confirm("Replace will DELETE all current bookmarks and clips first. Continue?")) {
              e.preventDefault();
            }
          }}
          className="stack"
        >
          <input type="file" name="file" accept="application/json,.json" required />
          <label className={`radio-card ${mode === "merge" ? "selected" : ""}`}>
            <input type="radio" name="mode" value="merge" checked={mode === "merge"} onChange={() => setMode("merge")} />
            <span>
              <strong>Merge</strong>
              <small className="muted">Add anything missing; existing links are skipped</small>
            </span>
          </label>
          <label className={`radio-card ${mode === "replace" ? "selected" : ""}`}>
            <input
              type="radio"
              name="mode"
              value="replace"
              checked={mode === "replace"}
              onChange={() => setMode("replace")}
            />
            <span>
              <strong>Replace</strong>
              <small className="muted">Wipe current data first, then import</small>
            </span>
          </label>
          {mode === "replace" && (
            <div className="warn banner row">
              <KuromiSticker mood="shocked" size={40} />
              <span>Careful! Replace will wipe your current bookmarks and clips before importing.</span>
            </div>
          )}
          {importState && !importState.ok && (
            <div className="error banner row" role="alert">
              <KuromiSticker mood="grumpy" size={40} />
              <span>{importState.error}</span>
            </div>
          )}
          {importState?.ok && (
            <div className="success banner row">
              <KuromiSticker mood="blush" size={40} />
              <span>
                Imported {importState.summary.bookmarks} bookmarks, {importState.summary.folders} new folders and{" "}
                {importState.summary.clips} clips.
                {(importState.summary.skippedBookmarks > 0 || importState.summary.skippedClips > 0) &&
                  ` Skipped ${importState.summary.skippedBookmarks} bookmarks (duplicates/invalid) and ${importState.summary.skippedClips} clips (duplicates or clipboard full).`}
              </span>
            </div>
          )}
          <div>
            <button className="btn primary" type="submit" disabled={importPending}>
              <UploadIcon size={15} />
              <span>{importPending ? "Importing…" : "Import"}</span>
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
