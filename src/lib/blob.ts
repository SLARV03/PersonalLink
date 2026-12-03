import "server-only";
import { del } from "@vercel/blob";
import { isBlobUrl } from "./utils";

/**
 * Finds the Vercel Blob read-write token: prefers BLOB_READ_WRITE_TOKEN,
 * and falls back to any custom-prefixed *_READ_WRITE_TOKEN connected via Vercel Storage.
 */
export function getBlobToken(): string | undefined {
  if (process.env.BLOB_READ_WRITE_TOKEN) return process.env.BLOB_READ_WRITE_TOKEN;
  for (const [key, value] of Object.entries(process.env)) {
    if (key.endsWith("_READ_WRITE_TOKEN") && value?.startsWith("vercel_blob_rw_")) {
      return value;
    }
  }
  return undefined;
}

export async function deleteBlobs(urls: (string | null | undefined)[]) {
  const valid = urls.filter((u): u is string => !!u && isBlobUrl(u));
  if (!valid.length) return;
  const token = getBlobToken();
  await del(valid, token ? { token } : undefined).catch((e) => console.error("Blob delete failed", e));
}
