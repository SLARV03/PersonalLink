"use client";

import { useEffect, useState, useTransition } from "react";
import { deleteClip, updateClipMeta } from "@/app/actions/clips";
import { SakuraFlower, TrashIcon } from "@/components/Icons";
import { TagInput } from "@/components/bookmarks/TagInput";
import type { ClipDTO, FolderDTO } from "./types";

export function ClipEditor({
  clip,
  folders,
  allTags,
  onClose,
}: {
  clip: ClipDTO;
  folders: FolderDTO[];
  allTags: string[];
  onClose: () => void;
}) {
  const [folderId, setFolderId] = useState<string | null>(clip.folderId);
  const [tags, setTags] = useState<string[]>(clip.tags);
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
      const res = await updateClipMeta(clip.id, folderId, tags);
      if (res.ok) onClose();
      else setError(res.error);
    });
  }

  function remove() {
    if (!confirm("Delete this clip?")) return;
    startTransition(async () => {
      await deleteClip(clip.id);
      onClose();
    });
  }

  const preview =
    clip.type === "image"
      ? "Image clip"
      : (clip.content ?? "").slice(0, 120) + ((clip.content?.length ?? 0) > 120 ? "…" : "");

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="card modal" onSubmit={submit}>
        <div className="row">
          <SakuraFlower size={18} className="sakura-accent" />
          <h2>Organize clip</h2>
        </div>

        <p className="muted small clip-preview-line">{preview}</p>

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

        {error && (
          <p className="error banner" role="alert">
            {error}
          </p>
        )}

        <div className="row between">
          <button type="button" className="btn danger ghost-btn" onClick={remove} disabled={pending}>
            <TrashIcon size={15} />
            <span>Delete</span>
          </button>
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
