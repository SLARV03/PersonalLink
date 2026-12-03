"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { addTextClip, deleteClip, setClipPinned } from "@/app/actions/clips";
import {
  CheckIcon,
  CopyIcon,
  DownloadIcon,
  ExternalLinkIcon,
  ImageIcon,
  PinIcon,
  SakuraFlower,
  TrashIcon,
} from "@/components/Icons";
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
  const nearFull = !full && count >= Math.floor(CLIP_LIMIT * 0.85);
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
    <div className="stack narrow fade-up">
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
          <div className="row">
            <SakuraFlower size={18} className="sakura-accent" />
            <h2>Clipboard</h2>
          </div>
          <span
            className={`counter-pill ${full ? "full" : nearFull ? "near" : ""}`}
            title="Clips stored"
          >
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
          placeholder={
            full
              ? "Clipboard is full. Delete a clip to add a new one."
              : "Type or paste text, a link, or press Ctrl+V / drop an image…"
          }
          rows={3}
          disabled={full}
        />

        <div className="row between wrap">
          <div className="row">
            <button type="button" className="btn soft" onClick={() => fileRef.current?.click()} disabled={full}>
              <ImageIcon size={16} />
              <span>Add image</span>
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
            {uploading > 0 && <span className="muted small uploading-pulse">Uploading {uploading}…</span>}
          </div>
          <button
            type="button"
            className="btn primary"
            onClick={submitText}
            disabled={full || pending || !text.trim()}
          >
            {pending ? "Saving…" : "Save clip"}
          </button>
        </div>

        {full && <p className="warn banner">Clipboard is full. Delete a clip to add a new one.</p>}
        {error && (
          <p className="error banner" role="alert">
            {error}
          </p>
        )}
      </section>

      {clips.length === 0 && (
        <div className="empty-state">
          <SakuraFlower size={28} className="sakura-accent" />
          <p className="muted">No clips yet. Anything you save here shows up on all your devices.</p>
        </div>
      )}

      {pinned.length > 0 && (
        <section className="stack">
          <h3 className="section-title">
            <SakuraFlower size={13} className="sakura-accent" />
            <span>Pinned</span>
          </h3>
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
  const [copied, setCopied] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [busy, startTransition] = useTransition();
  const isLong = (clip.content?.length ?? 0) > 400 || (clip.content?.split("\n").length ?? 0) > 6;

  function flash(msg: string, isCopied = false) {
    setStatus(msg);
    setCopied(isCopied);
    setTimeout(() => {
      setStatus(null);
      setCopied(false);
    }, 1800);
  }

  async function onCopy() {
    try {
      if (clip.type === "image" && clip.blobUrl) await copyImageToClipboard(clip.blobUrl);
      else await copyText(clip.content ?? "");
      flash("Copied", true);
    } catch (e) {
      flash(clip.type === "image" ? "Can't copy here; use Download" : (e as Error).message, false);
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
            <span>{clip.content}</span>
            <ExternalLinkIcon size={14} className="inline-icon" />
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
        <span className="muted small row" suppressHydrationWarning>
          {clip.pinned && <PinIcon size={13} filled className="sakura-accent" />}
          <span>
            {timeAgo(clip.createdAt)}
            {clip.type === "image" && clip.sizeBytes != null && ` · ${formatBytes(clip.sizeBytes)}`}
          </span>
        </span>
        <div className="row wrap">
          {status && !copied && <span className="small warn">{status}</span>}
          <button type="button" className={`btn small ${copied ? "copied" : "soft"}`} onClick={onCopy}>
            {copied ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
            <span>{copied ? "Copied" : "Copy"}</span>
          </button>
          {clip.type === "image" && clip.blobUrl && (
            <a className="btn small" href={downloadUrl(clip.blobUrl)}>
              <DownloadIcon size={14} />
              <span>Download</span>
            </a>
          )}
          <button
            type="button"
            className={`btn small ${clip.pinned ? "pin-active" : ""}`}
            disabled={busy}
            onClick={() => startTransition(async () => void (await setClipPinned(clip.id, !clip.pinned)))}
          >
            <PinIcon size={14} filled={clip.pinned} />
            <span>{clip.pinned ? "Unpin" : "Pin"}</span>
          </button>
          <button
            type="button"
            className="btn small danger ghost-btn"
            disabled={busy}
            aria-label="Delete clip"
            title="Delete"
            onClick={() => {
              if (!confirm("Delete this clip?")) return;
              startTransition(async () => void (await deleteClip(clip.id)));
            }}
          >
            <TrashIcon size={14} />
          </button>
        </div>
      </div>
    </article>
  );
}
