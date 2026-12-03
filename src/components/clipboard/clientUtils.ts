"use client";

import { put } from "@vercel/blob/client";
import { addImageClip } from "@/app/actions/clips";

const THUMB_MAX = 480;
const SKIP_THUMB_BELOW = 150 * 1024; // small images are their own thumbnail
const MULTIPART_ABOVE = 10 * 1024 * 1024;

function safeName(name: string) {
  return (name || "image").replace(/[^a-zA-Z0-9._-]+/g, "_").slice(-80);
}

async function makeThumbnail(file: File): Promise<Blob | null> {
  if (file.size < SKIP_THUMB_BELOW || file.type === "image/svg+xml") return null;
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, THUMB_MAX / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), "image/webp", 0.75));
}

async function fetchClientToken(pathname: string, multipart: boolean): Promise<string> {
  const res = await fetch("/api/blob/upload", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      type: "blob.generate-client-token",
      payload: { pathname, clientPayload: null, multipart },
    }),
  });
  const data = (await res.json().catch(() => null)) as { clientToken?: string; error?: string } | null;
  if (!res.ok || !data?.clientToken) {
    throw new Error(data?.error || `Could not start upload (HTTP ${res.status}).`);
  }
  return data.clientToken;
}

/** Uploads an image (original + small preview) straight to Vercel Blob, then records the clip. */
export async function uploadImageClip(
  file: File,
  options?: { folderId?: string | null; tags?: string[] },
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!file.type.startsWith("image/")) return { ok: false, error: "Only images can be added." };
  try {
    const name = safeName(file.name);
    const thumb = await makeThumbnail(file).catch(() => null);
    const multipart = file.size > MULTIPART_ABOVE;

    const origPath = `clips/${name}`;
    const origToken = await fetchClientToken(origPath, multipart);
    const original = await put(origPath, file, {
      access: "public",
      token: origToken,
      contentType: file.type,
      multipart,
    });

    let thumbResult: { url: string; pathname: string } | null = null;
    if (thumb) {
      const thumbPath = `clips/thumbs/${name.replace(/\.[^.]+$/, "")}.webp`;
      thumbResult = await (async () => {
        const thumbToken = await fetchClientToken(thumbPath, false);
        return put(thumbPath, thumb, {
          access: "public",
          token: thumbToken,
          contentType: "image/webp",
        });
      })().catch(() => null);
    }

    return await addImageClip({
      blobUrl: original.url,
      blobPathname: original.pathname,
      thumbUrl: thumbResult?.url ?? null,
      thumbPathname: thumbResult?.pathname ?? null,
      mimeType: file.type,
      sizeBytes: file.size,
      folderId: options?.folderId ?? null,
      tags: options?.tags ?? [],
    });
  } catch (err) {
    return { ok: false, error: (err as Error).message || "Upload failed." };
  }
}

async function toPng(blob: Blob): Promise<Blob> {
  if (blob.type === "image/png") return blob;
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Conversion failed"))), "image/png"),
  );
}

export async function copyImageToClipboard(url: string) {
  if (!("ClipboardItem" in window) || !navigator.clipboard?.write) {
    throw new Error("This browser can't copy images.");
  }
  const png = (async () => {
    const res = await fetch(url, { mode: "cors" });
    if (!res.ok) throw new Error("Could not load image.");
    return toPng(await res.blob());
  })();
  await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
}

export async function copyText(text: string) {
  if (navigator.clipboard?.writeText && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }
  // Fallback for non-HTTPS (e.g. testing on a phone over the local network).
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  const ok = document.execCommand("copy");
  ta.remove();
  if (!ok) throw new Error("Copy failed.");
}

export function downloadUrl(blobUrl: string) {
  const u = new URL(blobUrl);
  u.searchParams.set("download", "1");
  return u.toString();
}

export function formatBytes(n: number | null) {
  if (n == null) return "";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function timeAgo(iso: string) {
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)} min ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} h ago`;
  if (diff < 86400 * 7) return `${Math.floor(diff / 86400)} d ago`;
  return new Date(iso).toLocaleDateString();
}
