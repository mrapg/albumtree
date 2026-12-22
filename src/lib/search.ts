import { blobToFloatArray, cosineSimilarity, embedTextWithGemini, euclideanDistance } from "./ai";
import { getAlbumPath, getSubtreeAlbumIds } from "./albums";
import { getDb, hasFts5 } from "./db";
import type {
  FaceDetectionRecord,
  MediaItemDTO,
  MediaType,
  SearchFacets,
  SearchQueryInput,
  SearchResponse,
  StorageProvider,
} from "./types";

interface RawMediaRow {
  id: string;
  album_id: string;
  album_name: string;
  storage_provider: StorageProvider;
  google_media_item_id: string | null;
  media_type: MediaType;
  original_filename: string;
  mime_type: string;
  file_size: number;
  width: number;
  height: number;
  duration_ms: number | null;
  taken_at: string | null;
  time_of_day: string | null;
  camera_make: string | null;
  camera_model: string | null;
  lens_model: string | null;
  focal_length: string | null;
  aperture: string | null;
  iso: number | null;
  shutter_speed: string | null;
  gps_lat: number | null;
  gps_lng: number | null;
  location_name: string | null;
  caption: string;
  ai_description: string;
  ai_labels_json: string;
  ai_ocr_text: string;
  ai_embedding_blob: Uint8Array | null;
  ai_analyzed_at: string | null;
  favorite: number;
  dominant_color: string | null;
  color_family: string | null;
  orientation: "landscape" | "portrait" | "square";
  created_at: string;
  updated_at: string;
}

export interface ParsedSearchTokens {
  freeText: string;
  filters: Array<{ key: string; value: string }>;
  personNames: string[];
  tags: string[];
  camera: string | null;
  color: string | null;
  mediaType: MediaType | null;
  favorite: boolean | null;
  after: string | null;
  before: string | null;
  ext: string | null;
  hasLocation: boolean;
  hasFaces: boolean;
}

export function parseSmartQuery(raw: string): ParsedSearchTokens {
  const result: ParsedSearchTokens = {
    freeText: "",
    filters: [],
    personNames: [],
    tags: [],
    camera: null,
    color: null,
    mediaType: null,
    favorite: null,
    after: null,
    before: null,
    ext: null,
    hasLocation: false,
    hasFaces: false,
  };

  if (!raw || !raw.trim()) return result;

  const tokenRegex = /(\w+):("[^"]+"|\S+)/g;
  const remaining: string[] = [];
  let lastIndex = 0;

  for (const match of raw.matchAll(tokenRegex)) {
    const start = match.index ?? 0;
    if (start > lastIndex) {
      remaining.push(raw.slice(lastIndex, start));
    }
    const key = match[1].toLowerCase();
    const val = match[2].replace(/^"|"$/g, "").trim();
    lastIndex = start + match[0].length;

    if (!val) continue;
    switch (key) {
      case "person":
      case "who":
      case "face":
        result.personNames.push(val.toLowerCase());
        result.filters.push({ key: "person", value: val });
        break;
      case "tag":
        result.tags.push(val.toLowerCase());
        result.filters.push({ key: "tag", value: val });
        break;
      case "camera":
      case "cam":
        result.camera = val;
        result.filters.push({ key: "camera", value: val });
        break;
      case "color":
        result.color = val.toLowerCase();
        result.filters.push({ key: "color", value: val });
        break;
      case "type":
        if (val.toLowerCase().startsWith("vid")) {
          result.mediaType = "video";
          result.filters.push({ key: "type", value: "video" });
        } else if (val.toLowerCase().startsWith("pho") || val.toLowerCase().startsWith("img")) {
          result.mediaType = "photo";
          result.filters.push({ key: "type", value: "photo" });
        }
        break;
      case "fav":
      case "favorite":
      case "starred":
        result.favorite = val.toLowerCase() !== "false" && val !== "0";
        result.filters.push({ key: "fav", value: String(result.favorite) });
        break;
      case "after":
      case "from":
        result.after = val;
        result.filters.push({ key: "after", value: val });
        break;
      case "before":
      case "to":
        result.before = val;
        result.filters.push({ key: "before", value: val });
        break;
      case "ext":
        result.ext = val.toLowerCase().replace(/^\./, "");
        result.filters.push({ key: "ext", value: result.ext });
        break;
      case "has":
        if (val.toLowerCase().startsWith("loc") || val.toLowerCase() === "gps") {
          result.hasLocation = true;
          result.filters.push({ key: "has", value: "location" });
        } else if (val.toLowerCase().startsWith("face") || val.toLowerCase().startsWith("peo")) {
          result.hasFaces = true;
          result.filters.push({ key: "has", value: "faces" });
        }
        break;
      default:
        remaining.push(match[0]);
    }
  }

  if (lastIndex < raw.length) {
    remaining.push(raw.slice(lastIndex));
  }

  result.freeText = remaining.join(" ").replace(/\s+/g, " ").trim();
  return result;
}

