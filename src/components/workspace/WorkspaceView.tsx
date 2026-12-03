"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { createFolder, deleteFolder, moveBookmark, moveFolder, renameFolder } from "@/app/actions/bookmarks";
import { addTextClip, deleteClip, moveClip, setClipPinned } from "@/app/actions/clips";
import { BookmarkEditor } from "@/components/bookmarks/BookmarkEditor";
import { TagInput } from "@/components/bookmarks/TagInput";
import {
  copyImageToClipboard,
  copyText,
  downloadUrl,
  formatBytes,
  timeAgo,
  uploadImageClip,
} from "@/components/clipboard/clientUtils";
import {
  BookmarkIcon,
  CheckIcon,
  ClipboardIcon,
  CopyIcon,
  DownloadIcon,
  EditIcon,
  ExternalLinkIcon,
  FolderIcon,
  GripIcon,
  ImageIcon,
  PinIcon,
  PlusIcon,
  SakuraFlower,
  SearchIcon,
  TrashIcon,
} from "@/components/Icons";
import { KuromiSticker } from "@/components/KuromiSticker";
import { CLIP_LIMIT, hostnameOf } from "@/lib/utils";
import { ClipEditor } from "./ClipEditor";
import type { BookmarkDTO, ClipDTO, FolderDTO } from "./types";

type View = "all" | "unsorted" | string; // string = folder id
type KindFilter = "all" | "clips" | "bookmarks";

const byPosition = <T extends { position: string }>(a: T, b: T) =>
  a.position < b.position ? -1 : a.position > b.position ? 1 : 0;

