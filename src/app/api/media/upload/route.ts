import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { getAlbumById, getAlbumPath, getTopLevelAncestorId } from "@/lib/albums";
import { isOwnerAuthenticated } from "@/lib/auth";
import {
  createId,
  getLocalMediaDir,
  isGeminiConfigured,
} from "@/lib/config";
import { getDb, syncMediaFts } from "@/lib/db";
import {
  ensureGoogleAlbumForEvent,
  resolveActiveStorageProvider,
  uploadMediaToGooglePhotos,
} from "@/lib/google-photos";
import { extractMediaMetadata } from "@/lib/image-meta";
import { runAiAnalysisForMedia, setMediaTags } from "@/lib/media-service";
import { getMediaItemById } from "@/lib/search";
import type { MediaItemDTO, MediaType } from "@/lib/types";

const MAX_FILE_BYTES = 50 * 1024 * 1024; // 50 MB

export async function POST(req: NextRequest) {
  if (!isOwnerAuthenticated(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const formData = await req.formData();
  const albumId = String(formData.get("albumId") || "").trim();
  const autoAi = formData.get("autoAi") !== "false";
  const rawTags = String(formData.get("tags") || "");
  const defaultCaption = String(formData.get("caption") || "").trim();
  const files = formData.getAll("files").filter((f): f is File => f instanceof File);

  if (!albumId) {
    return NextResponse.json({ error: "Target albumId is required" }, { status: 400 });
  }
  const album = getAlbumById(albumId);
  if (!album) {
    return NextResponse.json({ error: "Target album not found" }, { status: 404 });
  }
  if (files.length === 0) {
    return NextResponse.json({ error: "No files uploaded" }, { status: 400 });
  }

  const activeProvider = resolveActiveStorageProvider();
  const db = getDb();
  const uploaded: MediaItemDTO[] = [];
  const errors: Array<{ filename: string; error: string }> = [];

  // Ensure a single Google Photos album exists for the top-level event when using Google Photos
  let googleAlbumId: string | undefined;
  if (activeProvider === "google-photos") {
    try {
      const rootId = getTopLevelAncestorId(albumId);
      const rootAlbum = getAlbumById(rootId);
      googleAlbumId = await ensureGoogleAlbumForEvent(
        rootId,
        rootAlbum?.name || album.name
      );
    } catch (err) {
      return NextResponse.json(
        {
          error:
            err instanceof Error
              ? err.message
              : "Failed to prepare Google Photos album",
        },
        { status: 502 }
      );
    }
  }

  const manualTags = rawTags
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);

  for (const file of files) {
    try {
      if (file.size === 0) {
        errors.push({ filename: file.name, error: "File is empty" });
        continue;
      }
      if (file.size > MAX_FILE_BYTES) {
        errors.push({ filename: file.name, error: "File exceeds 50 MB limit" });
        continue;
      }

      const mimeType = file.type || "application/octet-stream";
      if (!mimeType.startsWith("image/") && !mimeType.startsWith("video/")) {
        errors.push({ filename: file.name, error: `Unsupported file type: ${mimeType}` });
        continue;
      }

      const mediaType: MediaType = mimeType.startsWith("video/") ? "video" : "photo";
      const bytes = Buffer.from(await file.arrayBuffer());
      const mediaId = createId("med");
      const now = new Date().toISOString();

      // Always extract EXIF, dimensions, dominant color, and fast local thumbnail cache
      const meta = await extractMediaMetadata({
        id: mediaId,
        buffer: bytes,
        mimeType,
        generateThumb: mediaType === "photo",
      });

      let googleMediaItemId: string | null = null;
      let googleBaseUrl: string | null = null;
      let googleBaseUrlExpiresAt: number | null = null;
      let localFilePath: string | null = null;

      if (activeProvider === "google-photos") {
        const pathLabel = getAlbumPath(albumId).map((p) => p.name).join(" / ");
        const created = await uploadMediaToGooglePhotos({
          bytes,
          filename: file.name,
          mimeType,
          description: defaultCaption || pathLabel,
          googleAlbumId,
        });
        googleMediaItemId = created.id;
        googleBaseUrl = created.baseUrl;
        googleBaseUrlExpiresAt = Date.now() + 40 * 60 * 1000;
      } else {
        const ext = path.extname(file.name).toLowerCase() || (mediaType === "video" ? ".mp4" : ".jpg");
        const safeExt = ext.replace(/[^a-z0-9.]/gi, "") || ".bin";
        localFilePath = `${mediaId}${safeExt}`;
        fs.writeFileSync(path.join(getLocalMediaDir(), localFilePath), bytes);
      }

      db.prepare(
        `INSERT INTO media_items (
          id, album_id, storage_provider,
          google_media_item_id, google_base_url, google_base_url_expires_at,
          local_file_path, local_thumb_path,
          media_type, original_filename, mime_type, file_size,
          width, height, taken_at, time_of_day,
          camera_make, camera_model, lens_model, focal_length, aperture, iso, shutter_speed,
          gps_lat, gps_lng, caption, dominant_color, color_family, orientation,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        mediaId,
        albumId,
        activeProvider,
        googleMediaItemId,
        googleBaseUrl,
        googleBaseUrlExpiresAt,
        localFilePath,
        meta.thumbRelativePath,
        mediaType,
        file.name,
        mimeType,
        bytes.byteLength,
        meta.width,
        meta.height,
        meta.takenAt || now,
        meta.timeOfDay,
        meta.cameraMake,
        meta.cameraModel,
        meta.lensModel,
        meta.focalLength,
        meta.aperture,
        meta.iso,
        meta.shutterSpeed,
        meta.gpsLat,
        meta.gpsLng,
        defaultCaption,
        meta.dominantColor,
        meta.colorFamily,
        meta.orientation,
        now,
        now
      );

      if (manualTags.length > 0) {
        setMediaTags(mediaId, manualTags, "manual");
      } else {
        syncMediaFts(mediaId);
      }

      // Optional Gemini Vision + Embedding indexing
      if (autoAi && mediaType === "photo" && isGeminiConfigured()) {
        try {
          await runAiAnalysisForMedia(mediaId);
        } catch {
          // Don't fail the upload if AI quota is hit
        }
      }

      const item = getMediaItemById(mediaId);
      if (item) uploaded.push(item);
    } catch (err) {
      errors.push({
        filename: file.name,
        error: err instanceof Error ? err.message : "Upload failed",
      });
    }
  }

  return NextResponse.json({
    storageProvider: activeProvider,
    uploaded,
    errors,
  });
}
