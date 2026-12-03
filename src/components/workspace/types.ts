export type FolderDTO = {
  id: string;
  name: string;
  position: string;
};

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

export type ClipDTO = {
  id: string;
  folderId: string | null;
  type: "text" | "link" | "image";
  content: string | null;
  blobUrl: string | null;
  thumbUrl: string | null;
  mimeType: string | null;
  sizeBytes: number | null;
  pinned: boolean;
  tags: string[];
  createdAt: string;
};