export function WorkspaceView({
  folders: initialFolders,
  bookmarks: initialBookmarks,
  clips: initialClips,
  allTags,
}: {
  folders: FolderDTO[];
  bookmarks: BookmarkDTO[];
  clips: ClipDTO[];
  allTags: string[];
}) {
  // Local copies for instant optimistic drag-and-drop; re-synced when server data refreshes.
  const [folders, setFolders] = useState(initialFolders);
  const [bookmarks, setBookmarks] = useState(initialBookmarks);
  const [clips, setClips] = useState(initialClips);
  useEffect(() => setFolders(initialFolders), [initialFolders]);
  useEffect(() => setBookmarks(initialBookmarks), [initialBookmarks]);
  useEffect(() => setClips(initialClips), [initialClips]);

  // Shared navigation & filters
  const [view, setView] = useState<View>("all");
  const [kindFilter, setKindFilter] = useState<KindFilter>("all");
  const [query, setQuery] = useState("");
  const [activeTags, setActiveTags] = useState<string[]>([]);

  // Composer state
  const [clipText, setClipText] = useState("");
  const [clipTags, setClipTags] = useState<string[]>([]);
  const [showClipTags, setShowClipTags] = useState(false);
  const [uploading, setUploading] = useState(0);
  const [dragFileOver, setDragFileOver] = useState(false);
  const [composerError, setComposerError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // Modals & inline editing
  const [editingBookmark, setEditingBookmark] = useState<BookmarkDTO | "new" | null>(null);
  const [editingClip, setEditingClip] = useState<ClipDTO | null>(null);
  const [newFolder, setNewFolder] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [dragging, setDragging] = useState<{ kind: "bm" | "clip" | "folder"; id: string } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [savingClip, startClipTransition] = useTransition();
  const [, startTransition] = useTransition();

  // Sliding indicator for the All / Clips / Bookmarks segmented control
  const segRefs = useRef<Record<KindFilter, HTMLButtonElement | null>>({ all: null, clips: null, bookmarks: null });
  const [segThumb, setSegThumb] = useState<{ x: number; width: number; ready: boolean }>({ x: 0, width: 0, ready: false });

  const updateSegThumb = useCallback(() => {
    const active = segRefs.current[kindFilter];
    if (!active) return;
    setSegThumb({ x: active.offsetLeft, width: active.offsetWidth, ready: true });
  }, [kindFilter]);

  useEffect(() => {
    window.addEventListener("resize", updateSegThumb);
    return () => window.removeEventListener("resize", updateSegThumb);
  }, [updateSegThumb]);

  useEffect(() => {
    if (view !== "all" && view !== "unsorted" && !folders.some((f) => f.id === view)) setView("all");
  }, [folders, view]);

  const currentFolder = folders.find((f) => f.id === view) ?? null;
  const activeFolderId = currentFolder ? currentFolder.id : null;
  const clipCount = clips.length;
  const clipFull = clipCount >= CLIP_LIMIT;
  const clipNearFull = !clipFull && clipCount >= Math.floor(CLIP_LIMIT * 0.85);
  const filtering = query.trim() !== "" || activeTags.length > 0;
  const canReorderBookmarks = view !== "all" && !filtering;

  // Filtered clips (by folder, search, tags)
  const visibleClips = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const tagSet = activeTags.map((t) => t.toLowerCase());
    return clips
      .filter((c) => (view === "all" ? true : view === "unsorted" ? c.folderId === null : c.folderId === view))
      .filter((c) => {
        const lowerTags = c.tags.map((t) => t.toLowerCase());
        if (!tagSet.every((t) => lowerTags.includes(t))) return false;
        if (!words.length) return true;
        const folderName = c.folderId ? (folders.find((f) => f.id === c.folderId)?.name ?? "") : "";
        const hay = `${c.content ?? ""} ${c.type} ${folderName} ${c.tags.join(" ")}`.toLowerCase();
        return words.every((w) => hay.includes(w));
      });
  }, [clips, folders, view, query, activeTags]);

  // Filtered bookmarks (by folder, search, tags)
  const visibleBookmarks = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const tagSet = activeTags.map((t) => t.toLowerCase());
    return bookmarks
      .filter((b) => (view === "all" ? true : view === "unsorted" ? b.folderId === null : b.folderId === view))
      .filter((b) => {
        const lowerTags = b.tags.map((t) => t.toLowerCase());
        if (!tagSet.every((t) => lowerTags.includes(t))) return false;
        if (!words.length) return true;
        const folderName = b.folderId ? (folders.find((f) => f.id === b.folderId)?.name ?? "") : "";
        const hay = `${b.title} ${b.url} ${b.note} ${folderName} ${b.tags.join(" ")}`.toLowerCase();
        return words.every((w) => hay.includes(w));
      })
      .sort((a, b) => {
        if (view === "all") {
          const fa = a.folderId ? folders.findIndex((f) => f.id === a.folderId) : Infinity;
          const fb = b.folderId ? folders.findIndex((f) => f.id === b.folderId) : Infinity;
          if (fa !== fb) return fa - fb;
        }
        return byPosition(a, b);
      });
  }, [bookmarks, folders, view, query, activeTags]);

  // Combined folder counts (bookmarks + clips)
  const counts = useMemo(() => {
    const m = new Map<string, { total: number; bookmarks: number; clips: number }>();
    const bump = (key: string, field: "bookmarks" | "clips") => {
      const cur = m.get(key) ?? { total: 0, bookmarks: 0, clips: 0 };
      cur[field]++;
      cur.total++;
      m.set(key, cur);
    };
    for (const b of bookmarks) bump(b.folderId ?? "unsorted", "bookmarks");
    for (const c of clips) bump(c.folderId ?? "unsorted", "clips");
    return m;
  }, [bookmarks, clips]);

  // All tags used across both bookmarks and clips
  const usedTags = useMemo(() => {
    const s = new Map<string, string>();
    for (const b of bookmarks) for (const t of b.tags) s.set(t.toLowerCase(), t);
    for (const c of clips) for (const t of c.tags) s.set(t.toLowerCase(), t);
    return [...s.values()].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
  }, [bookmarks, clips]);

  // Image upload helper
  async function addImages(files: File[]) {
    const images = files.filter((f) => f.type.startsWith("image/"));
    if (!images.length) return;
    setComposerError(null);
    for (const file of images) {
      setUploading((n) => n + 1);
      const res = await uploadImageClip(file, { folderId: activeFolderId, tags: clipTags });
      setUploading((n) => n - 1);
      if (!res.ok) {
        setComposerError(res.error);
        break;
      }
    }
  }

  function submitClipText() {
    if (!clipText.trim() || clipFull) return;
    setComposerError(null);
    startClipTransition(async () => {
      const res = await addTextClip(clipText, { folderId: activeFolderId, tags: clipTags });
      if (res.ok) {
        setClipText("");
        setClipTags([]);
      } else {
        setComposerError(res.error);
      }
    });
  }

  // Global Ctrl+V image paste (disabled while a modal is open)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (editingBookmark || editingClip) return;
      const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith("image/"));
      if (!files.length) return;
      e.preventDefault();
      if (clipFull) {
        setComposerError(`Clipboard is full (${CLIP_LIMIT}/${CLIP_LIMIT}). Delete a clip to add a new one.`);
        return;
      }
      void addImages(files);
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clipFull, activeFolderId, clipTags, editingBookmark, editingClip]);

  // Drag & drop sensors + collision
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const collision: CollisionDetection = (args) => {
    const kind = String(args.active.id).split(":")[0];
    if (kind === "folder") {
      return closestCenter({
        ...args,
        droppableContainers: args.droppableContainers.filter((c) => String(c.id).startsWith("folder:")),
      });
    }
    if (kind === "clip") {
      return pointerWithin({
        ...args,
        droppableContainers: args.droppableContainers.filter((c) => /^(folder:|drop:)/.test(String(c.id))),
      });
    }
    const within = pointerWithin({
      ...args,
      droppableContainers: args.droppableContainers.filter((c) => /^(folder:|drop:)/.test(String(c.id))),
    });
    if (within.length) return within;
    return closestCenter({
      ...args,
      droppableContainers: args.droppableContainers.filter((c) => String(c.id).startsWith("bm:")),
    });
  };

  function run(fn: () => Promise<{ ok: boolean; error?: string }>) {
    setActionError(null);
    startTransition(async () => {
      try {
        const res = await fn();
        if (!res.ok && res.error) setActionError(res.error);
      } catch (e) {
        setActionError((e as Error).message);
      }
    });
  }

  function onDragStart(e: DragStartEvent) {
    const [kind, id] = String(e.active.id).split(":");
    setDragging({ kind: kind as "bm" | "clip" | "folder", id });
  }

  function onDragEnd(e: DragEndEvent) {
    setDragging(null);
    const { active, over } = e;
    if (!over) return;
    const [aKind, aId] = String(active.id).split(":");
    const [oKind, oId] = String(over.id).split(":");

    if (aKind === "folder" && oKind === "folder" && aId !== oId) {
      const oldIndex = folders.findIndex((f) => f.id === aId);
      const newIndex = folders.findIndex((f) => f.id === oId);
      const next = arrayMove(folders, oldIndex, newIndex);
      setFolders(next);
      run(() => moveFolder(aId, next.map((f) => f.id)));
      return;
    }

    if (aKind === "clip" && (oKind === "folder" || oKind === "drop")) {
      const moving = clips.find((c) => c.id === aId);
      const target = oKind === "drop" ? null : oId;
      if (!moving || moving.folderId === target) return;
      setClips((prev) => prev.map((c) => (c.id === aId ? { ...c, folderId: target } : c)));
      run(() => moveClip(aId, target));
      return;
    }

    if (aKind !== "bm") return;
    const moving = bookmarks.find((b) => b.id === aId);
    if (!moving) return;

    if (oKind === "folder" || oKind === "drop") {
      const target = oKind === "drop" ? null : oId;
      if (moving.folderId === target) return;
      setBookmarks((prev) => prev.map((b) => (b.id === aId ? { ...b, folderId: target, position: "\uffff" } : b)));
      run(() => moveBookmark(aId, target, null));
      return;
    }

    if (oKind === "bm" && canReorderBookmarks && aId !== oId) {
      const oldIndex = visibleBookmarks.findIndex((b) => b.id === aId);
      const newIndex = visibleBookmarks.findIndex((b) => b.id === oId);
      if (oldIndex < 0 || newIndex < 0) return;
      const ordered = arrayMove(visibleBookmarks, oldIndex, newIndex);
      const rank = new Map(ordered.map((b, i) => [b.id, String(i).padStart(6, "0")]));
      setBookmarks((prev) => prev.map((b) => (rank.has(b.id) ? { ...b, position: rank.get(b.id)! } : b)));
      run(() => moveBookmark(aId, moving.folderId, ordered.map((b) => b.id)));
    }
  }

  function toggleTag(tag: string) {
    setActiveTags((prev) =>
      prev.some((t) => t.toLowerCase() === tag.toLowerCase())
        ? prev.filter((t) => t.toLowerCase() !== tag.toLowerCase())
        : [...prev, tag],
    );
  }

  const showClips = kindFilter === "all" || kindFilter === "clips";
  const showBookmarks = kindFilter === "all" || kindFilter === "bookmarks";
  const pinnedClips = visibleClips.filter((c) => c.pinned);
  const recentClips = visibleClips.filter((c) => !c.pinned);
  const shownCount = (showClips ? visibleClips.length : 0) + (showBookmarks ? visibleBookmarks.length : 0);

  const heading = view === "all" ? "All items" : view === "unsorted" ? "Unsorted" : (currentFolder?.name ?? "");
  const draggedBookmark = dragging?.kind === "bm" ? bookmarks.find((b) => b.id === dragging.id) : null;
  const draggedClip = dragging?.kind === "clip" ? clips.find((c) => c.id === dragging.id) : null;
  const draggedFolder = dragging?.kind === "folder" ? folders.find((f) => f.id === dragging.id) : null;

  const folderStat = currentFolder ? (counts.get(currentFolder.id) ?? { total: 0, bookmarks: 0, clips: 0 }) : null;

  useLayoutEffect(() => {
    updateSegThumb();
  }, [updateSegThumb, visibleClips.length, visibleBookmarks.length]);

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collision}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragCancel={() => setDragging(null)}
    >
      <div className="bm-layout">
        {/* Shared Folder Sidebar */}
        <aside className="bm-sidebar card">
          <button
            type="button"
            className={`folder-item ${view === "all" ? "active" : ""}`}
            onClick={() => setView("all")}
          >
            <SakuraFlower size={15} className="folder-icon" />
            <span className="folder-label">All</span>
            <span className="count">{bookmarks.length + clips.length}</span>
          </button>
          <UnsortedTarget
            active={view === "unsorted"}
            count={counts.get("unsorted")?.total ?? 0}
            onClick={() => setView("unsorted")}
          />
          <div className="folder-divider">Folders</div>
          <SortableContext items={folders.map((f) => `folder:${f.id}`)} strategy={verticalListSortingStrategy}>
            {folders.map((f) => (
              <SortableFolder
                key={f.id}
                folder={f}
                active={view === f.id}
                count={counts.get(f.id)?.total ?? 0}
                onClick={() => setView(f.id)}
              />
            ))}
          </SortableContext>
          {newFolder === null ? (
            <button type="button" className="folder-item add" onClick={() => setNewFolder("")}>
              <PlusIcon size={15} />
              <span>New folder</span>
            </button>
          ) : (
            <form
              className="folder-new"
              onSubmit={(e) => {
                e.preventDefault();
                const name = newFolder;
                setNewFolder(null);
                run(async () => {
                  const res = await createFolder(name);
                  if (res.ok && res.id) setView(res.id);
                  return res;
                });
              }}
            >
              <input
                autoFocus
                value={newFolder}
                placeholder="Folder name"
                onChange={(e) => setNewFolder(e.target.value)}
                onBlur={() => !newFolder.trim() && setNewFolder(null)}
                onKeyDown={(e) => e.key === "Escape" && setNewFolder(null)}
              />
            </form>
          )}
        </aside>

        {/* Main Unified Workspace */}
        <section className="bm-main stack">
          {/* Header, Type Tabs, Search & Shared Tags */}
          <div className="card stack">
            <div className="row between wrap">
              {renaming !== null && currentFolder ? (
                <form
                  className="row"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const name = renaming;
                    setRenaming(null);
                    run(() => renameFolder(currentFolder.id, name));
                  }}
                >
                  <input autoFocus value={renaming} onChange={(e) => setRenaming(e.target.value)} />
                  <button className="btn small primary" type="submit">
                    Save
                  </button>
                  <button className="btn small" type="button" onClick={() => setRenaming(null)}>
                    Cancel
                  </button>
                </form>
              ) : (
                <div className="row">
                  <SakuraFlower size={18} className="sakura-accent" />
                  <h2>{heading}</h2>
                </div>
              )}

              <div className="row wrap">
                {currentFolder && renaming === null && (
                  <>
                    <button type="button" className="btn small" onClick={() => setRenaming(currentFolder.name)}>
                      <EditIcon size={14} />
                      <span>Rename</span>
                    </button>
                    <button type="button" className="btn small danger ghost-btn" onClick={() => setConfirmDelete(true)}>
                      <TrashIcon size={14} />
                      <span>Delete</span>
                    </button>
                  </>
                )}
                <button type="button" className="btn primary" onClick={() => setEditingBookmark("new")}>
                  <PlusIcon size={16} />
                  <span>Add bookmark</span>
                </button>
              </div>
            </div>

            {/* Unified Search + Segmented Kind Filter */}
            <div className="toolbar-row">
              <div className="search-wrap">
                <SearchIcon size={16} className="search-icon" />
                <input
                  type="search"
                  className="search"
                  placeholder="Search clips, bookmarks, notes or tags…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>

              <div className="segmented" role="tablist" aria-label="Filter item type">
                <span
                  className={`seg-thumb ${segThumb.ready ? "ready" : ""}`}
                  aria-hidden="true"
                  style={{
                    width: `${segThumb.width}px`,
                    transform: `translate3d(${segThumb.x}px, 0, 0)`,
                  }}
                />
                <button
                  ref={(el) => {
                    segRefs.current.all = el;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={kindFilter === "all"}
                  className={kindFilter === "all" ? "active" : ""}
                  onClick={() => setKindFilter("all")}
                >
                  All <span className="seg-count">{visibleClips.length + visibleBookmarks.length}</span>
                </button>
                <button
                  ref={(el) => {
                    segRefs.current.clips = el;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={kindFilter === "clips"}
                  className={kindFilter === "clips" ? "active" : ""}
                  onClick={() => setKindFilter("clips")}
                >
                  <ClipboardIcon size={14} />
                  <span>Clips</span>
                  <span className="seg-count">{visibleClips.length}</span>
                </button>
                <button
                  ref={(el) => {
                    segRefs.current.bookmarks = el;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={kindFilter === "bookmarks"}
                  className={kindFilter === "bookmarks" ? "active" : ""}
                  onClick={() => setKindFilter("bookmarks")}
                >
                  <BookmarkIcon size={14} />
                  <span>Bookmarks</span>
                  <span className="seg-count">{visibleBookmarks.length}</span>
                </button>
              </div>
            </div>

            {/* Shared Tags across both Clips & Bookmarks */}
            {usedTags.length > 0 && (
              <div className="tag-list">
                {usedTags.map((t) => {
                  const on = activeTags.some((a) => a.toLowerCase() === t.toLowerCase());
                  return (
                    <button key={t} type="button" className={`tag ${on ? "on" : "ghost"}`} onClick={() => toggleTag(t)}>
                      #{t}
                    </button>
                  );
                })}
                {activeTags.length > 0 && (
                  <button type="button" className="link-btn small" onClick={() => setActiveTags([])}>
                    Clear tags
                  </button>
                )}
              </div>
            )}

            {actionError && (
              <div className="error banner row">
                <KuromiSticker mood="grumpy" size={38} />
                <span>{actionError}</span>
              </div>
            )}
          </div>

          {/* Quick Clipboard Composer (smoothly folds away in Bookmarks-only view) */}
          <div className={`collapse-wrap ${showClips ? "open" : ""}`} aria-hidden={!showClips}>
            <div className="collapse-inner">
              <section
                className={`card composer ${dragFileOver ? "drop-over" : ""}`}
                onDragOver={(e) => {
                  if (clipFull || !Array.from(e.dataTransfer.types).includes("Files")) return;
                  e.preventDefault();
                  setDragFileOver(true);
                }}
                onDragLeave={() => setDragFileOver(false)}
                onDrop={(e) => {
                  setDragFileOver(false);
                  const files = Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith("image/"));
                  if (!files.length) return;
                  e.preventDefault();
                  if (clipFull) {
                    setComposerError(`Clipboard is full (${CLIP_LIMIT}/${CLIP_LIMIT}). Delete a clip to add a new one.`);
                    return;
                  }
                  void addImages(files);
                }}
              >
                <div className="row between wrap">
                  <div className="row">
                    <ClipboardIcon size={16} className="sakura-accent" />
                    <h3>Quick clipboard</h3>
                    {currentFolder && <span className="folder-chip">in {currentFolder.name}</span>}
                  </div>
                  <span
                    className={`counter-pill ${clipFull ? "full" : clipNearFull ? "near" : ""}`}
                    title="Total clips stored"
                  >
                    {clipCount} / {CLIP_LIMIT} clips
                  </span>
                </div>

                <textarea
                  value={clipText}
                  onChange={(e) => setClipText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                      e.preventDefault();
                      submitClipText();
                    }
                  }}
                  placeholder={
                    clipFull
                      ? "Clipboard is full. Delete a clip to add a new one."
                      : "Type or paste text, a link, or press Ctrl+V / drop an image…"
                  }
                  rows={2}
                  disabled={clipFull || !showClips}
                />

                <div className={`collapse-wrap ${showClipTags && !clipFull ? "open" : ""}`}>
                  <div className="collapse-inner">
                    <TagInput value={clipTags} onChange={setClipTags} suggestions={allTags} />
                  </div>
                </div>

                <div className="row between wrap">
                  <div className="row wrap">
                    <button
                      type="button"
                      className="btn small soft"
                      onClick={() => fileRef.current?.click()}
                      disabled={clipFull || !showClips}
                    >
                      <ImageIcon size={15} />
                      <span>Add image</span>
                    </button>
                    <button
                      type="button"
                      className={`btn small ${showClipTags || clipTags.length > 0 ? "pin-active" : "ghost-btn"}`}
                      onClick={() => setShowClipTags((v) => !v)}
                      disabled={clipFull || !showClips}
                    >
                      <span>{clipTags.length > 0 ? `Tags (${clipTags.length})` : "+ Tags"}</span>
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
                    className="btn primary small"
                    onClick={submitClipText}
                    disabled={clipFull || !showClips || savingClip || !clipText.trim()}
                  >
                    {savingClip ? "Saving…" : "Save clip"}
                  </button>
                </div>

                {clipFull && (
                  <div className="warn banner row">
                    <KuromiSticker mood="shocked" size={44} />
                    <span>Clipboard is full ({CLIP_LIMIT}/{CLIP_LIMIT})! Delete a clip to save a new one.</span>
                  </div>
                )}
                {composerError && (
                  <div className="error banner row" role="alert">
                    <KuromiSticker mood="crying" size={44} />
                    <span>{composerError}</span>
                  </div>
                )}
              </section>
            </div>
          </div>

          {/* Animated Content Panel (smoothly glides when switching folders, item types, or tags) */}
          <div key={`${view}:${kindFilter}:${activeTags.join(",")}`} className="panel-switch">
          {/* Expressive Kuromi Empty States */}
          {shownCount === 0 ? (
            <div className="empty-state">
              {filtering ? (
                <>
                  <KuromiSticker mood="confused" size={104} />
                  <p className="empty-title">Hmm, nothing matched that…</p>
                  <p className="muted small">Try a different keyword or clear your tag filters.</p>
                  <button
                    type="button"
                    className="btn soft small"
                    onClick={() => {
                      setQuery("");
                      setActiveTags([]);
                    }}
                  >
                    Clear filters
                  </button>
                </>
              ) : (
                <>
                  <KuromiSticker mood="sleepy" size={104} />
                  <p className="empty-title">Nothing here yet…</p>
                  <p className="muted small">
                    {currentFolder
                      ? `Drop clips or bookmarks into “${currentFolder.name}”, or add something new above.`
                      : "Save a clip above or add a bookmark to get started."}
                  </p>
                </>
              )}
            </div>
          ) : (
            <div className="stack">
              {/* Pinned Clips */}
              {showClips && pinnedClips.length > 0 && (
                <section className="stack">
                  <h3 className="section-title">
                    <SakuraFlower size={13} className="sakura-accent" />
                    <span>Pinned clips</span>
                  </h3>
                  {pinnedClips.map((c) => (
                    <DraggableClipCard
                      key={c.id}
                      clip={c}
                      folderName={view === "all" ? folders.find((f) => f.id === c.folderId)?.name : undefined}
                      activeTags={activeTags}
                      onTag={toggleTag}
                      onOrganize={() => setEditingClip(c)}
                    />
                  ))}
                </section>
              )}

              {/* Recent Clips */}
              {showClips && recentClips.length > 0 && (
                <section className="stack">
                  <h3 className="section-title">
                    <ClipboardIcon size={13} className="sakura-accent" />
                    <span>{pinnedClips.length > 0 ? "Recent clips" : "Clipboard"}</span>
                  </h3>
                  {recentClips.map((c) => (
                    <DraggableClipCard
                      key={c.id}
                      clip={c}
                      folderName={view === "all" ? folders.find((f) => f.id === c.folderId)?.name : undefined}
                      activeTags={activeTags}
                      onTag={toggleTag}
                      onOrganize={() => setEditingClip(c)}
                    />
                  ))}
                </section>
              )}

              {/* Bookmarks */}
              {showBookmarks && visibleBookmarks.length > 0 && (
                <section className="stack">
                  <div className="row between wrap">
                    <h3 className="section-title">
                      <BookmarkIcon size={13} className="sakura-accent" />
                      <span>Bookmarks</span>
                    </h3>
                    {!canReorderBookmarks && visibleBookmarks.length > 1 && (
                      <span className="muted small">
                        {view === "all"
                          ? "Open a folder to reorder, or drag onto a folder to move."
                          : "Clear filters to reorder."}
                      </span>
                    )}
                  </div>
                  <SortableContext
                    items={visibleBookmarks.map((b) => `bm:${b.id}`)}
                    strategy={verticalListSortingStrategy}
                  >
                    <ul className="bm-list">
                      {visibleBookmarks.map((b) => (
                        <SortableBookmark
                          key={b.id}
                          bookmark={b}
                          folderName={view === "all" ? folders.find((f) => f.id === b.folderId)?.name : undefined}
                          activeTags={activeTags}
                          onTag={toggleTag}
                          onEdit={() => setEditingBookmark(b)}
                        />
                      ))}
                    </ul>
                  </SortableContext>
                </section>
              )}
            </div>
          )}
          </div>
        </section>
      </div>

      {/* Drag Overlay */}
      <DragOverlay>
        {draggedBookmark ? (
          <div className="card drag-overlay">
            <BookmarkIcon size={15} className="sakura-accent" />
            <span>{draggedBookmark.title}</span>
          </div>
        ) : draggedClip ? (
          <div className="card drag-overlay">
            <ClipboardIcon size={15} className="sakura-accent" />
            <span>
              {draggedClip.type === "image"
                ? "Image clip"
                : (draggedClip.content ?? "").slice(0, 40) + ((draggedClip.content?.length ?? 0) > 40 ? "…" : "")}
            </span>
          </div>
        ) : draggedFolder ? (
          <div className="card drag-overlay">
            <FolderIcon size={15} className="sakura-accent" />
            <span>{draggedFolder.name}</span>
          </div>
        ) : null}
      </DragOverlay>

      {/* Modals */}
      {editingBookmark && (
        <BookmarkEditor
          bookmark={editingBookmark === "new" ? null : editingBookmark}
          defaultFolderId={activeFolderId}
          folders={folders}
          allTags={allTags}
          onClose={() => setEditingBookmark(null)}
        />
      )}

      {editingClip && (
        <ClipEditor
          clip={editingClip}
          folders={folders}
          allTags={allTags}
          onClose={() => setEditingClip(null)}
        />
      )}

      {confirmDelete && currentFolder && (
        <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && setConfirmDelete(false)}>
          <div className="card modal center">
            <KuromiSticker mood="shocked" size={84} className="modal-sticker" />
            <h2>Delete “{currentFolder.name}”?</h2>
            <p className="muted">
              This folder has {folderStat?.bookmarks ?? 0} bookmark{(folderStat?.bookmarks ?? 0) === 1 ? "" : "s"} and{" "}
              {folderStat?.clips ?? 0} clip{(folderStat?.clips ?? 0) === 1 ? "" : "s"}. What should happen to them?
            </p>
            <div className="stack">
              <button
                type="button"
                className="btn soft"
                onClick={() => {
                  setConfirmDelete(false);
                  setView("unsorted");
                  run(() => deleteFolder(currentFolder.id, "keep"));
                }}
              >
                Move them to Unsorted
              </button>
              <button
                type="button"
                className="btn danger"
                onClick={() => {
                  setConfirmDelete(false);
                  setView("all");
                  run(() => deleteFolder(currentFolder.id, "delete"));
                }}
              >
                Delete them too
              </button>
              <button type="button" className="btn" onClick={() => setConfirmDelete(false)}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </DndContext>
  );
}

function UnsortedTarget({ active, count, onClick }: { active: boolean; count: number; onClick: () => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: "drop:unsorted" });
  return (
    <button
      ref={setNodeRef}
      type="button"
      className={`folder-item ${active ? "active" : ""} ${isOver ? "drop-over" : ""}`}
      onClick={onClick}
    >
      <FolderIcon size={15} className="folder-icon" />
      <span className="folder-label">Unsorted</span>
      <span className="count">{count}</span>
    </button>
  );
}

function SortableFolder({
  folder,
  active,
  count,
  onClick,
}: {
  folder: FolderDTO;
  active: boolean;
  count: number;
  onClick: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging, isOver, active: dragActive } =
    useSortable({ id: `folder:${folder.id}` });
  const itemOver = isOver && /^(bm:|clip:)/.test(String(dragActive?.id ?? ""));
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.35 : 1 }}
      className={`folder-item ${active ? "active" : ""} ${itemOver ? "drop-over" : ""}`}
    >
      <span className="drag-handle" {...attributes} {...listeners} aria-label={`Reorder ${folder.name}`}>
        <GripIcon size={14} />
      </span>
      <button type="button" className="folder-name" onClick={onClick}>
        <FolderIcon size={15} className="folder-icon" />
        <span>{folder.name}</span>
      </button>
      <span className="count">{count}</span>
    </div>
  );
}

