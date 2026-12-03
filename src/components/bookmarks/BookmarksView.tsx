"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  pointerWithin,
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
import {
  BookmarkIcon,
  EditIcon,
  ExternalLinkIcon,
  FolderIcon,
  GripIcon,
  PlusIcon,
  SakuraFlower,
  SearchIcon,
  TrashIcon,
} from "@/components/Icons";
import { hostnameOf } from "@/lib/utils";
import { BookmarkEditor } from "./BookmarkEditor";

export type FolderDTO = { id: string; name: string; position: string };
export type BookmarkDTO = {
  id: string;
  folderId: string | null;
  url: string;
  title: string;
  note: string;
  position: string;
  tags: string[];
  createdAt: string;
};

type View = "all" | "unsorted" | string; // string = folder id

const byPosition = <T extends { position: string }>(a: T, b: T) =>
  a.position < b.position ? -1 : a.position > b.position ? 1 : 0;

export function BookmarksView({
  folders: initialFolders,
  bookmarks: initialBookmarks,
  allTags,
}: {
  folders: FolderDTO[];
  bookmarks: BookmarkDTO[];
  allTags: string[];
}) {
  // Local copies so drag-and-drop feels instant; re-synced whenever the server sends new data.
  const [folders, setFolders] = useState(initialFolders);
  const [items, setItems] = useState(initialBookmarks);
  useEffect(() => setFolders(initialFolders), [initialFolders]);
  useEffect(() => setItems(initialBookmarks), [initialBookmarks]);

  const [view, setView] = useState<View>("all");
  const [query, setQuery] = useState("");
  const [activeTags, setActiveTags] = useState<string[]>([]);
  const [editing, setEditing] = useState<BookmarkDTO | "new" | null>(null);
  const [newFolder, setNewFolder] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [dragging, setDragging] = useState<{ kind: "bm" | "folder"; id: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  // If the selected folder disappears (deleted on another device), fall back to "All".
  useEffect(() => {
    if (view !== "all" && view !== "unsorted" && !folders.some((f) => f.id === view)) setView("all");
  }, [folders, view]);

  const currentFolder = folders.find((f) => f.id === view) ?? null;
  const filtering = query.trim() !== "" || activeTags.length > 0;
  const canReorder = view !== "all" && !filtering;

  const visible = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const tagSet = activeTags.map((t) => t.toLowerCase());
    return items
      .filter((b) => (view === "all" ? true : view === "unsorted" ? b.folderId === null : b.folderId === view))
      .filter((b) => {
        const lowerTags = b.tags.map((t) => t.toLowerCase());
        if (!tagSet.every((t) => lowerTags.includes(t))) return false;
        if (!words.length) return true;
        const hay = `${b.title} ${b.url} ${b.note} ${b.tags.join(" ")}`.toLowerCase();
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
  }, [items, folders, view, query, activeTags]);

  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const b of items) m.set(b.folderId ?? "unsorted", (m.get(b.folderId ?? "unsorted") ?? 0) + 1);
    return m;
  }, [items]);

  const usedTags = useMemo(() => {
    const s = new Map<string, string>();
    for (const b of items) for (const t of b.tags) s.set(t.toLowerCase(), t);
    return [...s.values()].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
  }, [items]);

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
    setError(null);
    startTransition(async () => {
      try {
        const res = await fn();
        if (!res.ok && res.error) setError(res.error);
      } catch (e) {
        setError((e as Error).message);
      }
    });
  }

  function onDragStart(e: DragStartEvent) {
    const [kind, id] = String(e.active.id).split(":");
    setDragging({ kind: kind as "bm" | "folder", id });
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

    if (aKind !== "bm") return;
    const moving = items.find((b) => b.id === aId);
    if (!moving) return;

    if (oKind === "folder" || oKind === "drop") {
      const target = oKind === "drop" ? null : oId;
      if (moving.folderId === target) return;
      setItems((prev) => prev.map((b) => (b.id === aId ? { ...b, folderId: target, position: "\uffff" } : b)));
      run(() => moveBookmark(aId, target, null));
      return;
    }

    if (oKind === "bm" && canReorder && aId !== oId) {
      const oldIndex = visible.findIndex((b) => b.id === aId);
      const newIndex = visible.findIndex((b) => b.id === oId);
      if (oldIndex < 0 || newIndex < 0) return;
      const ordered = arrayMove(visible, oldIndex, newIndex);
      const rank = new Map(ordered.map((b, i) => [b.id, String(i).padStart(6, "0")]));
      setItems((prev) => prev.map((b) => (rank.has(b.id) ? { ...b, position: rank.get(b.id)! } : b)));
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

  const heading = view === "all" ? "All bookmarks" : view === "unsorted" ? "Unsorted" : (currentFolder?.name ?? "");
  const draggedBookmark = dragging?.kind === "bm" ? items.find((b) => b.id === dragging.id) : null;
  const draggedFolder = dragging?.kind === "folder" ? folders.find((f) => f.id === dragging.id) : null;

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collision}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragCancel={() => setDragging(null)}
    >
      <div className="bm-layout fade-up">
        <aside className="bm-sidebar card">
          <button
            type="button"
            className={`folder-item ${view === "all" ? "active" : ""}`}
            onClick={() => setView("all")}
          >
            <BookmarkIcon size={15} className="folder-icon" />
            <span className="folder-label">All</span>
            <span className="count">{items.length}</span>
          </button>
          <UnsortedTarget
            active={view === "unsorted"}
            count={counts.get("unsorted") ?? 0}
            onClick={() => setView("unsorted")}
          />
          <div className="folder-divider">Folders</div>
          <SortableContext items={folders.map((f) => `folder:${f.id}`)} strategy={verticalListSortingStrategy}>
            {folders.map((f) => (
              <SortableFolder
                key={f.id}
                folder={f}
                active={view === f.id}
                count={counts.get(f.id) ?? 0}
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

        <section className="bm-main stack">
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
                <button type="button" className="btn primary" onClick={() => setEditing("new")}>
                  <PlusIcon size={16} />
                  <span>Add bookmark</span>
                </button>
              </div>
            </div>

            <div className="search-wrap">
              <SearchIcon size={16} className="search-icon" />
              <input
                type="search"
                className="search"
                placeholder="Search title, link, note or tag…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>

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
                    Clear
                  </button>
                )}
              </div>
            )}

            {!canReorder && visible.length > 1 && (
              <p className="muted small">
                {view === "all"
                  ? "Open a folder to reorder bookmarks. You can drag any bookmark onto a folder to move it."
                  : "Clear search and tag filters to reorder."}
              </p>
            )}
            {error && (
              <p className="error banner" role="alert">
                {error}
              </p>
            )}
          </div>

          {visible.length === 0 ? (
            <div className="empty-state">
              <SakuraFlower size={28} className="sakura-accent" />
              <p className="muted">{filtering ? "No bookmarks match your filter." : "No bookmarks here yet."}</p>
            </div>
          ) : (
            <SortableContext items={visible.map((b) => `bm:${b.id}`)} strategy={verticalListSortingStrategy}>
              <ul className="bm-list">
                {visible.map((b) => (
                  <SortableBookmark
                    key={b.id}
                    bookmark={b}
                    folderName={view === "all" ? folders.find((f) => f.id === b.folderId)?.name : undefined}
                    activeTags={activeTags}
                    onTag={toggleTag}
                    onEdit={() => setEditing(b)}
                  />
                ))}
              </ul>
            </SortableContext>
          )}
        </section>
      </div>

      <DragOverlay>
        {draggedBookmark ? (
          <div className="card drag-overlay">
            <BookmarkIcon size={15} className="sakura-accent" />
            <span>{draggedBookmark.title}</span>
          </div>
        ) : draggedFolder ? (
          <div className="card drag-overlay">
            <FolderIcon size={15} className="sakura-accent" />
            <span>{draggedFolder.name}</span>
          </div>
        ) : null}
      </DragOverlay>

      {editing && (
        <BookmarkEditor
          bookmark={editing === "new" ? null : editing}
          defaultFolderId={view !== "all" && view !== "unsorted" ? view : null}
          folders={folders}
          allTags={allTags}
          onClose={() => setEditing(null)}
        />
      )}

      {confirmDelete && currentFolder && (
        <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && setConfirmDelete(false)}>
          <div className="card modal">
            <h2>Delete “{currentFolder.name}”?</h2>
            <p className="muted">
              This folder has {counts.get(currentFolder.id) ?? 0} bookmark
              {(counts.get(currentFolder.id) ?? 0) === 1 ? "" : "s"}. What should happen to them?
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
  const bookmarkOver = isOver && String(dragActive?.id).startsWith("bm:");
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.35 : 1 }}
      className={`folder-item ${active ? "active" : ""} ${bookmarkOver ? "drop-over" : ""}`}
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
