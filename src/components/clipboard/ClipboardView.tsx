"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { addTextClip, deleteClip, setClipPinned } from "@/app/actions/clips";
import { CLIP_LIMIT } from "@/lib/utils";
import {
  copyImageToClipboard,
  copyText,
  downloadUrl,
  formatBytes,
  timeAgo,
  uploadImageClip,
} from "./clientUtils";

export type ClipDTO = {
  id: string;
  type: "text" | "link" | "image";
  content: string | null;
  blobUrl: string | null;
  thumbUrl: string | null;
  mimeType: string | null;
  sizeBytes: number | null;
  pinned: boolean;
  createdAt: string;
};

export function ClipboardView({ clips }: { clips: ClipDTO[] }) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(0);
  const [dragOver, setDragOver] = useState(false);
  const [pending, startTransition] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);

  const count = clips.length;
  const full = count >= CLIP_LIMIT;
  const pinned = clips.filter((c) => c.pinned);
  const others = clips.filter((c) => !c.pinned);

  async function addImages(files: File[]) {
    const images = files.filter((f) => f.type.startsWith("image/"));
    if (!images.length) return;
    setError(null);
    for (const file of images) {
      setUploading((n) => n + 1);
      const res = await uploadImageClip(file);
      setUploading((n) => n - 1);
      if (!res.ok) {
        setError(res.error);
        break;
      }
    }
  }

  function submitText() {
    if (!text.trim() || full) return;
    setError(null);
    startTransition(async () => {
      const res = await addTextClip(text);
      if (res.ok) setText("");
      else setError(res.error);
    });
  }

  // Paste an image anywhere on the page (Ctrl+V) to add it.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith("image/"));
      if (!files.length) return;
      e.preventDefault();
      if (full) {
        setError(`Clipboard is full (${CLIP_LIMIT}/${CLIP_LIMIT}). Delete a clip to add a new one.`);
        return;
      }
      void addImages(files);
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [full]);

  return (
    <div className="stack">
      <section
        className={`card composer ${dragOver ? "drop-over" : ""}`}
        onDragOver={(e) => {
          if (full || !Array.from(e.dataTransfer.types).includes("Files")) return;
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          setDragOver(false);
          const files = Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith("image/"));
          if (!files.length) return;
          e.preventDefault();
          if (full) {
            setError(`Clipboard is full (${CLIP_LIMIT}/${CLIP_LIMIT}). Delete a clip to add a new one.`);
            return;
          }
          void addImages(files);
        }}
      >
        <div className="row between">
          <h2>Clipboard</h2>
          <span className={`counter ${full ? "full" : ""}`} title="Clips stored">
            {count} / {CLIP_LIMIT}
          </span>
        </div>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              submitText();
            }
          }}
          placeholder={full ? "Clipboard is full. Delete a clip to add a new one." : "Type or paste text, a link, or an image…"}
          rows={3}
          disabled={full}
        />
        <div className="row between wrap">
          <div className="row">
            <button type="button" className="btn" onClick={() => fileRef.current?.click()} disabled={full}>
              Add image
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              multiple
              hidden
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                e.target.value = "";
                void addImages(files);
              }}
            />
            {uploading > 0 && <span className="muted small">Uploading {uploading}…</span>}
          </div>
          <button type="button" className="btn primary" onClick={submitText} disabled={full || pending || !text.trim()}>
            {pending ? "Saving…" : "Save clip"}
          </button>
        </div>
        {full && <p className="warn">Clipboard is full. Delete a clip to add a new one.</p>}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </section>

      {clips.length === 0 && <p className="muted center">No clips yet. Anything you save here shows up on all your devices.</p>}

      {pinned.length > 0 && (
        <section className="stack">
          <h3 className="section-title">Pinned</h3>
          {pinned.map((c) => (
            <ClipCard key={c.id} clip={c} />
          ))}
        </section>
      )}
      {others.length > 0 && (
        <section className="stack">
          {pinned.length > 0 && <h3 className="section-title">Recent</h3>}
          {others.map((c) => (
            <ClipCard key={c.id} clip={c} />
          ))}
        </section>
      )}
    </div>
  );
}

function ClipCard({ clip }: { clip: ClipDTO }) {
  const [status, setStatus] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [busy, startTransition] = useTransition();
  const isLong = (clip.content?.length ?? 0) > 400 || (clip.content?.split("\n").length ?? 0) > 6;

  function flash(msg: string) {
    setStatus(msg);
    setTimeout(() => setStatus(null), 1800);
  }

  async function onCopy() {
    try {
      if (clip.type === "image" && clip.blobUrl) await copyImageToClipboard(clip.blobUrl);
      else await copyText(clip.content ?? "");
      flash("Copied!");
    } catch (e) {
      flash(clip.type === "image" ? "Can't copy here; use Download" : (e as Error).message);
    }
  }

  return (
    <article className={`card clip ${clip.pinned ? "pinned" : ""}`}>
      <div className="clip-body">
        {clip.type === "image" && clip.blobUrl ? (
          <a href={clip.blobUrl} target="_blank" rel="noopener noreferrer" className="clip-image">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={clip.thumbUrl ?? clip.blobUrl} alt="Clipboard image" loading="lazy" />
          </a>
        ) : clip.type === "link" ? (
          <a href={clip.content ?? "#"} target="_blank" rel="noopener noreferrer" className="clip-link">
            {clip.content}
          </a>
        ) : (
          <pre className={`clip-text ${isLong && !expanded ? "clamped" : ""}`}>{clip.content}</pre>
        )}
        {isLong && clip.type === "text" && (
          <button type="button" className="link-btn small" onClick={() => setExpanded((v) => !v)}>
            {expanded ? "Show less" : "Show more"}
          </button>
        )}
      </div>
      <div className="clip-meta row between wrap">
        <span className="muted small" suppressHydrationWarning>
          {clip.pinned && "📌 "}
          {timeAgo(clip.createdAt)}
          {clip.type === "image" && clip.sizeBytes != null && ` · ${formatBytes(clip.sizeBytes)}`}
        </span>
        <div className="row">
          {status && <span className="small status">{status}</span>}
          <button type="button" className="btn small" onClick={onCopy}>
            Copy
          </button>
          {clip.type === "image" && clip.blobUrl && (
            <a className="btn small" href={downloadUrl(clip.blobUrl)}>
              Download
            </a>
          )}
          <button
            type="button"
            className="btn small"
            disabled={busy}
            onClick={() => startTransition(async () => void (await setClipPinned(clip.id, !clip.pinned)))}
          >
            {clip.pinned ? "Unpin" : "Pin"}
          </button>
          <button
            type="button"
            className="btn small danger"
            disabled={busy}
            onClick={() => {
              if (!confirm("Delete this clip?")) return;
              startTransition(async () => void (await deleteClip(clip.id)));
            }}
          >
            Delete
          </button>
        </div>
      </div>
    </article>
  );
}