function DraggableClipCard({
  clip,
  folderName,
  activeTags,
  onTag,
  onOrganize,
}: {
  clip: ClipDTO;
  folderName?: string;
  activeTags: string[];
  onTag: (t: string) => void;
  onOrganize: () => void;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: `clip:${clip.id}` });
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
    <article
      ref={setNodeRef}
      style={{ opacity: isDragging ? 0.35 : 1 }}
      className={`card clip ${clip.pinned ? "pinned" : ""}`}
    >
      <div className="clip-top">
        <span className="drag-handle" {...attributes} {...listeners} aria-label="Drag clip to a folder">
          <GripIcon size={16} />
        </span>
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
          {(folderName || clip.tags.length > 0) && (
            <div className="tag-list clip-tags">
              {folderName && <span className="folder-chip">{folderName}</span>}
              {clip.tags.map((t) => (
                <button
                  key={t}
                  type="button"
                  className={`tag small ${activeTags.some((a) => a.toLowerCase() === t.toLowerCase()) ? "on" : "ghost"}`}
                  onClick={() => onTag(t)}
                >
                  #{t}
                </button>
              ))}
            </div>
          )}
        </div>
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
          <button type="button" className="btn small ghost-btn" onClick={onOrganize} title="Folder & tags">
            <EditIcon size={14} />
            <span>Organize</span>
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