export function hydrateMediaRows(
  rows: RawMediaRow[],
  options?: { shareToken?: string | null; rootAlbumId?: string | null; scores?: Map<string, number> }
): MediaItemDTO[] {
  if (rows.length === 0) return [];
  const db = getDb();
  const ids = rows.map((r) => r.id);
  const placeholders = ids.map(() => "?").join(",");

  const tagRows = db
    .prepare(
      `SELECT mt.media_id, t.name
       FROM media_tags mt
       INNER JOIN tags t ON t.id = mt.tag_id
       WHERE mt.media_id IN (${placeholders})
       ORDER BY t.name ASC`
    )
    .all(...ids) as Array<{ media_id: string; name: string }>;

  const tagsByMedia = new Map<string, string[]>();
  for (const r of tagRows) {
    const arr = tagsByMedia.get(r.media_id) ?? [];
    arr.push(r.name);
    tagsByMedia.set(r.media_id, arr);
  }

  const faceRows = db
    .prepare(
      `SELECT fd.id, fd.media_id, fd.person_id, p.name as person_name,
              fd.box_x, fd.box_y, fd.box_w, fd.box_h, fd.confidence,
              CASE WHEN fd.descriptor_json IS NOT NULL THEN 1 ELSE 0 END as has_descriptor
       FROM face_detections fd
       LEFT JOIN people p ON p.id = fd.person_id
       WHERE fd.media_id IN (${placeholders})`
    )
    .all(...ids) as Array<{
      id: string;
      media_id: string;
      person_id: string | null;
      person_name: string | null;
      box_x: number;
      box_y: number;
      box_w: number;
      box_h: number;
      confidence: number | null;
      has_descriptor: number;
    }>;

  const facesByMedia = new Map<string, FaceDetectionRecord[]>();
  const peopleByMedia = new Map<string, Array<{ id: string; name: string }>>();

  for (const f of faceRows) {
    const arr = facesByMedia.get(f.media_id) ?? [];
    arr.push({
      id: f.id,
      mediaId: f.media_id,
      personId: f.person_id,
      personName: f.person_name,
      boxX: f.box_x,
      boxY: f.box_y,
      boxW: f.box_w,
      boxH: f.box_h,
      confidence: f.confidence,
      hasDescriptor: Boolean(f.has_descriptor),
    });
    facesByMedia.set(f.media_id, arr);

    if (f.person_id && f.person_name) {
      const pList = peopleByMedia.get(f.media_id) ?? [];
      if (!pList.some((p) => p.id === f.person_id)) {
        pList.push({ id: f.person_id, name: f.person_name });
        peopleByMedia.set(f.media_id, pList);
      }
    }
  }

  const pathCache = new Map<string, Array<{ id: string; name: string }>>();
  const prefix = options?.shareToken
    ? `/api/share/${options.shareToken}/media`
    : "/api/media";

  return rows.map((row) => {
    let albumPath = pathCache.get(row.album_id);
    if (!albumPath) {
      albumPath = getAlbumPath(row.album_id, options?.rootAlbumId ?? null);
      pathCache.set(row.album_id, albumPath);
    }

    let aiLabels: string[] = [];
    try {
      const parsed = JSON.parse(row.ai_labels_json || "[]");
      if (Array.isArray(parsed)) aiLabels = parsed.map(String);
    } catch {
      aiLabels = [];
    }

    return {
      id: row.id,
      albumId: row.album_id,
      albumName: row.album_name,
      albumPath,
      storageProvider: row.storage_provider,
      googleMediaItemId: row.google_media_item_id,
      mediaType: row.media_type,
      originalFilename: row.original_filename,
      mimeType: row.mime_type,
      fileSize: row.file_size,
      width: row.width,
      height: row.height,
      durationMs: row.duration_ms,
      takenAt: row.taken_at,
      timeOfDay: row.time_of_day,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      caption: row.caption || "",
      aiDescription: row.ai_description || "",
      aiLabels,
      aiOcrText: row.ai_ocr_text || "",
      aiAnalyzedAt: row.ai_analyzed_at,
      tags: tagsByMedia.get(row.id) ?? [],
      people: peopleByMedia.get(row.id) ?? [],
      faces: facesByMedia.get(row.id) ?? [],
      favorite: Boolean(row.favorite),
      dominantColor: row.dominant_color,
      colorFamily: row.color_family,
      orientation: row.orientation || "landscape",
      exif: {
        cameraMake: row.camera_make,
        cameraModel: row.camera_model,
        lensModel: row.lens_model,
        focalLength: row.focal_length,
        aperture: row.aperture,
        iso: row.iso,
        shutterSpeed: row.shutter_speed,
        gpsLat: row.gps_lat,
        gpsLng: row.gps_lng,
        locationName: row.location_name,
      },
      thumbUrl: `${prefix}/${row.id}/file?size=thumb`,
      previewUrl: `${prefix}/${row.id}/file?size=preview`,
      downloadUrl: `${prefix}/${row.id}/file?size=full&download=1`,
      score: options?.scores?.get(row.id),
    };
  });
}

