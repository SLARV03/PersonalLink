"use client";

import { useEffect, useState, useTransition } from "react";
import { deleteBookmark, saveBookmark } from "@/app/actions/bookmarks";
import { TagInput } from "./TagInput";
import type { BookmarkDTO, FolderDTO } from "./BookmarksView";

export function BookmarkEditor({
  bookmark,
  defaultFolderId,
  folders,
  allTags,
  onClose,
}: {
  bookmark: BookmarkDTO | null; // null = new
  defaultFolderId: string | null;
  folders: FolderDTO[];
  allTags: string[];
  onClose: () => void;
}) {
  const [url, setUrl] = useState(bookmark?.url ?? "");
  const [title, setTitle] = useState(bookmark?.title ?? "");
  const [note, setNote] = useState(bookmark?.note ?? "");
  const [folderId, setFolderId] = useState<string | null>(bookmark ? bookmark.folderId : defaultFolderId);
  const [tags, setTags] = useState<string[]>(bookmark?.tags ?? []);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await saveBookmark({ id: bookmark?.id, url, title, note, folderId, tags });
      if (res.ok) onClose();
      else setError(res.error);
    });
  }

  function remove() {
    if (!bookmark || !confirm("Delete this bookmark?")) return;
    startTransition(async () => {
      await deleteBookmark(bookmark.id);
      onClose();
    });
  }

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="card modal" onSubmit={submit}>
        <h2>{bookmark ? "Edit bookmark" : "New bookmark"}</h2>
        <label className="field">
          <span>Link</span>
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://example.com"
            inputMode="url"
            autoFocus={!bookmark}
            required
          />
        </label>
        <label className="field">
          <span>Title</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Leave blank to use the site name" />
        </label>
        <label className="field">
          <span>Folder</span>
          <select value={folderId ?? ""} onChange={(e) => setFolderId(e.target.value || null)}>
            <option value="">Unsorted</option>
            {folders.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </label>
        <div className="field">
          <span>Tags</span>
          <TagInput value={tags} onChange={setTags} suggestions={allTags} />
        </div>
        <label className="field">
          <span>Note</span>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} placeholder="Optional" />
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="row between">
          <div>
            {bookmark && (
              <button type="button" className="btn danger" onClick={remove} disabled={pending}>
                Delete
              </button>
            )}
          </div>
          <div className="row">
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn primary" disabled={pending}>
              {pending ? "Saving…" : "Save"}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