function SortableBookmark({
  bookmark,
  folderName,
  activeTags,
  onTag,
  onEdit,
}: {
  bookmark: BookmarkDTO;
  folderName?: string;
  activeTags: string[];
  onTag: (t: string) => void;
  onEdit: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: `bm:${bookmark.id}`,
  });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.35 : 1 }}
      className="card bm-item"
    >
      <span className="drag-handle" {...attributes} {...listeners} aria-label={`Drag ${bookmark.title}`}>
        <GripIcon size={16} />
      </span>
      <div className="bm-content">
        <a href={bookmark.url} target="_blank" rel="noopener noreferrer" className="bm-title">
          <span>{bookmark.title}</span>
          <ExternalLinkIcon size={13} className="inline-icon muted-icon" />
        </a>
        <div className="muted small bm-host">
          {hostnameOf(bookmark.url)}
          {folderName && <span className="folder-chip">{folderName}</span>}
        </div>
        {bookmark.note && <p className="bm-note">{bookmark.note}</p>}
        {bookmark.tags.length > 0 && (
          <div className="tag-list">
            {bookmark.tags.map((t) => (
              <button
                key={t}
                type="button"
                className={`tag small ${activeTags.some((a) => a.toLowerCase() === t.toLowerCase()) ? "on" : "ghost"}`}
                onClick={() => onTag(t)}
              >
                #{t}
              </button>
            ))}
          </div>
        )}
      </div>
      <button type="button" className="btn small ghost-btn" onClick={onEdit} aria-label={`Edit ${bookmark.title}`}>
        <EditIcon size={14} />
        <span>Edit</span>
      </button>
    </li>
  );
}
