import { DatabaseSync } from "node:sqlite";
import { getDbPath } from "./config";

declare global {
  var __albumtreeDb: DatabaseSync | undefined;
}

export function getDb(): DatabaseSync {
  if (global.__albumtreeDb) return global.__albumtreeDb;

  const db = new DatabaseSync(getDbPath());
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA busy_timeout = 5000;");

  initSchema(db);
  global.__albumtreeDb = db;
  return db;
}

function initSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS google_accounts (
      id TEXT PRIMARY KEY,
      email TEXT,
      name TEXT,
      picture TEXT,
      access_token_enc TEXT NOT NULL,
      refresh_token_enc TEXT,
      expires_at INTEGER NOT NULL,
      scopes TEXT NOT NULL,
      root_album_id TEXT,
      root_album_title TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS albums (
      id TEXT PRIMARY KEY,
      parent_id TEXT REFERENCES albums(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      slug TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      event_date TEXT,
      cover_media_id TEXT,
      google_album_id TEXT,
      share_token TEXT UNIQUE,
      is_public INTEGER NOT NULL DEFAULT 0,
      share_allow_download INTEGER NOT NULL DEFAULT 1,
      share_allow_upload INTEGER NOT NULL DEFAULT 0,
      share_passcode_hash TEXT,
      share_expires_at TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_albums_parent ON albums(parent_id);
    CREATE INDEX IF NOT EXISTS idx_albums_share_token ON albums(share_token);

    CREATE TABLE IF NOT EXISTS media_items (
      id TEXT PRIMARY KEY,
      album_id TEXT NOT NULL REFERENCES albums(id) ON DELETE CASCADE,
      storage_provider TEXT NOT NULL,
      google_media_item_id TEXT,
      google_base_url TEXT,
      google_base_url_expires_at INTEGER,
      local_file_path TEXT,
      local_thumb_path TEXT,
      media_type TEXT NOT NULL DEFAULT 'photo',
      original_filename TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_size INTEGER NOT NULL DEFAULT 0,
      width INTEGER NOT NULL DEFAULT 0,
      height INTEGER NOT NULL DEFAULT 0,
      duration_ms INTEGER,
      taken_at TEXT,
      time_of_day TEXT,
      camera_make TEXT,
      camera_model TEXT,
      lens_model TEXT,
      focal_length TEXT,
      aperture TEXT,
      iso INTEGER,
      shutter_speed TEXT,
      gps_lat REAL,
      gps_lng REAL,
      location_name TEXT,
      caption TEXT NOT NULL DEFAULT '',
      ai_description TEXT NOT NULL DEFAULT '',
      ai_labels_json TEXT NOT NULL DEFAULT '[]',
      ai_ocr_text TEXT NOT NULL DEFAULT '',
      ai_embedding_blob BLOB,
      ai_analyzed_at TEXT,
      favorite INTEGER NOT NULL DEFAULT 0,
      dominant_color TEXT,
      color_family TEXT,
      orientation TEXT NOT NULL DEFAULT 'landscape',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_media_album ON media_items(album_id);
    CREATE INDEX IF NOT EXISTS idx_media_taken ON media_items(taken_at);
    CREATE INDEX IF NOT EXISTS idx_media_created ON media_items(created_at);
    CREATE INDEX IF NOT EXISTS idx_media_fav ON media_items(favorite);
    CREATE INDEX IF NOT EXISTS idx_media_color ON media_items(color_family);
    CREATE INDEX IF NOT EXISTS idx_media_camera ON media_items(camera_model);
    CREATE INDEX IF NOT EXISTS idx_media_google_id ON media_items(google_media_item_id);

    CREATE TABLE IF NOT EXISTS tags (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS media_tags (
      media_id TEXT NOT NULL REFERENCES media_items(id) ON DELETE CASCADE,
      tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
      source TEXT NOT NULL DEFAULT 'manual',
      PRIMARY KEY (media_id, tag_id)
    );

    CREATE INDEX IF NOT EXISTS idx_media_tags_tag ON media_tags(tag_id);

    CREATE TABLE IF NOT EXISTS people (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      avatar_media_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS face_detections (
      id TEXT PRIMARY KEY,
      media_id TEXT NOT NULL REFERENCES media_items(id) ON DELETE CASCADE,
      person_id TEXT REFERENCES people(id) ON DELETE SET NULL,
      box_x REAL NOT NULL,
      box_y REAL NOT NULL,
      box_w REAL NOT NULL,
      box_h REAL NOT NULL,
      descriptor_json TEXT,
      confidence REAL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_faces_media ON face_detections(media_id);
    CREATE INDEX IF NOT EXISTS idx_faces_person ON face_detections(person_id);
  `);

  // Safe schema migrations for existing SQLite databases
  try {
    db.exec("ALTER TABLE albums ADD COLUMN share_allow_upload INTEGER NOT NULL DEFAULT 0;");
  } catch {
    // Column already exists
  }

  // Attempt FTS5 virtual table for fast full-text event search.
  // If a Node build lacks FTS5, search cleanly falls back to tokenized LIKE.
  try {
    db.exec(`
      CREATE VIRTUAL TABLE IF NOT EXISTS media_fts USING fts5(
        media_id UNINDEXED,
        filename,
        caption,
        ai_description,
        ai_labels,
        ai_ocr_text,
        tags_text,
        people_text,
        album_text,
        camera_text,
        location_text,
        tokenize='porter unicode61'
      );
    `);
  } catch {
    // Graceful fallback handled in search.ts
  }
}

export function getSetting(key: string): string | null {
  const db = getDb();
  const row = db.prepare("SELECT value FROM settings WHERE key = ?").get(key) as
    | { value: string }
    | undefined;
  return row ? row.value : null;
}

export function setSetting(key: string, value: string): void {
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  ).run(key, value, now);
}

export function syncMediaFts(mediaId: string): void {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT m.id, m.album_id, m.original_filename, m.caption, m.ai_description,
              m.ai_labels_json, m.ai_ocr_text, m.camera_make, m.camera_model,
              m.lens_model, m.location_name, m.color_family, m.time_of_day
       FROM media_items m WHERE m.id = ?`
    )
    .get(mediaId) as Record<string, string | null> | undefined;

  if (!row) {
    try {
      db.prepare("DELETE FROM media_fts WHERE media_id = ?").run(mediaId);
    } catch {
      // ignore if FTS5 unavailable
    }
    return;
  }

  const tags = db
    .prepare(
      `SELECT t.name FROM tags t
       INNER JOIN media_tags mt ON mt.tag_id = t.id
       WHERE mt.media_id = ?`
    )
    .all(mediaId) as Array<{ name: string }>;

  const people = db
    .prepare(
      `SELECT DISTINCT p.name FROM people p
       INNER JOIN face_detections fd ON fd.person_id = p.id
       WHERE fd.media_id = ?`
    )
    .all(mediaId) as Array<{ name: string }>;

  // Build full album ancestor chain text
  const albumParts: string[] = [];
  let cursor = row.album_id;
  const seen = new Set<string>();
  while (cursor && !seen.has(cursor)) {
    seen.add(cursor);
    const alb = db
      .prepare("SELECT name, description, parent_id FROM albums WHERE id = ?")
      .get(cursor) as { name: string; description: string; parent_id: string | null } | undefined;
    if (!alb) break;
    albumParts.push(alb.name);
    cursor = alb.parent_id;
  }

  let labelsText = "";
  try {
    const arr = JSON.parse(row.ai_labels_json || "[]");
    if (Array.isArray(arr)) labelsText = arr.join(" ");
  } catch {
    labelsText = "";
  }

  const filenameClean = (row.original_filename || "").replace(/[_.-]+/g, " ");
  const cameraText = [row.camera_make, row.camera_model, row.lens_model]
    .filter(Boolean)
    .join(" ");
  const locationText = [row.location_name, row.color_family, row.time_of_day]
    .filter(Boolean)
    .join(" ");

  try {
    db.prepare("DELETE FROM media_fts WHERE media_id = ?").run(mediaId);
    db.prepare(
      `INSERT INTO media_fts (
        media_id, filename, caption, ai_description, ai_labels, ai_ocr_text,
        tags_text, people_text, album_text, camera_text, location_text
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      mediaId,
      `${row.original_filename || ""} ${filenameClean}`,
      row.caption || "",
      row.ai_description || "",
      labelsText,
      row.ai_ocr_text || "",
      tags.map((t) => t.name).join(" "),
      people.map((p) => p.name).join(" "),
      albumParts.join(" "),
      cameraText,
      locationText
    );
  } catch {
    // Graceful fallback if FTS5 unavailable
  }
}

export function syncAlbumFtsTree(albumId: string): void {
  const db = getDb();
  const rows = db
    .prepare(
      `WITH RECURSIVE tree(id) AS (
         SELECT id FROM albums WHERE id = ?
         UNION ALL
         SELECT a.id FROM albums a INNER JOIN tree t ON a.parent_id = t.id
       )
       SELECT m.id FROM media_items m INNER JOIN tree t ON m.album_id = t.id`
    )
    .all(albumId) as Array<{ id: string }>;
  for (const r of rows) {
    syncMediaFts(r.id);
  }
}

export function hasFts5(): boolean {
  const db = getDb();
  try {
    db.prepare("SELECT count(*) as c FROM media_fts").get();
    return true;
  } catch {
    return false;
  }
}