function buildFtsMatchQuery(text: string): string {
  const words = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2);
  if (words.length === 0) return "";
  return words.map((w) => `"${w}"*`).join(" OR ");
}

export function getMediaItemById(
  mediaId: string,
  options?: { shareToken?: string | null; rootAlbumId?: string | null }
): MediaItemDTO | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT m.*, a.name as album_name
       FROM media_items m
       INNER JOIN albums a ON a.id = m.album_id
       WHERE m.id = ?`
    )
    .get(mediaId) as RawMediaRow | undefined;
  if (!row) return null;
  return hydrateMediaRows([row], options)[0] ?? null;
}

export async function searchMedia(
  input: SearchQueryInput,
  scopeOptions?: {
    shareToken?: string | null;
    strictRootAlbumId?: string | null;
    enableSemantic?: boolean;
  }
): Promise<SearchResponse> {
  const db = getDb();
  const parsed = parseSmartQuery(input.q || "");

  const conditions: string[] = [];
  const params: Array<string | number> = [];

  // Scope albums strictly (important for guest share links!)
  let allowedAlbumIds: string[] | null = null;
  if (scopeOptions?.strictRootAlbumId) {
    const strictIds = getSubtreeAlbumIds(scopeOptions.strictRootAlbumId);
    if (input.albumId) {
      if (!strictIds.includes(input.albumId)) {
        return emptySearchResult(parsed);
      }
      allowedAlbumIds =
        input.includeSubfolders === false
          ? [input.albumId]
          : getSubtreeAlbumIds(input.albumId).filter((id) => strictIds.includes(id));
    } else {
      allowedAlbumIds =
        input.includeSubfolders === false ? [scopeOptions.strictRootAlbumId] : strictIds;
    }
  } else if (input.albumId) {
    allowedAlbumIds =
      input.includeSubfolders === false ? [input.albumId] : getSubtreeAlbumIds(input.albumId);
  }

  if (allowedAlbumIds) {
    if (allowedAlbumIds.length === 0) return emptySearchResult(parsed);
    conditions.push(`m.album_id IN (${allowedAlbumIds.map(() => "?").join(",")})`);
    params.push(...allowedAlbumIds);
  }

  const effectiveMediaType =
    parsed.mediaType || (input.mediaType && input.mediaType !== "all" ? input.mediaType : null);
  if (effectiveMediaType) {
    conditions.push("m.media_type = ?");
    params.push(effectiveMediaType);
  }

  const effectiveFavorite =
    parsed.favorite !== null ? parsed.favorite : input.favorite ? true : null;
  if (effectiveFavorite !== null) {
    conditions.push("m.favorite = ?");
    params.push(effectiveFavorite ? 1 : 0);
  }

  const dateFrom = input.dateFrom || parsed.after;
  if (dateFrom) {
    conditions.push("COALESCE(m.taken_at, m.created_at) >= ?");
    params.push(dateFrom);
  }

  const dateTo = input.dateTo || parsed.before;
  if (dateTo) {
    const endBound = dateTo.length === 10 ? `${dateTo}T23:59:59.999Z` : dateTo;
    conditions.push("COALESCE(m.taken_at, m.created_at) <= ?");
    params.push(endBound);
  }

  const effectiveCamera = input.camera || parsed.camera;
  if (effectiveCamera) {
    conditions.push("(LOWER(COALESCE(m.camera_model, '')) LIKE ? OR LOWER(COALESCE(m.camera_make, '')) LIKE ? OR LOWER(COALESCE(m.lens_model, '')) LIKE ?)");
    const likeCam = `%${effectiveCamera.toLowerCase()}%`;
    params.push(likeCam, likeCam, likeCam);
  }

  const effectiveColor = input.color || parsed.color;
  if (effectiveColor) {
    conditions.push("LOWER(COALESCE(m.color_family, '')) = ?");
    params.push(effectiveColor.toLowerCase());
  }

  if (input.orientation) {
    conditions.push("m.orientation = ?");
    params.push(input.orientation);
  }

  if (parsed.ext) {
    conditions.push("LOWER(m.original_filename) LIKE ?");
    params.push(`%.${parsed.ext}`);
  }

  if (input.hasLocation || parsed.hasLocation) {
    conditions.push("(m.gps_lat IS NOT NULL OR (m.location_name IS NOT NULL AND m.location_name != ''))");
  }

  if (input.hasFaces || parsed.hasFaces) {
    conditions.push("EXISTS (SELECT 1 FROM face_detections fd WHERE fd.media_id = m.id)");
  }

  if (input.personId) {
    conditions.push(
      "EXISTS (SELECT 1 FROM face_detections fd WHERE fd.media_id = m.id AND fd.person_id = ?)"
    );
    params.push(input.personId);
  }

  for (const personName of parsed.personNames) {
    conditions.push(
      `EXISTS (
         SELECT 1 FROM face_detections fd
         INNER JOIN people p ON p.id = fd.person_id
         WHERE fd.media_id = m.id AND LOWER(p.name) LIKE ?
       )`
    );
    params.push(`%${personName}%`);
  }

  const allTags = [
    ...(input.tag ? [input.tag] : []),
    ...(input.tags || []),
    ...parsed.tags,
  ];
  for (const tag of allTags) {
    conditions.push(
      `EXISTS (
         SELECT 1 FROM media_tags mt
         INNER JOIN tags t ON t.id = mt.tag_id
         WHERE mt.media_id = m.id AND LOWER(t.name) = ?
       )`
    );
    params.push(tag.toLowerCase());
  }

  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

  // Fetch base filtered candidates
  const baseRows = db
    .prepare(
      `SELECT m.*, a.name as album_name
       FROM media_items m
       INNER JOIN albums a ON a.id = m.album_id
       ${whereSql}`
    )
    .all(...params) as unknown as RawMediaRow[];

  // Compute facets from album scope BEFORE free-text narrowing so users can always toggle filters easily
  const facetScopeIds = allowedAlbumIds;
  const facets = computeFacets(facetScopeIds, scopeOptions?.shareToken ?? null);

  let matchedRows = baseRows;
  const scores = new Map<string, number>();
  let semanticActive = false;

  if (parsed.freeText) {
    const queryLower = parsed.freeText.toLowerCase();
    const tokens = queryLower.split(/\s+/).filter((t) => t.length >= 2);
    const ftsMatchIds = new Set<string>();

    if (hasFts5()) {
      const matchQuery = buildFtsMatchQuery(parsed.freeText);
      if (matchQuery) {
        try {
          const ftsRows = db
            .prepare(
              `SELECT media_id, bm25(media_fts, 2.0, 2.5, 2.2, 2.0, 1.5, 2.2, 3.0, 1.5, 1.2, 1.5) as rank
               FROM media_fts WHERE media_fts MATCH ?`
            )
            .all(matchQuery) as Array<{ media_id: string; rank: number }>;
          for (const fr of ftsRows) {
            ftsMatchIds.add(fr.media_id);
            scores.set(fr.media_id, Math.max(0.1, 1.0 - Math.min(0.8, Math.abs(fr.rank) * 0.08)));
          }
        } catch {
          // ignore malformed FTS query
        }
      }
    }

    // Optional semantic vector ranking with Gemini embeddings
    let queryEmbedding: number[] | null = null;
    if (scopeOptions?.enableSemantic !== false) {
      const anyEmbedded = baseRows.some((r) => r.ai_embedding_blob && r.ai_embedding_blob.byteLength > 0);
      if (anyEmbedded) {
        queryEmbedding = await embedTextWithGemini(parsed.freeText);
        if (queryEmbedding) semanticActive = true;
      }
    }

    // Preload tags/people text for direct substring fallback
    const candidateIds = baseRows.map((r) => r.id);
    const extraTextById = new Map<string, string>();
    if (candidateIds.length > 0) {
      const ph = candidateIds.map(() => "?").join(",");
      const tagMap = db
        .prepare(
          `SELECT mt.media_id, t.name FROM media_tags mt
           INNER JOIN tags t ON t.id = mt.tag_id
           WHERE mt.media_id IN (${ph})`
        )
        .all(...candidateIds) as Array<{ media_id: string; name: string }>;
      for (const tm of tagMap) {
        extraTextById.set(tm.media_id, `${extraTextById.get(tm.media_id) || ""} ${tm.name}`);
      }
      const pMap = db
        .prepare(
          `SELECT fd.media_id, p.name FROM face_detections fd
           INNER JOIN people p ON p.id = fd.person_id
           WHERE fd.media_id IN (${ph})`
        )
        .all(...candidateIds) as Array<{ media_id: string; name: string }>;
      for (const pm of pMap) {
        extraTextById.set(pm.media_id, `${extraTextById.get(pm.media_id) || ""} ${pm.name}`);
      }
    }

    matchedRows = baseRows.filter((row) => {
      let score = scores.get(row.id) ?? 0;

      const haystack = [
        row.original_filename,
        row.caption,
        row.ai_description,
        row.ai_labels_json,
        row.ai_ocr_text,
        row.album_name,
        row.camera_make,
        row.camera_model,
        row.lens_model,
        row.location_name,
        row.color_family,
        row.time_of_day,
        extraTextById.get(row.id) || "",
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      const allTokensHit = tokens.length > 0 && tokens.every((t) => haystack.includes(t));
      const anyTokenHit = tokens.some((t) => haystack.includes(t));

      if (allTokensHit) score = Math.max(score, 0.92);
      else if (haystack.includes(queryLower)) score = Math.max(score, 0.96);
      else if (anyTokenHit && !ftsMatchIds.has(row.id)) score = Math.max(score, 0.48);

      let semScore = 0;
      if (queryEmbedding && row.ai_embedding_blob) {
        const vec = blobToFloatArray(row.ai_embedding_blob);
        if (vec) {
          semScore = cosineSimilarity(queryEmbedding, vec);
          if (semScore >= 0.48) {
            score = Math.max(score, semScore);
          }
        }
      }

      const keep = ftsMatchIds.has(row.id) || allTokensHit || haystack.includes(queryLower) || (anyTokenHit && tokens.length === 1) || semScore >= 0.52;
      if (keep) {
        scores.set(row.id, Number(score.toFixed(3)));
      }
      return keep;
    });
  }

  // Sort results
  const sort = input.sort || (parsed.freeText ? "relevance" : "taken_desc");
  matchedRows.sort((a, b) => {
    switch (sort) {
      case "relevance": {
        const sa = scores.get(a.id) ?? 0;
        const sb = scores.get(b.id) ?? 0;
        if (sb !== sa) return sb - sa;
        return (b.taken_at || b.created_at).localeCompare(a.taken_at || a.created_at);
      }
      case "oldest":
        return a.created_at.localeCompare(b.created_at);
      case "newest":
        return b.created_at.localeCompare(a.created_at);
      case "taken_asc":
        return (a.taken_at || a.created_at).localeCompare(b.taken_at || b.created_at);
      case "taken_desc":
        return (b.taken_at || b.created_at).localeCompare(a.taken_at || a.created_at);
      case "name_asc":
        return a.original_filename.localeCompare(b.original_filename);
      case "favorites":
        if (b.favorite !== a.favorite) return b.favorite - a.favorite;
        return (b.taken_at || b.created_at).localeCompare(a.taken_at || a.created_at);
      default:
        return (b.taken_at || b.created_at).localeCompare(a.taken_at || a.created_at);
    }
  });

  const total = matchedRows.length;
  const offset = Math.max(0, input.offset ?? 0);
  const limit = Math.min(200, Math.max(1, input.limit ?? 120));
  const paged = matchedRows.slice(offset, offset + limit);

  const items = hydrateMediaRows(paged, {
    shareToken: scopeOptions?.shareToken ?? null,
    rootAlbumId: scopeOptions?.strictRootAlbumId ?? null,
    scores,
  });

  return {
    items,
    total,
    facets,
    parsedQuery: {
      text: parsed.freeText,
      filters: parsed.filters,
      semanticActive,
    },
  };
}

function emptySearchResult(parsed: ParsedSearchTokens): SearchResponse {
  return {
    items: [],
    total: 0,
    facets: {
      tags: [],
      people: [],
      cameras: [],
      colors: [],
      mediaTypes: [],
      dates: [],
      subfolders: [],
    },
    parsedQuery: {
      text: parsed.freeText,
      filters: parsed.filters,
      semanticActive: false,
    },
  };
}

function computeFacets(albumIds: string[] | null, shareToken: string | null): SearchFacets {
  const db = getDb();
  const where = albumIds
    ? `WHERE m.album_id IN (${albumIds.map(() => "?").join(",")})`
    : "";
  const params = albumIds ?? [];
  const prefix = shareToken ? `/api/share/${shareToken}/media` : "/api/media";

  const tags = db
    .prepare(
      `SELECT t.name as value, COUNT(DISTINCT m.id) as count
       FROM media_items m
       INNER JOIN media_tags mt ON mt.media_id = m.id
       INNER JOIN tags t ON t.id = mt.tag_id
       ${where}
       GROUP BY t.name
       ORDER BY count DESC, t.name ASC
       LIMIT 30`
    )
    .all(...params) as Array<{ value: string; count: number }>;

  const peopleRows = db
    .prepare(
      `SELECT p.id, p.name, p.avatar_media_id, COUNT(DISTINCT m.id) as count
       FROM media_items m
       INNER JOIN face_detections fd ON fd.media_id = m.id
       INNER JOIN people p ON p.id = fd.person_id
       ${where}
       GROUP BY p.id
       ORDER BY count DESC, p.name ASC
       LIMIT 30`
    )
    .all(...params) as Array<{
      id: string;
      name: string;
      avatar_media_id: string | null;
      count: number;
    }>;

  const people = peopleRows.map((p) => ({
    id: p.id,
    name: p.name,
    count: p.count,
    avatarUrl: p.avatar_media_id ? `${prefix}/${p.avatar_media_id}/file?size=thumb` : null,
  }));

  const cameras = db
    .prepare(
      `SELECT m.camera_model as value, COUNT(*) as count
       FROM media_items m
       ${where ? `${where} AND` : "WHERE"} m.camera_model IS NOT NULL AND m.camera_model != ''
       GROUP BY m.camera_model
       ORDER BY count DESC
       LIMIT 15`
    )
    .all(...params) as Array<{ value: string; count: number }>;

  const colors = db
    .prepare(
      `SELECT m.color_family as value, COUNT(*) as count
       FROM media_items m
       ${where ? `${where} AND` : "WHERE"} m.color_family IS NOT NULL AND m.color_family != ''
       GROUP BY m.color_family
       ORDER BY count DESC`
    )
    .all(...params) as Array<{ value: string; count: number }>;

  const mediaTypes = db
    .prepare(
      `SELECT m.media_type as value, COUNT(*) as count
       FROM media_items m
       ${where}
       GROUP BY m.media_type`
    )
    .all(...params) as Array<{ value: MediaType; count: number }>;

  const dates = db
    .prepare(
      `SELECT SUBSTR(COALESCE(m.taken_at, m.created_at), 1, 10) as value, COUNT(*) as count
       FROM media_items m
       ${where}
       GROUP BY value
       ORDER BY value DESC
       LIMIT 30`
    )
    .all(...params) as Array<{ value: string; count: number }>;

  const subfolders = db
    .prepare(
      `SELECT a.id, a.name, COUNT(m.id) as count
       FROM media_items m
       INNER JOIN albums a ON a.id = m.album_id
       ${where}
       GROUP BY a.id
       ORDER BY count DESC, a.name ASC`
    )
    .all(...params) as Array<{ id: string; name: string; count: number }>;

  return { tags, people, cameras, colors, mediaTypes, dates, subfolders };
}

export function findPhotosByFaceDescriptor(params: {
  descriptor: number[];
  albumIds?: string[] | null;
  threshold?: number;
  shareToken?: string | null;
  rootAlbumId?: string | null;
}): MediaItemDTO[] {
  const db = getDb();
  const threshold = params.threshold ?? 0.58;
  const where = params.albumIds?.length
    ? `WHERE fd.descriptor_json IS NOT NULL AND m.album_id IN (${params.albumIds.map(() => "?").join(",")})`
    : "WHERE fd.descriptor_json IS NOT NULL";
  const rows = db
    .prepare(
      `SELECT m.*, a.name as album_name, fd.descriptor_json
       FROM face_detections fd
       INNER JOIN media_items m ON m.id = fd.media_id
       INNER JOIN albums a ON a.id = m.album_id
       ${where}`
    )
    .all(...(params.albumIds ?? [])) as unknown as Array<RawMediaRow & { descriptor_json: string }>;

  const bestByMedia = new Map<string, { row: RawMediaRow; dist: number }>();
  for (const row of rows) {
    try {
      const vec = JSON.parse(row.descriptor_json) as number[];
      if (!Array.isArray(vec) || vec.length < 16) continue;
      const dist = euclideanDistance(params.descriptor, vec);
      if (dist <= threshold) {
        const existing = bestByMedia.get(row.id);
        if (!existing || dist < existing.dist) {
          bestByMedia.set(row.id, { row, dist });
        }
      }
    } catch {
      // ignore invalid descriptor
    }
  }

  const ordered = Array.from(bestByMedia.values()).sort((a, b) => a.dist - b.dist);
  const scores = new Map<string, number>();
  for (const entry of ordered) {
    scores.set(entry.row.id, Number(Math.max(0, 1 - entry.dist).toFixed(3)));
  }

  return hydrateMediaRows(
    ordered.map((e) => e.row),
    {
      shareToken: params.shareToken ?? null,
      rootAlbumId: params.rootAlbumId ?? null,
      scores,
    }
  );
}
