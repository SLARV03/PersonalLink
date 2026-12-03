export const CLIP_LIMIT = 100;
export const MAX_TEXT_CLIP_BYTES = 100 * 1024;

const URL_ONLY = /^https?:\/\/[^\s]+$/i;

export function detectClipType(text: string): "text" | "link" {
  return URL_ONLY.test(text.trim()) ? "link" : "text";
}

/** Normalises a user-entered URL; returns null if it isn't a valid http(s) URL. */
export function normalizeUrl(input: string): string | null {
  let value = input.trim();
  if (!value) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(value)) value = `https://${value}`;
  try {
    const u = new URL(value);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    return u.toString();
  } catch {
    return null;
  }
}

export function hostnameOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** True if the URL points at this project's Vercel Blob storage. */
export function isBlobUrl(url: string) {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && u.hostname.endsWith(".blob.vercel-storage.com");
  } catch {
    return false;
  }
}
