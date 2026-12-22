import crypto from "node:crypto";
import { createId, hashPasscode, slugify } from "./config";
import { getDb, syncAlbumFtsTree } from "./db";
import type { AlbumRecord, AlbumTreeNode, AlbumWithStats } from "./types";

interface RawAlbumRow {
  id: string;
  parent_id: string | null;
  name: string;
  slug: string;
  description: string;
  event_date: string | null;
  cover_media_id: string | null;
  google_album_id: string | null;
  share_token: string | null;
  is_public: number;
  share_allow_download: number;
  share_allow_upload: number;
  share_passcode_hash: string | null;
  share_expires_at: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

function mapAlbum(row: RawAlbumRow): AlbumRecord {
  return {
    id: row.id,
    parentId: row.parent_id,
    name: row.name,
    slug: row.slug,
    description: row.description || "",
    eventDate: row.event_date,
    coverMediaId: row.cover_media_id,
    googleAlbumId: row.google_album_id,
    shareToken: row.share_token,
    isPublic: Boolean(row.is_public),
    shareAllowDownload: Boolean(row.share_allow_download),
    shareAllowUpload: Boolean(row.share_allow_upload),
    hasPasscode: Boolean(row.share_passcode_hash),
    shareExpiresAt: row.share_expires_at,
    sortOrder: row.sort_order ?? 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function getAlbumById(albumId: string): AlbumRecord | null {
  const db = getDb();
  const row = db.prepare("SELECT * FROM albums WHERE id = ?").get(albumId) as
    | RawAlbumRow
    | undefined;
  return row ? mapAlbum(row) : null;
}

export function getAlbumRawByShareToken(shareToken: string): RawAlbumRow | null {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM albums WHERE share_token = ? AND is_public = 1")
    .get(shareToken) as RawAlbumRow | undefined;
  return row ?? null;
}

export function getSubtreeAlbumIds(rootAlbumId: string): string[] {
  const db = getDb();
  const rows = db
    .prepare(
      `WITH RECURSIVE tree(id) AS (
         SELECT id FROM albums WHERE id = ?
         UNION ALL
         SELECT a.id FROM albums a INNER JOIN tree t ON a.parent_id = t.id
       )
       SELECT id FROM tree`
    )
    .all(rootAlbumId) as Array<{ id: string }>;
  return rows.map((r) => r.id);
}

export function isAlbumInsideSubtree(targetAlbumId: string, rootAlbumId: string): boolean {
  const ids = getSubtreeAlbumIds(rootAlbumId);
  return ids.includes(targetAlbumId);
}

export function getAlbumPath(
  albumId: string,
  stopAtAncestorId?: string | null
): Array<{ id: string; name: string }> {
  const db = getDb();
  const path: Array<{ id: string; name: string }> = [];
  let cursor: string | null = albumId;
  const seen = new Set<string>();

  while (cursor && !seen.has(cursor)) {
    seen.add(cursor);
    const row = db
      .prepare("SELECT id, name, parent_id FROM albums WHERE id = ?")
      .get(cursor) as { id: string; name: string; parent_id: string | null } | undefined;
    if (!row) break;
    path.unshift({ id: row.id, name: row.name });
    if (stopAtAncestorId && row.id === stopAtAncestorId) break;
    cursor = row.parent_id;
  }

  return path;
}

export function getTopLevelAncestorId(albumId: string): string {
  const path = getAlbumPath(albumId);
  return path[0]?.id ?? albumId;
}

export function buildAlbumTree(params?: {
  rootAlbumId?: string | null;
  shareToken?: string | null;
}): {
  tree: AlbumTreeNode[];
  flat: AlbumWithStats[];
} {
  const db = getDb();
  const allRows = db
    .prepare("SELECT * FROM albums ORDER BY sort_order ASC, created_at ASC")
    .all() as unknown as RawAlbumRow[];

  const mediaCounts = new Map<string, number>();
  const coverByAlbum = new Map<string, string>();

  const countRows = db
    .prepare("SELECT album_id, COUNT(*) as c FROM media_items GROUP BY album_id")
    .all() as Array<{ album_id: string; c: number }>;
  for (const r of countRows) mediaCounts.set(r.album_id, Number(r.c));

  const firstMediaRows = db
    .prepare(
      `SELECT m1.album_id, m1.id as media_id
       FROM media_items m1
       INNER JOIN (
         SELECT album_id, MIN(created_at) as min_created
         FROM media_items GROUP BY album_id
       ) m2 ON m1.album_id = m2.album_id AND m1.created_at = m2.min_created
       GROUP BY m1.album_id`
    )
    .all() as Array<{ album_id: string; media_id: string }>;
  for (const r of firstMediaRows) coverByAlbum.set(r.album_id, r.media_id);

  const byId = new Map<string, AlbumTreeNode>();
  for (const row of allRows) {
    const rec = mapAlbum(row);
    byId.set(rec.id, {
      ...rec,
      directMediaCount: mediaCounts.get(rec.id) ?? 0,
      totalMediaCount: mediaCounts.get(rec.id) ?? 0,
      childCount: 0,
      coverUrl: null,
      path: [],
      children: [],
    });
  }

  const roots: AlbumTreeNode[] = [];
  for (const node of byId.values()) {
    if (node.parentId && byId.has(node.parentId)) {
      byId.get(node.parentId)!.children.push(node);
    } else {
      roots.push(node);
    }
  }

  const fileUrlPrefix = params?.shareToken
    ? `/api/share/${params.shareToken}/media`
    : "/api/media";

  function finalize(node: AlbumTreeNode, ancestorPath: Array<{ id: string; name: string }>): {
    total: number;
    fallbackMediaId: string | null;
  } {
    const pathHere = [...ancestorPath, { id: node.id, name: node.name }];
    node.path = pathHere;
    node.childCount = node.children.length;

    let total = node.directMediaCount;
    let fallbackMediaId = node.coverMediaId || coverByAlbum.get(node.id) || null;

    for (const child of node.children) {
      const sub = finalize(child, pathHere);
      total += sub.total;
      if (!fallbackMediaId && sub.fallbackMediaId) {
        fallbackMediaId = sub.fallbackMediaId;
      }
    }

    node.totalMediaCount = total;
    node.coverUrl = fallbackMediaId
      ? `${fileUrlPrefix}/${fallbackMediaId}/file?size=thumb`
      : null;

    return { total, fallbackMediaId };
  }

  if (params?.rootAlbumId) {
    const rootNode = byId.get(params.rootAlbumId);
    if (!rootNode) return { tree: [], flat: [] };
    finalize(rootNode, []);
    const flat: AlbumWithStats[] = [];
    const walk = (n: AlbumTreeNode) => {
      const { children, ...rest } = n;
      flat.push(rest);
      for (const c of children) walk(c);
    };
    walk(rootNode);
    return { tree: [rootNode], flat };
  }

  for (const root of roots) finalize(root, []);
  const flat: AlbumWithStats[] = [];
  const walk = (n: AlbumTreeNode) => {
    const { children, ...rest } = n;
    flat.push(rest);
    for (const c of children) walk(c);
  };
  for (const r of roots) walk(r);

  return { tree: roots, flat };
}

export function createAlbum(input: {
  name: string;
  parentId?: string | null;
  description?: string;
  eventDate?: string | null;
}): AlbumRecord {
  const db = getDb();
  const id = createId("alb");
  const now = new Date().toISOString();
  const parentId = input.parentId || null;
  const slug = slugify(input.name);

  if (parentId) {
    const parent = db.prepare("SELECT id FROM albums WHERE id = ?").get(parentId);
    if (!parent) throw new Error("Parent album not found");
  }

  db.prepare(
    `INSERT INTO albums (
      id, parent_id, name, slug, description, event_date, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, parentId, input.name.trim(), slug, (input.description || "").trim(), input.eventDate || null, now, now);

  return getAlbumById(id)!;
}

export function updateAlbum(
  albumId: string,
  patch: {
    name?: string;
    description?: string;
    eventDate?: string | null;
    parentId?: string | null;
    coverMediaId?: string | null;
    isPublic?: boolean;
    shareAllowDownload?: boolean;
    shareAllowUpload?: boolean;
    sharePasscode?: string | null;
    shareExpiresAt?: string | null;
    regenerateShareToken?: boolean;
  }
): AlbumRecord {
  const db = getDb();
  const existing = db.prepare("SELECT * FROM albums WHERE id = ?").get(albumId) as
    | RawAlbumRow
    | undefined;
  if (!existing) throw new Error("Album not found");

  if (patch.parentId !== undefined && patch.parentId !== existing.parent_id) {
    if (patch.parentId === albumId) {
      throw new Error("An album cannot be moved inside itself");
    }
    if (patch.parentId) {
      const subtree = getSubtreeAlbumIds(albumId);
      if (subtree.includes(patch.parentId)) {
        throw new Error("An album cannot be moved inside one of its own subfolders");
      }
      const target = db.prepare("SELECT id FROM albums WHERE id = ?").get(patch.parentId);
      if (!target) throw new Error("Target parent album not found");
    }
  }

  const nextName = patch.name !== undefined ? patch.name.trim() : existing.name;
  const nextSlug = patch.name !== undefined ? slugify(nextName) : existing.slug;
  const nextDescription =
    patch.description !== undefined ? patch.description.trim() : existing.description;
  const nextEventDate =
    patch.eventDate !== undefined ? patch.eventDate : existing.event_date;
  const nextParentId =
    patch.parentId !== undefined ? patch.parentId : existing.parent_id;
  const nextCoverId =
    patch.coverMediaId !== undefined ? patch.coverMediaId : existing.cover_media_id;
  const nextIsPublic =
    patch.isPublic !== undefined ? (patch.isPublic ? 1 : 0) : existing.is_public;
  const nextAllowDownload =
    patch.shareAllowDownload !== undefined
      ? patch.shareAllowDownload
        ? 1
        : 0
      : existing.share_allow_download;
  const nextAllowUpload =
    patch.shareAllowUpload !== undefined
      ? patch.shareAllowUpload
        ? 1
        : 0
      : existing.share_allow_upload ?? 0;
  const nextExpiresAt =
    patch.shareExpiresAt !== undefined ? patch.shareExpiresAt : existing.share_expires_at;

  let nextShareToken = existing.share_token;
  if (patch.regenerateShareToken || (nextIsPublic && !nextShareToken)) {
    nextShareToken = crypto.randomBytes(10).toString("base64url");
  }

  let nextPasscodeHash = existing.share_passcode_hash;
  if (patch.sharePasscode !== undefined) {
    nextPasscodeHash =
      patch.sharePasscode && patch.sharePasscode.trim().length > 0
        ? hashPasscode(patch.sharePasscode.trim())
        : null;
  }

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE albums SET
      name = ?,
      slug = ?,
      description = ?,
      event_date = ?,
      parent_id = ?,
      cover_media_id = ?,
      share_token = ?,
      is_public = ?,
      share_allow_download = ?,
      share_allow_upload = ?,
      share_passcode_hash = ?,
      share_expires_at = ?,
      updated_at = ?
     WHERE id = ?`
  ).run(
    nextName,
    nextSlug,
    nextDescription,
    nextEventDate,
    nextParentId,
    nextCoverId,
    nextShareToken,
    nextIsPublic,
    nextAllowDownload,
    nextAllowUpload,
    nextPasscodeHash,
    nextExpiresAt,
    now,
    albumId
  );

  if (patch.name !== undefined || patch.description !== undefined || patch.parentId !== undefined) {
    syncAlbumFtsTree(albumId);
  }

  return getAlbumById(albumId)!;
}

export function deleteAlbum(albumId: string): { deletedCount: number } {
  const db = getDb();
  const ids = getSubtreeAlbumIds(albumId);
  if (ids.length === 0) return { deletedCount: 0 };

  // Also remove FTS rows for media inside deleted subtree
  try {
    const placeholders = ids.map(() => "?").join(",");
    const mediaRows = db
      .prepare(`SELECT id FROM media_items WHERE album_id IN (${placeholders})`)
      .all(...ids) as Array<{ id: string }>;
    const delFts = db.prepare("DELETE FROM media_fts WHERE media_id = ?");
    for (const m of mediaRows) delFts.run(m.id);
  } catch {
    // ignore if FTS5 unavailable
  }

  db.prepare("DELETE FROM albums WHERE id = ?").run(albumId);
  return { deletedCount: ids.length };
}
